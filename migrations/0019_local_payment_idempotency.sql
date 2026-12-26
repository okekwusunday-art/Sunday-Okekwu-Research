-- Persist the Paystack checkout reference and URL to make artisan registration retries safe.
PRAGMA foreign_keys = ON;
ALTER TABLE gke_local_providers ADD COLUMN payment_authorization_url TEXT;
ALTER TABLE gke_local_providers ADD COLUMN payment_initialized_at TEXT;
