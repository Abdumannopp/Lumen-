import "server-only";

import { AiRateLimitError, CostCapError } from "@/lib/usage/cost-cap";
import { QuotaExceededError } from "@/lib/usage/quota";

/**
 * The plain-language reason an AI request was refused before it reached a
 * provider (allowance spent, or the spending safeguard), or null when the
 * failure is something else. Every domain's error message starts here so the
 * person is told the real reason instead of "could not be completed".
 */
export function aiRefusalMessage(error: unknown): string | null {
  if (
    error instanceof QuotaExceededError ||
    error instanceof CostCapError ||
    error instanceof AiRateLimitError
  ) {
    return error.userMessage;
  }

  return null;
}
