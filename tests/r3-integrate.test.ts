// Lane r3-integrate (integrations ranks 7, 8 and the GitHub section, LEDGER R3): the CI recipe, the Slack reply gather
// skill step through `reviews import`, the MCP guide's actions row, and `docto diff-import`.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const root = join(__dirname, "..");
const cli = join(root, "dist", "cli.js");
let dir: string;
const run = (args: string[], cwd = dir) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd, env: { ...process.env, DOCTO_NOW: "2026-12-11" } });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-integrate-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("CI recipe", () => {
  it("docs/recipes/ci-check.yml parses as YAML, runs check --strict on the changed docs only, reads nothing secret", () => {
    const text = readFileSync(join(root, "docs", "recipes", "ci-check.yml"), "utf8");
    const wf = parseYaml(text) as { on: Record<string, unknown>; permissions: Record<string, string>; jobs: Record<string, { steps: { run?: string; uses?: string; env?: Record<string, string> }[] }> };
    expect(wf.on).toHaveProperty("pull_request");
    expect(wf.permissions).toEqual({ contents: "read" });
    const steps = Object.values(wf.jobs).flatMap((j) => j.steps);
    const script = steps.map((s) => s.run ?? "").join("\n");
    expect(script).toMatch(/check "\$f" --strict|check .* --strict/);
    // Only the files the PR changed, through git, never a ${{ }} of PR text inside the script (file names are PR input).
    expect(script).toContain("git diff --name-only");
    expect(script).not.toMatch(/\$\{\{/);
    expect(text).not.toMatch(/secrets\./);
    // The README points at it.
    expect(readFileSync(join(root, "README.md"), "utf8")).toContain("docs/recipes/ci-check.yml");
  });
});
