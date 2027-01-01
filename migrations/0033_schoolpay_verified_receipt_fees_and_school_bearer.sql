-- SchoolPay verified-receipt service charges and school-borne Paystack processing fees.
-- Legacy assessment-based obligations and remittances are preserved for historical reconciliation.
PRAGMA foreign_keys = ON;

ALTER TABLE gke_school_bank_accounts ADD COLUMN settlement_bank_code TEXT;
ALTER TABLE gke_school_bank_accounts ADD COLUMN owner_authorized_at TEXT;
ALTER TABLE gke_school_bank_accounts ADD COLUMN owner_authorized_by TEXT REFERENCES accounts(id);
ALTER TABLE gke_school_bank_accounts ADD COLUMN provider_subaccount_id TEXT;
ALTER TABLE gke_school_bank_accounts ADD COLUMN paystack_subaccount_status TEXT NOT NULL DEFAULT 'not_created'
  CHECK(paystack_subaccount_status IN ('not_created','pending','verified','rejected','suspended'));

ALTER TABLE gke_school_payment_orders ADD COLUMN provider_fee_status TEXT NOT NULL DEFAULT 'pending'
  CHECK(provider_fee_status IN ('pending','confirmed','reconciliation_required'));
ALTER TABLE gke_school_payment_orders ADD COLUMN provider_channel TEXT;
ALTER TABLE gke_school_payment_orders ADD COLUMN fee_bearer TEXT NOT NULL DEFAULT 'school_subaccount'
  CHECK(fee_bearer='school_subaccount');
ALTER TABLE gke_school_payment_orders ADD COLUMN payer_account_id TEXT REFERENCES accounts(id);
ALTER TABLE gke_school_payment_orders ADD COLUMN term_id TEXT REFERENCES gke_school_terms(id);
ALTER TABLE gke_school_payment_orders ADD COLUMN provider_payload TEXT NOT NULL DEFAULT '{}';

ALTER TABLE gke_school_service_charge_receipts ADD COLUMN charge_basis TEXT NOT NULL DEFAULT 'legacy_assessment'
  CHECK(charge_basis IN ('legacy_assessment','verified_receipts'));

CREATE TABLE IF NOT EXISTS gke_school_service_charge_earnings (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES gke_students(id),
  term_id TEXT NOT NULL REFERENCES gke_school_terms(id),
  payment_entry_id TEXT NOT NULL UNIQUE REFERENCES gke_student_ledger_entries(id),
  payment_order_id TEXT UNIQUE REFERENCES gke_school_payment_orders(id),
  payment_source_reference TEXT NOT NULL,
  payment_amount_minor INTEGER NOT NULL CHECK(payment_amount_minor>0),
  rate_basis_points INTEGER NOT NULL DEFAULT 200 CHECK(rate_basis_points=200),
  service_charge_minor INTEGER NOT NULL CHECK(service_charge_minor>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  payment_channel TEXT NOT NULL,
  verification_source TEXT NOT NULL CHECK(verification_source IN ('school_confirmed','paystack_verified')),
  verified_by TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,payment_source_reference)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_earnings_term
  ON gke_school_service_charge_earnings(school_id,term_id,currency,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_earnings_student
  ON gke_school_service_charge_earnings(school_id,student_id,term_id);

CREATE INDEX IF NOT EXISTS idx_gke_school_payment_orders_subaccount
  ON gke_school_payment_orders(school_id,order_status,created_at DESC);
