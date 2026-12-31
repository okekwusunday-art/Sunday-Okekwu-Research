import assert from "node:assert/strict";
import { calculateServiceChargeMinor, splitMinorUnits } from "../functions/api/_schoolpay-math.mjs";

// Term obligations are calculated independently from each term's own assessed base.
const term1Assessed = 200000000; // NGN 2,000,000.00 in kobo
const term2Assessed = 350000000; // NGN 3,500,000.00 in kobo
const term1Obligation = calculateServiceChargeMinor(term1Assessed);
const term2Obligation = calculateServiceChargeMinor(term2Assessed);
assert.equal(term1Obligation, 4000000); // NGN 40,000.00
assert.equal(term2Obligation, 7000000); // NGN 70,000.00
assert.notEqual(term1Obligation, term2Obligation);

const term1Parts = splitMinorUnits(term1Obligation);
const term2Parts = splitMinorUnits(term2Obligation);
assert.deepEqual(term1Parts, [2000000, 1200000, 800000]);
assert.deepEqual(term2Parts, [3500000, 2100000, 1400000]);
assert.equal(term1Parts.reduce((sum, amount) => sum + amount, 0), term1Obligation);
assert.equal(term2Parts.reduce((sum, amount) => sum + amount, 0), term2Obligation);

// Each term must remain separate; one term's larger assessment cannot overwrite another.
const termObligations = new Map([["term-1", term1Obligation], ["term-2", term2Obligation]]);
assert.equal(termObligations.get("term-1"), 4000000);
assert.equal(termObligations.get("term-2"), 7000000);

// Smallest valid three-instalment amount and rounding conservation.
for (let total = 3; total <= 10000; total += 1) {
  const parts = splitMinorUnits(total);
  assert.equal(parts.reduce((sum, amount) => sum + amount, 0), total);
  assert.ok(parts.every(amount => amount >= 1));
}
console.log("SchoolPay independent-term obligation and 50/30/20 tests passed.");
