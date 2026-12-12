import { ASK_KINDS, coreSource } from "./ask-core.js";
import { escapeHtml } from "./render.js";
import { ELEMENTS_SCRIPT } from "./elements.js";
import { TEXT_TYPES } from "./edit.js";
import { CMD, DOC_HEADER, RAW_ID, META_DOC, META_DOC_KEY, META_DOC_TITLE, STORAGE_PREFIX, SAVED_ID } from "./brand.js";

/** Markup for the popup and live region, built from the ask kind registry. The comments count is added in the bar. */
export function askHtml(author = false): string {
  // One verb row on both pages: Simpler, More detail, Comment (one click files Simpler or More detail as a note). The page makes no AI calls.
  // More detail was author-only by accident (Pick 3, 8099513, filtered it with no reason given while giving the reader Simpler): one row for both (coordinator pick, lane r4-reading).
  // There is no Ask: a question is a comment, and its "I need an answer" box ticks itself on a "?"
  // (Blake, 2026-12-11, P26: Ask filed the same comment with the box pre-ticked). A reader's one-click asks need a server: a static shared page shows Comment only.
  const kinds = ASK_KINDS.filter((k) => k.pill);
  const order = [...kinds.filter((k) => k.id !== "comment"), ...kinds.filter((k) => k.id === "comment")];
  const pill = [
    ...order.map(
      (k) =>
        `<button type="button" data-slot="${escapeHtml(k.id)}"${!author && k.text === false ? ' data-srv="1"' : ""}${k.key ? ` aria-keyshortcuts="${escapeHtml(k.key)}"` : ""}>${escapeHtml(k.label)}</button>`,
    ),
  ].join("\n");
  return `<div class="pop" id="ask-pop" role="group" aria-label="Comment on this text" hidden>
<div class="slots" role="toolbar" aria-label="Actions" aria-orientation="horizontal">
${pill}
</div>
<p class="pop-hint" id="ask-hint" hidden>No server here: write a comment, then send it to the author from the list.</p>
<form class="more who" id="ask-who" hidden>
<label for="ask-name">Your name</label>
<input id="ask-name" type="text" maxlength="64" autocomplete="name">
<p class="who-h">Shown with your comments and replies. Remembered on this device.</p>
<button class="go" type="submit" disabled>Continue</button>
</form>
<form class="more" id="ask-more" hidden>
<p class="ask-quote" id="ask-quote" hidden></p>
<p class="ask-chip" id="ask-chip" hidden></p>
<p class="ask-as" id="ask-as" hidden></p>
<div id="ask-why"><label for="ask-text" id="ask-label">Your comment</label>
<textarea id="ask-text" rows="3" maxlength="2000"></textarea></div>
<button type="button" class="sg-link" id="ask-sg-link" aria-expanded="false" aria-controls="ask-sg" hidden>Suggest a change</button>
<div class="sg-ed" id="ask-sg" hidden>
<div id="sg-text-w"><label for="sg-text">Suggested text</label><textarea id="sg-text" rows="6" maxlength="8000"></textarea></div>
<div id="sg-grid-w" role="group" aria-labelledby="sg-grid-l" hidden><p class="sg-lab" id="sg-grid-l">Suggested table</p><div class="sg-scroll"><table class="sg-grid" id="sg-grid"></table></div></div>
</div>
<label class="ask-needs" id="ask-needs-l" hidden><input type="checkbox" id="ask-needs"><span>I need an answer</span></label>
<button class="go" type="submit" disabled>Comment</button>
</form>
<div class="msg" id="ask-msg" role="alert" hidden><p></p><button type="button" id="ask-retry">Check again</button></div>
</div>
<aside class="asks-panel" id="asks-panel" role="dialog" aria-label="Comments" tabindex="-1" hidden>
<div class="ap-head"><h2 id="asks-h" tabindex="-1">Comments</h2><button type="button" class="ap-ftog" id="asks-ftog" aria-expanded="false" aria-controls="asks-tools" hidden>Filter</button><button type="button" class="ap-close">Close</button></div>
<div class="ap-filter" id="asks-filter" role="group" aria-label="Show">
<button type="button" data-f="open" aria-pressed="true">Needs action</button><button type="button" data-f="fyi" aria-pressed="false">FYI</button><button type="button" data-f="resolved" aria-pressed="false">Resolved</button><button type="button" data-f="changed" aria-pressed="false" hidden>Text changed</button><button type="button" data-f="all" aria-pressed="false">All</button>
</div>
<div class="ap-tools" id="asks-tools" hidden>
<button type="button" class="ap-mine" id="asks-mine" aria-pressed="false">Mine</button>
<select id="asks-sec" aria-label="Section"><option value="">All sections</option></select>
<select id="asks-sort" aria-label="Sort by"><option value="doc">Document order</option><option value="new">Newest first</option></select>
</div>
<p class="ap-ro" id="asks-ro" hidden></p>
<p class="ap-note" id="asks-note" hidden></p>
<section class="ap-import" id="asks-import" aria-labelledby="imp-h" hidden>
<h3 id="imp-h">Import comments</h3>
<div class="imp-prev" id="imp-prev" hidden>
<p id="imp-sum" role="status"></p>
<ul id="imp-list"></ul>
<div class="imp-act"><button type="button" class="imp-apply">Apply</button><button type="button" class="imp-cancel">Cancel</button></div>
</div>
</section>
<section class="ap-import ap-held" id="asks-held" aria-label="From a recording" hidden></section>
<div class="ap-export" id="asks-export" hidden>
<p id="asks-export-say"></p>
<div class="ap-export-act"><button type="button" class="ap-copy">Copy</button><button type="button" class="ap-download">Download JSON</button></div>
<label class="vh" for="asks-export-text">Comments to send to the author</label>
<textarea id="asks-export-text" rows="5" readonly spellcheck="false"></textarea>
<p class="ap-export-how" id="asks-export-how"></p>
</div>
<ol id="asks-list"></ol>
<p class="ap-empty" id="asks-empty" hidden></p>
</aside>
<input type="file" id="imp-file" accept=".json,application/json" class="vh" tabindex="-1" aria-label="Comments file">
<p class="vh" id="live" role="status" aria-live="polite"></p>`;
}

export const ASK_CSS = `
/* Ask flow: a paper popover (the part menu's and the Menu's look), pencil cards */
.pop{position:fixed;z-index:20;left:var(--px,0);top:var(--py,0);width:max-content;max-width:calc(100vw - 16px);background:var(--paper);color:var(--ink);border:1px solid var(--hair);border-radius:var(--r);box-shadow:var(--shadow);font:700 var(--t2)/1.3 var(--sans);overflow-wrap:normal}
.pop button{font:inherit;letter-spacing:inherit;color:inherit;background:none;border:0;cursor:pointer;min-height:44px;min-width:44px;padding:0 14px}
/* The popover is paper, so the ring is ink (high contrast on it in both themes). A button with no fill of its own wears the ring inside; a control with a fill of its own wears it outside. */
.pop button:focus-visible{outline:3px solid var(--ink);outline-offset:-3px;box-shadow:none}
.pop .go:focus-visible,.pop input:focus-visible,.pop textarea:focus-visible{outline:3px solid var(--ink);outline-offset:2px;box-shadow:none}
.pop button:disabled{opacity:.55;cursor:default}
/* A label is never broken: on a narrow window whole buttons go to a second row. */
.slots{display:flex;flex-wrap:wrap}
.slots button{flex:1 0 auto;min-width:64px;white-space:nowrap}
.slots button+button{box-shadow:-1px 0 0 var(--hair)}
.slots button+button:focus-visible{box-shadow:none}
.slots button:not(:disabled):hover,.stubs button:not(:disabled):hover{background:var(--blue-tint);color:var(--ink)}
.more{display:block;padding:12px;width:min(340px,calc(100vw - 16px))}
.more[hidden]{display:none}
.more label{display:block;margin-bottom:6px}
.more input[type=text]{width:100%;min-height:44px;font:500 var(--t2)/1.4 var(--sans);padding:8px;background:var(--paper);color:var(--ink);border:1px solid var(--hair);border-radius:var(--r)}
/* The words being commented on, echoed at the top of the composer: short, muted, two lines at most. */
.pop .ask-quote{margin:0 0 8px;padding-left:8px;border-left:2px solid var(--hair);font:500 var(--t1)/1.4 var(--sans);letter-spacing:0;color:var(--graphite);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.pop .ask-quote[hidden]{display:none}
/* The first-time cue: a faint wash that comes up and fades once. Nothing under reduced motion. */
@keyframes cue-hl{0%,100%{background-color:transparent}30%{background-color:var(--blue-tint)}}
.cue-hl{animation:cue-hl 1800ms ease-in-out 1 both}
@media (prefers-reduced-motion:reduce){.cue-hl{animation:none}}
.who-h,.ask-as{margin:6px 0 0;font-weight:500;color:var(--graphite)}
.ask-as{margin:0 0 8px}
.pop .ask-as button{min-height:24px;min-width:0;padding:0 2px;text-decoration:underline;text-underline-offset:.2em}
.more textarea{width:100%;resize:vertical;font:500 var(--t2)/1.4 var(--sans);padding:8px;background:var(--paper);color:var(--ink);border:1px solid var(--hair);border-radius:var(--r)}
.more .go{display:block;margin:8px 0 0;background:var(--ink);color:var(--paper);border-radius:var(--r)}
.more .go:disabled{opacity:.55}
/* Suggest a change: a quiet text link under the comment box; it opens the record's own words (or its first table) to edit. */
.pop .sg-link{display:block;min-height:44px;padding:0;color:var(--graphite);font:600 var(--t2)/1.3 var(--sans);text-decoration:underline;text-underline-offset:.22em}
.pop .sg-link[hidden],.sg-ed[hidden],#sg-text-w[hidden],#sg-grid-w[hidden]{display:none}
.sg-ed{margin:0 0 4px}
.more .sg-lab{margin:0 0 6px;font-weight:700}
.more #sg-text{font:400 var(--t1)/1.5 ui-monospace,Menlo,monospace;min-height:7.5em}
.sg-scroll{max-width:100%;overflow:auto;max-height:min(40vh,320px)}
.sg-grid{border-collapse:collapse;width:max-content;min-width:100%}
.sg-grid td{padding:0;border:1px solid var(--hair)}
/* .more input[type=text] is more specific than .sg-cell, so the grid's cells are set on .pop .more. */
.pop .more .sg-cell{display:block;box-sizing:border-box;width:100%;min-width:96px;min-height:44px;margin:0;padding:6px 8px;font:500 var(--t2)/1.3 var(--sans);letter-spacing:0;background:var(--paper);color:var(--ink);border:0;border-radius:0}
.pop .more .sg-grid tr:first-child .sg-cell{font-weight:700}
.pop .more .sg-cell:focus-visible{outline-offset:-3px}
.msg{padding:10px 14px 4px}
.msg p{margin:0 0 4px;font-weight:500}
.msg button{padding:0;min-width:0;text-decoration:underline;text-underline-offset:.2em}
.slots[hidden],.msg[hidden]{display:none}
.pop-hint{margin:0;padding:8px 14px 10px;max-width:420px;font-weight:500;border-top:1px solid var(--hair)}
.pop-hint code{font:600 .95em ui-monospace,Menlo,monospace;white-space:nowrap}
.query[data-state="local"]{border-top-style:dashed}
/* A selection's row with no rail beside the text docks at the foot (pick 3): it never sits on the words. */
.pop[data-side="foot"]{left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;border-radius:0;border-width:1px 0 0;padding-bottom:env(safe-area-inset-bottom)}
.pop[data-side="foot"] .more{width:auto;max-width:640px;margin:0 auto}
@media (pointer:coarse){
.pop{left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;border-radius:0;padding-bottom:env(safe-area-inset-bottom)}
.slots button{flex:1 0 auto;min-height:48px}
.pop-hint{max-width:none}
.more{width:auto}
}
.rec-foot{display:flex;min-height:0}
/* The record's keyboard button: the part icon's look (.el-dot), out of sight and out of the pointer's way until it has keyboard focus. The pointer and touch use the page's one .el-dot, placed beside the record (elements.ts, elPlace). */
.ask-rec{position:absolute;top:4px;right:4px;z-index:2;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;min-height:0;min-width:0;padding:0;border:1px solid var(--hair);border-radius:50%;background:var(--paper);color:var(--ink);cursor:pointer;opacity:0;pointer-events:none}
.ask-rec::before{content:"";position:absolute;inset:-8px}
.ask-rec svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
.ask-rec:focus-visible{opacity:1;pointer-events:auto;outline:2px solid var(--brand-pink);outline-offset:2px}
mark[data-ask]{cursor:pointer}
.query{margin:10px 0 6px 24px;scroll-margin-top:40px;font-family:var(--sans)}
.query:focus-visible{outline:2px solid var(--brand-pink);outline-offset:4px}
.query header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font:500 var(--t1)/1.4 var(--sans)}
.query .key{margin-left:0}
.q-meta{display:inline-flex;flex-wrap:wrap;gap:0 8px;align-items:baseline;font:500 var(--t1)/1.4 var(--sans);text-transform:none;letter-spacing:0;color:var(--graphite)}
.q-meta .q-by{font-weight:700;color:var(--ink)}
.query header .q-meta{flex-basis:auto}
.q-tick{color:var(--ink);font-weight:700}
.query[data-state="discarded"]{display:flex;flex-wrap:wrap;align-items:center;gap:0 10px;margin-top:4px;color:var(--graphite)}
.query[data-state="discarded"] .q-gone{flex:1 1 160px;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:line-through}
.query[data-state="discarded"] .q-by{font-weight:700}
.q-more{display:inline-block;vertical-align:top}
.q-more>summary{display:inline-flex;align-items:center;min-height:44px;min-width:44px;padding:0 4px;color:var(--graphite);font:600 var(--t2)/1 var(--sans);cursor:pointer;list-style:none}
.q-more>summary::-webkit-details-marker{display:none}
.q-more>summary:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.q-more-in{display:flex;flex-wrap:wrap}
.query .qreply .q-meta{display:flex}
.query .reply-form input[type=text]{width:100%;box-sizing:border-box;min-height:44px;font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);padding:8px}
.query .reply-as{margin:0;color:var(--graphite)}
.query .qquote{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:44px;max-width:100%;margin:4px 0 0;padding:4px 0;background:none;border:0;text-align:left;font:italic 400 var(--t2)/1.4 var(--serif);color:var(--graphite);cursor:pointer}
.query[data-state="outdated"] .qquote{text-decoration:line-through}
.query[data-state="outdated"]{border-top-color:var(--red)}
.query p{margin:4px 0 0}
.query .qnote{color:var(--graphite)}
.query .qerr{color:var(--red)}
/* A suggested change on a card: words in the page's diff colours, plus underline and strike so colour is never the only cue. */
.query .sg-cap{font:600 var(--t2)/1.4 var(--sans);color:var(--graphite)}
/* The headline states the change in words (Replace "x" with "y"); the word diff sits under it. */
.query .sg-head{font:700 var(--t2)/1.4 var(--sans);color:var(--ink);overflow-wrap:anywhere}
/* Text changed, on a card's one line and on a list row: words in a tag, never colour alone. A quote that is gone is struck. */
.q-tg .q-chg{flex:none;white-space:nowrap}
.query .qquote s,.ai-quote s{text-decoration:line-through}
.sg-diff{margin:4px 0 0;font:400 var(--t2)/1.55 var(--serif);white-space:pre-wrap;overflow-wrap:anywhere}
.sg-diff ins,.sg-rows .sg-add td{color:var(--k-evidence);text-decoration:underline;text-underline-offset:.2em}
.sg-diff del,.sg-rows .sg-del td{color:var(--red);text-decoration:line-through}
.sg[data-long="1"]:not([data-open="1"]) .sg-diff{max-height:9em;overflow:hidden}
.sg:not([data-open="1"]) .sg-hid,.sg[data-open="1"] .sg-gap{display:none}
.sg-gap{color:var(--graphite)}
.sg-diff del+ins{margin-inline-start:.3em}
.sg-scroll-r{max-width:100%;overflow-x:auto;margin:4px 0 0}
.sg-scroll-r:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.sg-rows{border-collapse:collapse;width:100%;font:400 var(--t1)/1.4 ui-monospace,Menlo,monospace}
.sg-rows td{padding:3px 6px;border:1px solid var(--hair);vertical-align:top;overflow-wrap:anywhere}
.sg-rows td.sg-mk{width:1.6em;padding:3px 0;text-align:center;font-weight:700;text-decoration:none}
.sg-rows .sg-note td{color:var(--graphite);text-decoration:none;border-style:dashed}
.sg[data-fold="1"]:not([data-open="1"]) .sg-rows tr[data-x]{display:none}
.query .sg-more{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.query .cite{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--blue);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.query[data-state="approved"] .cite{color:var(--ink)}
.query .cite:disabled{color:var(--graphite);cursor:default}
.query .thread{margin:8px 0 0;border-left:2px solid var(--ink);padding-left:8px}
.query .qreply{margin:0 0 6px;white-space:pre-wrap}
.query .reply-form{margin:8px 0 0;display:grid;gap:6px;font:500 var(--t2)/1.4 var(--sans)}
.query .reply-form textarea{width:100%;box-sizing:border-box;font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);padding:8px}
.query .reply-form .go{justify-self:start;min-height:44px;padding:0 14px;font:700 var(--t2)/1 var(--sans);background:var(--ink);color:var(--paper);border:0;border-radius:var(--r);cursor:pointer}
.query .reply-form .go:disabled{opacity:.55;cursor:default}
.query[data-state="resolved"] .qquote,.query[data-state="resolved"] .qtext{color:var(--graphite)}
.rec.flash{background:var(--blue-tint);transition:background-color .6s}
.query .q-act{margin-top:2px}
.q-act .q-discard{color:var(--graphite);font-weight:600}
.q-act button,.query-note button,.query .cite,.query>.q-undo{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.q-act button:disabled{opacity:.55;cursor:default}
.query-note{margin:6px 0 0 24px;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
/* Comment cards (U4). A card is one line (name, first words) until it is opened; one is open at a time. From 1100px, on a text record, the cards sit in the margin at the height of what they are about and take no room in the record's row: the column is 0 tall and the cards hang from it. Elsewhere (a phone, a drawn record) they follow the record as the same one-line rows. More than three, or more than the record is tall, fold into one count line. */
.qcol{margin:var(--s2) 0 0;font:500 var(--t2)/1.5 var(--sans)}
.qcol>.query{margin:0 0 4px 24px;max-width:none;z-index:1}
.qcol>.q-count{display:block;width:calc(100% - 24px);margin:0 0 4px 24px;min-height:32px;padding:4px 0;background:none;border:0;border-top:1px dashed var(--graphite);color:var(--graphite);font:600 var(--t2)/1.4 var(--sans);text-align:left;cursor:pointer}
.qcol>.q-count[hidden]{display:none}
.qcol>.q-count:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.qcol[data-many="1"]:not([data-spread="1"])>.query{display:none}
.query[data-open="0"]{padding-top:2px}
.query[data-open="0"]>:not(header){display:none}
.query[data-open="1"] .q-line{display:none}
.q-res{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.query[data-state="resolved"][data-open="0"] .q-tg>:not(.q-tick,.q-res){display:none}
.query[data-state="resolved"][data-open="1"] .q-res{display:none}
.q-tg{display:flex;align-items:baseline;gap:0 8px;width:100%;min-height:32px;padding:4px 0;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.q-tg:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.q-tg .q-meta{flex:none;flex-wrap:nowrap;white-space:nowrap}
.q-line{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
@media (pointer:coarse){.q-tg,.qcol>.q-count{min-height:44px}}
/* The dot: an inline link whose word joiner (U+2060) ties it to the word before it, so it never wraps to a line of its own. The 9px dot is drawn by ::after inside a 27px transparent border, which is the tap area. */
a.qdot{display:inline;position:relative;padding-right:13px;white-space:nowrap;text-decoration:none}
a.qdot::before{content:"\\2060"}
a.qdot::after{content:"";position:absolute;left:-5px;top:50%;box-sizing:content-box;width:9px;height:9px;margin-top:-12px;border:9px solid transparent;border-radius:50%;background:var(--blue);background-clip:padding-box}
a.qdot[data-done="1"]::after{background-color:var(--graphite)}
a.qdot:focus-visible{outline:2px solid var(--brand-pink);outline-offset:3px}
@media (forced-colors:active){a.qdot::after{background-color:CanvasText;forced-color-adjust:none}}
mark.q-on{background:var(--blue-tint);text-decoration-thickness:3px;outline:2px solid var(--blue);outline-offset:1px}
.rec.q-rec-on{outline:2px solid var(--blue);outline-offset:3px}
.ev-chip.q-rec-on{color:var(--ink)}.ev-chip.q-rec-on>.ev-lbl{background:var(--blue-tint);text-decoration-color:var(--blue);text-decoration-thickness:2px}
@media (min-width:1100px){
.qcol>.query,.qcol>.q-count{width:min(calc(100% - 24px),var(--rail));margin-left:auto}
.qcol[data-abs="1"]{position:relative;height:0;margin:0;align-self:start}
.rec>.rbody>.qcol[data-abs="1"]{grid-column:3;grid-row:1}
.qcol[data-abs="1"]>.query,.qcol[data-abs="1"]>.q-count{position:absolute;right:0;left:auto;margin:0;width:min(100%,var(--rail))}
.qcol[data-abs="1"]>.query[data-open="1"]{z-index:3;background:var(--paper);box-shadow:0 0 0 6px var(--paper)}
/* A text record with cards in its margin: the mark frames the text column only. Round the whole record it ran through the cards (an open card's paper halo cut it) and stopped short of a thread taller than the record. */
.rec.q-rec-on:has(>.rbody:not([data-qside])>.qcol[data-abs="1"]){outline:0}
.rec.q-rec-on:has(>.rbody:not([data-qside])>.qcol[data-abs="1"])::after{content:"";position:absolute;top:-5px;bottom:-5px;left:-5px;width:calc(min(var(--measure),100%) + 10px);border:2px solid var(--blue);pointer-events:none}
/* A drawn record with comments: the drawing keeps the left column and takes the page's spare right margin too; the cards use the right column beside it (a chart keeps its own caption column and the cards hang under it). */
.rec[data-type]>.rbody[data-qside]{display:grid;grid-template-columns:minmax(0,1fr) var(--rail);column-gap:var(--gap);max-width:none;margin-right:calc(-1*max(0px,(100vw - var(--lead) - var(--comp))/2 - var(--pad) - 16px))}
.rec>.rbody[data-qside]>*{grid-column:1;min-width:0}
.rec>.rbody[data-qside]>.rail,.rec>.rbody[data-qside]>.qcol[data-abs="1"]{grid-column:2;grid-row:1;align-self:start}
.rec[data-type="chart"]>.rbody[data-qside]{grid-template-columns:minmax(0,1fr);margin-right:0}
.rec[data-type="chart"]>.rbody[data-qside]>.qcol[data-abs="1"]{grid-column:1;justify-self:end;width:var(--rail)}
}
@media print{.q-count{display:none!important}.qcol[data-abs="1"]{height:auto}.qcol>.query,.qcol>.q-count{position:static!important}.qcol>.query{margin-inline-start:0!important;width:auto!important;max-width:42em}.qcol[data-many="1"]>.query{display:block!important}.query[data-open="0"]>:not(header){display:block}.q-line{display:none}.rec[data-type="chart"] .chart>:is(figcaption,.ch-key){transform:none!important}}
.jump li{display:block}
/* The asks list: a panel of its own under the header, at the right; a sheet from the bottom on a phone. Never inside the header. */
.asks-btn{white-space:nowrap}
.asks-btn[aria-expanded="true"]{background:var(--brand);color:var(--paper)}
.asks-panel{position:fixed;z-index:15;top:var(--ap-top,65px);inset-inline-end:0;bottom:0;width:min(400px,100vw);display:flex;flex-direction:column;background:var(--paper);border-inline-start:1px solid var(--ink);box-shadow:var(--shadow);font:500 var(--t2)/1.4 var(--sans);overflow-wrap:anywhere}
.asks-panel:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ap-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px;padding-inline-start:16px;border-bottom:1px solid var(--hair)}
.ap-head h2{margin:0;min-width:0;font:700 var(--t2)/1.2 var(--sans)}
.ap-close{min-height:44px;min-width:44px;padding:0 10px;background:none;border:0;color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.ap-filter[hidden],.ap-tools[hidden]{display:none}
/* One quiet line of text tabs: the chosen one is ink with a brand underline, a count shows only when there is one. */
.ap-filter{flex:none;display:flex;gap:4px;padding:0 10px;border-bottom:1px solid var(--hair);overflow-x:auto;scrollbar-width:none}
.ap-filter button{flex:none;min-height:44px;padding:0 6px;background:none;border:0;border-bottom:2px solid transparent;color:var(--graphite);font:600 var(--t1)/1 var(--sans);white-space:nowrap;cursor:pointer}
.ap-filter button[aria-pressed="true"]{color:var(--ink);font-weight:700;border-bottom-color:var(--brand)}
.ap-filter .ap-n{margin-inline-start:.35em;font-variant-numeric:lining-nums tabular-nums}
.ap-empty{margin:0;padding:16px;color:var(--graphite)}
.ap-export{flex:none;display:grid;gap:8px;padding:10px 16px;border-bottom:1px solid var(--hair);background:var(--hair-soft)}
.ap-export p{margin:0}
.ap-export-act{display:flex;flex-wrap:wrap;gap:8px}
.ap-export-act button{min-height:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.ap-export-act .ap-download{background:transparent;color:var(--ink)}
.ap-export textarea{width:100%;box-sizing:border-box;resize:vertical;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t1)/1.4 ui-monospace,Menlo,monospace}
.ap-export-how{font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.ap-export-how code{font:600 1em ui-monospace,Menlo,monospace;color:var(--ink)}
.ap-note{flex:none;margin:0;padding:8px 16px;border-bottom:1px solid var(--hair);border-inline-start:3px solid var(--red);font:500 var(--t1)/1.4 var(--sans);color:var(--ink)}
#asks-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
#asks-list li{display:block;border-bottom:1px solid var(--hair)}
#asks-list .ai{display:grid;gap:4px;min-height:44px;padding:12px 16px 6px;color:var(--ink);text-decoration:none}
#asks-list a.ai:hover{background:var(--blue-tint)}
#asks-list a.ai:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
#asks-list .off{color:var(--graphite)}
.ai-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.ai-top .key{margin:0;flex:none}
.ai-top .ai-by{font-weight:700;color:var(--ink)}
.ai-top .status{margin-left:auto}
.ai-un{padding:0 6px;border:1px dashed var(--graphite);border-radius:var(--round)}
.ai-what{font-weight:700}
.ai-chip{display:inline-block;max-width:100%;padding:1px 8px;border:1px solid var(--ink);border-radius:var(--round);background:var(--hair-soft);font:600 var(--t1)/1.4 var(--sans)}
.ai-quote{font:italic 400 var(--t2)/1.4 var(--serif);color:var(--ink);background:var(--blue-tint);box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:0 3px;border-radius:2px}
.ai-quote::before{content:"\\201C"}.ai-quote::after{content:"\\201D"}
.off .key{border-color:var(--graphite);color:var(--graphite)}
.ai-reply{display:grid;gap:2px;margin-top:2px;padding-inline-start:8px;border-inline-start:2px solid var(--ink)}
.ai-reply .q-meta{display:flex}
.ap-import{flex:none;display:grid;gap:8px;padding:10px 16px;border-bottom:1px solid var(--hair);background:var(--hair-soft)}
.ap-import h3{margin:0;font:700 var(--t2)/1.2 var(--sans)}
.ap-import p{margin:0;font:500 var(--t1)/1.4 var(--sans)}
.imp-act{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.imp-act button{min-height:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.imp-act .imp-cancel{background:transparent;color:var(--ink)}
.imp-act button:disabled{opacity:.55;cursor:default}
.imp-drop{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.ap-import[data-drag="1"]{outline:2px dashed var(--blue);outline-offset:-4px}
.imp-prev{display:grid;gap:8px}
.q-from{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.q-from .ag-ts{width:auto;min-height:32px;padding:2px 0;color:var(--graphite)}
.ap-held{flex:0 0 auto;max-height:65%;overflow-y:auto;overscroll-behavior:contain}
.asks-panel:has(#asks-list:empty) .ap-held{flex:0 1 auto;max-height:none;min-height:0}
.held-g{display:grid;gap:6px}
.held-g ul{margin:0;padding:0;list-style:none;display:grid;gap:6px}
.held-i{display:grid;gap:4px;padding:8px;border:1px solid var(--hair);border-radius:var(--r);background:var(--paper);font:500 var(--t1)/1.4 var(--sans)}
.held-i .imp-on{color:var(--graphite)}
.held-i .held-t{margin:0;font:500 var(--t2)/1.4 var(--sans)}
.held-i .ag-ts{width:auto;justify-self:start}
#imp-list{margin:0;padding:0;list-style:none;max-height:min(30vh,260px);overflow-y:auto;display:grid;gap:6px}
#imp-list li{padding:6px 8px;border:1px solid var(--hair);border-radius:var(--r);background:var(--paper);font:500 var(--t1)/1.4 var(--sans);overflow-wrap:anywhere}
#imp-list .imp-by{font-weight:700}
#imp-list .imp-on{color:var(--graphite)}
#imp-list .imp-t{display:block;white-space:pre-wrap}
.imp-err{color:var(--red)}
/* Comments: a remark that needs no action says FYI in words, in graphite with a hollow dot. */
.status-fyi{color:var(--graphite)}
.status-fyi::before{background:transparent;border:1.5px solid currentColor;box-sizing:border-box}
.ai-fyi{flex:none;white-space:nowrap;overflow-wrap:normal;padding:0 6px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:600 var(--t1)/1.4 var(--sans)}
/* .more label (display:block) is more specific than .ask-needs, so the row is set on .more .ask-needs: box and words share one centre line. */
.more .ask-needs{display:flex;align-items:center;gap:10px;min-height:44px;margin:8px 0 0;cursor:pointer}
.more .ask-needs[hidden]{display:none}
.ask-needs input{flex:none;width:24px;height:24px;margin:0;accent-color:var(--ink)}
.pop .ask-needs input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.q-act .q-fyi{font-weight:600}
/* The top-bar count: always there, opens the panel. */
.cm-chip{white-space:nowrap;min-height:44px;min-width:44px;padding:0 14px}
.cm-chip[aria-expanded="true"]{background:var(--brand);color:var(--paper)}
.cm-chip[data-zero]{color:var(--graphite)}
.cm-w{margin-inline-start:.35em}
.sec-n{display:inline-block;flex:none;margin-inline-start:8px;min-width:1.6em;padding:0 6px;border-radius:var(--round);background:var(--brand);color:var(--paper);font:700 var(--t1)/1.5 var(--sans);text-align:center;font-variant-numeric:lining-nums tabular-nums}
.jump .sec-n{margin-inline-start:auto}
nav.outline a{grid-template-columns:1.6em minmax(0,1fr) auto}
nav.outline .sec-n{margin-inline-start:var(--s2);align-self:center}
/* The inbox: filters, a section and a sort, then threads read in place. */
.ap-tools{flex:none;display:flex;flex-wrap:wrap;gap:8px;padding:8px 16px;border-bottom:1px solid var(--hair)}
.ap-tools button,.ap-tools select{min-height:44px;padding:0 12px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 var(--t1)/1.2 var(--sans)}
.ap-tools button{cursor:pointer}
.ap-tools select{flex:1 1 9em;min-width:0;font-weight:600}
.ap-tools .ap-mine[aria-pressed="true"]{background:var(--brand);color:var(--paper)}
/* Mine, section and order fold behind one quiet Filter beside Close; it says how many are on. */
.ap-head .ap-ftog{margin-inline-start:auto;min-height:44px;padding:0 10px;background:none;border:0;color:var(--graphite);font:600 var(--t1)/1 var(--sans);cursor:pointer}
.ap-head .ap-ftog[aria-expanded="true"],.ap-head .ap-ftog[data-on]{color:var(--ink);font-weight:700}
.ap-head .ap-ftog[hidden]{display:none}
.ap-ro{flex:none;margin:0;padding:10px 16px;border-bottom:1px solid var(--hair);border-inline-start:3px solid var(--ink);background:var(--hair-soft)}
.ap-ro[hidden]{display:none}
#asks-list li[data-cur]{box-shadow:inset 3px 0 0 var(--brand)}
/* Calm list: a card is read at rest. Its reply box, Send, Resolve and FYI are on the one open card only. */
#asks-list .ai-open{display:grid;gap:8px}
#asks-list .ai-open[hidden],#asks-list .ai-who[hidden],.ap-import[hidden]{display:none}
#asks-list .ai-who{display:grid;gap:6px}
/* New since this browser last opened the card: one small brand dot before its number. */
.ai-new{flex:none;align-self:center;width:8px;height:8px;border-radius:50%;background:var(--brand)}
.ap-head h2:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.asks-panel[data-drag="1"]{outline:2px dashed var(--blue);outline-offset:-4px}
#asks-list .ai-where{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
#asks-list .ai-body{display:grid;gap:8px;padding:0 16px 12px}
#asks-list .ai-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
#asks-list .ai-thread{display:grid;gap:8px;margin:0;padding:0 0 0 10px;border-inline-start:2px solid var(--ink)}
#asks-list .ai-reply{display:grid;gap:2px;margin:0;padding:0;border:0}
#asks-list .ai-reply-t{white-space:pre-wrap;overflow-wrap:anywhere}
#asks-list .ai-rn{color:var(--graphite)}
#asks-list details.ai-more>summary{display:flex;align-items:center;min-height:44px;color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
#asks-list .ai-form{display:grid;gap:6px}
#asks-list .ai-form textarea{width:100%;box-sizing:border-box;min-height:64px;resize:vertical;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:500 var(--t2)/1.4 var(--sans)}
#asks-list .ai-form input[type=text]{width:100%;box-sizing:border-box;min-height:44px;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:inherit}
#asks-list .ai-form label{font:700 var(--t1)/1.4 var(--sans);color:var(--graphite)}
#asks-list .ai-send{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
#asks-list .ai-act{display:flex;flex-wrap:wrap;gap:4px 8px}
#asks-list .ai-act button,#asks-list .ai-send button{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
#asks-list .ai-send .go{background:var(--ink);color:var(--paper)}
#asks-list button:disabled{opacity:.55;cursor:default}
#asks-list .ai-err{margin:0;color:var(--red)}
#asks-list .ai-hold{padding:12px 16px;color:var(--graphite)}
#asks-list textarea:focus-visible,#asks-list input:focus-visible,#asks-list button:focus-visible,#asks-list summary:focus-visible,.ap-tools :focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
/* The bar is one row at 390: the lens takes the room it needs (never under a 44px target), and the count drops its word under 420px (it is still in the button's name). */
@media (min-width:360px) and (max-width:699px){
.bar .lens label{min-width:44px;padding:0 var(--s2)}
}
@media (max-width:699px){.cm-chip{padding:0 10px}}
/* Under 360px there is no room for it beside the lens and the Menu: the Menu's asks button carries the count there. */
@media (max-width:359px){.cm-chip{display:none}}
@media (max-width:419px){
.cm-chip:not(.cm-rd) .cm-w{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cm-chip{padding:0 8px}
}
@media (min-width:360px) and (max-width:419px){
.bar .l-f{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.bar .l-s{display:inline}
}
@media print{.cm-chip,.sec-n{display:none!important}}
@media (max-width:699px){
.asks-panel{top:auto;inset-inline:0;width:auto;max-height:70vh;border-inline-start:0;border-top:1px solid var(--ink);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom)}
}
@media print{.asks-panel,.asks-btn{display:none!important}}
`;

