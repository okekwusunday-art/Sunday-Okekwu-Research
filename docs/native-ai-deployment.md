# Native AI deployment — Global Knowledge Exchange

## What is included
- `functions/api/ai.js` is a Cloudflare Pages Function. It calls the OpenAI Responses API from the server, keeps the provider key private, enables web search, validates requests and returns answer text with source citations.
- `assets/js/site.js` connects the homepage search and floating assistant to `/api/ai`. The assistant displays answers and clickable source links in the page.
- `_routes.json` limits Function execution to the API route so static page requests remain static.

## Hosting requirement
The current GitHub Actions workflow validates the repository source; it does not deploy the site. GitHub Pages does not execute the `functions/` directory. The native AI route becomes active only after this repository is deployed as a Cloudflare Pages project with the repository connected. Cloudflare's Git integration can deploy the same GitHub repository automatically on pushes.

Cloudflare Pages setup:
1. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Select `okekwusunday-art/Sunday-Okekwu-Research` and production branch `main`.
3. Use the repository root as the build output directory (`.`), leave the build command empty, and keep the root directory at the repository root.
4. After the first deployment, open **Settings → Variables and Secrets**.
5. Create a Cloudflare Turnstile widget for the production hostname. Configure its public site key as `TURNSTILE_SITE_KEY` and its secret as encrypted `TURNSTILE_SECRET_KEY` in the Pages project. Server-side Siteverify validation is mandatory; the API fails closed if this is missing.
6. Add an encrypted secret named `OPENAI_API_KEY` containing an API key created in the OpenAI API platform. Never put the key in GitHub files, public HTML, this chat, or a browser field.
7. Optionally set a non-secret variable `GKE_AI_MODEL` to a model enabled for the API project. The default in code is `gpt-5-mini`.
8. Redeploy after adding the secrets. Test `/api/ai` from the live website.

## Important operating conditions
- An API key and API billing/usage limits are separate from a ChatGPT consumer subscription.
- The AI will not work on the existing GitHub Pages URL until the site is deployed to a host that runs Pages Functions and the secret is configured.
- This initial implementation uses Turnstile challenge verification but does not yet have user accounts, persistent chat history, per-user quotas, moderation dashboard, or database-backed per-account rate limits. Add those controls before opening high-volume public access.
- The assistant's web search is for general current research. It is not yet a full indexed retrieval system for every article or uploaded book in the GKE catalogue.
- Verify model availability and provider billing in the owner's API account before production use.

## Official deployment references
- Cloudflare Pages Functions: https://developers.cloudflare.com/pages/functions/
- Cloudflare Git integration: https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/
- Cloudflare encrypted secrets: https://developers.cloudflare.com/pages/functions/bindings/
- OpenAI Responses API reference: https://platform.openai.com/docs/api-reference/responses
