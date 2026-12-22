# Global Knowledge Exchange — backend foundation

The public website is currently a static front end. The files in this repository are not, by themselves, a live multi-user platform.

## Backend foundation added

- `migrations/0001_core.sql`: initial D1 relational schema for accounts, roles, author profiles, books, articles, article-to-book recommendations, sellers, products, orders, affiliate referrals, financial ledger entries and audit events.
- `functions/api/health.js`: configuration diagnostic for a Cloudflare Pages Functions deployment.
- `wrangler.toml.example`: example Cloudflare Pages/D1 configuration. It deliberately contains a placeholder database ID and must not be treated as deployment-ready.

## Required activation sequence

1. Create a Cloudflare Pages project connected to this GitHub repository.
2. Create a D1 database and replace the example database ID in a local `wrangler.toml`.
3. Apply the migration: `wrangler d1 migrations apply GKE_DB --remote`.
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
