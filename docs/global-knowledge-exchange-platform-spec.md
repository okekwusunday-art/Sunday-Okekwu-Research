# GLOBAL KNOWLEDGE EXCHANGE
## A platform for the world's independent voices

Product direction: an international, multi-author publishing and knowledge-commerce platform. The existing Sunday Okekwu Independent Research Centre is the founding research publisher, not the owner of every contributor's intellectual property.

## Product principles
- International participation across countries, disciplines and institutions.
- Author ownership and portability: clear licences, exportable content and transparent terms.
- Simple publishing experience with professional editorial controls.
- Free publishing and free reading options alongside optional paid products and memberships.
- Transparent author earnings, platform commissions and payment records.
- Accessible, mobile-first, secure and extensible architecture.
- No claims of certification, peer review or institutional endorsement without evidence.

## Main platform areas
1. Public discovery: homepage, search, topics, featured collections, author pages, publications and books.
2. Publishing studio: rich-text/block editor, autosave, drafts, preview, scheduling, image/document uploads, citations, references, tags, SEO fields and revision history.
3. Author dashboard: overview, create article, my posts, submissions/review status, publications, books, audience, comments, subscriptions, earnings, payouts, profile and settings.
4. Reader dashboard: followed authors, saved reading, subscriptions, purchases, receipts, reading history and account settings.
5. Editorial workspace: submission queue, reviewer assignment, editorial decisions, revision requests, moderation, correction notices, copyright complaints and audit history.
6. Publisher/institution workspace: organisation profile, team roles, publications, editorial workflow and institutional membership.
7. Commerce: free and premium articles, subscriptions, one-time purchases, eBooks, print-book listings, bundles and institutional plans.
8. Advertising: centrally governed ad inventory, publisher/author opt-in, placement controls, campaign management, disclosure labels, frequency limits, brand-safety rules, reporting and configurable revenue shares.
9. Administration: users, roles, themes, extensions, categories, taxonomies, payments, disputes, analytics, security events, policy settings and backups.

## Simple author dashboard
The first screen should prioritise:
- A prominent “Write an article” action.
- Drafts, published posts and submissions awaiting review.
- Clear status labels and next actions.
- Readership and earnings summaries with date ranges and explanatory definitions.
- A short left navigation: Overview; Write; My content; Publications; Books; Audience; Earnings; Profile; Settings.
- Responsive layout that remains usable on a phone.
- Progressive disclosure: advanced controls stay out of the way until needed.

## Publishing workflow
- New contributors may register and create drafts.
- Initial submissions enter editorial review before public publication.
- Editors can approve, reject with reasons, or request revisions.
- Trusted contributors may receive category-specific direct-publishing privileges.
- Every publication records author, publisher, publication date, last revision, status and correction history.
- Authors retain copyright unless a separate, explicit agreement states otherwise.

## Roles and permissions
- Reader
- Author
- Trusted author
- Editor
- Publication manager
- Institutional administrator
- Finance operator
- Moderator
- Platform administrator
Use least-privilege permissions, multi-factor authentication for privileged accounts, and immutable audit records for sensitive actions.

## Themes and extension ecosystem
- Provide a small set of high-quality responsive themes at launch: Editorial Journal, Research Review, Book Publisher, Magazine, Education and Minimal Writer.
- Themes control presentation, typography, layouts and design tokens; they must not control business logic or author data.
- Provide a governed extension directory with versioning, compatibility declarations, permissions, maintainer identity, security review, update history and rollback.
- Extensions must use documented APIs and scoped permissions. No unreviewed executable uploads or extensions with unrestricted access to user data.
- Support custom branding for individual publications while preserving platform-wide accessibility and security requirements.

## Advertising system
- Advertising is a platform capability, not an uncontrolled insertion into every article.
- Support platform-wide campaigns and eligible publisher/author opt-in inventory.
- Label advertisements clearly and distinguish them from editorial content.
- Allow authors/publishers to select permitted placements and exclude sensitive categories.
- Provide campaign targeting controls that respect consent, privacy and applicable law.
- Track impressions, clicks, invalid traffic, revenue, deductions and payable shares.
- Establish written revenue-sharing rules before enabling author ad earnings.
- Do not expose personal reader data to advertisers or sell private account information.
- Keep advertising off by default for premium/no-ad experiences where configured.

## Commerce and financial controls
- Separate gross sales, taxes, payment fees, refunds, chargebacks, platform commission and author payable balance.
- Keep a transaction ledger and downloadable statements.
- Verify identity and payout account before releasing earnings.
- Support provider adapters so more than one payment processor can be integrated.
- Do not promise automatic split payouts until a provider confirms the platform's eligibility and settlement model.
- Test payment, refund, dispute and reconciliation flows before production launch.

## Technical architecture
- Responsive web application with server-rendered public pages for search visibility.
- Backend API, relational database, object storage, background jobs and transactional email.
- Multi-tenant data model for independent publishers and institutions.
- Search indexing, caching, rate limiting, observability and automated backups.
- Separate development, staging and production environments.
- Portable database exports, media exports and documented infrastructure migration.
- Secrets stored in managed secret storage, never committed to the repository.

## Quality and governance requirements
- Accessibility target: WCAG 2.2 AA.
- Application security requirements informed by OWASP ASVS.
- Privacy controls appropriate to the Nigeria Data Protection Act and other applicable jurisdictions.
- Copyright policy, takedown process, corrections, complaints, terms of service and privacy notice.
- Research integrity guidance: attribution, references, disclosure of conflicts, corrections and transparent review status.
- Performance, security, backup restoration and accessibility testing before launch.

## Delivery sequence
1. Product specification, user journeys, data model and architecture.
2. Authentication, roles, author dashboard and editorial publishing.
3. Public discovery, themes and publisher workspaces.
4. Books, memberships and commerce.
5. Advertising management and reporting.
6. Payment provider integration and author payouts after eligibility verification.
7. Internationalisation, institutional services, APIs and mobile applications.

## Important launch boundary
The current repository is a static website foundation. This document defines the intended product; it does not mean that accounts, database, payments, advertising, themes marketplace or author payouts have already been implemented. Production launch requires backend infrastructure, security testing, legal policies and verified payment-provider approval.


## Membership and Subscriber Centre

The platform must provide a dedicated account experience for readers and paying subscribers. Reading publicly available free content should not require an account. An account is required to follow creators, save content across devices, comment, purchase products or manage a paid membership.

### Account model
- One person has one core account and can hold more than one capability: reader, subscriber, author or publisher team member.
- A reader can upgrade to a paid subscription or apply to become an author without creating a second account.
- Account registration supports email verification, secure sign-in, password reset, session management and optional multi-factor authentication.
- Offer social sign-in only where it can be implemented securely and maintained reliably.
- Collect only information necessary for account operation, payments, safety and legal obligations.

### Subscriber dashboard
Provide a clear dashboard with:
- Active memberships and the creator, publication or platform each membership supports.
- Plan name, price, billing currency, billing frequency and renewal date.
- Access entitlements: premium articles, archives, newsletters, downloads, courses or other benefits included in that plan.
- Payment history, downloadable receipts and invoices where applicable.
- Payment method management through the payment provider's secure hosted components; do not store raw card details.
- Renewal status, failed-payment notices and a clear way to update payment details.
- Pause or cancel controls, cancellation confirmation and the date paid access ends.
- Preferences for email notifications, newsletters and marketing consent.
- A record of purchases separate from recurring memberships.

### Subscription types
Support distinct products rather than treating every payment as the same membership:
1. Creator subscription: supports one author and unlocks benefits selected by that author.
2. Publication subscription: supports a magazine, journal, research centre or other publisher.
3. Platform membership: provides platform-level benefits defined by the platform operator.
4. Institutional plan: provides a defined number of seats or team access under an organisation's agreement.
5. One-time purchase: buys a specific article, report, book or other digital product without creating a recurring subscription.

Each plan must state its price, currency, billing interval, included benefits, exclusions, renewal terms, cancellation rules and applicable taxes before checkout. Free plans must be clearly distinguished from paid plans.

### Subscription lifecycle and access rules
- Support monthly and annual billing initially; add other intervals only when payment providers and accounting can support them.
- Explain automatic renewal before the customer confirms a recurring payment.
- Send confirmation after purchase and advance renewal reminders where legally appropriate.
- On a failed renewal, notify the subscriber, provide a secure way to update payment details and apply a clearly disclosed retry/grace-period policy.
- Cancellation stops future renewals; it should not silently erase paid access already purchased. State the exact access end date.
- Refund eligibility, partial refunds, chargebacks and disputed payments must follow published terms and applicable consumer law.
- If a creator or publication closes, define how subscribers are notified and how unfulfilled paid access is handled.
- Keep an auditable record of plan changes, consent, renewals, cancellations, refunds and access decisions.

### Author and publisher membership controls
- Authors and publishers can create free and paid tiers, describe benefits, set prices in supported currencies and preview the subscriber-facing offer.
- Authors can see subscriber counts, active versus cancelled memberships, recurring revenue, churn and net earnings, with date ranges and clear metric definitions.
- Protect subscriber identities and contact details. Authors see only the information necessary to deliver the benefits they promised and communicate within platform rules.
- Do not allow authors to export payment credentials or private payment data.
- Changes to price or benefits for existing subscribers require clear notice and, where required, affirmative consent.

### Payments, currencies and trust
- Display the actual charge currency and any known conversion or cross-border fees before payment.
- Use payment-provider hosted checkout or tokenised payment methods; never store full card numbers or security codes.
- Maintain separate ledger entries for subscription charges, taxes, processor fees, refunds, chargebacks, platform commission and creator/publisher payable amounts.
- Reconcile provider settlement reports against the internal ledger.
- Clearly distinguish gross recurring revenue from net earnings and money actually available for payout.
- Do not advertise a payment method, currency, automatic renewal or split-payout feature until it has been tested and confirmed for the platform's country of operation and intended markets.

