// Round 1, batches A+B record fixes (docs/research/2026-12-11-iterative-review/review-AB-critic.md, items 1-6).
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { renderDoc } from "../src/render.js";
import { parseHtml, type El } from "./fake-dom.js";

const parse = (fm: string, body: string) => {
  const p = parseDoc(`---\ntitle: T\n${fm}sections:\n  - id: s\n    title: Sec\n  - id: t\n    title: Other\n---\n${body}`, "a.md");
  if (p.errors.length) throw new Error(p.errors.map(formatError).join("\n"));
  return p.doc;
};
const reader = (fm: string, body: string) => parseHtml(renderDoc(parse(fm, body), undefined, { simple: true }));
const author = (fm: string, body: string) => parseHtml(renderDoc(parse(fm, body), { token: "t", base: "b" }));
const text = (e: El | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

const TRAIL = [
  `:::claim{id=c1 section=s status=approved}\nTen minutes is enough.\n:::`,
  `:::decision{id=d-a section=s date=2026-12-03 decided_by="Mara Okafor" source=meeting status=approved}\nHold for ten minutes.\n:::`,
  `:::decision{id=d-b section=s date=2026-12-05 decided_by="Priya Rao" source=slack url="https://acme.slack.com/archives/C1/p2" supersedes=d-a status=approved}\nHold for fifteen minutes, see [[c1]].\n:::`,
  `:::decision{id=d-c section=t date=2026-12-06 source=verbal state=proposed}\nTry twenty minutes.\n:::`,
  `:::decision{id=d-r section=t date=2026-12-07 decided_by="Sam" source=verbal state=rejected status=approved}\nNo hold at all.\n:::`,
].join("\n\n");
const SHARED = "shared: 2026-12-04\n";

describe("item 1: the trail is an index", () => {
  const root = reader(SHARED, TRAIL);
  const row = (id: string) => root.querySelector(`#trail [data-decision="${id}"]`)!;
  it("drops the Decision kicker; Proposed is a state word under the title like the others (R5-7)", () => {
    expect(root.querySelectorAll("#trail .tr-k")).toEqual([]);
    expect(text(row("d-c").querySelector(".tr-meta .dstate-proposed"))).toBe("Proposed");
  });
  it("says a state word only when it is not simply made: Superseded (with its day, beside the title), Rejected, Proposed", () => {
    // R4-3: one line for a replaced decision, "Superseded <day>" and the arrow to what replaced it; no second chip.
    expect(text(row("d-a").querySelector(".sup-w"))).toBe("Superseded 5 Dec");
    expect(row("d-a").querySelector(".dstate")).toBeNull();
    expect(text(row("d-r").querySelector(".dstate"))).toBe("Rejected");
    expect(row("d-b").querySelector(".dstate")).toBeNull();
    expect(text(row("d-c").querySelector(".dstate"))).toBe("Proposed");
  });
  it("the title is the jump link; no Open record, no N evidence, no 'decided'", () => {
    const a = row("d-b").querySelector("a.tr-t-a")!;
    expect(a.getAttribute("data-jump")).toBe("d-b");
    expect(a.getAttribute("href")).toBe("#rec-d-b");
    expect(root.querySelectorAll("#trail .tr-open")).toHaveLength(0);
    expect(root.querySelectorAll("#trail .tr-ev")).toHaveLength(0);
    expect(text(row("d-b"))).not.toMatch(/decided|evidence|Open record/);
    expect(text(row("d-b").querySelector(".tr-who"))).toBe("Priya Rao");
  });
  it("marks the decision that changes this doc, in words and with a filled dot", () => {
    expect(row("d-b").hasAttribute("data-changes")).toBe(true);
    expect(text(row("d-b").querySelector(".tr-chg"))).toBe("Changes this doc");
    expect(row("d-r").hasAttribute("data-changes")).toBe(false);
  });
  it("counts once, on the Doc shared row, with no intro paragraph", () => {
    expect(root.querySelector("#trail .trail-lede")).toBeNull();
    expect(root.querySelector("#trail .trail-n")).toBeNull();
    expect(text(root.querySelector("#trail .tr-base .tr-meta"))).toBe("Everything below is dated after this: 2 decided, 1 still proposed.");
  });
  it("caps the list at the measure plus the date column", () => {
    const html = renderDoc(parse(SHARED, TRAIL), undefined, { simple: true });
    expect(html).toMatch(/\.trail\{[^}]*max-width:calc\(var\(--measure\) \+ 70px\)/);
  });
  it("keeps the author-only Not reviewed yet tag", () => {
    const body = TRAIL.replace('id=d-b section=s date=2026-12-05 decided_by="Priya Rao" source=slack url="https://acme.slack.com/archives/C1/p2" supersedes=d-a status=approved', 'id=d-b section=s date=2026-12-05 decided_by="Priya Rao" source=slack status=pending');
    expect(text(author(SHARED, body).querySelector('#trail [data-decision="d-b"] .dstate-pending'))).toBe("Not reviewed yet");
    expect(reader(SHARED, body).querySelector('#trail [data-decision="d-b"] .dstate-pending')).toBeNull();
  });
});

describe("item 2: no empty trail", () => {
  const BEFORE = TRAIL.replace(/date=2026-12-0[5-7]/g, "date=2026-12-01");
  it("a reader page draws no #trail when nothing is dated after the doc", () => {
    const html = renderDoc(parse(SHARED, BEFORE), undefined, { simple: true });
    expect(html).not.toContain('id="trail"');
    expect(html).not.toContain('class="has-trail"');
  });
  it("the author page keeps a bare #trail: no heading, the decisions for the form, no outline entry", () => {
    const root = author(SHARED, BEFORE);
    const tr = root.querySelector("#trail")!;
    expect(tr.classList.contains("trail-bare")).toBe(true);
    expect(tr.querySelector("h2")).toBeNull();
    expect(tr.getAttribute("aria-label")).toBe("Log a decision");
    expect(JSON.parse(tr.getAttribute("data-decisions")!)).toHaveLength(4);
    const html = renderDoc(parse(SHARED, BEFORE), { token: "t", base: "b" });
    expect(html).toContain('#trail:not(.trail-bare)');
    expect(html).toContain('trh=tr&&tr.querySelector("h2")');
  });
  it("an author page with no decisions at all still gets the bare trail", () => {
    const root = author("", `:::claim{id=c1 section=s}\nx\n:::`);
    expect(root.querySelector("#trail.trail-bare")).not.toBeNull();
  });
  it("the quick-log rests as one 'Log a decision' fold at any decision count, labels sentence case 14px", () => {
    const html = renderDoc(parse("", `:::claim{id=c1 section=s}\nx\n:::`), { token: "t", base: "b" });
    expect(html).toContain('const fold=auEl("details",{class:"qlog"},auEl("summary",{text:"Log a decision"}));');
    expect(html).not.toContain("if(decs.length<2)return null;");
    expect(html).toMatch(/\.qlog>summary\{[^}]*min-height:44px/);
    expect(html).toMatch(/\.qlog label\{[^}]*font:600 var\(--t2\)/);
    expect(html).not.toMatch(/\.qlog label\{[^}]*uppercase/);
  });
  it("a doc with no doc date still draws its dated decisions for a reader", () => {
    expect(reader("", TRAIL).querySelector("#trail h2")).not.toBeNull();
  });
});

describe("item 3: the decision record puts the statement first", () => {
  const root = author(SHARED, TRAIL);
  const rec = (id: string) => root.querySelector(`#rec-${id}`)!;
  it("the statement comes before one meta line; the replacing record's line keeps Replaces, the replaced one says it in its title row", () => {
    const rbody = rec("d-a").querySelector(".rbody")!;
    const kids = rbody.children.map((c) => c.getAttribute("class") ?? "");
    expect(kids.indexOf("body")).toBeLessThan(kids.indexOf("dec-meta"));
    expect(rec("d-a").querySelectorAll(".dec-meta .tr-meta")).toHaveLength(1);
    const a = text(rec("d-a").querySelector(".dec-meta"));
    expect(a).toContain("3 Dec 2026");
    expect(a).toContain("Mara Okafor");
    expect(a).not.toContain("decided");
    // R4-3: the replaced record rests as one line that says the state and the replacement; its meta line does not repeat them.
    expect(a).not.toMatch(/Superseded|Replaced by/);
    const sum = rec("d-a").querySelector("summary")!;
    expect(text(sum.querySelector(".sup-w"))).toBe("Superseded 5 Dec");
    expect(text(sum.querySelector(".sup-to"))).toMatch(/replaced by Hold for fifteen minutes/);
    expect(text(rec("d-b").querySelector(".dec-meta"))).toMatch(/Replaces “Hold for ten minutes/);
  });
  it("a superseded strike is graphite, never red, in all three places", () => {
    const html = renderDoc(parse(SHARED, TRAIL), { token: "t", base: "b" });
    // In the record it is the title that is struck (R4-3); the body under it is graphite, not struck.
    expect(html).toMatch(/\.rec\[data-dstate="superseded"\]>summary \.rtitle\{[^}]*text-decoration-color:var\(--graphite\)/);
    expect(html).toMatch(/\.why-i\[data-state="superseded"\] h3\{[^}]*text-decoration-color:var\(--graphite\)/);
    expect(html).toMatch(/\.tr-t s\{[^}]*text-decoration-color:var\(--graphite\)/);
    expect(html).not.toMatch(/superseded[^{]*\{[^}]*text-decoration-color:var\(--red\)/);
  });
  it("no rail note for a same-section partner; a cross-section partner keeps it", () => {
    for (const id of ["d-a", "d-b"]) expect(rec(id).querySelector(`.rail a[data-jump="${id === "d-a" ? "d-b" : "d-a"}"]`)).toBeNull();
    const cross = author("", [
      `:::decision{id=d-y section=s date=2026-12-03 source=meeting status=approved}\nOld plan.\n:::`,
      `:::decision{id=d-x section=t date=2026-12-05 source=meeting supersedes=d-y status=approved}\nNew plan.\n:::`,
    ].join("\n\n"));
    expect(cross.querySelector('#rec-d-x .rail a[data-jump="d-y"]')).not.toBeNull();
  });
});

describe("item 4: the conflict record puts its finding first", () => {
  const CF = (extra = "", sec = "s") => [
    `:::claim{id=c-a section=s status=approved}\nA hold lasts ten minutes.\n:::`,
    `:::claim{id=c-b section=s status=approved}\nBank approval takes fifteen.\n:::`,
    `:::claim{id=c-h section=s visibility=hidden status=approved}\nSecret side.\n:::`,
    `:::conflict{id=x1 section=${sec} between=c-a,c-b status=approved${extra}}\nThe hold runs out first.\n:::`,
  ].join("\n\n");
  it("finding, then one Between line linking both sides, no boxes and no vs", () => {
    const rec = author("", CF()).querySelector("#rec-x1")!;
    const kids = rec.querySelector(".rbody")!.children.map((c) => c.getAttribute("class") ?? "");
    expect(kids.indexOf("body")).toBeLessThan(kids.indexOf("conflict"));
    expect(text(rec.querySelector("p.conflict"))).toBe("Between “A hold lasts ten minutes.” and “Bank approval takes fifteen.”");
    expect(rec.querySelectorAll(".conflict a.cf-t[data-jump]").map((a) => a.getAttribute("data-jump"))).toEqual(["c-a", "c-b"]);
    expect(rec.querySelector(".cf-vs")).toBeNull();
  });
  it("a hidden side reads 'a record not shown here' and leaks nothing", () => {
    // The parser flags a hidden side, but the page must still hold up if one slips through (tests/conflict.test.ts).
    const html = renderDoc(parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: Sec\n---\n${CF().replace("between=c-a,c-b", "between=c-a,c-h")}`, "a.md").doc, { token: "t", base: "b" });
    const rec = parseHtml(html).querySelector("#rec-x1")!;
    expect(text(rec.querySelector("p.conflict"))).toBe("Between “A hold lasts ten minutes.” and a record not shown here");
    expect(rec.querySelector(".cf-side.cf-out")).not.toBeNull();
    expect(html).not.toContain("Secret side");
  });
  it("the state word always shows: 'Conflict, open', or 'Open' under a Conflicts heading", () => {
    expect(text(author("", CF()).querySelector("#rec-x1 .chip"))).toBe("Conflict, open");
    expect(text(author("", CF(" resolved=resolved note=\"Hold raised to 15.\"")).querySelector("#rec-x1 .chip"))).toBe("Conflict, resolved");
    const sec = parseHtml(renderDoc(parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: Conflicts\n---\n${CF()}`, "a.md").doc, { token: "t", base: "b" }));
    expect(text(sec.querySelector("#rec-x1 .chip"))).toBe("Open");
  });
  it("keeps the resolution note; the amber rule only while open", () => {
    const res = author("", CF(" resolved=resolved note=\"Hold raised to 15.\"")).querySelector("#rec-x1")!;
    expect(text(res.querySelector(".cx-note"))).toBe("Hold raised to 15.");
    expect(res.getAttribute("data-cstate")).toBe("resolved");
    expect(author("", CF()).querySelector("#rec-x1")!.getAttribute("data-cstate")).toBe("open");
    expect(renderDoc(parse("", CF()), { token: "t", base: "b" })).toMatch(/\.rec\[data-type="conflict"\]\[data-cstate="open"\]>\.rbody>\.body\{[^}]*box-shadow:inset 2px 0 0 var\(--k-conflict\)/);
  });
  it("no rail notes when the conflict and both sides share a section; across sections they stay", () => {
    const same = author("", CF());
    for (const id of ["x1", "c-a", "c-b"]) expect(same.querySelector(`#rec-${id} .rail`), id).toBeNull();
    const cross = author("", CF("", "t"));
    expect(cross.querySelector('#rec-x1 .rail a[data-jump="c-a"]')).not.toBeNull();
    expect(cross.querySelector('#rec-c-a .rail a[data-jump="x1"]')).not.toBeNull();
  });
});

