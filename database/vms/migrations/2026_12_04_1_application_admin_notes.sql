CREATE TABLE IF NOT EXISTS application_admin_notes (
  id TEXT PRIMARY KEY,
  application_id TEXT REFERENCES position_applications(id) ON DELETE SET NULL,
  membership_number TEXT NOT NULL,
  author TEXT NOT NULL,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  note TEXT NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 1000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_application_admin_notes_member
  ON application_admin_notes(membership_number, created_at DESC);
