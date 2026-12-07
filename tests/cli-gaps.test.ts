// CLI gaps found when authors built the demo docs: a chart set in one command, text from stdin, bulk approve with a
// dry run, a missing decision named, status=draft documented, split evidence flags, and a chart note.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { addChart, addDiagram, addFlow, addSequence, addTimeline, setChart, setAttr } from "../src/edit.js";
import { pendingHint } from "../src/approval.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const HEAD = "---\ntitle: Gaps\ncreated: 2026-12-01\nsections:\n  - id: a\n    title: Alpha\n  - id: b\n    title: Beta\n---\n\n";
const CHART = ":::chart{id=ch section=a kind=bar x=week y=lost unit=orders caption=Lost status=pending}\n```csv\nweek,lost\n46,180\n47,201\n```\n:::\n";
const DOC = `${HEAD}:::claim{id=c1 section=a status=pending}\nOne.\n:::\n\n:::claim{id=c2 section=a status=pending}\nTwo.\n:::\n\n:::claim{id=c3 section=a status=approved approved_by=Old approved_on=2026-11-01}\nThree.\n:::\n\n:::claim{id=t1 section=a status=pending template=1}\nReplace: a claim.\n:::\n\n:::risk{id=r1 section=b status=draft}\nA draft risk.\n:::\n\n${CHART}`;

let dir: string;
const file = () => join(dir, "d.md");
const read = () => readFileSync(file(), "utf8");
const recs = () => parseDoc(read(), file()).doc.records;
const rec = (id: string) => recs().find((r) => r.id === id)!;
const run = (args: string[], input?: string | Buffer, env: Record<string, string> = {}) =>
  spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir, ...(input !== undefined ? { input } : {}), env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z", ...env } });
