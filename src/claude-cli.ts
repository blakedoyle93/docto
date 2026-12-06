// Answerer that spawns the official `claude -p` binary the user is already signed in to.
// We never read, copy or send subscription credentials: the binary does its own auth. Opt-in only (DOCTO_PROVIDER=claude-cli).
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnswerInput, AnswerOutput, Answerer } from "./answer.js";
import { AnswerServiceError } from "./anthropic.js";
import { CMD } from "./brand.js";

const TIMEOUT_MS = 180_000;

export type Runner = (bin: string, args: string[], stdin: string, cwd: string, timeoutMs?: number) => Promise<string>;

export const runBinary: Runner = (bin, args, stdin, cwd, timeoutMs = TIMEOUT_MS) =>
  new Promise((resolve, reject) => {
    const child = execFile(bin, args, { cwd, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) =>
      err ? reject(err) : resolve(stdout),
    );
    child.stdin?.end(stdin);
  });

export function createClaudeCliAnswerer(bin = "claude", run: Runner = runBinary): Answerer {
  return {
    async answer(input: AnswerInput): Promise<AnswerOutput> {
      // Empty cwd so the CLI does not pick up this repo's CLAUDE.md; no tools, no MCP, no saved session.
      const cwd = await mkdtemp(join(tmpdir(), `${CMD}-claude-`));
      const args = ["-p", "--output-format", "json", "--system-prompt", input.system, "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--model", input.model];
      const prompt = [input.doc, ...input.messages.map((m) => (m.role === "user" ? m.content : `Your previous reply:\n${m.content}`))].join("\n\n");
      try {
        const out = await run(bin, args, prompt, cwd);
        let data: { result?: unknown; is_error?: boolean; usage?: { input_tokens?: number; output_tokens?: number } } | null = null;
        try {
          data = JSON.parse(out);
        } catch {
          data = null;
        }
        if (!data || data.is_error || typeof data.result !== "string") throw new AnswerServiceError("The claude CLI reply was not understood. Is it signed in? Run: claude");
        // Subscription use: no per-call price, so usd stays null via an unmatched model rate.
        return { text: data.result, model: `claude-cli:${input.model}`, usage: { input: data.usage?.input_tokens ?? 0, cacheRead: 0, cacheWrite: 0, output: data.usage?.output_tokens ?? 0 } };
      } catch (e) {
        if (e instanceof AnswerServiceError) throw e;
        if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new AnswerServiceError("The claude CLI was not found on PATH.");
        throw new AnswerServiceError("The claude CLI failed or timed out.");
      } finally {
        await rm(cwd, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}
