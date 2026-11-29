CREATE TABLE partner_requests (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    organization TEXT,
    email TEXT NOT NULL CHECK (length(trim(email)) > 0),
    message TEXT NOT NULL CHECK (length(trim(message)) > 0),
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','closed')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER partner_requests_modified AFTER UPDATE OF name, organization, email, message, status ON partner_requests
BEGIN
    UPDATE partner_requests SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
CREATE TABLE shows (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL
);
CREATE TABLE performances (
    id INTEGER PRIMARY KEY,
    show_id TEXT NOT NULL REFERENCES shows(id),
    starts_at TEXT NOT NULL,
    venue TEXT NOT NULL,
    ticket_url TEXT,
    premiere INTEGER NOT NULL CHECK (premiere IN (0,1)),
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
    UNIQUE (show_id, starts_at, venue)
);
CREATE INDEX performances_schedule ON performances(starts_at);
PRAGMA user_version = 1;
