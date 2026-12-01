-- Safer defaults (Dec 2026 pressure test): the twin only when asked for; additions are opt-in switches.
ALTER TABLE tenants ADD COLUMN twin_mode TEXT NOT NULL DEFAULT 'request';
ALTER TABLE tenants ADD COLUMN schema_inject INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenants ADD COLUMN rsl INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenants ADD COLUMN agent_endpoint INTEGER NOT NULL DEFAULT 0;
-- robots_signals used to default to 1: new and existing sites start off (no customer sites exist yet)
UPDATE tenants SET robots_signals = 0;
