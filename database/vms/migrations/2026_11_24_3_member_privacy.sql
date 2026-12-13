CREATE TABLE IF NOT EXISTS member_privacy (
 membership_number TEXT PRIMARY KEY,
 phone_public INTEGER NOT NULL DEFAULT 0 CHECK(phone_public IN (0,1)),
 email_public INTEGER NOT NULL DEFAULT 0 CHECK(email_public IN (0,1)),
 photo_public INTEGER NOT NULL DEFAULT 1 CHECK(photo_public IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
