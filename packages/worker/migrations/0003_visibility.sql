-- AI visibility tracking: questions to ask AI engines, and what they answered.
-- `site` is NULL on self-host installs and the tenant hostname in hosted mode.
CREATE TABLE vis_prompts (
  id INTEGER PRIMARY KEY,
  site TEXT,
  prompt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX vis_prompts_site ON vis_prompts(site, active);

CREATE TABLE vis_results (
  id INTEGER PRIMARY KEY,
  site TEXT,
  prompt_id INTEGER NOT NULL,
  engine TEXT NOT NULL,             -- claude | chatgpt | perplexity
  model TEXT,
  ts INTEGER NOT NULL,              -- unix ms
  mentioned INTEGER,                -- brand named in the answer text (0/1); NULL on error
  cited INTEGER,                    -- one of the site's URLs among the sources (0/1); NULL on error
  position INTEGER,                 -- 1-based rank of the site's first source among cited domains
  excerpt TEXT,                     -- first ~600 chars of the answer
  sources TEXT,                     -- JSON array of up to 20 source URLs, in order
  error TEXT
);
CREATE INDEX vis_results_site_ts ON vis_results(site, ts);
CREATE INDEX vis_results_prompt ON vis_results(prompt_id, engine, ts);

-- per-tenant brand terms for hosted sites
ALTER TABLE tenants ADD COLUMN vis_brand TEXT;
