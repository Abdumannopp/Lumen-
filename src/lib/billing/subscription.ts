import "server-only";

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getServerEnv } from "@/lib/env";
import { PAID_STATUSES, PLAN } from "@/config/billing";
import { PRODUCT_EVENTS, trackProductEvent } from "@/lib/product-analytics/events";
import { AI_RUNS_KEY, TRIAL_AI_RUNS } from "@/config/usage";
import { addUtcMonthClamped } from "@/lib/date";
import {
  priceIdFromEvent,
  workspaceIdFromEvent,
  type PaddleEvent,
} from "@/lib/billing/webhook";
import type { SubscriptionStatus } from "@/generated/prisma/enums";

/**
 * What a verified webhook does to the product.
 *
 * The whole of billing's effect on Lumen is one number: the workspace's AI
 * allowance. Nothing else in the codebase knows that billing exists — the plan
 * page, the runtime and the quota all read Entitlement, and Entitlement is
 * written here. That is what keeps "we changed the plan" from being a change to
 * eight files.
 *
 * Everything in this file assumes the signature has already been verified. It
 * is not exported to anywhere that could call it otherwise.
 */

/**
 * A date from a payload we did not write.
 *
 * `new Date("nonsense")` is an Invalid Date, which compares false against
 * everything and throws only when Prisma tries to serialise it — so a single
 * malformed timestamp would turn a webhook into a 500 and, because the event id
 * is already claimed, into an event that can never be retried. Found exactly
 * that way, by a test fixture with a stray quote in it.
 */
function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

/** Paddle's status strings, mapped to ours. Anything unknown is not a status. */
const STATUS_MAP: Record<string, SubscriptionStatus> = {
  active: "ACTIVE",
  trialing: "TRIALING",
  past_due: "PAST_DUE",
  paused: "PAUSED",
  canceled: "CANCELED",
};

/**
 * Event types that change a subscription's state.
 *
 * A fixed list rather than a prefix match. `subscription.` covers events we
 * have never seen and whose meaning we would be guessing at, and guessing about
 * the event that grants access is exactly the wrong place to be generous.
 */
const HANDLED = new Set([
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.trialing",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "subscription.canceled",
]);

/**
 * Whether Lumen's price rule refuses an event, and why (null = allowed).
 * Pure so the rule can be read, and tested, on its own.
 */
export function decidePrice(
  configuredPriceId: string | undefined,
  eventPriceId: string | null,
  status: SubscriptionStatus,
): string | null {
  const grantsPaid = PAID_STATUSES.includes(status);

  if (eventPriceId && configuredPriceId && eventPriceId !== configuredPriceId) {
    return "Subscription is for a price this deployment does not sell.";
  }

  if (grantsPaid) {
    if (!configuredPriceId) return "No PADDLE_PRICE_ID is configured, so no paid plan can be granted.";
    if (!eventPriceId) return "The event names no price, so it is not treated as Lumen's plan.";
  }

  return null;
}

export interface ApplyResult {
  status: "PROCESSED" | "IGNORED" | "FAILED";
  result: string;
  workspaceId: string | null;
}

/**
 * Set the workspace's allowance to match its subscription.
 *
 * `used` is deliberately left alone. Someone upgrading mid-month has already
 * spent what they spent; zeroing the counter would hand out a second month's
 * allowance for the price of one, and zeroing it on a downgrade would take back
 * actions already used. The limit moves; the meter does not.
 */
