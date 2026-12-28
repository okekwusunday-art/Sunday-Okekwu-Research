-- GKE SchoolPay receipts and affiliate commission ledger.
-- A school referral is attributed at school registration. Commission is earned only
-- after a GKE administrator independently confirms cleared funds received by GKE.
PRAGMA foreign_keys = ON;
ALTER TABLE gke_schools ADD COLUMN affiliate_account_id TEXT REFERENCES accounts(id);
ALTER TABLE gke_schools ADD COLUMN affiliate_referral_code TEXT;
CREATE INDEX IF NOT EXISTS idx_gke_schools_affiliate ON gke_schools(affiliate_account_id,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_school_service_charge_receipts (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  term_id TEXT NOT NULL REFERENCES gke_school_terms(id),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  payer_reference TEXT NOT NULL,
  payment_channel TEXT NOT NULL DEFAULT 'bank_transfer' CHECK(payment_channel IN ('bank_transfer','pos','other')),
  evidence_note TEXT NOT NULL DEFAULT '',
  receipt_status TEXT NOT NULL DEFAULT 'pending' CHECK(receipt_status IN ('pending','verified','rejected')),
  submitted_by TEXT NOT NULL REFERENCES accounts(id),
  reviewed_by TEXT REFERENCES accounts(id),
  reviewed_at TEXT,
  gke_bank_reference TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,payer_reference)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_receipts_status ON gke_school_service_charge_receipts(receipt_status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gke_school_receipts_school_term ON gke_school_service_charge_receipts(school_id,term_id,currency);

CREATE TABLE IF NOT EXISTS gke_affiliate_commissions (
  id TEXT PRIMARY KEY,
  affiliate_account_id TEXT NOT NULL REFERENCES accounts(id),
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  receipt_id TEXT NOT NULL UNIQUE REFERENCES gke_school_service_charge_receipts(id),
  commission_rate_basis_points INTEGER NOT NULL DEFAULT 500 CHECK(commission_rate_basis_points=500),
  commission_base_minor INTEGER NOT NULL CHECK(commission_base_minor>0),
  commission_minor INTEGER NOT NULL CHECK(commission_minor>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  commission_status TEXT NOT NULL DEFAULT 'payable' CHECK(commission_status IN ('payable','paid','reversed')),
  payout_reference TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_affiliate_commission_account ON gke_affiliate_commissions(affiliate_account_id,commission_status,created_at DESC);
