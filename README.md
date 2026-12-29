# Easy Calendar

A lightweight multi-calendar web app built with Preact, Vite and a FastAPI
backend. The card board at `/` lists every calendar; each one lives under its
own endpoint (`/trabajo`, `/fing`, ...) with a month-by-month view.

## Features

- Card board at `/` listing all calendars (name, description, event count)
- Multiple calendars, each served under `/<endpoint>`
- Month-by-month calendar view with colored event cells
- Hover/click to see event details in a tooltip
- Optional event room ("salón") shown in tooltips
- Search events by name, click to jump to that date
- Filter by event type (focused type highlights, others dim)
- Dark mode / light mode (respects system preference)
- Spanish / English language toggle (Spanish default)
- Mobile-friendly layout
- **Admin login** at `/admin` with a password read from the environment
- **Real-time editing** of calendars, events and event types (create, edit,
  delete) with immediate UI updates
- **Persistent database** (SQLite in development, PostgreSQL in production)
- Docker image and `docker-compose` setup

## Architecture

```
Browser ── Preact SPA (src/) ── /api/* ── FastAPI (backend/) ── SQLAlchemy ── DB
```

The FastAPI process serves both the API and the built SPA, so there is a single
origin and no CORS configuration. In development Vite proxies `/api` to the
backend.

