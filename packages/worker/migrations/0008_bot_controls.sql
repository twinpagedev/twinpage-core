-- Hosted: AI bots the owner blocks (comma list of bot names) and whether
-- Twinpage adds a Content-Signal line to robots.txt.
ALTER TABLE tenants ADD COLUMN blocked_bots TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN robots_signals INTEGER NOT NULL DEFAULT 1;
