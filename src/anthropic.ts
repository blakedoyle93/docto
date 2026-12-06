// Answerer backed by the Anthropic Messages API. The key comes from ANTHROPIC_API_KEY only.
// Plain fetch against POST /v1/messages (same wire shape as the SDK's messages.create), so no dependency is added here.
import type { AnswerInput, AnswerOutput, Answerer } from "./answer.js";
import { createClaudeCliAnswerer } from "./claude-cli.js";
import { createOpenAiCompatAnswerer } from "./openai-compat.js";
import { envVar } from "./env.js";

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const MAX_TOKENS = 2048;
const TIMEOUT_MS = 90_000;

export class AnswerServiceError extends Error {}

export function createAnthropicAnswerer(apiKey: string, fetchImpl: typeof fetch = fetch): Answerer {
  return {
    async answer(input: AnswerInput): Promise<AnswerOutput> {
      const body = {
        model: input.model,
        max_tokens: MAX_TOKENS,
        // The doc is the cached prefix: the breakpoint sits after it, so repeat asks read it from cache.
        system: [
          { type: "text", text: input.system },
          { type: "text", text: input.doc, cache_control: { type: "ephemeral" } },
        ],
        messages: input.messages,
      };
      let res: Response;
      try {
        res = await fetchImpl(API_URL, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": API_VERSION },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new AnswerServiceError("Could not reach the Anthropic API.");
      }
      if (!res.ok) {
        // Status only. The response body can echo request content, so it is not passed on.
        const hint = res.status === 401 ? " Check ANTHROPIC_API_KEY." : res.status === 429 ? " Rate limited, try again shortly." : "";
        throw new AnswerServiceError(`The Anthropic API returned ${res.status}.${hint}`);
      }
      const data = (await res.json().catch(() => null)) as {
        content?: { type: string; text?: string }[];
        model?: string;
        usage?: {
          input_tokens?: number;
          output_tokens?: number;
          cache_creation_input_tokens?: number | null;
          cache_read_input_tokens?: number | null;
        };
      } | null;
      if (!data || !Array.isArray(data.content)) throw new AnswerServiceError("The Anthropic API reply was not understood.");
      const text = data.content
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text)
        .join("");
      const u = data.usage ?? {};
      return {
        text,
        model: data.model ?? input.model,
        usage: {
          input: u.input_tokens ?? 0,
          cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0,
          output: u.output_tokens ?? 0,
        },
      };
    },
  };
}

/**
 * Answerer from the environment, or null when nothing is configured.
 * LOUPE_PROVIDER=claude-cli spawns the signed-in claude binary (subscription, no key). Else ANTHROPIC_API_KEY wins. Otherwise LOUPE_OPENAI_BASE_URL plus LOUPE_MODEL selects an OpenAI-compatible endpoint
 * (key optional, LOUPE_OPENAI_API_KEY), e.g. http://127.0.0.1:11434/v1 for Ollama.
 */
export function answererFromEnv(env: NodeJS.ProcessEnv = process.env): Answerer | null {
  if (envVar("PROVIDER", env)?.trim() === "claude-cli") return createClaudeCliAnswerer();
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (key) return createAnthropicAnswerer(key);
  const base = envVar("OPENAI_BASE_URL", env)?.trim();
  if (base && envVar("MODEL", env)?.trim()) return createOpenAiCompatAnswerer(base, envVar("OPENAI_API_KEY", env)?.trim() || undefined);
  return null;
}
