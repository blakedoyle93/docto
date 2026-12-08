// The change log on the page: a small "Edited" chip on each record the log says changed, and a panel listing the
// commits (short sha, day, subject) with the records each touched. Plain HTML and CSS; the chip works with no script.
// One select picks the point to mark changes since. Print hides all of it. Never an author or an email: the log has none.
import { DEFAULT_RECENT, type Changelog } from "./changelog.js";
import { formatDate } from "./timeline-view.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** 4 Dec in this year, 4 Dec 2025 in any other. */
const day = (d: string) => (d.slice(0, 4) === String(new Date().getFullYear()) ? formatDate(d).replace(/ \d{4}$/, "") : formatDate(d));
/** Most records listed under one commit before "and N more". */
const PER_COMMIT = 12;
const KIND_WORD = { added: "New", changed: "Edited", removed: "Removed" } as const;

/** The chip on one record, or nothing. data-d marks the default window (shown with no script). */
export function changeChip(log: Changelog | undefined, id: string): string {
  const hit = log?.byRecord.get(id);
  const c = hit && log?.commits[hit.index];
  if (!hit || !c) return "";
  return `<span class="chgl"${hit.index < DEFAULT_RECENT ? " data-d" : ""} data-ci="${hit.index}" title="${esc(`${hit.kind === "added" ? "Added" : "Changed"} in ${c.sha.slice(0, 7)}, ${c.day}${c.subject ? `: ${c.subject}` : ""}`)}">${KIND_WORD[hit.kind]} ${esc(day(c.day))}</span>`;
}

/** The panel: a details element after the doc. `exists` says which ids are on the page (a link only for those). */
export function changelogHtml(log: Changelog | undefined, exists: (id: string) => boolean): string {
  if (!log || !log.commits.length) return "";
  const n = log.commits.length;
  const opts: string[] = [];
  if (n > DEFAULT_RECENT) opts.push(`<option value="${DEFAULT_RECENT}" selected>The last ${DEFAULT_RECENT} commits</option>`);
  for (let i = 1; i < n; i++) {
    const c = log.commits[i]!;
    opts.push(`<option value="${i}">Since ${esc(c.sha.slice(0, 7))}, ${esc(day(c.day))}</option>`);
  }
  opts.push(`<option value="${n}"${n <= DEFAULT_RECENT ? " selected" : ""}>${n === 1 ? "That commit" : `All ${n} commits`}</option>`);
  const items = log.commits.map((c, i) => {
    const shown = c.changes.slice(0, PER_COMMIT).map((x) => `<li><span class="chlog-k">${KIND_WORD[x.kind]}</span> ${x.kind !== "removed" && exists(x.id) ? `<a href="#rec-${esc(x.id)}" data-jump="${esc(x.id)}">${esc(x.id)}</a>` : `<span class="chlog-id">${esc(x.id)}</span>`}</li>`).join("");
    const more = c.changes.length > PER_COMMIT ? `<li class="chlog-more">and ${c.changes.length - PER_COMMIT} more</li>` : "";
    const body = c.changes.length ? `<ul class="chlog-r">${shown}${more}</ul>` : `<p class="chlog-none">No visible record content changed.</p>`;
    return `<li class="chlog-c" data-ci="${i}"><p class="chlog-top"><code>${esc(c.sha.slice(0, 7))}</code><time datetime="${esc(c.day)}">${esc(formatDate(c.day))}</time>${c.subject ? `<span class="chlog-s">${esc(c.subject)}</span>` : ""}</p>${body}</li>`;
  }).join("");
  const cut = log.truncated ? `<p class="chlog-cut">Older history is not listed.</p>` : "";
  return `<section class="chlog" id="chlog" aria-labelledby="chlog-h"><details><summary><span id="chlog-h">What changed</span><span class="chlog-n">${n} commit${n === 1 ? "" : "s"} in git</span></summary>` +
    `<label class="chlog-pick" for="chlog-since">Mark records changed in</label><select id="chlog-since">${opts.join("")}</select>` +
    `<ol class="chlog-l">${items}</ol>${cut}</details></section>`;
}

export const CHANGELOG_CSS = `
.chgl{display:none;align-items:center;min-height:22px;padding:2px 8px;border:1px dashed var(--graphite);border-radius:var(--round);color:var(--graphite);font:700 11px/1.2 var(--sans);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.chgl[data-d]{display:inline-flex}
body[data-chg-n] .chgl{display:none}
.chlog{margin:0;padding:0 var(--edge) 64px;max-width:calc(var(--comp) + 2*var(--edge))}
.chlog summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;min-height:44px;padding:10px 0;cursor:pointer;font:700 var(--t2)/1.3 var(--sans);color:var(--ink)}
.chlog-n{font-weight:500;color:var(--graphite)}
.chlog-pick{display:block;margin:4px 0;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.chlog select{min-height:44px;max-width:100%;padding:0 10px;font:500 var(--t2)/1 var(--sans);color:var(--ink);background:var(--surface);border:1px solid var(--hair);border-radius:var(--r)}
.chlog-l{list-style:none;margin:14px 0 0;padding:0;border-left:2px solid var(--hair)}
.chlog-c{margin:0;padding:0 0 14px 14px}
.chlog-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin:0;font:500 var(--t2)/1.45 var(--sans);color:var(--ink)}
.chlog-top code{font:600 var(--t1)/1 var(--mono,monospace);color:var(--graphite)}
.chlog-top time{font-variant-numeric:tabular-nums;color:var(--graphite)}
.chlog-s{min-width:0;overflow-wrap:anywhere}
.chlog-r{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:0 16px;font:400 var(--t2)/1.5 var(--sans)}
.chlog-r a{display:inline-flex;align-items:center;min-height:32px;color:var(--blue)}
.chlog-k{font:700 11px/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.chlog-none,.chlog-more,.chlog-cut{margin:4px 0 0;font:400 var(--t2)/1.45 var(--sans);color:var(--graphite)}
@media print{.chlog,.chgl,body[data-chg-n] .chgl{display:none!important}}`;

/** Marks records changed in the newest N commits, N chosen in the panel. Written as a style rule so it holds across a lens switch. */
export const CHANGELOG_SCRIPT = `
(function(){const s=document.getElementById("chlog-since");if(!s)return;
const st=document.createElement("style");document.head.appendChild(st);
s.addEventListener("change",()=>{const n=Math.min(+s.value||0,500);let t="";
for(let i=0;i<n;i++)t+=(i?",":"")+'body[data-chg-n] .chgl[data-ci="'+i+'"]';
st.textContent=t?t+"{display:inline-flex}":"";document.body.setAttribute("data-chg-n",String(n));});})();
`;
