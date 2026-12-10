// Author mode viewer UI. Only emitted by renderDoc when the server passes an author token, so a normal build or serve has
// no author code, markup or meta. The page has no resting edit chrome: click a record's words to edit them in place,
// click a section heading to rename it. Every change is a dry run first where it has something to warn about, then Apply.
import { DETECT_JS } from "./decisions.js";
import { GUIDE_CSS, guideScript } from "./guide-client.js";
import { AUTHOR_HEADER, BODIES_ID, FIGS_ID, GUIDE_ID, VALS_ID, META_AUTHOR, META_BASE, META_UNDO, STORAGE_PREFIX } from "./brand.js";
import { IMAGE_CSS, imageScript } from "./author-image-client.js";
import { WALK_CSS, walkScript } from "./walkthrough-client.js";
import { AGENT_CSS, agentScript } from "./agent-client.js";
import { SOURCE_KINDS } from "./records.js";
import { wordDiff } from "./word-diff.js";

export const AUTHOR_CSS = `
/* The author's own bar is only where a panel opens: its buttons are in the header's Menu (Guided steps, New doc). */
.au-bar>b,.au-bar>.au-do{display:none}
.au-bar:not(.au-open){display:none}
/* Calm author record: the label row only. The one cue that a record can be edited is the text cursor and, on a pointer device, a 1px rule at the left of the words on hover. Nothing at rest. */
html[data-author] .rec .rid,html[data-author] .rec .pulls{display:none}
html[data-author] .rec.au-can:not(.au-editing)>.rbody>:is(.body,.pq):hover{cursor:text}
@media (hover:hover){html[data-author] .rec.au-can:not(.au-editing)>.rbody>:is(.body,.pq):hover{box-shadow:inset 1px 0 0 var(--graphite)}}
/* The margin tick after a save: a word, out of the flow, gone in about a second and a half. */
.au-tick{position:fixed;z-index:12;margin:0;padding:2px 8px;font:500 var(--t1)/1.4 var(--sans);color:var(--graphite);background:var(--paper);pointer-events:none;opacity:1;transition:opacity .4s}
.au-tick[data-out]{opacity:0}
@media (prefers-reduced-motion:reduce){.au-tick{transition:none}}
html[data-author] .doc-section>.sec-head>h2{cursor:text}
.rec-foot{flex-wrap:wrap;column-gap:8px}
.au-panel{margin:8px 0;padding:12px;border:1px solid var(--hair);border-left:3px solid var(--blue);border-radius:var(--r);display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;font:400 var(--t2)/1.4 var(--sans)}
.au-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end}
.au-panel label,.au-panel .au-lbl{display:grid;gap:4px;font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.au-panel select,.au-panel input[type=text],.au-panel input[type=date],.au-panel textarea{min-height:44px;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans);text-transform:none;letter-spacing:0;max-width:100%}
.au-panel textarea{width:100%;min-height:88px;resize:vertical;font-family:ui-monospace,Menlo,monospace;font-size:var(--t1)}
.au-panel .au-wide{flex:1 1 100%}
.au-panel label.au-keep{display:inline-flex;flex-direction:row;align-items:center;gap:6px;min-height:44px;font:400 var(--t2)/1 var(--sans);text-transform:none;letter-spacing:0;color:var(--ink)}
.au-keep input{width:20px;height:20px;margin:0}
.au-panel button.au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.au-panel button.au-do:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.au-panel button.au-do:disabled{opacity:.4;cursor:default}
.au-panel button.au-go{background:var(--ink);color:var(--paper)}
.au-diff{margin:0;padding:8px;border:1px solid var(--hair);border-radius:var(--r);overflow:auto;max-height:240px;font:400 var(--t1)/1.5 ui-monospace,Menlo,monospace;white-space:pre;overflow-wrap:normal}
.au-diff .add{color:var(--k-evidence)}
.au-diff .del{color:var(--red)}
/* A risky edit's preview is the record's own words (P11): removed words struck in graphite, added words underlined, wrapped in the measure. Strike and underline tell them apart without colour. */
.au-wdiff{margin:var(--s2,8px) 0 0;max-width:var(--measure);white-space:pre-wrap;overflow-wrap:anywhere;font:400 var(--t3)/1.55 var(--serif,inherit);color:var(--ink)}
.au-wdiff del{color:var(--graphite);text-decoration:line-through;text-decoration-thickness:1px}
.au-wdiff ins{color:var(--ink);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;background:none}
.au-err{margin:0;padding:8px;border:1px solid var(--red);border-radius:var(--r);color:var(--red)}
.au-err ul{list-style:disc;padding-left:20px}
.au-note{margin:0;color:var(--graphite);font-size:var(--t1)}
.au-why{margin:0;flex:1 1 100%;color:var(--graphite);font:400 var(--t1)/1.4 var(--sans);text-transform:none;letter-spacing:0}
html[data-author] .doc-section>.sec-head>h2[contenteditable]{outline:none;caret-color:var(--ink)}
html[data-author] .doc-section>.sec-head>h2[contenteditable]:focus-visible{outline:none}
.au-ren{margin:var(--s1) 0 var(--s3)}
.au-ren:has(>div:empty){display:none}
.au-ren .au-note{margin:0;color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
/* Undo is a toast: fixed at the foot of the screen, out of the page's flow, so nothing sits above the first line. Same box, same buttons, same preview and live region; it takes no focus when it appears. */
html[data-author]{scroll-padding-bottom:calc(var(--toast-h,0px) + var(--lift,0px))}
html[data-author] body{padding-bottom:calc(var(--toast-h,0px) + var(--launch,56px) + 2*var(--s4) + env(safe-area-inset-bottom,0px))}
/* One row: what was done, then Undo, on the text's left edge (--toast-x, set from the title) and no wider than the measure. */
.au-undo{position:fixed;font-size:17px;left:var(--toast-x,var(--edge));bottom:calc(var(--s4) + var(--lift,0px));z-index:9;display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--s3);margin:0;box-sizing:border-box;min-height:44px;max-width:min(var(--measure),calc(100vw - var(--toast-x,var(--pad)) - var(--pad)));max-height:min(60dvh,420px);overflow:auto;padding:0 var(--s1) 0 var(--s3);background:var(--paper);border:1px solid var(--ink);box-shadow:var(--shadow)}
.au-undo .au-why{flex:1 1 auto;margin:0;font:400 var(--t2)/1.4 var(--sans);color:var(--ink)}
.au-panel.au-undo button.au-do[data-au="undo"]{min-height:44px;padding:0 var(--s2);border:0;background:none;color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.22em}
.au-panel.au-undo button.au-do[data-au="undo"]:hover:not(:disabled){background:var(--hair-soft);color:var(--ink)}
.au-undo .au-result,.au-undo .au-actions{flex:1 1 100%}
@media print{.au-undo,.au-ren,.au-changes{display:none!important}}
.au-changes{position:fixed;left:var(--edge);bottom:calc(var(--toast-h,0px) + var(--s4) + var(--lift,0px));z-index:9;margin:0;width:min(520px,calc(100vw - 2*var(--pad)));max-height:min(70dvh,560px);overflow:auto;background:var(--paper);border:1px solid var(--ink);box-shadow:var(--shadow);box-sizing:border-box}
.au-changes h3{margin:0;font:700 var(--t3)/1.2 var(--sans)}
.au-changes ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.au-changes li{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;padding-top:12px;border-top:1px solid var(--hair)}
.au-changes li:first-child{padding-top:0;border-top:0}
.au-changes .au-ct{font:700 var(--t2)/1.3 var(--sans);overflow-wrap:anywhere;color:var(--ink)}
.au-changes .au-cs{color:var(--graphite);font:400 var(--t1)/1.3 var(--sans);text-transform:uppercase;letter-spacing:.06em;white-space:nowrap;flex:none}
.au-changes .au-chead .au-ct{min-width:0}
.au-changes .au-row{align-items:center}
.au-changes button.au-chead{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:44px;margin:0;padding:6px 8px;border:0;border-radius:var(--r);background:transparent;color:var(--ink);text-align:left;cursor:pointer;font:inherit}
.au-changes button.au-chead:hover{background:var(--hair)}
.au-changes button.au-chead:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.au-changes .au-fold{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;padding:0 8px}
.au-changes .au-fold>*{min-width:0}
.au-changes .au-fold[hidden]{display:none}
.au-changes a.au-golink{display:inline-flex;align-items:center;min-height:44px;color:var(--graphite);font:400 var(--t2)/1.3 var(--sans);text-decoration:underline;text-underline-offset:3px}
.au-changes a.au-golink:hover{color:var(--ink)}
.au-changes a.au-golink:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.au-undo button.au-do{justify-self:start}
.au-flash{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:0 0 16px}
.au-flash p{margin:0;flex:1 1 240px;font-size:var(--t2);overflow-wrap:anywhere}
.qlog{max-width:calc(var(--measure) + 70px);margin:var(--s3) 0 0}
.qlog>summary{display:inline-flex;align-items:center;gap:8px;min-height:44px;cursor:pointer;list-style:none;color:var(--graphite);font:600 var(--t2)/1.3 var(--sans)}
.qlog>summary::-webkit-details-marker{display:none}
.qlog>summary::before{content:"+";width:12px;color:var(--graphite)}
.qlog[open]>summary::before{content:"\\2212"}
.qlog>summary:hover{color:var(--ink)}
.trail-bare>.qlog{margin-top:0}
.qlog-f{padding:var(--s2) 0 0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;font:400 var(--t2)/1.4 var(--sans)}
.qgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.qgrid .full{grid-column:1/-1}
.qgrid>div{display:grid;gap:4px;min-width:0}
.qlog label{display:flex;justify-content:space-between;gap:8px;font:600 var(--t2)/1.3 var(--sans);color:var(--graphite)}
.qlog label em{font-style:normal;font-weight:700;color:var(--ink);text-transform:none;letter-spacing:0}
.qlog input,.qlog select{width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans)}
.qfoot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;color:var(--graphite)}
.qlog .au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.qlog .au-do:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.qlog .au-go,.qlog button[type=submit]{background:var(--ink);color:var(--paper)}
.qlog .au-do:disabled{opacity:.4;cursor:default}
@media (max-width:699px){.qgrid{grid-template-columns:minmax(0,1fr)}}
/* Review in place: at rest a record the agent changed carries only a dashed rule in the gutter (the rule is a button). Pressed, or stepped to, its words are replaced by a word-level diff (a text record) or the line diff folds out under it (a drawn record). Keep, Undo and Keep all are on the one stepper where the undo toast sits. Existing tokens only; the visual designer settles colour and type. */
.au-mark{display:contents}
.au-rule{position:absolute;z-index:1;left:-16px;top:0;bottom:0;width:20px;min-height:24px;margin:0;padding:0;border:0;background:none;cursor:pointer}
.au-rule::before{content:"";position:absolute;left:2px;top:0;bottom:0;border-left:2px dashed var(--warn)}
.au-rule[aria-expanded="true"]::before{border-left-style:solid}
@media (hover:hover){.au-rule:hover::before{border-left-style:solid}}
.au-rule:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
@media (pointer:coarse){.au-rule{width:28px}}
/* A mock fades at its edges with a mask, which would cut a rule hung outside it: there the rule sits on the record's own left edge. */
.rec[data-type="mock"] .au-rule{left:-2px;width:12px}
.au-wd{margin:0;overflow-wrap:anywhere}
.au-wd:focus{outline:none}
.au-wd p{margin:var(--s3) 0 0}
.au-wd p:first-child{margin-top:0}
.au-wd del{color:var(--red);text-decoration:line-through}
.au-wd ins{text-decoration:none;background:color-mix(in oklch,var(--k-evidence) 16%,var(--paper));border-radius:2px}
.au-wa{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s1);min-width:0;color:var(--ink);font:400 var(--t2)/1.45 var(--sans)}
.au-wa .au-wk{font-weight:700}
@media (forced-colors:active){.au-wd ins{background:none;text-decoration:underline}.au-rule::before{border-left-color:CanvasText}}
@media not print{.au-din>:is(.body,.pq,.tz){display:none!important}}
.au-step{position:fixed;left:var(--edge);bottom:calc(var(--s4) + var(--lift,0px));z-index:9;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1);margin:0;max-width:calc(100vw - 2*var(--pad));box-sizing:border-box;padding:var(--s1) var(--s2) var(--s1) var(--s3);background:var(--paper);color:var(--ink);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow);font:400 var(--t2)/1.3 var(--sans)}
.au-step[hidden],.au-sb[hidden]{display:none}
.au-sn{margin-right:var(--s2);font-variant-numeric:tabular-nums;white-space:nowrap}
.au-sb{min-height:44px;min-width:44px;margin:0;padding:0 12px;border:0;border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.au-sb:hover:not(:disabled){background:var(--hair)}
.au-sb.au-sgo{background:var(--ink);color:var(--paper)}
.au-sb.au-sgo:hover:not(:disabled){background:var(--brand)}
.au-sb:disabled{opacity:.4;cursor:default}
.au-sb:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.au-ssay{flex:1 1 100%;margin:0;font:700 var(--t1)/1.3 var(--sans)}
.au-ssay:empty{display:none}
/* A phone keeps the stepper to one row where it fits: two rows covered the reply card above it. */
@media (max-width:599px){.au-step{gap:2px;padding:4px 4px 4px 10px}.au-sn{margin-right:4px}.au-sb{padding:0 8px}}
/* Keep all opens the named list of what it would sign off, above the stepper's row (the Menu's sign-off rows: .so-sec, .so-row). The one solid button under it signs. */
.au-step:has(.au-sall:not([hidden])){width:min(440px,calc(100vw - 2*var(--pad)))}
.au-sall{flex:1 1 100%;min-width:0;margin:0 0 var(--s1);padding:var(--s1) 0;border-bottom:1px solid var(--hair)}
.au-sall[hidden]{display:none}
.au-sall:focus{outline:none}
.au-sall-h{margin:0;font:700 var(--t1)/1.3 var(--sans)}
.au-sall .so-list{max-height:min(40dvh,320px)}
.au-sall .so-row{display:block;width:100%;min-height:44px;margin:0;padding:6px 8px 6px 0;border:0;border-radius:0;background:none;color:var(--ink);font:500 var(--t2)/1.3 var(--sans);text-align:left;cursor:pointer;overflow-wrap:anywhere}
.au-sall .so-row:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.au-sall .so-row .so-t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.au-sall-acts{display:flex;flex-wrap:wrap;gap:var(--s1);margin-top:var(--s1)}
.au-back{color:var(--ink)}
@media (forced-colors:active){.au-step{border-color:CanvasText}}
.au-mrow{display:flex;gap:var(--s2)}
.au-mb{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.au-mb:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.au-mb.au-mk{background:var(--ink);color:var(--paper)}
.au-mb.au-mk:hover:not(:disabled){background:var(--brand);border-color:var(--brand)}
.au-mb:disabled{opacity:.4;cursor:default}
.au-mb:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.au-mfold{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2);min-width:0;margin:var(--s2) 0 0}
.au-mfold[hidden]{display:none}
.au-mout{margin:var(--s1) 0 0;color:var(--ink);font:700 var(--t1)/1.3 var(--sans)}
.au-mout:empty{display:none}
@media (min-width:1100px){
.rec>.rbody>.au-mark>.au-mfold,.rec>.rbody>.au-mark>.au-mout{grid-column:1}}
@media print{.au-mark,.au-wd,.au-step{display:none!important}}
${GUIDE_CSS}${IMAGE_CSS}${WALK_CSS}${AGENT_CSS}`;