describe("item 5: a claim's confidence and Changed link sit on its source line, in words", () => {
  const BODY = (attrs = "", ev = true) =>
    [
      `:::claim{id=c-low section=s confidence=2 status=approved${attrs}}\nBank approval can take up to 15 minutes.\n:::`,
      ev ? `:::evidence{id=e1 section=s for=c-low src="Paywell SCA timing guide" status=approved}\nUp to 15 minutes.\n:::` : "",
      `:::decision{id=d1 section=t date=2026-12-05 decided_by="Priya Rao" source=meeting changes=c-low status=approved}\nRenew by 15.\n:::`,
    ].join("\n\n");
  it("the chip, its group and the rest of the line share one wrapper (reader.ts finds the group from the chip's parent)", () => {
    const rec = author("", BODY()).querySelector("#rec-c-low")!;
    const wrap = rec.querySelector(".src-wrap")!;
    expect(wrap.children.map((c) => c.getAttribute("class"))).toEqual(["ev-chip", "src-line src-tail", "evidence"]);
    expect(text(wrap.querySelector(".src-tail"))).toMatch(/Confidence 2 of 5/);
  });
  it("the ring and the Changed link leave the summary row", () => {
    const sum = author("", BODY()).querySelector("#rec-c-low > summary")!;
    expect(sum.querySelector(".conf")).toBeNull();
    expect(sum.querySelector(".chg")).toBeNull();
  });
  it("a claim with no source says so on the same line", () => {
    const rec = author("", BODY("", false)).querySelector("#rec-c-low")!;
    const line = rec.querySelector("div.src-line")!;
    expect(text(line.querySelector(".nosrc"))).toBe("No source");
    expect(line.querySelector(".conf-w")).not.toBeNull();
    expect(rec.querySelector("summary .nosrc")).toBeNull();
  });
  it("Changed is plain graphite words, not an uppercase pill", () => {
    const css = renderDoc(parse("", BODY()), { token: "t", base: "b" });
    const rule = css.match(/\n\.chg\{[^}]*\}/)![0];
    expect(rule).toContain("color:var(--graphite)");
    // r2-drift 1 took uppercase off every label, so there is nothing left to undo here.
    expect(rule).not.toContain("text-transform");
    expect(rule).toContain("border:0");
  });
});

