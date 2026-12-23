-- Upgrade populated databases only. A fresh seed assigns its own stable IDs.
INSERT INTO categories (name)
SELECT 'Other' WHERE EXISTS (SELECT 1 FROM demo_seed WHERE version = 1)
ON CONFLICT(name) DO NOTHING;