export function authorScript(): string {
  return `
const AU_SOURCE=${JSON.stringify(SOURCE_KINDS)};
const AU_TOKEN=document.querySelector('meta[name="${META_AUTHOR}"]')?.content;
// The comments script (ask-client) sends the token under this header on its PATCH calls.
const AU_HDR="${AUTHOR_HEADER}";
let AU_BASE=document.querySelector('meta[name="${META_BASE}"]')?.content;
let AU_BODIES={};try{AU_BODIES=JSON.parse(document.getElementById("${BODIES_ID}")?.textContent||"{}");}catch(e){}
let AU_VALS={};try{AU_VALS=JSON.parse(document.getElementById("${VALS_ID}")?.textContent||"{}");}catch(e){}
function auEl(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const k in attrs||{}){if(k==="class")e.className=attrs[k];else if(k==="text")e.textContent=attrs[k];else e.setAttribute(k,attrs[k]);}
  for(const c of kids)if(c)e.append(c);
  return e;
}
function auField(label,type,ph){
  const i=type==="textarea"?auEl("textarea",{rows:"4"}):auEl("input",{type:"text"});
  if(ph)i.placeholder=ph;
  return {i,wrap:auEl("label",{class:type==="textarea"?"au-wide":""},label,i)};
}
// Sections and messages, for the image paste and drop below.
function auVisible(e){return !!e&&!e.hidden&&!(e.closest&&e.closest("[hidden]"))&&typeof e.getClientRects==="function"&&e.getClientRects().length>0;}
function auSecs(){return [...main.querySelectorAll(":scope > .doc-section[data-section]")].filter(auVisible);}
function auSecTitle(sec){const h=sec&&sec.querySelector("h2");return h?h.textContent:(sec?sec.dataset.section:"");}
let auMsgTimer=0;
function auMsg(t){
  auSay(t);
  let m=document.getElementById("au-msg");
  if(!m){m=auEl("p",{id:"au-msg",class:"au-err",role:"alert"});m.style.cssText="position:fixed;z-index:13;left:var(--edge);bottom:calc(var(--toast-h,0px) + var(--s4) + var(--lift,0px));max-width:min(440px,calc(100vw - 2*var(--pad)));margin:0;background:var(--paper)";document.body.append(m);}
  m.textContent=t;m.hidden=false;
  clearTimeout(auMsgTimer);auMsgTimer=setTimeout(()=>{m.hidden=true;},7000);
}
// Writes go one after another, each carrying the hash the one before it left: two writes started close together reach the
// server in the order they were asked for, and the page's base is the last one's, whatever order the answers are read in.
let auQ=Promise.resolve();
// Our own writes still on their way, and the hashes this page has itself produced or shown (the live feed below skips those).
let auBusy=0;
const auOwn=[];
function auSetBase(b){AU_BASE=b;auOwn.push(b);if(auOwn.length>20)auOwn.shift();const mb=document.querySelector('meta[name="${META_BASE}"]');if(mb)mb.setAttribute("content",b);
  // Keep and Keep all are for the file the changes were read from (auVer.base): while the page is on another, the stepper holds them off.
  try{auStepSync();}catch(e){}
}
function auPost(op,args,dry,extra){
  if(dry===true)return auPostNow(op,args,dry,extra);
  const run=()=>auPostNow(op,args,dry,extra).then(j=>{if(j.ok&&typeof j.base==="string")auSetBase(j.base);return j;});
  const p=auQ.then(run,run);
  auBusy++;
  const fin=()=>{auBusy--;};
  p.then(fin,fin);
  auQ=p.catch(()=>{});
  return p;
}
async function auPostNow(op,args,dry,extra){
  let r;
  try{
    r=await fetch("/author/edit",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify(Object.assign({op,args,dry,base:AU_BASE},extra||{}))});
  }catch(e){return {ok:false,status:0,errors:["Could not reach the server: "+e.message]};}
  let j;try{j=await r.json();}catch(e){j={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
  j.status=r.status;
  if(!r.ok&&!j.errors)j.errors=[j.error||("Request failed ("+r.status+")")];
  return j;
}
${wordDiff.toString()}
// The preview of a risky edit: the words as they were and will be, in one wrapped paragraph.
function auWordDiffNode(a,b){
  const p=auEl("p",{class:"au-wdiff","aria-label":"Change preview"});
  for(const [k,t] of wordDiff(a,b))p.append(k===0?t:auEl(k<0?"del":"ins",{text:t}));
  return p;
}
function auDiffNode(d){
  const pre=auEl("pre",{class:"au-diff",tabindex:"0","aria-label":"Change preview"});
  for(const line of d.split("\\n")){pre.append(auEl("span",{class:line[0]==="+"?"add":line[0]==="-"?"del":"",text:line+"\\n"}));}
  return pre;
}
// "Reload page" after a stale edit: what was typed (a record's text, a half-filled quick-log) is stashed first and put back
// after the reload, so the reload costs nothing.
function auCollect(skip){
  const out={panels:[]};
  const inl=[];
  document.querySelectorAll(".au-inline[data-au-inline]").forEach(b=>{
    const id=b.getAttribute("data-au-inline"),tx=b.querySelector("textarea");
    if(skip&&skip.has(id))return;
    if(tx&&tx.value!==AU_BODIES[id])inl.push({id:id,text:tx.value});
  });
  if(inl.length)out.inline=inl;
  const qw=document.querySelector('input[data-au="q-what"]'),ql=document.querySelector('input[data-au="q-link"]');
  if((qw&&qw.value.trim())||(ql&&ql.value.trim()))out.qlog={what:qw?qw.value:"",link:ql?ql.value:""};
  return out;
}
// note: said on the page that loads next (a page that swaps what changed falls back to this when it cannot).
// A reload would end a recording in progress and lose it: it waits until the recording is saved (in-place swaps carry on).
// own: the reload follows a change this tab made, so the page that loads next shows the undo toast (no other load does).
function auReload(note,own){
  if(wkActive()){wkLater(()=>auReload(note,own));return;}
  if(note){try{sessionStorage.setItem(AU_NOTE_KEY,note);}catch(e){}}
  if(own){try{sessionStorage.setItem(AU_OWN_KEY,"1");}catch(e){}}
  auUndoSeen();
  if(typeof stashDraft==="function")stashDraft({author:auCollect()});
  location.reload();
}
const AU_NOTE_KEY="${STORAGE_PREFIX}-au-note",AU_OWN_KEY="${STORAGE_PREFIX}-au-own";
// Puts back what auCollect took. Returns how many things came back.
function auRestore(d,gone){
  let n=0;
  if(!d||typeof d!=="object")return 0;
  (Array.isArray(d.inline)?d.inline:[]).forEach(one=>{
    const rec=one&&typeof one.id==="string"&&typeof one.text==="string"?[...main.querySelectorAll(".rec")].find(r=>r.dataset.recordId===one.id):null;
    if(!rec)return;
    auEditRec(rec,true);
    const tx=rec.querySelector(":scope > .rbody > .au-inline textarea");
    if(tx){tx.value=one.text;n++;const bx=tx.closest(".au-inline");if(bx&&bx.auFit)bx.auFit();}
  });
  if(d.qlog&&typeof d.qlog==="object"){
    const qw=document.querySelector('input[data-au="q-what"]'),ql=document.querySelector('input[data-au="q-link"]');
    if(qw&&typeof d.qlog.what==="string"){qw.value=d.qlog.what;n++;const fd=qw.closest("details.qlog");if(fd)fd.open=true;}
    if(ql&&typeof d.qlog.link==="string")ql.value=d.qlog.link;
  }
  return n;
}
// After a 409: the file changed under the page. One click reloads, and what was typed is put back (auReload).
function auStale(box){
  const b=auEl("button",{type:"button",class:"au-do",text:"Reload page"});
  b.addEventListener("click",auReload);
  box.append(b,auEl("span",{class:"au-note",text:" Reloading keeps what you typed."}));
}
${DETECT_JS}
const AU_SRC_LABEL={slack:"Slack link",ticket:"Ticket link",notion:"Notion link",verbal:"Verbal note",meeting:"Meeting",email:"Email",github:"GitHub link",doc:"Doc link",recording:"Recording"};
function auToday(){const d=new Date(),p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());}
// Quick-log: a decision taken after the doc, in one short form. Dry run first, then Apply. No model call. At rest it is one
// 44px "Log a decision" row that folds the form out in place (P7), at any decision count. The fold is the .qlog node.
function auQuickLog(trail){
  let decs=[];try{decs=JSON.parse(trail.dataset.decisions||"[]");}catch(e){}
  const fold=auEl("details",{class:"qlog"},auEl("summary",{text:"Log a decision"}));
  const form=auEl("form",{class:"qlog-f","aria-label":"Log a decision",novalidate:""});
  const uid="ql"+Math.random().toString(36).slice(2,7);
  const cell=(label,input,cls,hint)=>{input.id=uid+"-"+label.replace(/[^A-Za-z0-9]+/g,"").toLowerCase();const l=auEl("label",{for:input.id},label);if(hint)l.append(hint);return auEl("div",{class:cls||""},l,input);};
  const what=auEl("input",{type:"text",maxlength:"400","data-au":"q-what",placeholder:"e.g. Pilot starts with five organisers"});
  const det=auEl("em",{text:"Verbal note"});
  const link=auEl("input",{type:"text",maxlength:"500",inputmode:"url","data-au":"q-link",placeholder:"Paste a Slack, ticket or Notion link. Leave empty if it was said out loud."});
  // "" means not picked: the source is sent only when the link gave it away or the author chose one.
  const kind=auEl("select");kind.append(auEl("option",{value:"",text:"Auto"}));for(const k of AU_SOURCE)kind.append(auEl("option",{value:k,text:k}));
  const whoIn=auEl("input",{type:"text",maxlength:"80",placeholder:"Name"});
  whoIn.value=lsGet("${STORAGE_PREFIX}-who")||"";
  const when=auEl("input",{type:"date"});when.value=auToday();
  const sup=auEl("select");sup.append(auEl("option",{value:"",text:"No, it is new"}));
  for(const d of decs)sup.append(auEl("option",{value:d.id,text:(d.date?d.date+": ":"")+d.title}));
  let picked=false;
  const say=()=>{det.textContent=kind.value?(AU_SRC_LABEL[kind.value]||kind.value):(link.value.trim()?"Link, pick the kind":"Verbal note");};
  kind.addEventListener("change",()=>{picked=kind.value!=="";say();});
  link.addEventListener("input",()=>{
    const v=link.value.trim(),k=v?detectSource(v):null;
    // An explicit pick holds. Otherwise the kind follows the link, and an unknown host clears the last detection.
    if(!picked)kind.value=k||"";
    say();
  });
  const grid=auEl("div",{class:"qgrid"},
    cell("What was decided",what,"full"),
    cell("Where it happened",link,"full",det),
    cell("Who decided",whoIn),cell("When",when),cell("Source",kind),
    cell("Changes an earlier one?",sup,"full"));
  const go=auEl("button",{type:"submit",class:"au-do",text:"Preview log"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-row"},apply,cancel);actions.hidden=true;
  const result=auEl("div",{"aria-live":"polite"});
  let pending=null,busy=false;
  const fail=(j)=>{
    pending=null;actions.hidden=true;
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const box=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(box);
    result.replaceChildren(box);
  };
  form.addEventListener("submit",async(e)=>{
    e.preventDefault();if(busy)return;
    const args={text:what.value.trim(),by:whoIn.value.trim(),date:when.value||auToday()};
    if(kind.value)args.source=kind.value;
    if(link.value.trim())args.url=link.value.trim();
    if(sup.value)args.supersedes=sup.value;
    if(!args.text||!args.by){fail({errors:["Say what was decided and who decided it."]});return;}
    busy=true;result.replaceChildren(auEl("p",{class:"au-note",text:"Checking..."}));
    const j=await auPost("log-decision",args,true);busy=false;
    if(!j.ok){fail(j);return;}
    pending=args;actions.hidden=false;apply.disabled=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(j.diff));
  });
  apply.addEventListener("click",async()=>{
    if(!pending||busy)return;busy=true;apply.disabled=true;
    try{localStorage.setItem("${STORAGE_PREFIX}-who",pending.by);}catch(e){}
    const j=await auPost("log-decision",pending,false);busy=false;
    if(j.ok){auDone(j,{focus:j.id,say:"Logged the decision.",close:()=>{what.value="";link.value="";kind.value="";picked=false;sup.value="";say();pending=null;actions.hidden=true;result.replaceChildren();}});return;}
    fail(j);
  });
  cancel.addEventListener("click",()=>{pending=null;actions.hidden=true;result.replaceChildren();});
  form.append(grid,auEl("div",{class:"qfoot"},auEl("span",{text:"No AI involved. A sentence, a source, a name and a date."}),go),result,actions);
  fold.append(form);
  return fold;
}
// Undo: shown when the server kept a copy ahead of the last change and the file is still as that change left it.
// Like every change here it is previewed first; Apply puts the kept version back.
// quick: right after a delete or a sign off the toast says what was done and Undo is one press (it puts the file back as it was before
// that one change; the server refuses if the file has moved since, and an approval is never brought back by it).
// The toast's words for a kept change. The stored "what" ("set c-x (in the browser)") is a key the server reads back
// (versions.ts tells page edits from outside ones by it), so it is never changed: only how it reads here.
function auTypeWord(rec){const t=rec&&rec.dataset?rec.dataset.type:"";const w={evidence:"Source",note:"Note",claim:"Claim",decision:"Decision",risk:"Risk",goal:"Goal",term:"Term",summary:"Summary"}[t];return w||"Record";}
function auWhatSay(w){
  w=String(w||"");
  const br=w.endsWith(" (in the browser)"),s=br?w.slice(0,-17):w;
  let m;
  if((m=/^set (\\S+)$/.exec(s)))return "Edit saved.";
  if((m=/^delete (\\S+)$/.exec(s)))return "Deleted.";
  if(s.startsWith("rename section"))return "Section renamed.";
  if((m=/^sign off (\\d+) records?$/.exec(s)))return "Approved "+m[1]+(m[1]==="1"?" record.":" records.");
  if((m=/^(?:guided step [^:]*: )?(\\d+) edits?$/.exec(s)))return m[1]==="1"?"Edit saved.":m[1]+" edits saved.";
  if(s.startsWith("add figure"))return "Figure added.";
  if(s.startsWith("add"))return "Added.";
  if(s==="accept suggestion")return "Suggestion accepted.";
  if(s.startsWith("revert")||s.startsWith("put back"))return "Put back.";
  return br?"Change saved.":"The doc changed outside this page.";
}
function auUndoBox(what,quick){
  const box=auEl("div",{class:"au-panel au-undo",role:"status","aria-label":"Undo"});
  const say=auEl("p",{class:"au-why",text:quick?quick:auWhatSay(what)});
  const go=auEl("button",{type:"button",class:"au-do","data-au":"undo",text:"Undo","aria-label":"Undo: "+(quick?quick:auWhatSay(what))});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-actions"},apply,cancel);actions.hidden=true;
  const result=auEl("div",{class:"au-result"});
  let busy=false;
  const fail=j=>{
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const err=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(err);
    actions.hidden=true;result.replaceChildren(err);
  };
  if(quick){
    go.addEventListener("click",async()=>{
      // Set before the await: a second press does nothing.
      if(busy)return;busy=true;go.disabled=true;
      const j=await auPost("undo",{},false);busy=false;
      if(j.ok){auDone(j,{say:auHist("Undid",j)});return;}
      go.disabled=false;fail(j);
    });
  }else go.addEventListener("click",async()=>{
    if(busy)return;busy=true;const j=await auPost("undo",{},true);busy=false;
    if(!j.ok){fail(j);return;}
    actions.hidden=false;apply.disabled=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet. Apply puts the doc back as it was before that change."}),auDiffNode(j.diff));
  });
  apply.addEventListener("click",async()=>{
    if(busy)return;busy=true;apply.disabled=true;const j=await auPost("undo",{},false);busy=false;
    if(j.ok){auDone(j,{say:auHist("Undid",j),focusSel:'.au-undo [data-au="undo"]'});return;}
    fail(j);
  });
  cancel.addEventListener("click",()=>{actions.hidden=true;result.replaceChildren();});
  box.append(say,go,result,actions);
  if(typeof ResizeObserver==="function")new ResizeObserver(()=>auToastSize()).observe(box);
  if(typeof addEventListener==="function"&&!auUndoBox.wired){auUndoBox.wired=true;addEventListener("resize",()=>auToastSize());}
  return box;
}
// The undo toast is out of the page's flow, so it must never cover what has focus, and it goes away by itself. Escape (or 10 seconds without
// hover or focus) hides it and gives focus back to where it was; the undo itself stays in the Menu ("Undo last change") and brings it back.
let auToastOff=false,auToastTimer=null,auToastPrev=null,auToastPress=false;
// The review stepper shares the toast's corner (see auStepSync). auDiffAt: the record whose diff is open, which is also the stepper's place in the list.
// auToastForced: the toast was asked for from the Menu while changes wait, so the stepper stands aside until it goes.
let auStepEl=null,auDiffAt=null,auStepFocus="",auToastForced=false;
function auStepUp(){return !!auStepEl&&!auStepEl.hidden;}
// What sits in the corner now: the toast, or the stepper.
function auCorner(){const t=main.querySelector(".au-undo");return t&&!t.hidden?t:auStepUp()?auStepEl:null;}
// True for a node inside the undo toast. A press that starts there (Safari gives a button no focus, so focusout has no relatedTarget) is remembered until its click is over.
function auOnToast(n){return !!(n&&n.closest&&n.closest(".au-undo"));}
document.addEventListener("pointerdown",(e)=>{auToastPress=auOnToast(e.target);},true);
document.addEventListener("click",()=>{setTimeout(()=>{auToastPress=false;},0);},true);
document.addEventListener("pointercancel",()=>{auToastPress=false;},true);
document.addEventListener("focusin",(e)=>{
  const t=e.target;if(t&&t.closest&&!t.closest(".au-undo"))auToastPrev=t;
  auCornerClear(t);
});
// Focus never sits under the toast or the stepper: if the page left it there, scroll it clear.
function auCornerClear(t){
  const toast=auCorner();
  if(!toast||!t||!t.getBoundingClientRect||toast.contains(t))return;
  const tb=toast.getBoundingClientRect(),ab=t.getBoundingClientRect();
  if(ab.width>0&&ab.bottom>tb.top&&ab.top<tb.bottom&&ab.right>tb.left&&ab.left<tb.right)scrollBy(0,ab.bottom-tb.top+16);
}
function auToastSize(){
  const ed=main.querySelector("h1")||main.querySelector(".rec");
  if(ed&&ed.getBoundingClientRect)document.documentElement.style.setProperty("--toast-x",Math.max(0,Math.round(ed.getBoundingClientRect().left))+"px");
  const t=auCorner();
  const h=t?Math.ceil(t.getBoundingClientRect().height)+32:0;
  document.documentElement.style.setProperty("--toast-h",h+"px");
}
function auToastHide(back){
  clearTimeout(auToastTimer);auToastOff=true;auToastForced=false;
  const t=main.querySelector(".au-undo");if(!t){auStepSync();return;}
  const had=t.contains(document.activeElement);
  t.hidden=true;auToastSize();
  if(had&&back){const p=auToastPrev;const to=p&&p.isConnected&&!t.contains(p)?p:document.getElementById("more-btn");if(to)to.focus();}
  // The stepper comes back to the corner the toast had.
  auStepSync();
}
function auToastArm(t,ms){
  clearTimeout(auToastTimer);
  auToastTimer=setTimeout(()=>{
    if(t.hidden||!t.isConnected)return;
    const busy=t.matches(":hover")||t.contains(document.activeElement)||!t.querySelector(".au-actions").hidden;
    if(busy){auToastArm(t,1000);return;}
    auToastHide(false);
  },ms);
}
function auToastShow(){
  // While changes wait for review the stepper has the toast's corner; the Menu row still opens the toast, and the stepper stands aside until it goes.
  if(!auToastForce&&typeof auMarkItems==="function"&&auMarkItems().length>0)return;
  auToastOff=false;
  if(auToastForce&&main.querySelector(".au-undo"))auToastForced=true;
  // Asked for from the Menu while the Changes panel or the result card is open: they give the corner back.
  if(auVerPanel)auVerClose(false);
  if(typeof agCardClose==="function")agCardClose(false);
  const t=main.querySelector(".au-undo");if(!t)return;
  t.hidden=false;auStepSync();auToastSize();auToastArm(t,auQuick?12000:10000);
  const b=t.querySelector('[data-au="undo"]');if(b)b.focus();
}
document.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||e.defaultPrevented)return;
  const t=main.querySelector(".au-undo");if(!t||t.hidden)return;
  const el=e.target;
  if(el&&el.matches&&el.matches("input,textarea,select,[contenteditable]"))return;
  if(el&&el.closest&&el.closest(".au-changes"))return;
  auToastHide(true);
});
function auUndoSync(){
  const mu=document.getElementById("mi-undo");
  // Only what was changed on this visit (this tab, since it opened): a fresh load of a doc someone edited earlier offers no Undo.
  if(mu){mu.hidden=auUndoText===null||!auUndoHere;if(!mu.dataset.wired){mu.dataset.wired="1";mu.addEventListener("click",()=>{auToastForce=true;try{auToastShow();}finally{auToastForce=false;}});}}
}
// Changes: what differs from the newest saved version, one row per record. Shown only when there is something. Every row's text
// goes in through textContent. Revert is a dry run first, then Apply, which carries the base that dry run read: if the file moved
// since, the server refuses (409), so nothing the preview did not show is written. A row is kept across reports while its change
// is the same, so an open diff, a preview, a dry run on its way and focus all survive a refresh. A row put back is hidden until
// the next report, which is asked for straight after; nothing is stored.
let auVer=null,auVerSeq=0,auVerPanel=null,auVerDone=new Set(),auVerRows=new Map();
// A change is also what it is measured against: a record changed since approved (pick 2) is keyed by that, the saved version its approved text is read
// from (ver) and that text's hash (ah). So one that moves between plain "Changed" and "Changed since approved", or whose approved copy becomes another
// (or none), is a new row and a new mark, drawn again with its own word, diff and Undo.
function auSinceKey(it){return it.since===true?"since "+(typeof it.ver==="string"?it.ver:"")+" "+(typeof it.ah==="string"?it.ah:""):"";}
function auVerKey(ref,it){return ref.id+"\\n"+it.id+"\\n"+it.state+"\\n"+auSinceKey(it)+"\\n"+(typeof it.diff==="string"?it.diff:"");}
function auVerItems(){
  if(!auVer||!auVer.ref)return [];
  return auVer.items.filter(it=>!auVerDone.has(auVerKey(auVer.ref,it)));
}
async function auVerLoad(){
  if(!AU_TOKEN||typeof fetch!=="function")return;
  const n=++auVerSeq;
  let j;
  try{
    const r=await fetch("/author/versions",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:"{}"});
    j=await r.json();
    if(!r.ok||!j||!j.ok||!Array.isArray(j.items))return;
  }catch(e){return;}
  if(n!==auVerSeq)return;
  auVerDone.clear();
  // review: the report is against the version taken when the agent's first turn began (the server's review base), so marks and Keep / Undo are drawn from it.
  // base: the hash of the file this report was read from. Keep and Keep all send it as the page they sign (the server refuses when the file moved since),
  // and both wait while the page itself is drawn from another file (AU_BASE): what is signed is what the diff on screen was made from.
  // since (pick 2): the records changed since they were approved, each with its diff against the text as last approved (it.ver: the saved version that
  // holds it; none when no copy is kept). Read from the same file as the rest (base), so Keep and Undo on them are bound to it the same way.
  auVer={ref:j.ref&&typeof j.ref.id==="string"?j.ref:null,items:j.items.filter(it=>it&&typeof it.id==="string"),review:j.review===true,base:typeof j.base==="string"?j.base:"",since:Array.isArray(j.since)?j.since.filter(it=>it&&typeof it.id==="string"&&it.since===true):[]};
  auVerSync();
  // The server is still reading its saved versions (each once): the rest of the list follows.
  if(j.sinceMore===true)setTimeout(()=>{if(n===auVerSeq)auVerLoad();},400);
}
// The records changed since approved that are still undecided (one put back is hidden until the next report, as a Changes row is).
function auSinceRef(it){return {id:typeof it.ver==="string"?it.ver:""};}
// The records this tab's author changed by hand (kept for the tab): their own edit is never theirs to review, so a record they
// changed after it was approved is not in the "N to review" queue (it waits in the Menu's approved list like any pending record).
const AU_MINE_KEY="${STORAGE_PREFIX}-au-mine";
function auMine(){try{const a=JSON.parse(sessionStorage.getItem(AU_MINE_KEY)||"[]");return new Set(Array.isArray(a)?a.filter(x=>typeof x==="string"):[]);}catch(e){return new Set();}}
function auMineAdd(id){if(typeof id!=="string"||!id)return;try{const m=auMine();m.add(id);sessionStorage.setItem(AU_MINE_KEY,JSON.stringify([...m].slice(-500)));}catch(e){}}
function auSinceItems(){
  if(!auVer||!Array.isArray(auVer.since))return [];
  const mine=auMine();
  return auVer.since.filter(it=>!mine.has(it.id)&&!auVerDone.has(auVerKey(auSinceRef(it),it)));
}
// True while there is a review queue: an agent's review, or records changed since approved.
function auQueueOn(){return !!auVer&&(auVer.review||auSinceItems().length>0);}
function auVerBase(){return auVer&&typeof auVer.base==="string"?auVer.base:"";}
// True when the page is drawn from the file the changes were read from.
function auVerCurrent(){const b=auVerBase();return !!b&&b===AU_BASE;}
function auVerSync(){
  const mi=document.getElementById("mi-versions");
  const n=auVerItems().length;
  if(mi){
    mi.hidden=n===0;
    if(!mi.dataset.wired){mi.dataset.wired="1";mi.addEventListener("click",()=>auVerOpen());}
  }
  if(auVerPanel){
    if(n===0)auVerClose(auVerPanel.contains(document.activeElement));
    else auVerDraw();
  }
  // The marks on the page, then the Menu's "N to review" row, the pill and the card follow the same list.
  auMarkSync();
  if(typeof agReviewSync==="function")agReviewSync();
}
function auVerClose(back){
  if(!auVerPanel)return;
  auVerPanel.remove();auVerPanel=null;auVerRows=new Map();
  if(back){const b=document.getElementById("more-btn");if(b)b.focus({preventScroll:true});}
  auToastBack();
}
// The Changes panel and the agent's result card share the toast's corner: the toast is hidden while either is open,
// and comes back when the last one closes, unless it was dismissed or timed out before.
function auToastYield(){
  const t=main.querySelector(".au-undo");
  if(t&&!t.hidden){clearTimeout(auToastTimer);t.hidden=true;auToastSize();}
}
function auToastBack(){
  if(auVerPanel||document.getElementById("ag-card")||auStepUp())return;
  const t=main.querySelector(".au-undo");
  if(t&&t.hidden&&!auToastOff){t.hidden=false;auToastSize();auToastArm(t,auQuick?12000:10000);}
}
function auVerOpen(){
  if(auVerPanel){auVerPanel.focus();return;}
  if(!auVerItems().length)return;
  auVerPanel=auEl("div",{class:"au-panel au-changes",role:"dialog","aria-label":"Changes",tabindex:"-1"});
  auVerRows=new Map();
  auToastYield();
  document.body.append(auVerPanel);
  auVerDraw();
  auVerPanel.focus();
}
// The checkpoint's time, with its day when that is not today (checkpoints outlive a server run).
function auVerSince(at){
  const d=new Date(at);
  if(isNaN(d.getTime()))return "Changed since the last saved version";
  const t=d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",hour12:false});
  return "Changed since "+(d.toDateString()===new Date().toDateString()?t:d.toLocaleDateString([],{day:"numeric",month:"short"})+", "+t);
}
const AU_VER_WORD={changed:"Changed",added:"Added",removed:"Removed",renamed:"Renamed"};
function auVerDraw(){
  const box=auVerPanel;if(!box||!auVer||!auVer.ref)return;
  const ref=auVer.ref,items=auVerItems();
  const had=box.contains(document.activeElement);
  if(!box.firstChild){
    const close=auEl("button",{type:"button",class:"au-do",text:"Close"});
    close.addEventListener("click",()=>auVerClose(true));
    box.append(auEl("h3"),auEl("p",{class:"au-note",text:"Some of these were made outside this page"}),auEl("ul"),auEl("div",{class:"au-row"},close));
  }
  box.querySelector("h3").textContent=auVerSince(ref.at);
  box.querySelector("p.au-note").hidden=ref.who!=="outside";
  const ul=box.querySelector("ul"),next=new Map();
  for(const it of items){const k=auVerKey(ref,it);if(!next.has(k))next.set(k,auVerRows.get(k)||auVerRow(ref,it));}
  for(const [k,li] of auVerRows)if(!next.has(k))li.remove();
  let at=ul.firstChild;
  for(const li of next.values()){if(li===at)at=li.nextSibling;else ul.insertBefore(li,at);}
  auVerRows=next;
  if(had&&!box.contains(document.activeElement))box.focus();
}
// A 409 here means the file moved since this row's preview, not that the page is old: preview again, no reload.
function auVerErr(j){
  const e=auEl("ul");
  if(j.status===409)e.append(auEl("li",{text:"The file changed since this preview, so nothing was written. Revert again to preview it as it is now."}));
  else for(const m of j.errors||[])e.append(auEl("li",{text:m}));
  return auEl("div",{class:"au-err",role:"alert"},e);
}
function auVerRow(ref,it){
  const name=typeof it.title==="string"&&it.title?it.title:it.id;
  const li=auEl("li");
  // The whole head is one button: title and state word. Click folds the diff open under it; nothing else is drawn until then.
  const head=auEl("button",{type:"button",class:"au-chead","aria-expanded":"false"},auEl("span",{class:"au-ct",text:name}),auEl("span",{class:"au-cs",text:AU_VER_WORD[it.state]||String(it.state)}));
  const fold=auEl("div",{class:"au-fold",hidden:""});
  const out=auEl("div",{class:"au-result","aria-live":"polite"});
  const acts=auEl("div",{class:"au-row"});
  let rev=null;
  if(it.revertable)rev=auEl("button",{type:"button",class:"au-do",text:"Revert","aria-label":"Revert "+name});
  if(rev)acts.append(rev);
  else if(typeof it.why==="string"&&it.why)acts.append(auEl("p",{class:"au-why",text:it.why}));
  const go=auEl("a",{class:"au-golink",href:"#r="+encodeURIComponent(it.id),text:"Go to it"});
  go.addEventListener("click",()=>auVerClose(false));
  acts.append(go);
  fold.append(out,acts);
  li.append(head,fold);
  let diff=null,pv=null,busy=false;
  // A preview takes the diff's place; Cancel brings the diff back.
  // While a preview is up its Apply / Cancel are the only actions: Revert and Go to it come back with the diff.
  const redraw=()=>{out.replaceChildren();if(pv)out.append(pv);else if(diff)out.append(diff);acts.style.display=pv&&pv.dataset.preview?"none":"";};
  head.addEventListener("click",()=>{
    // A change that has its place on the page: the row is the index entry for it. The box closes, the record is brought into view with its diff open,
    // and focus goes to its rule (Keep and Undo are on the stepper). Any other row (a removed record, a change outside a review) folds its diff out here.
    if(auMarkItems().some(m=>m.it.id===it.id)){
      auVerClose(false);
      if(auStepTo(it.id,"",true)){const bx=auMarkBox(it.id),rl=bx?bx.querySelector(".au-rule"):null;if(rl)rl.focus({preventScroll:true});}
      return;
    }
    const open=head.getAttribute("aria-expanded")!=="true";
    head.setAttribute("aria-expanded",open?"true":"false");
    fold.hidden=!open;
    if(open&&!diff)diff=auDiffNode(typeof it.diff==="string"?it.diff:"");
    redraw();
  });
  if(rev)rev.addEventListener("click",async()=>{
    if(busy)return;busy=true;
    const j=await auPost("revert",{version:ref.id,id:it.id},true);
    busy=false;
    if(!li.isConnected)return;
    if(!j.ok||typeof j.base!=="string"){pv=auVerErr(j.ok?{errors:["The server did not say which version of the file it checked."]}:j);redraw();return;}
    const base=j.base;
    const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
    const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
    pv=auEl("div",{class:"au-result","data-preview":"1"},auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(typeof j.diff==="string"?j.diff:""),auEl("div",{class:"au-row"},apply,cancel));
    redraw();apply.focus();
    cancel.addEventListener("click",()=>{if(busy)return;pv=null;redraw();rev.focus();});
    apply.addEventListener("click",async()=>{
      if(busy)return;busy=true;apply.disabled=true;cancel.disabled=true;
      const w=await auPost("revert",{version:ref.id,id:it.id},false,{base});
      busy=false;
      if(w.ok){
        const pending=typeof w.diff==="string"&&w.diff.indexOf("approval comes only from Approve")>=0;
        // Disabling Apply took focus off it: the panel takes it, or the Menu button when nothing is left to list.
        auVerDone.add(auVerKey(ref,it));
        // An older versions report still in flight must not bring this row back.
        auVerSeq++;
        const was=auVerPanel;
        auVerSync();
        if(auVerPanel){if(!auVerPanel.contains(document.activeElement))auVerPanel.focus();}
        else if(was){const mb=document.getElementById("more-btn");if(mb)mb.focus();}
        await auDone(w,{say:"Put back "+name+"."+(pending?" It is now pending.":"")});
        return;
      }
      apply.disabled=false;cancel.disabled=false;
      if(!li.isConnected){auSay("Nothing was written: "+name+" changed again before it was saved.");return;}
      pv=auVerErr(w);redraw();rev.focus();
    });
  });
  return li;
}
// Escape closes the panel from anywhere on the page, except from a field or from inside another dialog or menu (that Escape is theirs).
document.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||e.defaultPrevented||!auVerPanel)return;
  const el=e.target;
  if(!(el instanceof Element))return;
  if(el.matches("input,textarea,select,[contenteditable]"))return;
  if(!auVerPanel.contains(el)&&el.closest('[role="dialog"],[role="menu"]'))return;
  e.preventDefault();auVerClose(true);
});
// A press outside the panel closes it too. Focus goes back to the Menu button; a control that was pressed then takes it as usual.
document.addEventListener("pointerdown",(e)=>{
  if(!auVerPanel)return;
  const el=e.target;
  if(el instanceof Node&&auVerPanel.contains(el))return;
  auVerClose(true);
},true);
// ---- Review in place (S25b, pick 1). The records the agent's last review changed carry a rule in the gutter that opens what changed; Keep and Undo for
// the open one are on the stepper. All of it is drawn from the same /author/versions items as the Changes panel (the server reports against the version taken when the review began).
// Keep signs that one record off through the Menu's sign-off write (/author/signoff: dry run for the plan base, then the write bound to it), only
// from a person's own click. Undo puts that one record back through the row's revert. Both go in line with every other write; both wait for the server.
let auMarkBusy=false,auMarkWant=null,auToastForce=false;
// The undecided changes that have a place on the page, in page order: the record is there and still pending. A removed record has no place.
function auMarkItems(){
  const out=[];
  if(!auVer)return out;
  // A record changed since approved is in the queue whoever changed it; when the agent's review lists it too, it is shown once, against the approved text.
  const since=auSinceItems(),own=new Set(since.map(it=>it.id));
  const its=(auVer.review&&auVer.ref?auVerItems().filter(it=>!own.has(it.id)):[]).concat(since);
  for(const it of its){
    if(it.state==="removed")continue;
    const rec=findRec(it.id);
    if(!rec||rec.getAttribute("data-status")!=="pending")continue;
    out.push({it:it,rec:rec});
  }
  out.sort((a,b)=>a.rec===b.rec?0:(a.rec.compareDocumentPosition(b.rec)&Node.DOCUMENT_POSITION_FOLLOWING)?-1:1);
  return out;
}
// What Keep all may sign: the agent's changes only. A record changed since approved by anyone else is kept one at a time, with its diff open
// (Blake, 2026-12-09); one the agent's review also lists is the agent's change and stays in.
function auKeepAllItems(){
  const mine=new Set(auVer&&auVer.review&&auVer.ref?auVerItems().map(it=>it.id):[]);
  return auMarkItems().filter(m=>m.it.since!==true||mine.has(m.it.id));
}
function auMarkRemoved(){
  if(!auVer||!auVer.review)return 0;
  return auVerItems().filter(it=>it.state==="removed").length;
}
const auMarkKey=(it)=>it.id+"\\n"+it.state+"\\n"+auSinceKey(it)+"\\n"+(typeof it.diff==="string"?it.diff:"");
// The stepper's Keep, Undo and Keep all are locked with the rest while a write is on its way. Once it is over the stepper is drawn as things are now,
// and a focus that was asked for while its button was locked is given.
function auMarkLock(on){
  document.querySelectorAll(".au-mb,.ag-cb,.au-sk").forEach(b=>{b.disabled=on;});
  if(!on){auStepSync();auStepFocusDue();}
}
function auMarkName(it){return typeof it.title==="string"&&it.title?it.title:it.id;}
function auMarkBox(id){return main.querySelector('.au-mark[data-au-mark="'+CSS.escape(String(id))+'"]');}
// The marks follow the list: one for each undecided record, none for the rest. A mark that stays is kept (its open diff, focus); one whose change moved is drawn again.
function auMarkSync(){
  if(typeof main==="undefined"||!main)return;
  const list=auMarkItems(),want=new Map();
  for(const m of list)want.set(m.it.id,m);
  if(auDiffAt&&!want.has(auDiffAt))auDiffAt=null;
  const had=new Map();
  let moved=false;
  main.querySelectorAll(".au-mark").forEach(x=>{
    const id=x.getAttribute("data-au-mark"),m=want.get(id);
    const host=m?(m.rec.querySelector(":scope > .rbody")||m.rec):null;
    if(m&&x.parentNode===host&&x.getAttribute("data-k")===auMarkKey(m.it))return;
    // The change whose diff is open is not the one that was being read any more.
    if(m&&id===auDiffAt&&x.getAttribute("data-k")!==auMarkKey(m.it))moved=true;
    const a=document.activeElement;
    had.set(id,a&&x.contains(a)?a.getAttribute("data-au")||"":"");
    auDiffUndraw(x);
    x.remove();
  });
  for(const m of list){
    const host=m.rec.querySelector(":scope > .rbody")||m.rec;
    if(host.querySelector(":scope > .au-mark"))continue;
    const box=auMark(m.it);
    host.append(box);
    // The open diff belongs to the record, not to the node: a record drawn again gets it back.
    if(m.it.id===auDiffAt)auDiffDraw(box,m.it);
    const f=had.get(m.it.id);
    if(f){const b=box.querySelector('[data-au="'+f+'"]');if(b)b.focus({preventScroll:true});}
  }
  // A decision was made: the next undecided change is stepped to (its diff open, focus on the stepper button that was used); after the last one focus goes to the
  // Menu button. The live region says what was done and where the stepper is now. The step waits for this turn to end: a page redraw in progress puts the scroll
  // back where it was as its last act, and would undo the step's own scroll.
  const w=auMarkWant;
  if(w&&!w.ids.some(id=>want.has(id))){
    auMarkWant=null;
    const next=(w.pref||[]).find(id=>want.has(id));
    if(next){
      auStepFocus=w.verb==="Put back"?"undo":"keep";
      setTimeout(()=>{if(!auStepTo(next,w.verb+". ",false))auSay(w.verb+".");auStepFocusDue();},0);
    }else{
      auSay(w.verb+"."+(list.length?" "+list.length+" left.":""));
      if(!list.length){const mb=document.getElementById("more-btn");if(mb)mb.focus();}
    }
  }
  auStepSync();
  // Said on the stepper (seen) and in the live region (heard), after the stepper is drawn: the diff under Keep is a new one.
  if(moved&&auDiffAt){auStepSay("This change moved.");auSay("This change moved");}
}
// At rest a mark is its gutter rule and nothing else: no word, no buttons. The rule is a button that says what happened to the record and opens what changed.
function auMark(it){
  const name=auMarkName(it);
  const word=it.since===true?"Changed since approved":it.state==="added"?"New":it.state==="renamed"?"Renamed":"Changed";
  const box=auEl("div",{class:"au-mark","data-au-mark":it.id,"data-k":auMarkKey(it)});
  const rule=auEl("button",{type:"button",class:"au-rule","data-au":"rule","aria-expanded":"false","aria-label":word+": "+name});
  const fold=auEl("div",{class:"au-mfold",hidden:""});
  // Where Keep and Undo (on the stepper) say what went wrong with this record, and where Undo's preview of a hand-edited record is drawn.
  const out=auEl("div",{class:"au-mout",role:"status","aria-live":"polite"});
  box.append(rule,fold,out);
  rule.addEventListener("click",()=>{if(auDiffAt===it.id)auDiffClose(false);else auDiffShow(it.id);});
  return box;
}
// ---- What changed, word by word (pick 1). Two plain texts (the words a reader sees, one line per paragraph, from the server) are split into words;
// white space is not compared, a paragraph break is a token like a word. No pattern is run over the text.
// A token is its text and whether white space stood before it (sp), so the words are set again as they were spaced. Words are cut by the browser's own
// word segmenter (Intl.Segmenter), which also cuts text written without spaces (Chinese, Japanese, Thai); where there is none, at each space.
let auSeg=null,auSegTried=false;
function auWordToks(s){
  if(!auSegTried){
    auSegTried=true;
    try{if(typeof Intl!=="undefined"&&typeof Intl.Segmenter==="function")auSeg=new Intl.Segmenter(undefined,{granularity:"word"});}catch(e){auSeg=null;}
  }
  const out=[],lines=String(s).split("\\n");
  for(let i=0;i<lines.length;i++){
    if(i)out.push({t:"\\n",sp:false});
    // The first word after a paragraph break that went still stands apart from the word before it.
    let sp=i>0;
    if(auSeg){
      for(const g of auSeg.segment(lines[i])){
        const w=g.segment;
        if(w.trim()===""){sp=true;continue;}
        out.push({t:w,sp:sp});sp=false;
      }
    }else for(const w of lines[i].split(" "))if(w)out.push({t:w,sp:true});
  }
  return out;
}
// [kind, token] in reading order: 0 stays, -1 went, 1 is new. Longest common run of words, after the same start and end are set aside. Null when the
// middle is too large to compare (over two million pairs): the caller shows the line diff, never a word diff that is not one.
function auWordOps(a,b){
  const n=a.length,m=b.length,ops=[];
  let s=0;while(s<n&&s<m&&a[s].t===b[s].t)s++;
  let e=0;while(e<n-s&&e<m-s&&a[n-1-e].t===b[m-1-e].t)e++;
  for(let i=0;i<s;i++)ops.push([0,b[i]]);
  const x=a.slice(s,n-e),y=b.slice(s,m-e),p=x.length,q=y.length;
  if(p&&q&&p*q>2000000)return null;
  if(!p||!q){for(const t of x)ops.push([-1,t]);for(const t of y)ops.push([1,t]);}
  else{
    const W=q+1,L=new Uint16Array((p+1)*W);
    for(let i=p-1;i>=0;i--)for(let j=q-1;j>=0;j--)L[i*W+j]=x[i].t===y[j].t?L[(i+1)*W+j+1]+1:Math.max(L[(i+1)*W+j],L[i*W+j+1]);
    let i=0,j=0;
    while(i<p&&j<q){
      if(x[i].t===y[j].t){ops.push([0,y[j]]);i++;j++;}
      else if(L[(i+1)*W+j]>=L[i*W+j+1]){ops.push([-1,x[i]]);i++;}
      else{ops.push([1,y[j]]);j++;}
    }
    while(i<p)ops.push([-1,x[i++]]);
    while(j<q)ops.push([1,y[j++]]);
  }
  for(let i=0;i<e;i++)ops.push([0,b[m-e+i]]);
  return ops;
}
// The diff as prose: words that went are struck (del), new words are marked (ins), each run with a "-" or "+" only a screen reader meets. Text only, through
// textContent. Null when the two texts are too large to compare word by word.
function auWordDiff(before,after,name){
  const ops=auWordOps(auWordToks(before),auWordToks(after));
  if(!ops)return null;
  const box=auEl("div",{class:"au-wd",role:"group","aria-label":"What changed in "+name});
  // A paragraph is its runs, [kind, text]; the space between two runs of different kinds is plain text, in neither.
  const paras=[[]];
  for(const op of ops){
    const k=op[0],tok=op[1];
    // A paragraph break that stays or is new starts a paragraph; one that went leaves its words running on.
    if(tok.t==="\\n"){if(k>=0)paras.push([]);continue;}
    const para=paras[paras.length-1],last=para[para.length-1];
    if(!last){para.push([k,tok.t]);continue;}
    if(last[0]===k){last[1]+=(tok.sp?" ":"")+tok.t;continue;}
    if(tok.sp){
      if(k===0){para.push([0," "+tok.t]);continue;}
      if(last[0]===0)last[1]+=" ";else para.push([0," "]);
    }
    para.push([k,tok.t]);
  }
  for(const para of paras){
    if(!para.length)continue;
    const p=auEl("p");
    for(const sg of para){
      if(sg[0]===0)p.append(sg[1]);
      else p.append(auEl(sg[0]<0?"del":"ins",null,auEl("span",{class:"vh",text:sg[0]<0?"-":"+"}),sg[1]));
    }
    box.append(p);
  }
  return box;
}
// A change outside the words of the record (pick 2: an evidence's source, a label, alt text) as words: one line for each, its plain name ("Source:") and
// the word diff of the value before and after. The server names them (it.attrs); every value goes in as text. Null when there is none to show.
function auAttrLines(it){
  if(!Array.isArray(it.attrs)||!it.attrs.length)return null;
  const box=auEl("div",{class:"au-wa"}),one=(s)=>s.split("\\n").join(" ");
  for(const a of it.attrs){
    if(!a||typeof a.name!=="string"||typeof a.before!=="string"||typeof a.after!=="string"||a.before.length>AU_WORD_MAX||a.after.length>AU_WORD_MAX)continue;
    const wd=auWordDiff(one(a.before),one(a.after),a.name+" of "+auMarkName(it));
    const p=wd?wd.querySelector("p"):null;
    if(!p)continue;
    p.prepend(auEl("span",{class:"au-wk",text:a.name+":"})," ");
    box.append(wd);
  }
  return box.firstChild?box:null;
}
// Open one mark. A text record: the word diff takes the place of its words (the words are hidden, not removed, and come back on close). The line diff
// folds out under the record when there is no word diff (a drawn record: flow, chart, mock, schema; words that read the same before and after; a text
// over the server's cap or too large to compare word by word), and also under the word diff when the server says the change is more than those words
// (it.more: an attribute, a label, a link target, code). Nothing that Keep would sign is left out of what is shown.
// A record put back as it was signed off (it.restored) has no diff to read: it says so.
const AU_WORD_MAX=20000;
function auDiffDraw(box,it){
  const host=box.parentNode,rule=box.querySelector(".au-rule"),fold=box.querySelector(".au-mfold");
  if(!host||!rule||!fold)return;
  auDiffUndraw(box);
  rule.setAttribute("aria-expanded","true");
  // The tag (pick 2). The diff under it is against the text as last approved; with no copy of that text kept there is no diff at all (it.why says so).
  if(it.since===true)fold.append(auEl("p",{class:"au-why au-back au-since",text:"Changed since approved"}));
  const bare=it.since===true&&!it.ver;
  if(bare)fold.hidden=false;
  else if(it.restored===true)fold.append(auEl("p",{class:"au-why au-back",text:"Back as you approved it. Keep approves it again."}));
  else{
    const rec=host.closest?host.closest(".rec"):null;
    const prose=host.querySelector(":scope > .body")||host.querySelector(":scope > .pq");
    const words=typeof it.before==="string"&&typeof it.after==="string"&&it.before.length<=AU_WORD_MAX&&it.after.length<=AU_WORD_MAX&&it.before!==it.after&&!!prose&&!(rec&&rec.classList.contains("au-editing"));
    const wd=words?auWordDiff(it.before,it.after,auMarkName(it)):null;
    if(wd){
      // The diff reads as the record does: its words' own size, weight and face.
      const cs=getComputedStyle(prose);
      wd.style.fontFamily=cs.fontFamily;wd.style.fontSize=cs.fontSize;wd.style.fontWeight=cs.fontWeight;wd.style.lineHeight=cs.lineHeight;
      host.insertBefore(wd,prose);
      host.classList.add("au-din");
    }
    // What changed on the opening line (a source, a label: it.attrs) reads as words too; the line diff stays under it, so nothing is left out.
    const al=auAttrLines(it);
    if(al)fold.append(al);
    if(!wd||it.more===true)fold.append(auDiffNode(typeof it.diff==="string"?it.diff:""));
  }
  if(!it.revertable&&typeof it.why==="string"&&it.why)fold.append(auEl("p",{class:"au-why",text:it.why}));
  fold.hidden=!fold.firstChild;
}
function auDiffUndraw(box){
  const host=box.parentNode,rule=box.querySelector(".au-rule"),fold=box.querySelector(".au-mfold");
  if(host&&host.classList){host.classList.remove("au-din");host.querySelectorAll(":scope > .au-wd").forEach(n=>n.remove());}
  if(rule)rule.setAttribute("aria-expanded","false");
  if(fold){fold.hidden=true;fold.replaceChildren();}
}
// One diff is open at a time: opening another closes the one before.
function auDiffShow(id){
  const m=auMarkItems().find(x=>x.it.id===id),box=m?auMarkBox(id):null;
  if(!box)return false;
  if(auDiffAt&&auDiffAt!==id){const b=auMarkBox(auDiffAt);if(b)auDiffUndraw(b);}
  auDiffAt=id;
  auDiffDraw(box,m.it);
  auStepSync();
  return true;
}
// back: focus goes to the record's rule (Escape, or the stepper button that had focus is gone with the diff).
function auDiffClose(back){
  const id=auDiffAt;if(!id)return;
  const b=auMarkBox(id);
  if(b)auDiffUndraw(b);
  auDiffAt=null;
  if(back){const r=b?b.querySelector(".au-rule"):null;if(r)r.focus({preventScroll:true});}
  auStepSync();
}
// Escape closes the open diff from the record, the stepper or the page; a field, a dialog and a menu keep their own Escape.
document.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||e.defaultPrevented||(!auDiffAt&&!auAllShown))return;
  const el=e.target;
  if(!(el instanceof Element))return;
  if(el.matches("input,textarea,select,[contenteditable]"))return;
  if(el.closest('[role="dialog"],[role="menu"]'))return;
  e.preventDefault();
  // The Keep all list, when it is open, closes first; the diff is the press after.
  if(auAllShown)auAllClose(false);else auDiffClose(true);
});
// ---- The stepper (pick 1): one quiet row where the undo toast sits, up while changes wait for review. "2 of 7", previous, next, then Keep and Undo for the
// change whose diff is open, then Keep all. With no diff open it says how many there are, and Keep and Undo are not drawn: nothing is decided unseen.
// Keep all signs nothing by itself: it opens the list of the records it would sign off, by name (the Menu's sign-off list, soRows), and the button under
// that list signs exactly those. Keep, Undo and Keep all are the existing writes (auKeepOne, auUndoOne, agKeepAll); the stepper adds none of its own.
function auStepSay(t){if(auStepEl)auStepEl.querySelector(".au-ssay").textContent=t;}
// auAllShown: the plan (agPlanNow: the server's list and its plan base) whose records the open Keep all list names. Null while the list is closed.
let auAllShown=null;
function auAllBox(){return auStepEl?auStepEl.querySelector(".au-sall"):null;}
function auAllDraw(){
  const box=auAllBox(),plan=auAllShown;
  if(!box||!plan)return;
  const marks=auMarkItems(),n=plan.ids.length,head="Keep all signs off "+n+(n===1?" record":" records");
  // Each name as the server gave it with the list; a row goes to its record and opens its diff, and the list stays.
  const lines=plan.ids.map(id=>{const m=marks.find(x=>x.it.id===id),t=plan.titles&&typeof plan.titles[id]==="string"?plan.titles[id]:"";return {id:id,title:t||(m?auMarkName(m.it):id)};});
  const go=auEl("button",{type:"button",class:"au-sb au-sk au-sgo","data-au":"all-go",text:"Keep these "+n});
  go.disabled=auMarkBusy;
  const no=auEl("button",{type:"button",class:"au-sb","data-au":"all-no",text:"Cancel"});
  box.setAttribute("aria-label",head);
  box.replaceChildren(auEl("p",{class:"au-sall-h",text:head}),auEl("div",{class:"so-list"},...soRows(lines)),auEl("div",{class:"au-sall-acts"},go,no));
  box.hidden=false;
}
function auAllOpen(){
  const plan=typeof agPlanNow==="function"?agPlanNow():null,box=auAllBox();
  if(!plan||!box||auMarkBusy)return;
  auAllShown=plan;
  auAllDraw();
  auStepSay("");
  auStepSync();
  // Focus goes to the list itself, never to the button that signs.
  box.focus({preventScroll:true});
}
// The list is gone and nothing else moves (focus is the caller's).
function auAllDrop(){
  auAllShown=null;
  const box=auAllBox();
  if(box){box.hidden=true;box.replaceChildren();}
  const all=auStepEl?auStepEl.querySelector('[data-au="all"]'):null;
  if(all)all.setAttribute("aria-expanded","false");
}
// Keep these was pressed (agKeepAll): the list has done its work. Focus, if it was in the list, waits on the next change button while the write runs
// (Keep all is locked then); when nothing is left the stepper goes and focus goes to the Menu button with it.
function auAllSent(){
  const box=auAllBox(),had=!!box&&box.contains(document.activeElement);
  auAllDrop();
  if(had&&auStepUp()){const nx=auStepEl.querySelector('[data-au="next"]');if(nx)nx.focus({preventScroll:true});}
}
// back: focus goes to Keep all (or, while that is off, to the next change button), as it does when focus was in the list.
function auAllClose(back){
  if(!auAllShown)return;
  const box=auAllBox(),had=!!box&&box.contains(document.activeElement);
  auAllDrop();
  auStepSync();
  if((back||had)&&auStepUp()){
    const all=auStepEl.querySelector('[data-au="all"]'),to=all&&!all.disabled?all:auStepEl.querySelector('[data-au="next"]');
    if(to)to.focus({preventScroll:true});
  }
}
function auStepBuild(){
  const b=(cls,au,text,label)=>{const x=auEl("button",{type:"button",class:cls,"data-au":au,text:text});if(label)x.setAttribute("aria-label",label);return x;};
  const prev=b("au-sb","prev","↑","Previous change"),next=b("au-sb","next","↓","Next change");
  const keep=b("au-sb au-sk au-sgo","keep","Keep"),undo=b("au-sb au-sk","undo","Undo"),all=b("au-sb au-sk","all","Keep all");
  all.setAttribute("aria-expanded","false");all.setAttribute("aria-controls","au-sall");
  const allBox=auEl("div",{class:"au-sall",id:"au-sall",role:"group",tabindex:"-1",hidden:""});
  auStepEl=auEl("div",{class:"au-step",role:"group","aria-label":"Changes to review",hidden:""},allBox,auEl("span",{class:"au-sn"}),prev,next,keep,undo,all,auEl("p",{class:"au-ssay",role:"status","aria-live":"polite"}));
  prev.addEventListener("click",()=>auStepGo(-1));
  next.addEventListener("click",()=>auStepGo(1));
  const cur=()=>auDiffAt?auMarkItems().find(m=>m.it.id===auDiffAt)||null:null;
  const out=(id)=>{const bx=auMarkBox(id);return (bx&&bx.querySelector(".au-mout"))||auEl("div");};
  // Only a person's own click or key signs anything off: a script's dispatched event (isTrusted false) does nothing.
  keep.addEventListener("click",(e)=>{if(!e.isTrusted)return;const m=cur();if(m)auKeepOne(m.it,auMarkName(m.it),out(m.it.id),keep);});
  // Undo on a record changed since approved brings its approval back with the text, so it too is only a person's own click or key.
  undo.addEventListener("click",(e)=>{const m=cur();if(m&&m.it.revertable&&m.it.restored!==true&&(m.it.since!==true||e.isTrusted))auUndoOne(m.it,auMarkName(m.it),out(m.it.id),undo);});
  // Keep all shows what it would sign off first; it writes nothing.
  all.addEventListener("click",()=>{if(auAllShown)auAllClose(true);else auAllOpen();});
  allBox.addEventListener("click",(e)=>{
    const t=e.target&&e.target.closest?e.target.closest("button"):null;if(!t)return;
    const a=t.getAttribute("data-au");
    if(a==="all-no"){auAllClose(true);return;}
    // Exactly the list on screen is signed off (agKeepAll refuses any other plan), and only from a person's own click or key.
    if(a==="all-go"){if(e.isTrusted&&auAllShown&&typeof agKeepAll==="function")agKeepAll(auAllShown);return;}
    const id=t.getAttribute("data-so");if(id)auStepTo(id,"",true);
  });
  auStepEl.addEventListener("keydown",(e)=>{
    // Escape closes the open list first; the diff's own Escape (on the document) is the press after.
    if(e.key==="Escape"&&auAllShown&&!e.defaultPrevented){e.preventDefault();auAllClose(true);return;}
    // A held key decides one change, not the ones that step in under it.
    if(e.repeat&&(e.key==="Enter"||e.key===" ")&&e.target&&e.target.closest&&e.target.closest(".au-sk"))e.preventDefault();
  });
  if(typeof ResizeObserver==="function")new ResizeObserver(()=>auToastSize()).observe(auStepEl);
  document.body.append(auStepEl);
}
function auStepSync(){
  if(typeof main==="undefined"||!main)return;
  const list=auMarkItems(),n=list.length;
  if(auDiffAt&&!list.some(m=>m.it.id===auDiffAt))auDiffAt=null;
  const toast=main.querySelector(".au-undo");
  const aside=auToastForced&&!!toast&&!toast.hidden;
  if(!n||aside){
    if(auStepUp()){
      const had=auStepEl.contains(document.activeElement);
      if(auAllShown)auAllDrop();
      auStepEl.hidden=true;
      if(had&&!aside){const mb=document.getElementById("more-btn");if(mb)mb.focus();}
      auToastSize();
      // Nothing left to review: the toast for the last change has its corner back.
      if(!n)auToastBack();
    }
    return;
  }
  // The toast is for the last change only, and hides while the stepper is up.
  if(toast&&!toast.hidden)auToastYield();
  if(!auStepEl)auStepBuild();
  const q=(a)=>auStepEl.querySelector('[data-au="'+a+'"]');
  const i=list.findIndex(m=>m.it.id===auDiffAt),cur=i<0?null:list[i];
  const count=cur?(i+1)+" of "+n:n+(n===1?" change":" changes"),sn=auStepEl.querySelector(".au-sn");
  if(sn.textContent!==count)sn.textContent=count;
  const keep=q("keep"),undo=q("undo"),all=q("all");
  // A record put back as it was signed off has nothing left to undo.
  keep.hidden=!cur;undo.hidden=!cur||!cur.it.revertable||cur.it.restored===true;
  // Keep waits while the page is drawn from another file than the changes were read from (a write or a live change on its way to the page).
  keep.disabled=auMarkBusy||!auVerCurrent();
  // So does Undo on a record changed since approved: it puts the approval back, for the text the diff on screen showed.
  undo.disabled=auMarkBusy||(!!cur&&cur.it.since===true&&!auVerCurrent());
  if(cur){keep.setAttribute("aria-label","Keep "+auMarkName(cur.it));undo.setAttribute("aria-label","Undo "+auMarkName(cur.it));}
  // Keep all is bound to the list the server gave a plan base for (agPlanNow); it waits for that list to be current and says how many. Which ones is the
  // list it opens (auAllDraw), on screen, not in a label.
  let plan=null;
  try{if(typeof agPlanNow==="function")plan=agPlanNow();}catch(e){}
  const label=plan?"Keep all "+plan.ids.length:"Keep all";
  if(all.textContent!==label)all.textContent=label;
  all.disabled=!plan||auMarkBusy;
  // Nothing the agent changed is waiting (only records changed since approved): there is no Keep all, each is kept on its own.
  all.hidden=!auKeepAllItems().length;
  // The open list names one plan. A new one (the file or the changes moved) is drawn in its place and said; with none ready the list closes, since nothing
  // can be signed from a list that is not current.
  if(auAllShown&&plan!==auAllShown){
    const box=auAllBox(),had=!!box&&box.contains(document.activeElement);
    if(plan){auAllShown=plan;auAllDraw();if(had&&box)box.focus({preventScroll:true});auStepSay("The list changed.");}
    else{auAllDrop();if(had){const nx=q("next");if(nx)nx.focus({preventScroll:true});}auStepSay("The changes moved. Open Keep all again.");}
  }
  all.setAttribute("aria-expanded",auAllShown?"true":"false");
  const go=auStepEl.querySelector('[data-au="all-go"]');if(go)go.disabled=auMarkBusy;
  const rose=auStepEl.hidden;
  auStepEl.hidden=false;
  auToastSize();
  // The stepper comes up after a write (Accept on a reply card): what has focus, often that card, is scrolled clear of it.
  if(rose)auCornerClear(document.activeElement);
  // Keep is locked after a write until the changes are read again from the new file; the focus it was owed lands then, unless the person moved on.
  if(auStepFocus&&!keep.disabled){const a=document.activeElement;if(!a||a===document.body||auStepEl.contains(a))auStepFocusDue();}
}
// A focus asked for while the stepper's buttons were locked (a write on its way) is given once they are not.
function auStepFocusDue(){
  if(!auStepFocus||!auStepUp())return;
  let b=auStepEl.querySelector('[data-au="'+auStepFocus+'"]');
  if(b&&b.hidden)b=auStepEl.querySelector('[data-au="keep"]');
  if(!b||b.hidden||b.disabled)return;
  auStepFocus="";
  b.focus({preventScroll:true});
}
function auStepGo(dir){
  const list=auMarkItems();
  if(!list.length)return;
  const i=list.findIndex(m=>m.it.id===auDiffAt);
  const m=list[i<0?(dir>0?0:list.length-1):(i+dir+list.length)%list.length];
  auStepTo(m.it.id,"",true);
}
// To one change: what holds its record is opened, its diff is opened, it is scrolled clear of the bar and the stepper, and the live region says where
// the stepper is ("Kept. 2 of 6: title"). Focus is not moved here. smooth: a person's own step; a step after a write is not animated.
function auStepTo(id,lead,smooth){
  let m=auMarkItems().find(x=>x.it.id===id);
  if(!m)return false;
  const r=(typeof revealRecord==="function"?revealRecord(id):null)||m.rec;
  for(let p=r.parentElement?r.parentElement.closest("details"):null;p;p=p.parentElement?p.parentElement.closest("details"):null)p.open=true;
  r.open=true;
  if(!auDiffShow(id))return false;
  auStepSay("");
  const list=auMarkItems(),i=list.findIndex(x=>x.it.id===id);
  m=list[i]||m;
  // A record taller than most of the screen is shown from its top; a short one sits in the middle.
  const tall=innerWidth<600||m.rec.getBoundingClientRect().height>innerHeight*0.5;
  m.rec.scrollIntoView({behavior:smooth&&!(typeof reducedMotion==="function"&&reducedMotion())?"smooth":"auto",block:tall?"start":"center"});
  auSay((lead||"")+(i+1)+" of "+list.length+": "+auMarkName(m.it));
  return true;
}
// Where focus goes after deciding this one: the changes after it in page order, then the ones before.
function auMarkPref(id){
  const order=auMarkItems().map(m=>m.it.id),i=order.indexOf(id);
  return i<0?order:order.slice(i+1).concat(order.slice(0,i));
}
function auMarkMsg(j,what){
  if(j.status===409)return "The doc changed. Check it again.";
  if(j.status===0)return "The server is not answering.";
  return j.errors&&j.errors[0]?String(j.errors[0]):what;
}
async function auSignoffPost(body){
  const run=async()=>{
    try{
      const r=await fetch("/author/signoff",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify(body)});
      let x;try{x=await r.json();}catch(e){x={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
      x.status=r.status;return x;
    }catch(e){return {ok:false,status:0,errors:[]};}
  };
  if(body.dry===true)return run();
  // In line with every other write, so it carries the hash the one before it left; auBusy keeps the live feed from drawing alongside it.
  const p=auQ.then(run,run);auQ=p.catch(()=>{});
  auBusy++;
  try{return await p;}finally{auBusy--;}
}
// Sign off exactly these records. With a plan base (Keep all: the list the person was shown) it is written bound to that base; without one (Keep on one
// record) the server's dry run gives the base for exactly that one record, and the write follows at once. The server signs off nothing it did not list.
// page: the hash of the file the person was looking at (AU_BASE then): the server refuses (409) when the file moved since.
async function auKeep(ids,base,page){
  let b=base,pg=typeof page==="string"?page:AU_BASE;
  if(typeof b!=="string"){
    const d=await auSignoffPost({ids:ids,dry:true,page:pg});
    if(!d.ok)return d;
    const got=Array.isArray(d.lines)?d.lines.map(l=>l&&l.id):[];
    if(typeof d.base!=="string"||got.length!==ids.length||ids.some(x=>got.indexOf(x)<0))return {ok:false,status:409,errors:[]};
    b=d.base;
  }
  const j=await auSignoffPost({ids:ids,base:b,page:pg});
  if(j.ok&&typeof j.base==="string")auSetBase(j.base);
  return j;
}
async function auKeepOne(it,name,out,btn){
  // Set before any await: a second press (double click, held key) finds it and does nothing.
  // The page must be drawn from the file this change was read from: the diff on screen is then the one being signed.
  if(auMarkBusy||!auVerCurrent())return;
  auMarkBusy=true;auMarkLock(true);out.textContent="";
  try{
    const pref=auMarkPref(it.id);
    // page: the file the versions report (and so this diff) was read from. The server refuses (409) when the file moved since.
    const j=await auKeep([it.id],undefined,auVerBase());
    if(j.ok){
      auMarkWant={ids:[it.id],verb:"Kept",pref:pref};
      await auDone(j,{});
      return;
    }
    out.textContent=auMarkMsg(j,"Could not keep it.");
    auMarkWant=null;
    auVerLoad();
  }finally{auMarkBusy=false;auMarkLock(false);if(btn&&btn.isConnected&&!auMarkWant)btn.focus({preventScroll:true});}
}
// What Undo asks the server for. A record changed since approved (pick 2) goes back as its saved version held it approved and is approved again, by the
// person pressing, today (approved:true; the server stamps it). ah is the hash of the approved text the diff on screen was made from, as the server gave
// it with the item: the server puts back that text or nothing.
function auUndoArgs(it,ref){return it.since===true?{version:ref.id,id:it.id,approved:true,ah:typeof it.ah==="string"?it.ah:""}:{version:ref.id,id:it.id};}
async function auUndoOne(it,name,out,btn){
  const since=it.since===true;
  // Undo on a record changed since approved signs: like Keep, only while the page is drawn from the file its diff was read from.
  if(auMarkBusy||(since&&!auVerCurrent()))return;
  auMarkBusy=true;auMarkLock(true);out.textContent="";
  const ref=since?(it.ver?auSinceRef(it):null):auVer&&auVer.ref;
  let preview=null,pref=[];
  try{
    if(!ref){out.textContent="The doc changed. Check it again.";return;}
    pref=auMarkPref(it.id);
    // The dry run gives the base of the file it read: the write is refused (409) when the file moved since, so nothing the preview did not see is written.
    const d=await auPost("revert",auUndoArgs(it,ref),true);
    if(!d.ok||typeof d.base!=="string"){out.textContent=auMarkMsg(d,"Could not put it back.");auVerLoad();return;}
    // The approval comes back only onto the file the diff was read from, not one that moved under the dry run.
    if(since&&d.base!==auVerBase()){out.textContent="The doc changed. Check it again.";auVerLoad();return;}
    // The server says the record is not as the agent left it (a hand edit): Undo would drop that too, so it previews first.
    if(it.handEdited){preview=d;return;}
    await auUndoWrite(it,ref,d.base,pref,out);
  }finally{auMarkBusy=false;auMarkLock(false);if(preview)auUndoPreview(it,ref,preview,out,btn,pref);else if(btn&&btn.isConnected&&!auMarkWant)btn.focus({preventScroll:true});}
}
async function auUndoWrite(it,ref,base,pref,out){
  const w=await auPost("revert",auUndoArgs(it,ref),false,{base:base});
  if(w.ok){
    auVerDone.add(auVerKey(ref,it));
    // An older versions report still in flight must not bring it back.
    auVerSeq++;
    auMarkWant={ids:[it.id],verb:"Put back",pref:pref};
    auVerSync();
    await auDone(w,{});
    return true;
  }
  out.textContent=auMarkMsg(w,"Could not put it back.");
  auMarkWant=null;
  auVerLoad();
  return false;
}
// The existing preview (as the Changes row shows it): the diff of what Undo would write, then Apply or Cancel. Nothing is written before Apply.
function auUndoPreview(it,ref,d,out,btn,pref){
  const apply=auEl("button",{type:"button",class:"au-mb au-mk",text:"Apply"}),cancel=auEl("button",{type:"button",class:"au-mb",text:"Cancel"});
  out.replaceChildren(auEl("span",{text:"This was also changed by hand. Preview only, nothing written yet."}),auDiffNode(typeof d.diff==="string"?d.diff:""),auEl("div",{class:"au-mrow"},apply,cancel));
  apply.focus({preventScroll:true});
  cancel.addEventListener("click",()=>{out.replaceChildren();if(btn&&btn.isConnected)btn.focus({preventScroll:true});});
  apply.addEventListener("click",async(e)=>{
    // On a record changed since approved Apply brings the approval back: only a person's own click or key, as on the stepper's Undo.
    if(auMarkBusy||(it.since===true&&!e.isTrusted))return;
    auMarkBusy=true;auMarkLock(true);
    try{await auUndoWrite(it,ref,d.base,pref,out);}finally{auMarkBusy=false;auMarkLock(false);}
  });
}
// One change, checked then written: the dry run's diff (or the server's refusal), then Apply. Shared by the in-place
// editor, Delete and the heading rename. write() skips the preview, for a change with nothing to warn about.
function auProposer(o){
  o=o||{};
  const result=auEl("div",{"aria-live":"polite"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"}),cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-row"},apply,cancel);actions.hidden=true;
  let pending=null,busy=false;
  const fail=(j)=>{
    pending=null;actions.hidden=true;
    // A refusal the caller can say in plain words (o.refused gives the nodes, or null for the server's list).
    if(o.refused&&j.status!==409){const v=o.refused(j);if(v){result.replaceChildren(...v);return;}}
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const box=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(box);
    result.replaceChildren(box);
  };
  const clear=()=>{pending=null;actions.hidden=true;result.replaceChildren();};
  async function propose(op,args,focusApply){
    if(busy)return;busy=true;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Checking..."}));
    const j=await auPost(op,args,true);busy=false;
    if(!j.ok){fail(j);return;}
    pending={op,args};actions.hidden=false;apply.disabled=false;
    if(o.view)result.replaceChildren(...o.view(j));
    else result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(j.diff));
    if(focusApply)apply.focus();
  }
  // Resolves true when the change is written (and the page drawn again), false when it is not (the reason is shown in result).
  async function write(op,args,extra){
    if(busy)return false;busy=true;
    const j=await auPost(op,args,false);busy=false;
    if(j.ok){
      if(args&&typeof args.id==="string")auMineAdd(args.id);
      let ex=extra||{};
      // The server kept no copy (j.undo is false): the toast must not offer an Undo that cannot work, and says so.
      if(j.undo===false&&typeof ex.quick==="string"){ex=Object.assign({},ex);ex.say=ex.quick+" It cannot be undone.";delete ex.quick;}
      await auDone(j,Object.assign({say:auSaid(op,j.id)},o.done?o.done(j):{},ex));return true;
    }
    fail(j);
    return false;
  }
  apply.addEventListener("click",()=>{if(!pending||busy)return;apply.disabled=true;const p=pending;return write(p.op,p.args);});
  cancel.addEventListener("click",clear);
  return {result,actions,propose,write,clear,apply,ready:()=>!!pending&&!busy,note:(t)=>{result.replaceChildren(auEl("p",{class:"au-note",text:t}));}};
}
// What a click on a record's words edits: its text. A record with no text of its own (a drawing) is changed from the CLI or MCP.
function auInlineKey(rec){return Object.prototype.hasOwnProperty.call(AU_BODIES,rec.dataset.recordId)?"text":null;}
// Edit in place: the record's text in a box where the record stands, with no Save row. It saves on blur and on Cmd/Ctrl+Enter
// (base-checked, one undo step, as before) and Esc cancels. Only one is open at a time: opening another saves this one first.
// A change with something to warn about (an approved record that goes back to pending, a record that has evidence, a record whose
// body is structured) is shown as a diff first and waits for Apply, so blur never writes it unseen. Delete is behind a small "..."
// that exists only while the record is open; it writes at once and the Undo toast takes it back.
function auFocusBody(rec){
  const rb=rec&&rec.querySelector?rec.querySelector(":scope > .rbody"):null;
  if(!rb||typeof rb.focus!=="function")return;
  rb.setAttribute("tabindex","-1");rb.style.outline="none";
  rb.focus({preventScroll:true});
}
// A refused delete in plain words (P22): no ids, no red box. When all that holds it is its own evidence, one action deletes
// it with its sources: the same delete op with with-evidence, one write and one undo step, checked again by the server.
let auDelByKey=false;
function auDelRefused(rec,id,j,dx){
  const errs=Array.isArray(j.errors)?j.errors.map(String):[],head=errs[0]||"";
  const n=errs.slice(1).filter(e=>e.startsWith("  ")).length;
  const word=auTypeWord(rec).toLowerCase();
  const line=auEl("p",{class:"au-note"});
  const box=auEl("div",{class:"au-refused",role:"status"},line);
  if(head.indexOf("review item")>=0){line.textContent="This "+word+" has "+(n===1?"a comment":n+" comments")+" on it. Resolve "+(n===1?"it":"them")+" first.";return [box];}
  if(!(head.indexOf(" link")>=0&&n>0))return null;
  line.textContent="This "+word+" is still needed by "+(n===1?"another record.":n+" other records.");
  (async()=>{
    const d=await auPost("delete",{id:id,"with-evidence":"1"},true);
    if(!d||!d.ok){line.textContent=(n===1?"Another record points":n+" other records point")+" at this "+word+". Change "+(n===1?"it":"them")+" first.";return;}
    line.textContent="This "+word+" has "+n+(n===1?" source.":" sources.");
    const go=auEl("button",{type:"button",class:"au-delall",text:"Delete with its sources"});
    go.addEventListener("click",async()=>{go.disabled=true;const ok=await dx.write("delete",{id:id,"with-evidence":"1"},{quick:auTypeWord(rec)+" and its sources deleted."});if(!ok)go.disabled=false;});
    box.append(go);
    // From the keyboard, focus goes to the one action; after a pointer click it stays put, so no ring is drawn.
    if(auDelByKey)go.focus({preventScroll:true});
  })();
  return [box];
}
// A record as a screen reader hears it: its type and first words ("claim: A doc is only the start"), never its id.
function auRecName(rec,text){
  const w=[];let cur="";const t=String(text||"");
  for(let i=0;i<t.length&&w.length<6;i++){const c=t[i];if(c===" "||c==="\\n"||c==="\\t"||c==="\\r"){if(cur){w.push(cur);cur="";}}else if("*_\`#>[]".indexOf(c)<0)cur+=c;}
  if(cur&&w.length<6)w.push(cur);
  return auTypeWord(rec).toLowerCase()+(w.length?": "+w.join(" "):"");
}
// "Approved by Sam on 2026-12-09" (the hidden stamp the server leaves in the footer) as the header says it: "Approved by Sam, 9 Dec 2026".
function auApprLine(rec){
  const n=rec&&rec.querySelector?rec.querySelector(":scope > .rbody > .rec-foot > .appr"):null;
  const t=n?String(n.textContent||"").trim():"";
  if(!t)return "";
  const i=t.lastIndexOf(" on "),d=i>=0?t.slice(i+4):"";
  if(d.length!==10||d[4]!=="-"||d[7]!=="-")return t;
  const mo=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(d.slice(5,7))-1];
  if(!mo)return t;
  const head=t.slice(0,i);
  return head+(head==="Approved"?" ":", ")+Number(d.slice(8,10))+" "+mo+" "+d.slice(0,4);
}
function auInline(rec){
  const id=rec.dataset.recordId,start=AU_BODIES[id];
  const nm=auRecName(rec,start);
  const box=auEl("div",{class:"au-inline",role:"group","aria-label":"Edit "+nm,"data-au-inline":id});
  const ta=auEl("textarea",{"data-au":"inline-text","aria-label":"Text of "+nm,rows:"1"});
  ta.value=start;
  const more=auEl("button",{type:"button",class:"au-more","aria-label":"More for "+nm,"aria-haspopup":"true","aria-expanded":"false",text:"\\u2026"});
  const menu=auEl("div",{class:"au-menu"});menu.hidden=true;
  const del=auEl("button",{type:"button",text:"Delete "+auTypeWord(rec).toLowerCase(),"aria-label":"Delete "+nm});
  // Who approved this record, said once and only here (the header says it for the doc): one quiet line above Delete.
  const ap=auApprLine(rec);
  if(ap)menu.append(auEl("p",{class:"au-appr",text:ap}));
  menu.append(del);
  const keep=auEl("input",{type:"checkbox","data-au":"keep"});
  const keepRow=auEl("label",{class:"au-keep"},keep,"Keep approved");keepRow.hidden=true;
  // Focus goes back to the record's row only when the person asked for the save with the keyboard (or pressed Apply); a save caused by clicking elsewhere never takes focus from where they went.
  let wantFocus=false,closed=false,saving=null;
  // The preview shows the words that change, not the file: struck old words, underlined new ones.
  const px=auProposer({done:()=>({tick:id,focus:wantFocus?id:undefined,focusBody:wantFocus,quick:"Edit saved."}),view:()=>[auEl("p",{class:"au-note",text:approved&&!keep.checked?"Not saved yet. Saving takes its approval off.":"Not saved yet."}),auWordDiffNode(start,ta.value)]});
  const dx=auProposer({refused:(j)=>auDelRefused(rec,id,j,dx)});
  px.apply.addEventListener("click",()=>{wantFocus=true;});
  const approved=rec.dataset.status==="approved",backed=(typeof GD==="object"?GD.recs:[]).some(r=>r.for===id);
  const risky=approved||backed||["problem","options","figure","impact"].includes(rec.dataset.type);
  const sum=rec.querySelector(":scope > summary");
  // Focus goes back to the record's body, not its summary row: focusing the summary draws the header row and moves the text under the pointer.
  const shut=(back)=>{closed=true;document.removeEventListener("click",outside,true);document.removeEventListener("keydown",pvDoc);box.remove();rec.classList.remove("au-editing");if(back)auFocusBody(rec);};
  const args=()=>{const a={id,key:"text",value:ta.value||" ",raw:"1"};if(keep.checked)a["keep-status"]="1";return a;};
  const propose=async(focusApply)=>{await px.propose("set",args(),!!focusApply);keepRow.hidden=!(approved&&px.ready());};
  // Resolves true when this editor has nothing left to do (unchanged, or written and drawn), false when it stays open (a preview waits for Apply, or the write was refused).
  function save(by){
    if(closed)return Promise.resolve(true);
    if(saving)return saving;
    if(ta.value===start){shut(by==="key");return Promise.resolve(true);}
    wantFocus=by==="key";
    if(risky){
      if(px.ready())return Promise.resolve(false);
      return propose(by==="key").then(()=>false);
    }
    saving=px.write("set",args()).then((ok)=>{saving=null;if(ok&&box.isConnected)shut(false);return ok;});
    return saving;
  }
  // A click anywhere outside the box ends the edit: saved if it changed, simply closed if not (closing waits for the click so the page does not move under the pointer between press and release).
  function outside(e){
    if(!box.isConnected){document.removeEventListener("click",outside,true);return;}
    if(box.contains(e.target))return;
    // A press on the toast's Undo undoes the change the toast is about; it must not start a save of this editor first.
    if(auOnToast(e.target))return;
    save("blur");
  }
  const menuShut=(back)=>{menu.hidden=true;more.setAttribute("aria-expanded","false");if(back)more.focus();};
  // Opened from the keyboard (a click with no pointer, detail 0), focus goes to Delete; a pointer click leaves focus where it was, so no ring is drawn.
  more.addEventListener("click",(e)=>{
    const on=menu.hidden;menu.hidden=!on;more.setAttribute("aria-expanded",String(on));
    if(on&&!(e&&e.detail>0))del.focus();
  });
  del.addEventListener("click",async(e)=>{
    auDelByKey=!(e&&e.detail>0);
    menuShut(false);
    del.disabled=true;
    const ok=await dx.write("delete",{id},{quick:auTypeWord(rec)+" deleted."});
    if(!ok)del.disabled=false;
  });
  keep.addEventListener("change",()=>{propose(false);});
  px.actions.addEventListener("click",()=>{keepRow.hidden=!(approved&&px.ready());});
  ta.addEventListener("keydown",(e)=>{
    if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save("key");}
  });
  // Esc cancels: what was typed is dropped and the record is as the file has it. (Esc with the "..." open only shuts that.)
  // While a preview waits: Enter applies it, Esc cancels it (the typed words stay in the box). Also when the click that left
  // the box landed on plain page text (focus on the body), so the keys work without going back into the box.
  const pvKey=(e)=>{
    if(closed||!px.ready()||e.isComposing||e.keyCode===229)return false;
    if(e.key==="Enter"&&!e.shiftKey&&!e.altKey){e.preventDefault();e.stopPropagation();wantFocus=true;px.apply.click();return true;}
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();px.clear();keepRow.hidden=true;ta.focus();return true;}
    return false;
  };
  const pvDoc=(e)=>{
    if(!box.isConnected){document.removeEventListener("keydown",pvDoc);return;}
    const a=document.activeElement;
    if(a&&a!==document.body&&!box.contains(a))return;
    if(box.contains(e.target))return;
    pvKey(e);
  };
  document.addEventListener("keydown",pvDoc);
  box.addEventListener("keydown",(e)=>{
    if(pvKey(e))return;
    if(e.key!=="Escape"||e.isComposing||e.keyCode===229)return;
    e.preventDefault();e.stopPropagation();
    if(!menu.hidden){menuShut(true);return;}
    shut(true);
  });
  // Pressing a button in the box must not blur the text (Safari gives a button no focus), so a click on Apply or "..." never saves by accident.
  box.addEventListener("mousedown",(e)=>{
    const t=e.target;
    if(t!==ta&&!(t.closest&&t.closest("input,textarea,select")))e.preventDefault();
  });
  // Leaving by keyboard or by a click that lands elsewhere saves what was typed (an unchanged box waits for the click, above).
  box.addEventListener("focusout",(e)=>{
    if(closed)return;
    const to=e.relatedTarget;
    if(to&&box.contains(to))return;
    if(auOnToast(to)||auToastPress)return;
    // Switching to another window or tab also blurs: that is not leaving the record.
    if(typeof document.hasFocus==="function"&&!document.hasFocus())return;
    if(ta.value===start)return;
    save("blur");
  });
  document.addEventListener("click",outside,true);
  // A preview is of the text as it was then: typing on drops it, so Apply can only write what was shown.
  // The box grows with the words: no inner scroll. Fitted again when the page's width changes, and once it is in the page.
  const fit=()=>{if(!ta.style)return;ta.style.height="auto";if(ta.scrollHeight)ta.style.height=ta.scrollHeight+"px";};
  ta.addEventListener("input",()=>{px.clear();keepRow.hidden=true;fit();});
  if(typeof addEventListener==="function")addEventListener("resize",()=>{if(ta.isConnected)fit();});
  box.auChanged=()=>px.clear();box.auFit=fit;box.auSave=save;
  box.append(ta,more,menu,keepRow,px.result,px.actions,dx.result,dx.actions);
  return {box,ta,fit};
}
// Opens the record's text for editing where it stands, or puts the cursor back in the editor that is already open.
// Another editor that is open is saved first (and this record opens once that is done); if it cannot be saved it stays and this one does not open.
// force: draw it without that check (the page putting back what was typed before a reload).
function auEditRec(rec,force){
  if(!auInlineKey(rec))return false;
  const rb=rec.querySelector(":scope > .rbody");if(!rb)return false;
  const have=rb.querySelector(":scope > .au-inline[data-au-inline]");
  if(have){const t=have.querySelector("textarea");if(t)t.focus();return true;}
  if(!force){
    const other=[...document.querySelectorAll(".au-inline[data-au-inline]")].find(b=>typeof b.auSave==="function");
    if(other){
      const id=rec.dataset.recordId;
      other.auSave("open").then((done)=>{
        if(!done){if(other.isConnected&&other.scrollIntoView)other.scrollIntoView({block:"nearest"});return;}
        const r=rec.isConnected?rec:findRec(id);
        if(r)auEditRec(r,true);
      });
      return true;
    }
  }
  if(!rec.hasAttribute("open"))rec.setAttribute("open","");
  const x=auInline(rec),foot=rb.querySelector(":scope > .rec-foot");
  rb.insertBefore(x.box,foot||null);rec.classList.add("au-editing");x.fit();x.ta.focus();
  return true;
}
// A section's heading, renamed where it stands: the title only (its id stays, so records keep their place).
// Rename in place (P7): the heading itself becomes the field, at its own size and in its own spot. Enter saves (and so does
// leaving it with a change), Esc puts the old title back. No box, no Save or Cancel. A refusal is said on one quiet line under it.
function auRename(sec){
  const h2=sec.querySelector(":scope > .sec-head > h2"),head=sec.querySelector(":scope > .sec-head");
  if(!h2||!head)return;
  if(h2.getAttribute("contenteditable")){h2.focus();return;}
  const id=sec.dataset.section,title=h2.textContent;
  const px=auProposer();
  const say=auEl("div",{class:"au-ren"},px.result);
  h2.setAttribute("contenteditable","plaintext-only");
  h2.setAttribute("role","textbox");h2.setAttribute("aria-label","Section title");h2.setAttribute("data-au","sec-title");h2.setAttribute("spellcheck","false");
  h2.dataset.auWas=title;
  head.after(say);
  let done=false,busy=false;
  const off=()=>{
    for(const a of ["contenteditable","role","aria-label","data-au","spellcheck","data-au-was"])h2.removeAttribute(a);
    h2.removeEventListener("keydown",key);h2.removeEventListener("blur",blur);
    say.remove();
  };
  const cancel=(back)=>{if(done)return;done=true;h2.textContent=title;off();if(back)h2.focus();};
  const read=()=>{const w=[];for(const p of String(h2.textContent||"").split(" "))if(p.trim())w.push(p.trim());return w.join(" ");};
  const go=async()=>{
    if(done||busy)return;
    const t=read();
    if(!t){px.note("Give the section a title.");h2.focus();return;}
    if(t===title){cancel(true);return;}
    if(t.length>140){px.note("Keep the title under 140 characters.");h2.focus();return;}
    busy=true;
    const ok=await px.write("rename-section",{id:id,to:id,title:t},{focusSel:'.doc-section[data-section="'+CSS.escape(id)+'"] > .sec-head > h2'});
    busy=false;
    if(!ok){h2.focus();return;}
    done=true;off();
    // The heading may have been drawn again: focus goes back to the one on the page now, without moving it.
    const now=document.querySelector('.doc-section[data-section="'+CSS.escape(id)+'"] > .sec-head > h2');
    if(now&&document.activeElement!==now)now.focus({preventScroll:true});
  };
  const key=(e)=>{
    if(e.key==="Enter"){e.preventDefault();go();}
    else if(e.key==="Escape"){e.preventDefault();if(e.stopPropagation)e.stopPropagation();cancel(true);}
  };
  // Leaving it saves a real change, like a record's text; leaving it empty or unchanged puts the title back.
  const blur=()=>{setTimeout(()=>{if(done||busy||document.activeElement===h2)return;const t=read();if(t&&t!==title)go();else cancel(false);},0);};
  h2.addEventListener("keydown",key);h2.addEventListener("blur",blur);
  h2.focus();
  try{const r=document.createRange(),sel=window.getSelection();r.selectNodeContents(h2);sel.removeAllRanges();sel.addRange(r);}catch(e){}
}
// The author's bar: where Guided steps and New doc open their panels (their buttons are in the header's Menu).
function auBar(){
  const bar=auEl("div",{id:"au-bar",class:"au-bar",role:"group","aria-label":"Author tools"},auEl("b",{text:"Author"}));
  const guide=auEl("button",{type:"button",class:"au-do",text:"Guided steps"});
  const fresh=auEl("button",{type:"button",class:"au-do","aria-expanded":"false",text:"New doc"});
  let open=null;
  const shut=auEl("button",{type:"button",class:"au-do au-barx",text:"Close"});
  shut.addEventListener("click",()=>{if(open){const b=open.btn;b.click();auTopFocus(b);}});
  const show=(btn,make)=>{
    const was=open&&open.btn===btn;
    if(open){open.el.remove();open.btn.setAttribute("aria-expanded","false");open=null;}
    bar.classList.toggle("au-open",!was);
    if(was){shut.remove();auTopSync(null);return;}
    const el=make();bar.append(el);el.append(shut);btn.setAttribute("aria-expanded","true");open={btn,el};auTopSync(btn);
  };
  guide.addEventListener("click",()=>gdOpen());
  fresh.addEventListener("click",()=>show(fresh,gdNewForm));
  bar.append(guide,fresh);
  auTop={guide,fresh};
  auTopSync(null);
  return bar;
}
let auTop=null;
function auTopSync(on){
  if(!auTop)return;
  const b=document.getElementById("mi-new");
  if(b)b.setAttribute("aria-expanded",String(!!on&&on===auTop.fresh));
}
function auTopFocus(btn){
  const b=document.getElementById(btn===auTop.fresh?"mi-new":"more-btn");
  if(b&&typeof b.getClientRects==="function"&&b.getClientRects().length)b.focus();
}
function auTopGo(which){
  if(!auTop)return;
  const btn=auTop[which];if(!btn)return;
  btn.click();
  const bar=btn.parentElement;
  if(which==="guide"||!bar||!bar.classList.contains("au-open"))return;
  if(typeof bar.scrollIntoView==="function")bar.scrollIntoView({block:"start"});
  const f=[...bar.querySelectorAll("select,input,textarea,button,a[href]")].find(x=>x.getClientRects().length&&!x.classList.contains("au-barx"));
  if(f)f.focus({preventScroll:true});
}
let auTopWired=false;
function auTopWire(){
  if(auTopWired)return;
  auTopWired=true;
  const hook=(id,which)=>{const b=document.getElementById(id);if(b)b.addEventListener("click",()=>auTopGo(which));};
  hook("mi-new","fresh");hook("mi-guide","guide");
}
// What the live region says after a write, in words: "Added c-1, pending review."
function auSaid(op,id){
  const r=typeof findRec==="function"?findRec(id):null;
  if(/^add-/.test(op)||op==="log-decision")return "Added. It needs your review.";
  if(op==="delete")return auTypeWord(r)+" deleted.";
  if(op==="rename-section")return "Section renamed.";
  return "Edit saved.";
}
function auHist(word,j){
  return (word==="Undid"?"Undone.":"Redone.")+(typeof j.diff==="string"&&j.diff.indexOf("approval comes only from Approve")>=0?" An approval is never brought back: that record is pending.":"");
}
// One polite live region for everything the author does: it speaks after a swap, an undo, a redo.
let auLive=null;
function auSay(t){
  if(!auLive){auLive=auEl("div",{id:"au-live",class:"vh",role:"status","aria-live":"polite"});document.body.append(auLive);}
  auLive.textContent="";
  setTimeout(()=>{auLive.textContent=t;},30);
}
// The word "Saved" in the margin beside a record that was just written, for about a second and a half. Out of the flow, not read aloud
// (the live region already says it). Beside the record where the page has a margin there, else at the record's top right corner.
let auTickTimer=0;
function auTick(id){
  const rec=findRec(id);if(!rec||!rec.getBoundingClientRect)return;
  const r=rec.getBoundingClientRect();
  if(r.bottom<0||r.top>innerHeight)return;
  const old=document.querySelector(".au-tick");if(old)old.remove();
  clearTimeout(auTickTimer);
  const t=auEl("p",{class:"au-tick","aria-hidden":"true",text:"Saved"});
  document.body.append(t);
  const w=t.offsetWidth||56;
  const left=r.right+10+w<=innerWidth-4?r.right+10:Math.max(4,r.right-w-4);
  t.style.left=left+"px";t.style.top=Math.max(r.top,(document.querySelector(".bar")?document.querySelector(".bar").getBoundingClientRect().bottom:0)+4)+"px";
  auTickTimer=setTimeout(()=>{t.setAttribute("data-out","");setTimeout(()=>t.remove(),450);},1300);
}
// A write worked. Draw again only what changed, on the page that is already open; if that cannot be done, reload (with a word about why).
function auCanSwap(){return typeof DOMParser==="function"&&typeof fetch==="function";}
let auSeq=0;
async function auDone(j,o){
  o=o||{};
  const n=++auSeq;
  if(!auCanSwap()){auReload("",true);return false;}
  let how=false;
  try{how=await auRefresh(j,o,n);}catch(e){how=false;}
  if(how===true||how==="dropped"){
    if(o.close)o.close();
    if(o.say)auSay(typeof o.say==="function"?o.say():o.say);
    if(o.tick)auTick(o.tick);
    auVerLoad();
    return true;
  }
  auReload(how==="conflict"?"The file also changed outside this page, so the page was loaded again to show it. What you typed is kept.":how==="shape"?"This change adds a part of the page that only a fresh load can draw, so the page was loaded again. Your change is saved.":"",true);
  return false;
}
// The parts of the page that carry their own wiring: swapped only when both pages have them.
const AU_WIRED_PARTS=["why-btn","why","contra-btn","contra","dstrip","trail"];
let auUndoText=null,auQuick=null;
// Whether the doc changed while this tab had it open (kept for the tab, so a reload after a change still offers Undo).
const AU_HERE_KEY="${STORAGE_PREFIX}-au-here";
let auUndoHere=false;
function auUndoSeen(){auUndoHere=true;try{sessionStorage.setItem(AU_HERE_KEY,"1");}catch(e){}}
// What the doc's children were as the server drew them (the figures store is not one): the "before" a swap compares the new page to. The live nodes are not that, they carry wiring.
function auKids(box){return [...box.children].filter(n=>n.id!=="${FIGS_ID}");}
// The live doc is not that at load: the table and code scripts have already changed it. So the first "before" is the served page itself, asked for once at load and kept only if the file has not moved since.
let AU_SNAP=null,AU_SNAP_P=null,AU_SWAPPED=false;
AU_SNAP_P=(async()=>{
  try{
    const r0=await fetch("/author/page",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:"{}"});
    const p0=await r0.json();
    if(!r0.ok||!p0||!p0.ok||typeof p0.html!=="string"||p0.base!==AU_BASE)return;
    const m0=new DOMParser().parseFromString(p0.html,"text/html").getElementById("doc");
    // A swap that finished first already set the newer "before": this one never overwrites it.
    if(m0&&AU_SNAP===null&&!AU_SWAPPED)AU_SNAP=auKids(m0);
  }catch(e){}
})();
async function auRefresh(j,o,n){
  if(AU_SNAP_P)await AU_SNAP_P;
  let r;
  try{r=await fetch("/author/page",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:"{}"});}catch(e){return false;}
  let pg;try{pg=await r.json();}catch(e){return false;}
  if(!r.ok||!pg||!pg.ok||typeof pg.html!=="string")return false;
  // A later write finished while this answer was on its way: that one draws the page, this one only says its words.
  if(n!==auSeq)return "dropped";
  // The file moved again after this write (another tool, another tab): what the page would show is not what was just written.
  if(typeof j.base==="string"&&pg.base!==j.base)return "conflict";
  const nd=new DOMParser().parseFromString(pg.html,"text/html");
  const nmain=nd.getElementById("doc");
  if(!nmain)return false;
  for(const id of AU_WIRED_PARTS)if(!document.getElementById(id)!==!nd.getElementById(id))return "shape";
  const skip=new Set([j.id||""]);
  // Where the reader is: the first record on screen and how far down it sits, and what has focus.
  const barB=(()=>{const b=document.querySelector(".bar");return b?b.getBoundingClientRect().bottom:0;})();
  let anchor=null;
  for(const rc of main.querySelectorAll(".rec")){const b=rc.getBoundingClientRect();if(b.height>0&&b.bottom>barB+1&&b.top<innerHeight){anchor={id:rc.dataset.recordId,top:b.top};break;}}
  const y=scrollY,act=document.activeElement;
  const actRec=act&&act!==document.body&&main.contains(act)&&act.closest?act.closest(".rec"):null;
  const lost=[];
  if(actRec){for(const dir of ["nextElementSibling","previousElementSibling"]){let n=actRec[dir];while(n&&!(n.classList&&n.classList.contains("rec")))n=n[dir];if(n)lost.push(n.dataset.recordId);}}
  const stash=auCollect(skip);
  // What the doc was, and what it is now, each as the server draws it: only what differs is touched.
  const oldKids=AU_SNAP||auKids(main);
  const newKids=auKids(nmain).map(n=>document.importNode(n,true));
  const nextSnap=newKids.map(n=>n.cloneNode(true));
  // Folds the author had open stay open; a fold that gained a record opens, so the new record is seen.
  const openIds=new Set(),oldIds=new Set();
  main.querySelectorAll("details.fold[open] .rec").forEach(x=>openIds.add(x.dataset.recordId));
  for(const k of oldKids){if(k.matches&&k.matches(".rec"))oldIds.add(k.dataset.recordId);if(k.querySelectorAll)k.querySelectorAll(".rec").forEach(x=>oldIds.add(x.dataset.recordId));}
  nd.querySelectorAll("[data-fig] img[src]").forEach(i=>{const fg=i.closest("[data-fig]");if(fg&&fg.dataset.fig)FIGS[fg.dataset.fig]=i.src;});
  const store=(id)=>{const e=nd.getElementById(id);try{return JSON.parse((e&&e.textContent)||"{}");}catch(x){return {};}};
  AU_BODIES=store("${BODIES_ID}");AU_VALS=store("${VALS_ID}");
  GD=Object.assign({steps:[],sections:[],recs:[],meter:{done:0,total:0,steps:[]},hidden:[],ai:0},store("${GUIDE_ID}"));
  const um=nd.querySelector('meta[name="${META_UNDO}"]');
  auUndoText=um?(um.getAttribute("content")||"an edit"):null;
  auUndoSeen();
  // The toast comes up for this tab's own change only: a change from outside (live) leaves it as it was.
  if(!o.live)auToastOff=false;
  // A delete or a sign off gives its toast a one-press Undo (and says what was done); every other write keeps the preview-first one.
  auQuick=typeof o.quick==="string"?o.quick:null;
  const added=[],gone=[],replaced=new Set();
  auReconcile(main,oldKids,newKids,added,gone,replaced);
  // Only now is the "before" what is on the page: if the swap threw, the snapshot was not moved ahead of the DOM.
  AU_SNAP=nextSnap;AU_SWAPPED=true;
  main.querySelectorAll("details.fold").forEach(f=>{
    const ids=[...f.querySelectorAll(".rec")].map(x=>x.dataset.recordId);
    if(ids.some(id=>openIds.has(id)||!oldIds.has(id)))f.open=true;
  });
  auSetBase(pg.base);
  auPeri(nd);
  if(gone.some(n=>n.querySelector&&n.querySelector(".pb"))&&typeof playbackReset==="function")playbackReset();
  for(const n of added)auWireTree(n);
  auMainExtras();
  main.querySelectorAll(".doc-section").forEach(secSync);
  pendSync();buildJump();
  auWireMedia(added);
  graphDepth();fillFigs();applyAsks();readSync();
  // What was being typed in a record that was drawn again comes back.
  if(stash.inline)stash.inline=stash.inline.filter(p=>replaced.has(p.id));
  const back=auRestore(stash,"This is what you had typed here. Nothing was written: preview it again against the file as it is now.");
  // Focus and place: the new record, or where focus was, or the nearest record when that one is gone.
  const recOf=(id)=>id?[...main.querySelectorAll(".rec")].find(x=>x.dataset.recordId===id):null;
  // The file changed from outside: the records drawn again get the quiet flash the reader's jumps use. No scroll, no focus.
  if(o.live){
    const ids=new Set();
    for(const n of added){if(n.classList&&n.classList.contains("rec"))ids.add(n.dataset.recordId);if(n.querySelectorAll)n.querySelectorAll(".rec").forEach(x=>ids.add(x.dataset.recordId));}
    const els=[...ids].map(recOf).filter(Boolean);
    els.forEach(r=>{r.classList.remove("flash");void r.offsetWidth;r.classList.add("flash");setTimeout(()=>r.classList.remove("flash"),1800);});
    auSay(els.length?"The file changed. "+els.length+(els.length===1?" record was":" records were")+" updated.":"The file changed.");
  }
  const stay=()=>{
    const nr=anchor?recOf(anchor.id):null;
    if(nr&&anchor){const d=nr.getBoundingClientRect().top-anchor.top;if(Math.abs(d)>1)scrollBy(0,d);}
    else if(Math.abs(scrollY-y)>1)scrollTo(0,y);
  };
  let target=null,near=false;
  if(o.focus){
    target=recOf(o.focus);
    if(target&&target.closest("[hidden]")&&typeof flashRecord==="function"){flashRecord(o.focus,null);target=null;}
  }else if(o.focusSel){target=document.querySelector(o.focusSel);}
  else if(actRec&&act&&!act.isConnected){
    target=recOf(actRec.dataset.recordId)||recOf(lost[0])||recOf(lost[1]);
    // The record that had focus is gone (deleted): its neighbour takes it on its body, so no header row or ring is drawn.
    near=!!target&&target.dataset.recordId!==actRec.dataset.recordId;
    if(target&&target.classList.contains("rec")&&target.dataset.recordId!==actRec.dataset.recordId)auSay("The record you were on changed, so focus moved to a neighbouring one.");
  }
  else if(act&&act!==document.body&&!act.isConnected){target=main;}
  if(target){
    if(target.classList&&target.classList.contains("rec")){
      // A record inside a closed fold cannot take focus: open the folds around it first.
      for(let d=target.parentElement?target.parentElement.closest("details.fold,details.rec"):null;d;d=d.parentElement?d.parentElement.closest("details.fold,details.rec"):null)d.open=true;
      const sm=target.querySelector(":scope > summary");
      // After an edit saved from the keyboard focus returns to the record's body: the summary would draw its header row and move the text.
      if(o.focusBody||near)auFocusBody(target);
      else if(sm)sm.focus({preventScroll:true});
      if((o.focusBody||near||sm)&&typeof target.scrollIntoView==="function")target.scrollIntoView({block:"nearest"});
    }else{
      if(target===main)main.setAttribute("tabindex","-1");
      target.focus({preventScroll:true});
      // Focus on something that is not a record (a heading, the doc) does not move the page: the reader stays where they were.
      stay();
    }
  }else stay();
  return true;
}
// A node's place in its list: a record by its id, a section by its name, a row of tiles by its records, anything else by its tag and turn.
function auKeyed(list){
  const seen={},out=[];
  for(const n of list){
    if(!n||n.nodeType!==1)continue;
    const c=n.classList;
    let k;
    if(c.contains("rec"))k="r:"+n.getAttribute("data-record-id");
    else if(c.contains("doc-section"))k="s:"+n.getAttribute("data-section");
    else if(c.contains("view-lede"))k="sum";
    else if(c.contains("fold")){const f0=n.querySelector(".rec");k="f:"+(f0?f0.getAttribute("data-record-id"):"");}
    else if(c.contains("graph-panel"))k="graph";
    else if(c.contains("tiles"))k="t:"+[...n.querySelectorAll(":scope > .rec")].map(x=>x.getAttribute("data-record-id")).join(",");
    else{const t=n.tagName;seen[t]=(seen[t]||0)+1;k="n:"+t+seen[t];}
    out.push([k,n]);
  }
  return out;
}
// Every server draw puts a fresh CSP nonce in a frame's srcdoc. Two draws that differ only by that nonce are the same content: the frame is not reloaded. The page's CSP is not touched.
// Only the 16 characters mock-view.ts makes (base64 of 12 bytes), only inside a srcdoc value: prose and code that say "nonce-" are left alone.
function auNoNonce(s){return s.replace(/srcdoc="[^"]*"/g,m=>m.replace(/nonce-[A-Za-z0-9+/]{16}/g,"nonce-").replace(/nonce=(?:&quot;|")[A-Za-z0-9+/]{16}(?:&quot;|")/g,"nonce="));}
function auSame(a,b){return a===b||auNoNonce(a)===auNoNonce(b);}
// A record as drawn with the records nested inside it left out, and its own relation row (it names other records by title).
function auShell(n){const c=n.cloneNode(true);c.querySelectorAll(".rec").forEach(x=>x.remove());c.querySelectorAll(".rel").forEach(x=>x.remove());return c.outerHTML;}
// Makes the live children of box what newKids are, touching only what differs between oldKids (the doc before the
// change, drawn the same way) and newKids. A node that is the same stays the same node: focus, an open editor, a playing
// walk and a mock frame are not disturbed. added: nodes put in (they need wiring); gone: nodes taken out.
function auReconcile(box,oldKids,newKids,added,gone,replaced){
  const was=new Map(auKeyed(oldKids)),want=auKeyed(newKids);
  const live=new Map();
  for(const e of auKeyed([...box.children].filter(c=>!c.matches("#au-bar,.au-undo,.au-flash"))))if(was.has(e[0]))live.set(e[0],e[1]);
  const wantKeys=new Set(want.map(e=>e[0]));
  // The node after the last of ours: new nodes that find no place before it go there.
  let end=null;
  {const mine=[...live.values()];if(mine.length)end=mine[mine.length-1].nextSibling;}
  const keep=new Set(),finals=[];
  for(const e of want){
    const k=e[0],fresh=e[1],have=live.get(k),old=was.get(k);
    if(have&&old&&auSame(old.outerHTML,fresh.outerHTML)){keep.add(have);finals.push(have);continue;}
    if(have&&old&&(k==="sum"||k.charAt(0)==="s")){
      // The same section with something changed inside: go in, record by record.
      auReconcile(have,[...old.children],[...fresh.children],added,gone,replaced);
      keep.add(have);finals.push(have);continue;
    }
    if(have&&old&&k.charAt(0)==="r"){
      // Evidence is drawn inside its claim: when only the nested records differ, the claim stays (its table keeps its sort) and they are swapped in place.
      const own=(x)=>[...x.querySelectorAll(".evidence,.ev-pending")].filter(c=>c.closest(".rec")===x);
      const hc=own(have),oc=own(old),fc=own(fresh);
      const cn=(x)=>[...x.querySelectorAll(".rel")].filter(c=>c.closest(".rec")===x)[0]||null;
      const hn=cn(have),on=cn(old),fn=cn(fresh);
      if(hc.length&&hc.length===oc.length&&oc.length===fc.length&&!hn===!fn&&!on===!fn&&auSame(auShell(old),auShell(fresh))){
        // Its relation row names other records by title, so it can change with them: patched alone, its "+N" list kept open if it was (the links are delegated, no wiring).
        if(hn&&on&&fn&&!auSame(on.outerHTML,fn.outerHTML)){const hm=hn.querySelector(".rel-more"),fm=fn.querySelector(".rel-more");if(hm&&fm&&hm.open)fm.open=true;hn.replaceWith(fn);}
        for(let i=0;i<hc.length;i++)auReconcile(hc[i],[...oc[i].children],[...fc[i].children],added,gone,replaced);
        keep.add(have);finals.push(have);continue;
      }
    }
    if(have&&old&&k.charAt(0)==="f"){
      // A fold keeps its place and its open state: the label is patched, and the records inside go record by record.
      const hb=have.querySelector(":scope > .fold-body"),ob=old.querySelector(":scope > .fold-body"),fb=fresh.querySelector(":scope > .fold-body");
      if(hb&&ob&&fb){
        const hl=have.querySelector(":scope > summary .fold-l"),fl=fresh.querySelector(":scope > summary .fold-l");
        if(hl&&fl&&hl.textContent!==fl.textContent)hl.textContent=fl.textContent;
        auReconcile(hb,[...ob.children],[...fb.children],added,gone,replaced);
        keep.add(have);finals.push(have);continue;
      }
    }
    if(have){
      // Drawn again: what the reader had opened stays open.
      const open=new Map();
      [have,...have.querySelectorAll(".rec")].forEach(x=>{if(x.classList&&x.classList.contains("rec")){open.set(x.dataset.recordId,x.hasAttribute("open"));replaced.add(x.dataset.recordId);}});
      [fresh,...fresh.querySelectorAll(".rec")].forEach(x=>{if(x.classList&&x.classList.contains("rec")&&open.has(x.dataset.recordId)){if(open.get(x.dataset.recordId))x.setAttribute("open","");else x.removeAttribute("open");}});
      gone.push(have);
      if(end===have)end=have.nextSibling;
      have.remove();
    }
    finals.push(fresh);added.push(fresh);
  }
  for(const e of live){if(!wantKeys.has(e[0])){if(e[1].classList&&e[1].classList.contains("rec"))replaced.add(e[1].dataset.recordId);e[1].querySelectorAll&&e[1].querySelectorAll(".rec").forEach(x=>replaced.add(x.dataset.recordId));gone.push(e[1]);if(end===e[1])end=e[1].nextSibling;e[1].remove();}}
  // Put them in order, moving only what is out of place.
  const nextKept=(n)=>{let c=n?n.nextSibling:null;while(c&&!keep.has(c))c=c.nextSibling;return c;};
  let cur=[...box.children].find(c=>keep.has(c))||null;
  for(const n of finals){
    if(n===cur){cur=nextKept(n);continue;}
    box.insertBefore(n,cur||end);
  }
}
// The wiring a part of the page gets once, for everything the author's page puts on a record or a section.
const AU_WIRED=new WeakSet();
function auWireTree(node){
  if(!node||node.nodeType!==1)return;
  const has=(x,c)=>x.classList&&x.classList.contains(c);
  [node,...node.querySelectorAll(".rec")].filter(x=>has(x,"rec")).forEach(auWireRec);
  [node,...node.querySelectorAll(".doc-section")].filter(x=>has(x,"doc-section")).forEach(auWireSection);
  // A heading drawn again on its own (the section kept): wired through its section.
  if(!has(node,"doc-section")&&node.closest){const s=node.closest(".doc-section");if(s)auWireSection(s);}
}
// Flows, sequences and walks wire only what they have not wired; the mock wiring starts over, so the frames it already
// knew are put back after it.
function auWireMedia(added){
  const mocks=added.some(n=>n.querySelector&&(n.querySelector("figure.mock,a.mock-open")||(n.matches&&n.matches("figure.mock"))));
  if(mocks&&typeof wireMocks==="function"){
    const keep=typeof mockFrames==="object"&&mockFrames?[...mockFrames]:[];
    // wireMocks wires everything in main again: for the figures and links already wired (marked) no listener is added a second time.
    const add=EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener=function(t,f,o){if(this.nodeType===1&&this.closest&&this.closest("[data-au-mw]"))return;return add.call(this,t,f,o);};
    try{wireMocks();}finally{EventTarget.prototype.addEventListener=add;}
    for(const kv of keep)if(kv[1]&&kv[1].isConnected)mockFrames.set(kv[0],kv[1]);
  }
  auMarkMocks();
  if(typeof wireFlows==="function")wireFlows(main);
  if(typeof wireSequences==="function")wireSequences(main);
  if(typeof wirePlayback==="function")wirePlayback(main);
}
// What wireMocks has wired is marked, so the next swap leaves it alone.
function auMarkMocks(){main.querySelectorAll("figure.mock,a.mock-open").forEach(x=>x.setAttribute("data-au-mw","1"));}
// The header and the panels that are not the doc itself: counts, the decision list, the trail.
function auPeri(nd){
  const both=(id)=>{const a=document.getElementById(id),b=nd.getElementById(id);return a&&b?[a,b]:null;};
  const imp=(n)=>document.importNode(n,true);
  // "N of M approved" in the Menu follows the file.
  soSync(nd);
  // Records drawn again lose their mark: it is put back on the ones still waiting for a decision.
  auMarkSync();
  if(typeof agReviewSync==="function")agReviewSync();
  // Guided steps stays in the Menu only while the steps have something left to ask.
  const mg=both("mi-guide");
  if(mg&&mg[0].hidden!==mg[1].hidden)mg[0].hidden=mg[1].hidden;
  const wb=both("why-btn");
  if(wb){const a=wb[0].querySelector(".why-c"),b=wb[1].querySelector(".why-c");if(a&&b)a.textContent=b.textContent;}
  const cb=both("contra-btn");
  if(cb&&cb[0].textContent!==cb[1].textContent)cb[0].textContent=cb[1].textContent;
  const ds=both("dstrip");
  if(ds)ds[0].replaceWith(imp(ds[1]));
  const wh=both("why");
  if(wh){
    const a=wh[0].querySelector("ol.why"),b=wh[1].querySelector("ol.why");
    if(a&&b)a.replaceWith(imp(b));
    const ta=wh[0].querySelector(".trail-n"),tb=wh[1].querySelector(".trail-n");
    if(ta&&tb)ta.textContent=tb.textContent;
  }
  const cx=both("contra");
  if(cx)cx[0].replaceChildren(...[...cx[1].childNodes].map(imp));
  const tr=both("trail");
  if(tr){
    const q=tr[0].querySelector(".qlog"),wasOpen=!!q&&q.open;
    const dirty=!!q&&[...q.querySelectorAll('input[data-au="q-what"],input[data-au="q-link"]')].some(i=>i.value.trim());
    if(q)q.remove();
    tr[0].replaceChildren(...[...tr[1].childNodes].map(imp));
    // The trail can turn from bare (only "Log a decision") to full and back: its class and name follow.
    tr[0].className=tr[1].className;
    for(const k of ["aria-label","aria-labelledby"]){const v=tr[1].getAttribute(k);if(v===null)tr[0].removeAttribute(k);else tr[0].setAttribute(k,v);}
    const dd=tr[1].getAttribute("data-decisions");
    if(dd!==null)tr[0].setAttribute("data-decisions",dd);
    // A form with words in it is the same form; an empty one is drawn again so its list of earlier decisions is current.
    const f=dirty?q:auQuickLog(tr[0]);
    if(f){if(wasOpen)f.open=true;tr[0].append(f);}
  }
}
// What sits at the top of the doc besides the records: the last change (undo).
function auMainExtras(){
  main.querySelectorAll(":scope > .au-undo").forEach(x=>x.remove());
  const nodes=[];
  let toast=null;
  // The toast is for the last change only; while changes wait for review the stepper has its corner (unless the Menu asked for the toast).
  if(auUndoText===null)auToastForced=false;
  if(auUndoText!==null){toast=auUndoBox(auUndoText,auQuick);if(auToastOff||auVerPanel||document.getElementById("ag-card")||(!auToastForced&&auMarkItems().length>0))toast.hidden=true;nodes.push(toast);}
  const first=[...main.children].find(c=>!c.matches("#au-bar,.au-flash"));
  for(const n of nodes)main.insertBefore(n,first||null);
  auUndoSync();
  auToastSize();
  if(toast&&!toast.hidden)auToastArm(toast,auQuick?12000:10000);else clearTimeout(auToastTimer);
}
// What the doc was reloaded for, said once on the page that loads next.
function auFlash(){
  let note=null;
  try{note=sessionStorage.getItem(AU_NOTE_KEY);if(note)sessionStorage.removeItem(AU_NOTE_KEY);}catch(e){}
  if(!note)return;
  const ok=auEl("button",{type:"button",class:"au-do",text:"Dismiss"});
  const box=auEl("div",{class:"au-panel au-flash",role:"status"},auEl("p",{text:note}),ok);
  ok.addEventListener("click",()=>box.remove());
  main.prepend(box);
}
// Cmd or Ctrl+Z undoes the last change the author made, Cmd or Ctrl+Shift+Z (or Ctrl+Y) puts it back. Never while a text
// field has focus: the field's own undo is the one the person means.
function auTyping(t){
  if(!t||t.nodeType!==1)return false;
  const tag=t.tagName;
  if(tag==="TEXTAREA"||tag==="SELECT"||t.isContentEditable===true)return true;
  if(tag==="INPUT")return !/^(button|checkbox|radio|submit|reset|range|color|file|image)$/i.test(t.type||"text");
  return !!(t.closest&&t.closest('[contenteditable="true"],[role="textbox"],[role="combobox"]'));
}
let auHistBusy=false;
async function auHistory(which){
  if(auHistBusy)return;auHistBusy=true;
  try{
    const j=await auPost(which,{},false);
    if(j.ok){await auDone(j,{say:auHist(which==="undo"?"Undid":"Redid",j)});return;}
    if(j.status===409){auReload("The file changed outside this page, so it was loaded again. Nothing was "+(which==="undo"?"undone":"redone")+": press it again if you still want that.");return;}
    const m=(j.errors&&j.errors[0])?String(j.errors[0]):"";
    auSay(/^nothing to /i.test(m)?"Nothing to "+which+".":"Could not "+which+". Use Undo last change under the doc to see why.");
  }finally{auHistBusy=false;}
}
let auHistWired=false;
function auHistoryWire(){
  if(auHistWired)return;
  auHistWired=true;
  document.addEventListener("keydown",(e)=>{
    if(e.defaultPrevented||e.isComposing||!(e.metaKey||e.ctrlKey)||e.altKey)return;
    const k=String(e.key||"").toLowerCase();
    const redo=(k==="z"&&e.shiftKey)||(k==="y"&&!e.shiftKey&&e.ctrlKey&&!e.metaKey);
    const undo=k==="z"&&!e.shiftKey;
    if(!undo&&!redo)return;
    if(auTyping(e.target))return;
    e.preventDefault();
    auHistory(redo?"redo":"undo");
  });
}
// Is some text selected right now? A click that ends a selection is the reader highlighting, not asking to edit.
function auSelected(){
  const s=typeof getSelection==="function"?getSelection():null;
  return !!s&&s.rangeCount>0&&!s.isCollapsed&&String(s).length>0;
}
// A record is edited by clicking its words (or, from the keyboard, pressing e on its row). A click that ends a text
// selection is the reader highlighting to ask, not an edit.
function auWireRec(rec){
  if(AU_WIRED.has(rec))return;
  const rb=rec.querySelector(":scope > .rbody");if(!rb)return;
  AU_WIRED.add(rec);
  // Only a record whose words can be edited gets the hover rule.
  if(auInlineKey(rec))rec.classList.add("au-can");
  rb.addEventListener("click",(e)=>{
    const t=e.target;
    if(!t||!t.closest||t.closest("a,button,input,textarea,select,summary,mark,.au-inline,.rec-foot"))return;
    if(t.closest(".rec")!==rec||!t.closest(".body,.pq"))return;
    if(auSelected())return;
    auEditRec(rec);
  });
  const sum=rec.querySelector(":scope > summary");
  if(sum&&auInlineKey(rec)){
    sum.setAttribute("aria-keyshortcuts","e");
    sum.addEventListener("keydown",(e)=>{
      if(e.key==="e"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&e.target===sum){e.preventDefault();auEditRec(rec);}
    });
  }
}
// A section is renamed by clicking its heading (or Enter on it).
// The wiring is on the heading itself: a swap that draws only the heading again (after a rename) gets it again.
function auWireSection(sec){
  const h2=sec.querySelector(":scope > .sec-head > h2");
  if(!h2||AU_WIRED.has(h2))return;
  AU_WIRED.add(h2);
  h2.setAttribute("tabindex","0");
  const at=()=>h2.closest(".doc-section");
  h2.addEventListener("click",()=>{if(auSelected())return;const s=at();if(s)auRename(s);});
  h2.addEventListener("keydown",(e)=>{if(e.key==="Enter"&&e.target===h2&&!h2.getAttribute("contenteditable")){e.preventDefault();const s=at();if(s)auRename(s);}});
}
// Sign off: "12 of 102 signed off" is one quiet row in the Menu, a fraction and not a to-do (the server draws it: chrome-client.ts signoffHtml). It opens a list by
// section; each row jumps to its record. One button signs off exactly the records the list showed: the page sends their ids and the
// plan base the server gave for that list (a dry run), the server re-plans from the file's bytes, refuses if anything moved, and
// stamps who and when itself. Only a person's own click counts (isTrusted). Template text is never in the list. Nothing is asked
// on the page itself: a pending record stays pending in the file until this button, or the CLI, says otherwise.
let soShown=null,soBusy=false,soSeq=0;
function soRow(){return document.getElementById("mi-signoff");}
function soIds(){const b=soRow();return b?(b.getAttribute("data-ids")||"").split(" ").filter(Boolean):[];}
function soSay(t){const s=document.getElementById("so-say");if(s)s.textContent=t||"";}
function soPlace(){if(typeof chMore!=="undefined"&&chMore&&chMore.open)chMore.place();}
// The section a record stands in, by its heading.
function soSection(id){
  const rec=findRec(id),sec=rec&&rec.closest?rec.closest(".doc-section"):null;
  const h=sec?sec.querySelector(":scope > .sec-head > h2"):null,t=h&&h.textContent?h.textContent.trim():"";
  return t||"Top of the page";
}
// A named list of records, by section: a heading line, then one row (a button) per record. Shared by the Menu's sign-off list and the stepper's Keep all list.
function soRows(lines){
  const groups=new Map();
  for(const l of lines){const s=soSection(l.id);if(!groups.has(s))groups.set(s,[]);groups.get(s).push(l);}
  const kids=[];
  for(const [s,ls] of groups){
    kids.push(auEl("p",{class:"so-sec",text:s}));
    for(const l of ls)kids.push(auEl("button",{type:"button",class:"so-row","data-so":l.id},auEl("span",{class:"so-t",text:l.title||l.id})));
  }
  return kids;
}
function soDraw(lines){
  const list=document.getElementById("so-list"),all=document.getElementById("so-all");
  if(!list||!all)return;
  list.replaceChildren(...soRows(lines));
  all.disabled=!lines.length||soBusy;
  all.textContent=lines.length?"Approve all "+lines.length:"Approve all";
  soPlace();
}
// The list as the server sees the file now, with the plan base that binds Sign off all to exactly these records.
async function soLoad(){
  const n=++soSeq,ids=soIds(),all=document.getElementById("so-all"),list=document.getElementById("so-list");
  if(!all||!list)return;
  soShown=null;all.disabled=true;soSay("");list.replaceChildren();
  if(!ids.length)return;
  let j;
  try{
    const r=await fetch("/author/signoff",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify({ids:ids,dry:true})});
    j=await r.json();j.status=r.status;
  }catch(e){j={ok:false,status:0};}
  if(n!==soSeq)return;
  if(!j.ok||!Array.isArray(j.lines)||typeof j.base!=="string"){soSay(j.status===0?"The server is not answering.":"Could not load the list.");return;}
  const lines=j.lines.filter(l=>l&&typeof l.id==="string");
  soShown={ids:lines.map(l=>l.id),base:j.base};
  soDraw(lines);
}
// A row jumps to its record: opens what holds it (folds, closed records, the sources group), scrolls it clear of the bar, flashes it, focuses its summary row.
function soGo(id){
  const rec=findRec(id);if(!rec)return;
  const r=(typeof revealRecord==="function"?revealRecord(id):null)||rec;
  for(let p=r.parentElement?r.parentElement.closest("details"):null;p;p=p.parentElement?p.parentElement.closest("details"):null)p.open=true;
  r.open=true;
  r.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  const sm=[...r.children].find(c=>c.tagName==="SUMMARY");if(sm){sm.classList.add("jf");sm.addEventListener("blur",()=>sm.classList.remove("jf"),{once:true});sm.focus({preventScroll:true});}
  r.classList.remove("flash");void r.offsetWidth;r.classList.add("flash");setTimeout(()=>r.classList.remove("flash"),1800);
}
async function soAll(){
  // Set before any await: a second press (double click, held key) finds it and does nothing.
  if(soBusy||!soShown||!soShown.ids.length)return;
  soBusy=true;
  const all=document.getElementById("so-all");
  if(all)all.disabled=true;
  const sent=soShown;
  // Each record goes through the same approve the CLI runs, about a second per dozen: say so instead of looking stuck.
  soSay("Approving "+sent.ids.length+(sent.ids.length===1?" record...":" records..."));
  const run=async()=>{
    try{
      const r=await fetch("/author/signoff",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify({ids:sent.ids,base:sent.base})});
      let x;try{x=await r.json();}catch(e){x={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
      x.status=r.status;return x;
    }catch(e){return {ok:false,status:0,errors:[]};}
  };
  // In line with every other write, so it carries the hash the one before it left.
  // auBusy, as auPost: the live feed waits for this write's own base instead of drawing alongside it.
  const p=auQ.then(run,run);auQ=p.catch(()=>{});
  auBusy++;
  let j;try{j=await p;}finally{auBusy--;}
  try{
    if(j.ok){
      if(typeof j.base==="string")auSetBase(j.base);
      if(typeof chMore!=="undefined"&&chMore)chMore.close(true);
      const said="Approved "+j.count+(j.count===1?" record.":" records.");
      // The toast's Undo puts back exactly what this press changed (one undo step: the file as it was before). It approves nothing.
      await auDone(j,{say:said,quick:j.undo===false?undefined:said});
      return;
    }
    const msg=j.status===0?"The server is not answering.":j.status===409?"The file changed. The list is drawn again.":(j.errors&&j.errors[0]?String(j.errors[0]):"Could not approve.");
    // Not busy any more before the list is drawn again, or soDraw would leave the button off.
    soBusy=false;
    if(j.status===409)await soLoad();else if(all)all.disabled=false;
    soSay(msg);
  }finally{soBusy=false;}
}
// After every draw: the row follows the file (the words, the ids, whether it shows at all), and an open list is drawn again from the server.
function soSync(nd){
  const ls=soRow(),ns=nd.getElementById("mi-signoff");
  if(!ls||!ns)return;
  const was=ls.getAttribute("data-ids")||"",now=ns.getAttribute("data-ids")||"";
  ls.setAttribute("data-ids",now);ls.textContent=ns.textContent;ls.hidden=ns.hidden;
  if(was===now)return;
  const pop=document.getElementById("so-pop");
  if(!pop||pop.hidden)return;
  if(!now){pop.hidden=true;ls.setAttribute("aria-expanded","false");}
  else soLoad();
}
let soWired=false;
function soWire(){
  if(soWired)return;
  soWired=true;
  const b=soRow(),pop=document.getElementById("so-pop");
  if(!b||!pop)return;
  b.addEventListener("click",()=>{const on=pop.hidden;pop.hidden=!on;b.setAttribute("aria-expanded",String(on));if(on)soLoad();else{soSeq++;soSay("");}soPlace();});
  pop.addEventListener("click",(e)=>{
    // Only a person's own click or key counts: a script's dispatched or synthetic event (isTrusted false) approves nothing.
    if(!e.isTrusted)return;
    const t=e.target&&e.target.closest?e.target.closest("button"):null;if(!t)return;
    if(t.id==="so-all"){soAll();return;}
    const id=t.getAttribute("data-so");if(id)soGo(id);
  });
}
// Live feed: the file changing under the open page (another tool, the agent) is drawn in place. fetch, not EventSource: the
// stream needs the author header, which EventSource cannot send. 401, 403, 404 end it; anything else reconnects with backoff.
let auLiveStop=false,auLiveTry=0,auLiveWant=false,auLiveHash=null,auLiveRun=false,auLiveTold=false,auLiveSeen=false;
function auLiveBlock(blk){
  let ev="",data="";
  for(const ln of blk.split("\\n")){
    if(ln.indexOf("event:")===0)ev=ln.slice(6).trim();
    else if(ln.indexOf("data:")===0)data+=ln.slice(5).trim();
  }
  // The agent's newest line, and a change in the reviews folder (a reply on disk).
  if(ev==="agent"){try{agTake(JSON.parse(data),false);}catch(e){}return;}
  if(ev==="reviews"){agProbe();return;}
  if(ev==="versions"){auVerLoad();return;}
  if(ev!=="changed")return;
  let h=null;try{const d=JSON.parse(data);if(d&&typeof d.hash==="string")h=d.hash;}catch(e){}
  auLiveGot(h);
}
function auLiveGot(h){
  if(h&&(h===AU_BASE||auOwn.indexOf(h)>=0))return;
  auLiveWant=true;auLiveHash=h;
  auLivePump();
}
// Typed and not yet saved: an editor whose text differs from the file's, a rename, a half-filled guided panel.
function auLiveDirty(){
  for(const b of document.querySelectorAll(".au-inline[data-au-inline]")){const tx=b.querySelector("textarea");if(tx&&tx.value!==AU_BODIES[b.getAttribute("data-au-inline")])return true;}
  for(const h of document.querySelectorAll(".sec-head > h2[data-au-was]"))if(h.textContent!==h.getAttribute("data-au-was"))return true;
  for(const i of document.querySelectorAll('#au-bar input[type=text],#au-bar textarea,#guide input[type=text],#guide textarea'))if(i.value.trim())return true;
  return false;
}
async function auLivePump(){
  if(auLiveRun||!auLiveWant)return;
  if(auBusy>0){setTimeout(auLivePump,400);return;}
  if(auLiveHash&&(auLiveHash===AU_BASE||auOwn.indexOf(auLiveHash)>=0)){auLiveWant=false;return;}
  if(auLiveDirty()){
    if(!auLiveTold){auLiveTold=true;auSay("The file changed. Your edit is kept.");}
    setTimeout(auLivePump,700);return;
  }
  auLiveRun=true;auLiveWant=false;auLiveTold=false;
  try{
    const how=await auRefresh({},{live:true},++auSeq);
    if(how==="shape")auReload("The file changed and gained a part that only a fresh load can draw, so the page was loaded again.");
    else auVerLoad();
  }catch(e){auReload("The file changed, so the page was loaded again to show it.");}
  finally{auLiveRun=false;if(auLiveWant)auLivePump();}
}
async function auLiveOpen(){
  if(auLiveStop||typeof fetch!=="function"||typeof TextDecoder!=="function")return;
  try{
    const r=await fetch("/events",{headers:{"${AUTHOR_HEADER}":AU_TOKEN},cache:"no-store"});
    if(r.status===401||r.status===403||r.status===404){auLiveStop=true;return;}
    if(!r.ok||!r.body)throw new Error("stream");
    auLiveTry=0;
    // A stream that comes back after a drop may have missed a change: one catch-up draw.
    if(auLiveSeen){auLiveGot(null);agProbe();}
    auLiveSeen=true;
    // Every (re)connect asks again what the agent last said.
    agFetch();
    const rd=r.body.getReader(),dec=new TextDecoder();let buf="";
    for(;;){
      const c=await rd.read();if(c.done)break;
      buf+=dec.decode(c.value,{stream:true});
      let i;while((i=buf.indexOf("\\n\\n"))>=0){const blk=buf.slice(0,i);buf=buf.slice(i+2);auLiveBlock(blk);}
    }
  }catch(e){}
  if(auLiveStop)return;
  setTimeout(auLiveOpen,Math.min(30000,1000*Math.pow(2,auLiveTry++)));
}
function authorWire(){
  if(!AU_TOKEN)return;
  auLiveOpen();
  auVerLoad();
  soWire();
  if(auUndoText===null){const undone=document.querySelector('meta[name="${META_UNDO}"]');if(undone)auUndoText=undone.content||"an edit";}
  // The undo toast starts hidden, except on the load that follows this tab's own change. The Menu's "Undo last change" brings it up.
  let own=false;
  try{own=sessionStorage.getItem(AU_OWN_KEY)==="1";if(own)sessionStorage.removeItem(AU_OWN_KEY);}catch(e){}
  auToastOff=!own;
  try{auUndoHere=sessionStorage.getItem(AU_HERE_KEY)==="1";}catch(e){}
  if(own)auUndoSeen();
  auMainExtras();
  const trail=document.getElementById("trail");
  if(trail&&!trail.querySelector(".qlog")){const f=auQuickLog(trail);if(f)trail.append(f);}
  auWireTree(main);
  auMarkMocks();
  auFlash();
  main.prepend(auBar());
  auTopWire();
  auHistoryWire();
  auImgWire();
  guideWire();
  walkWire();
  agWire();
}
${imageScript()}${walkScript()}${agentScript()}${guideScript()}
`;
}
