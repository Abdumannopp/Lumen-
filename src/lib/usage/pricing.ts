/**
 * What a model costs.
 *
 * Two things are true of this file at once, and both matter.
 *
 * It is **real**: the rates below were read from each vendor's own pricing page
 * on the date recorded beside them, not estimated. A cost figure invented to
 * make a dashboard look finished is worse than no cost figure, because someone
 * will price a product from it.
 *
 * It is **stale the moment it is written**: vendors change prices, and nothing
 * here finds out. So every number computed from this table is called an
 * *estimate* everywhere it is shown, the provider's invoice is treated as the
 * truth, and `checkedOn` is stored beside each rate so the question "when was
 * this last true?" has an answer rather than a shrug.
 *
 * Rates are USD per million tokens.
 */

import type { TokenUsage } from "@/lib/ai/types";

export interface ModelRate {
  inputPerMTok: number;
  outputPerMTok: number;
  /** ISO date the rate was read from the vendor's pricing page. */
  checkedOn: string;
  source: string;
  /**
   * Price of an input token served from the provider's cache. When the vendor
   * reports cached tokens but this table has no cached rate, they are billed
   * at the normal input rate: an over-estimate, never an under-estimate.
   */
  cachedInputPerMTok?: number;
  /**
   * Long prompts are billed at a different rate for the WHOLE request once the
   * prompt passes `aboveTokens` (vendors do not price the excess alone).
   */
  longContext?: {
    aboveTokens: number;
    inputPerMTok: number;
    outputPerMTok: number;
    cachedInputPerMTok?: number;
  };
  /**
   * Announced price changes, by the UTC date they start. The last entry whose
   * `from` is on or before the request is the one applied, so a known future
   * price rise is in the table now instead of being a reminder to edit it.
   */
  schedule?: { from: string; inputPerMTok: number; outputPerMTok: number }[];
}

export const MODEL_RATES: Record<string, ModelRate> = {
  // Anthropic — platform.claude.com/docs/en/about-claude/pricing
  "claude-opus-5": {
    inputPerMTok: 5,
    outputPerMTok: 25,
    checkedOn: "2026-08-24",
    source: "platform.claude.com",
  },
  "claude-sonnet-5": {
    inputPerMTok: 2,
    outputPerMTok: 10,
    checkedOn: "2026-08-24",
    source: "platform.claude.com",
  },
  // Prompts up to 100K tokens; longer prompts are billed at $0.50 / $2.50,
  // which this flat table does not model, so those runs read low.
  "claude-haiku-5-5": {
    inputPerMTok: 0.1,
    outputPerMTok: 0.5,
    longContext: { aboveTokens: 100_000, inputPerMTok: 0.5, outputPerMTok: 2.5 },
    checkedOn: "2026-11-03",
    source: "platform.claude.com",
  },
  "claude-haiku-4.5": {
    inputPerMTok: 1,
    outputPerMTok: 5,
    checkedOn: "2026-08-24",
    source: "platform.claude.com",
  },

  // OpenAI — platform.openai.com/docs/models/gpt-6-luna. Prompts over 272K
  // input tokens bill at 2x input / 1.5x output, which this table ignores.
  "gpt-6-luna": {
    inputPerMTok: 0.1,
    outputPerMTok: 0.5,
    cachedInputPerMTok: 0.01,
    // Over 272K input tokens the whole request bills at 2x input / 1.5x output.
    longContext: {
      aboveTokens: 272_000,
      inputPerMTok: 0.2,
      outputPerMTok: 0.75,
      cachedInputPerMTok: 0.02,
    },
    checkedOn: "2026-11-29",
    source: "platform.openai.com",
  },

  // Google — ai.google.dev/gemini-api/docs/pricing, paid tier
  // Gemini 3.8 Flash: $0.75 / $3.75 through 2026-12-31, then $1.50 / $7.50
  // from 2027-01-01 (aistudio.google.com/docs/pricing, read 2026-11-29).
  // The rise is in `schedule`, so it applies by itself on the day.
  "gemini-3.8-flash": {
    inputPerMTok: 0.75,
    outputPerMTok: 3.75,
    schedule: [{ from: "2027-01-01", inputPerMTok: 1.5, outputPerMTok: 7.5 }],
    checkedOn: "2026-11-29",
    source: "aistudio.google.com",
  },
  "gemini-2.5-flash": {
    inputPerMTok: 0.3,
    outputPerMTok: 2.5,
    checkedOn: "2026-08-24",
    source: "ai.google.dev",
  },
  "gemini-2.5-flash-lite": {
    inputPerMTok: 0.1,
    outputPerMTok: 0.4,
    checkedOn: "2026-08-24",
    source: "ai.google.dev",
  },

  // The test double. Free because it is: no network call, no vendor, no bill.
  "mock-model-1": {
    inputPerMTok: 0,
    outputPerMTok: 0,
    checkedOn: "2026-08-24",
    source: "src/lib/ai/providers/mock.ts",
  },
};

