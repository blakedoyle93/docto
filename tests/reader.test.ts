// Reader view (slice 3a): teaser, reading time, confidence ring, contradictions, sources chips. One view: no lenses,
// no depth levels, no Summary read (simple-by-default ruling). The client scripts run against the fake DOM, not grepped.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { READ_JS, READER_CSS, READER_SCRIPT, TEASER_MIN, clip, claimConfidence, confidenceHtml, confidenceLabel, contraButtonHtml, contraPanelHtml, contradictions, plainText, wordCount } from "../src/reader.js";
import { setAttr, settableKeys } from "../src/edit.js";
import { lintDoc } from "../src/lint.js";
import { authorScript } from "../src/author-client.js";
import { STORE_JS } from "../src/store-client.js";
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
    const m = /<p class="tz"><button type="button" class="tz-btn" aria-expanded="false" aria-controls="([^"]+)" data-n="(\d+)" aria-label="Show \d+ words" aria-describedby="tzt-[^"]+"><span class="tz-t" id="tzt-[^"]+">([^<]*)<\/span><span class="tz-n">Show (\d+) words<\/span><\/button><\/p><div class="body" id="([^"]+)">/.exec(html);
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
      `:::summary{id=s0 section=t lens=po audience=po}\nThe lede.\n:::\n\n:::summary{id=s1 section=s lens=po audience=po}\n${LONG}\n:::\n\n:::summary{id=s2 section=t lens=po audience=po}\nShort.\n:::\n\n` +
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
  it("a visual counts whatever its audience: the page is one view", () => {
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${chart("ch", " audience=eng")}`), "po");
    expect(html).toContain("tz-btn");
  });
  it("never hides a decision, risk, conflict or problem behind a teaser", () => {
    const d = doc(
      `:::problem{id=p1 section=s source=slack}\n${LONG}\n:::\n\n:::claim{id=c1 section=s}\nA.\n:::\n\n:::claim{id=c2 section=s}\nB.\n:::\n\n` +
      `:::decision{id=d1 section=s date=2026-12-01 source=verbal}\n${LONG}\n:::\n\n:::risk{id=r1 section=s}\n${LONG}\n:::\n\n` +
      `:::conflict{id=x1 section=s between=c1,c2}\n${LONG}\n:::\n\n:::goal{id=g1 section=s}\n${LONG}\n:::\n\n${chart()}`);
    const html = renderLens(d, "po");
    expect(html).not.toContain("tz-btn");
    for (const id of ["p1", "d1", "r1", "x1"]) expect(rec(html, id)).not.toContain("data-tz");
  });
  it("hostile text is escaped in the teaser line", () => {
    const evil = `<img src=x onerror="alert(1)"> "quoted" & <script>alert(2)</script> [x](javascript:alert(3)) ${LONG}`;
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${evil}\n:::\n\n${chart()}`), "po");
    const line = /<span class="tz-t"[^>]*>([^<]*)<\/span>/.exec(html)![1]!;
    expect(line).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).not.toContain("<script>alert(2)");
    expect(html).not.toMatch(/<img[^>]*onerror/);
    expect(html).not.toMatch(/href="\s*javascript:/i);
    expect(line).not.toContain("javascript:");
  });
  it("keeps the depth attribute, data-hash and the drawings-after-the-lead order; no depth is stored", () => {
    const d = doc(`:::claim{id=c1 section=s depth=summary}\n${LONG}\n:::\n\n${chart()}`);
    const html = renderLens(d, "po");
    expect(html.indexOf('data-record-id="c1"')).toBeLessThan(html.indexOf('data-record-id="ch"'));
    expect(rec(html, "ch")).toMatch(/ open>$/);
    expect(rec(html, "c1")).toMatch(/data-depth="summary"[^>]*data-hash="[0-9a-f]{8}" open>/);
    const page = renderDoc(d);
    expect(page).not.toContain('"docto-depth:"');
    expect(page).toMatch(/http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
  });
});

/** A section in the fake DOM, shaped like the renderer's output. */
function recEl(id: string, attrs: Record<string, string>, ...kids: El[]): El {
  return h("details", { class: "rec", "data-record-id": id, "data-depth": "detail", "data-type": "claim", ...attrs },
    h("summary", {}, h("span", { class: "rtitle" }, id)), h("div", { class: "rbody" }, ...kids));
}
const tz = (n: number) => h("p", { class: "tz" }, h("button", { class: "tz-btn", "aria-expanded": "false", "data-n": String(n) }, h("span", { class: "tz-t" }, "First line"), h("span", { class: "tz-n" }, `Show ${n} words`)));

interface PageOpts { extra?: El[]; /** Give the script a frame clock: callbacks wait in `frames` until the test runs them. */ raf?: boolean }

/** The page's own DOM helpers (render.ts), read from a built page so the harness runs what the page runs. */
const HELPERS = (() => {
  const html = renderDoc(doc(":::claim{id=c1 section=s}\nA.\n:::"));
  const own = /const own=\(o,k\)=>[^\n]*/.exec(html)![0];
  return [own, ...["setHid", "setAttr", "setText"].map((n) => new RegExp(`function ${n}\\(el,[^\\n]*`).exec(html)![0])].join("\n");
})();

