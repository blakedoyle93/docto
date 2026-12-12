// The one Menu, a floating Doctopus logo at the bottom right of the page (like a site's chat launcher; it opens upward): Share (copy the
// page's link), Jump to, the comments, Record, the author's own items (New doc, Guided steps) and the theme. A button, a popover of plain buttons and links, Esc and arrow keys, focus back on the button, and nothing in a
// closed popover reachable by Tab. The popover is fixed over the page, so opening it moves nothing. Design: DESIGN.md "Header".
import { logoUse } from "./logo.js";
import { MARK_ID, NAME } from "./brand.js";

/** Share, inside the Menu: a button that opens its items inline (like Jump to). Copy link copies this page's address, plus the record the reader is on. On a served page the script adds three downloads (Page, Markdown, Folder zip); a built page keeps Copy link only. */
export function shareHtml(): string {
  const items = `<button type="button" class="hm-i keep" data-share="link">Copy link</button>`;
  return (
    `<div class="hm-share" id="share"><button type="button" class="hm-i keep hm-share-btn" id="share-btn" aria-expanded="false" aria-controls="share-pop">Share</button>` +
    `<div class="hm-share-pop" id="share-pop" role="group" aria-label="Copy a link" hidden>` +
    `${items}<p class="hm-note" id="share-note" hidden></p>` +
    `<p class="hm-say" id="share-say" role="status" aria-live="polite"></p>` +
    `<div class="hm-share-fb" id="share-fb" hidden><label for="share-url">Copy this link (Ctrl+C or Cmd+C)</label><input type="text" id="share-url" readonly spellcheck="false"></div>` +
    `</div></div>`
  );
}

export interface MenuParts {
  share: string;
  /** The author's own items: Guided steps, New doc. */
  author?: boolean;
  /** The author's page: ids of the records nobody has signed off (pending, not hidden, not template text). The row shows only when there are some. */
  unsigned?: readonly string[];
  /** The author's page: how many records are signed off (approved, not hidden). With `unsigned` it makes the row's fraction. */
  signed?: number;
  /** The author's page: the guided steps still have something to ask (guideLeft). The Guided steps row is hidden without it. */
  guide?: boolean;
}

const attr = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * "12 of 102 signed off": one quiet Menu row, a fraction of the doc and not a to-do (what needs a look is "N to review"). It opens the list of the
 * records not signed off, by section, and one button that signs the listed records off. The list is drawn by the page script (author-client.ts).
 * Shown only while some record is not signed off.
 */
function signoffHtml(ids: readonly string[], signed: number): string {
  const done = Number.isFinite(signed) && signed > 0 ? Math.floor(signed) : 0;
  return (
    `<div class="so" id="so"><button type="button" class="hm-i keep so-b" id="mi-signoff" aria-expanded="false" aria-controls="so-pop" data-ids="${attr(ids.join(" "))}"${ids.length ? "" : " hidden"}>${done} of ${done + ids.length} approved</button>` +
    `<div class="so-pop" id="so-pop" role="group" aria-label="Not approved" hidden>` +
    `<div class="so-list" id="so-list"></div>` +
    `<button type="button" class="hm-i keep so-all" id="so-all" disabled>Approve all</button>` +
    `<p class="hm-say" id="so-say" role="status" aria-live="polite"></p></div></div>`
  );
}

/**
 * The author page's first rows (S25a): Record feedback (the one solid, two line button), Write a note (one field, inline), "N to review"
 * and History (both hidden until they have something). The page scripts (agent-client.ts, walkthrough-client.ts) wire them.
 */
function recordFirstHtml(): string {
  return (
    `<button type="button" class="hm-i hm-rec" id="mi-record"><span class="hm-rec-t">Record feedback</span><span class="hm-rec-s">Talk through what to change. ${NAME} edits the doc.</span></button>` +
    `<div class="mi-note" id="mi-note-w"><button type="button" class="hm-i keep hm-share-btn" id="mi-note" aria-expanded="false" aria-controls="note-pop">Write a note</button>` +
    `<div class="hm-share-pop" id="note-pop" role="group" aria-label="Write a note" hidden></div></div>` +
    `<button type="button" class="hm-i" id="mi-review" hidden></button>` +
    `<div class="mi-hist" id="mi-hist-w" hidden><button type="button" class="hm-i keep hm-share-btn" id="mi-hist" aria-expanded="false" aria-controls="hist-pop">History</button>` +
    `<div class="hm-share-pop" id="hist-pop" role="group" aria-label="History" hidden></div></div>`
  );
}

/**
 * A reader's Record row (Reader Record P5): the author's row, same id and look. What the reader says becomes comments for the author to keep;
 * the doc is not edited. walkthrough-client.ts wires it (it asks the reader's name first, then records).
 */
function readerRecordHtml(): string {
  return `<button type="button" class="hm-i hm-rec" id="mi-record"><span class="hm-rec-t">Record feedback</span><span class="hm-rec-s">Talk it through. The author gets your points as comments.</span></button>`;
}

