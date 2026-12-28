-- Verified paid-sale affiliate commissions for GKE publication checkout.
-- The 5% rate is calculated on the successfully captured customer payment amount.
-- It is credited only after Paystack verification; pending/failed orders earn nothing.
CREATE TABLE IF NOT EXISTS publication_affiliate_commissions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES publication_orders(id) ON DELETE CASCADE,
  affiliate_account_id TEXT NOT NULL REFERENCES accounts(id),
  currency TEXT NOT NULL CHECK(currency = 'NGN'),
  eligible_amount_minor INTEGER NOT NULL CHECK(eligible_amount_minor >= 0),
  commission_rate_basis_points INTEGER NOT NULL CHECK(commission_rate_basis_points >= 0 AND commission_rate_basis_points <= 10000),
  commission_minor INTEGER NOT NULL CHECK(commission_minor >= 0),
  refunded_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_amount_minor >= 0),
  reversed_commission_minor INTEGER NOT NULL DEFAULT 0 CHECK(reversed_commission_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0 CHECK(paid_minor >= 0),
  status TEXT NOT NULL DEFAULT 'earned' CHECK(status IN ('earned','partially_reversed','reversed','paid')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_publication_affiliate_commissions_account
  ON publication_affiliate_commissions(affiliate_account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publication_affiliate_commissions_order
  ON publication_affiliate_commissions(order_id);

-- Set the agreed programme rate to 5% while preserving any non-zero founder setting.
INSERT INTO platform_settings(setting_key, setting_value)
VALUES('affiliate_commission_percent','5')
ON CONFLICT(setting_key) DO NOTHING;
UPDATE platform_settings
SET setting_value='5', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE setting_key='affiliate_commission_percent' AND setting_value='0';

-- Credit eligible historical paid orders once, if a referral was captured and no
-- affiliate amount had previously been configured. This is idempotent.
UPDATE publication_orders
SET affiliate_commission_minor=MIN(MAX(0,amount_minor-platform_fee_minor),
  CAST(ROUND(amount_minor * CAST((SELECT setting_value FROM platform_settings WHERE setting_key='affiliate_commission_percent') AS REAL) / 100) AS INTEGER))
WHERE order_status='paid' AND affiliate_account_id IS NOT NULL
  AND affiliate_commission_minor=0;

INSERT OR IGNORE INTO publication_affiliate_commissions
(id,order_id,affiliate_account_id,currency,eligible_amount_minor,commission_rate_basis_points,commission_minor)
SELECT lower(hex(randomblob(16))),o.id,o.affiliate_account_id,o.currency,o.amount_minor,
  CAST(ROUND(CAST(s.setting_value AS REAL)*100) AS INTEGER),
  MIN(MAX(0,o.amount_minor-o.platform_fee_minor),o.affiliate_commission_minor)
FROM publication_orders o
JOIN platform_settings s ON s.setting_key='affiliate_commission_percent'
WHERE o.order_status='paid' AND o.affiliate_account_id IS NOT NULL
  AND o.affiliate_commission_minor>0;
