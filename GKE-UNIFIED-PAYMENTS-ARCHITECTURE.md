# GKE Unified Payments Architecture
**Status:** Approved product scope; implementation is staged and must not be represented as live until each workflow passes its acceptance tests.  
**Platform:** Global Knowledge Exchange (GKE)

## 1. Purpose
GKE must operate one unified payment, accounting, reconciliation and settlement architecture across four operational domains: Founder administration, SchoolPay, Artisan Services and Marketplace. These are not four independent payment systems. They are role-specific interfaces over shared payment records, provider integrations, a double-entry financial ledger and controlled settlement workflows.

The architecture must support multiple payment channels offered by an approved payment provider, while keeping the provider integration replaceable. Paystack is the currently selected provider for the first integration. For SchoolPay, each school must expressly authorise its settlement account inside GKE; GKE provisions a Paystack subaccount only after school verification. Transactions use `subaccount` with `bearer: subaccount` and a 0% GKE split, so the school bears Paystack's actual processing fee and receives settlement net of that fee. No live collection is enabled until production credentials, provider approval, webhook verification and end-to-end tests are complete.

## 2. Role-specific payment views

### Founder Control Centre
Founder has platform-wide financial oversight:
- All payment attempts and confirmed transactions across books/publications, SchoolPay, Artisan Services and Marketplace.
- Transaction reference, domain, payer/seller/school identifiers where authorised, amount, currency, channel, provider, timestamps and current status.
- Provider fees, GKE fees, commissions, school/artisan/seller payable balances and settlement status.
- Successful, pending, failed, abandoned, reversed, disputed and refunded transactions.
- Reconciliation exceptions, duplicate webhook events, unmatched provider settlements and overdue payout requests.
- Filters and reports by date, provider, channel, school, artisan, seller, marketplace order and payment domain.

Founder financial visibility does not mean exposing full card data, passwords, API secrets, bank credentials or unnecessary buyer personal information. Sensitive actions require explicit permissions, audit logging and step-up authentication.

### School owner dashboard
Each school owner can access only their own school's records:
- Student-level charges and receipts for tuition, examination fees, uniforms, books and other configured school items.
- Online payment status and verified offline entries (cash, POS and bank transfer), clearly distinguished by source.
- Student, class, term and fee-category reconciliation.
- GKE's 2% service charge earned on actual verified student receipts, amounts received by GKE, outstanding remittances and instalment history. Paystack processing fees are borne by the school and are not added to parent checkout.
- Downloadable receipts and school-level financial reports.

Offline entries must be recorded as manually reported/verified receipts, not falsely labelled as provider-confirmed online transactions. School owners must not see another school's students or accounts.

### Artisan dashboard
Each artisan can access only their own:
- One-time artisan registration fee and registration status.
- Customer job/order references, agreed job amount, payment status and completion evidence where applicable.
- Gross earnings, approved deductions, platform charges, refunds, disputes and net payable amount.
- Withdrawal requests, beneficiary verification status, settlement status and payout history.

The existing product rule is a one-time artisan registration fee of **₦5,000**, not a fee per job. Job payment collection and any transaction/platform commission must be separately configured and disclosed before a customer pays. No unapproved commission rate is to be hard-coded.

### Marketplace buyer and seller views
Buyers can view only their own orders, payment attempts, receipts, refunds and disputes. Sellers can view only their own orders, gross sales, platform fees, refunds, net proceeds, available balance and payout history.

Marketplace records must distinguish:
- Buyer payment received by the provider.
- Provider processing fee.
- GKE platform commission.
- Seller payable amount.
- Refund, reversal, dispute or chargeback liability.
- Settlement requested, approved, processing, paid or failed.

GKE must not describe a seller balance as paid until the payout provider confirms settlement.

## 3. Shared payment lifecycle
Use one auditable state model:
- created
- pending
- successful
- failed
- abandoned
- refund pending
- partially refunded
- refunded
- disputed
- dispute won or lost

A provider callback or browser redirect is not, by itself, proof of payment. The backend must verify provider signatures, verify transaction status server-to-server, confirm the amount/currency/reference and expected beneficiary/order, and apply idempotency so duplicate callbacks cannot create duplicate receipts, commissions or ledger entries. For SchoolPay, the verified amount must equal the parent's selected student-account payment; the provider's actual fee is recorded separately from Paystack's verified response and is charged to the school subaccount, not the parent.

Every payment attempt must retain its internal reference, provider reference, domain, entity/order reference, amount in minor units, currency, status, channel, timestamps and reconciliation metadata. Never trust an amount, role, fee or beneficiary supplied only by the browser.

