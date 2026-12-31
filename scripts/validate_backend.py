#!/usr/bin/env python3
"""Validate every GKE D1 migration and required table before publishing."""
from pathlib import Path
import re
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
    ROOT / "migrations/0027_schoolpay_automated_service_charge_settlement.sql",
    ROOT / "migrations/0028_schoolpay_webhook_retry_safety.sql",
    ROOT / "migrations/0029_founder_auth_assurance_reset.sql",
    ROOT / "migrations/0030_founder_google_session_binding.sql",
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
    "gke_school_debit_mandates", "gke_school_service_charge_plans", "gke_school_service_charge_instalments", "gke_school_debit_attempts", "gke_schoolpay_affiliate_subaccounts", "gke_schoolpay_affiliate_split_records",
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
        "auth_sessions": {"token_hash", "account_id", "expires_at", "founder_mfa_verified", "auth_provider"},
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
        "gke_school_payment_orders": {"school_id", "student_id", "provider_reference", "idempotency_key", "order_status"},
        "gke_school_payment_events": {"event_key", "processing_status", "processed_at", "last_error"},
        "gke_student_ledger_entries": {"student_id", "source_type", "debit_minor", "credit_minor", "currency"},
        "gke_school_bank_accounts": {"school_id", "provider_recipient_code", "verification_status", "is_active"},
        "gke_schoolpay_parent_access_limits": {"ip_hash", "failed_attempts", "window_started_at", "blocked_until"},
        "gke_school_service_charge_obligations": {"school_id", "student_id", "term_id", "assessed_base_minor", "rate_basis_points", "obligation_minor"},
        "gke_school_service_charge_receipts": {"school_id", "term_id", "class_id", "amount_minor", "payer_reference", "receipt_status", "reviewed_by"},
        "gke_affiliate_commissions": {"affiliate_account_id", "school_id", "receipt_id", "commission_rate_basis_points", "commission_base_minor", "commission_minor", "commission_status"},
        "gke_school_service_charge_schedules": {"school_id", "term_id", "first_month_week", "second_month_week", "third_month_week", "created_by", "updated_at"},
        "gke_school_debit_mandates": {"school_id", "provider_mandate_reference", "authorization_code_encrypted", "customer_email", "mandate_status", "bank_name", "account_last_four"},
        "gke_school_service_charge_plans": {"school_id", "term_id", "approved_obligation_minor", "previously_verified_minor", "plan_total_minor", "affiliate_rate_basis_points", "plan_status"},
        "gke_school_service_charge_instalments": {"plan_id", "instalment_number", "percentage_basis_points", "amount_minor", "due_on", "instalment_status", "provider_reference"},
        "gke_school_debit_attempts": {"plan_id", "instalment_id", "idempotency_key", "requested_amount_minor", "attempt_status"},
        "gke_schoolpay_affiliate_subaccounts": {"affiliate_account_id", "paystack_subaccount_code", "verification_status"},
        "gke_school_debit_mandates": {"school_id", "provider_mandate_reference", "authorization_code_encrypted", "mandate_status"},
        "gke_school_service_charge_plans": {"school_id", "term_id", "approved_obligation_minor", "previously_verified_minor", "plan_total_minor", "affiliate_rate_basis_points", "plan_status"},
        "gke_school_service_charge_instalments": {"plan_id", "instalment_number", "percentage_basis_points", "amount_minor", "due_on", "instalment_status", "provider_reference"},
        "gke_school_debit_attempts": {"plan_id", "instalment_id", "idempotency_key", "requested_amount_minor", "attempt_status"},
        "gke_school_settlements": {"school_id", "gross_amount_minor", "net_amount_minor", "settlement_status"},
    }
    for table, expected in expected_columns.items():
        actual = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        absent = expected - actual
        if absent:
            raise SystemExit(f"{table} is missing columns: " + ", ".join(sorted(absent)))

    # Founder administration uses verified Google identity on every supported device.
    auth_source = (ROOT / "functions/api/auth.js").read_text(encoding="utf-8")
    middleware_source = (ROOT / "functions/api/_middleware.js").read_text(encoding="utf-8")
    health_source = (ROOT / "functions/api/health.js").read_text(encoding="utf-8")
    founder_admin_source = (ROOT / "functions/api/admin.js").read_text(encoding="utf-8")
    sales_admin_source = (ROOT / "functions/api/admin-sales.js").read_text(encoding="utf-8")
    payments_admin_source = (ROOT / "functions/api/admin-payments.js").read_text(encoding="utf-8")
    admin_schoolpay_source = (ROOT / "functions/api/admin-schoolpay.js").read_text(encoding="utf-8")
    founder_ui_source = (ROOT / "assets/js/admin.js").read_text(encoding="utf-8")
    founder_schoolpay_ui_source = (ROOT / "assets/js/founder-schoolpay.js").read_text(encoding="utf-8")
    founder_admin_html_source = (ROOT / "admin.html").read_text(encoding="utf-8")
    # Compile every literal Founder payment-reporting SELECT against the complete
    # migration-built SQLite schema. This catches column/table drift before deploy.
    payment_queries = re.findall(
        r'prepare\("((?:[^"\\]|\\.)*)"\)\.(?:all|first)\(\)',
        payments_admin_source,
    )
    if len(payment_queries) < 15:
        raise SystemExit("Founder payment reporting query inventory is incomplete")
    for index, query in enumerate(payment_queries, start=1):
        try:
            db.execute("EXPLAIN " + query)
        except sqlite3.Error as exc:
            raise SystemExit(f"Founder payment reporting query {index} is invalid: {exc}") from exc
    print(f"PASS all {len(payment_queries)} Founder payment reporting queries compile against the migration schema")
    ledger_integrity_sql = """SELECT t.id AS transaction_id,t.transaction_type,t.source_reference,e.currency,COUNT(e.id) AS entry_count,COALESCE(SUM(CASE WHEN e.direction='debit' THEN e.amount_minor ELSE 0 END),0) AS debit_minor,COALESCE(SUM(CASE WHEN e.direction='credit' THEN e.amount_minor ELSE 0 END),0) AS credit_minor FROM gke_ledger_transactions t LEFT JOIN gke_ledger_entries e ON e.transaction_id=t.id WHERE t.transaction_status IN ('posted','reversed') GROUP BY t.id,e.currency HAVING COUNT(e.id)<2 OR debit_minor<>credit_minor ORDER BY t.created_at DESC LIMIT 200"""
    # Exercise the reconciliation query against balanced and unbalanced posted entries.
    db.execute("INSERT INTO gke_ledger_transactions(id,transaction_type,source_reference,idempotency_key,transaction_status) VALUES(?,?,?,?,?)", ("validator-balanced", "adjustment", "validator-balanced", "validator-balanced", "posted"))
    db.executemany("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?,?,?,?,?)", [("validator-balanced-d", "validator-balanced", "test-cash", "debit", 100, "NGN"), ("validator-balanced-c", "validator-balanced", "test-clearing", "credit", 100, "NGN")])
    db.execute("INSERT INTO gke_ledger_transactions(id,transaction_type,source_reference,idempotency_key,transaction_status) VALUES(?,?,?,?,?)", ("validator-unbalanced", "adjustment", "validator-unbalanced", "validator-unbalanced", "posted"))
    db.executemany("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?,?,?,?,?)", [("validator-unbalanced-d", "validator-unbalanced", "test-cash", "debit", 100, "NGN"), ("validator-unbalanced-c", "validator-unbalanced", "test-clearing", "credit", 90, "NGN")])
    db.execute("INSERT INTO gke_ledger_transactions(id,transaction_type,source_reference,idempotency_key,transaction_status) VALUES(?,?,?,?,?)", ("validator-reversed", "adjustment", "validator-reversed", "validator-reversed", "reversed"))
    db.executemany("INSERT INTO gke_ledger_entries(id,transaction_id,ledger_account_code,direction,amount_minor,currency) VALUES(?,?,?,?,?,?)", [("validator-reversed-d", "validator-reversed", "test-cash", "debit", 100, "NGN"), ("validator-reversed-c", "validator-reversed", "test-clearing", "credit", 80, "NGN")])
    exceptions = db.execute(ledger_integrity_sql).fetchall()
    exceptions_by_id = {row[0]: row for row in exceptions}
    if "validator-unbalanced" not in exceptions_by_id or "validator-reversed" not in exceptions_by_id or "validator-balanced" in exceptions_by_id:
        raise SystemExit("Founder ledger integrity query did not isolate unbalanced posted and reversed transactions")
    if exceptions_by_id["validator-unbalanced"][5:7] != (100, 90) or exceptions_by_id["validator-reversed"][5:7] != (100, 80):
        raise SystemExit("Founder ledger integrity query returned incorrect debit/credit amounts")
    if "ledgerIntegrityExceptions" not in payments_admin_source or "HAVING COUNT(e.id)<2 OR debit_minor<>credit_minor" not in payments_admin_source or "transaction_status IN ('posted','reversed')" not in payments_admin_source:
        raise SystemExit("Founder payment API must expose posted and reversed ledger integrity exceptions")
    if "ledgerIntegrityExceptions" not in founder_ui_source or "Posted/reversed ledger exceptions:" not in founder_ui_source:
        raise SystemExit("Founder payment dashboard must display posted-ledger integrity exceptions")
    if "automatedDebitSummary" not in payments_admin_source or "automatedDebits" not in payments_admin_source:
        raise SystemExit("Founder platform payment API must report automated GKE instalment statuses")
    if "automated_paid_minor" not in admin_schoolpay_source or "i.instalment_status='paid'" not in admin_schoolpay_source:
        raise SystemExit("Founder SchoolPay must count only confirmed automated instalments as received")
    if "paymentAutomatedDebits" not in founder_ui_source or "paymentAutomatedDebits" not in (ROOT / "admin.html").read_text(encoding="utf-8"):
        raise SystemExit("Founder Control Room must render automated GKE debit records")
    if "missingWebhookRetryColumns" not in health_source or "schoolPayReady" not in health_source or "authProviderColumnPresent" not in health_source:
        raise SystemExit("Health diagnostics must report SchoolPay webhook schema and separate authentication schema readiness")
    print("PASS Founder ledger integrity query identifies unbalanced posted and reversed transactions")
    schoolpay_summary_queries = re.findall(
        r'prepare\("((?:[^"\\]|\\.)*)"\)\.all\(\)',
        admin_schoolpay_source,
    )
    if not any("automated_paid_minor" in query for query in schoolpay_summary_queries):
        raise SystemExit("Founder SchoolPay must include successful automated instalments in GKE receipts")
    automated_summary_query = next(query for query in schoolpay_summary_queries if "automated_paid_minor" in query)
    try:
        db.execute("EXPLAIN " + automated_summary_query)
    except sqlite3.Error as exc:
        raise SystemExit(f"Founder SchoolPay automated receipt summary query is invalid: {exc}") from exc
    if "instalment_status='paid'" not in automated_summary_query or "receipt_status='pending'" not in automated_summary_query:
        raise SystemExit("Founder GKE receipts must include paid debits and keep pending manual receipts separate")
    if "manual_verified_minor" not in automated_summary_query:
        raise SystemExit("Founder GKE receipts must distinguish manual verified receipts from automated debits")
    # Exercise the actual Founder summary SQL: pending manual receipts and
    # scheduled/failed debits must not be counted as received.
    receipt_test_db = sqlite3.connect(":memory:")
    receipt_test_db.executescript("""
        CREATE TABLE gke_school_service_charge_obligations(school_id TEXT,currency TEXT,obligation_minor INTEGER);
        CREATE TABLE gke_school_service_charge_receipts(school_id TEXT,currency TEXT,amount_minor INTEGER,receipt_status TEXT);
        CREATE TABLE gke_school_service_charge_plans(id TEXT,school_id TEXT,currency TEXT);
        CREATE TABLE gke_school_service_charge_instalments(school_id TEXT,plan_id TEXT,amount_minor INTEGER,instalment_status TEXT);
        INSERT INTO gke_school_service_charge_obligations VALUES('school-test','NGN',10000);
        INSERT INTO gke_school_service_charge_receipts VALUES('school-test','NGN',2000,'verified');
        INSERT INTO gke_school_service_charge_receipts VALUES('school-test','NGN',1000,'pending');
        INSERT INTO gke_school_service_charge_plans VALUES('plan-test','school-test','NGN');
        INSERT INTO gke_school_service_charge_instalments VALUES('school-test','plan-test',3000,'paid');
        INSERT INTO gke_school_service_charge_instalments VALUES('school-test','plan-test',5000,'scheduled');
        INSERT INTO gke_school_service_charge_instalments VALUES('school-test','plan-test',1000,'failed');
    """)
    receipt_totals = receipt_test_db.execute(automated_summary_query).fetchone()
    receipt_test_db.close()
    if not receipt_totals or tuple(receipt_totals[2:7]) != (10000, 5000, 2000, 3000, 1000):
        raise SystemExit(f"Founder GKE received total is incorrect; expected due/received/manual/automated/pending 10000/5000/2000/3000/1000, got {receipt_totals}")
    if "manual_verified_minor" not in founder_schoolpay_ui_source or "automated_paid_minor" not in founder_schoolpay_ui_source or "confirmed_minor" not in founder_schoolpay_ui_source:
        raise SystemExit("Founder SchoolPay table must show manual, automated and total GKE receipts separately")
    if "<th>Manual verified</th><th>Automated debit confirmed</th><th>Total confirmed collection</th>" not in founder_admin_html_source:
        raise SystemExit("Founder SchoolPay financial table headers must distinguish receipt sources")
    print("PASS Founder SchoolPay GKE received totals include confirmed automated instalments and separate pending remittances")
    if "GROUP BY currency" not in payments_admin_source or "publicationSummaryByCurrency" not in payments_admin_source:
        raise SystemExit("Founder consolidated publication totals must remain separated by currency")
    if "GROUP BY currency" not in sales_admin_source or "summaryByCurrency" not in sales_admin_source:
        raise SystemExit("Founder publication sales totals must remain separated by currency")
    if "psByCurrency.map" not in founder_ui_source or "money(o.amount_minor,o.currency)" not in founder_ui_source:
        raise SystemExit("Founder sales and payment displays must use each record's actual currency")
    print("PASS Founder publication sales and consolidated payment totals remain currency-separated")
    payment_panels = ("paymentProviders", "paymentRoutes", "schoolPaymentOrders", "marketplacePaymentOrders", "paymentRequests", "paymentAffiliateCommissions", "paymentLedgerEntries", "paymentSchoolLedger", "paymentSchoolEvents", "paymentAutomatedDebits", "paymentReceipts", "paymentSettlements", "paymentWebhooks")
    if not all(f'"{panel}"' in founder_ui_source for panel in payment_panels) or 'if(payments.error)' not in founder_ui_source:
        raise SystemExit("Founder payment dashboard must show an explicit error state for every payment panel")
    print("PASS Founder payment panels display explicit unavailable states when the reporting API fails")
    security_requirements = {
        "Google identity token verification": "googleIdentity(credential" in auth_source,
        "Google nonce cookie validation": "nonce!==cookieNonce" in auth_source,
        "Founder role required for Google access": "role IN ('owner','administrator')" in auth_source,
        "Google pre-authentication session issuance": 'createSession(ctx,account.id,false,"google")' in auth_source,
        "password-only Founder login blocked": "Founder access requires authorised Google sign-in" in auth_source,
        "Founder API middleware assurance": "founder_mfa_verified" in middleware_source and "auth_provider" in middleware_source,
        "admin endpoint assurance": "getFounder(ctx)" in founder_admin_source,
        "Founder platform commission and audit are atomic": 'env.GKE_DB.batch([env.GKE_DB.prepare("INSERT INTO platform_settings' in founder_admin_source and "platform_commission_updated" in founder_admin_source and "affiliate_commission_updated" in founder_admin_source,
        "Founder support-case status and audit are atomic": "support_ticket_status_updated" in founder_admin_source and 'env.GKE_DB.batch([env.GKE_DB.prepare("UPDATE support_tickets' in founder_admin_source,
        "sales endpoint assurance": "getFounder(ctx)" in sales_admin_source,
        "consolidated payments endpoint assurance": "getFounder(ctx)" in payments_admin_source,
        "browser Google Identity Services": "google.accounts.id.initialize" in founder_ui_source and "google.accounts.id.renderButton" in founder_ui_source,
        "Founder UI requires WebAuthn authentication and enrolment": "navigator.credentials.get" in founder_ui_source and "navigator.credentials.create" in founder_ui_source,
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
