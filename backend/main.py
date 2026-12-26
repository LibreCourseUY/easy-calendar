"""
Easy Calendar - FastAPI backend

Ported from the NexoComms setup:
- Password-only admin authentication (ADMIN_PASSWORD) with bearer tokens and
  per-IP lockout protection.
- SQLAlchemy + SQLite (dev) / PostgreSQL (prod) with dbwarden migrations.
- Full CRUD for calendars and events.
- Serves the built Preact SPA (dist/) so API and UI share one origin.
"""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
import ipaddress
import logging
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from database import (
    AdminSession,
    Calendar,
    Event,
    LoginAttempt,
    Tipo,
    ENVIRONMENT,
    get_db,
    sync_postgres_sequences,
)

logger = logging.getLogger(__name__)

# ============================================================================
# APPLICATION SETUP
# ============================================================================

BASE_DIR = Path(__file__).resolve().parent


def _find_dist() -> Path | None:
    candidates = [Path(os.getenv("STATIC_DIR", "")), BASE_DIR / "dist", BASE_DIR.parent / "dist"]
    for candidate in candidates:
        if candidate and candidate.is_dir() and (candidate / "index.html").is_file():
            return candidate
    return None


DIST_DIR = _find_dist()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Starting Easy Calendar (env=%s, dist=%s)", ENVIRONMENT, DIST_DIR)
    await sync_postgres_sequences()
    yield


app = FastAPI(root_path=os.getenv("ROOT_PATH", ""), lifespan=lifespan)

from fastapi.middleware.cors import CORSMiddleware

_cors_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "https://easy-calendar.librecourse.uy,https://cal.librecourse.uy").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_cors_origins, allow_origin_regex=r"https://.*\.pages\.dev", allow_methods=["*"], allow_headers=["*"])


# ============================================================================
# ADMIN AUTHENTICATION
# ============================================================================

_ADMIN_PASSWORD_ENV = os.getenv("ADMIN_PASSWORD")
if _ADMIN_PASSWORD_ENV:
    ADMIN_PASSWORD = _ADMIN_PASSWORD_ENV
elif ENVIRONMENT == "PROD":
    raise RuntimeError("ADMIN_PASSWORD environment variable is required when ENVIRONMENT=PROD")
else:
    ADMIN_PASSWORD = "admin123"
    logger.warning("Using default admin password 'admin123'. Set ADMIN_PASSWORD for production.")

if ENVIRONMENT == "PROD":
    if len(ADMIN_PASSWORD) < 8:
        raise RuntimeError(
            "ADMIN_PASSWORD is too weak. Set a unique password of at least 8 characters."
        )

TOKEN_EXPIRY_HOURS = 24
MAX_ATTEMPTS = 3
LOCKOUT_HOURS = 24
GLOBAL_LOCKOUT_KEY = "__global__"
GLOBAL_MAX_ATTEMPTS = 10
GLOBAL_LOCKOUT_MINUTES = 15
_login_lock = asyncio.Lock()


def _is_ip(value: str) -> bool:
    try:
        ipaddress.ip_address(value)
        return True
    except ValueError:
        return False


def get_client_ip(request: Request) -> str:
    # Behind Cloudflare, the first X-Forwarded-For entry can be the edge
    # address (or a client-supplied value). CF-Connecting-IP is the visitor.
    for header in ("CF-Connecting-IP", "X-Real-IP"):
        value = (request.headers.get(header) or "").strip()
        if value and _is_ip(value):
            return value
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        for part in forwarded.split(","):
            value = part.strip()
            if value and _is_ip(value):
                return value
    return request.client.host if request.client else "unknown"


def _bearer_token(request: Request) -> str | None:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() != "bearer":
        return None
    token = token.strip()
    return token or None


