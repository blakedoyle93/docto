import { describe, it, expect } from "vitest";
import {
  ASK_KINDS,
  buildDomain,
  buildRequest,
  captureAnchor,
  clampOffsets,
  isOutdated,
  kindFor,
  locateQuote,
  scopeOf,
  coreSource,
} from "../src/ask-core.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";

describe("ask core", () => {
  it("scope follows word count", () => {
    expect(scopeOf("")).toBe("record");
    expect(scopeOf("idempotent")).toBe("term");
    expect(scopeOf("a b c")).toBe("term");
    expect(scopeOf("a b c d")).toBe("passage");
  });

  it("Explain is clarify for a term and simplify for longer text; other slots map directly", () => {
    expect(kindFor("clarify", "term")).toBe("clarify");
    expect(kindFor("clarify", "passage")).toBe("simplify");
    expect(kindFor("clarify", "record")).toBe("simplify");
    expect(kindFor("visualise", "term")).toBe("visualise");
    expect(kindFor("something-new", "term")).toBe("something-new");
    expect(kindFor("evidence", "passage")).toBe("evidence");
    expect(kindFor("ask", "passage")).toBe("clarify");
    expect(kindFor("research", "passage")).toBe("research");
  });

  it("locates a quote among repeats using prefix and suffix", () => {
    const text = "the cache is warm. The cache is cold. So the cache is hot.";
    const a = captureAnchor(text, text.indexOf("cache", 20), text.indexOf("cache", 20) + 5);
    const loc = locateQuote(text, a.quote, a.prefix, a.suffix)!;
    expect(loc.start).toBe(text.indexOf("cache", 20));
    const first = captureAnchor(text, 4, 9);
    expect(locateQuote(text, first.quote, first.prefix, first.suffix)!.start).toBe(4);
    const last = text.lastIndexOf("cache");
    const l = captureAnchor(text, last, last + 5);
    expect(locateQuote(text, l.quote, l.prefix, l.suffix)!.start).toBe(last);
  });

  it("matches across whitespace differences and maps back to original offsets", () => {
    const text = "Reads  hit the\ncache first";
    const loc = locateQuote(text, "hit the cache", "", "")!;
    expect(text.slice(loc.start, loc.end)).toBe("hit the\ncache");
    expect(locateQuote(text, "not here", "", "")).toBeNull();
    expect(locateQuote(text, "   ", "", "")).toBeNull();
  });

  it("caps the quote at 280 characters and trims selection whitespace", () => {
    const long = "word ".repeat(100);
    const a = captureAnchor(long, 0, long.length);
    expect(a.quote.length).toBeLessThanOrEqual(280);
    expect(a.suffix).toBe("");
    const t = captureAnchor("  hello world  ", 0, 15);
    expect(t.quote).toBe("hello world");
  });

  it("a selection past its record is clamped to the record text", () => {
    expect(clampOffsets(5, 999, 40)).toEqual({ s: 5, e: 40 });
    expect(clampOffsets(-3, 10, 40)).toEqual({ s: 0, e: 10 });
    expect(clampOffsets(50, 60, 40)).toEqual({ s: 40, e: 40 });
  });

  it("joins segments with a newline only where the block changes", () => {
    const p1 = {};
    const p2 = {};
    const d = buildDomain([
      { text: "one ", block: p1 },
      { text: "two", block: p1 },
      { text: "three", block: p2 },
    ]);
    expect(d.text).toBe("one two\nthree");
    expect(d.starts).toEqual([0, 4, 8]);
  });

  it("builds a request with anchor, kind, lens and reader", () => {
    const r = buildRequest({
      slot: "clarify",
      recordId: "c12",
      recordHash: "9f2c1a00",
      quote: "p95 stays under 200 ms",
      prefix: "cache first, so ",
      suffix: ".",
      text: "",
      lens: "po",
      reader: "blake",
    });
    expect(r).toEqual({
      kind: "simplify",
      anchor: { recordId: "c12", quote: "p95 stays under 200 ms", prefix: "cache first, so ", suffix: ".", scope: "passage", recordHash: "9f2c1a00" },
      text: "",
      lens: "po",
      reader: "blake",
    });
  });

  it("detects an outdated ask on quote or hash mismatch", () => {
    const anchor = { recordId: "c1", quote: "stays under 200 ms", prefix: "", suffix: "", scope: "passage" as const, recordHash: "aaaa" };
    expect(isOutdated("p95 stays under 200 ms", anchor, "aaaa")).toBe(false);
    expect(isOutdated("p95 stays under 300 ms", anchor, "aaaa")).toBe(true);
    expect(isOutdated("p95 stays under 200 ms", anchor, "bbbb")).toBe(true);
    expect(isOutdated("anything", { ...anchor, quote: "" }, "bbbb")).toBe(true);
    expect(isOutdated("anything", { ...anchor, quote: "" }, "aaaa")).toBe(false);
  });

  it("embeds as self-contained plain JS", () => {
    const src = coreSource();
    expect(src).not.toMatch(/\bexport\b|\bimport\b/);
    const fn = new Function(`${src}; return {scopeOf, locateQuote, buildRequest};`)();
    expect(fn.scopeOf("a b")).toBe("term");
    expect(fn.locateQuote("x y z", "y", "", "")).toEqual({ start: 2, end: 3 });
  });
});

