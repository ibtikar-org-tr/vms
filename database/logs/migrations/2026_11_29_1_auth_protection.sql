CREATE TABLE IF NOT EXISTS auth_attempt_buckets (
  bucket TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_attempt_expiry ON auth_attempt_buckets(started_at);
CREATE TABLE IF NOT EXISTS operations_job_health (
  name TEXT PRIMARY KEY,
  last_started_at TEXT,
  last_succeeded_at TEXT,
  last_failed_at TEXT
);
