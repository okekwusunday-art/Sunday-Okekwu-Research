-- GKE Global Business & Financial Intelligence
-- Append-first evidence registry. Public records are exposed only after founder verification and publication.
CREATE TABLE IF NOT EXISTS gke_business_entities (
 id TEXT PRIMARY KEY,
 legal_name TEXT NOT NULL,
 trading_name TEXT NOT NULL DEFAULT '',
 country_code TEXT NOT NULL,
 jurisdiction TEXT NOT NULL DEFAULT '',
 industry_sector TEXT NOT NULL DEFAULT '',
 exchange_ticker TEXT NOT NULL DEFAULT '',
 lei TEXT NOT NULL DEFAULT '',
 website_url TEXT NOT NULL DEFAULT '',
 entity_status TEXT NOT NULL DEFAULT 'active' CHECK(entity_status IN ('active','inactive','dissolved','unknown')),
 created_by_account_id TEXT REFERENCES accounts(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_bi_entities_country ON gke_business_entities(country_code,legal_name);
CREATE INDEX IF NOT EXISTS idx_gke_bi_entities_sector ON gke_business_entities(industry_sector,legal_name);
CREATE TABLE IF NOT EXISTS gke_business_sources (
 id TEXT PRIMARY KEY,
 entity_id TEXT NOT NULL REFERENCES gke_business_entities(id),
 source_type TEXT NOT NULL CHECK(source_type IN ('company_filing','investor_relations','regulator','stock_exchange','court_registry','government_agency','audited_report','company_announcement','credible_media','other')),
 publisher_name TEXT NOT NULL,
 document_title TEXT NOT NULL,
 source_url TEXT NOT NULL,
 document_reference TEXT NOT NULL DEFAULT '',
 published_at TEXT,
 retrieved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 evidence_note TEXT NOT NULL DEFAULT '',
 verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(verification_status IN ('pending','verified','rejected','superseded')),
 verified_by_account_id TEXT REFERENCES accounts(id),
 verified_at TEXT,
 created_by_account_id TEXT REFERENCES accounts(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_bi_sources_entity ON gke_business_sources(entity_id,verification_status,created_at DESC);
CREATE TABLE IF NOT EXISTS gke_business_financial_reports (
 id TEXT PRIMARY KEY,
 entity_id TEXT NOT NULL REFERENCES gke_business_entities(id),
 source_id TEXT NOT NULL REFERENCES gke_business_sources(id),
 report_type TEXT NOT NULL CHECK(report_type IN ('annual','interim','quarterly','monthly','regulatory_filing','event_disclosure','other')),
 metric_code TEXT NOT NULL CHECK(metric_code IN ('revenue','gross_profit','operating_profit','net_income','total_assets','total_liabilities','cash_and_equivalents','operating_cash_flow','capital_expenditure','total_debt','net_debt','dividend','employees','going_concern','auditor_opinion','debt_default','restructuring','insolvency','business_closure','expansion','other')),
 metric_label TEXT NOT NULL,
 period_start TEXT NOT NULL DEFAULT '',
 period_end TEXT NOT NULL DEFAULT '',
 published_at TEXT,
 value_numeric REAL,
 value_text TEXT NOT NULL DEFAULT '',
 currency_code TEXT NOT NULL DEFAULT '',
 unit_label TEXT NOT NULL DEFAULT '',
 scale_label TEXT NOT NULL DEFAULT '',
 accounting_basis TEXT NOT NULL DEFAULT '',
 audit_status TEXT NOT NULL DEFAULT 'not_stated' CHECK(audit_status IN ('audited','reviewed','unaudited','not_stated','not_applicable')),
 comparison_period TEXT NOT NULL DEFAULT '',
 source_page TEXT NOT NULL DEFAULT '',
 analyst_note TEXT NOT NULL DEFAULT '',
 report_status TEXT NOT NULL DEFAULT 'pending_review' CHECK(report_status IN ('pending_review','published','rejected','superseded')),
 created_by_account_id TEXT REFERENCES accounts(id),
 reviewed_by_account_id TEXT REFERENCES accounts(id),
 reviewed_at TEXT,
 published_at_gke TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_bi_reports_public ON gke_business_financial_reports(report_status,published_at_gke DESC);
CREATE INDEX IF NOT EXISTS idx_gke_bi_reports_entity ON gke_business_financial_reports(entity_id,period_end DESC);
CREATE TABLE IF NOT EXISTS gke_business_intelligence_audit (
 id TEXT PRIMARY KEY,
 actor_account_id TEXT REFERENCES accounts(id),
 action TEXT NOT NULL,
 entity_type TEXT NOT NULL,
 entity_id TEXT NOT NULL,
 details_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_gke_bi_audit_entity ON gke_business_intelligence_audit(entity_type,entity_id,created_at DESC);
