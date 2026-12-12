// The calm reader (docs/design/2026-12-07-evidence-and-readability.md): quiet source chips, no approval stamp in the
// body, labels only where the type changes what you do, no ring unless the number is low, one left edge.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { slackQuoteHtml } from "../src/slack.js";
import { docPass } from "../src/pass.js";
import { approvalLine, docApprovalLine } from "../src/approval.js";
import { parseHtml, type El } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";
import "./fake-dom-shim.js"; // st-browser: fake-dom gap, see the file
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
    // r1 item 5: a weak claim's ring rides its source line now, so its summary row has nothing to say either.
    expect(rec(po, "c-weak").classList.contains("q")).toBe(true);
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
  // Re-pinned (r2-editing 11, 5b9ed78): the node is hidden by its own attribute now, not by a stylesheet rule.
  it("an author page keeps the node (the author's menu reads it), hidden", () => {
    const html = renderDoc(doc(), { token: "t", base: "b" });
    expect(html).toContain('<span class="appr" hidden>Approved by Blake on 2026-12-07</span>');
  });
  // Deleted (stale-tests pass): "who and when are in a closed disclosure that only the Engineer lens draws". The lenses
  // are gone and so is the reader's Approval fold (5b9ed78); a reader finds who approved on the id's hover title.
  it("a reader finds who approved a record on its id's hover title", () => {
    expect(summary(lens("po"), "c-ev").querySelector(".rid")!.getAttribute("title")).toBe("Approved by Blake on 2026-12-07");
    expect(lens("po").querySelector(".appr-d")).toBeNull();
  });
  it("the doc header says it once when every approved record has one approver", () => {
    // The fixture has one pending evidence item, so it says nothing; with that item approved the line comes back.
    // Re-pinned (R4-1, P25): the line is folded into the header's status slot's all-clear, "All N approved by NAME, DAY".
    const slot = (html: string) => parseHtml(html).querySelector("#doc-sl")?.textContent ?? "";
    expect(slot(page())).toBe("1 to review");
    const settled = parseDoc(CALM_SRC.replace("src=\"Support thread, 3 Aug\" status=pending", "src=\"Support thread, 3 Aug\" status=approved approved_by=Blake approved_on=2026-12-07"), "c.md").doc;
    expect(slot(renderDoc(settled, undefined, { simple: true }))).toBe("All 12 approved by Blake, 7 Dec 2026");
    const mixed = parseDoc(CALM_SRC.replace("approved_by=Blake approved_on=2026-12-07}\nWhen", "approved_by=Dana approved_on=2026-12-07}\nWhen"), "c.md").doc;
    expect(slot(renderDoc(mixed, undefined, { simple: true }))).not.toContain("approved by");
  });
  it("Approved is never amber", () => {
    expect(css()).toMatch(/\.status-approved\{color:var\(--ink\)\}/);
  });
});

