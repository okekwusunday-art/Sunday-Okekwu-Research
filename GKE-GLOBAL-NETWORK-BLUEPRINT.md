# Global Knowledge Exchange — Global Network Blueprint

## Purpose
GKE is designed as a country-aware network for cross-border commerce, personal transfers and publisher/merchant settlement. A buyer should be able to pay in a supported currency in the buyer's country; an authorised payment and FX partner handles collection, conversion and payout to the recipient in a supported currency.

## Product boundaries
1. **Commerce** — books, research, digital products, physical goods and services.
2. **Personal transfers** — transfers between people, including family support, only on corridors where GKE has an authorised remittance partner and the necessary approvals.
3. **Business settlement** — merchant proceeds and supplier payments through licensed marketplace/payment partners.
4. **FX** — quoted conversion with the rate, timestamp, spread/fee and final recipient amount disclosed before confirmation.
5. **Digital assets** — isolated service. No GKE custody, private-key management, P2P exchange or crypto settlement is activated by this foundation migration.

## Core customer promise
- Buyer sees and pays in a supported local currency.
- Recipient sees the destination currency and net amount before confirmation.
- GKE shows provider fees, FX conversion, GKE commission and any tax separately.
- Payouts go only to verified beneficiaries using a provider-approved route.
- Every transaction has a traceable reference and status.
- Unsupported country, currency, provider, customer, business category or transfer purpose is rejected before payment.

## Commercial policy
- Existing marketplace commission remains 10% under the current GKE setting.
- New commerce, remittance, FX and digital-asset rates are separate policies.
- Their default is 0% and draft/inactive until the founder approves a rate and legal/provider eligibility is confirmed. A proposed 3–5% remittance fee is not automatically adopted.
- Provider charges, FX costs, taxes and GKE revenue are separate ledger components.
- Never describe a provider charge as GKE revenue.

## Approved commercial direction — international marketplace and business payments

The initial GKE platform fee for both international marketplace transactions and business-to-business commercial payments is **2% of the eligible transaction value**, subject to country-specific legal review, provider capability, and activation approval for each route. This is a commercial policy decision for the product design; it does not mean that a payment route is live or that GKE is authorised to provide regulated payment services.

### Fee allocation

- **International marketplace sale:** the 2% GKE fee is deducted from the seller's disclosed sale proceeds. For a 100,000-unit transaction in the settlement currency, GKE's fee is 2,000 and the seller's amount before provider charges, taxes, refunds or other disclosed adjustments is 98,000.
- **Business-to-business payment:** the 2% GKE fee is charged to the paying business in addition to the agreed supplier invoice amount. For a 100,000-unit supplier invoice, the payer pays 102,000 before any separately disclosed provider charges or taxes, and the supplier receives the agreed 100,000 through the authorised provider.
- The checkout/invoice must show the commercial amount, GKE fee, provider charges, FX cost/rate where applicable, taxes and recipient net amount separately before the payer authorises payment.
- The fee must be collected through a provider-supported platform commission, application-fee or split-settlement facility. GKE must not collect by secretly diverting recipient funds, holding customer deposits, or relying on an unverified browser redirect.
- If a provider or country route cannot deduct and settle the GKE fee lawfully and reliably, that route must remain unavailable for GKE-mediated payment until a compliant collection method is implemented. Do not manually invoice users after the transaction as the default fee-collection mechanism.
- The 2% is GKE revenue, not a provider fee. Provider processing charges, FX spread/fees and taxes are separate ledger entries and must not be counted as GKE commission.
- No fee is earned on failed, cancelled or fully reversed transactions. Refunds, partial refunds, chargebacks and fee reversals must follow a documented policy and be reconciled against provider records.
- **Existing book-sales policy conflict control:** the repository's existing 10% book marketplace commission is a separate established setting. Do not stack 2% and 10% on the same book transaction. Until the founder explicitly changes the book-sales setting, the existing 10% book commission remains in force for transactions governed by that policy; the new 2% rule applies to other eligible international marketplace transactions and B2B payments. Any later consolidation of book fees requires an explicit policy change and checkout disclosure.
- Rates may be reviewed by country and service category, but no rate change may be activated without founder approval, updated disclosures, provider configuration and applicable legal review.

### Collection and settlement flow

