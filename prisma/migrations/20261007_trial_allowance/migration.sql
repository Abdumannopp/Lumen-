-- One-time trial allowance.
--
-- Before: a single `used` counter that was reset to 0 at the end of every
-- period, so a workspace that never paid got a fresh 50 AI actions each month.
-- After: `used` counts the paid window, `trialUsed` counts the trial for the
-- life of the workspace, and only a paying workspace's counter ever resets.
--
-- Backfill: a workspace that is not on a paid plan has been spending the trial,
-- so its current `used` becomes its `trialUsed` (capped at the trial size).
-- A paying workspace starts with trialUsed 0. This can only err in the
-- customer's favour: months of earlier trial use that had been reset are not
-- recoverable.
--
-- Recovery: `ALTER TABLE "entitlements" DROP COLUMN "trialUsed"` restores the
-- old shape (the application code of the previous release ignores the column).
ALTER TABLE "entitlements" ADD COLUMN IF NOT EXISTS "trialUsed" INTEGER NOT NULL DEFAULT 0;

UPDATE "entitlements" e
SET "trialUsed" = LEAST(e."used", 50)
WHERE e."trialUsed" = 0
  AND NOT EXISTS (
    SELECT 1 FROM "subscriptions" s
    WHERE s."workspaceId" = e."workspaceId"
      AND s."status" IN ('ACTIVE', 'TRIALING', 'PAST_DUE')
  );
