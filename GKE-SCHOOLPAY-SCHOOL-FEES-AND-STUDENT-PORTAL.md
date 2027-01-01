# GKE SchoolPay — School Fees, Student Accounts and Parent Payment Portal

**Product design specification | 25 December 2026**

## 1. Purpose

GKE SchoolPay is a school-fee administration and payment-reconciliation service for schools, parents and guardians. Its purpose is to replace uncertain fee-payment conversations with a reliable, student-specific record showing charges, payments, credits, refunds and the outstanding balance.

The initial market may be Nigeria, but the product must support other African and international markets through country-specific configuration. Nigeria is a launch market, not a permanent geographical restriction.

## 2. Core operating model

1. A school owner or authorised administrator registers the school, its legal/trading identity, country, campus details and authorised representatives.
2. The school submits a collection bank account held in the school's legal or approved business name. GKE verifies the account through an approved payment provider or regulated financial partner. A bank account number alone is not proof of school ownership.
3. The school creates academic years, terms, fee categories, class levels and student records.
4. Each student receives a unique, non-sequential Student Payment Code. The code identifies the student account for payment allocation; it is not a password and must not by itself reveal private records or authorise account changes.
5. The parent/guardian accesses a secure portal through an active GKE account whose verified email address or telephone number matches the school's separately verified guardian record; the Student Payment Code identifies the student but is not authentication by itself.
6. The parent sees the child's approved fee statement, fees assessed, payments received, receipts, credits and current balance.
7. The parent chooses the academic term and an amount no greater than that term's outstanding student balance, then pays through the school's approved Paystack subaccount route. The checkout amount is exactly the selected student payment; neither Paystack's processing fee nor GKE's 2% is added to it.
8. The provider confirms payment by a verified server-to-server webhook. GKE matches the transaction to the student account and posts it once only.
9. The school dashboard updates the student's ledger and the school's reconciliation report. Paystack routes the payment to the school's verified subaccount and deducts its actual processing fee from the school's settlement. GKE does not receive or hold the school's student-fee principal.
10. Parent and school can download or print receipts and account statements. Corrections, reversals and refunds are recorded as auditable entries, not silent edits.

## 3. Student portal and school dashboard

### Parent/guardian portal
- Student identity summary limited to the information needed to identify the correct child.
- School, campus, academic year, term, class and fee schedule.
- Total fees assessed, total successfully paid, approved discounts/credits, refunds/reversals and outstanding balance.
- Itemised payment history with date, amount, currency, payment channel, provider reference and receipt status.
- Downloadable/printable receipts and term statements.
- Clear pending, successful, failed, reversed and refunded statuses.
- Multiple children can be linked to one verified parent/guardian account, with separate student ledgers.
- Dispute/report-a-payment option with transaction reference and support route.

### School owner/administrator dashboard
- Create and manage student profiles and issue/revoke student payment codes.
- Set fee schedules by academic year, term, class and fee category.
- Record authorised adjustments, scholarships, discounts, waivers and approved offline payments with reason and staff identity.
- View each child's account and full audit history.
- Search and filter by student code, student name, class, term and payment status.
- Class-level and school-wide fee summaries, outstanding-balance reports and provider settlement reconciliation.
- Manage authorised staff roles; no shared owner password.
- Export reports with appropriate access controls.
- Suspend access when a student leaves, while retaining legally required accounting records.

## 4. Student code and privacy safeguards

- Codes must be generated with cryptographically secure randomness, be unique, non-sequential and resistant to guessing.
- A code is an account locator, not an authentication secret. Knowing the code alone must not expose balances, names, school details beyond what is necessary, or payment history.
- Require a second factor for private account access and any sensitive action. Rate-limit attempts, detect enumeration and provide safe recovery.
- A school may print or send a code securely to the verified parent/guardian. Avoid displaying full codes on public class lists or open noticeboards.
- Child users must not be asked to manage bank credentials or sensitive financial actions. The parent/guardian is the payer and account controller; a school may provide a restricted read-only student view only where age-appropriate and lawful.
- Apply child-data minimisation, parental/guardian consent where required, retention limits, access logs and a process for correcting inaccurate records.
- Never expose one child's records to another parent. Enforce school, campus and student-level authorisation on every API request.

