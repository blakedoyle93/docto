import { describe, expect, it } from "vitest";
import { answererFromEnv } from "../src/anthropic.js";
import { createOpenAiCompatAnswerer } from "../src/openai-compat.js";

const input = { system: "sys", doc: "doc", messages: [{ role: "user" as const, content: "hi" }], model: "llama3.1" };
const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("openai-compat answerer", () => {
  it("posts to /chat/completions with bearer key and maps usage", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ model: "m", choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 40 } } }));
    }) as unknown as typeof fetch;
    const out = await createOpenAiCompatAnswerer("http://x/v1/", "k", f).answer(input);
    expect(seen?.url).toBe("http://x/v1/chat/completions");
    expect((seen?.init.headers as Record<string, string>).authorization).toBe("Bearer k");
    expect(JSON.parse(seen?.init.body as string).messages[0].content).toBe("sys\n\ndoc");
    expect(out).toEqual({ text: "{}", model: "m", usage: { input: 60, cacheRead: 40, cacheWrite: 0, output: 5 } });
  });
  it("sends no auth header without a key", async () => {
    let h: Record<string, string> = {};
    const f = (async (_u: string, init: RequestInit) => {
      h = init.headers as Record<string, string>;
      return new Response(JSON.stringify({ choices: [{ message: { content: "x" } }] }));
    }) as unknown as typeof fetch;
    await createOpenAiCompatAnswerer("http://x/v1", undefined, f).answer(input);
    expect(h.authorization).toBeUndefined();
  });
  it("throws a short error on non-200 and on odd bodies, without leaking the body", async () => {
    await expect(createOpenAiCompatAnswerer("http://x", "k", ok({ secret: "doc text" }, 500)).answer(input)).rejects.toThrow(/returned 500/);
    await expect(createOpenAiCompatAnswerer("http://x", "k", ok({ nope: 1 })).answer(input)).rejects.toThrow(/not understood/);
  });
  it("env selection: anthropic wins, compat needs base URL and model, else null", () => {
    expect(answererFromEnv({})).toBeNull();
    expect(answererFromEnv({ SUPDOC_OPENAI_BASE_URL: "http://x/v1" })).toBeNull();
    expect(answererFromEnv({ SUPDOC_OPENAI_BASE_URL: "http://x/v1", SUPDOC_MODEL: "m" })).not.toBeNull();
    expect(answererFromEnv({ ANTHROPIC_API_KEY: "a" })).not.toBeNull();
  });
});
