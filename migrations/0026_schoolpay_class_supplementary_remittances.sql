ALTER TABLE gke_school_service_charge_receipts ADD COLUMN class_id TEXT REFERENCES gke_school_classes(id);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_receipts_class ON gke_school_service_charge_receipts(school_id, class_id, term_id, receipt_status);
