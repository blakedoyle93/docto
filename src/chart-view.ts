// The chart drawing. Up to PLOT_MAX_COLUMNS bars or dots, and a line of any length, are drawn as a column plot;
// longer bar and dot charts stay as rows, which read better on a phone. Either way a chart can carry a comparison
// series (dashed, behind), an overlay series on its own scale (thin line) and numbered notes on rows.
// Everything is HTML and CSS plus one small inline SVG for the lines: no script, no library.
import type { DocRecord } from "./records.js";
import { isPercentUnit } from "./parse.js";

export { MAX_ANNOTATIONS } from "./parse.js";

/** More bars or dots than this are drawn as rows. */
export const PLOT_MAX_COLUMNS = 12;
/** Up to this many columns show their value above the bar and every x label. */
const PLOT_VALUES_MAX = 8;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export function chartHtml(r: DocRecord, elAttr: (key: string) => string = () => "", sourceTitle: (id: string) => string | undefined = () => undefined): string {
  const c = r.chart!;
  const n = c.rows.length;
  // A % chart is drawn 0 to 100% whatever the data (the parser refuses a value outside it).
  const percent = isPercentUnit(c.unit);
  const fmt = (v: number) => (percent ? `${num(v)}%` : `${num(v)} ${c.unit}`);
  const nTxt = (v: number) => `n=${num(v)}`;
  const minN = c.n?.min;
  const low = (x: { n?: number }) => minN !== undefined && x.n !== undefined && x.n < minN;
  const ofmt = (v: number) => `${num(v)} ${c.overlay?.unit ?? ""}`.trim();
  // kind=stacked, and kind=area with series=, stack y and the series columns in order. An empty cell adds nothing.
  const sCols = c.series ?? [];
  const stack = sCols.length > 0;
  const isStacked = c.kind === "stacked";
  const isArea = c.kind === "area";
  const SER = ["m", "s1", "s2", "s3"];
  const layerName = (j: number) => (j === 0 ? c.y : sCols[j - 1]!.column);
  const layers = (x: { value: number; series?: (number | undefined)[] }): (number | undefined)[] => [x.value, ...sCols.map((_, j) => x.series?.[j])];
  const total = (x: { value: number; series?: (number | undefined)[] }) => layers(x).reduce<number>((a, v) => a + (v ?? 0), 0);
  /** Where each layer starts and ends on the value axis: a layer sits on the one before it. */
  const bands = (x: { value: number; series?: (number | undefined)[] }): [number, number][] => { let lo = 0; return layers(x).map((v) => { const b: [number, number] = [lo, lo + (v ?? 0)]; lo = b[1]; return b; }); };
  // One scale for the series and its comparison: they are the same unit. The overlay has its own.
  const all = stack ? c.rows.map(total) : c.rows.flatMap((x) => (x.compare === undefined ? [x.value] : [x.value, x.compare]));
  const max = percent ? 100 : Math.max(...all, 0) || 1;
  const min = percent ? 0 : Math.min(...all, 0);
  const pct = (v: number) => (((v - min) / (max - min || 1)) * 100).toFixed(2);
  // A bar runs from zero to its value. With no value under zero that is from the floor up, written as before;
  // with one, zero is a line part way up and a bar under zero hangs down from it.
  const zero = Number(pct(0));
  const span = (v: number, size: "height" | "width", from: "bottom" | "left") => {
    if (min >= 0) return `${size}:${pct(v)}%`;
    const p = Number(pct(v));
    return `${from}:${Math.min(p, zero).toFixed(2)}%;${size}:${Math.abs(p - zero).toFixed(2)}%`;
  };
  /** The size of a layer from `lo` to `hi`, as a percentage of the axis (worked from the values, so rounding is not added up). */
  const gap = (lo: number, hi: number) => (((hi - lo) / (max - min || 1)) * 100).toFixed(2);
  const neg = (v: number) => (v < 0 ? " neg" : "");
  const zeroLine = (cls: string, from: "bottom" | "left") => (min < 0 ? `<span class="${cls}" style="${from}:${zero.toFixed(2)}%"></span>` : "");
  const ov = c.rows.flatMap((x) => (x.overlay === undefined ? [] : [x.overlay]));
  const omax = Math.max(...ov, 0) || 1;
  const omin = Math.min(...ov, 0);
  const opct = (v: number) => ((v - omin) / (omax - omin || 1)) * 100;

  // Notes are numbered in the order of the chart's rows, so the numbers read left to right (or top to bottom).
  const noteOf = new Map<string, { n: number; text: string }>();
  for (const x of c.rows) {
    const a = c.annotations?.find((y) => y.label === x.label);
    if (a && !noteOf.has(x.label)) noteOf.set(x.label, { n: noteOf.size + 1, text: a.text });
  }
  // A label drawn twice has its note on the first row only, as it has its comment key.
  const noted = new Set<string>();
  const note = (label: string) => { if (noted.has(label)) return undefined; const a = noteOf.get(label); if (a) noted.add(label); return a; };
  const rows = c.rows.map((x) => ({ ...x, note: note(x.label) }));
  type Row = (typeof rows)[number];

  /** Every fact about one row, most important first. `ser` is the legend series it belongs to ("" for the row itself). */
  const facts = (x: Row): { ser: string; t: string }[] => [
    ...(stack
      ? [{ ser: "", t: `Total ${fmt(total(x))}` }, ...layers(x).flatMap((v, j) => (v === undefined ? [] : [{ ser: SER[j]!, t: `${layerName(j)}: ${fmt(v)}` }]))]
      : [{ ser: "m", t: fmt(x.value) }]),
    ...(c.compare && x.compare !== undefined ? [{ ser: "c", t: `${c.compare.label}: ${fmt(x.compare)}` }] : []),
    ...(c.overlay && x.overlay !== undefined ? [{ ser: "o", t: `${c.overlay.label}: ${ofmt(x.overlay)}` }] : []),
    ...(x.n !== undefined ? [{ ser: "", t: low(x) ? `${nTxt(x.n)}, under ${num(minN!)}` : nTxt(x.n) }] : []),
  ];
  const said = (x: Row, sep: string) => [`${x.label}: ${facts(x)[0]!.t}`, ...facts(x).slice(1).map((f) => f.t), ...(x.note ? [x.note.text] : [])].join(sep);
  const alt = `${r.caption ?? ""}. ${rows.map((x) => [`${x.label}: ${facts(x)[0]!.t}`, ...facts(x).slice(1).map((f) => f.t), ...(x.note ? [`note: ${x.note.text}`] : [])].join(", ")).join("; ")}`;
  /** The attribute that ties a mark to its legend entry: the legend toggle hides everything that carries it. */
  const ser = (k: string) => (k ? ` data-ser="${k}"` : "");
  // A stack's layer values, so the page can stack again what is still shown when a legend entry hides a layer.
  const vs = (x: Row) => (stack && min >= 0 ? ` data-vs="${layers(x).map((v) => v ?? "").join(",")}"` : "");

  // The legend: one button a series. Pressed means shown; the page script hides and shows it (nothing is stored).
  const legend: { id: string; sw: string; label: string }[] = [
    ...(stack ? [0, ...sCols.map((_, j) => j + 1)].map((j) => ({ id: SER[j]!, sw: `chs-${j}`, label: layerName(j) })) : [{ id: "m", sw: `ch-k-main ch-k-${c.kind}`, label: c.unit }]),
    ...(c.compare ? [{ id: "c", sw: "ch-k-cmp", label: c.compare.label }] : []),
    ...(c.overlay ? [{ id: "o", sw: "ch-k-ov", label: `${c.overlay.label}${c.overlay.unit ? ` (${c.overlay.unit})` : ""}` }] : []),
  ];
  const key = legend.length > 1
    ? `<ul class="ch-key" aria-label="Series: press one to hide or show it">${legend.map((l) => `<li><button type="button" class="ch-kb" data-ser="${l.id}" aria-pressed="true"><i class="ch-k ${l.sw}"></i><span>${esc(l.label)}</span></button></li>`).join("")}</ul>`
    : "";
  const lowNote = minN !== undefined ? `<p class="chp-lown-note">Hatched: n under ${esc(num(minN))}</p>` : "";
  const ovNote = c.overlay && ov.length ? `<p class="chp-ovnote"${ser("o")}>Line: ${esc(c.overlay.label)}, on its own scale (${esc(num(omin))} to ${esc(ofmt(omax))})</p>` : "";

  let plot: string;
  if (c.kind === "line" || isArea || n <= PLOT_MAX_COLUMNS) {
    // A line is drawn only between neighbours that both have a value: an empty cell is a gap, not a slope across it.
    const line = (cls: string, k: string, pick: (x: Row) => number | undefined, at: (v: number) => number) => {
      const runs: string[][] = [[]];
      rows.forEach((x, i) => { const v = pick(x); if (v === undefined) runs.push([]); else runs[runs.length - 1]!.push(`${i + 0.5},${(100 - at(v)).toFixed(2)}`); });
      return runs.filter((r) => r.length > 1).map((r) => `<polyline class="${cls}"${ser(k)} points="${r.join(" ")}"/>`).join("");
    };
    // An area is a clipped box (so its pattern is drawn in pixels, not stretched with the viewBox) under a line along its top.
    const area = (j: number, k: string, lower: (x: Row) => number, upper: (x: Row) => number) => {
      const X = (i: number) => (((i + 0.5) / n) * 100).toFixed(3);
      const Y = (v: number) => (100 - Number(pct(v))).toFixed(2);
      const pts = [...rows.map((x, i) => `${X(i)}% ${Y(upper(x))}%`), ...rows.map((x, i) => `${X(i)}% ${Y(lower(x))}%`).reverse()];
      return `<div class="chp-area ${stack ? `chs-${j}` : "chp-area-one"}"${ser(k)} style="clip-path:polygon(${pts.join(",")})"></div>`;
    };
    const areas = !isArea ? "" : stack ? layers(rows[0]!).map((_, j) => area(j, SER[j]!, (x) => bands(x)[j]![0], (x) => bands(x)[j]![1])).join("") : area(0, "m", () => 0, (x) => x.value);
    const lines =
      (c.kind === "line" && c.compare ? line("chp-l-cmp", "c", (x) => x.compare, (v) => Number(pct(v))) : "") +
      (c.kind === "line" || (isArea && !stack) ? line("chp-l-main", "m", (x) => x.value, (v) => Number(pct(v))) : "") +
      (isArea && stack ? layers(rows[0]!).map((_, j) => line(`chp-l-s${j}`, SER[j]!, (x) => bands(x)[j]![1], (v) => Number(pct(v)))).join("") : "") +
      (c.overlay && ov.length ? line("chp-l-ov", "o", (x) => x.overlay, opct) : "");
    const svg = lines ? `<svg class="chp-lines" viewBox="0 0 ${n} 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>` : "";
    const showValues = n <= PLOT_VALUES_MAX;
    // With many columns only some x labels are written: each then has the room of `every` columns.
    const every = n <= PLOT_VALUES_MAX ? 1 : Math.ceil(n / 6);
    const cols = rows
      .map((x, i) => {
        const p = pct(x.value);
        const top = stack ? pct(total(x)) : pct(Math.max(x.value, x.compare ?? x.value, c.kind === "bar" || c.kind === "dot" ? Math.min(0, max) : x.value));
        const segs = () => bands(x).map(([lo, hi], j) => (layers(x)[j] ? `<span class="chp-seg chs-${j}${j ? " up" : ""}${x.note ? " noted" : ""}${low(x) ? " lown" : ""}"${ser(SER[j]!)} style="bottom:${pct(lo)}%;height:${gap(lo, hi)}%"></span>` : "")).join("");
        const side = i < n / 3 ? " chp-lt" : i >= (2 * n) / 3 ? " chp-rt" : "";
        const tip = `<span class="chp-tip" aria-hidden="true"><b>${esc(x.label)}</b>${facts(x).map((f) => `<span${ser(f.ser)}>${esc(f.t)}</span>`).join("")}${x.note ? `<span class="chp-tip-note">${esc(x.note.text)}</span>` : ""}</span>`;
        return (
          `<div class="chp-col${side}" role="group" aria-label="${esc(said(x, " · "))}" data-ci="${i}"${vs(x)}${elAttr(x.label)}>` +
          (x.compare === undefined ? "" : c.kind === "bar" ? `<span class="chp-cmp${neg(x.compare)}"${ser("c")} style="${span(x.compare, "height", "bottom")}"></span>` : `<span class="chp-cpt"${ser("c")} style="bottom:${pct(x.compare)}%"></span>`) +
          (isStacked ? segs() : stack ? "" : c.kind === "bar" ? `<span class="chp-bar${neg(x.value)}${x.note ? " noted" : ""}${low(x) ? " lown" : ""}"${ser("m")} style="${span(x.value, "height", "bottom")}"></span>` : `${c.kind === "dot" ? `<span class="chp-stem"${ser("m")} style="${span(x.value, "height", "bottom")}"></span>` : ""}<span class="chp-pt${low(x) ? " lown" : ""}"${ser("m")} style="bottom:${p}%"></span>`) +
          (x.overlay === undefined ? "" : `<span class="chp-ov"${ser("o")} style="bottom:${opct(x.overlay).toFixed(2)}%"></span>`) +
          (showValues ? `<span class="chp-v"${stack ? "" : ser("m")} style="bottom:${top}%" aria-hidden="true">${esc(num(stack ? total(x) : x.value))}</span>` : "") +
          (x.note ? `<span class="chp-flag"${stack ? "" : ser("m")} style="--at:${top}%">${x.note.n}</span>` : "") +
          tip +
          `</div>`
        );
      })
      .join("");
    const xs = rows.map((x, i) => (i % every === 0 ? `<span style="grid-column:${i + 1}/span ${Math.min(every, n - i)}">${esc(x.label)}${x.n === undefined ? "" : `<small class="chp-xn">${esc(nTxt(x.n))}</small>`}</span>` : "")).join("");
    plot =
      `<div class="chp chp-k-${c.kind}${stack ? " ch-stk" : ""}${showValues ? " chp-vals" : ""}${n > 24 ? " chp-dense" : ""}" style="--n:${n}">` +
      (percent
        ? `<div class="chp-ax chp-ax-pct" aria-hidden="true">${[100, 75, 50, 25, 0].map((t) => `<span style="--k:${(100 - t) / 100}">${t}%</span>`).join("")}</div>`
        : `<div class="chp-ax" aria-hidden="true"><span>${esc(num(max))}</span><span>${esc(num(min))}</span></div>`) +
      `<div class="chp-plot">${percent ? [25, 50, 75].map((t) => `<span class="chp-gl" style="--k:${(100 - t) / 100}"></span>`).join("") : ""}${c.kind === "line" || isArea ? "" : zeroLine("chp-zero", "bottom")}${areas}${svg}${cols}</div>` +
      (c.overlay && ov.length ? `<div class="chp-ax chp-ax2"${ser("o")} aria-hidden="true"><span>${esc(ofmt(omax))}</span><span>${esc(ofmt(omin))}</span></div>` : "") +
      `<div class="chp-x${every > 1 ? " chp-x-some" : ""}" aria-hidden="true">${xs}</div>` +
      `</div>${ovNote}${lowNote}`;
  } else {
    plot =
      `<div class="ch-rows${stack ? " ch-stk" : ""}">` +
      rows
        .map(
          (x, i) =>
            `<div class="ch-row" role="group" aria-label="${esc(said(x, " · "))}" title="${esc(said(x, " · "))}" data-ci="${i}"${vs(x)}${elAttr(x.label)}><span class="ch-label">${esc(x.label)}${x.note ? `<span class="ch-flag">${x.note.n}</span>` : ""}${x.n === undefined ? "" : `<small class="ch-n">${esc(nTxt(x.n))}</small>`}</span>` +
            `<span class="ch-track">${c.kind === "bar" ? zeroLine("ch-zero", "left") : ""}` +
            (x.compare === undefined ? "" : `<span class="ch-cmp${neg(x.compare)}"${ser("c")} style="${span(x.compare, "width", "left")}"></span>`) +
            (isStacked ? bands(x).map(([lo, hi], j) => (layers(x)[j] ? `<span class="ch-seg chs-${j}${j ? " up" : ""}${x.note ? " noted" : ""}${low(x) ? " lown" : ""}"${ser(SER[j]!)} style="left:${pct(lo)}%;width:${gap(lo, hi)}%"></span>` : "")).join("") : `<span class="${c.kind === "bar" ? `ch-bar${x.note ? " noted" : ""}${low(x) ? " lown" : ""}` : `ch-dot${low(x) ? " lown" : ""}`}"${ser("m")} style="${c.kind === "bar" ? span(x.value, "width", "left") : `left:${pct(x.value)}%`}"></span>`) +
            (x.overlay === undefined ? "" : `<span class="ch-ov"${ser("o")} style="left:${opct(x.overlay).toFixed(2)}%"></span>`) +
            `</span><span class="ch-val"${stack ? "" : ser("m")}>${esc(fmt(stack ? total(x) : x.value))}</span></div>`,
        )
        .join("") +
      `</div>${c.overlay && ov.length ? `<p class="chp-ovnote"${ser("o")}>Mark: ${esc(c.overlay.label)}, on its own scale (${esc(num(omin))} to ${esc(ofmt(omax))})</p>` : ""}${lowNote}`;
  }

  const notes = noteOf.size
    ? `<ol class="ch-notes">${[...noteOf].map(([label, a]) => `<li><b>${a.n}</b><span class="ch-note-x">${esc(label)}</span> ${esc(a.text)}</li>`).join("")}</ol>`
    : "";
  const unit = (u: string) => (u ? ` (${esc(u)})` : "");
  // "days (days)": a column already named for its unit does not repeat it.
  const yUnit = c.unit && c.y.trim().toLowerCase() === c.unit.trim().toLowerCase() ? "" : unit(c.unit);
  const table =
    `<details class="ch-data"><summary>Data table</summary><div class="ch-data-wrap"><table><thead><tr><th scope="col">${esc(c.x)}</th><th scope="col">${esc(c.y)}${yUnit}</th>` +
    sCols.map((s) => `<th scope="col">${esc(s.column)}${unit(c.unit)}</th>`).join("") +
    (stack ? `<th scope="col">Total${unit(c.unit)}</th>` : "") +
    (c.compare ? `<th scope="col">${esc(c.compare.label)}${unit(c.unit)}</th>` : "") +
    (c.overlay ? `<th scope="col">${esc(c.overlay.label)}${unit(c.overlay.unit)}</th>` : "") +
    (c.n ? `<th scope="col">n</th>` : "") +
    (noteOf.size ? `<th scope="col" class="ch-data-note">Note</th>` : "") +
    `</tr></thead><tbody>` +
    rows
      .map(
        (x, i) =>
          `<tr data-ci="${i}"><th scope="row">${esc(x.label)}</th><td>${esc(num(x.value))}</td>` +
          sCols.map((_, j) => `<td>${x.series?.[j] === undefined ? "" : esc(num(x.series[j]!))}</td>`).join("") +
          (stack ? `<td>${esc(num(total(x)))}</td>` : "") +
          (c.compare ? `<td>${x.compare === undefined ? "" : esc(num(x.compare))}</td>` : "") +
          (c.overlay ? `<td>${x.overlay === undefined ? "" : esc(num(x.overlay))}</td>` : "") +
          (c.n ? `<td>${x.n === undefined ? "" : esc(num(x.n))}</td>` : "") +
          (noteOf.size ? `<td class="ch-data-note">${x.note ? esc(x.note.text) : ""}</td>` : "") +
          `</tr>`,
      )
      .join("") +
    `</tbody></table></div></details>`;
  // The source is named by its own words, never its id; no title, no line.
  const srcTitle = c.source ? sourceTitle(c.source)?.trim() : undefined;
  const srcLine = c.source && srcTitle ? ` <span class="ch-src">Source: <a href="#rec-${esc(c.source)}" data-jump="${esc(c.source)}">${esc(srcTitle)}</a></span>` : "";
  return `<figure class="chart" role="group" aria-label="${esc(alt)}">${key}${plot}${notes}${table}<figcaption><span class="fc-t">${esc(r.caption ?? "")}</span>${srcLine}</figcaption></figure>`;
}

