-- Allow an already MFA-authenticated Founder to add a second trusted device passkey.
-- Existing first-device registration flows remain marked as initial.
ALTER TABLE founder_auth_flows ADD COLUMN registration_mode TEXT NOT NULL DEFAULT 'initial' CHECK(registration_mode IN ('initial','additional'));
