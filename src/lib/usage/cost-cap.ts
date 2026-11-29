import "server-only";

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { AI_COST_CAP_USD } from "@/config/usage";
import type { Allowance } from "@/lib/usage/quota";

/**
 * The per-workspace spending safeguard.
 *
 * The allowance (50 trial actions, 500 a month) is what the customer is sold.
 * It counts actions, and one action can be several provider requests when it is
 * retried, or one very expensive request when the context is huge. This is the
 * other limit: what Lumen itself will let a workspace cost in provider charges,
 * summed from the ledger of every attempt (`ai_attempts`), failed ones included.
 *
 * The window is the paid billing window for a paying workspace, and the whole
 * life of the workspace for a trial, the same shape as the allowance. The ledger
 * hangs on the workspace, not the project, so deleting a project cannot reset it.
 *
 * Checked before an action is claimed, so a refused request costs nothing. It is
 * a soft ceiling: requests already in flight when it is crossed still finish,
 * so the overshoot is bounded by the work started in that instant, not unbounded.
 */
export class CostCapError extends Error {
  readonly capUsd: number;
  readonly spentUsd: number;

  constructor(capUsd: number, spentUsd: number) {
    super("This workspace reached its AI spending safeguard.");
    this.name = "CostCapError";
    this.capUsd = capUsd;
    this.spentUsd = spentUsd;
  }

  /** What to tell the person: it is not their fault, and what happens next. */
  get userMessage(): string {
    return "AI generation is paused for this workspace because it reached Lumen's spending safeguard. This is not an error on your side. Contact support and it will be reviewed.";
  }
}

export async function workspaceCostSince(
  workspaceId: string,
  since: Date | null,
): Promise<number> {
  const total = await db.aiAttempt.aggregate({
    where: { workspaceId, ...(since ? { createdAt: { gte: since } } : {}) },
    _sum: { estimatedCostUsd: true },
  });

  return total._sum.estimatedCostUsd ?? 0;
}

/** Throws `CostCapError` when the workspace has already spent its ceiling. */
export async function assertUnderCostCap(
  workspaceId: string,
  allowance: Allowance,
): Promise<void> {
  const paid = allowance.plan === "paid";
  const capUsd = paid ? AI_COST_CAP_USD.paid : AI_COST_CAP_USD.trial;
  const since = paid ? allowance.periodStart : null;
  const spentUsd = await workspaceCostSince(workspaceId, since);

  if (spentUsd < capUsd) return;

  logger.error("AI spending safeguard reached", {
    workspaceId,
    plan: allowance.plan,
    capUsd,
    spentUsd,
  });

  // One audit row per window, so the founder sees it once rather than once per
  // refused click.
  const already = await db.auditEvent.findFirst({
    where: {
      workspaceId,
      action: "ai.cost_cap_reached",
      ...(since ? { createdAt: { gte: since } } : {}),
    },
    select: { id: true },
  });

  if (!already) {
    await db.auditEvent.create({
      data: {
        workspaceId,
        actorId: null,
        action: "ai.cost_cap_reached",
        subjectType: "workspace",
        subjectId: workspaceId,
        detail: { plan: allowance.plan, capUsd, spentUsd },
      },
    });
  }

  throw new CostCapError(capUsd, spentUsd);
}

/** Too many AI actions in a minute for one workspace. Nothing was claimed. */
export class AiRateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("Too many AI requests in a short time.");
    this.name = "AiRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }

  get userMessage(): string {
    return `Too many AI requests in a short time. Nothing was changed. Try again in ${this.retryAfterSeconds} seconds.`;
  }
}
