// The calm reader (docs/design/2026-12-07-evidence-and-readability.md): quiet source chips, no approval stamp in the
// body, labels only where the type changes what you do, no ring unless the number is low, one left edge.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { slackQuoteHtml } from "../src/slack.js";
import { parseHtml, type El } from "./fake-dom.js";
import { honestPage } from "./honest-page.js";
import { CALM_SRC } from "./calm-fixture.js";

const doc = () => { const r = parseDoc(CALM_SRC, "calm.md"); if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("; ")); return r.doc; };
const lens = (l: "po" | "eng" | "vis") => parseHtml(renderLens(doc(), l));
const rec = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`)!;
const summary = (root: El, id: string) => rec(root, id).children[0]!;
const body = (root: El, id: string) => rec(root, id).children.find((c) => c.classList.contains("rbody"))!;
const page = () => renderDoc(doc(), undefined, { simple: true });
const css = () => /<style>([\s\S]*?)<\/style>/.exec(page())![1]!;

describe("type labels only where the type changes what you do", () => {
  it("claim, evidence, problem, summary, chart carry no visible type label; decision and risk do", () => {
    const po = lens("po");
    for (const id of ["c-ev", "e-one", "p-seats", "s-lede", "ch-rate"]) expect(summary(po, id).querySelector(".chip"), id).toBeNull();
    expect(summary(po, "d-wait").querySelector(".chip")!.textContent).toBe("Decision");
    // The section is called Risks: a label that says Risk would repeat it.
    expect(summary(po, "r-avail").querySelector(".chip")).toBeNull();
  });
  it("a risk in a section that is not called risk keeps its label", () => {
    const d = parseDoc(CALM_SRC.replace("r-avail section=risks", "r-avail section=what"), "c.md").doc;
    expect(summary(parseHtml(renderLens(d, "po")), "r-avail").querySelector(".chip")!.textContent).toBe("Risk");
  });
  it("a record with nothing to say above its text is a quiet record", () => {
    const po = lens("po");
    expect(rec(po, "c-none").classList.contains("q")).toBe(true);
    expect(rec(po, "c-weak").classList.contains("q")).toBe(false);
    expect(rec(po, "d-wait").classList.contains("q")).toBe(false);
  });
});

describe("the problem card", () => {
  it("has no 'The customer's words' label and no empty Source pill", () => {
    const po = lens("po");
    expect(po.querySelector(".pq-k")).toBeNull();
    expect(po.textContent).not.toContain("customer’s words");
    expect(po.querySelector(".pq-src")).toBeNull();
  });
  it("a link or a named source still gets its pill", () => {
    const d = parseDoc(CALM_SRC.replace("source=other", "source=slack url=https://acme.slack.com/archives/C1/p2"), "c.md").doc;
    expect(parseHtml(renderLens(d, "po")).querySelector(".pq-src")!.textContent).toContain("Slack");
    const e = parseDoc(CALM_SRC.replace("source=other", "source=email"), "c.md").doc;
    expect(parseHtml(renderLens(e, "po")).querySelector(".pq-src")!.textContent).toBe("Email");
  });
  it("shows a Slack emoji code as the emoji, and leaves one it does not know, and code, alone", () => {
    expect(slackQuoteHtml("look :rotating_light: now")).toBe("<p>look \u{1F6A8} now</p>");
    expect(slackQuoteHtml("odd :not_an_emoji_x: stays")).toBe("<p>odd :not_an_emoji_x: stays</p>");
    expect(slackQuoteHtml("`:rotating_light:` in code")).toBe("<p><code>:rotating_light:</code> in code</p>");
    expect(lens("po").querySelector(".pq")!.textContent).toContain("\u{1F6A8}");
  });
  it("the card's own heading gap is spaced on the scale", () => {
    expect(css()).toMatch(/\.pq blockquote\{[^}]*margin:0/);
    expect(css()).toMatch(/\.pq-foot\{[^}]*\}|\.rbody \.pq-foot\{[^}]*margin:var\(--s3\) 0 0/);
  });
});

describe("approval stamp", () => {
  it("is not in a reader's page body at all, and nothing pulls the footer up over the block above", () => {
    const html = page();
    expect(html).not.toContain('<span class="appr">');
    expect(css()).not.toMatch(/\.rbody>\.rec-foot\{margin-top:-/);
  });
  it("an author page keeps the node (the author's menu reads it) and CSS hides it", () => {
    const html = renderDoc(doc(), { token: "t", base: "b" });
    expect(html).toContain('<span class="appr">Approved by Blake on 2026-12-07</span>');
    expect(html).toMatch(/html\[data-author\] \.rec-foot>\.appr[^{]*\{display:none/);
  });
  it("who and when are in a closed disclosure that only the Engineer lens draws", () => {
    const d = body(lens("eng"), "c-ev").querySelector("details.appr-d")!;
    expect(d.textContent).toContain("Approved by Blake on 2026-12-07");
    expect(d.hasAttribute("open")).toBe(false);
    // The markup is the same in every lens (a record is stored once); CSS shows it in the Engineer lens only.
    expect(css()).toMatch(/\.nosrc,\.appr-d\{display:none\}/);
    expect(css()).toMatch(/main\[data-lens="eng"\] \.appr-d\{display:block\}/);
  });
  it("the doc header says it once when every approved record has one approver", () => {
    const html = page();
    expect(html).toMatch(/<span class="doc-appr">Approved by Blake, 7 Dec 2026<\/span>/);
    const mixed = parseDoc(CALM_SRC.replace("approved_by=Blake approved_on=2026-12-07}\nWhen", "approved_by=Dana approved_on=2026-12-07}\nWhen"), "c.md").doc;
    expect(renderDoc(mixed, undefined, { simple: true })).not.toContain('<span class="doc-appr">');
  });
  it("Approved is never amber", () => {
    expect(css()).toMatch(/\.status-approved\{color:var\(--ink\)\}/);
  });
});

describe("sources chip and evidence", () => {
  it("a claim with approved evidence has a chip that names the count, controls its group and is off until the script runs", () => {
    const po = lens("po");
    const chip = body(po, "c-ev").children.find((c) => c.classList.contains("ev-chip"))!;
    expect(chip.textContent).toBe("2 sources");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(chip.hasAttribute("hidden")).toBe(true);
    const group = body(po, "c-ev").children.find((c) => c.classList.contains("evidence"))!;
    expect(chip.getAttribute("aria-controls")).toBe(group.getAttribute("id"));
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Sources for this claim");
    expect(group.hasAttribute("hidden")).toBe(false);
    expect(group.querySelectorAll(".rec").map((e) => e.getAttribute("data-record-id"))).toEqual(["e-one", "e-two"]);
  });
  it("pending evidence is a separate group, never inside the tucked one, and says pending in words", () => {
    const po = lens("po");
    const b = body(po, "c-ev");
    const pend = b.children.find((c) => c.classList.contains("ev-pending"))!;
    expect(pend.querySelector(".ev-pend-h")!.textContent).toBe("1 pending");
    expect(pend.querySelectorAll(".rec").map((e) => e.getAttribute("data-record-id"))).toEqual(["e-pend"]);
    expect(b.children.find((c) => c.classList.contains("evidence"))!.querySelector('[data-record-id="e-pend"]')).toBeNull();
    expect(pend.textContent).toContain("Pending review");
    expect(pend.hasAttribute("hidden")).toBe(false);
  });
  it("evidence with no source link says nothing about 'Source' and has no empty label", () => {
    const html = renderLens(doc(), "po");
    expect(html).not.toContain("ev-src-k");
  });
  it("a record with no evidence has no chip", () => {
    expect(body(lens("po"), "c-none").querySelector(".ev-chip")).toBeNull();
  });
  it("the page script keeps the chip honest: shown, counted, opened at All, tucked at Detail, pending always on screen", async () => {
    const p = honestPage(doc(), { level: "detail" });
    const chip = p.rec("c-ev")!.querySelector(".ev-chip")!;
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe("2 sources");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(p.shown()).toEqual(expect.not.arrayContaining(["e-one", "e-two"]));
    expect(p.shown()).toContain("e-pend");
    await p.click(chip);
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(p.shown()).toEqual(expect.arrayContaining(["e-one", "e-two", "e-pend"]));
    await p.click(chip);
    expect(p.shown()).not.toContain("e-one");
    await p.level("all");
    expect(p.rec("c-ev")!.querySelector(".ev-chip")!.getAttribute("aria-expanded")).toBe("true");
    expect(p.shown()).toEqual(expect.arrayContaining(["e-one", "e-two", "e-pend"]));
    await p.level("summary");
    expect(p.shown()).toContain("e-pend");
  });
});

describe("the ring and the No source marker", () => {
  it("PO: a strong claim has no ring; a weak one (1 or 2) does; a claim with nothing has none", () => {
    const po = lens("po");
    expect(summary(po, "c-ev").querySelector(".conf")).toBeNull();
    expect(summary(po, "c-weak").querySelector(".conf")!.getAttribute("data-level")).toBe("1");
    expect(summary(po, "c-none").querySelector(".conf")).toBeNull();
    expect(po.querySelector(".conf-l")).toBeNull();
  });
  it("a disputed claim keeps its ring whatever the number", () => {
    const src = CALM_SRC + `\n:::conflict{id=x1 section=what depth=summary between=c-ev,c-none status=approved}\nThey disagree.\n:::\n`;
    const po = parseHtml(renderLens(parseDoc(src, "c.md").doc, "po"));
    expect(summary(po, "c-ev").querySelector(".conf")!.classList.contains("conf-disputed")).toBe(true);
  });
  it("a claim with no evidence says No source, shown in the Engineer lens only", () => {
    expect(summary(lens("eng"), "c-none").querySelector(".nosrc")!.textContent).toBe("No source");
    expect(lens("eng").querySelectorAll(".nosrc")).toHaveLength(1);
    expect(css()).toMatch(/main\[data-lens="eng"\] \.nosrc\{display:inline\}/);
  });
});

describe("one left edge, one measure, one scale (stylesheet)", () => {
  it("type scale is DESIGN.md's 12/14/17/22/32/40 and body is 17px at 1.7", () => {
    const c = css();
    expect(c).toContain("--t1:12px;--t2:14px;--t3:17px;--t4:22px;--t5:32px;--t6:40px");
    expect(c).toMatch(/body\{[^}]*font:400 var\(--t3\)\/1\.7/);
    expect(c).toContain("--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px");
  });
  it("no 150px or 128px indent, text measure is 62ch", () => {
    const c = css();
    expect(c).not.toMatch(/padding-left:150px|padding-left:128px|calc\(150px/);
    expect(c).toMatch(/\.rbody\{[^}]*max-width:62ch/);
    expect(c).not.toContain("max-width:65ch;margin:0}");
  });
  it("evidence links break anywhere rather than run out of the column", () => {
    expect(css()).toMatch(/\.ev-src-l\{[^}]*overflow-wrap:anywhere/);
  });
  it("print shows the evidence and hides the chips", () => {
    expect(css()).toMatch(/@media print\{[^]*\.evidence\[data-chip\]\{display:block!important\}/);
  });
});
