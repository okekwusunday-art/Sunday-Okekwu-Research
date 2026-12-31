# GKE SchoolPay preview test access

This gateway exists only to exercise synthetic school identities against the isolated Cloudflare Pages preview database. It is not a production login method and does not prove Google OAuth or passkey authentication.

## Deployment boundary

The API refuses requests unless all of these conditions hold:

- Cloudflare reports `CF_PAGES_BRANCH=schoolpay-automated-settlement`.
- The request hostname exactly matches `GKE_PREVIEW_TEST_AUTH_HOST`.
- The hostname is a Cloudflare Pages `.pages.dev` host and is not the production hostname.
- `GKE_PREVIEW_TEST_AUTH_SECRET` exists and is at least 43 characters long.
- The requested identity is one of the five fixed synthetic account IDs and its current active school membership and role still match the allowlist.

The Preview hostname is configured in `wrangler.toml` as:

`schoolpay-automated-settleme.sunday-okekwu-research.pages.dev`

Do not add the secret to `wrangler.toml`, GitHub, source files, or a commit.

## Preview secret

`GKE_PREVIEW_TEST_AUTH_SECRET` has been provisioned as a Cloudflare Pages **Preview-only secret**. The same value is the access code entered on the test page and the HMAC signing key. It is not present in this repository, in GitHub, or in the Production environment. Do not copy it into source files or commit it.

To rotate it later, generate at least 32 random bytes, replace the Preview secret in Cloudflare Pages, and use the new value on the test page. Never set this variable in the Production environment.

## Test page

After the branch preview deployment has completed, open:

`https://schoolpay-automated-settleme.sunday-okekwu-research.pages.dev/preview-test-access.html`

Enter the Preview secret and choose one fixed identity:

| Identity | School | Role |
|---|---|---|
| School A Owner | GKE Preview Demonstration Academy | owner |
| School A Bursar | GKE Preview Demonstration Academy | bursar |
| School A Registrar | GKE Preview Demonstration Academy | registrar |
| School A Viewer | GKE Preview Demonstration Academy | viewer |
| School B Owner | GKE Preview Boundary Test School | owner |

The five existing test accounts are reused. The gateway does not create accounts, schools, students, memberships, or fee records.

## Session controls

- The gateway issues a four-hour HMAC-signed, HttpOnly, Secure, SameSite=Lax cookie.
- Only the SHA-256 hash of the complete cookie token is stored in `auth_sessions`.
- The normal SchoolPay account resolver recognises the server-side session and then applies the existing school membership and role checks.
- The test session has `founder_mfa_verified=0`; it cannot satisfy the Founder Google-plus-passkey guard.
- Because the two synthetic school-owner accounts also carry a platform-level `owner` role, middleware permits their test sessions only on `/api/schoolpay` and `/api/preview-test-auth`, and only on the exact preview branch and hostname. All Founder and other privileged platform APIs remain denied.
- Logout revokes the session in D1.
- Failed access attempts are recorded and throttled after ten failures per IP hash in fifteen minutes.
- Login, logout and failed attempts are written to the platform audit log.

## Required browser/API verification (secret is configured; role journeys remain to be run)

1. Confirm each identity can sign in and only its assigned school appears.
2. Confirm School A Owner can manage permitted School A records.
3. Confirm Bursar can perform only bursar-authorised collection and receipt actions.
4. Confirm Registrar cannot approve GKE service-charge remittance or owner-only settlement actions.
5. Confirm Viewer cannot mutate school records.
6. Sign in as School B Owner and try School A IDs directly in API requests; access must be denied.
7. Confirm unauthenticated and expired sessions are denied, and logout invalidates the session.
8. Confirm the Founder endpoints still reject all five test identities.

These are browser/API role tests, not real Google OAuth, passkey, Paystack, bank settlement, or live debit tests. No production migration, production deployment, Paystack activation, scheduled collection, or live debit is part of this work.
