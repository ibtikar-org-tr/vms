CREATE TABLE IF NOT EXISTS mobile_push_devices (
  device_id TEXT PRIMARY KEY,
  membership_number TEXT NOT NULL,
  platform TEXT NOT NULL CHECK(platform IN ('android','ios')),
  token TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(platform,token)
);
CREATE INDEX IF NOT EXISTS idx_mobile_push_member ON mobile_push_devices(membership_number,enabled);
CREATE TABLE IF NOT EXISTS mobile_push_deliveries (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL REFERENCES ops_notifications(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES mobile_push_devices(device_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(notification_id,device_id)
);
CREATE INDEX IF NOT EXISTS idx_mobile_push_outbox ON mobile_push_deliveries(status,updated_at);