## 5. Payment, settlement and reconciliation

- GKE should integrate with licensed/approved payment providers for the relevant country and payment method.
- The school is the identified merchant/beneficiary for school fees. The payment provider collects and settles funds to the verified school account under its contract and applicable rules.
- GKE must not hold pooled school funds, operate an unlicensed wallet or promise instant settlement. Display provider-confirmed settlement status and timing.
- Payment initiation must show the school, student account, academic term, fee purpose, exact amount and currency. The parent is told that the school bears Paystack's actual processing fee; that fee is not added to the parent's checkout amount.
- A verified webhook and provider-side verification—not the browser redirect—must determine whether a payment succeeded.
- Use idempotency keys and unique provider references to prevent duplicate posting. Handle delayed webhooks, retries, reversals, chargebacks and refunds.
- Maintain a double-entry or equivalently controlled financial ledger, daily reconciliation, exception queue and immutable audit events.
- If a parent pays the wrong student code, the amount must enter a controlled exception process; only authorised school staff can request a reallocation, with approval and a complete audit trail.
- Cash, bank transfer or other offline payments may be recorded by authorised school staff as offline entries, clearly labelled as school-recorded and not provider-confirmed GKE payments. Require evidence/reference and maker-checker approval above configured thresholds.

## 6. School verification and governance

School onboarding should collect only information required for the jurisdiction and risk level, which may include:
- Registered or recognised school name and operating address.
- Country-specific school registration/approval details where required.
- Owner/director or authorised signatory identity and verified contact details.
- Evidence of authority to operate the school account.
- Bank account name, bank, account number or provider token, verification result and masked display.
- Staff roles and approval limits.

Changes to the collection bank account require renewed verification, dual approval where appropriate, a cooling-off period or payout hold based on risk, and notification to existing authorised school contacts. No bank details or identity documents should be displayed publicly.

## 7. Fees and GKE commercial model

- **GKE service charge — school obligation, not parent surcharge**
- GKE earns a separate **2% service charge on each actual payment received and verified** against a student's consolidated account. This includes tuition, books, uniforms, examination fees and other assessed items. The charge is earned per instalment, not on unpaid assessments.
- The 2% is calculated in minor currency units using integer arithmetic and rounded to the nearest minor unit. For NGN: a verified receipt of ₦30,000 produces a GKE charge of ₦600. A later ₦20,000 receipt produces a separate ₦400 charge. No charge is earned on an unpaid balance.
- The school is responsible for paying GKE's 2% separately. The charge is not added to the student ledger, parent invoice, checkout amount or school-fee principal.
- GKE's affiliate share is **5% of GKE service-charge amounts actually received and verified from the school**. It is not 5% of the student's payment or the school's assessed balance. The commission is accrued proportionally as GKE receives school remittances.

**Paystack processing fee — school is the bearer**
- Each school must expressly authorise settlement onboarding within its authenticated GKE SchoolPay account. GKE provisions a Paystack subaccount only after the school itself has passed GKE verification and the submitted settlement account is reviewed.
- The Paystack transaction is initialized with the school's subaccount and `bearer: subaccount`. The subaccount is configured with `percentage_charge: 0`, so the school receives the full gross student payment before Paystack deducts its actual processing fee; GKE does not take a percentage split from the student payment.
- The parent pays exactly the amount selected for the student account. The school bears the actual Paystack fee from its settlement. The GKE 2% is a separate school obligation and is never added to checkout.
- The actual Paystack fee is recorded from provider-verified transaction data. If Paystack does not return fee data in a verification response, the transaction is marked for settlement reconciliation; GKE must not estimate or invent the fee.
- The existing research-centre Paystack account must never be used as the school's settlement beneficiary. Live checkout remains gated by Paystack approval, production secrets, Nigeria checkout approval and verified school subaccounts.