/** The one Menu. Every page has it; what is in it depends on the page. Items keep the ids they had before they moved in here. */
export function menuHtml(p: MenuParts): string {
  return (
    `<div class="hm-host hm-more launcher" id="more" data-up><button type="button" class="hm-btn hm-more-btn launcher-btn" id="more-btn" aria-label="${NAME} menu" aria-expanded="false" aria-controls="more-pop"><span class="mark lc-i" aria-hidden="true">${logoUse(MARK_ID, 40)}</span></button>` +
    `<div class="hm-pop hm-more-pop" id="more-pop" role="group" aria-label="Menu" hidden>` +
    // Three groups, a hairline between the ones that have a row to show (the page script hides an empty one): what comes back from readers, the doc, the view.
    // The comments row is put in the first group by the ask script, before the approved row.
    `<div class="hm-g" id="mg-feedback" data-g="feedback">` +
    (p.author ? recordFirstHtml() + signoffHtml(p.unsigned ?? [], p.signed ?? 0) : readerRecordHtml()) +
    `</div><div class="hm-g" id="mg-doc" data-g="doc">` +
    p.share +
    `<div class="jump" id="jump"><button type="button" class="hm-i keep jump-b" id="jump-b" aria-expanded="false" aria-controls="jump-pop">Jump to</button>` +
    `<div class="jump-pop" id="jump-pop" role="navigation" aria-label="Sections" hidden><ol id="jump-list"></ol></div></div>` +
    (p.author
      ? `<button type="button" class="hm-i" id="mi-versions" hidden>Changes</button>` +
        `<button type="button" class="hm-i" id="mi-import" hidden>Import comments</button>` +
        `<button type="button" class="hm-i" id="mi-undo" hidden>Undo last change</button>` +
        `<button type="button" class="hm-i" id="mi-guide"${p.guide ? "" : " hidden"}>Guided steps</button>` +
        `<button type="button" class="hm-i" id="mi-new" aria-expanded="false" aria-controls="au-bar">New doc</button>`
      : "") +
    `</div><div class="hm-g" id="mg-view" data-g="view">` +
    `<button type="button" class="hm-i theme-btn" id="theme">Dark</button>` +
    `</div></div></div>`
  );
}

/**
 * Whether the guided steps still have something to ask: the doc holds template text nobody has replaced, or it is laid out as the guided doc
 * (a section per step) and a step has no record yet. Takes what guideData gives the page.
 */
export function guideLeft(g: { steps: readonly { id: string }[]; sections: readonly { id: string }[]; recs: readonly { template?: true }[]; meter: { done: number; total: number } }): boolean {
  if (g.recs.some((r) => r.template === true)) return true;
  const have = new Set(g.sections.map((s) => s.id));
  return g.steps.length > 0 && g.steps.every((s) => have.has(s.id)) && g.meter.done < g.meter.total;
}

