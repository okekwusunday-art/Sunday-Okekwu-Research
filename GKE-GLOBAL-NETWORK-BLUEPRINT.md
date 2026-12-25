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
