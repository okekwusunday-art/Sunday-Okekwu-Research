-- GKE Global Network foundation.
-- This migration creates configuration and recordkeeping structures only.
-- No payment, FX, remittance, custody, crypto or payout route is activated.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS gke_country_profiles (
  country_code TEXT PRIMARY KEY CHECK(length(country_code)=2 AND country_code=upper(country_code)),
  country_name TEXT NOT NULL,
  local_currency TEXT NOT NULL CHECK(length(local_currency)=3 AND local_currency=upper(local_currency)),
  regulatory_status TEXT NOT NULL DEFAULT 'review_required' CHECK(regulatory_status IN ('review_required','approved_limited','approved')),
  customer_onboarding_enabled INTEGER NOT NULL DEFAULT 0 CHECK(customer_onboarding_enabled IN (0,1)),
  merchant_onboarding_enabled INTEGER NOT NULL DEFAULT 0 CHECK(merchant_onboarding_enabled IN (0,1)),
  checkout_enabled INTEGER NOT NULL DEFAULT 0 CHECK(checkout_enabled IN (0,1)),
  cross_border_payout_enabled INTEGER NOT NULL DEFAULT 0 CHECK(cross_border_payout_enabled IN (0,1)),
  personal_transfer_enabled INTEGER NOT NULL DEFAULT 0 CHECK(personal_transfer_enabled IN (0,1)),
  crypto_service_enabled INTEGER NOT NULL DEFAULT 0 CHECK(crypto_service_enabled IN (0,1)),
  legal_review_reference TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS gke_payment_providers (
  id TEXT PRIMARY KEY,
  provider_name TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK(provider_type IN ('payment_gateway','marketplace_psp','fx_provider','remittance_provider','bank_settlement','crypto_provider')),
  provider_status TEXT NOT NULL DEFAULT 'under_review' CHECK(provider_status IN ('under_review','approved','suspended','retired')),
  supported_countries_json TEXT NOT NULL DEFAULT '[]',
  supported_collection_currencies_json TEXT NOT NULL DEFAULT '[]',
  supported_payout_currencies_json TEXT NOT NULL DEFAULT '[]',
  licence_scope_reference TEXT,
  contract_reference TEXT,
  secrets_configured INTEGER NOT NULL DEFAULT 0 CHECK(secrets_configured IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS gke_payment_routes (
  id TEXT PRIMARY KEY,
  route_name TEXT NOT NULL,
  service_type TEXT NOT NULL CHECK(service_type IN ('commerce','personal_transfer','business_transfer','fx_conversion','crypto')),
  origin_country TEXT NOT NULL REFERENCES gke_country_profiles(country_code),
  destination_country TEXT NOT NULL REFERENCES gke_country_profiles(country_code),
  collection_currency TEXT NOT NULL,
  settlement_currency TEXT NOT NULL,
  collection_provider_id TEXT REFERENCES gke_payment_providers(id),
  settlement_provider_id TEXT REFERENCES gke_payment_providers(id),
  route_status TEXT NOT NULL DEFAULT 'disabled' CHECK(route_status IN ('disabled','testing','active','suspended')),
  legal_approval_reference TEXT,
  provider_approval_reference TEXT,
  minimum_amount_minor INTEGER CHECK(minimum_amount_minor IS NULL OR minimum_amount_minor>=0),
  maximum_amount_minor INTEGER CHECK(maximum_amount_minor IS NULL OR maximum_amount_minor>=0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(collection_currency=upper(collection_currency) AND length(collection_currency)=3),
  CHECK(settlement_currency=upper(settlement_currency) AND length(settlement_currency)=3)
);

CREATE TABLE IF NOT EXISTS gke_commission_policies (
  id TEXT PRIMARY KEY,
  service_type TEXT NOT NULL CHECK(service_type IN ('marketplace','commerce','personal_transfer','business_transfer','fx_conversion','crypto')),
  country_code TEXT REFERENCES gke_country_profiles(country_code),
  commission_basis TEXT NOT NULL DEFAULT 'gross_amount' CHECK(commission_basis IN ('gross_amount','post_provider_fee')),
  commission_percent TEXT NOT NULL DEFAULT '0',
  fixed_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(fixed_fee_minor>=0),
  fee_currency TEXT,
  policy_status TEXT NOT NULL DEFAULT 'draft' CHECK(policy_status IN ('draft','active','suspended')),
  effective_from TEXT,
  effective_until TEXT,
  approved_by TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gke_commission_policy_scope
ON gke_commission_policies(service_type,ifnull(country_code,'*'),policy_status);

CREATE TABLE IF NOT EXISTS gke_beneficiaries (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  beneficiary_type TEXT NOT NULL CHECK(beneficiary_type IN ('self','business','designated_beneficiary','estate_contact')),
  country_code TEXT NOT NULL REFERENCES gke_country_profiles(country_code),
  payout_currency TEXT NOT NULL CHECK(length(payout_currency)=3 AND payout_currency=upper(payout_currency)),
  encrypted_legal_name TEXT NOT NULL,
  encrypted_account_identifier TEXT,
  provider_token_reference TEXT,
  account_last_four TEXT,
  relationship_to_account_holder TEXT,
  verification_status TEXT NOT NULL DEFAULT 'not_submitted' CHECK(verification_status IN ('not_submitted','pending','verified','rejected','suspended','expired')),
  version_number INTEGER NOT NULL DEFAULT 1 CHECK(version_number>0),
  supersedes_beneficiary_id TEXT REFERENCES gke_beneficiaries(id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_beneficiary_account ON gke_beneficiaries(account_id,verification_status,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_verification_cases (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  beneficiary_id TEXT REFERENCES gke_beneficiaries(id),
  verification_scope TEXT NOT NULL CHECK(verification_scope IN ('individual','business','beneficiary','enhanced_due_diligence','estate_claim')),
  verification_provider TEXT,
  provider_case_reference TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','in_review','verified','rejected','expired','escalated')),
  reviewer_account_id TEXT REFERENCES accounts(id),
  decision_reason_code TEXT,
  evidence_storage_reference TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_verification_queue ON gke_verification_cases(review_status,created_at);

CREATE TABLE IF NOT EXISTS gke_settlement_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  beneficiary_id TEXT NOT NULL REFERENCES gke_beneficiaries(id),
  route_id TEXT REFERENCES gke_payment_routes(id),
  source_service TEXT NOT NULL CHECK(source_service IN ('commerce','personal_transfer','business_transfer','refund','adjustment')),
  source_reference TEXT NOT NULL,
  source_amount_minor INTEGER NOT NULL CHECK(source_amount_minor>0),
  source_currency TEXT NOT NULL CHECK(length(source_currency)=3),
  payout_amount_minor INTEGER CHECK(payout_amount_minor IS NULL OR payout_amount_minor>=0),
  payout_currency TEXT NOT NULL CHECK(length(payout_currency)=3),
  fx_rate TEXT,
  provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
  gke_commission_minor INTEGER NOT NULL DEFAULT 0 CHECK(gke_commission_minor>=0),
  settlement_status TEXT NOT NULL DEFAULT 'blocked' CHECK(settlement_status IN ('blocked','eligible','queued','submitted','processing','settled','failed','cancelled','reversed')),
  provider_reference TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  failure_code TEXT,
  submitted_at TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_settlement_queue ON gke_settlement_requests(settlement_status,created_at);

CREATE TABLE IF NOT EXISTS gke_personal_transfers (
  id TEXT PRIMARY KEY,
  sender_account_id TEXT NOT NULL REFERENCES accounts(id),
  recipient_beneficiary_id TEXT NOT NULL REFERENCES gke_beneficiaries(id),
  route_id TEXT REFERENCES gke_payment_routes(id),
  origin_country TEXT NOT NULL REFERENCES gke_country_profiles(country_code),
  destination_country TEXT NOT NULL REFERENCES gke_country_profiles(country_code),
  send_amount_minor INTEGER NOT NULL CHECK(send_amount_minor>0),
  send_currency TEXT NOT NULL CHECK(length(send_currency)=3),
  recipient_amount_minor INTEGER CHECK(recipient_amount_minor IS NULL OR recipient_amount_minor>=0),
  recipient_currency TEXT NOT NULL CHECK(length(recipient_currency)=3),
  quoted_fx_rate TEXT,
  provider_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(provider_fee_minor>=0),
  gke_commission_minor INTEGER NOT NULL DEFAULT 0 CHECK(gke_commission_minor>=0),
  transfer_status TEXT NOT NULL DEFAULT 'blocked' CHECK(transfer_status IN ('blocked','awaiting_funding','funded','compliance_review','approved','processing','completed','rejected','cancelled','refunded','disputed')),
  provider_reference TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  purpose_code TEXT,
  source_of_funds_status TEXT NOT NULL DEFAULT 'not_reviewed' CHECK(source_of_funds_status IN ('not_reviewed','pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_transfer_sender ON gke_personal_transfers(sender_account_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gke_transfer_status ON gke_personal_transfers(transfer_status,created_at);

CREATE TABLE IF NOT EXISTS gke_ledger_transactions (
  id TEXT PRIMARY KEY,
  transaction_type TEXT NOT NULL CHECK(transaction_type IN ('buyer_payment','provider_fee','platform_commission','publisher_payable','seller_payable','affiliate_payable','fx_conversion','remittance','payout','refund','chargeback','reserve','release','adjustment')),
  source_reference TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  transaction_status TEXT NOT NULL DEFAULT 'pending' CHECK(transaction_status IN ('pending','posted','reversed','void')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  posted_at TEXT
);

CREATE TABLE IF NOT EXISTS gke_ledger_entries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES gke_ledger_transactions(id),
  account_id TEXT REFERENCES accounts(id),
  ledger_account_code TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('debit','credit')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_ledger_entries_transaction ON gke_ledger_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_gke_ledger_entries_account ON gke_ledger_entries(account_id,currency,created_at);

CREATE TABLE IF NOT EXISTS gke_digital_asset_controls (
  asset_code TEXT PRIMARY KEY,
  asset_name TEXT NOT NULL,
  asset_status TEXT NOT NULL DEFAULT 'disabled' CHECK(asset_status IN ('disabled','under_review','approved_limited','active','suspended')),
  approved_payment_instrument INTEGER NOT NULL DEFAULT 0 CHECK(approved_payment_instrument IN (0,1)),
  custody_enabled INTEGER NOT NULL DEFAULT 0 CHECK(custody_enabled IN (0,1)),
  transfer_enabled INTEGER NOT NULL DEFAULT 0 CHECK(transfer_enabled IN (0,1)),
  country_scope_json TEXT NOT NULL DEFAULT '[]',
  provider_id TEXT REFERENCES gke_payment_providers(id),
  legal_approval_reference TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS gke_compliance_events (
  id TEXT PRIMARY KEY,
  account_id TEXT REFERENCES accounts(id),
  transfer_id TEXT REFERENCES gke_personal_transfers(id),
  settlement_id TEXT REFERENCES gke_settlement_requests(id),
  event_type TEXT NOT NULL CHECK(event_type IN ('sanctions_screening','aml_review','fraud_alert','limit_breach','beneficiary_change','dispute','suspicious_activity','regulatory_hold','manual_release')),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK(severity IN ('low','medium','high','critical')),
  event_status TEXT NOT NULL DEFAULT 'open' CHECK(event_status IN ('open','under_review','resolved','reported','false_positive')),
  reason_code TEXT NOT NULL,
  case_reference TEXT,
  resolved_by TEXT REFERENCES accounts(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_compliance_queue ON gke_compliance_events(event_status,severity,created_at);

INSERT INTO gke_country_profiles(country_code,country_name,local_currency)
VALUES ('NG','Nigeria','NGN'),('US','United States','USD'),('GB','United Kingdom','GBP')
ON CONFLICT(country_code) DO NOTHING;

INSERT INTO gke_commission_policies(id,service_type,commission_basis,commission_percent,policy_status)
VALUES ('gke-marketplace-default','marketplace','gross_amount','10','active')
ON CONFLICT(id) DO NOTHING;

INSERT INTO gke_commission_policies(id,service_type,commission_basis,commission_percent,policy_status)
VALUES ('gke-personal-transfer-proposed','personal_transfer','gross_amount','0','draft'),
       ('gke-commerce-proposed','commerce','gross_amount','0','draft'),
       ('gke-business-transfer-proposed','business_transfer','gross_amount','0','draft'),
       ('gke-fx-proposed','fx_conversion','post_provider_fee','0','draft'),
       ('gke-crypto-proposed','crypto','gross_amount','0','draft')
ON CONFLICT(id) DO NOTHING;

INSERT INTO gke_digital_asset_controls(asset_code,asset_name)
VALUES ('BTC','Bitcoin'),('USDC','USD Coin'),('USDT','Tether')
ON CONFLICT(asset_code) DO NOTHING;

INSERT INTO platform_settings(setting_key,setting_value)
VALUES ('gke_global_network_mode','design_only'),
       ('gke_personal_transfer_commission_percent','0'),
       ('gke_global_commerce_commission_percent','0'),
       ('gke_crypto_services_enabled','0')
ON CONFLICT(setting_key) DO NOTHING;