describe("sources chip and evidence", () => {
  // Re-pinned: the chip names the first source and how many more ("logs.example.com +2"), and sits with its group in .src-wrap.
  it("a claim with evidence has a chip that names its sources, controls its group and is off until the script runs", () => {
    const po = lens("po");
    const chip = body(po, "c-ev").querySelectorAll(".src-wrap > .ev-chip")[0]!;
    expect(chip.textContent).toBe("logs.example.com +2");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(chip.hasAttribute("hidden")).toBe(true);
    const group = body(po, "c-ev").querySelectorAll(".src-wrap > .evidence")[0]!;
    expect(chip.getAttribute("aria-controls")).toBe(group.getAttribute("id"));
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Sources for this claim");
    expect(group.hasAttribute("hidden")).toBe(false);
    expect(group.querySelectorAll(".rec").map((e) => e.getAttribute("data-record-id"))).toEqual(["e-one", "e-two", "e-pend"]);
  });
  // Re-pinned (U2b, cb938ab): review state is the author's. On a reader's page pending evidence sits with the other
  // sources and carries no label; the separate group is only the author's, for evidence a conflict names.
  it("pending evidence is with the claim's other sources on a reader's page, with no review label of its own", () => {
    const po = lens("po");
    const b = body(po, "c-ev");
    expect(po.querySelector(".ev-pending")).toBeNull();
    expect(po.querySelector(".ev-pend-h")).toBeNull();
    const item = b.querySelectorAll(".src-wrap > .evidence")[0]!.querySelector('[data-record-id="e-pend"]')!;
    expect(item.querySelector(".status")).toBeNull();
    expect(item.textContent).not.toContain("review");
    // What is left to review is said once, in the header.
    expect(parseHtml(page()).querySelector("#doc-sl")!.textContent).toBe("1 to review");
  });
  it("evidence with no source link says nothing about 'Source' and has no empty label", () => {
    const html = renderLens(doc(), "po");
    expect(html).not.toContain("ev-src-k");
  });
  it("a record with no evidence has no chip", () => {
    expect(body(lens("po"), "c-none").querySelector(".ev-chip")).toBeNull();
  });
  // Re-pinned: the Summary/Detail/All levels are gone, so the chip is the one thing that opens and tucks the sources.
  it("the page script keeps the chip honest: shown, named, shut until pressed, and shut again on a second press", async () => {
    const p = wholePage(doc());
    const chip = p.rec("c-ev")!.querySelector(".ev-chip")!;
    const group = p.rec("c-ev")!.querySelector(".evidence")!;
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe("logs.example.com +2");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    // Shut is data-chip="1" (the stylesheet hides the group); the records stay in the page for print and for search.
    expect(group.getAttribute("data-chip")).toBe("1");
    await p.click(chip);
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(group.getAttribute("data-chip")).toBe("0");
    await p.click(chip);
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(group.getAttribute("data-chip")).toBe("1");
  });
});

describe("the ring and the No source marker", () => {
  it("PO: a strong claim has no ring; a weak one (1 or 2) does; a claim with nothing has none", () => {
    const po = lens("po");
    expect(summary(po, "c-ev").querySelector(".conf")).toBeNull();
    // r1 item 5: the ring sits on the source line, with its words, not in the summary row.
    expect(summary(po, "c-weak").querySelector(".conf")).toBeNull();
    expect(rec(po, "c-weak").querySelector(".src-line .conf")!.getAttribute("data-level")).toBe("1");
    expect(summary(po, "c-none").querySelector(".conf")).toBeNull();
    expect(po.querySelector(".conf-l")).toBeNull();
  });
  it("a disputed claim keeps its ring whatever the number", () => {
    const src = CALM_SRC + `\n:::conflict{id=x1 section=what depth=summary between=c-ev,c-none status=approved}\nThey disagree.\n:::\n`;
    const po = parseHtml(renderLens(parseDoc(src, "c.md").doc, "po"));
    expect(rec(po, "c-ev").querySelector(".src-line .conf")!.classList.contains("conf-disputed")).toBe(true);
  });
  // Re-pinned: no lenses. The marker is on the claim's source line, for every reader.
  it("a claim with no evidence says No source, on its source line", () => {
    expect(rec(lens("eng"), "c-none").querySelector(".src-line > .nosrc")!.textContent).toBe("No source");
    expect(lens("eng").querySelectorAll(".nosrc")).toHaveLength(1);
    expect(css()).not.toContain("data-lens");
  });
});

