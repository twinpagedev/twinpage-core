-- Self-serve onboarding (app.twinpage.dev): when the CNAME went live, and nudges sent.
ALTER TABLE tenants ADD COLUMN connected_at INTEGER;
ALTER TABLE tenants ADD COLUMN nudged_at INTEGER;
ALTER TABLE tenants ADD COLUMN nudges INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenants ADD COLUMN first_bot_notified INTEGER NOT NULL DEFAULT 0;