async def verify_admin(request: Request, db: AsyncSession = Depends(get_db)) -> bool:
    token = _bearer_token(request)
    if token is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = await db.get(AdminSession, token)
    if session is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if datetime.now() > session.expires_at:
        await db.delete(session)
        await db.commit()
        raise HTTPException(status_code=401, detail="Token expired")
    return True


# ============================================================================
# PYDANTIC MODELS
# ============================================================================

DATE_PATTERN = r"^\d{2}/\d{2}/\d{4}$"
TIME_PATTERN = r"^\d{1,2}:\d{2}$"
ENDPOINT_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9_-]*$"


def _validate_date(value: str) -> str:
    try:
        datetime.strptime(value, "%d/%m/%Y")
    except ValueError:
        raise ValueError("La fecha no es válida. Usa dd/mm/aaaa.")
    return value


def _validate_time(value: str | None) -> str | None:
    if value is None:
        return value
    try:
        parsed = datetime.strptime(value, "%H:%M")
    except ValueError:
        raise ValueError("La hora no es válida. Usa hh:mm (00:01-23:59).")
    if parsed.hour == 0 and parsed.minute == 0:
        raise ValueError("La hora no puede ser 00:00. Usa un valor entre 00:01 y 23:59.")
    return parsed.strftime("%H:%M")


class AdminLogin(BaseModel):
    password: str


class CalendarCreate(BaseModel):
    endpoint: str = Field(..., pattern=ENDPOINT_PATTERN, max_length=120)
    name: str = Field(..., min_length=1, max_length=255)
    description: str = Field("", max_length=500)


class CalendarUpdate(CalendarCreate):
    id: int


class EventCreate(BaseModel):
    calendar_id: int
    name: str = Field(..., min_length=1, max_length=255)
    date: str = Field(..., pattern=DATE_PATTERN)
    time: str | None = Field(None, pattern=TIME_PATTERN)
    salon: str | None = Field(None, max_length=100)
    type: str = Field("unknown", max_length=50)

    @field_validator("date")
    @classmethod
    def check_date(cls, value: str) -> str:
        return _validate_date(value)

    @field_validator("time")
    @classmethod
    def check_time(cls, value: str | None) -> str | None:
        return _validate_time(value)


class EventUpdate(EventCreate):
    id: int


class TipoCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)


class TipoUpdate(TipoCreate):
    id: int


# ============================================================================
# HELPERS
# ============================================================================


def normalize_endpoint(value: str) -> str:
    return value.strip().strip("/")


def calendar_to_dict(calendar: Calendar) -> dict:
    events = sorted(
        calendar.events,
        key=lambda e: (e.date.split("/")[::-1], e.time or "zz:zz", e.id or 0),
    )
    return {
        "id": calendar.id,
        "endpoint": calendar.endpoint,
        "name": calendar.name,
        "description": calendar.description or "",
        "events": [event_to_dict(event) for event in events],
    }


def event_to_dict(event: Event) -> dict:
    return {
        "id": event.id,
        "calendar_id": event.calendar_id,
        "name": event.name,
        "date": event.date,
        "time": event.time,
        "salon": event.salon,
        "type": event.type or "unknown",
    }


def tipo_to_dict(tipo: Tipo) -> dict:
    return {"id": tipo.id, "name": tipo.name}


# ============================================================================
# ADMIN AUTH ENDPOINTS
# ============================================================================


