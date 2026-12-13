CREATE TABLE IF NOT EXISTS member_feedback (
 id TEXT PRIMARY KEY, membership_number TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('bug','idea','feedback')),
 subject TEXT NOT NULL, description TEXT NOT NULL, page_path TEXT NOT NULL DEFAULT '',
 steps TEXT NOT NULL DEFAULT '', expected TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','resolved','dismissed')),
 admin_note TEXT NOT NULL DEFAULT '', updated_by TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS feedback_inbox ON member_feedback(status,created_at DESC);
CREATE INDEX IF NOT EXISTS feedback_rate ON member_feedback(membership_number,created_at);