**Receipt and historical accounting controls**
- A school-confirmed offline receipt or Paystack-verified payment creates one student ledger credit and one 2% GKE service-charge earning. Unique receipt/provider references and database constraints prevent duplicate credits or charges.
- Historical assessment-based service-charge obligations and remittances are retained as legacy records. They are not reinterpreted as new receipt-based earnings and are excluded from new receipt-based remittance calculations. No historical financial record is silently deleted.
- The existing 10% GKE book marketplace commission does not automatically apply to school fees. SchoolPay has a separate fee policy.

## 8. Country and international readiness

- Country-aware school addresses, currencies, payment methods, tax rules, school registration requirements and privacy obligations.
- Country activation flags for school onboarding, payment collection, refunds and settlement.
- A country may be view-only or unavailable for payments until approved providers and legal requirements are confirmed.
- Do not assume a Nigerian payment provider or bank account can serve schools in every other country.
- Support local languages and formats according to actual market rollout capacity.

## 9. Proposed data entities

The implementation should use dedicated, tenant-isolated records, including:
- `gke_schools`: school identity, country, campus and verification status.
- `gke_school_users`: owner, bursar, administrator and authorised staff roles.
- `gke_school_bank_accounts`: encrypted/tokenised account details, masked account display, verification and version history.
- `gke_school_terms`: academic year, term and dates.
- `gke_school_fee_items`: fee categories, class applicability and currency.
- `gke_students`: school-scoped student profile and lifecycle status.
- `gke_student_guardians`: verified parent/guardian relationships and consent records.
- `gke_student_access_codes`: hashed code or secure token representation, status, expiry/rotation and audit history.
- `gke_student_fee_assessments`: assessed charges and authorised adjustments.
- `gke_school_payment_orders`: payment initiation, provider, amount, currency, status and idempotency.
- `gke_school_payment_events`: verified provider webhooks and event deduplication.
- `gke_student_ledger_entries`: immutable student-level debits, credits, payments, reversals and refunds.
- `gke_school_settlements`: provider settlement references, expected/actual amounts and reconciliation status.
- `gke_school_audit_events`: sensitive access, edits, code changes, staff actions and approvals.
- `gke_school_disputes`: payment allocation complaints, evidence, decisions and resolution history.

All school-owned data must be tenant-scoped. Enforce access controls in server-side queries, not only in the user interface.

## 10. Delivery stages and acceptance criteria

### Stage 1 — controlled school pilot
- School registration and manual school/bank-account verification.
- School dashboard, classes/terms, student creation and unique code issuance.
- Secure parent portal showing fee statement and payment history.
- One approved payment provider and one supported currency/country.
- Verified webhook, receipt generation, student ledger and school reconciliation.
- Commission disabled at 0%.
- Pilot with a small number of schools before wider onboarding.

### Stage 2 — operational scale
- Multiple campuses, staff roles and maker-checker approvals.
- Multiple children per guardian, refunds, reversals and payment disputes.
- Automated reconciliation, downloadable reports and configurable notifications.
- Additional approved providers and country routes.
- Independent security testing and child-data/privacy review.

### Stage 3 — commercial expansion
- Optional school subscriptions or disclosed per-transaction service charges after approval.
- Country-specific rollout beyond the initial pilot.
- Accounting-system integrations and approved additional payment channels.