@app.post("/api/admin/login")
async def admin_login(
    login: AdminLogin, request: Request, db: AsyncSession = Depends(get_db)
):
    async with _login_lock:
        client_ip = get_client_ip(request)
        now = datetime.now()
        global_attempt = await db.get(LoginAttempt, GLOBAL_LOCKOUT_KEY)
        if global_attempt is None:
            global_attempt = LoginAttempt(ip=GLOBAL_LOCKOUT_KEY, attempts=0, locked_until=None)
            db.add(global_attempt)
        elif global_attempt.locked_until is not None:
            if now < global_attempt.locked_until:
                remaining = int((global_attempt.locked_until - now).total_seconds())
                raise HTTPException(
                    status_code=429,
                    detail="Demasiados intentos de acceso. Vuelve a intentar más tarde.",
                    headers={"Retry-After": str(remaining)},
                )
            global_attempt.locked_until = None
            global_attempt.attempts = 0

        attempt = await db.get(LoginAttempt, client_ip)
        if attempt is None:
            attempt = LoginAttempt(ip=client_ip, attempts=0, locked_until=None)
            db.add(attempt)
        elif attempt.locked_until is not None:
            if now < attempt.locked_until:
                remaining = int((attempt.locked_until - now).total_seconds())
                hours, minutes = remaining // 3600, (remaining % 3600) // 60
                detail = (
                    f"Cuenta bloqueada. Intenta en {hours} hora(s)"
                    if hours
                    else f"Cuenta bloqueada. Intenta en {minutes} minutos"
                )
                raise HTTPException(
                    status_code=403,
                    detail=detail,
                    headers={"Retry-After": str(remaining)},
                )
            # Lockout expired: give this IP a fresh set of attempts.
            attempt.locked_until = None
            attempt.attempts = 0

        if secrets.compare_digest(login.password, ADMIN_PASSWORD):
            attempt.attempts = 0
            attempt.locked_until = None
            global_attempt.attempts = 0
            global_attempt.locked_until = None
            token = secrets.token_hex(32)
            db.add(
                AdminSession(token=token, expires_at=now + timedelta(hours=TOKEN_EXPIRY_HOURS))
            )
            await db.execute(delete(AdminSession).where(AdminSession.expires_at < now))
            await db.execute(
                delete(LoginAttempt).where(
                    LoginAttempt.locked_until.is_not(None),
                    LoginAttempt.locked_until < now,
                )
            )
            await db.commit()
            return {"success": True, "message": "Admin autenticado", "token": token}

        attempt.attempts = (attempt.attempts or 0) + 1
        global_attempt.attempts = (global_attempt.attempts or 0) + 1
        ip_locked = attempt.attempts >= MAX_ATTEMPTS
        if ip_locked:
            attempt.locked_until = now + timedelta(hours=LOCKOUT_HOURS)
        global_locked_now = global_attempt.attempts >= GLOBAL_MAX_ATTEMPTS
        if global_locked_now:
            global_attempt.locked_until = now + timedelta(minutes=GLOBAL_LOCKOUT_MINUTES)
        await db.commit()

        if global_locked_now:
            raise HTTPException(
                status_code=429,
                detail=f"Demasiados intentos. Cuenta bloqueada por {GLOBAL_LOCKOUT_MINUTES} minutos",
                headers={"Retry-After": str(GLOBAL_LOCKOUT_MINUTES * 60)},
            )
        if ip_locked:
            raise HTTPException(
                status_code=403,
                detail=f"Demasiados intentos. Cuenta bloqueada por {LOCKOUT_HOURS} horas",
                headers={"Retry-After": str(LOCKOUT_HOURS * 3600)},
            )

        raise HTTPException(
            status_code=401,
            detail=f"Contraseña incorrecta. Intentos: {attempt.attempts}/{MAX_ATTEMPTS}",
        )


@app.get("/api/admin/status")
async def admin_status(request: Request, db: AsyncSession = Depends(get_db)):
    now = datetime.now()
    global_attempt = await db.get(LoginAttempt, GLOBAL_LOCKOUT_KEY)
    if global_attempt and global_attempt.locked_until and now < global_attempt.locked_until:
        remaining = int((global_attempt.locked_until - now).total_seconds())
        return {
            "locked": True,
            "remaining_seconds": remaining,
            "attempts": global_attempt.attempts,
        }
    attempt = await db.get(LoginAttempt, get_client_ip(request))
    if attempt and attempt.locked_until and now < attempt.locked_until:
        remaining = int((attempt.locked_until - now).total_seconds())
        return {"locked": True, "remaining_seconds": remaining, "attempts": attempt.attempts}
    return {"locked": False, "attempts": attempt.attempts if attempt else 0}


