// Annotated and comparison charts: the source syntax, what is refused, and the drawing.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { addChart, runOp } from "../src/edit.js";
import { MAX_ANNOTATIONS, PLOT_MAX_COLUMNS } from "../src/chart-view.js";
import { parseHtml, type El } from "./fake-dom.js";

const HEAD = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
const CSV = "week,n,last,rate\n20 Oct,11,9,1.5\n27 Oct,31,12,4\n3 Nov,44,10,5.25";
const src = (attrs: string, csv = CSV, notes?: string) =>
  `${HEAD}:::chart{id=ch section=s depth=summary x=week y=n unit=orders caption="Orders a week" status=approved ${attrs}}\n\`\`\`csv\n${csv}\n\`\`\`\n${notes === undefined ? "" : `\`\`\`annotations\n${notes}\n\`\`\`\n`}:::\n`;
const parse = (attrs: string, csv = CSV, notes?: string) => parseDoc(src(attrs, csv, notes), "a.md");
const errs = (attrs: string, csv = CSV, notes?: string) => parse(attrs, csv, notes).errors.map((e) => e.message).join("\n");
const FULL = `kind=bar compare=last compare-label="Last year" overlay=rate overlay-label="Refund rate" overlay-unit=%`;
const draw = (attrs: string, csv = CSV, notes?: string): El => {
  const p = parse(attrs, csv, notes);
  expect(p.errors).toEqual([]);
  return parseHtml(renderLens(p.doc, "po"));
};

describe("chart: values under zero, gaps, and a | in a label", () => {
  const style = (e: El) => e.getAttribute("style");
  it("with no value under zero a bar is written as before: from the floor, no zero line", () => {
    const p = draw("kind=bar compare=last");
    expect(p.querySelectorAll(".chp-bar").map(style)).toEqual(["height:25.00%", "height:70.45%", "height:100.00%"]);
    expect(p.querySelectorAll(".chp-zero, .neg")).toHaveLength(0);
  });
  it("with a value under zero, zero is a line and every bar runs from it: up for a gain, down for a loss", () => {
    const p = draw("kind=bar compare=last", "week,n,last\na,30,-10\nb,-10,20\nc,0,");
    // The scale is -10 to 30, so zero sits a quarter of the way up.
    expect(style(p.querySelector(".chp-zero")!)).toBe("bottom:25.00%");
    expect(p.querySelectorAll(".chp-bar").map(style)).toEqual(["bottom:25.00%;height:75.00%", "bottom:0.00%;height:25.00%", "bottom:25.00%;height:0.00%"]);
    expect(p.querySelectorAll(".chp-bar").map((b) => b.classList.contains("neg"))).toEqual([false, true, false]);
    expect(p.querySelectorAll(".chp-cmp").map(style)).toEqual(["bottom:0.00%;height:25.00%", "bottom:25.00%;height:50.00%"]);
    // The value is written above the bar or above zero, never inside a bar that hangs down.
    expect(p.querySelectorAll(".chp-v").map(style)).toEqual(["bottom:100.00%", "bottom:75.00%", "bottom:25.00%"]);
  });
  it("in the row layout a bar under zero runs left from the zero line", () => {
    const csv = "week,n\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i === 0 ? -20 : i === 1 ? 20 : 5}`).join("\n");
    const p = draw("kind=bar", csv);
    expect(p.querySelectorAll(".ch-zero").map(style).slice(0, 1)).toEqual(["left:50.00%"]);
    expect(p.querySelectorAll(".ch-bar").slice(0, 3).map(style)).toEqual(["left:0.00%;width:50.00%", "left:50.00%;width:50.00%", "left:50.00%;width:12.50%"]);
  });
  it("the comparison line breaks at an empty cell instead of sloping across it", () => {
    const p = draw("kind=line compare=last", "week,n,last\na,1,1\nb,2,2\nc,3,\nd,4,4\ne,5,5\nf,6,\ng,7,7");
    const cmp = p.querySelectorAll(".chp-l-cmp").map((l) => l.getAttribute("points")!.split(" ").map((pt) => pt.split(",")[0]));
    // a-b and d-e are joined; nothing crosses c or f; g stands alone as its point, with no line to it.
    expect(cmp).toEqual([["0.5", "1.5"], ["3.5", "4.5"]]);
    expect(p.querySelectorAll(".chp-cpt")).toHaveLength(5);
    expect(p.querySelectorAll(".chp-l-main")).toHaveLength(1);
  });
  it("a row whose label holds a | is noted by writing it as \\|", () => {
    const csv = "week,n\nA|B,1\nplain,2";
    const { doc, errors } = parse("kind=bar", csv, "A\\|B | Both arms | together\nplain | fine");
    expect(errors).toEqual([]);
    expect(doc.records[0]!.chart!.annotations).toEqual([{ label: "A|B", text: "Both arms | together" }, { label: "plain", text: "fine" }]);
    // Unescaped, the label ends at the first bar, as it always did.
    expect(errs("kind=bar", csv, "A|B | x")).toContain('"A" is not an x label of this chart');
    expect(errs("kind=bar", csv, "A\\|B")).toContain("write it as x-label | text");
  });
  it("a label with < or > is drawn escaped", () => {
    const { doc, errors } = parse("kind=bar", "week,n\n<5 days,1\n>5 days,2");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "po");
    expect(html).toContain('data-el="&lt;5 days"');
    expect(html).not.toContain("<5 days");
  });
});

