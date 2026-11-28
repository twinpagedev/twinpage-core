-- Hosted (multi-tenant) mode. Harmless for self-host installs: `site` stays NULL.
ALTER TABLE hits ADD COLUMN site TEXT;            -- customer hostname (hosted mode only)
CREATE INDEX hits_site_ts ON hits(site, ts);

CREATE TABLE tenants (
  hostname TEXT PRIMARY KEY,                     -- e.g. example.com (lowercase, no port)
  origin_url TEXT NOT NULL,                      -- where the real site lives, e.g. https://x.framer.app
  plan TEXT NOT NULL,                            -- solo_monthly | agency_monthly | lifetime_solo | lifetime_agency | comp
  owner_email TEXT NOT NULL,
  dashboard_token_hash TEXT NOT NULL,            -- sha256 hex of the dashboard token; the token itself is never stored
  white_label INTEGER NOT NULL DEFAULT 0,
  serve_to TEXT NOT NULL DEFAULT 'on-demand,search,training',
  content_signal_train TEXT NOT NULL DEFAULT 'no',
  status TEXT NOT NULL DEFAULT 'active',         -- active | paused
  custom_hostname_id TEXT,                       -- Cloudflare for SaaS custom hostname ID
  created_at INTEGER NOT NULL
);
CREATE INDEX tenants_owner ON tenants(owner_email);
