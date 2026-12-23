# Global Knowledge Exchange — backend foundation

The public website is currently a static front end. The files in this repository are not, by themselves, a live multi-user platform.

## Backend foundation added

- `migrations/0001_core.sql`: initial D1 relational schema for accounts, roles, author profiles, books, articles, article-to-book recommendations, sellers, products, orders, affiliate referrals, financial ledger entries and audit events.
- `functions/api/health.js`: configuration diagnostic for a Cloudflare Pages Functions deployment.
- `wrangler.toml.example`: example Cloudflare Pages/D1 configuration. It deliberately contains a placeholder database ID and must not be treated as deployment-ready.

## Required activation sequence

1. Create a Cloudflare Pages project connected to this GitHub repository.
2. Create a D1 database and replace the example database ID in a local `wrangler.toml`.
3. Apply the migration: `wrangler d1 migrations apply global-knowledge-exchange --remote`.
4. Configure identity/authentication with a supported identity provider. Passwords must never be stored in this application's D1 tables.
5. Configure secrets in the hosting dashboard: AI provider key, Turnstile secret, payment-provider secrets and webhook signing secrets. Do not put secrets in GitHub files or browser JavaScript.
6. Implement and test authenticated API routes before enabling article/book persistence, checkout, payouts or owner controls.
7. Test backups, access control, webhook signature verification, idempotency, audit logging and refund reconciliation before accepting real payments.

## Important boundaries

- GitHub Pages does not execute the `functions/` API routes. Cloudflare Pages or another compatible Functions host is required.
- The existing AI endpoint also requires its provider and Turnstile secrets and a compatible Functions host.
- A detected D1 binding is not proof that database migrations have been applied.
- The schema is a data-model foundation, not a completed authentication, marketplace, payment or payout implementation.
- Never store bank account details, passwords, API keys or payment secrets in public repository files.

## Article archive import and publication

The migration centre now has a persistent archive workflow built on Cloudflare Pages Functions and D1:

- `migrations/0002_imported_archive.sql` creates a separate archive table. It preserves source identity, title, HTML content, excerpts, original and modified dates, author, content type/status, slug, URL, GUID, categories, tags, comments and source metadata.
- `functions/api/articles/import.js` accepts batches of up to 100 records, requires the private owner key, and uses a SHA-256 source fingerprint plus a unique database constraint to skip exact duplicate imports. New records are drafts.
- `functions/api/articles.js` returns published records publicly and all records only to an owner request authenticated by the private key.
- `functions/api/articles/publish.js` publishes selected saved record IDs after explicit owner approval.
- `assets/js/research-archive.js` displays published records in the public Research Library and sanitizes imported HTML before rendering.

### Required activation (not completed by a GitHub Pages deployment)

1. Host the repository as a **Cloudflare Pages** project. GitHub Pages does not run the `functions/api/` routes.
2. Bind the existing D1 database `global-knowledge-exchange` to the Pages project as `GKE_DB`. The root `wrangler.toml` already records the binding and `migrations/` directory.
3. Apply all three SQL migrations to the existing remote D1 database in order: `0001_core.sql`, `0002_imported_archive.sql`, then `0003_owner_publications.sql`. With Wrangler configured, run `wrangler d1 migrations apply global-knowledge-exchange --remote`.
4. Set a strong, randomly generated Cloudflare secret named `GKE_OWNER_TOKEN`. Never commit this value to the repository or put it in a public HTML file.
5. Open `/api/health` and confirm it reports that a database binding is detected. Then test the owner-only import flow with a small archive before importing the full WordPress export.
6. Import in review batches, download and retain the JSON backup, inspect records, and publish only selected records.

The owner key is sent only in an HTTPS request header and is held in the page's memory; it is not saved to browser storage. Rotate the secret if it is exposed. The archive API does not fetch remote images or reconstruct WordPress themes/plugins; media assets and complex layouts require a separate media migration workflow.
