-- GKE Research Infrastructure Centre: seven auditable research services.
-- Records are append-first. Corrections and new versions are recorded as new entries;
-- source publications are never overwritten by this registry.
CREATE TABLE IF NOT EXISTS research_infrastructure_records (
  id TEXT PRIMARY KEY,
  record_type TEXT NOT NULL CHECK (record_type IN ('source','dataset','identifier','review','method','version','discovery')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  reference_url TEXT NOT NULL DEFAULT '',
  citation TEXT NOT NULL DEFAULT '',
  related_publication_id TEXT,
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','verified','pending','completed','superseded')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_by_account_id TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_research_infrastructure_type_created
  ON research_infrastructure_records(record_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_infrastructure_related
  ON research_infrastructure_records(related_publication_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_infrastructure_status
  ON research_infrastructure_records(status, record_type);
