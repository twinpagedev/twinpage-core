-- Account sign-in (app.twinpage.dev): server-side sessions, single-use links, send limits.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,            -- sha256 of the cookie value (the raw value is never stored)
  email TEXT NOT NULL,
  method TEXT NOT NULL,           -- link | checkout | google | github
  device TEXT,                    -- e.g. "Chrome on macOS" (from the user agent; no IP)
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS auth_sessions_email ON auth_sessions(email);
CREATE TABLE IF NOT EXISTS auth_used (
  key TEXT PRIMARY KEY,           -- sha256 of a sign-in link or checkout id that was used
  used_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sends (
  email TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sends_email ON auth_sends(email, ts);
