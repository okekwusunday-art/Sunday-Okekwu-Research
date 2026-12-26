-- GKE Marketplace financial controls. Apply with Wrangler D1 migrations.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS gke_marketplace_commission_tiers (
  id TEXT PRIMARY KEY,
  minimum_amount_minor INTEGER NOT NULL CHECK(minimum_amount_minor>=0),
  commission_percent TEXT NOT NULL CHECK(CAST(commission_percent AS REAL)>=0 AND CAST(commission_percent AS REAL)<=100),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK(currency='NGN'),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(currency,minimum_amount_minor)
);
INSERT INTO gke_marketplace_commission_tiers(id,minimum_amount_minor,commission_percent,currency,active)
VALUES ('ngn-under-200k',0,'5','NGN',1),
       ('ngn-200k-to-5m',20000000,'2','NGN',1),
       ('ngn-5m-plus',500000000,'1','NGN',1)
ON CONFLICT(currency,minimum_amount_minor) DO UPDATE SET commission_percent=excluded.commission_percent,active=1;

CREATE TABLE IF NOT EXISTS gke_marketplace_wallet_entries (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  order_id TEXT REFERENCES orders(id),
  entry_type TEXT NOT NULL CHECK(entry_type IN ('seller_sale_credit','withdrawal_hold','withdrawal_release','refund_debit','adjustment')),
  direction TEXT NOT NULL CHECK(direction IN ('credit','debit')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(currency='NGN'),
  entry_status TEXT NOT NULL DEFAULT 'posted' CHECK(entry_status IN ('pending','posted','reversed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_market_wallet_account ON gke_marketplace_wallet_entries(account_id,currency,entry_status,created_at);

CREATE TABLE IF NOT EXISTS gke_marketplace_withdrawals (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  beneficiary_id TEXT NOT NULL REFERENCES gke_beneficiaries(id),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK(currency='NGN'),
  withdrawal_status TEXT NOT NULL DEFAULT 'requested' CHECK(withdrawal_status IN ('requested','under_review','approved','submitted','paid','rejected','cancelled','failed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_reference TEXT,
  admin_note TEXT,
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_market_withdrawals_account ON gke_marketplace_withdrawals(account_id,requested_at DESC);

-- Only provider references and verification outcomes are stored. Never store raw NIN values here.
CREATE TABLE IF NOT EXISTS gke_identity_verifications (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  country_code TEXT NOT NULL CHECK(country_code='NG'),
  document_type TEXT NOT NULL CHECK(document_type='NIN'),
  provider_name TEXT,
  provider_case_reference TEXT,
  verification_status TEXT NOT NULL DEFAULT 'not_started' CHECK(verification_status IN ('not_started','pending','verified','rejected','expired','manual_review')),
  consent_at TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(account_id,country_code,document_type)
);
CREATE INDEX IF NOT EXISTS idx_identity_verification_account ON gke_identity_verifications(account_id,verification_status);

-- Retire the earlier flat 10% marketplace policy. Tiered policy is now authoritative.
UPDATE gke_commission_policies SET policy_status='suspended',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='gke-marketplace-default' AND service_type='marketplace';
