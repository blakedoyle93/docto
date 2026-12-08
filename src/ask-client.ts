import { ASK_KINDS, coreSource } from "./ask-core.js";
import { escapeHtml } from "./render.js";
import { ELEMENTS_SCRIPT } from "./elements.js";
import { CMD, DOC_HEADER, META_DOC, META_DOC_KEY, META_DOC_TITLE, STORAGE_PREFIX, SAVED_ID } from "./brand.js";

/** Markup for the popup and live region, built from the ask kind registry. The "n asks" list is added in the bar. */
export function askHtml(simple = false): string {
  // The calm view keeps one action on a highlight: Comment. Explain, Diagram and Evidence ask the author's AI.
  const pill = ASK_KINDS.filter((k) => k.pill && (!k.stub || k.text) && (!simple || k.id === "comment"))
    .map(
      (k) =>
        `<button type="button" data-slot="${escapeHtml(k.id)}"${k.key ? ` aria-keyshortcuts="${escapeHtml(k.key)}"` : ""}>${escapeHtml(k.label)}</button>`,
    )
    .join("\n");
  // Everything not in the pill goes under More: non-pill live kinds, then stubs.
  const rest = ASK_KINDS.filter((k) => !k.pill);
  const more = (list: typeof rest) =>
    list.map((k) => `<button type="button" data-slot="${escapeHtml(k.id)}">${escapeHtml(k.label)}</button>`).join("\n");
  const live = rest.filter((k) => !k.stub);
  const stubs = rest.filter((k) => k.stub);
  return `<div class="pop" id="ask-pop" role="group" aria-label="Ask about this text" hidden>
<div class="slots" role="toolbar" aria-label="Actions" aria-orientation="horizontal">
${pill}
${simple ? "" : `<button type="button" data-slot="more" aria-keyshortcuts="m">More</button>`}
</div>
<p class="pop-hint" id="ask-hint" hidden>Questions need <code>${CMD} serve</code>. Comments work here: write one, then send it to the author from the list.</p>
<form class="more who" id="ask-who" hidden>
<label for="ask-name">Your name</label>
<input id="ask-name" type="text" maxlength="64" autocomplete="name">
<p class="who-h">Shown with your comments and questions. Remembered on this device.</p>
<button class="go" type="submit" disabled>Continue</button>
</form>
<form class="more" id="ask-more" hidden>
<p class="ask-chip" id="ask-chip" hidden></p>
<p class="ask-as" id="ask-as" hidden></p>
<label for="ask-text" id="ask-label">Ask something else</label>
<textarea id="ask-text" rows="3" maxlength="2000"></textarea>
<label class="ask-needs" id="ask-needs-l" hidden><input type="checkbox" id="ask-needs"><span>Needs a reply or action</span></label>
<p class="ask-needs-h" id="ask-needs-h" hidden></p>
<button class="go" type="submit" disabled>Ask</button>
${!simple && live.length ? `<div class="stubs">\n${more(live)}\n</div>` : ""}
${!simple && stubs.length ? `<p class="stubs-h">Saved for the author</p>\n<div class="stubs">\n${more(stubs)}\n</div>` : ""}
</form>
<div class="msg" id="ask-msg" role="alert" hidden><p></p><button type="button" id="ask-retry">Check again</button></div>
</div>
<aside class="asks-panel" id="asks-panel" role="dialog" aria-label="Asks and comments" tabindex="-1" hidden>
<div class="ap-head"><h2 id="asks-h">Asks and comments</h2><button type="button" class="ap-next" id="asks-next">Next unresolved</button><button type="button" class="ap-close">Close</button></div>
<div class="ap-filter" id="asks-filter" role="group" aria-label="Show">
<button type="button" data-f="open" aria-pressed="true">Needs action</button><button type="button" data-f="fyi" aria-pressed="false">FYI</button><button type="button" data-f="resolved" aria-pressed="false">Resolved</button><button type="button" data-f="all" aria-pressed="false">All</button>
</div>
<div class="ap-tools" id="asks-tools">
<button type="button" class="ap-mine" id="asks-mine" aria-pressed="false">Mine</button>
<select id="asks-sec" aria-label="Section"><option value="">All sections</option></select>
<select id="asks-sort" aria-label="Sort by"><option value="doc">Document order</option><option value="new">Newest first</option></select>
</div>
<p class="ap-keys" id="asks-keys">Keys: j next, k previous.</p>
<p class="ap-ro" id="asks-ro" hidden></p>
<p class="ap-note" id="asks-note" hidden></p>
<section class="ap-import" id="asks-import" aria-labelledby="imp-h" hidden>
<h3 id="imp-h">Import comments</h3>
<p class="imp-say" id="imp-say">Take in the comments file a colleague sent back. You see what it holds before anything is saved.</p>
<div class="imp-act"><button type="button" class="imp-pick">Import comments</button><span class="imp-drop">or drop the file here</span></div>
<input type="file" id="imp-file" accept=".json,application/json" class="vh" tabindex="-1" aria-label="Comments file">
<div class="imp-prev" id="imp-prev" hidden>
<p id="imp-sum" role="status"></p>
<ul id="imp-list"></ul>
<div class="imp-act"><button type="button" class="imp-apply">Apply</button><button type="button" class="imp-cancel">Cancel</button></div>
</div>
</section>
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
<p class="vh" id="live" role="status" aria-live="polite"></p>`;
}