async function applyEntitlementWithClient(
  dbClient: Pick<typeof db, "entitlement">,
  workspaceId: string,
  status: SubscriptionStatus,
  periodStart: Date | null,
  periodEnd: Date | null,
): Promise<number> {
  const paid = PAID_STATUSES.includes(status);
  const limit = paid ? PLAN.aiRuns : TRIAL_AI_RUNS;
  const now = new Date();
  const effectiveStart = periodStart ?? now;
  const effectiveEnd = periodEnd ?? addUtcMonthClamped(effectiveStart);

  const existing = await dbClient.entitlement.findUnique({
    where: { workspaceId_key: { workspaceId, key: AI_RUNS_KEY } },
    select: { id: true, periodStart: true },
  });

  if (!existing) {
    await dbClient.entitlement.create({
      data: {
        workspaceId,
        key: AI_RUNS_KEY,
        limit,
        used: 0,
        trialUsed: 0,
        periodStart: effectiveStart,
        periodEnd: effectiveEnd,
      },
    });
    return limit;
  }

  // Not paying (pause, cancel): only the limit changes. `used` is left as it
  // is so resuming gives nothing back, and `trialUsed` is left as it is so the
  // workspace gets exactly the trial it never spent — no more.
  if (!paid) {
    await dbClient.entitlement.update({ where: { id: existing.id }, data: { limit } });
    return limit;
  }

  // Paying. Paddle's billing period is authoritative: a renewal, or a first
  // purchase after a trial or a cancellation, opens a new window and starts the
  // paid meter at zero exactly once. Resuming inside the same window keeps what
  // was already spent in it.
  const newWindow = effectiveStart.getTime() > existing.periodStart.getTime();

  await dbClient.entitlement.update({
    where: { id: existing.id },
    data: {
      limit,
      ...(newWindow
        ? { used: 0, periodStart: effectiveStart, periodEnd: effectiveEnd }
        : periodStart
          ? { periodStart: effectiveStart, periodEnd: effectiveEnd }
          : {}),
    },
  });

  return limit;
}

/**
 * Apply one verified event.
 *
 * Returns rather than throws, because the caller records the outcome on the
 * WebhookEvent row and answers the provider either way. A webhook endpoint that
 * throws gets retried forever for a problem retrying cannot fix.
 */
