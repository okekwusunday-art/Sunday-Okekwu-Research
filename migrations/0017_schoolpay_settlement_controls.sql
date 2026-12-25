-- SchoolPay operational extension: school collection accounts, idempotent checkout metadata,
-- provider settlements and dispute workflow. No payment deadlines are introduced.
PRAGMA foreign_keys = ON;

ALTER TABLE gke_school_payment_orders ADD COLUMN idempotency_key TEXT;
ALTER TABLE gke_school_payment_orders ADD COLUMN authorization_url TEXT NOT NULL DEFAULT '';
ALTER TABLE gke_school_payment_orders ADD COLUMN provider_access_code TEXT NOT NULL DEFAULT '';
ALTER TABLE gke_school_payment_orders ADD COLUMN provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0);
ALTER TABLE gke_school_payment_orders ADD COLUMN school_net_minor INTEGER CHECK(school_net_minor IS NULL OR school_net_minor>=0);
ALTER TABLE gke_school_payment_orders ADD COLUMN initiated_by TEXT REFERENCES accounts(id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gke_school_order_idempotency ON gke_school_payment_orders(idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS gke_school_bank_accounts (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  provider_name TEXT NOT NULL,
  provider_recipient_code TEXT,
  encrypted_account_reference TEXT,
  masked_account_number TEXT,
  account_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK(length(currency)=3 AND currency=upper(currency)),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','verified','rejected','suspended')),
  is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)),
  version_number INTEGER NOT NULL DEFAULT 1 CHECK(version_number>0),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_bank_accounts ON gke_school_bank_accounts(school_id,verification_status,is_active);

CREATE TABLE IF NOT EXISTS gke_school_settlements (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  provider_name TEXT NOT NULL,
  provider_settlement_reference TEXT UNIQUE,
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  gross_amount_minor INTEGER NOT NULL CHECK(gross_amount_minor>=0),
  provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
  net_amount_minor INTEGER NOT NULL CHECK(net_amount_minor>=0),
  settlement_status TEXT NOT NULL DEFAULT 'pending' CHECK(settlement_status IN ('pending','processing','settled','failed','reversed','exception')),
  expected_settlement_at TEXT,
  settled_at TEXT,
  reconciliation_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_settlements ON gke_school_settlements(school_id,settlement_status,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_school_disputes (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  student_id TEXT REFERENCES gke_students(id),
  payment_order_id TEXT REFERENCES gke_school_payment_orders(id),
  raised_by_type TEXT NOT NULL CHECK(raised_by_type IN ('parent_guardian','school_staff','provider')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  dispute_status TEXT NOT NULL DEFAULT 'open' CHECK(dispute_status IN ('open','in_review','awaiting_evidence','resolved','rejected','closed')),
  resolution_note TEXT NOT NULL DEFAULT '',
  assigned_to TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gke_school_disputes ON gke_school_disputes(school_id,dispute_status,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_school_fee_adjustments (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  student_id TEXT NOT NULL REFERENCES gke_students(id),
  assessment_id TEXT NOT NULL REFERENCES gke_student_fee_assessments(id),
  adjustment_type TEXT NOT NULL CHECK(adjustment_type IN ('discount','scholarship','waiver','credit','correction','reversal')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
