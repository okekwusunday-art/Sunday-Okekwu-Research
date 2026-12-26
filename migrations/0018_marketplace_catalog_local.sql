-- GKE Marketplace catalogue and GKE Local provider applications.
PRAGMA foreign_keys = ON;

ALTER TABLE seller_profiles ADD COLUMN contact_phone TEXT;
ALTER TABLE seller_profiles ADD COLUMN location_text TEXT;
ALTER TABLE seller_profiles ADD COLUMN seller_type TEXT NOT NULL DEFAULT 'individual';
ALTER TABLE seller_profiles ADD COLUMN website_url TEXT;

ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT 'Other approved goods';
ALTER TABLE products ADD COLUMN product_type TEXT NOT NULL DEFAULT 'Physical product';
ALTER TABLE products ADD COLUMN condition_label TEXT NOT NULL DEFAULT 'New';
ALTER TABLE products ADD COLUMN delivery_method TEXT NOT NULL DEFAULT 'Seller-arranged courier';
ALTER TABLE products ADD COLUMN delivery_details TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN returns_policy TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN image_urls_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN country_code TEXT NOT NULL DEFAULT 'NG';
ALTER TABLE products ADD COLUMN location_text TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_products_public_catalogue ON products(product_status,currency,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_local_providers (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
 public_name TEXT NOT NULL,
 business_name TEXT NOT NULL,
 contact_phone TEXT NOT NULL,
 country_code TEXT NOT NULL DEFAULT 'NG',
 state_region TEXT NOT NULL,
 town_area TEXT NOT NULL,
 category TEXT NOT NULL,
 service_mode TEXT NOT NULL,
 skills_description TEXT NOT NULL DEFAULT '',
 indicative_fee TEXT NOT NULL DEFAULT '',
 registration_fee_minor INTEGER NOT NULL DEFAULT 500000 CHECK(registration_fee_minor=500000),
 registration_payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(registration_payment_status IN ('pending','paid','failed','refunded')),
 payment_reference TEXT UNIQUE,
 provider_status TEXT NOT NULL DEFAULT 'pending_review' CHECK(provider_status IN ('pending_review','approved','rejected','suspended')),
 rejection_reason TEXT,
 reviewed_by_account_id TEXT REFERENCES accounts(id),
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_local_provider_search ON gke_local_providers(provider_status,country_code,state_region,town_area,category);
CREATE INDEX IF NOT EXISTS idx_gke_local_provider_account ON gke_local_providers(account_id,registration_payment_status);

CREATE TABLE IF NOT EXISTS gke_marketplace_product_reviews (
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 reviewer_account_id TEXT NOT NULL REFERENCES accounts(id),
 decision TEXT NOT NULL CHECK(decision IN ('approved','rejected','paused')),
 reason TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_marketplace_product_reviews_product ON gke_marketplace_product_reviews(product_id,created_at DESC);
