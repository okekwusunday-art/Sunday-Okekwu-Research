-- GKE AI Operator: dedicated, least-privilege service identities.
-- Safe to apply where the table was previously provisioned directly in D1.
CREATE TABLE IF NOT EXISTS ai_operator_tokens (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT 'GKE AI Operator',
  permissions_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by_account_id TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_operator_tokens_active_expiry
  ON ai_operator_tokens(active, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_operator_tokens_creator
  ON ai_operator_tokens(created_by_account_id, created_at);
