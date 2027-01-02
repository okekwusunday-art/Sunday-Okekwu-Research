-- Persist the school owner's single percentage commitment, recurring monthly payment week and electronic agreement acceptance.
CREATE TABLE IF NOT EXISTS gke_school_agreements (
 id TEXT PRIMARY KEY,
 school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
 representative_name TEXT NOT NULL,
 commitment_percentage INTEGER NOT NULL CHECK(commitment_percentage IN (20,30,50)),
 monthly_payment_week INTEGER NOT NULL CHECK(monthly_payment_week BETWEEN 1 AND 4),
 agreement_version TEXT NOT NULL,
 agreement_reference TEXT NOT NULL UNIQUE,
 accepted_at TEXT NOT NULL,
 accepted_by_account_id TEXT NOT NULL REFERENCES accounts(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(school_id)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_agreements_school ON gke_school_agreements(school_id,accepted_at DESC);
