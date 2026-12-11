// Lane r3-tickets (integrations rank 1, LEDGER R3-E): unfiled actions to tickets. `docto actions <doc> --unfiled
// [--json]`, lint action-no-ticket (advisory: never fails --strict), the MCP actions tool, and the skill step.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const HEAD = "---\ntitle: T\ncreated: 2026-11-01\nsections:\n  - id: a\n    title: A\n---\n\n";
const DOC = HEAD + [
  ':::action{id=x1 section=a owner="Sam" due=2026-12-20 status=pending}', "Ask support how often the bank timeout shows up.", ":::", "",
  ':::action{id=x2 section=a owner="Ana" status=pending refs="ticket:linear:ENG-7@https://linear.app/x/issue/ENG-7" ticket-status="In progress"}', "Pull last month's latency.", ":::", "",
  ':::action{id=x3 section=a owner="Ana" state=done status=pending}', "Already done, never filed.", ":::", "",
  ":::requirement{id=q1 section=a priority=must status=pending}", "A held seat stays held while the bank answers.", ":::", "",
  ":::requirement{id=q2 section=a priority=could state=dropped status=pending}", "Dropped, never filed.", ":::", "",
].join("\n");
let dir: string;
const run = (args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir, env: { ...process.env, DOCTO_NOW: "2026-12-11" } });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-actions-")); writeFileSync(join(dir, "d.md"), DOC); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Row = { id: string; type: string; state: string; owner?: string; due?: string; text: string; tickets: { provider: string; id: string; status?: string }[] };

describe("docto actions", () => {
  it("--unfiled lists open actions and requirements with no ticket; after set refs= the list is empty", () => {
    const r = run(["actions", "d.md", "--unfiled", "--json"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trimEnd().split("\n")).toHaveLength(1);
    const j = JSON.parse(r.stdout) as { rows: Row[] };
    expect(j.rows.map((x) => x.id)).toEqual(["x1", "q1"]);
    expect(j.rows[0]).toMatchObject({ type: "action", state: "open", owner: "Sam", due: "2026-12-20", text: "Ask support how often the bank timeout shows up.", tickets: [] });
    // Without --unfiled: every action and requirement, with its ticket and status.
    const all = JSON.parse(run(["actions", "d.md", "--json"]).stdout) as { rows: Row[] };
    expect(all.rows.map((x) => x.id)).toEqual(["x1", "x2", "x3", "q1", "q2"]);
    expect(all.rows[1]!.tickets).toEqual([{ provider: "linear", id: "ENG-7", href: "https://linear.app/x/issue/ENG-7", status: "In progress" }]);
    // Plain lines: one per row, first words.
    const plain = run(["actions", "d.md", "--unfiled"]);
    expect(plain.stdout.trimEnd().split("\n")).toHaveLength(2);
    expect(plain.stdout).toContain("x1");
    // File both, and nothing is left.
    for (const [id, key] of [["x1", "ENG-9"], ["q1", "ENG-10"]] as const) {
      const s = run(["set", "d.md", id, `refs=ticket:linear:${key}@https://linear.app/x/issue/${key}`, "ticket-status=Todo"]);
      expect(s.status, s.stderr).toBe(0);
    }
    expect((JSON.parse(run(["actions", "d.md", "--unfiled", "--json"]).stdout) as { rows: Row[] }).rows).toEqual([]);
  });

  it("lint action-no-ticket: warns on unfiled open work only, and check --strict does not fail on it", () => {
    const c = run(["check", "d.md", "--strict"]);
    expect(c.status, c.stdout + c.stderr).toBe(0);
    const ids = [...c.stdout.matchAll(/warning: (\w+): (?:action|requirement) is in no tracker/g)].map((m) => m[1]);
    expect(ids).toEqual(["x1", "q1"]);
    expect(c.stdout).toMatch(/\(2 advisory, --strict does not fail on them\)/);
    // A real warning next to it still fails --strict.
    writeFileSync(join(dir, "d.md"), DOC + ":::claim{id=c1 section=a status=pending}\nNo evidence.\n:::\n");
    expect(run(["check", "d.md", "--strict"]).status).toBe(1);
  });

  it("MCP actions: the same rows as the CLI's --json, unfiled and all, with the base hash", async () => {
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-11", allowApprove: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    for (const unfiled of [true, false]) {
      const r = (await client.callTool({ name: "actions", arguments: { path: "d.md", unfiled } })) as { isError?: boolean; content: { text: string }[] };
      expect(r.isError, r.content[0]?.text).toBeFalsy();
      const j = JSON.parse(r.content[0]!.text) as { path: string; base: string; unfiled: boolean; rows: Row[] };
      const cliJson = JSON.parse(run(["actions", "d.md", ...(unfiled ? ["--unfiled"] : []), "--json"]).stdout) as { unfiled: boolean; rows: Row[] };
      expect({ unfiled: j.unfiled, rows: j.rows }).toEqual(cliJson);
      expect(j.base).toMatch(/^[0-9a-f]{16,}$/);
    }
    await client.close();
  });

  it("skill step File tickets: list unfiled, file through the connector, write the ref back; Jira never replaces a description; no Done from the doc; no tokens", () => {
    const skill = readFileSync(join(__dirname, "..", "skills", "doctopus", "SKILL.md"), "utf8");
    const step = skill.split("\n").find((l) => l.startsWith("- **File tickets.**")) ?? "";
    expect(step).toContain("docto actions <doc.md> --unfiled --json");
    expect(step).toMatch(/`actions` with `unfiled` true/);
    expect(step).toContain("`ticket:<linear|jira|github-issue>:<KEY>@<issue url>`");
    expect(step).toContain("`ticket-status`");
    expect(step).toMatch(/#r=<id>/);
    expect(step).toMatch(/In Jira, create the issue or add a comment to an existing one: never replace or edit an issue's description/);
    expect(step).toMatch(/Never claim Done from the doc/);
    expect(step).toMatch(/Docto holds no tracker token/);
    expect(skill).toMatch(/`action-no-ticket` \(advisory, never fails `--strict`/);
  });
});
