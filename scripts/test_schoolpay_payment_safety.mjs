import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateServiceChargeMinor } from "../functions/api/_schoolpay-math.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const [webhook, callback, collector, api, migration] = await Promise.all([
  read("../functions/api/paystack-schoolpay-webhook.js"),
  read("../functions/api/schoolpay-mandate-callback.js"),
  read("../workers/schoolpay-collector.js"),
  read("../functions/api/schoolpay.js"),
  read("../migrations/0028_schoolpay_webhook_retry_safety.sql")
]);

// The integer-only SQL expression must equal the BigInt reference implementation.
for (let assessed = 0; assessed <= 100000; assessed += 1) {
  const n = BigInt(assessed);
  const sqlEquivalent = Number(n / 50n + (n % 50n >= 25n ? 1n : 0n));
  assert.equal(sqlEquivalent, calculateServiceChargeMinor(assessed), "SQL 2% rounding mismatch at " + assessed);
}
for (const assessed of [Number.MAX_SAFE_INTEGER, 1000000000000, 999999999999]) {
  const n = BigInt(assessed);
  const sqlEquivalent = Number(n / 50n + (n % 50n >= 25n ? 1n : 0n));
  assert.equal(sqlEquivalent, calculateServiceChargeMinor(assessed));
}

// Paystack event claims must be retryable after failure or an abandoned five-minute claim.
assert.match(migration, /processing_status TEXT NOT NULL DEFAULT 'processed'/);
assert.match(migration, /processed_at TEXT/);
assert.match(migration, /last_error TEXT/);
assert.ok(webhook.includes("processing_status='processed'"));
assert.ok(webhook.includes("processing_status='failed'"));
assert.ok(webhook.includes("received_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes')"));
assert.ok(webhook.includes("WHERE a.provider_reference=? AND i.provider_reference=?"), "Webhook must match both the debit-attempt and instalment provider references");
assert.ok(webhook.includes("amount===Number(attempt.requested_amount_minor)"));
assert.ok(webhook.includes("manual_reconciliation_required"));
assert.ok(webhook.includes("schoolpay_debit_confirmed"));
assert.ok(webhook.includes("schoolpay_debit_failed"));

// Mandate callback must bind the provider response to both saved reference and customer.
assert.ok(callback.includes("verifiedReference!==reference"));
assert.ok(callback.includes("email!==String(mandate.customer_email"));
assert.ok(callback.includes("schoolpay_mandate_activated"));

// Automated collection must require an active, verified school and pause uncertain outcomes.
assert.ok(collector.includes("s.verification_status='verified'"));
assert.ok(collector.includes("s.operating_status='active'"));
assert.ok(collector.includes("provider_response_uncertain_plan_paused"));
assert.ok(collector.includes("schoolpay_debit_uncertain"));
assert.ok(collector.includes("schoolpay_debit_confirmed"));
assert.ok(collector.includes("pending_i.instalment_status='processing'"), "Do not overlap a second debit while one instalment is pending");
assert.ok(collector.includes("schoolpay_automatic_collection_paused"));
assert.ok(collector.includes("schoolpay_debit_claim_blocked"));
assert.ok(collector.includes("async function reconcileSuccess(env,row,attemptId,data,affiliateSubaccount=null)"), "Affiliate reconciliation must receive the verified subaccount explicitly");
assert.ok(collector.includes("if(row.affiliate_account_id&&affiliateSubaccount)"), "A successful debit must reconcile the exact verified affiliate subaccount");
assert.ok(collector.includes("row.affiliate_account_id,affiliateSubaccount,row.amount_minor"), "Affiliate split record must persist the verified subaccount used for the debit");
assert.ok(collector.includes("verified.data||{},affiliateSubaccount"), "Collector must pass the verified subaccount into successful-debit reconciliation");
assert.ok(!collector.includes("queue:true"));

// School owner obligation calculation must avoid multiplication overflow and use Lagos dates.
assert.ok(api.includes("CAST(COALESCE(SUM(amount_minor),0)/50 AS INTEGER)"));
assert.ok(api.includes('timeZone:"Africa/Lagos"'));
assert.ok(api.includes('schoolGate?.verification_status!=="verified"'));
assert.ok(api.includes("gke_service_charge_settlement_plan_approved"));
assert.ok(api.includes("gke_service_charge_receipt_verified"));
console.log("PASS SchoolPay Paystack retry, mandate identity, exact arithmetic, collection gates and audit source checks");
