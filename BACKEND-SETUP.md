# Global Knowledge Exchange — backend foundation

The public website is a static front end with Cloudflare Pages Functions and a D1 schema foundation in the repository. It is not, by itself, a live multi-user platform. The existing Cloudflare D1 database is named `global-knowledge-exchange`; its ID is recorded in the root `wrangler.toml`.

## Backend components in the repository

- `migrations/0001_core.sql`: initial D1 relational schema for accounts, roles, author profiles, books, articles, article-to-book recommendations, sellers, products, orders, affiliate referrals, financial ledger entries and audit events.
- `migrations/0002_imported_archive.sql`: durable imported-article archive with source identity, content, dates, author, status, slug, URL, GUID, categories, tags, comments and metadata.
- `migrations/0003_owner_publications.sql`: single-owner book/article publication records.
- `functions/api/health.js`: configuration diagnostic for a Cloudflare Pages Functions deployment.
- `functions/api/articles/import.js`, `articles.js`, and `articles/publish.js`: owner-protected archive import, archive retrieval and publication approval.
- `functions/api/publications.js`: owner-protected publication creation and public/owner retrieval.
- `functions/api/ai.js`: optional in-page AI endpoint, requiring Turnstile and OpenAI API configuration.
- `wrangler.toml`: Pages output directory and the existing D1 database binding.

## Required activation sequence

1. Create a Cloudflare Pages project connected to this GitHub repository, using `main`, no framework preset, no build command and `.` as the output directory.
2. Reuse the existing D1 database `global-knowledge-exchange`; do not create a duplicate.
3. Confirm that the Pages production environment has the D1 binding `GKE_DB` pointing to the existing database. Redeploy after adding or changing the binding.
4. Apply all three remote migrations in order: `0001_core.sql`, `0002_imported_archive.sql`, then `0003_owner_publications.sql`. Use `npx wrangler d1 migrations apply global-knowledge-exchange --remote` from a configured Wrangler environment, or execute each complete SQL file in the D1 console in order.
5. Configure a strong encrypted Pages secret named `GKE_OWNER_TOKEN`. Do not put it in GitHub files or browser JavaScript.
6. Test `/api/health`, owner authentication, a small draft archive import, archive retrieval, one explicit publish action and one book/article publication record.
7. Configure Turnstile and OpenAI API secrets only if the in-page AI service is wanted and its separate API usage costs are acceptable.
8. Implement and test identity/authentication, payment-provider secrets, webhook verification, idempotency, audit logging, backups, refund reconciliation and payout controls before enabling multi-user accounts or real commerce.

## Important boundaries

- GitHub Pages does not execute the `functions/` API routes. Cloudflare Pages Git integration performs the actual Pages deployment; the GitHub Actions workflow in this repository is a source-validation workflow only.
- A detected D1 binding is not proof that database migrations have been applied or that the owner token works.
- The local SQLite migration check validates SQL syntax and expected tables against SQLite; it does not apply migrations to the remote Cloudflare D1 database.
- The schema is a data-model foundation, not a completed authentication, marketplace, payment or payout implementation.
- The archive importer accepts batches of up to 100 records, creates drafts and skips exact duplicate fingerprints. Review the imported records before publication.
- The public archive endpoint currently returns up to 500 published records per request; pagination and larger-scale archive delivery are future work.
- The publication API currently supports creating and reading records; edit/delete controls and multi-user author workflows are not yet implemented.
- The archive importer does not fetch all remote images or recreate WordPress themes, plugins, widgets or complex layouts.
- Never store bank account details, passwords, API keys or payment secrets in public repository files.

## Operational archive-import process

1. Preserve the original WordPress WXR export. Do not deploy the XML file as website source.
2. Use the migration centre to parse the WXR file and inspect its preview.
3. Export and retain the portable JSON archive before sending records to the server.
4. Import a small batch first with the private owner token. Imported records are drafts.
5. Confirm saved records can be retrieved by the owner.
6. Review titles, dates, chapter sequence, references, links, categories, tags and media.
7. Publish selected records only after editorial verification.
8. Continue in batches of 100 or fewer, retaining a separate backup and recording each batch outcome.

The owner key is sent in an HTTPS request header and is held in page memory; it is not saved to browser storage. Rotate the secret if it is exposed. The API does not fetch remote images or reconstruct WordPress themes/plugins; media assets and complex layouts require a separate media migration workflow.
