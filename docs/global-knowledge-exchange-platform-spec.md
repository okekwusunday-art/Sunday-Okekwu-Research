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
