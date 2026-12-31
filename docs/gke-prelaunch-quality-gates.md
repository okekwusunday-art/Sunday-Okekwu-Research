# GKE Pre-Launch Quality Gates

This release checklist is a control document, not a declaration that the platform is production-ready.

## Environment separation
- [x] Cloudflare Pages preview uses a dedicated D1 database, separate from the production D1 database.
- [x] Isolated preview D1 contains all 28 SchoolPay module tables and migration 0028 webhook retry columns.
- [x] Read-only production audit confirms only 22 of 28 SchoolPay module tables and no migration 0028 webhook retry columns; automated settlement is not production-ready.
- [x] The preview deployment is bound to the isolated preview D1 database, not production.
- [ ] Review and approve production D1 migrations and production payment activation separately.

## Build and deployment
- [x] GitHub Actions run #962 passed the corrected source/schema regression suite on commit 0de66de6a9667c952e5b1fe927c8f79def5c31e5.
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
- [ ] Reconcile provider-confirmed GKE debit instalments to Paystack settlement reports and GKE bank credits before describing them as bank-settled or releasing any related affiliate commission.

## Payment-path corrections made in the draft branch
- [x] Paystack webhook events now have processing, processed and failed states; failed or abandoned claims can be retried without permanently suppressing provider redelivery.
- [x] Mandate callbacks are bound to the exact Paystack reference and matching customer email before an authorization can be stored or activated.
- [x] Successful debit events require the exact approved minor-unit amount, NGN currency, matching provider reference and transaction ID.
- [x] Late or mismatched provider outcomes are held for manual reconciliation instead of being falsely recorded as paid or automatically retried.
- [x] Confirmed, failed, rejected, paused, mismatched and uncertain payment paths write school audit events.
- [x] Automated collection is restricted to verified, active schools and does not start a second instalment while another instalment in the same plan is processing.
- [x] SQL-side 2% obligation calculations use integer quotient/remainder arithmetic to avoid multiplication overflow and floating-point rounding.
- [x] Settlement-plan creation, remittance submission and GKE receipt review now commit their key state changes and audit records together.
- [x] GitHub Actions SchoolPay payment-safety suite passed its webhook, mandate, collector-gate and retry-source regression checks; signed live-provider delivery remains untested.
- [x] Confirm migration 0028's webhook event columns (`processing_status`, `processed_at`, `last_error`) exist in isolated preview D1.
- [ ] Exercise signed webhook processing, failed-event retry and stale-processing recovery against real preview D1. Keep migrations 0029 and 0030 in the separate authentication workstream; preview `auth_sessions` currently lacks `auth_provider`, so migration 0030 remains unapplied.
- [ ] Complete authenticated owner journeys and Paystack test-mode Direct Debit end-to-end tests.
- [ ] Implement and test an authorised plan-amendment/reconciliation path for partial manual remittances after a settlement plan has been approved. Current safe behaviour is to pause collection when the approved instalments no longer fit the outstanding term balance.
- [ ] Define and test an operator-controlled recovery process for failed or uncertain debit attempts. No automatic retry is permitted.

## Authentication workstream (separate; not included in this correction pass)
- [ ] Keep Google sign-in and passkey browser verification as a separately tracked workstream.
- [ ] Do not treat authentication as complete until first registration, subsequent sign-in, expired/replayed challenges, suspended-account rejection and second-device registration are browser-tested.

## Founder and school authentication assurance (separate workstream)
- [x] Founder Google identity alone creates only a pre-authentication session; it does not grant Founder Control Centre access.
- [x] First-device passkey registration and subsequent passkey verification are bound to the same Google-authenticated Founder account and a five-minute, single-use challenge.
- [x] Founder administration is unlocked only after a successful WebAuthn assertion; old Founder sessions are invalidated by migration 0029.
- [x] Session records distinguish Google pre-authentication from password sessions; Founder access requires the Google session provider recorded by migration 0030.
- [ ] Apply migrations 0029 and 0030 to isolated preview and verify old sessions are rejected while new Google-plus-passkey sessions work.
- [ ] Browser-test first passkey enrolment, later passkey sign-in, expired/replayed challenges, suspended account rejection and second-device registration.

## Security, reliability and usability
- [ ] Session expiry, CSRF protections and role permissions are tested; Google/passkey browser assurance remains in the separate authentication workstream.
- [ ] Cross-school access attempts are rejected.
- [ ] Sensitive account and payment information is not exposed in logs or to unauthorised roles.
- [ ] Error handling, monitoring and operational audit trails are verified.
- [ ] Mobile and desktop workflows are tested on ordinary network conditions.
- [x] Backup, recovery and payment-incident procedures are documented in `docs/gke-operations-runbook.md`.
- [ ] Confirm the account's actual D1 Time Travel retention and complete a restore rehearsal in a separate empty D1 database.
- [x] Founder posted/reversed ledger-integrity reporting was tested against balanced and deliberately unbalanced synthetic transactions in CI.

## Release decision
Do not merge or deploy this release to production until all mandatory tests above have evidence, all critical defects are closed, and the production database migration has been reviewed separately. A successful build is not proof of a successful user journey.
