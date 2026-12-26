"""
Database Configuration and Models

Based on the NexoComms setup: SQLAlchemy (async + sync) on top of SQLite for
development or PostgreSQL in production, with dbwarden managing migrations.

The database URL is selected from DATABASE_URL:
- DEV (default): sqlite+aiosqlite:///./data/easy-calendar.db
- PROD: any SQLAlchemy URL (e.g. postgresql://user:pass@host:5432/db)
"""

import os

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    create_engine,
    event,
    text,
)
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, relationship, sessionmaker

ENVIRONMENT = os.getenv("ENVIRONMENT", "DEV")

_db_url = os.getenv("DATABASE_URL")
if ENVIRONMENT == "PROD" and not _db_url:
    raise RuntimeError("DATABASE_URL is required when ENVIRONMENT=PROD")

if not _db_url:
    _db_url = "sqlite:///./data/easy-calendar.db"


def _to_async_url(url: str) -> str:
    if url.startswith("sqlite+aiosqlite://"):
        return url
    if url.startswith("sqlite://"):
        return url.replace("sqlite://", "sqlite+aiosqlite://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+asyncpg://", 1)
    return url


def _to_sync_url(url: str) -> str:
    return (
        url.replace("postgresql+asyncpg://", "postgresql://", 1)
        .replace("sqlite+aiosqlite://", "sqlite://", 1)
    )


DATABASE_URL = _to_async_url(_db_url)
_sync_db_url = _to_sync_url(_db_url)

# Make sure the directory for a local SQLite file exists.
if DATABASE_URL.startswith("sqlite"):
    _sqlite_path = DATABASE_URL.split("///", 1)[-1]
    _sqlite_dir = os.path.dirname(_sqlite_path)
    if _sqlite_dir:
        os.makedirs(_sqlite_dir, exist_ok=True)

from dbwarden import database_config

database_config(
    database_name="primary",
    default=True,
    database_type="sqlite" if _sync_db_url.startswith("sqlite") else "postgresql",
    database_url_sync=_sync_db_url,
    migrations_dir="migrations",
)

engine = create_async_engine(DATABASE_URL, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

_sync_engine = create_engine(_sync_db_url, echo=False, future=True)
SessionLocal = sessionmaker(bind=_sync_engine, expire_on_commit=False)


# Enable SQLite foreign keys so ON DELETE CASCADE works in development.
@event.listens_for(_sync_engine, "connect")
def _sqlite_enable_foreign_keys(dbapi_connection, _record):
    if _sync_db_url.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


# ============================================================================
# DATABASE MODELS
# ============================================================================


class Base(DeclarativeBase):
    pass


class Calendar(Base):
    """A calendar, reachable in the UI at /<endpoint>."""

    __tablename__ = "calendars"

    id = Column(Integer, primary_key=True, index=True)
    endpoint = Column(String(120), nullable=False, unique=True, index=True)
    name = Column(String(255), nullable=False)
    description = Column(String(500), default="")
    created_at = Column(DateTime)
    events = relationship(
        "Event", cascade="all, delete-orphan", lazy="selectin", back_populates="calendar"
    )


class Event(Base):
    """A single event belonging to a calendar."""

    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    calendar_id = Column(
        Integer, ForeignKey("calendars.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name = Column(String(255), nullable=False)
    date = Column(String(10), nullable=False)
    time = Column(String(5))
    salon = Column(String(100))
    type = Column(String(50), nullable=False, default="unknown")
    created_at = Column(DateTime)
    calendar = relationship("Calendar", back_populates="events")


class Tipo(Base):
    """An event type/category available to every calendar."""

    __tablename__ = "tipos"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False, unique=True)
    created_at = Column(DateTime)


class AdminSession(Base):
    """A live admin session token (shared across workers via the database)."""

    __tablename__ = "admin_sessions"

    token = Column(String(64), primary_key=True)
    expires_at = Column(DateTime, nullable=False)


class LoginAttempt(Base):
    """Per-IP failed login counter and lockout state (shared across workers)."""

    __tablename__ = "login_attempts"

    ip = Column(String(64), primary_key=True)
    attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime)


# SQLite does not auto-increment SERIAL columns, so assign IDs explicitly there.
# PostgreSQL uses its native SERIAL sequence and must be left alone.
@event.listens_for(Calendar, "before_insert", propagate=True)
def _calendar_before_insert(mapper, connection, target):
    if connection.dialect.name != "sqlite":
        return
    if target.id is None:
        result = connection.execute(text("SELECT COALESCE(MAX(id), 0) + 1 FROM calendars"))
        target.id = result.scalar()


@event.listens_for(Event, "before_insert", propagate=True)
def _event_before_insert(mapper, connection, target):
    if connection.dialect.name != "sqlite":
        return
    if target.id is None:
        result = connection.execute(text("SELECT COALESCE(MAX(id), 0) + 1 FROM events"))
        target.id = result.scalar()


@event.listens_for(Tipo, "before_insert", propagate=True)
def _tipo_before_insert(mapper, connection, target):
    if connection.dialect.name != "sqlite":
        return
    if target.id is None:
        result = connection.execute(text("SELECT COALESCE(MAX(id), 0) + 1 FROM tipos"))
        target.id = result.scalar()


async def sync_postgres_sequences() -> None:
    """Bring SERIAL sequences in line with existing rows after historical ID writes."""
    if engine.dialect.name != "postgresql":
        return
    async with engine.begin() as connection:
        for table in ("calendars", "events", "tipos"):
            await connection.execute(
                text(
                    f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                    f"COALESCE((SELECT MAX(id) FROM {table}), 0) + 1, false)"
                )
            )


# ============================================================================
# DATABASE SESSION HELPER
# ============================================================================


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()