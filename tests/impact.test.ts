// The `impact` record: who is affected, how many, out of how many, where the number comes from, how sure we are.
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
import { OPS, addImpact, runOp } from "../src/edit.js";
import { DEPTH_JS, renderDoc, renderLens } from "../src/render.js";
import { recordTitle } from "../src/records.js";
import { SYSTEM } from "../src/instruct.js";
import { authorScript } from "../src/author-client.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: impact\n    title: How big is it\n---\n\n";
const doc = (body: string) => parseDoc(HEAD + body, "d.md");
const one = (attrs: string, id = "i1", body = "") => `:::impact{id=${id} section=impact ${attrs}}\n${body}${body ? "\n" : ""}:::\n`;
const errs = (attrs: string) => doc(one(attrs)).errors.map((e) => `${e.line}: ${e.message}`);
const GOOD = 'who="Organisers hit at least once" count=37 of=412 unit=organisers source="Q-12 orders export, 2 Dec" confidence=4';

describe("impact: parse", () => {
  it("reads who, the count, the total, the unit, the source and the confidence", () => {
    const { doc: d, errors } = doc(one(GOOD, "i1", "Counted from paid orders with no seats."));
    expect(errors).toEqual([]);
    expect(d.records[0]!.impact).toEqual({ who: "Organisers hit at least once", count: 37, of: 412, unit: "organisers", source: "Q-12 orders export, 2 Dec", confidence: 4 });
    expect(d.records[0]!.body).toBe("Counted from paid orders with no seats.");
    expect(d.records[0]!.extra).toEqual({});
    expect(recordTitle(d.records[0]!)).toBe("Organisers hit at least once: 37 of 412 organisers");
  });

  it("needs only who, count and unit, and an empty body is fine", () => {
    const { doc: d, errors } = doc(one('who=Buyers count=214 unit=orders'));
    expect(errors).toEqual([]);
    expect(d.records[0]!.impact).toEqual({ who: "Buyers", count: 214, unit: "orders" });
  });

  it("count above the total is an error, as is anything that is not a whole number", () => {
    expect(errs('who=Buyers count=50 of=40 unit=orders')).toEqual(["8: i1: count 50 is more than of 40"]);
    expect(errs('who=Buyers count=40 of=40 unit=orders')).toEqual([]);
    for (const bad of ["12.5", "-3", "1e3", "abc", "0x10", "12 ", "99999999999999999999", ""]) {
      expect(errs(`who=Buyers count="${bad}" unit=orders`), bad).toEqual([`8: i1: count "${bad}" is not a whole number (0 or more, digits only)`]);
    }
    expect(errs('who=Buyers count=1 of=0 unit=orders')).toEqual(['8: i1: of "0" must be a whole number above 0']);
    expect(errs('who=Buyers count=1 of=many unit=orders')).toEqual(['8: i1: of "many" must be a whole number above 0']);
  });

  it("reports missing and bad attributes on the opening line", () => {
    expect(errs("count=1")).toEqual(['8: i1: impact needs who="..." (who is affected)', '8: i1: impact needs unit="..." (what is counted)']);
    expect(errs("who=Buyers unit=orders")).toEqual(["8: i1: impact needs count=N"]);
    for (const c of ["0", "6", "high", "2.5"]) expect(errs(`who=Buyers count=1 unit=orders confidence=${c}`), c).toEqual([`8: i1: confidence "${c}" must be a whole number from 1 to 5`]);
    expect(errs(`who="${"w".repeat(81)}" count=1 unit=orders`)).toEqual(["8: i1: who is over 80 characters"]);
    expect(errs(`who=Buyers count=1 unit="${"u".repeat(41)}"`)).toEqual(["8: i1: unit is over 40 characters"]);
    expect(errs(`who=Buyers count=1 unit=orders source="${"s".repeat(201)}"`)).toEqual(["8: i1: source is over 200 characters"]);
    expect(errs('who="Buy‮ers" count=1 unit=orders')).toEqual(["8: i1: who must not hold control or direction characters"]);
  });
});

describe("impact: lint", () => {
  it("warns when a number has no source", () => {
    expect(lintDoc(doc(one("who=Buyers count=214 unit=orders")).doc).map((w) => w.rule)).toEqual(["impact-no-source"]);
    expect(lintDoc(doc(one(GOOD)).doc)).toEqual([]);
  });
});

