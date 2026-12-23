-- GKE commercial policy: percentage-only platform commission setting.
CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO platform_settings (setting_key, setting_value)
VALUES ('platform_commission_percent', '10')
ON CONFLICT(setting_key) DO NOTHING;
