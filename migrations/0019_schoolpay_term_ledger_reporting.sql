-- Add explicit academic-term attribution to student ledger entries.
-- Existing entries remain NULL because their original term cannot be inferred safely.
ALTER TABLE gke_student_ledger_entries
ADD COLUMN term_id TEXT REFERENCES gke_school_terms(id);

CREATE INDEX IF NOT EXISTS idx_gke_student_ledger_term
ON gke_student_ledger_entries(school_id,term_id,student_id,currency);