// Client code. Uses main, jump and friends from the base viewer script, which is why it is inlined there.
// String.raw keeps the regex backslashes. No backticks inside, and the only dollar-braces are the brand names.
const ASK_CLIENT = String.raw`
// The reader's name: given once, remembered under the brand's storage prefix, sent with every ask, comment and reply.
const NAME_KEY="${STORAGE_PREFIX}-name";
let nameNow="";
function me(){
  if(nameNow)return nameNow;
  try{nameNow=(localStorage.getItem(NAME_KEY)||"").trim().slice(0,64);}catch(e){}
  return nameNow;
}
function setMe(v){
  nameNow=String(v||"").trim().slice(0,64);
  try{if(nameNow)localStorage.setItem(NAME_KEY,nameNow);}catch(e){}
  return nameNow;
}
const KIND_LABEL={};ASK_KINDS.forEach(k=>{KIND_LABEL[k.id]=k.label;});
// Which doc this page is: the id its comments are filed under.
const DOC_ID=(document.querySelector('meta[name="${META_DOC}"]')||{}).content||"";
// Every reviews and ask call names the doc this page shows, so a server that has moved to another doc refuses it.
const DOC_HDR=DOC_ID?{"${DOC_HEADER}":encodeURIComponent(DOC_ID)}:{};
const JSON_HDR=Object.assign({"content-type":"application/json"},DOC_HDR);
// A note filed from the author page carries the author token, so docto listen can tell it from a reader's.
function postHdr(){const h=Object.assign({},JSON_HDR);if(typeof AU_TOKEN==="string"&&AU_TOKEN)h[AU_HDR]=AU_TOKEN;return h;}
// With no server (the built file opened from disk) a comment is kept on the page: in memory, and in this browser's
// storage so a reload keeps it. It leaves through the export in the asks panel.
const metaOf=(n)=>{const m=document.querySelector('meta[name="'+n+'"]');return m?m.getAttribute("content")||"":"";};
// The storage key for what this page keeps to itself: the doc id plus a hash of id and title, so two built files with
// the same file name do not share comments or drafts.
const DOC_KEY=metaOf("${META_DOC_KEY}")||DOC_ID||document.title;
const DOC_TITLE=metaOf("${META_DOC_TITLE}");
const LOCAL_KEY="${STORAGE_PREFIX}-local:"+DOC_KEY;
let localSeq=0;
function localLoad(){
  try{const v=JSON.parse(localStorage.getItem(LOCAL_KEY)||"[]");return Array.isArray(v)?v.map(cleanAsk).filter(a=>a&&a.local):[];}catch(e){return [];}
}
// A built page carries the comments saved beside the doc when it was built (read-only: replying needs the served doc).
function savedLoad(){
  try{
    const b=document.getElementById("${SAVED_ID}");if(!b)return [];
    const v=JSON.parse(b.textContent||"{}"),list=v&&Array.isArray(v.reviews)?v.reviews:[];
    return list.map(cleanAsk).filter(Boolean).map(a=>Object.assign(a,{saved:true}));
  }catch(e){return [];}
}
// A comment the reader wrote here, which the author imported and sent back inside the page, is on the page twice: the
// embedded thread and the local copy marked Not sent. Same reader, same date, same words means the same comment, so the
// local copy is dropped (the thread has the author's answer); one that is not in the saved set stays.
function reconcileLocal(saved,local){
  // The id this page gave the comment travels in the export and into the imported file (clientId) but a shared copy never carries it, so the match is: the
  // same reader, date and words, with the words cleaned as the import cleans them (unseen characters out) and the name
  // without an email address, as a shared copy carries them.
  const clean=(t)=>String(t).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,"").trim();
  const nm=(t)=>clean(t).replace(/\S+@\S+/g," ").replace(/\s+/g," ").trim();
  const key=(a)=>JSON.stringify([nm(a.reader),a.created,clean(a.text),a.kind,a.anchor.recordId]);
  const ids=new Set(saved.map(a=>a.clientId).filter(Boolean));
  const have=new Set(saved.map(key));
  return saved.concat(local.filter(a=>!ids.has(a.id)&&!have.has(key(a))));
}
function localSave(){
  try{
    const mine=asks.filter(a=>a.local);
    if(mine.length)localStorage.setItem(LOCAL_KEY,JSON.stringify(mine));else localStorage.removeItem(LOCAL_KEY);
  }catch(e){}
}
// A file name as a shell takes it: quoted when it holds anything but letters, digits, dot, dash and underscore.
function shq(n){return /^[A-Za-z0-9._-]+$/.test(n)||n==="<doc.md>"?n:"'"+n.replace(/'/g,"'\\''")+"'";}
// <doc file name without .md>-comments-<yyyy-mm-dd>.json, the date being the reader's own today.
function exportName(){
  const d=new Date(),p2=(n)=>String(n).padStart(2,"0");
  const stem=(DOC_ID.replace(/\.[^.]*$/,"").replace(/[^A-Za-z0-9._-]+/g,"-")||"doc");
  return stem+"-comments-"+d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate())+".json";
}
function exportText(){
  const mine=asks.filter(a=>a.local&&a.status!=="discarded");
  return JSON.stringify({format:"${CMD}-reviews",version:1,doc:DOC_ID,title:DOC_TITLE,exported:new Date().toISOString(),reviews:mine.map(a=>{
    const an={recordId:a.anchor.recordId,quote:a.anchor.quote,prefix:a.anchor.prefix,suffix:a.anchor.suffix,scope:a.anchor.scope,recordHash:a.anchor.recordHash};
    if(a.anchor.element)an.element=a.anchor.element;
    const o={kind:a.kind,reader:a.reader,created:a.created,text:a.text,anchor:an,clientId:a.id};
    if(a.fyi===true)o.fyi=true;
    if(a.suggestion)o.suggestion=a.suggestion;
    return o;
  })},null,2);
}
// Text typed and not yet sent, kept across a reload the page itself asks for (the author's "Reload page" after a
// stale edit) or the reader makes by accident: stashed in this tab's session storage under the doc id, put back once.
const DRAFT_KEY="${STORAGE_PREFIX}-draft:"+DOC_KEY;
let draftDone=false;
function stashDraft(extra){
  if(draftDone)return;
  const d=Object.assign({},extra||{});
  if(cur&&(popState==="more"||popState==="who")&&moreText.value.trim()){
    d.composer={text:moreText.value,mode:moreMode,needs:needsBox.checked,recordId:cur.recordId,recordHash:cur.recordHash,quote:cur.quote,prefix:cur.prefix,suffix:cur.suffix,element:cur.element||"",recordLabel:cur.recordLabel||""};
    if(sg)d.composer.sg=sgState();
    // Which of the record's tables the comment is on, so a table draft finds its grid again.
    const te=sgTableEl(cur),rec=te?recOf(te):null;
    if(te&&rec)d.composer.tblIdx=sgTblIdx(rec,te);
  }
  const replies=[];
  main.querySelectorAll(".reply-form").forEach(f=>{
    const ta=f.querySelector("textarea"),q=f.closest(".query");
    if(ta&&q&&ta.value.trim())replies.push({id:q.id.slice(2),text:ta.value});
  });
  asksDraft.forEach((v,id)=>{if(v.trim()&&!replies.some(r=>r.id===id))replies.push({id:id,text:v});});
  if(replies.length)d.replies=replies;
  if(!Object.keys(d).length)return;
  try{sessionStorage.setItem(DRAFT_KEY,JSON.stringify(d));draftDone=true;}catch(e){}
}
function restoreDraft(){
  let d=null;
  try{const v=sessionStorage.getItem(DRAFT_KEY);if(v){sessionStorage.removeItem(DRAFT_KEY);d=JSON.parse(v);}}catch(e){}
  if(!d||typeof d!=="object")return;
  let back=0;
  const c=d.composer;
  if(c&&typeof c.text==="string"&&typeof c.recordId==="string"){
    const rec=findRec(c.recordId);
    const at=rec?(c.element&&typeof elFind==="function"&&elFind(rec,c.element))||rec.querySelector(".ask-rec")||rec:null;
    if(at){
      const s=(v)=>typeof v==="string"?v:"";
      cur={recordId:c.recordId,recordHash:s(c.recordHash),quote:s(c.quote),prefix:s(c.prefix),suffix:s(c.suffix),scope:scopeOf(s(c.quote)),back:at,rect:()=>at.getBoundingClientRect()};
      if(c.element&&at.getAttribute("data-el")===c.element){cur.element=c.element;cur.elementLabel=elLabel(at);}
      if(!c.element&&!c.quote&&typeof c.recordLabel==="string"&&c.recordLabel&&c.recordLabel.length<40)cur.recordLabel=c.recordLabel;
      // Shown without the on-screen test: the record may be below the fold right after a reload.
      popState="more";pop.hidden=false;
      showMore("comment");
      moreText.value=c.text;moreForm.querySelector(".go").disabled=!c.text.trim();needsBox.checked=c.needs===true;
      // A suggestion comes back only against the same text it was written on.
      if(!cur.element&&typeof c.tblIdx==="number"&&c.tblIdx>=0){const t=[...rec.querySelectorAll(".md-table")].filter(x=>recOf(x)===rec)[c.tblIdx];if(t)cur.tbl=t;}
      if(c.sg&&s(c.recordHash)&&rec.dataset.hash===s(c.recordHash))sgRestore(c.sg);
      back++;
    }
  }
  (Array.isArray(d.replies)?d.replies:[]).forEach(r=>{
    // A draft belongs to a thread that is still open; a resolved or approved one has nothing waiting on a reply.
    if(!r||typeof r.id!=="string"||!asks.some(x=>x.id===r.id&&x.kind==="comment"&&x.status!=="resolved"&&x.status!=="approved"&&x.status!=="discarded"))return;
    const card=document.getElementById("q-"+r.id),btn=card?card.querySelector(".q-reply"):null;
    if(typeof r.text==="string"&&r.text.length<=2000)asksDraft.set(r.id,r.text);
    if(!btn||typeof r.text!=="string")return;
    openReply(r.id,btn);
    const f=card.querySelector(".reply-form"),ta=f.querySelector("textarea");
    ta.value=r.text;
    const go=f.querySelector(".go");go.disabled=!(r.text.trim()&&(me()||false));
    back++;
  });
  if(d.author&&typeof auRestore==="function")back+=auRestore(d.author)||0;
  if(back)say("What you had typed before the reload is back. Nothing was sent.");
}
// What the folder holds that is not shown: files that could not be read, reviews with no doc. Said to the author only.
let revNotes={unreadable:0,unassigned:0};
const isAuthor=()=>document.documentElement.hasAttribute("data-author");
// A suggested change as the page draws it, or null (only words are kept, never markup).
function cleanSug(g){
  if(!g||typeof g!=="object"||g.v!==1||(g.kind!=="text"&&g.kind!=="table")||typeof g.base!=="string"||typeof g.before!=="string"||typeof g.after!=="string")return null;
  const out={v:1,kind:g.kind,base:g.base,before:g.before,after:g.after};
  // The agent's answer to an ask (reviews suggest). Only the server's files say so: what this page sends never carries it.
  if(g.by==="agent")out.by="agent";
  return out;
}
// One suggestion object, a reader's or the agent's: on a comment, and on the author's Simpler and More detail asks (the agent's answer).
function sgKind(k){return k==="comment"||k==="simpler"||k==="more-detail";}
// A review the page can draw, or null. One bad entry must never take the others with it.
function cleanAsk(a){
  if(!a||typeof a!=="object"||typeof a.id!=="string"||typeof a.kind!=="string")return null;
  const an=a.anchor;
  if(!an||typeof an!=="object"||typeof an.recordId!=="string"||!an.recordId)return null;
  const s=(v)=>typeof v==="string"?v:"";
  const out=Object.assign({},a,{text:s(a.text),reader:s(a.reader),created:s(a.created),status:s(a.status)||"pending",
    anchor:Object.assign({},an,{quote:s(an.quote),prefix:s(an.prefix),suffix:s(an.suffix),recordHash:s(an.recordHash)})});
  if(typeof an.element!=="string")delete out.anchor.element;
  if(a.fyi===true&&a.kind==="comment")out.fyi=true;else delete out.fyi;
  // Placed from a reader's recording: the recording's id and the second it was said at, or nothing.
  const fr=a.from;
  if(fr&&typeof fr==="object"&&typeof fr.walkthrough==="string"&&/^wt-[A-Za-z0-9-]{1,80}$/.test(fr.walkthrough)&&Number.isInteger(fr.t)&&fr.t>=0)out.from={walkthrough:fr.walkthrough,t:fr.t};else delete out.from;
  delete out.held;
  const sgc=sgKind(a.kind)?cleanSug(a.suggestion):null;
  if(sgc)out.suggestion=sgc;else delete out.suggestion;
  out.replies=Array.isArray(a.replies)?a.replies.filter(r=>r&&typeof r==="object"&&typeof r.text==="string").map(r=>({ts:s(r.ts),by:s(r.by)||"author",text:r.text})):[];
  // An answer an older version of the page saved is not drawn: the page makes no AI calls now.
  delete out.reply;
  return out;
}
// First-time cue for a reader, no words: the first paragraph the pointer rests on gets a faint highlight, once per browser.
// Only with a mouse (not touch) and never under reduced motion.
(function(){
  if(isAuthor()||!matchMedia("(hover:hover) and (pointer:fine)").matches||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const K="${STORAGE_PREFIX}-cue";
  try{if(localStorage.getItem(K))return;}catch(e){return;}
  const m=document.querySelector("main");if(!m)return;
  m.addEventListener("pointerover",function once(e){
    if(e.pointerType&&e.pointerType!=="mouse")return;
    const t=e.target&&e.target.closest?e.target.closest(".rbody .body p"):null;
    if(!t||!m.contains(t))return;
    m.removeEventListener("pointerover",once);
    try{localStorage.setItem(K,"1");}catch(e2){}
    t.classList.add("cue-hl");
    t.addEventListener("animationend",()=>t.classList.remove("cue-hl"),{once:true});
  });
})();
let agReplies=[];
// Comments placed from a reader's recording, held for the author (Reader Record P5; filled by heldLoad, author page only).
let heldList=[];
let asks=[],serverUp=location.protocol==="http:"?null:false,busy=false,cur=null,popState="hidden",selTimer=0;
const pop=document.getElementById("ask-pop"),slotsEl=pop.querySelector(".slots"),moreForm=document.getElementById("ask-more");
const askChip=document.getElementById("ask-chip"),askAs=document.getElementById("ask-as");
const whoForm=document.getElementById("ask-who"),whoName=document.getElementById("ask-name");
// What to do once the reader has given a name: send what they were sending, or go back to the composer.
let whoThen=null;
const moreText=document.getElementById("ask-text"),msgEl=document.getElementById("ask-msg"),live=document.getElementById("live");
// The header gets one button. The list it opens is a panel of its own, outside the header.
const asksBtn=document.createElement("button");
asksBtn.type="button";asksBtn.className="btn asks-btn";asksBtn.id="asks-btn";asksBtn.hidden=true;
asksBtn.setAttribute("aria-expanded","false");asksBtn.setAttribute("aria-controls","asks-panel");
const asksPanel=document.getElementById("asks-panel"),asksList=document.getElementById("asks-list");
// In the Menu's first group (what comes back from readers), before the author's approved row.
{const g=document.getElementById("mg-feedback");
  if(g)g.insertBefore(asksBtn,document.getElementById("so"));
  else{const t=document.getElementById("theme");(t&&t.parentNode||document.querySelector(".tools")).insertBefore(asksBtn,t);}}
// The top bar's count: always there, opens the same panel as the Menu's asks button.
const cmChip=document.createElement("button");
cmChip.type="button";cmChip.className="btn cm-chip";cmChip.id="cm-chip";
cmChip.setAttribute("aria-expanded","false");cmChip.setAttribute("aria-controls","asks-panel");
cmChip.textContent="Comments";cmChip.setAttribute("aria-label","Comments, loading");
// In the bar's tools, after Review (the Menu is the floating launcher now, no longer beside it).
document.querySelector(".tools").appendChild(cmChip);
let asksOpener=asksBtn;
// What the panel shows: a bucket (needs action, FYI, resolved, all), mine only, one section, an order.
let asksFilter="open",asksMine=false,asksSec="",asksSort="doc",asksCurId="";
// Reply text typed and not yet sent, by thread: it outlives closing the panel and every redraw of the list.
const asksDraft=new Map();
// Cards (U4): the one open card, what the pointer and focus are on, what the page has marked for them, and the records whose folded cards are spread out.
let qOpenId=null,qHover=null,qFoc=null,qMarked=[],qRaf=0;
const qSpread=new Set();
const secOpen=new Map();
// "changed" is not a bucket of its own: a thread whose text changed under it (its quote is gone, or its suggestion was written on an earlier text) stays where it was and is also counted here. The tab shows only while there is one.
const BUCKET_NAME={open:"Needs action",fyi:"FYI",resolved:"Resolved",changed:"Text changed",all:"All"};
const narrow=()=>matchMedia("(max-width: 699px)").matches;
// A reader with ten comments or fewer gets a plain list: no tabs, Mine, section, sort or key hint (they come past ten).
// An author with nothing in the inbox gets the same: one line, no tabs, filters, key hint, Next or Import (the first comment brings them).
function asksPlain(){return asksList.children.length===0||(!isAuthor()&&asksList.children.length<=10);}
function asksPass(li){return asksPlain()||((!asksMine||li.dataset.mine==="1")&&(!asksSec||li.dataset.sec===asksSec));}
function asksApplyFilter(){
  const n={open:0,fyi:0,resolved:0,discarded:0,changed:0};
  let shown=0;
  const rows=[...asksList.children];
  const plain=asksPlain();
  // The last text-changed thread left this view (resolved, declined, the text came back): the tab goes, and the list falls back to what needs action.
  if(asksFilter==="changed"&&!rows.some(li=>li.dataset.changed==="1"&&asksPass(li)))asksFilter="open";
  const flt=plain?"all":asksFilter;
  const ftog=document.getElementById("asks-ftog"),on=(asksMine?1:0)+(asksSec?1:0)+(asksSort==="new"?1:0);
  document.getElementById("asks-filter").hidden=plain;
  document.getElementById("asks-tools").hidden=plain||(ftog.getAttribute("aria-expanded")!=="true");
  ftog.hidden=plain;
  ftog.textContent=on?"Filter ("+on+")":"Filter";
  ftog.toggleAttribute("data-on",on>0);
  rows.forEach(li=>{
    const pass=asksPass(li),b=li.dataset.bucket,chg=li.dataset.changed==="1";
    if(pass){n[b]++;if(chg)n.changed++;}
    li.hidden=!(pass&&(flt==="all"||(flt==="changed"?chg:flt===b)));
    if(!li.hidden)shown++;
  });
  n.all=n.open+n.fyi+n.resolved+n.discarded;
  document.getElementById("asks-filter").querySelectorAll("button").forEach(b=>{
    const f=b.dataset.f;
    b.textContent=BUCKET_NAME[f];
    if(n[f]){const c=el("span","ap-n",String(n[f]));b.append(c);}
    b.setAttribute("aria-label",BUCKET_NAME[f]+", "+n[f]);
    b.setAttribute("aria-pressed",String(f===asksFilter));
    if(f==="changed")b.hidden=!n.changed;
  });
  const mineBtn=document.getElementById("asks-mine");
  mineBtn.setAttribute("aria-pressed",String(asksMine));
  const empty=document.getElementById("asks-empty");
  // Held comments waiting above (from a reader's recording) are not "no comments": the empty line says nothing then.
  empty.hidden=shown>0||(!rows.length&&heldList.length>0);
  let t="";
  if(!shown){
    if(serverUp===null&&!rows.length)t="Loading comments.";
    else if(!rows.length)t=location.protocol==="http:"?(isAuthor()?"No comments yet.":"No comments yet. Select words in the page and choose Comment to start one."):"No comments on this copy yet. Select words in the page and choose Comment to write one.";
    else if(asksMine&&!me())t="Mine needs your name. It is asked for the first time you write a comment or a reply.";
    else if(asksMine||asksSec)t="Nothing here for "+(asksMine?"you":"this section")+(asksMine&&asksSec?" in this section":"")+". Turn off Mine or pick All sections.";
    else if(asksFilter==="open")t="Nothing open."+(n.fyi?" "+n.fyi+" FYI.":"")+(n.resolved?" "+n.resolved+" resolved.":"");
    else if(asksFilter==="fyi")t="No FYI comments.";
    else if(asksFilter==="resolved")t="Nothing resolved yet.";
    else t="Nothing here yet.";
  }
  empty.textContent=t;
}
function asksOrder(){
  const rows=[...asksList.children],num=(li,k)=>+li.dataset[k]||0;
  rows.sort(asksSort==="new"?(a,b)=>num(b,"ts")-num(a,"ts")||num(b,"n")-num(a,"n"):(a,b)=>num(a,"ord")-num(b,"ord")||num(a,"n")-num(b,"n"));
  rows.forEach(r=>asksList.append(r));
}
// The current row is the one open card: its reply box and actions show, every other card is read only.
function asksMarkCur(id){
  asksCurId=id;
  [...asksList.children].forEach(li=>{
    const on=li.dataset.id===id;
    if(on)li.setAttribute("data-cur","");else li.removeAttribute("data-cur");
    const g=li.querySelector(".ai"),o=li.querySelector(".ai-open");
    if(o)o.hidden=!on;
    if(g){
      if(on)g.setAttribute("aria-current","true");else g.removeAttribute("aria-current");
      if(o&&g.tagName==="A")g.setAttribute("aria-expanded",String(on));
    }
    if(on&&!asksPanel.hidden)asksSeen(id);
  });
}
// Unread: per doc, when this browser first looked (t) and the newest comment it has opened on each card (c).
// A card is new when its newest comment is later than both and was written by someone else.
const SEEN_KEY="${STORAGE_PREFIX}-seen:"+DOC_KEY;
let seenNow=null;
function seenGet(){
  if(seenNow)return seenNow;
  let v=null,fresh=false;
  try{v=JSON.parse(localStorage.getItem(SEEN_KEY)||"null");}catch(e){}
  if(!v||typeof v!=="object"||typeof v.t!=="number"||!v.c||typeof v.c!=="object"||Array.isArray(v.c)){v={t:Date.now(),c:{}};fresh=true;}
  seenNow=v;
  if(fresh)seenPut();
  return seenNow;
}
function seenPut(){try{localStorage.setItem(SEEN_KEY,JSON.stringify(seenNow));}catch(e){}}
// The newest comment in a thread: when it was written and by whom.
function asksNewest(a){
  let ts=Date.parse(a.created)||0,by=a.reader||"";
  (a.replies||[]).forEach(r=>{const t=Date.parse(r.ts)||0;if(t>=ts){ts=t;by=r.by||"";}});
  return {ts:ts,by:by};
}
function asksUnread(a){
  if(a.local||a.status==="discarded")return false;
  const n=asksNewest(a),s=seenGet(),m=me().toLowerCase();
  if(m&&String(n.by).trim().toLowerCase()===m)return false;
  return n.ts>Math.max(s.t,Object.prototype.hasOwnProperty.call(s.c,a.id)?+s.c[a.id]||0:0);
}
function asksSeen(id){
  const a=asks.find(x=>x.id===id);if(!a)return;
  const li=asksList.querySelector('li[data-id="'+CSS.escape(String(id))+'"]');
  if(li)li.querySelectorAll(".ai-new").forEach(x=>x.remove());
  const s=seenGet(),n=asksNewest(a).ts;
  if(n<=s.t||(Object.prototype.hasOwnProperty.call(s.c,id)&&+s.c[id]>=n))return;
  // Threads that are gone from the doc leave the record, so it never grows past the doc's own comments.
  const keep=Object.create(null);
  asks.forEach(x=>{if(Object.prototype.hasOwnProperty.call(s.c,x.id))keep[x.id]=s.c[x.id];});
  keep[id]=n;s.c=keep;seenPut();
}
// Section counts beside the names in the Jump list and the outline: what still needs action in each.
function secDecorate(){
  [document.getElementById("jump-list"),document.getElementById("outline-list")].forEach(list=>{
    if(!list)return;
    list.querySelectorAll("a").forEach(a=>{
      a.querySelectorAll(".sec-n").forEach(x=>x.remove());
      const k=secOpen.get((a.getAttribute("href")||"").slice(1));
      if(k){const c=el("span","sec-n",String(k));c.setAttribute("aria-label",k+" open");c.title=k+" open";a.append(c);}
    });
  });
}
function asksPlace(){
  const bar=document.querySelector(".bar");
  if(bar)asksPanel.style.setProperty("--ap-top",Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+"px");
}
function asksOpen(from){
  asksPlace();
  if(from)asksOpener=from;
  asksPanel.hidden=false;asksBtn.setAttribute("aria-expanded","true");cmChip.setAttribute("aria-expanded","true");
  // A reply begun before the panel was closed is still in its box.
  asksList.querySelectorAll("form.ai-form").forEach(f=>{const ta=f.querySelector("textarea"),d=asksDraft.get(f.dataset.askId);if(ta&&d&&!ta.value)ta.value=d;});
  // The card left open is being read again.
  {const li=asksCurId?asksList.querySelector('li[data-id="'+CSS.escape(String(asksCurId))+'"]'):null;if(li&&!li.hidden)asksSeen(asksCurId);}
  asksPanel.focus({preventScroll:true});
}
function asksClose(back){
  if(asksPanel.hidden)return;
  asksPanel.hidden=true;asksBtn.setAttribute("aria-expanded","false");cmChip.setAttribute("aria-expanded","false");
  // An import that has said its result (no Apply left to press) is done with: the block goes with the panel.
  if(impBox&&!impBox.hidden&&impBox.querySelector(".imp-apply").hidden)impReset();
  if(back){
    // The opener may be folded away at this width: the first of these that is on screen.
    const o=[asksOpener,cmChip,document.getElementById("more-btn")].find(x=>x&&x.getClientRects().length>0);
    if(o)o.focus({preventScroll:true});
  }
}
const reducedMotion=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse=matchMedia("(pointer: coarse)");

function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function recOf(node){const e=node&&node.nodeType===1?node:node&&node.parentElement;return e?e.closest("[data-record-id]"):null;}
function findRec(id){return main.querySelector('[data-record-id="'+CSS.escape(String(id))+'"]');}
function domainNodes(rec){
  const out=[];
  rec.querySelectorAll(":scope > .rbody > .body, :scope > .rbody > figure.diagram > figcaption").forEach(r=>{
    const w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT);let n;
    while((n=w.nextNode()))out.push(n);
  });
  return out;
}
function domainOf(rec){
  const nodes=domainNodes(rec);
  const d=buildDomain(nodes.map(n=>({text:n.nodeValue,block:n.parentElement.closest("p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6,pre,blockquote,div")})));
  return {nodes:nodes,text:d.text,starts:d.starts};
}
function say(t){live.textContent="";setTimeout(()=>{live.textContent=t;},30);}

/* Popup */
function slotLabel(id){
  const k=ASK_KINDS.find(x=>x.id===id);
  if(!k)return id;
  return k.termLabel&&cur&&cur.scope==="term"?k.termLabel:k.label;
}
// The full name of an action, for a screen reader: the visible word first, then what it acts on.
const SLOT_SAY={ask:"Ask a question about",comment:"Comment on",simpler:"Ask for simpler wording of","more-detail":"Ask for more detail on"};
function slotName(id){
  const what=cur&&cur.element?"this part":cur&&cur.scope!=="record"?"the selected text":"this record";
  return (SLOT_SAY[id]||slotLabel(id))+" "+what;
}
function slotButtons(){return [...slotsEl.querySelectorAll("button")].filter(b=>!b.disabled&&!b.hidden);}
// Ask (and a reader's Simpler) goes to someone who can answer: only a page with its server up offers it.
function hasServer(){return location.protocol==="http:"&&serverUp!==false;}
// One tab stop in the toolbar: the action that has (or last had) focus. The arrow keys move it.
function slotStop(b){slotsEl.querySelectorAll("button").forEach(x=>x.setAttribute("tabindex",x===b?"0":"-1"));}
function focusSlots(){
  const all=slotButtons();if(!all.length)return false;
  const at=all.find(b=>b.getAttribute("tabindex")==="0")||all[0];
  slotStop(at);at.focus({preventScroll:true});return true;
}
function renderSlots(){
  // With no server a comment still works: it stays on the page until it is sent.
  slotsEl.querySelectorAll("button").forEach(b=>{
    b.disabled=false;b.hidden=b.dataset.srv==="1"&&!hasServer();b.textContent=slotLabel(b.dataset.slot);b.setAttribute("aria-label",slotName(b.dataset.slot));
  });
  slotStop(slotButtons()[0]||null);
  pop.querySelectorAll(".go,textarea,.ask-as button,#ask-retry,.sg-link,input.sg-cell").forEach(b=>{b.disabled=false;});
  moreReady();
}
function showMsg(text,retry){
  msgEl.hidden=!text;
  msgEl.querySelector("p").textContent=text||"";
  document.getElementById("ask-retry").hidden=!retry;
}
// A comment typed and not sent is never lost by closing the composer (Escape, a click elsewhere, the comments list opened from the
// name step): it is kept for what it was written on and put back when the composer opens there again. This tab only, gone once sent
// or once the reader empties the field.
const CDRAFT_KEY="${STORAGE_PREFIX}-cdraft:"+DOC_KEY;
let cdMem=null;
function cdAll(){
  if(!cdMem){
    cdMem={};
    try{const v=JSON.parse(sessionStorage.getItem(CDRAFT_KEY)||"{}");if(v&&typeof v==="object"&&!Array.isArray(v))Object.keys(v).forEach(k=>{if(k.charAt(0)==="["&&typeof v[k]==="string")cdMem[k]=v[k];});}catch(e){}
  }
  return cdMem;
}
function cdKey(c){return JSON.stringify([c.recordId,c.element||"",c.quote||""]);}
function cdPut(c,text){
  const all=cdAll(),k=cdKey(c);
  delete all[k];
  if(text&&text.trim())all[k]=String(text).slice(0,2000);
  const ks=Object.keys(all);
  while(ks.length>20)delete all[ks.shift()];
  try{if(ks.length)sessionStorage.setItem(CDRAFT_KEY,JSON.stringify(all));else sessionStorage.removeItem(CDRAFT_KEY);}catch(e){}
}
function cdGet(c){const v=cdAll()[cdKey(c)];return typeof v==="string"?v:"";}
function hide(){
  clearTimeout(selTimer);
  if(cur&&(popState==="more"||popState==="who"))cdPut(cur,moreText.value);
  pop.hidden=true;popState="hidden";cur=null;
  popH=0;if(sheetH){sheetH=0;document.body.style.paddingBottom="";}
  moreForm.hidden=true;whoForm.hidden=true;whoThen=null;slotsEl.hidden=false;showMsg("");
  moreText.value="";moreMode="comment";sgReset();
  askChip.hidden=true;askChip.textContent="";
}
// Closed from the keyboard or by sending: focus goes back to the part of the drawing the composer was opened on.
function hideBack(){
  if(cur&&cur.menu){const b=cur.back;hide();if(b&&typeof b.focus==="function")b.focus({preventScroll:true});return;}
  let back=cur&&cur.back;
  // Opened on a selection with no opener to go back to: the record's own heading row, so focus is not dropped on the page.
  if(!(back&&main.contains(back))&&cur&&pop.contains(document.activeElement)){const r=findRec(cur.recordId);back=r?r.querySelector("summary"):null;}
  hide();
  if(back&&main.contains(back)&&typeof back.focus==="function")back.focus({preventScroll:true});
}
// The phone sheet is pinned to the foot of the window: when it opens or grows, the page scrolls so what it is about sits
// just above it (never under the bar). Only on a change of the sheet's height, so a reader's own scrolling is left alone.
// At the end of the page there is nothing to scroll into, so the page gets room at its foot while the sheet is open.
let sheetH=0,popH=0;
function sheetClear(r,minTop){
  const h=pop.getBoundingClientRect().height;
  if(!h||h===sheetH)return;
  sheetH=h;
  document.body.style.paddingBottom=h+"px";
  const over=r.bottom-(innerHeight-h-8),room=r.top-minTop,dy=Math.min(over,room);
  if(dy>0)scrollBy({top:dy,behavior:"instant"});
}
function position(){
  if(pop.hidden||!cur)return;
  const r=cur.rect(),m=8,bar=document.querySelector(".bar").getBoundingClientRect().bottom;
  if((r.bottom<bar||r.top>innerHeight)&&popState==="idle"){hide();return;}
  // The Menu's name step is about nothing on the page: the sheet docks at the foot and the page stays where it is.
  if(coarse.matches){sheetClear(cur.menu?{top:bar+m,bottom:bar+m}:r,bar+m);return;}
  // Never on top of what it is about. From a record's Ask button it opens below the button, clear of the record;
  // on a selection or a part of a drawing it opens above, and either flips when there is no room.
  const box=pop.getBoundingClientRect();
  // Pick 3: on a selection the row (and the composer it opens) never covers the text. It sits in the rail right of the record,
  // level with the selection's last line, when the rail has room; otherwise under the last line (the words above, which the
  // reader is selecting from, stay in view).
  if(cur.end){
    // The text column's edge: the record's body (the record box itself spans the comments rail too).
    const e0=cur.end(),rec=findRec(cur.recordId),body=rec?rec.querySelector(":scope > .rbody > .body")||rec:null;
    const right=Math.max(body?body.getBoundingClientRect().right:0,r.right),gap=16;
    // The rail is measured with the composer's width too, so the row and the composer it opens stay on one side.
    const need=Math.max(box.width,Math.min(340,innerWidth-16));
    if(innerWidth-right-gap-m>=need){
      const want=popState==="idle"?e0.top+e0.height/2-box.height/2:e0.top-12;
      if(sheetH){sheetH=0;document.body.style.paddingBottom="";}
      pop.dataset.side="rail";
      pop.style.setProperty("--px",(right+gap)+"px");pop.style.setProperty("--py",Math.max(bar+m,Math.min(want,innerHeight-box.height-m))+"px");
      popH=box.height;
      return;
    }
    // No rail: the row docks at the foot of the window, as on a phone, and the page moves the selection clear of it.
    pop.dataset.side="foot";
    sheetClear(r,bar+m);
    return;
  }
  // A click on a drawing's background: the popover's left edge sits just right of the pointer (placePop centres on the anchor, so the anchor is as wide as the popover), and it opens below, flipping above at the foot of the window.
  const a=cur.point?{left:r.left+6,right:r.left+6+box.width,top:r.top,bottom:r.bottom}:r;
  const at=placePop(a,box.width,box.height,innerWidth,innerHeight,bar+m,cur.scope==="record"&&!cur.element?"below":"above");
  // Too tall for either side (a suggestion grows it): the page scrolls what it is about up under the bar and the popover
  // opens below it. Only when its height changes, so a reader's own scrolling is left alone; the scroll calls back here.
  const covers=at.top<a.bottom&&at.top+box.height>a.top;
  if(covers&&box.height!==popH){popH=box.height;const dy=a.top-(bar+m);if(dy>0){scrollBy({top:dy,behavior:"instant"});return;}}
  popH=box.height;
  pop.dataset.side=at.side;
  pop.style.setProperty("--px",at.left+"px");pop.style.setProperty("--py",at.top+"px");
}
function showPop(){
  popState="idle";
  renderSlots();
  moreForm.hidden=true;whoForm.hidden=true;
  slotsEl.hidden=false;
  document.getElementById("ask-hint").hidden=serverUp!==false;
  // A page that was served and lost its server can look for it again; a file opened from disk has none to look for.
  showMsg(serverUp===false&&location.protocol==="http:"?"The server is not answering.":"",true);
  pop.hidden=false;
  position();
}
let moreMode="comment";
const needsBox=document.getElementById("ask-needs"),needsLab=document.getElementById("ask-needs-l");
let needsTouched=false;
needsBox.addEventListener("change",()=>{needsTouched=true;});
/* Suggest a change: the record's own words (or its first pipe table) edited in the composer, sent with the comment as its reason. */
const SG_TYPES=${JSON.stringify(TEXT_TYPES)};
const SG_MAX=8000,SG_FENCE=String.fromCharCode(96,96,96),SG_TILDE="~~~";
const sgLink=document.getElementById("ask-sg-link"),sgBox=document.getElementById("ask-sg"),sgText=document.getElementById("sg-text");
const sgTextW=document.getElementById("sg-text-w"),sgGridW=document.getElementById("sg-grid-w"),sgGrid=document.getElementById("sg-grid");
let sg=null,sgIsland=null,sgBusy=false;
// The record's body as written: the author page's own bodies block, else the one every page carries.
function sgRaw(id){
  let v;
  if(typeof AU_BODIES==="object"&&AU_BODIES&&typeof AU_BODIES[id]==="string")v=AU_BODIES[id];
  else{
    if(sgIsland===null){sgIsland={};try{sgIsland=JSON.parse(document.getElementById("${RAW_ID}")?.textContent||"{}")||{};}catch(e){}}
    v=sgIsland[id];
  }
  return typeof v==="string"?v.replace(/\r\n?/g,"\n").trim():"";
}
// What the server refuses in a suggestion's new text (code fences, a :: line, markup): such a record is not offered.
function sgBad(s){
  if(s.includes(SG_FENCE)||s.includes(SG_TILDE))return true;
  // A hidden character already in the text: the server refuses the before side, so the link is not offered.
  if(SG_UNSEEN.test(s))return true;
  for(const l of s.split("\n"))if(l.trimStart().startsWith("::"))return true;
  for(let i=s.indexOf("<");i>=0;i=s.indexOf("<",i+1)){const n=s[i+1];if(n!==undefined&&/[A-Za-z/!?]/.test(n))return true;}
  return false;
}
// The cells of one pipe line: split at | except \|, outer pipes dropped, each cell as written (trimmed).
function sgSplit(line){
  const s=line.trim(),out=[];
  let cur0="";
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(c==="\\"&&i+1<s.length){cur0+=c+s[i+1];i++;continue;}
    if(c==="|"){out.push(cur0);cur0="";continue;}
    cur0+=c;
  }
  out.push(cur0);
  const t=out.map(x=>x.trim());
  if(s[0]==="|")t.shift();
  if(t.length&&t[t.length-1]===""&&s.endsWith("|")&&!s.endsWith("\\|"))t.pop();
  return t;
}
function sgDelim(c){
  let a=0,b=c.length;
  if(c[a]===":")a++;
  if(b>a&&c[b-1]===":")b--;
  if(b<=a)return false;
  for(let i=a;i<b;i++)if(c[i]!=="-")return false;
  return true;
}
// The first pipe table in a body (lines, not inside a code block), or null when there is none or this page cannot edit it as a grid.
function sgTable(body,which){
  const ls=body.split("\n");
  let fence=false,seen=0;
  for(let i=0;i<ls.length;i++){
    const t=ls[i].trimStart();
    if(t.startsWith(SG_FENCE)||t.startsWith(SG_TILDE)){fence=!fence;continue;}
    if(fence||i+1>=ls.length||!ls[i].includes("|")||!ls[i+1].includes("|")||!ls[i+1].includes("-"))continue;
    const al=sgSplit(ls[i+1]);
    if(!al.length||!al.every(sgDelim))continue;
    const head=sgSplit(ls[i]);
    if(head.length!==al.length)continue;
    let j=i+2;
    while(j<ls.length&&ls[j].includes("|")&&ls[j].trim()!=="")j++;
    const run=ls.slice(i,j);
    // Tables before the wanted one are counted and skipped.
    if(seen++<(which||0)){i=j-1;continue;}
    // Indented lines, more cells than the header, or a table over the limits: edited as text instead.
    if(run.some(l=>l[0]===" "||l[0]==="\t"))return null;
    const rows=run.slice(2).map(sgSplit);
    if(head.length>12||rows.length>50||rows.some(r=>r.length>head.length)||head.concat(...rows).some(c=>c.length>500))return null;
    rows.forEach(r=>{while(r.length<head.length)r.push("");});
    const before=run.join("\n");
    if(sgBad(before))return null;
    return {before:before,head:head,align:al,rows:rows};
  }
  return null;
}
// What the composer offers for the selection: a table grid when the words are in the record's table, else the whole text. null: nothing to offer.
// The rendered table the comment is on: a cell or row comment, the "Whole table" click, or a selection that starts in one. Read from the page, not from the words.
function sgTableEl(c){
  const n=c.element?c.back:c.tbl||(c.recordLabel==="Whole table"?c.back:null);
  const e=n&&n.nodeType===1&&n.closest?n:null;
  return e?e.closest(".md-table"):null;
}
// Where a rendered table sits among its record's own tables (not a nested record's), or -1.
function sgTblIdx(rec,te){return [...rec.querySelectorAll(".md-table")].filter(x=>recOf(x)===rec).indexOf(te);}
// Letters and digits only, link targets dropped: the rendered header and the written one compare without the markdown.
function sgWords(s){return s.replace(/\]\([^)]*\)/g,"").replace(/[^\p{L}\p{N}]/gu,"").toLowerCase();}
// The rendered table is the written one: same header words, same number of body rows.
function sgSame(te,tb){
  const th=[...te.querySelectorAll("thead th")];
  if(th.length!==tb.head.length)return false;
  if(th.some((h,i)=>sgWords(h.textContent||"")!==sgWords(tb.head[i])))return false;
  return te.querySelectorAll("tbody tr").length===tb.rows.length;
}
function sgPlan(c){
  if(!c||!c.recordHash)return null;
  const rec=findRec(c.recordId);
  if(!rec||SG_TYPES.indexOf(rec.dataset.type)<0)return null;
  const raw=sgRaw(c.recordId);
  if(!raw||raw.length>SG_MAX)return null;
  const te=sgTableEl(c);
  // The record's n-th rendered table is the n-th pipe table in its body; the header words and the row count must agree or the grid is not offered.
  if(te){
    const idx=sgTblIdx(rec,te);
    const tb=idx<0?null:sgTable(raw,idx);
    if(tb&&sgSame(te,tb))return {kind:"table",raw:raw,tb:tb};
  }
  // Any other part of a drawing has no suggestion.
  if(c.element)return null;
  if(sgBad(raw))return null;
  return {kind:"text",raw:raw};
}
function sgEsc(c){
  let o="";
  for(let i=0;i<c.length;i++){
    const ch=c[i];
    if(ch==="\\"&&i+1<c.length){o+=ch+c[i+1];i++;continue;}
    o+=ch==="|"?"\\|":ch;
  }
  return o;
}
// The table's lines from a grid (header first). Rows with every cell empty are left out: that is how a row is removed.
function sgLines(grid,align){
  const row=(cells)=>"| "+cells.map(sgEsc).join(" | ")+" |";
  const out=[row(grid[0].map(x=>x.trim())),"| "+align.join(" | ")+" |"];
  for(let i=1;i<grid.length;i++){const r=grid[i].map(x=>x.trim());if(!r.every(x=>x===""))out.push(row(r));}
  return out;
}
function sgCells(){return [...sgGrid.rows].map(tr=>[...tr.querySelectorAll("input")].map(i=>i.value));}
function sgLabel(){
  [...sgGrid.rows].forEach((tr,ri)=>[...tr.querySelectorAll("input")].forEach((inp,c)=>{inp.setAttribute("aria-label",(ri?"Row "+ri:"Header")+", column "+(c+1));}));
}
function sgRowAdd(cells,at){
  const tr=sgGrid.insertRow(at);
  for(let c=0;c<sg.tb.head.length;c++){
    const inp=document.createElement("input");
    inp.type="text";inp.className="sg-cell";inp.maxLength=500;inp.value=cells[c]||"";inp.dataset.c=String(c);
    tr.insertCell(-1).append(inp);
  }
  sgLabel();
  return tr;
}
// The suggestion to send, or null: nothing offered, or nothing changed.
function sgBuild(){
  if(!sg||!cur)return null;
  if(sg.kind==="text"){
    const after=sgText.value.replace(/\r\n?/g,"\n").trim();
    if(!after||after===sg.raw)return null;
    return {v:1,kind:"text",base:cur.recordHash,before:sg.raw,after:after};
  }
  const after=sgLines(sgCells(),sg.tb.align).join("\n");
  if(after===sgLines([sg.tb.head].concat(sg.tb.rows),sg.tb.align).join("\n"))return null;
  return {v:1,kind:"table",base:cur.recordHash,before:sg.tb.before,after:after};
}
// What the server refuses in the new text (server.ts validateSuggestion), said before Send so one bad suggestion never blocks an import.
const SG_UNSEEN=/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;
function sgNewBad(t){
  if(t.includes(SG_FENCE)||t.includes(SG_TILDE))return "The suggestion cannot hold a code fence.";
  for(const l of t.split("\n")){let i=0;while(i<l.length&&/[\s>*+.)0-9-]/.test(l[i]))i++;if(l.startsWith("::",i))return "A line in the suggestion cannot start with ::.";}
  for(let i=t.indexOf("<");i>=0;i=t.indexOf("<",i+1)){const n=t[i+1];if(n!==undefined&&/[A-Za-z/!?]/.test(n))return "The suggestion cannot hold HTML: write < with a space after it.";}
  if(SG_UNSEEN.test(t))return "The suggestion holds a hidden character (pasted, likely). Retype that part.";
  return "";
}
let sgMsg=false;
// Send is on when there is a reason and, with a suggestion open, when it changes something the server will take.
function moreReady(){
  const q=sg?sgBuild():null,bad=q?sgNewBad(q.after):"";
  if(bad){showMsg(bad,false);sgMsg=true;}else if(sgMsg){showMsg("",false);sgMsg=false;}
  moreForm.querySelector(".go").disabled=!(moreText.value.trim()&&(!sg||(q!==null&&!bad)));
}
function sgReset(){
  sg=null;sgBox.hidden=true;sgText.value="";sgGrid.replaceChildren();sgTextW.hidden=false;sgGridW.hidden=true;
  sgLink.setAttribute("aria-expanded","false");sgLink.textContent="Suggest a change";
  document.getElementById("ask-label").textContent="Your comment";
  // Back to a plain comment: the reason box sits above the link again and the button says Comment.
  sgLink.before(document.getElementById("ask-why"));
  moreForm.querySelector(".go").textContent="Comment";
}
function sgSync(){sgLink.hidden=!sg&&!sgPlan(cur);}
function sgOpen(plan,seed){
  sg=plan;sgBox.hidden=false;
  if(plan.kind==="text"){
    sgTextW.hidden=false;sgGridW.hidden=true;
    sgText.value=seed&&typeof seed.text==="string"&&seed.text.length<=SG_MAX?seed.text:plan.raw;
  }else{
    sgTextW.hidden=true;sgGridW.hidden=false;sgGrid.replaceChildren();
    const n=plan.tb.head.length,g=seed&&Array.isArray(seed.grid)&&seed.grid.length>0&&seed.grid.length<=51&&seed.grid.every(r=>Array.isArray(r)&&r.length===n&&r.every(x=>typeof x==="string"&&x.length<=500))?seed.grid:[plan.tb.head].concat(plan.tb.rows);
    g.forEach(r=>sgRowAdd(r,-1));
  }
  sgLink.setAttribute("aria-expanded","true");sgLink.textContent="Remove the suggestion";
  document.getElementById("ask-label").textContent="Why you suggest it";
  // The edit comes first and the reason sits below it; the button says Suggest.
  sgBox.after(document.getElementById("ask-why"));
  moreForm.querySelector(".go").textContent="Suggest";
  // A suggestion waits on the author: it starts as needing action, until the writer chooses otherwise.
  if(!needsTouched)needsBox.checked=true;
  moreReady();position();
}
// A draft kept across a reload: only when it is the same kind of suggestion the page would offer now.
function sgRestore(d){
  const p=sgPlan(cur);
  if(!p||!d||typeof d!=="object"||p.kind!==d.kind)return;
  sgOpen(p,d);
}
sgLink.addEventListener("click",()=>{
  if(sg){sgReset();if(!needsTouched)needsBox.checked=moreText.value.includes("?");moreReady();position();return;}
  const p=sgPlan(cur);if(!p)return;
  sgOpen(p,null);
  (p.kind==="text"?sgText:sgGrid.querySelector("input")).focus();
});
sgText.addEventListener("input",moreReady);
sgGrid.addEventListener("input",moreReady);
// A cell grid: Enter adds a row below, Backspace in a row with nothing in it takes the row out, the arrows move between rows.
sgGrid.addEventListener("keydown",(e)=>{
  const inp=e.target.closest&&e.target.closest("input.sg-cell");
  if(!inp||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  const tr=inp.closest("tr"),ri=tr.rowIndex,c=Number(inp.dataset.c)||0,rows=sgGrid.rows;
  const go=(r)=>{const row=rows[r];if(!row)return;const t=row.querySelectorAll("input")[c];if(t)t.focus();};
  if(e.key==="Enter"){
    e.preventDefault();
    if(rows.length>50)return;
    sgRowAdd([],ri+1);go(ri+1);moreReady();position();
  }else if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    e.preventDefault();go(ri+(e.key==="ArrowDown"?1:-1));
  }else if(e.key==="Backspace"&&ri>0&&inp.value===""&&[...tr.querySelectorAll("input")].every(i=>i.value==="")){
    e.preventDefault();
    tr.remove();sgLabel();go(ri-1);moreReady();position();
  }
});
function sgState(){return sg?{kind:sg.kind,text:sgText.value,grid:sg.kind==="table"?sgCells():null}:null;}
function showMore(mode,keep){
  moreMode="comment";
  popState="more";
  if(!keep)sgReset();
  sgSync();
  // The selected words, echoed so the popover never leaves the reader wondering what the comment is on (text only, clamped to two lines by CSS).
  const qEl=document.getElementById("ask-quote");
  qEl.textContent=cur&&cur.quote?cur.quote.replace(/\s+/g," ").trim().slice(0,240):"";qEl.hidden=!qEl.textContent;
  // An element comment says what it is about: the chip is the anchor.
  // A whole-record comment on a drawing or image names it the same way ("Whole flow").
  askChip.hidden=!(cur&&(cur.element||cur.recordLabel));askChip.textContent=cur&&cur.element?cur.elementLabel||cur.element:cur&&cur.recordLabel?cur.recordLabel:"";
  slotsEl.hidden=true;showMsg("");document.getElementById("ask-hint").hidden=true;
  whoForm.hidden=true;
  askAs.replaceChildren();askAs.hidden=!me();
  if(me()){
    const ch=el("button","","Change");ch.type="button";ch.setAttribute("aria-label","Change your name");
    askAs.append("Posting as "+me()+" · ",ch);
  }
  // A comment says whether it needs a reply or action. Off is the default: a highlight with a remark is read, not chased.
  if(!keep){needsBox.checked=false;needsTouched=false;}
  needsLab.hidden=moreMode!=="comment";
  moreForm.hidden=false;renderSlots();
  // What was typed here before and never sent comes back (cdPut in hide).
  if(!keep&&cur&&!moreText.value){const d=cdGet(cur);if(d){moreText.value=d;if(d.includes("?"))needsBox.checked=true;moreReady();}}
  position();
  moreText.focus();
}
// The name step. then: what happens once a name is given. The composer keeps its text underneath.
function showWho(then){
  whoThen=then;popState="who";
  slotsEl.hidden=true;moreForm.hidden=true;showMsg("");document.getElementById("ask-hint").hidden=true;
  whoName.value=me();whoName.disabled=false;
  const go=whoForm.querySelector(".go");go.disabled=!whoName.value.trim();
  whoForm.hidden=false;
  position();
  whoName.focus();
}
// The Menu's Record row on a reader's page (walkthrough-client.ts): the same name step, over the Menu button, before anything records.
// then runs from the Continue press, so the screen picker it opens has the click it needs.
function askWho(from,then){
  hide();
  const at=()=>from&&from.isConnected?from.getBoundingClientRect():{left:innerWidth-8,right:innerWidth-8,top:innerHeight-8,bottom:innerHeight-8,width:0,height:0};
  cur={recordId:"",recordHash:"",quote:"",prefix:"",suffix:"",scope:"name",menu:true,back:from,rect:at};
  pop.hidden=false;
  showWho(()=>{hide();then();});
}
function inDomain(rec,node){
  if(node.nodeType===3)return domainNodes(rec).includes(node);
  const c=node.closest(".body,figcaption");
  return !!c&&recOf(c)===rec;
}
function evaluate(){
  if(popState==="more"||popState==="who"||popState==="saving"||pop.contains(document.activeElement))return;
  const sel=getSelection();
  if(!sel||sel.rangeCount===0||sel.isCollapsed){if(cur&&cur.scope!=="record")hide();return;}
  const range=sel.getRangeAt(0);
  const rec=main.contains(range.startContainer)?recOf(range.startContainer):null;
  if(!rec||!inDomain(rec,range.startContainer)){if(cur&&cur.scope!=="record")hide();return;}
  const d=domainOf(rec);
  let s=-1,e=-1;
  d.nodes.forEach((n,i)=>{
    if(!range.intersectsNode(n))return;
    const a=n===range.startContainer?range.startOffset:0;
    const b=n===range.endContainer?range.endOffset:n.nodeValue.length;
    if(a>=b)return;
    if(s<0)s=d.starts[i]+a;
    e=d.starts[i]+b;
  });
  if(s<0){hide();return;}
  const c=clampOffsets(s,e,d.text.length);
  const a=captureAnchor(d.text,c.s,c.e);
  if(!a.quote){hide();return;}
  const keep=range.cloneRange();
  // end: the selection's last line, where the row sits (pick 3).
  cur={recordId:rec.dataset.recordId,recordHash:rec.dataset.hash||"",quote:a.quote,prefix:a.prefix,suffix:a.suffix,scope:scopeOf(a.quote),rect:()=>keep.getBoundingClientRect(),end:()=>{const rs=keep.getClientRects();return rs.length?rs[rs.length-1]:keep.getBoundingClientRect();}};
  // A selection that starts inside a rendered table: the suggestion is that table's grid.
  const st=range.startContainer,se=st.nodeType===1?st:st.parentElement,tbl=se&&se.closest?se.closest(".md-table"):null;
  if(tbl)cur.tbl=tbl;
  showPop();
}
function openRecordAsk(rec,anchorEl){
  cur={recordId:rec.dataset.recordId,recordHash:rec.dataset.hash||"",quote:"",prefix:"",suffix:"",scope:"record",back:anchorEl,rect:()=>anchorEl.getBoundingClientRect()};
  showPop();
  // Opened by a button or a key, so focus goes with it: the toolbar is at the end of the page and Tab would never reach it.
  focusSlots();
}
async function save(slot,text){
  if(busy||!cur)return;
  // Nothing is sent without a name: asked once, then remembered.
  if(!me()){const back=popState;showWho(()=>{popState=back;save(slot,text);});return;}
  if(serverUp===false){saveLocal(slot,text);return;}
  busy=true;
  const c=cur,before=popState;
  popState="saving";
  pop.querySelectorAll("button,textarea,input.sg-cell").forEach(b=>{b.disabled=true;});
  const picked=slotsEl.querySelector('[data-slot="'+CSS.escape(String(slot))+'"]');
  const req=buildRequest({slot:slot,recordId:c.recordId,recordHash:c.recordHash,quote:c.quote,prefix:c.prefix,suffix:c.suffix,text:text,reader:me(),element:c.element||"",fyi:slot==="comment"&&!needsBox.checked});
  const sgq=slot==="comment"?sgBuild():null;
  if(sgq)req.suggestion=sgq;
  if(picked)picked.textContent="Saving";
  try{
    const r=await fetch("/reviews",{method:"POST",headers:postHdr(),body:JSON.stringify(req)});
    const data=await r.json().catch(()=>({}));
    if(!r.ok){const er=new Error(data.error||("Server said "+r.status));er.server=true;throw er;}
    serverUp=true;
    asks.push(data);
    cdPut(c,"");
    hideBack();
    const sel=getSelection();if(sel)sel.removeAllRanges();
    applyAsks();
    const card=document.getElementById("q-"+data.id);
    if(card)card.focus();
    say("Saved: "+(KIND_LABEL[data.kind]||data.kind));
    // The author's own note: if nobody is listening for it, say so once.
    if(isAuthor()&&typeof agPresence==="function")agPresence().then(t=>{if(t)agTell("Saved. Nobody is listening.");});
  }catch(err){
    popState=before==="more"?"more":"idle";
    whoForm.hidden=true;
    if(popState==="more")moreForm.hidden=false;else slotsEl.hidden=false;
    renderSlots();
    if(!err.server){
      // The server went away. A comment is kept on the page instead of being lost.
      serverUp=false;
      if(req.kind==="comment"){busy=false;saveLocal(slot,text);return;}
      renderSlots();
      showMsg("Not saved: the server is not answering. Your words are still here.",true);
    }
    else showMsg("Not saved: "+err.message,false);
  }finally{busy=false;}
}
// No server: the comment stays on the page until the reader sends it to the author (see the export in the asks panel).
function saveLocal(slot,text){
  const c=cur;if(!c)return;
  const req=buildRequest({slot:slot,recordId:c.recordId,recordHash:c.recordHash,quote:c.quote,prefix:c.prefix,suffix:c.suffix,text:text,reader:me(),element:c.element||"",fyi:slot==="comment"&&!needsBox.checked});
  if(req.kind!=="comment"){showPop();return;}
  const sgq=slot==="comment"?sgBuild():null;
  if(sgq)req.suggestion=sgq;
  const a=cleanAsk(Object.assign({id:"local-"+Date.now().toString(36)+"-"+(localSeq++)+"-"+Math.random().toString(36).slice(2,8),local:true,doc:DOC_ID,created:new Date().toISOString(),status:"pending"},req));
  asks.push(a);localSave();
  // Kept on the page now: it is no longer a draft.
  cdPut(c,"");moreText.value="";
  hideBack();
  const sel=getSelection();if(sel)sel.removeAllRanges();
  applyAsks();
  const card=document.getElementById("q-"+a.id);
  if(card)card.focus();
  say("Kept on this page. Send it to the author from the list.");
}
async function patch(id,body){
  const hd=Object.assign({},JSON_HDR);
  if(typeof AU_TOKEN==="string"&&AU_TOKEN)hd[AU_HDR]=AU_TOKEN;
  const r=await fetch("/reviews/"+encodeURIComponent(id),{method:"PATCH",headers:hd,body:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||("Server said "+r.status));
  return data;
}
async function probe(){
  if(location.protocol!=="http:"){serverUp=false;asks=reconcileLocal(savedLoad(),localLoad());applyAsks();restoreDraft();if(typeof navAsks==="function")navAsks();return;}
  try{
    const r=await fetch("/reviews",{headers:DOC_HDR});
    if(!r.ok)throw new Error("status "+r.status);
    const data=await r.json();
    const list=Array.isArray(data.reviews)?data.reviews:[];
    const all=list.map(cleanAsk).filter(Boolean);
    // A reply typed in the agent thread is a note of its own kind: it lives in that thread, not as a card on the page.
    agReplies=all.filter(a=>a.kind==="reply");
    asks=all.filter(a=>a.kind!=="reply").concat(localLoad());
    const n=(v)=>typeof v==="number"&&v>0?v:0;
    revNotes={unreadable:n(data.unreadable)+(list.length-all.length),unassigned:n(data.unassigned)};
    serverUp=true;
  }catch(e){serverUp=false;if(!asks.length)asks=localLoad();}
  // Drawing is not the server's business: a failure here is not "the server is down".
  applyAsks();
  if(typeof agRedraw==="function")agRedraw();
  restoreDraft();
  // An address that points at a comment waited for the comments to be on the page.
  if(typeof navAsks==="function")navAsks();
  if(serverUp===true)syncLocal();
  if(serverUp===true&&impAuthorOn())heldLoad();
}
// The server is back: comments that were kept on the page while it was away are sent now, one at a time. Each goes
// with the id it had here, so one that did arrive before (the answer was lost, not the comment) is not saved twice.
let syncing=false;
async function syncLocal(){
  if(syncing)return;
  const mine=asks.filter(a=>a.local&&a.status!=="discarded");
  if(!mine.length)return;
  syncing=true;
  let sent=0;
  try{
    for(const a of mine){
      const an=Object.assign({},a.anchor);
      const r=await fetch("/reviews",{method:"POST",headers:JSON_HDR,body:JSON.stringify(Object.assign({kind:a.kind,reader:a.reader,text:a.text,anchor:an,clientId:a.id},a.fyi===true?{fyi:true}:{},a.suggestion?{suggestion:a.suggestion}:{}))});
      // Refused (the record is gone, say): it stays on the page, still exportable. Others are still tried.
      if(!r.ok)continue;
      const data=cleanAsk(await r.json().catch(()=>null));
      if(!data)continue;
      const i=asks.indexOf(a);
      if(i>=0)asks[i]=data;
      sent++;localSave();
    }
  }catch(e){}
  syncing=false;
  if(sent){applyAsks();say(sent+(sent===1?" comment kept on this page was sent":" comments kept on this page were sent"));}
}

/* Marks, cards, jump list */
function wrapRange(d,start,end,id){
  const marks=[];
  d.nodes.forEach((n,i)=>{
    const ns=d.starts[i],a=Math.max(start,ns),b=Math.min(end,ns+n.nodeValue.length);
    if(a>=b||!n.nodeValue.slice(a-ns,b-ns).trim())return;
    let t=n;
    if(a>ns)t=n.splitText(a-ns);
    if(b-a<t.nodeValue.length)t.splitText(b-a);
    const m=document.createElement("mark");
    m.dataset.ask=id;
    t.parentNode.insertBefore(m,t);m.appendChild(t);marks.push(m);
  });
  return marks;
}
// "outdated" is the state of a thread whose text changed under it; it reads "Text changed" everywhere it is said.
const STATE_LABEL={local:"Not sent",open:"Open",fyi:"FYI",resolved:"Resolved",outdated:"Text changed",discarded:"Deleted"};
function flashRecord(id,btn){
  // A record the depth or the lens hides is brought on screen first, so a hop link never does nothing.
  const rec=typeof revealRecord==="function"?revealRecord(id):findRec(id);
  // No lens has it: the link goes nowhere, and says so on the page. Nothing scrolls.
  if(!rec){
    if(btn){btn.disabled=true;btn.title="Not in this doc";}
    if(typeof navTell==="function")navTell("That record is not in this doc");else say("That record is not in this doc");
    return;
  }
  let p=rec.parentElement?rec.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  rec.open=true;
  rec.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  // Focus follows the jump, so the next Tab starts from the record and a screen reader says where it landed.
  // .jf: focus put there by the jump, not by Tab. A quiet record's summary stays folded away (no title, no 46px shift
  // under the next click); it unfolds as usual once the reader tabs to it themselves.
  const sm=[...rec.children].find(c=>c.tagName==="SUMMARY");
  if(sm){sm.classList.add("jf");sm.addEventListener("blur",()=>sm.classList.remove("jf"),{once:true});sm.focus({preventScroll:true});}
  rec.classList.remove("flash");void rec.offsetWidth;rec.classList.add("flash");
  setTimeout(()=>rec.classList.remove("flash"),1800);
  // Every jump is in the address and the history: Back returns to where the reader was.
  if(typeof navTarget==="function")navTarget("r",id);
}
async function setStatus(id,status,btn){
  btn.disabled=true;
  try{
    const data=await patch(id,{status:status,by:me()});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say(status==="resolved"?"Resolved":"Reopened");
  }catch(err){btn.disabled=false;btn.after(" Not saved: "+err.message);}
}
function openReply(id,btn,quiet){
  const q=btn.closest(".query");
  if(qOpenId!==id&&q.dataset.open!==undefined)qSetOpen(id);
  if(q.querySelector(".reply-form")){if(!quiet)q.querySelector(".reply-form textarea").focus();return;}
  const f=el("form","reply-form");
  const lab=el("label","","Reply");const ta=el("textarea");ta.rows=3;ta.maxLength=2000;ta.id="rt-"+id;lab.htmlFor=ta.id;
  const go=el("button","go","Send");go.type="submit";go.disabled=true;
  // A reader with no name yet gives it here, once; after that the form says who is replying.
  let nm=null,nmLab=null;
  if(me())f.append(el("p","reply-as","Replying as "+me()));
  else{nmLab=el("label","","Your name");nm=el("input");nm.type="text";nm.maxLength=64;nm.id="rn-"+id;nmLab.htmlFor=nm.id;}
  const ready=()=>{go.disabled=!ta.value.trim()||!(me()||(nm&&nm.value.trim()));};
  ta.addEventListener("input",ready);if(nm)nm.addEventListener("input",ready);
  f.addEventListener("submit",async(e)=>{
    e.preventDefault();const t=ta.value.trim();if(!t)return;
    if(!me()){if(!nm||!nm.value.trim())return;setMe(nm.value);}
    go.disabled=true;ta.disabled=true;
    try{
      const data=await patch(id,{reply:t,by:me()});
      const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
      asksDraft.delete(id);applyAsks();say("Reply saved");
      const c=document.getElementById("q-"+id);if(c)c.focus();
    }catch(err){
      ta.disabled=false;go.disabled=false;
      f.querySelector(".qerr")?.remove();f.append(el("p","qerr","Not sent: "+err.message));
    }
  });
  if(nm)f.append(nmLab,nm);
  f.append(lab,ta,go);
  q.insertBefore(f,q.querySelector(".q-act"));
  // quiet: the agent panel is putting a form back after a redraw, and focus is restored by its own rules.
  if(!quiet)ta.focus();
}
// Who and when, for a card or a reply: the name, then "Dec 6, 14:02 · 2 h ago".
function metaLine(by,iso){
  const m=el("span","q-meta");
  m.append(el("span","q-by",by||"No name"));
  const w=fmtWhen(iso||"",Date.now());
  if(w){const t=el("time","q-when",w.abs+" · "+w.rel);t.setAttribute("datetime",iso);m.append(t);}
  return m;
}
// "Resolved by Sam, 11 Dec" from the thread's stamp; "Resolved 11 Dec" when no name was kept; "Resolved" on an older file.
function resolvedLine(a){
  const who=String(a.resolved_by||"").trim();
  const t=a.resolved_on?new Date(a.resolved_on):null;
  let day="";
  if(t&&!isNaN(t.getTime())){const o={day:"numeric",month:"short"};if(t.getFullYear()!==new Date().getFullYear())o.year="numeric";day=t.toLocaleDateString("en-GB",o);}
  if(who)return "Resolved by "+who+(day?", "+day:"");
  return "Resolved"+(day?" "+day:"");
}
function cardState(a,outdated){return a.local?"local":a.status==="discarded"?"discarded":outdated?"outdated":a.status==="resolved"||a.status==="approved"?"resolved":a.fyi===true?"fyi":"open";}
// Still waiting on someone: not resolved, not approved into the doc, not discarded.
function isOpen(a){return a.status!=="resolved"&&a.status!=="approved"&&a.status!=="discarded"&&a.fyi!==true;}
// Which list a thread is in: done, a remark that needs no action, set aside, or still waiting on someone.
function bucketOf(a){return a.status==="discarded"?"discarded":a.status==="resolved"||a.status==="approved"?"resolved":a.fyi===true?"fyi":"open";}
// Who may close a thread: the author, and the person who wrote the comment (not someone who only replied).
// Only the person who wrote a comment can delete it; the author never deletes someone else's (Blake, 2026-12-09).
function isWriter(a){const m=me().toLowerCase();return !!m&&String(a.reader||"").trim().toLowerCase()===m;}
function canManage(a){const m=me().toLowerCase();return isAuthor()||(!!m&&String(a.reader||"").trim().toLowerCase()===m);}
// The author can flip it either way; the writer can only take their own FYI back to needing action (the server holds the same line).
function canFlip(a){return a.kind==="comment"&&!a.local&&!a.saved&&serverUp===true&&a.status!=="resolved"&&a.status!=="approved"&&(isAuthor()||(a.fyi===true&&!!me()&&String(a.reader||"").trim().toLowerCase()===me().toLowerCase()));}
// Resolve (or Reopen) and the FYI flip, on a card and on a panel row. An FYI has nothing to resolve until it is done.
// Only the author and the comment's writer see them. On a card the FYI flip goes in the more list (under a quiet More).
function flipBtns(act,a,done,rc,fc,more,noFlip){
  if(!canManage(a))return;
  const mk=(to,c,t)=>{const b=el("button",c,t);b.type="button";b.dataset.askId=a.id;to.append(b);return b;};
  if(done||a.fyi!==true)mk(act,rc,done?"Reopen":"Resolve");
  if(canFlip(a)&&!noFlip)mk(more||act,fc,a.fyi===true?"Needs action":"Mark FYI").dataset.fyi=a.fyi===true?"0":"1";
}
/* A suggested change on a card: a word diff for text, a row diff for a table. Built with text nodes only. */
function sgToks(s){
  const out=[];
  let i=0;
  while(i<s.length){
    const w=/\s/.test(s[i]);
    let j=i+1;
    while(j<s.length&&/\s/.test(s[j])===w)j++;
    out.push(s.slice(i,j));i=j;
  }
  return out;
}
// What stays, goes and comes in between two lists: runs of {t:"=" | "-" | "+", v:[items]}. Past a size, all of one then all of the other.
function sgOps(a,b){
  let p=0;
  while(p<a.length&&p<b.length&&a[p]===b[p])p++;
  let e=0;
  while(e<a.length-p&&e<b.length-p&&a[a.length-1-e]===b[b.length-1-e])e++;
  const A=a.slice(p,a.length-e),B=b.slice(p,b.length-e),m=A.length,n=B.length,ops=[];
  const add=(t,vs)=>{if(!vs.length)return;const l=ops[ops.length-1];if(l&&l.t===t)l.v.push(...vs);else ops.push({t:t,v:vs.slice()});};
  add("=",a.slice(0,p));
  if(!m||!n||m*n>2500000){add("-",A);add("+",B);}
  else{
    const w=n+1,L=new Uint16Array((m+1)*w);
    for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)L[i*w+j]=A[i]===B[j]?L[(i+1)*w+j+1]+1:Math.max(L[(i+1)*w+j],L[i*w+j+1]);
    let i=0,j=0;
    while(i<m&&j<n){
      if(A[i]===B[j]){add("=",[A[i]]);i++;j++;}
      else if(L[(i+1)*w+j]>=L[i*w+j+1]){add("-",[A[i]]);i++;}
      else{add("+",[B[j]]);j++;}
    }
    add("-",A.slice(i));add("+",B.slice(j));
  }
  add("=",a.slice(a.length-e));
  return ops;
}
// Changes split only by spaces read as one: "Hand edit." out, "One line per component." in, not word by word interleaved.
function sgJoin(ops){
  const out=[];
  for(let k=0;k<ops.length;k++){
    const o=ops[k];
    if(o.t==="="&&!(k>0&&k<ops.length-1&&o.v.every(t=>!t.trim()))){out.push(o);continue;}
    const l=out[out.length-1];
    let g=l&&l.t!=="="?l:null;
    if(!g){g={t:"c",d:[],i:[]};out.push(g);}
    if(o.t!=="+")g.d.push(...o.v);
    if(o.t!=="-")g.i.push(...o.v);
  }
  const res=[];
  out.forEach(o=>{if(o.t==="="){res.push(o);return;}if(o.d.length)res.push({t:"-",v:o.d});if(o.i.length)res.push({t:"+",v:o.i});});
  return res;
}
// The change in words, for the card's headline: one short span reads Replace "x" with "y" (or Add / Remove when one side is
// empty); anything more reads as a count. A span is a run of struck and added words with no unchanged word between them.
const SG_HEAD_MAX=60;
// A span's two sides lose what they share at either end, punctuation and whole words, so a headline names only the words
// that changed: Replace "on steroids" with "with more power", not the quote mark and colon after both.
function sgTrim(d,i){
  const word=/[\p{L}\p{N}]/u;
  const punct=()=>{
    let k=0;while(k<d.length&&k<i.length&&d[d.length-1-k]===i[i.length-1-k]&&!word.test(d[d.length-1-k]))k++;
    if(k){d=d.slice(0,d.length-k).trimEnd();i=i.slice(0,i.length-k).trimEnd();}
    k=0;while(k<d.length&&k<i.length&&d[k]===i[k]&&!word.test(d[k]))k++;
    if(k){d=d.slice(k).trimStart();i=i.slice(k).trimStart();}
  };
  const words=()=>{
    const a=d?d.split(" "):[],b=i?i.split(" "):[];
    while(a.length&&b.length&&a[0]===b[0]){a.shift();b.shift();}
    while(a.length&&b.length&&a[a.length-1]===b[b.length-1]){a.pop();b.pop();}
    d=a.join(" ");i=b.join(" ");
  };
  punct();words();punct();
  return [d,i];
}
function sgHead(ops){
  const spans=[];
  let s=null;
  ops.forEach(o=>{
    if(o.t==="="){s=null;return;}
    if(!s){s={d:"",i:""};spans.push(s);}
    if(o.t==="-")s.d+=o.v.join("");else s.i+=o.v.join("");
  });
  const flat=(t)=>t.replace(/\s+/g," ").trim();
  const wc=(t)=>{const f=flat(t);return f?f.split(" ").length:0;};
  if(spans.length===1){
    const [d,i]=sgTrim(flat(spans[0].d),flat(spans[0].i));
    if((d||i)&&d.length<=SG_HEAD_MAX&&i.length<=SG_HEAD_MAX){
      if(d&&i)return 'Replace "'+d+'" with "'+i+'"';
      if(i)return 'Add "'+i+'"';
      if(d)return 'Remove "'+d+'"';
    }
  }
  let n=0;
  spans.forEach(x=>{n+=Math.max(wc(x.d),wc(x.i));});
  return n?"Rewrite: "+n+(n===1?" word changed":" words changed"):"Rewrite: spacing changed";
}
function sgProse(before,after){
  const ops=sgJoin(sgOps(sgToks(before),sgToks(after))),box=el("div","sg-diff"),head=sgHead(ops);
  // A long unchanged run shows only the words next to a change; the rest folds to an ellipsis that Show all opens.
  const CTX=16;
  let len=0,nl=0,cut=false;
  const shown=(t)=>{len+=t.length;nl+=t.split("\n").length-1;};
  ops.forEach((o,k)=>{
    if(o.t!=="="){const t=o.v.join("");shown(t);box.append(el(o.t==="-"?"del":"ins","",t));return;}
    const first=k===0,last=k===ops.length-1,keepA=first?0:CTX,keepB=last?0:CTX;
    if(o.v.length<=keepA+keepB+CTX){const t=o.v.join("");shown(t);box.append(document.createTextNode(t));return;}
    cut=true;
    const a=o.v.slice(0,keepA).join(""),mid=o.v.slice(keepA,o.v.length-keepB).join(""),b=o.v.slice(o.v.length-keepB).join("");
    shown(a+b);
    if(a)box.append(document.createTextNode(a));
    box.append(el("span","sg-gap",first?"\u2026 ":last?" \u2026":" \u2026 "),el("span","sg-hid",mid));
    if(b)box.append(document.createTextNode(b));
  });
  return {node:box,more:cut||nl+Math.ceil(len/40)>6,long:nl+Math.ceil(len/40)>6,head:head};
}
function sgRowDiff(before,after){
  const rowsOf=(s)=>s.split("\n").filter((l,i)=>i!==1&&l.trim()!=="").map(sgSplit);
  const key=(r)=>r.join("\u0001"),by=new Map();
  const ka=rowsOf(before).map(r=>{by.set(key(r),r);return key(r);}),kb=rowsOf(after).map(r=>{by.set(key(r),r);return key(r);});
  const ops=sgOps(ka,kb);
  const shown=[];
  let same=0;
  for(let i=0;i<ops.length;i++){
    const o=ops[i];
    if(o.t==="="){same+=o.v.length;continue;}
    if(o.t==="-"&&ops[i+1]&&ops[i+1].t==="+"){
      const nx=ops[i+1],k=Math.min(o.v.length,nx.v.length);
      for(let x=0;x<k;x++)shown.push({k:"changed",was:by.get(o.v[x]),now:by.get(nx.v[x])});
      o.v.slice(k).forEach(v=>shown.push({k:"removed",was:by.get(v)}));
      nx.v.slice(k).forEach(v=>shown.push({k:"added",now:by.get(v)}));
      i++;continue;
    }
    o.v.forEach(v=>shown.push(o.t==="-"?{k:"removed",was:by.get(v)}:{k:"added",now:by.get(v)}));
  }
  const tb=document.createElement("table");tb.className="sg-rows";
  let cols=1,count=0;
  const line=(cls,mark,say,cells)=>{
    const tr=tb.insertRow(-1);tr.className=cls;
    if(count>=6)tr.setAttribute("data-x","1");
    count++;
    const mk=tr.insertCell(-1);mk.className="sg-mk";mk.append(el("span","vh",say),document.createTextNode(mark));
    cells.forEach(c=>{tr.insertCell(-1).textContent=c;});
    cols=Math.max(cols,cells.length+1);
  };
  shown.forEach(s=>{
    if(s.k==="changed"){line("sg-del","\u2212","Changed row, was: ",s.was);line("sg-add","+","Changed row, now: ",s.now);}
    else if(s.k==="removed")line("sg-del","\u2212","Removed row: ",s.was);
    else line("sg-add","+","Added row: ",s.now);
  });
  if(same){const tr=tb.insertRow(-1);tr.className="sg-note";const td=tr.insertCell(-1);td.colSpan=cols;td.textContent=same+(same===1?" row unchanged":" rows unchanged");}
  const w=el("div","sg-scroll-r");w.tabIndex=0;w.setAttribute("role","region");w.setAttribute("aria-label","Suggested table change");w.append(tb);
  return {node:w,more:count>6,rows:count,head:"Table: "+shown.length+(shown.length===1?" row changed":" rows changed")};
}
// The suggestion on a card: who it is from when that is not the card's writer, the headline that states the change, then the diff under it.
function sgCard(a){
  const g=a.suggestion,w=el("div","sg");
  w.dataset.kind=g.kind;
  const r=g.kind==="table"?sgRowDiff(g.before,g.after):sgProse(g.before,g.after);
  w.dataset.head=r.head;
  if(g.by==="agent")w.append(el("p","sg-cap","From the agent"));
  w.append(el("p","sg-head",r.head));
  w.append(r.node);
  if(r.more){
    w.dataset.fold="1";if(r.long)w.dataset.long="1";
    const all=g.kind==="table"?"Show all "+r.rows+" rows":"Show all";
    const b=el("button","sg-more",all);b.type="button";b.dataset.all=all;b.setAttribute("aria-expanded","false");
    w.append(b);
  }
  return w;
}
// Can this reader act on the suggestion here: the author, with the server up, on a comment still waiting.
function sgActionable(a){return isAuthor()&&serverUp===true&&!a.local&&!a.saved&&!!a.suggestion&&a.status==="pending"&&typeof AU_TOKEN==="string"&&!!AU_TOKEN;}
// The page no longer holds the text the suggestion was written on (or the server said so).
function sgStale(a){
  if(a.sgStale===true)return true;
  const rec=findRec(a.anchor.recordId);
  return !rec||(rec.dataset.hash||"")!==a.suggestion.base;
}
// A suggestion still waiting whose text moved on: "Text changed" for everyone who sees the card, and no Accept for the author.
function sgOldNow(a){return !!a.suggestion&&a.status==="pending"&&sgStale(a);}
// The text changed under this thread: its quote is gone from the record (or, with no quote, the record reads differently), or its
// waiting suggestion was written on an earlier text. Only a thread still waiting on someone is in this state: a resolved one
// is done (the text changing is how most get resolved), and it keeps its struck quote inside the card.
function askChanged(a,outdated){return a.status!=="pending"?false:!!outdated||sgOldNow(a);}
// Cards point at what they are about (U4). A record's cards live in one .qcol: after its body, or after the row of stat tiles.
function qColOf(rec){
  const body=rec.querySelector(":scope > .rbody");
  const row=rec.parentElement&&rec.parentElement.classList.contains("tiles")?rec.parentElement:null;
  let col=row?(row.nextElementSibling&&row.nextElementSibling.classList.contains("qcol")?row.nextElementSibling:null):body.querySelector(":scope > .qcol");
  if(!col){col=document.createElement("div");col.className=row?"qcol tiles-rail":"qcol";col.dataset.rec=rec.getAttribute("data-record-id")||"";if(row)row.after(col);else body.appendChild(col);}
  return col;
}
// A record tucked under a sources chip is not drawn (its group is display:none), and neither is anything inside it. Its cards live with the record that owns the chip
// until the group opens. This names the chip that hides the record and the record that carries it; null for a record on the page. The outermost closed chip wins.
function qFoldOf(rec){
  let out=null,box=rec.parentElement?rec.parentElement.closest(".evidence"):null;
  while(box){
    const owner=box.parentElement?box.parentElement.closest(".rec"):null;
    if(!owner)break;
    const chip=[...box.parentElement.children].find(c=>c.classList.contains("ev-chip"));
    if(box.getAttribute("data-chip")==="1"&&chip&&!chip.hidden)out={owner:owner,chip:chip};
    box=owner.parentElement?owner.parentElement.closest(".evidence"):null;
  }
  return out;
}
// Where the cards of a record are drawn now: its own column, or the column of the chip owner while it is tucked away.
// From 1100px a record drawn inside another (evidence under its claim) has no margin of its own. Its cards sit in the margin of the outermost record that has one,
// level with it, whether its sources group is open or not. null under 1100px, or for a record with nothing around it.
// Paper has no margin column: printing puts every card back under its own record.
let qPrinting=false;
function qHostOf(rec){
  if(qPrinting||!matchMedia("(min-width: 1100px)").matches)return null;
  let host=null,r=rec.parentElement?rec.parentElement.closest(".rec"):null;
  while(r){const b=r.querySelector(":scope > .rbody");if(b&&getComputedStyle(b).display==="grid")host=r;r=r.parentElement?r.parentElement.closest(".rec"):null;}
  return host;
}
function qHomeCol(rec){const h=qHostOf(rec);if(h)return qColOf(h);const f=qFoldOf(rec);return qColOf(f?f.owner:rec);}
function qCountSync(col){
  if(qCards(col).length>1&&!col.querySelector(":scope > .q-count")){const b=el("button","q-count");b.type="button";b.hidden=true;col.insertBefore(b,col.firstChild);}
}
// A sources group opened or closed: each card moves to where its record is drawn now (the same node, so a half-written reply stays). A card left open goes back to one line when its record is tucked away.
function qRehome(){
  let moved=false;const ae=document.activeElement;
  main.querySelectorAll(".qcol > .query").forEach(c=>{
    const at=asks.findIndex(x=>x.id===c.id.slice(2)),a=at<0?null:asks[at],rec=a?findRec(a.anchor.recordId):null;
    if(!rec)return;
    const from=c.parentElement,to=qHomeCol(rec),keep=!!ae&&c.contains(ae);
    if(to===from){
      // Same column (the outer margin from 1100px): a card left open still goes back to one line when its record is tucked away.
      if(qFoldOf(rec)&&c.dataset.open==="1"){c.dataset.open="0";if(qOpenId===a.id)qOpenId=null;const b=c.querySelector(".q-tg");if(b){b.setAttribute("aria-expanded","false");if(keep)b.focus({preventScroll:true});}moved=true;}
      return;
    }
    const next=[...to.children].find(o=>o.classList.contains("query")&&asks.findIndex(x=>x.id===o.id.slice(2))>at)||null;
    to.insertBefore(c,next);
    let foc=keep?ae:null;
    if(qFoldOf(rec)&&c.dataset.open==="1"){
      c.dataset.open="0";if(qOpenId===a.id)qOpenId=null;
      const b=c.querySelector(".q-tg");if(b){b.setAttribute("aria-expanded","false");if(keep)foc=b;}
    }
    if(!from.querySelector(":scope > .query"))from.remove();
    qCountSync(to);
    if(foc)foc.focus({preventScroll:true});
    moved=true;
  });
  if(moved){qLayout();qMarkSync();}
}
function qCards(col){return [...col.children].filter(c=>c.classList.contains("query")&&!c.hidden);}
// What a card is about, on the page now: the words it marks, the part of a drawing, or (no quote, no part) the record itself.
function qTarget(a){
  if(!a||a.status==="discarded")return null;
  // Tucked under a sources chip: the chip is what is on the page.
  const r0=findRec(a.anchor.recordId),f=r0?qFoldOf(r0):null;
  if(f)return {els:[f.chip],cls:"q-rec-on",chip:true};
  if(a.anchor.element){const t=elOnScreen(elFor(a).els);return t?{els:[t],cls:"el-on"}:null;}
  if(a.anchor.quote){const ms=[...main.querySelectorAll('mark[data-ask="'+CSS.escape(String(a.id))+'"]')];return ms.length?{els:ms,cls:"q-on"}:null;}
  const rec=findRec(a.anchor.recordId);
  return rec?{els:[rec],cls:"q-rec-on",rec:true}:null;
}
function qTargetTop(card,base){
  const a=asks.find(x=>x.id===card.id.slice(2)),t=qTarget(a);
  if(!t)return 0;
  // A card on its own column's record sits at the top; one on a record inside it (evidence in its claim's margin) sits level with that record.
  if(t.rec&&t.els[0].getAttribute("data-record-id")===card.parentElement.dataset.rec)return 0;
  const n=t.els.find(x=>x.getClientRects().length);
  if(!n)return 0;
  const r=n.getBoundingClientRect();
  // A chip is taller than the one line of a card: the two share a centre line.
  return Math.max(0,r.top-base+(t.chip?Math.max(0,(r.height-card.offsetHeight)/2):0));
}
// Mark the target of the card the pointer or focus is on, else of the open card. Only the classes change: nothing moves.
function qMarkSync(){
  qMarked.forEach(f=>f());qMarked=[];
  const id=qHover||qFoc||qOpenId;if(!id)return;
  const card=document.getElementById("q-"+id),t=card&&!card.hidden?qTarget(asks.find(x=>x.id===id)):null;
  if(!t)return;
  t.els.forEach(x=>x.classList.add(t.cls));
  qMarked.push(()=>t.els.forEach(x=>x.classList.remove(t.cls)));
}
// A target off screen comes into view. On screen: nothing moves.
function qReveal(a,pan){
  const t=qTarget(a);if(!t)return;
  const n=t.els.find(x=>x.getClientRects().length);if(!n)return;
  const bar=document.querySelector(".bar"),top=bar?bar.getBoundingClientRect().bottom:0,r=n.getBoundingClientRect();
  if(r.bottom>=top&&r.top<=innerHeight)return;
  if(pan&&t.cls==="el-on"){const fl=n.closest(".fl");if(fl&&typeof fl.__reveal==="function")fl.__reveal(n);}
  n.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:t.rec?"nearest":"center"});
}
// One card open at a time. Opening one in a folded stack spreads the stack.
function qSetOpen(id){
  // A card on a tucked-away record opens the sources group first, and goes to sit by its record.
  if(id){
    const a=asks.find(x=>x.id===id),r=a?findRec(a.anchor.recordId):null;
    if(r&&qFoldOf(r)){if(typeof revealRecord==="function")revealRecord(a.anchor.recordId);qRehome();}
  }
  qOpenId=id||null;
  main.querySelectorAll(".query[data-open]").forEach(c=>{
    const on=!!id&&c.id==="q-"+id;
    c.dataset.open=on?"1":"0";
    const b=c.querySelector(".q-tg");if(b)b.setAttribute("aria-expanded",String(on));
  });
  qLayout();qMarkSync();
}
// The count line: spread the folded cards, or fold them again (which closes the open one if it is among them).
function qSpreadFlip(col){
  const k=col.dataset.rec,oc=qOpenId?document.getElementById("q-"+qOpenId):null;
  if(qSpread.has(k)||(oc&&col.contains(oc))){
    if(oc&&col.contains(oc))qSetOpen(null);
    qSpread.delete(k);
  }else qSpread.add(k);
  qLayout();qMarkSync();
}
function qFinish(){
  const oc=qOpenId?document.getElementById("q-"+qOpenId):null;
  if(!oc||oc.dataset.open===undefined)qOpenId=null;
  main.querySelectorAll(".qcol").forEach(col=>{
    qCountSync(col);
    if(qRO)qCards(col).forEach(c=>qRO.observe(c));
  });
  qLayout();qMarkSync();
}
// From 1100px a text record's cards hang in the margin, each level with what it is about; the column itself is 0 tall, so no record's row grows for them. Layout only: the cards' own tops.
const Q_SIDE={flow:1,sequence:1,chart:1,options:1,diagram:1,timeline:1,schema:1,figure:1};
function qLayout(){
  const wide=matchMedia("(min-width: 1100px)").matches;
  main.querySelectorAll(".qcol").forEach(col=>{
    const cards=qCards(col),cnt=col.querySelector(":scope > .q-count"),body=col.parentElement;
    const oc=qOpenId?document.getElementById("q-"+qOpenId):null;
    // Spread: the reader asked for the folded cards, or one of them is open.
    const spread=qSpread.has(col.dataset.rec)||!!(oc&&col.contains(oc));
    // A drawn record keeps its cards beside the drawing (the right column, level with the part they are about) from 1100px; under that, or on a record with no cards, they follow the drawing as rows.
    if(body&&body.classList.contains("rbody")){
      const rt=body.parentElement?body.parentElement.getAttribute("data-type"):"";
      if(wide&&Q_SIDE[rt]===1&&!col.classList.contains("tiles-rail")&&cards.length)body.dataset.qside="1";else delete body.dataset.qside;
    }
    const grid=wide&&!col.classList.contains("tiles-rail")&&!!body&&body.classList.contains("rbody")&&getComputedStyle(body).display==="grid";
    // Every card shown first, so heights are real; then decide whether they fold into the count.
    delete col.dataset.many;
    if(spread)col.dataset.spread="1";else delete col.dataset.spread;
    const fold=(m)=>{
      if(m)col.dataset.many="1";else delete col.dataset.many;
      if(!cnt)return;
      cnt.hidden=!(cards.length>1&&m);
      cnt.textContent=cards.length+" comments "+(spread?"▴":"▾");
      cnt.setAttribute("aria-expanded",String(spread));
    };
    if(!grid){
      if(body)body.querySelectorAll(":scope > .chart > figcaption, :scope > .chart > .ch-key").forEach(n=>{n.style.transform="";});
      delete col.dataset.abs;
      [...col.children].forEach(c=>{c.style.top="";});
      fold(cards.length>3);
      return;
    }
    col.dataset.abs="1";
    fold(false);
    const base=col.getBoundingClientRect().top;
    const rail=body.querySelector(":scope > .rail"),rb=rail?rail.getBoundingClientRect():null;
    let floor=rb&&rb.height>0?rb.bottom-base+6:0;
    // A chart's own right column (its caption and key) gives way to the cards: a thread sits level with the part it is about (P15),
    // and the caption or key that would meet it moves down under the stack (a transform, so the plot beside it does not move).
    const chartSide=body.dataset.qside==="1"&&body.parentElement.getAttribute("data-type")==="chart"?[...body.querySelectorAll(":scope > .chart > figcaption, :scope > .chart > .ch-key")]:[];
    chartSide.forEach(n=>{n.style.transform="";});
    chartSide.sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);
    const wants=cards.map(c=>({e:c,want:qTargetTop(c,base)}));
    const first=wants.length?Math.min(...wants.map(w=>w.want)):0;
    // Stack: each card at the height of its target, pushed down past the one above.
    const place=(items)=>{
      items.sort((x,y)=>x.want-y.want);
      const hs=items.map(i=>i.e.offsetHeight);
      let y=floor;
      items.forEach((i,k)=>{y=Math.max(y,i.want);i.e.style.top=y+"px";y+=hs[k]+4;});
      return y;
    };
    const end=place(wants.slice());
    if(chartSide.length&&cards.length){
      const top=Math.min(...cards.map(c=>parseFloat(c.style.top)||0));
      let y=end+8;
      chartSide.forEach(n=>{const r=n.getBoundingClientRect();if(r.height<=0)return;const t0=r.top-base,b0=r.bottom-base;if(b0<=top-4)return;const sh=Math.max(0,y-t0);n.style.transform=sh?"translateY("+Math.round(sh)+"px)":"";y=b0+sh+8;});
    }
    // More than three, or a stack taller than the record: one count line.
    const m=cards.length>3||(cards.length>1&&end-4>body.getBoundingClientRect().height+24);
    fold(m);
    if(m){
      const items=spread?wants.slice():[];
      if(cnt)items.push({e:cnt,want:first-1});
      place(items);
    }
  });
}
function qSchedule(){if(qRaf)return;qRaf=requestAnimationFrame(()=>{qRaf=0;qLayout();});}
addEventListener("resize",qSchedule);
document.addEventListener("toggle",qSchedule,true);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(qSchedule);
// A card growing (a reply box opening, a longer thread) moves the cards under it.
const qRO=typeof ResizeObserver==="function"?new ResizeObserver(qSchedule):null;
if(qRO)qRO.observe(main);
// A sources chip pressed, a jump that opened one, print, the approved-only filter: whatever tucks a record away or brings it back, its cards follow.
// Crossing 1100px moves cards on records inside others between their own column and the outer margin.
matchMedia("(min-width: 1100px)").addEventListener("change",qRehome);
addEventListener("beforeprint",()=>{qPrinting=true;qRehome();});
addEventListener("afterprint",()=>{qPrinting=false;qRehome();});
if(typeof MutationObserver==="function")new MutationObserver((ms)=>{if(ms.some(m=>m.attributeName==="data-chip"||m.target.classList.contains("ev-chip"))){qRehome();qSchedule();}}).observe(main,{attributes:true,subtree:true,attributeFilter:["data-chip","hidden"]});
const qIdOf=(t)=>{const c=t&&t.closest?t.closest(".query"):null;return c&&!c.hidden&&c.dataset.open!==undefined?c.id.slice(2):null;};
main.addEventListener("mouseover",(e)=>{
  if(matchMedia("(hover: none)").matches)return;
  const id=qIdOf(e.target);if(id===qHover)return;
  // Hover only marks: it never scrolls. Scrolling with the pointer resting in the margin slides cards under it, and a reveal there pulled the page back.
  qHover=id;qMarkSync();
});
main.addEventListener("mouseout",(e)=>{
  if(qHover===null)return;
  if(qIdOf(e.relatedTarget)===qHover)return;
  qHover=null;qMarkSync();
});
main.addEventListener("focusin",(e)=>{
  const id=qIdOf(e.target);if(id===qFoc)return;
  qFoc=id;qMarkSync();
  if(id)qReveal(asks.find(x=>x.id===id),false);
});
main.addEventListener("focusout",(e)=>{
  if(qFoc===null)return;
  if(qIdOf(e.relatedTarget)===qFoc)return;
  qFoc=null;qMarkSync();
});
main.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||!qOpenId||e.defaultPrevented)return;
  const c=e.target.closest?e.target.closest(".query"):null;
  if(!c||c.id!=="q-"+qOpenId||e.target.closest("textarea,input"))return;
  qSetOpen(null);
  const b=c.querySelector(".q-tg");if(b)b.focus({preventScroll:true});
});
function buildCard(a,n,outdated){
  // An applied suggestion changed the text on purpose: its card is done, not out of date.
  if(a.suggestion&&a.status==="resolved")outdated=false;
  // sgOld: the suggestion was written on an earlier text. Said to everyone; for the author it turns Accept off and leaves Decline.
  const sgNow=sgActionable(a),sgOld=sgOldNow(a);
  const label=KIND_LABEL[a.kind]||a.kind;
  const isComment=a.kind==="comment";
  // Simpler and More detail are the author's own asks to the agent: they take a reply and Resolve like a comment.
  const threaded=isComment||a.kind==="simpler"||a.kind==="more-detail";
  // "outdated" below is the anchor only (the quote is gone); the card's state also takes a suggestion left behind by the text.
  const state=cardState(a,askChanged(a,outdated));
  const q=el("aside","query");
  q.id="q-"+a.id;q.tabIndex=-1;q.dataset.state=state;
  q.setAttribute("aria-label","Query "+n+", "+label+", "+STATE_LABEL[state].toLowerCase()+", by "+(a.reader||"no name"));
  // Deleted by its writer: gone for everyone else; the writer keeps one struck-through line with Undo.
  if(state==="discarded"){
    if(!isWriter(a)){q.hidden=true;return q;}
    const g=el("p","q-gone");g.append(el("span","q-by",a.reader||"No name"),el("span","","  "),el("s","",a.text||a.anchor.quote||"Whole record"));
    q.append(g);
    if(!a.saved){const u=el("button","q-undo","Undo");u.type="button";u.dataset.askId=a.id;q.append(u);}
    return q;
  }
  // Header: one line, a button that opens the card. Who, how long ago, a tick when done, then the first words. It says what the comment is about by name; the page itself marks the target (a highlight, a ring, the record's edge) while the card is hovered, focused or open.
  const q0=a.anchor.element?elFor(a).shown:null;
  const about=a.anchor.element?(q0?elLabel(q0):"a part of a drawing"):a.anchor.quote?"“"+(a.anchor.quote.length>40?a.anchor.quote.slice(0,37)+"...":a.anchor.quote)+"”":"the whole record";
  // A card with no words of its own says what it asks: never a blank card or a lone highlight (a "simpler" or "more detail" ask).
  const askSay=a.text?"":a.kind==="simpler"?"Asked for simpler wording":a.kind==="more-detail"?"Asked for more detail":"";
  // A card that carries a suggestion is headed by the change itself: Replace "x" with "y", or Rewrite: N words changed.
  const sgc=a.suggestion?sgCard(a):null;
  const first=((sgc&&sgc.dataset.head)||a.text||askSay||a.anchor.quote||"Whole record").replace(/\s+/g," ").trim().slice(0,160);
  q.dataset.open=qOpenId===a.id?"1":"0";
  const head=el("header");
  const tg=el("button","q-tg");tg.type="button";tg.setAttribute("aria-expanded",q.dataset.open==="1"?"true":"false");
  // Resolved: the card folds to one line that says who and when ("Resolved by Sam, 11 Dec"); a click opens the thread as before.
  const resSay=state==="resolved"?resolvedLine(a):"";
  tg.setAttribute("aria-label",state==="resolved"?resSay+". "+(a.reader||"No name")+", on "+about+": "+first:(a.reader||"No name")+", on "+about+": "+first);
  const meta=el("span","q-meta");
  meta.append(el("span","q-by",a.reader||"No name"));
  const when=fmtWhen(a.created||"",Date.now());
  if(when){const t=el("time","q-when","· "+when.rel);t.setAttribute("datetime",a.created);t.title=when.abs;meta.append(t);}
  tg.append(meta);
  if(state==="resolved"){const tk=el("span","q-tick","✓");tk.setAttribute("aria-hidden","true");tg.append(tk);tg.append(el("span","q-res",resSay));}
  if(a.fyi===true&&state!=="outdated")tg.append(el("span","ai-fyi","FYI"));
  // Said in words on the one line, so a card left behind by an edit is seen at rest and never by its colour alone.
  if(state==="outdated")tg.append(el("span","ai-fyi q-chg",STATE_LABEL.outdated));
  tg.append(el("span","q-line",first));
  head.append(tg);
  q.append(head);
  if(a.anchor.element){
    // Anchored to a part of a drawing that is no longer there: say so (its words come from the page, never from the saved comment).
    const at=elFor(a);
    if(!at.shown){
      const gone=el("p","q-el q-el-gone");gone.append(el("span","q-el-k",a.anchor.element),at.stale?"The drawing changed since this comment":"Element no longer exists");q.append(gone);
    }
  }else if(a.anchor.quote&&outdated){
    // The words it was on are gone from the record: the card stays here and shows them struck.
    const gone=el("p","qquote");gone.append(el("span","vh","No longer in the text: "),el("s","",a.anchor.quote));q.append(gone);
  }
  if(a.text)q.append(el("p","qtext",a.text));
  // Placed from a reader's recording and kept: one quiet line. The author's opens what was said and seen then (the same fold-out); a reader's is words only.
  if(a.from){
    const fr=el("div","q-from");
    if(isAuthor()&&typeof agTs==="function"&&typeof AU_TOKEN==="string"&&AU_TOKEN&&serverUp===true){
      const t=a.from.t;agTs(fr,a.from.walkthrough,{s:t,to:t+AG_SPAN,end:false,pre:"from a recording · ",time:agFmt(t*1000),rest:"",who:a.reader||"The reader"});
    }else fr.append("from a recording");
    q.append(fr);
  }
  if(!a.text&&askSay)q.append(el("p","qtext",askSay+(a.anchor.quote?" on these words.":".")));
  if(sgc)q.append(sgc);
  if(sgOld)q.append(el("p","qnote sg-stale","Text changed since this was suggested."));
  if(a.replies&&a.replies.length){
    const th=el("div","thread");
    a.replies.forEach(r=>{const p=el("p","qreply");p.append(metaLine(r.by,r.ts),el("span","qreply-t",r.text));th.append(p);});
    q.append(th);
  }
  if(a.saved)q.append(el("p","qnote","Saved with this page. To reply or resolve, open the doc with ${CMD} serve."));
  else if(a.local)q.append(el("p","qnote","Only on this page so far. Send it to the author from the list."));
  else if((!threaded||outdated)&&!sgOld)q.append(el("p","qnote",outdated?(a.anchor.element?"Saved against a position in the drawing, and the drawing has changed since: it is no longer shown on a part.":"Text changed since this ask."):"Saved. The author will see it"));
  const act=el("div","q-act");
  if(a.saved)return q;
  if(sgNow){
    // Stale: the text moved on. Accept stays in its place, off, and Decline is what is left.
    const ac=el("button","q-accept","Accept");ac.type="button";ac.dataset.askId=a.id;ac.disabled=sgOld;
    ac.setAttribute("aria-label",sgOld?"Accept is off: the text changed since this was suggested":"Accept this suggested change");act.append(ac);
    const dc=el("button","q-decline","Decline");dc.type="button";dc.dataset.askId=a.id;dc.setAttribute("aria-label","Decline this suggested change");act.append(dc);
  }
  const more=el("div","q-more-in");
  if(threaded&&!a.local){
    const rp=el("button","q-reply","Reply");rp.type="button";rp.dataset.askId=a.id;act.append(rp);
    // A pending suggestion is decided by Accept or Decline: Resolve, Mark FYI and Discard stay off until then.
    if(!sgNow)flipBtns(act,a,a.status==="resolved","q-resolve","q-fyi",more,true);
  }
  // Delete: the writer's own comment only. No More menu: the FYI flip lives on the comments list row.
  if(!sgNow&&isWriter(a)){const dis=el("button","q-discard","Delete");dis.type="button";dis.dataset.askId=a.id;dis.setAttribute("aria-label","Delete your comment");act.append(dis);}
  q.append(act);
  return q;
}
// A thread's title and section, as the page shows them.
function whereOf(rec){
  if(!rec)return "That record is not in this doc";
  const sm=[...rec.children].find(c=>c.tagName==="SUMMARY"),t=sm?sm.querySelector(".rtitle"):null;
  const sec=rec.closest(".doc-section"),h=sec?sec.querySelector("h2"):null;
  const nm=((t&&t.textContent.trim())||rec.dataset.recordId),short=nm.length>48?nm.slice(0,45)+"...":nm;
  return short+(h?" · "+h.textContent.trim():"");
}
function isMine(a){const m=me().toLowerCase();return !!m&&(String(a.reader||"").trim().toLowerCase()===m||(a.replies||[]).some(r=>String(r.by||"").trim().toLowerCase()===m));}
function asksReplyForm(a){
  const f=el("form","ai-form");f.dataset.askId=a.id;
  const lab=el("label","","Reply to "+(a.reader||"this comment"));
  const ta=el("textarea");ta.rows=2;ta.maxLength=2000;ta.id="ar-"+a.id;lab.htmlFor=ta.id;
  const d=asksDraft.get(a.id);if(d)ta.value=d;
  const go=el("button","go","Send");go.type="submit";
  // The name is asked once, at the first send (asksSend shows this field), and never again once it is known.
  let nm=null,who=null;
  if(!me()){who=el("div","ai-who");who.hidden=true;const nl=el("label","","Your name");nm=el("input");nm.type="text";nm.maxLength=64;nm.autocomplete="name";nm.id="an-"+a.id;nl.htmlFor=nm.id;nm.className="ai-name";who.append(nl,nm);}
  const ready=()=>{go.disabled=!ta.value.trim()||!!(who&&!who.hidden&&!nm.value.trim());};
  ta.addEventListener("input",()=>{if(ta.value)asksDraft.set(a.id,ta.value);else asksDraft.delete(a.id);ready();});
  if(nm)nm.addEventListener("input",ready);
  ready();
  const row=el("div","ai-send");row.append(go);
  f.append(lab,ta);if(who)f.append(who);f.append(row);
  return f;
}
function asksRow(it,recIdx){
  const a=it.a,li=el("li"),state=cardState(a,it.changed),rec=it.inLens?findRec(a.anchor.recordId):null;
  const sec=rec?rec.closest(".doc-section"):null;
  li.dataset.id=a.id;li.dataset.state=state;li.dataset.bucket=bucketOf(a);li.dataset.open=isOpen(a)?"1":"0";
  // Counted under Text changed while it still waits on someone (askChanged): a resolved or deleted thread is not listed there.
  li.dataset.changed=state==="outdated"?"1":"0";
  li.dataset.mine=isMine(a)?"1":"0";li.dataset.sec=sec&&sec.id?sec.id:"";
  li.dataset.n=String(it.n);li.dataset.ts=String(Date.parse(a.created)||0);li.dataset.ord=String(rec&&recIdx.has(a.anchor.recordId)?recIdx.get(a.anchor.recordId):1e9);
  if(a.id===asksCurId)li.setAttribute("data-cur","");
  const gone=a.status==="discarded";
  // A deleted comment is listed for its writer only (struck through, with Undo).
  if(gone&&!isWriter(a))li.style.display="none";
  const at=a.anchor.element&&it.inLens&&!gone?elFor(a).shown:null;
  // Out of this lens the page cannot tell whether the element exists, so it says neither its key nor that it is gone.
  const snip=a.anchor.element?(at?elLabel(at):it.inLens&&!gone?a.anchor.element+(it.outdated?"":" (element no longer exists)"):"Part of a drawing"):a.anchor.quote||"Whole record";
  const row=el(it.inLens?"a":"span","ai"+(it.inLens?"":" off"));
  if(it.inLens){row.href="#q-"+a.id;row.dataset.jumpAsk=a.id;if(a.id===asksCurId)row.setAttribute("aria-current","true");}
  const top=el("span","ai-top");
  // The open card is being read: what arrives on it is seen. Any other card with something newer gets the dot.
  if(a.id===asksCurId&&!asksPanel.hidden)asksSeen(a.id);
  else if(asksUnread(a)){const d=el("span","ai-new");d.append(el("span","vh","New"));top.append(d);}
  top.append(el("span","key","Q"+it.n),el("span","ai-by",a.reader||"No name"));
  const w=fmtWhen(a.created||"",Date.now());
  if(w){const t=el("time","",w.abs+" · "+w.rel);t.setAttribute("datetime",a.created);top.append(t);}
  const nr=a.replies?a.replies.length:0;
  top.append(el("span","ai-rn",nr?nr+(nr===1?" reply":" replies"):"No replies"));
  if(a.unassigned)top.append(el("span","ai-un","Unassigned"));
  if(a.fyi===true&&state!=="fyi"&&state!=="outdated")top.append(el("span","ai-fyi","FYI"));
  top.append(el("span","status status-"+state,STATE_LABEL[state]));
  const what=el("span","ai-what",(KIND_LABEL[a.kind]||a.kind)+": ");
  // A quote that is gone from the record is shown struck (an s element, and said in words for a screen reader); the row's status says Text changed.
  const snipT=snip.length>280?snip.slice(0,277)+"...":snip;
  if(!a.anchor.element&&a.anchor.quote&&it.outdated){const sq=el("span","ai-quote");sq.append(el("span","vh","No longer in the text: "),el("s","",snipT));what.append(sq);}
  else what.append(el("span",a.anchor.element?"ai-chip":a.anchor.quote?"ai-quote":"ai-whole",snipT));
  if(a.suggestion)what.append(a.suggestion.by==="agent"?" (the agent suggests a change)":" (suggests a change)");
  if(!it.inLens)what.append(" (That record is not in this doc)");
  row.append(top,el("span","ai-where",whereOf(rec)),what);
  li.append(row);
  const body=el("div","ai-body");
  if(a.text)body.append(el("p","ai-text",a.text));
  if(nr){
    const th=el("div","ai-thread");
    a.replies.forEach(r=>{const p=el("p","ai-reply");p.append(metaLine(r.by,r.ts),el("span","ai-reply-t",r.text));th.append(p);});
    // Done threads fold: the words are there, the replies are one tap away.
    if(bucketOf(a)==="resolved"){const d=el("details","ai-more");d.append(el("summary","","Show thread ("+nr+(nr===1?" reply":" replies")+")"),th);body.append(d);}
    else body.append(th);
  }
  const canAct=a.kind==="comment"&&!a.local&&!a.saved&&serverUp===true;
  if(canAct&&gone&&isWriter(a)){
    const act=el("div","ai-act"),u=el("button","ai-undo","Undo");u.type="button";u.dataset.askId=a.id;act.append(u);body.append(act);
  }else if(canAct&&!gone){
    // Read only at rest: the reply box, Send, Resolve and the FYI flip are in the open card only.
    const open=el("div","ai-open");open.hidden=a.id!==asksCurId;
    if(bucketOf(a)!=="resolved")open.append(asksReplyForm(a));
    const act=el("div","ai-act");
    flipBtns(act,a,bucketOf(a)==="resolved","ai-resolve","ai-fyi-btn");
    if(act.children.length)open.append(act);
    if(open.children.length){body.append(open);if(it.inLens)row.setAttribute("aria-expanded",String(!open.hidden));}
  }
  if(body.children.length)li.append(body);
  return li;
}
// Bring a thread's place in the page on screen and flash it (the flash a cite jump uses), without moving focus or history.
function askShow(a,still){
  const rec=typeof revealRecord==="function"?revealRecord(a.anchor.recordId):findRec(a.anchor.recordId);
  if(!rec)return false;
  let p=rec.parentElement?rec.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  rec.open=true;
  const at=a.anchor.element?elFor(a).shown:main.querySelector('mark[data-ask="'+CSS.escape(String(a.id))+'"]');
  // Under the sheet on a phone only the top of the page shows: the place goes to the top, not the middle.
  if(!still)(at||rec).scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:narrow()?"start":"center"});
  rec.classList.remove("flash");void rec.offsetWidth;rec.classList.add("flash");
  setTimeout(()=>rec.classList.remove("flash"),1800);
  return true;
}
function asksGo(id){
  const a=asks.find(x=>x.id===id);if(!a)return;
  asksMarkCur(id);
  const li=asksList.querySelector('li[data-id="'+CSS.escape(String(id))+'"]');
  if(li&&!li.hidden)li.scrollIntoView({block:"nearest"});
  if(!askShow(a))say("That record is not in this doc");
}
function asksStep(dir){
  const rows=[...asksList.children].filter(li=>!li.hidden);
  if(!rows.length){say("No comments to step through");return;}
  const at=rows.findIndex(li=>li.dataset.id===asksCurId);
  const to=at<0?(dir>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,at+dir));
  asksGo(rows[to].dataset.id);
  const g=rows[to].querySelector(".ai");if(g)g.focus({preventScroll:true});
}
// After a change the list is redrawn: focus goes to the same row, or to the panel if the row left this view.
function asksRefocus(id,sel){
  const li=asksList.querySelector('li[data-id="'+CSS.escape(String(id))+'"]');
  const t=li&&!li.hidden?li.querySelector(sel)||li.querySelector(".ai"):null;
  (t||asksPanel).focus({preventScroll:true});
}
function asksRowErr(id,msg){
  const li=asksList.querySelector('li[data-id="'+CSS.escape(String(id))+'"]');if(!li)return;
  let b=li.querySelector(".ai-body");if(!b){b=el("div","ai-body");li.append(b);}
  b.querySelectorAll(".ai-err").forEach(x=>x.remove());b.append(el("p","ai-err",msg));
}
// Only two things change a status from here, and neither is approval.
// The rows on show, in order: read before a resolve, so the next one can be found once the list is redrawn.
function asksShownIds(){return [...asksList.children].filter(li=>!li.hidden).map(li=>li.dataset.id);}
// After a resolve: open the next thread in this view that still needs action (the first after the resolved one, else the
// first of all). With none left, focus goes to the panel's heading.
function asksAdvance(id,before){
  const rows=[...asksList.children].filter(li=>!li.hidden&&li.dataset.bucket==="open"&&li.dataset.id!==id);
  if(!rows.length){
    const h=document.getElementById("asks-h");
    if(asksPanel.hidden)return;
    (h||asksPanel).focus({preventScroll:true});
    return;
  }
  const at=before.indexOf(id),after=new Set(at<0?[]:before.slice(at+1));
  const row=rows.find(li=>after.has(li.dataset.id))||rows[0];
  asksGo(row.dataset.id);
  const g=row.querySelector("a.ai")||row.querySelector("textarea");if(g)g.focus({preventScroll:true});
}
async function asksStatus(id,status,btn){
  if(status!=="resolved"&&status!=="pending")return;
  if(btn.disabled)return;
  btn.disabled=true;
  const before=asksShownIds();
  try{
    const data=await patch(id,{status:status,by:me()});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say(status==="resolved"?"Resolved":"Reopened");
    if(status==="resolved")asksAdvance(id,before);
    else asksRefocus(id,".ai-resolve");
  }catch(err){btn.disabled=false;asksRowErr(id,"Not saved: "+err.message);}
}
async function asksFyi(id,want,btn){
  btn.disabled=true;
  try{
    const data=await patch(id,{fyi:!!want});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say(want?"Marked FYI":"Marked as needing action");
    asksRefocus(id,".ai-fyi-btn");
  }catch(err){
    btn.disabled=false;
    if(asksList.contains(btn))asksRowErr(id,"Not saved: "+err.message);else btn.after(" Not saved: "+err.message);
  }
}
// Send a reply. With andResolve (Ctrl or Cmd + Alt + Enter) the thread is resolved once the reply is saved, where this
// card offers Resolve; with an empty box that key resolves and sends nothing.
async function asksSend(f,andResolve){
  const id=f.dataset.askId,ta=f.querySelector("textarea"),nm=f.querySelector("input[type=text]"),go=f.querySelector(".go");
  const li=f.closest("li"),rb=li?li.querySelector(".ai-resolve"):null;
  const canResolve=!!andResolve&&!!rb&&rb.textContent==="Resolve"&&!rb.disabled;
  const t=ta.value.trim();
  // One send at a time: the flag is set before the first await.
  if(f.dataset.busy==="1")return;
  if(!t){if(canResolve)asksStatus(id,"resolved",rb);return;}
  if(!me()){
    // The first send asks for the name, once: the field shows, and the next send carries it.
    const who=f.querySelector(".ai-who");
    if(!nm||!nm.value.trim()){
      if(who&&nm){who.hidden=false;go.disabled=true;nm.focus({preventScroll:true});say("Your name, then send");}
      return;
    }
    setMe(nm.value);
  }
  f.dataset.busy="1";go.disabled=true;ta.disabled=true;
  const before=asksShownIds();
  let sent=false;
  try{
    const data=await patch(id,{reply:t,by:me()});
    sent=true;
    let i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    asksDraft.delete(id);
    if(canResolve){
      const done=await patch(id,{status:"resolved",by:me()});
      i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=done;
      applyAsks();say("Reply saved and resolved");
      asksAdvance(id,before);
      return;
    }
    applyAsks();say("Reply saved");
    asksRefocus(id,"textarea");
  }catch(err){
    if(sent){
      // The reply is in; only the resolve failed. The list shows the reply and says so.
      applyAsks();asksRefocus(id,".ai-resolve");
      asksRowErr(id,"Reply saved. Not resolved: "+err.message);
      return;
    }
    delete f.dataset.busy;ta.disabled=false;go.disabled=false;
    asksRowErr(id,"Not sent: "+err.message);
  }
}
// How many characters at the start of s finish a word the text before it began: letters and digits, and an apostrophe between letters. 0 when s starts on a space or a mark.
function wordTail(s){
  const isW=(c)=>!!c&&(c.toLowerCase()!==c.toUpperCase()||(c>="0"&&c<="9"));
  let i=0;
  while(i<s.length){
    const c=s.charAt(i);
    if(isW(c)||c==="_"||((c==="'"||c==="’")&&i>0&&isW(s.charAt(i-1))&&isW(s.charAt(i+1))))i++;
    else break;
  }
  return i;
}
function applyAsks(){
  main.querySelectorAll("a[data-ask-key],.qcol,.query,.query-note,.tiles-rail").forEach(x=>x.remove());
  qMarked.forEach(f=>f());qMarked=[];
  main.querySelectorAll("mark[data-ask]").forEach(m=>m.replaceWith(...m.childNodes));
  main.normalize();
  const live_=asks.filter(a=>a.status!=="discarded");
  // Everything read from the page about element comments is read here, before the first card is written.
  elPlan(live_);
  const numbers=new Map();
  asks.forEach((a,i)=>numbers.set(a.id,i+1));
  const items=[];
  let undrawn=0;
  // A discarded thread keeps its card (one struck-through line) and its row; it takes no highlight, badge or count.
  asks.forEach(a=>{
    const rec=findRec(a.anchor.recordId);
    const n=numbers.get(a.id);
    const off=a.status==="discarded";
    let outdated=false;
    try{
    if(rec&&off){
      qHomeCol(rec).appendChild(buildCard(a,n,false));
    }else if(rec){
      const d=domainOf(rec);
      // A comment on an element stands while the element does: a new number in the chart does not make it stale.
      // One saved by position (before keys came from content) is outdated as soon as the record changes: see elFor.
      // Words are found again by quote and the words either side, whatever else in the record changed: a comment keeps its
      // place while its quote is there, and is left behind (Text changed, the quote struck) only once the quote is gone.
      // With no quote it is about the whole record, and any change to the record leaves it behind.
      const loc=!a.anchor.element&&a.anchor.quote?locateQuote(d.text,a.anchor.quote,a.anchor.prefix,a.anchor.suffix):null;
      outdated=a.anchor.element?elFor(a).stale:a.anchor.quote?!loc:isOutdated(d.text,a.anchor,rec.dataset.hash||"");
      // A settled suggestion changed the text on purpose.
      if(a.suggestion&&a.status!=="pending")outdated=false;
      if(loc){
        const marks=wrapRange(d,loc.start,loc.end,a.id);
        if(marks.length){
          // The words' dot: a click opens and marks the card.
          const k=el("a","qdot");k.href="#q-"+a.id;k.dataset.askKey=a.id;k.setAttribute("aria-label","Comment by "+(a.reader||"no name")+" on these words");
          if(a.status==="resolved")k.dataset.done="1";
          // After the whole word: a quote that stops inside one ("Notion h" of "head") leaves the dot at the word's end, not in its middle.
          let at=marks[marks.length-1];
          const nx=at.nextSibling;
          if(nx&&nx.nodeType===3){
            const w=wordTail(nx.data);
            if(w>0&&w<nx.data.length)nx.splitText(w);
            if(w>0)at=nx;
          }
          at.after(k);
        }
      }
      qHomeCol(rec).appendChild(buildCard(a,n,outdated));
    }
    items.push({a:a,n:n,inLens:!!rec,outdated:outdated,changed:!off&&!!rec&&askChanged(a,outdated)});
    }catch(e){undrawn++;}
  });
  qFinish();
  // A redraw (a live update after a save, say) puts focus back on the same control of the same row.
  const ae=document.activeElement,inList=!!ae&&ae!==asksList&&asksList.contains(ae);
  const keepId=inList?ae.id:"",keepRow=inList&&ae.closest("li")?ae.closest("li").dataset.id:"",keepCls=inList&&ae.classList.length?ae.classList[0]:"";
  asksList.replaceChildren();
  let open=0,fyi=0;
  const recIdx=new Map();
  [...main.querySelectorAll("[data-record-id]")].forEach((r,i)=>{if(!recIdx.has(r.dataset.recordId))recIdx.set(r.dataset.recordId,i);});
  secOpen.clear();
  const secs=new Map();
  items.forEach(it=>{
    if(isOpen(it.a))open++;
    if(bucketOf(it.a)==="fyi")fyi++;
    const li=asksRow(it,recIdx);
    if(li.dataset.sec){
      const sec=document.getElementById(li.dataset.sec),h=sec?sec.querySelector("h2"):null;
      const s0=secs.get(li.dataset.sec)||{title:h?h.textContent.trim():li.dataset.sec,open:0};
      if(li.dataset.bucket==="open")s0.open++;
      secs.set(li.dataset.sec,s0);
      if(li.dataset.bucket==="open")secOpen.set(li.dataset.sec,s0.open);
    }
    asksList.append(li);
  });
  // The section choice: only sections that have threads, in the page's order.
  const secSel=document.getElementById("asks-sec");
  secSel.replaceChildren();
  const o0=el("option","","All sections");o0.value="";secSel.append(o0);
  [...main.querySelectorAll(".doc-section")].forEach(s1=>{
    const v=secs.get(s1.id);if(!v)return;
    const o=el("option","",v.title+" ("+v.open+" open)");o.value=s1.id;secSel.append(o);
  });
  if(asksSec&&!secs.has(asksSec))asksSec="";
  secSel.value=asksSec;
  asksOrder();
  asksApplyFilter();
  secDecorate();
  if(inList){
    const li=keepRow?asksList.querySelector('li[data-id="'+CSS.escape(keepRow)+'"]'):null;
    const t=(keepId&&document.getElementById(keepId))||(li&&!li.hidden?(keepCls&&li.querySelector("."+CSS.escape(keepCls)))||li.querySelector(".ai"):null);
    (t&&asksList.contains(t)?t:asksPanel).focus({preventScroll:true});
  }
  // The same count in the top bar and in the Menu.
  // A reader's count is what they can see on the page: every comment placed in the text that is not settled, FYI included ("6 comments",
  // at every width). The author's is the work left, "N open": the ones that need action; the short word is dropped on a phone.
  const placed=items.filter(it=>it.inLens&&(bucketOf(it.a)==="open"||bucketOf(it.a)==="fyi")).length;
  const shown=isAuthor()?open:placed;
  cmChip.classList.toggle("cm-rd",!isAuthor());
  cmChip.replaceChildren(el("span","cm-n",String(shown)),el("span","cm-w",isAuthor()?"open":shown===1?"comment":"comments"));
  if(shown)cmChip.removeAttribute("data-zero");else cmChip.setAttribute("data-zero","");
  // A zero is not a control: the count hides at 0 for both (the Menu's Comments row still opens the list).
  cmChip.hidden=!shown;
  // The title says what the number counts, and never less than what is placed.
  // One word for the count: what the chip's label says ("open") is what its name says.
  const say=(o,f)=>(o?o+" open":"")+(o&&f?", ":"")+(f?f+" FYI":"");
  const pFyi=items.filter(it=>it.inLens&&bucketOf(it.a)==="fyi").length;
  const cnt=isAuthor()?say(open,fyi):placed+(placed===1?" open comment":" open comments")+" on this page: "+say(placed-pFyi,pFyi);
  cmChip.setAttribute("title",cnt);
  cmChip.setAttribute("aria-label",cnt+(items.length-open-fyi?", "+(items.length-open-fyi)+" more":"")+". Open the comments list");
  // Held comments from a reader's recording are the author's to keep or drop: the Comments row says how many, so it shows while any wait.
  const hn=heldList.length,hs=hn?hn+" from a recording":"";
  asksBtn.textContent=(shown?shown+(isAuthor()?" open":"")+(shown===1?" comment":" comments"):"Comments")+(hn?" · "+hs:"");
  asksBtn.setAttribute("aria-label",(shown?shown+" open "+(shown===1?"comment":"comments"):hn?"Comments":"Comments, none open")+(hn?", "+hs+" to keep or drop":"")+", show the list");
  // The author is told what the folder holds that is not shown. A reader is not: it is not theirs to fix.
  const note=document.getElementById("asks-note"),lines=[];
  const bad=revNotes.unreadable+undrawn;
  if(isAuthor()&&bad)lines.push(bad+(bad===1?" review file could not be read and was skipped.":" review files could not be read and were skipped.")+" Run ${CMD} check to see which.");
  if(isAuthor()&&revNotes.unassigned)lines.push(revNotes.unassigned+(revNotes.unassigned===1?" review has":" reviews have")+" no doc field and this folder holds several docs: marked Unassigned below.");
  note.textContent=lines.join(" ");note.hidden=!lines.length;
  // Comments that exist only on this page: the way out is a block to copy or a file to download.
  const mine=asks.filter(a=>a.local&&a.status!=="discarded"),ex=document.getElementById("asks-export");
  ex.hidden=!mine.length;
  if(mine.length){
    document.getElementById("asks-export-say").textContent=mine.length+(mine.length===1?" comment is":" comments are")+" only on this page. Send "+(mine.length===1?"it":"them")+" to the author: copy the block or download the file.";
    document.getElementById("asks-export-text").value=exportText();
    const how=document.getElementById("asks-export-how");
    how.replaceChildren("The author takes "+(mine.length===1?"it":"them")+" in with ",el("code","","${CMD} reviews import "+shq(DOC_ID||"<doc.md>")+" <file>"));
  }
  // Import comments is one Menu row, on the author's own page only.
  {const mi=document.getElementById("mi-import");if(mi)mi.hidden=!impAuthorOn();}
  asksBtn.hidden=!items.length&&!lines.length&&!impAuthorOn()&&!heldList.length;
  // A page with no server (a built copy, or the server gone) says what it cannot do, and offers the export in its place.
  const ro=document.getElementById("asks-ro");
  ro.hidden=serverUp!==false;
  if(serverUp===false)ro.textContent=location.protocol==="http:"?"The server is not answering, so Reply and Resolve are off for now. A comment you write is kept on this page.":"This is a read-only copy: you cannot reply or resolve here. "+(mine.length?"Your own comments are listed below: copy or download them to send to the author.":"To send a comment back, select words in the page, choose Comment, then copy or download it from this list.");
  elBadges(live_);
  elCache=null;
  elRove();
}
function focusAsk(id,quiet){
  const card=document.getElementById("q-"+id);
  if(!card)return;
  if(!quiet&&typeof navTarget==="function")navTarget("a",id);
  let p=card.parentElement?card.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  // A dot, a badge or a list row opens the card and marks its target.
  if(card.dataset.open!==undefined&&qOpenId!==id)qSetOpen(id);
  card.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  card.focus({preventScroll:true});
}
function focusMark(id){
  const m=main.querySelector('mark[data-ask="'+CSS.escape(String(id))+'"]');
  if(m)m.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
}
async function discard(id,btn){
  const mine=asks.find(x=>x.id===id);
  // Never sent anywhere: discarding it just takes it off the page.
  if(mine&&mine.local){asks=asks.filter(x=>x!==mine);localSave();applyAsks();say("Removed");return;}
  btn.disabled=true;
  try{
    await patch(id,{status:"discarded"});
    const a=asks.find(x=>x.id===id);if(a)a.status="discarded";
    applyAsks();say("Deleted");
    const c=document.getElementById("q-"+id),rb=c?c.querySelector(".q-undo"):null;(rb||c||asksPanel).focus({preventScroll:true});
  }catch(err){
    btn.disabled=false;
    const q=btn.closest(".query");
    q.querySelector(".qerr")?.remove();
    q.insertBefore(el("p","qerr","Not discarded: "+err.message),q.querySelector(".q-act"));
  }
}
async function undo(id,btn){
  btn.disabled=true;
  try{
    await patch(id,{status:"pending"});
    const a=asks.find(x=>x.id===id);if(a)a.status="pending";
    applyAsks();say("Restored");
    const c=document.getElementById("q-"+id);if(c)c.focus({preventScroll:true});
  }catch(err){btn.disabled=false;btn.after(" Not restored: "+err.message);}
}

// Accept / Decline a suggested change (the author's own click). One at a time: the flag is set before the first await.
async function sgSettle(action,id,btn){
  if(sgBusy)return;
  sgBusy=true;
  // Only what was on goes off and comes back: an Accept that is off because the text changed stays off after a failed Decline.
  const q=btn.closest(".query"),act=btn.parentElement,btns=[...act.querySelectorAll("button")].filter(b=>!b.disabled);
  btns.forEach(b=>{b.disabled=true;});
  q.querySelectorAll(".qerr").forEach(x=>x.remove());
  const fail=(msg)=>{btns.forEach(b=>{b.disabled=false;});q.insertBefore(el("p","qerr",msg),act);};
  const back=()=>{const c=document.getElementById("q-"+id);if(c)c.focus({preventScroll:true});};
  try{
    // Accept names the text the card showed: an agent may have put a new one in its place since, and that is never accepted unseen.
    const shown=asks.find(x=>x.id===id),after=shown&&shown.suggestion?shown.suggestion.after:"";
    const body=action==="accept"?{id:id,base:typeof AU_BASE==="string"?AU_BASE:"",after:after}:{id:id};
    const r=await fetch("/author/suggest/"+action,{method:"POST",headers:postHdr(),body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));
    if(action==="accept"&&r.status===409&&j&&j.stale===true){
      const a=asks.find(x=>x.id===id);if(a)a.sgStale=true;
      applyAsks();back();say("The text changed since this was suggested. Only Decline is left.");
      return;
    }
    if(!r.ok||!j||j.ok!==true){
      const why=j&&Array.isArray(j.errors)&&j.errors[0]?String(j.errors[0]):(j&&j.error)||("Server said "+r.status);
      fail((action==="accept"?"Not applied: ":"Not declined: ")+why);
      return;
    }
    const i=asks.findIndex(x=>x.id===id),rv=j.review?cleanAsk(j.review):null;
    if(i>=0&&rv)asks[i]=rv;
    if(action==="decline"){applyAsks();back();say("Declined");return;}
    // The text is written. Move the page's hash on, redraw the changed record in place, and look for its new mark.
    if(typeof auSetBase==="function"&&typeof j.base==="string")auSetBase(j.base);
    applyAsks();
    say(j.resolved===false?"Applied, but the comment could not be marked done. Keep or Undo it in the page.":"Applied. Keep or Undo it in the page.");
    if(typeof auDone==="function")await auDone(j,{});else{location.reload();return;}
    applyAsks();
    if(typeof auVerLoad==="function")auVerLoad();
    back();
  }catch(err){fail("Not "+(action==="accept"?"applied":"declined")+": the server is not answering.");}
  finally{sgBusy=false;}
}

/* Wiring */
document.addEventListener("selectionchange",()=>{clearTimeout(selTimer);selTimer=setTimeout(evaluate,coarse.matches?300:120);});
addEventListener("scroll",position,{passive:true});
addEventListener("resize",position);
const keepSelection=(e)=>{if(!e.target.closest("textarea,input.sg-cell"))e.preventDefault();};
pop.addEventListener("mousedown",keepSelection);
pop.addEventListener("pointerdown",keepSelection);
pop.addEventListener("click",(e)=>{
  const b=e.target.closest("button[data-slot]");
  if(!b||b.disabled)return;
  pickSlot(b.dataset.slot);
});
moreForm.addEventListener("submit",(e)=>{e.preventDefault();const t=moreText.value.trim();const q=sg?sgBuild():null;if(t&&(!sg||(q!==null&&!sgNewBad(q.after))))save("comment",t);});
moreText.addEventListener("input",()=>{
  moreReady();
  // A question is something to answer: ticked once, until the writer chooses.
  if(moreMode==="comment"&&!needsTouched&&!needsBox.checked&&moreText.value.includes("?")){needsBox.checked=true;}
});
whoName.addEventListener("input",()=>{whoForm.querySelector(".go").disabled=!whoName.value.trim();});
whoForm.addEventListener("submit",(e)=>{
  e.preventDefault();
  if(!whoName.value.trim())return;
  setMe(whoName.value);
  const then=whoThen;whoThen=null;whoForm.hidden=true;
  if(then)then();
});
askAs.addEventListener("click",(e)=>{
  if(!e.target.closest("button"))return;
  const mode=moreMode;
  showWho(()=>{showMore(mode,1);});
});
document.getElementById("ask-retry").addEventListener("click",async()=>{const c=cur;await probe();if(c){cur=c;showPop();}});
document.addEventListener("pointerdown",(e)=>{
  if(pop.hidden||pop.contains(e.target))return;
  if(popState==="more"||popState==="who"||(cur&&cur.scope==="record"&&!e.target.closest(".ask-rec")))hide();
});
function pickSlot(slot){
  if(slot==="comment")showMore("comment");
  // Simpler and More detail need no words: one click files the note.
  else{const k=ASK_KINDS.find(x=>x.id===slot);if(k&&k.pill&&k.text===false)save(slot,"");}
}
// Keys inside the toolbar: arrows move between actions, Tab leaves it (focus goes back where it came from), and the
// single letters work here and nowhere else, so a letter typed on the page never fires an action.
slotsEl.addEventListener("keydown",(e)=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const all=slotButtons(),at=all.indexOf(e.target.closest("button")),k=e.key;
  if(k==="ArrowRight"||k==="ArrowDown"||k==="ArrowLeft"||k==="ArrowUp"||k==="Home"||k==="End"){
    if(!all.length)return;
    e.preventDefault();
    const to=k==="Home"?0:k==="End"?all.length-1:(Math.max(at,0)+(k==="ArrowRight"||k==="ArrowDown"?1:all.length-1))%all.length;
    slotStop(all[to]);all[to].focus();return;
  }
  if(popState!=="idle"||e.shiftKey)return;
  const hit=ASK_KINDS.find(x=>x.pill&&x.key===k);
  const slot=hit?hit.id:"";
  const btn=slot?slotsEl.querySelector('[data-slot="'+CSS.escape(String(slot))+'"]'):null;
  if(btn&&!btn.disabled&&!btn.hidden){e.preventDefault();pickSlot(slot);}
});
// What Tab can reach in the popup right now: its controls that are shown and enabled, in order.
function popStops(){
  const shown=(n)=>{for(let x=n;x&&x!==pop;x=x.parentElement)if(x.hidden)return false;return true;};
  return [...pop.querySelectorAll("button,input,textarea")].filter(b=>!b.disabled&&shown(b));
}
// Tab and Shift+Tab stay in the popup and go round its controls (the actions, "Check again", a form's fields).
// It is left with Escape, which puts focus back where it came from; Tab never closes it and never drops focus.
pop.addEventListener("keydown",(e)=>{
  if(e.key!=="Tab"||e.ctrlKey||e.metaKey||e.altKey)return;
  const all=popStops();if(!all.length)return;
  e.preventDefault();
  const at=all.indexOf(e.target.closest("button,input,textarea"));
  const to=all[at<0?0:(at+(e.shiftKey?all.length-1:1))%all.length];
  if(slotsEl.contains(to))slotStop(to);
  to.focus();
});
document.addEventListener("keydown",(e)=>{
  if(e.key==="Escape"&&!pop.hidden){hideBack();return;}
  if(e.key==="Escape"&&!asksPanel.hidden){asksClose(true);return;}
  // Cmd/Ctrl+Shift+M: the same row, from the keyboard. On a selection it opens there; on a record's heading row, on the record.
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&(e.key==="m"||e.key==="M")){
    if(pop.hidden){
      evaluate();
      const t0=e.target;
      if(pop.hidden&&t0.matches&&t0.matches(".rec > summary"))openRecordAsk(t0.parentElement,t0);
    }
    if(!pop.hidden&&popState==="idle"){e.preventDefault();if(cur&&!cur.back&&e.target!==document.body&&main.contains(e.target))cur.back=e.target;focusSlots();}
    return;
  }
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const t=e.target;
  const inField=t.closest&&t.closest("input,textarea,select,[contenteditable]");
  if(inField||(t.closest&&t.closest(".pop")))return;
  // With the comments list open, j and k step through its threads.
  if(!asksPanel.hidden&&!e.shiftKey&&(e.key==="j"||e.key==="k")){e.preventDefault();asksStep(e.key==="j"?1:-1);return;}
  // The toolbar is showing (a selection, say) and focus is still in the page, not in something being typed into:
  // Tab goes into the toolbar, once.
  if(e.key==="Tab"&&!e.shiftKey&&!pop.hidden&&popState==="idle"){
    if(cur&&t&&t!==document.body&&main.contains(t))cur.back=t;
    if(focusSlots())e.preventDefault();
    return;
  }
  if(e.key==="a"&&t.matches&&t.matches(".rec > summary")){e.preventDefault();openRecordAsk(t.parentElement,t);return;}
  // On the open card, with focus in it and not in a text box: a accepts its suggestion, d declines it. The same presses as
  // the two buttons, a person's own key only (never a scripted one, never a held key repeating), and nowhere else on the page.
  if((e.key==="a"||e.key==="d")&&!e.shiftKey&&!e.repeat&&e.isTrusted&&qOpenId){
    const c=t.closest?t.closest(".query"):null;
    if(!c||c.id!=="q-"+qOpenId||c.dataset.open!=="1")return;
    const b=c.querySelector(e.key==="a"?".q-act .q-accept":".q-act .q-decline");
    if(!b)return;
    e.preventDefault();
    if(b.disabled){if(e.key==="a"&&!sgBusy)say("Text changed since this was suggested. Accept is off.");return;}
    sgSettle(e.key==="a"?"accept":"decline",b.dataset.askId,b);
  }
});
main.addEventListener("click",(e)=>{
  const t=e.target;
  const ak=t.closest("a[data-ask-key]");
  if(ak){e.preventDefault();focusAsk(ak.dataset.askKey);return;}
  // The card's one line opens it (and marks what it is about); the same line closes it. The count line spreads a folded stack.
  const tg=t.closest(".q-tg");
  if(tg){
    const c=tg.closest(".query"),id=c.id.slice(2),open=qOpenId!==id;
    qSetOpen(open?id:null);
    if(open){const a=asks.find(x=>x.id===id);if(a)qReveal(a,true);}
    return;
  }
  const qc=t.closest(".q-count");
  if(qc){qSpreadFlip(qc.parentElement);return;}
  const ct=t.closest("button[data-cite]");
  if(ct){flashRecord(ct.dataset.cite,ct);return;}
  // Accept is the author's own press: a click made by script (not by a person) changes nothing.
  const sa=t.closest(".q-accept");
  if(sa){if(e.isTrusted&&!sa.disabled)sgSettle("accept",sa.dataset.askId,sa);return;}
  const sd=t.closest(".q-decline");
  if(sd){sgSettle("decline",sd.dataset.askId,sd);return;}
  const sm=t.closest(".sg-more");
  if(sm){
    const w=sm.closest(".sg"),open=w.dataset.open!=="1";
    w.dataset.open=open?"1":"0";sm.setAttribute("aria-expanded",String(open));sm.textContent=open?"Show less":sm.dataset.all;return;
  }
  const rp=t.closest(".q-reply");
  if(rp){openReply(rp.dataset.askId,rp);return;}
  const fy=t.closest(".q-fyi");
  if(fy){asksFyi(fy.dataset.askId,fy.dataset.fyi==="1",fy);return;}
  const rs=t.closest(".q-resolve");
  if(rs){setStatus(rs.dataset.askId,rs.textContent==="Reopen"?"pending":"resolved",rs);return;}
  const dis=t.closest(".q-discard");
  if(dis){discard(dis.dataset.askId,dis);return;}
  const un=t.closest(".q-undo");
  if(un){undo(un.dataset.askId,un);return;}
  const ar=t.closest(".ask-rec");
  if(ar){openRecordAsk(ar.closest("[data-record-id]"),ar);return;}
  const m=t.closest("mark[data-ask]");
  if(m){const sel=getSelection();if(!sel||sel.isCollapsed)focusAsk(m.dataset.ask);}
});
asksList.addEventListener("click",(e)=>{
  const t=e.target;
  const g=t.closest("a[data-jump-ask]");
  if(g){
    e.preventDefault();
    const id=g.dataset.jumpAsk,was=asksCurId===id;
    // A phone shows the list as a sheet over the page. The first tap opens the card in the sheet (reply, Resolve); a tap
    // on the open card closes the sheet and goes to its place in the page. Wider, the list stays and the page moves.
    asksMarkCur(id);
    if(narrow()){
      if(was){asksClose(false);focusAsk(id);return;}
      const a0=asks.find(x=>x.id===id);if(a0)askShow(a0);
      return;
    }
    // Wider, the list stays. The page goes to the card (and the address names it), and the words it is about flash.
    focusAsk(id);const a=asks.find(x=>x.id===id);if(a)askShow(a,true);
    // Focus stays on the row, as it does with j and k, so Tab goes on into the open card's reply box.
    if(asksList.contains(g))g.focus({preventScroll:true});
    return;
  }
  const rs=t.closest(".ai-resolve");
  if(rs){asksStatus(rs.dataset.askId,rs.textContent==="Reopen"?"pending":"resolved",rs);return;}
  const un=t.closest(".ai-undo");
  if(un){undo(un.dataset.askId,un);return;}
  const fy=t.closest(".ai-fyi-btn");
  if(fy){asksFyi(fy.dataset.askId,fy.dataset.fyi==="1",fy);return;}
  // A press anywhere else on a card (its words, its thread) opens it too. Selecting text in it does not.
  const li=t.closest("li[data-id]");
  if(!li||li.dataset.id===asksCurId||t.closest("button,a,input,textarea,select,summary,label"))return;
  const sel=getSelection();if(sel&&!sel.isCollapsed)return;
  asksMarkCur(li.dataset.id);
});
asksList.addEventListener("submit",(e)=>{
  const f=e.target.closest&&e.target.closest("form.ai-form");if(!f)return;
  e.preventDefault();asksSend(f);
});
asksList.addEventListener("keydown",(e)=>{
  if(e.key!=="Enter"||e.isComposing||!(e.ctrlKey||e.metaKey))return;
  const f=e.target.closest&&e.target.closest("form.ai-form");if(!f||!e.target.closest("textarea"))return;
  // Ctrl or Cmd + Enter sends. With Alt (Option on a Mac) as well, it sends and resolves the thread.
  e.preventDefault();asksSend(f,e.altKey);
});
asksBtn.addEventListener("click",()=>{if(asksPanel.hidden)asksOpen(asksBtn);else asksClose(true);});
cmChip.addEventListener("click",()=>{if(asksPanel.hidden)asksOpen(cmChip);else asksClose(true);});
document.getElementById("asks-filter").addEventListener("click",(e)=>{
  const b=e.target.closest("button[data-f]");if(!b)return;
  asksFilter=b.dataset.f;asksApplyFilter();
});
document.getElementById("asks-mine").addEventListener("click",()=>{asksMine=!asksMine;asksApplyFilter();});
document.getElementById("asks-sec").addEventListener("change",(e)=>{asksSec=e.target.value;asksApplyFilter();});
document.getElementById("asks-sort").addEventListener("change",(e)=>{asksSort=e.target.value==="new"?"new":"doc";asksOrder();asksApplyFilter();});
document.getElementById("asks-ftog").addEventListener("click",(e)=>{const b=e.currentTarget;b.setAttribute("aria-expanded",String(b.getAttribute("aria-expanded")!=="true"));asksApplyFilter();});
asksApplyFilter();
asksPanel.querySelector(".ap-close").addEventListener("click",()=>asksClose(true));
asksPanel.querySelector(".ap-copy").addEventListener("click",async(e)=>{
  const ta=document.getElementById("asks-export-text"),b=e.target.closest("button");
  let ok=false;
  try{await navigator.clipboard.writeText(ta.value);ok=true;}catch(err){
    // No clipboard access (some browsers on a file opened from disk): select the block so Copy is one keystroke away.
    try{ta.focus();if(typeof ta.select==="function")ta.select();ok=document.execCommand("copy");}catch(e2){}
  }
  b.textContent=ok?"Copied":"Select the text below and copy it";
  say(ok?"Copied":"Could not copy. The text below is selected: copy it by hand.");
  setTimeout(()=>{b.textContent="Copy";},2000);
});
// Import comments (author mode only): the file is read here, sent to the author server for a preview that writes
// nothing, and applied only on a second click. Its words are shown as text, never as markup.
const impBox=document.getElementById("asks-import"),impFile=document.getElementById("imp-file"),impPrev=document.getElementById("imp-prev");
const impSum=document.getElementById("imp-sum"),impList=document.getElementById("imp-list");
const IMP_MAX=6*1024*1024;
let impData=null,impForce=false;
// The block is in the panel only while there is a preview or a result to read: the way in is the Menu's Import comments.
function impShow(){if(!impBox)return;impBox.hidden=false;if(asksPanel.hidden)asksOpen(document.getElementById("more-btn"));}
function impReset(){const ap=impBox&&impBox.querySelector(".imp-apply");if(ap)ap.disabled=false;impData=null;impForce=false;impPrev.hidden=true;if(impBox)impBox.hidden=true;impList.replaceChildren();impSum.textContent="";impFile.value="";}
function impAuthorOn(){return isAuthor()&&location.protocol==="http:"&&typeof AU_TOKEN==="string"&&!!AU_TOKEN;}
async function impPost(dry,force){
  const r=await fetch("/author/import",{method:"POST",headers:Object.assign({[AU_HDR]:AU_TOKEN},JSON_HDR),body:JSON.stringify({export:impData,dry:dry,force:!!force})});
  let j=null;try{j=await r.json();}catch(e){}
  if(!r.ok&&!(j&&j.errors))throw new Error((j&&j.error)||("status "+r.status));
  return {ok:r.ok,body:j||{}};
}
function impFail(lines,force){
  impPrev.hidden=false;impShow();impList.replaceChildren();
  impSum.className="imp-err";impSum.textContent="Nothing was imported. "+lines.slice(0,3).join(" ");
  const ap=impBox.querySelector(".imp-apply");ap.hidden=!force;ap.disabled=false;ap.textContent="Import anyway";
  say("The file could not be imported");
}
async function impLoad(f){
  impReset();
  if(!f)return;
  if(f.size>IMP_MAX){impData=null;impFail(["That file is over 6 MB. Import it from a terminal with ${CMD} reviews import <doc.md> <file.json>."],false);return;}
  let text="";
  try{text=await f.text();}catch(e){impFail(["The file could not be read."],false);return;}
  try{impData=JSON.parse(text.replace(/^\uFEFF/,""));}catch(e){impData=null;impFail(["That is not a JSON file."],false);return;}
  if(!impData||typeof impData!=="object"){impData=null;impFail(["That is not a comments file."],false);return;}
  await impPreview(false);
}
async function impPreview(force){
  impSum.className="";impBox.querySelector(".imp-apply").textContent="Apply";impBox.querySelector(".imp-apply").hidden=false;
  let res;
  try{res=await impPost(true,force);}catch(e){impFail(["The server did not answer: "+e.message],false);return;}
  if(!res.ok){impFail(Array.isArray(res.body.errors)?res.body.errors.map(x=>String(x).slice(0,300)):["Refused."],!!res.body.force);return;}
  const b=res.body,items=Array.isArray(b.items)?b.items:[];
  impPrev.hidden=false;impShow();impList.replaceChildren();
  const names=(Array.isArray(b.authors)?b.authors:[]).join(", ");
  impSum.textContent=b.count?(b.count+(b.count===1?" new comment":" new comments")+" from "+names+(b.duplicates?". "+b.duplicates+" already imported, skipped":"")+(b.stale?". "+b.stale+" written on an earlier version of the record":"")+(b.skipped?". "+b.skipped+(b.skipped===1?" ask":" asks")+" left out: only comments are imported":"")+"."):"Nothing new: "+(b.duplicates||0)+" already imported.";
  items.slice(0,50).forEach(it=>{
    const li=el("li"),w=fmtWhen(it.created||"",Date.now());
    li.append(el("span","imp-by",it.reader||"No name"),el("span","imp-on"," on "+(it.element||it.recordId)+(w?", "+w.abs:"")),el("span","imp-t",it.text||it.quote||""));
    impList.append(li);
  });
  if(items.length>50)impList.append(el("li","imp-on","and "+(items.length-50)+" more"));
  const apply=impBox.querySelector(".imp-apply");apply.disabled=!b.count;
  impForce=!!force;
  say(b.count?b.count+" comments ready to import":"Nothing new to import");
}
async function impApply(){
  const apply=impBox.querySelector(".imp-apply");apply.disabled=true;
  const force=impForce;
  if(!impData||impPrev.hidden)return;
  if(impSum.className==="imp-err"){await impPreview(true);return;}
  try{
    const res=await impPost(false,force);
    if(!res.ok){
      const k=res.body.imported||0;
      if(k>0){
        // Some were written before the failure: the list is refreshed and the author is told how many.
        impReset();await probe();
        impPrev.hidden=false;impShow();impSum.className="imp-err";apply.hidden=true;
        impSum.textContent=k+" of "+(res.body.total||k)+" imported. Import the file again for the rest.";
        impSum.tabIndex=-1;impSum.focus({preventScroll:true});
        say(impSum.textContent);return;
      }
      impFail(Array.isArray(res.body.errors)?res.body.errors:["Refused."],false);return;
    }
    const n=res.body.imported||0;
    impReset();
    await probe();
    impPrev.hidden=false;impShow();impSum.className="";impSum.textContent="Imported "+n+(n===1?" comment.":" comments.");apply.hidden=true;
    // The button that was pressed is gone: focus goes to the result, which is announced.
    impSum.tabIndex=-1;impSum.focus({preventScroll:true});
    say("Imported "+n+(n===1?" comment":" comments"));
  }catch(e){apply.disabled=false;impFail(["Not imported: "+e.message],false);}
}
if(impBox){
  // The Menu row opens the file picker; the Menu closes itself. The preview then shows at the top of the comments panel.
  const impMi=document.getElementById("mi-import");
  if(impMi)impMi.addEventListener("click",()=>{if(impAuthorOn())impFile.click();});
  impFile.addEventListener("change",()=>{impLoad(impFile.files&&impFile.files[0]);});
  impBox.querySelector(".imp-apply").addEventListener("click",impApply);
  impBox.querySelector(".imp-cancel").addEventListener("click",()=>{impReset();say("Import cancelled");(document.getElementById("asks-h")||asksPanel).focus({preventScroll:true});});
  // A file dropped anywhere on the open panel is taken in the same way.
  ["dragenter","dragover"].forEach(t=>asksPanel.addEventListener(t,(e)=>{if(!impAuthorOn())return;e.preventDefault();asksPanel.dataset.drag="1";}));
  ["dragleave","drop"].forEach(t=>asksPanel.addEventListener(t,(e)=>{if(!impAuthorOn())return;e.preventDefault();delete asksPanel.dataset.drag;}));
  asksPanel.addEventListener("drop",(e)=>{if(!impAuthorOn())return;const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)impLoad(f);});
}
// ---- Reader Record P5: comments placed from a reader's recording wait here, for the author only, until each is kept or dropped. One group
// per recording ("From Mara's recording"); each item says what it is on, the words, the m:ss that opens what was said and seen then (the
// agent card's fold-out), and Keep and Drop. Keep makes it that reader's comment on the page; Drop removes it (it was never shown to anyone).
const heldBox=document.getElementById("asks-held");
async function heldLoad(){
  if(!heldBox||!impAuthorOn())return;
  try{
    const r=await fetch("/author/held",{headers:Object.assign({[AU_HDR]:AU_TOKEN},DOC_HDR),cache:"no-store"});
    if(!r.ok)return;
    const j=await r.json();
    heldList=(Array.isArray(j.held)?j.held:[]).map(cleanAsk).filter(a=>a&&a.kind==="comment"&&a.from);
  }catch(e){return;}
  heldPaint();
  // The redraw replaces every card. An open reply form goes back with what was typed in it: a reply put back after a
  // reload (restoreDraft runs before this answer lands), or one being written when it does.
  const keep=[],was=document.activeElement;
  main.querySelectorAll(".query .reply-form").forEach(f=>{const ta=f.querySelector("textarea"),q=f.closest(".query");if(ta&&q)keep.push({id:q.id.slice(2),text:ta.value,focus:!!(was&&f.contains(was))});});
  applyAsks();
  keep.forEach(k=>{
    const card=document.getElementById("q-"+k.id),btn=card?card.querySelector(".q-reply"):null;
    if(!btn)return;
    openReply(k.id,btn,!k.focus);
    const f=card.querySelector(".reply-form"),ta=f?f.querySelector("textarea"):null;
    if(!ta)return;
    ta.value=k.text;
    const go=f.querySelector(".go");if(go)go.disabled=!(k.text.trim()&&(me()||false));
  });
}
// What a held comment is on, said in the panel, away from the page: the words or the part, and always which record (its title, or its first words) and section.
function heldAbout(a){
  const rec=findRec(a.anchor.recordId);
  if(!rec)return "a record no longer in this doc";
  const sm=[...rec.children].find(c=>c.tagName==="SUMMARY"),t=sm?sm.querySelector(".rtitle"):null,b=rec.querySelector(".body");
  const cut=(x,n)=>{x=x.replace(/\s+/g," ").trim();return x.length>n?x.slice(0,n-3)+"...":x;};
  const name=t&&t.textContent.trim()?cut(t.textContent,48):b&&b.textContent.trim()?"“"+cut(b.textContent,40)+"”":a.anchor.recordId;
  const sec=rec.closest(".doc-section"),h=sec?sec.querySelector("h2"):null,where=name+(h?" · "+cut(h.textContent,40):"");
  if(a.anchor.element){const q0=elFor(a).shown;return (q0?elLabel(q0):"a part of a drawing")+" in "+where;}
  return a.anchor.quote?"“"+cut(a.anchor.quote,40)+"” in "+where:where;
}
function heldPaint(focusId){
  if(!heldBox)return;
  heldBox.replaceChildren();
  heldBox.hidden=!heldList.length;
  if(!heldList.length)return;
  const groups=new Map();
  for(const a of heldList){const k=a.from.walkthrough;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a);}
  const names=[...groups.values()].map(g=>g[0].reader||"A reader");
  for(const [wt,list] of groups){
    list.sort((x,y)=>x.from.t-y.from.t);
    const who=list[0].reader||"A reader",g=el("div","held-g");
    // Two recordings by the same reader are told apart by when they were made.
    const w=names.filter(n=>n===who).length>1?fmtWhen(list[0].created||"",Date.now()):null;
    g.append(el("h3","","From "+(list[0].reader?who+"'s":"a reader's")+" recording"+(w?", "+w.abs:"")));
    const ul=el("ul");
    list.forEach((a,i)=>{
      const li=el("li","held-i");li.dataset.heldId=a.id;
      const on=el("span","imp-on","On "+heldAbout(a));
      if(a.fyi===true)on.append(" ",el("span","ai-fyi","FYI"));
      li.append(on,el("p","held-t",a.text));
      if(typeof agTs==="function"){
        const t=a.from.t,nx=list.slice(i+1).find(b=>b.from.t>t);
        agTs(li,wt,{s:t,to:nx?Math.min(nx.from.t,t+AG_SPAN):t+AG_SPAN,end:false,pre:"",time:agFmt(t*1000),rest:"",who:a.reader||"The reader"});
      }
      const act=el("div","imp-act");
      const k=el("button","held-keep","Keep"),d=el("button","imp-cancel held-drop","Drop");
      k.type="button";d.type="button";
      k.setAttribute("aria-label","Keep "+(a.reader||"the reader")+"'s comment: "+a.text.slice(0,80));
      d.setAttribute("aria-label","Drop "+(a.reader||"the reader")+"'s comment: "+a.text.slice(0,80));
      k.addEventListener("click",()=>{heldAct(a,"keep",k);});
      d.addEventListener("click",()=>{heldAct(a,"drop",d);});
      act.append(k,d);li.append(act);ul.append(li);
    });
    g.append(ul);heldBox.append(g);
  }
  if(focusId){const b=heldBox.querySelector('li[data-held-id="'+CSS.escape(focusId)+'"] .held-keep');(b||document.getElementById("asks-h")||asksPanel).focus({preventScroll:true});}
}
async function heldAct(a,action,btn){
  const row=btn.closest("li"),acts=row?row.querySelectorAll(".imp-act button"):[];
  acts.forEach(b=>{b.disabled=true;});
  let ok=false,err="";
  try{
    const r=await fetch("/author/held/"+encodeURIComponent(a.id),{method:"POST",headers:Object.assign({[AU_HDR]:AU_TOKEN},DOC_HDR,JSON_HDR),body:JSON.stringify({action:action})});
    const j=await r.json().catch(()=>({}));
    ok=r.ok||r.status===404;err=j.error||("Server said "+r.status);
  }catch(e){err=e.message;}
  if(!ok){acts.forEach(b=>{b.disabled=false;});say((action==="keep"?"Not kept: ":"Not dropped: ")+err);return;}
  // Focus goes to the next one still waiting (or the panel's heading), never to a button that is gone.
  const i=heldList.indexOf(a),next=heldList[i+1]||heldList[i-1];
  heldList=heldList.filter(x=>x.id!==a.id);
  heldPaint(next&&next.id);
  if(!next)(document.getElementById("asks-h")||asksPanel).focus({preventScroll:true});
  say(action==="keep"?"Kept. It is on the page as "+(a.reader||"the reader")+"'s comment.":"Dropped.");
  if(action==="keep")await probe();else applyAsks();
}
asksPanel.querySelector(".ap-download").addEventListener("click",()=>{
  const url=URL.createObjectURL(new Blob([document.getElementById("asks-export-text").value],{type:"application/json"}));
  const a=document.createElement("a");
  a.href=url;a.setAttribute("download",exportName());
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  say("Downloaded");
});
asksPanel.addEventListener("keydown",(e)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();asksClose(true);}});
document.addEventListener("pointerdown",(e)=>{
  if(asksPanel.hidden||asksPanel.contains(e.target)||(e.target.closest&&e.target.closest("#asks-btn,#cm-chip")))return;
  asksClose(false);
});
addEventListener("resize",asksPlace);
// A reload by accident keeps a half-written comment or reply too.
addEventListener("pagehide",()=>stashDraft());
// Back from the back/forward cache: the page is as it was left, text and all. The stash made on the way out has done
// its job and goes, and the next time the page is left it is stashed afresh.
addEventListener("pageshow",(e)=>{
  if(!e||!e.persisted)return;
  draftDone=false;
  try{sessionStorage.removeItem(DRAFT_KEY);}catch(err){}
});
`;

export function askScript(): string {
  return `${coreSource()}\n${ASK_CLIENT}\n${ELEMENTS_SCRIPT}`;
}