@app.get("/api/admin/verify")
async def admin_verify(_=Depends(verify_admin)):
    return {"success": True}


@app.post("/api/admin/logout")
async def admin_logout(request: Request, db: AsyncSession = Depends(get_db)):
    token = _bearer_token(request)
    if token is not None:
        session = await db.get(AdminSession, token)
        if session is not None:
            await db.delete(session)
            await db.commit()
    return {"success": True}


# ============================================================================
# CALENDAR ENDPOINTS
# ============================================================================


@app.get("/api/calendars")
async def get_calendars(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Calendar).options(selectinload(Calendar.events)).order_by(Calendar.id))
    return [calendar_to_dict(calendar) for calendar in result.scalars().all()]


@app.get("/api/calendars/{endpoint}")
async def get_calendar(endpoint: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Calendar).options(selectinload(Calendar.events)).filter(Calendar.endpoint == endpoint)
    )
    calendar = result.scalar_one_or_none()
    if not calendar:
        raise HTTPException(status_code=404, detail="Calendario no encontrado")
    return calendar_to_dict(calendar)


@app.post("/api/calendars")
async def create_calendar(
    calendar: CalendarCreate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    endpoint = normalize_endpoint(calendar.endpoint)
    existing = await db.execute(select(Calendar).filter(Calendar.endpoint == endpoint))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="El endpoint ya existe")

    new_calendar = Calendar(
        endpoint=endpoint,
        name=calendar.name,
        description=calendar.description,
        created_at=datetime.now(),
    )
    db.add(new_calendar)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="El endpoint ya existe")
    await db.refresh(new_calendar)
    return calendar_to_dict(new_calendar)


@app.put("/api/calendars")
async def update_calendar(
    calendar: CalendarUpdate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    result = await db.execute(
        select(Calendar).options(selectinload(Calendar.events)).filter(Calendar.id == calendar.id)
    )
    db_calendar = result.scalar_one_or_none()
    if not db_calendar:
        raise HTTPException(status_code=404, detail="Calendario no encontrado")

    endpoint = normalize_endpoint(calendar.endpoint)
    if endpoint != db_calendar.endpoint:
        duplicate = await db.execute(select(Calendar).filter(Calendar.endpoint == endpoint))
        if duplicate.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="El endpoint ya existe")

    db_calendar.endpoint = endpoint
    db_calendar.name = calendar.name
    db_calendar.description = calendar.description
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="El endpoint ya existe")
    await db.refresh(db_calendar)
    return calendar_to_dict(db_calendar)


@app.delete("/api/calendars/{calendar_id}")
async def delete_calendar(
    calendar_id: int, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    result = await db.execute(
        select(Calendar).options(selectinload(Calendar.events)).filter(Calendar.id == calendar_id)
    )
    calendar = result.scalar_one_or_none()
    if not calendar:
        raise HTTPException(status_code=404, detail="Calendario no encontrado")
    await db.delete(calendar)
    await db.commit()
    return {"success": True}


# ============================================================================
# TIPO ENDPOINTS
# ============================================================================


@app.get("/api/tipos")
async def get_tipos(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Tipo).order_by(Tipo.name))
    return [tipo_to_dict(tipo) for tipo in result.scalars().all()]


@app.post("/api/tipos")
async def create_tipo(
    tipo: TipoCreate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    name = tipo.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="El tipo no puede estar vacío")

    existing = await db.execute(select(Tipo).filter(Tipo.name == name))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="El tipo ya existe")

    new_tipo = Tipo(name=name, created_at=datetime.now())
    db.add(new_tipo)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="El tipo ya existe")
    await db.refresh(new_tipo)
    return tipo_to_dict(new_tipo)


