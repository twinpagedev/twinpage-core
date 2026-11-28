-- One row per AI-bot / markdown / search-engine hit. No IP addresses, no query strings.
CREATE TABLE hits (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,            -- unix ms
  kind TEXT NOT NULL,             -- ai-bot | md-request | search-engine | human
  bot TEXT,                       -- e.g. GPTBot
  vendor TEXT,                    -- OpenAI
  category TEXT,                  -- on-demand | search | training
  path TEXT NOT NULL,             -- pathname only
  status INTEGER,
  served TEXT,                    -- twin | html | passthrough | llms
  bytes INTEGER,
  tokens INTEGER,
  country TEXT                    -- request.cf.country
);
CREATE INDEX hits_ts ON hits(ts);
CREATE INDEX hits_bot_ts ON hits(bot, ts);

-- LOG_HUMANS=true: one aggregate row per day, never per-visit rows.
CREATE TABLE human_daily (
  day TEXT PRIMARY KEY,           -- YYYY-MM-DD (UTC)
  hits INTEGER NOT NULL DEFAULT 0
);
