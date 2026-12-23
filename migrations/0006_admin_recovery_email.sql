-- Store a separate recovery contact for founder/admin accounts.
-- Verification remains NULL until an email-verification workflow is configured and completed.
ALTER TABLE accounts ADD COLUMN recovery_email TEXT;
ALTER TABLE accounts ADD COLUMN recovery_email_verified_at TEXT;
