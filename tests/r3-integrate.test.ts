// Lane r3-integrate (integrations ranks 7, 8 and the GitHub section, LEDGER R3): the CI recipe, the Slack reply gather
// skill step through `reviews import`, the MCP guide's actions row, and `docto diff-import`.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

describe("Slack reply gather", () => {
  const fx = join(root, "tests", "fixtures", "slack-thread");
  it("a thread with two replies imports as two open comments on one record and approves nothing", () => {
    for (const f of ["d.md", "thread.json"]) writeFileSync(join(dir, f), readFileSync(join(fx, f)));
    const before = readFileSync(join(dir, "d.md"), "utf8");
    // As the skill says: the agent pipes the JSON in. With --stdin, --force only lets in comments written without the
    // record's hash (a thread reply is about the doc as announced, not one version of a record); another doc's block stays out.
    const r = spawnSync("node", [cli, "reviews", "import", "d.md", "--stdin", "--force"], { encoding: "utf8", timeout: 20000, cwd: dir, input: readFileSync(join(dir, "thread.json"), "utf8") });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const files = readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json"));
    expect(files).toHaveLength(2);
    const saved = files.map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8")) as { kind: string; status: string; anchor: { recordId: string }; reader: string });
    expect(new Set(saved.map((s) => s.anchor.recordId))).toEqual(new Set(["d-fifteen"]));
    expect(saved.every((s) => s.kind === "comment" && s.status === "pending")).toBe(true);
    // "Ship it" in a reply is a comment, never an approval: the doc is byte-identical and nothing is approved.
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(before);
    expect(before).not.toContain("status=approved");
    const list = run(["reviews", "list", "d.md"]);
    expect(list.stdout.match(/ {2}open/g)).toHaveLength(2);
    const c = run(["check", "d.md"]);
    expect(c.stdout).toMatch(/0 approved/);
    // Importing the same thread again adds nothing.
    spawnSync("node", [cli, "reviews", "import", "d.md", "--stdin", "--force"], { encoding: "utf8", cwd: dir, input: readFileSync(join(dir, "thread.json"), "utf8") });
    expect(readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json"))).toHaveLength(2);
  });

  it("skill step Gather replies comes after Announce: own connector, comment JSON v1, reviews import, never an approval", () => {
    const skill = readFileSync(join(root, "skills", "doctopus", "SKILL.md"), "utf8");
    const announce = skill.indexOf("- **Announce.**");
    const gather = skill.indexOf("- **Gather replies.**");
    expect(announce).toBeGreaterThan(0);
    expect(gather).toBeGreaterThan(announce);
    const step = skill.slice(gather, skill.indexOf("\n", gather));
    expect(step).toContain("reviews import");
    expect(step).toContain('"format": "docto-reviews"');
    expect(step).toMatch(/never an approval/i);
    expect(step).toMatch(/own Slack connector/);
  });
});

describe("MCP guide", () => {
  it("docs/guide/mcp.md lists the actions tool in the Tools line, with the read tools", () => {
    const guide = readFileSync(join(root, "docs", "guide", "mcp.md"), "utf8");
    const tools = guide.split("\n").find((l) => l.startsWith("Tools: "))!;
    expect(tools).toContain("`outline`, `actions`, `start_doc`");
    expect(guide).toMatch(/`actions` with `unfiled`/);
  });
});