### Subscriber communications and privacy
- Send essential account and transaction notices separately from optional marketing messages.
- Let users control newsletters and promotional communications without disabling essential security or billing notices.
- Provide account-data access, correction, export and deletion request processes, subject to lawful retention obligations.
- Provide a straightforward process to close an account and explain what transaction records must be retained.
- Never sell subscriber personal data or disclose private reading histories to advertisers.
- Make subscription terms, privacy notices, renewal rules and cancellation steps easy to find before checkout.

### Subscriber experience acceptance tests
Before launch, verify that a user can:
- Read free public content without registering.
- Register once and use the same account as a reader, subscriber and, if approved, author.
- Subscribe to an author, a publication or a platform plan and understand the difference.
- See the exact price, currency, benefits and renewal terms before confirming.
- Access the correct premium content after a successful payment.
- Retrieve receipts and view payment history.
- Update a payment method without exposing card details to the platform.
- Cancel renewal and see the exact date paid access ends.
- Receive accurate notices for successful, failed, refunded and disputed payments.
- Request an account export or closure through a documented process.


## Platform ownership, founder autonomy and commercial revenue

### Founder and platform-owner authority
- Establish a distinct Founder / Platform Owner account for the legal owner and operator of Global Knowledge Exchange.
- The Founder account is separate from reader, subscriber, author and publisher roles. It must not be subject to ordinary author application, editorial approval or subscriber restrictions.
- The Founder has administrative authority over platform configuration, commercial policy, approved payment-provider connections, platform branding, pricing policy, revenue-share schedules, staff roles, publisher onboarding, advertising policy and platform-wide analytics.
- The Founder can appoint and remove administrators and delegate scoped operational duties without surrendering ownership.
- Maintain an auditable record of sensitive administrative and financial actions. No account, including the Founder account, should be able to silently alter historical financial records, erase audit history or bypass applicable law, payment-provider controls or security safeguards.
- Provide secure recovery procedures, multi-factor authentication and emergency access controls for the Founder account.

### Platform revenue model
The platform must earn income when people and organisations use its commercial infrastructure. Revenue sources should include:
1. **Subscription platform commission:** a clearly disclosed percentage or fixed fee from paid creator, publication and platform subscriptions.
2. **Digital product commission:** a disclosed commission on paid articles, reports, eBooks, books and other eligible digital products sold through the platform.
3. **Advertising revenue:** income from platform-managed advertising inventory, with an agreed share for participating authors or publishers where their content or audience generates eligible inventory.
4. **Publisher and institutional plans:** recurring fees for optional advanced publishing tools, team management, institutional workspaces, analytics, custom branding and higher usage limits.
5. **Optional promotion services:** clearly labelled paid placement, featured publication slots or sponsored discovery, never disguised as independent editorial endorsement.
6. **Themes and extension marketplace:** where third-party developers sell approved themes or extensions, the platform may retain a disclosed marketplace commission.
7. **Optional professional services:** training, migration, editorial support or other services only when explicitly ordered and priced.

Do not charge users merely for creating a basic free reader account or accessing content that an author/publisher has designated as free. Do not introduce hidden fees.

### Commercial policy and revenue allocation
- The Founder sets and publishes platform pricing and commission schedules, with appropriate notice before changes take effect.
- Every paid transaction must show the customer the total price, currency, applicable taxes and any additional fees before confirmation.
- Author/publisher earnings must be calculated from a transparent transaction ledger. Show gross transaction value, tax, payment processing costs, refunds/chargebacks, platform commission and net payable separately.
- Commission rules must state whether the platform percentage is calculated before or after payment processing fees and taxes. This must never be left ambiguous.
- Revenue shares may differ by product type or commercial plan, but the applicable rate must be disclosed before the author/publisher accepts the terms.
- The platform must not promise a fixed author share, payout date or automatic split settlement until the payment provider, jurisdiction and operating model have been verified.
- The platform's own earnings must be separately accounted for from amounts collected on behalf of authors, publishers, advertisers or institutions.

### Nigerian settlement and international payments
- Configure the verified Nigerian business or owner settlement account as the destination for platform-owned revenue, subject to the chosen provider's account, KYC, business-registration and settlement rules.
- Keep the owner's bank account number, credentials, identity documents, API keys and other financial secrets out of public source code, GitHub commits, product documentation and client-side applications.
- Store payment-provider secrets only in managed server-side secret storage. Restrict access by role and maintain access logs.
- Select payment providers only after confirming support for the platform operator's Nigerian legal status, recurring billing, international cards/currencies, refunds, chargebacks, settlement, marketplace payments and any required sub-merchant onboarding.
- Maintain separate ledger balances for platform revenue and amounts owed to creators/publishers. Never treat all customer collections as the platform owner's unrestricted income.
- Obtain qualified Nigerian accounting and legal advice on business registration, tax, VAT, withholding obligations, consumer terms and any applicable payment intermediation requirements before accepting public payments.

### Founder commercial dashboard
The Founder dashboard must include:
- Total platform gross transaction volume, platform net revenue and outstanding creator/publisher liabilities, displayed separately.
- Revenue breakdown by subscriptions, digital products, advertising, institutional plans and marketplace commissions.
- Transaction search, settlement reconciliation, refunds, disputes and chargeback monitoring.
- Author/publisher earnings and payout status without exposing unnecessary personal banking data.
- Country, currency, product and time-period filters.
- Downloadable accounting reports and audit logs.
- Controls to configure prices, commissions, plan entitlements and advertising rules, with effective dates and change history.

### Commercial integrity acceptance tests
Before launch, verify that:
- A creator's sale generates both a correctly calculated creator balance and the platform's disclosed commission.
- Taxes, processor charges, refunds and chargebacks are represented as separate ledger entries.
- The Founder can view platform revenue without confusing it with funds owed to creators.
- A creator can inspect how their earnings were calculated.
- A customer can see fees, renewal terms and cancellation rules before paying.
- The configured Nigerian settlement account has passed the provider's verification process.
- No bank credentials, payment secrets or private customer financial data appear in repository files, logs accessible to unauthorised staff or public pages.
- Administrative decisions and financial adjustments are traceable and cannot silently rewrite historical transactions.


## Diversified revenue strategy and operating sustainability

The business model must be designed to generate sufficient recurring and transactional income to maintain the platform, improve the product, meet security and compliance obligations, compensate contributors and build a prudent operating reserve. The platform must not depend on a single source such as advertising or reader subscriptions.

### Revenue portfolio: 15 channels

**A. Recurring membership and software revenue**
1. Reader premium membership: optional monthly and annual plans for defined platform-level benefits such as an ad-light or ad-free experience, reading tools, saved collections, and selected premium access. Free public reading remains available.
2. Creator membership commission: platform commission on paid memberships sold by individual authors.
3. Publication membership commission: platform commission on paid subscriptions to magazines, journals, research centres and other publications.
4. Publisher SaaS plans: optional paid plans for professional publisher workspaces, multi-author teams, editorial workflow, custom branding, advanced analytics and higher storage or usage limits.
5. Institutional licences: annual or multi-year licences for universities, schools, libraries, companies, NGOs and public institutions, with clear seat, access and support limits.

**B. Transaction and commerce revenue**
6. Paid article and report marketplace: commission on individual paid research, analysis, reports and educational content.
7. eBook and digital publication sales: commission on individual books, downloadable reports, bundles and digital collections.
8. Audiobook and audio learning sales: commission on eligible audio titles and educational audio products.
9. Print-book marketplace: listing or transaction commission where fulfilment, delivery, returns and seller responsibilities are contractually defined. Do not promise global print fulfilment until logistics partners are secured.
10. Courses, workshops and events: ticketing or enrolment fees and a disclosed commission on paid online or in-person learning events.

**C. Advertising and discovery revenue**
11. Advertising inventory: income from contextual display ads, newsletter sponsorships and other approved placements. Ads must be labelled, privacy-respecting, frequency-capped and excluded from premium placements where promised.
12. Sponsored content and research sponsorship: fees from sponsors for clearly disclosed sponsorships. Sponsors cannot purchase favourable conclusions, suppress findings or disguise advertising as independent research.
13. Featured listings and promotion: optional paid promotion for authors, books, courses and publications. Every paid placement must be labelled as promoted and must not determine organic ranking.

**D. Ecosystem and service revenue**
14. Themes and extension marketplace: commission on sales of approved themes, plugins, templates and integrations developed by third parties. Require developer terms, security checks, compatibility declarations, support commitments and a takedown/rollback process.
15. Professional and data services: paid migration, onboarding, training, editorial production support, API access, analytics services and licensed datasets only where the platform has the rights to provide them. Data products must use lawful, privacy-preserving, aggregated or appropriately licensed information; never sell personal reader profiles or identifiable reading histories.

### Revenue rules and safeguards
- Maintain separate product-level economics and a transparent fee schedule for each revenue stream.
- Disclose platform fees, payment processing charges, applicable taxes, currency conversion and refund rules before purchase.
- Do not double-charge a creator and a customer for the same service without clear disclosure and a justified product design.
- Do not count gross transaction volume, taxes collected, payment-provider balances or creator liabilities as platform revenue.
- Recognise revenue only according to the applicable accounting treatment and actual settlement/contract terms.
- No guaranteed advertising fill rate, creator income, investment return or subscriber growth.
- Protect editorial independence: advertising, sponsorship and paid promotion must never secretly influence research conclusions, peer/editorial decisions or organic search ranking.
- Do not make essential safety, security, accessibility, backup or privacy controls available only to high-paying users.
- Offer free entry points so the platform can build a large reader and contributor network before asking users to pay for optional value.
- Review each revenue stream for demand, operating cost, legal obligations, payment-provider availability and contribution margin before launch.

