import "server-only";

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { AI_RUNS_KEY, TRIAL_AI_RUNS } from "@/config/usage";
import { PAID_STATUSES } from "@/config/billing";
import { addUtcMonthClamped } from "@/lib/date";

/**
 * The usage limit.
 *
 * One rule, and everything here exists to make it true: **an account over its
 * limit never reaches the provider.** Not "is billed differently", not "sees a
 * warning" — the HTTP request to the vendor is not made. A limit enforced after
 * the call is not a limit, it is a report.
 *
 * The counter lives on Entitlement rather than being derived by counting
 * AgentRun rows. Deriving it would be tidier and wrong in two ways: it would
 * cost a scan on every AI call, and it would let the limit be reset by deleting
 * history — which the product offers a button for.
 *
 * The period rolls forward on first use after it ends, not on a schedule. A
 * limit that depends on a cron job is a limit that silently stops existing the
 * first time cron does not run, and it stops existing in the direction that
 * costs money.
 */

export interface Allowance {
  key: string;
  /** "trial": the one-time free allowance. "paid": the monthly paid plan. */
  plan: "trial" | "paid";
  limit: number;
  used: number;
  remaining: number;
  /** Start of the paid billing window; for a trial, when the workspace began. */
  periodStart: Date;
  /** End of the paid billing window. A trial has no renewal: see `plan`. */
  periodEnd: Date;
  exhausted: boolean;
}

/**
 * The allowance, and the rules that make it a limit:
 *
 * - **Trial is one-time.** A workspace that is not on a paid plan reads
 *   `trialUsed` against `TRIAL_AI_RUNS` for its whole life. Nothing resets it,
 *   so the free tier cannot be turned into unlimited free use by waiting.
 * - **A paid window follows Paddle.** The webhook moves `periodStart` /
 *   `periodEnd` and resets `used` on renewal. If a renewal webhook is late and
 *   the window has passed, it is rolled forward here by whole calendar months
 *   from where it ended (clamped, so 31 January + 1 month is 28 February), so
 *   a delayed webhook neither locks a paying customer out nor drifts the day.
 * - **Pause and cancel give nothing back.** They leave `used` as it is; the
 *   workspace falls back to whatever trial it never spent.
 */
export async function getAllowance(workspaceId: string): Promise<Allowance> {
  const now = new Date();
  const where = { workspaceId_key: { workspaceId, key: AI_RUNS_KEY } };

  let row = await db.entitlement.findUnique({ where });

  if (!row) {
    row = await db.entitlement.upsert({
      where,
      create: {
        workspaceId,
        key: AI_RUNS_KEY,
        limit: TRIAL_AI_RUNS,
        used: 0,
        trialUsed: 0,
        periodStart: now,
        periodEnd: addUtcMonthClamped(now),
      },
      update: {},
    });
  }

  const paid = await isPaid(workspaceId);

  if (paid && row.periodEnd <= now) {
    let start = row.periodEnd;
    let end = addUtcMonthClamped(start);
    while (end <= now) {
      start = end;
      end = addUtcMonthClamped(start);
    }

    // Conditional on the window not having moved already, so two requests
    // arriving together roll it once.
    await db.entitlement.updateMany({
      where: { id: row.id, periodEnd: row.periodEnd },
      data: { used: 0, periodStart: start, periodEnd: end },
    });
    row = (await db.entitlement.findUnique({ where })) ?? row;

    logger.info("Paid usage window rolled", { workspaceId, key: AI_RUNS_KEY });
  }

  return toAllowance(row, paid);
}

async function isPaid(workspaceId: string): Promise<boolean> {
  const subscription = await db.subscription.findUnique({
    where: { workspaceId },
    select: { status: true },
  });

  return Boolean(subscription && PAID_STATUSES.includes(subscription.status));
}

function toAllowance(
  row: {
    key: string;
    limit: number;
    used: number;
    trialUsed: number;
    periodStart: Date;
    periodEnd: Date;
  },
  paid: boolean,
): Allowance {
  const limit = paid ? row.limit : Math.min(row.limit, TRIAL_AI_RUNS);
  const used = paid ? row.used : row.trialUsed;
  const remaining = Math.max(0, limit - used);

  return {
    key: row.key,
    plan: paid ? "paid" : "trial",
    limit,
    used,
    remaining,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    exhausted: remaining <= 0,
  };
}

export class QuotaExceededError extends Error {
  readonly allowance: Allowance;

  constructor(allowance: Allowance) {
    super(
      allowance.plan === "paid"
        ? "This workspace has used its AI allowance for the month."
        : "This workspace has used its free AI allowance.",
    );
    this.name = "QuotaExceededError";
    this.allowance = allowance;
  }

  /** What to tell the person: why it stopped, and what to do about it. */
  get userMessage(): string {
    const { plan, limit, periodEnd } = this.allowance;

    return plan === "trial"
      ? `This workspace has used all ${limit} of its free AI actions. The free trial does not renew. Subscribe in Settings to continue.`
      : `This workspace has used all ${limit} of its AI actions for the month. The allowance renews on ${periodEnd.toISOString().slice(0, 10)}.`;
  }
}

/**
 * One claimed action, and the only way to give it back.
 *
 * `refund()` is idempotent: however many code paths call it for the same
 * request, the counter goes down at most once. It also does nothing if the
 * paid window has rolled since the claim, because by then the action belongs
 * to a period that was already reset.
 */
export interface QuotaClaim {
  allowance: Allowance;
  refund(): Promise<void>;
}

/**
 * Claim one action before the provider is called.
 *
 * The check and the increment are one conditional UPDATE, so any number of
 * concurrent requests together consume at most the limit: the database, not
 * this process, decides who got the last action.
 */
export async function claimRun(workspaceId: string): Promise<QuotaClaim> {
  const allowance = await getAllowance(workspaceId);

  if (allowance.exhausted) {
    logger.warn("AI run refused: allowance exhausted", {
      workspaceId,
      plan: allowance.plan,
      limit: allowance.limit,
      used: allowance.used,
    });

    throw new QuotaExceededError(allowance);
  }

  const paid = allowance.plan === "paid";
  const claimed = paid
    ? await db.entitlement.updateMany({
        where: { workspaceId, key: AI_RUNS_KEY, used: { lt: allowance.limit } },
        data: { used: { increment: 1 } },
      })
    : await db.entitlement.updateMany({
        where: { workspaceId, key: AI_RUNS_KEY, trialUsed: { lt: allowance.limit } },
        data: { trialUsed: { increment: 1 } },
      });

  if (claimed.count === 0) {
    throw new QuotaExceededError(await getAllowance(workspaceId));
  }

  let refunded = false;

  return {
    allowance: {
      ...allowance,
      used: allowance.used + 1,
      remaining: Math.max(0, allowance.remaining - 1),
      exhausted: allowance.remaining - 1 <= 0,
    },
    async refund() {
      if (refunded) return;
      refunded = true;

      if (paid) {
        await db.entitlement.updateMany({
          where: {
            workspaceId,
            key: AI_RUNS_KEY,
            used: { gt: 0 },
            periodStart: allowance.periodStart,
          },
          data: { used: { decrement: 1 } },
        });
      } else {
        await db.entitlement.updateMany({
          where: { workspaceId, key: AI_RUNS_KEY, trialUsed: { gt: 0 } },
          data: { trialUsed: { decrement: 1 } },
        });
      }
    },
  };
}
