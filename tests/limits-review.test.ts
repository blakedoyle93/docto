// Review of wave A, S1 and S2. The count limits could be bypassed (a ``` line inside an HTML block is not a fence to
// the markdown parser, a line of only U+00A0 is not blank to it, and ::::claim is not closed by :::), and the bypass
// crashed check with a RangeError. The time budget covered only the parse, so check and build could disagree.
// Now: the counts read blank lines and record fences as the parser does; text that is over a limit only when fenced
// code is counted too gets a short parse budget; the parsed tree is checked for depth without recursion; a stack
// overflow anywhere is a parse error; and check and build run one pass (parse, check, draw) under one deadline.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { renderDoc } from "../src/render.js";
import { markdownToHtml, mdWork, refusedLinks } from "../src/markdown.js";
import { countedReads } from "./work-count.js";
import { BudgetError, LIMITS, budgetLeft, markdownProblem, withBudget } from "../src/limits.js";
import { docPass } from "../src/pass.js";
import { ENV_PREFIX } from "../src/brand.js";


const H = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n";
const rec = (id: string, body: string) => `:::claim{id=${id} section=a audience=po depth=detail status=approved}\n${body}\n:::\n\n`;
/** The bypass: an HTML block holding a ``` line. The line scanner saw a code fence; the markdown parser does not. */
const trick = (payload: string) => `<div>\n\`\`\`\n\n${payload}\n\n\`\`\`\nx\n\`\`\``;
const list = (n: number) => Array.from({ length: n }, (_, i) => `${" ".repeat(i * 2)}- a`).join("\n");
/** *a _a *a ... x ... a* a_ a*: emphasis inside emphasis, n deep. */
const nestEm = (n: number) => `${Array.from({ length: n }, (_, i) => `${i % 2 ? "_" : "*"}a `).join("")}x${Array.from({ length: n }, (_, i) => ` a${(n - 1 - i) % 2 ? "_" : "*"}`).join("")}`;
const cli = join(__dirname, "..", "dist", "cli.js");


