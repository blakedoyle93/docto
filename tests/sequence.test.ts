import { describe, it, expect } from "vitest";
import { parseSequence, type Sequence } from "../src/sequence.js";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";

const ok = (s: string): Sequence => {
  const r = parseSequence(s);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.seq;
};
const errs = (s: string) => {
  const r = parseSequence(s);
  return r.ok ? [] : r.errors.map((e) => `${e.line}: ${e.message}`);
};

describe("parseSequence", () => {
  it("parses participants, messages, dashed replies, notes and links", () => {
    const s = ok(`participants Client, API, DB\nClient->>API: GET /x\nAPI-->>Client: 200\nNote over API,DB: cache miss\nNote over Client: waits\nlink API c-api`);
    expect(s.participants).toEqual(["Client", "API", "DB"]);
    expect(s.steps.map((x) => x.kind)).toEqual(["msg", "msg", "note", "note"]);
    expect(s.steps[1]).toMatchObject({ from: "API", to: "Client", dashed: true });
    expect(s.steps[2]).toMatchObject({ over: ["API", "DB"], text: "cache miss" });
    expect(s.links).toEqual({ API: "c-api" });
  });
  it("accepts CRLF input", () => {
    expect(ok("participants A, B\r\nA->>B: x\r\n").steps).toHaveLength(1);
  });
  it("allows a participant literally named participants", () => {
    const s = ok("participants participants, B\nparticipants->>B: x\nB-->>participants: y");
    expect(s.steps.map((x) => x.kind)).toEqual(["msg", "msg"]);
    expect(errs("participants A, B\nparticipants C\nA->>B: x")).toEqual(['2: "participants" can only appear once, on the first line']);
  });
  it("skips blank lines and %% comments", () => {
    expect(ok(`\n%% hi\nparticipants A, B\n\nA->>B: x`).steps).toHaveLength(1);
  });
  it("reports line numbers", () => {
    expect(errs(`A->>B: x`)).toEqual(['1: start with "participants A, B, C"']);
    expect(errs(`participants A, B\nA->>C: x`)).toEqual(['2: message: no participant "C"']);
    expect(errs(`participants A, B\nA->B: x`)).toEqual(['2: unsupported message, use "A->>B: label" or "B-->>A: label"']);
    expect(errs(`participants A, B\nA->>B:   `)).toEqual(["2: label is empty"]);
    expect(errs(`participants A, B\nlink Z c1\nA->>B: x`)).toEqual(['2: link: no participant "Z"']);
    expect(errs(`participants A, B\nNote over A,Z: hi\nA->>B: x`)).toEqual(['2: note: no participant "Z"']);
    expect(errs(`participants A, A\nA->>A: x`)[0]).toBe('1: participant "A" is listed twice');
    expect(errs(`participants A, B\nparticipants C\nA->>B: x`)).toEqual(['2: "participants" can only appear once, on the first line']);
    expect(errs(`participants A, B`)).toEqual(["1: no messages, add at least one A->>B: label"]);
    expect(errs(``)).toEqual(['1: empty, start with "participants A, B, C"']);
  });
  it("enforces limits and bans angle brackets", () => {
    const names = Array.from({ length: 9 }, (_, i) => `P${i}`);
    expect(errs(`participants ${names.join(", ")}\nP0->>P1: x`).join()).toMatch(/9 participants, the limit is 8/);
    const many = Array.from({ length: 41 }, () => "A->>B: x").join("\n");
    expect(errs(`participants A, B\n${many}`)).toEqual(["1: 41 messages, the limit is 40"]);
    expect(errs(`participants A, B\nA->>B: ${"x".repeat(81)}`)).toEqual(["2: label is longer than 80 characters"]);
    expect(ok(`participants A, B\nA->>B: ${"x".repeat(80)}`).steps).toHaveLength(1);
    // < and > are text in a label (wave D): they are drawn escaped. See labels.test.ts.
    expect(ok(`participants A, B\nA->>B: <b>x</b>\nNote over A: a > b`).steps.map((s) => (s.kind === "msg" ? s.label : s.text))).toEqual(["<b>x</b>", "a > b"]);
    expect(errs(`participants A, <B>\nA->>B: x`)[0]).toBe('1: participant "<B>" must be letters, digits, _ or - and start with a letter');
  });
});

const HEAD = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n:::claim{id=c1 section=a}\nHi.\n:::\n\n`;
const rec = (body: string, attrs = "") => `:::sequence{id=s1 section=a caption="Login path"${attrs}}\n\`\`\`sequence\n${body}\n\`\`\`\n:::\n`;

