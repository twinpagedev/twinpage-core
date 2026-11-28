-- Hosted: the market a site is tracked in (DataForSEO location code + language) for
-- Google AI Overviews / AI Mode, AI search volume and the Business Profile check.
ALTER TABLE tenants ADD COLUMN vis_location INTEGER;
ALTER TABLE tenants ADD COLUMN vis_language TEXT;
