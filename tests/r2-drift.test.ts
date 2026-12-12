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

describe("3. .sec-more: cut as dead in r2-chrome 11 (nothing in the page script unhid it)", () => {
  it("no .sec-more rule is left", () => {
    expect(READER_CSS).not.toContain(".sec-more");
  });
});

import { validatePatch } from "../src/server.js";
import { patchReview } from "../src/reviews.js";
import { askScript } from "../src/ask-client.js";
describe("4. a page resolve keeps the name (P15)", () => {
  it("validatePatch takes by with status resolved and patchReview stamps resolved_by", () => {
    const p = validatePatch({ status: "resolved", by: "Sam" });
    expect(p.ok && p.value).toMatchObject({ status: "resolved", resolvedBy: "Sam" });
    const cur = { id: "r1", kind: "comment", status: "pending", doc: "d.md" } as any;
    const out = patchReview(cur, (p as any).value, new Date("2026-12-11T10:00:00Z"));
    expect(out.ok && out.review).toMatchObject({ status: "resolved", resolved_by: "Sam", resolved_on: "2026-12-11T10:00:00.000Z" });
  });
  it("the name is cleaned, capped, and ignored on any other status", () => {
    const p = validatePatch({ status: "resolved", by: "Sa‮m\u0007" });
    expect(p.ok && (p.value as any).resolvedBy).toBe("Sam");
    expect(validatePatch({ status: "resolved", by: "x".repeat(65) }).ok).toBe(false);
    const q = validatePatch({ status: "pending", by: "Sam" });
    expect(q.ok && (q.value as any).resolvedBy).toBeUndefined();
    const r = validatePatch({ status: "resolved", by: "  " });
    expect(r.ok && (r.value as any).resolvedBy).toBeUndefined();
  });
  it("every resolve the page sends carries the name", () => {
    const js = askScript();
    expect(js).not.toMatch(/patch\(id,\{status:"resolved"\}\)/);
    expect(js).not.toMatch(/patch\(id,\{status:status\}\)/);
    expect((js.match(/status:status,by:me\(\)/g) ?? []).length).toBe(2);
    expect(js).toMatch(/patch\(id,\{status:"resolved",by:me\(\)\}\)/);
  });
});

import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
describe("5. the header says approved once (P25, Claude pick)", () => {
  const doc = (a: string, b: string) => `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s ${a}}\nOne.\n:::\n\n:::claim{id=c2 section=s ${b}}\nTwo.\n:::\n`;
  const head = (src: string) => { const h = renderDoc(parseDoc(src, "d.md").doc, undefined, { standalone: true }); return h.slice(0, h.indexOf('class="doc-section"')); };
  // R4-1 (12656dc): one status slot, one vocabulary. The one approver folds into the count ("All 2 approved by Sam, ..."),
  // so the header still says approved once.
  const said = (h: string) => (h.slice(h.indexOf("<body")).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]*>/g, " ").match(/approved/gi) ?? []).length;
  it("every record approved by one person: 'All 2 approved by Sam, ...', said once", () => {
    const h = head(doc("status=approved approved_by=Sam approved_on=2026-12-09", "status=approved approved_by=Sam approved_on=2026-12-10"));
    expect(h).toContain("All 2 approved by Sam, 10 Dec 2026");
    expect(said(h)).toBe(1);
  });
  it("approved by two people: no approver named, the status slot still says 'All 2 approved', once", () => {
    const h = head(doc("status=approved approved_by=Sam approved_on=2026-12-09", "status=approved approved_by=Dana approved_on=2026-12-10"));
    expect(h).not.toMatch(/approved by/i);
    expect(h).toContain("All 2 approved");
    expect(said(h)).toBe(1);
  });
});

import { readFileSync } from "node:fs";
describe("6. one review word: approved (P9)", () => {
  it("PLAN.md says the status line's all-clear the way the page does", () => {
    const plan = readFileSync(new URL("../docs/PLAN.md", import.meta.url), "utf8");
    expect(plan).not.toContain("All records reviewed");
    expect(plan).not.toContain('It never says "approved"');
    expect(plan).toContain('all shown counts zero reads "All records approved"');
  });
  it("po-kit-view.ts says approved, never signed off or reviewed, for the all-clear", () => {
    const src = readFileSync(new URL("../src/po-kit-view.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/signed off|sign off|All records reviewed/i);
  });
});