describe("sequence record", () => {
  it("parses, reports fence errors at the file line, and checks link targets", () => {
    const good = parseDoc(HEAD + rec("participants A, B\nA->>B: hi\nlink B c1"), "s.md");
    expect(good.errors).toEqual([]);
    expect(good.doc.records.find((r) => r.id === "s1")?.sequence?.links).toEqual({ B: "c1" });
    const bad = parseDoc(HEAD + rec("participants A, B\nA->>Z: hi"), "s.md");
    expect(bad.errors.map((e) => `${e.line}: ${e.message}`)).toEqual(['14: s1: message: no participant "Z"']);
    const dangling = parseDoc(HEAD + rec("participants A, B\nA->>B: hi\nlink B nope"), "s.md");
    expect(dangling.errors.map((e) => e.message).join()).toMatch(/link "nope" is not a record/);
    expect(parseDoc(HEAD + `:::sequence{id=s1 section=a}\n\`\`\`sequence\nparticipants A, B\nA->>B: x\n\`\`\`\n:::\n`, "s.md").errors.map((e) => e.message).join()).toMatch(/needs a "caption"/);
    expect(parseDoc(HEAD + `:::sequence{id=s1 section=a caption=c}\nno fence\n:::\n`, "s.md").errors.map((e) => e.message).join()).toMatch(/needs a fenced/);
  });

  it("renders own SVG with lanes, arrowheads, a list view and a jump link, no CDN", () => {
    const { doc, errors } = parseDoc(HEAD + rec("participants Client, API\nClient->>API: GET\nAPI-->>Client: 200\nNote over API: cached\nlink API c1"), "s.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain('class="seqrec" data-narrow-list');
    expect((html.match(/class="sq-msg/g) ?? []).length).toBe(2);
    expect(html).toContain('class="sq-note"');
    expect(html).toContain('data-jump="c1"');
    // r2-drawn 3 (3cdd31f): the step list is the playback and the list view in one, a "Steps · N" fold (82844d6).
    expect(html).toContain('<div class="pb pb-list" data-pb="sequence"');
    expect(html).toContain('<details class="pb-fold"');
    expect(html).toContain('<ol class="hops fl-steps">');
    expect(html).not.toContain("List view");
    expect(html).toContain("sq-dashed");
    expect(html).not.toMatch(/mermaid/i);
  });

  it("opens the list when the narrow query matches, and leaves it alone otherwise", async () => {
    // The step list's "Steps · N" fold starts open under 480px, where it is the one view (82844d6).
    const { SEQ_SCRIPT } = await import("../src/sequence-view.js");
    const run = (narrow: boolean, withFold = true) => {
      const fold = { open: false };
      const none = { forEach() {} };
      const sq = { querySelectorAll: () => [], querySelector: () => ({ addEventListener() {} }), classList: { toggle() {} } };
      const fig = { dataset: {} as Record<string, string>, querySelector: (q: string) => (q === ".pb-fold" ? (withFold ? fold : null) : sq), querySelectorAll: () => none };
      const root = { querySelectorAll: () => [fig] };
      const wire = new Function("matchMedia", "flashRecord", SEQ_SCRIPT + "\nreturn wireSequences;")(() => ({ matches: narrow }), () => {}) as (r: unknown) => void;
      wire(root);
      return fold.open;
    };
    expect(run(false)).toBe(false);
    expect(run(true)).toBe(true);
    expect(() => run(true, false)).not.toThrow();
  });

  it("gives each sequence SVG its own marker id", () => {
    const two = HEAD + rec("participants A, B\nA->>B: x") + "\n" + rec("participants A, B\nA->>B: y").replace("id=s1", "id=s2");
    const { doc, errors } = parseDoc(two, "s.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    const ids = [...html.matchAll(/<marker id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(html).toContain(`marker-end="url(#${id})"`);
  });

  it("escapes hostile labels and notes, and a hostile record id and caption", () => {
    const body = `participants A, B\nA->>B: Tom & "Jerry" 'x' \\u003c\nB-->>A: a "b" & c\nNote over A,B: say "hi" & bye\nlink B c1`;
    const src = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n:::claim{id=c1 section=a}\nHi.\n:::\n\n:::sequence{id=s1 section=a caption='Say "hi" & <b>'}\n\`\`\`sequence\n${body}\n\`\`\`\n:::\n`;
    const { doc, errors } = parseDoc(src, "s.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain("Tom &amp; &quot;Jerry&quot;");
    expect(html).toContain("a &quot;b&quot; &amp; c");
    expect(html).toContain("say &quot;hi&quot; &amp; bye");
    expect(html).toContain("Say &quot;hi&quot; &amp; &lt;b&gt;");
    expect(html).not.toContain('Say "hi"');
    const svg = /<svg class="fl-svg sq-svg"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
    expect(svg.length).toBeGreaterThan(200);
    expect(svg).not.toContain('Tom & "');
    expect(svg).not.toMatch(/\w="[^"<>]*"[^\s>\/"][^>]*>/);
    const bad = parseDoc(src.replace("link B c1", 'link B c"1'), "s.md");
    expect(bad.errors.map((e) => e.message).join()).toMatch(/link "c"1" is not a record/);
    const lt = parseDoc(src.replace("A->>B: Tom", "A->>B: <img onerror=x> Tom"), "s.md");
    expect(lt.errors).toEqual([]);
    expect(renderLens(lt.doc, "eng")).not.toContain("<img onerror");
  });

  it("wraps long labels so none is wider than its lane span", () => {
    const long = "word ".repeat(15).trim();
    const { doc } = parseDoc(HEAD + rec(`participants A, B, C\nA->>B: ${long}`), "s.md");
    const html = renderLens(doc, "eng");
    const lines = [...html.matchAll(/<tspan[^>]*class="sq-l"[^>]*>([^<]*)<\/tspan>/g)].map((m) => (m[1] as string).length);
    expect(lines.length).toBeGreaterThan(2);
    expect(Math.max(...lines)).toBeLessThanOrEqual(24);
  });
});
