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
