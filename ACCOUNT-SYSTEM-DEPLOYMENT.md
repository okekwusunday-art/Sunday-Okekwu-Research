# GKE account, publishing and support system — deployment checklist

This release adds local GKE account credentials, publisher and affiliate applications, protected sessions, founder review controls, publisher submissions, affiliate referral tracking and support case intake.

## 1. Apply the D1 database migrations

The Cloudflare Pages project is configured with the D1 binding `GKE_DB` and database `global-knowledge-exchange`. The new migration files are numbered 0004 and 0005. From the repository root, with Wrangler authenticated to the correct Cloudflare account, run:

```sh
npx wrangler d1 migrations apply global-knowledge-exchange --remote
```

Review the migration output. It should apply migrations 0004 and 0005. Do not reset or recreate the database; existing content and publications must be preserved.

## 2. Confirm Cloudflare Pages secrets

In Cloudflare Pages → GKE project → Settings → Variables and Secrets, confirm:
- `GKE_OWNER_TOKEN` — existing private owner token, required for one-time founder bootstrap and legacy owner publishing.
- `OPENAI_API_KEY` — required for the existing research assistant and internal AI support triage.
- `GKE_AI_MODEL` — optional; defaults to `gpt-5-mini`.
- `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` — required by the public research assistant's anti-abuse check.

Keep all secret values server-side. Never place them in HTML, JavaScript source, GitHub commits or public messages.

## 3. Founder account setup

After the new deployment is successful and the D1 migrations have been applied, open:

`https://sunday-okekwu-research.pages.dev/admin.html`

Use the one-time founder setup form only if no owner/administrator account has previously been created. Enter the existing owner token directly into that page, choose a new strong password (12+ characters), and submit. The token is not sent to ChatGPT. The bootstrap endpoint refuses a second founder setup once an owner/administrator role exists. Thereafter use the normal administrator sign-in form.

## 4. Public account routes

- `/account.html` — publisher/author and affiliate registration and sign-in.
- `/publisher.html` — approved publisher submission workspace.
- `/affiliate-dashboard.html` — approved affiliate referral link and click dashboard.
- `/admin.html` — private founder/admin workspace.
- `/contact.html` — public support request form and direct support details.

Public readers do not need accounts. Registration creates pending applications; an administrator must approve them.

## 5. Current operating boundaries

- Publisher submissions are held for editorial review. Approval publishes the submission into the public GKE publication feed. This is platform moderation, not a claim of peer review or institutional accreditation.
- Affiliate links count recorded visits. Verified sales and commissions require a functioning checkout/payment integration that records orders and affiliate attribution; clicks are not sales.
- Support cases are stored in D1 and reviewed in the administrator workspace. Internal AI triage produces a suggested classification and draft reply only; a human administrator must decide and respond.
- Email verification and self-service password reset are not enabled because a transactional email provider and verified sender domain have not yet been configured. Do not advertise these as available.
- Before public launch, test registration, approval, login, logout, submission review, referral click tracking and support tickets using test accounts. Use strong unique passwords.

## 6. Deployment verification

GitHub commits trigger the connected Cloudflare Pages build. Check Cloudflare Pages → Deployments for a successful deployment of the newest commit, then test the public routes and API health. A successful GitHub commit alone does not prove the live deployment or D1 migration succeeded.
