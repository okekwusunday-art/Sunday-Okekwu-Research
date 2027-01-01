-- GKE confidential reviewer assignments and reports.
-- Reviewer access uses random one-time-displayed bearer links; only hashes are stored.
CREATE TABLE IF NOT EXISTS research_review_assignments (
 id TEXT PRIMARY KEY,
 publication_id TEXT NOT NULL,
 reviewer_name TEXT NOT NULL,
 reviewer_email TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','accepted','submitted','withdrawn','expired')),
 expires_at TEXT NOT NULL,
 created_by_account_id TEXT NOT NULL REFERENCES accounts(id),
 created_at TEXT NOT NULL,
 accepted_at TEXT,
 submitted_at TEXT,
 report_json TEXT,
 conflict_declaration TEXT,
 recommendation TEXT CHECK(recommendation IS NULL OR recommendation IN ('accept','minor_revision','major_revision','reject','not_suitable')),
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviewer_assignments_publication ON research_review_assignments(publication_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviewer_assignments_status ON research_review_assignments(status,expires_at);
