-- Attribute published GKE book pages and their checkout orders to publisher accounts.
ALTER TABLE site_publications ADD COLUMN owner_account_id TEXT REFERENCES accounts(id);
ALTER TABLE publication_orders ADD COLUMN seller_account_id TEXT REFERENCES accounts(id);
CREATE INDEX IF NOT EXISTS idx_site_publications_owner ON site_publications(owner_account_id, publication_status);
CREATE INDEX IF NOT EXISTS idx_publication_orders_seller ON publication_orders(seller_account_id, order_status, created_at DESC);