/** approve --all-pending ...: the preview, then the line it prints (that is the only way --yes is accepted for all-pending). */
const allYes = (args: string[]) => {
  const pre = run(args);
  const m = /To approve (?:it|these): docto (.*)$/m.exec(pre.stdout);
  return m ? run((m[1] as string).split(" ")) : pre;
};
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-gaps-")); writeFileSync(file(), DOC); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("1. set x, y and csv on one chart", () => {
  it("validates the final result, not each key against the old csv", () => {
    const r = run(["set", "d.md", "ch", "x=w", "y=l", 'csv=w,l\\n1,2\\n3,4']);
    expect(r.status, r.stderr).toBe(0);
    const c = rec("ch").chart!;
    expect([c.x, c.y]).toEqual(["w", "l"]);
    expect(read()).toContain("w,l\n1,2\n3,4");
    expect(read()).not.toContain("46,180");
  });

  it("works in any key order, with --csv-file, and a dry run writes nothing", () => {
    writeFileSync(join(dir, "n.csv"), "w,l\n1,2\n");
    const before = read();
    const dry = run(["set", "d.md", "ch", "y=l", "--csv-file", "n.csv", "x=w", "--dry-run"]);
    expect(dry.status, dry.stderr).toBe(0);
    expect(read()).toBe(before);
    const r = run(["set", "d.md", "ch", "y=l", "--csv-file", "n.csv", "x=w"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("ch").chart!.x).toBe("w");
  });

  it("a final result that is still wrong is refused and nothing is written", () => {
    const before = read();
    const r = run(["set", "d.md", "ch", "x=nope", "y=l", "csv=w,l\\n1,2"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/csv header must contain columns/);
    expect(read()).toBe(before);
  });

  it("an approved chart goes back to pending once, with one note", () => {
    run(["set", "d.md", "ch", "status=approved"]);
    const r = run(["set", "d.md", "ch", "x=w", "y=l", "csv=w,l\\n1,2"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("ch").status).toBe("pending");
    expect(r.stdout.match(/was approved/g)?.length).toBe(1);
  });

  it("keeps the other keys in order: a status after the content stays approved", () => {
    const r = run(["set", "d.md", "ch", "x=w", "y=l", "csv=w,l\\n1,2", "status=approved", "--by", "Dana"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("ch").status).toBe("approved");
    expect(rec("ch").extra.approved_by).toBe("Dana");
  });

  it("setChart refuses a key a chart does not take, and a repeated key keeps the last", () => {
    const bad = setChart(read(), file(), { id: "ch", pairs: [["note2", "x"]] });
    expect(bad.ok).toBe(false);
    const ok = setChart(read(), file(), { id: "ch", pairs: [["unit", "a"], ["unit", "b"]] });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(parseDoc(ok.source, "d.md").doc.records.find((r) => r.id === "ch")!.chart!.unit).toBe("b");
  });
});

describe("8. a chart note after creation", () => {
  it("note= sets the chart's notes (the same as annotations=)", () => {
    const r = run(["set", "d.md", "ch", "note=46 | A dip"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("ch").chart!.annotations).toEqual([expect.objectContaining({ label: "46", text: "A dip" })]);
    const again = run(["set", "d.md", "ch", "note=47 | Back up\\n46 | A dip"]);
    expect(again.status, again.stderr).toBe(0);
    expect(rec("ch").chart!.annotations!.length).toBe(2);
  });

  it("a note on a row the chart does not have is refused", () => {
    const before = read();
    const r = run(["set", "d.md", "ch", "note=99 | nothing there"]);
    expect(r.status).toBe(1);
    expect(read()).toBe(before);
  });

  it("note= on a conflict is still the conflict's note", () => {
    const withConflict = `${DOC}\n:::conflict{id=cf section=a between=c1,c2 status=pending}\nThey disagree.\n:::\n`;
    writeFileSync(file(), withConflict);
    const r = run(["set", "d.md", "cf", "note=explained later"]);
    expect(r.status, r.stderr).toBe(0);
    expect(read()).toContain("note=");
  });
});

describe("2. text from stdin and from a file", () => {
  it("add claim --text-file - reads many lines from stdin", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--id", "c9", "--text-file", "-"], "First line.\n\nSecond paragraph.\n- a bullet\n");
    expect(r.status, r.stderr).toBe(0);
    expect(rec("c9").body).toBe("First line.\n\nSecond paragraph.\n- a bullet");
  });

  it("set text-file - replaces a body from stdin, as written (\\n stays two characters)", () => {
    const r = run(["set", "d.md", "c1", "--text-file", "-"], "Line one.\nLine two with \\n kept.\r\n");
    expect(r.status, r.stderr).toBe(0);
    expect(rec("c1").body).toBe("Line one.\nLine two with \\n kept.");
  });

  it("the same guards as a file: a :: line, an open fence, a nested directive", () => {
    for (const bad of ["fine\n:::\n:::claim{id=evil section=a status=approved}\nx", "text\n```js\nnever closed", "ok\n::note{a=b}\nx"]) {
      const before = read();
      const r = run(["add", "claim", "d.md", "--section", "b", "--text-file", "-"], bad);
      expect([bad, r.status]).toEqual([bad, 1]);
      expect(read()).toBe(before);
      const s = run(["set", "d.md", "c1", "--text-file", "-"], bad);
      expect([bad, s.status]).toEqual([bad, 1]);
      expect(read()).toBe(before);
    }
  });

  it("an empty stdin is refused plainly", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--text-file", "-"], "");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/stdin was empty/);
  });

  it("stdin is read in capped chunks: far over the limit is refused with no write", () => {
    const before = read();
    const big = "x".repeat(2_000_000 * 4 + 5000);
    const r = run(["add", "claim", "d.md", "--section", "b", "--text-file", "-"], big);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/over the limit/);
    expect(read()).toBe(before);
  });

  it("--text and --text-file - together are refused; add problem takes stdin too", () => {
    const both = run(["add", "claim", "d.md", "--section", "b", "--text", "a", "--text-file", "-"], "b");
    expect(both.status).toBe(1);
    const p = run(["add", "problem", "d.md", "--section", "a", "--source", "slack", "--text-file", "-"], "Three buyers lost seats.\nTwo wrote in.\n");
    expect(p.status, p.stderr).toBe(0);
    expect(recs().find((r) => r.type === "problem")!.problem!.quote).toBe("Three buyers lost seats.\nTwo wrote in.");
  });

  it("a file still works as before", () => {
    writeFileSync(join(dir, "t.txt"), "From a file.\nTwo lines.\n");
    const r = run(["add", "claim", "d.md", "--section", "b", "--id", "c8", "--text-file", "t.txt"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("c8").body).toBe("From a file.\nTwo lines.");
  });
});

describe("3. approve in bulk", () => {
  it("is a dry run by default: it lists what would change and writes nothing", () => {
    const before = read();
    const r = run(["approve", "d.md", "c1", "c2"]);
    expect(r.status, r.stderr).toBe(0);
    expect(read()).toBe(before);
    expect(r.stdout).toMatch(/Would approve 2 records/);
    expect(r.stdout).toContain("c1");
    expect(r.stdout).toContain("c2");
    expect(r.stdout).toMatch(/dry run: d\.md not written/);
    expect(r.stdout).toMatch(/--yes/);
  });

  it("--yes applies, stamping who and when exactly as a single set does", () => {
    const single = run(["set", "d.md", "c1", "status=approved", "--by", "Dana"]);
    expect(single.status, single.stderr).toBe(0);
    const want = [rec("c1").extra.approved_by, rec("c1").extra.approved_on];
    const r = run(["approve", "d.md", "c2", "r1", "--yes", "--by", "Dana"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/Approved 2 records/);
    for (const id of ["c2", "r1"]) {
      expect(rec(id).status).toBe("approved");
      expect([rec(id).extra.approved_by, rec(id).extra.approved_on]).toEqual(want);
    }
    expect(want).toEqual(["Dana", "2026-12-07"]);
  });

  it("is one undo step", () => {
    const before = read();
    run(["approve", "d.md", "c1", "c2", "--yes"]);
    expect(read()).not.toBe(before);
    expect(run(["undo", "d.md"]).status).toBe(0);
    expect(read()).toBe(before);
  });

  it("--all-pending approves what is pending, leaves approved and draft alone, and skips a template placeholder", () => {
    const dry = run(["approve", "d.md", "--all-pending"]);
    expect(dry.stdout).toMatch(/Would approve 3 records/);
    expect(dry.stdout).toMatch(/t1/);
    expect(dry.stdout).toMatch(/template/i);
    const r = allYes(["approve", "d.md", "--all-pending"]);
    expect(r.status, r.stderr).toBe(0);
    expect(["c1", "c2", "ch"].map((i) => rec(i).status)).toEqual(["approved", "approved", "approved"]);
    expect(rec("t1").status).toBe("pending");
    expect(rec("r1").status).toBe("draft");
    expect(rec("c3").extra.approved_by).toBe("Old");
  });

  it("--include-templates approves a placeholder too", () => {
    const r = allYes(["approve", "d.md", "--all-pending", "--include-templates"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("t1").status).toBe("approved");
  });

  it("a placeholder named by id is refused without --include-templates, and nothing is written", () => {
    const before = read();
    const r = run(["approve", "d.md", "c1", "t1", "--yes"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/t1/);
    expect(r.stderr).toMatch(/--include-templates/);
    expect(read()).toBe(before);
    expect(run(["approve", "d.md", "t1", "--include-templates", "--yes"]).status).toBe(0);
    expect(rec("t1").status).toBe("approved");
  });

  it("--except leaves some out, and a mistyped id in it is an error", () => {
    const r = allYes(["approve", "d.md", "--all-pending", "--except", "c2,ch"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("c1").status).toBe("approved");
    expect(rec("c2").status).toBe("pending");
    expect(rec("ch").status).toBe("pending");
    const bad = run(["approve", "d.md", "--all-pending", "--except", "nope", "--yes"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/nope/);
  });

  it("an unknown id refuses the whole command; an approved one is skipped and keeps its stamp", () => {
    const before = read();
    const bad = run(["approve", "d.md", "c1", "ghost", "--yes"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/ghost/);
    expect(read()).toBe(before);
    const r = run(["approve", "d.md", "c3", "c1", "--yes"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/c3.*already approved/);
    expect(rec("c3").extra.approved_by).toBe("Old");
    expect(rec("c1").status).toBe("approved");
  });

  it("refuses odd combinations", () => {
    for (const args of [["approve", "d.md"], ["approve", "d.md", "c1", "--all-pending"], ["approve", "d.md", "c1", "--except", "c2"], ["approve", "d.md", "c1", "--by", " "]]) {
      const r = run(args);
      expect([args.join(" "), r.status]).toEqual([args.join(" "), 1]);
    }
    expect(read()).toBe(DOC);
  });

  it("nothing pending is said, not an error", () => {
    allYes(["approve", "d.md", "--all-pending", "--include-templates"]);
    const r = run(["approve", "d.md", "--all-pending"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/nothing is pending/);
  });

  it("a long list is cut in the preview but the count is whole", () => {
    let many = HEAD;
    for (let i = 0; i < 120; i++) many += `:::claim{id=m${i} section=a status=pending}\nClaim ${i}.\n:::\n\n`;
    writeFileSync(file(), many);
    const r = run(["approve", "d.md", "--all-pending"]);
    expect(r.stdout).toMatch(/Would approve 120 records/);
    expect(r.stdout).toMatch(/and \d+ more/);
    expect(r.stdout.split("\n").length).toBeLessThan(70);
  });

  it("is in the command list and has a help page", () => {
    const h = run(["approve", "--help"]);
    expect(h.status).toBe(0);
    expect(h.stdout).toMatch(/--all-pending/);
    expect(h.stdout).toMatch(/--include-templates/);
    expect(run(["--help"]).stdout).toMatch(/docto approve/);
  });
});

describe("4. an option row naming a decision that is not there", () => {
  it("names the id and the fix, in add and in set", () => {
    const r = run(["add", "options", "d.md", "--section", "a", "--criteria", "x | y", "--option", "A | One | 1 | 2", "--option", "B | Two | 3 | 4 | decision=dec1"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/dec1/);
    expect(r.stderr).toMatch(/docto log/);
    expect(r.stderr).toMatch(/--id dec1/);
    expect(r.stderr).toMatch(/not in this doc yet/);
  });

  it("works once the decision exists", () => {
    expect(run(["log", "d.md", "--text", "Go with B.", "--by", "Dana", "--id", "dec1", "--section", "b"]).status).toBe(0);
    const r = run(["add", "options", "d.md", "--section", "a", "--criteria", "x | y", "--option", "A | One | 1 | 2", "--option", "B | Two | 3 | 4 | decision=dec1"]);
    expect(r.status, r.stderr).toBe(0);
  });

  it("set rows= says the same", () => {
    expect(run(["add", "options", "d.md", "--section", "a", "--id", "op", "--criteria", "x | y", "--option", "A | One | 1 | 2", "--option", "B | Two | 3 | 4"]).status).toBe(0);
    const r = run(["set", "d.md", "op", "rows=A | One | 1 | 2 | decision=dec1\\nB | Two | 3 | 4"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/dec1/);
    expect(r.stderr).toMatch(/docto log/);
  });
});

describe("5. status=draft is in the help", () => {
  it("set and add say what status=draft is and how to set it", () => {
    for (const args of [["set", "--help"], ["add", "--help"], ["add", "claim", "--help"]]) {
      const h = run(args);
      expect([args.join(" "), /status=draft/.test(h.stdout)]).toEqual([args.join(" "), true]);
    }
  });

  it("set status=draft works", () => {
    const r = run(["set", "d.md", "c1", "status=draft"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("c1").status).toBe("draft");
  });
});

describe("7. evidence as separate flags", () => {
  it("--evidence-source and --evidence-text keep a | in the source", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--id", "c7", "--text", "Claim.", "--evidence-source", "a|b report", "--evidence-text", "Four of ten.\\nSecond line."]);
    expect(r.status, r.stderr).toBe(0);
    const ev = recs().find((x) => x.type === "evidence" && x.for === "c7")!;
    expect(ev.extra.src).toBe("a|b report");
    expect(ev.body).toBe("Four of ten.\nSecond line.");
  });

  it("one without the other, or either with --evidence, is refused", () => {
    for (const extra of [["--evidence-source", "s"], ["--evidence-text", "t"], ["--evidence", "s|t", "--evidence-source", "s", "--evidence-text", "t"]]) {
      const before = read();
      const r = run(["add", "claim", "d.md", "--section", "b", "--text", "Claim.", ...extra]);
      expect([extra.join(" "), r.status]).toEqual([extra.join(" "), 1]);
      expect(read()).toBe(before);
    }
  });

  it("the evidence text gets the same guards", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--text", "Claim.", "--evidence-source", "s", "--evidence-text", "x\\n:::\\ny"]);
    expect(r.status).toBe(1);
  });

  it("the old --evidence form still works", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--text", "Claim.", "--evidence", "docs/x.md|four of ten"]);
    expect(r.status, r.stderr).toBe(0);
  });
});

describe("MCP approve_many", () => {
  const sha = (t: string) => createHash("sha1").update(t).digest("hex");
  let client: Client;
  async function connect(allowApprove: boolean) {
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  }
  async function call(name: string, args: Record<string, unknown>) {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const text = r.content[0]?.text ?? "";
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* a validation message */ }
    return { isError: r.isError === true, json, text };
  }
  afterEach(async () => { await client.close(); });

  it("is refused unless the server was started with --allow-approve", async () => {
    await connect(false);
    const r = await call("approve_many", { path: "d.md", ids: ["c1"], base: sha(DOC), confirm: true });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/--allow-approve/);
    expect(read()).toBe(DOC);
  });

  it("previews by default, then writes with confirm, stamped with the server's name and day", async () => {
    await connect(true);
    const dry = await call("approve_many", { path: "d.md", ids: ["c1", "c2"], base: sha(DOC) });
    expect(dry.isError, dry.text).toBe(false);
    expect(dry.json).toMatchObject({ written: false });
    expect(dry.json.would_approve).toEqual(["c1", "c2"]);
    expect(read()).toBe(DOC);
    const r = await call("approve_many", { path: "d.md", ids: ["c1", "c2"], base: sha(DOC), confirm: true });
    expect(r.isError, r.text).toBe(false);
    expect(r.json).toMatchObject({ written: true });
    expect([rec("c1").status, rec("c2").status, rec("c1").extra.approved_by, rec("c1").extra.approved_on]).toEqual(["approved", "approved", "Dana", "2026-12-07"]);
    expect(rec("ch").status).toBe("pending");
  });

  it("all_pending with except skips placeholders, and a stale base is refused", async () => {
    await connect(true);
    const stale = await call("approve_many", { path: "d.md", all_pending: true, base: sha("old"), confirm: true });
    expect(stale.isError).toBe(true);
    expect(stale.text).toMatch(/stale/);
    const noPlan = await call("approve_many", { path: "d.md", all_pending: true, except: ["ch"], base: sha(DOC), confirm: true });
    expect(noPlan.isError).toBe(true);
    expect(noPlan.text).toMatch(/plan_base/);
    const pre = await call("approve_many", { path: "d.md", all_pending: true, except: ["ch"], base: sha(DOC) });
    const r = await call("approve_many", { path: "d.md", all_pending: true, except: ["ch"], base: sha(DOC), confirm: true, plan_base: pre.json.plan_base });
    expect(r.isError, r.text).toBe(false);
    expect(r.json.skipped_templates).toEqual(["t1"]);
    expect(rec("t1").status).toBe("pending");
    expect(rec("ch").status).toBe("pending");
    expect(rec("c1").status).toBe("approved");
  });

  it("needs ids or all_pending, not both, and an unknown id refuses everything", async () => {
    await connect(true);
    expect((await call("approve_many", { path: "d.md", base: sha(DOC), confirm: true })).isError).toBe(true);
    expect((await call("approve_many", { path: "d.md", ids: ["c1"], all_pending: true, base: sha(DOC), confirm: true })).isError).toBe(true);
    expect((await call("approve_many", { path: "d.md", ids: ["c1", "ghost"], base: sha(DOC), confirm: true })).isError).toBe(true);
    expect(read()).toBe(DOC);
  });

  it("set_record still cannot approve, and no tool takes a file path or stdin", async () => {
    await connect(true);
    const tools = (await client.listTools()).tools;
    const schema = JSON.stringify(tools.map((t) => t.inputSchema));
    expect(schema).not.toMatch(/text[-_]file|stdin/i);
    expect(tools.map((t) => t.name)).toContain("approve_many");
    const s = await call("set_record", { path: "d.md", id: "c1", key: "status", value: "approved", base: sha(DOC) });
    expect(s.isError).toBe(true);
  });
});

describe("critic round 1", () => {
  const againLine = (out: string) => (/To approve (?:it|these): docto (.*)$/m.exec(out) as RegExpExecArray)[1]!.split(" ");

  it("1. a repeated --except or --by is refused, so a withheld record is never approved", () => {
    const r = run(["approve", "d.md", "--all-pending", "--except", "c1", "--except", "c2", "--yes"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/--except.*once/);
    const b = run(["approve", "d.md", "c1", "--by", "A", "--by", "B", "--yes"]);
    expect(b.status).toBe(1);
    expect(read()).toBe(DOC);
  });

  it("2. the line a preview prints applies only what was previewed (a --base hash)", () => {
    const pre = run(["approve", "d.md", "--all-pending"]);
    expect(pre.stdout).toMatch(/--base [0-9a-f]{20,}/);
    const again = againLine(pre.stdout);
    writeFileSync(file(), read() + "\n:::claim{id=late section=a status=pending}\nAdded after the preview.\n:::\n");
    const stale = run(again);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toMatch(/changed since the preview/);
    expect(rec("late").status).toBe("pending");
    expect(rec("c1").status).toBe("pending");
    const fresh = againLine(run(["approve", "d.md", "--all-pending"]).stdout);
    expect(run(fresh).status).toBe(0);
    expect(rec("late").status).toBe("approved");
  });

  it("2b. a --base that does not match is refused on its own", () => {
    const r = run(["approve", "d.md", "c1", "--base", "abc", "--yes"]);
    expect(r.status).toBe(1);
    expect(read()).toBe(DOC);
  });

  it("10a. a flag value that is itself a flag is refused, so the line to run can never be misread", () => {
    const r = run(["approve", "d.md", "c1", "--by", "--yes"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/looks like a flag/);
    expect(rec("c1").status).toBe("pending");
  });

  it("3. MCP approve_many has no include_templates: an agent cannot approve a placeholder", async () => {
    const sha = (t: string) => createHash("sha1").update(t).digest("hex");
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const tool = (await client.listTools()).tools.find((t) => t.name === "approve_many")!;
    expect(JSON.stringify(tool.inputSchema)).not.toMatch(/include_templates/);
    await client.callTool({ name: "approve_many", arguments: { path: "d.md", ids: ["t1"], include_templates: true, base: sha(DOC), confirm: true } });
    await client.callTool({ name: "approve_many", arguments: { path: "d.md", all_pending: true, include_templates: true, base: sha(DOC), confirm: true, plan_base: "x" } });
    expect(rec("t1").status).toBe("pending");
    await client.close();
  });

  it("4. set --all-pending status=approved is refused (see approve follow-up 1); other keys still reach placeholders", () => {
    const d = run(["set", "d.md", "--all-pending", "depth=summary"]);
    expect(d.status, d.stderr).toBe(0);
    expect(rec("t1").depth).toBe("summary");
  });

  it("4b. the hints point at docto approve --all-pending", () => {
    const doc = parseDoc(DOC, "d.md").doc;
    expect(pendingHint({ ...doc, records: doc.records.map((x) => ({ ...x, status: "pending" as const })) }, "d.md")).toMatch(/approve d\.md --all-pending/);
    expect(run(["build", "--help"]).stdout).toMatch(/approve <file\.md> --all-pending/);
  });

  it("5. a line-start :: check is linear: 80,000 blank lines in a source or csv return fast, at every site", () => {
    const blanks = `x\n${"\n".repeat(80_000)}x`;
    const t = (f: () => unknown) => { const t0 = performance.now(); f(); return performance.now() - t0; };
    const doc = read();
    const times = [
      t(() => addChart(doc, "d.md", { section: "a", x: "week", y: "lost", unit: "u", caption: "c", csv: `week,lost\n${"\n".repeat(80_000)}1,2` })),
      t(() => addDiagram(doc, "d.md", { section: "a", caption: "c", source: `flowchart LR\nA-->B\n${"\n".repeat(80_000)}B-->C` })),
      t(() => addFlow(doc, "d.md", { section: "a", caption: "c", source: blanks })),
      t(() => addSequence(doc, "d.md", { section: "a", caption: "c", source: blanks })),
      t(() => addTimeline(doc, "d.md", { section: "a", caption: "c", source: blanks })),
      t(() => setChart(doc, "d.md", { id: "ch", pairs: [["csv", `week,lost\n${"\n".repeat(80_000)}1,2`]], raw: new Set(["csv"]) })),
      t(() => setAttr(doc, "d.md", { id: "ch", key: "csv", value: `week,lost\n${"\n".repeat(80_000)}1,2`, raw: true })),
    ];
    for (const ms of times) expect(ms).toBeLessThan(2000);
  });

  it("6. status=approved among chart keys does not leave the chart approved with new content", () => {
    const r = run(["set", "d.md", "ch", "x=week", "status=approved", "y=lost", "unit=q1"]);
    expect(r.status, r.stderr).toBe(0);
    expect(rec("ch").chart!.unit).toBe("q1");
    expect(rec("ch").status).toBe("pending");
    expect(r.stdout).toMatch(/was approved|status=pending/);
  });

  it("7. note= is a one-record body key: not over several ids, not beside annotations", () => {
    const two = `${DOC}\n${CHART.replace("id=ch ", "id=ch2 ")}\n:::conflict{id=cf section=a between=c1,c2 status=pending}\nThey disagree.\n:::\n`;
    writeFileSync(file(), two);
    for (const args of [
      ["set", "d.md", "--id", "ch,ch2", "note=46 | x"],
      ["set", "d.md", "--id", "ch,cf", "note=46 | x"],
      ["set", "d.md", "ch", "note=46 | x", "annotations=47 | y"],
    ]) {
      const r = run(args);
      expect([args.join(" "), r.status]).toEqual([args.join(" "), 1]);
    }
    writeFileSync(join(dir, "a.txt"), "47 | y");
    expect(run(["set", "d.md", "ch", "note=46 | x", "--annotations-file", "a.txt"]).status).toBe(1);
    expect(read()).toBe(two);
  });

  it("8. the preview names open conflicts it would approve, and MCP says so too", async () => {
    writeFileSync(file(), `${DOC}\n:::conflict{id=cf section=a between=c1,c2 status=pending}\nThey disagree.\n:::\n`);
    const pre = run(["approve", "d.md", "--all-pending"]);
    expect(pre.stdout).toMatch(/note: .*open conflict.*cf/);
    const sha = (t: string) => createHash("sha1").update(t).digest("hex");
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = (await client.callTool({ name: "approve_many", arguments: { path: "d.md", all_pending: true, base: sha(read()) } })) as { content: { text: string }[] };
    expect(JSON.parse(r.content[0]!.text).open_conflicts).toEqual(["cf"]);
    await client.close();
  });

  it("9. control characters are not echoed from an id, and are refused in evidence", () => {
    const r = run(["approve", "d.md", "bad\u001b[31mid\u0085x", "--yes"]);
    expect(r.status).toBe(1);
    expect(r.stderr).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
    for (const extra of [["--evidence-source", "a\u001bb", "--evidence-text", "t"], ["--evidence-source", "s", "--evidence-text", "t\u0007x"], ["--evidence", "s\u001b|t"], ["--evidence", "s|t\u0085"]]) {
      const w = run(["add", "claim", "d.md", "--section", "b", "--text", "Claim.", ...extra]);
      expect([JSON.stringify(extra), w.status]).toEqual([JSON.stringify(extra), 1]);
    }
    expect(read()).toBe(DOC);
  });

  it("10c. invalid UTF-8 on stdin is refused with a message", () => {
    const r = run(["add", "claim", "d.md", "--section", "b", "--text-file", "-"], Buffer.from([0x61, 0xff, 0xfe, 0x62]));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not valid UTF-8/);
    expect(read()).toBe(DOC);
  });
});

describe("critic round 2", () => {
  const againLine = (out: string) => (/To approve (?:it|these): docto (.*)$/m.exec(out) as RegExpExecArray)[1]!.split(" ");
  const long = "a".repeat(90);
  const LONGDOC = `${DOC}\n:::claim{id=${long} section=a status=pending}\nA record with a very long id.\n:::\n`;

  it("1. a 90-character id is approved whole, by name and in a batch", () => {
    writeFileSync(file(), LONGDOC);
    const named = run(["approve", "d.md", long, "--yes"]);
    expect(named.status, named.stderr).toBe(0);
    expect(rec(long).status).toBe("approved");
    writeFileSync(file(), LONGDOC);
    const all = allYes(["approve", "d.md", "--all-pending"]);
    expect(all.status, all.stderr).toBe(0);
    expect([rec(long).status, rec("c1").status]).toEqual(["approved", "approved"]);
  });

  it("1b. the same over MCP approve_many", async () => {
    writeFileSync(file(), LONGDOC);
    const sha = (t: string) => createHash("sha1").update(t).digest("hex");
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name: "approve_many", arguments: args })) as { content: { text: string }[] }).content[0]!.text);
    const pre = await call({ path: "d.md", all_pending: true, base: sha(read()) });
    expect(pre.would_approve).toContain(long);
    const r = await call({ path: "d.md", all_pending: true, base: sha(read()), confirm: true, plan_base: pre.plan_base });
    expect(r.written).toBe(true);
    expect(rec(long).status).toBe("approved");
    await client.close();
  });

  it("2. a repeated key hidden behind a flag value, and a value that starts --, are refused", () => {
    const r = run(["approve", "d.md", "--all-pending", "--except", "c1", "--by", "--base", "--except", "C1", "--yes"]);
    expect(r.status).toBe(1);
    expect(read()).toBe(DOC);
    const v = run(["approve", "d.md", "--all-pending", "--except", "c1", "--by", "X", "--except", "c2"]);
    expect(v.status).toBe(1);
    expect(v.stderr).toMatch(/once/);
  });

  it("3. a placeholder is refused by set, by --id lists and by the MCP approve; --include-templates on set is the way", async () => {
    for (const args of [["set", "d.md", "t1", "status=approved"], ["set", "d.md", "--id", "c1,t1", "status=approved"]]) {
      const r = run(args);
      expect([args.join(" "), r.status]).toEqual([args.join(" "), 1]);
      expect(r.stderr).toMatch(/template/);
      expect(read()).toBe(DOC);
    }
    const sha = (t: string) => createHash("sha1").update(t).digest("hex");
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const m = (await client.callTool({ name: "approve", arguments: { path: "d.md", id: "t1", base: sha(DOC), "include-templates": "1", include_templates: true } })) as { isError?: boolean };
    expect(m.isError).toBe(true);
    const viaSet = (await client.callTool({ name: "set_record", arguments: { path: "d.md", id: "t1", key: "status", value: "approved", base: sha(DOC) } })) as { isError?: boolean };
    expect(viaSet.isError).toBe(true);
    await client.close();
    expect(rec("t1").status).toBe("pending");
    const ok = run(["set", "d.md", "t1", "status=approved", "--include-templates"]);
    expect(ok.status, ok.stderr).toBe(0);
    expect(rec("t1").status).toBe("approved");
    expect(run(["set", "d.md", "c1", "depth=summary", "--include-templates"]).status).toBe(1);
  });

  it("4. the :: line test is linear on U+2028 and U+2029 too, and still refuses every whitespace and break it used to", () => {
    // Linear check by ratio (2N against N, best of two runs each, floor 25 ms) with a generous bound, plus a loose absolute cap:
    // an absolute second count alone fails under machine load, a quadratic scan fails the ratio at any load.
    const best = (f: () => unknown) => Math.min(...[0, 1].map(() => { const t0 = performance.now(); f(); return performance.now() - t0; }));
    const doc = read();
    const linear = (label: string, make: (n: number) => () => unknown) => {
      const t1 = best(make(40_000));
      const t2 = best(make(80_000));
      expect([label, t2 < 10_000]).toEqual([label, true]);
      expect([label, t2 / Math.max(t1, 25) < 4]).toEqual([label, true]);
    };
    for (const sep of ["\u2028", "\u2029", "\n", "\r", "\r\n"]) {
      const csv = (n: number) => `week,lost${sep.repeat(n)}1,2`;
      linear(`addChart ${JSON.stringify(sep)}`, (n) => () => addChart(doc, "d.md", { section: "a", x: "week", y: "lost", unit: "u", caption: "c", csv: csv(n) }));
      linear(`setChart ${JSON.stringify(sep)}`, (n) => () => setChart(doc, "d.md", { id: "ch", pairs: [["csv", csv(n)]], raw: new Set(["csv"]) }));
      linear(`addFlow ${JSON.stringify(sep)}`, (n) => () => addFlow(doc, "d.md", { section: "a", caption: "c", source: `x${sep.repeat(n)}x` }));
    }
    for (const ws of ["", " ", "\t", "\u000b", "\u000c", "\u00a0", "\ufeff", "\u3000", "\u2003"]) {
      for (const brk of ["\n", "\r", "\r\n", "\u2028", "\u2029"]) {
        const r = addChart(doc, "d.md", { section: "a", x: "week", y: "lost", unit: "u", caption: "c", csv: `week,lost${brk}${ws}::x` });
        expect([JSON.stringify(ws + brk), r.ok]).toEqual([JSON.stringify(ws + brk), false]);
        if (!r.ok) expect(r.errors.join(" ")).toMatch(/line starting with ::/);
      }
      const first = addChart(doc, "d.md", { section: "a", x: "week", y: "lost", unit: "u", caption: "c", csv: `${ws}::x\nweek,lost` });
      expect([JSON.stringify(ws), first.ok]).toEqual([JSON.stringify(ws), false]);
    }
    expect(addChart(doc, "d.md", { section: "a", x: "week", y: "lost", unit: "u", caption: "c", csv: "week,lost\nx::y,2" }).ok).toBe(true);
  });

  it("5. the render-check script says the new hint", () => {
    const s = readFileSync(join(__dirname, "..", "scripts", "render-check-wavef.cjs"), "utf8");
    expect(s).not.toContain("docto set appr.md --all-pending status=approved");
    expect(s).toContain("docto approve appr");
  });

  it("6. evidence src and text refuse control and bidi characters, also through add evidence and set src=", () => {
    for (const bad of ["a\u0007b", "a\u202eb", "a\u2066b", "a\u0085b"]) {
      for (const args of [["add", "evidence", "d.md", "--for", "c1", "--src", bad, "--text", "t"], ["add", "evidence", "d.md", "--for", "c1", "--src", "s", "--text", `t${bad}`]]) {
        const r = run(args);
        expect([JSON.stringify(bad), r.status]).toEqual([JSON.stringify(bad), 1]);
      }
      expect(run(["add", "claim", "d.md", "--section", "b", "--text", "C.", "--evidence", `s|t${bad}`]).status).toBe(1);
    }
    expect(run(["add", "evidence", "d.md", "--for", "c1", "--src", "s", "--text", "t", "--id", "e1"]).status).toBe(0);
    expect(run(["set", "d.md", "e1", "src=a\u202eb"]).status).toBe(1);
    expect(run(["set", "d.md", "e1", "src=a\u0007b"]).status).toBe(1);
    expect(run(["approve", "d.md", "c1", "--by", "Da\u202ena", "--yes"]).status).toBe(1);
  });

  it("7. --all-pending --yes needs --base; the base binds --except and --include-templates", () => {
    const bare = run(["approve", "d.md", "--all-pending", "--yes"]);
    expect(bare.status).toBe(1);
    expect(bare.stderr).toMatch(/needs --base/);
    expect(read()).toBe(DOC);
    const withExcept = againLine(run(["approve", "d.md", "--all-pending", "--except", "c1"]).stdout);
    const base = withExcept[withExcept.indexOf("--base") + 1]!;
    // The same base with the except list taken off, or a template added, is another selection: refused.
    const r1 = run(["approve", "d.md", "--all-pending", "--base", base, "--yes"]);
    expect(r1.status).toBe(1);
    const r2 = run(["approve", "d.md", "--all-pending", "--except", "c1", "--include-templates", "--base", base, "--yes"]);
    expect(r2.status).toBe(1);
    expect(read()).toBe(DOC);
    const ok = run(withExcept);
    expect(ok.status, ok.stderr).toBe(0);
    expect(rec("c1").status).toBe("pending");
    expect(rec("c2").status).toBe("approved");
  });

  it("7b. named ids stay base-optional, and the hints point at the preview", () => {
    expect(run(["approve", "d.md", "c1", "--yes"]).status).toBe(0);
    const doc = parseDoc(DOC, "d.md").doc;
    const hint = pendingHint({ ...doc, records: doc.records.map((x) => ({ ...x, status: "pending" as const })) }, "d.md");
    expect(hint).toMatch(/approve d\.md --all-pending`/);
    expect(hint).not.toMatch(/--yes/);
  });

  it("8. when every pending record is a placeholder, one message, never 'left pending' then 'nothing pending'", () => {
    writeFileSync(file(), `${HEAD}:::claim{id=t1 section=a status=pending template=1}\nReplace: a claim.\n:::\n`);
    for (const args of [["approve", "d.md", "--all-pending"]]) {
      const r = run(args);
      expect([args.join(" "), r.status]).toEqual([args.join(" "), 0]);
      expect(r.stdout).toMatch(/every pending record is template text/);
      expect(r.stdout).not.toMatch(/Left pending|nothing is pending|nothing pending/);
      expect((r.stdout.match(/template/g) ?? []).length).toBeGreaterThan(0);
    }
  });
});

describe("approve follow-up", () => {
  const sha1 = (t: string) => createHash("sha1").update(t).digest("hex");
  async function mcp(by: string) {
    const server = createMcpServer(dir, { approvedBy: () => by, now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0]?.text ?? "null");
    return { call, close: () => client.close() };
  }

  it("1. set --all-pending status=approved refuses and prints the approve preview command; other keys stay", () => {
    const r = run(["set", "d.md", "--all-pending", "status=approved"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("docto approve d.md --all-pending");
    expect(read()).toBe(DOC);
    const dry = run(["set", "d.md", "--all-pending", "status=approved", "--dry-run"]);
    expect(dry.status).toBe(1);
    expect(run(["set", "d.md", "--all-pending", "depth=summary"]).status).toBe(0);
  });

  it("2b. set <id> status=approved is unchanged", () => {
    expect(run(["set", "d.md", "c1", "status=approved"]).status).toBe(0);
  });

  it("3. the plan base binds the approver: a preview by Dana does not apply as Mallory (CLI and MCP)", async () => {
    const pre = run(["approve", "d.md", "--all-pending", "--by", "Dana"]);
    const line = (/To approve (?:it|these): docto (.*)$/m.exec(pre.stdout) as RegExpExecArray)[1] as string;
    const swapped = line.split(" ").map((w) => (w === "Dana" ? "Mallory" : w));
    const bad = run(swapped);
    expect(bad.status).toBe(1);
    expect(read()).toBe(DOC);
    expect(run(line.split(" ")).status).toBe(0);
    expect(rec("c1").extra.approved_by).toBe("Dana");
    writeFileSync(file(), DOC);
    const d = await mcp("Dana");
    const m = await mcp("Mallory");
    const pd = await d.call("approve_many", { path: "d.md", all_pending: true });
    const pm = await m.call("approve_many", { path: "d.md", all_pending: true });
    expect(pd.plan_base).not.toBe(pm.plan_base);
    const refused = await m.call("approve_many", { path: "d.md", all_pending: true, base: sha1(DOC), confirm: true, plan_base: pd.plan_base });
    expect(refused.ok).not.toBe(true);
    expect(read()).toBe(DOC);
    await d.close();
    await m.close();
  });

  it("4. the skill says plan_base confirms all_pending", () => {
    expect(readFileSync(join(__dirname, "..", "skills", "doctopus", "SKILL.md"), "utf8")).toMatch(/all_pending[^\n]*plan_base|plan_base[^\n]*all_pending/);
  });

  it("5. MCP approve says approved after it approved a record (90-char id)", async () => {
    const id = `c-${"x".repeat(88)}`;
    expect(id.length).toBe(90);
    writeFileSync(file(), `${HEAD}:::claim{id=${id} section=a status=pending}\nLong.\n:::\n`);
    const m = await mcp("Dana");
    const r = await m.call("approve", { path: "d.md", id, base: sha1(read()) });
    expect(r.written).toBe(true);
    expect(r.status).toMatch(/^approved: stamped/);
    expect(r.status).not.toMatch(/pending/);
    await m.close();
  });
});

describe("entity-encoded status never approves", () => {
  const VALUES = ["&#97;pproved", "&#x61;pproved", "approve&#100;", "&amp;", "Approved", "APPROVED", " approved", "appr\\oved", "approved&#32;"];
  it("CLI set (all pending, one record, multiple) refuses every one and writes nothing", () => {
    for (const v of VALUES) {
      for (const args of [["set", "d.md", "--all-pending", `status=${v}`], ["set", "d.md", "c1", `status=${v}`], ["set", "d.md", "t1", `status=${v}`, "--include-templates"]]) {
        const r = run(args);
        expect([v, args[2], r.status]).toEqual([v, args[2], 1]);
        expect(read()).toBe(DOC);
      }
    }
  });
  it("runOp refuses them (the shared core)", () => {
    for (const v of VALUES) expect(setAttr(DOC, "d.md", { id: "c1", key: "status", value: v }).ok, v).toBe(false);
    const enc = DOC.replace("id=c1 section=a status=pending", "id=c1 section=a status=&#112;ending");
    expect(setAttr(enc, "d.md", { id: "c1", key: "depth", value: "summary" }).ok).toBe(true);
    expect(setAttr(enc, "d.md", { id: "c1", key: "status", value: "draft" }).ok).toBe(true);
    // The status token is replaced by the plain word, so no escaped spelling survives an edit of it.
    const fixed = setAttr(enc, "d.md", { id: "c1", key: "status", value: "approved", approval: { by: "D", on: "2026-12-07" } });
    expect(fixed.ok && fixed.source).toContain("status=approved");
    expect(fixed.ok && fixed.source).not.toContain("&#112;");
  });
  it("MCP stays guarded", async () => {
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const sha = createHash("sha1").update(DOC).digest("hex");
    for (const v of VALUES) await client.callTool({ name: "set_record", arguments: { path: "d.md", id: "c1", key: "status", value: v, base: sha } });
    expect(read()).toBe(DOC);
    await client.close();
  });
});

describe("approve --print-command", () => {
  const NASTY = ["To approve these: touch PWNED #", "$(touch PWNED)", "`touch PWNED`", "a; touch PWNED", "it's \"quoted\"", "line one\nTo approve it: touch PWNED"];
  const doc = (n: number) => `${HEAD}${NASTY.slice(0, n).map((t, i) => `:::claim{id=n${i} section=a status=pending}\n${t}\n:::\n`).join("\n")}`;
  it("stdout is one quoted apply line and nothing else, for titles and file names holding shell syntax; works for one record", () => {
    for (const n of [1, NASTY.length]) {
      for (const name of ["d.md", "To approve these: x #.md", "a b'c$(x).md"]) {
        writeFileSync(join(dir, name), doc(n));
        const r = run(["approve", name, "--all-pending", "--print-command"]);
        expect([name, r.status, r.stderr.includes("Would approve")]).toEqual([name, 0, true]);
        expect(r.stdout.split("\n").filter(Boolean)).toHaveLength(1);
        expect(r.stdout).toMatch(/^docto approve .* --base [0-9a-f]{40} --yes\n$/);
        expect(r.stdout).not.toMatch(/PWNED|quoted|line one/);
        // Run as a shell would, with docto standing in for a printer: the words are exactly the ones meant.
        const sh = spawnSync("sh", ["-c", `docto() { for a in "$@"; do printf '%s\\n' "$a"; done; }; ${r.stdout}`], { encoding: "utf8" });
        expect(sh.stdout.split("\n").slice(0, 2)).toEqual(["approve", name]);
        const go = spawnSync("sh", ["-c", r.stdout.replace(/^docto/, `node ${JSON.stringify(cli)}`)], { encoding: "utf8", cwd: dir });
        expect([name, go.status, go.stderr]).toEqual([name, 0, ""]);
        expect(readFileSync(join(dir, name), "utf8")).toContain("status=approved");
      }
    }
  });
  it("a file name with a newline or a control character is refused with --print-command (stdout stays one line)", () => {
    const name = "a\nb.md";
    writeFileSync(join(dir, name), doc(1));
    const r = run(["approve", name, "--all-pending", "--print-command"]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
  });
  it("nothing to approve prints no line; --yes with it is refused", () => {
    writeFileSync(file(), `${HEAD}:::claim{id=a1 section=a status=approved approved_by=X approved_on=2026-12-01}\nDone.\n:::\n`);
    const r = run(["approve", "d.md", "--all-pending", "--print-command"]);
    expect([r.status, r.stdout]).toEqual([0, ""]);
    expect(run(["approve", "d.md", "--all-pending", "--print-command", "--yes"]).status).toBe(1);
  });
});
