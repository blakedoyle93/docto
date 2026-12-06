// Reader view (slice 3a): teaser, read line, confidence ring, contradictions, the Summary read.
// The client scripts are executed against the fake DOM, not grepped.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { DEPTH_JS, renderDoc, renderLens } from "../src/render.js";
import { READ_JS, READER_SCRIPT, TEASER_MIN, plainText, wordCount } from "../src/reader.js";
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
    `${DEPTH_JS}${READ_JS}${READER_SCRIPT}\nreturn {readerDepth};`)(
    document, main, storage, (t: string) => { said.push(t); }, () => ({ matches: false }), () => true, (fn: () => void) => { fn(); },
    (sec: El) => sec.getAttribute("data-level") ?? "all",
  ) as { readerDepth: (sec: El, level: string, sw: boolean) => void };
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
