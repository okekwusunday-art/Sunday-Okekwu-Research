-- Rate-limit parent student-code lookups. IP fingerprints are hashed and expire operationally.
CREATE TABLE IF NOT EXISTS gke_schoolpay_parent_access_limits (
  ip_hash TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK(failed_attempts>=0),
  window_started_at TEXT NOT NULL,
  blocked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_schoolpay_parent_access_blocked
ON gke_schoolpay_parent_access_limits(blocked_until);
