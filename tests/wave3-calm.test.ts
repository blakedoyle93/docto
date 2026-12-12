// Wave 3: the walkthrough's reading bugs. A highlighter that means something, a decision drawn once, the customer's
// bullets as a list, an options table sized by what is in it, and one date line that reads right.
import { describe, expect, it } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { slackQuoteHtml } from "../src/slack.js";
import { optionColumnWeights } from "../src/intake-view.js";

const HEAD = "---\ntitle: T\nsections:\n  - id: s\n    title: Section\n---\n\n";
const doc = (body: string) => { const r = parseDoc(HEAD + body, "d.md"); expect(r.errors).toEqual([]); return r.doc; };
const claim = (id: string, status: string) => `:::claim{id=${id} section=s status=${status} refs="github:a/b#1"}\nClaim ${id}.\n:::\n\n`;

describe("the pending-claim highlighter says something only when pending is the minority", () => {
  const marked = (html: string, id: string) => new RegExp(`data-record-id="${id}"[^>]*data-draft="1"`).test(html);
  it("an all-pending doc marks no claim", () => {
    const html = renderLens(doc(claim("c1", "pending") + claim("c2", "pending") + claim("c3", "pending")), "po");
    expect(["c1", "c2", "c3"].map((id) => marked(html, id))).toEqual([false, false, false]);
  });
  it("exactly half pending is not a minority", () => {
    const html = renderLens(doc(claim("c1", "pending") + claim("c2", "approved")), "po");
    expect(marked(html, "c1")).toBe(false);
  });
  it("one pending claim among approved ones is marked, and an approved one never is", () => {
    const html = renderLens(doc(claim("c1", "pending") + claim("c2", "approved") + claim("c3", "approved")), "po");
    expect([marked(html, "c1"), marked(html, "c2"), marked(html, "c3")]).toEqual([true, false, false]);
  });
  it("the rule keys on the mark, not on every pending claim", () => {
    const page = renderDoc(doc(claim("c1", "pending")));
    expect(page).toContain('.rec[data-status="pending"][data-type="claim"][data-draft]>.rbody');
    expect(page).not.toContain('.rec[data-status="pending"][data-type="claim"]>.rbody>.body>p:first-child{text-decoration');
  });
});

describe("a proposed decision says Proposed once", () => {
  const D = ":::decision{id=d1 section=s state=proposed by=Dana date=2026-12-01 source=verbal}\nRenew the hold.\n:::\n";
  it("the record carries the chip and no second state word", () => {
    const html = renderLens(doc(D), "po");
    const rec = html.slice(html.indexOf('data-record-id="d1"'), html.indexOf("</details>", html.indexOf('data-record-id="d1"')));
    expect(rec.match(/Proposed/g)?.length).toBe(1);
  });
  it("a made decision still says Made in its meta line", () => {
    const html = renderLens(doc(D.replace("state=proposed", "state=made")), "po");
    expect(html).toContain('<span class="dstate dstate-made">');
  });
});

describe("the one undated decision reads right", () => {
  // r1 item 2 (c13f9d5, P23): with nothing dated there is no trail to explain, so a reader gets no trail section at all
  // and the author a bare one that holds only "Log a decision". Beside a dated one, the undated one is said in the singular.
  it("alone: no empty trail for a reader, a bare one for the author", () => {
    const d = doc(":::decision{id=d1 section=s state=made}\nGo.\n:::\n");
    const html = renderDoc(d);
    expect(html).not.toContain('id="trail"');
    expect(html).not.toContain("no trail to draw");
    expect(renderDoc(d, { token: "t", base: "b" })).toContain('<section class="trail-sec trail-bare" id="trail" aria-label="Log a decision"');
  });
  it("beside a dated one: says it has no date, in the singular", () => {
    const html = renderDoc(doc(":::decision{id=d0 section=s state=made date=2026-12-01 source=verbal}\nWait.\n:::\n\n:::decision{id=d1 section=s state=made}\nGo.\n:::\n"));
    expect(html).toContain("1 more decision has no date, so it is not on the trail.");
    expect(html).not.toContain("has a date yet");
  });
});

describe("a problem's bullets are a list", () => {
  it("lines that start with - or * or a bullet become list items, the words around them stay paragraphs", () => {
    const h = slackQuoteHtml("Three things broke:\n- seats sold twice\n- refunds late\n* no email\n\nWe lost a week.");
    expect(h).toBe("<p>Three things broke:</p><ul class=\"pq-l\"><li>seats sold twice</li><li>refunds late</li><li>no email</li></ul><p>We lost a week.</p>");
  });
  it("a hyphen inside a line, a lone dash and a *bold* word are not bullets", () => {
    expect(slackQuoteHtml("well-known and - odd")).toBe("<p>well-known and - odd</p>");
    expect(slackQuoteHtml("-\n*bold* start")).toBe("<p>-<br><strong>bold</strong> start</p>");
  });
  it("is quick on a long run of dashes and newlines", () => {
    const t = Date.now();
    slackQuoteHtml("-\n".repeat(80_000));
    slackQuoteHtml("- ".repeat(80_000));
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe("the options table is sized by its content", () => {
  const O = (rows: string) => doc(`:::options{id=o1 section=s}\ncriteria: effort | risk\n${rows}\n:::\n`);
  it("weights follow the longest cell, within a floor and a ceiling, and add to 100", () => {
    const o = O("A | Short | 1 day | A very long risk sentence that wraps over many lines in a narrow column\nB | Tiny | 2 days | Low").records[0]!.options!;
    const w = optionColumnWeights(o);
    expect(w).toHaveLength(3);
    expect(w.reduce((a, b) => a + b, 0)).toBe(100);
    expect(w[2]).toBeGreaterThan(w[1]!);
    expect(w[2]).toBeGreaterThan(w[0]!);
    for (const x of w) expect(x).toBeGreaterThanOrEqual(10);
  });
  it("the table says so with a colgroup of whole percentages", () => {
    const html = renderLens(O("A | Short | 1 day | Long long long long long long\nB | Tiny | 2 days | Low"), "po");
    const cols = [...html.matchAll(/<col style="width:(\d+)%">/g)].map((m) => Number(m[1]));
    expect(cols).toHaveLength(3);
    expect(cols.reduce((a, b) => a + b, 0)).toBe(100);
  });
});
