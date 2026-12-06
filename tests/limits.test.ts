// Wave A item 6 (E1 m2): some markdown made the parser run for a minute or more (3,000 backtick runs and 5,000
// unclosed record openers were killed at 60 s; an 800-level list took 33 s, 30,000 unclosed links 27 s, 50,000 nested
// brackets 15 s) and a 5,000-deep quote crashed the renderer. Each shape is now refused by a limit that is counted,
// not timed, before the parser sees it, and a time budget stops anything the limits do not know.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { markdownToHtml, mdWork } from "../src/markdown.js";
import { regexWork } from "./work-count.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { LIMITS, markdownProblem, withBudget } from "../src/limits.js";


const HEAD = "---\ntitle: misc\ncreated: 2026-12-01\nsections:\n  - id: a\n    title: A\n---\n\n";
const rec = (body: string) => `${HEAD}:::claim{id=c1 section=a audience=po,eng,vis depth=summary status=approved}\n${body}\n:::\n`;
const runs = (n: number) => Array.from({ length: n }, (_, i) => "`".repeat(i + 1)).join(" ");
const list = (n: number) => Array.from({ length: n }, (_, i) => `${" ".repeat(2 * i)}- x`).join("\n");

/** The E1 repros, as the tester generated them, and smaller ones of the same shape that fit under the size limit. */
const REPROS: [string, string, RegExp][] = [
  ["3,000 backtick runs (killed at 60 s)", rec(runs(3000)), /larger than|backtick/],
  ["5,000 unclosed record openers (killed at 60 s)", HEAD + ":::claim{id=c1 section=a audience=po,eng,vis}\n".repeat(5000), /nested [\d,]+ deep.*closing ::: is missing/],
  ["an 800-level nested list (33 s)", rec(list(800)), /nested [\d,]+ levels deep/],
  ["30,000 unclosed links (27 s)", rec("[a](b".repeat(30000)), /\[ in one paragraph/],
  ["50,000 nested brackets (15 s)", rec("[".repeat(50000)), /\[ in one paragraph/],
  ["a 5,000-deep quote (RangeError)", rec(`${"> ".repeat(5000)}x`), /nested [\d,]+ levels deep/],
  ["a 20 MB line", rec("x".repeat(20 * 1024 * 1024)), /larger than/],
  ["a million blank lines", rec("\n".repeat(1_000_000)), /lines, the limit is/],
  ["600 backtick runs, under the size limit", rec(runs(600)), /backtick/],
  ["600 backtick runs over many lines of one paragraph", rec(Array.from({ length: 600 }, (_, i) => `x ${"`".repeat(i + 1)}`).join("\n")), /backtick/],
  ["400 unclosed openers", HEAD + ":::claim{id=c1 section=a}\n".repeat(400), /nested [\d,]+ deep/],
  ["a 200-level list", rec(list(200)), /nested [\d,]+ levels deep/],
  ["200 list markers on one line", rec(`${"- ".repeat(200)}x`), /nested [\d,]+ levels deep/],
  ["a 300-deep quote with no spaces", rec(`${">".repeat(300)} x`), /nested [\d,]+ levels deep/],
  ["quotes and lists mixed 100 deep", rec(`${"> - ".repeat(50)}x`), /nested [\d,]+ levels deep/],
  ["8,000 unclosed links in one paragraph", rec("[a](b".repeat(8000)), /\[ in one paragraph/],
  ["60,000 brackets spread over 100 paragraphs", rec(Array.from({ length: 100 }, () => "[".repeat(600)).join("\n\n")), /\[ in the doc/],
];

describe("pathological markdown is refused by count, before the parser is given any of it", () => {
  for (const [name, src, message] of REPROS) {
    it(name, () => {
      const runs = mdWork.runs;
      const { doc, errors } = parseDoc(src, "d.md");
      expect(errors).toHaveLength(1);
      expect(errors[0]!.message).toMatch(message);
      expect(errors[0]!.message).toMatch(/limit/);
      expect(errors[0]!.line).toBeGreaterThan(0);
      // Refused before the markdown parser runs: nothing was parsed.
      expect(doc.records).toEqual([]);
      // Counted, not timed (wave E 8; this read a clock and allowed two seconds): the markdown parser, where the
      // minutes went, was given nothing. The check that refused it is one pass ("the limit check is one pass", below).
      expect(mdWork.runs - runs).toBe(0);
    });
  }

  it("the limit check is one pass: it does the same work whatever the text holds", () => {
    // Counted, not timed: the scanner reports how many characters it looked at.
    for (const [, src] of REPROS.filter(([, s]) => s.length <= LIMITS.docChars)) {
      const p = markdownProblem(src);
      expect(p).not.toBeNull();
      expect(p!.looked).toBeLessThanOrEqual(src.length * 3);
    }
  });

  it("docto check and docto build exit 1 with one line, and never hang", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-limits-"));
    const cli = join(__dirname, "..", "dist", "cli.js");
    for (const [name, src, message] of REPROS.slice(0, 6)) {
      writeFileSync(join(dir, "d.md"), src);
      for (const cmd of [["check", "d.md"], ["build", "d.md", "-o", "o.html"]]) {
        const r = spawnSync("node", [cli, ...cmd], { encoding: "utf8", cwd: dir, timeout: 20000 });
        expect(r.error, name).toBeUndefined();
        expect(r.status, `${name}: ${cmd[0]}`).toBe(1);
        expect(r.stderr, name).toMatch(message);
        expect(r.stderr, name).not.toMatch(/RangeError|\n\s+at /);
      }
      const add = spawnSync("node", [cli, "add", "claim", "d.md", "--section", "a", "--text", "x"], { encoding: "utf8", cwd: dir, timeout: 20000 });
      expect(add.status, name).toBe(1);
      expect(add.stderr, name).toMatch(/fix these first/);
    }
  }, 120000);

  it("an edit cannot write such text into a doc: the re-parse refuses it", async () => {
    const { addText } = await import("../src/edit.js");
    const base = rec("Fine.");
    for (const body of [runs(600), list(200), `${"> ".repeat(300)}x`, "[".repeat(8000)]) {
      const r = addText("risk", base, "d.md", { section: "a", text: body, raw: true });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.errors.join(" ")).toMatch(/limit/);
    }
  });
});

describe("ordinary docs, large ones included, are untouched by the limits", () => {
  it("2,000 records, a 5,000-line evidence block, deep but sane nesting, a link-heavy paragraph, code full of brackets and backticks", () => {
    const many = HEAD + Array.from({ length: 2000 }, (_, i) => `:::claim{id=r${i} section=a}\nClaim ${i} with \`code\`, a [link](#r0) and [another](https://example.com/${i}).\n:::\n`).join("\n");
    expect(markdownProblem(many)).toBeNull();
    const big = parseDoc(many, "d.md");
    expect(big.errors).toEqual([]);
    expect(big.doc.records).toHaveLength(2000);
    const bodies = [
      Array.from({ length: 5000 }, (_, i) => `log line ${i}: [worker ${i % 7}] did \`step\` ok`).join("\n"),
      list(20),
      `${"> ".repeat(12)}deep quote`,
      Array.from({ length: 300 }, (_, i) => `[ref ${i}](#c1)`).join(" "),
      Array.from({ length: 150 }, (_, i) => `\`code${i}\``).join(" and "),
      "```js\n" + "const a = [[[[[[[[[[[[[[[[[[[[1]]]]]]]]]]]]]]]]]]]];\n".repeat(400) + "```",
      "```\n" + runs(300) + "\n```",
      "```\n" + "> ".repeat(500) + "x\n" + list(120) + "\n```",
      "Matrix `a[i][j]` and `b[k]`, see [the table](#c1) [1] [2] [3].",
    ];
    for (const body of bodies) {
      const { doc, errors } = parseDoc(rec(body), "d.md");
      expect(errors, body.slice(0, 40)).toEqual([]);
      expect(doc.records[0]!.body).toBe(body);
      expect(lintDoc(doc).filter((w) => /limit/.test(w.message))).toEqual([]);
      expect(renderDoc(doc)).toContain('id="rec-c1"');
    }
  }, 60000);

  it("text just under the bracket limits goes through parse, check and render quickly (our own link patterns were quadratic on an unclosed [)", () => {
    for (const body of [Array.from({ length: 6 }, () => "[".repeat(5400)).join("\n\n"), "[a](b".repeat(5900), "![a](".repeat(5900)]) {
      // Counted, not timed (wave E 8; this was processor time under two seconds). The parser is given the body once,
      // whatever draws it afterwards, and the patterns that read it are handed a bounded number of characters: about
      // 180 for each character of the body now. A pattern that starts again from every bracket is handed about
      // 15,000 for each.
      const before = { ...mdWork };
      const [, work] = regexWork(() => {
        const { doc, errors } = parseDoc(rec(body), "d.md");
        expect(errors).toEqual([]);
        lintDoc(doc);
        expect(renderDoc(doc)).toContain('id="rec-c1"');
      });
      expect(mdWork.runs - before.runs).toBe(1);
      expect(mdWork.chars - before.chars).toBeLessThanOrEqual(body.length + 1);
      expect(work.chars / body.length, `${work.calls} pattern runs`).toBeLessThan(500);
    }
  });

  it("the limits are the documented numbers", () => {
    expect(LIMITS).toEqual({ docChars: 2_000_000, lines: 60_000, nesting: 32, openRecords: 8, backtickWork: 20_000, bracketsInBlock: 6_000, bracketsInDoc: 50_000, emphasisInBlock: 6_000, lazyLines: 3_000, nestedListLines: 8_000, treeDepth: 150, budgetMs: 10_000, tightBudgetMs: 3_000 });
  });
});

describe("markdownToHtml on its own never hangs or throws", () => {
  it("text over a limit comes back as escaped plain text", () => {
    for (const md of [runs(600), list(200), `${"> ".repeat(5000)}x`, "[a](b".repeat(8000), `<script>alert(1)</script>${"[".repeat(8000)}`]) {
      const runs = mdWork.runs;
      const html = markdownToHtml(md);
      // Counted, not timed (wave E 8): the parser was not run on it.
      expect(mdWork.runs - runs).toBe(0);
      expect(html.startsWith('<pre class="md-raw">')).toBe(true);
      expect(html).not.toMatch(/<script|<a |<img/);
    }
  });
});

describe("the time budget: the backstop for shapes no limit knows", () => {
  it("withBudget stops work that runs past its time and says so, and returns the value of work that finishes", () => {
    expect(withBudget(() => 6 * 7, 1000)).toBe(42);
    let spins = 0;
    expect(() => withBudget(() => { for (;;) spins++; }, 50)).toThrow(/budget/);
    expect(spins).toBeGreaterThan(0);
    // The next call is unaffected.
    expect(withBudget(() => markdownToHtml("**still fine**"), 1000)).toBe("<p><strong>still fine</strong></p>");
    // An error thrown by the work itself is passed on as it is.
    expect(() => withBudget(() => { throw new RangeError("mine"); }, 1000)).toThrow(RangeError);
  });

  it("parseDoc reports an overrun as a parse error with the line of the doc, not a crash", () => {
    const many = HEAD + Array.from({ length: 1500 }, (_, i) => `:::claim{id=r${i} section=a}\nClaim ${i}.\n:::\n`).join("\n");
    const { doc, errors } = parseDoc(many, "d.md", { budgetMs: 1 });
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toMatch(/took longer than 1 ms to parse.*time budget/);
    expect(doc.records).toEqual([]);
    expect(parseDoc(many, "d.md").errors).toEqual([]);
  });
});