1. The payer reviews the transaction, recipient, currency, GKE fee, provider/FX charges, taxes and expected recipient amount.
2. GKE creates a unique transaction reference and sends the payment instruction to an approved provider for an enabled country/currency route.
3. The provider processes collection and, where contractually supported, deducts the GKE platform fee and routes the recipient's proceeds to the recipient's verified bank account or provider account.
4. The provider settles GKE's fee to GKE's designated business settlement account under the provider agreement. GKE does not take custody of the recipient's funds.
5. Server-to-server provider notifications are authenticated and processed idempotently. GKE reconciles the payer amount, GKE fee, provider charges, FX legs, tax and recipient settlement against provider statements.
6. GKE displays confirmed statuses and receipts. It must not describe a payment as completed or a recipient as paid until supported by authoritative provider confirmation.

## Country and provider routing
A route can be activated only after recording:
- origin and destination countries;
- collection and payout currencies;
- collection and settlement provider identities;
- provider contract and permitted service scope;
- country-specific legal approval or documented legal basis;
- KYC/AML, sanctions, transaction limits and reporting requirements;
- operational test evidence and settlement reconciliation.

The database seeds Nigeria, United States and United Kingdom as country records only. All route capabilities remain disabled. These entries do not represent provider availability or regulatory approval.

## Funds and ledger
GKE's future ledger is double-entry and append-only by application policy. Each posted transaction must balance debits and credits per currency. FX conversions are two linked currency legs with a recorded quote; unlike currencies must never be added together as if they were one balance. Provider-held settlement funds remain with the authorised provider/bank; GKE's ledger records entitlements and instructions, not custody.

## Beneficiary and account security
- Store only encrypted identity/bank data or provider-issued tokens; never store raw card data or unencrypted bank account numbers.
- A beneficiary change creates a new version, invalidates prior payout approval and triggers renewed verification.
- A payout requires active account, approved identity/business review, verified beneficiary, eligible route, cleared funds, sanctions/fraud checks and idempotent provider instruction.
- Death/estate claims require separate evidence and manual review under applicable succession law; a named beneficiary is not automatically entitled to bypass probate or local estate rules.
- Sensitive evidence belongs in restricted encrypted storage, not public URLs or ordinary application logs.

## Risk and consumer protection
- Risk-based onboarding: browsing and low-risk purchases should not automatically require the same KYC as merchants, remitters or recipients.
- Enforce sanctions screening, source-of-funds review, transaction monitoring, velocity and amount limits, restricted-business controls, chargeback/refund reserves, complaints, appeals and suspicious-activity escalation.
- Display total cost and recipient net amount before authorisation.
- No guaranteed instant payout. Show provider-confirmed settlement estimates and actual status.
- Provide clear receipts, support escalation and transaction dispute records.

## Release gates
1. Apply migrations in order and restore the live D1 schema. The current production diagnostic reported missing `publication_orders` and `payment_webhook_events`.
2. Validate the new schema and confirm the health endpoint reports all required tables.
3. Implement encrypted beneficiary onboarding, verification queue and payout eligibility API.
4. Implement double-entry posting service with balancing/idempotency tests.
5. Add one licensed provider route at a time; complete sandbox and live reconciliation before enabling a corridor.
6. Add personal remittance only after country/provider legal sign-off and required licence/partner coverage.
7. Add digital-asset functionality only after token-specific and activity-specific approval.

## Current implementation status
The migration adds configuration and accounting records only. It does not activate payment routes, personal remittances, conversion, payouts, custody or crypto. A database table is not a licence, provider contract, production integration or evidence of successful settlement.


## GKE SchoolPay — school fees and student accounts

GKE SchoolPay is a separate education-payment and reconciliation product for schools, parents and guardians. Each verified school registers its institution and verified collection bank account, creates student accounts and issues a unique Student Payment Code. Parents authenticate securely, use the code to identify the child account, pay through an approved provider and view the itemised amount assessed, amount successfully paid and outstanding balance. Schools receive student-level ledgers, receipts and reconciliation reports.

A Student Payment Code is an account locator, not a password. Code-only access to a child's financial records is prohibited; parent/guardian authentication, child-data minimisation and strict school/guardian/student access controls are required. School funds should settle through an approved payment provider to the verified school account; GKE must not hold pooled school funds or promise instant settlement.

The initial SchoolPay GKE service commission is 0% and disabled. Any future service charge requires a separate decision, country/provider/legal approval, operational testing, transparent advance disclosure and explicit activation. The existing 10% book marketplace commission does not apply automatically to school-fee payments.

Full product design, workflows, security controls, proposed data entities, rollout stages and acceptance tests: [GKE SchoolPay specification](GKE-SCHOOLPAY-SCHOOL-FEES-AND-STUDENT-PORTAL.md). The specification is not a live implementation or evidence of regulatory approval.
