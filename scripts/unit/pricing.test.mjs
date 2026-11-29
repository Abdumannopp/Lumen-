// Unit tests for src/lib/usage/pricing.ts: what an AI request is estimated to
// have cost. Numbers are worked by hand from the rates in the table.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  estimateAttemptCost,
  estimateCost,
  staleRates,
  RATE_STALE_AFTER_DAYS,
} from "../../src/lib/usage/pricing.ts";

const close = (actual, expected) =>
  // Costs are rounded to 6 decimals (a hundredth of a cent).
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test("a model with no published rate is unpriced: null, never zero", () => {
  const cost = estimateAttemptCost({
    model: "some-model-nobody-priced",
    usage: { promptTokens: 1_000_000, completionTokens: 1_000_000 },
  });
  assert.equal(cost.usd, null);
  assert.equal(cost.basis, "unpriced");
  assert.deepEqual(estimateCost("some-model-nobody-priced", 10, 10), { usd: 0, known: false });
});

test("reported tokens are priced at input and output rates (gpt-6-luna: $0.10 / $0.50)", () => {
  // 200K in, 200K out: under the 272K long-context threshold.
  const cost = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: { promptTokens: 200_000, completionTokens: 200_000 },
  });
  assert.equal(cost.basis, "reported");
  close(cost.usd, 0.2 * 0.1 + 0.2 * 0.5);
});

test("reasoning tokens are part of the output total and are billed as output", () => {
  // 2,000 output tokens, 1,500 of them reasoning: the cost is 2,000 output
  // tokens, not 500.
  const withReasoning = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: { promptTokens: 0, completionTokens: 2_000, reasoningTokens: 1_500 },
  });
  const without = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: { promptTokens: 0, completionTokens: 2_000 },
  });
  close(withReasoning.usd, (2_000 / 1_000_000) * 0.5);
  assert.equal(withReasoning.usd, without.usd);
});

test("cached input is billed at the cached rate when the table has one", () => {
  // 200K input, 80K of it cached, at $0.10 and $0.01 per million.
  const cost = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: { promptTokens: 200_000, completionTokens: 0, cachedTokens: 80_000 },
  });
  close(cost.usd, 0.12 * 0.1 + 0.08 * 0.01);
});

test("cached input with no cached rate is billed as normal input: never under-counted", () => {
  const cost = estimateAttemptCost({
    model: "claude-haiku-5-5",
    usage: { promptTokens: 50_000, completionTokens: 0, cachedTokens: 20_000 },
  });
  close(cost.usd, (50_000 / 1_000_000) * 0.1);
});

test("a prompt over the long-context threshold bills the whole request at the long rate", () => {
  // Haiku 5.5: over 100K input tokens, $0.50 / $2.50 for everything.
  const short = estimateAttemptCost({
    model: "claude-haiku-5-5",
    usage: { promptTokens: 100_000, completionTokens: 1_000 },
  });
  const long = estimateAttemptCost({
    model: "claude-haiku-5-5",
    usage: { promptTokens: 100_001, completionTokens: 1_000 },
  });
  close(short.usd, 0.1 * 0.1 + 0.001 * 0.5);
  close(long.usd, 0.100001 * 0.5 + 0.001 * 2.5);
});

test("gpt-6-luna over 272K input tokens: 2x input, 1.5x output, 2x cached", () => {
  const cost = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: { promptTokens: 300_000, completionTokens: 10_000, cachedTokens: 100_000 },
  });
  close(cost.usd, 0.2 * 0.2 + 0.1 * 0.02 + 0.01 * 0.75);
});

test("a scheduled price rise applies from its day, and not before", () => {
  const usage = { promptTokens: 1_000_000, completionTokens: 1_000_000 };
  const before = estimateAttemptCost({
    model: "gemini-3.8-flash",
    usage,
    at: new Date("2026-12-31T23:59:59Z"),
  });
  const after = estimateAttemptCost({
    model: "gemini-3.8-flash",
    usage,
    at: new Date("2027-01-01T00:00:00Z"),
  });
  close(before.usd, 0.75 + 3.75);
  close(after.usd, 1.5 + 7.5);
});

test("an attempt that returned no token counts is estimated from the prompt, as a floor", () => {
  // 4,000 characters is about 1,000 input tokens; output is unknown and left out.
  const cost = estimateAttemptCost({
    model: "gpt-6-luna",
    usage: null,
    promptChars: 4_000,
  });
  assert.equal(cost.basis, "estimated");
  close(cost.usd, (1_000 / 1_000_000) * 0.1);
});

test("a failed attempt of an unpriced model is still unpriced, not free", () => {
  const cost = estimateAttemptCost({ model: "unknown", usage: null, promptChars: 4_000 });
  assert.equal(cost.usd, null);
  assert.equal(cost.basis, "unpriced");
});

test("rates older than 60 days are reported stale; fresh ones and the mock are not", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  assert.equal(RATE_STALE_AFTER_DAYS, 60);

  // gemini-2.5-flash was last checked on 2026-08-24: 97 days earlier.
  const stale = staleRates(["gemini-2.5-flash", "gpt-6-luna", "mock-model-1", "unknown"], now);
  assert.deepEqual(
    stale.map((row) => row.model),
    ["gemini-2.5-flash"],
  );
  assert.equal(stale[0].ageDays, 97);

  assert.deepEqual(staleRates(["gpt-6-luna"], new Date("2027-01-27T00:00:00Z")), []);
  assert.equal(staleRates(["gpt-6-luna"], new Date("2027-01-29T00:00:00Z")).length, 1);
});
