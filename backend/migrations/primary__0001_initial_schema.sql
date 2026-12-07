-- upgrade

CREATE TABLE IF NOT EXISTS calendars (
    id SERIAL PRIMARY KEY,
    endpoint VARCHAR(120) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    description VARCHAR(500),
    created_at TIMESTAMP
)

CREATE TABLE IF NOT EXISTS events (
    id SERIAL PRIMARY KEY,
    calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    date VARCHAR(10) NOT NULL,
    time VARCHAR(5),
    duration INTEGER,
    type VARCHAR(50) NOT NULL DEFAULT 'unknown',
    created_at TIMESTAMP
)

CREATE INDEX IF NOT EXISTS ix_events_calendar_id ON events (calendar_id)

CREATE TABLE IF NOT EXISTS tipos (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    created_at TIMESTAMP
)

INSERT INTO tipos (id, name, created_at)
SELECT COALESCE((SELECT MAX(id) FROM tipos), 0) + 1, 'unknown', CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM tipos WHERE name = 'unknown')

CREATE TABLE IF NOT EXISTS admin_sessions (
    token VARCHAR(64) PRIMARY KEY,
    expires_at TIMESTAMP NOT NULL
)

CREATE TABLE IF NOT EXISTS login_attempts (
    ip VARCHAR(64) PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMP
)

-- rollback

DROP TABLE IF EXISTS login_attempts

DROP TABLE IF EXISTS admin_sessions

DROP TABLE IF EXISTS tipos

DROP TABLE IF EXISTS events

DROP TABLE IF EXISTS calendars
