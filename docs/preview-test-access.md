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

`schoolpay-automated-settlement.sunday-okekwu-research.pages.dev`

Do not add the secret to `wrangler.toml`, GitHub, source files, or a commit.

## One-time Cloudflare setting

In Cloudflare Pages, open project `sunday-okekwu-research` → Settings → Variables and Secrets → Preview environment. Add a **secret** named:

`GKE_PREVIEW_TEST_AUTH_SECRET`

Generate a unique value of at least 32 random bytes. In Windows PowerShell:

```powershell
[byte[]]$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
```

Save the generated value as the Preview secret. Do not create it under Production. Enter the same value into the access-code field on the preview test page. The value is used as the access code and HMAC signing key; it is never returned by the API or stored in browser storage.

## Test page

After the branch preview deployment has completed, open:

`https://schoolpay-automated-settlement.sunday-okekwu-research.pages.dev/preview-test-access.html`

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
- Logout revokes the session in D1.
- Failed access attempts are recorded and throttled after ten failures per IP hash in fifteen minutes.
- Login, logout and failed attempts are written to the platform audit log.

## Required verification after the Preview secret is configured

1. Confirm each identity can sign in and only its assigned school appears.
2. Confirm School A Owner can manage permitted School A records.
3. Confirm Bursar can perform only bursar-authorised collection and receipt actions.
4. Confirm Registrar cannot approve GKE service-charge remittance or owner-only settlement actions.
5. Confirm Viewer cannot mutate school records.
6. Sign in as School B Owner and try School A IDs directly in API requests; access must be denied.
7. Confirm unauthenticated and expired sessions are denied, and logout invalidates the session.
8. Confirm the Founder endpoints still reject all five test identities.

These are browser/API role tests, not real Google OAuth, passkey, Paystack, bank settlement, or live debit tests. No production migration, production deployment, Paystack activation, scheduled collection, or live debit is part of this work.
