-- How a hosted site is connected: 'dns' (CNAME to edge.twinpage.dev) or
-- 'cloudflare' (a small connector Worker on the customer's own Cloudflare zone).
ALTER TABLE tenants ADD COLUMN connect_mode TEXT NOT NULL DEFAULT 'dns';