### Financial sustainability and reserve policy
Create a Founder/Finance dashboard and a monthly management report that separately track:
- Gross merchandise value (GMV) and gross billings.
- Platform-recognised revenue by stream.
- Payment processing, hosting, storage, email, security, support, moderation, tax and other operating costs.
- Refunds, chargebacks, fraud losses and bad debt.
- Amounts collected on behalf of creators, publishers, advertisers or institutions and the corresponding outstanding liabilities.
- Net operating contribution, cash balance, settlement timing and runway.
- Revenue concentration by channel, customer group and geography.
- Customer acquisition cost, conversion, renewal rate, churn, average revenue per paying account and lifetime value where enough reliable data exists.

Adopt a reserve policy before launch: build a designated operating reserve from realised platform revenue, with a target initially expressed as a number of months of essential operating costs. The Founder and finance operator should review reserve adequacy, cash runway and committed liabilities monthly. Do not set a fixed reserve percentage until realistic cost and cash-flow forecasts are available.

### Launch order: earn sustainably without overbuilding
**Phase 1 — low-complexity foundations:** free accounts, basic author publishing, reader following/saving, one-time digital purchases where payment eligibility is confirmed, creator/publication subscriptions, platform commission ledger and basic publisher plans. Establish cost monitoring and a monthly operating report.
**Phase 2 — audience and commercial expansion:** institutional licences, newsletters, sponsored placements, clearly labelled advertising, paid events and featured listings. Test demand and unit economics before expanding inventory.
**Phase 3 — ecosystem expansion:** audiobook and print-book marketplace partnerships, themes/extensions marketplace, professional services, APIs and licensed data products after governance, security, rights and support processes are ready.
Do not launch all 15 channels simultaneously. Build the underlying ledger, pricing, permissions, reporting and compliance controls once, then enable each channel only when it is operationally and legally ready.

### Revenue strategy acceptance tests
- Every enabled channel has an owner, price/commission schedule, terms, accounting treatment, cost model and customer-support process.
- The Founder dashboard distinguishes platform revenue from third-party money held or owed.
- Monthly reports show revenue, costs, contribution, cash runway and outstanding liabilities.
- Revenue can be filtered by stream, product, currency, country and reporting period.
- Disabling one revenue channel does not break unrelated publishing, reader accounts or payments.
- Paid placements and sponsorships are visibly disclosed and separated from editorial ranking.
- Privacy, copyright, tax, consumer and payment-provider reviews are completed for each channel before public launch.


## Google AdSense integration and publisher monetisation

### Purpose and account ownership
- Support Google AdSense as an optional third-party advertising demand source for eligible platform-owned website inventory.
- The platform owner/operator controls the primary AdSense publisher relationship, subject to Google's account, site-review, payment and programme requirements.
- AdSense earnings are paid by Google to the approved AdSense payee. The platform must not assume Google will pay individual authors directly through the platform's single AdSense account.
- If the platform chooses to share eligible advertising proceeds with authors or publishers, calculate those shares internally from reconciled AdSense reports and the platform's published revenue-share policy. Show the allocation as platform-administered earnings, not as a direct Google payment to each author.
- Keep the AdSense payee name and payment profile consistent with the verified individual or legal entity that owns the account. Do not create duplicate accounts or misrepresent beneficial ownership.

### Technical integration
- Provide a secure AdSense configuration area in the Founder dashboard for the publisher/client identifier, site verification status, ad formats, approved placements and reporting configuration.
- Add the official AdSense verification method required by Google, such as the supplied site code, meta tag or ads.txt method, without inventing or hardcoding a publisher ID.
- Support an ads.txt file at the root of the production domain. Populate it only with the exact seller declaration supplied by the approved AdSense account; never fabricate publisher identifiers.
- Load Google ad scripts only after the site is approved and the relevant consent/privacy rules are satisfied. Keep the integration disabled until the owner explicitly enables it.
- Use a central ad-placement service so the owner can enable, disable, limit or exclude ads by page type, content category, device layout and membership entitlement.
- Prevent ads from appearing in prohibited contexts, account/payment screens, sensitive user flows, or content categories that conflict with Google policies.
- Ensure ad scripts do not expose private account information, subscriber data, unpublished drafts, payment details or confidential institutional content.
- Provide a clear fallback when AdSense is unavailable, blocked or not approved; the publishing site must remain functional.

### Consent, policy and traffic integrity
- Publish and maintain accurate privacy, cookie/consent and advertising disclosures appropriate to the countries and users served.
- Use a consent-management approach that meets Google's applicable consent requirements for relevant regions before serving personalised advertising.
- Do not encourage users to click ads, click the platform's own ads, generate artificial impressions, buy invalid traffic or place ads deceptively.
- Do not serve ads on pages that fail AdSense content or programme policies. Provide moderation and policy escalation processes for user-generated content.
- Monitor invalid traffic, policy notifications, ad serving limits, account status and payment holds. Provide an emergency switch to pause all AdSense placements.
- Do not promise approval, a particular CPM/RPM, traffic volume or advertising income. Revenue depends on eligible traffic, advertiser demand, geography, content, format and Google's policies.

### AdSense reporting and accounting
- Display estimated AdSense revenue separately from finalised/paid revenue and distinguish both from total platform transaction volume.
- Import or record available reporting metrics such as page views, ad impressions, clicks, page RPM, estimated earnings, finalised earnings, adjustments and payment status, subject to supported Google reporting access.
- Reconcile finalised AdSense earnings and actual Google payments against the platform's financial ledger.
- Record Google adjustments, invalid-traffic deductions, withheld payments and currency conversion separately.
- If a creator revenue share is offered, disclose the eligible inventory, allocation formula, deductions, reporting period, adjustment process and payout threshold before the creator opts in.
- Do not allocate creator shares from unfinalised estimates as though they were settled cash. Apply adjustments when Google's finalised reports are received.

### Site readiness and approval workflow
- The production website must be live, accessible to reviewers, have sufficient original and useful content, clear navigation, ownership verification, privacy information and compliance with current AdSense programme policies before application.
- The Founder dashboard should show statuses: Not configured; Awaiting owner verification; Submitted for review; Action required; Approved/Ready; Limited; Disabled.
- Only show ads after Google has approved the site and the required account setup is complete.
- The owner completes Google account creation, identity/payment verification, postal verification if required, tax/payment details and final acceptance directly with Google. Never request Google passwords or one-time verification codes in the platform.
- Treat Google's approval and payment requirements as external dependencies that can change; verify current official requirements at implementation time.

### AdSense acceptance tests
- The site can be configured with a real publisher ID without exposing it as a secret or inventing one.
- The correct ads.txt declaration is served from the production root domain.
- Ads remain disabled until site approval and owner activation.
- Consent choices are respected before applicable ad requests.
- The Founder can pause all placements immediately.
- Ads never appear in private dashboards, checkout, payment or confidential account areas.
- Ad reporting distinguishes estimates, finalised earnings, adjustments and cash received.
- Any creator share is calculated transparently from finalised eligible proceeds and reconciled to the ledger.
- The site remains usable when ad scripts are blocked, unavailable or disabled.


## Search engine integration, SEO and organic discovery

### Search engine ownership and webmaster integrations
- Design public pages to be crawlable and indexable by major search engines, including Google Search and Microsoft Bing, subject to each engine's policies and crawling decisions.
- Provide a Founder-controlled Search Engine Integrations area with setup guidance and status for Google Search Console and Bing Webmaster Tools.
- Support site ownership verification using the exact verification token, HTML file, DNS record or other method supplied by the relevant search engine. Never invent verification tokens or claim verification until confirmed.
- Support submission and updating of XML sitemaps in Google Search Console and Bing Webmaster Tools. Where supported, provide authenticated API integrations using securely stored credentials and the minimum required permissions; otherwise provide clear instructions and status for manual submission by the verified owner.
- Support Bing URL submission/indexing APIs only after checking current eligibility, API terms, quotas and authentication requirements. Do not promise immediate indexing or guaranteed ranking.
- Show verification, sitemap submission and reported indexing status separately. A submitted URL is not necessarily indexed.
- Keep search-engine credentials, API keys and verification secrets out of public source code and client-side bundles.

### Technical SEO foundations
- Render public article, author, publication, topic and book pages with server-rendered or pre-rendered HTML so search crawlers can discover meaningful content without depending on client-side JavaScript.
- Generate a canonical URL for every public indexable page and prevent duplicate URL variants from competing in search.
- Generate XML sitemaps for public articles, books, authors, publications, topic pages and other eligible content. Include accurate last-modified dates; exclude private, draft, deleted, noindex and access-restricted pages.
- Generate and maintain robots.txt with safe crawl directives and sitemap locations. Never block essential public content or expose private routes through sitemap entries.
- Support page titles, meta descriptions, clean readable URL slugs, canonical tags, language declarations, Open Graph metadata and social sharing previews.
- Provide appropriate index/noindex and follow/nofollow controls for authorised editorial roles, with safe defaults. Private dashboards, checkout pages, account pages, internal search results, drafts and confidential institutional content must not be indexed.
- Use responsive layouts, mobile performance optimisation, image compression, descriptive image alt text, accessible navigation, HTTPS, stable redirects and useful 404 pages.
- Avoid keyword stuffing, doorway pages, automatically generated thin pages, cloaking, hidden text, manipulative link schemes and other search spam.
- Support pagination and internal linking for archives, related articles, author pages and topic hubs without creating infinite crawl spaces.

### SEO editor and keyword research fields
For each article, book, author profile and public publication page, provide relevant SEO fields:
- Primary target search phrase (one principal query or topic).
- Secondary keywords and semantically related terms.
- Search intent classification: informational, educational, navigational, commercial investigation or transactional.
- SEO title and meta description with live length guidance, while avoiding rigid claims that a particular character count guarantees display.
- URL slug editor with duplicate detection and permanent redirect when an established slug changes.
- Content summary/excerpt, topic/category, tags and language.
- Image alt text and social preview title/description/image.
- Canonical URL and indexability setting for authorised users.
- Optional focus phrase guidance and on-page checks for title relevance, headings, topical coverage, descriptive links, image accessibility and internal links.
- Keyword suggestions may be generated as editorial assistance, but authors must review them. Never automatically insert repetitive keywords or make unsupported claims about search volume or ranking difficulty.

