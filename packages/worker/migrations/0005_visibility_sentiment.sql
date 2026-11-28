-- How each answer describes you and your competitors (Workers AI rating).
-- JSON: {"<brand>": {"s": "positive"|"neutral"|"negative", "why": "..."}}, key "You" for the site itself.
-- "{}" = rated, nothing named. NULL = not rated yet.
ALTER TABLE vis_results ADD COLUMN sentiment TEXT;
