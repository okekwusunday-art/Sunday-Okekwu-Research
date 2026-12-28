-- Owner-selected 50/30/20 SchoolPay instalment collection weeks.
-- This stores a schedule preference only. It does not create a debit mandate or move funds.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS gke_school_service_charge_schedules (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  term_id TEXT NOT NULL REFERENCES gke_school_terms(id) ON DELETE CASCADE,
  first_month_week INTEGER NOT NULL CHECK(first_month_week BETWEEN 1 AND 5),
  second_month_week INTEGER NOT NULL CHECK(second_month_week BETWEEN 1 AND 5),
  third_month_week INTEGER NOT NULL CHECK(third_month_week BETWEEN 1 AND 5),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,term_id)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_service_charge_schedule_term
  ON gke_school_service_charge_schedules(school_id,term_id);
