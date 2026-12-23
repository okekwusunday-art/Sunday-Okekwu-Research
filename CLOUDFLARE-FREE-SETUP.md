# Cloudflare Pages activation and backend setup

The repository is configured for Cloudflare Pages. The D1 database `global-knowledge-exchange` already exists in your Cloudflare account; reuse it rather than creating another database. The remaining account-side step is to create and deploy a Pages project connected to this repository. Keep existing sites and the existing Worker until the Pages deployment has been tested.

## 1. Create the Pages project

1. Sign in to the Cloudflare dashboard.
2. Open **Workers & Pages**.
3. Choose **Create application** → **Pages** → **Connect to Git**.
4. Select the GitHub repository `okekwusunday-art/Sunday-Okekwu-Research`.
5. Select the `main` branch.
6. Use **None** as the framework preset. Leave the build command empty. Set the build output directory to `.` (the repository root).
7. Save and deploy. Cloudflare should provide a `.pages.dev` address.

Do not delete the GitHub Pages deployment or change domain DNS during this test.

## 2. Create the free D1 database

1. In Cloudflare, open **Storage & databases** → **D1 SQL Database**.
2. Create a database named `global-knowledge-exchange`.
3. Open its SQL console.
4. Apply the contents of `migrations/0001_core.sql` first.
5. Apply the contents of `migrations/0002_imported_archive.sql` second.

Apply the complete contents of each file, in order. Do not run the second migration before the first.

## 3. Bind D1 to the Pages project

1. Open **Workers & Pages** → the new Pages project → **Settings** → **Functions**.
2. Find **D1 database bindings** and add a binding.
3. Set the variable name to `GKE_DB`.
4. Select the database `global-knowledge-exchange`.
5. Save the setting and trigger a new deployment if Cloudflare requests one.

## 4. Add the private owner secret

1. Open the Pages project **Settings** → **Environment variables** (or **Variables and Secrets**).
2. Add a **Secret** named `GKE_OWNER_TOKEN`.
3. Generate a long, unique random value using a password manager. Do not send it in chat, put it in GitHub, or place it in public HTML.
4. Save the secret and redeploy if required.

The secret is used by the owner-only archive import and publishing endpoints. Enter it in the password field on the Import / Export page for archive operations, and in the Publishing Dashboard owner token field for book/article records. The dashboard keeps the token in page memory only; it does not save it to browser storage.

## 5. Verify before importing the full archive

1. Open `https://YOUR-PROJECT.pages.dev/api/health`. It should report `database_binding_detected`.
2. Open the Import / Export page on the **Cloudflare Pages address**, not the GitHub Pages address.
3. Upload a small WordPress WXR export first.
4. Enter the private owner key and save the records as drafts.
5. Use **Load saved archive / drafts** to confirm the records persisted.
6. Select one test record and publish it. Confirm it appears in the Research Library.
7. Only after the test succeeds, import the remaining archive in batches and keep the downloaded JSON backup.

## Important

- Cloudflare Pages Functions do not run on GitHub Pages. The API routes work only on the Cloudflare Pages deployment.
- Do not point a custom domain or change DNS until the Pages deployment, D1 binding, owner secret, and archive test all work.
- The free plans have usage limits. Check current Cloudflare plan limits before large-scale traffic or storage.
- The import process saves records as drafts. It does not automatically publish your old WordPress content.
- The archive importer retains available text, dates, authors, categories, tags, comments and post metadata. It does not recreate the old WordPress theme, plugins, widgets or all remote media assets.


## 6. Activate the in-page research assistant (optional)

The research assistant is designed to answer inside the website; it does not intentionally redirect readers to another AI website. It becomes available only on Cloudflare Pages after its server-side configuration is complete.

1. Create a Cloudflare Turnstile widget for the deployed `.pages.dev` hostname.
2. Add the public widget key as the Pages variable `TURNSTILE_SITE_KEY`.
3. Add the private Turnstile secret as an encrypted Pages secret named `TURNSTILE_SECRET_KEY`.
4. Add an OpenAI API key as an encrypted Pages secret named `OPENAI_API_KEY`.
5. Optionally set `GKE_AI_MODEL` to a model available to that API account, then redeploy.

**Cost distinction:** Cloudflare Pages and D1 have free-plan allowances, subject to their limits. OpenAI API usage is a separate service from a ChatGPT subscription and may incur charges. Do not add an API key or enable public AI access until you have reviewed the API account's pricing and set an appropriate usage limit. If you want to avoid API charges, leave the assistant unconfigured; the rest of the static website can still be deployed.

## 7. Publishing dashboard status\n\nAfter migration `0003_owner_publications.sql` is applied, the Publishing Dashboard can save book and article records permanently through `/api/publications`. The owner can choose draft or published status. Public readers can retrieve published records by their permanent publication ID; drafts remain hidden from public requests. This is a single-owner token-protected workflow, not a multi-user account system. The owner token must be configured as a Cloudflare Pages secret named `GKE_OWNER_TOKEN`.\n\nThe dashboard does not yet provide edit/delete controls, multi-author registration, payment processing, sales reporting, or a full marketplace.\n\n## 8. What is not yet a live account-based publishing system

The current book and article link generators create shareable static pages from the form content. They do not yet create authenticated owner accounts or permanently store those entries in the central catalogue. The D1 schema contains book and article tables, but account registration, secure sign-in, owner-account provisioning, and complete book/article API workflows must be implemented and security-tested before those tables can be used for public self-service publishing.

Likewise, the marketplace and affiliate interfaces are previews, not live commerce or commission systems. Do not accept orders, promise affiliate commissions, or represent preview metrics as real transactions until payment, identity, fraud, fulfilment, reconciliation and payout controls have been implemented and tested.
