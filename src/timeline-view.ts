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

export function timelineRecordHtml(t: Timeline, caption: string, depth: string, id = "", elAttr: (key: string) => string = () => "", today = new Date().toISOString().slice(0, 10)): string {
  const open = depth === "summary";
  const when = rowWhen(t.rows.map((r) => r.date), today);
  const rows = t.rows
    .map((r, i) => {
      const w = when[i] as keyof typeof WHEN_WORD;
      const tid = `tl-${id.replace(/[^A-Za-z0-9_-]/g, "_")}-${i}`;
      // R4-9 (P2, P4): a row with text is its own fold, the label is the summary with the shared quiet chevron; no boxed button.
      const label = `<b class="tl-label">${esc(r.label)}</b>`;
      const main = !r.text
        ? label
        : open
          ? `${label}<p class="tl-text" id="${tid}">${esc(r.text)}</p>`
          : `<details class="tl-d"><summary>${label}</summary><p class="tl-text" id="${tid}">${esc(r.text)}</p></details>`;
      return `<li class="tl-row" data-when="${w}"${elAttr(String(i))}><span class="tl-dc"><time class="tl-date" datetime="${esc(r.date)}">${esc(formatDate(r.date))}</time><span class="tl-st">${WHEN_WORD[w]}</span></span><div class="tl-main">${main}</div></li>`;
    })
    .join("");
  return `<figure class="tlrec"><ol class="tl" aria-label="${esc(caption)}">${rows}</ol><figcaption>${esc(caption)}</figcaption></figure>`;
}

export const TIMELINE_CSS = `
.tlrec{margin:0;max-width:720px;padding-left:6px}
.tl{list-style:none;margin:0;padding:0 0 0 18px;border-left:2px solid var(--hair)}
.tl-row{position:relative;display:grid;grid-template-columns:1fr;gap:2px;padding:0 0 18px 14px}
.tl-row:last-child{padding-bottom:4px}
.tl-row::before{content:"";position:absolute;left:-25px;top:4px;width:12px;height:12px;box-sizing:border-box;background:var(--paper);border:2.5px solid var(--k-diagram);border-radius:50%}
.tl-row[data-when="now"]::before{background:var(--k-diagram)}
.tl-dc{display:flex;flex-wrap:wrap;gap:0 8px;align-items:baseline}
.tl-date{font:600 var(--t1)/1.4 var(--sans);letter-spacing:.04em;color:var(--graphite);font-variant-numeric:tabular-nums}
.tl-st{font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.tl-row[data-when="now"] .tl-st{color:var(--ink);font-weight:600}
.tl-label{font:600 var(--t2)/1.4 var(--sans);color:var(--ink)}
.tl-text{margin:4px 0 0;font:400 var(--t2)/1.5 var(--serif);color:var(--ink)}
/* Own copy of the shared fold chevron (reader.ts :is rule, off-limits to this lane): fold .tl-d>summary into it on merge. */
.tl-d>summary{display:flex;align-items:center;gap:var(--s2);width:max-content;max-width:100%;list-style:none;cursor:pointer}
.tl-d>summary::-webkit-details-marker{display:none}
.tl-d>summary::before{content:"";flex:none;display:inline-block;box-sizing:border-box;width:7px;height:7px;margin:0 var(--s1) 0 2px;border:solid currentColor;border-width:0 1.5px 1.5px 0;color:var(--graphite);transform:rotate(-45deg);transition:transform 120ms var(--ease)}
.tl-d[open]>summary::before{transform:rotate(45deg)}
.tl-d>summary:hover .tl-label{text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:.2em}
.tl-main>.tl-label{padding-left:calc(11px + var(--s1) + var(--s2))}
@media (max-width:699px),(pointer:coarse){.tl-d>summary{min-height:44px}}
@media (prefers-reduced-motion:reduce){.tl-d>summary::before{transition:none}}
.tl-main{min-width:0}
.tlrec figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}
@media(min-width:640px){.tl-row{grid-template-columns:120px 1fr;gap:14px}.tl-dc{flex-direction:column;padding-top:2px}}
@media print{.tl-d::details-content{content-visibility:visible!important;display:block!important;height:auto!important}.tl-d>summary::before{display:none}.tl-row{break-inside:avoid}}`;

/** The timeline needs no script: each row is a native details (R4-9). Kept as an export for render.ts. */
export const TIMELINE_SCRIPT = "";
