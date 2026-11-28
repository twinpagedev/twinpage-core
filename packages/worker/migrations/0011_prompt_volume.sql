-- AI search volume per tracked question (via a short topic keyword), refreshed monthly.
ALTER TABLE vis_prompts ADD COLUMN keyword TEXT;
ALTER TABLE vis_prompts ADD COLUMN volume INTEGER;
ALTER TABLE vis_prompts ADD COLUMN volume_at INTEGER;