export interface CostEstimate {
  usd: number;
  /** False when the model has no published rate here — see `estimateCost`. */
  known: boolean;
}

export type CostBasis = "reported" | "estimated" | "unpriced";

export interface AttemptCost {
  /** Null when the model has no rate: never 0 for "unknown". */
  usd: number | null;
  basis: CostBasis;
}

const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/** The rates that apply to a request made at `at`, for a prompt of this size. */
function ratesFor(rate: ModelRate, at: Date, promptTokens: number) {
  let input = rate.inputPerMTok;
  let output = rate.outputPerMTok;
  let cached = rate.cachedInputPerMTok;

  for (const step of rate.schedule ?? []) {
    if (step.from <= dayOf(at)) {
      input = step.inputPerMTok;
      output = step.outputPerMTok;
    }
  }

  const long = rate.longContext;
  if (long && promptTokens > long.aboveTokens) {
    input = long.inputPerMTok;
    output = long.outputPerMTok;
    cached = long.cachedInputPerMTok ?? cached;
  }

  return { input, output, cached };
}

/**
 * What one request to a provider cost.
 *
 * - `reported`: the provider's own token counts, priced at the rate in force on
 *   the day, with the long-context tier, cached input and reasoning (billed as
 *   output, already inside `completionTokens`) accounted for.
 * - `estimated`: the provider never answered with counts (a timeout, a dropped
 *   connection). The prompt may still have been processed and billed, so the
 *   input is estimated from `promptChars` at four characters a token. Output is
 *   unknown and left out, which makes this a floor rather than a total.
 * - `unpriced`: no published rate for this model. `usd` is null, never zero;
 *   the usage page lists these separately instead of folding them into a total.
 */
export function estimateAttemptCost(input: {
  model: string;
  usage: TokenUsage | null;
  promptChars?: number;
  at?: Date;
}): AttemptCost {
  const rate = MODEL_RATES[input.model];
  if (!rate) return { usd: null, basis: "unpriced" };

  const at = input.at ?? new Date();
  const usage = input.usage;
  const reported = Boolean(
    usage && (usage.promptTokens !== null || usage.completionTokens !== null),
  );

  const promptTokens = reported
    ? (usage?.promptTokens ?? 0)
    : Math.ceil((input.promptChars ?? 0) / 4);
  const completionTokens = reported ? (usage?.completionTokens ?? 0) : 0;
  const cachedTokens = reported ? Math.min(usage?.cachedTokens ?? 0, promptTokens) : 0;

  const rates = ratesFor(rate, at, promptTokens);
  const cachedRate = rates.cached ?? rates.input;

  const usd =
    ((promptTokens - cachedTokens) / 1_000_000) * rates.input +
    (cachedTokens / 1_000_000) * cachedRate +
    (completionTokens / 1_000_000) * rates.output;

  // Rounded to a hundredth of a cent. Finer than that is noise on an estimate.
  return {
    usd: Math.round(usd * 1_000_000) / 1_000_000,
    basis: reported ? "reported" : "estimated",
  };
}

/**
 * What a run cost, from its token counts. Kept for callers that only have the
 * two totals; `estimateAttemptCost` is the full model.
 */
export function estimateCost(
  model: string,
  promptTokens: number | null,
  completionTokens: number | null,
): CostEstimate {
  const attempt = estimateAttemptCost({ model, usage: { promptTokens, completionTokens } });

  return attempt.basis === "reported"
    ? { usd: attempt.usd ?? 0, known: true }
    : { usd: 0, known: false };
}

/** A rate older than this is shown on the usage page as possibly out of date. */
export const RATE_STALE_AFTER_DAYS = 60;

export interface StaleRate {
  model: string;
  checkedOn: string;
  ageDays: number;
}

/** Models in `models` whose rate was last checked more than 60 days ago. */
export function staleRates(models: string[], now: Date = new Date()): StaleRate[] {
  const result: StaleRate[] = [];

  for (const model of new Set(models)) {
    const rate = MODEL_RATES[model];
    if (!rate || model.startsWith("mock-")) continue;

    const ageDays = Math.floor(
      (now.getTime() - Date.parse(`${rate.checkedOn}T00:00:00Z`)) / 86_400_000,
    );
    if (ageDays > RATE_STALE_AFTER_DAYS) result.push({ model, checkedOn: rate.checkedOn, ageDays });
  }

  return result;
}

/** For the operator, who thinks in dollars and cents rather than in floats. */
export function formatUsd(amount: number): string {
  if (amount === 0) return "$0.00";
  if (amount < 0.01) return "<$0.01";

  return `$${amount.toFixed(2)}`;
}
