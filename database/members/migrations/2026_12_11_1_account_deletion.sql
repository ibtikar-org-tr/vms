CREATE TABLE IF NOT EXISTS account_deletion_jobs (
 membership_number TEXT PRIMARY KEY,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','completed')),
 requested_at TEXT NOT NULL DEFAULT (datetime('now')),
 completed_at TEXT
);
CREATE TRIGGER IF NOT EXISTS prevent_retired_membership_reuse BEFORE INSERT ON users
WHEN EXISTS(SELECT 1 FROM account_deletion_jobs WHERE membership_number=NEW.membership_number)
BEGIN SELECT RAISE(ABORT,'membership_number_retired'); END;
