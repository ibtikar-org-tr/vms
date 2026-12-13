CREATE TABLE IF NOT EXISTS assembly_announcement_in_app (
 announcement_id TEXT PRIMARY KEY REFERENCES assembly_announcements(id),
 cursor TEXT NOT NULL DEFAULT '', recipient_count INTEGER NOT NULL DEFAULT 0,
 delivered_at TEXT
);
