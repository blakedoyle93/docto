// Review of wave A, M1: the sequenceDiagram message pattern in diagram.ts backtracked quadratically
// ("a-x" repeated 64,000 times on one line took 11 s in drawDiagram and 52 s in build). The diagram, flow, sequence
// and timeline parsers now refuse a source over 30,000 characters or a line over 500 before reading it, and read a
// line without backtracking. Every parser is fed generated pathological text up to the doc limit; the bound is
// counted pattern work (tests/work-count.ts), not a clock.
import { describe, it, expect } from "vitest";
import { regexWork } from "./work-count.js";
import { drawDiagram } from "../src/diagram.js";
import { parseFlow } from "../src/flow.js";
import { parseSequence } from "../src/sequence.js";
import { parseTimeline } from "../src/timeline.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { renderDoc } from "../src/render.js";
import { SOURCE_LIMITS, sourceProblem } from "../src/source-limits.js";
import { LIMITS } from "../src/limits.js";


/** Processor milliseconds used by fn. */
/** Characters handed to patterns while fn runs (tests/work-count.ts): counted, so the same on any machine. */
const cpu = (fn: () => void): number => regexWork(fn)[1].chars;
// Wave E 8: these tests read processor time (300 ms, 3 s and 400 ms allowed). They count now.
/** Under the limits a parser reads at most 30,000 characters in lines of 500. The most any parser's patterns read of such a source is 7.5 million characters (measured: a sequence, drawn); a quadratic pattern reads 450 million. */
const PARSE_BUDGET = SOURCE_LIMITS.chars * 700;

const PARSERS: [string, string, (src: string) => unknown][] = [
  ["drawDiagram (sequence)", "sequenceDiagram\n  A->>B: hi\n", drawDiagram],
  ["drawDiagram (flowchart)", "flowchart LR\n  A-->B\n", drawDiagram],
  ["parseFlow", "flowchart LR\n  A-->B\n", parseFlow],
  ["parseSequence", "participants A, B\nA->>B: hi\n", parseSequence],
  ["parseTimeline", "2026-01-01 | start\n", parseTimeline],
];

/** Pieces that, repeated, make each pattern in the four parsers do its worst. */
const PIECES = [
  "a-x", "a-", "-x", "A-->", "A-->B", "A->>", "a-)", "--", "->", "-.->", "==>", "---", "-", "x", " ", "\t", "a ", " a", "a-b", "a.b",
  "participant a as ", "participant ", "actor a ", " as ", "Note over ", "Note over a,", "Note right of ", "note ", "link ", "link a ", "participants ", "a, ",
  "subgraph ", "subgraph a[", "end ", "A[", "A[\"", "A([", "A{", "A(", "]", "\"", "|", "A-->|", "|x|", ":", "a:", "A->>B:", ";", "; ", "%%", "kind=", "a kind=",
  "2026-", "2026-01-01 |", "0", "1-", " | ", "<", ">", "&", "\\", "é", " ", " ", "😀", "a\r",
];

describe("source limits", () => {
  it("are the documented numbers, and the check does not read past them", () => {
    expect(SOURCE_LIMITS).toEqual({ chars: 30_000, line: 500 });
    expect(sourceProblem("a\n".repeat(100))).toBeNull();
    expect(sourceProblem("x".repeat(30_001))).toEqual({ line: 1, message: "the source is 30,001 characters, the limit is 30,000" });
    expect(sourceProblem(`ok\n${"x".repeat(501)}\nok`)).toEqual({ line: 2, message: "this line is 501 characters, the limit is 500: split it" });
    expect(sourceProblem(`ok\n${"x".repeat(500)}\nok`)).toBeNull();
  });

  it("each parser reports the limit as its own error, with a line", () => {
    const long = "x".repeat(501);
    const flow = parseFlow(`flowchart LR\n${long}`);
    expect(!flow.ok && flow.errors).toEqual([{ line: 2, message: "this line is 501 characters, the limit is 500: split it" }]);
    const seq = parseSequence(`participants A, B\n${long}`);
    expect(!seq.ok && seq.errors).toEqual([{ line: 2, message: "this line is 501 characters, the limit is 500: split it" }]);
    const tl = parseTimeline(`2026-01-01 | a\n${long}`);
    expect(!tl.ok && tl.errors).toEqual([{ line: 2, message: "this line is 501 characters, the limit is 500: split it" }]);
    const d = drawDiagram(`sequenceDiagram\n  A->>B: hi\n  ${long}`);
    expect(d).toEqual({ kind: "source", why: "line 3: this line is 503 characters, the limit is 500: split it" });
    expect(drawDiagram("flowchart LR\n" + "A-->B\n".repeat(6000))).toEqual({ kind: "source", why: "line 1: the source is 36,013 characters, the limit is 30,000" });
  });
});

