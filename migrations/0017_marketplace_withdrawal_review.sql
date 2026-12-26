-- Marketplace withdrawal governance and auditable review fields.
PRAGMA foreign_keys = ON;

ALTER TABLE gke_marketplace_withdrawals ADD COLUMN reviewed_by_account_id TEXT REFERENCES accounts(id);
ALTER TABLE gke_marketplace_withdrawals ADD COLUMN reviewed_at TEXT;
ALTER TABLE gke_marketplace_withdrawals ADD COLUMN rejection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_market_withdrawals_review
ON gke_marketplace_withdrawals(withdrawal_status,requested_at);
