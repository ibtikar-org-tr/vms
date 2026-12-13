CREATE TABLE IF NOT EXISTS volunteer_hour_requests (
 shift_id TEXT NOT NULL REFERENCES ops_shifts(id), membership_number TEXT NOT NULL,
 requested_by TEXT NOT NULL, requested_at TEXT NOT NULL DEFAULT (datetime('now')),
 confirmation_id TEXT NOT NULL,
 PRIMARY KEY(shift_id,membership_number)
);
CREATE INDEX IF NOT EXISTS volunteer_hour_requests_confirmation ON volunteer_hour_requests(confirmation_id);