## 4. Shared accounting and reconciliation
All domains post to a central, append-only financial ledger. Use balanced debit/credit entries; do not overwrite historical financial events to make reports appear correct. Corrections use reversal and replacement entries linked to the original event.

The ledger must separately represent:
- Provider clearing/receivable.
- GKE revenue and service-charge income.
- School funds payable.
- Artisan/seller funds payable.
- Provider fees and other approved expenses.
- Affiliate commission payable.
- Refunds, reversals, disputes and chargeback reserves.

Daily reconciliation compares GKE transaction records with provider transaction exports/webhooks and provider settlement reports. Exceptions must remain visible until resolved. A transaction is not considered settled merely because it is successful at checkout.

## 5. Existing commercial rules to preserve
- SchoolPay GKE service charge: **2% of each actual payment received and verified** against the student's consolidated account, including partial instalments. Unpaid assessments do not earn a charge. The school owes this amount separately; it is not added to parent checkout.
- School affiliate commission: **5% of GKE service-charge amounts actually received**, paid proportionally as school remittances are received and verified. It is not calculated on student payments or assessed fees. Where the 50% / 30% / 20% school remittance schedule applies, affiliate commission follows those actual receipts proportionally.
- Artisan registration: **₦5,000 one-time**, not per job.
- Marketplace and other GKE commissions: configurable by domain and transaction type; do not apply one universal rate to schools, artisans and sellers. Any tiered marketplace rates must be confirmed in the approved commercial schedule before activation.
- Any fee charged to a payer must be displayed before payment and must not be silently deducted from another party's payable balance. For SchoolPay, the parent checkout amount is unchanged: the school bears Paystack's actual processing fee through its Paystack subaccount, while GKE's 2% remains a separate school obligation.

## 6. Payment channels and provider abstraction
The interface may present only the channels enabled for the merchant account and approved by the provider (for example, card, bank transfer, USSD or other supported methods). Channel availability is provider-, account-, country- and transaction-dependent; never promise a channel until verified in the live merchant configuration.

Keep provider-specific logic behind a common adapter so another approved provider can be added without rewriting SchoolPay, Artisan or Marketplace business rules. Each provider must have separate test/live credentials, webhook signing configuration, health status and channel availability. Secrets belong only in encrypted server-side environment variables and must never be stored in source control or exposed to browser code.

## 7. Access control and audit
- Founder: platform-wide financial reporting and explicitly permissioned administrative actions.
- School owner: own school only.
- Artisan: own artisan profile, jobs and earnings only.
- Marketplace seller: own seller account and orders only.
- Buyer/parent: own payment records only.
- Support staff: minimum necessary access; no automatic access to full financial or beneficiary data.

Enforce access in server-side APIs, not only by hiding interface elements. Log financial state changes, manual receipts, refunds, payout approvals, beneficiary changes and permission changes with actor, timestamp, target record and reason. Never expose provider secrets or full payment credentials.

## 8. Delivery and acceptance sequence
1. Foundation: confirm shared ledger schema, payment-domain identifiers, provider adapter contract, idempotency and audit events.
2. Founder: verify platform-wide dashboard totals against underlying ledger and provider records; verify role restrictions.
3. SchoolPay: implement parent checkout, school receipt reconciliation, offline-entry classification, service-charge allocation and proportional affiliate accrual.
4. Artisan: implement one-time registration payment, job payment records, earnings calculation and controlled payout workflow.
5. Marketplace: implement buyer checkout, seller payable calculations, refund/dispute handling and controlled seller settlement.
6. Provider readiness: complete Paystack approval and encrypted production secrets; configure webhook signing and permitted channels.
7. Testing: run test-mode success, failure, abandonment, duplicate webhook, amount mismatch, invalid signature, refund, reversal, payout failure and cross-account access tests for every domain.
8. Go-live: enable each domain independently only after its acceptance tests and provider approval pass. Preserve a global kill switch for new online collections without deleting historical records.

## 9. Current implementation boundary
The existing production work includes a Founder payment reporting endpoint/dashboard and initial Paystack book/publication checkout controls. The latest production health check showed Paystack production secrets missing, provider status under review and Nigeria online checkout disabled. The SchoolPay development branch now contains guardian-authenticated parent checkout, school Paystack subaccount onboarding, school-borne provider fees and receipt-based GKE 2% accounting. These changes are not production-verified or live until the branch passes validation, is deployed, and the required Paystack approvals and production secrets are confirmed. Artisan/Marketplace payment lifecycles have not been verified as implemented. This document defines the complete target scope; it is not evidence that these workflows are already live.