/** The reader script running against a fake page. The viewer functions it calls are stand-ins that record the call. */
export function readerPage(sections: El[], opts: PageOpts = {}) {
  const document = new Doc();
  const main = h("main", { id: "doc" }, ...sections);
  const min = h("span", { id: "meta-min" });
  min.hidden = true;
  document.body.append(min, ...(opts.extra ?? []), main);
  const storage = new FakeStorage();
  const said: string[] = [];
  const calls: string[] = [];
  const wrote: string[] = [];
  const timers: (() => void)[] = [];
  const findRec = (id: string) => main.querySelector(`[data-record-id="${id.replace(/["\\]/g, "")}"]`);
  const env: Record<string, unknown> = {
    document: Object.assign(Object.create(document) as Doc, { title: "T · Doctopus" }), main, localStorage: storage, say: (t: string) => { said.push(t); }, reducedMotion: () => true,
    setTimeout: (fn: () => void) => { timers.push(fn); }, findRec,
    // revealRecord writes no history itself (the jump that called it does, once): a write here would show up in `wrote`.
    history: { pushState: (_s: unknown, _t: string, url: string) => { wrote.push(url); }, replaceState: (_s: unknown, _t: string, url: string) => { wrote.push(url); } },
    buildJump: () => { calls.push("buildJump"); }, graphDepth: () => { calls.push("graphDepth"); },
  };
  const frames: (() => void)[] = [];
  if (opts.raf) env.requestAnimationFrame = (fn: () => void) => { frames.push(fn); };
  const flush = () => { const n = frames.length; for (const f of frames.splice(0)) f(); return n; };
  const names = Object.keys(env);
  const api = new Function(...names, `${HELPERS}\n${STORE_JS}${READ_JS}${READER_SCRIPT}\nreturn {secSync,readSync,readItems,revealRecord,setApprovedOnly};`)(...names.map((k) => env[k])) as {
    secSync: (sec: El) => void; readSync: () => void; readItems: () => Record<string, unknown>[]; revealRecord: (id: string) => El | null; setApprovedOnly: (on: boolean) => void;
  };
  const flashed = () => main.querySelectorAll(".flash").map((e) => e.getAttribute("data-record-id"));
  /** What the page counts as on screen, by the page's own count. */
  const count = () => read.readCount(api.readItems());
  /** The page's first pass over a section (as at load), then the reading time. */
  const sync = (sec: El) => { api.secSync(sec); api.readSync(); };
  return { document, main, min, storage, said, calls, wrote, timers, frames, flush, flashed, count, sync, ...api };
}

const read = new Function(`${HELPERS}\n${READ_JS}; return {readCount};`)() as {
  readCount: (items: Record<string, unknown>[]) => { shown: number; total: number; words: number; visuals: number; minutes: number };
};

describe("teaser in the page", () => {
  const section = () => h("section", { class: "doc-section", "data-section": "s" },
    recEl("c1", { "data-tz": "1", "data-depth": "summary" }, tz(49), h("div", { class: "body" }, "long text")),
    recEl("ch", { "data-vis": "1", "data-type": "chart", "data-depth": "summary" }));
  it("folds a long text behind its drawing at load (one view: no level opens it)", () => {
    const sec = section();
    const p = readerPage([sec]);
    const c1 = sec.querySelector('[data-record-id="c1"]') as El;
    expect(c1.getAttribute("data-tzc")).toBeNull();
    p.sync(sec);
    expect(c1.getAttribute("data-tzc")).toBe("1");
    expect(c1.querySelector(".tz-btn")!.getAttribute("aria-expanded")).toBe("false");
  });
  it("the button expands in place and back, and nothing is stored", async () => {
    const sec = section();
    const p = readerPage([sec]);
    p.sync(sec);
    const c1 = sec.querySelector('[data-record-id="c1"]') as El;
    const btn = c1.querySelector(".tz-btn") as El;
    await btn.fire("click");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(c1.getAttribute("data-tzc")).toBe("0");
    expect(btn.querySelector(".tz-n")!.textContent).toBe("Hide text");
    // Another pass over the section keeps what the reader opened.
    p.sync(sec);
    expect(c1.getAttribute("data-tzc")).toBe("0");
    await btn.fire("click");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(c1.getAttribute("data-tzc")).toBe("1");
    expect(btn.querySelector(".tz-n")!.textContent).toBe("Show 49 words");
    expect(p.storage.writes).toEqual([]);
    expect(p.storage.keys()).toEqual([]);
  });
});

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
});