export async function applyPaddleEvent(event: PaddleEvent): Promise<ApplyResult> {
  if (!HANDLED.has(event.event_type)) {
    return { status: "IGNORED", result: `No handler for ${event.event_type}.`, workspaceId: null };
  }

  const providerSubscriptionId = event.data.id ?? null;
  const rawStatus = event.data.status ?? "";
  const status = STATUS_MAP[rawStatus];

  if (!status) {
    return {
      status: "FAILED",
      result: `Unrecognised subscription status "${rawStatus}".`,
      workspaceId: null,
    };
  }

  // Two ways to find the workspace, in order of trustworthiness.
  //
  // The subscription id is best: it was recorded by an earlier event we already
  // verified, so it is our own record talking. custom_data is the fallback, and
  // is only consulted for a subscription we have not seen before — which is the
  // one case where there is nothing of ours to match against.
  let workspaceId: string | null = null;

  if (providerSubscriptionId) {
    const existing = await db.subscription.findUnique({
      where: { providerSubscriptionId },
      select: { workspaceId: true },
    });
    workspaceId = existing?.workspaceId ?? null;
  }

  if (!workspaceId) {
    const claimed = workspaceIdFromEvent(event);

    if (claimed) {
      // Looked up rather than trusted. An id in a payload naming a workspace
      // that does not exist is not a reason to create one.
      const workspace = await db.workspace.findUnique({
        where: { id: claimed },
        select: { id: true },
      });
      workspaceId = workspace?.id ?? null;

      if (!workspace) {
        logger.warn("Webhook named a workspace that does not exist", {
          eventType: event.event_type,
          providerSubscriptionId,
        });
      }
    }
  }

  if (!workspaceId) {
    // A webhook for an account we no longer have is not an application error.
    // Acknowledging it prevents an endless provider retry loop for a permanent
    // mismatch such as a deleted workspace.
    return {
      status: "IGNORED",
      result: "No matching Lumen workspace was found for this subscription.",
      workspaceId: null,
    };
  }

  const periodStart = toDate(event.data.current_billing_period?.starts_at);
  const periodEnd = toDate(event.data.current_billing_period?.ends_at);
  const canceledAt = toDate(event.data.canceled_at);
  const eventOccurredAt = toDate(event.occurred_at) ?? new Date();
  const eventPriceId = priceIdFromEvent(event);
  const env = getServerEnv();

  // A Paddle seller account can sell more than one product, and every one of
  // them is delivered to this endpoint with a valid signature. The price is
  // what says an event is about Lumen's plan:
  //
  //   - an event naming any other price is ignored, whatever its status;
  //   - paid access (ACTIVE / TRIALING / PAST_DUE) needs the event to name
  //     exactly PADDLE_PRICE_ID. A missing price is not assumed to be ours, and
  //     a deployment with no PADDLE_PRICE_ID grants nothing paid at all;
  //   - non-paid transitions (cancel, pause) without a price are still applied
  //     so access can only shrink.
  const priceDecision = decidePrice(env.PADDLE_PRICE_ID, eventPriceId, status);
  if (priceDecision) {
    logger.warn("Paddle webhook refused by the price rule", {
      eventType: event.event_type,
      priceId: eventPriceId,
      reason: priceDecision,
    });
    return { status: "IGNORED", result: priceDecision, workspaceId };
  }

  const transactionResult = await db.$transaction(async (tx) => {
    const current = await tx.subscription.findUnique({
      where: { workspaceId },
      select: { providerSubscriptionId: true, status: true, lastEventOccurredAt: true },
    });

    if (current?.lastEventOccurredAt && eventOccurredAt <= current.lastEventOccurredAt) {
      return { ignored: true as const, limit: null, reason: "Out-of-order Paddle event was older than the subscription state already applied." };
    }

    // Never let a second live subscription replace the current one. A different
    // provider subscription is accepted only after the prior one is canceled,
    // which covers an intentional re-subscribe flow.
    if (
      current?.providerSubscriptionId &&
      current.providerSubscriptionId !== providerSubscriptionId &&
      current.status !== "CANCELED"
    ) {
      return { ignored: true as const, limit: null, reason: "The workspace already has a different active subscription." };
    }

    await tx.subscription.upsert({
      where: { workspaceId },
      create: {
        workspaceId,
        provider: "paddle",
        providerSubscriptionId,
        providerCustomerId: event.data.customer_id ?? null,
        priceId: eventPriceId,
        status,
        lastEventOccurredAt: eventOccurredAt,
        currentPeriodEnd: periodEnd,
        canceledAt,
      },
      update: {
        providerSubscriptionId,
        providerCustomerId: event.data.customer_id ?? null,
        priceId: eventPriceId ?? undefined,
        status,
        lastEventOccurredAt: eventOccurredAt,
        currentPeriodEnd: periodEnd,
        canceledAt,
      },
    });

    const limit = await applyEntitlementWithClient(tx, workspaceId, status, periodStart, periodEnd);

    await tx.auditEvent.create({
      data: {
        workspaceId,
        actorId: null,
        action: "billing.subscription.updated",
        subjectType: "subscription",
        subjectId: providerSubscriptionId,
        detail: { eventType: event.event_type, status, limit },
      },
    });

    return { ignored: false as const, limit, reason: "" };
  });

  if (transactionResult.ignored) {
    return { status: "IGNORED", result: transactionResult.reason, workspaceId };
  }

  const limit = transactionResult.limit;

  if (PAID_STATUSES.includes(status)) {
    await trackProductEvent({
      workspaceId,
      eventName: PRODUCT_EVENTS.SUBSCRIPTION_ACTIVE,
      metadata: { status },
    });
  }

  logger.info("Subscription updated from webhook", {
    workspaceId,
    eventType: event.event_type,
    status,
    limit,
  });

  return { status: "PROCESSED", result: `${status}, allowance ${limit}.`, workspaceId };
}