describe("chart source: compare, overlay, annotations", () => {
  it("a plain chart is unchanged: no extra fields", () => {
    const { doc, errors } = parse("kind=bar");
    expect(errors).toEqual([]);
    expect(doc.records[0]!.chart).toEqual({ kind: "bar", x: "week", y: "n", unit: "orders", rows: [{ label: "20 Oct", value: 11 }, { label: "27 Oct", value: 31 }, { label: "3 Nov", value: 44 }] });
  });
  it("reads a second series, a second y series and notes on rows", () => {
    const { doc, errors } = parse(FULL, CSV, "27 Oct | Bank mandate goes live\n3 Nov | On-sale week");
    expect(errors).toEqual([]);
    const c = doc.records[0]!.chart!;
    expect(c.compare).toEqual({ column: "last", label: "Last year" });
    expect(c.overlay).toEqual({ column: "rate", label: "Refund rate", unit: "%" });
    expect(c.rows[1]).toEqual({ label: "27 Oct", value: 31, compare: 12, overlay: 4 });
    expect(c.annotations).toEqual([{ label: "27 Oct", text: "Bank mandate goes live" }, { label: "3 Nov", text: "On-sale week" }]);
    expect(doc.records[0]!.extra).toEqual({});
  });
  it("labels default to the column name; an empty cell in the second series is a gap, not a zero", () => {
    const { doc, errors } = parse("compare=last overlay=rate", "week,n,last,rate\na,1,,\nb,2,3,4");
    expect(errors).toEqual([]);
    const c = doc.records[0]!.chart!;
    expect(c.compare).toEqual({ column: "last", label: "last" });
    expect(c.overlay).toEqual({ column: "rate", label: "rate", unit: "" });
    expect(c.rows).toEqual([{ label: "a", value: 1 }, { label: "b", value: 2, compare: 3, overlay: 4 }]);
  });
  it("a note's text may hold a pipe; the label is everything before the first one", () => {
    const { doc, errors } = parse("", CSV, "27 Oct | a | b");
    expect(errors).toEqual([]);
    expect(doc.records[0]!.chart!.annotations).toEqual([{ label: "27 Oct", text: "a | b" }]);
  });
  it.each([
    ["compare=nope", CSV, undefined, 'column "nope"'],
    ["compare=n", CSV, undefined, "compare must name a column other than x and y"],
    ["compare=week", CSV, undefined, "compare must name a column other than x and y"],
    ["overlay=n", CSV, undefined, "overlay must name a column other than x and y"],
    ["compare=last overlay=last", CSV, undefined, "overlay and compare must name different columns"],
    ["compare=last", "week,n,last\na,1,many", undefined, 'csv row 1: "many" in column "last" is not a number'],
    ["overlay=rate", "week,n,rate\na,1,Infinity", undefined, 'in column "rate" is not a number'],
    ['compare-label="Last year"', CSV, undefined, "compare-label needs compare"],
    ["overlay-label=x", CSV, undefined, "overlay-label needs overlay"],
    ["overlay-unit=%", CSV, undefined, "overlay-unit needs overlay"],
    [`compare=last compare-label="${"x".repeat(61)}"`, CSV, undefined, "compare-label is 61 characters, the limit is 60"],
    [`overlay=rate overlay-unit="${"x".repeat(21)}"`, CSV, undefined, "overlay-unit is 21 characters, the limit is 20"],
    ['compare=last compare-label="a<b>"', CSV, undefined, "compare-label must be plain text"],
    ["", CSV, "28 Oct | nothing here", 'annotation 1: "28 Oct" is not an x label of this chart'],
    ["", CSV, "27 Oct", "annotation 1: write it as x-label | text"],
    ["", CSV, "27 Oct | ", "annotation 1: write it as x-label | text"],
    ["", CSV, "27 Oct | one\n27 Oct | two", 'annotation 2: "27 Oct" already has a note'],
    ["", CSV, `27 Oct | ${"x".repeat(121)}`, "annotation 1: text is 121 characters, the limit is 120"],
    ["", CSV, "27 Oct | <img src=x onerror=alert(1)>", "annotation 1: text must be plain text"],
    ["", CSV, "27 Oct | a‮b", "annotation 1: text must be plain text"],
  ])("refuses %s / %s", (attrs, csv, notes, msg) => {
    const p = parse(attrs as string, csv as string, notes as string | undefined);
    expect(p.errors.map((e) => e.message).join("\n")).toContain(msg);
    expect(p.doc.records[0]?.chart?.annotations).toBeUndefined();
  });
  it(`refuses more than ${MAX_ANNOTATIONS} notes`, () => {
    const csv = "week,n\n" + Array.from({ length: 8 }, (_, i) => `w${i},${i}`).join("\n");
    const notes = Array.from({ length: 7 }, (_, i) => `w${i} | note`).join("\n");
    expect(errs("", csv, notes)).toContain(`7 annotations, the limit is ${MAX_ANNOTATIONS}`);
    expect(errs("", csv, notes.split("\n").slice(0, 6).join("\n"))).toBe("");
  });
  it("an error names the chart and never echoes a long hostile value back whole", () => {
    const m = errs("", CSV, `${"<".repeat(900)} | x`);
    expect(m).toContain("ch: annotation 1");
    expect(m.length).toBeLessThan(200);
  });
});

