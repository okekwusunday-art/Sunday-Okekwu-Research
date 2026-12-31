// Allocate a minor-unit total across the approved 50% / 30% / 20% plan.
// BigInt arithmetic avoids precision loss for large safe-integer obligations.
// Largest-remainder apportionment preserves the exact total and avoids
// dropping a small final instalment because of independent rounding.
export function splitMinorUnits(total) {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new TypeError("Settlement total must be a non-negative safe integer.");
  }

  const amount = BigInt(total);
  const weights = [5000n, 3000n, 2000n];
  const numerators = weights.map(weight => amount * weight);
  const parts = numerators.map(value => value / 10000n);
  const remainders = numerators
    .map((value, index) => ({ index, remainder: value % 10000n }))
    .sort((a, b) => (a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : a.index - b.index));

  const unallocated = Number(amount - parts.reduce((sum, value) => sum + value, 0n));
  for (let index = 0; index < unallocated; index += 1) {
    parts[remainders[index].index] += 1n;
  }

  return parts.map(Number);
}

// Calculate the separate 2% school-owner service-charge obligation in minor units.
// Integer arithmetic implements nearest-minor-unit rounding without floating-point drift.
export function calculateServiceChargeMinor(assessedMinor) {
  if (!Number.isSafeInteger(assessedMinor) || assessedMinor < 0) {
    throw new TypeError("Assessed total must be a non-negative safe integer.");
  }
  return Number((BigInt(assessedMinor) * 200n + 5000n) / 10000n);
}