describe("reading time in the page", () => {
  it("the renderer writes the counts on every record; R5-12: no Showing N of M line, the meta row holds the minutes", () => {
    const d = doc(`:::claim[Lead]{id=c1 section=s depth=summary}\n${LONG}\n:::\n\n${chart()}\n\n:::impact{id=i1 section=s who="Buyers hit" count=4 unit=orders}\n:::`);
    const html = renderLens(d, "po");
    expect(rec(html, "c1")).toContain(`data-w="${wordCount(LONG) + 1}" data-tw="1" data-zw="`);
    expect(rec(html, "ch")).toContain('data-w="3" data-tw="3"');
    expect(rec(html, "i1")).toContain('data-w="5"');
    const page = renderDoc(d);
    expect(page).not.toContain('id="readline"');
    expect(page.match(/id="meta-min"/g)).toHaveLength(1);
    expect(page).toContain('<span class="meta-min" id="meta-min" hidden></span>');
  });
  it("updates when a teaser opens", async () => {
    const sec = h("section", { class: "doc-section", "data-section": "s" },
      recEl("c1", { "data-tz": "1", "data-depth": "summary", "data-w": "390", "data-tw": "20", "data-zw": "30", open: "" }, tz(390), h("div", { class: "body" }, "long")),
      recEl("ch", { "data-vis": "1", "data-type": "chart", "data-depth": "summary", "data-w": "4", "data-tw": "4", open: "" }),
      recEl("c2", { "data-depth": "detail", "data-w": "600", "data-tw": "10" }));
    const p = readerPage([sec]);
    const [c1] = sec.querySelectorAll(".rec") as [El];
    p.sync(sec);
    // The teaser line (30), the chart (4 and 15 s) and c2's closed title row (10): 44 words, 28 s, so 1 min.
    expect(p.min.hidden).toBe(false);
    expect(p.min.textContent).toBe("1 min");
    expect(p.count()).toMatchObject({ shown: 3, total: 3, words: 44 });
    await (c1.querySelector(".tz-btn") as El).fire("click");
    // 390 + 4 + 10 = 404 words, 121 s and 15 s: 3 min.
    expect(p.min.textContent).toBe("3 min");
  });
  it("a record inside a hidden section or a hidden parent is not on screen", () => {
    const sec = h("section", { class: "doc-section", "data-section": "s" },
      recEl("c1", { "data-w": "10", open: "" }, h("div", { class: "evidence" }, recEl("e1", { "data-par": "c1", "data-w": "10", open: "" }))));
    const p = readerPage([sec]);
    p.readSync();
    expect(p.count()).toMatchObject({ shown: 2, total: 2 });
    (sec.querySelector(".rec") as El).hidden = true;
    p.readSync();
    expect(p.count()).toMatchObject({ shown: 0, total: 2, minutes: 0 });
    expect(p.min.textContent).toBe("0 min");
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
    expect(c).toMatchObject({ level: 0, evidence: 0, pending: 0, sourced: 0, disputed: 0, override: false, docHasEvidence: false });
    expect(confidenceLabel(c)).toBe("Confidence 0 of 5: no approved evidence yet");
    // A doc with no evidence records at all draws no ring; one that has evidence elsewhere draws this claim's empty.
    expect(confidenceHtml(c)).toBe("");
    const html = confidenceHtml(conf([claim(), ":::claim{id=c2 section=s}\nOther.\n:::", ev("e9", "src=x status=approved", "c2")].join("\n\n")));
    expect(html).not.toContain("ring-v");
    expect(html).toContain('<span class="conf-n" aria-hidden="true">0</span>');
  });
  it("counts approved evidence that says where it comes from", () => {
    expect(conf([claim(), ev("e1")].join("\n\n")).level).toBe(3);
    expect(conf([claim(), ev("e1"), ev("e2", 'source="orders export" status=approved')].join("\n\n")).level).toBe(4);
    expect(conf([claim(), ev("e1"), ev("e2"), ev("e3", 'refs="github:a/b#1"')].join("\n\n")).level).toBe(5);
    expect(conf([claim(), ev("e1"), ev("e2"), ev("e3"), ev("e4"), ev("e5")].join("\n\n")).level).toBe(5);
  });
  it("evidence with no source is worth 1 in all; evidence that is not approved is worth nothing", () => {
    expect(conf([claim(), ev("e1", "")].join("\n\n"))).toMatchObject({ level: 1, evidence: 1, sourced: 0 });
    const waiting = conf([claim(), ev("e1", "src=x status=draft"), ev("e2", "src=x status=pending")].join("\n\n"));
    expect(waiting).toMatchObject({ level: 0, evidence: 0, pending: 2, sourced: 0 });
    expect(confidenceLabel(waiting)).toBe("Confidence 0 of 5: no approved evidence yet, 2 not approved yet");
    expect(conf([claim(), ev("e1"), ev("e2", "src=y status=pending")].join("\n\n"))).toMatchObject({ level: 3, evidence: 1, pending: 1 });
    expect(conf([claim(), ev("e1"), ev("e2", "status=approved")].join("\n\n"))).toMatchObject({ level: 3, evidence: 2, sourced: 1 });
  });
  it("a conflict naming the claim or its evidence lowers it, never below 1", () => {
    const other = ":::claim{id=c2 section=s}\nOther.\n:::";
    const x = (id: string, a: string) => `:::conflict{id=${id} section=s between=${a},c2}\nThey disagree.\n:::`;
    const three = [claim(), ev("e1"), ev("e2"), ev("e3"), other];
    const c = conf([...three, x("x1", "e2")].join("\n\n"));
    expect(c).toMatchObject({ level: 4, derived: 4, evidence: 3, pending: 0, sourced: 3, disputed: 1, override: false, unsupported: false });
    expect(confidenceLabel(c)).toBe("Confidence 4 of 5: 3 approved evidence in the doc (3 name a source), 1 disputed");
    // A conflict that is not approved yet takes nothing off, and one naming pending evidence does not either.
    expect(conf([...three, x("x1", "e2").replace("between=", "status=pending between=")].join("\n\n"))).toMatchObject({ level: 5, disputed: 0 });
    expect(conf([...three, ev("e9", "src=x status=pending"), x("x1", "e9")].join("\n\n"))).toMatchObject({ level: 5, disputed: 0, pending: 1 });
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
    expect(confidenceLabel(c)).toBe("Confidence 2 of 5: set by the author (2 approved evidence in the doc (2 name a source))");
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
    // Changed with the calm reader: a claim's ring is drawn only when it is low (1 or 2) or disputed. This one is 3, so none (tests/calm-reader.test.ts has the low and disputed cases).
    expect(html.match(/class="conf"/g)).toBeNull();
    expect(html).toContain('aria-label="Confidence 2 of 5"');
    expect(rec(html, "i1")).toContain('data-cf="2"');
    expect(rec(html, "c1")).not.toContain("data-cf");
    expect(rec(renderLens(doc(claim(" confidence=5")), "po"), "c1")).toContain('data-cf="5"');
  });
  it("set writes confidence on a claim or an impact, and refuses it elsewhere", () => {
    const src = `---\ntitle: T\n---\n\n${claim()}\n\n:::risk{id=r1 section=s}\nA risk.\n:::\n\n:::impact{id=i1 section=s who=Buyers count=4 unit=orders}\n:::\n`;
    const a = setAttr(src, "t.md", { id: "c1", key: "confidence", value: "4", keepStatus: true });
    expect(a.ok && a.source).toContain(":::claim{id=c1 section=s confidence=4}");
    const back = a.ok ? setAttr(a.source, "t.md", { id: "c1", key: "confidence", value: "", keepStatus: true }) : a;
    expect(back.ok && parseDoc(back.source, "t.md").doc.records[0]!.confidence).toBeUndefined();
    // The attribute is gone, not left as confidence="".
    expect(back.ok && back.source).toContain(":::claim{id=c1 section=s}");
    expect(back.ok && back.source).not.toContain("confidence");
    const i = setAttr(src, "t.md", { id: "i1", key: "confidence", value: "3" });
    expect(i.ok && parseDoc(i.source, "t.md").doc.records[2]!.impact?.confidence).toBe(3);
    const bad = setAttr(src, "t.md", { id: "c1", key: "confidence", value: "9" });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.join()).toMatch(/must be a whole number from 1 to 5/);
    const no = setAttr(src, "t.md", { id: "r1", key: "confidence", value: "3" });
    expect(!no.ok && no.errors.join()).toBe(`cannot set "confidence" on r1: it is a risk, and confidence belongs to an impact or a claim. A risk takes: ${settableKeys("risk").join(", ")}`);
  });
  it("the author script is valid JavaScript", () => {
    expect(() => new Function(authorScript())).not.toThrow();
  });
});

