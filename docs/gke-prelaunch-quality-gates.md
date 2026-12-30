# GKE Pre-Launch Quality Gates

This release checklist is a control document, not a declaration that the platform is production-ready.

## Environment separation
- [x] Cloudflare Pages preview uses a dedicated D1 database, separate from the production D1 database.
- [x] Apply the repository migrations to the preview database only.
- [ ] Verify each new preview deployment is actually bound to the dedicated preview database.
- [ ] Keep production D1 migrations and production payment activation behind a separate release approval.

## Build and deployment
- [x] GitHub validation workflow passed for the SchoolPay dashboard commit.
- [ ] Confirm the latest preview deployment completed and serves the expected pages and API routes.
- [ ] Resolve and record any deployment or runtime errors before merge.

## SchoolPay functional tests
- [ ] School owner can view the correct school and its complete available financial reports.
- [ ] School activity register displays accurate actor, event, timestamp, record reference and metadata.
- [ ] Staff/access register is limited to owner and administrator roles.
- [ ] Lower-privilege roles cannot retrieve owner-only activity or staff data by changing request parameters.
- [ ] School data is tenant-scoped across every API query and mutation.
- [ ] Student enrolment, access-code issuance, fee assessment, offline receipt recording and statements reconcile.
- [ ] Manual remittance and automated debit cannot collect the same obligation twice.
- [ ] The 2% GKE service charge and 50/30/20 schedule reconcile to the underlying fee ledger.
- [ ] Affiliate commission is 5% of GKE service-charge funds actually received, not merely assessed or scheduled.

## Term-by-term service-charge calculation
- [x] Each term's 2% obligation is calculated independently from that term's active/adjusted fee assessments.
- [x] Settlement plans are unique by school, term and currency; Term 2 may therefore have a different obligation from Term 1.
- [x] Each term's 50% / 30% / 20% instalments are calculated from that term's own outstanding balance, after verified remittances for that same term.
- [ ] Authenticated preview test: create two terms with different assessed totals, approve each plan, and reconcile both term ledgers independently.
- [ ] Verify manual remittances and automated debits reduce only the matching term's outstanding balance.

## Payment safety
- [ ] Direct Debit provider approval and production credentials are verified with Paystack.
- [ ] Webhook signature, reference, amount, currency and duplicate-event checks pass.
- [ ] Failed, reversed, pending and uncertain provider outcomes pause safely and can be reconciled.
- [ ] Affiliate subaccounts and split groups remain disabled until a verified affiliate exists and Paystack confirms compatibility.
- [ ] No live debit or affiliate payout is enabled during preview testing.

## Security, reliability and usability
- [ ] Authentication, session expiry, CSRF protections and role permissions are tested.
- [ ] Cross-school access attempts are rejected.
- [ ] Sensitive account and payment information is not exposed in logs or to unauthorised roles.
- [ ] Error handling, monitoring and operational audit trails are verified.
- [ ] Mobile and desktop workflows are tested on ordinary network conditions.
- [ ] Backup, recovery and incident-response procedures are documented.

## Release decision
Do not merge or deploy this release to production until all mandatory tests above have evidence, all critical defects are closed, and the production database migration has been reviewed separately. A successful build is not proof of a successful user journey.