describe("the reviewer's repro: a-x repeated on one sequenceDiagram line", () => {
  for (const n of [2000, 16000, 64000]) {
    it(`${n} repeats: drawDiagram, then parse, check and render of a doc that holds it`, () => {
      const src = `sequenceDiagram\n  A->>B: hi\n  ${"a-x".repeat(n)}\n`;
      let d: ReturnType<typeof drawDiagram> | undefined;
      // Refused on its length: no pattern is run on it at all, whatever its size.
      expect(cpu(() => { d = drawDiagram(src); })).toBe(0);
      expect(d!.kind).toBe("source");
      const md = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::diagram{id=d1 section=a audience=po depth=summary caption="c" status=approved}\n\`\`\`mermaid\n${src}\`\`\`\n:::\n`;
      const ms = cpu(() => {
        const { doc, errors } = parseDoc(md, "d.md");
        expect(errors).toEqual([]);
        expect(lintDoc(doc).filter((w) => w.rule === "diagram-needs-mermaid")).toHaveLength(1);
        expect(renderDoc(doc, undefined, { standalone: true })).toContain("This diagram needs Mermaid");
      });
      // 52 s before.
      // The patterns of parse, check and render read each character of the doc about 35 times, at every size.
      expect(ms / md.length).toBeLessThan(100);
    });
  }
});

describe("fuzz: generated pathological sources, pattern work per parser", () => {
  /** Text of about `size` characters made of one piece, on one line or on lines of `width`. */
  const make = (piece: string, size: number, width: number) => {
    const reps = Math.max(1, Math.floor(size / piece.length));
    if (!width) return piece.repeat(reps);
    const per = Math.max(1, Math.floor(width / piece.length));
    const line = piece.repeat(per);
    return Array.from({ length: Math.max(1, Math.floor(reps / per)) }, () => line).join("\n");
  };
  // Just under both limits (60 lines of 499), one line at the line limit, and far over: a 200,000-character line, the
  // whole doc limit on one line, and the doc limit as lines of 499.
  const SHAPES: [string, number, number][] = [["under the limits", 29_000, 499], ["one line of 500", 500, 0], ["a 200,000 character line", 200_000, 0], ["the doc limit on one line", LIMITS.docChars, 0], ["the doc limit in lines of 499", LIMITS.docChars, 499]];

  for (const [name, head, parse] of PARSERS) {
    it(`${name}: ${PIECES.length} pieces x ${SHAPES.length} shapes, with and without a valid first line`, () => {
      let worst = 0;
      let worstAt = "";
      let runs = 0;
      for (const piece of PIECES) {
        for (const [shape, size, width] of SHAPES) {
          for (const src of [head + make(piece, size - head.length, width), make(piece, size, width), `${head}A${make(piece, Math.min(size, 480), 0)}: x\n${make(piece, size, width)}`]) {
            if (size > 200_000 && src.length > SOURCE_LIMITS.chars && runs % 3 !== 0) { runs++; continue; } // one in three of the 2 MB inputs: each is refused before it is read
            runs++;
            const ms = cpu(() => { parse(src); });
            if (ms > worst) { worst = ms; worstAt = `${JSON.stringify(piece)} ${shape}`; }
          }
        }
      }
      // Under the limits a parser reads at most 30,000 characters in lines of 500: a few milliseconds. The quadratic
      // pattern took 11,000 on its worst input.
      expect(worst, `most work: ${worstAt}`).toBeLessThan(PARSE_BUDGET);
    }, 120000);
  }

  it("mixed pieces on one line, seeded: no input under the limits is more work than the budget", () => {
    let seed = 12345;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const lines = Array.from({ length: 1 + rnd(58) }, () => { let l = ""; while (l.length < 440) l += PIECES[rnd(PIECES.length)]; return l.slice(0, 499); });
      const body = lines.join("\n");
      for (const [, head, parse] of PARSERS) worst = Math.max(worst, cpu(() => { parse(head + body); }));
    }
    expect(worst).toBeLessThan(PARSE_BUDGET);
  }, 120000);
});

describe("reading a sequenceDiagram message without backtracking keeps what it read before", () => {
  it("names with hyphens and dots, every arrow, activation marks, spaces", () => {
    const d = drawDiagram("sequenceDiagram\n  api-gw->>auth.svc: check\n  auth.svc -->> api-gw : ok\n  api-gw-xDB: drop\n  DB--xapi-gw: gone\n  api-gw-)Q: fire\n  Q--)api-gw: ack\n  A->B: plain\n  B-->A: dashed\n  A->>+B: on\n  B-->>-A: off\n  my-xylophone->>B: a name that holds -x");
    expect(d.kind).toBe("sequence");
    if (d.kind !== "sequence") return;
    expect(d.seq.steps.map((s) => (s.kind === "msg" ? `${s.from}|${s.to}|${s.dashed ? "d" : "s"}|${s.label}` : "note"))).toEqual([
      "api-gw|auth.svc|s|check", "auth.svc|api-gw|d|ok", "api-gw|DB|s|drop", "DB|api-gw|d|gone", "api-gw|Q|s|fire", "Q|api-gw|d|ack", "A|B|s|plain", "B|A|d|dashed", "A|B|s|on", "B|A|d|off",
      "my-xylophone|B|s|a name that holds -x",
    ]);
  });

  it("participant lines: an alias with spaces, the word as inside a name, extra spaces", () => {
    const d = drawDiagram("sequenceDiagram\n  participant S   as   Ask   service\n  actor has\n  participant atlas as as\n  S->>has: x\n  has->>atlas: y");
    expect(d.kind === "sequence" && d.seq.participants).toEqual(["S", "has", "atlas"]);
    expect(d.kind === "sequence" && d.seq.labels).toEqual({ S: "Ask service", atlas: "as" });
  });
});