describe("conflict resolved= and note=", () => {
  const two = ":::claim{id=c1 section=s}\nHold is ten minutes.\n:::\n\n:::claim{id=c2 section=s}\nApproval takes fifteen.\n:::\n\n";
  const x = (attrs = "") => `${two}:::conflict{id=x1 section=s between=c1,c2${attrs}}\nThe hold ends first.\n:::`;
  const parse = (attrs: string) => parseDoc(`---\ntitle: T\n---\n\n${x(attrs)}\n`, "t.md");
  it("is open unless the author says otherwise", () => {
    expect(doc(x()).records[2]!.conflict).toEqual({ state: "open" });
    expect(doc(x(" resolved=explained")).records[2]!.conflict).toEqual({ state: "explained" });
    expect(doc(x(' resolved=resolved note="Both true: the bank timer starts later."')).records[2]!.conflict).toEqual({ state: "resolved", note: "Both true: the bank timer starts later." });
    expect(doc(x(' note="  "')).records[2]!.conflict).toEqual({ state: "open" });
    expect(doc(x(" resolved=open")).records[2]!.extra).toEqual({});
  });
  it("a bad resolved or note is a parse error", () => {
    for (const v of ["yes", "true", "closed", "", "Resolved", "<b>open</b>"]) {
      expect(parse(` resolved="${v}"`).errors.map((e) => e.message), v).toEqual([`x1: invalid resolved "${v}" (use open, explained, resolved)`]);
    }
    expect(parse(` note="${"a".repeat(281)}"`).errors.map((e) => e.message)).toEqual(["x1: note is 281 characters, the limit is 280"]);
    for (const ch of ["‮", "​", "\u0007", "⁦"]) {
      expect(parse(` note="fine${ch}text"`).errors.map((e) => e.message), JSON.stringify(ch)).toEqual(["x1: note must not hold control or direction characters"]);
    }
  });
  it("set writes them on a conflict and refuses them elsewhere", () => {
    const src = `---\ntitle: T\n---\n\n${x()}\n`;
    const a = setAttr(src, "t.md", { id: "x1", key: "resolved", value: "explained" });
    const b = a.ok ? setAttr(a.source, "t.md", { id: "x1", key: "note", value: "Two different timers." }) : a;
    expect(b.ok && parseDoc(b.source, "t.md").doc.records[2]!.conflict).toEqual({ state: "explained", note: "Two different timers." });
    const bad = setAttr(src, "t.md", { id: "x1", key: "resolved", value: "done" });
    expect(!bad.ok && bad.errors.join()).toMatch(/invalid resolved "done"/);
    const no = setAttr(src, "t.md", { id: "c1", key: "resolved", value: "resolved" });
    expect(!no.ok && no.errors.join()).toBe(`cannot set "resolved" on c1: it is a claim, and resolved belongs to a conflict. A claim takes: ${settableKeys("claim").join(", ")}`);
  });
  it("only an open conflict lowers a claim's confidence", () => {
    const withEv = (attrs: string) => {
      const d = doc(`${x(attrs)}\n\n:::evidence{id=e1 section=s for=c1 src=x status=approved}\nFact.\n:::`);
      return claimConfidence(d, d.records[0]!);
    };
    expect(withEv("")).toMatchObject({ level: 2, disputed: 1 });
    expect(withEv(" resolved=explained")).toMatchObject({ level: 3, disputed: 0 });
    expect(withEv(" resolved=resolved")).toMatchObject({ level: 3, disputed: 0 });
  });
  it("the conflict card shows the note, escaped; no state chip (r1 item 4: the amber rule says open)", () => {
    const html = renderLens(doc(x(' resolved=explained note="<img src=x onerror=alert(1)> & why"')), "po");
    expect(html).toContain('<p class="cx-foot"><span class="cx-note">&lt;img src=x onerror=alert(1)&gt; &amp; why</span></p>');
    expect(html).not.toMatch(/<img[^>]*onerror/);
    expect(html).not.toContain("cx-chip");
    expect(renderLens(doc(x()), "po")).not.toContain('class="cx-foot"');
  });
});

