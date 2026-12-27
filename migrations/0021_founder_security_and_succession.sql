-- Founder-only authentication controls and succession register.
-- Never store raw NIN values, OTP values, PINs, passkey private keys or recovery secrets.
CREATE TABLE IF NOT EXISTS founder_security_settings (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  phone_e164 TEXT,
  phone_verified_at TEXT,
  pin_salt TEXT,
  pin_hash TEXT,
  pin_iterations INTEGER NOT NULL DEFAULT 310000,
  identity_provider TEXT,
  identity_reference TEXT,
  identity_verified_at TEXT,
  identity_last_verified_at TEXT,
  enrollment_completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS founder_trusted_devices (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key_cose TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  device_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','trusted','revoked')),
  identity_verified_at TEXT,
  phone_verified_at TEXT,
  pin_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_founder_devices_account_status
  ON founder_trusted_devices(account_id,status);

CREATE TABLE IF NOT EXISTS founder_auth_challenges (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES founder_trusted_devices(id) ON DELETE CASCADE,
  challenge_hash TEXT NOT NULL,
  flow_type TEXT NOT NULL CHECK(flow_type IN ('new_device','returning_device','step_up','recovery')),
  completed_factors TEXT NOT NULL DEFAULT '[]',
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0 AND attempts <= 5),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_challenges_account_created
  ON founder_auth_challenges(account_id,created_at DESC);

CREATE TABLE IF NOT EXISTS founder_recovery_codes (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_recovery_codes_account
  ON founder_recovery_codes(account_id,used_at);

CREATE TABLE IF NOT EXISTS founder_family_successors (
  id TEXT PRIMARY KEY,
  founder_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  legal_name TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK(relationship IN ('spouse','child','other')),
  succession_role TEXT NOT NULL CHECK(succession_role IN ('primary_successor','alternate_successor','beneficiary')),
  contact_email TEXT,
  contact_phone TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK(verification_status IN ('unverified','identity_verified','review_pending','approved','rejected')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_successors_founder
  ON founder_family_successors(founder_account_id,created_at);

CREATE TABLE IF NOT EXISTS founder_succession_events (
  id TEXT PRIMARY KEY,
  founder_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  successor_id TEXT REFERENCES founder_family_successors(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('notice_received','documents_submitted','legal_review_started','approved','rejected','credentials_transferred','founder_sessions_revoked')),
  reviewer_reference TEXT,
  event_metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_succession_events_founder
  ON founder_succession_events(founder_account_id,created_at);
