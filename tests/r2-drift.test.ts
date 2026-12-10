// Lane r2-drift: small drift fixes from the 2026-12-11 iterative review (LEDGER lines 32 and 85, round 3).
import { describe, it, expect } from "vitest";
import { READER_CSS } from "../src/reader.js";
import { TRAIL_CSS } from "../src/decisions-view.js";
import { CHANGELOG_CSS } from "../src/changelog-view.js";
import { CODE_CSS } from "../src/code-block.js";
import { AUTHOR_CSS } from "../src/author-client.js";
import { ASK_CSS } from "../src/ask-client.js";
import { GUIDE_CSS } from "../src/guide-client.js";

// Rules whose selector names a label or chip (not a button), with any tracking above zero.
const LABELS = /(^|[\s,>.])(src-k|dstate|tu-k|tr-k|tr-was|why-ev-k|why-ev-s|chgl|chlog-k|cx-vs|cx-chip|conf-l|ev-src-k|ev-src-flag|sec-more|cb-head|cb-note|au-cs|au-lbl|sg-cap)\b|\.au-bar>b|\.au-panel label|\.query header/;

describe("1. sentence case: no uppercase labels or chips (DESIGN.md, P2)", () => {
  const sheets = { READER_CSS, TRAIL_CSS, CHANGELOG_CSS, CODE_CSS, AUTHOR_CSS, ASK_CSS, GUIDE_CSS };
  for (const [name, css] of Object.entries(sheets)) {
    it(`${name} has no text-transform:uppercase`, () => {
      expect(css).not.toMatch(/text-transform:\s*uppercase/);
    });
    it(`${name} labels and chips carry no tracking`, () => {
      const bad = css.split("}").filter((r) => {
        const [sel = "", body = ""] = r.split("{").slice(-2);
        return LABELS.test(sel) && /letter-spacing:\s*\.\d/.test(body);
      });
      expect(bad).toEqual([]);
    });
  }
});

import { SCHEMA_CSS } from "../src/schema-view.js";
describe("2. schema Changes row at 390 reads '~ total, changed' (LEDGER line 85)", () => {
  it("under 700px a folded column name chip has no right padding before the comma", () => {
    const narrow = SCHEMA_CSS.slice(SCHEMA_CSS.indexOf("@media (max-width:699px){"));
    const rule = narrow.slice(0, narrow.indexOf("\n}\n")).split("\n").find((l) => l.includes(".sch-c:has(+.sch-mi)")) ?? "";
    expect(rule).toMatch(/padding:0[;}]/);
    expect(rule).toMatch(/background:none/);
  });
});

describe("3. .sec-more: a target of 24px or more where it is a control, no visual growth", () => {
  const rule = (sel: string) => READER_CSS.split("\n").find((l) => l.startsWith(sel + "{")) ?? "";
  it("the box stays 30px; its ::after hit area makes the target 44px (measured 42px in Chrome, above 24px)", () => {
    const box = Number(/min-height:(\d+)px/.exec(rule(".sec-more"))?.[1]);
    const inset = /inset:-(\d+)px 0/.exec(rule(".sec-more::after"));
    expect(box).toBe(30);
    expect(rule(".sec-more")).toMatch(/position:relative/);
    expect(inset).not.toBeNull();
    expect(box + 2 * Number(inset![1])).toBeGreaterThanOrEqual(44);
  });
});
