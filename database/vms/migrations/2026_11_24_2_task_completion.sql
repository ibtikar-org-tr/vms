-- Additive: task completion reports are separate from shift attendance hours.
CREATE TABLE IF NOT EXISTS task_completion_reports (
 task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
 membership_number TEXT NOT NULL,
 minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 60000),
 note TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
 reviewer TEXT, review_note TEXT NOT NULL DEFAULT '', reviewed_at TEXT
);
