-- Additive operations release. Apply once after a verified backup. No member identifiers change.
CREATE TABLE IF NOT EXISTS ops_notifications (
 id TEXT PRIMARY KEY, membership_number TEXT NOT NULL, title TEXT NOT NULL,
 body TEXT NOT NULL, href TEXT NOT NULL, dedupe_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), read_at TEXT
);
CREATE INDEX IF NOT EXISTS ops_notifications_member ON ops_notifications(membership_number, created_at DESC);
CREATE TABLE IF NOT EXISTS ops_preferences (
 membership_number TEXT PRIMARY KEY, in_app INTEGER NOT NULL DEFAULT 1,
 telegram INTEGER NOT NULL DEFAULT 0, email INTEGER NOT NULL DEFAULT 0,
 reminders INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS ops_deliveries (
 id TEXT PRIMARY KEY, notification_id TEXT NOT NULL REFERENCES ops_notifications(id),
 channel TEXT NOT NULL CHECK(channel IN ('telegram','email')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','blocked','failed')),
 attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(notification_id,channel)
);
CREATE TABLE IF NOT EXISTS ops_audit (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL, project_id TEXT, action TEXT NOT NULL,
 entity_id TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ops_audit_project ON ops_audit(project_id, created_at DESC);
CREATE TRIGGER IF NOT EXISTS ops_audit_no_update BEFORE UPDATE ON ops_audit BEGIN SELECT RAISE(ABORT,'audit is append only'); END;
CREATE TRIGGER IF NOT EXISTS ops_audit_no_delete BEFORE DELETE ON ops_audit BEGIN SELECT RAISE(ABORT,'audit is append only'); END;
CREATE TABLE IF NOT EXISTS ops_saved_views (
 id TEXT PRIMARY KEY, membership_number TEXT NOT NULL, name TEXT NOT NULL,
 query TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'all', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ops_shifts (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 position_id TEXT REFERENCES positions(id) ON DELETE SET NULL, title TEXT NOT NULL,
 starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 999),
 location TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
 CHECK(ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS ops_shift_signups (
 id TEXT PRIMARY KEY, shift_id TEXT NOT NULL REFERENCES ops_shifts(id) ON DELETE CASCADE,
 membership_number TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('confirmed','waitlisted','cancelled')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(shift_id,membership_number)
);
-- Capacity and overlapping reservations are enforced inside SQLite, including concurrent requests.
CREATE TRIGGER IF NOT EXISTS ops_signup_capacity_insert BEFORE INSERT ON ops_shift_signups WHEN NEW.status='confirmed'
BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM ops_shift_signups WHERE shift_id=NEW.shift_id AND status='confirmed') >= (SELECT capacity FROM ops_shifts WHERE id=NEW.shift_id) THEN RAISE(ABORT,'shift_full') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ops_shift_signups a JOIN ops_shifts s ON s.id=a.shift_id JOIN ops_shifts n ON n.id=NEW.shift_id WHERE a.membership_number=NEW.membership_number AND a.status='confirmed' AND s.starts_at<n.ends_at AND s.ends_at>n.starts_at) THEN RAISE(ABORT,'shift_conflict') END;
END;
CREATE TRIGGER IF NOT EXISTS ops_signup_capacity_update BEFORE UPDATE OF status ON ops_shift_signups WHEN NEW.status='confirmed' AND OLD.status!='confirmed'
BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM ops_shift_signups WHERE shift_id=NEW.shift_id AND status='confirmed') >= (SELECT capacity FROM ops_shifts WHERE id=NEW.shift_id) THEN RAISE(ABORT,'shift_full') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM ops_shift_signups a JOIN ops_shifts s ON s.id=a.shift_id JOIN ops_shifts n ON n.id=NEW.shift_id WHERE a.membership_number=NEW.membership_number AND a.status='confirmed' AND a.id!=NEW.id AND s.starts_at<n.ends_at AND s.ends_at>n.starts_at) THEN RAISE(ABORT,'shift_conflict') END;
END;
CREATE TABLE IF NOT EXISTS ops_hours (
 id TEXT PRIMARY KEY, shift_id TEXT NOT NULL REFERENCES ops_shifts(id), membership_number TEXT NOT NULL,
 minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440), note TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewer TEXT, review_note TEXT NOT NULL DEFAULT '', submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
 reviewed_at TEXT, certificate_token TEXT NOT NULL UNIQUE, UNIQUE(shift_id,membership_number)
);
CREATE TABLE IF NOT EXISTS ops_forms (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '', fields TEXT NOT NULL DEFAULT '[]', version INTEGER NOT NULL DEFAULT 1,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','closed')),
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ops_form_submissions (
 id TEXT PRIMARY KEY, form_id TEXT NOT NULL REFERENCES ops_forms(id), membership_number TEXT NOT NULL,
 answers TEXT NOT NULL, form_snapshot TEXT NOT NULL, version INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(form_id,membership_number)
);
CREATE INDEX IF NOT EXISTS ops_hours_member ON ops_hours(membership_number,status);
CREATE INDEX IF NOT EXISTS ops_shifts_dates ON ops_shifts(starts_at,ends_at);
CREATE TABLE IF NOT EXISTS ops_mfa (
 membership_number TEXT PRIMARY KEY, secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0,
 expires_at INTEGER NOT NULL, last_counter INTEGER NOT NULL DEFAULT -1,
 failures INTEGER NOT NULL DEFAULT 0, blocked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ops_mfa_recovery (
 digest TEXT PRIMARY KEY, membership_number TEXT NOT NULL REFERENCES ops_mfa(membership_number) ON DELETE CASCADE,
 used_at TEXT
);
