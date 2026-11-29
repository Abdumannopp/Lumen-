// Unit tests for src/lib/date.ts. Run with `npm run test:unit`, which loads the
// TypeScript directly (Node's built-in type stripping; no extra dependency).
// Run under several TZ values by scripts/unit/run.sh: month arithmetic is UTC
// and must not move with the machine's timezone.
import assert from "node:assert/strict";
import { test } from "node:test";

import { addUtcMonthClamped } from "../../src/lib/date.ts";

const iso = (value) => value.toISOString();
const add = (from, months) => iso(addUtcMonthClamped(new Date(from), months));

test("31 January + 1 month is the last day of February, not 3 March", () => {
  assert.equal(add("2026-01-31T00:00:00.000Z", 1), "2026-02-28T00:00:00.000Z");
});

test("in a leap year 31 January + 1 month is 29 February", () => {
  assert.equal(add("2028-01-31T00:00:00.000Z", 1), "2028-02-29T00:00:00.000Z");
});

test("31 March + 1 month is 30 April", () => {
  assert.equal(add("2026-03-31T00:00:00.000Z", 1), "2026-04-30T00:00:00.000Z");
});

test("31 December + 1 month is 31 January of the next year", () => {
  assert.equal(add("2026-12-31T00:00:00.000Z", 1), "2027-01-31T00:00:00.000Z");
});

test("an ordinary day is unchanged by the clamp", () => {
  assert.equal(add("2026-08-15T00:00:00.000Z", 1), "2026-09-15T00:00:00.000Z");
});

test("the time of day is kept", () => {
  assert.equal(add("2026-01-31T13:45:10.250Z", 1), "2026-02-28T13:45:10.250Z");
});

test("the input date is not mutated", () => {
  const input = new Date("2026-01-31T00:00:00.000Z");
  addUtcMonthClamped(input, 1);
  assert.equal(iso(input), "2026-01-31T00:00:00.000Z");
});

test("several months at once clamp to the target month", () => {
  assert.equal(add("2026-08-31T00:00:00.000Z", 6), "2027-02-28T00:00:00.000Z");
  assert.equal(add("2026-01-31T00:00:00.000Z", 12), "2027-01-31T00:00:00.000Z");
});

test("a window rolled month after month from 31 January stays on month ends", () => {
  // Rolling from the previous end (not from "now") is how the quota advances a
  // late window, so the chain itself must not drift to the 28th and stay there.
  const ends = [];
  let cursor = new Date("2026-01-31T00:00:00.000Z");
  for (let i = 0; i < 4; i += 1) {
    cursor = addUtcMonthClamped(cursor, 1);
    ends.push(iso(cursor).slice(0, 10));
  }
  assert.deepEqual(ends, ["2026-02-28", "2026-03-28", "2026-04-28", "2026-05-28"]);
});

test("the result does not depend on the machine's timezone", () => {
  // Same instants in, same instants out, whatever TZ this process runs under.
  assert.equal(add("2026-01-31T23:30:00.000Z", 1), "2026-02-28T23:30:00.000Z");
  assert.equal(add("2026-03-31T00:30:00.000Z", 1), "2026-04-30T00:30:00.000Z");
});
