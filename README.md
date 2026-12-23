# Sunday Okekwu Independent Research Centre

Official independent research publishing website.

## Local structure
- `index.html` — homepage
- `research.html` — research library overview
- `publications.html` — books and publications
- `about.html` — centre and research standards
- `contact.html` — correspondence
- `assets/css/style.css` — visual system
- `assets/js/site.js` — mobile navigation

## Publishing
This repository is configured for Cloudflare Pages. Connect the repository to a Cloudflare Pages project using the `main` branch, repository root (`.`) as the output directory, and no build command. The GitHub Actions workflow validates the source, SQL migrations, JavaScript and Cloudflare configuration; Cloudflare Pages Git integration performs the actual production deployment.

## Content integrity
The legacy article archive has not yet been imported. No article text has been fabricated. Add verified source exports in batches and preserve original titles, dates, chapter structure, references and links.

## Ownership and hosting
The repository is controlled by its GitHub owner. GitHub Pages is a free hosting service subject to GitHub's terms and availability; it is not independent physical hosting and cannot guarantee immunity from platform enforcement. Keep periodic backups of the repository and source archive.


## Affiliate Centre preview
- `affiliate.html` — affiliate programme dashboard and link-builder interface preview.
- `assets/js/affiliate.js` — client-side demonstration of referral-link formatting.

The affiliate interface is currently a static front-end preview. It does not register affiliates, persist referral attribution, verify purchases, calculate payable commissions or process payouts. Those functions require a secure backend, database, payment-provider integration, consent controls, fraud review and tested financial reconciliation. Do not treat preview links or displayed placeholders as live tracking or earnings.


## Article Import & Export Centre
- `migration.html` — browser-based article migration workspace.
- `assets/js/migration.js` — parsers for WordPress WXR XML, Blogger Atom XML, RSS/Atom, JSON, CSV and single HTML documents; preview and portable JSON/CSV/HTML exports.

### WordPress migration
In the WordPress dashboard, open **Tools → Export → All content → Download Export File**. Upload the resulting WXR `.xml` file in Article Import & Export Centre, choose auto-detect or WordPress, and inspect the preview. Download the JSON archive as the richest portable copy.

### Current technical boundary
This is a client-side migration and archive-preparation tool. It does not upload article content to a server, publish posts into the live Research Library, download remote media files, or import theme/plugin settings. Those actions require the platform's authenticated backend, database, media storage and publishing API. The current static GitHub Pages site cannot persist imported articles for all visitors. Keep the original WordPress export and the downloaded JSON archive as backups. RSS imports are limited to entries and content actually exposed by the feed. Other platforms can be imported where they provide a compatible export or a mapped JSON/CSV file; no universal importer can reconstruct data a source platform does not export.


## Global Product Marketplace
- `marketplace.html` — multi-vendor marketplace interface and seller listing preview.
- `assets/js/marketplace.js` — client-side product listing preview and copyable listing brief.
- The prototype captures seller name, product type, title, description, price/currency, category, stock, delivery/fulfilment and returns details. It does not create seller accounts, persist listings, generate active product URLs, process orders/payments, manage inventory or calculate payouts.
- A live marketplace requires authenticated seller/buyer accounts, persistent product and order database, secure image/file storage, payment provider and seller payout approval, stock/order state management, seller fulfilment updates, dispute/refund workflow, moderation and compliance policies.


## Global Knowledge Exchange — search discovery and research credibility
- Public platform identity: **GLOBAL KNOWLEDGE EXCHANGE — A platform for the world's independent voices**. Sunday Okekwu Independent Research Centre is identified as the founding research publisher.
- `research-standards.html` publishes public research, editorial, correction, authorship and transparency principles.
- `discovery.html` is a Founder-facing search-discovery dashboard preview. Its indicators are deliberately marked as not connected until Google/Bing verification and analytics integrations exist.
- `scripts/seo_build.py` generates deployment-specific canonical URLs, social metadata, structured data, `robots.txt` and `sitemap.xml` using the actual GitHub Pages base URL supplied by the deployment workflow.
- SEO setup does not guarantee search indexing or ranking. Google Search Console and Bing Webmaster Tools ownership verification must be completed by the account owner.
- The repository remains a static site. Real author accounts, backend article publishing, authenticated search analytics integrations and live metrics require the application/backend phase.


## Native AI research service
The repository now includes a Cloudflare Pages Function for the in-platform AI research assistant. It uses the OpenAI Responses API with web search, source citations and mandatory Cloudflare Turnstile verification. A static GitHub Pages deployment cannot execute this endpoint. Deploy the repository to Cloudflare Pages and configure the secure secrets described in [Native AI deployment](docs/native-ai-deployment.md). Do not commit API keys or Turnstile secrets to this repository.
