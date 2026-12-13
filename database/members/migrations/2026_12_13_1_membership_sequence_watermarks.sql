-- Aggregate allocation metadata replaces permanent per-account ID reservations.
CREATE TABLE IF NOT EXISTS membership_sequence_watermarks (
 prefix TEXT PRIMARY KEY,
 last_sequence INTEGER NOT NULL CHECK(last_sequence>=0)
);
CREATE TRIGGER IF NOT EXISTS prevent_membership_sequence_reuse BEFORE INSERT ON users
WHEN EXISTS(
 SELECT 1 FROM membership_sequence_watermarks s
 WHERE substr(NEW.membership_number,1,length(s.prefix))=s.prefix
 AND length(NEW.membership_number)>length(s.prefix)
 AND substr(NEW.membership_number,length(s.prefix)+1) NOT GLOB '*[^0-9]*'
 AND CAST(substr(NEW.membership_number,length(s.prefix)+1) AS INTEGER)<=s.last_sequence
)
BEGIN SELECT RAISE(ABORT,'membership_number_retired'); END;
