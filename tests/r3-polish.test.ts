// Round 3 polish (LEDGER R3-F, lane r3-polish): one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = (f: string) => readFileSync(`src/${f}`, "utf8");
/** Every CSS rule `selector{body}` in a source file whose selector holds :focus-visible. */
const focusRules = (text: string) => [...text.matchAll(/([^{}`]*:focus-visible[^{}`]*)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

describe("1. focus rings are brand pink, never the old blue pencil (DESIGN.md Rules: Focus)", () => {
  it("no :focus-visible rule in ask, author, elements or playback draws with var(--blue)", () => {
    for (const f of ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts"]) {
      const blue = focusRules(src(f)).filter((r) => /var\(--blue\)/.test(r.body)).map((r) => `${f}: ${r.sel}`);
      expect(blue).toEqual([]);
    }
  });
  it("every pink focus outline there is 2px", () => {
    for (const f of ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts"]) {
      const bad = focusRules(src(f)).filter((r) => /outline:[^;}]*var\(--brand-pink\)/.test(r.body) && !/outline:2px solid var\(--brand-pink\)/.test(r.body)).map((r) => `${f}: ${r.sel}`);
      expect(bad).toEqual([]);
    }
  });
});

const OWNED = ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts", "reader.ts", "decisions-view.ts", "code-block.ts", "guide-client.ts", "graph-view.ts", "start-page.ts", "mock-view.ts", "diagram.ts", "flow-layout.ts"];

describe("2. no tracking on labels and buttons (DESIGN.md Tokens: sentence case, no tracking)", () => {
  it("no positive letter-spacing in any file this lane owns (nav-client.ts and render.ts belong to r2-chrome)", () => {
    const hits = OWNED.flatMap((f) => [...src(f).matchAll(/letter-spacing:\s*\+?\.?0*[.]?[1-9][^;}]*/g)].filter((m) => !/^letter-spacing:\s*-/.test(m[0])).map((m) => `${f}: ${m[0]}`));
    expect(hits).toEqual([]);
  });
});

import { READER_CSS } from "../src/reader.js";
import { PLAYBACK_CSS } from "../src/playback.js";
import { MOCK_CSS } from "../src/mock-view.js";

describe("3. one chevron rule for every fold row (DESIGN.md Folds: one disclosure glyph, drawn in reader.ts)", () => {
  const GLYPH = /([^{}]*)\{[^{}]*border-width:0 1\.5px 1\.5px 0[^{}]*rotate\(-45deg\)/g;
  it("the step-list fold row draws no chevron of its own; reader.ts's one rule covers it, shut and open", () => {
    expect([...PLAYBACK_CSS.matchAll(GLYPH)]).toEqual([]);
    expect([...MOCK_CSS.matchAll(GLYPH)]).toEqual([]);
    const rules = [...READER_CSS.matchAll(GLYPH)].map((m) => m[1].trim());
    expect(rules.length).toBe(1);
    expect(rules[0]).toContain(".pb-fold>summary");
    expect(READER_CSS).toMatch(/:is\([^)]*\.pb-fold\[open\]>summary[^)]*\)::before\{transform:rotate\(45deg\)\}/);
  });
});

import { parseDoc } from "../src/parse.js";
import { mockHtml } from "../src/mock-view.js";
import { parseHtml } from "./fake-dom.js";

describe("4. a mock's step list folds like a flow's: a closed Steps · N row under the mock (P4)", () => {
  const md = `---\ntitle: T\nsections: [{id: s, title: S}]\n---\n:::mock{id=m1 section=s caption="Sign in flow" start=login}\n\`\`\`screen login\n<h1>Sign in</h1><button data-go="home">Go</button>\n\`\`\`\n\`\`\`screen home\n<h1>Home</h1>\n\`\`\`\n\`\`\`screen out\n<h1>Out</h1>\n\`\`\`\n:::\n`;
  it("the same details.pb-fold markup as a flow, closed, holding the ol; the caption above it shows the step", () => {
    const root = parseHtml(mockHtml(parseDoc(md, "a.md").doc.records[0]!));
    const fold = root.querySelector("figure.mock > details.pb-fold")!;
    expect(fold).not.toBeNull();
    expect(fold.hasAttribute("open")).toBe(false);
    expect(fold.querySelector("summary")!.textContent).toBe("Steps · 3");
    expect(fold.querySelector("ol.mock-steps")).not.toBeNull();
    expect(root.querySelector("figure.mock > ol.mock-steps")).toBeNull();
    const live = root.querySelector("figure.mock > p.mock-live")!;
    expect(live.getAttribute("class")).toBe("mock-live");
    expect(live.nextElementSibling).toBe(fold);
  });
  it("open in print and with script off (the playback rule, which the page always carries)", () => {
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^}]*\.pb-fold::details-content\{content-visibility:visible/);
  });
});

describe("5. at 390 a drawn record's frame is as wide on the reader page as on the author's (P18, P19)", () => {
  it("the reader's phone gutter for the floating mark (render.ts) is given back to every drawn figure", () => {
    expect(READER_CSS).toMatch(/@media \(max-width:699px\)\{html:not\(\[data-author\]\) \.rec>\.rbody>figure\{margin-right:-44px\}\}/);
  });
});