export const CHROME_CSS = `
.hm-host{position:relative}
.hm-pop{position:fixed;z-index:10;left:0;top:0;display:block;min-width:200px;width:max-content;max-width:calc(100vw - 16px);overflow-y:auto;overscroll-behavior:contain;padding:6px 0;background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow);font:500 var(--t2)/1.3 var(--sans)}
.hm-pop[hidden]{display:none}
.hm-more-pop{width:280px}
/* The Menu's groups: no heading and no box, one hairline over a group that follows another shown one. */
.hm-g:not([hidden])~.hm-g{margin-top:6px;padding-top:6px;border-top:1px solid var(--hair)}
/* The launcher: the Doctopus mark, fixed bottom right (clear of the safe area), above the page and below every panel, toast and popover. The popover opens upward from it. The page gets room at its foot so nothing is read under it. */
:root{--launch:56px;--lift:0px}
body{padding-bottom:calc(var(--launch) + 2*var(--s4) + env(safe-area-inset-bottom,0px))}
.launcher{position:fixed;z-index:6;right:max(var(--s4),env(safe-area-inset-right,0px));bottom:max(var(--s4),env(safe-area-inset-bottom,0px))}
/* The mark alone: no border, fill or shadow on the button. A 2px paper edge keeps its pixels readable over text, then one soft ground shadow. Float, hop and hover use translate, rotate, scale and transform, so they never fight. */
.launcher-btn{display:flex;align-items:center;justify-content:center;position:relative;width:var(--launch);height:var(--launch);padding:0;border:0;border-radius:var(--r);background:none;color:var(--ink);box-shadow:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.launcher-btn:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.launcher-btn .lc-i{display:block;width:44px;height:44px;transform-origin:50% 88%;
  filter:drop-shadow(2px 0 0 var(--paper)) drop-shadow(-2px 0 0 var(--paper)) drop-shadow(0 2px 0 var(--paper)) drop-shadow(0 -2px 0 var(--paper)) drop-shadow(0 6px 6px rgb(20 26 56 / .22));
  transition:transform 220ms cubic-bezier(.34,1.56,.64,1);
  animation:lc-float 6s ease-in-out 1,lc-hop 1.1s linear 4.9s 1}
.launcher-btn .lc-i svg{display:block;width:100%;height:100%}
/* Once after load, then still (P21, ledger R3-E): one 6s float that starts and ends at rest, so nothing snaps when it stops, and one 1.1s hop that lands as the float ends. */
@keyframes lc-float{0%,100%{translate:0 0;rotate:0deg}25%{translate:0 -2px;rotate:-1.5deg}50%{translate:0 -4px;rotate:0deg}75%{translate:0 -2px;rotate:1.5deg}}
@keyframes lc-hop{0%{scale:1 1}17%{scale:1.08 .9}43%{scale:.94 1.1}70%{scale:1.04 .96}100%{scale:1 1}}
.launcher-btn:focus-visible .lc-i{transform:scale(1.18) rotate(-6deg);animation-play-state:paused}
.launcher-btn:active .lc-i{transform:scale(.94);transition-duration:90ms;transition-timing-function:ease-out}
.launcher-btn::before,.launcher-btn::after{content:"";position:absolute;opacity:0;pointer-events:none;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)}
.launcher-btn::before{width:12px;height:12px;top:-2px;right:0;background:var(--brand-pink)}
.launcher-btn::after{width:8px;height:8px;top:10px;left:-2px;background:var(--brand)}
.launcher-btn:focus-visible::before{animation:lc-spark 620ms cubic-bezier(.16,1,.3,1) 60ms 1 both}
.launcher-btn:focus-visible::after{animation:lc-spark 520ms cubic-bezier(.16,1,.3,1) 200ms 1 both}
@media (hover:hover){
.launcher-btn:hover .lc-i{transform:scale(1.18) rotate(-6deg);animation-play-state:paused}
.launcher-btn:hover::before{animation:lc-spark 620ms cubic-bezier(.16,1,.3,1) 60ms 1 both}
.launcher-btn:hover::after{animation:lc-spark 520ms cubic-bezier(.16,1,.3,1) 200ms 1 both}}
@keyframes lc-spark{0%{opacity:0;transform:scale(0) rotate(0)}35%{opacity:1;transform:scale(1.15) rotate(45deg)}60%{opacity:1;transform:scale(.9) rotate(70deg)}100%{opacity:0;transform:scale(0) rotate(90deg)}}
/* Open: the mark holds still and slightly large, no sparkles. Paused, not removed, so closing the Menu does not replay the load motion. */
.launcher-btn[aria-expanded="true"] .lc-i{animation-play-state:paused;transform:scale(1.1) rotate(0)}
.launcher-btn[aria-expanded="true"]::before,.launcher-btn[aria-expanded="true"]::after{animation:none;opacity:0}
@media (max-width:699px){:root{--lift:calc(var(--launch) + var(--s3) + env(safe-area-inset-bottom,0px))}
.launcher-btn .lc-i{width:36px;height:36px}
/* Phone tuck (P18, review-IK F1): at rest the mark sits mostly off the right edge at 70%, its visible part inside the page margin, so it is never on
   the line being read (R6-9: reader prose runs to the margin since R5-1). The button grows 16px to its left while tucked, so 44px of it stays on
   screen to tap (the mark does not move inside it). It comes out on scroll up (the chrome script clears data-tuck; scrolling down sets it again),
   while it has keyboard focus, while the Menu is open and while a pill sits beside it (data-pill). A press does not bring it out: focus from the press
   would shrink the button back under the finger before the click lands (the tap on its grown left edge did nothing); the Menu it opens does. */
.launcher{transition:translate 180ms var(--ease),opacity 180ms var(--ease)}
.launcher[data-tuck]:not([data-pill]):not(:has(:focus-visible)):not(:has(>.launcher-btn[aria-expanded="true"])){translate:44px 0;opacity:.7}
.launcher[data-tuck]:not([data-pill]):not(:has(:focus-visible)):not(:has(>.launcher-btn[aria-expanded="true"]))>.launcher-btn{width:calc(var(--launch) + 16px);justify-content:flex-end;padding-right:10px}}
@media (prefers-reduced-motion:reduce){
.launcher-btn .lc-i{animation:none;transition:none}
.launcher-btn:hover .lc-i,.launcher-btn:focus-visible .lc-i{transform:none}
.launcher-btn:hover::before,.launcher-btn:focus-visible::before,.launcher-btn:hover::after,.launcher-btn:focus-visible::after{animation:none;opacity:1}
.launcher-btn[aria-expanded="true"] .lc-i{transform:none}
/* Reduced motion keeps the tuck's place (it is placement, not decoration) and drops the slide. */
.launcher{transition:none}}
.hm-btn:hover,.hm-btn[aria-expanded="true"]{color:var(--ink)}
.hm-note{margin:0;padding:2px 14px 6px 0;color:var(--graphite);font-size:var(--t1);line-height:1.3}
.hm-h{margin:0;padding:6px 14px 4px 0;color:var(--graphite);font-size:var(--t1)}
.hm-i,.hm-more-pop .contra-btn,.hm-more-pop .why-btn,.hm-more-pop .asks-btn,.hm-more-pop .theme-btn{display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;min-height:44px;margin:0;padding:4px 14px;border:0;border-radius:0;background:none;color:var(--ink);font:500 var(--t2)/1.3 var(--sans);letter-spacing:0;text-align:left;text-decoration:none;cursor:pointer;box-sizing:border-box}
.hm-more-pop button:hover,.hm-more-pop a:hover{background:var(--brand-tint);color:var(--ink)}
.hm-i:focus-visible,.hm-pop a:focus-visible,.hm-more-pop button:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.hm-more-pop [aria-expanded="true"]:not(.jump-b):not(.hm-share-btn):not(.so-b),.hm-more-pop [aria-pressed="true"]{background:none;color:var(--ink);font-weight:700}
.hm-more-pop [aria-expanded="true"]:not(.jump-b):not(.hm-share-btn):not(.so-b):not(.why-btn)::after,.hm-more-pop [aria-pressed="true"]:not(.why-btn)::after{content:"On";margin-left:auto;color:var(--ink);font:700 var(--t1)/1 var(--sans)}
/* A Menu row that folds out in place ends in the page's one disclosure chevron (reader.ts), right when shut, down when open: never a "+",
   which a screen reader also read as part of the row's name ("Share +"; R6-3, P2). Generated content is empty, so the name is the words. */
.jump-b::after,.hm-share-btn::after,.so-b::after{content:"";flex:none;display:inline-block;box-sizing:border-box;width:7px;height:7px;margin:0 2px 0 auto;border:solid currentColor;border-width:0 1.5px 1.5px 0;color:var(--graphite);transform:rotate(-45deg);transition:transform 120ms var(--ease)}
.jump-b[aria-expanded="true"]::after,.hm-share-btn[aria-expanded="true"]::after,.so-b[aria-expanded="true"]::after{transform:rotate(45deg)}
@media (prefers-reduced-motion:reduce){.jump-b::after,.hm-share-btn::after,.so-b::after{transition:none}}
/* Record feedback: the one solid row, two lines. Menu rows are 44px; this one is as tall as its words. */
.hm-more-pop .hm-solid{width:calc(100% - 16px);margin:2px 8px 6px;border-radius:var(--r);background:var(--ink);color:var(--paper);font-weight:700}
.hm-more-pop .hm-solid:hover,.hm-more-pop .hm-solid:focus-visible{background:var(--brand);color:var(--paper)}
.hm-more-pop .hm-solid::after,.hm-more-pop .hm-solid[aria-expanded="true"]::after{color:var(--paper)}
.hm-more-pop .hm-rec{flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;width:calc(100% - 16px);min-height:56px;margin:2px 8px 6px;padding:8px 12px;border-radius:var(--r);background:var(--ink);color:var(--paper)}
.hm-more-pop .hm-rec:hover,.hm-more-pop .hm-rec:focus-visible{background:var(--brand);color:var(--paper)}
.hm-more-pop .hm-rec:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.hm-rec-t{font:700 var(--t2)/1.3 var(--sans)}
.hm-rec-s{font:500 var(--t1)/1.3 var(--sans);opacity:.9}
.hm-more-pop .hm-rec[hidden],.hm-more-pop .mi-hist[hidden],#mi-review[hidden]{display:none}
#mi-review{font-weight:700}
.mi-form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;padding:2px 14px 6px 0;margin:0}
.mi-form textarea{flex:1 1 100%;box-sizing:border-box;min-height:44px;max-height:140px;margin:0;padding:10px 8px;resize:none;font:400 var(--t2)/1.3 var(--sans);color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r)}
.mi-form textarea:focus-visible,.mi-form .go:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.mi-form .go{flex:none;min-height:44px;padding:0 14px;font:700 var(--t2)/1 var(--sans);background:var(--ink);color:var(--paper);border:0;border-radius:var(--r);cursor:pointer}
.hm-more-pop .mi-form .go:hover{background:var(--brand);color:var(--paper)}
.mi-form .go:disabled{opacity:.55;cursor:default}
.mi-bad{color:var(--ink);font-weight:700}
.hm-more-pop .ag-row{display:block;width:100%;box-sizing:border-box;min-height:44px;margin:0;padding:6px 8px 6px 0;border:0;border-bottom:1px solid var(--hair);background:none;color:var(--ink);text-align:left;cursor:pointer;font:inherit}
.hm-more-pop .ag-rt{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 var(--t2)/1.3 var(--sans)}
.hm-more-pop .ag-rm{display:block;color:var(--graphite);font:500 var(--t1)/1.3 var(--sans)}
.hm-more-pop .ag-back{display:block;width:100%;min-height:44px;margin:0;padding:6px 8px 6px 0;border:0;background:none;color:var(--ink);text-align:left;cursor:pointer;font:700 var(--t2)/1.3 var(--sans)}
.ag-hist{max-height:min(46vh,360px);overflow-y:auto;overscroll-behavior:contain}
.hm-more-pop .ag-m{margin:0;padding:6px 8px 6px 0;white-space:pre-wrap;overflow-wrap:anywhere;font:400 var(--t2)/1.45 var(--sans)}
.hm-more-pop .ag-me{color:var(--graphite)}
.so-b{color:var(--graphite)}
.so-b[hidden]{display:none}
.hm-more-pop .so-pop{position:static;width:auto;max-height:none;padding:0 0 4px 14px;border-left:2px solid var(--hair);margin-left:14px;box-shadow:none;background:none;overflow:visible}
.so-list{max-height:min(46vh,360px);overflow-y:auto;overscroll-behavior:contain}
.so-sec{margin:0;padding:8px 8px 2px 0;color:var(--graphite);font:600 var(--t1)/1.3 var(--sans)}
.hm-more-pop .so-row{display:block;width:100%;min-height:44px;margin:0;padding:6px 8px 6px 0;border:0;border-radius:0;background:none;color:var(--ink);font:500 var(--t2)/1.3 var(--sans);text-align:left;cursor:pointer;overflow-wrap:anywhere}
.hm-more-pop .so-row .so-t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hm-more-pop .so-all{font-weight:700;padding-left:0;margin-top:4px;border-top:1px solid var(--hair)}
#so-say:empty{min-height:0}
.hm-more-pop .so-all:disabled{opacity:.5;cursor:default}
.hm-more-pop .jump-pop,.hm-more-pop .hm-share-pop{position:static;width:auto;max-height:none;padding:0 0 4px 14px;border-left:2px solid var(--hair);margin-left:14px;box-shadow:none;background:none;overflow:visible}
.hm-more-pop .jump-pop ol{margin:0;padding:0;list-style:none;counter-reset:jl}
.hm-more-pop .jump a{padding:4px 12px}
/* Numbered and marked like the rail (F6): the section's number in graphite, the one being read in ink and bold with the rail's 2px ink rule. */
.hm-more-pop .jump a::before{counter-increment:jl;content:counter(jl);flex:none;min-width:1.6em;color:var(--graphite);font-variant-numeric:lining-nums tabular-nums}
.hm-more-pop .jump a[aria-current]{box-shadow:inset 2px 0 var(--ink);font-weight:700}
.hm-more-pop .jump a[aria-current]::before{color:var(--ink)}
.hm-more-pop .jump.nosec,.hm-more-pop .jump.railed,.hm-more-pop #asks-btn[data-none]{display:none}
.hm-more-pop .why-c{margin-left:auto}
.hm-more-pop .why-btn[aria-pressed="true"] .why-c{display:none}
.why-back{margin-left:auto}
.hm-say{margin:0;padding:6px 14px 6px 0;min-height:calc(1.3em + 12px);color:var(--ink);font-weight:700;font-size:var(--t1)}
#share-say:empty{min-height:0;padding:0}
.hm-more-pop #share-pop .hm-i{padding-left:0}
.hm-share-fb{display:grid;gap:4px;padding:0 14px 8px 0}
.hm-share-fb label{font-size:var(--t1);color:var(--graphite)}
.hm-share-fb input{min-height:44px;padding:0 8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1 var(--sans)}
/* The reader page says its comment count beside the record (the margin line), in the rail badge and in the Menu's Comments row, which opens the same
   list as the bar's boxed count (ask-client.ts asksBtn and cmChip both call asksOpen). So the bar's box goes on the reader page (F7, P25, P26). The
   author's bar keeps it: there it is the work left ("N open"). */
html:not([data-author]) #cm-chip{display:none!important}
.btn-primary{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.btn-primary:hover{background:var(--brand);border-color:var(--brand);color:var(--paper)}
.bar-br{display:none}
html[data-author] .graph-panel:not([open]){display:none}
html[data-author] .graph-panel{scroll-margin-top:var(--bar-h,80px)}
html[data-author] .au-bar{scroll-margin-top:var(--bar-h,80px)}
/* The author's bar keeps Add record, so on a phone it is two short rows in reading order: wordmark, then Add record and the Menu. */
@media (max-width:699px){
html[data-author] .bar-in{flex-wrap:wrap;height:auto;padding-top:6px;padding-bottom:6px;gap:6px 8px}
html[data-author] .tools{display:contents}
html[data-author] .brand{margin-right:0}
html[data-author] .bar-br{display:block;flex:0 0 100%;height:0}
.hm-pop{max-width:calc(100vw - 16px)}
}
@media (max-width:359px){.hm-more-pop{width:min(280px,calc(100vw - 16px))}}
@media (forced-colors:active){.launcher-btn::before,.launcher-btn::after{display:none}.launcher-btn .lc-i{filter:none}.launcher-btn:focus-visible{outline-color:CanvasText}.launcher-btn[aria-expanded="true"]{outline:2px solid CanvasText}}
@media print{.hm-host,.bar-br,.why-back{display:none!important}body{padding-bottom:0!important}}
`;

