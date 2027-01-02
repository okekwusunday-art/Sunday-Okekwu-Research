-- SchoolPay instalment acceptance, allocation and multiple GKE remittance beneficiaries.
PRAGMA foreign_keys = ON;

ALTER TABLE gke_school_service_charge_schedules ADD COLUMN owner_accepted_at TEXT;
ALTER TABLE gke_school_service_charge_schedules ADD COLUMN owner_accepted_by TEXT REFERENCES accounts(id);
ALTER TABLE gke_school_service_charge_schedules ADD COLUMN accepted_terms_version TEXT;

ALTER TABLE gke_school_service_charge_receipts ADD COLUMN instalment_number INTEGER CHECK(instalment_number BETWEEN 1 AND 3);
ALTER TABLE gke_school_service_charge_receipts ADD COLUMN beneficiary_id TEXT;
ALTER TABLE gke_school_service_charge_receipts ADD COLUMN beneficiary_bank_name TEXT;
ALTER TABLE gke_school_service_charge_receipts ADD COLUMN beneficiary_account_name TEXT;
ALTER TABLE gke_school_service_charge_receipts ADD COLUMN beneficiary_account_masked TEXT;

CREATE TABLE IF NOT EXISTS gke_service_charge_beneficiaries (
  id TEXT PRIMARY KEY,
  display_label TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_name TEXT NOT NULL,
  encrypted_account_number TEXT NOT NULL,
  masked_account_number TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK(length(currency)=3 AND currency=upper(currency)),
  beneficiary_status TEXT NOT NULL DEFAULT 'active' CHECK(beneficiary_status IN ('active','inactive')),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_beneficiary_status
  ON gke_service_charge_beneficiaries(beneficiary_status,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_gke_service_charge_receipt_instalment
  ON gke_school_service_charge_receipts(school_id,term_id,instalment_number,receipt_status);
