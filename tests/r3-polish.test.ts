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