/** Needs main, root and the page's own say/jump pieces in scope. Safe to run where there is no Share or More. */
export const CHROME_SCRIPT = `
const chPops=[];
function chShown(el){
  if(el.hidden)return false;
  for(let p=el.parentElement;p;p=p.parentElement)if(p.hidden)return false;
  return typeof el.getClientRects!=="function"||el.getClientRects().length>0;
}
function chItems(pop){return [...pop.querySelectorAll("button,a[href]")].filter(chShown);}
// One popover: its button, its list, and what closing it puts back.
function chPop(host){
  const btn=host&&host.querySelector(".hm-btn"),pop=host&&host.querySelector(".hm-pop");
  if(!btn||!pop)return null;
  const api={host:host,btn:btn,pop:pop,open:false,onOpen:null,onClose:null};
  function place(){
    const r=btn.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight||innerHeight||600,pad=8,up=host.hasAttribute("data-up");
    pop.style.maxHeight=Math.max(120,(up?r.top:vh-r.bottom)-6-pad)+"px";
    const w=pop.offsetWidth;
    let x=Math.min(r.right-w,vw-pad-w);if(x<pad)x=pad;
    pop.style.left=x+"px";
    // From the launcher the popover opens upward: its foot sits 6px over the button.
    if(up){pop.style.top="auto";pop.style.bottom=Math.round(vh-r.top+6)+"px";}
    else{pop.style.bottom="";pop.style.top=Math.round(r.bottom+6)+"px";}
  }
  api.place=place;
  api.show=(focusFirst)=>{
    chPops.forEach(p=>{if(p!==api)p.close(false);});
    pop.hidden=false;api.open=true;btn.setAttribute("aria-expanded","true");
    if(api.onOpen)api.onOpen();
    place();
    if(focusFirst){const it=chItems(pop)[0];if(it)it.focus();}
  };
  api.close=(back)=>{
    if(!api.open)return;
    pop.hidden=true;api.open=false;btn.setAttribute("aria-expanded","false");
    if(api.onClose)api.onClose();
    if(back)btn.focus();
  };
  // Opened from the keyboard, focus goes to the first item; opened with a pointer, it stays on the button.
  let kb=false;
  btn.addEventListener("keydown",(e)=>{kb=e.key==="Enter"||e.key===" ";});
  btn.addEventListener("pointerdown",()=>{kb=false;});
  btn.addEventListener("click",(e)=>{const k=kb||e.detail===0;kb=false;if(api.open)api.close(false);else api.show(k);});
  host.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"&&api.open){e.preventDefault();e.stopPropagation();api.close(true);return;}
    if(e.target===btn){if(e.key==="ArrowDown"){e.preventDefault();if(!api.open)api.show(true);else{const it=chItems(pop)[0];if(it)it.focus();}}return;}
    if(!api.open)return;
    if(e.key==="Tab"){api.close(true);return;}
    // A text field in the popover keeps its own arrow, Home and End keys.
    if(e.target&&(e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA"))return;
    const its=chItems(pop);if(!its.length)return;
    const i=its.indexOf(document.activeElement);let to=-1;
    if(e.key==="ArrowDown")to=(i+1)%its.length;
    else if(e.key==="ArrowUp")to=i<=0?its.length-1:i-1;
    else if(e.key==="Home")to=0;
    else if(e.key==="End")to=its.length-1;
    if(to>=0){e.preventDefault();its[to].focus();}
  });
  // A choice closes the popover and puts focus back, unless the choice moved it somewhere on purpose.
  pop.addEventListener("click",(e)=>{
    const t=e.target.closest&&e.target.closest("button,a[href]");
    if(!t||t.classList.contains("keep"))return;
    api.close(false);
    {const a=document.activeElement;if(a&&a!==document.body&&pop.contains(a))btn.focus();}
    setTimeout(()=>{const a=document.activeElement;if(!a||a===document.body||pop.contains(a))btn.focus();},0);
  });
  chPops.push(api);
  return api;
}
document.addEventListener("click",(e)=>{chPops.forEach(p=>{if(p.open&&!p.host.contains(e.target))p.close(false);});});
addEventListener("resize",()=>{chPops.forEach(p=>{if(p.open)p.place();});});
// The sticky header's height, for what hangs from it on a phone, and the hairline it gets once the page has moved under it.
function chBar(){const b=document.querySelector(".bar");if(b)root.style.setProperty("--bar-h",Math.round(b.getBoundingClientRect().height)+"px");}
function chStuck(){const b=document.querySelector(".bar");if(b)b.classList.toggle("stuck",(typeof scrollY==="number"?scrollY:0)>0);}
chBar();chStuck();addEventListener("resize",chBar);addEventListener("scroll",chStuck,{passive:true});
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(chBar);

// The one Menu: Share, Jump to, the doc's own buttons and (on the author's page) the author's items. The buttons that moved in keep their own panels and their own wiring.
const chMore=chPop(document.getElementById("more"));
if(chMore){
  // A group with no row to show is hidden, so its hairline never stands alone at the top, the foot or beside another. Read from the rows themselves
  // (a hidden row, a hidden wrapper, a Jump to with no sections), so it is right while the menu is shut too.
  const chGroups=()=>{
    // The Comments row with none open is a zero, not a control (F9, P6, P23): hidden like "N to review" and History. The row's own script
    // (ask-client.ts) names it "Comments, none open" then; the open count brings it back.
    {const ab=document.getElementById("asks-btn");if(ab){const none=/^Comments, none open/.test(ab.getAttribute("aria-label")||"");if(none!==ab.hasAttribute("data-none"))ab.toggleAttribute("data-none",none);}}
    chMore.pop.querySelectorAll(".hm-g").forEach((g)=>{
      const has=[...g.querySelectorAll("button,a[href]")].some((el)=>{
        for(let p=el;p&&p!==g;p=p.parentElement){if(p.hidden||(p.hasAttribute&&p.hasAttribute("data-none"))||(p.classList&&(p.classList.contains("nosec")||p.classList.contains("railed"))))return false;}
        return true;
      });
      if(g.hidden===has)g.hidden=!has;
    });
  };
  chGroups();
  chMore.onOpen=()=>{chGroups();};
  if(typeof MutationObserver==="function")new MutationObserver(chGroups).observe(chMore.pop,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden","class","aria-label"]});
  const jb=document.getElementById("jump-b"),jp=document.getElementById("jump-pop");
  const sb=document.getElementById("share-btn"),sp=document.getElementById("share-pop");
  // A moved button that closed with its panel puts focus back on the button; while the menu is shut that is the Menu.
  for(const id of ["contra-btn","why-btn","asks-btn"]){
    const el=document.getElementById(id);if(!el)continue;
    const own=el.focus.bind(el);
    el.focus=(o)=>{if(chMore.open)own(o);else chMore.btn.focus(o);};
  }
  jb.addEventListener("click",()=>{const on=jp.hidden;jp.hidden=!on;jb.setAttribute("aria-expanded",String(on));chMore.place();});
  // One fold open at a time (F5, P6): opening Share, Jump to, Write a note, History or the approved list closes the others, each through its own
  // button so its own script tidies up. Runs after the button's own handler (the click bubbles here), so the one just opened reads expanded.
  const FOLDS=".jump-b,.hm-share-btn,.so-b";
  chMore.pop.addEventListener("click",(e)=>{
    const b=e.target.closest&&e.target.closest(FOLDS);
    if(!b||b.getAttribute("aria-expanded")!=="true")return;
    chMore.pop.querySelectorAll(FOLDS).forEach((o)=>{if(o!==b&&o.getAttribute("aria-expanded")==="true")o.click();});
    chMore.place();
  });
  // Share: one link, opened inline. The address is this page's, plus the record the reader is on.
  const say=document.getElementById("share-say"),fb=document.getElementById("share-fb"),url=document.getElementById("share-url");
  const note=document.getElementById("share-note");
  function shareClear(){say.textContent="";fb.hidden=true;url.value="";}
  // This page's address with no query, and #r= of the record the reader is on, if any.
  function linkFor(){
    let base=location.href.split("#")[0];
    try{const u=new URL(location.href);u.search="";u.hash="";base=u.href;}catch(e){}
    const st=typeof navParse==="function"?navParse(location.hash):null;
    return st&&st.r?base+"#r="+encodeURIComponent(st.r):base;
  }
  // A file or a loopback address opens nowhere else (the author's page is always one): one short line says so. What to send instead is the downloads below.
  const shareHost=location.hostname,loopback=shareHost==="localhost"||/\\.localhost$/.test(shareHost)||shareHost==="[::1]"||shareHost==="::1"||shareHost==="[::]"||shareHost==="::"||shareHost==="0.0.0.0"||/^127\\./.test(shareHost);
  // On a local server Copy link cannot reach anyone, so it is not offered and needs no caption: Share is the downloads (review-J J11).
  const copyGone=location.protocol==="http:"&&loopback;
  if(copyGone){const cl=sp.querySelector?sp.querySelector('[data-share="link"]'):null;if(cl)cl.hidden=true;}
  function placeNote(){
    const local=location.href.indexOf("file:")===0||loopback;
    const t=!copyGone&&(local||root.hasAttribute("data-author"))?"This link only opens on this computer.":"";
    note.textContent=t;note.hidden=!t;
  }
  // A served page (docto start, docto serve) also offers real outputs to send: the page, Markdown and the share zip, made by the server on request.
  // A built page has no server: its script is told so (render.ts fileOnly), and this never runs there.
  if(location.protocol==="http:"&&typeof sp.insertBefore==="function"){
    // Each row says what you get; the zip holds the page, its comments (reviews-export.json) and a README (review-J J12).
    [["page","Web page"],["markdown","Markdown file"],["zip","Zip with comments"]].forEach((k)=>{
      const a=document.createElement("a");a.className="hm-i keep";a.setAttribute("href","/download/"+k[0]);a.setAttribute("download","");a.setAttribute("data-dl",k[0]);a.textContent=k[1];
      // After the line about the link, so that line reads as Copy link's and not a download's.
      sp.insertBefore(a,say);
    });
    sp.setAttribute("aria-label","Share");
    // The file is fetched first, so a refusal is said in words here and not left as a failed download. One at a time: set before anything is sent.
    let dlBusy=false;
    sp.addEventListener("click",(e)=>{
      const a=e.target.closest&&e.target.closest("a[data-dl]");if(!a)return;
      if(typeof fetch!=="function"||typeof URL!=="function"||typeof URL.createObjectURL!=="function")return;
      e.preventDefault();
      if(dlBusy)return;
      dlBusy=true;say.textContent="";
      const gone="The server is not answering. Start it again, then try once more.";
      fetch(a.getAttribute("href"),{cache:"no-store"}).then((r)=>{
        const none="The server answered "+r.status+" with no reason.";
        if(!r.ok)return r.json().then((j)=>({e:j&&typeof j.error==="string"&&j.error?j.error:none}),()=>({e:none}));
        const cd=r.headers.get("content-disposition")||"",i=cd.indexOf('filename="'),j=i<0?-1:cd.indexOf('"',i+10);
        return r.blob().then((b)=>({b:b,name:j>i?cd.slice(i+10,j):""}),()=>({e:gone}));
      },()=>({e:gone})).then((o)=>{
        dlBusy=false;
        if(o.b){
          const u=URL.createObjectURL(o.b),t=document.createElement("a");
          // Clicked inside the Share group and marked keep: a click anywhere else, or on a plain item, would close the Menu and take the answer with it.
          t.className="keep";t.setAttribute("href",u);t.setAttribute("download",o.name);t.hidden=true;sp.appendChild(t);t.click();t.remove();
          setTimeout(()=>URL.revokeObjectURL(u),10000);
        }
        if(chMore.open&&!sp.hidden)say.textContent=o.b?a.textContent+" downloaded":o.e;
      });
    });
  }
  sb.addEventListener("click",()=>{const on=sp.hidden;sp.hidden=!on;sb.setAttribute("aria-expanded",String(on));if(on)placeNote();else shareClear();chMore.place();});
  chMore.onClose=()=>{jp.hidden=true;jb.setAttribute("aria-expanded","false");sp.hidden=true;sb.setAttribute("aria-expanded","false");shareClear();
    const sop=document.getElementById("so-pop"),sob=document.getElementById("mi-signoff");
    if(sop&&sob){sop.hidden=true;sob.setAttribute("aria-expanded","false");}};
  // The Clipboard API where the page may use it; else a text field the link is selected in and copied from.
  function copyText(text,done){
    const live=()=>chMore.open&&!sp.hidden;
    const field=()=>{
      if(!live())return;
      url.value=text;fb.hidden=false;chMore.place();
      let ok=false;
      try{url.focus();url.select();url.setSelectionRange(0,text.length);ok=!!document.execCommand("copy");}catch(e){}
      if(ok){fb.hidden=true;chMore.place();}
      done(ok);
    };
    if(typeof navigator!=="undefined"&&navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
      let p;try{p=navigator.clipboard.writeText(text);}catch(e){field();return;}
      if(p&&typeof p.then==="function")p.then(()=>{if(live())done(true);},field);else done(true);
    }else field();
  }
  sp.addEventListener("click",(e)=>{
    const b=e.target.closest&&e.target.closest("[data-share]");if(!b)return;
    say.textContent="";
    copyText(linkFor(),(ok)=>{
      say.textContent=ok?"Link copied":"";
      if(ok)b.focus();
    });
  });
  // A redrawn page takes an open panel (and the focus in it) away: focus goes back to the Menu.
  let inPanel=false,opener=null;
  document.addEventListener("focusin",(e)=>{
    inPanel=!!(e.target.closest&&e.target.closest(".au-bar,.graph-panel"));
    // The button that opened the panel the focus is in: the Menu.
    opener=chMore.btn;
  });
  const lost=()=>setTimeout(()=>{const a=document.activeElement;if(inPanel&&(!a||a===document.body)){inPanel=false;(opener||chMore.btn).focus();}},0);
  addEventListener("hashchange",lost);addEventListener("popstate",lost);
  document.getElementById("jump-list").addEventListener("click",()=>{chMore.close(false);});
  // Phone tuck (F1): under 700px the tucked mark is the rest state. Scroll up brings it out, scroll down tucks it again; focus, an open Menu and data-pill
  // (a recording, a save or the agent's work: the page scripts set it) keep it out in CSS. 700 and up it never tucks.
  // R5-9: it starts tucked on every load, and scrolling moves it only after the reader's first touch, wheel, key or press: the browser's
  // own scrolling (a hash, a restored position, an arrival jump) is not the reader scrolling up.
  {let ly=typeof scrollY==="number"?scrollY:0,wide=innerWidth>=700,armed=false;
    const out=()=>chMore.host.removeAttribute("data-tuck");
    const tuck=()=>{if(innerWidth<700&&!chMore.host.hasAttribute("data-pill"))chMore.host.setAttribute("data-tuck","");};
    const IN=["touchstart","wheel","keydown","pointerdown"];
    const arm=()=>{armed=true;for(const t of IN)removeEventListener(t,arm,true);};
    for(const t of IN)addEventListener(t,arm,{capture:true,passive:true});
    tuck();
    addEventListener("scroll",()=>{
      const y=scrollY,d=y-ly;ly=y;
      if(innerWidth>=700){out();return;}
      if(!armed){tuck();return;}
      if(d>0)tuck();else if(d<0)out();
    },{passive:true});
    addEventListener("resize",()=>{const w=innerWidth>=700;if(w)out();else if(wide)tuck();wide=w;});}
}
`;
