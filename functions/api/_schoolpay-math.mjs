// Allocate a minor-unit total across the approved 50% / 30% / 20% plan.
// Largest-remainder apportionment preserves the exact total without dropping a
// small final instalment because of independent rounding.
export function splitMinorUnits(total) {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new TypeError("Settlement total must be a non-negative safe integer.");
  }

  const weights = [5000, 3000, 2000];
  const numerators = weights.map(weight => total * weight);
  const parts = numerators.map(value => Math.floor(value / 10000));
  const remainders = numerators
    .map((value, index) => ({ index, remainder: value % 10000 }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  let unallocated = total - parts.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < unallocated; index += 1) {
    parts[remainders[index].index] += 1;
  }

  return parts;
}