### Minimum launch tests
1. A school cannot receive payments until its identity and collection account pass required verification.
2. A parent using a valid code plus authentication sees only the correct child's account.
3. A code alone cannot reveal a balance or payment history.
4. One successful provider payment posts exactly once to the correct student ledger.
5. Failed, pending, duplicated, reversed and refunded transactions are represented accurately.
6. School totals reconcile to provider transactions and settlements, including fees.
7. Bank-account changes trigger renewed verification and an audit trail.
8. Staff permissions prevent unauthorised fee edits, payment reallocations and refunds.
9. GKE's 2% service charge is calculated only on actual verified student receipts and remains separate from the parent checkout; no charge is earned on unpaid assessments.
10. Parent and school can retrieve matching receipts and statements.

## 11. Product boundary

GKE SchoolPay is a school administration and payment-reconciliation product, not a school, bank, deposit-taking institution or independent payment processor. GKE must use approved payment providers and comply with the applicable country-specific rules for payments, personal data, child protection, consumer protection, tax and education records. The product specification is not evidence of regulatory approval or live payment capability.


## 12. Automatic student-code generation — mandatory system function

Student Payment Codes are generated by GKE automatically. A school owner or authorised staff member must never have to invent, request manually, or type a code for a new student.

### Registration workflow
1. The authorised school user selects **Add student** and enters the required student record fields.
2. When the record is successfully saved, the server securely generates a unique, random, non-sequential Student Payment Code for that student.
3. The system checks uniqueness before committing the code and links it permanently to the correct school, campus and student account.
4. The code is displayed in the school dashboard immediately after creation, with a **Print student code** and **Share securely with parent/guardian** option. The school can also download a controlled class register containing student codes for authorised distribution.
5. The parent/guardian receives the code through a verified contact channel where available, or the school prints/delivers it privately. The code must not be placed on public noticeboards or open class lists.
6. The parent enters the code in the SchoolPay portal and completes a separate phone/email verification step to claim or access the child's account.
7. Once claimed, the parent can see the child's fee statement and make payments. The code remains the stable student-account reference unless it is compromised or administratively rotated.

### Bulk student enrolment
Schools must be able to add students individually or import an authorised spreadsheet/CSV. For every successfully created student record, GKE automatically generates a separate unique code. The import report must identify successful records and rejected rows without assigning the same code twice. Duplicate student records should be flagged for review rather than silently merged.

### Code security and lifecycle
- Generate codes server-side using a cryptographically secure random generator; never derive them from a child's name, date of birth, class, admission number, telephone number or sequential database ID.
- Use sufficient entropy and a format suitable for accurate reading and typing; include validation/check digits where appropriate.
- Store a keyed hash or secure token representation for lookup/verification rather than exposing raw codes in logs or analytics.
- A code alone is not authentication. Require parent/guardian verification before showing balances, receipts or personal details.
- Support controlled reissue/rotation, revocation of compromised codes, expiry of unclaimed invitations where appropriate, and a complete audit record of who initiated each action and when.
- Reissuing a code must not create a new student ledger or erase payment history. The new code must point to the existing student account.
- A school administrator may view or print a code only with the required role permission. All views, exports, shares, rotations and revocations are audit-logged.

### Acceptance tests
1. Saving a new student record automatically creates exactly one unique Student Payment Code.
2. A bulk import creates a unique code for each accepted student row.
3. A failed or duplicate student registration does not create an orphan code or duplicate student ledger.
4. A parent cannot view the child's balance with the code alone.
5. Rotating a compromised code preserves the same student account, fee assessments and payment history.
6. Only authorised school roles can view, print, share, revoke or rotate codes.


## 14. No compulsory payment deadlines — governing product rule

SchoolPay is a school administration and payment-record system, not a debt-collection or student-discipline mechanism. A school may publish its academic calendar and its approved fee structure, but SchoolPay must not require the school to set payment deadlines.

