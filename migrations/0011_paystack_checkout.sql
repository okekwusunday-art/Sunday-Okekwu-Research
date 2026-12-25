-- Paystack-backed checkout for published GKE books.
-- Stores payment references and order snapshots; no card data is stored by GKE.
CREATE TABLE IF NOT EXISTS publication_orders (
  id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES site_publications(id),
  buyer_email TEXT NOT NULL COLLATE NOCASE,
  currency TEXT NOT NULL CHECK(currency = 'NGN'),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  platform_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(platform_fee_minor >= 0),
  publisher_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK(publisher_amount_minor >= 0),
  affiliate_code TEXT,
  affiliate_account_id TEXT REFERENCES accounts(id),
  affiliate_commission_minor INTEGER NOT NULL DEFAULT 0 CHECK(affiliate_commission_minor >= 0),
  payment_provider TEXT NOT NULL DEFAULT 'paystack' CHECK(payment_provider = 'paystack'),
  payment_reference TEXT NOT NULL UNIQUE,
  authorization_url TEXT NOT NULL DEFAULT '',
  access_code TEXT NOT NULL DEFAULT '',
  order_status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(order_status IN ('pending_payment','paid','failed','refunded','disputed')),
  provider_transaction_id TEXT,
  paid_at TEXT,
  provider_payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_publication_orders_status ON publication_orders(order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publication_orders_publication ON publication_orders(publication_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publication_orders_buyer ON publication_orders(buyer_email, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payment_reference TEXT,
  processed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
