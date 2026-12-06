// Review of wave A, S3: our own text patterns must be linear. lint's bareText rescanned to the end of the body from
// every "<https:" (1.8 MB of "<https://a.b/" kept check busy past 60 s), and the same class of pattern sat in the
// record graph ("](#"), the reader's fenced-code stripper (a lazy match with a back-reference) and the decision
// title (underscore runs). Each function that reads a body with patterns is fed pathological text here, without the
// markdown parser in the way, and bounded in the work its patterns do (counted, tests/work-count.ts).
import { describe, it, expect } from "vitest";
import { regexWork } from "./work-count.js";
// Wave E 8: these tests read processor time (3 s and 1.5 s allowed). They count now. A linear pattern reads each
// character of the text a fixed number of times: the most any function here needs is 83 (measured). A pattern that
// starts again from every opener reads about 150,000 for each character of a 300,000-character text.
const BUDGET = 250;
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { plainText, wordCount, teaserHtml } from "../src/reader.js";
import { bodyRefs, buildGraph, proseOf } from "../src/graph.js";
import { decisionTitle } from "../src/decisions.js";
import { parseFigure, parseImpact, parseOptions, parseProblem, splitProblem } from "../src/intake.js";
import { slackHtml, slackParts } from "../src/slack.js";
import { withoutFences } from "../src/fences.js";
import { markdownProblem } from "../src/limits.js";
import type { Doc } from "../src/records.js";


/** Characters handed to patterns while fn runs (tests/work-count.ts): counted, so the same on any machine. */
const work = (fn: () => void): number => regexWork(fn)[1].chars;

const H = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n";
/** A small parsed doc whose first record's body is then replaced: the functions under test see the text, the parser never does. */
function docWith(body: string, type = "claim"): Doc {
  const attrs = type === "decision" ? "date=2026-12-01 decided_by=Dana source=verbal" : "depth=detail status=approved";
  const { doc, errors } = parseDoc(`${H}:::${type}{id=c1 section=a audience=po,eng,vis ${attrs}}\nx\n:::\n\n:::claim{id=c2 section=a}\nSee [x](#c1).\n:::\n\n:::evidence{id=e1 section=a for=c2}\ny\n:::\n`, "d.md");
  expect(errors).toEqual([]);
  (doc.records[0] as { body: string }).body = body;
  return doc;
}

const PIECES = [
  "<https://a.b/", "<https://a.b|", "<http:", "<mailto:a@b.co|", "<@AAAA|", "<#C1|", "<!", "<a ", "<!--a ", "&a", "](#", "](#a", "[a](#b", "[a](b \"", "![a](b)", "![", "](", "[", "]", "[a]", "[a](", "[a]((",
  "_", "__", "_a ", "a_ ", "a_", "*", "**", "*a **b ", "~", "~~~", "~~~\n", "`", "```", "``` ", "```\n", "```x\n", "`a", " ", "\t", "  \n", "\n", "a ", "a\n", "- [ ] a\n", "- a\n", "> a\n", "#", "# a\n", "|", "a,", ",", ", ", ";:(-", ". ",
  "a/b#1 ", "a/b@", "a/", "/", "https://github.com/a/b ", "https://a.a.", "https://", "github.com/", "(", "((x) ", "()", ")", "\\", "://", "@", " ", "​", "é", "😀", "a\r\n", "::", "a: b\n", "1. a\n", "1.", "1", "-", "--\n",
  "ask-20261206T090000-aaaaaa ", "#c1 ", "[x](#c1) ", "decision=", "x,y,z\n", ",,", "50%", "0.5 ",
];
const SIZE = 300_000;
const make = (p: string) => p.repeat(Math.floor(SIZE / p.length));