### Site-wide SEO and topic strategy
- Create a governed topic taxonomy and subject hubs covering research, education, economics, finance, technology, agriculture, science, business, public policy, African development, culture and other approved disciplines.
- Build useful topic landing pages that introduce the subject and link to substantive, relevant content; avoid empty or duplicate tag pages.
- Provide internal-link recommendations between genuinely related articles, books, authors and publications.
- Support multilingual SEO using correct language metadata and hreflang relationships only when equivalent translated pages exist.
- Provide structured data where content qualifies, using valid Schema.org JSON-LD types such as Organization, WebSite, WebPage, Article, NewsArticle where editorially appropriate, Book, Person, BreadcrumbList and Course. Markup must accurately reflect visible page content and must not imply unsupported reviews, ratings, credentials or institutional status.
- Provide breadcrumb navigation and structured data consistent with the actual page hierarchy.
- Do not add fake ratings, fabricated author qualifications, invented citations or misleading publication dates to improve search appearance.

### Search performance and reporting dashboard
- Provide a Founder-level organic search dashboard showing available data from Google Search Console and Bing Webmaster Tools, subject to their APIs and permissions.
- Where available, report clicks, impressions, click-through rate, average position, queries, landing pages, country, device, indexing coverage, sitemap status and crawl issues.
- Distinguish Google and Bing data, and distinguish search-engine reported metrics from the platform's own analytics.
- Provide author-level SEO reporting only for the author's own public content and only where data access and privacy rules permit.
- Identify technical errors such as broken links, redirect chains, missing titles, duplicate descriptions, missing canonical tags, invalid structured data and pages accidentally marked noindex.
- Provide exportable reports and date-range filters. Explain metric definitions and reporting delays.

### Search integrity and editorial safeguards
- Search optimisation must serve reader usefulness, factual accuracy, original research and clear authorship—not manipulate ranking systems.
- Require authors to identify sponsored material, conflicts of interest, sources and meaningful corrections where relevant.
- Do not promise first-page rankings, guaranteed indexing, a fixed volume of organic traffic or specific search-engine outcomes.
- Do not publish hidden keyword lists, scraped search pages or mass-produced low-value content.
- Ensure paid promotions and advertising are disclosed and do not secretly alter organic ranking or editorial recommendations.
- Preserve original author names, publication dates, citations and correction histories. Do not fabricate expertise or claim peer review where none occurred.

### Search engine launch checklist and acceptance tests
- Google Search Console and Bing Webmaster Tools ownership can be verified by the authorised Founder using genuine tokens or records.
- Public XML sitemaps are valid, current and contain only eligible canonical URLs.
- robots.txt allows crawling of intended public content and protects private areas.
- Public article pages expose unique titles, descriptions, canonical URLs, language metadata and appropriate structured data.
- Private drafts, subscriber-only restricted content, account pages and checkout routes are not unintentionally indexed.
- Changing a public slug creates a permanent redirect and updates canonical and sitemap references.
- Authors can edit keywords, SEO titles, descriptions, slugs and image alt text within their permissions.
- SEO checks provide guidance without keyword stuffing or guaranteeing rankings.
- Search performance reports clearly identify their source and distinguish impressions, clicks, ranking metrics and actual platform visits.
- Search integrations continue to work safely if an API is unavailable or credentials expire; public publishing must not be disrupted.


## Social Media and Distribution Centre

### Purpose
Provide an integrated social publishing workspace so authors and publishers can promote their own public content through social networks from the Global Knowledge Exchange dashboard. Social sharing and distribution should increase discovery and return visits to the platform; it must not require users to surrender ownership of their social accounts.

