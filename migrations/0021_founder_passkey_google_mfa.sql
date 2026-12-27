-- Founder authentication assurance: platform passkey first, Google identity second.
-- Existing sessions remain unverified and cannot access Founder administration.
ALTER TABLE auth_sessions ADD COLUMN founder_mfa_verified INTEGER NOT NULL DEFAULT 0 CHECK(founder_mfa_verified IN (0,1));

CREATE TABLE IF NOT EXISTS founder_passkeys (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  credential_public_key TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '[]',
  device_type TEXT NOT NULL DEFAULT 'unknown',
  backed_up INTEGER NOT NULL DEFAULT 0 CHECK(backed_up IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_founder_passkeys_account ON founder_passkeys(account_id);

CREATE TABLE IF NOT EXISTS founder_auth_flows (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('register','authenticate')),
  origin TEXT NOT NULL,
  rp_id TEXT NOT NULL,
  passkey_verified INTEGER NOT NULL DEFAULT 0 CHECK(passkey_verified IN (0,1)),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_auth_flows_expiry ON founder_auth_flows(expires_at);
