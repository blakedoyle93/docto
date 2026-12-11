// Timeline viewer: a vertical list, plain HTML and CSS, no script needed to read it. Row text is in the DOM but
// hidden at depth detail and appendix (a button opens it); at depth summary it shows. Print shows everything.
import type { Timeline } from "./timeline.js";
import type { ElementRef } from "./elements.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-03-14` -> `14 Mar 2026`, `2026-03` -> `Mar 2026`, `2026` -> `2026`. */
export function formatDate(d: string): string {
  const [y, m, day] = d.split("-");
  if (m === undefined) return y as string;
  const mon = MONTHS[+m - 1] as string;
  return day === undefined ? `${mon} ${y}` : `${+day} ${mon} ${y}`;
}

/** Start of a row's date as YYYY-MM-DD: "2027" starts 2027-01-01, "2026-12" starts 2026-12-01. */
const startOf = (d: string) => (d.length === 4 ? `${d}-01-01` : d.length === 7 ? `${d}-01` : d);

/** R4-8 (P3): the same dot code as the trail. The stage that holds today (the last one started) is filled and says "Now";
 *  the stages before it are hollow and say "Done", those not started are hollow and say "Not yet". */
export function rowWhen(dates: string[], today: string): ("done" | "now" | "next")[] {
  let cur = -1;
  dates.forEach((d, i) => { if (startOf(d) <= today) cur = i; });
  return dates.map((_, i) => (i < cur ? "done" : i === cur ? "now" : "next"));
}
const WHEN_WORD = { done: "Done", now: "Now", next: "Not yet" } as const;

/** The date column, as the trail draws it: "5 Dec" over a smaller year; a month alone is "Dec" over the year; a bare year stays one line. */
function dateHtml(d: string): string {
  const [y, m, day] = d.split("-");
  if (m === undefined) return esc(y as string);
  const mon = MONTHS[+m - 1] as string;
  return `${day === undefined ? mon : `${+day} ${mon}`}<span class="tl-y"> ${esc(y as string)}</span>`;
}

export function timelineRecordHtml(t: Timeline, caption: string, depth: string, id = "", elAttr: (key: string) => string = () => "", today = new Date().toISOString().slice(0, 10)): string {
  const open = depth === "summary";
  const when = rowWhen(t.rows.map((r) => r.date), today);
  const rows = t.rows
    .map((r, i) => {
      const w = when[i] as keyof typeof WHEN_WORD;
      const tid = `tl-${id.replace(/[^A-Za-z0-9_-]/g, "_")}-${i}`;
      // R6-4: the trail's anatomy. Date column, then the dot and the title, and the state word under the title (as the trail's
      // meta line). R4-9 (P2, P4): a row with text is its own fold, the label is the summary with the shared quiet chevron.
      const label = `<b class="tl-label">${esc(r.label)}</b>`;
      const st = `<span class="tl-st">${WHEN_WORD[w]}</span>`;
      const main = !r.text
        ? label + st
        : open
          ? `${label}${st}<p class="tl-text" id="${tid}">${esc(r.text)}</p>`
          : `<details class="tl-d"><summary>${label}${st}</summary><p class="tl-text" id="${tid}">${esc(r.text)}</p></details>`;
      return `<li class="tl-row" data-when="${w}"${elAttr(String(i))}><time class="tl-date" datetime="${esc(r.date)}">${dateHtml(r.date)}</time><div class="tl-b"><div class="tl-main">${main}</div></div></li>`;
    })
    .join("");
  return `<figure class="tlrec"><ol class="tl" aria-label="${esc(caption)}">${rows}</ol><figcaption>${esc(caption)}</figcaption></figure>`;
}

export const TIMELINE_CSS = `
/* R6-4: the decision trail's anatomy (decisions-view.ts .tr): a 56px date column on the text edge, then a 13px dot on a hairline and the title,
   the state word under it. One dot code with the trail (R4-8): filled = now; hollow (paper, graphite 2px) = done or not yet. */
.tlrec{margin:0;max-width:calc(var(--measure) + 70px)}
.tl{list-style:none;margin:0;padding:0}
.tl-row{display:grid;grid-template-columns:56px minmax(0,1fr);gap:14px;padding-bottom:24px}
.tl-row:last-child{padding-bottom:4px}
.tl-date{font:700 var(--t2)/1.3 var(--sans);font-variant-numeric:tabular-nums lining-nums;color:var(--graphite);text-align:right;padding-top:2px;white-space:nowrap}
.tl-y{display:block;font-weight:500;font-size:var(--t1)}
.tl-b{position:relative;padding-left:28px;min-width:0}
.tl-b::before{content:"";position:absolute;left:0;top:5px;width:13px;height:13px;border-radius:50%;background:var(--paper);border:2px solid var(--graphite);z-index:1}
.tl-row[data-when="now"] .tl-b::before{background:var(--ink);border-color:var(--ink)}
.tl-b::after{content:"";position:absolute;left:5.5px;top:20px;bottom:-30px;border-left:2px solid var(--hair)}
.tl-row:last-child .tl-b::after{display:none}
.tl-main{min-width:0}
.tl-label{font:600 var(--t3)/1.4 var(--serif);color:var(--ink)}
.tl-st{display:block;margin-top:2px;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.tl-row[data-when="now"] .tl-st{color:var(--ink);font-weight:600}
.tl-text{margin:6px 0 0;font:400 var(--t2)/1.5 var(--serif);color:var(--ink)}
/* Chevron comes from reader.ts's shared :is fold rule; the label and the state word under it keep one edge past it. */
.tl-d>summary{display:flex;flex-wrap:wrap;align-items:center;column-gap:var(--s2);width:max-content;max-width:100%;list-style:none;cursor:pointer}
.tl-d>summary::-webkit-details-marker{display:none}
@media (max-width:699px),(pointer:coarse){.tl-d>summary{min-height:44px}}
.tl-d>summary>.tl-label{flex:0 1 auto;min-width:0}
.tl-d>summary>.tl-st{flex:1 0 100%}
.tl-d>summary:hover .tl-label{text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:.2em}
/* One left edge for a row's words (R5-12): a label with no fold, its state word and an opened row's text start where a fold's label does, past the 7px chevron (2px before, --s1 after) and the --s2 gap. */
.tl-d>.tl-text,.tl-d>summary>.tl-st,.tl-main>.tl-label,.tl-main>.tl-st,.tl-main>.tl-text{padding-left:calc(9px + var(--s1) + var(--s2))}
/* No hover tint on a row (R5-12): the part tint (elements.ts) ran from between the dot and the date to past the measure. The label's underline and the comment dot say it can be pointed at. */
.tl>.tl-row[data-el]:hover{background-color:transparent}
.tlrec figcaption{margin:8px 0 0;color:var(--graphite);font-size:var(--t2)}
@media (forced-colors:active){.tl-b::before{forced-color-adjust:none;border-color:CanvasText;background:Canvas}.tl-row[data-when="now"] .tl-b::before{background:CanvasText}}
@media print{.tl-d::details-content{content-visibility:visible!important;display:block!important;height:auto!important}.tl-d>summary::before{display:none}.tl-row{break-inside:avoid}}`;

/** The timeline needs no script: each row is a native details (R4-9). Kept as an export for render.ts. */
export const TIMELINE_SCRIPT = "";