- Academic session dates, term opening/closing dates and resumption dates remain configurable by the school.
- Fee assessments become visible when the school configures or activates them. A payment due date is not required and must not be generated automatically.
- Parents may pay at any time. Full payment and instalments may be supported according to the school's own fee policy and the parent's arrangement with the school.
- The dashboard may show assessed fees, payments, credits, refunds and the outstanding balance. It must not label a balance as overdue solely because time has passed.
- No automatic late fee, interest, penalty, student access restriction, examination restriction, class restriction or school-service restriction may be triggered by an unpaid balance.
- Optional reminders may be sent only as neutral account notifications and must not imply a compulsory platform deadline.
- A school may record a separately agreed payment arrangement for its own administration, but that arrangement does not create a GKE-enforced deadline or automated penalty.
- Legacy due-date fields must not be used for enforcement. New SchoolPay schemas and interfaces should omit payment-deadline fields.

This rule applies to onboarding, fee setup, parent portal, notifications, reports, API validation, payment logic, documentation and acceptance tests. Any later change requires an explicit product decision by the platform owner.

## 13. School calendar, term setup and student-specific fee configuration

The school onboarding and student-enrolment workflow must include a clear academic calendar and fee-configuration process. The school provides its actual operating dates and charges; GKE structures, validates, stores and applies them automatically.

### A. School calendar setup

During school registration or first-time SchoolPay setup, the authorised school administrator completes a guided calendar form containing:
- Country and state/province/region, plus the relevant local education area where applicable.
- Academic session name (for example, 2027/2028).
- The school's term structure: Term 1, Term 2 and Term 3 by default, with configurable names or additional periods where the country's school system requires them.
- For each term: opening/start date, closing/end date, resumption date or resumption month, and status (planned, open, closed).
- Optional holidays, mid-term breaks and examination periods where they affect school operations.
- The date on which the next term's fee assessment should become visible to parents.

GKE must provide a country- and state-aware calendar template or suggested dates where reliable official education-calendar data is available. A state calendar is a reference, not an automatic legal or operational assumption: public and private schools may follow different calendars, and schools may have approved variations. The school administrator must review and confirm its actual dates before the calendar becomes active. GKE must display the source and applicable school year for any official calendar template and must not invent dates where no verified source exists.

### B. Fee and service configuration

For each academic session and term, the school administrator configures the fee items and services that may apply, such as tuition, development levy, books, uniforms, transport, meals, examination fees or other lawful school charges. Each item must have:
- A clear description and fee category.
- Amount and currency.
- Whether it is compulsory, optional or conditional.
- Applicable class, campus or student group.
- Whether the school permits instalments and the agreed instalment arrangement, if applicable.
- Whether the charge is recurring or one-off.

The school may use a standard class fee schedule and apply it to many students, then make authorised student-specific adjustments for scholarships, discounts, agreed instalments or special services. GKE must preserve the original assessment and record every adjustment, its reason, the authorised staff member and timestamp.

### C. Student portal fields and automatic allocation

When registering each child, the school enters the student's name and required enrolment details, then assigns the child to the relevant campus, class, academic session and applicable term/fee schedule. The student portal must display:
- Student name and automatically generated Student Payment Code.
- Academic session.
- Term 1, Term 2 and Term 3 (or the configured local term structure).
- Each applicable fee/service, its amount and currency.
- Term opening date, closing date and next resumption date/month.
- Total amount assessed, amount paid, approved credits/refunds and outstanding balance.
- Payment history and downloadable receipts.

The term calendar is configured once at school/campus level and linked to each student's account. Schools must not have to re-enter the same opening, closing and resumption dates separately for every child. Student-specific fee amounts or services may differ, but the underlying confirmed school calendar is reused consistently.

### D. Automatic term progression and reminders

GKE must use the school's confirmed calendar to:
1. Identify the currently open academic term.
2. Display the correct term against every student's fee statement and payment checkout.
3. Send optional, neutral account notifications and term-resumption reminders, subject to parent notification preferences and applicable law. Notifications must not impose a payment deadline.
4. At the configured next-term activation date, open the next term's fee statement for the relevant students using the approved fee schedule.
5. Carry forward only verified unpaid balances or credits according to the school's documented policy; never silently duplicate charges or assume every old balance is payable in the new term.
6. Mark an academic term closed after its configured closing date while keeping payment recording, authorised corrections and adjustments available with an audit trail.
7. Notify the school administrator when calendar dates or fee schedules are incomplete, conflicting or approaching activation.

