-- SchoolPay simplified Nigerian owner and payment-account onboarding.
-- NIN and bank account numbers are encrypted by the Worker before insertion.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gke_school_owner_verifications (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 owner_account_id TEXT NOT NULL REFERENCES accounts(id), owner_full_name TEXT NOT NULL, owner_phone TEXT NOT NULL,
 encrypted_nin TEXT NOT NULL, masked_nin TEXT NOT NULL,
 verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','in_progress','verified','manual_review','mismatch','rejected','provider_unavailable')),
 verification_provider TEXT NOT NULL DEFAULT '', provider_reference TEXT, verified_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(school_id)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_owner_verification ON gke_school_owner_verifications(school_id,verification_status);
CREATE TABLE IF NOT EXISTS gke_school_payment_accounts (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 account_purpose TEXT NOT NULL CHECK(account_purpose IN ('direct_transfer','online_settlement','service_charge_debit')),
 bank_name TEXT NOT NULL, bank_code TEXT NOT NULL DEFAULT '', encrypted_account_reference TEXT NOT NULL,
 masked_account_number TEXT NOT NULL, account_name TEXT NOT NULL,
 currency TEXT NOT NULL DEFAULT 'NGN' CHECK(length(currency)=3 AND currency=upper(currency)),
 account_selection TEXT NOT NULL DEFAULT 'primary',
 verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','verified','rejected','suspended','provider_unavailable')),
 is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)), created_by TEXT NOT NULL REFERENCES accounts(id),
 verified_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_payment_accounts ON gke_school_payment_accounts(school_id,account_purpose,verification_status);
CREATE TABLE IF NOT EXISTS gke_school_service_charge_mandates (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 payment_account_id TEXT NOT NULL REFERENCES gke_school_payment_accounts(id),
 provider_name TEXT NOT NULL DEFAULT 'not_selected',
 mandate_status TEXT NOT NULL DEFAULT 'awaiting_provider_selection'
 CHECK(mandate_status IN ('awaiting_provider_selection','provider_setup_required','request_queued','sent_to_provider','awaiting_owner_authorisation','authorised','rejected','cancelled','provider_unavailable')),
 owner_consent_at TEXT NOT NULL, owner_consent_by TEXT NOT NULL REFERENCES accounts(id),
 provider_reference TEXT, provider_authorised_at TEXT, last_provider_message TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(school_id)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_mandates ON gke_school_service_charge_mandates(mandate_status,created_at DESC);
