// Reader view (slice 3a): teaser, read line, confidence ring, contradictions, the Summary read.
// The client scripts are executed against the fake DOM, not grepped.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { DEPTH_JS, renderDoc, renderLens } from "../src/render.js";
import { READ_JS, READER_SCRIPT, TEASER_MIN, claimConfidence, confidenceHtml, confidenceLabel, plainText, wordCount } from "../src/reader.js";
import { setAttr } from "../src/edit.js";
import { authorScript } from "../src/author-client.js";
import { Doc, El, FakeStorage, h } from "./fake-dom.js";

const LONG = "Checkout holds a seat for ten minutes and the bank approval step can take longer than that, so a buyer who is slow to approve pays for a seat that the system has already released and sold to someone else in the queue behind them, which is the whole problem in one sentence.";
const CSV = "```csv\nweek,n\nw1,3\nw2,9\n```";

function doc(body: string, front = "sections:\n  - id: s\n    title: Section\n  - id: t\n    title: Other\n") {
  const res = parseDoc(`---\ntitle: T\n${front}---\n\n${body}\n`, "t.md");
  expect(res.errors).toEqual([]);
  return res.doc;
}
const chart = (id = "ch", extra = "") => `:::chart{id=${id} section=s kind=bar x=week y=n unit=orders caption="Orders a week" status=approved${extra}}\n${CSV}\n:::`;
const rec = (html: string, id: string) => new RegExp(`<details class="rec[^>]*data-record-id="${id}"[^>]*>`).exec(html)?.[0] ?? "";

describe("wordCount and plainText", () => {
  it("counts the words a reader reads, not the markup", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("one two  three\nfour")).toBe(4);
    expect(wordCount("See [the claim](#c-one) and **bold** `code`.")).toBe(6);
    expect(wordCount("- a list\n- of items\n\n> quoted")).toBe(5);
    expect(wordCount("text\n\n```js\nconst a = 1; // not prose\n```\nmore")).toBe(2);
  });
  it("gives plain text for the teaser: link targets and marks gone, tags kept as text", () => {
    expect(plainText("A [link](https://example.com/x) and *stars*")).toBe("A link and stars");
    expect(plainText('<img src=x onerror="alert(1)"> hi')).toBe('<img src=x onerror="alert(1)"> hi');
  });
});