A new term must not be activated merely because a month has arrived. The confirmed school calendar and configured activation date control the transition. Where a school changes dates, GKE must retain the prior version, record who approved the change and notify affected parents.

### E. State calendar and international expansion

Calendar templates must be country-aware and, where available, state/province-aware. The data model must allow different school calendars within the same state, including private-school variations, religious or alternative calendars, and different academic-session start years. The same design must support other African and international education systems that use semesters, quarters or different term counts.

### F. Acceptance tests

1. A school can set its country, state/region, academic session and term structure during onboarding.
2. GKE presents only verified calendar templates with their source and school year; otherwise it asks the school to enter and confirm dates.
3. The school can set each term's opening, closing and resumption dates. Payment due dates are not part of SchoolPay.
4. The school can configure fee items/services and amounts by class, campus and individual student where authorised.
5. Every student portal displays the correct session, term, dates, fee items, amounts, payments and outstanding balance.
6. A shared school calendar is configured once and correctly linked to all relevant student accounts.
7. The next term opens only according to the confirmed activation date and does not duplicate existing assessments.
8. Changes to dates or charges are versioned, authorised, auditable and communicated to affected guardians.
9. A school in one state or country cannot accidentally inherit another jurisdiction's calendar or currency.
10. The system supports schools whose calendars do not follow the default three-term pattern.


## 15. Implemented pilot workspace components — branch status

The current SchoolPay development branch contains the following implementation components:

- A responsive school-owner workspace for school registration, academic terms, classes, fee items and student enrolment.
- Server-generated random student codes, stored as hashes; the complete code is displayed once at enrolment.
- Guardian contact records and a school-staff relationship-review action with an audit event.
- A parent statement portal that requires an active GKE account with a verified email address or telephone number matching a school-verified guardian record. A student code alone does not reveal student information.
- Parent statement views for the academic calendar, fee assessments and student ledger, with a printable statement.
- An IP-fingerprint-based failed-lookup rate limit for the parent code endpoint.
- Encrypted school collection-account submission using AES-GCM, with only a masked account number displayed in the school workspace. The encryption key must be configured as a Cloudflare secret before the form can accept account details.
- School-recorded offline payment entries, clearly distinguished from provider-confirmed online payments and protected by role checks and audit events.

**Implemented in the current development branch, but not yet production-verified:** school-owner Paystack settlement authorisation, founder-controlled subaccount provisioning, guardian-authenticated parent checkout, provider verification/webhook posting, school-borne processing fees, and receipt-based 2% GKE earnings. The route remains inactive until the school is GKE-verified, Paystack marks its subaccount verified, the production provider configuration is approved and the full deployment acceptance tests pass. The current code must not be described as accepting live school-fee payments until those gates are confirmed.

The parent statement and school workspace are development work, not evidence of production deployment, regulatory approval, or successful end-to-end testing. The database migrations must be applied and the required Cloudflare secrets configured before these workflows can operate in a deployed environment.

**Offline shell status:** the service worker caches only the public SchoolPay page shell and static assets. It does not cache API responses, account sessions, student records, guardian contacts, statements or payment data. When disconnected, the page displays an explicit warning and does not claim that edits or payments can be saved. A durable offline data-entry queue, encrypted local records, idempotent server synchronisation and conflict resolution are not yet implemented. Schools must reconnect before making authoritative changes.

## 16. School-owner class enrolment and fee-collection dashboard

The school owner workspace must provide a financial and enrolment summary across every class in the selected school. This is a reporting function over the existing student records and student ledger; it must not create a second student register or a separate payment database.

### School-wide summary
- Total registered students and active students.
- Total assessed fees, collected payments and outstanding balances, grouped by currency.
- Reports must use the selected school's own records only.

