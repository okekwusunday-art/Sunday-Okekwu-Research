-- Affiliate share is a configurable percentage of proceeds after the platform fee.
-- Default zero keeps affiliate payouts disabled until the founder chooses a rate.
INSERT INTO platform_settings (setting_key, setting_value)
VALUES ('affiliate_commission_percent', '0')
ON CONFLICT(setting_key) DO NOTHING;
