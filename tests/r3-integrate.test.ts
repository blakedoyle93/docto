// Lane r3-integrate (integrations ranks 7, 8 and the GitHub section, LEDGER R3): the CI recipe, the Slack reply gather
// skill step through `reviews import`, the MCP guide's actions row, and `docto diff-import`.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";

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

describe("docto diff-import", () => {
  const fx = join(root, "tests", "fixtures", "diff-import");
  type Out = { changed: { id: string; type: string; old: string; new: string; by: string }[]; added: { text: string }[]; missing: string[]; unchanged: number };
  const setup = () => {
    writeFileSync(join(dir, "d.md"), readFileSync(join(fx, "d.md")));
    const e = run(["export", "d.md", "--md", "-o", "page.md"]);
    expect(e.status, e.stderr).toBe(0);
    return readFileSync(join(dir, "page.md"), "utf8");
  };

  it("the page as exported: nothing changed", () => {
    setup();
    const r = run(["diff-import", "d.md", "page.md", "--json"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trimEnd().split("\n")).toHaveLength(1);
    const j = JSON.parse(r.stdout) as Out;
    expect(j.changed).toEqual([]);
    expect(j.unchanged).toBe(5);
    expect(j.missing).toEqual([]);
  });

  it("one paragraph edited in the page shows exactly one changed record, and the doc is byte-identical afterwards", () => {
    const page = setup();
    expect(page).toContain("Extend the hold to 15 minutes.");
    writeFileSync(join(dir, "page.md"), page.replace("Extend the hold to 15 minutes.", "Extend the hold to 12 minutes, then measure."));
    const before = readFileSync(join(dir, "d.md"));
    const { mtimeMs } = statSync(join(dir, "d.md"));
    const r = run(["diff-import", "d.md", "page.md", "--json"]);
    expect(r.status, r.stderr).toBe(0);
    const j = JSON.parse(r.stdout) as Out;
    expect(j.changed).toHaveLength(1);
    // The export's label (**Decision:**) is the page's dressing, not the record's text.
    expect(j.changed[0]).toMatchObject({ id: "d-fifteen", type: "decision", old: "Extend the hold to 15 minutes.", new: "Extend the hold to 12 minutes, then measure." });
    expect(j.unchanged).toBe(4);
    // The export's own lines (Created, Decided on) are not page-only text.
    expect(j.added).toEqual([]);
    expect(readFileSync(join(dir, "d.md")).equals(before)).toBe(true);
    expect(statSync(join(dir, "d.md")).mtimeMs).toBe(mtimeMs);
    expect(readdirSync(dir).sort()).toEqual(["d.md", "page.md"]);
    // Plain output: the id, was, now; nothing written.
    const plain = run(["diff-import", "d.md", "page.md"]);
    expect(plain.status).toBe(0);
    expect(plain.stdout).toContain("d-fifteen");
    expect(plain.stdout).toContain("was: Extend the hold to 15 minutes.");
    expect(plain.stdout).toContain("now: Extend the hold to 12 minutes, then measure.");
    expect(plain.stderr).toMatch(/1 changed, 4 unchanged/);
    expect(plain.stderr).toMatch(/nothing written/i);
  });

  it("a doc made by docto import matches the page by id when the text moved on", () => {
    writeFileSync(join(dir, "page.md"), "# Plan\n\n## Why\n\nBuyers lose seats at checkout every Friday.\n\nThe bank answers slowly on weekends.\n");
    expect(run(["import", "page.md", "--out", "d.md"]).status).toBe(0);
    writeFileSync(join(dir, "page.md"), "# Plan\n\n## Why\n\nBuyers lose seats at checkout every Friday.\n\nCompletely different words about refunds now.\n");
    const j = JSON.parse(run(["diff-import", "d.md", "page.md", "--json"]).stdout) as Out;
    expect(j.changed.map((c) => [c.id, c.by])).toEqual([["i-2", "id"]]);
    expect(j.changed[0]!.new).toBe("Completely different words about refunds now.");
  });

  it("control characters in the page are not echoed raw; a page of 80,000 line breaks finishes fast", () => {
    const page = setup();
    writeFileSync(join(dir, "page.md"), page.replace("Extend the hold to 15 minutes.", "Extend the hold to 12 minutes \u001b[31mred‮."));
    const plain = run(["diff-import", "d.md", "page.md"]);
    expect(plain.stdout).not.toMatch(/[\u001b‮]/);
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t"]) {
      writeFileSync(join(dir, "big.md"), `# T\n\n${ch.repeat(80_000)}x\n`);
      const t = Date.now();
      const r = run(["diff-import", "d.md", "big.md", "--json"]);
      // Compared, or refused by the importer's own line limit: either way at once, and the doc untouched.
      if (r.status !== 0) expect(r.stderr).toMatch(/the limit is/);
      expect(Date.now() - t).toBeLessThan(4000);
    }
  });

  it("refuses a missing page, a doc with errors and a stray flag, and help lists it", () => {
    setup();
    expect(run(["diff-import", "d.md", "nope.md"]).status).toBe(1);
    expect(run(["diff-import", "d.md"]).status).toBe(1);
    expect(run(["diff-import", "d.md", "page.md", "--write"]).status).toBe(1);
    writeFileSync(join(dir, "bad.md"), "---\ntitle: T\n---\n\n:::claim{id=x}\nno section\n:::\n");
    expect(run(["diff-import", "bad.md", "page.md"]).status).toBe(1);
    const h = run(["diff-import", "--help"]);
    expect(h.stdout + h.stderr).toContain("diff-import <file.md> <page.md> [--json]");
  });

  it("MCP diff_import: the same result as the CLI's --json, plus the base hash; writes nothing; no absolute path in a refusal", async () => {
    const page = setup();
    writeFileSync(join(dir, "page.md"), page.replace("Extend the hold to 15 minutes.", "Extend the hold to 12 minutes, then measure."));
    const before = readFileSync(join(dir, "d.md"));
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-11", allowApprove: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = (await client.callTool({ name: "diff_import", arguments: { path: "d.md", page: "page.md" } })) as { isError?: boolean; content: { text: string }[] };
    expect(r.isError, r.content[0]?.text).toBeFalsy();
    const j = JSON.parse(r.content[0]!.text) as Out & { base: string; path: string };
    const cliJson = JSON.parse(run(["diff-import", "d.md", "page.md", "--json"]).stdout) as Out;
    expect({ changed: j.changed, added: j.added, missing: j.missing, unchanged: j.unchanged }).toEqual(cliJson);
    expect(j.base).toMatch(/^[0-9a-f]{16,}$/);
    expect(readFileSync(join(dir, "d.md")).equals(before)).toBe(true);
    writeFileSync(join(dir, "bad.md"), "---\ntitle: T\n---\n\n:::claim{id=x}\nno section\n:::\n");
    const bad = (await client.callTool({ name: "diff_import", arguments: { path: "bad.md", page: "page.md" } })) as { isError?: boolean; content: { text: string }[] };
    expect(bad.isError).toBe(true);
    expect(bad.content[0]!.text).not.toMatch(/\/(private|var|Users|tmp)\//);
    const gone = (await client.callTool({ name: "diff_import", arguments: { path: "d.md", page: "../x.md" } })) as { isError?: boolean };
    expect(gone.isError).toBe(true);
    await client.close();
  });
});