describe("contradictions panel markup", () => {
  const body =
    ":::claim{id=c1 section=s}\nHold is <b>ten</b> minutes.\n:::\n\n:::claim{id=c2 section=s audience=eng depth=appendix}\nApproval takes fifteen.\n:::\n\n" +
    ":::evidence{id=e1 section=s for=c1 src=x}\nMeasured ten.\n:::\n\n" +
    ":::conflict{id=x1 section=s between=c1,c2}\nThe hold ends first.\n:::\n\n" +
    ':::conflict{id=x2 section=s between=e1,c2 resolved=resolved note="Different timers."}\nNumbers differ.\n:::\n\n' +
    ":::conflict{id=x3 section=s between=c1,e1 visibility=hidden}\nSecret.\n:::";
  it("no conflicts, no button and no panel", () => {
    const page = renderDoc(doc(":::claim{id=c1 section=s}\nA.\n:::"));
    expect(page).not.toContain('id="contra-btn"');
    expect(page).not.toContain('id="contra"');
    expect(contraButtonHtml(doc(":::claim{id=c1 section=s}\nA.\n:::"))).toBe("");
  });
  it("counts and lists every conflict that is not hidden, once, outside the doc's main", () => {
    const d = doc(body);
    expect(contradictions(d).map((r) => r.id)).toEqual(["x1", "x2"]);
    const page = renderDoc(d);
    // S7 (f72620a) dropped the header's Contradictions button; the panel is still drawn (Calls to check: nothing opens it).
    expect(page).not.toContain('id="contra-btn"');
    expect(page.match(/<aside class="contra"/g)).toHaveLength(1);
    expect(page.indexOf('<aside class="contra"')).toBeGreaterThan(page.indexOf("</main>"));
    expect(page).toContain('<aside class="contra" id="contra" aria-labelledby="contra-h" tabindex="-1" hidden>');
    expect(page).toContain('<span class="cx-count">1 open of 2</span>');
    expect(page).not.toContain("Secret.");
    expect(page).toMatch(/http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
  });
  it("a row has both sides, the text, and its data-state; a settled one its note", () => {
    const html = contraPanelHtml(doc(body));
    expect(html).toContain(
      '<li class="cx" data-state="open"><button type="button" class="cx-go" data-a="c1" data-b="c2" title="Show both records">' +
      '<span class="cx-side" data-type="claim"><span class="cf-k">Claim</span><span class="cx-t">Hold is &lt;b&gt;ten&lt;/b&gt; minutes.</span></span>' +
      '<span class="cx-vs" aria-label="versus">vs</span>' +
      '<span class="cx-side" data-type="claim"><span class="cf-k">Claim</span><span class="cx-t">Approval takes fifteen.</span></span></button>' +
      '<p class="cx-text">The hold ends first.</p></li>');
    expect(html).toContain('<li class="cx" data-state="resolved"><button type="button" class="cx-go" data-a="e1" data-b="c2"');
    expect(html).toContain('<p class="cx-foot"><span class="cx-note">Different timers.</span></p>');
    expect(html).not.toContain("cx-chip");
    expect(html).not.toContain("<b>ten</b>");
  });
  it("flashRecord reveals before it flashes", () => {
    expect(renderDoc(doc(body))).toContain('const rec=typeof revealRecord==="function"?revealRecord(id):findRec(id);');
  });
});

describe("reveal on jump and the panel in the page", () => {
  function page() {
    const c1 = recEl("c1", { "data-depth": "summary", open: "" });
    const e1 = recEl("e1", { "data-depth": "appendix", "data-par": "c2", "data-type": "evidence" });
    const chip = h("button", { class: "ev-chip", "aria-expanded": "false" }, h("span", { class: "ev-lbl" }, "1 source"));
    const c2 = recEl("c2", { "data-depth": "detail", "data-tz": "1" }, tz(80), h("div", { class: "body" }, "long"), chip, h("div", { class: "evidence" }, e1));
    const ch = recEl("ch", { "data-depth": "summary", "data-vis": "1", "data-type": "chart", open: "" });
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1, c2, ch);
    const panel = h("aside", { id: "contra" },
      h("button", { class: "cx-close", id: "contra-close" }, "Close"),
      h("button", { class: "cx-go", "data-a": "c1", "data-b": "c2" }, "row one"),
      h("button", { class: "cx-go", "data-a": "nope", "data-b": "gone" }, "row two"));
    panel.hidden = true;
    const btn = h("button", { id: "contra-btn", "aria-expanded": "false" }, "Contradictions (2)");
    const p = readerPage([sec], { extra: [btn, panel] });
    p.sync(sec);
    p.calls.length = 0;
    return { ...p, sec, c1, c2, e1, chip, panel, btn };
  }
  it("a jump to a record behind a teaser opens the teaser and stores nothing", () => {
    const p = page();
    expect(p.c2.getAttribute("data-tzc")).toBe("1");
    expect(p.revealRecord("c2")).toBe(p.c2);
    expect(p.c2.getAttribute("data-tzc")).toBe("0");
    expect(p.storage.writes).toEqual([]);
    expect(p.wrote).toEqual([]);
  });
  it("a jump to evidence behind a closed sources chip opens the chip and tells the graph", () => {
    const p = page();
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("1");
    expect(p.revealRecord("e1")).toBe(p.e1);
    expect(p.c2.getAttribute("data-evo")).toBe("1");
    expect(p.chip.getAttribute("aria-expanded")).toBe("true");
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("0");
    expect(p.calls).toEqual(["graphDepth"]);
  });
  it("a record already on screen changes nothing; one not in the doc is null", () => {
    const p = page();
    expect(p.revealRecord("c1")).toBe(p.c1);
    expect(p.calls).toEqual([]);
    expect(p.revealRecord("nope")).toBeNull();
  });

  it("the header button opens and closes the panel, Escape closes it and gives focus back", async () => {
    const p = page();
    await p.btn.fire("click");
    expect(p.panel.hidden).toBe(false);
    expect(p.btn.getAttribute("aria-expanded")).toBe("true");
    expect(p.panel.focused).toBe(1);
    await p.document.root.fire("keydown", { key: "Escape" } as never);
    expect(p.panel.hidden).toBe(true);
    expect(p.btn.getAttribute("aria-expanded")).toBe("false");
    expect(p.btn.focused).toBe(1);
    await p.btn.fire("click");
    await (p.panel.querySelector(".cx-close") as El).fire("click");
    expect(p.panel.hidden).toBe(true);
    expect(p.btn.focused).toBe(2);
    // Escape with the panel closed does nothing.
    await p.document.root.fire("keydown", { key: "Escape" } as never);
    expect(p.btn.focused).toBe(2);
  });
  it("a row closes the panel, reveals both records, scrolls to the first and flashes both", async () => {
    const p = page();
    await p.btn.fire("click");
    await (p.panel.querySelectorAll(".cx-go")[0] as El).fire("click");
    expect(p.panel.hidden).toBe(true);
    expect(p.c2.hidden).toBe(false);
    expect(p.c2.open).toBe(true);
    expect(p.c1.scrolled).toEqual([{ behavior: "auto", block: "center" }]);
    expect(p.c2.scrolled).toEqual([]);
    expect(p.flashed()).toEqual(["c1", "c2"]);
    expect((p.c1.querySelector("summary") as El).focused).toBe(1);
  });
  it("a row with neither side in the doc says so and moves nothing", async () => {
    const p = page();
    await (p.panel.querySelectorAll(".cx-go")[1] as El).fire("click");
    expect(p.said).toEqual(["That record is not in this doc"]);
    expect(p.flashed()).toEqual([]);
  });
});

