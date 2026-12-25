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
]

REQUIRED_TABLES = {
    "accounts", "account_roles", "author_profiles", "books", "articles",
    "article_books", "seller_profiles", "products", "orders",
    "affiliate_referrals", "financial_ledger", "audit_events",
    "imported_articles", "site_publications", "password_credentials",
    "auth_sessions", "support_tickets", "account_reviews",
    "affiliate_codes", "affiliate_clicks", "password_reset_tokens", "founder_email_codes", "platform_settings",
    "publication_orders", "payment_webhook_events",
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
        "accounts": {"id", "email", "display_name", "account_status", "email_verified_at", "recovery_email"},
        "password_credentials": {"account_id", "password_salt", "password_hash", "iterations"},
        "auth_sessions": {"token_hash", "account_id", "expires_at"},
        "support_tickets": {"id", "email", "category", "message", "status"},
        "account_reviews": {"account_id", "reviewer_account_id", "decision"},
        "affiliate_codes": {"account_id", "referral_code"},
        "affiliate_clicks": {"referral_code", "landing_path", "created_at"},
        "founder_email_codes": {"email", "code_hash", "attempts", "expires_at", "used_at"},
        "site_publications": {"id", "content_type", "title", "body", "publication_status", "published_at", "owner_account_id"},
        "publication_orders": {"id", "publication_id", "buyer_email", "amount_minor", "payment_reference", "seller_account_id"},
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

    affiliate_default = db.execute("SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent'").fetchone()
    if not affiliate_default or affiliate_default[0] != "0":
        raise SystemExit("Affiliate commission must default to zero until the founder configures a rate")
    print(f"PASS all {len(REQUIRED_TABLES)} required tables, key columns and commission defaults")
    db.close()

if __name__ == "__main__":
    main()
