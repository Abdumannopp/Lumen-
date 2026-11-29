-- Per-attempt AI ledger.
--
-- Before: one agent_runs row per action, with the tokens and cost of the last
-- attempt only. A run retried three times cost three provider calls and
-- recorded one. After: every request sent to a provider is a row here, and the
-- per-workspace spending safeguard sums this table. It hangs on the workspace,
-- not the project, so deleting a project cannot reset what was spent.
--
-- Recovery: DROP TABLE "ai_attempts"; DROP TYPE "AiAttemptStatus";
-- (the previous release does not read either).
DO $$
BEGIN
  CREATE TYPE "AiAttemptStatus" AS ENUM ('SUCCEEDED', 'FAILED', 'TIMED_OUT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ai_attempts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT,
    "agentRunId" TEXT,
    "featureKey" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "status" "AiAttemptStatus" NOT NULL,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "reasoningTokens" INTEGER,
    "cachedTokens" INTEGER,
    "estimatedCostUsd" DOUBLE PRECISION,
    "costBasis" TEXT NOT NULL,
    "latencyMs" INTEGER,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_attempts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ai_attempts_agentRunId_fkey" FOREIGN KEY ("agentRunId") REFERENCES "agent_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ai_attempts_workspaceId_createdAt_idx" ON "ai_attempts"("workspaceId", "createdAt");
CREATE INDEX IF NOT EXISTS "ai_attempts_agentRunId_idx" ON "ai_attempts"("agentRunId");

-- Row level security, as for every table (see 20261006_enable_row_level_security).
ALTER TABLE "ai_attempts" ENABLE ROW LEVEL SECURITY;
