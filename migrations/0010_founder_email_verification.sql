-- One-time founder email verification challenges.
-- Only hashed one-time codes are stored; codes expire and are single-use.
ALTER TABLE accounts ADD COLUMN email_verified_at TEXT;

CREATE TABLE IF NOT EXISTS founder_email_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_founder_email_codes_email_created
  ON founder_email_codes(email, created_at);
CREATE INDEX IF NOT EXISTS idx_founder_email_codes_expiry
  ON founder_email_codes(expires_at);