describe("Summary: one lead per section", () => {
  const two =
    ":::summary{id=s1 section=s lens=po audience=po}\nSection one in short.\n:::\n\n:::summary{id=s2 section=t lens=po audience=po}\nSection two in short.\n:::\n\n" +
    ":::summary{id=s3 section=s lens=eng audience=eng}\nFor engineers.\n:::\n\n" +
    ":::claim{id=c1 section=s depth=summary}\nA claim.\n:::\n\n:::claim{id=c2 section=t}\nAnother.\n:::";
  it("the po summary is the lede above the sections; an engineer's summary of the same section is not drawn", () => {
    const html = renderLens(doc(two), "eng");
    expect(html).toMatch(/<section class="view-lede" aria-label="Summary"><details[^>]*data-record-id="s1"/);
    expect(html.indexOf('data-record-id="s1"')).toBeLessThan(html.indexOf('class="doc-section"'));
    expect(html).not.toContain('data-record-id="s3"');
  });
  it("more than one summary: the first is the lede, each other sits first under its own section heading", () => {
    const html = renderLens(doc(two), "po");
    expect(html.match(/class="view-lede"/g)).toHaveLength(1);
    expect(html).toMatch(/<section class="view-lede" aria-label="Summary"><details[^>]*data-record-id="s1"/);
    const s = html.indexOf('data-section="s"'), t = html.indexOf('data-section="t"');
    const at = (id: string) => html.indexOf(`data-record-id="${id}"`);
    // The lede is above the sections, so c1 is still its section's lead at Summary.
    expect(at("s1")).toBeLessThan(s);
    expect(s).toBeLessThan(at("c1"));
    expect(at("c1")).toBeLessThan(t);
    expect(t).toBeLessThan(at("s2"));
    expect(at("s2")).toBeLessThan(at("c2"));
    expect(html.match(/data-record-id="s1"/g)).toHaveLength(1);
  });
  it("with several long summaries the lede is not folded and the section summary is", () => {
    const html = renderLens(doc(`:::summary{id=s1 section=s lens=po audience=po}\n${LONG}\n:::\n\n:::summary{id=s2 section=t lens=po audience=po}\n${LONG}\n:::\n\n${chart()}\n\n${chart("ch2").replace("section=s", "section=t")}`), "po");
    expect(rec(html, "s1")).not.toContain("data-tz");
    expect(rec(html, "s2")).toContain('data-tz="1"');
  });
  it("the lede is never folded behind a teaser, a section summary can be", () => {
    const one = renderLens(doc(`:::summary{id=s1 section=s lens=po audience=po}\n${LONG}\n:::\n\n${chart()}`), "po");
    expect(rec(one, "s1")).not.toContain("data-tz");
    expect(one).not.toContain("tz-btn");
  });
  it("evidence carries a chip naming its first source (Pick 4), and nested evidence and the claim (a possible section lead) a Show all button", () => {
    const html = renderLens(doc(":::claim{id=c1 section=s}\nA.\n:::\n\n:::evidence{id=e1 section=s for=c1 src=x}\nOne.\n:::\n\n:::evidence{id=e2 section=s for=c1 src=y}\nTwo.\n:::"), "po");
    expect(html).toContain('<button type="button" class="ev-chip" aria-expanded="false" aria-controls="ev-c1" hidden><span class="ev-lbl">x +1</span></button><div class="evidence" id="ev-c1" role="group" aria-label="Sources for this claim"><details class="rec record type-evidence');
    expect(html.match(/class="ev-more"/g)).toHaveLength(3);
    expect(rec(html, "e1")).toContain('data-par="c1"');
  });
});

