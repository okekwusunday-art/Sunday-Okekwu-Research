-- Record who physically presented a school-received payment and when it was received.
-- Existing entries are left NULL rather than assigned invented payer/date details.
ALTER TABLE gke_student_ledger_entries
ADD COLUMN payment_date TEXT;

ALTER TABLE gke_student_ledger_entries
ADD COLUMN payment_received_from TEXT;

ALTER TABLE gke_student_ledger_entries
ADD COLUMN payment_method TEXT;

CREATE INDEX IF NOT EXISTS idx_gke_schoolpay_cash_receipts
ON gke_student_ledger_entries(school_id,payment_date,student_id)
WHERE source_type='offline_payment';