`backend/database.py` uses [dbwarden](https://pypi.org/project/dbwarden/) for
versioned SQL migrations. The database starts empty; calendars, events and event
types ("tipos") are created through the admin page.

## Development

### 1. Backend

```bash
cd backend
python3 -m venv venv
. venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # then set ADMIN_PASSWORD
DBWARDEN_CONFIG_MODULE=database PYTHONPATH=. dbwarden migrate --verbose
uvicorn main:app --reload --port 8000
```

The API is now available at `http://localhost:8000/api`.

### 2. Frontend

In a second terminal, from the repository root:

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The admin page is at
`http://localhost:5173/admin`.

## Admin

Set `ADMIN_PASSWORD` in the environment (or `backend/.env`). Open `/admin`,
enter the password and you can:

- Create, rename and delete calendars
- Create, rename and delete event types ("tipos")
- Add, edit and delete events (name, `dd/mm/yyyy` date, `hh:mm` time via
  separate hour/minute fields, optional room/"salón" text, and a type chosen
  from the tipos list)

After 3 failed login attempts an IP is locked out for 24 hours. Sessions and
lockout counters are stored in the database, so they are shared across
Uvicorn workers and survive restarts. Logging out invalidates the token on the
server (in addition to clearing it from `localStorage`). This is a single shared
admin password meant for small self-hosted deployments; it is never shipped to
the browser bundle.

The `unknown` type is always present and cannot be renamed or deleted; deleting
another type reassigns its events to `unknown`. Dates must be a real calendar
date (`dd/mm/yyyy`) and times must be `00:01`–`23:59` (`00:00` is rejected);
the API rejects invalid values instead of silently rolling them over. In the
event form Enter moves through the fields in order (date → hours → minutes →
salón → type).

## Database migrations

The schema is managed with
[dbwarden](https://pypi.org/project/dbwarden/). Migration files live in
`backend/migrations/` (`primary__0001_initial_schema.sql`,
`primary__0002_replace_duration_with_salon.sql`, ...).

### Development

Run the pending migrations from `backend/` before starting the API:

```bash
cd backend
PYTHONPATH=. DBWARDEN_CONFIG_MODULE=database dbwarden migrate --verbose
```

Check what is applied/pending:

```bash
PYTHONPATH=. DBWARDEN_CONFIG_MODULE=database dbwarden status
```

Create a new migration and fill in its `-- upgrade` / `-- rollback` sections:

```bash
PYTHONPATH=. DBWARDEN_CONFIG_MODULE=database dbwarden new "describe change"
```

### Production

In Docker, `backend/entrypoint.sh` runs `dbwarden migrate --verbose`
automatically on container start. To run it manually against the running
container:

```bash
docker compose exec app sh -c 'PYTHONPATH=. DBWARDEN_CONFIG_MODULE=database dbwarden migrate --verbose'
```

Without Docker, run the same `dbwarden migrate` command from `backend/` with
`DATABASE_URL` and `ENVIRONMENT=PROD` set in the environment.

## Environment variables

| Variable         | Default                                   | Description                                              |
|------------------|-------------------------------------------|----------------------------------------------------------|
| `ADMIN_PASSWORD` | required (DEV code fallback: `admin123`)  | Password for `/admin`; PROD rejects weak/default values  |
| `ENVIRONMENT`    | `DEV`                                     | `DEV` uses SQLite; `PROD` requires `DATABASE_URL`        |
| `DATABASE_URL`   | `sqlite:///./data/easy-calendar.db` (DEV) | SQLAlchemy database URL                                  |
| `ROOT_PATH`      | *(empty)*                                 | ASGI root path when served behind a reverse-proxy prefix |
| `VITE_CALENDAR_TITLE` | *(empty)*                            | Optional title suffix shown on the card board            |

## Production with Docker

```bash
cp backend/.env.example .env     # set a strong ADMIN_PASSWORD (and ENVIRONMENT/DATABASE_URL)
docker compose up --build -d
```

`docker compose` refuses to start when `ADMIN_PASSWORD` is unset. In
`ENVIRONMENT=PROD` the backend also refuses to boot with a missing, short, or
well-known password.

Open `http://localhost:8000`. SQLite data is persisted in the `app_data` volume.
Migrations run automatically in `backend/entrypoint.sh`.

### PostgreSQL

```bash
ENVIRONMENT=PROD \
DATABASE_URL=postgresql://easycalendar:easycalendar@postgres:5432/easycalendar \
docker compose --profile prod up --build -d
```

## API

| Method | Path                      | Auth  | Description                    |
|--------|---------------------------|-------|--------------------------------|
| GET    | `/api/health`             | —     | Health check                   |
| GET    | `/api/calendars`          | —     | All calendars with their events |
| GET    | `/api/calendars/{endpoint}` | —   | One calendar with its events   |
| POST   | `/api/calendars`          | admin | Create a calendar              |
| PUT    | `/api/calendars`          | admin | Update a calendar              |
| DELETE | `/api/calendars/{id}`     | admin | Delete a calendar and its events |
| POST   | `/api/events`             | admin | Create an event                |
| PUT    | `/api/events`             | admin | Update an event                |
| DELETE | `/api/events/{id}`        | admin | Delete an event                |
| GET    | `/api/tipos`              | —     | All event types                |
| POST   | `/api/tipos`              | admin | Create a type                  |
| PUT    | `/api/tipos`              | admin | Update a type                  |
| DELETE | `/api/tipos/{id}`         | admin | Delete a type                  |
| POST   | `/api/admin/login`        | —     | Log in with the admin password |
| GET    | `/api/admin/verify`       | admin | Validate a session token       |

## Data format

Events are exposed by the API with the following shape:

```json
{
  "calendars": [
    {
      "endpoint": "trabajo",
      "name": "Trabajo",
      "description": "Reuniones y entregas del equipo.",
      "events": [
        { "name": "Team Standup", "date": "15/01/2026", "type": "meeting", "time": "09:00", "salon": "Aula 3" },
        { "name": "Project Deadline", "date": "28/02/2026", "type": "deadline", "time": "17:00" }
      ]
    }
  ]
}
```

| Field         | Format       | Description                                    |
|---------------|--------------|------------------------------------------------|
| `endpoint`    | string       | URL path segment; the calendar lives at `/endpoint` |
| `name`        | string       | Card name, also used as the calendar heading   |
| `description` | string       | Card description                               |
| `events`      | array        | List of events (see below)                     |

Each event:

| Field  | Format       | Description                        |
|--------|--------------|------------------------------------|
| `name` | string       | Event name (displayed in tooltip)  |
| `date` | `dd/mm/yyyy` | Day/month/year, zero-padded        |
| `type` | string       | Category name (determines color)   |
| `time` | `hh:mm` | Time of day, 24h format (`00:01`–`23:59`) |
| `salon` | string (optional) | Room/"salón" name or text          |

Event types are listed at `GET /api/tipos` and used as the event form dropdown
in the admin page. They get deterministic colors from their name hash, and each
type appears as a filter button in the UI.

## Build

```bash
npm run build
```

Output is in `dist/`. The Docker image builds the frontend and copies `dist/`
into the Python runtime. When serving under a reverse-proxy subpath, set the
Vite base (with a leading and trailing slash) so asset URLs are generated
correctly, e.g. `VITE_BASE=/easy-calendar/ npm run build`.

## Tech stack

- [Preact](https://preactjs.com/) (3kB React alternative)
- [Vite](https://vitejs.dev/) (fast dev server and bundler)
- [FastAPI](https://fastapi.tiangolo.com/) + Uvicorn
- SQLAlchemy (async) + [dbwarden](https://pypi.org/project/dbwarden/) migrations
- SQLite (development) / PostgreSQL (production)
- Vanilla CSS with CSS custom properties for theming
- Docker / docker-compose