const SRC = `---
title: T
sections:
  - {id: a, title: Alpha}
---

:::claim{id=c1 section=a audience=po,eng depth=summary}
Reads hit the cache.
:::

:::evidence{id=e1 section=a for=c1 audience=po,eng}
Evidence text.
:::

:::claim{id=c2 section=a audience=eng depth=detail}
Eng only.
:::
`;
const { doc } = parseDoc(SRC, "t.md");

describe("render hooks for asks", () => {
  it("writes a data-hash on every built record, stable and body-dependent", () => {
    const eng = renderLens(doc, "eng");
    const hashes = [...eng.matchAll(/data-record-id="([^"]+)"[^>]*data-hash="([0-9a-f]{8})"/g)];
    expect(hashes.map((m) => m[1])).toEqual(["c1", "c2", "e1"].sort((a, b) => eng.indexOf(`"${a}"`) - eng.indexOf(`"${b}"`)));
    expect(new Set(hashes.map((m) => m[2])).size).toBe(3);
    expect(renderLens(doc, "eng")).toBe(eng);
    const changed = parseDoc(SRC.replace("Reads hit the cache.", "Reads hit the disk."), "t.md").doc;
    expect(renderLens(changed, "eng")).not.toContain(hashes.find((m) => m[1] === "c1")![2]);
  });

  it("gives each record an Ask button and no ask cards or marks at build time", () => {
    const po = renderLens(doc, "po");
    expect(po.match(/class="ask-rec"/g)).toHaveLength(2);
    expect(po).not.toContain("<mark");
    expect(po).not.toContain('class="query"');
  });

  it("the page carries the popup, live region, jump list script and the not-running path", () => {
    const page = renderDoc(doc);
    expect(page).toContain('id="ask-pop"');
    expect(page).toContain('role="toolbar"');
    // Buttons come from the registry, and free text is always offered.
    for (const k of ASK_KINDS) expect(page).toContain(`data-slot="${k.id}"`);
    expect(page).toContain('data-slot="more"');
    expect(page).toContain('id="ask-text"');
    expect(ASK_KINDS.every((k) => k.id && k.label && typeof k.stub === "boolean")).toBe(true);
    expect(page).toContain('aria-live="polite"');
    expect(page).toContain("mark");
    expect(page).toContain("data-ask");
    // With no server the question actions are off and say what they need; nothing is an error.
    expect(page).toContain('<p class="pop-hint" id="ask-hint" hidden>Questions need <code>docto serve</code>.');
    expect(page).not.toContain("server is not running");
    expect(page).toContain("function applyAsks()");
    expect(page).toContain("function locateQuote(");
    expect(page).toContain("applyAsks();\n}");
    expect(page).not.toContain("/*ASK*/");
  });

  it("the inlined viewer script parses", () => {
    const page = renderDoc(doc);
    const m = /<script type="module">([\s\S]*)<\/script>/.exec(page)!;
    expect(() => new Function(m[1]!)).not.toThrow();
  });

  it("re-applies asks after every lens switch", () => {
    const page = renderDoc(doc);
    const apply = page.slice(page.indexOf("function applyLens()"));
    expect(apply.slice(0, apply.indexOf("\n}\n"))).toContain("applyAsks()");
  });
});
