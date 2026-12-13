CREATE TABLE IF NOT EXISTS volunteer_attendance (
 shift_id TEXT NOT NULL REFERENCES ops_shifts(id), membership_number TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('attended','absent')), marked_by TEXT NOT NULL,
 marked_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY(shift_id,membership_number)
);
CREATE TABLE IF NOT EXISTS absence_requests (
 id TEXT PRIMARY KEY, shift_id TEXT NOT NULL REFERENCES ops_shifts(id), membership_number TEXT NOT NULL,
 requested_by TEXT NOT NULL, requested_at TEXT NOT NULL DEFAULT (datetime('now')),
 deadline_at TEXT NOT NULL DEFAULT (datetime('now','+3 days')),
 reason TEXT, responded_at TEXT, status TEXT NOT NULL DEFAULT 'awaiting'
 CHECK(status IN ('awaiting','submitted','accepted','rejected','expired','corrected')),
 reviewed_by TEXT, reviewed_at TEXT, review_note TEXT NOT NULL DEFAULT '',
 UNIQUE(shift_id,membership_number)
);
CREATE INDEX IF NOT EXISTS absence_due ON absence_requests(status,deadline_at);
CREATE INDEX IF NOT EXISTS absence_member ON absence_requests(membership_number,status);
