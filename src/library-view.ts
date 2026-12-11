// The library page: one self-contained file listing every doc as a card, with search, filters, a Decisions view and a
// Needs attention filter. Same rules as a built doc: one inline script named by hash in the page's policy, no
// connection, no address taken from a doc's text. Every card and decision row is written here as escaped HTML, so the
// list reads and prints with the script off; the script only hides, orders and writes text (textContent, never HTML).
import { CMD, ENV_PREFIX, NAME, TITLE_SUFFIX, WORDMARK } from "./brand.js";
import { shortDate } from "./decisions.js";
import { fontCss } from "./fonts.js";
import type { LibDecision, LibEntry, Library, UpdatedFrom } from "./library.js";
import { LIB_JS, buildSearchIndex } from "./library-search.js";
import { LOGO_DARK_CSS, faviconLink, logoSvg } from "./logo.js";
import { DECISION_STATES, DOC_STATUSES } from "./records.js";
import { LIGHT_PALETTE, THEME_CSS, THEME_HEAD, THEME_HEAD_SCRIPT, THEME_JS, contentPolicy, escapeHtml, tidyScript } from "./render.js";
import { ROBOTS_META } from "./seo-meta.js";

/** Element id of the search index block. */
export const LIB_DATA_ID = `${CMD}-lib`;
const TITLE_SHOWN = 200;
/** Tag chips shown before "more", and the most tags the filter lists at all (a tag past it is still shown on its card and still searched). */
export const TAGS_OPEN = 8;
export const TAGS_MAX = 200;

const esc = escapeHtml;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Which docs come first under "Needs attention first": the most pressing reason a doc has (an open conflict, a review day passed, records to review in a settled doc, no change for long); no reason last. */
const ATTN_RANK: Record<string, number> = { conflicts: 1, review: 2, pending: 3, stale: 4 };
export const attnRank = (e: { attention: readonly { kind: string }[] }): number => Math.min(9, ...e.attention.map((a) => ATTN_RANK[a.kind] ?? 9));
const n = (x: number) => x.toLocaleString("en-US");
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
const day = (iso: string) => shortDate(iso, true);

/** A title as a card shows it: one line, cut at a word when it is very long. Never cuts a character in half. */
function shownTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim() || "Untitled";
  if (t.length <= TITLE_SHOWN) return t;
  let end = TITLE_SHOWN;
  const c = t.charCodeAt(end);
  if (c >= 0xdc00 && c <= 0xdfff) end--;
  const sp = t.lastIndexOf(" ", end);
  return `${t.slice(0, sp > end / 2 ? sp : end)}\u2026`;
}

/** Where a card's Updated day came from, for its tooltip. */
export const UPDATED_FROM: Record<UpdatedFrom, string> = {
  updated: "From the doc's updated: date",
  shared: "From the doc's shared: date (its newest date)",
  created: "From the doc's created: date (its newest date)",
  decision: "From the doc's newest decision date",
  git: "From the file's last git commit",
  file: "From the file's modified time (the doc has no dates and no commit)",
};
const UPDATED_FROM_DIRTY = "From the file's modified time (it has a change that is not committed)";
export const updatedFromText = (e: { updatedFrom?: UpdatedFrom; dated?: unknown; dirty?: boolean }): string => (e.updatedFrom === "file" && e.dirty ? UPDATED_FROM_DIRTY : e.updatedFrom ? UPDATED_FROM[e.updatedFrom] : "");

/** The library's one review vocabulary, the doc page's: "approved", and "to review" for what is not (a draft says so). */
export const LIB_REVIEW = { pending: "To review", draft: "Draft" } as const;

/** `counted`: the card's own line already says records are to review, so the decision does not say it again (R5-8); a draft still says Draft. */
function decisionChip(d: LibDecision, counted = false): string {
  const word = d.pending && !(counted && !d.draft) ? ` <span class="pend">${esc(LIB_REVIEW[d.draft ? "draft" : "pending"])}</span>` : "";
  return `<span class="ds ds-${d.state}">${cap(d.state)}</span>${word}`;
}

function cardHtml(e: LibEntry, i: number, tagAt: ReadonlyMap<string, number> = new Map()): string {
  const sortTitle = esc(shownTitle(e.title).slice(0, 80).toLowerCase());
  if (e.error) {
    return `<li class="card card-err" data-i="${i}" data-status="none" data-so="${DOC_STATUSES.length}" data-attn="0" data-ar="9" data-title="${sortTitle}" data-updated="${esc(e.updated ?? "")}">` +
      `<span class="card-t">${esc(e.rel)}</span>` +
      `<p class="card-e"><span class="st st-err">Not built</span> ${esc(e.rel)}:${e.error.line}: ${esc(e.error.message.slice(0, 400))}${e.error.count > 1 ? ` (and ${n(e.error.count - 1)} more)` : ""}</p>` +
      `<p class="card-s" hidden></p></li>`;
  }
  const status = e.status ?? "none";
  const meta: string[] = [];
  // Created only in the Updated tooltip: on most cards it is the same day (review-J J6).
  const upTip = `${updatedFromText(e)}${e.created ? `. Created ${day(e.created)}` : ""}`;
  if (e.updated) meta.push(`<span class="card-up" title="${esc(upTip)}">Updated ${esc(day(e.updated))}</span>`);
  if (e.shared) meta.push(`<span>${esc(`Shared ${day(e.shared)}`)}</span>`);
  if (e.verified) meta.push(`<span>${esc(`Next check ${day(e.verified.until)}`)}</span>`);
  // Records and the count to review on one line; the to-review count is neutral, amber is kept for what Needs attention
  // counts (the reasons block under the title, which also says any open conflict, so no conflict pill here).
  const flags = e.pending ? `<span class="trv">${n(e.pending)} to review</span>` : "";
  const l = e.latest;
  return `<li class="card" data-i="${i}" data-status="${status}" data-so="${e.status ? DOC_STATUSES.indexOf(e.status) : DOC_STATUSES.length}" data-attn="${e.attention.length ? 1 : 0}" data-ar="${attnRank(e)}" data-tg="${e.tags.map((t) => tagAt.get(t)).filter((x) => x !== undefined).join(" ")}" data-title="${sortTitle}" data-updated="${esc(e.updated ?? "")}"${l ? ` data-ld="r=${esc(encodeURIComponent(l.id))}"` : ""}>` +
    `<a class="card-t" href="${e.slug}.html">${esc(shownTitle(e.title))}</a>` +
    (e.attention.length ? `<ul class="card-a">${e.attention.map((a) => `<li>${esc(a.text)}</li>`).join("")}</ul>` : "") +
    `<p class="card-m">${e.status ? `<span class="stg stg-${status}"><i aria-hidden="true"></i>${cap(e.status)}</span>` : ""}<span class="card-dt">${meta.join(" ")}</span></p>` +
    `<p class="card-n"><span>${plural(e.records, "record")}</span>${flags}</p>` +
    (l ? `<p class="card-d">${decisionChip(l, e.pending > 0)} <span class="card-dd">${l.date ? `${esc(day(l.date))} · ` : ""}<bdi>${esc(l.title)}</bdi></span></p>` : "") +
    (e.owner || e.tags.length ? `<p class="card-o">${e.owner ? `<span class="own"><span class="k">Owner</span> <bdi>${esc(e.owner)}</bdi></span>` : ""}${e.tags.map((t) => (tagAt.has(t) ? `<button type="button" class="tag" data-tag="${tagAt.get(t)}" aria-pressed="false" title="Show docs tagged ${esc(t)}">${esc(t)}</button>` : `<span class="tag">${esc(t)}</span>`)).join("")}</p>` : "") +
    `<p class="card-s" hidden></p></li>`;
}

