-- Single-owner publishing records for the initial independent research centre release.
-- Access is controlled by the server-side GKE_OWNER_TOKEN secret.
CREATE TABLE IF NOT EXISTS site_publications (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK (content_type IN ('book','article')),
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'NGN',
  purchase_url TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT '',
  related_book_title TEXT NOT NULL DEFAULT '',
  related_book_author TEXT NOT NULL DEFAULT '',
  related_book_note TEXT NOT NULL DEFAULT '',
  related_book_cover_url TEXT NOT NULL DEFAULT '',
  related_book_price TEXT NOT NULL DEFAULT '',
  related_book_currency TEXT NOT NULL DEFAULT 'NGN',
  related_book_purchase_url TEXT NOT NULL DEFAULT '',
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','unpublished')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_site_publications_public ON site_publications(publication_status, content_type, published_at);
CREATE INDEX IF NOT EXISTS idx_site_publications_created ON site_publications(created_at DESC);
