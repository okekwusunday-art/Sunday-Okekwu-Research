-- SchoolPay: persistent 50/30/20 instalment ledger, owner acceptance and receipt allocation.
-- This records GKE's separate school-owner obligation only. It never adds a fee to student invoices.
PRAGMA foreign_keys = ON;

ALTER TABLE gke_school_service_charge_schedules
  ADD COLUMN owner_accepted_at TEXT;
ALTER TABLE gke_school_service_charge_schedules
  ADD COLUMN owner_accepted_by TEXT REFERENCES accounts(id);
ALTER TABLE gke_school_service_charge_schedules
  ADD COLUMN accepted_terms_version TEXT;

ALTER TABLE gke_school_service_charge_receipts
  ADD COLUMN instalment_id TEXT REFERENCES gke_school_service_charge_instalments(id);

CREATE TABLE IF NOT EXISTS gke_school_service_charge_instalments (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  term_id TEXT NOT NULL REFERENCES gke_school_terms(id) ON DELETE CASCADE,
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  instalment_number INTEGER NOT NULL CHECK(instalment_number BETWEEN 1 AND 3),
  percentage_basis_points INTEGER NOT NULL CHECK(
    (instalment_number=1 AND percentage_basis_points=5000) OR
    (instalment_number=2 AND percentage_basis_points=3000) OR
    (instalment_number=3 AND percentage_basis_points=2000)
  ),
  target_minor INTEGER NOT NULL DEFAULT 0 CHECK(target_minor>=0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,term_id,currency,instalment_number)
);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_instalments_term
  ON gke_school_service_charge_instalments(school_id,term_id,currency,instalment_number);

CREATE TABLE IF NOT EXISTS gke_school_service_charge_allocations (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL UNIQUE REFERENCES gke_school_service_charge_receipts(id) ON DELETE CASCADE,
  instalment_id TEXT NOT NULL REFERENCES gke_school_service_charge_instalments(id),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_service_charge_allocations_instalment
  ON gke_school_service_charge_allocations(instalment_id);

-- Backfill any existing scheduled terms and verified-receipt earnings without inventing allocations.
INSERT INTO gke_school_service_charge_instalments
  (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
SELECT lower(hex(randomblob(16))),school_id,term_id,currency,1,5000,CAST(ROUND(SUM(service_charge_minor)*0.50) AS INTEGER)
FROM gke_school_service_charge_earnings
WHERE EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=gke_school_service_charge_earnings.school_id AND s.term_id=gke_school_service_charge_earnings.term_id)
GROUP BY school_id,term_id,currency
ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET target_minor=excluded.target_minor;
INSERT INTO gke_school_service_charge_instalments
  (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
SELECT lower(hex(randomblob(16))),school_id,term_id,currency,2,3000,CAST(ROUND(SUM(service_charge_minor)*0.30) AS INTEGER)
FROM gke_school_service_charge_earnings
WHERE EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=gke_school_service_charge_earnings.school_id AND s.term_id=gke_school_service_charge_earnings.term_id)
GROUP BY school_id,term_id,currency
ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET target_minor=excluded.target_minor;
INSERT INTO gke_school_service_charge_instalments
  (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
SELECT lower(hex(randomblob(16))),school_id,term_id,currency,3,2000,
  SUM(service_charge_minor)-CAST(ROUND(SUM(service_charge_minor)*0.50) AS INTEGER)-CAST(ROUND(SUM(service_charge_minor)*0.30) AS INTEGER)
FROM gke_school_service_charge_earnings
WHERE EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=gke_school_service_charge_earnings.school_id AND s.term_id=gke_school_service_charge_earnings.term_id)
GROUP BY school_id,term_id,currency
ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET target_minor=excluded.target_minor;

-- New verified student receipts change the total obligation. Keep the three target amounts current.
CREATE TRIGGER IF NOT EXISTS trg_gke_service_charge_earnings_instalments
AFTER INSERT ON gke_school_service_charge_earnings
BEGIN
  INSERT INTO gke_school_service_charge_instalments
    (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
  SELECT lower(hex(randomblob(16))),NEW.school_id,NEW.term_id,NEW.currency,1,5000,
    CAST(ROUND(SUM(service_charge_minor)*0.50) AS INTEGER)
  FROM gke_school_service_charge_earnings
  WHERE school_id=NEW.school_id AND term_id=NEW.term_id AND currency=NEW.currency
  HAVING EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=NEW.school_id AND s.term_id=NEW.term_id)
  ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET
    target_minor=excluded.target_minor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');

  INSERT INTO gke_school_service_charge_instalments
    (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
  SELECT lower(hex(randomblob(16))),NEW.school_id,NEW.term_id,NEW.currency,2,3000,
    CAST(ROUND(SUM(service_charge_minor)*0.30) AS INTEGER)
  FROM gke_school_service_charge_earnings
  WHERE school_id=NEW.school_id AND term_id=NEW.term_id AND currency=NEW.currency
  HAVING EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=NEW.school_id AND s.term_id=NEW.term_id)
  ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET
    target_minor=excluded.target_minor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');

  INSERT INTO gke_school_service_charge_instalments
    (id,school_id,term_id,currency,instalment_number,percentage_basis_points,target_minor)
  SELECT lower(hex(randomblob(16))),NEW.school_id,NEW.term_id,NEW.currency,3,2000,
    SUM(service_charge_minor)
      - CAST(ROUND(SUM(service_charge_minor)*0.50) AS INTEGER)
      - CAST(ROUND(SUM(service_charge_minor)*0.30) AS INTEGER)
  FROM gke_school_service_charge_earnings
  WHERE school_id=NEW.school_id AND term_id=NEW.term_id AND currency=NEW.currency
  HAVING EXISTS(SELECT 1 FROM gke_school_service_charge_schedules s WHERE s.school_id=NEW.school_id AND s.term_id=NEW.term_id)
  ON CONFLICT(school_id,term_id,currency,instalment_number) DO UPDATE SET
    target_minor=excluded.target_minor,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');
END;