describe("chart drawing", () => {
  it(`up to ${PLOT_MAX_COLUMNS} bars are drawn as columns, heights relative to the largest value in either series`, () => {
    const d = draw("kind=bar compare=last", "week,n,last\na,10,40\nb,20,");
    const cols = d.querySelectorAll(".chp-col");
    expect(cols).toHaveLength(2);
    expect(cols[0]!.querySelector(".chp-bar")!.getAttribute("style")).toBe("height:25.00%");
    expect(cols[0]!.querySelector(".chp-cmp")!.getAttribute("style")).toBe("height:100.00%");
    expect(cols[1]!.querySelector(".chp-bar")!.getAttribute("style")).toBe("height:50.00%");
    // No value last year for b: no outline, rather than an outline at zero.
    expect(cols[1]!.querySelector(".chp-cmp")).toBeNull();
    expect(d.querySelectorAll(".ch-row")).toHaveLength(0);
  });
  it("more bars than that stay as rows, with the same extras", () => {
    const csv = "week,n,last,rate\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1},${i},${i}`).join("\n");
    const d = draw(FULL, csv, "w3 | Here");
    expect(d.querySelectorAll(".chp-col")).toHaveLength(0);
    const rows = d.querySelectorAll(".ch-row");
    expect(rows).toHaveLength(PLOT_MAX_COLUMNS + 1);
    expect(rows[3]!.querySelector(".ch-cmp")!.getAttribute("style")).toBe("width:23.08%");
    expect(rows[3]!.querySelector(".ch-ov")).not.toBeNull();
    expect(rows[3]!.querySelector(".ch-flag")!.textContent).toBe("1");
    expect(rows[3]!.getAttribute("title")).toBe("w3: 4 orders · Last year: 3 orders · Refund rate: 3 % · Here");
    expect(d.querySelectorAll(".ch-notes li")).toHaveLength(1);
  });
  it("a line chart is columns of points joined by a line, at any size", () => {
    const csv = "week,n\n" + Array.from({ length: 30 }, (_, i) => `w${i},${i}`).join("\n");
    const d = draw("kind=line", csv);
    expect(d.querySelectorAll(".chp-col")).toHaveLength(30);
    expect(d.querySelectorAll("polyline.chp-l-main")).toHaveLength(1);
    expect(d.querySelector("polyline.chp-l-main")!.getAttribute("points")!.split(" ")).toHaveLength(30);
    expect(d.querySelectorAll(".chp-pt")).toHaveLength(30);
  });
  it("the comparison is dashed outlines behind the bars, and a dashed line on a line chart", () => {
    const bar = draw("kind=bar compare=last");
    expect(bar.querySelectorAll(".chp-cmp")).toHaveLength(3);
    // Behind: the outline comes before the bar in each column.
    const kids = bar.querySelector(".chp-col")!.children.map((k) => k.classList.contains("chp-cmp") ? "cmp" : k.classList.contains("chp-bar") ? "bar" : "");
    expect(kids.indexOf("cmp")).toBeLessThan(kids.indexOf("bar"));
    const line = draw("kind=line compare=last");
    expect(line.querySelectorAll("polyline.chp-l-cmp")).toHaveLength(1);
  });
  it("the overlay is a thin line on its own scale, with its own axis note", () => {
    const d = draw("kind=bar overlay=rate overlay-label=\"Refund rate\" overlay-unit=%");
    const ov = d.querySelector("polyline.chp-l-ov")!;
    // 5.25 is the overlay's own maximum: it reaches the top although the orders go to 44.
    expect(ov.getAttribute("points")).toBe("0.5,71.43 1.5,23.81 2.5,0.00");
    const ax = d.querySelector(".chp-ax2")!;
    expect(ax.textContent).toContain("5.25 %");
    expect(ax.textContent).toContain("0 %");
    expect(d.querySelector(".chp-ovnote")!.textContent).toBe("Line: Refund rate, on its own scale (0 to 5.25 %)");
  });
  it("a legend names each series, only when there is more than one", () => {
    expect(draw("kind=bar").querySelector(".ch-key")).toBeNull();
    const d = draw(FULL);
    expect(d.querySelectorAll(".ch-key li").map((l) => l.textContent)).toEqual(["orders", "Last year", "Refund rate (%)"]);
  });
  it("the tooltip on a bar shows both values, and the overlay and the note when there are any", () => {
    const d = draw(FULL, CSV, "27 Oct | Bank mandate goes live");
    const col = d.querySelectorAll(".chp-col")[1]!;
    const tip = col.querySelector(".chp-tip")!;
    expect(tip.children.map((k) => k.textContent)).toEqual(["27 Oct", "31 orders", "Last year: 12 orders", "Refund rate: 4 %", "Bank mandate goes live"]);
    expect(col.getAttribute("aria-label")).toBe("27 Oct: 31 orders · Last year: 12 orders · Refund rate: 4 % · Bank mandate goes live");
    // Still the comment target from the element slice.
    expect(col.getAttribute("data-el")).toBe("27 Oct");
  });
  it("a note is a numbered flag on its bar with a leader line, and the text in a numbered list under the chart", () => {
    const d = draw("kind=bar", CSV, "3 Nov | On-sale week\n27 Oct | Bank mandate goes live");
    const cols = d.querySelectorAll(".chp-col");
    // Numbered in reading order of the chart, not the order they were written in.
    expect(cols[1]!.querySelector(".chp-flag")!.textContent).toBe("1");
    expect(cols[2]!.querySelector(".chp-flag")!.textContent).toBe("2");
    expect(cols[0]!.querySelector(".chp-flag")).toBeNull();
    expect(cols[1]!.querySelector(".chp-flag")!.getAttribute("style")).toBe("--at:70.45%");
    expect(d.querySelectorAll(".ch-notes li").map((l) => l.textContent)).toEqual(["127 Oct Bank mandate goes live", "23 Nov On-sale week"]);
  });
  it("the data table fallback holds every number, in a details", () => {
    const d = draw(FULL, CSV, "27 Oct | Bank mandate goes live");
    const t = d.querySelector("details.ch-data table")!;
    expect(d.querySelector("details.ch-data summary")!.textContent).toBe("Data table");
    expect(t.querySelectorAll("thead th").map((c) => c.textContent)).toEqual(["week", "n (orders)", "Last year (orders)", "Refund rate (%)", "Note"]);
    expect(t.querySelectorAll("tbody tr")[1]!.children.map((c) => c.textContent)).toEqual(["27 Oct", "31", "12", "4", "Bank mandate goes live"]);
    expect(t.querySelectorAll("tbody th").every((c) => c.getAttribute("scope") === "row")).toBe(true);
    // A plain chart has one too.
    expect(draw("kind=dot").querySelectorAll("details.ch-data tbody tr")).toHaveLength(3);
  });
  it("the text alternative reads every series and note", () => {
    const d = draw(FULL, "week,n,last,rate\na,1,2,3", "a | Why");
    expect(d.querySelector("figure.chart")!.getAttribute("aria-label")).toBe("Orders a week. a: 1 orders, Last year: 2 orders, Refund rate: 3 %, note: Why");
  });
  it("hostile labels, units and x values are text everywhere they are drawn", () => {
    const csv = `week,n,last,rate\n"a"" onmouseover=""x",1,2,3\n</style><script>alert(2)</script>,2,3,4`;
    const p = parseDoc(`${HEAD}:::chart{id=ch section=s depth=summary x=week y=n unit="u'&" caption="c" status=approved compare=last compare-label="L & 'co'" overlay=rate overlay-label="R&D" overlay-unit="&quot;"}\n\`\`\`csv\n${csv}\n\`\`\`\n\`\`\`annotations\na" onmouseover="x | it's "quoted" & fine\n\`\`\`\n:::\n`, "a.md");
    expect(p.errors).toEqual([]);
    const html = renderLens(p.doc, "po");
    const d = parseHtml(html);
    expect(d.querySelectorAll("script, img")).toHaveLength(0);
    const all = (e: El): El[] => [e, ...e.children.flatMap(all)];
    for (const e of all(d)) expect(Object.keys(e.attrs).filter((k) => /^on/i.test(k))).toEqual([]);
    expect(d.querySelectorAll(".chp-col")).toHaveLength(2);
    expect(d.querySelector(".ch-notes li")!.textContent).toContain(`it's "quoted" & fine`);
    expect(d.querySelectorAll(".ch-key li")[1]!.textContent).toBe("L & 'co'");
    expect(html).not.toContain("<script>alert(2)");
  });
});

