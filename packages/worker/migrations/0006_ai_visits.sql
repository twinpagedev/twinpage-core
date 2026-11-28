-- Human visits that arrive from an AI assistant (ChatGPT, Perplexity, Gemini, ...),
-- detected from the Referer host or utm_source. Daily totals per page only:
-- no per-visit rows, no IPs, no user agents. site = '' for self-host.
CREATE TABLE ai_visits (
  site TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,              -- YYYY-MM-DD (UTC)
  source TEXT NOT NULL,           -- ChatGPT | Perplexity | Gemini | Claude | Copilot | ...
  path TEXT NOT NULL,             -- landing page (pathname only)
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site, day, source, path)
);
