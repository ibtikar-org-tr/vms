CREATE INDEX IF NOT EXISTS ops_notifications_retention ON ops_notifications(julianday(created_at));
-- Operational metadata only: prevent an expired attendance reminder from
-- being regenerated. No notification title or message is retained here.
CREATE TABLE IF NOT EXISTS ops_attendance_reminders (
 shift_id TEXT NOT NULL REFERENCES ops_shifts(id) ON DELETE CASCADE,
 membership_number TEXT NOT NULL,
 PRIMARY KEY(shift_id,membership_number)
);
