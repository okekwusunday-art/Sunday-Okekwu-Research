-- GKE account telephone verification.
-- Phone numbers are stored in E.164 format. OTPs are hashed and never stored in plaintext.
ALTER TABLE accounts ADD COLUMN phone_e164 TEXT;
ALTER TABLE accounts ADD COLUMN phone_verified_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_phone_e164
ON accounts(phone_e164) WHERE phone_e164 IS NOT NULL;

CREATE TABLE IF NOT EXISTS phone_verification_challenges (
  id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0 AND attempts<=5),
  provider_message_reference TEXT,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_phone_challenges_phone_created
ON phone_verification_challenges(phone_e164,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_phone_challenges_ip_created
ON phone_verification_challenges(request_fingerprint,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_phone_challenges_expiry
ON phone_verification_challenges(expires_at);
