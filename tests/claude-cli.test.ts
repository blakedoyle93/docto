import { describe, expect, it } from "vitest";
import { answererFromEnv, AnswerServiceError } from "../src/anthropic.js";
import { createClaudeCliAnswerer, type Runner } from "../src/claude-cli.js";

const input = { system: "sys", doc: "DOC", messages: [{ role: "user" as const, content: "Q" }], model: "claude-sonnet-5-5" };

describe("claude-cli answerer", () => {
  it("spawns from an empty temp cwd with no tools, feeds doc on stdin, parses result", async () => {
    let seen: { args: string[]; stdin: string; cwd: string } | undefined;
    const run: Runner = async (_b, args, stdin, cwd) => {
      seen = { args, stdin, cwd };
      return JSON.stringify({ result: '{"outcome":"not_covered"}', usage: { input_tokens: 3, output_tokens: 2 } });
    };
    const out = await createClaudeCliAnswerer("claude", run).answer(input);
    expect(out.text).toBe('{"outcome":"not_covered"}');
    expect(out.usage).toEqual({ input: 3, cacheRead: 0, cacheWrite: 0, output: 2 });
    expect(seen?.stdin).toBe("DOC\n\nQ");
    expect(seen?.args).toContain("--no-session-persistence");
    expect(seen?.args).not.toContain("--bare");
    expect(seen?.cwd).toMatch(/supdoc-claude-/);
  });
  it("maps failures to short errors", async () => {
    const enoent: Runner = async () => { throw Object.assign(new Error("x"), { code: "ENOENT" }); };
    await expect(createClaudeCliAnswerer("claude", enoent).answer(input)).rejects.toThrow(/not found/);
    const bad: Runner = async () => JSON.stringify({ is_error: true, result: "secret" });
    await expect(createClaudeCliAnswerer("claude", bad).answer(input)).rejects.toBeInstanceOf(AnswerServiceError);
  });
  it("is selected only by SUPDOC_PROVIDER=claude-cli", () => {
    expect(answererFromEnv({ SUPDOC_PROVIDER: "claude-cli" })).not.toBeNull();
    expect(answererFromEnv({})).toBeNull();
  });
});
