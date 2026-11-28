-- Hosted: Slack / Teams / generic webhook for alerts, reports and enquiries.
ALTER TABLE tenants ADD COLUMN webhook_url TEXT;
-- Question variants: ask as a persona and/or from a city.
ALTER TABLE vis_prompts ADD COLUMN persona TEXT;
ALTER TABLE vis_prompts ADD COLUMN city TEXT;