describe("the reviewer's repros: 1.8 MB bodies through check", () => {
  for (const piece of ["<https://a.b/", "<https://a.b|", "](#", "a_", "`", "~"]) {
    it(`${JSON.stringify(piece)} repeated to 1,800,000 characters: lintDoc reads each character a bounded number of times`, () => {
      const doc = docWith(piece.repeat(Math.floor(1_800_000 / piece.length)));
      let warnings = 0;
      // 60 s and more before. Linear work over 1.8 MB is a few hundred milliseconds.
      const chars = work(() => { warnings = lintDoc(doc).length; });
      expect(chars / 1_800_000).toBeLessThan(BUDGET);
      expect(warnings).toBeGreaterThanOrEqual(0);
    }, 60000);
  }
});

describe("fuzz: every function that reads a body with patterns, 300,000 characters of each piece", () => {
  const FUNCS: [string, (text: string) => void][] = [
    ["lintDoc (claim body)", (t) => { lintDoc(docWith(t)); }],
    ["lintDoc (decision body)", (t) => { lintDoc(docWith(t, "decision")); }],
    ["buildGraph, proseOf, bodyRefs", (t) => { buildGraph(docWith(t)); proseOf(t); bodyRefs(t); }],
    ["plainText, wordCount, teaserHtml", (t) => { plainText(t); wordCount(t); teaserHtml(docWith(t).records[0]!); }],
    ["decisionTitle (the body as one line, and as lines)", (t) => { decisionTitle(docWith(t, "decision").records[0]!); decisionTitle(docWith(t.replace(/\n/g, " "), "decision").records[0]!); }],
    ["splitProblem, parseProblem, parseImpact, parseOptions, parseFigure", (t) => { splitProblem(t); parseProblem({ source: "slack" }, t); parseImpact({}, t); parseOptions({}, t); parseFigure({ src: "assets/a.png", alt: "a" }, t); }],
    ["slackParts, slackHtml", (t) => { slackParts(t); slackHtml(t); }],
    ["withoutFences, markdownProblem (both counts)", (t) => { withoutFences(t); markdownProblem(t); markdownProblem(t, "the text", { fences: false }); }],
  ];
  for (const [name, fn] of FUNCS) {
    it(name, () => {
      let worst = 0;
      let at = "";
      for (const piece of PIECES) {
        const text = make(piece);
        const ms = work(() => fn(text)) / text.length;
        if (ms > worst) { worst = ms; at = JSON.stringify(piece); }
      }
      // A linear pass over 300,000 characters is tens of milliseconds. A quadratic one is most of a minute.
      expect(worst, `most work: ${at}`).toBeLessThan(BUDGET);
    }, 300000);
  }
});

describe("the bounded patterns still read what they read before", () => {
  it("plainText drops fenced code (closed fences only), keeps link text, removes marks", () => {
    expect(plainText("Before\n```js\nconst a = [1];\n```\nAfter [the link](https://example.com/a) and **bold**.")).toBe("Before After the link and bold.");
    expect(plainText("~~~\ncode\n~~~\ntext")).toBe("text");
    expect(plainText("````\n```\ninner\n```\n````\nout")).toBe("out");
    expect(plainText("An unclosed fence:\n```\nstays as words")).toBe("An unclosed fence: stays as words");
  });

  it("the record graph still finds #id links, and lint still ignores <https://...> autolinks when looking for bare references", () => {
    expect(bodyRefs("See [a](#c1) and [b](#e-2), not `[c](#c3)`.")).toEqual(["c1", "e-2"]);
    const doc = docWith("Tracked in <https://github.com/acme/app/issues/12> only.");
    expect(lintDoc(doc).filter((w) => /github/.test(w.message))).toEqual([]);
    const bare = docWith("Tracked in https://github.com/acme/app/issues/12 only.");
    expect(lintDoc(bare).some((w) => /github/.test(w.message))).toBe(true);
  });

  it("decisionTitle strips emphasis marks at word edges and leaves snake_case", () => {
    const title = (body: string) => decisionTitle(docWith(body, "decision").records[0]!);
    expect(title("_Keep_ the HOLD_TTL_SECONDS at 600_")).toBe("Keep the HOLD_TTL_SECONDS at 600");
    expect(title("## **Ship** it, _now_.")).toBe("Ship it, now.");
  });
});
