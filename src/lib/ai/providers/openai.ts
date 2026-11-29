import "server-only";

import type { AIProvider, CompletionRequest, CompletionResponse } from "@/lib/ai/types";
import { AIError } from "@/lib/ai/errors";

/**
 * OpenAI provider, on the Responses API (`POST /v1/responses`).
 *
 * Default model `gpt-6-luna`: OpenAI's model for cost-sensitive, high-volume
 * work ($0.10 / $0.50 per MTok, read from platform.openai.com/docs/models on
 * 2026-11-29). It is a reasoning model, which shapes three choices here:
 *
 * - `reasoning.effort` is "low". The default is "medium"; Lumen's agents do
 *   structured planning work, and reasoning tokens are billed as output.
 * - Reasoning tokens count against `max_output_tokens`, and a response that
 *   runs out is returned `incomplete`, possibly with no visible text at all.
 *   The agents' `maxTokens` were sized for visible output, so a fixed reserve
 *   is added on top of it.
 * - No `temperature` is sent, matching the Anthropic and Gemini adapters:
 *   current reasoning models either reject or ignore sampling parameters.
 *
 * JSON mode (`text.format: json_object`) is on whenever the request mentions
 * JSON. OpenAI refuses JSON mode when the input never contains the word, and
 * the Settings connection test asks for a plain one-word reply, so that one
 * request goes out as plain text.
 *
 * Not verified against the live API from this sandbox: no key was available.
 */
const API_URL = "https://api.openai.com/v1/responses";

/** Headroom for reasoning tokens on top of the agent's visible-output budget. */
const REASONING_RESERVE_TOKENS = 8000;

interface OpenAIResponse {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: {
    type?: string;
    content?: { type?: string; text?: string }[];
  }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { cached_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
  };
  model?: string;
}

export class OpenAIProvider implements AIProvider {
  readonly id = "openai";
  readonly defaultModel: string;

  readonly #apiKey: string;

  constructor(apiKey: string, model?: string) {
    this.#apiKey = apiKey;
    this.defaultModel = model ?? "gpt-6-luna";
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const model = request.model || this.defaultModel;
    const wantsJson = /json/i.test(
      [request.system, ...request.messages.map((message) => message.content)].join("\n"),
    );
    let response: Response;

    try {
      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.#apiKey}`,
        },
        body: JSON.stringify({
          model,
          instructions: request.system,
          input: request.messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          max_output_tokens: request.maxTokens + REASONING_RESERVE_TOKENS,
          reasoning: { effort: "low" },
          // Lumen keeps its own record of every run; nothing needs storing
          // on OpenAI's side.
          store: false,
          ...(wantsJson ? { text: { format: { type: "json_object" } } } : {}),
        }),
        signal: request.signal,
      });
    } catch (error) {
      throw new AIError("Could not reach OpenAI.", {
        retryable: true,
        provider: this.id,
        cause: error,
      });
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const retryable = response.status === 429 || response.status >= 500;

      throw new AIError(
        response.status === 429
          ? "OpenAI's rate limit was reached. Wait a moment and try again."
          : `OpenAI returned ${response.status}.${detail ? ` ${detail.slice(0, 200)}` : ""}`,
        { retryable, provider: this.id },
      );
    }

    const payload = (await response.json()) as OpenAIResponse;

    const text = (payload.output ?? [])
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text" && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("")
      .trim();

    if (payload.status === "incomplete") {
      // Running out of output budget repeats on retry with the same budget,
      // so this is not retryable; it means maxTokens or the reserve is too low.
      throw new AIError(
        `OpenAI stopped before finishing (${payload.incomplete_details?.reason ?? "incomplete"}).`,
        { retryable: false, provider: this.id },
      );
    }

    if (!text) {
      throw new AIError("OpenAI returned an empty response.", {
        retryable: true,
        provider: this.id,
      });
    }

    return {
      text,
      usage: {
        // Both totals already include the cached and reasoning parts.
        promptTokens: payload.usage?.input_tokens ?? null,
        completionTokens: payload.usage?.output_tokens ?? null,
        cachedTokens: payload.usage?.input_tokens_details?.cached_tokens ?? null,
        reasoningTokens: payload.usage?.output_tokens_details?.reasoning_tokens ?? null,
      },
      model: payload.model ?? model,
    };
  }
}
