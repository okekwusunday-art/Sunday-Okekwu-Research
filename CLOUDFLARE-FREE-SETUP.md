# Cloudflare Pages activation and backend setup

The repository is configured for Cloudflare Pages. The D1 database `global-knowledge-exchange` already exists in your Cloudflare account. Reuse that database; do not create a second database. The remaining account-side work is to create the Pages project, connect the repository, confirm the D1 binding, apply all three migrations, add the owner secret, and test the live routes.

## 1. Create the Pages project

1. Sign in to the Cloudflare dashboard.
2. Open **Workers & Pages**.
3. Choose **Create application** → **Pages** → **Connect to Git**.
4. Select the GitHub repository `okekwusunday-art/Sunday-Okekwu-Research`.
5. Select the `main` branch as the production branch.
6. Use **None** as the framework preset. Leave the build command empty. Set the build output directory to `.` (the repository root). Keep the root directory at the repository root.
7. Save and deploy. Cloudflare should provide a `.pages.dev` address.

Do not delete the existing Worker or GitHub Pages site, and do not change custom-domain DNS during this test. The repository's GitHub Actions workflow validates source code; Cloudflare Pages Git integration performs the actual Pages deployment.

## 2. Reuse the existing D1 database and apply all migrations

The database already created is:

- Database name: `global-knowledge-exchange`
- Database ID: `c4c4a39a-2775-422b-8e31-62f05b89d12f`
- Required Pages binding name: `GKE_DB`

Apply the complete SQL contents of these three files, in this exact order:

1. `migrations/0001_core.sql`
2. `migrations/0002_imported_archive.sql`
3. `migrations/0003_owner_publications.sql`

You can apply each migration through the existing D1 database's SQL console, one file at a time and in order. Alternatively, from a configured local Wrangler environment, use:

```bash
npx wrangler d1 migrations apply global-knowledge-exchange --remote
```

Do not recreate the database. Do not skip migration 0003: it creates the `site_publications` table used by the book/article publishing API.

## 3. Bind D1 to the Pages project

1. Open **Workers & Pages** → the new Pages project → **Settings** → **Bindings** (or **Functions**, depending on the dashboard layout).
2. Add a **D1 database binding**.
3. Set the variable name to `GKE_DB`.
4. Select the existing database `global-knowledge-exchange`.
5. Save the setting and redeploy so the binding is available to the deployed Functions.

The root `wrangler.toml` already records the matching binding name, database name, database ID and migrations directory. Still verify the binding in the Pages project's production environment; a configuration file in GitHub does not prove the live project has deployed it.

## 4. Add the private owner secret

1. Open the Pages project **Settings** → **Variables and Secrets**.
2. Add an encrypted **Secret** named `GKE_OWNER_TOKEN`.
3. Generate a long, unique random value using a password manager. Do not send it in chat, put it in GitHub, or place it in public HTML.
4. Save the secret and redeploy if required.

The secret protects the owner-only archive import, archive listing and publication-writing endpoints. Enter it only in the owner-token field on the Import / Export page or Publishing Dashboard when using those functions. The dashboard is designed to keep the token in page memory rather than browser storage.

## 5. Verify the backend before importing the full archive

Use the actual Cloudflare Pages hostname:

1. Open `https://YOUR-PROJECT.pages.dev/api/health`. It should report `database_binding_detected`.
2. Remember that this health response proves only that the Function can see a D1 binding. It does not prove migrations, owner authentication, imports, publishing or payments work.
3. Open the Import / Export page on the Cloudflare Pages address, not the GitHub Pages address.
4. Upload a small WordPress WXR export first.
5. Enter the private owner key and save the records as drafts.
6. Use **Load saved archive / drafts** to confirm the records persisted.
7. Select one test record and publish it. Confirm it appears in the Research Library.
8. Test saving one book/article record through the Publishing Dashboard and confirm that its public page can be retrieved.
9. Only after these tests pass, import the remaining archive in review batches and retain the downloaded JSON backup.

Do not upload the WordPress XML as a website deployment. The XML is source data for the migration tool. Preserve the original export and the JSON archive, and retain original titles, dates, chapter structure, references and links. Import records as drafts first; do not bulk-publish without review.

## 6. Activate the in-page research assistant (optional)

The in-page research assistant is designed to answer inside the website. It becomes operational only after Cloudflare Pages Functions and the required secrets are configured.

1. Create a Cloudflare Turnstile widget for the deployed `.pages.dev` hostname.
2. Add the public widget key as the Pages variable `TURNSTILE_SITE_KEY`.
3. Add the private Turnstile secret as an encrypted Pages secret named `TURNSTILE_SECRET_KEY`.
4. Add an OpenAI API key as an encrypted Pages secret named `OPENAI_API_KEY`.
5. Optionally set `GKE_AI_MODEL` to a model available to that API account, then redeploy.
6. Test the AI route from the live website and verify that the security challenge and source citations work.

**Cost distinction:** Cloudflare Pages and D1 have free-plan allowances, subject to their limits. OpenAI API usage is separate from a ChatGPT subscription and may incur charges. Leave the assistant unconfigured if you do not want separate API charges. The rest of the website can operate without the AI service.

## 7. Publishing dashboard status

After migration `0003_owner_publications.sql` is applied, the Publishing Dashboard can save book and article records permanently through `/api/publications`. The owner can choose draft or published status. Public readers can retrieve published records by permanent publication ID or slug; drafts remain hidden from public requests. This is a single-owner token-protected workflow, not a multi-user account system.

The current publication API supports creating and reading records. It does not yet provide edit/delete controls, multi-author registration, payment processing, sales reporting or a complete marketplace.

## 8. Features that are previews or not yet implemented

- **Multi-user accounts and identity:** database schema foundations exist, but account registration, sign-in, role provisioning and account recovery are not implemented as a production workflow.
- **Marketplace and seller operations:** the interface is a preview. Seller onboarding, persistent product/order operations, checkout, refunds, fulfilment, fraud review and payouts are not live.
- **Affiliate programme:** the interface is a preview. Referral attribution, verified conversion, commission calculation, reconciliation and payouts are not live.
- **AI assistant:** server-side code exists, but it remains inactive until Pages deployment, Turnstile and API secrets are configured. Per-user quotas, persistent chat history and a moderation dashboard are not included.
- **Archive media:** the importer preserves available article text and metadata. It does not fetch every remote image or reconstruct WordPress themes, plugins, widgets and complex layouts.
- **Search analytics:** discovery indicators are previews until Search Console/Bing verification and analytics integrations are connected and tested.
- **Payments and payouts:** no live payment processor, webhook verification, settlement ledger or payout workflow is active.

Do not accept orders, promise affiliate commissions, claim payment processing is active, or represent preview metrics as real transactions until those systems have been separately implemented and tested.

## 9. Release and recovery controls

- Keep the original WordPress export and a separate JSON archive backup.
- Keep the existing WordPress site, GitHub Pages site and Worker intact until the Cloudflare Pages deployment and backend tests pass.
- Verify production and preview bindings separately if preview deployments are used.
- Do not expose owner tokens or API keys in repository files, public HTML, screenshots or chat.
- Before changing DNS, confirm the Pages production URL, SSL, static pages, API routes, D1 persistence and publication retrieval all work.
- Record the tested deployment URL, deployment ID, migration state and test outcomes in the final release audit.