const REPROS: [string, string, RegExp][] = [
  ["g-trick-quote5000: a 5,000-deep quote behind the fence trick", H + rec("c1", trick(`${">".repeat(5000)} x`)), /c1: .*nested 5,000 levels deep.*limit is 32|time budget/],
  ["g-trick-quote1500", H + rec("c1", trick(`${">".repeat(1500)} x`)), /c1: .*nested 1,500 levels deep|time budget/],
  ["g-trick-nestlist800: an 800-level list behind the fence trick", H + rec("c1", trick(list(800))), /time budget.*nested [\d,]+ levels deep|nested [\d,]+ levels deep/],
  ["g-trick-links30000", H + rec("c1", trick("[a](b".repeat(30000))), /time budget|\[ in one paragraph/],
  ["g-trick-backticks: 600 backtick runs behind the fence trick", H + rec("c1", trick(Array.from({ length: 600 }, (_, i) => `${"`".repeat(i + 1)}a`).join(" "))), /time budget.*backtick|backtick/],
  ["g-nbsp-links48k: paragraphs divided by a line of only U+00A0 are one paragraph", H + rec("c1", Array.from({ length: 8 }, () => "[a](b".repeat(5999)).join("\n \n")), /more than 6,000 \[ in one paragraph/],
  ["g-4colon5000: ::::claim is not closed by :::", H + Array.from({ length: 5000 }, (_, i) => `::::claim{id=c${i} section=a audience=po depth=detail status=approved}\nx\n:::\n`).join(""), /record blocks are nested 9 deep/],
  ["g-lazy: 55,000 lines continuing a quote without its marker", H + rec("c1", `${"> ".repeat(31)}x\n${"lazy\n".repeat(55000)}`), /lines continue a quote or list item without its marker/],
  ["g-lazy at depth 1", H + rec("c1", `> x\n${"lazy\n".repeat(20000)}`), /lines continue a quote or list item without its marker/],
  ["g-nest32: 1,800 copies of a 31-level list", H + rec("c1", Array.from({ length: 1800 }, () => list(31)).join("\n\n")), /one list with nested items runs for more than 8,000 lines/],
  ["12,000 two-level lists in a row", H + rec("c1", Array.from({ length: 12000 }, () => "- a\n  - a").join("\n\n")), /one list with nested items runs for more than 8,000 lines/],
  ["emphasis nested 3,000 deep", H + rec("c1", nestEm(3000)), /c1: markup is nested more than 150 levels deep/],
];

describe("the bypasses are closed: each repro is one parse error, never a crash", () => {
  for (const [name, src, message] of REPROS) {
    it(name, () => {
      const before = { ...mdWork };
      const res = parseDoc(src, "d.md");
      expect(res.errors.map((e) => e.message.slice(0, 200))).toHaveLength(1);
      expect(res.errors[0]!.message).toMatch(message);
      expect(res.errors[0]!.line).toBeGreaterThan(0);
      expect(res.doc.records).toEqual([]);
      // Counted, not timed (wave E 8; this was processor time against the short budget plus 2.5 s). The parser is
      // given a text at most once: what reaches it is never more than the source holds, and never the source twice.
      expect(mdWork.runs - before.runs).toBeLessThanOrEqual(1);
      expect(mdWork.chars - before.chars).toBeLessThanOrEqual(src.length);
    }, 30000);
  }

  // One test for each: two runs of the CLI apiece, so no single test waits on twelve.
  const dir = mkdtempSync(join(tmpdir(), "docto-review-"));
  for (const [name, src] of REPROS.filter(([n]) => /quote5000|nestlist800|nbsp|4colon|g-lazy:|emphasis/.test(n))) {
    it(`check and build print one line, exit 1, and agree: ${name}`, () => {
      const file = `d${REPROS.findIndex(([n]) => n === name)}.md`;
      writeFileSync(join(dir, file), src);
      const out = [["check", file], ["build", file, "-o", "o.html"]].map((cmd) => spawnSync("node", [cli, ...cmd], { encoding: "utf8", cwd: dir, timeout: 40000 }));
      for (const r of out) {
        expect(r.error, name).toBeUndefined();
        expect(r.status, `${name}: ${r.stderr.slice(0, 200)}`).toBe(1);
        expect(r.stderr, name).not.toMatch(/RangeError|Maximum call stack|\n\s+at /);
        expect(r.stdout, name).not.toMatch(/^OK|Wrote/m);
      }
      // The same first line, apart from the trailing count line each command adds.
      const first = (s: string) => (s.split("\n")[0] as string).replace(/took longer than [\d,]+ ms/, "took longer than N ms");
      expect(first(out[0]!.stderr), name).toBe(first(out[1]!.stderr));
    }, 90000);
  }
});

describe("the counts read the text as the markdown parser does", () => {
  it("a blank line is spaces and tabs only", () => {
    const eight = (sep: string) => Array.from({ length: 8 }, () => "[a](b".repeat(1000)).join(sep);
    expect(markdownProblem(eight("\n\n"))).toBeNull();
    expect(markdownProblem(eight("\n \t \n"))).toBeNull();
    for (const sep of ["\n \n", "\n \n", "\n　\n", "\n﻿\n", "\n​\n", "\n\v\n", "\n\f\n"]) expect(markdownProblem(eight(sep))?.message, JSON.stringify(sep)).toMatch(/\[ in one paragraph/);
  });

  it("a record fence is closed only by a line of at least as many colons", () => {
    const open = (colons: number, n: number, close: string) => Array.from({ length: n }, (_, i) => `${":".repeat(colons)}claim{id=c${i} section=a}\nx\n${close}\n`).join("");
    expect(markdownProblem(open(3, 500, ":::"))).toBeNull();
    expect(markdownProblem(open(4, 500, "::::"))).toBeNull();
    expect(markdownProblem(open(4, 500, ":::::"))).toBeNull();
    expect(markdownProblem(open(4, 500, ":::"))?.message).toMatch(/nested 9 deep/);
    expect(markdownProblem(open(5, 500, "::::"))?.message).toMatch(/nested 9 deep/);
    // A longer close shuts the outer block and everything in it.
    expect(markdownProblem(Array.from({ length: 500 }, () => "::::a\n:::b\n:::c\n::::\n").join(""))).toBeNull();
  });

  it("fenced code is still not counted, and an HTML block with a fence-like line in ordinary text is fine", () => {
    const code = `\`\`\`\n${">".repeat(500)} x\n${list(120)}\n${"[".repeat(9000)}\n\`\`\``;
    const { doc, errors } = parseDoc(H + rec("c1", code) + rec("c2", trick("Some ordinary text with a [link](https://example.com/).")), "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(renderDoc(doc)).toContain('id="rec-c2"');
  });
});

describe("no walk of the tree can overflow the stack", () => {
  it("deep emphasis, quotes and lists through markdownToHtml and refusedLinks: a value, not a throw", () => {
    for (const md of [nestEm(3000), nestEm(400).replace("x", "[x](javascript:alert(1))"), trick(`${">".repeat(5000)} x`), trick(list(300)), `${"> ".repeat(31)}[x](javascript:alert(1))`]) {
      let html = "";
      let refused: string[] = [];
      expect(() => { html = markdownToHtml(md); refused = refusedLinks(md); }).not.toThrow();
      expect(html).not.toMatch(/<a [^>]*javascript/i);
      expect(Array.isArray(refused)).toBe(true);
    }
  }, 60000);

  it("a doc whose records are fine one by one but deep together cannot crash check or render", () => {
    const { doc, errors } = parseDoc(H + rec("c1", `${"> ".repeat(31)}deep but allowed`) + rec("c2", nestEm(60)), "d.md");
    expect(errors).toEqual([]);
    expect(() => { lintDoc(doc); renderDoc(doc); }).not.toThrow();
  });

  it("9,000 records linked in a chain build (the record graph is left out past its size limit, not laid out recursively)", () => {
    const src = H + Array.from({ length: 9000 }, (_, i) => rec(`c${i}`, `[a](#c${i + 1}) text \`x\` ${"word ".repeat(20)}`)).join("");
    const { doc, errors } = parseDoc(src, "d.md");
    expect(errors).toEqual([]);
    let html = "";
    expect(() => { html = renderDoc(doc, undefined, { standalone: true }); }).not.toThrow();
    expect(html).toContain('id="rec-c8999"');
    expect(html).not.toContain('class="graph-panel"');
  }, 120000);
});

describe("a large ordinary doc draws in time proportional to its size", () => {
  it("claims with evidence and links: four times the records is four times the reads, not sixteen", () => {
    // Drawing scanned every record once per record in three places (connections, confidence, the depth switch):
    // 9,000 records took 8.5 s, most of the command's deadline. The ratio is what is tested, so a busy machine does not matter.
    // Each doc's text is its own (the salt), so no run is helped by text another run already converted.
    let salt = 0;
    const make = (n: number) => { salt++; return parseDoc(H + Array.from({ length: n }, (_, i) => `${rec(`c${i}`, `Claim ${i} of run ${salt}, see [the next](#c${(i + 1) % n}).`)}:::evidence{id=e${i} section=a for=c${i} audience=po}\nSeen ${i} in run ${salt}.\n:::\n\n`).join(""), "d.md").doc; };
    // Counted, not timed (wave E 8; this was a ratio of two processor times). Every read of a record from the doc's
    // list is counted while the page is drawn: a scan of every record once per record reads the list n times over.
    const reads = (n: number) => { const doc = make(n); expect(doc.records).toHaveLength(2 * n); const c = countedReads(doc.records); doc.records = c.items; renderDoc(doc, undefined, { standalone: true }); return c.reads() / (2 * n); };
    const a = reads(1000);
    const b = reads(4000);
    // The same number of reads for each record at either size (33 now), where the old drawing read thousands.
    expect(b, `reads of a record: ${a} at 1,000 claims, ${b} at 4,000`).toBeLessThanOrEqual(a * 1.05);
    expect(b).toBeLessThan(80);
  }, 120000);
});

describe("one deadline for the whole command", () => {
  it("withBudget inside withBudget shares the outer deadline; budgetLeft says what remains", () => {
    expect(budgetLeft()).toBe(Infinity);
    withBudget(() => {
      const left = budgetLeft();
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThanOrEqual(5000);
      // An inner budget larger than what is left is cut to it.
      withBudget(() => { expect(budgetLeft()).toBeLessThanOrEqual(left); }, 60000);
      // A smaller one stops its own work and can be caught.
      expect(() => withBudget(() => { for (;;) { /* spin */ } }, 30)).toThrow(BudgetError);
    }, 5000);
    expect(budgetLeft()).toBe(Infinity);
    // The outer deadline stops work that sits inside an inner, longer budget, and inner handlers do not see it.
    let caughtInside = false;
    expect(() => withBudget(() => { try { withBudget(() => { for (;;) { /* spin */ } }, 60000); } catch { caughtInside = true; } }, 40)).toThrow(BudgetError);
    expect(caughtInside).toBe(false);
  });

  const big = H + Array.from({ length: 1500 }, (_, i) => rec(`r${i}`, `Claim ${i} with a [link](https://example.com/${i}) and \`code\`.`)).join("");

  it("docPass: parse, check and draw in one pass; over the deadline it is one error, whichever stage was running", () => {
    const ok = docPass(big, "d.md");
    expect(ok.errors).toEqual([]);
    expect(ok.doc.records).toHaveLength(1500);
    expect(ok.html).toContain('id="rec-r1499"');
    expect(Array.isArray(ok.warnings)).toBe(true);
    for (const ms of [1, 40, 150]) {
      const late = docPass(big, "d.md", { budgetMs: ms });
      expect(late.html).toBeNull();
      expect(late.errors).toHaveLength(1);
      expect(late.errors[0]!.message).toMatch(new RegExp(`took longer than ${ms} ms.*time budget`));
    }
  }, 60000);

  it("check and build give the same verdict on the same file, at any deadline", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-pass-"));
    writeFileSync(join(dir, "d.md"), big);
    for (const ms of ["1", "60000"]) {
      const env = { ...process.env, [`${ENV_PREFIX}_BUDGET_MS`]: ms };
      const c = spawnSync("node", [cli, "check", "d.md"], { encoding: "utf8", cwd: dir, env, timeout: 60000 });
      const b = spawnSync("node", [cli, "build", "d.md", "-o", "o.html"], { encoding: "utf8", cwd: dir, env, timeout: 60000 });
      expect(c.status).toBe(b.status);
      expect(c.status).toBe(ms === "1" ? 1 : 0);
      expect(c.stderr.split("\n")[0]).toBe(b.stderr.split("\n")[0]);
      if (ms === "1") expect(c.stderr).toMatch(/^d\.md:1: reading, checking and drawing this doc took longer than 1 ms and was stopped \(time budget\)/);
    }
  }, 120000);
});