/**
 * Paper has no hover and no details to open: every chart prints its data table, and closes it again after.
 * The legend buttons hide and show a series (a class on the figure, a pressed state on the button, nothing stored).
 * Needs only `document` and `addEventListener`; `say` is used when the page has it.
 */
export const CHART_SCRIPT = `
let chartOpened=[];
function chartPrint(on){
  // Paper shows every layer, so a stack the reader thinned is drawn whole for print and as it was after.
  document.querySelectorAll("figure.ch-re").forEach(f=>chRestack(f,on));
  if(on){chartOpened=[...document.querySelectorAll("details.ch-data:not([open])")];chartOpened.forEach(d=>{d.open=true;});}
  else{chartOpened.forEach(d=>{d.open=false;});chartOpened=[];}
}
if(typeof addEventListener==="function"){addEventListener("beforeprint",()=>chartPrint(true));addEventListener("afterprint",()=>chartPrint(false));}
// A legend entry hides or shows its series. At least one series stays on show: the last one is marked aria-disabled.
function chToggle(b){
  const fig=b.closest("figure.chart"),s=b.getAttribute("data-ser");
  if(!fig||!s||!/^[a-z][a-z0-9]{0,2}$/.test(s))return;
  const all=[...fig.querySelectorAll(".ch-key button.ch-kb")];
  const hide=b.getAttribute("aria-pressed")==="true";
  if(hide&&all.filter(x=>x.getAttribute("aria-pressed")==="true").length<2){
    if(typeof say==="function")say("At least one series stays shown");
    return;
  }
  b.setAttribute("aria-pressed",hide?"false":"true");
  fig.classList.toggle("ch-off-"+s,hide);
  const on=all.filter(x=>x.getAttribute("aria-pressed")==="true");
  all.forEach(x=>{if(on.length===1&&x===on[0])x.setAttribute("aria-disabled","true");else x.removeAttribute("aria-disabled");});
  fig.classList.toggle("ch-some-off",on.length<all.length);
  chRestack(fig);
}
// A hidden layer drops out of a stack: what is still shown stacks from the floor again, on a scale fitted to it, and
// each total counts only the layers on show. (A stack with a value under zero carries no data-vs and keeps the old way.)
function chRestack(fig,all){
  const cs=[...fig.querySelectorAll("[data-vs]")];if(!cs.length)return;
  fig.classList.add("ch-re");
  const S=["m","s1","s2","s3"],on=S.map(k=>all||!fig.classList.contains("ch-off-"+k)),row=!!fig.querySelector(".ch-rows");
  const vals=cs.map(c=>c.dataset.vs.split(",").map(v=>+v||0)),tot=vals.map(v=>v.reduce((a,x,j)=>a+(on[j]?x:0),0));
  const max=fig.querySelector(".chp-ax-pct")?100:Math.max(...tot)||1,P=v=>(v/max*100).toFixed(2),nf=v=>v.toLocaleString("en-US",{maximumFractionDigits:2});
  const band=(i,j)=>{let lo=0;for(let k=0;k<j;k++)if(on[k])lo+=vals[i][k];return [lo,lo+vals[i][j]];};
  cs.forEach((c,i)=>{
    S.forEach((k,j)=>{const s=c.querySelector('.chp-seg[data-ser="'+k+'"],.ch-seg[data-ser="'+k+'"]');if(!s||!on[j])return;const [lo,hi]=band(i,j);
      if(row){s.style.left=P(lo)+"%";s.style.width=P(hi-lo)+"%";}else{s.style.bottom=P(lo)+"%";s.style.height=P(hi-lo)+"%";}});
    const t=c.querySelector(".chp-v,.ch-val");if(t){t.textContent=t.textContent.replace(/^[0-9][0-9,.]*/,nf(tot[i]));if(!row)t.style.bottom=P(tot[i])+"%";}
    const f=c.querySelector(".chp-flag");if(f)f.style.setProperty("--at",P(tot[i])+"%");
    const tt=c.querySelector(".chp-tip > span:not([data-ser])");if(tt)tt.textContent=tt.textContent.replace(/^Total [0-9][0-9,.]*/,"Total "+nf(tot[i]));
  });
  const ax=fig.querySelector(".chp-ax:not(.chp-ax-pct):not(.chp-ax2) > span");if(ax)ax.textContent=nf(max);
  // A stacked area: each layer's outline and fill, drawn again on the bands of what is shown.
  const n=cs.length,X=i=>((i+.5)/n*100).toFixed(3)+"%",Y=v=>(100-P(v))+"%";
  S.forEach((k,j)=>{
    if(!on[j])return;
    const a=fig.querySelector('.chp-area[data-ser="'+k+'"]');
    if(a){const up=cs.map((_,i)=>X(i)+" "+Y(band(i,j)[1])),dn=cs.map((_,i)=>X(i)+" "+Y(band(i,j)[0])).reverse();a.style.clipPath="polygon("+up.concat(dn).join(",")+")";}
    fig.querySelectorAll('polyline[data-ser="'+k+'"]').forEach(l=>l.setAttribute("points",cs.map((_,i)=>(i+.5)+","+(100-P(band(i,j)[1])).toFixed(2)).join(" ")));
  });
}
// A bar (or a row of the long layout) is pressed with a click, a tap, Enter or Space: its tooltip is pinned (columns only,
// a row has none) and its row in the data table is opened, scrolled into view and flashed like an element jump.
// Esc, or a press anywhere else, lets the pin go. Focus is never moved, so the reader stays where they were.
let chPin=null,chHush=[];
function chUnpin(){if(chPin){chPin.classList.remove("ch-pin");chPin=null;}}
function chUnhush(keep){chHush=chHush.filter(c=>{if(keep&&keep(c))return true;c.classList.remove("ch-hush");return false;});}
function chSelect(c){
  const fig=c.closest("figure.chart"),i=c.getAttribute("data-ci");
  if(!fig||i===null||!/^[0-9]{1,3}$/.test(i))return;
  if(c.classList.contains("chp-col")&&chPin!==c){chUnpin();c.classList.add("ch-pin");chPin=c;}
  const det=fig.querySelector("details.ch-data"),tr=det?det.querySelector('tr[data-ci="'+i+'"]'):null;
  if(!tr)return;
  det.open=true;
  tr.scrollIntoView({behavior:typeof reducedMotion==="function"&&reducedMotion()?"auto":"smooth",block:"nearest"});
  tr.classList.remove("el-flash");void tr.offsetWidth;tr.classList.add("el-flash");
  setTimeout(()=>tr.classList.remove("el-flash"),1800);
  const th=tr.querySelector("th");
  if(typeof say==="function")say("Showing "+(th?th.textContent:"the row")+" in the data table");
}
document.addEventListener("click",(e)=>{
  const t=e.target;if(!t||!t.closest)return;
  const b=t.closest("button.ch-kb");
  if(b){chToggle(b);return;}
  if(t.closest(".el-n,.el-dot"))return;
  const c=t.closest(".chp-col[data-ci],.ch-row[data-ci]");
  if(c)chSelect(c);
});
document.addEventListener("keydown",(e)=>{
  if(e.key==="Escape"){
    const a=document.activeElement;
    chUnpin();chUnhush();
    // A tooltip opened by hover or focus is dismissed too, and stays dismissed until the pointer or focus leaves.
    const hs=[];
    if(a&&a.classList&&a.classList.contains("chp-col"))hs.push(a);
    if(document.querySelector){try{const o=document.querySelector(".chp-col:hover");if(o&&!hs.includes(o))hs.push(o);}catch(_){}}
    hs.forEach(c=>{c.classList.add("ch-hush");chHush.push(c);});
    return;
  }
  if((e.key!=="Enter"&&e.key!==" ")||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  const t=e.target,c=t&&t.closest?t.closest(".chp-col[data-ci],.ch-row[data-ci]"):null;
  if(!c||c!==t)return;
  e.preventDefault();chSelect(c);
});
// A press inside the same chart that lets the pin go is only that: its click is marked (preventDefault) so the
// whole-record comment stays shut. Links and fields keep their default.
let chLetGo=null;
document.addEventListener("pointerdown",(e)=>{
  const t=e.target;chLetGo=null;
  if(chPin&&!(t&&chPin.contains&&chPin.contains(t))){const f=chPin.closest("figure.chart");if(f&&t&&f.contains(t))chLetGo=f;chUnpin();}
});
document.addEventListener("click",(e)=>{
  const f=chLetGo,t=e.target;chLetGo=null;
  if(f&&t&&t.closest&&f.contains(t)&&!t.closest("a,input,select,textarea,summary,label"))e.preventDefault();
},true);
document.addEventListener("pointerover",(e)=>{if(chHush.length)chUnhush(c=>e.target&&c.contains&&c.contains(e.target));});
document.addEventListener("focusout",(e)=>{if(chHush.length)chUnhush(c=>c!==e.target);});
`;