interface DecRow { d: LibDecision; e: LibEntry; i: number }

function decisionRow(r: DecRow): string {
  const { d, e } = r;
  return `<li class="dec" data-state="${d.state}" data-i="${r.i}">` +
    `<span class="dec-d">${d.date ? esc(day(d.date)) : "No date"}</span>` +
    `<span class="dec-s">${decisionChip(d)}</span>` +
    `<a class="dec-t" href="${e.slug}.html#r=${encodeURIComponent(d.id)}">${esc(d.title)}</a>` +
    `<span class="dec-w">${d.by ? `<span class="k">By</span> <bdi>${esc(d.by)}</bdi> · ` : ""}<span class="k">In</span> <a class="dec-in" href="${e.slug}.html"><bdi>${esc(shownTitle(e.title).slice(0, 80))}</bdi></a></span></li>`;
}

const chip = (attr: string, value: string, label: string, count: number) =>
  `<button type="button" class="fchip" data-${attr}="${value}" aria-pressed="false">${label} <span class="fn">${n(count)}</span></button>`;

export const LIBRARY_CSS = `
:root{--t1:13px;--t2:15px;--t3:18px;--t4:21px;--t5:30px;
--serif:"Newsreader","Iowan Old Style",Georgia,serif;--sans:var(--serif);
--r:4px;--round:999px;--pad:20px}
${THEME_CSS}*,*::before,*::after{box-sizing:border-box}
html{scrollbar-color:var(--graphite) var(--paper);-webkit-text-size-adjust:100%;scroll-padding-top:calc(var(--bar-h,72px) + 8px)}
body{margin:0;background:var(--paper);color:var(--ink);font:400 var(--t3)/1.5 var(--serif);overflow-wrap:anywhere}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
h1,h2,p{margin:0;padding:0}
ul,ol{list-style:none;margin:0;padding:0}
a{color:var(--blue);text-underline-offset:.2em;text-decoration-thickness:2px;text-decoration-color:var(--brand-pink)}
button,input,select{font:inherit;color:inherit}
bdi,.card-t,.dec-t,.tag,.card-s{unicode-bidi:isolate}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:absolute;left:8px;top:-80px;z-index:20;display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:2px solid var(--blue);border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:none}
.skip:focus{top:8px}
.bar{position:sticky;top:0;z-index:5;background:var(--paper);border-bottom:1px solid var(--hair)}
.bar-in{max-width:1180px;margin:0 auto;padding:10px var(--pad);display:flex;align-items:center;gap:8px 24px}
.brand{display:flex;align-items:center;gap:8px;flex:none}
.mark{display:block;width:32px;height:32px;flex:none}.mark svg{display:block;width:100%;height:100%}
.wm{font-family:"Darumadrop One",var(--serif);font-size:30px;font-weight:400;line-height:1;letter-spacing:0;color:var(--brand)}
.bar h1{font-size:var(--t4);font-weight:600;line-height:1.2;margin-right:auto;min-width:0;padding-left:24px;border-left:1px solid var(--hair)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.btn:hover{background:var(--brand);color:var(--paper)}
/* The theme switch is chrome, so it is the quietest thing in the bar (R4-15, P6, P14): a 14px word in graphite, no border, a 44px target. */
.lib-theme{flex:none;min-height:44px;min-width:44px;margin:0 -8px 0 auto;padding:0 8px;border:0;background:none;color:var(--graphite);font:500 14px/1 var(--sans);white-space:nowrap;cursor:pointer}
.lib-theme:hover{color:var(--ink);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
main{max-width:1180px;margin:0 auto;padding:20px var(--pad) 64px}
.k{font:600 14px/1.2 var(--sans);color:var(--graphite);margin-right:6px}
.lib-top{display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;margin-bottom:16px}
.lib-sum{font:500 var(--t2)/1.4 var(--sans);color:var(--graphite);margin-right:auto}
.seg{display:inline-flex;border:1px solid var(--ink);border-radius:var(--r)}
.seg button{min-height:44px;padding:0 16px;border:0;background:transparent;font:700 var(--t2)/1 var(--sans);cursor:pointer}
.seg button+button{border-left:1px solid var(--ink)}
.seg button[aria-pressed="true"]{background:var(--brand);color:var(--paper)}
.seg .fn{font-weight:500;opacity:.8}
.lib-find{position:relative;margin-bottom:12px}
.lib-find input{display:block;width:100%;min-height:52px;padding:0 56px 0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;font:400 var(--t3)/1.2 var(--serif)}
.lib-find input::placeholder{color:var(--graphite);opacity:1}
.lib-find input:not(:placeholder-shown)+kbd{display:none}
.lib-find kbd{position:absolute;right:12px;top:50%;transform:translateY(-50%);min-width:28px;padding:4px 8px;border:1px solid var(--hair);border-radius:var(--r);font:700 var(--t1)/1.2 var(--sans);color:var(--graphite);text-align:center;pointer-events:none}
.lib-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-bottom:8px}
.chips{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.fchip{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;border:1px solid var(--hair);border-radius:var(--round);background:transparent;font:700 var(--t2)/1 var(--sans);cursor:pointer}
.fchip:hover{border-color:var(--ink)}
.fchip[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:var(--paper)}
.fn{font-weight:500;font-variant-numeric:tabular-nums}
.fchip-attn{border-color:var(--amber);background:var(--amber-soft)}
.fchip-attn[aria-pressed="true"]{background:var(--amber);border-color:var(--amber);color:var(--paper)}
.lib-sort{margin-left:auto;display:flex;align-items:center;gap:8px;font:500 var(--t2)/1 var(--sans);color:var(--graphite)}
.lib-sort select{min-height:44px;padding:0 10px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 var(--t2)/1 var(--sans)}
.lib-live{font:500 var(--t2)/1.4 var(--sans);color:var(--graphite);margin:12px 0}
.lib-def{font:500 var(--t2)/1.4 var(--sans);color:var(--graphite);margin:0 0 12px;max-width:62ch}
.lib-cap,.lib-part{font:500 var(--t2)/1.4 var(--sans);margin:0 0 12px;padding:10px 14px;border-left:3px solid var(--ink);background:var(--hair-soft)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:16px}
.card{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0;padding:16px;border:1px solid var(--hair);border-radius:var(--r)}
.card:hover,.card:focus-within{border-color:var(--ink)}
.card-t{font:600 var(--t4)/1.2 var(--serif);color:var(--ink);text-decoration:none;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
a.card-t::after{content:"";position:absolute;inset:0;border-radius:var(--r)}
.card:hover a.card-t{text-decoration:underline;text-decoration-thickness:1px}
.card-s a,.card-o button.tag{position:relative;z-index:1}
.card-m,.card-n,.card-d,.card-o{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.card-d{color:var(--ink);align-items:baseline}
.card-dd{flex:1 1 12rem;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.st,.ds{display:inline-block;padding:3px 8px 2px;border-radius:var(--r);font:600 14px/1.2 var(--sans);white-space:nowrap;border:1.5px solid var(--ink);color:var(--ink)}
.st-err{background:var(--red);border-color:var(--red);color:var(--paper)}
/* The doc's stage is said as the doc header says it (R4-10, P3, P9): a dot and the word, no box. Chips are kept for decision state alone: solid made,
   dashed proposed, in both themes. */
.stg{display:inline-flex;align-items:center;gap:6px;color:var(--ink);font-weight:600;white-space:nowrap}
.stg i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--c,var(--graphite))}
.stg-decided{--c:var(--accent)}
.stg-archived{color:var(--graphite)}.stg-archived i{background:transparent;border:1.5px solid var(--graphite)}
/* The stage leads the Updated line and the line wraps as text, so the word never sits alone on a line of its own. */
/* The meta line is the doc header's pattern (R5-8): each item on one line, its dot drawn in the gap before it, so a dot never ends a line; a dot that would start one falls outside the clip. */
.card-m{display:flex;flex-wrap:wrap;align-items:center;gap:0 16px;margin:0 -4px;padding:0 4px;overflow:clip}.card-dt{display:contents}.card-dt>span{position:relative;white-space:nowrap}
.card-dt>span+span::before,.card-m>.stg~.card-dt>span:first-child::before{content:"\\00b7" / "";position:absolute;left:-10px}
.ds-made{background:var(--ink);color:var(--paper)}
.ds-proposed{border-style:dashed}
.ds-superseded{border-color:var(--graphite);color:var(--graphite);text-decoration:line-through}
.ds-rejected{border-color:var(--red);color:var(--red)}
/* What is left to review is a word on its line, not a chip (R4-10: a dashed "To review" read as a proposed decision). */
.trv{color:var(--graphite)}.card-n>.trv::before{content:"\\00b7" / "";margin:0 6px 0 -4px}
.pend{font:600 14px/1.2 var(--sans);color:var(--graphite)}
.tag{display:inline-block;max-width:100%;padding:3px 10px;border:1px solid var(--hair);border-radius:var(--round);font:500 var(--t1)/1.4 var(--sans);color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.tag{background:transparent;cursor:pointer;line-height:1.4}
button.tag:hover{border-color:var(--ink)}
button.tag[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:var(--paper)}
.lib-tags{margin-bottom:8px}
.lib-tags .k{margin-right:2px}
.tchip .tn{max-width:16rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;unicode-bidi:isolate}
.tmore{border-style:dashed}
.own{display:inline-flex;align-items:baseline;margin-right:4px}
.card-a{padding:8px 12px;border-left:3px solid var(--amber);background:var(--amber-soft);font:500 var(--t2)/1.4 var(--sans)}
.card-e{font:500 var(--t2)/1.5 var(--sans)}
.card-err{border-style:dashed}
.card-s{padding-top:8px;border-top:1px solid var(--hair);font:400 var(--t2)/1.5 var(--serif)}
.card-s .more{font:500 var(--t2)/1.5 var(--sans);white-space:nowrap}
mark{background:var(--blue-tint);color:inherit;font-weight:700;padding:0 1px;border-radius:1px}
.decs{border-top:1px solid var(--ink)}
.lib-ns{margin:28px 0 4px;font:600 var(--t4)/1.2 var(--serif);color:var(--ink)}
.dec{display:grid;grid-template-columns:7rem 11.5rem minmax(0,1fr);gap:4px 16px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--hair)}
.dec-d{font:500 var(--t2)/1.4 var(--sans);color:var(--graphite);font-variant-numeric:tabular-nums}
.dec-s{display:flex;flex-wrap:wrap;gap:6px}
.dec-t{position:relative;font:600 var(--t3)/1.35 var(--serif);color:var(--ink);text-decoration-color:var(--hair)}
.dec-t::after{content:"";position:absolute;left:0;right:0;top:50%;height:max(100%,44px);transform:translateY(-50%)}
.dec-t:hover{text-decoration-color:var(--ink)}
.dec-w{grid-column:3;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.lib-none,.lib-empty{padding:40px 20px;border:1px dashed var(--hair);border-radius:var(--r);text-align:center}
.lib-none p,.lib-empty p{max-width:36rem;margin:0 auto 16px}
.lib-empty h2{font:600 var(--t4)/1.2 var(--serif);margin-bottom:12px}
.lib-empty code{font:500 var(--t2)/1.5 ui-monospace,Menlo,monospace;background:var(--blue-tint);padding:2px 6px;border-radius:var(--r)}
.lib-skip{margin-top:32px;font:500 var(--t2)/1.5 var(--sans);color:var(--graphite)}
.lib-skip summary{cursor:pointer;min-height:44px;display:flex;align-items:center}
.lib-skip li{padding:2px 0}
.lib-foot{margin-top:32px;padding-top:12px;border-top:1px solid var(--hair);font:500 var(--t1)/1.5 var(--sans);color:var(--graphite)}
@media (max-width:699px){
.bar-in{padding:6px var(--pad);gap:8px 12px}
/* One line each: a phone broke "Library" and "Dark" mid-word. */
.bar h1{padding-left:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar-in .btn{white-space:nowrap}
/* The chips wrap and Sort has its own line, right aligned: no sideways strip with Sort and Needs attention off screen (R6-7, P18). */
.lib-filt{gap:8px}
/* The status chips flow on with Needs attention instead of starting a line of their own. */
.lib-filt>.chips{display:contents}
.lib-filt .fchip{white-space:nowrap}
.lib-sort{flex:1 0 100%;margin-left:0;justify-content:flex-end;white-space:nowrap}
.lib-find kbd{display:none}
.lib-find input{padding-right:16px}
.dec{grid-template-columns:minmax(0,1fr);gap:6px}
.dec-w{grid-column:1}
.seg{width:100%}.seg button{flex:1}
}
@media (max-width:419px){.wm{font-size:24px}.bar-in .btn{padding:0 12px}}
@media (max-width:359px){.wm{font-size:20px}.bar h1{font-size:var(--t3);padding-left:10px}}
@media (forced-colors:active){.fchip[aria-pressed="true"],button.tag[aria-pressed="true"],.seg button[aria-pressed="true"]{outline:2px solid CanvasText;outline-offset:-4px}mark{outline:1px solid Highlight}}
@page{margin:16mm 14mm 18mm}
@media print{
:root:root,:root:root[data-theme]{${LIGHT_PALETTE};--paper:#fff;--shadow:none}
html,body{background:#fff!important}
body{font-size:11pt}
.bar{position:static}
#theme,.lib-find,.lib-ctl,.lib-tags,.seg,.lib-none,.skip,.lib-skip{display:none!important}
button.tag{background:none!important;color:inherit!important;border-color:var(--hair)!important}
main{padding:12px 0;max-width:none}
.cards{display:block}
.card{break-inside:avoid;border:0;border-bottom:1px solid var(--hair);padding:10px 0;background:none}
.card-t{font-size:var(--t3);-webkit-line-clamp:unset;display:block;min-height:0}
.dec-t::after{content:none}
.card-s{display:none!important}
.dec{break-inside:avoid}
a{color:inherit;text-decoration:none}
}
`;

