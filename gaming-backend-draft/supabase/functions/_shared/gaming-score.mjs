function count(value, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum)
    throw new RangeError("Invalid verified count");
  return value;
}

// These formulas consume server-verified counters. They do not validate a client's events.
export function wordPoints(unassistedWeight, totalWeight, complete) {
  count(unassistedWeight);
  count(totalWeight, 1);
  if (unassistedWeight > totalWeight || typeof complete !== "boolean") {
    throw new RangeError("Invalid verified puzzle");
  }
  return Math.floor((80 * unassistedWeight) / totalWeight) + (complete ? 20 : 0);
}

export function snakePoints(collectibles) {
  return Math.min(100, 5 * count(collectibles));
}

export function memoryPoints(pairs, attempts) {
  count(pairs, 1);
  count(attempts, pairs);
  return 70 + Math.floor((30 * pairs) / attempts);
}

export function tapPoints(hits, issued, invalidTaps) {
  count(hits);
  count(issued, hits);
  count(invalidTaps);
  return hits ? Math.round(100 * (hits / issued) * (hits / (hits + invalidTaps))) : 0;
}
