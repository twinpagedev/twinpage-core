-- Enquiries AI agents sent through the site's agent endpoint (MCP "contact" tool).
-- Kept 90 days; the owner is emailed each one.
CREATE TABLE agent_leads (
  id INTEGER PRIMARY KEY,
  site TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  agent TEXT                        -- client name the agent reported, if any
);
CREATE INDEX agent_leads_site_ts ON agent_leads(site, ts);
