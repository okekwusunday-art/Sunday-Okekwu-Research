-- Invalidate Founder sessions created before the enforced Google + WebAuthn flow.
-- Existing administrator sessions must complete the second factor again.
UPDATE auth_sessions
SET founder_mfa_verified=0
WHERE account_id IN (
  SELECT account_id FROM account_roles WHERE role IN ('owner','administrator')
);