export const ASK_CSS = `
/* Ask flow: inverse pill, pencil cards */
.pop{position:fixed;z-index:20;left:var(--px,0);top:var(--py,0);width:max-content;max-width:calc(100vw - 16px);background:var(--ink);color:var(--paper);border-radius:var(--r);box-shadow:var(--shadow);font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em;overflow-wrap:normal}
.pop button{font:inherit;letter-spacing:inherit;color:inherit;background:none;border:0;cursor:pointer;min-height:44px;min-width:44px;padding:0 14px}
/* The popup is an ink fill, so the ring is paper (17:1 on it in both themes). A button with no fill of its own wears the ring inside; a control with a paper fill of its own wears it outside, on the ink around it. */
.pop button:focus-visible{outline:3px solid var(--paper);outline-offset:-3px;box-shadow:none}
.pop .go:focus-visible,.pop input:focus-visible,.pop textarea:focus-visible{outline:3px solid var(--paper);outline-offset:2px;box-shadow:none}
.pop button:disabled{opacity:.55;cursor:default}
/* A label is never broken: on a narrow window whole buttons go to a second row. */
.slots{display:flex;flex-wrap:wrap}
.slots button{flex:1 0 auto;min-width:64px;white-space:nowrap}
.slots button+button{box-shadow:-1px 0 0 color-mix(in oklch,var(--paper) 30%,transparent)}
.slots button+button:focus-visible{box-shadow:none}
.slots button:not(:disabled):hover,.stubs button:not(:disabled):hover{background:var(--blue);color:var(--paper)}
.more{display:block;padding:12px;width:min(340px,calc(100vw - 16px))}
.more[hidden]{display:none}
.more label{display:block;margin-bottom:6px}
.more input[type=text]{width:100%;min-height:44px;font:500 var(--t2)/1.4 var(--sans);padding:8px;background:var(--paper);color:var(--ink);border:1px solid var(--paper);border-radius:var(--r)}
.who-h,.ask-as{margin:6px 0 0;font-weight:500;color:color-mix(in oklch,var(--paper) 80%,transparent)}
.ask-as{margin:0 0 8px}
.pop .ask-as button{min-height:24px;min-width:0;padding:0 2px;text-decoration:underline;text-underline-offset:.2em}
.more textarea{width:100%;resize:vertical;font:500 var(--t2)/1.4 var(--sans);padding:8px;background:var(--paper);color:var(--ink);border:1px solid var(--paper);border-radius:var(--r)}
.more .go{display:block;margin:8px 0 0;background:var(--paper);color:var(--ink);border-radius:var(--r)}
.more .go:disabled{opacity:.55}
.stubs-h{margin:12px 0 0;font-weight:500;color:color-mix(in oklch,var(--paper) 75%,transparent)}
.stubs{display:flex;flex-direction:column;margin:0 -12px -12px}
.stubs button{text-align:left;font-weight:500;padding:0 12px}
.msg{padding:10px 14px 4px}
.msg p{margin:0 0 4px;font-weight:500}
.msg button{padding:0;min-width:0;text-decoration:underline;text-underline-offset:.2em}
.slots[hidden],.msg[hidden]{display:none}
.pop-hint{margin:0;padding:8px 14px 10px;max-width:420px;font-weight:500;border-top:1px solid color-mix(in oklch,var(--paper) 30%,transparent)}
.pop-hint code{font:600 .95em ui-monospace,Menlo,monospace;white-space:nowrap}
.query[data-state="local"]{border-top-style:dashed}
@media (pointer:coarse){
.pop{left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;border-radius:0;padding-bottom:env(safe-area-inset-bottom)}
.slots button{flex:1 0 auto;min-height:48px}
.pop-hint{max-width:none}
.more{width:auto}
}
.rec-foot{display:flex;min-height:0}
.ask-rec{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--graphite);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.ask-rec:hover{color:var(--ink)}
@media (hover:hover){.rec:not(:hover):not(:focus-within) .ask-rec{opacity:0}}
mark[data-ask]{cursor:pointer}
.query{margin:10px 0 6px 24px;scroll-margin-top:40px;font-family:var(--sans)}
.query:focus-visible{outline:2px solid var(--blue);outline-offset:4px}
.query header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font:700 var(--t1)/1.4 var(--sans);text-transform:uppercase;letter-spacing:.08em}
.query .key{margin-left:0}
.q-meta{display:inline-flex;flex-wrap:wrap;gap:0 8px;align-items:baseline;font:500 var(--t1)/1.4 var(--sans);text-transform:none;letter-spacing:0;color:var(--graphite)}
.q-meta .q-by{font-weight:700;color:var(--ink)}
.query header .q-meta{flex-basis:100%}
.query .qreply .q-meta{display:flex}
.query .reply-form input[type=text]{width:100%;box-sizing:border-box;min-height:44px;font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);padding:8px}
.query .reply-as{margin:0;color:var(--graphite)}
.query .qquote{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:44px;max-width:100%;margin:4px 0 0;padding:4px 0;background:none;border:0;text-align:left;font:italic 400 var(--t2)/1.4 var(--serif);color:var(--graphite);cursor:pointer}
.query[data-state="outdated"] .qquote{text-decoration:line-through}
.query[data-state="outdated"]{border-top-color:var(--red)}
.query p{margin:4px 0 0}
.query .qnote{color:var(--graphite)}
.query .qerr{color:var(--red)}
.query .prec{margin:8px 0 0}
.query .prec[data-status="flagged"]{border-left:2px solid var(--red);padding-left:8px}
.query .ptype{margin:0;font:700 var(--t1)/1.4 var(--sans);text-transform:uppercase;letter-spacing:.08em;color:var(--graphite)}
.query .pbody{margin:2px 0 0}
.query .psrc{margin:6px 0 0;padding:6px 8px;border:1px dashed var(--graphite);font:500 var(--t2)/1.4 var(--sans);white-space:pre-wrap}
.query[data-state="approved"] .psrc{border-style:solid;border-color:var(--ink)}
.query .cites{margin:4px 0 0;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.query .cite{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--blue);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.query[data-state="approved"] .cite{color:var(--ink)}
.query .cite:disabled{color:var(--graphite);cursor:default}
.query .q-approve{color:var(--blue)}
.query .thread{margin:8px 0 0;border-left:2px solid var(--ink);padding-left:8px}
.query .qreply{margin:0 0 6px;white-space:pre-wrap}
.query .reply-form{margin:8px 0 0;display:grid;gap:6px;font:500 var(--t2)/1.4 var(--sans)}
.query .reply-form textarea{width:100%;box-sizing:border-box;font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);padding:8px}
.query .reply-form .go{justify-self:start;min-height:44px;padding:0 14px;font:700 var(--t2)/1 var(--sans);background:var(--ink);color:var(--paper);border:0;border-radius:var(--r);cursor:pointer}
.query .reply-form .go:disabled{opacity:.55;cursor:default}
.query[data-state="resolved"] .qquote,.query[data-state="resolved"] .qtext{color:var(--graphite)}
.rec.flash{background:var(--blue-tint);transition:background-color .6s}
.query .q-act{margin-top:2px}
.q-act button,.query-note button,.query .cite{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.q-act button:disabled{opacity:.55;cursor:default}
.query-note{margin:6px 0 0 24px;font:500 var(--t2)/1.4 var(--sans);color:var(--graphite)}
.jump li{display:block}
/* The asks list: a panel of its own under the header, at the right; a sheet from the bottom on a phone. Never inside the header. */
.asks-btn{white-space:nowrap}
.asks-btn[aria-expanded="true"]{background:var(--brand);color:var(--paper)}
.asks-panel{position:fixed;z-index:15;top:var(--ap-top,65px);inset-inline-end:0;bottom:0;width:min(400px,100vw);display:flex;flex-direction:column;background:var(--paper);border-inline-start:1px solid var(--ink);box-shadow:var(--shadow);font:500 var(--t2)/1.4 var(--sans);overflow-wrap:anywhere}
.asks-panel:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.ap-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px;padding-inline-start:16px;border-bottom:1px solid var(--hair)}
.ap-head h2{margin:0;min-width:0;font:700 var(--t2)/1.2 var(--sans);letter-spacing:.03em}
.ap-close{min-height:44px;min-width:44px;padding:0 10px;background:none;border:0;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.ap-filter{flex:none;display:flex;gap:0;padding:8px 16px;border-bottom:1px solid var(--hair)}
.ap-filter button{flex:1 1 0;min-width:0;min-height:44px;padding:4px 6px;background:transparent;color:var(--ink);border:1px solid var(--ink);font:700 var(--t1)/1.15 var(--sans);letter-spacing:.02em;cursor:pointer}
.ap-filter button+button{border-inline-start:0}
.ap-filter button:first-child{border-start-start-radius:var(--r);border-end-start-radius:var(--r)}.ap-filter button:last-child{border-start-end-radius:var(--r);border-end-end-radius:var(--r)}
.ap-filter button[aria-pressed="true"]{background:var(--brand);color:var(--paper)}
.ap-empty{margin:0;padding:16px;color:var(--graphite)}
.ap-export{flex:none;display:grid;gap:8px;padding:10px 16px;border-bottom:1px solid var(--hair);background:var(--hair-soft)}
.ap-export p{margin:0}
.ap-export-act{display:flex;flex-wrap:wrap;gap:8px}
.ap-export-act button{min-height:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.ap-export-act .ap-download{background:transparent;color:var(--ink)}
.ap-export textarea{width:100%;box-sizing:border-box;resize:vertical;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t1)/1.4 ui-monospace,Menlo,monospace}
.ap-export-how{font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
.ap-export-how code{font:600 1em ui-monospace,Menlo,monospace;color:var(--ink)}
.ap-note{flex:none;margin:0;padding:8px 16px;border-bottom:1px solid var(--hair);border-inline-start:3px solid var(--red);font:500 var(--t1)/1.4 var(--sans);color:var(--ink)}
#asks-list{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}
#asks-list li{display:block;border-bottom:1px solid var(--hair)}
#asks-list .ai{display:grid;gap:4px;min-height:44px;padding:12px 16px 6px;color:var(--ink);text-decoration:none}
#asks-list a.ai:hover{background:var(--blue-tint)}
#asks-list a.ai:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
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
.ap-import h3{margin:0;font:700 var(--t2)/1.2 var(--sans);letter-spacing:.03em}
.ap-import p{margin:0;font:500 var(--t1)/1.4 var(--sans)}
.imp-act{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.imp-act button{min-height:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.imp-act .imp-cancel{background:transparent;color:var(--ink)}
.imp-act button:disabled{opacity:.55;cursor:default}
.imp-drop{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.ap-import[data-drag="1"]{outline:2px dashed var(--blue);outline-offset:-4px}
.imp-prev{display:grid;gap:8px}
#imp-list{margin:0;padding:0;list-style:none;max-height:min(30vh,260px);overflow-y:auto;display:grid;gap:6px}
#imp-list li{padding:6px 8px;border:1px solid var(--hair);border-radius:var(--r);background:var(--paper);font:500 var(--t1)/1.4 var(--sans);overflow-wrap:anywhere}
#imp-list .imp-by{font-weight:700}
#imp-list .imp-on{color:var(--graphite)}
#imp-list .imp-t{display:block;white-space:pre-wrap}
.imp-err{color:var(--red)}
/* Comments: a remark that needs no action says FYI in words, in graphite with a hollow dot. */
.status-fyi{color:var(--graphite)}
.status-fyi::before{background:transparent;border:1.5px solid currentColor;box-sizing:border-box}
.ai-fyi{padding:0 6px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:600 var(--t1)/1.4 var(--sans)}
.ask-needs{display:flex;align-items:center;gap:10px;min-height:44px;margin:8px 0 0;cursor:pointer}
.ask-needs[hidden],.ask-needs-h[hidden]{display:none}
.ask-needs input{flex:none;width:24px;height:24px;margin:0;accent-color:var(--paper)}
.pop .ask-needs input:focus-visible{outline:3px solid var(--paper);outline-offset:2px}
.ask-needs-h{margin:0;font-weight:500;color:color-mix(in oklch,var(--paper) 80%,transparent)}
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
.ap-tools button,.ap-tools select{min-height:44px;padding:0 12px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.02em}
.ap-tools button{cursor:pointer}
.ap-tools select{flex:1 1 9em;min-width:0;font-weight:600}
.ap-tools .ap-mine[aria-pressed="true"]{background:var(--brand);color:var(--paper)}
.ap-head .ap-next{margin-inline-start:auto;min-height:44px;padding:0 12px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:700 var(--t1)/1.1 var(--sans);letter-spacing:.02em;cursor:pointer}
.ap-keys{flex:none;margin:0;padding:4px 16px;border-bottom:1px solid var(--hair);font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
@media (pointer:coarse),(max-width:699px){.ap-keys{display:none}}
.ap-ro{flex:none;margin:0;padding:10px 16px;border-bottom:1px solid var(--hair);border-inline-start:3px solid var(--ink);background:var(--hair-soft)}
.ap-ro[hidden],.ap-keys[hidden]{display:none}
#asks-list li[data-cur]{box-shadow:inset 3px 0 0 var(--brand)}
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
#asks-list .ai-hint{color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
@media (pointer:coarse){#asks-list .ai-hint{display:none}}
#asks-list .ai-act{display:flex;flex-wrap:wrap;gap:4px 8px}
#asks-list .ai-act button,#asks-list .ai-send button{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
#asks-list .ai-send .go{background:var(--ink);color:var(--paper)}
#asks-list button:disabled{opacity:.55;cursor:default}
#asks-list .ai-err{margin:0;color:var(--red)}
#asks-list .ai-hold{padding:12px 16px;color:var(--graphite)}
#asks-list textarea:focus-visible,#asks-list input:focus-visible,#asks-list button:focus-visible,#asks-list summary:focus-visible,.ap-tools :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
/* The bar is one row at 390: the lens takes the room it needs (never under a 44px target), and the count drops its word under 420px (it is still in the button's name). */
@media (min-width:360px) and (max-width:699px){
.bar .lens label{min-width:44px;padding:0 var(--s2)}
}
@media (max-width:699px){.cm-chip{padding:0 10px}}
/* Under 360px there is no room for it beside the lens and the Menu: the Menu's asks button carries the count there. */
@media (max-width:359px){.cm-chip{display:none}}
@media (max-width:419px){
.cm-w{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cm-chip{padding:0 8px}
}
@media (min-width:360px) and (max-width:389px){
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
const KIND_LABEL={};ASK_KINDS.forEach(k=>{KIND_LABEL[k.id]=k.label;});KIND_LABEL.simplify="Explain";
// Which doc this page is: the id its comments are filed under.
const DOC_ID=(document.querySelector('meta[name="${META_DOC}"]')||{}).content||"";
// Every reviews and ask call names the doc this page shows, so a server that has moved to another doc refuses it.
const DOC_HDR=DOC_ID?{"${DOC_HEADER}":encodeURIComponent(DOC_ID)}:{};
const JSON_HDR=Object.assign({"content-type":"application/json"},DOC_HDR);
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
    const o={kind:a.kind,lens:a.lens,reader:a.reader,created:a.created,text:a.text,anchor:an,clientId:a.id};
    if(a.fyi===true)o.fyi=true;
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
    d.composer={text:moreText.value,mode:moreMode,needs:needsBox.checked,recordId:cur.recordId,recordHash:cur.recordHash,quote:cur.quote,prefix:cur.prefix,suffix:cur.suffix,element:cur.element||""};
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
    const at=rec?(c.element&&typeof elFind==="function"&&elFind(rec,c.element))||rec.querySelector(":scope > summary .au-handle")||rec.querySelector(".ask-rec")||rec:null;
    if(at){
      const s=(v)=>typeof v==="string"?v:"";
      cur={recordId:c.recordId,recordHash:s(c.recordHash),quote:s(c.quote),prefix:s(c.prefix),suffix:s(c.suffix),scope:scopeOf(s(c.quote)),back:at,rect:()=>at.getBoundingClientRect()};
      if(c.element&&at.getAttribute("data-el")===c.element){cur.element=c.element;cur.elementLabel=elLabel(at);}
      // Shown without the on-screen test: the record may be below the fold right after a reload.
      popState="more";pop.hidden=false;
      showMore(c.mode==="comment"?"comment":"ask");
      moreText.value=c.text;moreForm.querySelector(".go").disabled=!c.text.trim();needsBox.checked=c.needs===true;needsHint();
      back++;
    }
  }
  (Array.isArray(d.replies)?d.replies:[]).forEach(r=>{
    // A draft belongs to a thread that is still open; a resolved or approved one has nothing waiting on a reply.
    if(!r||typeof r.id!=="string"||!asks.some(x=>x.id===r.id&&x.kind==="comment"&&x.status!=="resolved"&&x.status!=="approved"))return;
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
let hasAnswerer=null;
// What the folder holds that is not shown: files that could not be read, reviews with no doc. Said to the author only.
let revNotes={unreadable:0,unassigned:0};
const isAuthor=()=>document.documentElement.hasAttribute("data-author");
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
  out.replies=Array.isArray(a.replies)?a.replies.filter(r=>r&&typeof r==="object"&&typeof r.text==="string").map(r=>({ts:s(r.ts),by:s(r.by)||"author",text:r.text})):[];
  const rp=a.reply;
  if(rp&&typeof rp==="object"&&Array.isArray(rp.records))out.reply=Object.assign({},rp,{records:rp.records.filter(x=>x&&typeof x==="object").map(x=>Object.assign({},x,{type:s(x.type),body:s(x.body),status:s(x.status),cites:Array.isArray(x.cites)?x.cites.filter(c=>typeof c==="string"):[]}))});
  else delete out.reply;
  return out;
}
let asks=[],serverUp=location.protocol==="http:"?null:false,busy=false,cur=null,popState="hidden",selTimer=0;
const discardedNote=new Set();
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
(document.getElementById("more-pop")||document.querySelector(".tools")).insertBefore(asksBtn,document.getElementById("theme"));
// The top bar's count: always there, opens the same panel as the Menu's asks button.
const cmChip=document.createElement("button");
cmChip.type="button";cmChip.className="btn cm-chip";cmChip.id="cm-chip";
cmChip.setAttribute("aria-expanded","false");cmChip.setAttribute("aria-controls","asks-panel");
cmChip.textContent="Comments";cmChip.setAttribute("aria-label","Comments, loading");
(document.getElementById("more")?document.getElementById("more").parentNode:document.querySelector(".tools")).insertBefore(cmChip,document.getElementById("more")||null);
let asksOpener=asksBtn;
// What the panel shows: a bucket (needs action, FYI, resolved, all), mine only, one section, an order.
let asksFilter="open",asksMine=false,asksSec="",asksSort="doc",asksCurId="";
// Reply text typed and not yet sent, by thread: it outlives closing the panel and every redraw of the list.
const asksDraft=new Map();
const secOpen=new Map();
const BUCKET_NAME={open:"Needs action",fyi:"FYI",resolved:"Resolved",all:"All"};
const narrow=()=>matchMedia("(max-width: 699px)").matches;
function asksPass(li){return (!asksMine||li.dataset.mine==="1")&&(!asksSec||li.dataset.sec===asksSec);}
function asksApplyFilter(){
  const n={open:0,fyi:0,resolved:0};
  let shown=0;
  const rows=[...asksList.children];
  rows.forEach(li=>{
    const pass=asksPass(li),b=li.dataset.bucket;
    if(pass)n[b]++;
    li.hidden=!(pass&&(asksFilter==="all"||asksFilter===b));
    if(!li.hidden)shown++;
  });
  n.all=n.open+n.fyi+n.resolved;
  document.getElementById("asks-filter").querySelectorAll("button").forEach(b=>{
    const f=b.dataset.f;
    b.textContent=BUCKET_NAME[f]+" ("+n[f]+")";
    b.setAttribute("aria-pressed",String(f===asksFilter));
  });
  const mineBtn=document.getElementById("asks-mine");
  mineBtn.setAttribute("aria-pressed",String(asksMine));
  const empty=document.getElementById("asks-empty");
  empty.hidden=shown>0;
  let t="";
  if(!shown){
    if(serverUp===null&&!rows.length)t="Loading comments.";
    else if(!rows.length)t=location.protocol==="http:"?"No comments yet. Select words in the page and choose Comment to start one.":"No comments on this copy yet. Select words in the page and choose Comment to write one.";
    else if(asksMine&&!me())t="Mine needs your name. It is asked for the first time you write a comment or a reply.";
    else if(asksMine||asksSec)t="Nothing here for "+(asksMine?"you":"this section")+(asksMine&&asksSec?" in this section":"")+". Turn off Mine or pick All sections.";
    else if(asksFilter==="open")t="Nothing needs action."+(n.fyi?" "+n.fyi+" FYI.":"")+(n.resolved?" "+n.resolved+" resolved.":"");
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
function asksMarkCur(id){
  asksCurId=id;
  [...asksList.children].forEach(li=>{
    const on=li.dataset.id===id;
    if(on)li.setAttribute("data-cur","");else li.removeAttribute("data-cur");
    const g=li.querySelector(".ai");if(g){if(on)g.setAttribute("aria-current","true");else g.removeAttribute("aria-current");}
  });
}
// Section counts beside the names in the Jump list and the outline: what still needs action in each.
function secDecorate(){
  [document.getElementById("jump-list"),document.getElementById("outline-list")].forEach(list=>{
    if(!list)return;
    list.querySelectorAll("a").forEach(a=>{
      a.querySelectorAll(".sec-n").forEach(x=>x.remove());
      const k=secOpen.get((a.getAttribute("href")||"").slice(1));
      if(k){const c=el("span","sec-n",String(k));c.setAttribute("aria-label",k+" need action");c.title=k+" need action";a.append(c);}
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
  asksPanel.focus({preventScroll:true});
}
function asksClose(back){
  if(asksPanel.hidden)return;
  asksPanel.hidden=true;asksBtn.setAttribute("aria-expanded","false");cmChip.setAttribute("aria-expanded","false");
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
  if(id==="more")return "More";
  const k=ASK_KINDS.find(x=>x.id===id);
  if(!k)return id;
  return k.termLabel&&cur&&cur.scope==="term"?k.termLabel:k.label;
}
// The full name of an action, for a screen reader: the visible word first, then what it acts on.
const SLOT_SAY={clarify:"Explain",visualise:"Draw",evidence:"Find evidence for",comment:"Comment on"};
function slotName(id){
  if(id==="more")return "More ways to ask";
  const what=cur&&cur.element?"this part":cur&&cur.scope!=="record"?"the selected text":"this record";
  if(id==="visualise")return "Draw "+what+" as a diagram";
  return (SLOT_SAY[id]||slotLabel(id))+" "+what;
}
function slotButtons(){return [...slotsEl.querySelectorAll("button")].filter(b=>!b.disabled);}
// One tab stop in the toolbar: the action that has (or last had) focus. The arrow keys move it.
function slotStop(b){slotsEl.querySelectorAll("button").forEach(x=>x.setAttribute("tabindex",x===b?"0":"-1"));}
function focusSlots(){
  const all=slotButtons();if(!all.length)return false;
  const at=all.find(b=>b.getAttribute("tabindex")==="0")||all[0];
  slotStop(at);at.focus({preventScroll:true});return true;
}
function renderSlots(){
  // With no server a question has nowhere to go, so those actions are off and say why; a comment still works.
  const off=serverUp===false;
  slotsEl.querySelectorAll("button").forEach(b=>{
    b.disabled=off&&b.dataset.slot!=="comment";b.textContent=slotLabel(b.dataset.slot);b.setAttribute("aria-label",slotName(b.dataset.slot));
    if(b.disabled){b.setAttribute("aria-describedby","ask-hint");b.title="Questions need ${CMD} serve";}else{b.removeAttribute("aria-describedby");b.removeAttribute("title");}
  });
  slotStop(slotButtons()[0]||null);
  pop.querySelectorAll(".stubs button,.go,textarea,.ask-as button,#ask-retry").forEach(b=>{b.disabled=false;});
  moreForm.querySelector(".go").disabled=!moreText.value.trim();
}
function showMsg(text,retry){
  msgEl.hidden=!text;
  msgEl.querySelector("p").textContent=text||"";
  document.getElementById("ask-retry").hidden=!retry;
}
function hide(){
  clearTimeout(selTimer);
  pop.hidden=true;popState="hidden";cur=null;
  moreForm.hidden=true;whoForm.hidden=true;whoThen=null;slotsEl.hidden=false;showMsg("");
  moreText.value="";moreMode="ask";
  askChip.hidden=true;askChip.textContent="";
}
// Closed from the keyboard or by sending: focus goes back to the part of the drawing the composer was opened on.
function hideBack(){
  let back=cur&&cur.back;
  // Opened on a selection with no opener to go back to: the record's own heading row, so focus is not dropped on the page.
  if(!(back&&main.contains(back))&&cur&&pop.contains(document.activeElement)){const r=findRec(cur.recordId);back=r?r.querySelector("summary"):null;}
  hide();
  if(back&&main.contains(back)&&typeof back.focus==="function")back.focus({preventScroll:true});
}
function position(){
  if(pop.hidden||!cur)return;
  const r=cur.rect(),m=8,bar=document.querySelector(".bar").getBoundingClientRect().bottom;
  if((r.bottom<bar||r.top>innerHeight)&&popState==="idle"){hide();return;}
  if(coarse.matches)return;
  // Never on top of what it is about. From a record's Ask button it opens below the button, clear of the record;
  // on a selection or a part of a drawing it opens above, and either flips when there is no room.
  const box=pop.getBoundingClientRect();
  const at=placePop(r,box.width,box.height,innerWidth,innerHeight,bar+m,cur.scope==="record"&&!cur.element?"below":"above");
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
let moreMode="ask";
const needsBox=document.getElementById("ask-needs"),needsLab=document.getElementById("ask-needs-l"),needsSay=document.getElementById("ask-needs-h");
function needsHint(){
  needsSay.hidden=needsLab.hidden;
  needsSay.textContent=needsBox.checked?"On: this stays open until someone resolves it.":"Off: a remark, marked FYI. It is not counted as open.";
}
let needsTouched=false;
needsBox.addEventListener("change",()=>{needsTouched=true;needsHint();});
function showMore(mode,keep){
  moreMode=mode==="comment"?"comment":"ask";
  document.getElementById("ask-label").textContent=moreMode==="comment"?"Your comment":"Ask something else";
  moreForm.querySelector(".go").textContent=moreMode==="comment"?"Comment":"Ask";
  popState="more";
  // An element comment says what it is about: the chip is the anchor.
  askChip.hidden=!(cur&&cur.element);askChip.textContent=cur&&cur.element?cur.elementLabel||cur.element:"";
  slotsEl.hidden=true;showMsg("");document.getElementById("ask-hint").hidden=true;
  whoForm.hidden=true;
  askAs.replaceChildren();askAs.hidden=!me();
  if(me()){
    const ch=el("button","","Change");ch.type="button";ch.setAttribute("aria-label","Change your name");
    askAs.append("Posting as "+me()+" · ",ch);
  }
  // A comment says whether it needs a reply or action. Off is the default: a highlight with a remark is read, not chased.
  if(!keep){needsBox.checked=false;needsTouched=false;}
  needsLab.hidden=moreMode!=="comment";needsHint();
  moreForm.hidden=false;renderSlots();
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
  cur={recordId:rec.dataset.recordId,recordHash:rec.dataset.hash||"",quote:a.quote,prefix:a.prefix,suffix:a.suffix,scope:scopeOf(a.quote),rect:()=>keep.getBoundingClientRect()};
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
  pop.querySelectorAll("button,textarea").forEach(b=>{b.disabled=true;});
  const picked=slotsEl.querySelector('[data-slot="'+CSS.escape(String(slot))+'"]');
  const req=buildRequest({slot:slot,recordId:c.recordId,recordHash:c.recordHash,quote:c.quote,prefix:c.prefix,suffix:c.suffix,text:text,lens:main.dataset.lens,reader:me(),element:c.element||"",fyi:slot==="comment"&&!needsBox.checked});
  const instant=ASK_KINDS.some(k=>k.id===req.kind&&!k.stub);
  if(picked)picked.textContent=instant?"Asking":"Saving";
  try{
    const r=await fetch(instant?"/ask":"/reviews",{method:"POST",headers:JSON_HDR,body:JSON.stringify(req)});
    const data=await r.json().catch(()=>({}));
    if(!r.ok){const er=new Error(data.error||("Server said "+r.status));er.server=true;throw er;}
    serverUp=true;
    // The server saved the ask before it tried to answer. answer says what became of the answer; it is not part of the ask.
    const ans=data.answer;delete data.answer;
    if(ans==="none")hasAnswerer=false;
    if(ans==="failed")data.unanswered="failed";
    asks.push(data);
    hideBack();
    const sel=getSelection();if(sel)sel.removeAllRanges();
    applyAsks();
    const card=document.getElementById("q-"+data.id);
    if(card)card.focus();
    say(ans==="none"||ans==="failed"?waitNote(data):(data.reply?"Answered: ":"Saved: ")+(KIND_LABEL[data.kind]||data.kind));
  }catch(err){
    popState=before==="more"?"more":"idle";
    whoForm.hidden=true;
    if(popState==="more")moreForm.hidden=false;else slotsEl.hidden=false;
    renderSlots();
    if(!err.server){
      // The server went away. A comment is kept on the page instead of being lost; a question waits with its words intact.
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
  const req=buildRequest({slot:slot,recordId:c.recordId,recordHash:c.recordHash,quote:c.quote,prefix:c.prefix,suffix:c.suffix,text:text,lens:main.dataset.lens,reader:me(),element:c.element||"",fyi:slot==="comment"&&!needsBox.checked});
  if(req.kind!=="comment"){showPop();return;}
  const a=cleanAsk(Object.assign({id:"local-"+Date.now().toString(36)+"-"+(localSeq++)+"-"+Math.random().toString(36).slice(2,8),local:true,doc:DOC_ID,created:new Date().toISOString(),status:"pending"},req));
  asks.push(a);localSave();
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
    asks=list.map(cleanAsk).filter(Boolean).concat(localLoad());
    const n=(v)=>typeof v==="number"&&v>0?v:0;
    revNotes={unreadable:n(data.unreadable)+(list.length-asks.filter(a=>!a.local).length),unassigned:n(data.unassigned)};
    hasAnswerer=typeof data.answerer==="boolean"?data.answerer:null;serverUp=true;
  }catch(e){serverUp=false;if(!asks.length)asks=localLoad();}
  // Drawing is not the server's business: a failure here is not "the server is down".
  applyAsks();
  restoreDraft();
  // An address that points at a comment waited for the comments to be on the page.
  if(typeof navAsks==="function")navAsks();
  if(serverUp===true)syncLocal();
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
      const r=await fetch("/reviews",{method:"POST",headers:JSON_HDR,body:JSON.stringify({kind:a.kind,lens:a.lens,reader:a.reader,text:a.text,anchor:an,clientId:a.id})});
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
function replyState(a){
  const r=a.reply;
  if(a.status==="approved")return "approved";
  if(!r)return "pending";
  if(r.outcome==="error"||(r.records.length&&r.records.every(x=>x.status==="error")))return "error";
  if(r.records.some(x=>x.status==="flagged"||x.status==="error"))return "flagged";
  return "pending";
}
// What a saved ask with no answer says. A reader is never told about keys or settings: the author will see the ask.
function waitNote(a){
  const instant=ASK_KINDS.some(k=>k.id===a.kind&&!k.stub);
  // The author is told why, by its short code; a reader is not.
  if(isAuthor()&&typeof a.answerError==="string"&&a.answerError)return "The answer did not arrive ("+a.answerError.replace(/[^a-z0-9-]/gi,"").slice(0,30)+"). The question is saved; the server log has the detail";
  if(a.unanswered==="failed")return "Saved. The answer did not arrive; the author will see it";
  if(instant&&hasAnswerer===false)return "Saved. No answerer is set up; the author will see it";
  return instant?"Saved. No answer yet; the author will see it":"Saved. The author will see it";
}
const STATE_LABEL={local:"Not sent",open:"Open",fyi:"FYI",resolved:"Resolved",pending:"Pending",approved:"Approved",flagged:"Flagged",error:"Error",outdated:"Outdated"};
function replyBlock(a){
  const r=a.reply,box=el("div","reply");
  if(r.outcome==="not_covered"){
    box.append(el("p","qnote","The doc does not cover this, so nothing was guessed."+(r.note?" Missing: "+r.note:"")+" Queued for research."));
    return box;
  }
  if(r.outcome==="error"){box.append(el("p","qerr",r.note||"No answer."));return box;}
  r.records.forEach(rec=>{
    const item=el("div","prec");item.dataset.status=rec.status;
    item.append(el("p","ptype",rec.type+(rec.status==="flagged"?" · no citation":"")));
    item.append(el("p","pbody",rec.body));
    if(rec.type==="diagram"&&rec.source){const pre=el("pre","psrc",rec.source);item.append(pre);}
    if(rec.error)item.append(el("p","qerr",rec.error));
    if(rec.cites.length){
      const c=el("p","cites","Cites ");
      rec.cites.forEach(id=>{const b=el("button","cite",id);b.type="button";b.dataset.cite=id;c.append(b," ");});
      item.append(c);
    }
    box.append(item);
  });
  return box;
}
function flashRecord(id,btn){
  // A record the depth or the lens hides is brought on screen first, so a hop link never does nothing.
  const rec=typeof revealRecord==="function"?revealRecord(id):findRec(id);
  // No lens has it: the link goes nowhere, and says so on the page. Nothing scrolls.
  if(!rec){
    if(btn){btn.disabled=true;btn.title="Not in this doc";}
    if(typeof navTell==="function")navTell("That record is not in this doc");else say("Not in this lens");
    return;
  }
  let p=rec.parentElement?rec.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  rec.open=true;
  rec.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  // Focus follows the jump, so the next Tab starts from the record and a screen reader says where it landed.
  const sm=[...rec.children].find(c=>c.tagName==="SUMMARY");if(sm)sm.focus({preventScroll:true});
  rec.classList.remove("flash");void rec.offsetWidth;rec.classList.add("flash");
  setTimeout(()=>rec.classList.remove("flash"),1800);
  // Every jump is in the address and the history: Back returns to where the reader was.
  if(typeof navTarget==="function")navTarget("r",id);
}
async function setStatus(id,status,btn){
  btn.disabled=true;
  try{
    const data=await patch(id,{status:status});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say(status==="resolved"?"Resolved":"Reopened");
  }catch(err){btn.disabled=false;btn.after(" Not saved: "+err.message);}
}
function openReply(id,btn){
  const q=btn.closest(".query");
  if(q.querySelector(".reply-form")){q.querySelector(".reply-form textarea").focus();return;}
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
  ta.focus();
}
async function approve(id,btn){
  btn.disabled=true;
  try{
    const data=await patch(id,{status:"approved"});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say("Approved");
  }catch(err){
    btn.disabled=false;
    const q=btn.closest(".query");
    q.querySelector(".qerr.act")?.remove();
    const p=el("p","qerr act","Not approved: "+err.message);
    q.insertBefore(p,q.querySelector(".q-act"));
  }
}
// Who and when, for a card or a reply: the name, then "Dec 6, 14:02 · 2 h ago".
function metaLine(by,iso){
  const m=el("span","q-meta");
  m.append(el("span","q-by",by||"No name"));
  const w=fmtWhen(iso||"",Date.now());
  if(w){const t=el("time","q-when",w.abs+" · "+w.rel);t.setAttribute("datetime",iso);m.append(t);}
  return m;
}
function cardState(a,outdated){return a.local?"local":outdated?"outdated":a.kind==="comment"?(a.status==="resolved"?"resolved":a.fyi===true?"fyi":"open"):a.status==="resolved"?"resolved":replyState(a);}
// Still waiting on someone: not resolved, not approved into the doc.
function isOpen(a){return a.status!=="resolved"&&a.status!=="approved"&&a.fyi!==true;}
// Which list a thread is in: done, a remark that needs no action, or still waiting on someone.
function bucketOf(a){return a.status==="resolved"||a.status==="approved"?"resolved":a.fyi===true?"fyi":"open";}
// The author can flip it either way; the writer can only take their own FYI back to needing action (the server holds the same line).
function canFlip(a){return a.kind==="comment"&&!a.local&&!a.saved&&serverUp===true&&a.status!=="resolved"&&a.status!=="approved"&&(isAuthor()||(a.fyi===true&&!!me()&&String(a.reader||"").trim().toLowerCase()===me().toLowerCase()));}
// Resolve (or Reopen) and the FYI flip, on a card and on a panel row. An FYI has nothing to resolve until it is done.
function flipBtns(act,a,done,rc,fc){
  const mk=(c,t)=>{const b=el("button",c,t);b.type="button";b.dataset.askId=a.id;act.append(b);return b;};
  if(done||a.fyi!==true)mk(rc,done?"Reopen":"Resolve");
  if(canFlip(a))mk(fc,a.fyi===true?"Needs action":"Mark FYI").dataset.fyi=a.fyi===true?"0":"1";
}
function buildCard(a,n,outdated){
  const label=KIND_LABEL[a.kind]||a.kind;
  const isComment=a.kind==="comment";
  const state=cardState(a,outdated);
  const q=el("aside","query");
  q.id="q-"+a.id;q.tabIndex=-1;q.dataset.state=state;
  q.setAttribute("aria-label","Query "+n+", "+label+", "+STATE_LABEL[state].toLowerCase()+", by "+(a.reader||"no name"));
  const head=el("header");
  const key=el("a","key","Q"+n);key.href="#m-"+a.id;key.dataset.cardKey=a.id;
  head.append(key,el("span","",label),el("span","status status-"+state,STATE_LABEL[state]),metaLine(a.reader,a.created));
  if(a.fyi===true&&state!=="fyi"&&state!=="outdated")head.append(el("span","ai-fyi","FYI"));
  q.append(head);
  if(a.anchor.element){
    // Anchored to a part of a drawing: the chip goes to it. Its words come from the page, never from the saved comment.
    const at=elFor(a),t=at.shown;
    if(t){
      const chip=el("button","q-el",elLabel(t));chip.type="button";chip.title="Show this in the drawing";
      chip.setAttribute("data-rec",a.anchor.recordId);chip.setAttribute("data-key",t.getAttribute("data-el"));q.append(chip);
    }else{
      const gone=el("p","q-el q-el-gone");gone.append(el("span","q-el-k",a.anchor.element),at.stale?"The drawing changed since this comment":"Element no longer exists");q.append(gone);
    }
  }else{
    const quote=el("button","qquote",a.anchor.quote||"Whole record");
    quote.type="button";quote.setAttribute("data-card-key",a.id);
    q.append(quote);
  }
  if(a.text)q.append(el("p","qtext",a.text));
  if(a.reply)q.append(replyBlock(a));
  if(a.replies&&a.replies.length){
    const th=el("div","thread");
    a.replies.forEach(r=>{const p=el("p","qreply");p.append(metaLine(r.by,r.ts),el("span","qreply-t",r.text));th.append(p);});
    q.append(th);
  }
  if(a.saved)q.append(el("p","qnote","Saved with this page. To reply or resolve, open the doc with ${CMD} serve."));
  else if(a.local)q.append(el("p","qnote","Only on this page so far. Send it to the author from the list."));
  else if(!isComment||outdated)q.append(el("p","qnote",outdated?(a.anchor.element?"Saved against a position in the drawing, and the drawing has changed since: it is no longer shown on a part.":"Text changed since this ask."):a.reply?(a.status==="approved"?"Approved. Now part of the doc.":a.reply.outcome==="answered"?"Pencil until you approve it.":""):waitNote(a)));
  const act=el("div","q-act");
  if(a.saved)return q;
  if(isComment&&!a.local){
    const rp=el("button","q-reply","Reply");rp.type="button";rp.dataset.askId=a.id;act.append(rp);
    flipBtns(act,a,a.status==="resolved","q-resolve","q-fyi");
  }
  if(a.reply&&a.status==="pending"&&a.reply.records.some(x=>x.status!=="error")){
    const ok=el("button","q-approve","Approve");ok.type="button";ok.dataset.askId=a.id;act.append(ok);
  }
  const dis=el("button","q-discard","Discard");dis.type="button";dis.dataset.askId=a.id;
  act.append(dis);q.append(act);
  return q;
}
// A thread's title and section, as the page shows them.
function whereOf(rec){
  if(!rec)return "Not in this lens";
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
  let nm=null;
  if(!me()){const nl=el("label","","Your name");nm=el("input");nm.type="text";nm.maxLength=64;nm.id="an-"+a.id;nl.htmlFor=nm.id;nm.className="ai-name";f.append(nl,nm);}
  const ready=()=>{go.disabled=!ta.value.trim()||!(me()||(nm&&nm.value.trim()));};
  ta.addEventListener("input",()=>{if(ta.value)asksDraft.set(a.id,ta.value);else asksDraft.delete(a.id);ready();});
  if(nm)nm.addEventListener("input",ready);
  ready();
  const row=el("div","ai-send");row.append(go,el("span","ai-hint","Ctrl or Cmd + Enter sends"));
  f.append(lab,ta,row);
  return f;
}
function asksRow(it,recIdx){
  const a=it.a,li=el("li"),state=cardState(a,it.outdated),rec=it.inLens?findRec(a.anchor.recordId):null;
  const sec=rec?rec.closest(".doc-section"):null;
  li.dataset.id=a.id;li.dataset.state=state;li.dataset.bucket=bucketOf(a);li.dataset.open=isOpen(a)?"1":"0";
  li.dataset.mine=isMine(a)?"1":"0";li.dataset.sec=sec&&sec.id?sec.id:"";
  li.dataset.n=String(it.n);li.dataset.ts=String(Date.parse(a.created)||0);li.dataset.ord=String(rec&&recIdx.has(a.anchor.recordId)?recIdx.get(a.anchor.recordId):1e9);
  if(a.id===asksCurId)li.setAttribute("data-cur","");
  const at=a.anchor.element&&it.inLens?elFor(a).shown:null;
  // Out of this lens the page cannot tell whether the element exists, so it says neither its key nor that it is gone.
  const snip=a.anchor.element?(at?elLabel(at):it.inLens?a.anchor.element+(it.outdated?"":" (element no longer exists)"):"Part of a drawing"):a.anchor.quote||"Whole record";
  const row=el(it.inLens?"a":"span","ai"+(it.inLens?"":" off"));
  if(it.inLens){row.href="#q-"+a.id;row.dataset.jumpAsk=a.id;if(a.id===asksCurId)row.setAttribute("aria-current","true");}
  const top=el("span","ai-top");
  top.append(el("span","key","Q"+it.n),el("span","ai-by",a.reader||"No name"));
  const w=fmtWhen(a.created||"",Date.now());
  if(w){const t=el("time","",w.abs+" · "+w.rel);t.setAttribute("datetime",a.created);top.append(t);}
  const nr=a.replies?a.replies.length:0;
  top.append(el("span","ai-rn",nr?nr+(nr===1?" reply":" replies"):"No replies"));
  if(a.unassigned)top.append(el("span","ai-un","Unassigned"));
  if(a.fyi===true&&state!=="fyi"&&state!=="outdated")top.append(el("span","ai-fyi","FYI"));
  top.append(el("span","status status-"+state,STATE_LABEL[state]));
  const what=el("span","ai-what",(KIND_LABEL[a.kind]||a.kind)+": ");
  what.append(el("span",a.anchor.element?"ai-chip":a.anchor.quote?"ai-quote":"ai-whole",snip.length>280?snip.slice(0,277)+"...":snip));
  if(it.outdated)what.append(" (outdated)");
  if(!it.inLens)what.append(" (Not in this lens)");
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
  if(canAct&&bucketOf(a)!=="resolved")body.append(asksReplyForm(a));
  if(canAct){
    const act=el("div","ai-act");
    flipBtns(act,a,bucketOf(a)==="resolved","ai-resolve","ai-fyi-btn");
    if(act.children.length)body.append(act);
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
  if(!askShow(a))say("Not in this lens");
}
function asksStep(dir){
  const rows=[...asksList.children].filter(li=>!li.hidden);
  if(!rows.length){say("No comments to step through");return;}
  const at=rows.findIndex(li=>li.dataset.id===asksCurId);
  const to=at<0?(dir>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,at+dir));
  asksGo(rows[to].dataset.id);
  const g=rows[to].querySelector(".ai");if(g)g.focus({preventScroll:true});
}
function asksNext(){
  if(asksFilter==="fyi"||asksFilter==="resolved"){asksFilter="open";asksApplyFilter();}
  const rows=[...asksList.children].filter(li=>li.dataset.bucket==="open"&&asksPass(li));
  if(!rows.length){say("Nothing needs action");return;}
  const at=rows.findIndex(li=>li.dataset.id===asksCurId);
  const row=rows[(at+1)%rows.length];
  asksGo(row.dataset.id);
  const g=row.querySelector(".ai");if(g)g.focus({preventScroll:true});
  say((rows.length===1?"The only comment that needs action":"Next of "+rows.length+" that need action"));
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
async function asksStatus(id,status,btn){
  if(status!=="resolved"&&status!=="pending")return;
  btn.disabled=true;
  try{
    const data=await patch(id,{status:status});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    applyAsks();say(status==="resolved"?"Resolved":"Reopened");
    asksRefocus(id,".ai-resolve");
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
async function asksSend(f){
  const id=f.dataset.askId,ta=f.querySelector("textarea"),nm=f.querySelector("input[type=text]"),go=f.querySelector(".go");
  const t=ta.value.trim();
  if(!t||go.disabled)return;
  if(!me()){if(!nm||!nm.value.trim())return;setMe(nm.value);}
  go.disabled=true;ta.disabled=true;
  try{
    const data=await patch(id,{reply:t,by:me()});
    const i=asks.findIndex(x=>x.id===id);if(i>=0)asks[i]=data;
    asksDraft.delete(id);applyAsks();say("Reply saved");
    asksRefocus(id,"textarea");
  }catch(err){
    ta.disabled=false;go.disabled=false;
    asksRowErr(id,"Not sent: "+err.message);
  }
}
function applyAsks(){
  main.querySelectorAll("a.key[data-ask-key],.query,.query-note,.tiles-rail").forEach(x=>x.remove());
  main.querySelectorAll("mark[data-ask]").forEach(m=>m.replaceWith(...m.childNodes));
  main.normalize();
  const live_=asks.filter(a=>a.status!=="discarded");
  // Everything read from the page about element comments is read here, before the first card is written.
  elPlan(live_);
  const numbers=new Map();
  live_.forEach((a,i)=>numbers.set(a.id,i+1));
  const items=[];
  let undrawn=0;
  live_.forEach(a=>{
    const rec=findRec(a.anchor.recordId);
    const n=numbers.get(a.id);
    let outdated=false;
    try{
    if(rec){
      const d=domainOf(rec);
      // A comment on an element stands while the element does: a new number in the chart does not make it stale.
      // One saved by position (before keys came from content) is outdated as soon as the record changes: see elFor.
      outdated=a.anchor.element?elFor(a).stale:isOutdated(d.text,a.anchor,rec.dataset.hash||"");
      if(!outdated&&a.anchor.quote){
        const loc=locateQuote(d.text,a.anchor.quote,a.anchor.prefix,a.anchor.suffix);
        const marks=loc?wrapRange(d,loc.start,loc.end,a.id):[];
        if(marks.length){
          const k=el("a","key","Q"+n);k.href="#q-"+a.id;k.dataset.askKey=a.id;k.setAttribute("aria-label","Query "+n);
          marks[marks.length-1].after(k);
        }
      }
      const body=rec.querySelector(":scope > .rbody");
      // A comment is a margin note: it goes in the record's rail (made here when the record has none), ahead of the other notes.
      // A stat tile has no margin of its own (the row of tiles is as wide as the page): its comments go in one rail under the row, in the margin column.
      const row=rec.parentElement&&rec.parentElement.classList.contains("tiles")?rec.parentElement:null;
      let rail=row?(row.nextElementSibling&&row.nextElementSibling.classList.contains("tiles-rail")?row.nextElementSibling:null):body.querySelector(":scope > .rail");
      if(!rail){rail=document.createElement("div");rail.className=row?"rail tiles-rail":"rail";if(row)row.after(rail);else body.appendChild(rail);}
      rail.insertBefore(buildCard(a,n,outdated),[...rail.children].find(c=>!c.classList.contains("query"))||null);
    }
    items.push({a:a,n:n,inLens:!!rec,outdated:outdated});
    }catch(e){undrawn++;}
  });
  discardedNote.forEach(id=>{
    const a=asks.find(x=>x.id===id);
    const rec=a&&a.status==="discarded"?findRec(a.anchor.recordId):null;
    if(!rec)return;
    const p=el("p","query-note");p.dataset.askId=id;
    p.append("Discarded. ");
    const u=el("button","q-undo","Undo");u.type="button";u.dataset.askId=id;
    p.append(u);
    const body=rec.querySelector(":scope > .rbody");
    body.insertBefore(p,body.querySelector(":scope > .rec-foot"));
  });
  const ae=document.activeElement,keepTa=ae&&ae.tagName==="TEXTAREA"&&asksList.contains(ae)?ae.id:"";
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
    const o=el("option","",v.title+" ("+v.open+" need action)");o.value=s1.id;secSel.append(o);
  });
  if(asksSec&&!secs.has(asksSec))asksSec="";
  secSel.value=asksSec;
  asksOrder();
  asksApplyFilter();
  secDecorate();
  if(keepTa){const t=document.getElementById(keepTa);if(t)t.focus({preventScroll:true});}
  // The same count in the top bar and in the Menu.
  cmChip.replaceChildren(el("span","cm-n",String(open)),el("span","cm-w","open"));
  if(open)cmChip.removeAttribute("data-zero");else cmChip.setAttribute("data-zero","");
  const cnt=(open?open+" need action":"Nothing needs action")+(fyi?", "+fyi+" FYI":"");
  cmChip.setAttribute("title",cnt);
  cmChip.setAttribute("aria-label",cnt+(items.length-open-fyi?", "+(items.length-open-fyi)+" more":"")+". Open the comments list");
  asksBtn.textContent=open?open+(open===1?" ask":" asks"):"Asks";
  asksBtn.setAttribute("aria-label",(open?open+" open "+(open===1?"ask or comment":"asks and comments"):"Asks and comments, none open")+", show the list");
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
  if(impBox)impBox.hidden=!impAuthorOn();
  asksBtn.hidden=!items.length&&!lines.length&&!impAuthorOn();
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
    discardedNote.add(id);applyAsks();say("Discarded");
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
    discardedNote.delete(id);applyAsks();say("Restored");
  }catch(err){btn.disabled=false;btn.after(" Not restored: "+err.message);}
}

/* Wiring */
document.addEventListener("selectionchange",()=>{clearTimeout(selTimer);selTimer=setTimeout(evaluate,coarse.matches?300:120);});
addEventListener("scroll",position,{passive:true});
addEventListener("resize",position);
const keepSelection=(e)=>{if(!e.target.closest("textarea"))e.preventDefault();};
pop.addEventListener("mousedown",keepSelection);
pop.addEventListener("pointerdown",keepSelection);
pop.addEventListener("click",(e)=>{
  const b=e.target.closest("button[data-slot]");
  if(!b||b.disabled)return;
  pickSlot(b.dataset.slot,b.closest(".stubs")?moreText.value.trim():"");
});
moreForm.addEventListener("submit",(e)=>{e.preventDefault();const t=moreText.value.trim();if(t)save(moreMode==="comment"?"comment":"ask",t);});
moreText.addEventListener("input",()=>{
  moreForm.querySelector(".go").disabled=!moreText.value.trim();
  // A question is something to answer: ticked once, until the writer chooses.
  if(moreMode==="comment"&&!needsTouched&&!needsBox.checked&&moreText.value.includes("?")){needsBox.checked=true;needsHint();}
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
function pickSlot(slot,text){
  if(slot==="more")showMore();
  else if(slot==="comment")showMore("comment");
  else save(slot,text||"");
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
  const slot=hit?hit.id:k==="m"?"more":"";
  const btn=slot?slotsEl.querySelector('[data-slot="'+CSS.escape(String(slot))+'"]'):null;
  if(btn&&!btn.disabled){e.preventDefault();pickSlot(slot,"");}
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
  if(e.key==="a"&&t.matches&&t.matches(".rec > summary")){e.preventDefault();openRecordAsk(t.parentElement,t);}
});
main.addEventListener("click",(e)=>{
  const t=e.target;
  const ak=t.closest("a.key[data-ask-key]");
  if(ak){e.preventDefault();focusAsk(ak.dataset.askKey);return;}
  const ck=t.closest("[data-card-key]");
  if(ck){e.preventDefault();focusMark(ck.dataset.cardKey);return;}
  const ct=t.closest("button[data-cite]");
  if(ct){flashRecord(ct.dataset.cite,ct);return;}
  const rp=t.closest(".q-reply");
  if(rp){openReply(rp.dataset.askId,rp);return;}
  const fy=t.closest(".q-fyi");
  if(fy){asksFyi(fy.dataset.askId,fy.dataset.fyi==="1",fy);return;}
  const rs=t.closest(".q-resolve");
  if(rs){setStatus(rs.dataset.askId,rs.textContent==="Reopen"?"pending":"resolved",rs);return;}
  const ap=t.closest(".q-approve");
  if(ap){approve(ap.dataset.askId,ap);return;}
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
    const id=g.dataset.jumpAsk;
    // A phone shows the list as a sheet over the page: it closes and the card opens. Wider, the list stays and the page moves.
    asksMarkCur(id);
    if(narrow()){asksClose(false);focusAsk(id);return;}
    // Wider, the list stays. The page goes to the card (and the address names it), and the words it is about flash.
    focusAsk(id);const a=asks.find(x=>x.id===id);if(a)askShow(a,true);
    return;
  }
  const rs=t.closest(".ai-resolve");
  if(rs){asksStatus(rs.dataset.askId,rs.textContent==="Reopen"?"pending":"resolved",rs);return;}
  const fy=t.closest(".ai-fyi-btn");
  if(fy)asksFyi(fy.dataset.askId,fy.dataset.fyi==="1",fy);
});
asksList.addEventListener("submit",(e)=>{
  const f=e.target.closest&&e.target.closest("form.ai-form");if(!f)return;
  e.preventDefault();asksSend(f);
});
asksList.addEventListener("keydown",(e)=>{
  if(e.key!=="Enter"||!(e.ctrlKey||e.metaKey))return;
  const f=e.target.closest&&e.target.closest("form.ai-form");if(!f||!e.target.closest("textarea"))return;
  e.preventDefault();asksSend(f);
});
asksBtn.addEventListener("click",()=>{if(asksPanel.hidden)asksOpen(asksBtn);else asksClose(true);});
cmChip.addEventListener("click",()=>{if(asksPanel.hidden)asksOpen(cmChip);else asksClose(true);});
document.getElementById("asks-filter").addEventListener("click",(e)=>{
  const b=e.target.closest("button[data-f]");if(!b)return;
  asksFilter=b.dataset.f;asksApplyFilter();
});
document.getElementById("asks-mine").addEventListener("click",()=>{asksMine=!asksMine;asksApplyFilter();});
document.getElementById("asks-sec").addEventListener("change",(e)=>{asksSec=e.target.value;asksApplyFilter();});
document.getElementById("asks-sort").addEventListener("change",(e)=>{asksSort=e.target.value==="new"?"new":"doc";asksOrder();});
document.getElementById("asks-next").addEventListener("click",asksNext);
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
const impSum=document.getElementById("imp-sum"),impList=document.getElementById("imp-list"),impSay=document.getElementById("imp-say");
const IMP_MAX=6*1024*1024;
let impData=null,impForce=false;
function impReset(){const ap=impBox&&impBox.querySelector(".imp-apply");if(ap)ap.disabled=false;impData=null;impForce=false;impPrev.hidden=true;impList.replaceChildren();impSum.textContent="";impFile.value="";}
function impAuthorOn(){return isAuthor()&&location.protocol==="http:"&&typeof AU_TOKEN==="string"&&!!AU_TOKEN;}
async function impPost(dry,force){
  const r=await fetch("/author/import",{method:"POST",headers:Object.assign({[AU_HDR]:AU_TOKEN},JSON_HDR),body:JSON.stringify({export:impData,dry:dry,force:!!force})});
  let j=null;try{j=await r.json();}catch(e){}
  if(!r.ok&&!(j&&j.errors))throw new Error((j&&j.error)||("status "+r.status));
  return {ok:r.ok,body:j||{}};
}
function impFail(lines,force){
  impPrev.hidden=false;impList.replaceChildren();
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
  impPrev.hidden=false;impList.replaceChildren();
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
        impPrev.hidden=false;impSum.className="imp-err";apply.hidden=true;
        impSum.textContent=k+" of "+(res.body.total||k)+" imported. Import the file again for the rest.";
        impSum.tabIndex=-1;impSum.focus({preventScroll:true});
        say(impSum.textContent);return;
      }
      impFail(Array.isArray(res.body.errors)?res.body.errors:["Refused."],false);return;
    }
    const n=res.body.imported||0;
    impReset();
    await probe();
    impPrev.hidden=false;impSum.className="";impSum.textContent="Imported "+n+(n===1?" comment.":" comments.");apply.hidden=true;
    // The button that was pressed is gone: focus goes to the result, which is announced.
    impSum.tabIndex=-1;impSum.focus({preventScroll:true});
    say("Imported "+n+(n===1?" comment":" comments"));
  }catch(e){apply.disabled=false;impFail(["Not imported: "+e.message],false);}
}
if(impBox){
  impBox.querySelector(".imp-pick").addEventListener("click",()=>impFile.click());
  impFile.addEventListener("change",()=>{impLoad(impFile.files&&impFile.files[0]);});
  impBox.querySelector(".imp-apply").addEventListener("click",impApply);
  impBox.querySelector(".imp-cancel").addEventListener("click",()=>{impReset();say("Import cancelled");impBox.querySelector(".imp-pick").focus({preventScroll:true});});
  ["dragenter","dragover"].forEach(t=>impBox.addEventListener(t,(e)=>{e.preventDefault();impBox.dataset.drag="1";}));
  ["dragleave","drop"].forEach(t=>impBox.addEventListener(t,(e)=>{e.preventDefault();delete impBox.dataset.drag;}));
  impBox.addEventListener("drop",(e)=>{const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)impLoad(f);});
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