describe("item 6: link refs are words, and one or two links fold nothing", () => {
  const C = (refs: string, ev = false, extra = "") =>
    [
      `:::claim{id=c1 section=s status=approved refs="${refs}"${extra}}\nThe hold is ten minutes.\n:::`,
      ev ? `:::evidence{id=e1 section=s for=c1 src="config" status=approved}\nTTL=600\n:::` : "",
    ].join("\n\n");
  it("one or two links and no evidence: no chip, no group, the links sit on the source line", () => {
    const rec = reader("", C("github:acme/app#12 notion:https://www.notion.so/acme/Hold-rules-1a2b")).querySelector("#rec-c1")!;
    expect(rec.querySelector(".ev-chip")).toBeNull();
    expect(rec.querySelector(".evidence")).toBeNull();
    const links = rec.querySelectorAll(".src-line > a.ref");
    expect(links.map(text)).toEqual(["GitHub acme/app#12", "Notion page"]);
    expect(links[1]!.getAttribute("href")).toBe("https://www.notion.so/acme/Hold-rules-1a2b");
  });
  it("evidence or a third link keeps the fold", () => {
    expect(reader("", C("github:acme/app#12", true)).querySelector("#rec-c1 .ev-chip")).not.toBeNull();
    const three = "github:acme/app#12 github:acme/app#13 slack:https://acme.slack.com/archives/C1/p2";
    expect(reader("", C(three)).querySelector("#rec-c1 .ev-chip")).not.toBeNull();
  });
  it("a ticket keeps its kind, key and status spans, the space between kind and key, and its stale check", () => {
    const tk = "ticket:linear:ENG-412@https://linear.app/acme/issue/ENG-412";
    const html = renderDoc(parse("refs-stale-days: 14\n", C(tk, false, ' ticket-status="In progress" refs-checked=2026-11-01')), undefined, { simple: true, today: "2026-12-11" });
    const a = parseHtml(html).querySelector("#rec-c1 .src-line a.ref-ticket")!;
    expect(text(a.querySelector(".ref-k"))).toBe("Linear");
    expect(text(a.querySelector(".tk-id"))).toBe("ENG-412");
    expect(text(a)).toMatch(/^Linear ENG-412/);
    const st = a.querySelector(".tk-st")!;
    expect(text(st)).toBe("In progress, checked 1 Nov, 40 days ago");
    expect(st.classList.contains("tk-old")).toBe(true);
  });
  it("no pill: no 999px radius and no uppercase on refs", () => {
    const css = renderDoc(parse("", C("github:acme/app#12")), undefined, { simple: true });
    const rule = css.match(/\na\.ref\{[^}]*\}/)![0];
    expect(rule).toContain("border-radius:0");
    expect(css).not.toMatch(/\.ref-k\{[^}]*uppercase/);
  });
  it("a decision's source is the ticket key or the kind of page, the URL in href and title", () => {
    const D = (url: string) => `:::decision{id=d1 section=s date=2026-12-03 decided_by="Mara" source=slack url="${url}" status=approved}\nHold for ten.\n:::`;
    const chip = (url: string) => reader("", D(url)).querySelector("#rec-d1 a.src-chip")!;
    expect(text(chip("https://acme.slack.com/archives/C04/p17"))).toBe("Slack thread");
    expect(text(chip("https://acme.atlassian.net/browse/CHK-431"))).toBe("CHK-431");
    expect(text(chip("https://www.notion.so/acme/Roadmap-1a2b"))).toBe("Notion page");
    expect(text(chip("https://github.com/acme/app/pull/9"))).toBe("GitHub pull request");
    expect(chip("https://acme.slack.com/archives/C04/p17").getAttribute("title")).toBe("https://acme.slack.com/archives/C04/p17");
    expect(chip("https://acme.slack.com/archives/C04/p17").querySelector(".src-l")).toBeNull();
  });
});
