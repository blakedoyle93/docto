// Annotated and comparison charts: the source syntax, what is refused, and the drawing.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { addChart, currentValues, runOp, settableKeys } from "../src/edit.js";
import { elementsOf } from "../src/elements.js";
import { SYSTEM } from "../src/instruct.js";
import { CHART_CSS, CHART_SCRIPT, MAX_ANNOTATIONS, PLOT_MAX_COLUMNS } from "../src/chart-view.js";
import { Doc, h, parseHtml, type El } from "./fake-dom.js";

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

// A chart whose unit is the one given (src() fixes unit=orders, so it is swapped out).
const withUnit = (unit: string, attrs: string, csv: string) => parseDoc(src(attrs, csv).replace("unit=orders ", `unit=${unit} `), "a.md");
const drawUnit = (unit: string, attrs: string, csv: string): El => { const p = withUnit(unit, attrs, csv); expect(p.errors).toEqual([]); return parseHtml(renderLens(p.doc, "po")); };
const msgs = (p: { errors: { message: string }[] }) => p.errors.map((e) => e.message).join("\n");

describe("chart: percent axis", () => {
  const PCT = "week,n,last\nQ1,0,10\nQ2,42.5,50\nQ3,100,\nQ4,7,7";
  it("unit=% and unit=percent draw the axis 0% to 100% whatever the data", () => {
    for (const u of ['"%"', "percent"]) {
      const d = drawUnit(u, "kind=bar compare=last", PCT);
      expect(d.querySelectorAll(".chp-ax span").map((s) => s.textContent)).toEqual(["100%", "75%", "50%", "25%", "0%"]);
      expect(d.querySelectorAll(".chp-bar").map((b) => b.getAttribute("style"))[1]).toBe("height:42.50%");
      expect(d.querySelectorAll(".chp-col")[1]!.getAttribute("aria-label")).toBe("Q2: 42.5% · last: 50%");
    }
  });
  it("a small-valued percent chart still runs to 100", () => {
    const d = drawUnit('"%"', "kind=bar", "week,n\na,2\nb,4");
    expect(d.querySelectorAll(".chp-bar").map((b) => b.getAttribute("style"))).toEqual(["height:2.00%", "height:4.00%"]);
  });
  it("a value over 100 or under 0 is an error that names the row; compare is held to it too", () => {
    const e1 = msgs(withUnit('"%"', "", "week,n\na,50\nb,120"));
    expect(e1).toContain("csv row 2");
    expect(e1).toMatch(/120.*over 100/);
    const e2 = msgs(withUnit("percent", "", "week,n\na,-1"));
    expect(e2).toContain("csv row 1");
    expect(e2).toMatch(/-1.*under 0/);
    const e3 = msgs(withUnit('"%"', "compare=last", "week,n,last\na,5,101"));
    expect(e3).toContain("csv row 1");
    expect(e3).toContain('"last"');
  });
  it("a unit that merely contains a percent sign is not a percent chart", () => {
    expect(withUnit('"% of orders"', "", "week,n\na,500").errors).toEqual([]);
  });
  it("add chart and set refuse it and write nothing", () => {
    const base = `${HEAD}:::claim{id=c1 section=s}\nNumbers.\n:::\n`;
    const r = addChart(base, "a.md", { section: "s", x: "week", y: "n", unit: "%", caption: "Rate", csv: "week,n\\na,140" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toContain("csv row 1");
    const ok = addChart(base, "a.md", { section: "s", x: "week", y: "n", unit: "orders", caption: "Rate", csv: "week,n\\na,140", id: "ch" });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(runOp(ok.source, "a.md", "set", { id: "ch", key: "unit", value: "%" }).ok).toBe(false);
  });
});

describe("chart: per-point n", () => {
  const NCSV = "week,rate,n\nA,10,42\nB,20,8\nC,30,\nD,40,1000";
  const withN = (attrs: string, csv = NCSV) => parseDoc(src(attrs, csv).replace("y=n ", "y=rate "), "a.md");
  const drawN = (attrs: string, csv = NCSV): El => { const p = withN(attrs, csv); expect(p.errors).toEqual([]); return parseHtml(renderLens(p.doc, "po")); };
  const e = (attrs: string, csv = NCSV) => msgs(withN(attrs, csv));
  it("a column called n is read; n=COL names another; an empty cell is no n", () => {
    const c = withN("kind=bar").doc.records[0]!.chart!;
    expect(c.rows.map((r) => r.n)).toEqual([42, 8, undefined, 1000]);
    expect(c.n).toEqual({ column: "n" });
    const d = withN("kind=bar n=size", "week,rate,size\nA,1,5\nB,2,6").doc.records[0]!.chart!;
    expect(d.rows.map((r) => r.n)).toEqual([5, 6]);
    expect(d.n).toEqual({ column: "size" });
  });
  it("no n column: nothing changes", () => {
    const c = withN("kind=bar", "week,rate\nA,1").doc.records[0]!.chart!;
    expect(c.n).toBeUndefined();
    expect(c.rows[0]).toEqual({ label: "A", value: 1 });
  });
  it("a column called n that is the y series is not read as n", () => {
    expect(parse("kind=bar").doc.records[0]!.chart!.n).toBeUndefined();
  });
  it("refuses a bad n, a missing n column, a bad or orphan min-n", () => {
    expect(e("kind=bar n=nope")).toContain('n: the csv header has no column "nope"');
    for (const bad of ["-3", "2.5", "abc", "99999999999", "NaN", "1e3"]) expect(e("kind=bar", `week,rate,n\nA,1,${bad}`)).toContain("csv row 1");
    expect(e("kind=bar min-n=30", "week,rate\nA,1")).toContain("min-n needs");
    for (const v of ["0", "-5", "x", "2.5", "99999999999"]) expect(e(`kind=bar min-n=${v}`)).toContain("min-n");
    expect(e("kind=bar n=week")).toContain("n must name a column other than");
  });
  it("n= is under each label, in the accessible name, the tooltip and the data table; a row with no n has none", () => {
    const d = drawN("kind=bar");
    const cols = d.querySelectorAll(".chp-col");
    expect(cols[0]!.getAttribute("aria-label")).toBe("A: 10 orders · n=42");
    expect(cols[2]!.getAttribute("aria-label")).toBe("C: 30 orders");
    expect(cols[3]!.getAttribute("aria-label")).toBe("D: 40 orders · n=1,000");
    expect(cols[0]!.querySelector(".chp-tip")!.children.map((k) => k.textContent)).toEqual(["A", "10 orders", "n=42"]);
    expect(d.querySelectorAll(".chp-x .chp-xn").map((x) => x.textContent)).toEqual(["n=42", "n=8", "n=1,000"]);
    expect(d.querySelector(".ch-data thead")!.textContent).toContain("n");
    expect(d.querySelector("figure.chart")!.getAttribute("aria-label")).toContain("A: 10 orders, n=42");
  });
  it("works for line, dot and rows (more than 12), and with compare and overlay", () => {
    for (const kind of ["line", "dot"]) {
      const d = drawN(`kind=${kind} compare=cmp overlay=ov`, "week,rate,cmp,ov,n\nA,10,9,1,42\nB,20,8,2,7");
      expect(d.querySelectorAll(".chp-xn").map((x) => x.textContent)).toEqual(["n=42", "n=7"]);
      expect(d.querySelectorAll(".chp-col")[1]!.getAttribute("aria-label")).toContain("n=7");
    }
    const csv = "week,rate,n\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1},${i + 5}`).join("\n");
    const r = drawN("kind=bar", csv);
    const row = r.querySelectorAll(".ch-row")[2]!;
    expect(row.querySelector(".ch-n")!.textContent).toBe("n=7");
    expect(row.getAttribute("aria-label")).toBe("w2: 3 orders · n=7");
    expect(row.getAttribute("title")).toContain("n=7");
  });
  it("with many columns an n goes under each label that is written, and only those", () => {
    const csv = "week,rate,n\n" + Array.from({ length: 12 }, (_, i) => `w${i},${i},${i + 1}`).join("\n");
    const d = drawN("kind=line", csv);
    expect(d.querySelectorAll(".chp-xn").length).toBeLessThan(12);
    expect(d.querySelectorAll(".chp-col")[1]!.getAttribute("aria-label")).toContain("n=2");
  });
  it("min-n flags a low n with a hatched bar and says why; without min-n nothing is flagged", () => {
    expect(drawN("kind=bar").querySelectorAll(".lown")).toHaveLength(0);
    const d = drawN("kind=bar min-n=30");
    expect(d.querySelectorAll(".chp-bar").map((b) => b.classList.contains("lown"))).toEqual([false, true, false, false]);
    expect(d.querySelectorAll(".chp-col")[1]!.getAttribute("aria-label")).toBe("B: 20 orders · n=8, under 30");
    expect(d.querySelector(".chp-lown-note")!.textContent).toBe("Hatched: n under 30");
    // A row with no n is not flagged: nothing is known about it.
    expect(d.querySelectorAll(".chp-col")[2]!.getAttribute("aria-label")).toBe("C: 30 orders");
    expect(withN("kind=bar min-n=30").doc.records[0]!.chart!.n).toEqual({ column: "n", min: 30 });
  });
  it("min-n flags points on a line and a dot chart and rows", () => {
    expect(drawN("kind=dot min-n=30").querySelectorAll(".chp-pt.lown")).toHaveLength(1);
    expect(drawN("kind=line min-n=30").querySelectorAll(".chp-pt.lown")).toHaveLength(1);
    const csv = "week,rate,n\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1},${i + 5}`).join("\n");
    expect(drawN("kind=bar min-n=10", csv).querySelectorAll(".ch-bar.lown")).toHaveLength(5);
    expect(drawN("kind=dot min-n=10", csv).querySelectorAll(".ch-dot.lown")).toHaveLength(5);
  });
  it("set and add take n and min-n; the op does too", () => {
    const base = `${HEAD}:::claim{id=c1 section=s}\nNumbers.\n:::\n`;
    const o = { section: "s", x: "week", y: "rate", unit: "orders", caption: "Rate", csv: NCSV.replace(/\n/g, "\\n"), id: "ch" };
    const r = addChart(base, "a.md", { ...o, n: "n", minN: "30" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.source).toMatch(/ n=n min-n=30 /);
    expect(parseDoc(r.source, "a.md").doc.records[1]!.chart!.n).toEqual({ column: "n", min: 30 });
    const s = runOp(r.source, "a.md", "set", { id: "ch", key: "min-n", value: "50" });
    expect(s.ok).toBe(true);
    if (s.ok) expect(parseDoc(s.source, "a.md").doc.records[1]!.chart!.n?.min).toBe(50);
    const op = runOp(base, "a.md", "add-chart", { ...o, n: "n", "min-n": "30" });
    expect(op.ok).toBe(true);
    expect(addChart(base, "a.md", { ...o, minN: "30" }).ok).toBe(true);
    expect(addChart(base, "a.md", { ...o, minN: "0" }).ok).toBe(false);
  });
  it("hostile cells: control characters, entities and huge or odd numbers draw as text or are refused", () => {
    const bad = "week,rate,n\nA\u0007\u202e,1,5";
    const p = withN("kind=bar", bad);
    expect(msgs(p)).toContain("control or direction");
    expect(p.doc.records[0]?.chart).toBeUndefined();
    const ent = drawN("kind=bar", 'week,rate,n\n"<b>&amp;&#x61;",1e300,4');
    // The only <b> is the tooltip's title, and it holds the label as text.
    expect(ent.querySelectorAll("b").map((x) => x.textContent)).toEqual(["<b>&amp;&#x61;"]);
    for (const v of ["1e400", "-1e400", "NaN", "Infinity"]) expect(e("kind=bar", `week,rate,n\nA,${v},5`)).toContain("csv row 1");
    expect(e("kind=bar", "week,rate,n\nA,1,1e999")).toContain("csv row 1");
    expect(e("kind=bar", "week,rate,n\nA,1,\u0007")).toContain("csv row 1");
    expect(drawN("kind=bar", "week,rate,n\nA,-5,3\nB,5,0").querySelectorAll(".chp-col")).toHaveLength(2);
  });
});

const chartCssOf = () => CHART_CSS;

/** The chart's own page script run on the renderer's own HTML (fake DOM): what a click or a key does. */
function chartPage(attrs: string, csv = CSV, notes?: string) {
  const p = parse(attrs, csv, notes);
  expect(p.errors).toEqual([]);
  const document = new Doc();
  const main = h("main", { id: "doc" });
  main.append(...parseHtml(renderLens(p.doc, "po")).kids);
  document.body.append(main);
  const said: string[] = [];
  const on: Record<string, (e?: unknown) => void> = {};
  const timers: (() => void)[] = [];
  const motion = { reduced: false };
  new Function("document", "addEventListener", "say", "reducedMotion", "setTimeout", CHART_SCRIPT)(document, (n: string, f: () => void) => { on[n] = f; }, (t: string) => said.push(t), () => motion.reduced, (f: () => void) => { timers.push(f); return timers.length; });
  const fig = main.querySelector("figure.chart")!;
  const btn = (s: string) => fig.querySelector(`.ch-key button[data-ser="${s}"]`)!;
  const col = (i: number) => fig.querySelectorAll(".chp-col")[i]!;
  const row = (i: number) => fig.querySelector(`.ch-data tr[data-ci="${i}"]`)!;
  return { document, main, fig, said, on, btn, col, row, timers, motion };
}

describe("legend toggle", () => {
  it("every series in the legend is a button, pressed while it is shown, named by its label", () => {
    const { fig } = chartPage(FULL);
    const bs = fig.querySelectorAll(".ch-key button");
    expect(bs.map((b) => b.getAttribute("data-ser"))).toEqual(["m", "c", "o"]);
    expect(bs.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true", "true"]);
    expect(bs.map((b) => b.getAttribute("type"))).toEqual(["button", "button", "button"]);
    expect(bs.map((b) => b.textContent)).toEqual(["orders", "Last year", "Refund rate (%)"]);
    // A chart with one series has nothing to toggle.
    expect(chartPage("kind=bar").fig.querySelectorAll(".ch-key")).toHaveLength(0);
  });
  it("every mark, value, axis and tooltip line of a series carries its key, so one rule can hide it", () => {
    const { fig } = chartPage(FULL);
    const of = (sel: string) => [...new Set(fig.querySelectorAll(sel).map((e) => e.getAttribute("data-ser")))];
    expect(of(".chp-bar")).toEqual(["m"]);
    expect(of(".chp-v")).toEqual(["m"]);
    expect(of(".chp-cmp")).toEqual(["c"]);
    expect(of(".chp-ov")).toEqual(["o"]);
    expect(of(".chp-ax2")).toEqual(["o"]);
    expect(of(".chp-tip > span[data-ser]")).toEqual(["m", "c", "o"]);
    const line = chartPage("kind=line compare=last overlay=rate").fig;
    expect(line.querySelector(".chp-l-main")!.getAttribute("data-ser")).toBe("m");
    expect(line.querySelector(".chp-l-cmp")!.getAttribute("data-ser")).toBe("c");
    expect(line.querySelector(".chp-l-ov")!.getAttribute("data-ser")).toBe("o");
    const rowsCsv = "week,n,last\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1},${i}`).join("\n");
    const rows = chartPage("kind=bar compare=last", rowsCsv.replace(/\\n/g, "\n")).fig;
    expect(rows.querySelector(".ch-bar")!.getAttribute("data-ser")).toBe("m");
    expect(rows.querySelector(".ch-cmp")!.getAttribute("data-ser")).toBe("c");
    expect(rows.querySelector(".ch-val")!.getAttribute("data-ser")).toBe("m");
  });
  it("a click hides a series (the figure says which, the button is not pressed) and the next shows it again", async () => {
    const { fig, btn } = chartPage(FULL);
    await btn("c").fire("click");
    expect(fig.classList.contains("ch-off-c")).toBe(true);
    expect(btn("c").getAttribute("aria-pressed")).toBe("false");
    expect(btn("m").getAttribute("aria-pressed")).toBe("true");
    expect(fig.classList.contains("ch-off-m")).toBe(false);
    await btn("c").fire("click");
    expect(fig.classList.contains("ch-off-c")).toBe(false);
    expect(btn("c").getAttribute("aria-pressed")).toBe("true");
  });
  it("one chart's toggle leaves another chart alone", async () => {
    const two = parseDoc(`${HEAD}${src(FULL).slice(HEAD.length)}\n${src(FULL).slice(HEAD.length).replace("id=ch ", "id=ch2 ")}`, "a.md");
    expect(two.errors).toEqual([]);
    const document = new Doc();
    const main = h("main", { id: "doc" });
    main.append(...parseHtml(renderLens(two.doc, "po")).kids);
    document.body.append(main);
    new Function("document", "addEventListener", CHART_SCRIPT)(document, () => {});
    const [a, b] = main.querySelectorAll("figure.chart");
    await a!.querySelector('.ch-key button[data-ser="o"]')!.fire("click");
    expect(a!.classList.contains("ch-off-o")).toBe(true);
    expect(b!.classList.contains("ch-off-o")).toBe(false);
  });
  it("the last series on show cannot be hidden: the click is refused and the button says so", async () => {
    const { fig, btn, said } = chartPage("kind=bar compare=last");
    await btn("c").fire("click");
    expect(btn("m").getAttribute("aria-disabled")).toBe("true");
    await btn("m").fire("click");
    expect(fig.classList.contains("ch-off-m")).toBe(false);
    expect(btn("m").getAttribute("aria-pressed")).toBe("true");
    expect(said.join(" ")).toMatch(/at least one/i);
    await btn("c").fire("click");
    expect(btn("m").hasAttribute("aria-disabled")).toBe(false);
  });
  it("nothing is stored: no storage, no cookie, no hash, no network in the script", () => {
    expect(CHART_SCRIPT).not.toMatch(/localStorage|sessionStorage|cookie|location|history|fetch|XMLHttp/);
  });
});

describe("pinned tooltip and the jump to the data table", () => {
  const pinned = (fig: El) => fig.querySelectorAll(".ch-pin").map((e) => e.getAttribute("data-ci"));
  it("every column, row and data table row carries its row number, and a column is a tab stop", () => {
    const { fig } = chartPage(FULL);
    expect(fig.querySelectorAll(".chp-col").map((c) => c.getAttribute("data-ci"))).toEqual(["0", "1", "2"]);
    expect(fig.querySelectorAll(".ch-data tbody tr").map((r) => r.getAttribute("data-ci"))).toEqual(["0", "1", "2"]);
    // A bar with a key is a tab stop (the element script keeps one of them at 0 and walks the rest with the arrows).
    expect(fig.querySelectorAll(".chp-col").every((c) => c.hasAttribute("tabindex"))).toBe(true);
    const rowsCsv = "week,n\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1}`).join("\n");
    const rows = chartPage("kind=bar", rowsCsv).fig;
    expect(rows.querySelectorAll(".ch-row").slice(0, 2).map((r) => r.getAttribute("data-ci"))).toEqual(["0", "1"]);
  });
  it("a click pins that bar's tooltip, opens the data table and flashes the bar's row (scrolled to, not centred)", async () => {
    const { fig, col, row, said, timers } = chartPage(FULL);
    await col(1).fire("click");
    expect(pinned(fig)).toEqual(["1"]);
    expect(fig.querySelector("details.ch-data")!.hasAttribute("open")).toBe(true);
    expect(row(1).classList.contains("el-flash")).toBe(true);
    expect(row(0).classList.contains("el-flash")).toBe(false);
    expect(row(1).scrolled).toEqual([{ behavior: "smooth", block: "nearest" }]);
    expect(said).toEqual(["Showing 27 Oct in the data table"]);
    // The flash is the element-jump flash and goes by itself.
    timers.forEach((t) => t());
    expect(row(1).classList.contains("el-flash")).toBe(false);
  });
  it("a second bar takes the pin; the same bar again keeps it", async () => {
    const { fig, col } = chartPage(FULL);
    await col(0).fire("click");
    await col(2).fire("click");
    expect(pinned(fig)).toEqual(["2"]);
    await col(2).fire("click");
    expect(pinned(fig)).toEqual(["2"]);
  });
  it("Enter and Space on a focused bar do the same, and the focus stays where it was", async () => {
    const { fig, col, row, document } = chartPage(FULL);
    col(1).focus();
    const e = await col(1).fire("keydown", { key: " " });
    expect(e.defaultPrevented).toBe(true);
    expect(pinned(fig)).toEqual(["1"]);
    expect(row(1).classList.contains("el-flash")).toBe(true);
    expect(document.activeElement).toBe(col(1));
    await col(2).fire("keydown", { key: "Enter" });
    expect(pinned(fig)).toEqual(["2"]);
  });
  it("other keys do nothing here (arrows and c belong to the element script, Tab moves on); a modifier is left alone", async () => {
    const { fig, col } = chartPage(FULL);
    for (const key of ["ArrowRight", "ArrowDown", "Home", "c", "Tab", "a"]) { const e = await col(1).fire("keydown", { key }); expect(e.defaultPrevented).toBe(false); }
    await col(1).fire("keydown", { key: "Enter", ctrlKey: true });
    await col(1).fire("keydown", { key: "Enter", metaKey: true });
    expect(pinned(fig)).toEqual([]);
  });
  it("Escape lets go, wherever focus is; a second Escape does nothing", async () => {
    const { fig, col, document } = chartPage(FULL);
    await col(1).fire("click");
    const e = await document.body.fire("keydown", { key: "Escape" });
    expect(pinned(fig)).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
    await document.body.fire("keydown", { key: "Escape" });
    expect(pinned(fig)).toEqual([]);
  });
  it("a press anywhere else lets go (pointerdown, so a tap on a phone counts); a press on the pinned bar does not", async () => {
    const { fig, col, document, main } = chartPage(FULL);
    await col(1).fire("click");
    await col(1).querySelector(".chp-bar")!.fire("pointerdown");
    expect(pinned(fig)).toEqual(["1"]);
    await main.fire("pointerdown");
    expect(pinned(fig)).toEqual([]);
    await col(0).fire("click");
    await document.body.fire("pointerdown");
    expect(pinned(fig)).toEqual([]);
    await col(2).fire("click");
    await fig.querySelector(".ch-key button")!.fire("pointerdown");
    expect(pinned(fig)).toEqual([]);
  });
  it("the legend, the comment badge and the data table's own rows do not pin or jump", async () => {
    const { fig, btn, col, row } = chartPage(FULL);
    await btn("c").fire("click");
    expect(pinned(fig)).toEqual([]);
    expect(fig.querySelector("details.ch-data")!.hasAttribute("open")).toBe(false);
    const badge = h("button", { class: "el-n" });
    col(1).append(badge);
    await badge.fire("click");
    expect(pinned(fig)).toEqual([]);
    await row(1).fire("click");
    expect(pinned(fig)).toEqual([]);
  });
  it("Reduced motion scrolls without animation", async () => {
    const { col, row, motion } = chartPage(FULL);
    motion.reduced = true;
    await col(1).fire("click");
    expect(row(1).scrolled).toEqual([{ behavior: "auto", block: "nearest" }]);
  });
  it("Escape also dismisses a tooltip that hover or focus opened, until the pointer or focus leaves (WCAG 1.4.13)", async () => {
    const { fig, col, document, main } = chartPage(FULL);
    col(1).focus();
    await document.body.fire("keydown", { key: "Escape" });
    expect(fig.querySelectorAll(".ch-hush")).toHaveLength(1);
    await main.fire("pointerover");
    expect(fig.querySelectorAll(".ch-hush")).toHaveLength(0);
    col(2).focus();
    await document.body.fire("keydown", { key: "Escape" });
    expect(col(2).classList.contains("ch-hush")).toBe(true);
    await col(2).fire("focusout");
    expect(fig.querySelectorAll(".ch-hush")).toHaveLength(0);
  });
  it("in the row layout a click or Enter flashes the row's data row but pins nothing (a row has no tooltip)", async () => {
    const csv = "week,n\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1}`).join("\n");
    const { fig, row } = chartPage("kind=bar", csv);
    const r = fig.querySelectorAll(".ch-row")[3]!;
    await r.fire("click");
    expect(pinned(fig)).toEqual([]);
    expect(row(3).classList.contains("el-flash")).toBe(true);
    await fig.querySelectorAll(".ch-row")[4]!.fire("keydown", { key: "Enter" });
    expect(row(4).classList.contains("el-flash")).toBe(true);
  });
  it("a tooltip is drawn out of the flow, so pinning one moves nothing; the pin is not drawn on paper", () => {
    const css = chartCssOf();
    expect(css).toMatch(/\.chp-tip\{display:none;position:absolute/);
    expect(css).toMatch(/\.chp-col\.ch-pin>\.chp-tip/);
    expect(css).toMatch(/@media print\{.*\.chp-col\.ch-pin\{background:none;box-shadow:none\}/);
  });
});

describe("stacked and area charts: series=", () => {
  const SC = "week,n,app,store\n20 Oct,10,5,2\n27 Oct,20,8,\n3 Nov,15,12,4";
  it("reads the columns after y, in order, and an empty cell adds nothing (it is not a zero)", () => {
    const { doc, errors } = parse("kind=stacked series=app,store", SC);
    expect(errors).toEqual([]);
    const c = doc.records[0]!.chart!;
    expect(c.kind).toBe("stacked");
    expect(c.series).toEqual([{ column: "app" }, { column: "store" }]);
    expect(c.rows).toEqual([{ label: "20 Oct", value: 10, series: [5, 2] }, { label: "27 Oct", value: 20, series: [8, undefined] }, { label: "3 Nov", value: 15, series: [12, 4] }]);
    expect(doc.records[0]!.extra).toEqual({});
  });
  it("an area chart with series stacks them, one without is a filled line (no series field at all)", () => {
    expect(parse("kind=area series=app", SC).doc.records[0]!.chart!.series).toEqual([{ column: "app" }]);
    const one = parse("kind=area", SC);
    expect(one.errors).toEqual([]);
    expect(one.doc.records[0]!.chart!.series).toBeUndefined();
    expect(one.doc.records[0]!.chart!.rows[0]).toEqual({ label: "20 Oct", value: 10 });
  });
  it("a single area chart may dip under zero; a stack may not", () => {
    expect(errs("kind=area", "week,n\na,-3\nb,4")).toBe("");
    expect(errs("kind=area series=app", "week,n,app\na,3,1\nb,-4,2")).toContain('csv row 2: -4 in column "n" is under 0, and a stacked chart cannot hold a negative');
  });
  it.each([
    ["kind=stacked", SC, "kind=stacked needs series="],
    ["kind=bar series=app", SC, "series is for kind=stacked or kind=area"],
    ["kind=line series=app", SC, "series is for kind=stacked or kind=area"],
    ["kind=stacked series=nope", SC, 'series: the csv header has no column "nope"'],
    ["kind=stacked series=app,nope", SC, 'no column "nope"'],
    ["kind=stacked series=week", SC, 'series: "week" is already used as x, y, compare, overlay or n'],
    ["kind=stacked series=n", SC, 'series: "n" is already used'],
    ["kind=stacked series=app,app", SC, 'series lists "app" twice'],
    ["kind=stacked series=app,", SC, "series lists an empty column name"],
    ["kind=stacked series=app,,store", SC, "series lists an empty column name"],
    ["kind=stacked series=app,store,a,b", "week,n,app,store,a,b\nx,1,1,1,1,1", "series lists 4 columns, the limit is 3"],
    ["kind=stacked series=app", "week,n,app\na,1,many", 'csv row 1: "many" in column "app" is not a number'],
    ["kind=stacked series=app", "week,n,app\na,1,Infinity", 'in column "app" is not a number'],
    ["kind=stacked series=app", "week,n,app\na,1,-2", 'csv row 1: -2 in column "app" is under 0, and a stacked chart cannot hold a negative'],
    ["kind=stacked series=app", "week,n,app\na,-1,2", 'csv row 1: -1 in column "n" is under 0'],
    ["kind=area series=app", "week,n,app\na,1,-2", "cannot hold a negative"],
    ["kind=stacked series=app compare=app", SC, "compare is for bar, line and dot charts"],
    ["kind=area series=app compare=store", SC, "compare is for bar, line and dot charts"],
    ["kind=area compare=app", SC, "compare is for bar, line and dot charts"],
    ["kind=area min-n=5", "week,n,k\na,1,9", "min-n is for bar, line, dot and stacked charts, not area"],
    ['kind=stacked series="a<b>"', "week,n,a<b>\nx,1,1", "series names must be plain text"],
    ["kind=stacked series=app", "week,n,app\na,1,\u0007", "control or direction"],
  ])("refuses %s", (attrs, csv, msg) => {
    const p = parse(attrs as string, csv as string);
    expect(p.errors.map((e) => e.message).join("\n")).toContain(msg);
    expect(p.doc.records[0]?.chart).toBeUndefined();
  });
  it("on a % axis a stack may not pass 100, and each value is held to 0 to 100 as before", () => {
    const pct = (csv: string) => parseDoc(src("kind=stacked series=app", csv).replace("unit=orders", 'unit="%"'), "a.md").errors.map((e) => e.message).join("\n");
    expect(pct("week,n,app\na,60,50")).toContain("csv row 1: the stack adds up to 110, and a % chart runs from 0 to 100");
    expect(pct("week,n,app\na,60,101")).toContain("is over 100");
    expect(pct("week,n,app\na,60,40\nb,0,100")).toBe("");
  });
  it("the other series may sit with overlay and n", () => {
    const p = parse("kind=stacked series=app overlay=rate n=size", "week,n,app,rate,size\na,1,2,3.5,40");
    expect(p.errors).toEqual([]);
    expect(p.doc.records[0]!.chart!.rows[0]).toEqual({ label: "a", value: 1, series: [2], overlay: 3.5, n: 40 });
  });
  it("hostile series text never echoes whole", () => {
    expect(errs("kind=stacked series=app", `week,n,app\na,1,${"9".repeat(900)}x`).length).toBeLessThan(200);
    expect(errs(`kind=stacked series="${"x".repeat(900)}"`, SC)).toContain("must be plain text of at most 60 characters");
  });
  it("add chart, the add-chart op and set take series; set reads and checks it with the csv", () => {
    const base = `${HEAD}:::claim{id=c1 section=s}\nNumbers.\n:::\n`;
    const o = { section: "s", x: "week", y: "n", unit: "orders", caption: "Orders", csv: SC.replace(/\n/g, "\\n"), id: "ch" };
    const r = addChart(base, "a.md", { ...o, kind: "stacked", series: "app,store" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.source).toMatch(/kind=stacked .* series="?app,store"?/);
    expect(parseDoc(r.source, "a.md").doc.records[1]!.chart!.series).toEqual([{ column: "app" }, { column: "store" }]);
    expect(addChart(base, "a.md", { ...o, kind: "stacked" }).ok).toBe(false);
    expect(addChart(base, "a.md", { ...o, kind: "bar", series: "app" }).ok).toBe(false);
    const op = runOp(base, "a.md", "add-chart", { ...o, kind: "area", series: "app" });
    expect(op.ok).toBe(true);
    const s1 = runOp(r.source, "a.md", "set", { id: "ch", key: "series", value: "app" });
    expect(s1.ok).toBe(true);
    if (s1.ok) expect(parseDoc(s1.source, "a.md").doc.records[1]!.chart!.series).toEqual([{ column: "app" }]);
    // A column that is not in the csv is refused, and nothing is written.
    const s2 = runOp(r.source, "a.md", "set", { id: "ch", key: "series", value: "nope" });
    expect(s2.ok).toBe(false);
    // Turning a stack into a bar chart needs series off first, or both in one set.
    expect(runOp(r.source, "a.md", "set", { id: "ch", key: "kind", value: "bar" }).ok).toBe(false);
    expect(settableKeys("chart")).toContain("series");
    expect(currentValues(parseDoc(r.source, "a.md").doc.records[1]!).series).toBe("app,store");
  });
  it("an approved chart goes back to pending when its series change, and set never approves", () => {
    const base = `${HEAD}:::claim{id=c1 section=s}\nNumbers.\n:::\n`;
    const o = { section: "s", x: "week", y: "n", unit: "orders", caption: "Orders", csv: SC.replace(/\n/g, "\\n"), id: "ch", kind: "stacked", series: "app,store" };
    const r = addChart(base, "a.md", o);
    if (!r.ok) throw new Error("add");
    const approved = r.source.replace("status=pending", "status=approved approved_by=blake approved_on=2026-12-08");
    expect(parseDoc(approved, "a.md").doc.records[1]!.status).toBe("approved");
    const s = runOp(approved, "a.md", "set", { id: "ch", key: "series", value: "app" });
    expect(s.ok).toBe(true);
    if (s.ok) {
      const back = parseDoc(s.source, "a.md").doc.records[1]!;
      expect(back.status).toBe("pending");
      expect(s.source).not.toMatch(/approved_by/);
    }
  });
  it("the instruct prompt, --help and the element chip know a stack", () => {
    expect(SYSTEM).toMatch(/series \(kind stacked or area only/);
    const els = elementsOf(parse("kind=stacked series=app,store", SC).doc.records[0]!);
    expect(els.map((e) => e.key)).toEqual(["20 Oct", "27 Oct", "3 Nov"]);
    expect(els[0]!.label).toBe("Bar · 20 Oct: 17 orders");
    expect(els[1]!.label).toBe("Bar · 27 Oct: 28 orders");
    expect(elementsOf(parse("kind=area series=app", SC).doc.records[0]!)[2]!.label).toBe("Point · 3 Nov: 27 orders");
  });
});

describe("stacked and area drawing", () => {
  const SC = "week,n,app,store\n20 Oct,10,5,2\n27 Oct,20,8,\n3 Nov,15,12,4";
  const style = (e: El) => e.getAttribute("style");
  it("a stacked bar is its layers one on the next, on a scale that fits the tallest stack", () => {
    const d = draw("kind=stacked series=app,store", SC);
    const cols = d.querySelectorAll(".chp-col");
    // The tallest stack is 3 Nov, 31 high: 10 is 32.26% of the way up, 17 is 54.84%.
    expect(cols[0]!.querySelectorAll(".chp-seg").map(style)).toEqual(["bottom:0.00%;height:32.26%", "bottom:32.26%;height:16.13%", "bottom:48.39%;height:6.45%"]);
    // An empty cell draws nothing: two layers, not three.
    expect(cols[1]!.querySelectorAll(".chp-seg").map(style)).toEqual(["bottom:0.00%;height:64.52%", "bottom:64.52%;height:25.81%"]);
    expect(cols[2]!.querySelectorAll(".chp-seg").map((e) => e.getAttribute("data-ser"))).toEqual(["m", "s1", "s2"]);
    expect(cols[2]!.querySelectorAll(".chp-seg").map((e) => e.className)).toEqual(["chp-seg chs-0", "chp-seg chs-1 up", "chp-seg chs-2 up"]);
    expect(d.querySelectorAll(".chp-bar")).toHaveLength(0);
    expect(d.querySelector(".chp-ax")!.textContent).toBe("310");
    // The total is written over the stack, not y alone, and it is tied to no one layer.
    expect(cols.map((c) => c.querySelector(".chp-v")!.textContent)).toEqual(["17", "28", "31"]);
    expect(cols[0]!.querySelector(".chp-v")!.hasAttribute("data-ser")).toBe(false);
  });
  it("the legend has a button for every layer, named by its column, and the overlay after them", () => {
    const d = draw("kind=stacked series=app,store overlay=rate overlay-label=Refunds", "week,n,app,store,rate\na,1,2,3,4\nb,2,3,4,5");
    expect(d.querySelectorAll(".ch-key button").map((b) => [b.getAttribute("data-ser"), b.textContent])).toEqual([["m", "n"], ["s1", "app"], ["s2", "store"], ["o", "Refunds"]]);
    expect(d.querySelectorAll(".ch-key i").map((i) => i.className)).toEqual(["ch-k chs-0", "ch-k chs-1", "ch-k chs-2", "ch-k ch-k-ov"]);
  });
  it("the tooltip and the name say the total and each layer; an empty cell is left out", () => {
    const d = draw("kind=stacked series=app,store", SC, "27 Oct | A launch");
    const cols = d.querySelectorAll(".chp-col");
    expect(cols[0]!.querySelector(".chp-tip")!.children.map((k) => k.textContent)).toEqual(["20 Oct", "Total 17 orders", "n: 10 orders", "app: 5 orders", "store: 2 orders"]);
    expect(cols[1]!.getAttribute("aria-label")).toBe("27 Oct: Total 28 orders · n: 20 orders · app: 8 orders · A launch");
    expect(cols[1]!.querySelectorAll(".chp-tip > span").map((k) => k.getAttribute("data-ser"))).toEqual([null, "m", "s1", null]);
    expect(d.querySelector("figure")!.getAttribute("aria-label")).toContain("27 Oct: Total 28 orders, n: 20 orders, app: 8 orders, note: A launch");
    // The flag sits at the top of the stack.
    expect(style(cols[1]!.querySelector(".chp-flag")!)).toBe("--at:90.32%");
  });
  it("the data table has a column for each layer and the total", () => {
    const d = draw("kind=stacked series=app,store", SC);
    expect(d.querySelectorAll(".ch-data thead th").map((t) => t.textContent)).toEqual(["week", "n (orders)", "app (orders)", "store (orders)", "Total (orders)"]);
    expect(d.querySelectorAll(".ch-data tbody tr").map((r) => r.children.map((c) => c.textContent))).toEqual([["20 Oct", "10", "5", "2", "17"], ["27 Oct", "20", "8", "", "28"], ["3 Nov", "15", "12", "4", "31"]]);
  });
  it("more than 12 stacked bars are rows, each a stack of boxes left to right with the total at the end", () => {
    const csv = "week,n,app\n" + Array.from({ length: PLOT_MAX_COLUMNS + 1 }, (_, i) => `w${i},${i + 1},${i % 3}`).join("\n");
    const d = draw("kind=stacked series=app", csv);
    expect(d.querySelectorAll(".chp-col")).toHaveLength(0);
    const rows = d.querySelectorAll(".ch-row");
    expect(rows).toHaveLength(PLOT_MAX_COLUMNS + 1);
    // The tallest stack is w11, 12 + 2 = 14: w1 is 2 and 1 of it.
    expect(rows[1]!.querySelectorAll(".ch-seg").map(style)).toEqual(["left:0.00%;width:14.29%", "left:14.29%;width:7.14%"]);
    expect(rows[1]!.querySelector(".ch-val")!.textContent).toBe("3 orders");
    expect(rows[12]!.querySelectorAll(".ch-seg")).toHaveLength(1);
  });
  it("an area is a filled box per layer under a line along its top; there are no bars", () => {
    const d = draw("kind=area series=app,store", SC);
    const areas = d.querySelectorAll(".chp-area");
    expect(areas.map((a) => a.className)).toEqual(["chp-area chs-0", "chp-area chs-1", "chp-area chs-2"]);
    expect(areas.map((a) => a.getAttribute("data-ser"))).toEqual(["m", "s1", "s2"]);
    // y: three points along the top, then the same x back along the bottom (zero), as percentages of the plot.
    expect(style(areas[0]!)).toBe("clip-path:polygon(16.667% 67.74%,50.000% 35.48%,83.333% 51.61%,83.333% 100.00%,50.000% 100.00%,16.667% 100.00%)");
    expect(d.querySelectorAll(".chp-lines polyline").map((l) => l.className)).toEqual(["chp-l-s0", "chp-l-s1", "chp-l-s2"]);
    expect(d.querySelectorAll(".chp-bar, .chp-seg, .chp-pt")).toHaveLength(0);
    expect(d.querySelectorAll(".chp-col")).toHaveLength(3);
    // An area of any length is a plot, as a line is.
    const csv = "week,n,app\n" + Array.from({ length: 30 }, (_, i) => `w${i},${i},1`).join("\n");
    expect(draw("kind=area series=app", csv).querySelectorAll(".chp-col")).toHaveLength(30);
  });
  it("an area with no series is a filled line: one fill, a line, a point on each column", () => {
    const d = draw("kind=area", "week,n\na,1\nb,3\nc,2");
    expect(d.querySelectorAll(".chp-area-one")).toHaveLength(1);
    expect(d.querySelectorAll(".chp-l-main")).toHaveLength(1);
    expect(d.querySelectorAll(".chp-pt")).toHaveLength(3);
    expect(d.querySelectorAll(".ch-key")).toHaveLength(0);
  });
  it("min-n hatches a stacked bar over its colours, and a note does too; neither hides the layers", () => {
    const d = draw("kind=stacked series=app min-n=30 n=size", "week,n,app,size\na,1,2,10\nb,2,3,50", "b | Launch");
    const cols = d.querySelectorAll(".chp-col");
    expect(cols[0]!.querySelectorAll(".chp-seg").map((e) => e.classList.contains("lown"))).toEqual([true, true]);
    expect(cols[1]!.querySelectorAll(".chp-seg").map((e) => e.classList.contains("lown"))).toEqual([false, false]);
    expect(cols[1]!.querySelectorAll(".chp-seg").map((e) => e.classList.contains("noted"))).toEqual([true, true]);
    expect(cols[0]!.querySelector(".chp-tip")!.textContent).toContain("n=10, under 30");
  });
  it("a layer's legend button hides its boxes and its tooltip line, and the stack closes up and counts only what is on", async () => {
    const { fig, btn } = chartPage("kind=stacked series=app,store", SC);
    const totals = () => fig.querySelectorAll(".chp-v").map((v) => v.textContent);
    expect(totals()).toEqual(["17", "28", "31"]);
    await btn("s1").fire("click");
    expect(fig.classList.contains("ch-off-s1")).toBe(true);
    expect(fig.classList.contains("ch-some-off")).toBe(true);
    expect(fig.querySelectorAll(".ch-key button").map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "true"]);
    // Blake's walkthrough: the store layer sat in the air where app had been. Now it rests on n, and the totals are n + store.
    expect(fig.classList.contains("ch-re")).toBe(true);
    expect(totals()).toEqual(["12", "20", "19"]);
    await btn("s1").fire("click");
    expect(fig.classList.contains("ch-some-off")).toBe(false);
    expect(totals()).toEqual(["17", "28", "31"]);
    // The rules that do the hiding are there for every layer, on screen only (paper shows them all).
    const css = chartCssOf();
    for (const k of ["m", "s1", "s2", "s3"]) expect(css).toContain(`.ch-off-${k} [data-ser="${k}"]:not(.ch-kb){display:none}`);
    expect(css).toMatch(/@media screen\{\.ch-some-off:not\(\.ch-re\) \.ch-stk/);
  });
  it("the layers' fills differ by pattern too, not by hue alone", () => {
    const css = chartCssOf();
    const fills = [0, 1, 2, 3].map((j) => new RegExp(`\\.chs-${j}\\{background:([^}]*)\\}`).exec(css)![1]!);
    expect(fills[0]).not.toContain("gradient");
    for (const f of fills.slice(1)) expect(f).toMatch(/gradient/);
    expect(new Set(fills).size).toBe(4);
  });
  it("hostile column names and labels are escaped in every place a stack draws them", () => {
    const { doc, errors } = parse("kind=stacked series=app", "week,n,app\n\"<img src=x onerror=alert(1)>\",1,2");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "po");
    expect(html).not.toContain("<img");
  });
});
