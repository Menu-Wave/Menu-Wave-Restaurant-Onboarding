import assert from "node:assert/strict";
import test from "node:test";
import {
  memoryPoints,
  snakePoints,
  tapPoints,
  wordPoints,
} from "../supabase/functions/_shared/gaming-score.mjs";

test("Word Kitchen rewards unassisted weight and completion", () => {
  assert.equal(wordPoints(1, 3, false), 26);
  assert.equal(wordPoints(1, 3, true), 46);
  assert.equal(wordPoints(3, 3, true), 100);
  assert.throws(() => wordPoints(4, 3, true), RangeError);
});

test("Snake awards five points per collectible up to 100", () => {
  assert.equal(snakePoints(3), 15);
  assert.equal(snakePoints(25), 100);
  assert.throws(() => snakePoints(-1), RangeError);
});

test("Memory Match rewards accurate completed boards", () => {
  assert.equal(memoryPoints(6, 6), 100);
  assert.equal(memoryPoints(6, 9), 90);
  assert.throws(() => memoryPoints(6, 5), RangeError);
});

test("Quick Tap accounts for missed targets and invalid taps", () => {
  assert.equal(tapPoints(0, 0, 0), 0);
  assert.equal(tapPoints(10, 10, 0), 100);
  assert.equal(tapPoints(8, 10, 2), 64);
  assert.throws(() => tapPoints(9, 8, 0), RangeError);
});
