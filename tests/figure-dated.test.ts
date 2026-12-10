// A figure as a dated still: captured=YYYY-MM-DD and a design link (url=, https only). The day is filing (an approval
// stays), a new image is content (back to pending), and a capture older than refs-stale-days is called stale.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { renderDoc } from "../src/render.js";
import { addFigure, setAttr } from "../src/edit.js";
import { stillWords } from "../src/refresh.js";

const FILE = "/tmp/doc.md";
const doc = (attrs: string, fm = "") => `---\ntitle: T\n${fm}sections:\n  - id: a\n    title: A\n---\n\n:::figure{id=f1 section=a src="assets/a.png" alt="The frame" ${attrs}}\n:::\n`;
const fig = (attrs: string, fm = "") => {
  const p = parseDoc(doc(attrs, fm), FILE);
  return { ...p, rec: p.doc.records[0] };
};

describe("figure: captured and url are parsed", () => {
  it("reads a real day and an https link, and keeps them out of extra", () => {
    const { errors, rec } = fig('captured=2026-12-09 url="https://www.figma.com/design/abc/Checkout?node-id=1-2"');
    expect(errors).toEqual([]);
    expect(rec?.figure?.captured).toBe("2026-12-09");
    expect(rec?.figure?.url).toBe("https://www.figma.com/design/abc/Checkout?node-id=1-2");
    expect(rec?.extra).toEqual({});
  });
  it("refuses a day that is not real", () => {
    for (const bad of ["2026-02-30", "9 Dec", "2026-12-9", "20261209"]) expect(fig(`captured="${bad}"`).errors.map((e) => e.message).join(" ")).toMatch(/captured .* is not a real date/);
  });
  it("refuses a link that is not https, checked on the decoded value", () => {
    for (const bad of ["http://figma.com/x", "javascript:alert(1)", "&#106;avascript:alert(1)", "data:text/html,x", "//figma.com/x", "https://u:p@figma.com/x", "figma.com/x"]) {
      const { errors, rec } = fig(`url="${bad}"`);
      expect(errors.length, bad).toBeGreaterThan(0);
      expect(rec?.figure?.url, bad).toBeUndefined();
    }
  });
  it("a figure with neither is unchanged", () => {
    const { errors, rec } = fig("");
    expect(errors).toEqual([]);
    expect(rec?.figure).toEqual({ src: "assets/a.png", alt: "The frame", hotspots: [] });
  });
});

describe("figure: the caption line", () => {
  it("names the tool from the link's host", () => {
    expect(stillWords({ url: "https://www.figma.com/design/x", captured: "2026-12-09" })).toBe("Figma frame, captured 9 Dec 2026");
    expect(stillWords({ url: "https://www.loom.com/share/x", captured: "2026-12-09" })).toBe("Loom video, captured 9 Dec 2026");
    expect(stillWords({ url: "https://grafana.example.com/d/1", captured: "2026-12-09" })).toBe("Source, captured 9 Dec 2026");
    expect(stillWords({ captured: "2026-12-09" })).toBe("Captured 9 Dec 2026");
    expect(stillWords({ url: "https://figma.com/design/x" })).toBe("Figma frame");
    expect(stillWords({ url: "https://notfigma.com/design/x" })).toBe("Source");
    expect(stillWords({})).toBe("");
  });
  it("is a link to the design, with the day, and amber words once stale", () => {
    const src = doc('captured=2026-11-01 url="https://www.figma.com/design/abc"', "refs-stale-days: 14\n");
    const { doc: d } = parseDoc(src, FILE);
    const fresh = renderDoc(d, undefined, { today: "2026-11-05" });
    expect(fresh).toMatch(/<a class="fig-src" href="https:\/\/www\.figma\.com\/design\/abc" target="_blank" rel="noopener noreferrer">Figma frame, captured 1 Nov 2026<\/a>/);
    const old = renderDoc(d, undefined, { today: "2026-12-10" });
    expect(old).toMatch(/<a class="fig-src fig-old" [^>]*>Figma frame, captured 1 Nov 2026, 39 days ago<\/a>/);
  });
  it("without a link the day is plain text", () => {
    const { doc: d } = parseDoc(doc("captured=2026-12-09"), FILE);
    expect(renderDoc(d, undefined, { today: "2026-12-10" })).toMatch(/<span class="fig-src">Captured 9 Dec 2026<\/span>/);
  });
});

describe("figure: check warns figure-stale", () => {
  it("past refs-stale-days, not before, and not without today", () => {
    const { doc: d } = parseDoc(doc("captured=2026-11-01", "refs-stale-days: 14\n"), FILE);
    const rules = (today?: string) => lintDoc(d, today).filter((w) => w.rule === "figure-stale");
    expect(rules("2026-11-15")).toEqual([]);
    expect(rules("2026-11-16")).toHaveLength(1);
    expect(rules("2026-11-16")[0]?.message).toMatch(/f1: .*captured 2026-11-01, 15 days ago/);
    expect(rules()).toEqual([]);
  });
});

describe("figure: captured is filing, a new image is content", () => {
  const approved = doc("captured=2026-11-01 status=approved approved_by=Blake approved_on=2026-11-01");
  it("setting captured keeps the approval", () => {
    const res = setAttr(approved, FILE, { id: "f1", key: "captured", value: "2026-12-10" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const r = parseDoc(res.source, FILE).doc.records[0];
    expect(r?.status).toBe("approved");
    expect(r?.figure?.captured).toBe("2026-12-10");
    expect(r?.extra.approved_by).toBe("Blake");
  });
  it("setting url takes the approval back: it decides where readers are sent", () => {
    const res = setAttr(approved, FILE, { id: "f1", key: "url", value: "https://www.figma.com/design/abc" });
    expect(res.ok && parseDoc(res.source, FILE).doc.records[0]?.status).toBe("pending");
  });
  it("a new image takes the approval back", () => {
    const res = setAttr(approved, FILE, { id: "f1", key: "src", value: "assets/b.png" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const r = parseDoc(res.source, FILE).doc.records[0];
    expect(r?.status).toBe("pending");
    expect(r?.extra.approved_by).toBeUndefined();
  });
  it("a bad day or link is refused by set", () => {
    expect(setAttr(approved, FILE, { id: "f1", key: "captured", value: "tomorrow" }).ok).toBe(false);
    expect(setAttr(approved, FILE, { id: "f1", key: "url", value: "http://figma.com/x" }).ok).toBe(false);
  });
  it("add figure takes both and the record is pending", () => {
    const base = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n`;
    const res = addFigure(base, FILE, { section: "a", src: "assets/a.png", alt: "The frame", captured: "2026-12-09", url: "https://www.figma.com/design/abc" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const r = parseDoc(res.source, FILE).doc.records[0];
    expect(r?.status).toBe("pending");
    expect(r?.figure).toMatchObject({ captured: "2026-12-09", url: "https://www.figma.com/design/abc" });
  });
});
