-- GKE SchoolPay: exact-amount service-charge settlement plans and debit mandate controls.
-- GKE calculates the 2% obligation. Paystack may only collect the exact scheduled instalment
-- after a verified active mandate and provider approval of Direct Debit + split compatibility.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gke_school_debit_mandates (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 provider TEXT NOT NULL DEFAULT 'paystack' CHECK(provider='paystack'),
 provider_mandate_reference TEXT NOT NULL UNIQUE, authorization_code_encrypted TEXT,
 customer_email TEXT NOT NULL, provider_customer_id TEXT, bank_name TEXT, account_last_four TEXT,
 mandate_status TEXT NOT NULL DEFAULT 'pending' CHECK(mandate_status IN ('pending','active','inactive','revoked','failed')),
 currency TEXT NOT NULL DEFAULT 'NGN' CHECK(currency='NGN'), authorised_at TEXT, last_verified_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_debit_mandates ON gke_school_debit_mandates(school_id,mandate_status,updated_at DESC);
CREATE TABLE IF NOT EXISTS gke_school_service_charge_plans (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 term_id TEXT NOT NULL REFERENCES gke_school_terms(id), currency TEXT NOT NULL CHECK(currency='NGN'),
 approved_obligation_minor INTEGER NOT NULL CHECK(approved_obligation_minor>=0),
 previously_verified_minor INTEGER NOT NULL DEFAULT 0 CHECK(previously_verified_minor>=0),
 plan_total_minor INTEGER NOT NULL CHECK(plan_total_minor>=0),
 affiliate_account_id TEXT REFERENCES accounts(id),
 affiliate_rate_basis_points INTEGER NOT NULL DEFAULT 0 CHECK(affiliate_rate_basis_points IN (0,500)),
 mandate_id TEXT REFERENCES gke_school_debit_mandates(id),
 plan_status TEXT NOT NULL DEFAULT 'awaiting_mandate' CHECK(plan_status IN ('awaiting_mandate','awaiting_provider','scheduled','paused','completed','cancelled')),
 approved_by TEXT NOT NULL REFERENCES accounts(id),
 approved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(school_id,term_id,currency), CHECK(plan_total_minor+previously_verified_minor<=approved_obligation_minor)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_plans ON gke_school_service_charge_plans(school_id,plan_status,term_id);
CREATE TABLE IF NOT EXISTS gke_school_service_charge_instalments (
 id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES gke_school_service_charge_plans(id) ON DELETE CASCADE,
 school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 term_id TEXT NOT NULL REFERENCES gke_school_terms(id),
 instalment_number INTEGER NOT NULL CHECK(instalment_number BETWEEN 1 AND 3),
 percentage_basis_points INTEGER NOT NULL CHECK(percentage_basis_points IN (5000,3000,2000)),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), due_on TEXT NOT NULL,
 instalment_status TEXT NOT NULL DEFAULT 'scheduled' CHECK(instalment_status IN ('scheduled','due','processing','paid','failed','cancelled')),
 provider_reference TEXT NOT NULL UNIQUE, provider_transaction_id TEXT, paid_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(plan_id,instalment_number)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_instalments_due ON gke_school_service_charge_instalments(instalment_status,due_on,school_id);
CREATE TABLE IF NOT EXISTS gke_school_debit_attempts (
 id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 plan_id TEXT NOT NULL REFERENCES gke_school_service_charge_plans(id),
 instalment_id TEXT NOT NULL REFERENCES gke_school_service_charge_instalments(id),
 provider TEXT NOT NULL DEFAULT 'paystack' CHECK(provider='paystack'),
 idempotency_key TEXT NOT NULL UNIQUE, requested_amount_minor INTEGER NOT NULL CHECK(requested_amount_minor>=0),
 currency TEXT NOT NULL DEFAULT 'NGN' CHECK(currency='NGN'),
 attempt_status TEXT NOT NULL DEFAULT 'prepared' CHECK(attempt_status IN ('prepared','submitted','successful','failed','reversed')),
 provider_reference TEXT, provider_transaction_id TEXT, response_code TEXT, response_message TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gke_school_debit_attempts_instalment ON gke_school_debit_attempts(instalment_id,created_at DESC);

-- Affiliate payout subaccounts are provisioned only after affiliate identity and bank details are verified.
CREATE TABLE IF NOT EXISTS gke_schoolpay_affiliate_subaccounts (
 id TEXT PRIMARY KEY,
 affiliate_account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
 paystack_subaccount_code TEXT NOT NULL UNIQUE,
 verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','active','suspended','rejected')),
 verified_by TEXT REFERENCES accounts(id),
 verified_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_schoolpay_affiliate_subaccounts_status
 ON gke_schoolpay_affiliate_subaccounts(verification_status,affiliate_account_id);

-- Reconciliation record for the affiliate share of an automatically collected instalment.
CREATE TABLE IF NOT EXISTS gke_schoolpay_affiliate_split_records (
 id TEXT PRIMARY KEY,
 school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 plan_id TEXT NOT NULL REFERENCES gke_school_service_charge_plans(id) ON DELETE CASCADE,
 instalment_id TEXT NOT NULL UNIQUE REFERENCES gke_school_service_charge_instalments(id) ON DELETE CASCADE,
 affiliate_account_id TEXT NOT NULL REFERENCES accounts(id),
 paystack_subaccount_code TEXT NOT NULL,
 service_charge_collected_minor INTEGER NOT NULL CHECK(service_charge_collected_minor>0),
 affiliate_share_basis_points INTEGER NOT NULL DEFAULT 500 CHECK(affiliate_share_basis_points=500),
 affiliate_share_minor INTEGER NOT NULL CHECK(affiliate_share_minor>=0),
 currency TEXT NOT NULL DEFAULT 'NGN' CHECK(currency='NGN'),
 paystack_transaction_id TEXT,
 split_status TEXT NOT NULL DEFAULT 'awaiting_provider_confirmation' CHECK(split_status IN ('awaiting_provider_confirmation','provider_confirmed','reconciliation_required','reversed')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_schoolpay_affiliate_split_records ON gke_schoolpay_affiliate_split_records(affiliate_account_id,split_status,created_at DESC);
