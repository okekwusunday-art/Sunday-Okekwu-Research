# Railway migration plan for Global Knowledge Exchange

## Migration design

The Railway branch retains the existing HTML, CSS, browser JavaScript, API handler modules and numbered SQLite migrations. A Node 22 HTTP runtime dispatches the existing `/api/*` routes to those handlers. A D1-compatible adapter preserves the SQLite query interface already used by the application.

The initial Railway deployment uses SQLite on a persistent Railway Volume rather than converting the current schema and every API query to PostgreSQL. This is a deliberate risk-reduction choice: the existing migrations and backend use SQLite/D1 syntax. Keep the application to one replica while using a single SQLite volume.

## Railway service setup

1. Create a Railway project and add a service from this GitHub repository.
2. For the first test, select branch `railway-migration`.
3. Use the repository root as the service root. Railway detects `package.json`; the start command is `npm start`.
4. Add a persistent Railway Volume mounted at `/data`. The default database path is `/data/gke.sqlite`.
5. Set the health check path to `/healthz`.
6. Keep one application replica.
7. Use the Railway-provided test domain first. Do not change the production domain or DNS yet.

## Required service variables

Set secrets only in Railway's Variables panel. Never commit their values:

- `GKE_OWNER_TOKEN` — existing private owner token for legacy owner-only archive routes, if still required.
- `GKE_FOUNDER_EMAIL` — `okekwusunday@gmail.com`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` — if Google sign-in is retained.
- `OPENAI_API_KEY` — for the research assistant and internal support triage.
- `GKE_AI_MODEL` — optional; existing default is `gpt-5-mini`.
- `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` — public AI abuse protection. Add the Railway test hostname and later the production hostname to the Turnstile hostname configuration.
- `RESEND_API_KEY` and `GKE_EMAIL_FROM` — transactional email. Railway cannot provide the existing Cloudflare Email binding; the current code supports Resend as the alternative.
- `GKE_DEPLOYMENT_BRANCH` and `GKE_DEPLOYMENT_COMMIT` — optional diagnostic labels.

Do not paste secret values into ChatGPT, GitHub files, issues or deployment logs.

## Export and import the existing D1 database

Do not delete the Cloudflare D1 database. First create a full backup and a separate data-only export using the Cloudflare account that owns the database:

```sh
npx wrangler d1 export global-knowledge-exchange --remote --output=./gke-full-backup.sql
npx wrangler d1 export global-knowledge-exchange --remote --no-schema --output=./gke-data.sql
```

Keep the full backup in a private location. The data-only export is used for the Railway import. Neither file belongs in GitHub.

After the Railway service has a persistent volume and has applied the ten GKE schema migrations, transfer `gke-data.sql` privately to the Railway service and run:

```sh
node scripts/import-d1-export.mjs ./gke-data.sql
node scripts/import-d1-export.mjs ./gke-data.sql --apply
```

The first command validates the export without changing Railway data. The second imports the data. The importer refuses to overwrite populated application tables, skips D1 migration bookkeeping, copies GKE application tables into the existing Railway schema and checks foreign-key integrity. Run this before creating a new founder account on Railway.

The export contains personal account and support data. Transfer it privately and delete temporary copies after verification. Do not commit it to GitHub or create a public sharing link.

## Validation before production cutover

Test the Railway staging URL before changing DNS:

- `/healthz` returns 200 and the database survives a service redeploy.
- `/api/health` reports all 23 required tables and database readiness.
- Existing founder login works; do not create a second owner account.
- Google sign-in callback works if configured.
- Password-reset email works through Resend and a verified sender domain.
- Account registration, approval, sessions and logout work.
- Publisher article/book submissions and founder review work.
- Public publications and imported archive records display correctly.
- Affiliate click tracking and the 10% platform commission setting remain unchanged.
- Support ticket creation and administrator review work.
- AI research assistant and Turnstile verification work on the Railway hostname.
- Canonical URLs, sitemap and robots.txt point to the intended production hostname.

Compare D1 and Railway table row counts. Retain the original D1 database and its backup until Railway passes all checks.

## Current technical boundary

This is a single-instance SQLite deployment foundation, not a horizontally scaled marketplace architecture. It is intended to preserve the current application and its database semantics while moving hosting. Verified payment processing, sales attribution, seller payouts, media object storage and other integrations must be tested independently; changing hosting does not create unfinished platform functions.
