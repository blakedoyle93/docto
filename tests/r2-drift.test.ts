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