describe("sources chip in the page", () => {
  function page() {
    const showAll = () => h("button", { class: "ev-more", "aria-expanded": "false" }, "Show all");
    const e1 = recEl("e1", { "data-type": "evidence", "data-depth": "detail", "data-par": "c1", "data-w": "50", "data-tw": "6", open: "" }, h("div", { class: "body" }, "quote"), showAll());
    const chip = h("button", { class: "ev-chip", "aria-expanded": "false" }, h("span", { class: "ev-lbl" }, "1 evidence"));
    chip.hidden = true;
    const c1 = recEl("c1", { "data-depth": "summary", "data-w": "30", "data-tw": "8", open: "" }, h("div", { class: "body" }, "lead"), chip, h("div", { class: "evidence" }, e1));
    const r1 = recEl("r1", { "data-depth": "summary", "data-type": "risk", "data-w": "20", "data-tw": "5", open: "" });
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1, r1);
    const p = readerPage([sec]);
    p.sync(sec);
    return { ...p, sec, c1, e1, r1, chip };
  }
  it("the chip names what it opens, expands in place, is a real toggle, and is not stored", async () => {
    const p = page();
    expect(p.chip.hidden).toBe(false);
    expect(p.chip.querySelector(".ev-lbl")!.textContent).toBe("1 source");
    expect(p.chip.getAttribute("aria-expanded")).toBe("false");
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("1");
    expect(p.count()).toMatchObject({ shown: 2, total: 3 });
    await p.chip.fire("click");
    expect(p.chip.getAttribute("aria-expanded")).toBe("true");
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("0");
    expect(p.count()).toMatchObject({ shown: 3, total: 3 });
    await p.chip.fire("click");
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("1");
    expect(p.storage.writes).toEqual([]);
  });
  it("Show all appears only on a card whose text is cut, and toggles", async () => {
    const p = page();
    await p.chip.fire("click");
    const btn = p.e1.querySelector(".ev-more") as El;
    expect(btn.hidden).toBe(true);
    const body = p.e1.querySelector(".body") as El & { scrollHeight?: number; clientHeight?: number };
    body.scrollHeight = 400; body.clientHeight = 120;
    p.sync(p.sec);
    expect(btn.hidden).toBe(false);
    await btn.fire("click");
    expect(p.e1.getAttribute("data-uncap")).toBe("1");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(btn.textContent).toBe("Show less");
    expect(btn.hidden).toBe(false);
    await btn.fire("click");
    expect(p.e1.hasAttribute("data-uncap")).toBe(false);
    expect(btn.textContent).toBe("Show all");
  });
});

describe("a teased record opened by its title row", () => {
  it("shows its text at once", async () => {
    const summary = h("summary", {}, "Evidence");
    const btn = h("button", { class: "tz-btn", "aria-expanded": "false", "data-n": "63" }, h("span", { class: "tz-n" }, "Show 63 words"));
    const rec = h("details", { class: "rec", "data-record-id": "e1", "data-type": "evidence", "data-depth": "detail", "data-tz": "1", "data-w": "63", "data-tw": "2", "data-zw": "8" }, summary, h("div", { class: "rbody" }, h("p", { class: "tz" }, btn)));
    const fig = h("details", { class: "rec", "data-record-id": "f1", "data-type": "figure", "data-depth": "detail", "data-vis": "1", "data-w": "5", "data-tw": "2", open: "" });
    const sec = h("section", { class: "doc-section", "data-section": "s" }, fig, rec);
    const p = readerPage([sec]);
    p.sync(sec);
    expect(rec.getAttribute("data-tzc")).toBe("1");
    await summary.fire("click");
    expect(rec.getAttribute("data-tzc")).toBe("0");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(p.storage.writes).toEqual([]);
  });
});

describe("the reading time counts what can be read", () => {
  it("leaves out a record inside a closed record, and takes it back when the parent opens", async () => {
    const e1 = recEl("e1", { "data-type": "evidence", "data-par": "c1", "data-w": "400", "data-tw": "3", open: "" });
    // The claim's sources chip is open, so only the closed claim hides the evidence.
    const c1 = recEl("c1", { "data-w": "10", "data-tw": "2", "data-evo": "1" }, h("div", { class: "evidence" }, e1));
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1);
    const p = readerPage([sec]);
    p.sync(sec);
    // c1 is a closed title row: 2 words. The evidence inside it is not on screen.
    expect(p.count()).toMatchObject({ shown: 1, total: 2, minutes: 1 });
    c1.open = true;
    await c1.fire("toggle");
    expect(p.count()).toMatchObject({ shown: 2, total: 2, minutes: 3 });
    expect(p.min.textContent).toBe("3 min");
  });
  it("leaves out records under a closed panel that is not a record", () => {
    const r = recEl("r1", { open: "", "data-w": "5" });
    const box = h("details", { class: "appendix" }, h("summary", {}, "More"), r);
    const sec = h("section", { class: "doc-section", "data-section": "s" }, recEl("c1", { open: "", "data-w": "5" }), box);
    const p = readerPage([sec]);
    p.sync(sec);
    expect(p.count()).toMatchObject({ shown: 1, total: 2 });
  });

  it("a toggle that is not a record's does not recount", async () => {
    const conns = h("details", { class: "conns" }, h("summary", {}, "Connections"));
    const c1 = recEl("c1", { open: "" }, conns);
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1);
    const p = readerPage([sec], { raf: true });
    p.sync(sec); p.flush();
    await conns.fire("toggle");
    expect(p.frames).toHaveLength(0);
    await c1.fire("toggle");
    // The reading time and the cap pass.
    expect(p.frames).toHaveLength(2);
  });
});

describe("500 records", () => {
  function big(raf: boolean) {
    const secs: El[] = [], recs: El[] = [];
    for (let s = 0; s < 50; s++) {
      const kids: El[] = [];
      for (let i = 0; i < 5; i++) {
        const ev = recEl(`e${s}-${i}`, { "data-type": "evidence", "data-par": `c${s}-${i}`, "data-w": "30", "data-tw": "3" }, h("div", { class: "body" }, "quote"), h("button", { class: "ev-more" }, "Show all"));
        const c = recEl(`c${s}-${i}`, { "data-depth": i ? "detail" : "summary", "data-w": "40", "data-tw": "4", open: "" }, h("button", { class: "ev-chip" }, "1 evidence"), h("div", { class: "evidence" }, ev));
        kids.push(c); recs.push(c, ev);
      }
      secs.push(h("section", { class: "doc-section", "data-section": `s${s}` }, ...kids));
    }
    return { p: readerPage(secs, { raf }), secs, recs };
  }
  it("one recount and one cap pass a frame, however many sections and toggles asked", async () => {
    const { p, secs, recs } = big(true);
    expect(recs).toHaveLength(500);
    for (const s of secs) p.sync(s);
    for (const r of recs.slice(0, 100)) await r.fire("toggle");
    // 50 sections and 100 toggles: two callbacks wait, the reading time and the cap pass.
    expect(p.frames).toHaveLength(2);
    p.flush();
    // Every claim is on screen; its evidence waits behind the closed chip.
    expect(p.count()).toMatchObject({ shown: 250, total: 500 });
  });
  it("a full pass and recount is linear: the page is searched a fixed number of times per section", () => {
    const { p, secs } = big(false);
    // Counted, not timed: a wall-clock bound failed when the machine was busy. A quadratic pass (a whole-page search
    // per record) would make thousands of searches here.
    const proto = El.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const real = proto.querySelectorAll!;
    let searches = 0;
    proto.querySelectorAll = function (this: El, ...a: unknown[]) { searches++; return real.apply(this, a); };
    try {
      for (const s of secs) p.sync(s);
    } finally { proto.querySelectorAll = real; }
    expect(p.count()).toMatchObject({ shown: 250, total: 500 });
    expect(searches).toBeGreaterThan(0);
    expect(searches).toBeLessThanOrEqual(secs.length * 40); // one search per record would be 500 a section
  });
});