/** A series the reader hid is not drawn: its marks, its values, its line in the tooltip. Screen only: paper shows every series. */
const SERIES = ["m", "c", "o", "s1", "s2", "s3"];
const OFF_CSS =
  `@media screen{` +
  SERIES.map((k) => `.ch-off-${k} [data-ser="${k}"]:not(.ch-kb){display:none}`).join("") +
  SERIES.map((k) => `.ch-off-${k} .ch-val[data-ser="${k}"]:not(.ch-kb){display:block;visibility:hidden}`).join("") +
  `}`;

export const CHART_CSS = `
.chart{--ch-main:var(--bar);--ch-cmp:var(--brand-pink);--ch-ov:var(--graphite);--ch-note:var(--ink);--ch-s0:var(--ch-main);--ch-s1:var(--brand-pink);--ch-s2:var(--graphite);--ch-s3:color-mix(in oklch,var(--brand) 38%,var(--paper))}
/* Stacked and area layers: four fills that differ by pattern as well as colour (solid, stripes, dots, rules), so no layer rests on hue alone. */
.chs-0{background:var(--ch-s0)}
.chs-1{background:var(--ch-s1) repeating-linear-gradient(135deg,var(--paper) 0 1.5px,transparent 1.5px 6px)}
.chs-2{background:var(--ch-s2) radial-gradient(circle,var(--paper) 1.1px,transparent 1.6px) 0 0/6px 6px}
.chs-3{background:var(--ch-s3) repeating-linear-gradient(0deg,var(--ch-s0) 0 1.5px,transparent 1.5px 5px)}
.chp-seg{position:absolute;left:50%;transform:translateX(-50%);width:min(58%,44px);box-sizing:border-box;min-height:1px}
.chp-seg.up{border-top:1.5px solid var(--paper)}
.ch-seg{position:absolute;top:0;bottom:0;box-sizing:border-box;min-width:1px}
.ch-seg.up{border-left:1.5px solid var(--paper)}
.chp-seg.noted,.ch-seg.noted,.chp-seg.lown,.ch-seg.lown{background-image:repeating-linear-gradient(135deg,var(--hatch) 0 2px,transparent 2px 6px);box-shadow:inset 0 0 0 1.5px var(--ink)}
.chp-area{position:absolute;left:0;right:0;top:46px;bottom:0;pointer-events:none}
.chp-area-one{background:color-mix(in oklch,var(--ch-main) 26%,transparent)}
.chp-l-s0{stroke:var(--ch-s0);stroke-width:2}.chp-l-s1{stroke:var(--ch-s1);stroke-width:2}.chp-l-s2{stroke:var(--ch-s2);stroke-width:2}.chp-l-s3{stroke:var(--ch-s3);stroke-width:2}
.chp-k-area:not(.ch-stk) .chp-v{margin-bottom:11px}
.ch-k-area{height:12px;border-top:2.5px solid var(--ch-main);border-radius:0;background:color-mix(in oklch,var(--ch-main) 26%,transparent)}
/* A stack the page cannot stack again (a value under zero) is not a total with a layer hidden: its total and flag go until the layer is back. */
.ch-data tr{scroll-margin-block:8px}
@media screen{.ch-some-off:not(.ch-re) .ch-stk .chp-v,.ch-some-off:not(.ch-re) .ch-stk .chp-flag,.ch-some-off:not(.ch-re) .ch-stk .ch-val{visibility:hidden}}
/* A bar with a note on it is a flagged bar: amber hatch plus an ink outline, so it never rests on hue alone. */
.chp-bar.noted,.ch-bar.noted,.chp-bar.lown,.ch-bar.lown{background:repeating-linear-gradient(135deg,var(--hatch) 0 2px,transparent 2px 6px);box-shadow:inset 0 0 0 1.5px var(--ink)}
/* A point under min-n: the same amber hatch on the dot, with an ink ring. */
.chp-pt.lown,.ch-dot.lown{background:repeating-linear-gradient(135deg,var(--hatch) 0 2px,var(--paper) 2px 4px);border-color:var(--ink)}
.chp-k-dot .chp-pt.lown{border:2px solid var(--ink)}
.ch-key{list-style:none;display:flex;flex-wrap:wrap;gap:4px 18px;margin:0 0 12px;padding:0;font:600 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.ch-key li{display:inline-flex;align-items:center;gap:7px}
/* A legend entry is a button: the swatch and the name, quiet until pointed at. Hidden is shown three ways that are not hue: the swatch fades, the name is struck through, aria-pressed is false. */
.ch-kb{display:inline-flex;align-items:center;gap:7px;min-height:28px;margin:-4px -6px;padding:4px 6px;border:0;border-radius:var(--r);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ch-kb:hover{background:var(--brand-tint)}
.ch-kb[aria-pressed="false"]>span{text-decoration:line-through;text-decoration-thickness:1px}
.ch-kb[aria-pressed="false"]>.ch-k{opacity:.35}
.ch-kb[aria-disabled="true"]{cursor:default}
.ch-kb[aria-disabled="true"]:hover{background:none}
@media (max-width:699px),(pointer:coarse){.ch-kb{min-height:44px;min-width:44px;margin:0 -6px}.ch-key{margin-bottom:4px}}
.ch-k{display:inline-block;width:14px;height:12px;box-sizing:border-box;border-radius:3px 3px 0 0;flex:none}
.ch-k-main{background:var(--ch-main)}
.ch-k-line{height:0;width:18px;background:none;border-top:2.5px solid var(--ch-main);border-radius:0}
.ch-k-dot{width:11px;height:11px;border-radius:50%}
.ch-k-cmp{border:1.5px dashed var(--ch-cmp)}
.ch-k-ov{height:0;width:18px;border-top:2px solid var(--ch-ov);border-radius:0}
.chp{display:grid;grid-template-columns:auto minmax(0,1fr) auto;column-gap:8px;max-width:720px}
.chp-ax{display:flex;flex-direction:column;justify-content:space-between;padding-top:46px;font:500 11px/1 var(--sans);color:var(--graphite);text-align:right;font-variant-numeric:tabular-nums}
.chp-ax span:last-child{transform:translateY(50%)}
.chp-ax-pct{position:relative;display:block;min-width:30px}
.chp-ax.chp-ax-pct span:nth-child(n){position:absolute;right:0;top:calc(46px + (100% - 46px - 1.5px) * var(--k));transform:translateY(-50%)}
.chp-gl{position:absolute;left:0;right:0;top:calc(46px + (100% - 46px) * var(--k));height:0;border-top:1px solid var(--hair);pointer-events:none}
.chp-ax span:first-child{transform:translateY(-50%)}
.chp-ax2{grid-column:3;text-align:left;color:var(--ch-ov)}
.chp-plot{grid-column:2;grid-row:1;position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));height:240px;box-sizing:border-box;padding-top:46px;border-bottom:1.5px solid var(--ink);background:linear-gradient(var(--hair),var(--hair)) 0 46px/100% 1px no-repeat}
.chp-lines{position:absolute;left:0;right:0;top:46px;bottom:0;width:100%;height:calc(100% - 46px);overflow:visible;pointer-events:none;z-index:1}
.chp-lines polyline{fill:none;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.chp-l-main{stroke:var(--ch-main);stroke-width:2.5}
.chp-l-cmp{stroke:var(--ch-cmp);stroke-width:1.5;stroke-dasharray:5 4}
.chp-l-ov{stroke:var(--ch-ov);stroke-width:1.5}
.chp-col{position:relative;min-width:0;outline-offset:2px}
.chp-col[data-el]{cursor:default}
.chp-col:hover,.chp-col:focus-visible{background:color-mix(in oklch,var(--ch-note) 9%,transparent)}
/* A pinned bar keeps its tooltip and wears an ink frame (not hue alone) so the reader can see which one it is. */
.chp-col.ch-pin{background:color-mix(in oklch,var(--ch-note) 14%,transparent);box-shadow:inset 0 0 0 1.5px var(--ink)}
.chp-col[data-ci],.ch-row[data-ci]{cursor:pointer}
.chp-bar,.chp-cmp{position:absolute;bottom:0;left:50%;transform:translateX(-50%);box-sizing:border-box;border-radius:5px 5px 0 0;min-height:2px}
.chp-bar{width:min(58%,44px);background:var(--ch-main)}
.chp-bar.neg,.chp-cmp.neg{border-radius:0 0 5px 5px}.chp-cmp.neg{border-bottom:1.5px dashed var(--ch-cmp);border-top:0}
.chp-zero{position:absolute;left:0;right:0;height:0;border-top:1px solid var(--graphite);pointer-events:none}
.ch-zero{position:absolute;top:-3px;bottom:-3px;width:0;border-left:1px solid var(--graphite)}
.ch-cmp.neg{border-left:1.5px dashed var(--ch-cmp);border-right:0}
.chp-stem{position:absolute;bottom:0;left:50%;width:2px;margin-left:-1px;background:var(--hair)}
.chp-cmp{width:min(86%,62px);border:1.5px dashed var(--ch-cmp);border-bottom:0}
.chp-pt,.chp-cpt,.chp-ov{position:absolute;left:50%;box-sizing:border-box;border-radius:50%;transform:translate(-50%,50%);z-index:2}
.chp-pt{width:11px;height:11px;background:var(--paper);border:2.5px solid var(--ch-main)}
.chp-k-dot .chp-pt{width:13px;height:13px;background:var(--ch-main)}
.chp-cpt{width:9px;height:9px;background:var(--paper);border:1.5px dashed var(--ch-cmp)}
.chp-ov{width:7px;height:7px;background:var(--ch-ov);border:1.5px solid var(--paper)}
.chp-dense .chp-pt{width:7px;height:7px;border-width:2px}.chp-dense .chp-ov,.chp-dense .chp-cpt{display:none}
.chp-v{position:absolute;left:0;right:0;margin-bottom:5px;text-align:center;font:700 12px/1 var(--sans);font-variant-numeric:tabular-nums;white-space:nowrap;z-index:2}
.chp-k-line .chp-v,.chp-k-dot .chp-v{margin-bottom:11px}
.chp-flag{position:absolute;left:50%;bottom:calc(var(--at) + 14px);transform:translateX(-50%);display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--ch-note);color:var(--paper);font:700 11px/1 var(--sans);z-index:3}
.chp-flag::after{content:"";position:absolute;left:50%;top:100%;width:1.5px;height:10px;margin-left:-.75px;background:var(--ch-note)}
.chp-vals .chp-flag{bottom:calc(var(--at) + 30px)}
.chp-vals .chp-flag::after{height:8px}
.chp-tip{display:none;position:absolute;left:50%;bottom:calc(100% - 40px);transform:translateX(-50%);z-index:6;width:max-content;max-width:min(230px,70vw);padding:8px 10px;border-radius:8px;background:var(--ink);color:var(--paper);font:500 12px/1.45 var(--sans);text-align:left;pointer-events:none;box-shadow:0 6px 18px rgb(0 0 0 / .18)}
.chp-tip>*{display:block}.chp-tip b{font-weight:700}
.chp-tip-note{margin-top:4px;padding-top:4px;border-top:1px solid color-mix(in oklch,var(--paper) 30%,transparent)}
.chp-lt>.chp-tip{left:0;transform:none}.chp-rt>.chp-tip{left:auto;right:0;transform:none}
.chp-col.ch-pin>.chp-tip{display:block;z-index:5}
.chp-col:hover>.chp-tip,.chp-col:focus-visible>.chp-tip{display:block}
.chp-col.ch-hush>.chp-tip{display:none}
.chp-x{grid-column:2;grid-row:2;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));padding-top:7px;font:500 11px/1.25 var(--sans);color:var(--graphite)}
.chp-x>span{min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 1px}
.chp-x:not(.chp-x-some)>span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;overflow-wrap:break-word;text-overflow:clip}
/* Under 700px a column is about 60px wide: two lines cut "Company (Sonnet, cached)" and "... no cache)" to the same words, so a phone gets three (R4-6, P19). */
@media (max-width:699px){.chp-x:not(.chp-x-some)>span{-webkit-line-clamp:3}}
.chp-x-some>span{text-align:left;border-left:1px solid var(--hair);padding-left:4px}
.chp-xn{display:block;font-weight:500;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.ch-n{display:block;font:500 11px/1.3 var(--sans);color:var(--graphite);font-variant-numeric:tabular-nums}
.chp-lown-note,.chp-ovnote{margin:8px 0 0;font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.ch-cmp{position:absolute;left:0;top:-3px;bottom:-3px;box-sizing:border-box;border:1.5px dashed var(--ch-cmp);border-left:0}
.ch-ov{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1.5px;background:var(--ch-ov);border-radius:2px}
.ch-flag{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-left:8px;border-radius:50%;background:var(--ch-note);color:var(--paper);font:700 11px/1 var(--sans);vertical-align:middle}
.ch-notes{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:6px;font:500 var(--t2)/1.45 var(--sans);max-width:720px}
.ch-notes li{display:block;padding-left:28px;position:relative}
.ch-notes b{position:absolute;left:0;top:1px;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--ch-note);color:var(--paper);font:700 11px/1 var(--sans)}
.ch-note-x{font-weight:700;margin-right:6px}
.ch-data{margin:12px 0 0;font:500 var(--t2)/1.4 var(--sans)}
/* The fold-row text style (R6-6): 14px graphite, regular, as the source chip and the Details row. */
.ch-data summary{cursor:pointer;width:max-content;color:var(--graphite);font:400 var(--t2)/1.4 var(--sans);padding:6px 0}
/* The padding is room for the element-jump flash on a row (its outline sits 3px outside); the negative margin keeps the table where it was. */
/* The padding is room for the element-jump flash on a row (its outline sits 3px outside); the negative margin keeps the table where it was. */
.ch-data-wrap{overflow-x:auto;margin:6px -8px 0;padding:8px}
.ch-data table{border-collapse:collapse;font-variant-numeric:tabular-nums}
.ch-data th,.ch-data td{padding:5px 14px 5px 0;border:0;border-bottom:1px solid var(--hair);text-align:right;vertical-align:top}
.ch-data th:first-child,.ch-data .ch-data-note{text-align:left}
.ch-data thead th{font:700 var(--t1)/1.3 var(--sans);color:var(--graphite)}
/* A row's name and the numbers never break mid-word; a long note takes the squeeze. */
.ch-data th:not(.ch-data-note),.ch-data td:not(.ch-data-note){white-space:nowrap}
.ch-data tbody th{font-weight:600}
@media (max-width:699px){.chp-plot{height:200px}.chp{column-gap:6px}}
/* From 1100px a chart uses the rail: the plot on the text column, and in the rail one caption (the title is not drawn again in the record's title row), the legend and the source. Under 1100px the title row is the caption and the legend sits above the plot. */
@media (min-width:1100px){
.rec[data-type="chart"]>.rbody>.chart{display:grid;grid-template-columns:minmax(0,1fr) var(--rail);column-gap:var(--gap);align-items:start}
.rec[data-type="chart"] .chart>*{grid-column:1}
.rec[data-type="chart"] .chart>figcaption,.rec[data-type="chart"] .chart>figcaption:not(:has(.ch-src)){display:block;grid-column:2;grid-row:1;margin:0}
.rec[data-type="chart"] .chart>.ch-key{grid-column:2;grid-row:2;flex-direction:column;margin:var(--s3) 0 0}
.rec[data-type="chart"] .chart figcaption .fc-t{display:block;color:var(--ink);font:600 var(--t2)/1.4 var(--serif)}
.rec[data-type="chart"] .chart figcaption .ch-src{display:block;margin-top:var(--s2);color:var(--graphite);font:500 var(--t2)/1.4 var(--serif)}
.rec[data-type="chart"][open]>summary .rtitle{display:none}
.rec[data-type="chart"] .chp{max-width:none}
}
@media print{.chp-tip{display:none!important}.chp-col.ch-pin{background:none;box-shadow:none}.ch-data[open] summary{display:none}.ch-kb{pointer-events:none}.ch-kb[aria-pressed="false"]>span{text-decoration:none}.ch-kb[aria-pressed="false"]>.ch-k{opacity:1}}
${OFF_CSS}`;
