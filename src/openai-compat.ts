// Answerer for any OpenAI-compatible /chat/completions endpoint: Ollama, LM Studio, Groq, OpenRouter, Gemini's compat layer.
// Config comes from the environment only. Plain fetch, no dependency.
import type { AnswerInput, AnswerOutput, Answerer } from "./answer.js";
import { AnswerServiceError } from "./anthropic.js";
import { ENV_PREFIX } from "./brand.js";

const MAX_TOKENS = 2048;
const TIMEOUT_MS = 180_000; // local models are slow

export function createOpenAiCompatAnswerer(baseUrl: string, apiKey: string | undefined, fetchImpl: typeof fetch = fetch): Answerer {
  const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  return {
    async answer(input: AnswerInput): Promise<AnswerOutput> {
      const body = {
        model: input.model,
        max_tokens: MAX_TOKENS,
        // No cache_control here: providers that cache do it on their own from a stable prefix.
        messages: [{ role: "system", content: `${input.system}\n\n${input.doc}` }, ...input.messages],
      };
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;
      let res: Response;
      try {
        res = await fetchImpl(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch {
        throw new AnswerServiceError("Could not reach the model endpoint. Is it running?");
      }
      if (!res.ok) {
        const hint = res.status === 401 ? ` Check ${ENV_PREFIX}_OPENAI_API_KEY.` : res.status === 429 ? " Rate limited, try again shortly." : "";
        throw new AnswerServiceError(`The model endpoint returned ${res.status}.${hint}`);
      }
      const data = (await res.json().catch(() => null)) as {
        choices?: { message?: { content?: unknown } }[];
        model?: string;
        usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
      } | null;
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== "string") throw new AnswerServiceError("The model endpoint reply was not understood.");
      const cached = data?.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      return {
        text,
        model: data?.model ?? input.model,
        usage: { input: Math.max(0, (data?.usage?.prompt_tokens ?? 0) - cached), cacheRead: cached, cacheWrite: 0, output: data?.usage?.completion_tokens ?? 0 },
      };
    },
  };
}
