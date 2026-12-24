-- Founder first-administrator setup uses short-lived email codes, never a browser-supplied owner token.
-- Only code/grant hashes are stored. Raw codes and grants are never persisted.
CREATE TABLE IF NOT EXISTS founder_email_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  requester_hash TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  grant_hash TEXT,
  grant_expires_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_email_codes_rate
  ON founder_email_codes(email, created_at);
CREATE INDEX IF NOT EXISTS idx_founder_email_codes_requester
  ON founder_email_codes(requester_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_founder_email_codes_expiry
  ON founder_email_codes(expires_at);

-- A singleton lock prevents two concurrent first-admin requests from creating separate founders.
CREATE TABLE IF NOT EXISTS founder_setup_lock (
  lock_id TEXT PRIMARY KEY CHECK (lock_id = 'founder'),
  account_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