describe("what counts as long text and as a visual", () => {
  it("measures the words a reader sees, not the markdown", () => {
    const url = "https://example.com/" + "a".repeat(300);
    const html = renderLens(doc(`:::claim{id=c1 section=s}\nShort claim with [a link](${url}).\n:::\n\n${chart()}`), "po");
    expect(rec(html, "c1")).not.toContain("data-tz");
    expect(html).not.toContain("tz-btn");
  });
  it("a body that is only code has no words to fold: no teaser, no 'Show 0 words'", () => {
    const code = "```\n" + "x = 1\n".repeat(80) + "```";
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${code}\n:::\n\n${chart()}`), "po");
    expect(rec(html, "c1")).not.toContain("data-tz");
    expect(html).not.toContain("Show 0 words");
  });
  it("cuts the teaser line between characters, never inside an emoji", () => {
    const body = "😀".repeat(260);
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${body}\n:::\n\n${chart()}`), "po");
    const line = /<span class="tz-t"[^>]*>([^<]*)<\/span>/.exec(html)![1]!;
    expect([...line]).toHaveLength(200);
    expect(line).toBe("😀".repeat(200));
    expect(clip("a😀b", 2)).toBe("a😀");
  });
  it("a collapsed visual is not on show, so text does not fold behind it", () => {
    const shut = chart("ch1", " visibility=collapsed");
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${shut}`), "po");
    expect(rec(html, "ch1")).not.toContain("data-vis");
    expect(rec(html, "c1")).not.toContain("data-tz");
  });
  it("impact tiles and an options table count as visuals", () => {
    const impact = ':::impact{id=i1 section=s who="Buyers" count=3 unit=orders source=export}\n:::';
    const options = ":::options{id=o1 section=s caption=\"Two ways\"}\ncriteria: Effort\nA | One | 1 day\nB | Two | 2 days\n:::";
    for (const v of [impact, options]) {
      const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${v}`), "po");
      expect(rec(html, "c1"), v).toContain('data-tz="1"');
    }
  });
  it("the teaser button has a short name and the text as its description", () => {
    const html = renderLens(doc(`:::claim{id=c1 section=s}\n${LONG}\n:::\n\n${chart()}`), "po");
    expect(html).toMatch(/class="tz-btn"[^>]* aria-label="Show \d+ words" aria-describedby="tzt-c1"><span class="tz-t" id="tzt-c1">/);
  });
  // Print drops every source chip (the sources are on the paper, the page script opens them). No section count (S7: no levels).
  it("print drops the source chips and shows the sources", () => {
    const print = READER_CSS.slice(READER_CSS.indexOf("@media print{.contra"));
    expect(print).toContain("@media print{.contra,.contra-btn,.ev-more,.ev-chip{display:none!important}");
    expect(print).toContain(".evidence[data-chip]{display:block!important}");
    expect(READER_CSS).not.toContain("sec-more");
  });
});

describe("pending records and the header count", () => {
  const two = ":::claim{id=c1 section=s}\nA.\n:::\n\n:::claim{id=c2 section=s}\nB.\n:::\n\n";
  const x = (id: string, attrs = "") => `:::conflict{id=${id} section=s between=c1,c2${attrs}}\nThey disagree.\n:::`;
  it("a conflict that is not approved is not listed and makes no button", () => {
    const d = doc(two + x("x1", " status=pending"));
    expect(contradictions(d)).toEqual([]);
    expect(contraButtonHtml(d)).toBe("");
    expect(contraPanelHtml(d)).toBe("");
    expect(contradictions(doc(two + x("x1", " status=pending") + "\n\n" + x("x2"))).map((r) => r.id)).toEqual(["x2"]);
  });
  it("the button counts the open ones, and says so when all are settled", () => {
    const text = (d: ReturnType<typeof doc>) => />([^<]*)<\/button>/.exec(contraButtonHtml(d))![1];
    expect(text(doc(two + x("x1") + "\n\n" + x("x2") + "\n\n" + x("x3", " resolved=explained note=ok")))).toBe("Contradictions (2)");
    expect(text(doc(two + x("x1", " resolved=explained note=ok")))).toBe("Contradictions (1 settled)");
    expect(text(doc(two + x("x1", " resolved=resolved") + "\n\n" + x("x2", " resolved=explained")))).toBe("Contradictions (2 settled)");
  });
  it("check warns on confidence= where it does nothing", () => {
    const w = lintDoc(doc(":::risk{id=r1 section=s confidence=4}\nA risk.\n:::\n\n:::claim{id=c1 section=s confidence=4 refs=\"github:a/b#1\"}\nA.\n:::"));
    expect(w.filter((x) => x.rule === "confidence-ignored").map((x) => x.message)).toEqual(["r1: confidence= does nothing on a risk, it belongs to a claim or an impact"]);
  });
});
