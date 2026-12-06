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

export function timelineRecordHtml(t: Timeline, caption: string, depth: string, id = "", elAttr: (key: string) => string = () => ""): string {
  const open = depth === "summary";
  const rows = t.rows
    .map((r, i) => {
      const tid = `tl-${id.replace(/[^A-Za-z0-9_-]/g, "_")}-${i}`;
      const more = r.text
        ? open
          ? `<p class="tl-text" id="${tid}">${esc(r.text)}</p>`
          : `<button type="button" class="tl-toggle" aria-expanded="false" aria-controls="${tid}">Details</button><p class="tl-text" id="${tid}" hidden>${esc(r.text)}</p>`
        : "";
      return `<li class="tl-row"${elAttr(String(i))}><time class="tl-date" datetime="${esc(r.date)}">${esc(formatDate(r.date))}</time><div class="tl-main"><b class="tl-label">${esc(r.label)}</b>${more}</div></li>`;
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
.tl-row:last-child::before{background:var(--k-diagram)}
.tl-date{font:600 var(--t1)/1.4 var(--sans);letter-spacing:.04em;color:var(--graphite);font-variant-numeric:tabular-nums}
.tl-label{font:600 var(--t2)/1.4 var(--sans);color:var(--ink)}
.tl-text{margin:4px 0 0;font:400 var(--t2)/1.5 var(--serif);color:var(--ink)}
.tl-toggle{display:inline-block;margin:4px 0 0 10px;font:600 var(--t1)/1 var(--sans);min-height:32px;padding:0 8px;color:var(--blue);background:none;border:1px solid var(--hair);border-radius:6px;cursor:pointer}
.tl-main{min-width:0}
.tlrec figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}
@media(min-width:640px){.tl-row{grid-template-columns:120px 1fr;gap:14px}.tl-date{padding-top:2px}}
@media print{.tl-toggle{display:none}.tl-text[hidden]{display:block!important}.tl-row{break-inside:avoid}}`;

/** One delegated handler on the doc, so it survives lens switches (the lens swaps main's children). */
export const TIMELINE_SCRIPT = `
main.addEventListener("click",(e)=>{
  const b=e.target.closest(".tl-toggle");if(!b)return;
  const t=document.getElementById(b.getAttribute("aria-controls"));if(!t)return;
  const open=b.getAttribute("aria-expanded")!=="true";
  b.setAttribute("aria-expanded",String(open));t.hidden=!open;b.textContent=open?"Hide":"Details";
});
`;
