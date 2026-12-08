// Blake's showcase walkthrough (2026-12-08), groups A and B, the parts a string or a file can show. The browser half is
// in walkthrough-chrome.test.ts.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { chartHtml } from "../src/chart-view.js";
import { figureHtml } from "../src/intake-view.js";
import { statusLineHtml } from "../src/po-kit-view.js";

const FRONT = `---\ntitle: Holds\nsections:\n  - id: story\n    title: Story\n  - id: other\n    title: Other\n---\n\n`;

describe("A3 overlap: a figure spot in the lower half hangs its number below the spot", () => {
  it("y under 50% lifts the number; 50% and over drops it", () => {
    const src = FRONT + `:::figure{id=f1 section=story src=a.png alt="A"}\n22,38,Top\n50,82,Bottom\n:::\n`;
    const r = parseDoc(src, "d.md").doc.records[0]!;
    const html = figureHtml(r, { ok: true, mime: "image/png", bytes: 1, dataUri: "data:image/png;base64,AA" });
    expect(html).toMatch(/class="hs" style="left:22%;top:38%"/);
    expect(html).toMatch(/class="hs hs-dn" style="left:50%;top:82%"/);
  });
});

describe("A5 chart: each stacked column carries its layer values, so a hidden layer can close up", () => {
  it("data-vs on a stacked column and a stacked row", () => {
    const src = FRONT + `:::chart{id=ch section=story kind=stacked x=route y=card series="bank,wallet" unit="bookings"}\n\`\`\`csv\nroute,card,bank,wallet\nA,300,200,140\nB,400,50,160\n\`\`\`\n:::\n`;
    const html = chartHtml(parseDoc(src, "d.md").doc.records[0]!);
    expect(html).toContain('data-vs="300,200,140"');
    expect(html).toContain('data-vs="400,50,160"');
  });
});

describe("B labels", () => {
  const PEND = FRONT + `:::claim{id=c1 section=story status=pending}\nOne.\n:::\n\n:::claim{id=c2 section=story status=approved}\nTwo.\n:::\n`;
  it("review is said once in the doc head: Review N in the top bar, not again under the title or on the Menu", () => {
    const html = renderDoc(parseDoc(PEND, "d.md").doc);
    const head = html.slice(html.indexOf("<header"), html.indexOf("<main"));
    const text = head.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/pending/i);
    expect(text.match(/Review/g)).toHaveLength(1);
    expect(head).toMatch(/id="review-btn"[^>]*aria-label="Review: 1 record needs your review\. Go to the next one"/);
    expect(statusLineHtml(parseDoc(PEND, "d.md").doc, true)).toBe("");
  });
  it("the conflict count says what it means and goes to the conflict", () => {
    const src = FRONT + `:::claim{id=a section=story}\nA.\n:::\n\n:::claim{id=b section=story}\nB.\n:::\n\n:::conflict{id=x section=story between=a,b}\nThey disagree.\n:::\n`;
    const html = renderLens(parseDoc(src, "d.md").doc, "po");
    expect(html).toMatch(/<a class="sec-conf" href="#rec-x" data-jump="x" title="Two records here say different things[^"]*">1 conflict<\/a>/);
  });
  it("the chosen option is a rule, not a pink fill, and no key line explains it", () => {
    const src = FRONT + `:::options{id=o section=story chosen=B}\ncriteria: effort\nA | Wait | 1 day\nB | Renew | 5 days\n:::\n`;
    const html = renderDoc(parseDoc(src, "d.md").doc);
    expect(html).not.toContain("opt-key");
    expect(html).not.toContain("Marked row");
    expect(html).not.toMatch(/\.opt-on>\*\{background:var\(--wash\)\}/);
    expect(html).not.toMatch(/\[data-type="decision"\][^{]*>p:first-child\{[^}]*background:var\(--wash\)/);
  });
  it("the lens buttons carry a tooltip, not a hint line", () => {
    const html = renderDoc(parseDoc(PEND, "d.md").doc, { token: "t", base: "b" });
    expect(html).toMatch(/<label for="lens-in-po" title="[^"]+">/);
    expect(html).not.toMatch(/id="lens-help"/);
  });
});
