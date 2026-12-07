// Reader view (slice 3a): teaser, read line, confidence ring, contradictions, the Summary read.
// The client scripts are executed against the fake DOM, not grepped.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { DEPTH_JS, DEPTH_STATE_JS, renderDoc, renderLens } from "../src/render.js";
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
    const line = /<span class="tz-t"[^>]*>([^<]*)<\/span>/.exec(html)![1]!;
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
    expect(page).toContain('"docto-depth:"');
    expect(page).toMatch(/http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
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

interface PageOpts { level?: string; extra?: El[]; templates?: Record<string, El[]>; /** Give the script a frame clock: callbacks wait in `frames` until the test runs them. */ raf?: boolean }

/** The reader script running against a fake page. The viewer functions it calls are stand-ins that record the call. */
export function readerPage(sections: El[], opts: PageOpts = {}) {
  const document = new Doc();
  const main = h("main", { id: "doc", "data-lens": "po" }, ...sections);
  const line = h("p", { id: "readline" });
  document.body.append(line, ...(opts.extra ?? []), main);
  for (const [lens, kids] of Object.entries(opts.templates ?? {})) {
    const t = h("template", { id: `lens-${lens}` });
    const content = h("div", {}, ...kids);
    // The page clones the template. Here the same elements go in, so a test can hold on to them.
    content.cloneNode = () => content;
    t.tplContent = content;
    document.body.append(t);
  }
  const storage = new FakeStorage();
  const said: string[] = [];
  const calls: string[] = [];
  /** Lenses revealRecord switched to, as "#lens=eng". */
  const replaced: string[] = [];
  const wrote: string[] = [];
  const timers: (() => void)[] = [];
  const RANK: Record<string, number> = { summary: 0, detail: 1, appendix: 2 }, MAXR: Record<string, number> = { summary: 0, detail: 1, all: 2 };
  const findRec = (id: string) => main.querySelector(`[data-record-id="${id.replace(/["\\]/g, "")}"]`);
  const env: Record<string, unknown> = {
    document: Object.assign(Object.create(document) as Doc, { title: "T · Doctopus" }), main, localStorage: storage, say: (t: string) => { said.push(t); }, reducedMotion: () => true,
    setTimeout: (fn: () => void) => { timers.push(fn); }, findRec,
    LENSES: ["po", "eng", "vis"], LABELS: { po: "PO", eng: "Engineer", vis: "Visual" },
    // revealRecord writes no history itself (the jump that called it does, once): a write here would show up in `wrote`.
    history: { pushState: (_s: unknown, _t: string, url: string) => { wrote.push(url); }, replaceState: (_s: unknown, _t: string, url: string) => { wrote.push(url); } },
    syncDoc: () => { calls.push("syncDoc"); }, buildJump: () => { calls.push("buildJump"); }, graphDepth: () => { calls.push("graphDepth"); },
  };
  // Like the viewer's applyDepth: hide by depth, then let the reader script fold what is left.
  const applyDepth = (sec: El) => {
    const lv = api.levelOf(sec);
    for (const r of sec.querySelectorAll(".rec")) r.hidden = (RANK[r.getAttribute("data-depth") ?? ""] ?? 0) > (MAXR[lv] as number);
    api.readerDepth(sec, lv, true);
  };
  env.applyDepth = (sec: El) => { calls.push("applyDepth"); applyDepth(sec); };
  env.applyLens = (lens: string) => {
    replaced.push(`#lens=${lens}`);
    // The real lens swap (it also drops what a jump raised), then depth as the viewer applies it.
    api.showLens(lens);
    main.setAttribute("data-lens", lens);
    for (const s of main.querySelectorAll(".doc-section")) applyDepth(s);
  };
  const frames: (() => void)[] = [];
  if (opts.raf) env.requestAnimationFrame = (fn: () => void) => { frames.push(fn); };
  const flush = () => { const n = frames.length; for (const f of frames.splice(0)) f(); return n; };
  const names = Object.keys(env);
  const api = new Function(...names, `${STORE_JS}${DEPTH_JS}${READ_JS}${DEPTH_STATE_JS}\ndocLevel=${JSON.stringify(opts.level ?? "all")};${READER_SCRIPT}\nreturn {readerDepth,readSync,revealRecord,levels,raised,levelOf,showLens};`)(...names.map((k) => env[k])) as {
    levels: Record<string, string>; raised: Record<string, string>; levelOf: (sec: El) => string; showLens: (lens: string) => void; readerDepth: (sec: El, level: string, sw: boolean) => void; readSync: () => void; revealRecord: (id: string, sameLens?: boolean) => El | null;
  };
  const flashed = () => main.querySelectorAll(".flash").map((e) => e.getAttribute("data-record-id"));
  return { document, main, line, storage, said, calls, replaced, wrote, timers, frames, flush, flashed, applyDepth: (sec: El) => { applyDepth(sec); api.readSync(); }, ...api };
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
    expect(page).toContain('<p class="slugline vh" id="slugline"><span id="slug-lens"></span><span class="rl" id="readline" aria-live="off"></span></p>');
  });
  it("updates when the depth changes and when a teaser opens", async () => {
    const sec = h("section", { class: "doc-section", "data-section": "s" },
      recEl("c1", { "data-tz": "1", "data-depth": "summary", "data-w": "390", "data-tw": "20", "data-zw": "30", open: "" }, tz(390), h("div", { class: "body" }, "long")),
      recEl("ch", { "data-vis": "1", "data-type": "chart", "data-depth": "summary", "data-w": "4", "data-tw": "4", open: "" }),
      recEl("c2", { "data-depth": "detail", "data-w": "600", "data-tw": "10" }));
    const p = readerPage([sec]);
    const [c1, , c2] = sec.querySelectorAll(".rec") as [El, El, El];
    p.readerDepth(sec, "all", true); p.readSync();
    // All opens every record: 390 + 4 + 600 = 994 words, one drawing: 298 s + 15 s, so 6 min.
    expect(c2.open).toBe(true);
    expect(p.line.querySelector(".rl-long")!.textContent).toBe("Showing 3 of 3 blocks, about 6 min");
    expect(p.line.querySelector(".rl-short")!.textContent).toBe("3 of 3 blocks, ~6 min");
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
    expect(confidenceLabel(waiting)).toBe("Confidence 0 of 5: no approved evidence yet, 2 pending review");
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
  it("the author toolbar offers it on claims and impacts", () => {
    const js = authorScript();
    expect(js).toContain('propose("set",{id,key:"confidence",value:cs.value})');
    expect(() => new Function(js)).not.toThrow();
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
  it("the conflict card shows the state chip and the note, escaped", () => {
    const html = renderLens(doc(x(' resolved=explained note="<img src=x onerror=alert(1)> & why"')), "po");
    expect(html).toContain('<p class="cx-foot"><span class="cx-chip cx-explained">Explained</span><span class="cx-note">&lt;img src=x onerror=alert(1)&gt; &amp; why</span></p>');
    expect(html).not.toMatch(/<img[^>]*onerror/);
    expect(renderLens(doc(x()), "po")).toContain('<span class="cx-chip cx-open">Open</span></p>');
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
  it("counts and lists every conflict that is not hidden, once, outside the lens templates", () => {
    const d = doc(body);
    expect(contradictions(d).map((r) => r.id)).toEqual(["x1", "x2"]);
    const page = renderDoc(d);
    expect(page).toContain('<button class="contra-btn" id="contra-btn" type="button" aria-expanded="false" aria-controls="contra">Contradictions (1)</button>');
    expect(page.match(/<aside class="contra"/g)).toHaveLength(1);
    expect(page.indexOf('<aside class="contra"')).toBeLessThan(page.indexOf('<template id="lens-po">'));
    expect(page).toContain('<aside class="contra" id="contra" aria-labelledby="contra-h" tabindex="-1" hidden>');
    expect(page).toContain('<span class="cx-count">1 open of 2</span>');
    expect(page).not.toContain("Secret.");
    expect(page).toMatch(/http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
  });
  it("a row has both sides, the text, and a status chip", () => {
    const html = contraPanelHtml(doc(body));
    expect(html).toContain(
      '<li class="cx" data-state="open"><button type="button" class="cx-go" data-a="c1" data-b="c2" title="Show both records">' +
      '<span class="cx-side" data-type="claim"><span class="cf-k">Claim</span><span class="cx-t">Hold is &lt;b&gt;ten&lt;/b&gt; minutes.</span></span>' +
      '<span class="cx-vs" aria-label="versus">vs</span>' +
      '<span class="cx-side" data-type="claim"><span class="cf-k">Claim</span><span class="cx-t">Approval takes fifteen.</span></span></button>' +
      '<p class="cx-text">The hold ends first.</p><p class="cx-foot"><span class="cx-chip cx-open">Open</span></p></li>');
    expect(html).toContain('<li class="cx" data-state="resolved"><button type="button" class="cx-go" data-a="e1" data-b="c2"');
    expect(html).toContain('<span class="cx-chip cx-resolved">Resolved</span><span class="cx-note">Different timers.</span>');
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
    const c2 = recEl("c2", { "data-depth": "detail", "data-tz": "1" }, tz(80), h("div", { class: "body" }, "long"), h("div", { class: "evidence" }, e1));
    const ch = recEl("ch", { "data-depth": "summary", "data-vis": "1", "data-type": "chart", open: "" });
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1, c2, ch);
    const engOnly = recEl("c9", { "data-depth": "summary" });
    const panel = h("aside", { id: "contra" },
      h("button", { class: "cx-close", id: "contra-close" }, "Close"),
      h("button", { class: "cx-go", "data-a": "c1", "data-b": "c2" }, "row one"),
      h("button", { class: "cx-go", "data-a": "c9", "data-b": "c1" }, "row two"),
      h("button", { class: "cx-go", "data-a": "nope", "data-b": "gone" }, "row three"));
    panel.hidden = true;
    const btn = h("button", { id: "contra-btn", "aria-expanded": "false" }, "Contradictions (3)");
    const p = readerPage([sec], { level: "summary", extra: [btn, panel], templates: { eng: [h("section", { class: "doc-section", "data-section": "s" }, engOnly, recEl("c1", { "data-depth": "summary" }))] } });
    p.applyDepth(sec);
    return { ...p, sec, c1, c2, e1, engOnly, panel, btn };
  }
  it("starts with the detail record hidden", () => {
    const p = page();
    expect(p.c2.hidden).toBe(true);
    expect(p.line.textContent).toContain("Showing 2 of 4 blocks");
  });
  it("a jump to a record the depth hides raises that section for this visit and does not save it", () => {
    const p = page();
    expect(p.revealRecord("c2")).toBe(p.c2);
    expect(p.c2.hidden).toBe(false);
    expect(p.raised).toEqual({ s: "detail" });
    expect(p.levels).toEqual({});
    expect(p.calls).toEqual(["applyDepth", "syncDoc", "buildJump", "graphDepth"]);
    // The teaser it would sit behind is opened: the reader asked for this record.
    expect(p.c2.getAttribute("data-tzc")).toBe("0");
    expect(p.e1.hidden).toBe(true);
    expect(p.line.textContent).toContain("Showing 3 of 4 blocks");
    expect(p.storage.writes).toEqual([]);
  });
  it("nested evidence deeper than its parent raises the section as far as it needs", () => {
    const p = page();
    expect(p.revealRecord("e1")).toBe(p.e1);
    expect(p.raised).toEqual({ s: "all" });
    expect(p.e1.hidden).toBe(false);
    expect(p.c2.hidden).toBe(false);
  });
  it("a record already on screen changes nothing", () => {
    const p = page();
    expect(p.revealRecord("c1")).toBe(p.c1);
    expect(p.levels).toEqual({});
    expect(p.calls).toEqual([]);
  });
  it("a record only another lens carries switches the lens and says so; one nowhere is null", () => {
    const p = page();
    const got = p.revealRecord("c9");
    expect(got).toBe(p.engOnly);
    expect(p.replaced).toEqual(["#lens=eng"]);
    expect(p.main.getAttribute("data-lens")).toBe("eng");
    expect(p.said).toEqual(["Switched to the Engineer pull to show this record"]);
    expect(p.revealRecord("nope")).toBeNull();
  });
  it("sameLens never switches", () => {
    const p = page();
    expect(p.revealRecord("c9", true)).toBeNull();
    expect(p.replaced).toEqual([]);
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
  it("a row whose first side lives in another lens goes there; the second side follows if that lens has it", async () => {
    const p = page();
    await (p.panel.querySelectorAll(".cx-go")[1] as El).fire("click");
    expect(p.main.getAttribute("data-lens")).toBe("eng");
    expect(p.flashed()).toEqual(["c9", "c1"]);
    expect(p.engOnly.scrolled).toHaveLength(1);
  });
  it("a row with neither side on any lens says so and moves nothing", async () => {
    const p = page();
    await (p.panel.querySelectorAll(".cx-go")[2] as El).fire("click");
    expect(p.said).toEqual(["Not in this lens"]);
    expect(p.flashed()).toEqual([]);
  });
});

describe("Summary: one lead per section", () => {
  const two =
    ":::summary{id=s1 section=s lens=po audience=po}\nSection one in short.\n:::\n\n:::summary{id=s2 section=t lens=po audience=po}\nSection two in short.\n:::\n\n" +
    ":::summary{id=s3 section=s lens=eng audience=eng}\nFor engineers.\n:::\n\n" +
    ":::claim{id=c1 section=s depth=summary}\nA claim.\n:::\n\n:::claim{id=c2 section=t}\nAnother.\n:::";
  it("a lens with one summary keeps it above the sections as the lede", () => {
    const html = renderLens(doc(two), "eng");
    expect(html).toMatch(/<section class="lens-summary" aria-label="Summary"><details[^>]*data-record-id="s3"/);
    expect(html.indexOf('data-record-id="s3"')).toBeLessThan(html.indexOf('class="doc-section"'));
  });
  it("more than one summary: the first is the lede, each other sits first under its own section heading", () => {
    const html = renderLens(doc(two), "po");
    expect(html.match(/class="lens-summary"/g)).toHaveLength(1);
    expect(html).toMatch(/<section class="lens-summary" aria-label="Summary"><details[^>]*data-record-id="s1"/);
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
  it("evidence carries a count chip, and nested evidence and the claim (a possible section lead) a Show all button", () => {
    const html = renderLens(doc(":::claim{id=c1 section=s}\nA.\n:::\n\n:::evidence{id=e1 section=s for=c1 src=x}\nOne.\n:::\n\n:::evidence{id=e2 section=s for=c1 src=y}\nTwo.\n:::"), "po");
    expect(html).toContain('<button type="button" class="ev-chip" aria-expanded="false" aria-controls="ev-c1" hidden><span class="ev-lbl">2 sources</span></button><div class="evidence" id="ev-c1" role="group" aria-label="Sources for this claim"><details class="rec record type-evidence');
    expect(html.match(/class="ev-more"/g)).toHaveLength(3);
    expect(rec(html, "e1")).toContain('data-par="c1"');
  });
});

describe("secPlan: Summary", () => {
  const recs = [
    { id: "s1", depth: "summary", type: "summary", par: "" },
    { id: "c1", depth: "summary", type: "claim", par: "" },
    { id: "e1", depth: "summary", type: "evidence", par: "c1" },
    { id: "e2", depth: "appendix", type: "evidence", par: "c1" },
    { id: "r1", depth: "summary", type: "risk", par: "" },
    { id: "d1", depth: "summary", type: "decision", par: "" },
    { id: "x1", depth: "summary", type: "conflict", par: "" },
    { id: "p1", depth: "summary", type: "problem", par: "" },
    { id: "g1", depth: "summary", type: "goal", par: "" },
    { id: "c2", depth: "detail", type: "claim", par: "" },
    { id: "e3", depth: "summary", type: "evidence", par: "c2" },
  ];
  const ids = (p: Record<string, boolean>[], k: string) => recs.filter((_r, i) => p[i]![k]).map((r) => r.id);
  it("shows the lead once and puts the other text records behind the section count", () => {
    const p = plan.secPlan(recs, true, "summary") as unknown as Record<string, boolean>[];
    expect(ids(p, "more")).toEqual(["c1", "g1"]);
    // e2 is appendix, so the depth hides it as well.
    expect(ids(p, "hidden")).toEqual(["c1", "e2", "g1", "c2"]);
    const open = plan.secPlan(recs, true, "summary", true) as unknown as Record<string, boolean>[];
    expect(ids(open, "more")).toEqual(["c1", "g1"]);
    expect(ids(open, "hidden")).toEqual(["e1", "e2", "c2"]);
  });
  it("never puts a decision, risk, conflict or problem behind it", () => {
    const rest = recs.filter((r) => r.type !== "summary");
    const p = plan.secPlan(rest, true, "summary") as unknown as Record<string, boolean>[];
    expect(rest.filter((_r, i) => p[i]!.more).map((r) => r.id)).toEqual(["g1"]);
    expect(rest.filter((_r, i) => p[i]!.hidden).map((r) => r.id)).not.toEqual(expect.arrayContaining(["r1"]));
    for (const id of ["r1", "d1", "x1", "p1"]) expect(p[rest.findIndex((r) => r.id === id)]!.hidden, id).toBe(false);
  });
  it("puts evidence behind a count on its claim, and opening the count shows all of it", () => {
    const rest = recs.filter((r) => r.type !== "summary");
    const at = (p: Record<string, boolean>[], k: string) => rest.filter((_r, i) => p[i]![k]).map((r) => r.id);
    const p = plan.secPlan(rest, true, "summary") as unknown as Record<string, boolean>[];
    expect(at(p, "chip")).toEqual(["c1"]);
    expect(at(p, "behind")).toEqual(["e1", "e2"]);
    // e3 is not marked itself: it sits inside c2, which the depth hides.
    expect(at(p, "hidden")).toEqual(["e1", "e2", "g1", "c2"]);
    const open = plan.secPlan(rest.map((r) => (r.id === "c1" ? { ...r, evOpen: true } : r)), true, "summary") as unknown as Record<string, boolean>[];
    expect(at(open, "hidden")).toEqual(["g1", "c2"]);
    expect(at(open, "behind")).toEqual([]);
    expect(at(open, "chip")).toEqual(["c1"]);
  });
  // Changed with the calm reader: the section count ("more") is still Summary's alone, but evidence is behind its claim's source chip at every level (it opens by hand, or by default at All: recInfo).
  it("Detail and All put no text behind the section count, and keep evidence behind its chip until it is opened", () => {
    for (const lv of ["detail", "all"]) {
      const p = plan.secPlan(recs, true, lv) as unknown as Record<string, boolean>[];
      expect(ids(p, "more"), lv).toEqual([]);
      expect(ids(p, "chip"), lv).toEqual(["c1", "c2"]);
      expect(ids(p, "behind"), lv).toEqual(["e1", "e2", "e3"]);
      const open = plan.secPlan(recs.map((r) => ({ ...r, evOpen: true })), true, lv) as unknown as Record<string, boolean>[];
      expect(ids(open, "behind"), lv).toEqual([]);
    }
    expect(ids(plan.secPlan(recs.map((r) => ({ ...r, evOpen: true })), true, "detail") as unknown as Record<string, boolean>[], "hidden")).toEqual([]);
  });
});

describe("Summary in the page", () => {
  function page() {
    const showAll = () => h("button", { class: "ev-more", "aria-expanded": "false" }, "Show all");
    const e1 = recEl("e1", { "data-type": "evidence", "data-depth": "detail", "data-par": "c1", "data-w": "50", "data-tw": "6", open: "" }, h("div", { class: "body" }, "quote"), showAll());
    const chip = h("button", { class: "ev-chip", "aria-expanded": "false" }, "1 evidence");
    chip.hidden = true;
    const c1 = recEl("c1", { "data-depth": "summary", "data-w": "30", "data-tw": "8", open: "" }, h("div", { class: "body" }, "lead"), chip, h("div", { class: "evidence" }, e1));
    const g1 = recEl("g1", { "data-depth": "summary", "data-type": "goal", "data-w": "40", "data-tw": "7", open: "" });
    const g2 = recEl("g2", { "data-depth": "summary", "data-type": "goal", "data-w": "40", "data-tw": "7" });
    const r1 = recEl("r1", { "data-depth": "summary", "data-type": "risk", "data-w": "20", "data-tw": "5", open: "" });
    const more = h("button", { class: "sec-more", "aria-expanded": "false" }, "More in this section");
    more.hidden = true;
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1, g1, g2, r1, more);
    const p = readerPage([sec], { level: "summary" });
    p.applyDepth(sec);
    return { ...p, sec, c1, e1, g1, g2, r1, chip, more };
  }
  it("shows the lead and the risk, and puts the other text records behind one count", () => {
    const p = page();
    expect(p.sec.getAttribute("data-level")).toBe("summary");
    expect([p.c1.hidden, p.g1.hidden, p.g2.hidden, p.r1.hidden]).toEqual([false, true, true, false]);
    expect(p.g1.getAttribute("data-evh")).toBe("more");
    expect(p.more.hidden).toBe(false);
    expect(p.more.textContent).toBe("2 more records");
    expect(p.more.getAttribute("aria-expanded")).toBe("false");
    // The lead and the risk: 50 words.
    expect(p.line.textContent).toContain("Showing 2 of 5 blocks, about 1 min");
  });
  it("the count expands in place and back, and is not stored", async () => {
    const p = page();
    await p.more.fire("click");
    expect([p.g1.hidden, p.g2.hidden]).toEqual([false, false]);
    expect(p.g1.hasAttribute("data-evh")).toBe(false);
    expect(p.more.getAttribute("aria-expanded")).toBe("true");
    expect(p.more.hidden).toBe(false);
    expect(p.line.textContent).toContain("Showing 4 of 5 blocks");
    await p.more.fire("click");
    expect([p.g1.hidden, p.g2.hidden]).toEqual([true, true]);
    expect(p.storage.writes).toEqual([]);
  });
  it("Detail shows everything again and takes the counts away", () => {
    const p = page();
    p.levels.s = "detail";
    p.applyDepth(p.sec);
    // Changed with the calm reader: the evidence stays behind its chip at Detail too (the chip stays on the page).
    expect([p.g1.hidden, p.g2.hidden, p.e1.hidden]).toEqual([false, false, true]);
    expect(p.more.hidden).toBe(true);
    expect(p.chip.hidden).toBe(false);
    expect(p.g1.open).toBe(true);
    expect(p.g2.open).toBe(false);
  });
  it("a jump to a record behind the section count opens the count, not the whole section", () => {
    const p = page();
    expect(p.revealRecord("g2")).toBe(p.g2);
    expect(p.g2.hidden).toBe(false);
    expect(p.levels).toEqual({});
    expect(p.more.getAttribute("aria-expanded")).toBe("true");
  });
  it("the evidence chip expands in place, is a real toggle, and is not stored", async () => {
    const p = page();
    expect(p.chip.hidden).toBe(false);
    expect(p.chip.getAttribute("aria-expanded")).toBe("false");
    expect(p.e1.hidden).toBe(true);
    expect(p.e1.getAttribute("data-evh")).toBe("ev");
    expect((p.e1.parent as El).getAttribute("data-chip")).toBe("1");
    await p.chip.fire("click");
    expect(p.chip.getAttribute("aria-expanded")).toBe("true");
    expect(p.e1.hidden).toBe(false);
    expect(p.e1.hasAttribute("data-evh")).toBe(false);
    expect(p.line.textContent).toContain("Showing 3 of 5 blocks");
    await p.chip.fire("click");
    expect(p.e1.hidden).toBe(true);
    expect(p.storage.writes).toEqual([]);
  });
  it("a jump to evidence behind a chip opens the chip, not the whole section", () => {
    const p = page();
    expect(p.revealRecord("e1")).toBe(p.e1);
    expect(p.e1.hidden).toBe(false);
    expect(p.levels).toEqual({});
    expect(p.chip.getAttribute("aria-expanded")).toBe("true");
  });
  it("Show all appears only on a card whose text is cut, and toggles", async () => {
    const p = page();
    await p.chip.fire("click");
    const btn = p.e1.querySelector(".ev-more") as El;
    expect(btn.hidden).toBe(true);
    const body = p.e1.querySelector(".body") as El & { scrollHeight?: number; clientHeight?: number };
    body.scrollHeight = 400; body.clientHeight = 120;
    p.applyDepth(p.sec);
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

/** What a lens shows at one level, read off the rendered HTML and planned by the same code the page runs. */
function lensRead(html: string, level: string) {
  const attr = (tag: string, k: string) => new RegExp(` ${k}="([^"]*)"`).exec(tag)?.[1] ?? "";
  const tags = (part: string) => [...part.matchAll(/<details class="rec [^>]*>/g)].map((m) => m[0]);
  const info = (tag: string) => ({
    id: attr(tag, "data-record-id"), depth: attr(tag, "data-depth"), type: attr(tag, "data-type"), vis: attr(tag, "data-vis") === "1", tz: attr(tag, "data-tz") === "1",
    par: attr(tag, "data-par"), open: / open>$/.test(tag), w: Number(attr(tag, "data-w")), tw: Number(attr(tag, "data-tw")), zw: Number(attr(tag, "data-zw")),
  });
  const [head, ...secs] = html.split('<section class="doc-section"');
  const items: Record<string, unknown>[] = tags(head ?? "").map((t) => ({ ...info(t), shown: true }));
  for (const s of secs) {
    // Changed with the calm reader: the sources groups open by default at All (recInfo), so the model says so.
    const recs = tags(s).map(info).map((r) => (level === "all" ? { ...r, evOpen: true } : r));
    const p = plan.secPlan(recs, s.includes('class="depth"'), level) as unknown as { hidden: boolean; teased: boolean }[];
    const ix = new Map(recs.map((r, i) => [r.id, i]));
    // Like the page: hidden by the plan, or inside a record that is closed.
    const up = (i: number) => (ix.has(recs[i]!.par) ? ix.get(recs[i]!.par)! : -1);
    const gone = (i: number): boolean => p[i]!.hidden || (up(i) >= 0 && (!recs[up(i)]!.open || gone(up(i))));
    recs.forEach((r, i) => items.push({ ...r, shown: !gone(i), teased: p[i]!.teased }));
  }
  return read.readCount(items);
}

describe("PO Summary is a five-minute read", () => {
  for (const file of ["examples/doctopus-research.md", "examples/problem-doc.md", "examples/decision-trail.md"]) {
    it(`${file}: 5 minutes or less at PO and Summary, and less than at All`, () => {
      const res = parseDoc(readFileSync(file, "utf8"), file);
      expect(res.errors).toEqual([]);
      const html = renderLens(res.doc, "po");
      const sum = lensRead(html, "summary"), all = lensRead(html, "all");
      expect(sum.minutes).toBeGreaterThan(0);
      expect(sum.minutes).toBeLessThanOrEqual(5);
      expect(sum.shown).toBeLessThan(all.shown);
      expect(sum.words).toBeLessThan(all.words);
      expect(all.total).toBe(sum.total);
    });
  }
  it("a long doc with a summary per section and evidence on every claim still reads in 5 minutes at Summary", () => {
    const secs = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const front = `sections:\n${secs.map((s) => `  - id: ${s}\n    title: Section ${s}\n`).join("")}`;
    const body = secs.map((s) =>
      `:::summary{id=sum-${s} section=${s} lens=po audience=po depth=summary}\n${LONG}\n:::\n\n` +
      [1, 2, 3, 4].map((n) => `:::claim{id=c-${s}${n} section=${s} depth=summary}\n${LONG}\n:::\n\n:::evidence{id=e-${s}${n} section=${s} for=c-${s}${n} src=x depth=summary}\n${LONG} ${LONG}\n:::`).join("\n\n")).join("\n\n");
    const html = renderLens(doc(body, front), "po");
    const sum = lensRead(html, "summary"), all = lensRead(html, "all");
    expect(all.minutes).toBeGreaterThan(12);
    expect(sum.minutes).toBeLessThanOrEqual(5);
    // One lead a section; the claims wait behind each section's count.
    // The first summary is the lede above the sections, so the first section leads with its first claim: 8 leads and the lede.
    expect(sum.shown).toBe(9);
    expect(sum.total).toBe(8 * 9);
  });
});

describe("a teased record opened by its title row", () => {
  it("shows its text at once, and one opened by script keeps the teaser", async () => {
    const summary = h("summary", {}, "Evidence");
    const btn = h("button", { class: "tz-btn", "aria-expanded": "false", "data-n": "63" }, h("span", { class: "tz-n" }, "Show 63 words"));
    const rec = h("details", { class: "rec", "data-record-id": "e1", "data-type": "evidence", "data-depth": "detail", "data-tz": "1", "data-w": "63", "data-tw": "2", "data-zw": "8" }, summary, h("div", { class: "rbody" }, h("p", { class: "tz" }, btn)));
    const fig = h("details", { class: "rec", "data-record-id": "f1", "data-type": "figure", "data-depth": "detail", "data-vis": "1", "data-w": "5", "data-tw": "2", open: "" });
    const sec = h("section", { class: "doc-section", "data-section": "s" }, fig, rec);
    const p = readerPage([sec], { level: "detail" });
    p.applyDepth(sec);
    expect(rec.getAttribute("data-tzc")).toBe("1");
    await summary.fire("click");
    expect(rec.getAttribute("data-tzc")).toBe("0");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(p.storage.writes).toEqual([]);
  });
});

describe("a section raised by a jump is for this visit only", () => {
  const KEY = "docto-depth:T";
  function page() {
    const depth = (...lv: string[]) => h("div", { class: "depth" }, ...lv.map((l) => h("button", { "data-level": l }, l)));
    const c1 = recEl("c1", { "data-depth": "summary", open: "" });
    const c2 = recEl("c2", { "data-depth": "detail" });
    const s = h("section", { class: "doc-section", "data-section": "s" }, depth("summary", "detail", "all"), c1, c2);
    const tDepth = depth("summary", "detail", "all");
    const t1 = recEl("t1", { "data-depth": "summary", open: "" });
    const t2 = recEl("t2", { "data-depth": "detail" });
    const t = h("section", { class: "doc-section", "data-section": "t" }, tDepth, t1, t2);
    const docDepth = h("div", { class: "doc-depth" }, h("button", { "data-level": "summary" }, "Summary"));
    const eng = h("section", { class: "doc-section", "data-section": "s" }, recEl("c1", { "data-depth": "summary" }), recEl("c2", { "data-depth": "detail" }), recEl("c9", { "data-depth": "summary" }));
    const p = readerPage([docDepth, s, t], { level: "summary", templates: { eng: [eng] } });
    p.applyDepth(s); p.applyDepth(t);
    return { ...p, s, t, c2, t2, tDepth, docDepth, eng };
  }
  it("the next depth click on another section stores that click and nothing of the raise", async () => {
    const p = page();
    p.revealRecord("c2");
    expect(p.c2.hidden).toBe(false);
    expect(p.levelOf(p.s)).toBe("detail");
    expect(p.storage.writes).toEqual([]);
    await p.tDepth.children[1]!.fire("click");
    expect(JSON.parse(p.storage.get(KEY)!)).toEqual({ t: "detail" });
    expect(p.storage.get(KEY)).not.toContain('"s"');
    expect(p.raised).toEqual({});
    expect(p.levelOf(p.s)).toBe("summary");
  });
  it("a doc-wide depth click drops the raise and stores no section", async () => {
    const p = page();
    p.revealRecord("c2");
    await p.docDepth.children[0]!.fire("click");
    expect(p.raised).toEqual({});
    expect(JSON.parse(p.storage.get(KEY)!)).toEqual({});
    expect(p.storage.get(KEY + "|all")).toBe("summary");
  });
  it("a lens change drops the raise: the same section is back at the reader's level", () => {
    const p = page();
    p.revealRecord("c2");
    expect(p.raised).toEqual({ s: "detail" });
    // c9 is only in the Engineer lens: the reveal switches lens and leaves the history to the jump (tests/navigation.test.ts).
    p.revealRecord("c9");
    expect(p.replaced).toEqual(["#lens=eng"]);
    expect(p.wrote).toEqual([]);
    expect(p.raised).toEqual({});
    expect(p.levelOf(p.eng)).toBe("summary");
    expect(p.main.querySelector('[data-record-id="c2"]')!.hidden).toBe(true);
    expect(p.storage.writes).toEqual([]);
  });
  it("opening a count tells the graph panel", async () => {
    const more = h("button", { class: "sec-more" }, "more");
    const sec = h("section", { class: "doc-section", "data-section": "s" }, recEl("c1", { "data-depth": "summary", open: "" }), recEl("c2", { "data-depth": "summary" }), more);
    const p = readerPage([sec], { level: "summary" });
    p.applyDepth(sec);
    p.calls.length = 0;
    await more.fire("click");
    expect(p.calls).toContain("graphDepth");
    p.calls.length = 0;
    await more.fire("click");
    p.calls.length = 0;
    p.revealRecord("c2");
    expect(p.calls).toContain("graphDepth");
  });
});

describe("the read line counts what can be read", () => {
  it("leaves out a record inside a closed record, and takes it back when the parent opens", async () => {
    const e1 = recEl("e1", { "data-type": "evidence", "data-par": "c1", "data-w": "400", "data-tw": "3", open: "" });
    // Changed with the calm reader: evidence sits behind its claim's chip at every level but All, so this one's chip is open.
    const c1 = recEl("c1", { "data-w": "10", "data-tw": "2", "data-evo": "1" }, h("div", { class: "evidence" }, e1));
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1);
    const p = readerPage([sec], { level: "detail" });
    p.applyDepth(sec);
    // c1 is a closed title row: 2 words. The evidence inside it is not on screen.
    expect(p.line.textContent).toContain("Showing 1 of 2 blocks, about 1 min");
    c1.open = true;
    await c1.fire("toggle");
    expect(p.line.textContent).toContain("Showing 2 of 2 blocks, about 3 min");
  });
  it("leaves out records under a closed panel that is not a record", () => {
    const r = recEl("r1", { open: "", "data-w": "5" });
    const box = h("details", { class: "appendix" }, h("summary", {}, "More"), r);
    const sec = h("section", { class: "doc-section", "data-section": "s" }, recEl("c1", { open: "", "data-w": "5" }), box);
    const p = readerPage([sec]);
    p.applyDepth(sec);
    expect(p.line.textContent).toContain("Showing 1 of 2 blocks");
  });
  it("a toggle that is not a record's does not recount", async () => {
    const conns = h("details", { class: "conns" }, h("summary", {}, "Connections"));
    const c1 = recEl("c1", { open: "" }, conns);
    const sec = h("section", { class: "doc-section", "data-section": "s" }, c1);
    const p = readerPage([sec], { raf: true });
    p.applyDepth(sec); p.flush();
    await conns.fire("toggle");
    expect(p.frames).toHaveLength(0);
    await c1.fire("toggle");
    // The read line and the cap pass.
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
      secs.push(h("section", { class: "doc-section", "data-section": `s${s}` }, ...kids, h("button", { class: "sec-more" }, "more")));
    }
    return { p: readerPage(secs, { level: "summary", raf }), secs, recs };
  }
  it("one recount and one cap pass a frame, however many sections and toggles asked", async () => {
    const { p, secs, recs } = big(true);
    expect(recs).toHaveLength(500);
    for (const s of secs) p.applyDepth(s);
    for (const r of recs.slice(0, 100)) await r.fire("toggle");
    // 50 sections and 100 toggles: two callbacks wait, the read line and the cap pass.
    expect(p.frames).toHaveLength(2);
    p.flush();
    expect(p.line.textContent).toContain("Showing 50 of 500 blocks");
  });
  it("a full depth pass and recount is linear: the page is searched a fixed number of times per section", () => {
    const { p, secs } = big(false);
    // Counted, not timed: a wall-clock bound failed when the machine was busy. A quadratic pass (a whole-page search
    // per record) would make thousands of searches here.
    const proto = El.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const real = proto.querySelectorAll!;
    let searches = 0;
    proto.querySelectorAll = function (this: El, ...a: unknown[]) { searches++; return real.apply(this, a); };
    try {
      for (const s of secs) p.applyDepth(s);
    } finally { proto.querySelectorAll = real; }
    expect(p.line.textContent).toContain("Showing 50 of 500 blocks");
    expect(searches).toBeGreaterThan(0);
    expect(searches).toBeLessThanOrEqual(secs.length * 40); // 24 a section today; one search per record would be 500 a section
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
  // Changed with the calm reader: print drops every source chip (the sources are on the paper, the page script opens them), and keeps the section count as plain text.
  it("print drops the source chips, shows the sources, and keeps a closed section count as plain text", () => {
    const print = READER_CSS.slice(READER_CSS.indexOf("@media print{.contra"));
    expect(print).toContain('.ev-chip,.sec-more[aria-expanded="true"]{display:none!important}');
    expect(print).toContain(".evidence[data-chip]{display:block!important}");
    expect(print).toContain(".sec-more:not([hidden]){display:block;");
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
