-- Global Knowledge Exchange: initial relational data model.
-- Apply to a Cloudflare D1 database with: wrangler d1 migrations apply GKE_DB --remote
-- Authentication credentials are managed by an identity provider; never store passwords here.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  auth_subject TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'pending' CHECK (account_status IN ('pending','active','suspended','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS account_roles (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','administrator','researcher','author','publisher','seller','affiliate','reader','institution')),
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (account_id, role)
);

CREATE TABLE IF NOT EXISTS author_profiles (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  public_name TEXT NOT NULL,
  biography TEXT NOT NULL DEFAULT '',
  website_url TEXT,
  orcid TEXT,
  profile_status TEXT NOT NULL DEFAULT 'draft' CHECK (profile_status IN ('draft','published','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_account_id TEXT NOT NULL REFERENCES accounts(id),
  author_profile_id TEXT REFERENCES author_profiles(id),
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_asset_key TEXT,
  currency TEXT,
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  purchase_url TEXT,
  format TEXT,
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','pending_review','published','unpublished','rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_account_id TEXT NOT NULL REFERENCES accounts(id),
  author_profile_id TEXT REFERENCES author_profiles(id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body_markdown TEXT NOT NULL,
  category TEXT,
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','pending_review','published','unpublished','rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);

CREATE TABLE IF NOT EXISTS article_books (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  relevance_note TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (article_id, book_id)
);

CREATE TABLE IF NOT EXISTS seller_profiles (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  country_code TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'not_submitted' CHECK (verification_status IN ('not_submitted','pending','verified','rejected','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  seller_profile_id TEXT NOT NULL REFERENCES seller_profiles(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  currency TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  inventory_quantity INTEGER CHECK (inventory_quantity IS NULL OR inventory_quantity >= 0),
  product_status TEXT NOT NULL DEFAULT 'draft' CHECK (product_status IN ('draft','pending_review','active','paused','rejected','archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  buyer_account_id TEXT REFERENCES accounts(id),
  seller_profile_id TEXT REFERENCES seller_profiles(id),
  payment_provider TEXT NOT NULL,
  provider_reference TEXT UNIQUE,
  currency TEXT NOT NULL,
  gross_amount_minor INTEGER NOT NULL CHECK (gross_amount_minor >= 0),
  platform_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee_minor >= 0),
  seller_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (seller_amount_minor >= 0),
  order_status TEXT NOT NULL DEFAULT 'created' CHECK (order_status IN ('created','pending_payment','paid','processing','fulfilled','cancelled','refunded','disputed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS affiliate_referrals (
  id TEXT PRIMARY KEY,
  affiliate_account_id TEXT NOT NULL REFERENCES accounts(id),
  order_id TEXT REFERENCES orders(id),
  referral_code TEXT NOT NULL,
  commission_minor INTEGER NOT NULL DEFAULT 0 CHECK (commission_minor >= 0),
  currency TEXT,
  referral_status TEXT NOT NULL DEFAULT 'tracked' CHECK (referral_status IN ('tracked','qualified','reversed','paid')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS financial_ledger (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id),
  account_id TEXT REFERENCES accounts(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('sale','platform_fee','seller_payable','affiliate_payable','refund','chargeback','payout','adjustment')),
  direction TEXT NOT NULL CHECK (direction IN ('credit','debit')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  provider_reference TEXT,
  entry_status TEXT NOT NULL DEFAULT 'pending' CHECK (entry_status IN ('pending','posted','reversed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT REFERENCES accounts(id),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  event_metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_books_status_published ON books(publication_status, published_at);
CREATE INDEX IF NOT EXISTS idx_articles_status_published ON articles(publication_status, published_at);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(product_status);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_profile_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_account ON financial_ledger(account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_affiliate_code ON affiliate_referrals(referral_code);
