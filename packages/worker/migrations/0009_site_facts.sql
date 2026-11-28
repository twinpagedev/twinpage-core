-- Brand fact sheet: the owner's own facts about the business (JSON). Used for
-- structured data, the agent endpoint, llms.txt, and checking AI answers for errors.
CREATE TABLE site_facts (
  site TEXT PRIMARY KEY,            -- '' for self-host
  facts TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Facts AI answers got wrong (Workers AI check against the fact sheet). NULL = not checked.
ALTER TABLE vis_results ADD COLUMN accuracy TEXT;