/** The page's script. Needs LIB_JS in scope. Holds no backtick, so tidyScript can trim it. */
export const LIBRARY_SCRIPT = `
const D=document,$=(id)=>D.getElementById(id);
const root=D.documentElement;
// The theme follows the system until the reader picks; the pick is stored (the same key as a doc page).
${THEME_JS}
// The sticky bar's height, so a result scrolled to with the arrow keys stops below it.
function barH(){const b=D.querySelector?D.querySelector(".bar"):null;if(b)root.style.setProperty("--bar-h",Math.round(b.getBoundingClientRect().height)+"px");}
barH();if(typeof addEventListener==="function")addEventListener("resize",barH);
if(D.fonts&&D.fonts.ready&&typeof D.fonts.ready.then==="function")D.fonts.ready.then(barH);
const themeBtn=$("theme");
function syncTheme(){if(themeBtn)themeBtn.textContent=isDark()?"Light":"Dark";}
if(themeBtn)themeBtn.addEventListener("click",()=>{themeToggle();syncTheme();});
themeFollow(syncTheme);
syncTheme();
const q=$("lib-q");
// A library with no docs has no controls and nothing to run.
if(q){
const IX=JSON.parse($("${LIB_DATA_ID}").textContent);
const docsList=$("lib-docs"),decsList=$("lib-decs"),live=$("lib-live"),none=$("lib-none"),noneT=$("lib-none-t"),sortSel=$("lib-sort");
const cards=[...docsList.querySelectorAll(".card")],decs=[...decsList.querySelectorAll(".dec")];
const snips=cards.map(c=>c.querySelector(".card-s")),heads=cards.map(c=>c.querySelector(".card-t"));
// A card title's own address: while a search is on the title (and Enter) go to the hit, and back here when it is cleared.
const homes=heads.map(h=>h.getAttribute("href"));
// The latest decision's sentence on each card: a hit on that decision is marked in place, with no second copy below.
const lds=cards.map(c=>c.querySelector(".card-dd bdi")),ldText=lds.map(b=>b?b.textContent:""),marked=cards.map(()=>false);
const KIND=["Title","Decision","Claim","Text"];
// The first sort offered is the one the page opens in: Needs attention first when a doc needs it, else Last changed.
const SORT0=(sortSel.querySelector("option")||{value:"updated"}).value;
const st={view:"docs",status:{},state:{},tags:{},attn:false,sort:sortSel.value||SORT0,q:""};
// Tags by number: a chip and a card's tag carry the number, the name is the chip's own text.
const tagChips=[...D.querySelectorAll("#lib-tags button[data-tag]")],tagMore=$("lib-tags-more");
const TAGN=[];for(const b of tagChips){const n=b.querySelector(".tn");TAGN[+b.dataset.tag]=n?n.textContent:"";}
const cardTags=cards.map(c=>(c.dataset.tg||"").split(" ").filter(Boolean));
let moreOpen=false;
const on=(set)=>Object.keys(set).filter(k=>set[k]);
const plural=(n,one)=>n.toLocaleString("en-US")+" "+one+(n===1?"":"s");
// Text only: a match is a <mark> element whose content is set as text, the rest are text nodes.
function paint(el,parts){
  el.replaceChildren();
  for(const p of parts){
    if(p[1]){const m=D.createElement("mark");m.textContent=p[0];el.append(m);}
    else el.append(p[0]);
  }
}
function order(list,items){
  const now=[...list.children];
  if(now.length===items.length&&now.every((c,i)=>c===items[i]))return;
  for(const c of items)list.append(c);
}
const byTitle=(a,b)=>a.dataset.title<b.dataset.title?-1:a.dataset.title>b.dataset.title?1:(+a.dataset.i)-(+b.dataset.i);
const SORTS={
  title:byTitle,
  need:(a,b)=>(+a.dataset.ar)-(+b.dataset.ar)||SORTS.updated(a,b),
  updated:(a,b)=>a.dataset.updated>b.dataset.updated?-1:a.dataset.updated<b.dataset.updated?1:byTitle(a,b),
  status:(a,b)=>(+a.dataset.so)-(+b.dataset.so)||byTitle(a,b)
};
// The count line is read out always, and shown only while a search or a filter narrows the list (the switch says the total).
function seen(v){const c=v?"lib-live":"lib-live vh";if(live.className!==c)live.className=c;}
function quoted(){return st.q.trim()?" \\u201c"+st.q.trim().slice(0,60)+"\\u201d":"";}
function applyDocs(){
  const hits=libSearch(IX,st.q);
  const rank=hits?new Map(hits.map((h,i)=>[h.d,{at:i,p:h.p,m:h.m}])):null;
  const sts=on(st.status),tgs=on(st.tags);
  let shown=0;
  cards.forEach((c,j)=>{
    const i=+c.dataset.i;
    const ok=(!sts.length||sts.includes(c.dataset.status))&&(!st.attn||c.dataset.attn==="1")&&(!tgs.length||tgs.every(t=>cardTags[j].includes(t)))&&(!rank||rank.has(i));
    if(c.hidden!==!ok)c.hidden=!ok;
    const sn=snips[j];
    const href=homes[j],ld=lds[j];
    let inPlace=false;
    if(ok&&rank){
      const r=rank.get(i),p=r.p,to=href&&IX.pa[p]?href+"#"+IX.pa[p]:href;
      if(href&&heads[j].getAttribute("href")!==to)heads[j].setAttribute("href",to);
      inPlace=!!ld&&IX.pk[p]===1&&IX.pa[p]===c.dataset.ld;
      sn.replaceChildren();
      if(inPlace)paint(ld,libSnippet(ldText[j],st.q,ldText[j].length*4+4));
      else{
        const k=D.createElement("span");k.className="k";k.textContent=(KIND[IX.pk[p]]||"Text")+(IX.pn&&IX.pn[p]?" \u00b7 "+(IX.pn[p]===2?"draft":"to review"):"");
        const body=href?D.createElement("a"):D.createElement("span");
        if(href)body.setAttribute("href",to);
        paint(body,libSnippet(IX.pt[p],st.q,180));
        sn.append(k,body);
      }
      if(href&&r.m>0){const more=D.createElement("a");more.className="more";more.setAttribute("href",href);more.textContent=(inPlace?"":"and ")+r.m.toLocaleString("en-US")+" more in this doc";if(!inPlace)sn.append(" ");sn.append(more);}
      sn.hidden=!sn.firstChild;
    }else{
      if(href&&heads[j].getAttribute("href")!==href)heads[j].setAttribute("href",href);
      if(!sn.hidden){sn.hidden=true;sn.replaceChildren();}
    }
    if(inPlace)marked[j]=true;else if(marked[j]){marked[j]=false;ld.textContent=ldText[j];}
    if(ok)shown++;
  });
  const cmp=rank?(a,b)=>{const x=rank.get(+a.dataset.i),y=rank.get(+b.dataset.i);return (x?x.at:1e9)-(y?y.at:1e9)||byTitle(a,b);}:(SORTS[st.sort]||SORTS[SORT0]);
  order(docsList,[...cards].sort(cmp));
  const filtered=sts.length||st.attn||tgs.length||rank;
  live.textContent=filtered?shown.toLocaleString("en-US")+" of "+plural(cards.length,"doc")+(rank?" for"+quoted():""):plural(cards.length,"doc");
  seen(!!filtered);
  docsList.hidden=shown===0;
  none.hidden=shown!==0;
  if(shown===0)noneT.textContent="No docs match"+quoted()+(sts.length||st.attn||tgs.length?" with these filters":"")+".";
}
const decWords=[];
function applyDecs(){
  const toks=libTokens(st.q,8),sts=on(st.state);
  let shown=0;
  decs.forEach((r,j)=>{
    let ok=!sts.length||sts.includes(r.dataset.state);
    if(ok&&toks.length){
      const w=decWords[j]||(decWords[j]=libTokens([...r.children].map(c=>c.textContent).join(" ")));
      ok=toks.every(t=>w.some(x=>x.indexOf(t)===0));
    }
    if(r.hidden!==!ok)r.hidden=!ok;
    if(ok)shown++;
  });
  seen(!!(sts.length||toks.length));
  live.textContent=sts.length||toks.length?shown.toLocaleString("en-US")+" of "+plural(decs.length,"decision")+(toks.length?" for"+quoted():""):plural(decs.length,"decision");
  decsList.hidden=shown===0;
  none.hidden=shown!==0;
  if(shown===0)noneT.textContent=decs.length?"No decisions match"+quoted()+(sts.length?" with these filters":"")+".":"No doc in this library has a decision yet.";
}
// Every control shows the state: after Back, Forward or a pasted link the state came from the address, not from a click.
function sync(){
  if(q.value!==st.q)q.value=st.q;
  if(sortSel.value!==st.sort)sortSel.value=st.sort;
  for(const b of D.querySelectorAll("button[data-status]"))b.setAttribute("aria-pressed",String(!!st.status[b.dataset.status]));
  for(const b of D.querySelectorAll("button[data-state]"))b.setAttribute("aria-pressed",String(!!st.state[b.dataset.state]));
  for(const b of D.querySelectorAll("button[data-tag]"))b.setAttribute("aria-pressed",String(!!st.tags[b.dataset.tag]));
  const a=$("lib-attn");if(a)a.setAttribute("aria-pressed",String(st.attn));
  // The less used tags stay folded behind "more" unless one of them is picked.
  let folded=0;
  for(const b of tagChips){if(b.dataset.more!=="1")continue;const hide=!moreOpen&&!st.tags[b.dataset.tag];if(b.hidden!==hide)b.hidden=hide;if(hide)folded++;}
  if(tagMore){tagMore.hidden=!moreOpen&&folded===0;tagMore.textContent=moreOpen?"Fewer tags":"+"+folded+" more";tagMore.setAttribute("aria-expanded",String(moreOpen));}
}
// The search and filters live in the page address (after #), so Back, Forward, a reload and a pasted link restore them.
// Read as data only: a value is kept when it names a chip, a tag or a sort this page has, and is never written as HTML.
const HIST=typeof history==="object"&&history&&typeof location==="object"&&location&&typeof URLSearchParams==="function"?history:null;
const SORT_KEYS=[...sortSel.querySelectorAll("option")].map(o=>o.value);
const has=(sel,key)=>[...D.querySelectorAll(sel)].map(b=>b.dataset[key]);
function addr(){
  const u=new URLSearchParams();
  if(st.view==="decisions")u.set("view","decisions");
  if(st.q.trim())u.set("q",st.q.trim());
  if(on(st.status).length)u.set("status",on(st.status).join(","));
  for(const t of on(st.tags))if(TAGN[+t])u.append("tag",TAGN[+t]);
  if(st.attn)u.set("attn","1");
  if(st.sort!==SORT0)u.set("sort",st.sort);
  if(on(st.state).length)u.set("state",on(st.state).join(","));
  return u.toString();
}
function toAddr(push){
  if(!HIST)return;
  const h=addr(),cur=(location.hash||"").replace(/^#/,"");
  if(h===cur||(!h&&cur.indexOf("=")<0))return;
  try{HIST[push?"pushState":"replaceState"](null,"",h?"#"+h:String(location.pathname||"")+String(location.search||""));}catch(e){}
}
function fromAddr(){
  const raw=(typeof location==="object"&&location&&location.hash||"").replace(/^#/,"");
  // "#lib" (the skip link) and an empty address say nothing about filters.
  if(raw&&raw.indexOf("=")<0)return false;
  let u;try{u=new URLSearchParams(raw);}catch(e){return false;}
  st.view=u.get("view")==="decisions"?"decisions":"docs";
  st.q=(u.get("q")||"").slice(0,200);
  const pick=(text,known)=>{const o={};for(const v of (text||"").split(","))if(known.includes(v))o[v]=true;return o;};
  st.status=pick(u.get("status"),has("button[data-status]","status"));
  st.state=pick(u.get("state"),has("button[data-state]","state"));
  st.tags={};for(const t of u.getAll("tag").slice(0,40)){const i=t?TAGN.indexOf(t):-1;if(i>=0)st.tags[i]=true;}
  st.attn=u.get("attn")==="1"&&!!$("lib-attn");
  st.sort=SORT_KEYS.includes(u.get("sort"))?u.get("sort"):SORT0;
  if(tm)clearTimeout(tm);tm=0;
  return true;
}
function apply(){
  sync();
  const docs=st.view==="docs";
  for(const b of D.querySelectorAll("button[data-view]"))b.setAttribute("aria-pressed",String(b.dataset.view===st.view));
  for(const e of D.querySelectorAll("[data-for]"))e.hidden=e.dataset.for!==st.view;
  if(docs){decsList.hidden=true;applyDocs();}else{docsList.hidden=true;applyDecs();}
  $("lib-decs-h").hidden=true;
  const def=$("lib-def");if(def)def.hidden=!(docs&&st.attn);
}
let tm=0;
// Typing rewrites the current address (one Back step per search, not per letter); a chip, a tag, the view and the sort each add a step.
function setQ(v){tm=0;st.q=v;apply();toAddr(false);}
function act(){apply();toAddr(true);}
q.addEventListener("input",()=>{if(tm)clearTimeout(tm);tm=setTimeout(()=>setQ(q.value),140);});
function settle(){if(tm){clearTimeout(tm);setQ(q.value);}}
D.addEventListener("click",(e)=>{
  const t=e.target&&e.target.closest?e.target.closest("button"):null;
  if(!t)return;
  if(t.dataset.view){settle();st.view=t.dataset.view==="decisions"?"decisions":"docs";act();return;}
  if(t.dataset.status){settle();st.status[t.dataset.status]=!st.status[t.dataset.status];act();return;}
  if(t.dataset.state){settle();st.state[t.dataset.state]=!st.state[t.dataset.state];act();return;}
  if(t.dataset.tag){settle();st.tags[t.dataset.tag]=!st.tags[t.dataset.tag];if(st.view!=="docs")st.view="docs";act();return;}
  if(t.id==="lib-tags-more"){moreOpen=!moreOpen;sync();return;}
  if(t.id==="lib-attn"){settle();st.attn=!st.attn;act();return;}
  if(t.id==="lib-clear"){
    q.value="";if(tm)clearTimeout(tm);tm=0;st.q="";st.status={};st.state={};st.tags={};st.attn=false;
    act();q.focus();
  }
});
sortSel.addEventListener("change",()=>{settle();st.sort=SORT_KEYS.includes(sortSel.value)?sortSel.value:SORT0;act();});
if(typeof addEventListener==="function"){
  const back=()=>{const h=(location.hash||"").replace(/^#/,"");if(h===addr())return;if(fromAddr())apply();};
  addEventListener("popstate",back);addEventListener("hashchange",back);
}
// The results a reader can walk with the arrow keys: the title of each card, or each decision, in the order shown.
function results(){
  const list=st.view==="docs"?docsList:decsList,sel=st.view==="docs"?"a.card-t":"a.dec-t";
  const out=[];
  for(const c of list.children){if(c.hidden)continue;const a=c.querySelector(sel);if(a)out.push(a);}
  return out;
}
D.addEventListener("keydown",(e)=>{
  const t=e.target,tag=t&&t.tagName;
  const typing=tag==="INPUT"||tag==="SELECT"||tag==="TEXTAREA";
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==="/"&&!typing){e.preventDefault();q.focus();if(q.select)q.select();return;}
  if(e.key==="Escape"&&t===q&&q.value){e.preventDefault();q.value="";if(tm)clearTimeout(tm);setQ("");return;}
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    if(tag==="SELECT")return;
    if(t===q)settle();
    const links=results(),at=links.indexOf(D.activeElement);
    if(t!==q&&at<0)return;
    e.preventDefault();
    const to=e.key==="ArrowDown"?at+1:at-1;
    if(to<0)q.focus();
    else if(to<links.length){links[to].focus();if(links[to].scrollIntoView)links[to].scrollIntoView({block:"nearest"});}
    return;
  }
  if(e.key==="Enter"&&t===q){
    settle();
    if(!st.q.trim())return;
    const first=results()[0];
    if(first){e.preventDefault();location.href=first.getAttribute("href");}
  }
});
fromAddr();
apply();
}
`;