### Supported networks
Design provider adapters for:
- Facebook Pages
- Instagram professional accounts (Business and Creator, subject to Meta's current API permissions)
- Threads
- LinkedIn member profiles and eligible organisation Pages
- YouTube channels, including eligible video and Shorts publishing
- TikTok accounts, subject to Content Posting API permissions and audit requirements
- X
- Pinterest
- Telegram channels/bots
- WhatsApp sharing and eligible business messaging features, subject to WhatsApp's rules and consent requirements
- Bluesky
- Mastodon
- Reddit, only where current API access and commercial-use terms permit it
- Other networks may be added through the same adapter architecture after technical and policy review.

Do not claim every network supports identical publishing, scheduling, analytics, comments or messaging functions. Each network has its own account types, permissions, formats, quotas, app review and commercial terms. Verify current official developer documentation before implementation.

### Author and publisher features
- Connect and disconnect a social account through the network's official OAuth or approved authorisation flow. Never ask users to provide social passwords.
- Show connected account name, network, account type, permission status, token expiry/renewal status and last successful sync.
- Create a social post from an article, book, publication, event or author profile.
- Generate editable platform-specific copy, headline, excerpt, hashtags, image/video crop and link preview. The author must be able to review and approve before publication.
- Allow different captions and media for each network instead of blindly duplicating identical posts.
- Schedule posts using the user's time zone, with a calendar, queue, draft status and cancellation/edit controls.
- Support immediate publishing where the network API and account permissions allow it.
- Provide a manual share/copy/download fallback where automated publishing is unavailable.
- Show a clear per-network status: Draft; Awaiting approval; Scheduled; Publishing; Published; Failed; Re-authorisation required; Unsupported format.
- Include retry controls for recoverable errors, while preventing duplicate posts after uncertain API responses.
- Preserve a link back to the canonical Global Knowledge Exchange article or product, using appropriate campaign tracking parameters that do not expose personal data.
- Let authors decide whether a post is public, private, unlisted or not shared, according to the destination network's available options.

### Social calendar and campaign management
- Provide a unified calendar for scheduled and published posts across connected networks.
- Allow authors and publisher teams to plan campaigns around new articles, book launches, newsletters, courses and events.
- Support approval workflows for teams: author drafts, editor/manager approves, authorised account publishes.
- Support reusable campaign templates, saved hashtag groups and brand voice settings.
- Provide a link-in-bio / public creator profile page with selected links, publications, books and subscription offers.
- Allow bulk scheduling only with rate limits, policy compliance and safeguards against repetitive spam.

### Analytics and audience reporting
- Where supported by each platform's official API, show post reach, impressions, engagements, clicks, video views and follower changes.
- Distinguish native-network metrics from Global Knowledge Exchange website analytics and attributed conversions.
- Provide per-post and per-network reporting, date filters and exportable summaries.
- Use campaign tags and privacy-respecting analytics to measure visits, registrations, subscriptions and purchases referred from social posts.
- Do not scrape private social data or claim metrics that the connected API does not provide.
- Explain reporting delays, metric definitions and API limitations.

### Social integrations as a platform capability
- The Founder can enable or disable each network integration globally and configure approved application credentials securely.
- Individual users connect their own accounts and grant only the permissions required for the features they choose.
- Store access and refresh tokens encrypted server-side, restrict access by tenant and user, rotate/revoke tokens safely and never expose tokens in browser code, logs or GitHub.
- Maintain a provider adapter architecture so a change in one social network does not break publishing on other networks.
- Where direct native API integration is too expensive or operationally burdensome, evaluate an optional third-party unified publishing provider. Do not make the platform dependent on a paid vendor without Founder approval; disclose vendor costs and provide an exit/migration strategy.
- Respect each network's API terms, branding rules, rate limits, app review, content policies, music/media rights and commercial-use restrictions.
- Do not promise automated publishing on any network until the app has the required approval and the relevant account type is eligible.

### Social monetisation and platform policy
- Social networks are distribution channels, not a source of guaranteed platform income.
- Do not sell fake followers, engagement, likes, comments or automated interactions.
- Do not automatically post unsolicited promotional messages or scrape contact lists.
- Paid partnerships and sponsored posts must be clearly disclosed under applicable law and network policies.
- Social traffic campaigns may promote subscriptions, books, paid research and events, but the destination must accurately describe the offer and price.
- Authors retain control of their connected accounts and can disconnect them at any time. Disconnecting must revoke or delete stored credentials where possible without deleting their Global Knowledge Exchange content.

### Social Media Centre acceptance tests
- A user can connect a supported social account through its official authorisation process without sharing a password.
- The user can create platform-specific captions, preview the post and approve it before publishing.
- Scheduled posts use the correct time zone and show a reliable status.
- Failed or expired-token posts display a useful error and do not silently duplicate content.
- Unsupported features fall back to manual sharing with clear explanation.
- The user can disconnect an account and revoke stored credentials.
- Analytics show only metrics actually available through the connected network's approved API.
- One network's outage or API change does not interrupt core article publishing or other network integrations.
- Founder-level controls and audit logs cover platform integration settings without granting the platform access to users' social passwords.


## Founder Bookshelf, Direct Book Links and First-Party Book Sales

### Purpose and equal platform access
The Founder / Platform Owner must be able to publish, list, promote and sell their own books through Global Knowledge Exchange using the same core publishing, product, checkout, payment-confirmation, delivery and reporting infrastructure made available to other eligible authors and publishers. The platform must not be designed only as a marketplace for other people's products while forcing its owner to complete sales elsewhere.

The Founder Bookshelf is a first-party publisher workspace owned by the platform operator. It is distinct from the public marketplace catalogue and from the Founder administration console, but it uses the same secure commerce services. The Founder may also operate an ordinary author/publisher profile for editorial publication purposes without losing platform-owner privileges.

### Book and publication catalogue
Provide a dedicated **My Books and Sales Centre** in the Founder dashboard with the ability to:
- Add a book manually or import an existing book listing from a supported sales/distribution service.
- Record title, subtitle, author, contributors, description, cover image, edition, language, publication date, ISBN or other identifier where available, format, file size, sample/preview, table of contents, categories, keywords, rights territory and accessibility information.
- Offer eligible formats such as eBook, PDF, EPUB, audiobook, print-on-demand or an external fulfilment listing. Only show formats that the platform can actually deliver or fulfil.
- Set a free sample, free book, fixed-price product, bundle, limited-time offer or other supported commercial offer.
- Set supported price and currency, territory availability, tax treatment, refund terms and product access conditions.
- Save drafts, preview the customer-facing product page, publish, unpublish, revise and archive listings.
- Maintain edition history and avoid presenting an ISBN or other identifier as verified unless it has been checked.

### Generated sales links and book pages
- Generate a permanent, shareable public product URL for every published book, using a readable slug and a stable product identifier.
- Provide a **Copy book link** action and a link-management view showing active, disabled and redirected links.
- Allow the Founder to generate optional campaign-specific tracked links for LinkedIn, Facebook, Threads, email newsletters, websites, QR codes and other approved channels. Tracking must use non-sensitive campaign identifiers and must not expose a reader's identity.
- Support a public book landing page with cover, description, author/publisher details, formats, price, currency, sample, contents, rights/edition information, reviews only when genuine and properly sourced, and a clear purchase action.
- Allow the Founder to share a book page as a normal link and to create a platform-specific social promotion from the Social Media and Distribution Centre.
- Preserve redirects when a book slug changes so previously distributed links continue to work.
- Where an existing external sales page is supplied, allow it to be recorded as an **External purchase option** with a clear destination label. Do not disguise an external checkout as a Global Knowledge Exchange checkout or claim that an external sale was processed by the platform.

### Integrated checkout and payment processing
- For products configured for first-party sale, provide a secure Global Knowledge Exchange checkout using an approved payment-provider integration.
- Show the customer the total price, currency, applicable taxes, any disclosed fees, format, delivery method and refund terms before the customer confirms payment.
- Support one-time book purchases first. Add recurring book clubs, instalments, subscriptions or other billing models only after the selected provider and accounting model have been verified.
- Use provider-hosted checkout or tokenised payment components. Never store full card numbers, CVV/security codes, online-banking passwords or one-time passcodes.
- Confirm payment from a verified server-to-server provider notification or authenticated provider status check, not merely from a browser redirect or customer screenshot.
- Make payment processing idempotent so repeated callbacks cannot create duplicate orders, charges, receipts or downloads.
- Create an order record, transaction ledger entries and customer receipt only after the provider confirms the relevant payment state.
- Support payment-pending, successful, failed, expired, refunded, partially refunded, disputed and chargeback states with clear customer-facing explanations.
- Do not unlock paid downloads or mark an order as paid based solely on an unverified client-side event.
- Keep test mode and live mode separate. The Founder must be able to test the complete purchase, failure, refund and reconciliation journey before enabling live checkout.

### Digital delivery and customer account
- After confirmed payment, deliver the purchased file through a secure, access-controlled download or reader, or provide the customer with a secure fulfilment link.
- Use expiring or revocable download links, sensible download limits and access logging. Do not expose the permanent storage location or a public unrestricted file URL for paid products.
- Provide a customer library containing purchases, receipts, download/reading access, order status and support/refund request route.
- Send an order confirmation and receipt by email, with a secure route back to the customer's library.
- Preserve access in accordance with the product's disclosed terms and applicable consumer law; explain what happens if a file is updated, withdrawn or replaced.
- For print books and physical fulfilment, integrate only with a verified fulfilment provider or clearly label the listing as an external order. Track fulfilment status where the provider supports it.

### Founder revenue, fees and accounting treatment
- Record the Founder’s book sales in the same transaction ledger and reporting system as third-party book sales, but classify them as **Founder-owned product revenue**.
- Do not charge the Founder an ordinary third-party author marketplace commission on sales of products owned by the platform operator. This exemption does not remove payment-processing costs, taxes, refunds, chargebacks, fulfilment costs or other disclosed third-party expenses.
- Display gross book sales, discounts, tax, payment-processing fees, refunds, chargebacks, fulfilment costs, net proceeds and settlement received as separate values.
- Keep Founder-owned product proceeds distinct from funds collected on behalf of independent authors, publishers, advertisers or institutions.
- Provide book-level and date-range reports for visits, product-page conversion, orders, units sold, gross sales, refunds, net proceeds and traffic-source/campaign attribution, subject to privacy and provider reporting limits.
- Permit CSV or spreadsheet export of the Founder’s own book catalogue, orders and sales statements.
- The Founder can set and revise prices and offers, subject to clear customer notice and any orders or subscriptions already placed.

### External sales links and multi-channel catalogue
- Permit the Founder to attach verified external purchase links for existing listings on services such as Selar, Sọna, AfriKDP, Leanpub or other distributors, where the Founder supplies or confirms the exact URL.
- Display external links as separate purchase options and clearly state that payment, fulfilment, customer support and refunds for those external transactions are handled by the external provider unless a documented integration establishes otherwise.
- Where a distributor offers an approved API or affiliate programme, integrate only after verifying its current technical access, commercial terms and tracking rules.
- Do not scrape private seller dashboards, invent affiliate tracking, claim external sales data that is not available, or count an external click as a completed platform sale.
- Allow a book to have both a Global Knowledge Exchange checkout and external purchase options when rights, pricing and distribution agreements permit.

### Payment-provider, country and launch safeguards
- Evaluate payment providers for the platform operator's actual Nigerian business/owner status, supported settlement account, one-time transactions, international cards, supported currencies, refunds, disputes, chargebacks, webhooks, reporting and applicable KYC requirements.
- Verify provider terms and current Nigerian eligibility before selecting or implementing a live payment route. Do not assume that marketplace split-payment products or international marketplace features are available to a Nigerian platform operator.
- Keep provider credentials in server-side managed secret storage. Never place bank account details, API secrets, webhook secrets or identity documents in GitHub, public pages or browser code.
- Configure the Founder’s verified settlement destination only through the provider's secure onboarding and account settings when implementation is ready. Do not collect bank credentials in the public book editor.
- Obtain appropriate advice on Nigerian tax, VAT, consumer protection, digital content rights, data protection and any payment-intermediation obligations before public launch.
- If no suitable provider is approved, keep product pages and external purchase options available while clearly disabling first-party checkout. Never display a fake payment button or simulate a successful transaction.

### Founder Bookshelf acceptance tests
Before first-party book sales go live, verify that:
1. The Founder can create and publish a book listing without applying for ordinary author status.
2. Each published book receives a stable public URL that can be copied and shared.
3. The Founder can create separate campaign links and view attributed visits without collecting unnecessary personal data.
4. A customer can see the exact product, format, price, currency, taxes/fees where applicable and refund terms before checkout.
5. A successful provider-confirmed payment creates one order, one ledger record set, a receipt and the correct digital or fulfilment entitlement.
6. Failed, pending, duplicated, refunded and disputed payment events do not grant incorrect access or corrupt the ledger.
7. Paid digital files are delivered securely and are not exposed through unrestricted public storage URLs.
8. The Founder’s own products are not charged the ordinary third-party author commission, while actual processing fees, taxes and refunds remain accounted for.
9. Founder product revenue is reported separately from third-party creator liabilities and platform commission income.
10. External distributor links are clearly labelled and are not misrepresented as platform-processed payments.
11. The Founder can export book catalogue and sales records.
12. Checkout remains disabled until the payment provider, settlement route, webhook verification, legal terms and live-mode tests are complete.



## Global Affiliate and Referral Programme

### Purpose and programme structure
Build a platform-wide affiliate programme that allows approved individuals, authors, publishers, educators, organisations and other eligible partners to refer customers to products and services sold through Global Knowledge Exchange and earn disclosed commissions on qualifying, completed transactions.

The programme must support two distinct activities:
1. **Affiliate promotion:** a participant promotes another eligible author's, publisher's or the platform's products and earns the commission assigned to that offer.
2. **Referral acquisition:** a participant refers a new reader, author, publisher or institutional customer and may receive a defined reward where the platform has explicitly enabled that referral campaign.

Do not treat ordinary social sharing, a click, a registration or an uncompleted checkout as a commissionable sale unless the specific campaign expressly defines that event as eligible.

### Affiliate dashboard and registration
Provide an Affiliate Centre accessible from the user's existing account, with:
- Application and approval status, programme terms and eligibility requirements.
- A unique affiliate identifier and automatically generated referral links.
- Product catalogue showing eligible books, eBooks, courses, subscriptions, events, reports and institutional plans.
- Commission rate or fixed reward, attribution rule, attribution window, eligible territories, exclusions and campaign end date for each offer.
- Link and campaign creation, editable tracking labels and optional coupon codes where supported.
- Clicks, qualified leads, conversions, approved sales, pending commissions, rejected transactions, reversals and payable balance.
- Date filters, product filters, traffic-source reporting and downloadable statements.
- Creative assets and approved promotional descriptions that affiliates may use, with usage and brand guidelines.
- Support, dispute and programme-termination information.

Affiliate status must be separate from author, publisher and Founder roles. A person may hold multiple roles under one account, subject to conflicts, disclosure and fraud controls.

### Affiliate links, attribution and conversion tracking
- Generate unique, stable referral URLs for approved affiliates and eligible products or campaigns.
- Attribute a qualifying order only according to a published attribution policy. The Founder can configure a consistent model, such as last eligible affiliate click, and a defined attribution window for each programme or offer.
- Record the relevant referral identifier, campaign, timestamp, landing product and attribution decision in a privacy-respecting server-side event record.
- Use first-party attribution mechanisms and consent controls appropriate to applicable privacy and cookie laws. Do not rely on covert fingerprinting or unauthorised cross-site tracking.
- Preserve attribution when a customer moves from a product page to checkout, signs in or completes a purchase later within the valid attribution window, where technically and legally permitted.
- Define how coupon-code attribution interacts with link attribution, including conflict resolution and whether a code can override an earlier referral.
- Prevent duplicate commission attribution when an order has multiple clicks, multiple callbacks, repeat browser sessions or multiple payment notifications.
- Do not attribute commissions to an affiliate's own purchases, their controlled accounts or artificial transactions unless a clearly defined and lawful exception is approved.
- Do not claim a conversion based solely on a click, browser redirect, unverified screenshot or client-side event. Commission eligibility must depend on a verified order and payment state.

### Commission rules and commercial controls
- Allow the Founder to configure commission structures by product, publisher, campaign, affiliate tier, customer type or approved referral event.
- Support percentage-of-net-eligible-sale and fixed-amount commissions where the accounting model can calculate them accurately.
- State the commission basis explicitly: whether calculated on product price before or after discounts, taxes, payment-processing costs, fulfilment costs and refunds.
- Display the commission rate, eligible products, attribution model, attribution window, currency, exclusions, validation period and payout conditions before an affiliate accepts an offer.
- Permit authors and publishers to opt eligible products into affiliate promotion and set or accept a commission within platform limits.
- The Founder may create platform-wide campaigns and may approve special rates for selected partners, with changes recorded in an audit log.
- Commission changes apply prospectively and must not silently alter commissions already earned under a previously accepted offer.
- Do not calculate an affiliate commission on tax, refunded amounts, chargebacks or other excluded amounts where the published commission formula excludes them.
- Keep affiliate commissions separate from author/publisher proceeds, payment-provider fees and the platform's own net revenue.

### Validation, refunds and fraud prevention
- Place commissions in a pending state until payment settlement and the disclosed validation period or return/refund window has passed.
- Reverse or adjust commissions for full or partial refunds, chargebacks, fraudulent orders, cancelled orders and confirmed policy violations, according to the published terms.
- Maintain a clear transaction-level explanation for approved, pending, rejected, reversed and paid commissions.
- Detect suspicious patterns such as self-referrals, repeated payment instruments, fake accounts, bot traffic, cookie stuffing, forced clicks, misleading redirects, trademark bidding where prohibited, spam, incentivised purchases without disclosure and fabricated leads.
- Provide manual review, evidence retention, appeal and dispute processes. Do not confiscate legitimate earnings without a documented reason and review route.
- Apply rate limits and abuse monitoring to referral link creation, clicks, coupon use and conversion events.
- Do not permit affiliates to make false income claims, misrepresent a book or service, impersonate authors, hide material conditions or use deceptive advertising.

### Payouts, tax and financial records
- Provide a commission ledger with order reference, product, affiliate, attribution evidence, commission basis, rate, currency, deductions, status and payment reference.
- Establish minimum payout thresholds, payout frequency, supported countries/currencies, verification requirements and payment methods only after provider and legal review.
- Verify affiliate identity and payout destination as required by applicable law, provider terms and risk controls before releasing funds.
- Support downloadable statements and a clear reconciliation between approved commissions, adjustments, amounts paid and outstanding liabilities.
- Keep funds payable to affiliates separate from platform revenue and from author/publisher balances.
- Do not promise instant payouts, automatic split settlement or a specific payout date until the payment provider and operating model have been tested and approved.
- Explain applicable tax documentation, withholding or reporting requirements for the countries served and obtain appropriate professional advice before launch.

### Founder affiliate participation and platform revenue
- The Founder may participate as an affiliate and promote eligible third-party books, publications, courses and services using the same transparent tracking and reporting rules available to other approved affiliates.
- The Founder may also promote the Founder-owned books listed in the Founder Bookshelf. A Founder-owned product sale is recorded as Founder product revenue, not as an affiliate commission payable to the Founder. This prevents artificial self-commission accounting.
- The platform may earn revenue from affiliate-enabled sales through its disclosed marketplace commission or other published commercial fee. Affiliate commission must be accounted for separately and must not be deducted from creator proceeds without the creator's disclosed agreement.
- Provide Founder-level reporting for programme-wide sales, gross eligible value, affiliate commissions pending/approved/paid, platform revenue, refunds, chargebacks, fraud flags, top campaigns and outstanding liabilities.
- The Founder can pause a campaign, suspend an affiliate, disable new referrals or stop the programme in an emergency, while preserving transaction history and resolving valid accrued obligations under the programme terms.

### Disclosure, privacy and programme integrity
- Require affiliates to make clear and conspicuous disclosures when they may earn a commission from a referral or purchase, in accordance with applicable advertising and consumer-protection rules.
- Require sponsored placements and paid endorsements to be labelled clearly and separately from independent editorial recommendations.
- Provide approved disclosure wording and examples, but make affiliates responsible for disclosures in the channels they control.
- Publish programme terms covering eligibility, prohibited conduct, attribution, commission calculation, validation, reversals, payment, taxes, privacy, intellectual property, termination and appeals.
- Collect only the tracking and identity information needed to operate the programme, prevent fraud, account for commissions and meet legal obligations.
- Provide applicable privacy notices, consent choices, data access and deletion processes, subject to lawful financial-record retention.
- Never sell customer personal data or disclose private reading histories to affiliates. Affiliates receive only the reporting information needed to understand their own referrals.

### Affiliate programme acceptance tests
Before launch, verify that:
1. An eligible user can apply, review the terms and receive approval before generating active affiliate links.
2. Each approved affiliate can generate and copy a unique product or campaign referral link.
3. A test customer can follow the link, complete a verified purchase and receive the correct product entitlement.
4. The system attributes the order according to the disclosed model and window, without duplicate attribution.
5. The affiliate dashboard distinguishes clicks, conversions, pending commissions, approved commissions, reversals and paid commissions.
6. Refunds, partial refunds and chargebacks adjust commissions correctly and leave an auditable record.
7. Self-referrals, fake orders and prohibited traffic are detected or flagged for review.
8. The Founder can configure commission rates and campaigns without changing already-earned commission terms retroactively.
9. The Founder can promote third-party products as an affiliate while Founder-owned product sales remain classified as direct product revenue.
10. Affiliate payouts are not enabled until identity checks, payment-provider eligibility, settlement, tax treatment and reconciliation have been verified.
11. Customer privacy, consent and affiliate disclosure requirements are enforced and documented.
12. Affiliates can export their own statements and submit a dispute or appeal through a documented process.


## Global Product Marketplace

Global Knowledge Exchange must include a multi-vendor marketplace where approved individuals, creators, businesses and institutions can list and sell eligible physical and digital products. The marketplace is distinct from the books-and-publications catalogue but may cross-list eligible books and learning products with the seller's consent.

### Seller onboarding and storefront
- Provide seller registration/application, identity and business verification appropriate to risk, seller profile, public storefront URL and seller dashboard.
- A seller may operate as an individual creator, registered business, publisher or institution. Display the seller's legal/trading identity and contact/support route as required by applicable law.
- Sellers manage their own product catalogue, prices, stock, variations, product images, descriptions, specifications, categories, shipping/fulfilment options, returns policy and availability.
- Provide seller terms, prohibited/restricted product rules, intellectual-property warranties and listing moderation.
- A seller's storefront must show products, seller information, dispatch estimates, delivery coverage, accepted fulfilment methods, return/refund terms and customer support contact.

### Product catalogue and product pages
- Support physical goods, downloadable digital products, books, educational materials, software licences where lawful, services and event tickets only where the platform has the relevant fulfilment and legal controls.
- Product records include title, seller, description, category, price, currency, SKU, images, attributes/specifications, variants, inventory quantity, condition, shipping weight/dimensions where applicable, digital file/licence entitlement, status and timestamps.
- Product pages must provide readable descriptions, image galleries, price/currency, availability, seller identity, delivery/collection arrangements, dispatch estimate, returns/refunds information and a clear purchase action.
- Support search, filters, category pages, seller storefronts, featured collections and related products. Paid placement must be labelled as sponsored.
- Generate a stable public product URL and seller storefront URL only after a product has been saved and published on the backend. Provide copy/share controls and QR-code support as a later enhancement. Do not generate a misleading permanent link from an unsaved browser-only draft.
- Provide product SEO fields, canonical URLs, social sharing metadata and structured product data where accurate.

### Seller listing and management workflow
- A simple seller wizard: product type; title and description; category; images/files; price and currency; inventory/variants; delivery or digital fulfilment; returns; preview; submit/publish.
- Save drafts, preview listings, submit new sellers/listings for moderation, edit existing listings and pause/unpublish products.
- Provide inventory alerts, stock adjustments, order notifications, listing analytics, product performance and customer enquiry management.
- Preserve seller ownership of product descriptions and images subject to the platform licence needed to display and market the listing.
- Do not allow one seller to edit another seller's products or view another seller's private orders.

### Pricing, checkout and order management
- Display the actual price and currency before checkout. Make taxes, shipping/delivery charges, payment fees if charged to buyers, discounts and final total clear before confirmation.
- Support fixed prices initially; product variants, discounts, bundles and seller-defined shipping rates can be enabled when the backend supports them.
- Maintain order states such as awaiting payment, paid, accepted, processing, dispatched/ready for collection, delivered/fulfilled, cancelled, refund requested, refunded and disputed.
- Provide buyer order history, receipts, order status, seller contact and a documented dispute process.
- Record stock reservation and release rules to prevent overselling, including payment timeouts and failed/cancelled orders.

### Seller-controlled delivery and fulfilment
- At listing or store level, the seller selects and describes fulfilment methods: seller-arranged courier, buyer-arranged pickup, local collection, seller delivery, third-party logistics partner or digital delivery.
- The seller sets delivery destinations/coverage, delivery fees, dispatch/handling time, estimated delivery range, collection point/instructions and any geographic restrictions.
- For physical products, order confirmation must state who arranges delivery, who pays, the delivery estimate and the seller's responsibility for dispatch and proof of fulfilment.
- Sellers may add carrier name, tracking number, dispatch date and delivery status. Buyers can view these details from their order account.
- Platform-managed logistics is optional and must not be implied unless a contracted logistics integration is actually operating.
- For digital products, provide secure post-payment access/download or licence delivery, download limits where justified, anti-abuse controls and a clear support route.
- Establish clear rules for lost, damaged, late, misdescribed and undelivered orders, returns, refunds and chargebacks.

### Marketplace revenue and financial controls
- The Founder/Platform Owner sets a transparent marketplace commission or seller plan. Show the applicable fee and its calculation basis before the seller activates a listing or accepts an order.
- Keep separate ledger entries for item subtotal, delivery charge, tax, discount, payment processing cost, refund/chargeback, platform commission and seller payable.
- Separate platform-owned revenue from amounts collected for sellers. Reconcile orders, provider settlements, refunds and seller liabilities.
- Seller payout onboarding, identity checks, supported currencies, settlement timing and split payments depend on payment-provider eligibility and applicable Nigerian and destination-market rules. Never promise automatic split payouts before they are verified and tested.
- The platform may offer optional paid storefront plans, promoted listings (clearly labelled), seller analytics and value-added services, with published prices.
- Provide invoices/receipts and downloadable seller statements, subject to local tax rules.

### Trust, safety and marketplace governance
- Publish prohibited and restricted goods policies, counterfeit/IP complaint procedure, product safety requirements, seller verification rules, review moderation, returns/refunds policy and dispute escalation.
- Provide report-listing and report-seller controls, moderation queue, takedown and appeal workflow, repeat-offender controls and audit history.
- Prevent fake reviews, manipulated ratings, misleading claims, hidden sponsored placement and deceptive price presentation.
- Collect only necessary buyer/seller data, protect addresses and contact details, and do not expose buyer personal information to unrelated sellers or advertisers.
- Apply consumer protection, product safety, privacy, tax, e-commerce and cross-border trade rules in relevant jurisdictions.

### Marketplace acceptance tests
Before public commerce launch, verify that:
- A seller can apply, complete required checks and create a storefront.
- A seller can add, edit, preview, publish, pause and remove a listing within policy.
- A product page shows accurate price, currency, description, availability, seller and fulfilment terms.
- A stable product URL works for a published product and can be copied/shared.
- A buyer can complete a test purchase, receive confirmation and see an order record.
- The seller receives an order and can update processing and fulfilment status.
- Delivery responsibility, fees, destination, estimate and tracking (if available) are clear to the buyer.
- Digital access is granted only after confirmed payment.
- Refunds, cancellations, disputes, chargebacks and stock adjustments reconcile correctly.
- Seller payable amounts and platform commissions are separately and accurately accounted for.
- Unauthorised users cannot access private seller or buyer records.
- Moderators can remove unsafe or prohibited listings and record reasons and appeals.

### Launch boundary
The static repository can host a marketplace design prototype and non-transactional listing demonstration only. Real seller accounts, persistent product listings, stable public product URLs, checkout, inventory, order records, delivery tracking, commissions and payouts require the authenticated backend, database, secure media storage, payment-provider approval, operational policies and end-to-end testing. Do not present prototype forms, demo products or generated preview links as live listings or transactions.


## Seller and affiliate onboarding, product photography and tax-field design

### Simple seller registration and verification
- Provide a short seller application with account type (individual, registered business, creator/publisher or institution), legal/public name, country, email and optional public website/social channel.
- Explain verification steps in plain language and show status: application received, information needed, under review, verified, declined with reason, or suspended.
- Complete identity, business and payout verification through a secure backend and approved verification/payment-provider flow. Do not collect identity-document numbers, bank credentials or sensitive files in a static browser form or public repository.
- Permit a seller to prepare drafts while review is pending, but do not activate public sales or payouts until required checks are complete.

### Product images and media
- Let sellers upload multiple product photographs, preview/reorder them, choose a cover image, add descriptive alt text and remove/replace images before publishing.
- Validate file type, size, dimensions and malware safety on the server; strip risky metadata where appropriate; store media in private-controlled object storage and serve optimised derivatives.
- Preserve image ownership/licensing declarations and provide a report/takedown route. Do not treat a local browser preview as a completed upload.

### Affiliate registration and verification
- Provide a separate affiliate application, linked to the same account system, with name, country, email, promotion channel, optional channel URL and a short description of the intended audience/method.
- Explain eligibility, approval, disclosure rules, prohibited promotion, commission basis, attribution window and payout conditions before acceptance.
- Show affiliate verification and approval status. Enable active tracked links only after approval and required identity/payout checks; allow affiliates to promote only products whose sellers have opted in.
- Provide a searchable eligible-product catalogue, commission disclosure, unique link generation, campaign labels and conversion/commission dashboard after backend implementation.
- A user may hold seller and affiliate roles under one account, with conflict/self-referral controls and distinct accounting.

### Country-specific tax registration and compliance policy
- Tax requirements must be determined by the user's country of residence/operation, the country of the transaction, the user's role, the product or service, the user's legal status and any applicable statutory threshold or exemption. Do not impose one global tax-registration rule.
- **Account creation:** where the law does not require a tax identifier or tax document merely to open an account, do not make it a compulsory registration field. This is the intended default for Nigeria and other African markets where no such registration-stage legal requirement applies to that user or activity. A Nigerian or other African seller or affiliate must be able to create an account without supplying a tax ID at registration where legally permitted.
- Do not assume that all African countries have identical rules. Maintain a country-by-country rules register, reviewed by qualified local advisers, and update it when laws or official guidance change. A country setting alone must not be treated as legal advice or as proof that a user is exempt.
- **Conditional requirements:** where a country's law expressly requires tax registration or tax information at account opening for a particular category of person or regulated activity, request only the required information and explain the legal basis before the user proceeds.
- **Selling and earning:** apply the relevant country's tax, invoicing, withholding, reporting and record-keeping rules to the actual activity and transaction. Do not infer that permission to register without a tax ID means permission to trade tax-free or that no tax obligations exist.
- **Payout and statutory reporting:** request tax identifiers, residency declarations, withholding documentation or other tax information at the point when applicable law, a payment provider or a valid reporting obligation requires it. Where legally required information is missing, explain the requirement and restrict only the affected transaction or payout function, rather than unnecessarily blocking unrelated account access.
- For Nigeria and other African markets, do not demand tax IDs as a blanket onboarding condition absent a verified legal basis. Equally, do not promise exemption from taxes or statutory reporting; apply current national and subnational requirements as relevant.
- Do not suppress, misstate, evade or bypass tax obligations. The platform must calculate, collect, report or withhold taxes where required, and maintain appropriate records. Obtain jurisdiction-specific tax advice before enabling cross-border commerce.
- Keep tax data private, access-controlled and encrypted; collect only what is necessary, explain its purpose and retention period, and restrict staff access.

### Acceptance tests
- Seller can submit a short application and see a clear verification status; required secure checks gate live selling and payouts.
- Seller can select multiple image files, preview them, choose a cover and publish only after secure server upload and moderation.
- Affiliate can apply separately, receive a decision and activate unique product links only after approval.
- Affiliate dashboard shows eligible products, disclosed commission terms and verified conversions; self-referrals and duplicate attribution are controlled.
- Tax fields are conditional by jurisdiction and legal trigger, never used to bypass an actual obligation.


## Search discovery, public credibility and platform identity

### Permanent platform identity
- The public platform name and heading are fixed as **GLOBAL KNOWLEDGE EXCHANGE** with the subtitle **A platform for the world's independent voices**.
- Global Knowledge Exchange is the open multi-author platform. Sunday Okekwu Independent Research Centre is identified accurately as its founding research publisher, based in Lagos, Nigeria; the Centre is not presented as the platform's only publisher.
- Public pages explain who operates each publication, how submissions are handled, what review has actually occurred, how corrections are made and how readers can contact the responsible publisher.
- Do not claim university status, accreditation, scholarly database indexing, peer review, certification, endorsement or institutional partnerships unless independently verified and documented.

### Technical search visibility
- Every public page must have a unique descriptive title and meta description, a clear primary heading, crawlable internal links, mobile-responsive layout, accessible text and meaningful image alt text.
- Generate canonical URLs from the actual deployed GitHub Pages base URL at build time. Do not hard-code an unconfirmed custom domain or publish placeholder canonical URLs.
- Generate XML sitemap and robots.txt from the deployed base URL during deployment. Include only intended public, indexable pages; exclude private dashboards, draft content and pages marked noindex.
- Add accurate Open Graph and social-card metadata and structured data appropriate to each page. Never invent ratings, reviews, awards, citations or peer-review status.
- Keep URLs stable, use descriptive slugs, avoid duplicate versions and provide redirects when URLs change where hosting permits.
- Public research articles must have permanent URLs and page-level metadata: author, publisher, publication date, revision date, abstract, subject terms, references, research type, methods, limitations, conflicts and editorial status where applicable.
- Server-rendered or pre-rendered public article content is a production requirement. A JavaScript-only private dashboard is not a substitute for crawlable publication pages.

### Search engine connections and monitoring
- Provide a Founder Search Discovery Dashboard for Google Search Console and Bing Webmaster Tools connection status, ownership verification instructions, sitemap status, crawl/indexing diagnostics, search queries, clicks, impressions, indexed/excluded URLs, broken links, metadata completeness and publication-quality checks.
- Provide secure fields for verification tokens or provider OAuth where supported; never commit verification tokens, API keys or service-account credentials to the public repository.
- Provide submission links and guided instructions for Google Search Console, Bing Webmaster Tools and IndexNow where appropriate. Search-engine submission is a request or hint, not a guarantee of crawling, indexing or ranking.
- Show “not connected”, “awaiting verification”, “connected” and “data unavailable” states honestly. Never display invented traffic, indexed-page counts, search positions or analytics.
- Keep search analytics separate from reader-identifying data. Respect consent, privacy and provider terms.

### Research and publishing trust framework
- Publish a public Research & Publishing Standards page explaining submission, editorial screening, review models, research types, citations, authorship, corrections, retractions, conflicts of interest, funding disclosures, copyright and complaints.
- Every research output should distinguish conceptual argument, empirical analysis, policy commentary, review essay, working paper and other relevant publication types.
- Where empirical research is claimed, state data sources, sampling/selection, variables, analytical method, reproducibility limits and ethical constraints as applicable.
- Distinguish editorial screening from external peer review. Record reviewer role and review dates only where a documented process exists; protect reviewer confidentiality where agreed.
- Provide author identity and affiliation fields that are verified or explicitly self-declared. ORCID links may be provided when author-controlled and verified; an ORCID identifier alone is not proof of institutional affiliation or research quality.
- Preserve publication versions, correction notices, retraction notices and dated editorial decisions. Do not silently overwrite a material research correction.
- Distinguish platform-level trust from the merits of any individual article, author or seller. Inclusion is not a guarantee of correctness or endorsement.

### Global discovery and reputation development
- Create indexable topic hubs and publisher/author profile pages only when they contain substantive, accurate information and public work.
- Support distribution to professional networks, newsletters, social channels, repositories and relevant scholarly discovery services only through legitimate links, consent and available official APIs.
- Pursue genuine institutional collaboration, author references and backlinks; prohibit paid or fabricated endorsements, fake citations, link schemes and misleading ranking claims.
- Use original, evidence-based, useful content. Do not mass-produce thin pages or keyword-stuffed articles to manipulate search rankings.
- Measure success through qualified discovery, reader engagement, citation/referral quality, author participation and repeat readership—not raw page count alone.

### Release acceptance criteria
- Deployment produces valid canonical URLs, robots.txt and sitemap.xml using the actual GitHub Pages base URL.
- Public pages have unique titles/descriptions, accessible content and valid structured data without fabricated claims.
- Non-public or explicitly noindex pages are excluded from the sitemap and search indexing directives.
- Search Console and Bing connection states remain unverified until the owner completes provider-side verification and the platform confirms them.
- A new public research article can be crawled without login and has a stable URL, authorship, dates, references and transparent editorial status.
- No analytics, indexing or ranking figures are displayed unless retrieved from an authenticated provider or reliable source.


## Global Knowledge Exchange AI Centre

AI is a platform-wide capability available through a consistent assistant on every public page and, with role-appropriate permissions, inside author, editor, publisher and founder workspaces. It is a research and publishing assistant—not a substitute for evidence, human judgement, professional advice or editorial accountability.

### Visitor-facing assistant
- Provide a persistent, accessible AI assistant launcher on every public page, with a compact panel that can expand into a full research workspace.
- Preserve page context: the assistant may explain the current page, help locate related research, publications, authors, policies and platform functions, and cite the relevant platform page or publication.
- Offer clear task modes: Research a question; Explain a concept; Find publications; Compare sources; Build a research outline; Improve a draft; Explain citations; Navigate the platform.
- Let users choose whether a question should use only the platform's indexed library, approved external sources, or both. Clearly label the source scope.
- Search the platform catalogue first when the question concerns content published on the platform. Retrieve full text only where the visitor is entitled to access it.
- Support follow-up questions and session context with a visible option to clear the conversation. Do not silently turn conversations into public content or author training data.

### Author and institutional AI tools
- In the writing studio, offer optional brainstorming, outlines, title refinement, language editing, translation, summaries, keyword suggestions, metadata drafting and accessibility checks.
- Assist with research design: question formulation, literature-search plans, conceptual frameworks, variable definitions, methodology critique, limitations and counterarguments.
- Help format references and identify missing citation details, but never fabricate sources, DOIs, quotations, statistics, page numbers or claims of peer review.
- Distinguish verified source material, model-generated suggestions and author-supplied text. Encourage authors to verify every reference and material factual claim.
- Preserve the author's original draft and revision history. AI suggestions must be reviewable and accepted or rejected by the author; never overwrite or publish without explicit author action.
- Provide optional AI disclosure fields for authors to describe material AI assistance in accordance with publication policy.

### Founder and editorial AI workspace
- Provide the Founder/Platform Owner with an AI operations assistant for platform documentation, content discovery, policy drafting, quality checks, analytics explanations and administrative navigation.
- Allow authorised editors to use AI for triage, duplicate detection, reference completeness, language clarity, policy checklists and reviewer preparation. AI must not make final acceptance, rejection, takedown, payout or account-ban decisions.
- Provide auditable records for consequential AI-assisted administrative actions, with human approval before execution.
- Founder-only tools and private operational data must be protected by server-side role and permission checks; hiding a button in the interface is not access control.

### Model and provider architecture
- Use a provider-neutral AI gateway so the platform can connect to more than one model provider, including OpenAI and Anthropic/Claude where their current API terms, availability and pricing permit.
- Keep model-provider credentials on the server in managed secret storage. Never place API keys in browser JavaScript, public repository files or user-visible configuration.
- Allow the platform owner to configure approved providers, models, task routing, usage limits, budget alerts, fallback behaviour and emergency disablement.
- Use retrieval-augmented generation (RAG) over the platform's permission-aware research catalogue, with document-level access checks, source snippets and citations.
- Separate public content, private drafts, paid content, institutional workspaces and platform administration data into permission-aware retrieval scopes. Never retrieve material a user is not authorised to read.
- Apply rate limits, abuse prevention, prompt-injection resistance, content filtering, retention controls, encryption, monitoring and cost accounting.
- Provide model disclosure, source links, confidence/uncertainty language where appropriate, and a visible report-an-error mechanism. Do not present generated output as verified research.
- Support provider changes without rebuilding the entire website; retain exportable conversation and usage records subject to privacy and retention policy.

### Privacy, rights and responsible use
- Do not sell AI conversation data or expose private conversations to advertisers.
- Do not use private drafts, subscriber data or institutional documents to train external models unless the relevant rights, lawful basis, provider terms and explicit permissions have been established.
- Give users clear notice about what is sent to an external model provider, what is retained, and how to clear or request deletion of eligible conversation data.
- Minimise personal data in prompts; redact sensitive information where feasible.
- Respect copyright, access controls, licences, paywalls, database rights and applicable data-protection laws in every jurisdiction served.
- AI output must not be represented as legal, medical, investment, tax or other regulated professional advice. Route high-stakes questions toward qualified human professionals and authoritative sources.
- Provide accessible non-AI alternatives for core publishing and navigation functions.

### AI service tiers and cost governance
- Offer a useful free allowance with transparent limits, plus optional paid usage or subscription tiers if demand and unit economics justify them.
- Track token/input/output usage, provider charges, storage/retrieval costs and platform subsidy by account, organisation and feature.
- Apply quotas and spending ceilings to prevent unexpected bills. Allow the Founder to pause a provider or feature immediately.
- Do not promise unlimited AI access or free model inference. Provider API usage generally incurs variable costs and must be funded by a disclosed commercial model or capped platform budget.

### AI implementation and acceptance sequence
1. Define the AI privacy policy, permissions matrix, provider selection criteria, cost ceiling and user-facing disclosures.
2. Build the secure server-side AI gateway, provider adapter and usage ledger; test key isolation and emergency shutdown.
3. Add the public assistant launcher and page-aware help for platform navigation and public catalogue search.
4. Add permission-aware research retrieval with citations and paid/private-content access enforcement.
5. Add author writing and research tools with draft preservation, revision history and human acceptance.
6. Add editorial and Founder assistants with role-based access, audit logs and mandatory human approval for consequential actions.
7. Conduct security, privacy, factuality, accessibility, cost and abuse testing before production release.

### AI launch boundary
The current repository is a static front-end foundation. A persistent launcher or visual mock-up alone is not a functioning AI assistant. Live AI requires a secure backend, model-provider account/API credentials, permission-aware retrieval, privacy controls, monitoring and a funded usage plan. No provider has been connected and no live AI capability should be advertised until these components are implemented and tested.


### Prototype delivery note — search-first AI interface
The current static-site prototype adds a prominent homepage search field and a persistent Ask AI launcher across pages. The interface can route a submitted question to an external AI search provider (Perplexity by default, with ChatGPT and Claude destinations) or open a general Google web search. It also provides suggested prompts and a GKE-library-scoped web search shortcut. This is an external hand-off experience, not an embedded model response: the user leaves the platform to receive the answer from the selected provider. A native in-platform AI conversation, live web retrieval with citations rendered on GKE, account-level quotas, provider billing and permission-aware retrieval still require the secure backend and provider credentials described above.


## Native AI research service — implementation status

The repository now contains an initial Cloudflare Pages Functions endpoint at `functions/api/ai.js` and a site-wide client interface. The endpoint uses the OpenAI Responses API with web search, applies research-integrity instructions, validates request size and origin, and returns answer text with source citations. Cloudflare Turnstile server-side validation is mandatory before model requests are accepted.

This is an implementation in source control, not yet a live production service. The existing GitHub Pages deployment is static and cannot execute Pages Functions. Production activation requires a Cloudflare Pages deployment connected to this repository and the encrypted secrets `OPENAI_API_KEY`, `TURNSTILE_SECRET_KEY`, plus the public `TURNSTILE_SITE_KEY` setting. The model can be selected with `GKE_AI_MODEL`. API usage is billed separately from a ChatGPT consumer subscription.

The first AI release answers general research questions using web search. It does not yet perform retrieval across the complete GKE article/book corpus, preserve user chat history, authenticate members, apply per-user quotas, or provide an AI usage billing dashboard. Those are separate backend milestones and must be completed before high-volume public release.