describe("teaser markup", () => {
  it("a long claim in a section with a visual gets a one-line teaser with its word count", () => {
    const html = renderLens(doc(`:::claim{id=c1 section=s depth=summary}\n${LONG}\n:::\n\n${chart()}`), "po");
    expect(LONG.length).toBeGreaterThan(TEASER_MIN);
    expect(rec(html, "c1")).toContain('data-tz="1"');
    expect(rec(html, "ch")).toContain('data-vis="1"');
    const m = /<p class="tz"><button type="button" class="tz-btn" aria-expanded="false" aria-controls="([^"]+)" data-n="(\d+)"><span class="tz-t">([^<]*)<\/span><span class="tz-n">Show (\d+) words<\/span><\/button><\/p><div class="body" id="([^"]+)">/.exec(html);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(m![5]);
    expect(Number(m![2])).toBe(wordCount(LONG));
    expect(m![4]).toBe(m![2]);
    expect(m![3]!.startsWith("Checkout holds a seat")).toBe(true);
    // The full text is still in the page: the teaser only folds it.
    expect(html).toContain("which is the whole problem in one sentence.");
  });
  it("evidence under the claim and a section summary are teased too; short text is not", () => {
    const d = doc(
      `:::summary{id=s1 section=s lens=po audience=po}\n${LONG}\n:::\n\n:::summary{id=s2 section=t lens=po audience=po}\nShort.\n:::\n\n` +
      `:::claim{id=c1 section=s}\nShort claim.\n:::\n\n:::evidence{id=e1 section=s for=c1 src=x}\n${LONG}\n:::\n\n${chart()}\n\n:::claim{id=c2 section=t}\nElsewhere.\n:::`);
    const html = renderLens(d, "po");
    expect(rec(html, "e1")).toContain('data-tz="1"');
    expect(rec(html, "s1")).toContain('data-tz="1"');
    expect(rec(html, "c1")).not.toContain("data-tz");
    expect(rec(html, "s2")).not.toContain("data-tz");
  });
  it("no visual in the section, no teaser", () => {
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${chart().replace("section=s", "section=t")}`), "po");
    expect(html).not.toContain("tz-btn");
    expect(rec(html, "c1")).not.toContain("data-tz");
  });
  it("a visual the lens does not carry does not count", () => {
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${chart("ch", " audience=eng")}`), "po");
    expect(html).not.toContain("tz-btn");
  });
  it("never hides a decision, risk, conflict or problem behind a teaser", () => {
    const d = doc(
      `:::problem{id=p1 section=s source=slack}\n${LONG}\n:::\n\n:::claim{id=c1 section=s}\nA.\n:::\n\n:::claim{id=c2 section=s}\nB.\n:::\n\n` +
      `:::decision{id=d1 section=s date=2026-12-01 source=verbal}\n${LONG}\n:::\n\n:::risk{id=r1 section=s}\n${LONG}\n:::\n\n` +
      `:::conflict{id=x1 section=s between=c1,c2}\n${LONG}\n:::\n\n:::goal{id=g1 section=s}\n${LONG}\n:::\n\n${chart()}`);
    for (const lens of ["po", "eng", "vis"] as const) {
      const html = renderLens(d, lens);
      expect(html).not.toContain("tz-btn");
      for (const id of ["p1", "d1", "r1", "x1"]) expect(rec(html, id)).not.toContain("data-tz");
    }
  });
  it("hostile text is escaped in the teaser line", () => {
    const evil = `<img src=x onerror="alert(1)"> "quoted" & <script>alert(2)</script> [x](javascript:alert(3)) ${LONG}`;
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${evil}\n:::\n\n${chart()}`), "po");
    const line = /<span class="tz-t">([^<]*)<\/span>/.exec(html)![1]!;
    expect(line).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).not.toContain("<script>alert(2)");
    expect(html).not.toMatch(/<img[^>]*onerror/);
    expect(html).not.toMatch(/href="\s*javascript:/i);
    expect(line).not.toContain("javascript:");
  });
  it("keeps the depth keys, data-hash and the Visual lens order", () => {
    const d = doc(`:::claim{id=c1 section=s depth=summary}\n${LONG}\n:::\n\n${chart()}`);
    const vis = renderLens(d, "vis");
    expect(vis.indexOf('data-record-id="ch"')).toBeLessThan(vis.indexOf('data-record-id="c1"'));
    expect(rec(vis, "ch")).toMatch(/ open>$/);
    expect(rec(renderLens(d, "po"), "c1")).toMatch(/data-depth="summary"[^>]*data-hash="[0-9a-f]{8}" open>/);
    const page = renderDoc(d);
    expect(page).toContain('"loupe-depth:"');
    expect(page).toContain('content="img-src data:"');
  });
});

const plan = new Function(`${DEPTH_JS}${READ_JS}; return {secPlan};`)() as {
  secPlan: (recs: Record<string, unknown>[], sw: boolean, level: string) => { hidden: boolean; teased: boolean }[];
};

describe("secPlan: teaser", () => {
  const recs = [
    { id: "c1", depth: "summary", type: "claim", tz: true, par: "" },
    { id: "ch", depth: "detail", type: "chart", vis: true, par: "" },
    { id: "c2", depth: "detail", type: "claim", tz: true, par: "" },
    { id: "c3", depth: "detail", type: "claim", par: "" },
  ];
  it("All shows full text", () => {
    expect(plan.secPlan(recs, true, "all").map((p) => p.teased)).toEqual([false, false, false, false]);
  });
  it("Detail folds long text behind the visual", () => {
    expect(plan.secPlan(recs, true, "detail").map((p) => p.teased)).toEqual([true, false, true, false]);
  });
  it("Summary with the visual hidden by the depth leaves the text open: a teaser needs its visual on screen", () => {
    const p = plan.secPlan(recs, true, "summary");
    expect(p.map((x) => x.hidden)).toEqual([false, true, true, true]);
    expect(p[0]!.teased).toBe(false);
  });
  it("a visual nested under a hidden record does not count", () => {
    const nested = [
      { id: "c1", depth: "summary", type: "claim", tz: true, par: "" },
      { id: "c2", depth: "detail", type: "claim", par: "" },
      { id: "f1", depth: "summary", type: "figure", vis: true, par: "c2" },
    ];
    expect(plan.secPlan(nested, true, "summary")[0]!.teased).toBe(false);
    expect(plan.secPlan(nested, true, "detail")[0]!.teased).toBe(true);
  });
});

/** A section in the fake DOM, shaped like the renderer's output. */
function recEl(id: string, attrs: Record<string, string>, ...kids: El[]): El {
  return h("details", { class: "rec", "data-record-id": id, "data-depth": "detail", "data-type": "claim", ...attrs },
    h("summary", {}, h("span", { class: "rtitle" }, id)), h("div", { class: "rbody" }, ...kids));
}
const tz = (n: number) => h("p", { class: "tz" }, h("button", { class: "tz-btn", "aria-expanded": "false", "data-n": String(n) }, h("span", { class: "tz-t" }, "First line"), h("span", { class: "tz-n" }, `Show ${n} words`)));

export function readerPage(sections: El[], opts: { width?: number; lens?: string; templates?: Record<string, El[]> } = {}) {
  const document = new Doc();
  const main = h("main", { id: "doc", "data-lens": opts.lens ?? "po" }, ...sections);
  const line = h("p", { id: "readline" });
  document.body.append(line, main);
  const storage = new FakeStorage();
  const said: string[] = [];
  const api = new Function("document", "main", "localStorage", "say", "matchMedia", "reducedMotion", "setTimeout", "levelOf",
    `${DEPTH_JS}${READ_JS}${READER_SCRIPT}\nreturn {readerDepth,readSync};`)(
    document, main, storage, (t: string) => { said.push(t); }, () => ({ matches: false }), () => true, (fn: () => void) => { fn(); },
    (sec: El) => sec.getAttribute("data-level") ?? "all",
  ) as { readerDepth: (sec: El, level: string, sw: boolean) => void; readSync: () => void };
  return { document, main, line, storage, said, ...api };
}

describe("teaser in the page", () => {
  const section = () => h("section", { class: "doc-section", "data-section": "s" },
    recEl("c1", { "data-tz": "1", "data-depth": "summary" }, tz(49), h("div", { class: "body" }, "long text")),
    recEl("ch", { "data-vis": "1", "data-type": "chart", "data-depth": "summary" }));
  it("collapses at Summary and Detail, not at All", () => {
    const sec = section();
    const p = readerPage([sec]);
    const c1 = sec.querySelector('[data-record-id="c1"]') as El;
    p.readerDepth(sec, "all", true);
    expect(c1.getAttribute("data-tzc")).toBeNull();
    for (const lv of ["summary", "detail"]) {
      p.readerDepth(sec, lv, true);
      expect(c1.getAttribute("data-tzc")).toBe("1");
      expect(c1.querySelector(".tz-btn")!.getAttribute("aria-expanded")).toBe("false");
    }
    p.readerDepth(sec, "all", true);
    expect(c1.getAttribute("data-tzc")).toBeNull();
  });
  it("the button expands in place and back, and nothing is stored", async () => {
    const sec = section();
    const p = readerPage([sec]);
    p.readerDepth(sec, "summary", true);
    const c1 = sec.querySelector('[data-record-id="c1"]') as El;
    const btn = c1.querySelector(".tz-btn") as El;
    await btn.fire("click");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(c1.getAttribute("data-tzc")).toBe("0");
    expect(btn.querySelector(".tz-n")!.textContent).toBe("Hide text");
    // A depth change keeps what the reader opened.
    p.readerDepth(sec, "detail", true);
    expect(c1.getAttribute("data-tzc")).toBe("0");
    await btn.fire("click");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(c1.getAttribute("data-tzc")).toBe("1");
    expect(btn.querySelector(".tz-n")!.textContent).toBe("Show 49 words");
    expect(p.storage.writes).toEqual([]);
    expect(p.storage.keys()).toEqual([]);
  });
});

const read = new Function(`${DEPTH_JS}${READ_JS}; return {readCount, readLine};`)() as {
  readCount: (items: Record<string, unknown>[]) => { shown: number; total: number; words: number; visuals: number; minutes: number };
  readLine: (c: unknown, short: boolean) => string;
};

describe("readCount", () => {
  const text = (w: number, more: Record<string, unknown> = {}) => ({ shown: true, open: true, type: "claim", w, tw: 5, ...more });
  it("counts blocks on screen and rounds the minutes up", () => {
    const c = read.readCount([text(200), text(1), text(500, { shown: false })]);
    expect(c).toEqual({ shown: 2, total: 3, words: 201, visuals: 0, minutes: 2 });
  });
  it("a closed record counts its title row, a teased one its teaser line", () => {
    expect(read.readCount([text(400, { open: false })]).words).toBe(5);
    expect(read.readCount([text(400, { teased: true, zw: 12 })]).words).toBe(12);
  });
  it("an open drawing is 15 seconds, a closed one is not", () => {
    const fig = { shown: true, open: true, type: "chart", w: 0, tw: 3 };
    expect(read.readCount([fig, fig, fig, fig]).minutes).toBe(1);
    expect(read.readCount([fig, fig, fig, fig, { ...fig, type: "figure" }]).minutes).toBe(2);
    expect(read.readCount([{ ...fig, open: false }])).toMatchObject({ visuals: 0, words: 3 });
    // An impact tile and an options table are read as words, not looked at for 15 seconds.
    expect(read.readCount([{ ...fig, type: "impact", w: 9 }])).toMatchObject({ visuals: 0, words: 9 });
  });
  it("nothing on screen is 0 min, anything is at least 1", () => {
    expect(read.readCount([]).minutes).toBe(0);
    expect(read.readCount([text(1)]).minutes).toBe(1);
    expect(read.readCount([{ shown: true, open: true, type: "claim" }])).toMatchObject({ words: 0, minutes: 1 });
  });
  it("writes the long and the short line", () => {
    const c = { shown: 19, total: 29, minutes: 4 };
    expect(read.readLine(c, false)).toBe("Showing 19 of 29 blocks, about 4 min");
    expect(read.readLine(c, true)).toBe("19 of 29 blocks, ~4 min");
  });
});

describe("read line in the page", () => {
  it("the renderer writes the counts on every record and one line under the header", () => {
    const d = doc(`:::claim[Lead]{id=c1 section=s depth=summary}\n${LONG}\n:::\n\n${chart()}\n\n:::impact{id=i1 section=s who="Buyers hit" count=4 unit=orders}\n:::`);
    const html = renderLens(d, "po");
    expect(rec(html, "c1")).toContain(`data-w="${wordCount(LONG) + 1}" data-tw="1" data-zw="`);
    expect(rec(html, "ch")).toContain('data-w="3" data-tw="3"');
    expect(rec(html, "i1")).toContain('data-w="5"');
    const page = renderDoc(d);
    expect(page.match(/id="readline"/g)).toHaveLength(1);
    expect(page).toContain('<p class="slugline" id="slugline"><span id="slug-lens"></span><span class="rl" id="readline" aria-live="polite"></span></p>');
  });
  it("updates when the depth changes and when a teaser opens", async () => {
    const sec = h("section", { class: "doc-section", "data-section": "s" },
      recEl("c1", { "data-tz": "1", "data-depth": "summary", "data-w": "390", "data-tw": "20", "data-zw": "30", open: "" }, tz(390), h("div", { class: "body" }, "long")),
      recEl("ch", { "data-vis": "1", "data-type": "chart", "data-depth": "summary", "data-w": "4", "data-tw": "4", open: "" }),
      recEl("c2", { "data-depth": "detail", "data-w": "600", "data-tw": "10" }));
    const p = readerPage([sec]);
    const [c1, , c2] = sec.querySelectorAll(".rec") as [El, El, El];
    p.readerDepth(sec, "all", true); p.readSync();
    // 390 + 4 + 10 title words = 404 words, one drawing: 121 s + 15 s, so 3 min.
    expect(p.line.querySelector(".rl-long")!.textContent).toBe("Showing 3 of 3 blocks, about 3 min");
    expect(p.line.querySelector(".rl-short")!.textContent).toBe("3 of 3 blocks, ~3 min");
    c2.hidden = true;
    p.readerDepth(sec, "summary", true); p.readSync();
    expect(p.line.querySelector(".rl-long")!.textContent).toBe("Showing 2 of 3 blocks, about 1 min");
    await (c1.querySelector(".tz-btn") as El).fire("click");
    expect(p.line.querySelector(".rl-long")!.textContent).toBe("Showing 2 of 3 blocks, about 3 min");
    expect(p.line.children).toHaveLength(2);
  });
  it("a record inside a hidden section or a hidden parent is not on screen", () => {
    const sec = h("section", { class: "doc-section", "data-section": "s" },
      recEl("c1", { "data-w": "10", open: "" }, h("div", { class: "evidence" }, recEl("e1", { "data-par": "c1", "data-w": "10", open: "" }))));
    const p = readerPage([sec]);
    p.readSync();
    expect(p.line.textContent).toContain("Showing 2 of 2 blocks");
    (sec.querySelector(".rec") as El).hidden = true;
    p.readSync();
    expect(p.line.textContent).toContain("Showing 0 of 2 blocks, about 0 min");
  });
});

