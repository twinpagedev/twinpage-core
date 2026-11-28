-- Hosted: weekly report + alerts go to owner_email unless turned off in the dashboard.
ALTER TABLE tenants ADD COLUMN email_reports INTEGER NOT NULL DEFAULT 1;
