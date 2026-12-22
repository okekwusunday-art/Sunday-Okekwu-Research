-- Durable, duplicate-resistant archive imports for Global Knowledge Exchange.
CREATE TABLE IF NOT EXISTS imported_articles (
 id TEXT PRIMARY KEY,
 source_fingerprint TEXT NOT NULL UNIQUE,
 source_name TEXT NOT NULL DEFAULT '',
 source_platform TEXT NOT NULL DEFAULT 'unknown',
 original_id TEXT NOT NULL DEFAULT '',
 title TEXT NOT NULL,
 content_html TEXT NOT NULL DEFAULT '',
 excerpt TEXT NOT NULL DEFAULT '',
 original_date TEXT NOT NULL DEFAULT '',
 modified_date TEXT NOT NULL DEFAULT '',
 original_author TEXT NOT NULL DEFAULT '',
 content_type TEXT NOT NULL DEFAULT 'post',
 original_status TEXT NOT NULL DEFAULT 'unknown',
 slug TEXT NOT NULL DEFAULT '',
 original_url TEXT NOT NULL DEFAULT '',
 guid TEXT NOT NULL DEFAULT '',
 categories_json TEXT NOT NULL DEFAULT '[]',
 tags_json TEXT NOT NULL DEFAULT '[]',
 comments_json TEXT NOT NULL DEFAULT '[]',
 metadata_json TEXT NOT NULL DEFAULT '{}',
 publication_status TEXT NOT NULL DEFAULT 'draft' CHECK(publication_status IN ('draft','published','unpublished')),
 imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_imported_articles_publication ON imported_articles(publication_status, original_date);
CREATE INDEX IF NOT EXISTS idx_imported_articles_type ON imported_articles(content_type);