describe("confidence ring", () => {
  const ev = (id: string, attrs = "src=export status=approved", claim = "c1") => `:::evidence{id=${id} section=s for=${claim} ${attrs}}\nA fact.\n:::`;
  const claim = (attrs = "") => `:::claim{id=c1 section=s${attrs}}\nA claim.\n:::`;
  const conf = (body: string) => {
    const d = doc(body);
    return claimConfidence(d, d.records.find((r) => r.id === "c1")!);
  };
  it("no evidence is an empty ring", () => {
    const c = conf(claim());
    expect(c).toEqual({ level: 0, evidence: 0, sourced: 0, disputed: 0, override: false });
    expect(confidenceLabel(c)).toBe("Confidence 0 of 5: no evidence yet");
    const html = confidenceHtml(c);
    expect(html).not.toContain("ring-v");
    expect(html).toContain('<span class="conf-n" aria-hidden="true">0</span>');
  });
  it("counts approved evidence that says where it comes from", () => {
    expect(conf([claim(), ev("e1")].join("\n\n")).level).toBe(3);
    expect(conf([claim(), ev("e1"), ev("e2", 'source="orders export" status=approved')].join("\n\n")).level).toBe(4);
    expect(conf([claim(), ev("e1"), ev("e2"), ev("e3", 'refs="github:a/b#1"')].join("\n\n")).level).toBe(5);
    expect(conf([claim(), ev("e1"), ev("e2"), ev("e3"), ev("e4"), ev("e5")].join("\n\n")).level).toBe(5);
  });
  it("evidence with no source, or not approved, is worth 1 in all", () => {
    expect(conf([claim(), ev("e1", "")].join("\n\n"))).toMatchObject({ level: 1, evidence: 1, sourced: 0 });
    expect(conf([claim(), ev("e1", "src=x status=draft"), ev("e2", "src=x status=pending")].join("\n\n"))).toMatchObject({ level: 1, evidence: 2, sourced: 0 });
    expect(conf([claim(), ev("e1"), ev("e2", "status=approved")].join("\n\n"))).toMatchObject({ level: 3, evidence: 2, sourced: 1 });
  });
  it("a conflict naming the claim or its evidence lowers it, never below 1", () => {
    const other = ":::claim{id=c2 section=s}\nOther.\n:::";
    const x = (id: string, a: string) => `:::conflict{id=${id} section=s between=${a},c2}\nThey disagree.\n:::`;
    const three = [claim(), ev("e1"), ev("e2"), ev("e3"), other];
    const c = conf([...three, x("x1", "e2")].join("\n\n"));
    expect(c).toEqual({ level: 4, evidence: 3, sourced: 3, disputed: 1, override: false });
    expect(confidenceLabel(c)).toBe("Confidence 4 of 5: 3 evidence, 1 disputed");
    expect(conf([...three, x("x1", "c1"), x("x2", "e1")].join("\n\n")).level).toBe(3);
    expect(conf([claim(), ev("e1", ""), other, x("x1", "c1"), x("x2", "e1")].join("\n\n")).level).toBe(1);
    // A conflict between two other records says nothing about this claim.
    expect(conf([...three, ":::claim{id=c3 section=s}\nThird.\n:::", ":::conflict{id=x1 section=s between=c2,c3}\nNo.\n:::"].join("\n\n")).disputed).toBe(0);
  });
  it("hidden evidence and hidden conflicts are not counted", () => {
    const c = conf([claim(), ev("e1"), ev("e2", "src=x status=approved visibility=hidden"), ":::claim{id=c2 section=s}\nOther.\n:::", ":::conflict{id=x1 section=s between=c1,c2 visibility=hidden}\nNo.\n:::"].join("\n\n"));
    expect(c).toMatchObject({ level: 3, evidence: 1, disputed: 0 });
  });
  it("the author can set it, and the tooltip says so", () => {
    const c = conf([claim(" confidence=2"), ev("e1"), ev("e2")].join("\n\n"));
    expect(c).toMatchObject({ level: 2, override: true });
    expect(confidenceLabel(c)).toBe("Confidence 2 of 5: set by the author (2 evidence)");
    expect(conf(claim(' confidence=""'))).toMatchObject({ level: 0, override: false });
  });
  it("a bad confidence on a claim is a parse error", () => {
    for (const v of ["0", "6", "high", "2.5", "-1", "<b>4</b>", "4 onmouseover=x"]) {
      const res = parseDoc(`---\ntitle: T\n---\n\n:::claim{id=c1 section=s confidence="${v}"}\nA claim.\n:::\n`, "t.md");
      expect(res.errors.map((e) => e.message), v).toEqual([`c1: confidence "${v}" must be a whole number from 1 to 5`]);
      expect(res.doc.records[0]!.confidence).toBeUndefined();
    }
  });
  it("renders on claims only, with the tooltip text, and an impact keeps its own ring", () => {
    const d = doc([claim(), ev("e1"), ":::risk{id=r1 section=s}\nA risk.\n:::", ':::impact{id=i1 section=s who=Buyers count=4 unit=orders confidence=2}\n:::'].join("\n\n"));
    const html = renderLens(d, "po");
    expect(html.match(/class="conf"/g)).toHaveLength(1);
    expect(html).toMatch(/data-record-id="c1"[^>]*><summary><span class="slug">.*?<\/span><span class="conf" role="img" aria-label="Confidence 3 of 5: 1 evidence" title="Confidence 3 of 5: 1 evidence" data-level="3">/);
    expect(html).toContain('stroke-dasharray="60 100"');
    expect(html).toContain('aria-label="Confidence 2 of 5"');
    expect(rec(html, "i1")).toContain('data-cf="2"');
    expect(rec(html, "c1")).not.toContain("data-cf");
    expect(rec(renderLens(doc(claim(" confidence=5")), "po"), "c1")).toContain('data-cf="5"');
  });
  it("set writes confidence on a claim or an impact, and refuses it elsewhere", () => {
    const src = `---\ntitle: T\n---\n\n${claim()}\n\n:::risk{id=r1 section=s}\nA risk.\n:::\n\n:::impact{id=i1 section=s who=Buyers count=4 unit=orders}\n:::\n`;
    const a = setAttr(src, "t.md", { id: "c1", key: "confidence", value: "4" });
    expect(a.ok && a.source).toContain(":::claim{id=c1 section=s confidence=4}");
    const back = a.ok ? setAttr(a.source, "t.md", { id: "c1", key: "confidence", value: "" }) : a;
    expect(back.ok && parseDoc(back.source, "t.md").doc.records[0]!.confidence).toBeUndefined();
    const i = setAttr(src, "t.md", { id: "i1", key: "confidence", value: "3" });
    expect(i.ok && parseDoc(i.source, "t.md").doc.records[2]!.impact?.confidence).toBe(3);
    const bad = setAttr(src, "t.md", { id: "c1", key: "confidence", value: "9" });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.join()).toMatch(/must be a whole number from 1 to 5/);
    const no = setAttr(src, "t.md", { id: "r1", key: "confidence", value: "3" });
    expect(!no.ok && no.errors.join()).toBe('cannot set "confidence" on r1: it is a risk, and confidence belongs to a claim or impact');
  });
  it("the author toolbar offers it on claims and impacts", () => {
    const js = authorScript();
    expect(js).toContain('propose("set",{id,key:"confidence",value:cs.value})');
    expect(() => new Function(js)).not.toThrow();
  });
});
