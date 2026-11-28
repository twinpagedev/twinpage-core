-- Daily usage counters for metered actions (e.g. prospect reports), per site.
CREATE TABLE usage_daily (
  site TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site, day, kind)
);
