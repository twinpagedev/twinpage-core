-- Hosted: opt-in WebMCP script on the customer's pages.
ALTER TABLE tenants ADD COLUMN webmcp INTEGER NOT NULL DEFAULT 0;
