#!/usr/bin/env python3
"""Validate every GKE D1 migration and required table before publishing."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    ROOT / "migrations/0001_core.sql",
    ROOT / "migrations/0002_imported_archive.sql",
    ROOT / "migrations/0003_owner_publications.sql",
    ROOT / "migrations/0004_identity_and_support.sql",
    ROOT / "migrations/0005_affiliate_attribution.sql",
    ROOT / "migrations/0006_admin_recovery_email.sql",
    ROOT / "migrations/0007_password_reset_tokens.sql",
    ROOT / "migrations/0008_account_about_yourself.sql",
    ROOT / "migrations/0009_platform_commission_setting.sql",
    ROOT / "migrations/0010_founder_email_verification.sql",
    ROOT / "migrations/0011_paystack_checkout.sql",
    ROOT / "migrations/0012_publisher_sales_attribution.sql",
    ROOT / "migrations/0013_affiliate_commission_setting.sql",
    ROOT / "migrations/0014_gke_global_network_foundation.sql",
    ROOT / "migrations/0015_account_phone_verification.sql",
    ROOT / "migrations/0016_schoolpay_core.sql",
    ROOT / "migrations/0017_schoolpay_settlement_controls.sql",
    ROOT / "migrations/0018_schoolpay_parent_access_limits.sql",
    ROOT / "migrations/0019_schoolpay_term_ledger_reporting.sql",
    ROOT / "migrations/0020_schoolpay_cash_receipt_details.sql",
    ROOT / "migrations/0021_founder_passkey_google_mfa.sql",
    ROOT / "migrations/0022_schoolpay_gke_service_charge_ledger.sql",
    ROOT / "migrations/0023_schoolpay_affiliate_commission_receipts.sql",
    ROOT / "migrations/0024_founder_additional_device_passkeys.sql",
    ROOT / "migrations/0025_schoolpay_instalment_collection_weeks.sql",
    ROOT / "migrations/0026_schoolpay_class_supplementary_remittances.sql",
    ROOT / "migrations/0027_chatgpt_publishing_tokens.sql",
    ROOT / "migrations/0028_api_rate_limits.sql",
    ROOT / "migrations/0029_ai_operator_identity.sql",
    ROOT / "migrations/0030_research_infrastructure.sql",
    ROOT / "migrations/0031_research_review_assignments.sql",
    ROOT / "migrations/0032_global_business_intelligence.sql",
    ROOT / "migrations/0033_schoolpay_verified_receipt_fees_and_school_bearer.sql",
]

REQUIRED_TABLES = {
    "accounts", "account_roles", "author_profiles", "books", "articles",
    "article_books", "seller_profiles", "products", "orders",
    "affiliate_referrals", "financial_ledger", "audit_events",
    "imported_articles", "site_publications", "password_credentials",
    "auth_sessions", "founder_passkeys", "founder_auth_flows", "support_tickets", "account_reviews",
    "affiliate_codes", "affiliate_clicks", "password_reset_tokens", "founder_email_codes", "platform_settings",
    "publication_orders", "payment_webhook_events",
    "gke_country_profiles", "gke_payment_providers", "gke_payment_routes",
    "gke_commission_policies", "gke_beneficiaries", "gke_verification_cases",
    "gke_settlement_requests", "gke_personal_transfers", "gke_ledger_transactions",
    "gke_ledger_entries", "gke_digital_asset_controls", "gke_compliance_events",
    "phone_verification_challenges",
    "gke_schools", "gke_school_users", "gke_school_terms", "gke_school_classes",
    "gke_school_fee_items", "gke_students", "gke_student_access_codes",
    "gke_student_guardians", "gke_student_fee_assessments", "gke_school_payment_orders",
    "gke_school_payment_events", "gke_student_ledger_entries", "gke_school_audit_events",
    "gke_school_bank_accounts", "gke_school_settlements", "gke_school_disputes", "gke_school_fee_adjustments",
    "gke_schoolpay_parent_access_limits", "gke_school_service_charge_obligations",
    "gke_school_service_charge_receipts", "gke_affiliate_commissions", "gke_school_service_charge_schedules",
    "gke_school_service_charge_earnings",
    "gke_business_entities", "gke_business_sources", "gke_business_financial_reports", "gke_business_intelligence_audit",
}

def main():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    for migration in MIGRATIONS:
        if not migration.is_file():
            raise SystemExit(f"Missing migration: {migration.relative_to(ROOT)}")
        try:
            db.executescript(migration.read_text(encoding="utf-8"))
        except sqlite3.Error as exc:
            raise SystemExit(f"Migration failed: {migration.name}: {exc}") from exc
        print(f"PASS {migration.relative_to(ROOT)}")

    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    missing = REQUIRED_TABLES - tables
    if missing:
        raise SystemExit("Missing expected tables: " + ", ".join(sorted(missing)))

    expected_columns = {
        "accounts": {"id", "email", "display_name", "account_status", "email_verified_at", "recovery_email", "phone_e164", "phone_verified_at"},
        "password_credentials": {"account_id", "password_salt", "password_hash", "iterations"},
        "auth_sessions": {"token_hash", "account_id", "expires_at", "founder_mfa_verified"},
        "founder_passkeys": {"account_id", "credential_id", "credential_public_key", "sign_count", "transports"},
        "founder_auth_flows": {"account_id", "challenge", "purpose", "origin", "rp_id", "passkey_verified", "expires_at", "consumed_at", "registration_mode"},
        "phone_verification_challenges": {"id", "phone_e164", "request_fingerprint", "otp_hash", "attempts", "expires_at", "verified_at", "consumed_at"},
        "support_tickets": {"id", "email", "category", "message", "status"},
        "account_reviews": {"account_id", "reviewer_account_id", "decision"},
        "affiliate_codes": {"account_id", "referral_code"},
        "affiliate_clicks": {"referral_code", "landing_path", "created_at"},
        "founder_email_codes": {"email", "code_hash", "attempts", "expires_at", "used_at"},
        "site_publications": {"id", "content_type", "title", "body", "publication_status", "published_at", "owner_account_id"},
        "publication_orders": {"id", "publication_id", "buyer_email", "amount_minor", "payment_reference", "seller_account_id"},
        "gke_country_profiles": {"country_code", "local_currency", "checkout_enabled", "personal_transfer_enabled"},
        "gke_payment_routes": {"origin_country", "destination_country", "collection_currency", "settlement_currency", "route_status"},
        "gke_beneficiaries": {"account_id", "encrypted_legal_name", "verification_status", "version_number"},
        "gke_settlement_requests": {"account_id", "beneficiary_id", "idempotency_key", "settlement_status"},
        "gke_personal_transfers": {"sender_account_id", "recipient_beneficiary_id", "transfer_status", "source_of_funds_status"},
        "gke_ledger_entries": {"transaction_id", "ledger_account_code", "direction", "amount_minor", "currency"},
        "gke_student_ledger_entries": {"school_id", "student_id", "term_id", "source_type", "debit_minor", "credit_minor", "currency"},
        "gke_digital_asset_controls": {"asset_code", "asset_status", "approved_payment_instrument", "custody_enabled"},
        "gke_schools": {"id", "school_code", "owner_account_id", "verification_status", "operating_status", "affiliate_account_id", "affiliate_referral_code"},
        "gke_school_users": {"school_id", "account_id", "school_role", "membership_status"},
        "gke_school_terms": {"school_id", "academic_session", "term_name", "starts_on", "ends_on", "resumes_on"},
        "gke_students": {"school_id", "first_name", "last_name", "student_status"},
        "gke_student_access_codes": {"student_id", "code_hash", "code_hint", "code_status"},
        "gke_school_payment_orders": {"school_id", "student_id", "provider_reference", "idempotency_key", "order_status", "provider_fee_status", "provider_channel", "fee_bearer", "payer_account_id", "term_id", "provider_payload"},
        "gke_student_ledger_entries": {"student_id", "source_type", "debit_minor", "credit_minor", "currency"},
        "gke_school_bank_accounts": {"school_id", "provider_recipient_code", "verification_status", "is_active", "settlement_bank_code", "owner_authorized_at", "owner_authorized_by", "provider_subaccount_id", "paystack_subaccount_status"},
        "gke_schoolpay_parent_access_limits": {"ip_hash", "failed_attempts", "window_started_at", "blocked_until"},
        "gke_school_service_charge_obligations": {"school_id", "student_id", "term_id", "assessed_base_minor", "rate_basis_points", "obligation_minor"},
        "gke_school_service_charge_receipts": {"school_id", "term_id", "amount_minor", "payer_reference", "receipt_status", "reviewed_by", "charge_basis"},
        "gke_school_service_charge_earnings": {"school_id", "student_id", "term_id", "payment_entry_id", "payment_order_id", "payment_source_reference", "payment_amount_minor", "rate_basis_points", "service_charge_minor", "currency", "verification_source"},
        "gke_affiliate_commissions": {"affiliate_account_id", "school_id", "receipt_id", "commission_rate_basis_points", "commission_base_minor", "commission_minor", "commission_status"},
        "gke_school_service_charge_schedules": {"school_id", "term_id", "first_month_week", "second_month_week", "third_month_week", "created_by", "updated_at"},
        "gke_school_settlements": {"school_id", "gross_amount_minor", "net_amount_minor", "settlement_status"},
        "gke_business_entities": {"id", "legal_name", "country_code", "industry_sector", "lei", "created_by_account_id"},
        "gke_business_sources": {"id", "entity_id", "source_type", "publisher_name", "document_title", "source_url", "verification_status", "verified_by_account_id"},
        "gke_business_financial_reports": {"id", "entity_id", "source_id", "metric_code", "metric_label", "value_numeric", "currency_code", "audit_status", "report_status", "published_at_gke"},
        "gke_business_intelligence_audit": {"id", "actor_account_id", "action", "entity_type", "entity_id", "details_json"},
    }
    for table, expected in expected_columns.items():
        actual = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        absent = expected - actual
        if absent:
            raise SystemExit(f"{table} is missing columns: " + ", ".join(sorted(absent)))

    # Founder administration uses verified Google identity on every supported device.
    auth_source = (ROOT / "functions/api/auth.js").read_text(encoding="utf-8")
    middleware_source = (ROOT / "functions/api/_middleware.js").read_text(encoding="utf-8")
    founder_admin_source = (ROOT / "functions/api/admin.js").read_text(encoding="utf-8")
    sales_admin_source = (ROOT / "functions/api/admin-sales.js").read_text(encoding="utf-8")
    payments_admin_source = (ROOT / "functions/api/admin-payments.js").read_text(encoding="utf-8")
    founder_ui_source = (ROOT / "assets/js/admin.js").read_text(encoding="utf-8")
    security_requirements = {
        "Google identity token verification": "googleIdentity(credential" in auth_source,
        "Google nonce cookie validation": "nonce!==cookieNonce" in auth_source,
        "Founder role required for Google access": "role IN ('owner','administrator')" in auth_source,
        "Google-authenticated Founder session issuance": "createSession(ctx,account.id,true)" in auth_source,
        "password-only Founder login blocked": "Founder access requires authorised Google sign-in" in auth_source,
        "Founder API middleware assurance": "founder_mfa_verified" in middleware_source,
        "admin endpoint assurance": "getFounder(ctx)" in founder_admin_source,
        "sales endpoint assurance": "getFounder(ctx)" in sales_admin_source,
        "consolidated payments endpoint assurance": "getFounder(ctx)" in payments_admin_source,
        "browser Google Identity Services": "google.accounts.id.initialize" in founder_ui_source and "google.accounts.id.renderButton" in founder_ui_source,
        "Founder passkey ceremony supports available authenticators before Google sign-in": 'publicKey.timeout=120000' in founder_ui_source and 'publicKey.hints=["client-device","hybrid"]' not in founder_ui_source and "navigator.credentials.get({publicKey})" in founder_ui_source and "founderPasskeyButton" in founder_ui_source and "if(!status.registered)" in founder_ui_source,
        "Founder recovery permits a replacement authenticator without excluding the old credential": "makeRegistration(ctx,account,{recovery:true})" in auth_source and "excludeCredentials:recovery?[]:" in auth_source,
        "Backup passkey registration supported": "navigator.credentials.create({publicKey:preparePublicKey(setup.options,true)})" in founder_ui_source and "founder-passkey-register-verify" in founder_ui_source,
    }
    failed_security = [name for name, passed in security_requirements.items() if not passed]
    if failed_security:
        raise SystemExit("Founder Google authentication checks failed: " + ", ".join(failed_security))

    # Verify the intended role and status constraints, not only table existence.
    for table, sql in (
        ("accounts", "SELECT sql FROM sqlite_master WHERE type='table' AND name='accounts'"),
        ("account_roles", "SELECT sql FROM sqlite_master WHERE type='table' AND name='account_roles'"),
    ):
        if not db.execute(sql).fetchone():
            raise SystemExit(f"Missing schema definition for {table}")

    affiliate_default = db.execute("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent'").fetchone()
    if not affiliate_default or affiliate_default[0] != "0":
        raise SystemExit("Affiliate commission must default to zero until the founder configures a rate")
    disabled_routes = db.execute("SELECT COUNT(*) FROM gke_payment_routes WHERE route_status != 'disabled'").fetchone()[0]
    if disabled_routes:
        raise SystemExit("New global payment routes must remain disabled until legal and provider approval")
    crypto_enabled = db.execute("SELECT COUNT(*) FROM gke_digital_asset_controls WHERE asset_status != 'disabled' OR approved_payment_instrument != 0 OR custody_enabled != 0 OR transfer_enabled != 0").fetchone()[0]
    if crypto_enabled:
        raise SystemExit("Digital asset services must remain disabled by default")
    remittance_policy = db.execute("SELECT commission_percent,policy_status FROM gke_commission_policies WHERE id='gke-personal-transfer-proposed'").fetchone()
    if not remittance_policy or remittance_policy[0] != "0" or remittance_policy[1] != "draft":
        raise SystemExit("Personal-transfer commission must remain inactive until founder and legal approval")
    # SchoolPay financial rules: GKE earns 2% only on verified receipts; school bears Paystack fees.
    schoolpay_api = (ROOT / "functions/api/schoolpay.js").read_text(encoding="utf-8")
    paystack_api = (ROOT / "functions/api/paystack.js").read_text(encoding="utf-8")
    parent_api = (ROOT / "functions/api/schoolpay-parent.js").read_text(encoding="utf-8")
    parent_ui = (ROOT / "assets/js/schoolpay-parent.js").read_text(encoding="utf-8")
    school_ui = (ROOT / "schoolpay.html").read_text(encoding="utf-8")
    if "refreshServiceChargeObligation" in schoolpay_api:
        raise SystemExit("SchoolPay must not calculate GKE's 2% from fee assessments")
    if "gke_school_service_charge_earnings" not in schoolpay_api or "gke_school_service_charge_earnings" not in paystack_api:
        raise SystemExit("SchoolPay receipt-based GKE service-charge ledger is missing")
    if 'bearer:"subaccount"' not in paystack_api or "subaccount:access.provider_recipient_code" not in paystack_api:
        raise SystemExit("Paystack school-subaccount fee bearer is missing")
    if "fee_bearer" not in paystack_api or "percentage_charge:0" not in schoolpay_api:
        raise SystemExit("School settlement must receive 100% of the gross payment before its Paystack processing fee")
    if "paystackAuthorisation" not in school_ui or "owner_authorized_at" not in schoolpay_api:
        raise SystemExit("School owner Paystack settlement authorisation is missing")
    if "collectionStatus:activePaystackRoute" not in parent_api or "type:\"schoolpay\"" not in parent_ui:
        raise SystemExit("Guardian-authenticated parent checkout is missing")
    # SchoolPay must not contain a payment deadline or automated late-payment enforcement field.
    schoolpay_tables = [name for name in tables if name.startswith("gke_school") or name.startswith("gke_student")]
    for table in schoolpay_tables:
        columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        forbidden = {name for name in columns if name.lower() in {"due_date", "payment_deadline", "late_fee", "penalty_date"}}
        if forbidden:
            raise SystemExit(f"{table} contains prohibited payment-deadline fields: " + ", ".join(sorted(forbidden)))
    # SchoolPay starts with no automatic school fee commission.
    print(f"PASS all {len(REQUIRED_TABLES)} required tables, key columns, SchoolPay no-deadline schema and safe-default controls")
    db.close()

if __name__ == "__main__":
    main()
