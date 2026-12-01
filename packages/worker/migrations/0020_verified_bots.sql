-- Bot verification: 1 = IP on the company's published list, 0 = not on it (spoofed or new range), NULL = no list.
-- The IP itself is never stored.
ALTER TABLE hits ADD COLUMN verified INTEGER;
