// Round 1 integrations, item 4: `docto refs <doc> --list [--json]` lists every ref, ticket, figure still and cite with
// its kind, last-checked day and age, oldest first, and flags stale rows by exactly the rule check uses.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { refRows } from "../src/refs-list.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const HEAD = "---\ntitle: R\ncreated: 2026-11-01\nsections:\n  - id: a\n    title: A\n---\n\n";
const DOC = HEAD + [
  ':::claim{id=fresh section=a status=pending refs="ticket:jira:OPS-2@https://acme.atlassian.net/browse/OPS-2" refs-checked=2026-12-05}', "Fresh ticket.", ":::", "",
  ':::claim{id=old section=a status=pending refs="ticket:linear:ENG-1@https://linear.app/x/issue/ENG-1" ticket-status="In review" refs-checked=2026-11-10}', "Stale ticket.", ":::", "",
  ':::figure{id=f1 section=a src="assets/x.png" alt="A frame" url="https://www.figma.com/design/abc/X?node-id=1-2" captured=2026-11-01 status=pending}', ":::", "",
].join("\n");
const TODAY = "2026-12-07";
let dir: string;
const file = () => join(dir, "d.md");
const run = (args: string[], now = TODAY) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir, env: { ...process.env, DOCTO_NOW: now } });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-refs-")); writeFileSync(file(), DOC); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("docto refs --list", () => {
  it("lists three rows sorted by age and flags the two stale ones the way check does", () => {
    const r = run(["refs", "d.md", "--list", "--json"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trimEnd().split("\n")).toHaveLength(1);
    const j = JSON.parse(r.stdout) as { today: string; rows: { record: string; kind: string; checked?: string; days?: number; stale: boolean; rule?: string; name: string; status?: string }[] };
    expect(j.today).toBe(TODAY);
    expect(j.rows.map((x) => [x.record, x.kind, x.days, x.stale])).toEqual([["f1", "figure", 36, true], ["old", "ticket", 27, true], ["fresh", "ticket", 2, false]]);
    expect(j.rows[0]!.name).toBe("Figma frame");
    expect(j.rows[1]!).toMatchObject({ name: "Linear ENG-1", status: "In review", rule: "refs-stale", checked: "2026-11-10" });
    // The same records, the same rules, as check's lint.
    const lint = lintDoc(parseDoc(DOC, file()).doc, TODAY).filter((w) => w.rule === "refs-stale" || w.rule === "figure-stale");
    const lintIds = lint.map((w) => `${w.message.split(":")[0]} ${w.rule}`).sort();
    expect(j.rows.filter((x) => x.stale).map((x) => `${x.record} ${x.rule}`).sort()).toEqual(lintIds);
    const check = run(["check", "d.md"]);
    expect((check.stdout + check.stderr).match(/its links were last checked|the still was captured/g)).toHaveLength(2);
  });

  it("text rows: one per line, STALE first word on the stale ones, nothing written", () => {
    const before = readFileSync(file(), "utf8");
    const r = run(["refs", "d.md"]);
    expect(r.status, r.stderr).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^STALE \(figure-stale\)  checked 2026-11-01, 36 days ago  figure  f1  Figma frame  https:\/\/www\.figma\.com/);
    expect(lines[1]).toMatch(/^STALE \(refs-stale\)  .* ticket  old  Linear ENG-1 \(In review\)/);
    expect(lines[2]).toMatch(/^ok  checked 2026-12-05, 2 days ago  ticket  fresh/);
    expect(r.stderr).toBe("3 rows, 2 stale\n");
    expect(readFileSync(file(), "utf8")).toBe(before);
  });

  it("the doc's refs-stale-days moves the line for both, as it does for check", () => {
    const doc = parseDoc(DOC.replace("created: 2026-11-01\n", "created: 2026-11-01\nrefs-stale-days: 30\n"), file()).doc;
    const rows = refRows(doc, TODAY);
    expect(rows.filter((x) => x.stale).map((x) => x.record)).toEqual(["f1"]);
    expect(lintDoc(doc, TODAY).filter((w) => w.rule.endsWith("-stale")).map((w) => w.rule)).toEqual(["figure-stale"]);
  });

  it("cites are listed, never-checked rows go last, and a github issue or PR ref gets the ticket hint", () => {
    const md = `${DOC}\n:::evidence{id=e1 section=a for=old src="src/a.ts#L3-L9" status=pending}\nCode.\n:::\n\n:::claim{id=g1 section=a status=pending refs="github:o/r#9 github:o/r@abc1234"}\nG.\n:::\n`;
    const p = parseDoc(md, file());
    expect(p.errors).toEqual([]);
    const rows = refRows(p.doc, TODAY);
    expect(rows.slice(-3).map((x) => [x.record, x.kind, x.checked])).toEqual([["e1", "cite", undefined], ["g1", "github", undefined], ["g1", "github", undefined]]);
    expect(rows.find((x) => x.kind === "cite")!.name).toBe("src/a.ts, lines 3 to 9");
    const gh = rows.filter((x) => x.kind === "github");
    expect(gh[0]!.hint).toContain("ticket:github-issue");
    expect(gh[1]!.hint).toBeUndefined();
  });

  it("refuses a doc with errors and an unreadable DOCTO_NOW", () => {
    writeFileSync(file(), `${HEAD}stray text\n`);
    expect(run(["refs", "d.md"]).status).toBe(1);
    writeFileSync(file(), DOC);
    const r = run(["refs", "d.md"], "soon");
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
  });
});
