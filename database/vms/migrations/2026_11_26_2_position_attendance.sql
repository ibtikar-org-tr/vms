CREATE TABLE IF NOT EXISTS position_schedule_dates (
 position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
 volunteer_date TEXT NOT NULL, shift_id TEXT NOT NULL UNIQUE REFERENCES ops_shifts(id),
 PRIMARY KEY(position_id,volunteer_date)
);
CREATE TABLE IF NOT EXISTS volunteer_restrictions (
 id TEXT PRIMARY KEY, membership_number TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id),
 shift_id TEXT NOT NULL REFERENCES ops_shifts(id), reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 1000),
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), cleared_by TEXT,cleared_at TEXT,clear_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS active_volunteer_restriction ON volunteer_restrictions(shift_id,membership_number) WHERE active=1;
CREATE INDEX IF NOT EXISTS volunteer_restriction_member ON volunteer_restrictions(membership_number,active);
