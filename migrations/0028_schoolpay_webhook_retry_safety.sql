-- Retry-safe processing state for signed Paystack webhook events.
-- A delivery is marked processed only after all ledger/status/audit writes commit.
PRAGMA foreign_keys = ON;
ALTER TABLE gke_school_payment_events
  ADD COLUMN processing_status TEXT NOT NULL DEFAULT 'processed'
  CHECK(processing_status IN ('processing','processed','failed'));
ALTER TABLE gke_school_payment_events ADD COLUMN processed_at TEXT;
ALTER TABLE gke_school_payment_events ADD COLUMN last_error TEXT;
CREATE INDEX IF NOT EXISTS idx_gke_school_payment_events_processing
  ON gke_school_payment_events(provider,processing_status,received_at);