/** The index for the page: what search reads of each entry, in entry order. */
function indexOf(lib: Library) {
  return buildSearchIndex(lib.entries.map((e) => e.passages));
}

/** JSON for a data block: no "<", so nothing in it can end the script element or start a comment. */
const dataBlock = (id: string, data: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")}</script>`;

export function renderLibrary(lib: Library): string {
  const entries = lib.entries;
  const script = tidyScript(LIB_JS + LIBRARY_SCRIPT);
  const head = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${contentPolicy([THEME_HEAD_SCRIPT, script], true)}">
${THEME_HEAD}
<title>Library${TITLE_SUFFIX}</title>
${ROBOTS_META}
<meta name="description" content="${NAME} library: ${plural(entries.length, "doc")}.">
${faviconLink()}
<style>
${fontCss()}
${LIBRARY_CSS}${LOGO_DARK_CSS}</style>
</head>
<body>
<a class="skip" href="#lib">Skip to the docs</a>
<header class="bar"><div class="bar-in"><span class="brand"><span class="mark" aria-hidden="true">${logoSvg()}</span><span class="wm">${WORDMARK}</span></span><h1>Library</h1><button class="lib-theme" id="theme" type="button">Dark</button></div></header>
<main id="lib">
`;
  const skipped = lib.skipped.length
    ? `<details class="lib-skip"><summary>${plural(lib.skipped.length, "file")} or ${lib.skipped.length === 1 ? "folder was" : "folders were"} skipped</summary><ul>${lib.skipped.slice(0, 200).map((s) => `<li><bdi>${esc(s.rel)}</bdi>: ${esc(s.reason)}</li>`).join("")}</ul></details>`
    : "";
  const foot = `<p class="lib-foot">Built ${esc(day(lib.built))} by ${NAME} from files on one machine. Nothing on this page is fetched or sent anywhere.</p>`;
  const attnDef = `<p class="lib-def" id="lib-def" hidden>Needs attention, as of ${esc(day(lib.built))}: a doc still researching or decided with no change for ${n(lib.staleDays)} days, records to review in a doc marked decided, built or shipped, an open conflict, or a review day that has passed.</p>\n`;
  const tail = `${skipped}\n${foot}\n</main>\n`;
  if (entries.length === 0) {
    return `${head}<div class="lib-empty" id="lib-empty"><h2>No docs here yet</h2><p>This folder holds no ${NAME} doc: a markdown file with the frontmatter and <code>:::</code> records ${CMD} writes.</p><p>Make the first one: <code>${CMD} new plan.md --title "Your feature"</code>, then build the library again.</p></div>
${tail}<script type="module">${script}</script>
</body>
</html>
`;
  }
  const index = indexOf(lib);
  const byStatus = new Map<string, number>();
  for (const e of entries) { const k = e.error ? "" : e.status ?? "none"; if (k) byStatus.set(k, (byStatus.get(k) ?? 0) + 1); }
  const statusChips = [...DOC_STATUSES, "none" as const].filter((s) => byStatus.has(s)).map((s) => chip("status", s, s === "none" ? "No status" : cap(s), byStatus.get(s) as number)).join("");
  const attn = entries.filter((e) => e.attention.length).length;
  // Newest first across every doc; undated after the dated, in doc order.
  const rows: DecRow[] = entries.flatMap((e, i) => (e.error ? [] : e.decisions.map((d) => ({ d, e, i }))));
  const at = new Map(rows.map((r, i) => [r, i]));
  rows.sort((a, b) => ((b.d.date ?? "") < (a.d.date ?? "") ? -1 : (b.d.date ?? "") > (a.d.date ?? "") ? 1 : (at.get(a) as number) - (at.get(b) as number)));
  const byState = new Map<string, number>();
  for (const r of rows) byState.set(r.d.state, (byState.get(r.d.state) ?? 0) + 1);
  // Tags, most used first (then by name): the first TAGS_OPEN are chips, the rest sit behind "more". A tag's number is its place here.
  const tagCount = new Map<string, number>();
  for (const e of entries) if (!e.error) for (const t of e.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const tagList = [...tagCount.keys()].sort((a, b) => (tagCount.get(b) as number) - (tagCount.get(a) as number) || (a < b ? -1 : a > b ? 1 : 0)).slice(0, TAGS_MAX);
  const tagAt = new Map(tagList.map((t, i) => [t, i]));
  const tagChips = tagList.map((t, i) => `<button type="button" class="fchip tchip" data-tag="${i}"${i >= TAGS_OPEN ? ' data-more="1"' : ""} aria-pressed="false"><span class="tn">${esc(t)}</span> <span class="fn">${n(tagCount.get(t) as number)}</span></button>`).join("");
  const tagRow = tagList.length ? `<div class="lib-ctl lib-tags" data-for="docs"><div class="chips" id="lib-tags" role="group" aria-label="Tags"><span class="k">Tags</span>${tagChips}${tagList.length > TAGS_OPEN ? `<button type="button" class="fchip tmore" id="lib-tags-more" aria-expanded="false" hidden></button>` : ""}</div></div>\n` : "";
  const stateChips = DECISION_STATES.filter((s) => byState.has(s)).map((s) => chip("state", s, cap(s), byState.get(s) as number)).join("");
  // Cards are written in the order the page opens in, and the order it has with the script off: docs that need attention
  // first (the most pressing reason first), then newest change first.
  const first = entries.map((e, i) => ({ e, i })).sort((a, b) => attnRank(a.e) - attnRank(b.e) || ((a.e.updated ?? "") > (b.e.updated ?? "") ? -1 : (a.e.updated ?? "") < (b.e.updated ?? "") ? 1 : shownTitle(a.e.title).toLowerCase() < shownTitle(b.e.title).toLowerCase() ? -1 : shownTitle(a.e.title).toLowerCase() > shownTitle(b.e.title).toLowerCase() ? 1 : a.i - b.i));
  const failed = entries.filter((e) => e.error).length;
  const notes =
    (lib.unreached ? `<p class="lib-cap lib-partial" role="note">Partial library: ${n(lib.unreached)} of ${plural(entries.length, "doc")} were not built because the build ran out of time. They are listed below as Not built. Build a subfolder, or allow longer with ${ENV_PREFIX}_BUDGET_MS.</p>\n` : "") +
    (lib.capped ? `<p class="lib-cap" role="note">This library shows the first ${n(entries.length)} docs it found. The folder holds more: ${CMD} library stops at ${n(entries.length)}. Build a subfolder to see the rest.</p>\n` : "") +
    (index.cut ? `<p class="lib-part" role="note">Search reads the title, decisions and first ${n(index.perDoc)} characters of each doc here: ${plural(index.cut, "doc is", "docs are")} longer than that, and a word further in is only found by opening the doc.</p>\n` : "");
  return `${head}<div class="lib-top">${failed ? `<p class="lib-sum">${n(failed)} not built</p>` : ""}` +
    `<div class="seg" role="group" aria-label="View"><button type="button" data-view="docs" aria-pressed="true">Docs <span class="fn">${n(entries.length)}</span></button><button type="button" data-view="decisions" aria-pressed="false">Decisions <span class="fn">${n(rows.length)}</span></button></div></div>
${notes}<div class="lib-find" role="search"><label class="vh" for="lib-q">Search the library</label><input id="lib-q" type="search" placeholder="Search titles, decisions and text" autocomplete="off" spellcheck="false" aria-controls="lib-docs lib-decs"><kbd aria-hidden="true">/</kbd></div>
<div class="lib-ctl lib-filt" data-for="docs" role="group" aria-label="Filter and sort">` +
    // Needs attention first: the one amber filter, and the default sort's own word (R6-7).
    (attn ? `<button type="button" class="fchip fchip-attn" id="lib-attn" aria-pressed="false">Needs attention <span class="fn">${n(attn)}</span></button>` : "") +
    `<div class="chips" id="lib-status" role="group" aria-label="Status">${statusChips}</div><label class="lib-sort">Sort <select id="lib-sort">${attn ? `<option value="need">Needs attention first</option>` : ""}<option value="updated">Last changed</option><option value="title">Title</option><option value="status">Status</option></select></label></div>
${tagRow}<div class="lib-ctl" data-for="decisions" hidden><div class="chips" id="lib-states" role="group" aria-label="Decision state">${stateChips}</div></div>
<p class="lib-live vh" id="lib-live" role="status" aria-live="polite">${plural(entries.length, "doc")}</p>
${attn ? attnDef : ""}
<ol class="cards" id="lib-docs">
${first.map((x) => cardHtml(x.e, x.i, tagAt)).join("\n")}
</ol>
<h2 class="lib-ns" id="lib-decs-h">Decisions</h2>
<ol class="decs" id="lib-decs">
${rows.map(decisionRow).join("\n")}
</ol>
<div class="lib-none" id="lib-none" hidden><p id="lib-none-t"></p><button type="button" class="btn" id="lib-clear">Clear search and filters</button></div>
${tail}${dataBlock(LIB_DATA_ID, index)}
<script type="module">${script}</script>
</body>
</html>
`;
}
