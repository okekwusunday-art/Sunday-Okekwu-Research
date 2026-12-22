# Free Cloudflare Pages activation guide

This repository is ready for a Cloudflare Pages deployment, but the live Cloudflare account setup is a separate step. Keep the existing GitHub Pages website online until the Cloudflare deployment has been tested.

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

The secret is used only by the owner-only archive import and publication endpoints. Enter it in the password field on the Import / Export page when using those controls.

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
