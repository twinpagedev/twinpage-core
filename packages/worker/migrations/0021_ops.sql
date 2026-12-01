-- Hosted operations: when the hourly job last finished, when an alert was last emailed.
CREATE TABLE IF NOT EXISTS ops_state (
  name TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  detail TEXT
);
