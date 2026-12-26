-- upgrade

ALTER TABLE events ADD COLUMN salon VARCHAR(100)

ALTER TABLE events DROP COLUMN duration

-- rollback

ALTER TABLE events ADD COLUMN duration INTEGER

ALTER TABLE events DROP COLUMN salon
