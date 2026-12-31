# GKE Operations Runbook: Backup, Recovery and Payment Incidents

**Status:** Procedure documented; restore rehearsal and scheduled off-platform exports are not yet evidenced. This document does not claim that a backup job has been configured.

## 1. Database identity and environment boundary

- Production D1: \`global-knowledge-exchange\` — \`c4c4a39a-2775-422b-8e31-62f05b89d12f\`.
- Isolated preview D1: \`gke-schoolpay-preview-isolated\` — \`32943c3b-178d-4b52-8de2-102188b72f50\`.
- Both databases were verified as D1 \`production\` storage-version databases on 31 December 2026. D1 Time Travel is therefore supported.
- Never run a restore, destructive migration, or data-cleanup command against production as a rehearsal.

## 2. Before a production release

1. Record the exact production commit SHA, current migration inventory, release approver and UTC timestamp.
2. Check the available Time Travel retention for the account's current Cloudflare plan. Cloudflare currently documents 7 days on Workers Free and 30 days on Workers Paid; do not assume which entitlement applies.
3. Capture the current production Time Travel bookmark:
   \`\`\`sh
   npx wrangler d1 time-travel info global-knowledge-exchange
   \`\`\`
4. Export the complete production database before any approved production migration:
   \`\`\`sh
   npx wrangler d1 export global-knowledge-exchange --remote --output=./backups/gke-production-YYYYMMDD-HHMMSS.sql
   \`\`\`
5. Verify the export file exists and has a plausible non-zero size. Store it encrypted outside this Git repository, restrict access, and record its checksum. Do not commit database exports, customer records, payment references, or secrets to GitHub.
6. Keep the export, bookmark, commit SHA and release record together. An export is a portable recovery copy; Time Travel is the short-window point-in-time recovery mechanism.

## 3. Restore rehearsal

A restore rehearsal is a release gate, not a production action.

1. Use a newly created, isolated D1 rehearsal database. Do not overwrite the existing preview database if it contains test evidence.
2. Import the SQL export into that empty rehearsal database:
   \`\`\`sh
   npx wrangler d1 execute gke-restore-rehearsal --remote --file=./backups/gke-production-YYYYMMDD-HHMMSS.sql
   \`\`\`
3. Verify the expected table inventory, critical row counts, foreign-key consistency, account/session state, school records, fee assessments, ledger entries, payment orders, remittances and audit events.
4. Run the backend migration validator and application regression suite against the restored rehearsal database.
5. Confirm that the public site and preview deployment can query the rehearsal data without exposing private records.
6. Record duration, errors, row-count comparisons, checksum, operator and outcome. Delete the temporary rehearsal database only after the evidence is retained and the owner approves its disposal.

## 4. Production incident containment

For a suspected payment, ledger, data-integrity or security incident:

1. Stop new releases and preserve the current commit SHA, Cloudflare deployment ID, request IDs, timestamps and relevant application audit records.
2. If automated SchoolPay collection may be involved, keep the collector disabled. The collector requires both \`GKE_SCHOOLPAY_DIRECT_DEBIT_ENABLED=true\` and \`GKE_SCHOOLPAY_AUTODEBIT_ENABLED=true\`, plus provider credentials and the encryption key. Do not enable either flag during investigation.
3. Do not retry an uncertain debit. Compare the GKE attempt, Paystack transaction verification, signed webhook event, school ledger and receiving-bank statement.
4. Pause the affected settlement plan and preserve its instalment and debit-attempt records. Do not delete or overwrite the evidence.
5. Reconcile the exact school, academic term, currency, amount, provider reference and transaction ID. A pending receipt is not cleared money; a successful provider response is not independently confirmed bank settlement.
6. Escalate any production restore decision for explicit Founder approval. A D1 Time Travel restore overwrites the database in place and can cancel in-flight queries.

## 5. Point-in-time recovery

Use Time Travel only after identifying the last known-good timestamp/bookmark and confirming the impact window.

- Inspect a historical point first:
  \`\`\`sh
  npx wrangler d1 time-travel info global-knowledge-exchange --timestamp="YYYY-MM-DDTHH:MM:SSZ"
  \`\`\`
- A production restore is destructive and requires explicit approval. Do not place a restore command in an automated workflow.
- Record the bookmark returned before and after restoration. Cloudflare documents that a restore can be undone by restoring to the prior bookmark.
- After an approved restore, verify database health, all required tables, ledger integrity, payment reconciliation, school tenant boundaries and public website behaviour before reopening operations.

## 6. Evidence required to close this gate

- [ ] Confirm the actual Time Travel retention available to this Cloudflare account.
- [ ] Produce and securely store a production SQL export before the first approved production migration.
- [ ] Complete a restore rehearsal in a separate empty D1 database.
- [ ] Reconcile restored row counts and critical financial records.
- [ ] Record a named incident operator and Founder escalation path.
- [ ] Confirm no automatic debit or payment retry can restart during incident containment.

**Control statement:** This runbook defines the required procedure. It is not evidence that a scheduled export, restore rehearsal, incident exercise or production recovery has already occurred.
