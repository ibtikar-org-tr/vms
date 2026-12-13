CREATE TABLE IF NOT EXISTS ops_form_guest_submissions (
 id TEXT PRIMARY KEY, form_id TEXT NOT NULL REFERENCES ops_forms(id),
 guest_name TEXT NOT NULL, submission_key TEXT NOT NULL, rate_key TEXT NOT NULL,
 answers TEXT NOT NULL, form_snapshot TEXT NOT NULL, version INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(form_id,submission_key)
);
CREATE INDEX IF NOT EXISTS guest_forms_order ON ops_form_guest_submissions(form_id,created_at DESC);
CREATE INDEX IF NOT EXISTS guest_forms_rate ON ops_form_guest_submissions(rate_key,created_at);