describe("add chart: compare, overlay and annotations", () => {
  const base = `${HEAD}:::claim{id=c1 section=s}\nNumbers.\n:::\n`;
  const o = { section: "s", x: "week", y: "n", unit: "orders", caption: "Orders a week", csv: CSV.replace(/\n/g, "\\n") };
  it("writes the attributes and the annotations fence, and the result parses", () => {
    const r = addChart(base, "a.md", { ...o, compare: "last", compareLabel: "Last year", overlay: "rate", overlayLabel: "Refund rate", overlayUnit: "%", annotations: "27 Oct | Bank mandate goes live\\n3 Nov | On-sale week" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.source).toMatch(/ unit=orders compare=last compare-label="Last year" overlay=rate overlay-label="Refund rate" overlay-unit="?%"? /);
    expect(r.source).toContain("```annotations\n27 Oct | Bank mandate goes live\n3 Nov | On-sale week\n```\n:::");
    const { doc, errors } = parseDoc(r.source, "a.md");
    expect(errors).toEqual([]);
    expect(doc.records[1]!.chart!.annotations).toHaveLength(2);
  });
  it("without them the block is as before", () => {
    const r = addChart(base, "a.md", o);
    expect(r.ok && !/annotations|compare|overlay/.test(r.source)).toBe(true);
  });
  it("refuses a bad note or column and writes nothing", () => {
    for (const bad of [{ annotations: "5 Jan | not a row" }, { compare: "nope" }, { annotations: "27 Oct | x\\n```\\n:::" }, { overlayLabel: "no overlay" }]) {
      const r = addChart(base, "a.md", { ...o, ...bad });
      expect(r.ok).toBe(false);
    }
  });
  it("the add-chart op takes the same fields", () => {
    const r = runOp(base, "a.md", "add-chart", { ...o, compare: "last", "compare-label": "Last year", overlay: "rate", "overlay-unit": "%", annotations: "27 Oct | Why" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = parseDoc(r.source, "a.md").doc.records[1]!.chart!;
    expect(c.compare?.label).toBe("Last year");
    expect(c.overlay).toEqual({ column: "rate", label: "rate", unit: "%" });
    expect(c.annotations).toEqual([{ label: "27 Oct", text: "Why" }]);
  });
});