### Class-level summary
For each class and campus, display:
- Number of registered students and active students.
- Total fees assessed.
- Total payments recorded.
- Outstanding balance.
- Counts of students fully paid, partially paid and unpaid.
- A drill-down action that opens the complete student list for that class.

### Student-level drill-down
For each student, display the student's name, masked Student Payment Code hint, assessed amount, payments recorded, outstanding balance and payment status. The unique code remains linked to the same student record; reporting must never generate a replacement code.

### Filters and ledger attribution
- Provide filters for academic session and term.
- New fee assessments and school-recorded payments must carry the relevant academic term in the student ledger.
- Existing ledger entries without reliable term attribution must remain unassigned. They may appear in the all-terms report but must not be guessed into a term-specific report.
- Display expected fees, payments, credits, refunds and reversals using the ledger's currency and accounting direction. Do not combine different currencies into a single numeric total.
- Pending or failed payment-provider transactions must not count as collected. Only verified payment events may be included as provider-confirmed collections.

### Access and update rules
- Financial reporting is available only to authorised school roles.
- A school owner must not see another school's students, classes or financial records.
- Counts and balances refresh after enrolment, fee assessment, authorised corrections and recorded payments.
- The report is read-only; corrections must be made through the authorised student, fee or ledger workflows and must retain an audit trail.

### Acceptance checks
1. A class with 30 enrolled students displays 30 student records in its drill-down.
2. The class count agrees with the school's underlying student records.
3. Expected fees reconcile to active fee assessments in the selected reporting period.
4. Collected amounts reconcile to recorded payments net of refunds and reversals.
5. Outstanding balances reconcile to assessed fees, payments and authorised credits or adjustments.
6. A term-specific report excludes ledger entries whose term is unknown.
7. A user from School A cannot retrieve School B's reports by changing a URL or request parameter.
8. Refreshing the dashboard after a confirmed record change updates the totals without duplicating a ledger entry.

## 17. Cash collection and configurable school charges

### School-received cash and offline payments
The existing school payment register must allow authorised owners, administrators and bursars to record money received physically at the school. This is essential for parents or guardians who do not use online payment channels.

Each school-received entry records:
- Student account receiving the credit.
- Amount and currency.
- Actual date the school received the money.
- Full name of the person who brought or sent the money.
- Payment method: cash, bank transfer, cheque or other.
- Unique receipt number or bank reference.
- Optional note and the staff account that recorded it.

The cash register must display these details and retain the original ledger entry. A receipt entered by school staff is explicitly labelled as school-recorded; it must never be represented as a payment-provider-confirmed transaction. Duplicate receipt references must not create duplicate credits. Older records without payer or date data remain blank and must not be backfilled with invented information.

### Configurable school fee catalogue
Schools can create as many fee items as their actual policy requires. The fee name is free text; categories are provided for common items including:
- Tuition / school fees.
- Uniforms and sportswear.
- Textbooks, exercise books and learning materials.
- Examination fees.
- Development levies.
- Transport, meals and boarding.
- Technology, sports, medical charges, excursions and other school-approved items.

Every fee item has its own amount, currency, academic term and optional class scope. Each item is assigned one school-defined arrangement:
- **Compulsory:** included in the standard school fee assessment for eligible students.
- **Optional:** charged only when the school selects it for a student.
- **Conditional:** charged only to students who meet the school's stated condition.

The school can apply the compulsory schedule automatically or select specific optional / conditional items for an individual student. The system must prevent duplicate assessments of the same fee item for the same student and term. The fee catalogue and assessment ledger must preserve itemised prices; do not silently merge uniforms, books or examination fees into one unexplained amount.

### Financial presentation
The student's account and class report must retain the itemised assessed amounts, payments, credits, refunds and balances. The school can decide which items are included in its compulsory total and which remain separate, while every charge still appears as a named and priced line item. Different currencies must remain separately totalled.
