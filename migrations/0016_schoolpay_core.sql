-- GKE SchoolPay core records.
-- School owners use their existing GKE account. Each school is a separate tenant.
-- Academic dates are stored; fee payment deadlines and automatic penalties are intentionally absent.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS gke_schools (
  id TEXT PRIMARY KEY,
  school_code TEXT NOT NULL UNIQUE,
  owner_account_id TEXT NOT NULL REFERENCES accounts(id),
  legal_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'NG',
  state_region TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','in_review','verified','rejected','suspended')),
  operating_status TEXT NOT NULL DEFAULT 'setup' CHECK(operating_status IN ('setup','active','paused','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_schools_owner ON gke_schools(owner_account_id,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_school_users (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  school_role TEXT NOT NULL CHECK(school_role IN ('owner','administrator','bursar','registrar','viewer')),
  membership_status TEXT NOT NULL DEFAULT 'active' CHECK(membership_status IN ('invited','active','suspended','removed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,account_id)
);
CREATE INDEX IF NOT EXISTS idx_gke_school_users_account ON gke_school_users(account_id,membership_status);

CREATE TABLE IF NOT EXISTS gke_school_terms (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  academic_session TEXT NOT NULL,
  term_name TEXT NOT NULL,
  starts_on TEXT,
  ends_on TEXT,
  resumes_on TEXT,
  term_status TEXT NOT NULL DEFAULT 'planned' CHECK(term_status IN ('planned','open','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,academic_session,term_name),
  CHECK(starts_on IS NULL OR ends_on IS NULL OR starts_on<=ends_on)
);

CREATE TABLE IF NOT EXISTS gke_school_classes (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  class_name TEXT NOT NULL,
  campus_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,class_name,campus_name)
);

CREATE TABLE IF NOT EXISTS gke_school_fee_items (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  term_id TEXT REFERENCES gke_school_terms(id),
  class_id TEXT REFERENCES gke_school_classes(id),
  fee_name TEXT NOT NULL,
  fee_category TEXT NOT NULL DEFAULT 'other',
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK(length(currency)=3 AND currency=upper(currency)),
  fee_type TEXT NOT NULL DEFAULT 'compulsory' CHECK(fee_type IN ('compulsory','optional','conditional')),
  recurring INTEGER NOT NULL DEFAULT 0 CHECK(recurring IN (0,1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_fee_items_scope ON gke_school_fee_items(school_id,term_id,class_id,is_active);

CREATE TABLE IF NOT EXISTS gke_students (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES gke_school_classes(id),
  admission_reference TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  other_names TEXT NOT NULL DEFAULT '',
  student_status TEXT NOT NULL DEFAULT 'active' CHECK(student_status IN ('active','transferred','graduated','withdrawn','archived')),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,admission_reference)
);
CREATE INDEX IF NOT EXISTS idx_gke_students_school ON gke_students(school_id,student_status,last_name,first_name);

CREATE TABLE IF NOT EXISTS gke_student_access_codes (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES gke_students(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL,
  code_status TEXT NOT NULL DEFAULT 'active' CHECK(code_status IN ('active','revoked','rotated')),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gke_student_active_code ON gke_student_access_codes(student_id) WHERE code_status='active';

CREATE TABLE IF NOT EXISTS gke_student_guardians (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES gke_students(id) ON DELETE CASCADE,
  guardian_name TEXT NOT NULL,
  guardian_email TEXT,
  guardian_phone TEXT,
  relationship TEXT NOT NULL DEFAULT 'parent',
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK(verification_status IN ('unverified','pending','verified','revoked')),
  consent_recorded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_guardians_student ON gke_student_guardians(student_id);

CREATE TABLE IF NOT EXISTS gke_student_fee_assessments (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES gke_students(id),
  fee_item_id TEXT REFERENCES gke_school_fee_items(id),
  term_id TEXT REFERENCES gke_school_terms(id),
  description TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  assessment_status TEXT NOT NULL DEFAULT 'active' CHECK(assessment_status IN ('active','adjusted','void')),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_assessments_student ON gke_student_fee_assessments(school_id,student_id,term_id);

CREATE TABLE IF NOT EXISTS gke_school_payment_orders (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  student_id TEXT NOT NULL REFERENCES gke_students(id),
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_reference TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  purpose TEXT NOT NULL,
  order_status TEXT NOT NULL DEFAULT 'pending' CHECK(order_status IN ('pending','successful','failed','reversed','refunded','disputed')),
  provider_transaction_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gke_school_orders_student ON gke_school_payment_orders(school_id,student_id,created_at DESC);

CREATE TABLE IF NOT EXISTS gke_school_payment_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  provider_reference TEXT,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS gke_student_ledger_entries (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id),
  student_id TEXT NOT NULL REFERENCES gke_students(id),
  source_type TEXT NOT NULL CHECK(source_type IN ('assessment','payment','credit','refund','reversal','adjustment','offline_payment')),
  source_reference TEXT NOT NULL,
  description TEXT NOT NULL,
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK(debit_minor>=0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  recorded_by TEXT REFERENCES accounts(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(school_id,source_type,source_reference),
  CHECK((debit_minor=0) != (credit_minor=0))
);
CREATE INDEX IF NOT EXISTS idx_gke_student_ledger ON gke_student_ledger_entries(school_id,student_id,created_at);

CREATE TABLE IF NOT EXISTS gke_school_audit_events (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES gke_schools(id) ON DELETE CASCADE,
  actor_account_id TEXT REFERENCES accounts(id),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_school_audit ON gke_school_audit_events(school_id,created_at DESC);
