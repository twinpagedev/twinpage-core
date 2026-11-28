-- Full answer text, so competitors added later are scored on past answers too.
ALTER TABLE vis_results ADD COLUMN answer TEXT;

CREATE TABLE vis_competitors (
  id INTEGER PRIMARY KEY,
  site TEXT,
  name TEXT NOT NULL,
  domain TEXT,                      -- optional, e.g. acme.com (counts citations)
  created_at INTEGER NOT NULL
);
CREATE INDEX vis_competitors_site ON vis_competitors(site);
