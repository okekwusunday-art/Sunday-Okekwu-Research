-- Separate GKE school-owner service-charge obligation ledger.
-- The 2% is calculated on all assessed school charges per student, term and currency.
-- It is never posted to a parent/student ledger.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gke_school_service_charge_obligations (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES gke_students(id) ON DELETE CASCADE,
  term_id TEXT NOT NULL REFERENCES gke_school_terms(id),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  assessed_base_minor INTEGER NOT NULL DEFAULT 0 CHECK(assessed_base_minor>=0),
  rate_basis_points INTEGER NOT NULL DEFAULT 200 CHECK(rate_basis_points=200),
  obligation_minor INTEGER NOT NULL DEFAULT 0 CHECK(obligation_minor>=0),
  last_updated_by TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,student_id,term_id,currency)
);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_school_term ON gke_school_service_charge_obligations(school_id,term_id,currency);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_student ON gke_school_service_charge_obligations(school_id,student_id,term_id);
INSERT INTO gke_school_service_charge_obligations
  (id,school_id,student_id,term_id,currency,assessed_base_minor,rate_basis_points,obligation_minor)
SELECT lower(hex(randomblob(16))),school_id,student_id,term_id,currency,
  SUM(amount_minor),200,CAST(ROUND(SUM(amount_minor)*0.02) AS INTEGER)
FROM gke_student_fee_assessments
WHERE term_id IS NOT NULL AND assessment_status IN ('active','adjusted')
GROUP BY school_id,student_id,term_id,currency
ON CONFLICT(school_id,student_id,term_id,currency) DO UPDATE SET
  assessed_base_minor=excluded.assessed_base_minor,rate_basis_points=200,
  obligation_minor=excluded.obligation_minor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');
DELETE FROM gke_student_ledger_entries WHERE source_reference LIKE 'gke-service:%';
