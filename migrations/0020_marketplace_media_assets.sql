-- Track ownership and publication status of marketplace media objects.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gke_marketplace_media_assets (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 object_key TEXT NOT NULL UNIQUE,
 mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
 size_bytes INTEGER NOT NULL CHECK(size_bytes>0 AND size_bytes<=5242880),
 asset_status TEXT NOT NULL DEFAULT 'uploaded' CHECK(asset_status IN ('uploaded','attached','deleted')),
 product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_marketplace_media_owner ON gke_marketplace_media_assets(account_id,asset_status,created_at);
CREATE INDEX IF NOT EXISTS idx_marketplace_media_product ON gke_marketplace_media_assets(product_id,asset_status);
