// The `options` record: 2 to 4 options on shared criteria, one marked chosen, rows that open their decision.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { OPS, addOptions, runOp } from "../src/edit.js";
import { renderLens } from "../src/render.js";
import { buildGraph } from "../src/graph.js";
import { recordTitle } from "../src/records.js";
import { SYSTEM } from "../src/instruct.js";
import { authorScript } from "../src/author-client.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: options\n    title: Options\n---\n\n";
const DECS = ":::decision{id=dec-b section=options state=proposed}\nRenew the hold.\n:::\n\n:::decision{id=dec-a section=options state=rejected date=2026-12-01 source=verbal}\nNo to twenty minutes.\n:::\n\n";
const ROWS = "criteria: effort | risk | undo\nA | Make every hold 20 minutes | 1 day | Low | Easy | decision=dec-a\nB | Renew the hold when approval starts | 4 days | Medium | Easy | decision=dec-b\nC | Capture after seats are confirmed | 3 weeks | High | Hard";
const block = (attrs: string, body: string) => `:::options{id=o1 section=options${attrs ? " " + attrs : ""}}\n${body}\n:::\n`;
const doc = (attrs: string, body = ROWS, pre = DECS) => parseDoc(HEAD + pre + block(attrs, body), "d.md");
// The options block opens on line 16 when DECS comes first, on line 8 without it.
const errs = (attrs: string, body: string) => doc(attrs, body, "").errors.map((e) => `${e.line}: ${e.message}`);

describe("options: parse", () => {
  it("reads the criteria, the rows, the chosen key and each row's decision", () => {
    const { doc: d, errors } = doc('chosen=B caption="Three ways to fix it"');
    expect(errors).toEqual([]);
    const o = d.records[2]!.options!;
    expect(o.criteria).toEqual(["effort", "risk", "undo"]);
    expect(o.chosen).toBe("B");
    expect(o.rows.map((r) => [r.key, r.title, r.values, r.decision])).toEqual([
      ["A", "Make every hold 20 minutes", ["1 day", "Low", "Easy"], "dec-a"],
      ["B", "Renew the hold when approval starts", ["4 days", "Medium", "Easy"], "dec-b"],
      ["C", "Capture after seats are confirmed", ["3 weeks", "High", "Hard"], undefined],
    ]);
    expect(d.records[2]!.caption).toBe("Three ways to fix it");
    expect(recordTitle(d.records[2]!)).toBe("Three ways to fix it");
    expect(d.records[2]!.extra).toEqual({});
    expect(recordTitle(doc("").doc.records[2]!)).toBe("Options A, B and C");
  });

  it("needs no date, source or chosen row", () => {
    expect(doc("").errors).toEqual([]);
    expect(lintDoc(doc("", ROWS, DECS.replace(" state=rejected date=2026-12-01 source=verbal", " state=proposed")).doc)).toEqual([]);
  });

  it("reports the line of each bad row", () => {
    expect(errs("", "A | One | x\nB | Two | y")).toEqual(["9: o1: the first line must be criteria: name | name | ..."]);
    expect(errs("", "criteria: effort\nA | Only one | 1 day")).toEqual(["8: o1: options needs 2 to 4 rows, found 1"]);
    expect(errs("", "criteria: effort\n" + ["A", "B", "C", "D", "E"].map((k) => `${k} | T | v`).join("\n"))).toEqual(["8: o1: options needs 2 to 4 rows, found 5"]);
    expect(errs("", "criteria: effort | risk\nA | One | 1 day\nB | Two | 2 days | Low")).toEqual(["10: o1: row A has 1 value, the criteria line names 2 (effort, risk)"]);
    expect(errs("", "criteria: effort\nA | One | 1 day\nA | Two | 2 days")).toEqual(['11: o1: row key "A" is used twice']);
    expect(errs("", "criteria: effort\nA! | One | 1 day\nB | Two | 2 days")).toEqual(['10: o1: row key "A!" must be 1 to 8 letters or digits']);
    expect(errs("", "criteria: effort\nA |  | 1 day\nB | Two | 2 days")).toEqual(["10: o1: row A has no title"]);
    expect(errs("", "criteria: effort | effort\nA | One | 1 | 2\nB | Two | 1 | 2")).toEqual(['9: o1: criteria "effort" is named twice']);
    expect(errs("", "criteria:\nA | One\nB | Two")).toEqual(["9: o1: the criteria line names nothing"]);
    expect(errs("", `criteria: effort\nA | ${"t".repeat(121)} | 1\nB | Two | 2`)).toEqual(["10: o1: row A: a cell is over 120 characters"]);
    expect(errs("", `criteria: ${["a", "b", "c", "d", "e", "f", "g"].join(" | ")}\nA | One${" | v".repeat(7)}\nB | Two${" | v".repeat(7)}`)).toEqual(["9: o1: 7 criteria, the limit is 6"]);
  });

  it("chosen must name a row, and a row's decision must be a decision in the doc", () => {
    expect(errs("chosen=Z", "criteria: effort\nA | One | 1\nB | Two | 2")).toEqual(['8: o1: chosen="Z" is not a row key (A, B)']);
    expect(errs("", "criteria: effort\nA | One | 1 | decision=nope\nB | Two | 2")).toEqual(['10: o1: row A: decision "nope" is not a record in this doc']);
    const notDec = parseDoc(HEAD + ':::claim{id=c1 section=options refs="github:a/b#1"}\nA claim.\n:::\n\n' + block("", "criteria: effort\nA | One | 1 | decision=c1\nB | Two | 2"), "d.md");
    expect(notDec.errors.map((e) => `${e.line}: ${e.message}`)).toEqual(['14: o1: row A: decision "c1" is a claim, it must be a decision']);
  });
});

