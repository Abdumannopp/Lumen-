import "server-only";

import type { AIProvider, CompletionRequest, CompletionResponse } from "@/lib/ai/types";
import { AIError } from "@/lib/ai/errors";

/**
 * Google Gemini provider.
 *
 * Chosen as the recommended free option: no card required, and a daily request
 * allowance large enough to actually use LUMEN rather than just demo it.
 *
 * Gemini's own JSON mode is switched on, which is a real reliability win — the
 * model is constrained to emit parseable JSON rather than being asked politely
 * in the system prompt. The structured-output parser still validates the shape,
 * because valid JSON of the wrong shape is still wrong.
 *
 * Note for the operator: on Google's free tier, prompts may be used to improve
 * their products. That is a privacy trade-off, not a technical one, and the
 * settings page says so.
 */
const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * Gemini 3 and later think before answering, and differ from 2.x in two ways
 * that change the request (aistudio.google.com/docs/whats-new-gemini-3.8 and
 * /docs/thinking, read 2026-11-29):
 *
 * - `temperature` is deprecated: the models ignore it and answer with a
 *   deprecation warning, so it is not sent.
 * - Thinking tokens are billed as output and come out of `maxOutputTokens`.
 *   `thinkingLevel` is set to "low" (3.8 Flash supports low / medium / high,
 *   default medium), and a fixed reserve is added to the agent's
 *   visible-output budget so thinking cannot crowd out the answer.
 *
 * `generateContent` is the API Google now calls legacy (the Interactions API
 * is the recommended one), but it is documented as fully supported, so the
 * adapter stays on it. A pinned 2.x model keeps the old request shape.
 */
const THINKING_MODEL = /^gemini-([3-9]|\d{2,})/;
const THINKING_RESERVE_TOKENS = 8000;

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
  error?: { message?: string; status?: string };
}

export class GeminiProvider implements AIProvider {
  readonly id = "gemini";
  readonly defaultModel: string;

  readonly #apiKey: string;

  constructor(apiKey: string, model?: string) {
    this.#apiKey = apiKey;
    // Founder's choice (2026-11-29). Google marks 3.8 Flash stable but
    // "previous generation" next to Gemini 4.
    this.defaultModel = model ?? "gemini-3.8-flash";
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const model = request.model || this.defaultModel;
    const thinking = THINKING_MODEL.test(model);
    let response: Response;

    try {
      response = await fetch(`${API_BASE}/${model}:generateContent`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          // Header rather than a query parameter, so the key cannot end up in
          // a proxy log or an error URL.
          "x-goog-api-key": this.#apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: request.messages.map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }],
          })),
          generationConfig: thinking
            ? {
                maxOutputTokens: request.maxTokens + THINKING_RESERVE_TOKENS,
                responseMimeType: "application/json",
                thinkingConfig: { thinkingLevel: "low" },
              }
            : {
                maxOutputTokens: request.maxTokens,
                temperature: request.temperature,
                responseMimeType: "application/json",
              },
        }),
        signal: request.signal,
      });
    } catch (error) {
      throw new AIError("Could not reach Google Gemini.", {
        retryable: true,
        provider: this.id,
        cause: error,
      });
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      // 429 is the free tier's daily or per-minute cap — transient by nature.
      const retryable = response.status === 429 || response.status >= 500;

      throw new AIError(
        response.status === 429
          ? "Gemini's free-tier rate limit was reached. It resets shortly — try again in a minute."
          : `Gemini returned ${response.status}.${detail ? ` ${detail.slice(0, 200)}` : ""}`,
        { retryable, provider: this.id },
      );
    }

    const payload = (await response.json()) as GeminiResponse;

    const text = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!text) {
      // Usually a safety filter or a truncated response; both are worth retrying.
      throw new AIError(
        `Gemini returned no text${
          payload.candidates?.[0]?.finishReason
            ? ` (finish reason: ${payload.candidates[0].finishReason})`
            : ""
        }.`,
        { retryable: true, provider: this.id },
      );
    }

    return {
      text,
      usage: {
        promptTokens: payload.usageMetadata?.promptTokenCount ?? null,
        // Gemini reports thinking tokens outside `candidatesTokenCount` but
        // bills them as output (thinking is "included in output price"), so
        // the normalised output is the sum.
        completionTokens:
          payload.usageMetadata?.candidatesTokenCount === undefined
            ? null
            : payload.usageMetadata.candidatesTokenCount +
              (payload.usageMetadata.thoughtsTokenCount ?? 0),
        reasoningTokens: payload.usageMetadata?.thoughtsTokenCount ?? null,
        cachedTokens: payload.usageMetadata?.cachedContentTokenCount ?? null,
      },
      model,
    };
  }
}
