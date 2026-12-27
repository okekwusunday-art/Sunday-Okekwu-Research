-- Family successor name variants and document evidence metadata.
-- No national identity number is collected or stored by this migration.
CREATE TABLE IF NOT EXISTS founder_successor_name_variants (
  id TEXT PRIMARY KEY,
  successor_id TEXT NOT NULL REFERENCES founder_family_successors(id) ON DELETE CASCADE,
  name_variant TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(successor_id, name_variant)
);
CREATE INDEX IF NOT EXISTS idx_founder_successor_variants
  ON founder_successor_name_variants(successor_id);

CREATE TABLE IF NOT EXISTS founder_succession_documents (
  id TEXT PRIMARY KEY,
  founder_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  successor_id TEXT REFERENCES founder_family_successors(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL CHECK(document_type IN ('death_certificate','identity_document','other')),
  storage_key TEXT,
  original_filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK(file_size_bytes > 0),
  review_status TEXT NOT NULL DEFAULT 'review_pending' CHECK(review_status IN ('review_pending','verified','rejected')),
  reviewer_reference TEXT,
  reviewed_at TEXT,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_founder_succession_documents
  ON founder_succession_documents(founder_account_id,submitted_at DESC);