describe("check --strict and proposed decisions", () => {
  it("a proposed decision needs no date or source; a made one still does", () => {
    const d = parseDoc(HEAD + ":::decision{id=d1 section=options state=proposed}\nMaybe.\n:::\n\n:::decision{id=d2 section=options}\nDone.\n:::\n", "d.md").doc;
    expect(lintDoc(d).map((w) => [w.rule, w.message.split(":")[0]])).toEqual([["decision-no-date", "d2"], ["decision-no-source", "d2"]]);
  });
});

describe("options: graph", () => {
  it("a row's decision is a link edge", () => {
    const g = buildGraph(doc("chosen=B").doc);
    expect(g.edges.filter((e) => e.from === "o1")).toEqual([{ from: "o1", to: "dec-b", kind: "link" }, { from: "o1", to: "dec-a", kind: "link" }]);
  });
});

describe("options: add", () => {
  const base = HEAD + DECS;
  const add = (o: Partial<Parameters<typeof addOptions>[2]> = {}) => addOptions(base, "d.md", { section: "options", criteria: "effort | risk", rows: "A | One | 1 day | Low\nB | Two | 4 days | Medium | decision=dec-b", ...o });

  it("writes a pending options record that reads back exactly", () => {
    const r = add({ chosen: "B", caption: "Two ways" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    const rec = parseDoc(r.source, "d.md").doc.records[2]!;
    expect([rec.id, rec.type, rec.status, rec.depth, rec.caption]).toEqual(["options-options-1", "options", "pending", "detail", "Two ways"]);
    expect(rec.options!.chosen).toBe("B");
    expect(rec.options!.rows.map((x) => [x.key, x.title, x.values.join(","), x.decision ?? ""])).toEqual([["A", "One", "1 day,Low", ""], ["B", "Two", "4 days,Medium", "dec-b"]]);
    expect(r.source).toContain("criteria: effort | risk\nA | One | 1 day | Low\nB | Two | 4 days | Medium | decision=dec-b\n:::");
  });

  it("is an op", () => {
    expect(OPS).toContain("add-options");
    expect(runOp(base, "d.md", "add-options", { section: "options", criteria: "effort", rows: "A | One | 1\\nB | Two | 2" }).ok).toBe(true);
    expect(runOp(base, "d.md", "add-options", { section: "options", criteria: "effort" })).toEqual({ ok: false, errors: ["add-options needs rows"] });
  });

  it("refuses hostile or wrong input and writes nothing", () => {
    const bad: [Partial<Parameters<typeof addOptions>[2]>, RegExp][] = [
      [{ rows: "A | One | 1 | Low" }, /2 to 4 rows/],
      [{ rows: "A | One | 1 | Low\nB | Two | 2" }, /row B has 1 value/],
      [{ rows: "A | One | 1 | Low\n:::\n:::claim{id=x section=options}\nInjected\n:::" }, /row key|2 to 4 rows/],
      [{ rows: "A | One | 1 | Low\n``` | Two | 2 | x" }, /row key/],
      [{ rows: "A | One | 1 | Low\nB | Two | 2 | Low | decision=nope" }, /not in this doc yet/],
      [{ chosen: "Z" }, /not a row key/],
      [{ criteria: "effort | risk\nextra: line" }, /newline|criteria/],
      [{ caption: 'x" onload="y' }, /quotes and newlines/],
      [{ section: "nope" }, /not declared/],
    ];
    for (const [o, re] of bad) {
      const r = add(o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
  });

  it("the CLI adds one from repeated --option, and check --strict stays clean with no date or source anywhere", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-options-")), "d.md");
    writeFileSync(f, HEAD + ":::decision{id=dec-b section=options state=proposed}\nRenew the hold.\n:::\n");
    const before = readFileSync(f, "utf8");
    const args = ["add", "options", f, "--section", "options", "--criteria", "effort | risk | undo", "--option", "A | Make every hold 20 minutes | 1 day | Low | Easy", "--option", "B | Renew the hold | 4 days | Medium | Easy | decision=dec-b", "--chosen", "B", "--caption", "Two ways"];
    const dry = spawnSync("node", [cli, ...args, "--dry-run"], { encoding: "utf8", timeout: 15000 });
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("+:::options{id=options-options-1 ");
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const strict = spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8", timeout: 15000 });
    expect(strict.status, strict.stdout).toBe(0);
    const one = spawnSync("node", [cli, "add", "options", f, "--section", "options", "--criteria", "effort", "--option", "A | One | 1"], { encoding: "utf8", timeout: 15000 });
    expect(one.status).toBe(1);
    expect(one.stderr).toContain("2 to 4 rows");
  });
});

describe("options: view", () => {
  it("is a table on the shared criteria, the chosen row highlighted with a Proposed chip, rows opening their decision", () => {
    for (const lens of ["po", "eng", "vis"] as const) {
      const h = renderLens(doc('chosen=B caption="Three ways"').doc, lens);
      expect(h).toMatch(/<details class="rec record type-options" id="rec-o1"[^>]* open>/);
      expect(h).toContain('<th scope="col">Option</th><th scope="col">effort</th><th scope="col">risk</th><th scope="col">undo</th>');
      expect(h).toMatch(/<tr class="opt opt-on" data-opt="B" data-el="B" data-el-label="Option · B: [^"]+" tabindex="0" aria-keyshortcuts="c">/);
      expect(h).toContain('<a class="opt-t" href="#rec-dec-b" data-jump="dec-b">Renew the hold when approval starts</a>');
      expect(h).toContain('<span class="opt-chip opt-chosen">Proposed</span>');
      expect(h).toContain('<td data-h="effort">4 days</td>');
      expect(h).toContain('<tr class="opt" data-opt="A" data-el="A"');
      expect(h).toContain('<span class="opt-chip">Rejected</span>');
      expect(h).toContain('<span class="opt-t">Capture after seats are confirmed</span>');
    }
  });

  it("says Chosen once the decision is made, or when the chosen row has no decision", () => {
    const made = renderLens(doc("chosen=B", ROWS, DECS.replace("state=proposed", "state=made date=2026-12-02 source=verbal")).doc, "po");
    expect(made).toContain('<span class="opt-chip opt-chosen">Chosen</span>');
    expect(renderLens(doc("chosen=C").doc, "po")).toContain('<span class="opt-chip opt-chosen">Chosen</span>');
    expect(renderLens(doc("").doc, "po")).not.toContain("opt-chosen");
  });

  it("a row whose decision is outside the lens is plain text, not a dead link", () => {
    const h = renderLens(doc("chosen=B", ROWS, DECS.replace("id=dec-b section=options", "id=dec-b section=options audience=eng")).doc, "po");
    expect(h).toContain('<span class="opt-t">Renew the hold when approval starts</span>');
    expect(h).not.toContain('data-jump="dec-b"');
  });

  it("escapes every cell", () => {
    const h = renderLens(doc("chosen=A", "criteria: <i>effort</i>\nA | <img src=x onerror=alert(1)> | <script>alert(2)</script>\nB | [x](javascript:alert(3)) | ok", "").doc, "po");
    expect(h).not.toMatch(/<img|<script|<i>effort|href="javascript/);
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(h).toContain('data-h="&lt;i&gt;effort&lt;/i&gt;"');
  });
});

describe("options: instruct, help, skill and author menu", () => {
  it("is in the instruct prompt, --help, the skill and the author's add menu", () => {
    expect(SYSTEM).toContain("- add-options:");
    expect(spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout).toContain("docto add options <file.md>");
    expect(readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8")).toContain("`add options <file>");
    expect(authorScript()).toContain('op:"add-options"');
  });
});
