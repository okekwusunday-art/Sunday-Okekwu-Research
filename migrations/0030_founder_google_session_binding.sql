-- Record the authentication provider on each session so Founder access
-- cannot be unlocked by a password or legacy session followed by a passkey.
ALTER TABLE auth_sessions
  ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password'
  CHECK(auth_provider IN ('password','google'));
