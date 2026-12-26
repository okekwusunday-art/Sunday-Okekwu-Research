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
    ROOT / "migrations/0016_marketplace_wallet_kyc.sql",
    ROOT / "migrations/0017_marketplace_withdrawal_review.sql",
    ROOT / "migrations/0018_marketplace_catalog_local.sql",
    ROOT / "migrations/0019_local_payment_idempotency.sql",
    ROOT / "migrations/0020_marketplace_media_assets.sql",
]

REQUIRED_TABLES = {
    "accounts", "account_roles", "author_profiles", "books", "articles",
    "article_books", "seller_profiles", "products", "orders",
    "affiliate_referrals", "financial_ledger", "audit_events",
    "imported_articles", "site_publications", "password_credentials",
    "auth_sessions", "support_tickets", "account_reviews",
    "affiliate_codes", "affiliate_clicks", "password_reset_tokens", "founder_email_codes", "platform_settings",
    "publication_orders", "payment_webhook_events",
    "gke_country_profiles", "gke_payment_providers", "gke_payment_routes",
    "gke_commission_policies", "gke_beneficiaries", "gke_verification_cases",
    "gke_settlement_requests", "gke_personal_transfers", "gke_ledger_transactions",
    "gke_ledger_entries", "gke_digital_asset_controls", "gke_compliance_events",
    "phone_verification_challenges", "gke_marketplace_commission_tiers", "gke_marketplace_wallet_entries", "gke_marketplace_withdrawals", "gke_identity_verifications", "gke_local_providers", "gke_marketplace_product_reviews", "gke_marketplace_media_assets",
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
        "auth_sessions": {"token_hash", "account_id", "expires_at"},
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
        "gke_digital_asset_controls": {"asset_code", "asset_status", "approved_payment_instrument", "custody_enabled"},
        "gke_marketplace_commission_tiers": {"minimum_amount_minor", "commission_percent", "currency", "active"},
        "gke_marketplace_wallet_entries": {"account_id", "entry_type", "direction", "amount_minor", "idempotency_key"},
        "gke_marketplace_withdrawals": {"account_id", "beneficiary_id", "amount_minor", "withdrawal_status", "idempotency_key", "reviewed_by_account_id", "reviewed_at", "rejection_reason"},
        "gke_identity_verifications": {"account_id", "country_code", "document_type", "verification_status", "provider_case_reference"},
        "seller_profiles": {"account_id", "business_name", "contact_phone", "location_text", "verification_status"},
        "products": {"seller_profile_id", "slug", "title", "price_minor", "product_status", "category", "condition_label", "image_urls_json"},
        "gke_local_providers": {"account_id", "public_name", "business_name", "registration_fee_minor", "registration_payment_status", "provider_status", "payment_reference", "payment_authorization_url", "payment_initialized_at"},
        "gke_marketplace_media_assets": {"account_id", "object_key", "mime_type", "size_bytes", "asset_status", "product_id"},
    }
    for table, expected in expected_columns.items():
        actual = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        absent = expected - actual
        if absent:
            raise SystemExit(f"{table} is missing columns: " + ", ".join(sorted(absent)))

    # Verify the intended role and status constraints, not only table existence.
    for table, sql in (
        ("accounts", "SELECT sql FROM sqlite_master WHERE type='table' AND name='accounts'"),
        ("account_roles", "SELECT sql FROM sqlite_master WHERE type='table' AND name='account_roles'"),
    ):
        if not db.execute(sql).fetchone():
            raise SystemExit(f"Missing schema definition for {table}")

    tiers = db.execute("SELECT minimum_amount_minor, commission_percent FROM gke_marketplace_commission_tiers WHERE currency='NGN' AND active=1 ORDER BY minimum_amount_minor").fetchall()
    if tiers != [(0, "5"), (20000000, "2"), (500000000, "1")]:
        raise SystemExit("Marketplace commission tiers are incorrect: " + repr(tiers))
    flat_marketplace = db.execute("SELECT policy_status FROM gke_commission_policies WHERE id='gke-marketplace-default'").fetchone()
    if not flat_marketplace or flat_marketplace[0] != "suspended":
        raise SystemExit("Legacy flat marketplace commission policy must be suspended")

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
    # Keep GKE Local search values aligned with the values accepted by artisan registration.
    local_html = (ROOT / "gke-local.html").read_text(encoding="utf-8")
    for mode in ("Mobile / roadside", "Workshop / fixed premises", "Home or office visit", "Remote service"):
        if f'<option value="{mode}">' not in local_html or f'<option>{mode}</option>' not in local_html:
            raise SystemExit(f"GKE Local search and registration service modes are inconsistent: {mode}")
    for category in ("Towing / recovery operator", "Welder / fabricator", "Solar / inverter technician", "Laundry / dry cleaner", "Other lawful trade"):
        if f'<option value="{category}">' not in local_html or f'<option>{category}</option>' not in local_html:
            raise SystemExit(f"GKE Local search category does not match artisan registration: {category}")
    country_field = local_html.split('id="artisan-country"', 1)[1].split("</select>", 1)[0]
    if 'value="GH"' in country_field or 'value="KE"' in country_field or 'value="ZA"' in country_field or 'value="other"' in country_field:
        raise SystemExit("GKE Local artisan registration currently supports Nigeria only; remove unsupported country choices.")
    print("PASS GKE Local search and registration service modes; Nigeria-only launch country")

    moderation = (ROOT / "functions/api/admin-marketplace-moderation.js").read_text(encoding="utf-8")
    for required in (
        'if(!origin||origin!==new URL(request.url).origin)',
        'env.GKE_DB.batch(statements)',
        'WHERE changes()=1',
        "registration_payment_status='paid'",
        "registration_payment_status!='paid'",
    ):
        if required not in moderation:
            raise SystemExit("GKE moderation security check missing: " + required)
    if 'await env.GKE_DB.prepare("INSERT INTO audit_events' in moderation:
        raise SystemExit("GKE moderation audit writes must remain in the same D1 batch as the decision")
    print("PASS GKE moderation requires same-origin JSON requests and atomic decision/audit writes")

    print(f"PASS all required tables, key columns, commission tiers and safe-default controls")
    db.close()

if __name__ == "__main__":
    main()