describe("one left edge, one measure, one scale (stylesheet)", () => {
  it("type scale is DESIGN.md's 12/14/17/22/32/40 and body is 17px at 1.6 (calm pass 2)", () => {
    const c = css();
    expect(c).toContain("--t1:12px;--t2:14px;--t3:17px;--t4:22px;--t5:32px;--t6:40px");
    expect(c).toMatch(/body\{[^}]*font:400 var\(--t3\)\/1\.6/);
    expect(c).toContain("--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px");
  });
  it("no 150px or 128px indent, text measure is 58ch via --measure", () => {
    const c = css();
    expect(c).not.toMatch(/padding-left:150px|padding-left:128px|calc\(150px/);
    expect(c).toContain("--measure:58ch");
    expect(c).toMatch(/\.rbody\{[^}]*max-width:var\(--measure\)/);
    expect(c).not.toContain("max-width:65ch;margin:0}");
  });
  it("evidence links break anywhere rather than run out of the column", () => {
    expect(css()).toMatch(/\.ev-src-l\{[^}]*overflow-wrap:anywhere/);
  });
  it("print shows the evidence and hides the chips", () => {
    expect(css()).toMatch(/@media print\{[^]*\.evidence\[data-chip\]\{display:block!important\}/);
  });
});

// Critic round: the approval wall. A reader of the calm view must be able to tell what nobody has approved.
describe("what is not approved is marked in every view", () => {
  const A = "status=approved approved_by=Blake approved_on=2026-12-07";
  const mk = (body: string) => `---\ntitle: Probe\nsections:\n  - id: s\n    title: Notes\n---\n\n${body}\n`;
  const D = (body: string) => { const r = parseDoc(mk(body), "p.md"); if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("; ")); return r.doc; };
  const ok = `:::claim{id=c-ok section=s depth=summary ${A}}\nApproved text.\n:::`;
  const pend = `:::claim{id=c-pend section=s depth=summary status=pending}\nPending text.\n:::`;
  const draft = `:::claim{id=c-draft section=s depth=summary status=draft}\nDraft text.\n:::`;
  const hiddenPend = `:::claim{id=c-hid section=s depth=summary status=pending visibility=hidden}\nHidden text.\n:::`;
  const modes: [string, (d: ReturnType<typeof D>) => string][] = [
    ["simple (docto serve read view)", (d) => renderDoc(d, undefined, { simple: true })],
    ["standalone share page", (d) => renderDoc(d, undefined, { simple: true, standalone: true })],
    ["full", (d) => renderDoc(d)],
    ["lens", (d) => renderLens(d, "po")],
  ];
  const statusOf = (html: string, id: string) => parseHtml(html).querySelector(`[data-record-id="${id}"]`)!.children[0]!.querySelector(".status");
  const slot = (html: string) => parseHtml(html).querySelector("#doc-sl")?.textContent ?? "";
  // Re-pinned (U2b, cb938ab; R4-1): review state is the author's. A reader's page says how much is left to review once,
  // in the header's status slot, and puts no word on the pending record; a draft still says Draft. The author's page
  // marks each pending record for a screen reader ("Not approved yet").
  for (const [name, draw] of modes) {
    it(`${name}: the header says how many are left to review, a draft says Draft, a pending or approved record says nothing on itself`, () => {
      const html = draw(D([ok, pend, draft].join("\n\n")));
      // renderLens draws the body alone: no header, so no slot to read.
      if (name !== "lens") expect(slot(html)).toMatch(/^\d to review/);
      expect(statusOf(html, "c-pend")).toBeNull();
      expect(statusOf(html, "c-draft")!.textContent).toBe("Draft");
      expect(statusOf(html, "c-ok")).toBeNull();
    });
    it(`${name}: the header says nothing about approval while any visible record is pending or draft`, () => {
      for (const extra of [pend, draft]) { const html = draw(D([ok, extra].join("\n\n"))); expect(html).not.toContain('class="doc-appr"'); expect(slot(html)).not.toContain("approved"); }
    });
  }
  it("the author's page marks a pending record for a screen reader, and only that one", () => {
    const html = renderDoc(D([ok, pend, draft].join("\n\n")), { token: "t", base: "b" });
    expect(statusOf(html, "c-pend")!.textContent).toBe("Not approved yet");
    expect(statusOf(html, "c-pend")!.classList.contains("vh")).toBe(true);
    expect(statusOf(html, "c-ok")).toBeNull();
  });
  it("the header line returns once every visible record is approved, and a hidden pending record does not block it", () => {
    expect(slot(renderDoc(D(ok), undefined, { simple: true }))).toBe("All 1 approved by Blake, 7 Dec 2026");
    expect(slot(renderDoc(D([ok, hiddenPend].join("\n\n")), undefined, { simple: true }))).toBe("All 1 approved by Blake, 7 Dec 2026");
  });
  it("mixed approvers: no line", () => {
    const d = D([ok, ok.replace("c-ok", "c-ok2").replace("Blake", "Dana")].join("\n\n"));
    expect(renderDoc(d, undefined, { simple: true })).not.toContain('class="doc-appr"');
    expect(slot(renderDoc(d, undefined, { simple: true }))).toBe("All 2 approved");
  });
  it("docPass (the share page's own entry) says what is left to review in the header", () => {
    const html = docPass(mk(pend), "p.md").html!;
    expect(slot(html)).toBe("1 to review");
    expect(html).not.toContain('class="doc-appr"');
  });
  it("the count is plain text in the markup, so it prints and shows without the script", () => {
    const html = renderDoc(D(pend), undefined, { simple: true });
    expect(html).toContain('<span class="sl-p">1 to review</span>');
    expect(css()).not.toMatch(/\.status[^{]*\{[^}]*display:none/);
  });
  // Re-pinned, and listed under "Calls to check": the claim's own "Evidence needs your review" mark is gone on both
  // pages (render.ts keeps it only for evidence a conflict names). The pending evidence is still counted in the header.
  it("an approved claim backed only by pending evidence: the header counts the evidence, in simple and full", () => {
    const ev = `:::evidence{id=e-p section=s for=c-ok depth=detail status=pending}\nPending evidence.\n:::`;
    for (const [name, draw] of modes) { const html = draw(D([ok, ev].join("\n\n"))); if (name !== "lens") expect(slot(html)).toBe("1 to review"); expect(statusOf(html, "c-ok")).toBeNull(); }
  });
});

describe("approver names are cleaned on read as on write", () => {
  const A = (n: string) => `status=approved approved_by="${n}" approved_on=2026-12-07`;
  const read = (name: string) => {
    const doc = { records: [{ status: "approved", visibility: "visible", extra: { approved_by: name, approved_on: "2026-12-07" } }] } as any;
    return { doc: docApprovalLine(doc, (d: string) => d), rec: approvalLine(doc.records[0]) };
  };
  it("drops a direction override and a control character", () => {
    expect(read("Bla‮ekab").doc).toBe("Approved by Blakeab, 2026-12-07".replace("Blakeab", "Blaekab"));
    expect(read("A\u0007B").doc).toBe("Approved by A B, 2026-12-07");
    expect(read("A\u0007B").rec).toBe("Approved by A B on 2026-12-07");
  });
  it("caps a 5,000 character name at 80", () => {
    const n = "x".repeat(5000);
    expect(read(n).doc).toBe(`Approved by ${"x".repeat(80)}, 2026-12-07`);
    expect(read(n).rec).toBe(`Approved by ${"x".repeat(80)} on 2026-12-07`);
  });
  it("the page never carries the raw override", () => {
    void A;
    const d = parseDoc(CALM_SRC, "c.md").doc;
    for (const r of d.records) if (r.extra?.approved_by) r.extra.approved_by = "Bla‮ekab";
    expect(renderDoc(d, undefined, { simple: true })).not.toContain("‮");
  });
});

describe("emoji shortcodes only where a code stands alone", () => {
  it("replaces at the start, after a space, after an opening bracket or quote", () => {
    expect(slackQuoteHtml(":fire: now")).toContain("\u{1F525}");
    expect(slackQuoteHtml("it is :fire:")).toContain("\u{1F525}");
    expect(slackQuoteHtml("(:fire:)")).toContain("\u{1F525}");
  });
  it("leaves ratios and key:value:key text alone", () => {
    expect(slackQuoteHtml("ratio 1:100:3")).toContain("1:100:3");
    expect(slackQuoteHtml("a:x:b")).toContain("a:x:b");
    expect(slackQuoteHtml("a:x:b")).not.toContain("❌");
  });
});

describe("author handle never sits on the id or the pulls", () => {
  // Re-pinned: the pulls register went with the lenses (S3a); the id still steps in.
  it("the id steps in by the 44px handle on an author page only", () => {
    const html = renderDoc(doc(), { token: "t", base: "b" });
    expect(html).toContain("html[data-author] .rec>summary>.rid{right:44px}");
    expect(html).not.toContain("summary>.pulls{right:44px}");
  });
});