@app.put("/api/tipos")
async def update_tipo(
    tipo: TipoUpdate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    db_tipo = await db.get(Tipo, tipo.id)
    if not db_tipo:
        raise HTTPException(status_code=404, detail="Tipo no encontrado")

    name = tipo.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="El tipo no puede estar vacío")
    if db_tipo.name == "unknown" and name != "unknown":
        raise HTTPException(
            status_code=400, detail="El tipo 'unknown' no se puede renombrar"
        )

    if name != db_tipo.name:
        duplicate = await db.execute(select(Tipo).filter(Tipo.name == name))
        if duplicate.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="El tipo ya existe")
        await db.execute(
            update(Event).where(Event.type == db_tipo.name).values(type=name)
        )

    db_tipo.name = name
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="El tipo ya existe")
    await db.refresh(db_tipo)
    return tipo_to_dict(db_tipo)


@app.delete("/api/tipos/{tipo_id}")
async def delete_tipo(
    tipo_id: int, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    db_tipo = await db.get(Tipo, tipo_id)
    if not db_tipo:
        raise HTTPException(status_code=404, detail="Tipo no encontrado")
    if db_tipo.name == "unknown":
        raise HTTPException(
            status_code=400, detail="El tipo 'unknown' no se puede eliminar"
        )

    await db.execute(
        update(Event).where(Event.type == db_tipo.name).values(type="unknown")
    )
    await db.delete(db_tipo)
    await db.commit()
    return {"success": True}


# ============================================================================
# EVENT ENDPOINTS
# ============================================================================


@app.post("/api/events")
async def create_event(
    event: EventCreate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    calendar = await db.get(Calendar, event.calendar_id)
    if not calendar:
        raise HTTPException(status_code=404, detail="Calendario no encontrado")

    new_event = Event(
        calendar_id=event.calendar_id,
        name=event.name,
        date=event.date,
        time=event.time or None,
        salon=event.salon or None,
        type=event.type or "unknown",
        created_at=datetime.now(),
    )
    db.add(new_event)
    await db.commit()
    await db.refresh(new_event)
    return event_to_dict(new_event)


@app.put("/api/events")
async def update_event(
    event: EventUpdate, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    db_event = await db.get(Event, event.id)
    if not db_event:
        raise HTTPException(status_code=404, detail="Evento no encontrado")
    calendar = await db.get(Calendar, event.calendar_id)
    if not calendar:
        raise HTTPException(status_code=404, detail="Calendario no encontrado")

    db_event.calendar_id = event.calendar_id
    db_event.name = event.name
    db_event.date = event.date
    db_event.time = event.time or None
    db_event.salon = event.salon or None
    db_event.type = event.type or "unknown"
    await db.commit()
    await db.refresh(db_event)
    return event_to_dict(db_event)


@app.delete("/api/events/{event_id}")
async def delete_event(
    event_id: int, db: AsyncSession = Depends(get_db), _=Depends(verify_admin)
):
    db_event = await db.get(Event, event_id)
    if not db_event:
        raise HTTPException(status_code=404, detail="Evento no encontrado")
    await db.delete(db_event)
    await db.commit()
    return {"success": True}


# ============================================================================
# HEALTH + STATIC SPA
# ============================================================================


@app.get("/api/health")
def health():
    return {"status": "ok"}


if DIST_DIR and (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")


@app.get("/")
def serve_index():
    if not DIST_DIR:
        return {"message": "Easy Calendar API. Build the frontend with 'npm run build'."}
    return FileResponse(DIST_DIR / "index.html")


@app.api_route("/{path:path}", methods=["GET"])
def serve_spa(path: str):
    if path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    if ".." in path or "\x00" in path:
        raise HTTPException(status_code=404, detail="Not found")

    if DIST_DIR:
        candidate = (DIST_DIR / path).resolve()
        if candidate.is_file() and DIST_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / "index.html")

    raise HTTPException(status_code=404, detail="Frontend not built")