describe("impact: add", () => {
  const base = HEAD + ':::claim{id=c1 section=impact refs="github:a/b#1"}\nA claim.\n:::\n';
  const add = (o: Partial<Parameters<typeof addImpact>[2]> = {}) => addImpact(base, "d.md", { section: "impact", who: "Buyers", count: "214", unit: "orders", ...o });

  it("writes a pending impact that reads back exactly", () => {
    const r = add({ of: "9000", source: "Q-12 export", confidence: "3", text: "Eight weeks to 23 Nov." });
    if (!r.ok) throw new Error(r.errors.join("|"));
    const rec = parseDoc(r.source, "d.md").doc.records[1]!;
    expect([rec.id, rec.type, rec.status, rec.depth, rec.body]).toEqual(["impact-impact-1", "impact", "pending", "detail", "Eight weeks to 23 Nov."]);
    expect(rec.impact).toEqual({ who: "Buyers", count: 214, of: 9000, unit: "orders", source: "Q-12 export", confidence: 3 });
  });

  it("is an op", () => {
    expect(OPS).toContain("add-impact");
    const r = runOp(base, "d.md", "add-impact", { section: "impact", who: "Organisers", count: "37", of: "412", unit: "organisers" });
    expect(r.ok).toBe(true);
    expect(runOp(base, "d.md", "add-impact", { section: "impact", who: "Organisers", unit: "organisers" })).toEqual({ ok: false, errors: ["add-impact needs count"] });
  });

  it("refuses hostile or wrong input and writes nothing", () => {
    const bad: [Partial<Parameters<typeof addImpact>[2]>, RegExp][] = [
      [{ count: "50", of: "40" }, /more than/],
      [{ count: "1; rm -rf" }, /whole number/],
      [{ count: "-1" }, /whole number/],
      [{ of: "0" }, /above 0/],
      [{ confidence: "9" }, /1 to 5/],
      [{ who: 'A" onmouseover="x' }, /quotes and newlines/],
      [{ who: "A}\n:::claim{id=x section=impact}" }, /quotes and newlines|control/],
      [{ unit: "" }, /unit/],
      [{ source: "s".repeat(201) }, /over 200/],
      [{ text: "note\n:::\n:::claim{id=x section=impact}\nInjected\n:::" }, /line starting with ::/],
      [{ section: "nope" }, /not declared/],
    ];
    for (const [o, re] of bad) {
      const r = add(o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
  });

  it("the CLI adds one and check --strict passes when it has a source", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-impact-")), "d.md");
    writeFileSync(f, base);
    const args = ["add", "impact", f, "--section", "impact", "--who", "Organisers hit at least once", "--count", "37", "--of", "412", "--unit", "organisers", "--source", "Q-12 orders export", "--confidence", "4"];
    const dry = spawnSync("node", [cli, ...args, "--dry-run"], { encoding: "utf8", timeout: 15000 });
    expect(dry.stdout).toContain("+:::impact{id=impact-impact-1 ");
    expect(readFileSync(f, "utf8")).toBe(base);
    expect(spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const over = spawnSync("node", [cli, "add", "impact", f, "--section", "impact", "--who", "X", "--count", "9", "--of", "3", "--unit", "u"], { encoding: "utf8", timeout: 15000 });
    expect(over.status).toBe(1);
    expect(over.stderr).toContain("count 9 is more than of 3");
  });
});

describe("impact: view", () => {
  const three = one(GOOD, "i1") + "\n" + one('who=Buyers count=1214 unit=orders', "i2") + '\n:::claim{id=c1 section=impact refs="github:a/b#1"}\nA claim.\n:::\n\n' + one('who="Refunds by hand" count=18460 unit=GBP confidence=2', "i3");

  it("is a stat tile: big number, 'of N', unit, who, source and a confidence ring", () => {
    for (const lens of ["po", "eng", "vis"] as const) {
      const h = renderLens(doc(one(GOOD)).doc, lens);
      expect(h).toMatch(/<details class="rec record type-impact( q)?" id="rec-i1"[^>]* open>/);
      expect(h).toContain('<p class="tile-w">Organisers hit at least once</p>');
      expect(h).toContain('<b class="tile-n">37</b>');
      expect(h).toContain('<span class="tile-of">of 412</span>');
      expect(h).toContain('<span class="tile-u">organisers</span>');
      expect(h).toContain('<span class="tile-s">Q-12 orders export, 2 Dec</span>');
      expect(h).toContain('<span class="ring" role="img" aria-label="Confidence 4 of 5">');
      expect(h).toContain('stroke-dasharray="80 100"');
    }
  });

  it("groups thousands, and leaves out what was not given", () => {
    const h = renderLens(doc(one('who=Buyers count=1214 unit=orders')).doc, "po");
    expect(h).toContain('<b class="tile-n">1,214</b>');
    expect(h).not.toMatch(/tile-of|class="ring"|tile-s/);
  });

  it("consecutive impacts share one tile row; a record between them starts a new row", () => {
    const h = renderLens(doc(three).doc, "po");
    const rows = [...h.matchAll(/<div class="tiles"[^>]*>/g)];
    expect(rows).toHaveLength(2);
    const first = h.slice(h.indexOf('<div class="tiles"'), h.indexOf('id="rec-c1"'));
    expect(first).toContain('id="rec-i1"');
    expect(first).toContain('id="rec-i2"');
    expect(first).not.toContain('id="rec-i3"');
    expect(h.indexOf('id="rec-c1"')).toBeLessThan(h.indexOf('id="rec-i3"'));
  });

  it("escapes every attribute", () => {
    const h = renderLens(doc(one("who='<img src=x onerror=alert(1)>' count=1 unit='<b>u</b>' source='<script>x</script>'")).doc, "po");
    expect(h).not.toMatch(/<img|<b>u|<script/);
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("a section that holds only tiles is not hidden by the depth switch, and an emptied row is", () => {
    const html = renderDoc(doc(three).doc);
    expect(html).toContain(':scope > .rec, :scope > .tiles > .rec');
    expect(html).toContain('sec.querySelectorAll(".tiles").forEach');
    expect(DEPTH_JS).toContain("recHidden");
  });
});

describe("impact: instruct, help, skill and author menu", () => {
  it("is in the instruct prompt, --help, the skill and the author's add menu", () => {
    expect(SYSTEM).toContain("- add-impact:");
    expect(spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout).toContain("docto add impact <file.md>");
    expect(readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8")).toContain("`add impact <file>");
    expect(authorScript()).toContain('op:"add-impact"');
  });
});
