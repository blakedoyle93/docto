// Author mode viewer UI (5b). Only emitted by renderDoc when the server passes an author token, so a
// normal build or serve has no toolbar code, markup or meta. Every change is a dry run first, then Apply.
import { AUDIENCES, DECISION_STATES, DEPTHS, PROBLEM_SOURCES, RECORD_TYPES, SOURCE_KINDS, STATUSES } from "./records.js";
import { BODY_KEYS, MOCK_TEMPLATES, settableKeys } from "./edit.js";
import { DETECT_JS } from "./decisions.js";
import { GUIDE_CSS, guideScript } from "./guide-client.js";
import { pendingHint } from "./approval.js";
import { AUTHOR_HEADER, BODIES_ID, FIGS_ID, GUIDE_ID, META_DOC, META_AUTHOR, META_BASE, META_UNDO, STORAGE_PREFIX, VALS_ID } from "./brand.js";
import { DRAG_CSS, dragScript } from "./author-drag.js";
import { IMAGE_CSS, imageScript } from "./author-image-client.js";
import { GRID_CSS, gridScript } from "./author-grid.js";

/** Fields the panel already has a control for: the Set menu offers the rest. */
const OWN_CONTROL = ["depth", "status", "audience", "confidence", "text"];
/** The Set menu's fields per record type: the same table `set` checks against (edit.ts). */
export const SET_MENU: Record<string, string[]> = Object.fromEntries(RECORD_TYPES.map((t) => [t, settableKeys(t).filter((k) => !OWN_CONTROL.includes(k))]));

export const AUTHOR_CSS = `
/* The author's own bar is only where a panel opens: its buttons are in the header (Add record, More). */
.au-bar>b,.au-bar>.au-do{display:none}
.au-bar:not(.au-open){display:none}
.au-btn{min-height:44px;min-width:44px;padding:0 4px;background:none;border:0;color:var(--graphite);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.22em;cursor:pointer}
.au-btn:hover{color:var(--ink)}
/* Calm author record (direction A): at rest the label row only; one 44px handle in a slot that is always reserved, so hover and
   focus change opacity and nothing else. The actions live in a popover over the page. */
html[data-author] .rec .rid,html[data-author] .rec .pulls{display:none}
html[data-author] .rec>summary{padding-right:44px}
html[data-author] .rec>summary::after{display:none}
html[data-author] .rec-foot>.appr,html[data-author] .rec-foot>.au-btn,html[data-author] .rec-foot>.au-lnk,html[data-author] .rec-foot>.ask-rec{display:none}
html[data-author] .rec>.rbody>.rail>.conns{display:none}
html[data-author] .rec.conns-on>.rbody>.rail>.conns{display:block}
.au-handle{position:absolute;top:-8px;right:-8px;z-index:1;display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;background:none;border:0;border-radius:var(--r);color:var(--brand-pink);font:700 20px/1 var(--sans);cursor:pointer;opacity:0;transition:opacity 120ms var(--ease)}
.rec:hover:not(:has(.rec:hover))>summary .au-handle,.rec:focus-within:not(:has(.rec:focus-within))>summary .au-handle,.au-handle[aria-expanded="true"],.au-handle:focus-visible{opacity:1}
@media (hover:none){.au-handle{opacity:.85}}
/* The 44px handles hang 8px above the summary. Where the record's top-right holds something (a flow's zoom buttons, a chart's caption, anything in the margin), the summary is at least their height, so that starts under them. Other records keep their height. */
html[data-author] :is(.doc-section,.tiles,.lens-summary)>.rec:is([data-type=flow],[data-type=chart],[data-type=sequence],[data-type=timeline],[data-type=schema],[data-type=diagram],[data-type=figure],:has(>.rbody>.rail>*))>summary{min-height:36px}
.au-handle:hover{background:var(--hair-soft);color:var(--ink)}
.au-handle[aria-expanded="true"]{background:var(--hair);color:var(--ink);box-shadow:inset 0 0 0 2px var(--graphite)}
.au-pop{position:absolute;right:-8px;top:36px;z-index:6;width:240px;max-width:calc(100vw - 16px);padding:8px;background:var(--surface);border:1px solid var(--graphite);border-radius:var(--r);box-shadow:var(--shadow);font:500 var(--t2)/1.2 var(--sans);animation:au-in 140ms var(--ease)}
.au-pop[hidden]{display:none}
@keyframes au-in{from{opacity:0;transform:translateY(4px)}}
.au-scrim{display:none}
.au-menu .au-mi{display:flex;width:100%;min-height:44px;align-items:center;justify-content:space-between;gap:8px;padding:0 12px;background:none;border:0;border-radius:var(--r);color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.au-menu .au-mi:hover{background:var(--hair-soft)}
.au-menu .au-mi:active{background:var(--hair)}
.au-menu .au-mi[aria-disabled="true"]{opacity:.55;cursor:default}
.au-menu .au-mi small{color:var(--graphite);font-size:var(--t1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.au-menu .au-primary{background:var(--ink);color:var(--paper)}
.au-menu .au-primary:hover{background:var(--ink)}
.au-menu .au-danger{color:var(--red)}
.au-menu .au-close{display:none}
.au-pop .au-mh{margin:0;padding:4px 12px 8px;color:var(--graphite);font-size:var(--t1);line-height:1.3;overflow-wrap:anywhere}
.au-menu hr{border:0;border-top:1px solid var(--hair);margin:4px 0}
@media (prefers-reduced-motion:reduce){.au-pop{animation:none}.au-handle{transition:none}}
@media (max-width:699px){.au-pop{border:2px solid var(--ink);position:fixed;left:8px;right:8px;top:auto;bottom:calc(8px + env(safe-area-inset-bottom));width:auto;max-width:none;max-height:70vh;overflow-y:auto}.au-scrim:not([hidden]){display:block;position:fixed;inset:0;z-index:5;background:#00000066}.au-menu .au-close{display:flex}}
@media print{.au-handle,.au-pop,.au-scrim{display:none!important}}
.rec-foot{flex-wrap:wrap;column-gap:8px}
.au-panel{margin:8px 0;padding:12px;border:1px solid var(--hair);border-left:3px solid var(--blue);border-radius:var(--r);display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;font:400 var(--t2)/1.4 var(--sans)}
.au-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end}
.au-panel label,.au-panel .au-lbl{display:grid;gap:4px;font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.au-panel select,.au-panel input[type=text],.au-panel input[type=date],.au-panel textarea{min-height:44px;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans);text-transform:none;letter-spacing:0;max-width:100%}
.au-panel textarea{width:100%;min-height:88px;resize:vertical;font-family:ui-monospace,Menlo,monospace;font-size:var(--t1)}
.au-panel .au-wide{flex:1 1 100%}
.au-checks{display:flex;gap:4px 12px;flex-wrap:wrap}
.au-checks label{display:inline-flex;grid-auto-flow:column;align-items:center;gap:6px;min-height:44px;font:400 var(--t2)/1 var(--sans);text-transform:none;letter-spacing:0;color:var(--ink)}
.au-checks input{width:20px;height:20px;margin:0}
.au-panel label.au-keep{display:inline-flex;flex-direction:row;align-items:center;gap:6px;min-height:44px;font:400 var(--t2)/1 var(--sans);text-transform:none;letter-spacing:0;color:var(--ink)}
.au-keep input{width:20px;height:20px;margin:0}
.au-panel button.au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.au-panel button.au-do:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.au-panel button.au-do:disabled{opacity:.4;cursor:default}
.au-panel button.au-go{background:var(--ink);color:var(--paper)}
.au-diff{margin:0;padding:8px;border:1px solid var(--hair);border-radius:var(--r);overflow:auto;max-height:240px;font:400 var(--t1)/1.5 ui-monospace,Menlo,monospace;white-space:pre;overflow-wrap:normal}
.au-diff .add{color:var(--k-evidence)}
.au-diff .del{color:var(--red)}
.au-err{margin:0;padding:8px;border:1px solid var(--red);border-radius:var(--r);color:var(--red)}
.au-err ul{list-style:disc;padding-left:20px}
.au-note{margin:0;color:var(--graphite);font-size:var(--t1)}
.au-why{margin:0;flex:1 1 100%;color:var(--graphite);font:400 var(--t1)/1.4 var(--sans);text-transform:none;letter-spacing:0}
.au-ins,.au-hint{margin:0 0 16px}
/* Undo is a toast: fixed at the foot of the screen, out of the page's flow, so nothing sits above the first line. Same box, same buttons, same preview and live region; it takes no focus when it appears. */
html[data-author]{scroll-padding-bottom:var(--toast-h,0px)}
.au-undo{position:fixed;font-size:17px;left:var(--edge);bottom:var(--s4);z-index:9;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);margin:0;max-width:min(440px,calc(100vw - 2*var(--pad)));max-height:min(60dvh,420px);overflow:auto;padding:var(--s2) var(--s3);background:var(--paper);border:1px solid var(--ink);box-shadow:var(--shadow)}
.au-undo .au-why{flex:1 1 auto;margin:0}
.au-undo .au-result,.au-undo .au-actions{flex:1 1 100%}
@media print{.au-undo{display:none!important}}
.au-hint{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.au-hint p{margin:0;flex:1 1 240px;font-size:var(--t2);overflow-wrap:anywhere}
.au-undo button.au-do{justify-self:start}
.tiles>.rec:has(.au-panel){grid-column:1/-1;max-width:none}
.au-ins h2{margin:0;font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.au-ins textarea{font-family:var(--sans);font-size:var(--t2)}
/* The slash menu: a small list to filter and pick a record type from. Fixed over the page, so nothing moves while it is open. */
.au-slash{position:fixed;z-index:9;display:flex;flex-direction:column;width:min(320px,calc(100vw - 16px));max-height:min(380px,calc(100vh - 16px));background:var(--surface);border:1px solid var(--graphite);border-radius:var(--r);box-shadow:var(--shadow);font:500 var(--t2)/1.2 var(--sans)}
.au-slash[hidden]{display:none}
.au-slash input{flex:none;min-height:44px;margin:8px 8px 4px;padding:0 10px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans)}
.au-slash ul{flex:1 1 auto;min-height:0;margin:0;padding:4px 8px 8px;overflow-y:auto;list-style:none}
.au-slash li{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:0 12px;border-radius:var(--r);color:var(--ink);cursor:pointer}
.au-slash li:hover{background:var(--hair-soft)}
.au-slash li[aria-selected="true"]{background:var(--brand-tint);box-shadow:inset 3px 0 0 var(--brand)}
.au-slash li small{min-width:0;overflow:hidden;color:var(--graphite);font-size:var(--t1);text-overflow:ellipsis;white-space:nowrap}
.au-slash .au-sl-none{margin:0;padding:8px 16px 16px;color:var(--graphite);font-size:var(--t2)}
@media (max-width:699px){.au-slash{left:8px!important;right:8px;top:auto!important;bottom:calc(8px + env(safe-area-inset-bottom));width:auto;max-height:60vh;border:2px solid var(--ink)}}
@media print{.au-slash,.au-slashform{display:none!important}}
.au-slashform{margin:8px 0}
.au-flash{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:0 0 16px}
.au-flash p{margin:0;flex:1 1 240px;font-size:var(--t2);overflow-wrap:anywhere}
.qlog{max-width:860px;margin:18px 0 0;padding:16px;border:1px dashed var(--graphite);border-radius:var(--r);display:grid;grid-template-columns:minmax(0,1fr);gap:12px;font:400 var(--t2)/1.4 var(--sans)}
.qlog h3{margin:0;font:700 var(--t3)/1.2 var(--sans)}
.qgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.qgrid .full{grid-column:1/-1}
.qgrid>div{display:grid;gap:4px;min-width:0}
.qlog label{display:flex;justify-content:space-between;gap:8px;font:700 var(--t1)/1.2 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.qlog label em{font-style:normal;font-weight:700;color:var(--ink);text-transform:none;letter-spacing:0}
.qlog input,.qlog select{width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans)}
.qfoot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;color:var(--graphite)}
.qlog .au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.qlog .au-do:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.qlog .au-go,.qlog button[type=submit]{background:var(--ink);color:var(--paper)}
.qlog .au-do:disabled{opacity:.4;cursor:default}
@media (max-width:699px){.qgrid{grid-template-columns:minmax(0,1fr)}}
${GUIDE_CSS}${DRAG_CSS}${IMAGE_CSS}${GRID_CSS}`;

export function authorScript(instruct = false): string {
  // The instruct box (its function, its words, its part of the reload stash) is in the page only with --instruct.
  const on = (js: string) => (instruct ? js : "");
  return `
${on("const AU_INSTRUCT=true;")}
const AU_AUD=${JSON.stringify(AUDIENCES)},AU_DEPTH=${JSON.stringify(DEPTHS)},AU_STATUS=${JSON.stringify(STATUSES)},AU_TPL=${JSON.stringify(MOCK_TEMPLATES)},AU_SOURCE=${JSON.stringify(SOURCE_KINDS)},AU_DSTATE=${JSON.stringify(DECISION_STATES)},AU_PSOURCE=${JSON.stringify(PROBLEM_SOURCES)};
const AU_HDR="${AUTHOR_HEADER}";
const AU_TOKEN=document.querySelector('meta[name="${META_AUTHOR}"]')?.content;
let AU_BASE=document.querySelector('meta[name="${META_BASE}"]')?.content;
let AU_BODIES={};try{AU_BODIES=JSON.parse(document.getElementById("${BODIES_ID}")?.textContent||"{}");}catch(e){}
let AU_VALS={};try{AU_VALS=JSON.parse(document.getElementById("${VALS_ID}")?.textContent||"{}");}catch(e){}
const AU_KEYS=${JSON.stringify(SET_MENU)},AU_LONG=${JSON.stringify([...BODY_KEYS, "note"])};
function auEl(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const k in attrs||{}){if(k==="class")e.className=attrs[k];else if(k==="text")e.textContent=attrs[k];else e.setAttribute(k,attrs[k]);}
  for(const c of kids)if(c)e.append(c);
  return e;
}
// The one open record menu, and the one place a click outside closes it.
let auCloseOpen=null;
// A page that is drawn again (a lens change) takes the open menu and its scrim with it: let the page scroll again.
let auOpenPop=null;
const auDrop=()=>{if(auCloseOpen)auCloseOpen(false);};
if(typeof addEventListener==="function"){addEventListener("hashchange",auDrop);addEventListener("popstate",auDrop);}
if(typeof MutationObserver==="function"&&typeof main!=="undefined")new MutationObserver(()=>{if(auOpenPop&&!auOpenPop.isConnected)auDrop();}).observe(main,{childList:true,subtree:true});
document.addEventListener("click",(e)=>{if(auCloseOpen&&!(e.target&&e.target.closest&&e.target.closest(".au-menu,.au-handle")))auCloseOpen(false);});
function auSelect(opts,cur,label,onchange){
  const s=auEl("select",{"data-orig":cur||""});
  for(const o of opts){const op=auEl("option",{value:o,text:o});if(o===cur)op.selected=true;s.append(op);}
  s.addEventListener("change",()=>onchange(s.value));
  return auEl("label",{},label,s);
}
function auField(label,type,ph){
  const i=type==="textarea"?auEl("textarea",{rows:"4"}):auEl("input",{type:"text"});
  if(ph)i.placeholder=ph;
  return {i,wrap:auEl("label",{class:type==="textarea"?"au-wide":""},label,i)};
}
// Writes go one after another, each carrying the hash the one before it left: two writes started close together reach the
// server in the order they were asked for, and the page's base is the last one's, whatever order the answers are read in.
let auQ=Promise.resolve();
function auSetBase(b){AU_BASE=b;const mb=document.querySelector('meta[name="${META_BASE}"]');if(mb)mb.setAttribute("content",b);}
function auPost(op,args,dry,extra){
  if(dry===true)return auPostNow(op,args,dry,extra);
  const run=()=>auPostNow(op,args,dry,extra).then(j=>{if(j.ok&&typeof j.base==="string")auSetBase(j.base);return j;});
  const p=auQ.then(run,run);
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
function auDiffNode(d){
  const pre=auEl("pre",{class:"au-diff",tabindex:"0","aria-label":"Change preview"});
  for(const line of d.split("\\n")){pre.append(auEl("span",{class:line[0]==="+"?"add":line[0]==="-"?"del":"",text:line+"\\n"}));}
  return pre;
}
// "Reload page" after a stale edit: what was typed (this record's text, a half-filled add form, an unsent comment; when the
// AI box is on the page, its text too) is stashed first and put back after the reload, so the reload costs nothing.
function auCollect(skip){
  const out={panels:[]};
  document.querySelectorAll(".au-panel[data-au-rec]").forEach(p=>{
    const id=p.getAttribute("data-au-rec"),one={id:id};
    if(skip&&skip.has(id))return;
    const tx=p.querySelector('textarea[data-au="text"]');
    if(tx&&tx.value!==AU_BODIES[id])one.text=tx.value;
    const kind=p.querySelector('select[data-au="kind"]');
    if(kind&&kind.value){
      one.kind=kind.value;
      one.fields=[...p.querySelector('[data-au="fields"]').querySelectorAll("input,textarea,select")].map(f=>f.value);
    }
    const sk=p.querySelector('select[data-au="set-key"]'),sv=p.querySelector('[data-au="set-value"]');
    if(sk&&sk.value&&sv&&sv.value!==((AU_VALS[id]||{})[sk.value]||"")){one.setKey=sk.value;one.setValue=sv.value;}
    if(one.text!==undefined||one.kind||one.setKey)out.panels.push(one);
  });
  const inl=[];
  document.querySelectorAll(".au-inline[data-au-inline]").forEach(b=>{
    const id=b.getAttribute("data-au-inline"),tx=b.querySelector("textarea"),rec=b.closest(".rec");
    if(skip&&skip.has(id))return;
    if(tx&&rec&&tx.value!==auInlineStart(id,auInlineKey(rec)))inl.push({id:id,text:tx.value});
  });
  if(inl.length)out.inline=inl;
  ${on(`const ins=document.querySelector('textarea[data-au="instruct"]');
  if(ins&&ins.value.trim())out.instruct=ins.value;`)}
  const qw=document.querySelector('input[data-au="q-what"]'),ql=document.querySelector('input[data-au="q-link"]');
  if((qw&&qw.value.trim())||(ql&&ql.value.trim()))out.qlog={what:qw?qw.value:"",link:ql?ql.value:""};
  return out;
}
// note: said on the page that loads next (a page that swaps what changed falls back to this when it cannot).
function auReload(note){
  if(note){try{sessionStorage.setItem(AU_NOTE_KEY,note);}catch(e){}}
  if(typeof stashDraft==="function")stashDraft({author:auCollect()});
  location.reload();
}
const AU_NOTE_KEY="${STORAGE_PREFIX}-au-note";
// Puts back what auCollect took. Returns how many things came back. gone: the words for the note on a restored panel.
function auRestore(d,gone){
  let n=0;
  if(!d||typeof d!=="object")return 0;
  (Array.isArray(d.panels)?d.panels:[]).forEach(one=>{
    const rec=one&&typeof one.id==="string"?[...main.querySelectorAll(".rec")].find(r=>r.dataset.recordId===one.id):null;
    if(!rec)return;
    const btn=rec.querySelector(":scope > .rbody > .rec-foot > .au-btn");
    if(!btn)return;
    if(btn.getAttribute("aria-expanded")!=="true")btn.click();
    const p=rec.querySelector(".au-panel[data-au-rec]");if(!p)return;
    const tx=p.querySelector('textarea[data-au="text"]');
    if(tx&&typeof one.text==="string"){tx.value=one.text;n++;}
    if(typeof one.kind==="string"&&typeof p.auShow==="function"){
      const kind=p.querySelector('select[data-au="kind"]');
      kind.value=one.kind;
      if(kind.value===one.kind){
        p.auShow(one.kind);
        const fs=[...p.querySelector('[data-au="fields"]').querySelectorAll("input,textarea,select")];
        (Array.isArray(one.fields)?one.fields:[]).forEach((v,i)=>{if(fs[i]&&typeof v==="string")fs[i].value=v;});
        n++;
      }
    }
    if(typeof one.setKey==="string"&&typeof p.auSet==="function"&&p.auSet(one.setKey,one.setValue))n++;
    if(typeof p.auNote==="function")p.auNote(gone||"This is what you had typed before the reload. Nothing was written: preview it again against the new file.");
  });
  (Array.isArray(d.inline)?d.inline:[]).forEach(one=>{
    const rec=one&&typeof one.id==="string"&&typeof one.text==="string"?[...main.querySelectorAll(".rec")].find(r=>r.dataset.recordId===one.id):null;
    const ed=rec?rec.querySelector(":scope > .rbody > .rec-foot > .au-ed"):null;
    if(!ed)return;
    ed.click();
    const tx=rec.querySelector(":scope > .rbody > .au-inline textarea");
    if(tx){tx.value=one.text;n++;}
  });
  ${on(`const ins=document.querySelector('textarea[data-au="instruct"]');
  if(ins&&typeof d.instruct==="string"){ins.value=d.instruct;n++;}`)}
  if(d.qlog&&typeof d.qlog==="object"){
    const qw=document.querySelector('input[data-au="q-what"]'),ql=document.querySelector('input[data-au="q-link"]');
    if(qw&&typeof d.qlog.what==="string"){qw.value=d.qlog.what;n++;}
    if(ql&&typeof d.qlog.link==="string")ql.value=d.qlog.link;
  }
  return n;
}
// The fields of one kind of record, and the edit they make. ctx: the section it goes in, the record it goes after
// (none: the end of the section) and, for evidence added from a record's own panel, the record it supports.
function auKindForm(kind,ctx){
  const section=ctx.section,id=ctx.after,nodes=[];
  const fields={append:(...n)=>{for(const x of n)if(x)nodes.push(x);}};
  // What the record cannot do without: [the control, what to say when it is empty]. Asked for before anything is sent.
  const need=[];
  let build=null;
  if(kind==="chart"){
    const c=auField("Caption","input"),x=auField("X label","input","scenario"),y=auField("Y label","input","usd_per_month"),u=auField("Unit","input","USD"),d=auField("CSV rows","textarea","scenario,usd_per_month\\nA,1\\nB,2");
    fields.append(c.wrap,x.wrap,y.wrap,u.wrap,d.wrap);
    need.push([c.i,"Give the chart a caption first."],[x.i,"Name the x column first."],[y.i,"Name the y column first."],[u.i,"Give the unit first."],[d.i,"Paste the csv rows first."]);
    build=()=>({op:"add-chart",args:{section,after:id,caption:c.i.value,x:x.i.value,y:y.i.value,unit:u.i.value,csv:d.i.value}});
  }else if(kind==="diagram"){
    const c=auField("Caption","input"),s=auField("Mermaid source","textarea","flowchart LR\\n  A --> B");
    fields.append(c.wrap,s.wrap);
    need.push([c.i,"Give the diagram a caption first."],[s.i,"Write the diagram source first."]);
    build=()=>({op:"add-diagram",args:{section,after:id,caption:c.i.value,source:s.i.value}});
  }else if(kind==="flow"){
    const c=auField("Caption","input"),s=auField("Flow source","textarea","flowchart LR\\n  A[Client] --> B[Server]\\n  link B record-id");
    fields.append(c.wrap,s.wrap);
    need.push([c.i,"Give the flow a caption first."],[s.i,"Write the flow source first."]);
    build=()=>({op:"add-flow",args:{section,after:id,caption:c.i.value,source:s.i.value}});
  }else if(kind==="sequence"){
    const c=auField("Caption","input"),s=auField("Sequence source","textarea","participants Client, API\\nClient->>API: GET /x\\nAPI-->>Client: 200");
    fields.append(c.wrap,s.wrap);
    need.push([c.i,"Give the sequence a caption first."],[s.i,"Write the sequence source first."]);
    build=()=>({op:"add-sequence",args:{section,after:id,caption:c.i.value,source:s.i.value}});
  }else if(kind==="timeline"){
    const c=auField("Caption","input"),s=auField("Timeline rows","textarea","2026-01-15 | Kickoff | optional text\\n2026-03 | Launch");
    fields.append(c.wrap,s.wrap);
    need.push([c.i,"Give the timeline a caption first."],[s.i,"Write the timeline rows first."]);
    build=()=>({op:"add-timeline",args:{section,after:id,caption:c.i.value,source:s.i.value}});
  }else if(kind==="mock"){
    const c=auField("Caption","input"),t=auSelect(Object.keys(AU_TPL),Object.keys(AU_TPL)[0],"Template",()=>{});
    fields.append(c.wrap,t);
    need.push([c.i,"Give the mock a caption first."]);
    build=()=>{const tpl=AU_TPL[t.querySelector("select").value];return {op:"add-mock",args:{section,after:id,caption:c.i.value,start:tpl.start,body:tpl.body}};};
  }else if(kind==="decision"){
    const t=auField("What was decided","textarea"),by=auField("Who decided","input"),dt=auEl("input",{type:"date"}),sr=auEl("select"),ur=auField("Link","input","https://..."),su=auField("Supersedes (decision id)","input");
    sr.append(auEl("option",{value:"",text:"(none)"}));for(const k of AU_SOURCE)sr.append(auEl("option",{value:k,text:k}));
    const st=auEl("select");for(const k of AU_DSTATE){const o=auEl("option",{value:k,text:k});if(k==="made")o.selected=true;st.append(o);}
    fields.append(t.wrap,by.wrap,auEl("label",{},"Date",dt),auEl("label",{},"State",st),auEl("label",{},"Source",sr),ur.wrap,su.wrap);
    need.push([t.i,"Write what was decided first."]);
    build=()=>{const args={section,after:id,text:t.i.value,state:st.value};if(by.i.value)args.by=by.i.value;if(dt.value)args.date=dt.value;if(sr.value)args.source=sr.value;if(ur.i.value.trim())args.url=ur.i.value.trim();if(su.i.value.trim())args.supersedes=su.i.value.trim();return {op:"add-decision",args};};
  }else if(kind==="problem"){
    const t=auField("The customer's words (as said, up to 1200 characters)","textarea"),sr=auSelect(AU_PSOURCE,AU_PSOURCE[0],"Where it came from",()=>{}),ur=auField("Link","input","https://..."),fr=auField("Who said it","input"),dt=auEl("input",{type:"date"}),qs=auField("Follow-up questions, one per line","textarea","who is affected\\nhow many");
    fields.append(t.wrap,sr,ur.wrap,fr.wrap,auEl("label",{},"Date",dt),qs.wrap);
    need.push([t.i,"Paste the customer's words first."]);
    // A problem leads its section, so it is not placed after this record. raw: the text is sent as typed.
    build=()=>{const args={section,text:t.i.value,source:sr.querySelector("select").value,raw:"1"};if(ur.i.value.trim())args.url=ur.i.value.trim();if(fr.i.value.trim())args.from=fr.i.value.trim();if(dt.value)args.date=dt.value;if(qs.i.value.trim())args.questions=qs.i.value;return {op:"add-problem",args};};
  }else if(kind==="impact"){
    const w=auField("Who is affected","input","Organisers hit at least once"),c=auField("How many","input","37"),o=auField("Out of (optional)","input","412"),u=auField("Unit","input","organisers"),s=auField("Where the number comes from","input"),cf=auSelect(["","1","2","3","4","5"],"","Confidence 1 to 5",()=>{});
    fields.append(w.wrap,c.wrap,o.wrap,u.wrap,s.wrap,cf);
    need.push([w.i,"Say who is affected first."],[c.i,"Say how many first."],[u.i,"Give the unit first."]);
    build=()=>{const args={section,after:id,who:w.i.value.trim(),count:c.i.value.trim(),unit:u.i.value.trim()};if(o.i.value.trim())args.of=o.i.value.trim();if(s.i.value.trim())args.source=s.i.value.trim();const cv=cf.querySelector("select").value;if(cv)args.confidence=cv;return {op:"add-impact",args};};
  }else if(kind==="options"){
    const cp=auField("Title (optional)","input"),cr=auField("Criteria, separated by |","input","effort | risk | undo"),rw=auField("Options, one per line: KEY | Title | value | value | value","textarea","A | Do nothing | none | high | n/a\\nB | Renew the hold | 4 days | low | easy | decision=dec-id"),ch=auField("Chosen key (optional)","input","B");
    fields.append(cp.wrap,cr.wrap,rw.wrap,ch.wrap);
    need.push([cr.i,"List the criteria first."],[rw.i,"List the options first."]);
    build=()=>{const args={section,after:id,criteria:cr.i.value,rows:rw.i.value,raw:"1"};if(cp.i.value.trim())args.caption=cp.i.value.trim();if(ch.i.value.trim())args.chosen=ch.i.value.trim();return {op:"add-options",args};};
  }else if(kind==="figure"){
    const sr=auField("Image path next to the doc (png, jpg, webp, gif)","input","assets/shot.png"),al=auField("Alt text: what the image shows","input"),cp=auField("Caption (optional)","input"),hs=auField("Hotspots, one per line: x,y,label (percent)","textarea","40,25,Pay button");
    fields.append(sr.wrap,al.wrap,cp.wrap,hs.wrap);
    need.push([sr.i,"Give the image path first."],[al.i,"Describe the image (alt text) first."]);
    build=()=>{const args={section,after:id,src:sr.i.value.trim(),alt:al.i.value.trim(),raw:"1"};if(cp.i.value.trim())args.caption=cp.i.value.trim();if(hs.i.value.trim())args.hotspots=hs.i.value;return {op:"add-figure",args};};
  }else if(kind==="conflict"){
    const b=auField("Against (record id)","input","c-other"),t=auField("What disagrees","textarea");
    fields.append(b.wrap,t.wrap);
    need.push([b.i,"Name the record it disagrees with first."],[t.i,"Write what disagrees first."]);
    build=()=>({op:"add-conflict",args:{section,after:id,between:(id?id+",":"")+b.i.value.trim(),text:t.i.value}});
  }else if(kind==="note"||kind==="claim"||kind==="evidence"||kind==="risk"||kind==="term"||kind==="goal"||kind==="action"||kind==="assumption"||kind==="requirement"){
    const t=auField(kind==="note"?"New text (plain writing: paragraphs, lists, quotes, tables)":"New "+kind+" text","textarea"),tn=kind==="note"?auSelect(["plain","info","warn","tip"],"plain","Callout style (warn is for a caution)",()=>{}):null,sr=kind==="evidence"?auField("Source","input","docs/file.md#heading"):null;
    fields.append(t.wrap);if(sr)fields.append(sr.wrap);if(tn)fields.append(tn);
    const ow=kind==="action"?auField("Owner (optional)","input","Name"):null,du=kind==="action"?auField("Due, YYYY-MM-DD (optional)","input","2026-12-31"):null,pr=kind==="requirement"?auSelect(["not set","must","should","could"],"not set","Priority",()=>{}):null;
    if(ow)fields.append(ow.wrap,du.wrap);if(pr)fields.append(pr);
    need.push([t.i,kind==="note"?"Write the text first.":"Write the "+kind+" text first."]);
    // Evidence from a section's picker has no record to hang under: it says which claim or decision it supports.
    let pickFor=null;
    if(kind==="evidence"&&!ctx.forId){
      pickFor=auEl("select");
      for(const r of (typeof GD==="object"?GD.recs:[]))if(r.section===section&&(r.type==="claim"||r.type==="decision"))pickFor.append(auEl("option",{value:r.id,text:r.id}));
      fields.append(auEl("label",{},"Supports (a claim or decision in this section)",pickFor));
      need.push([pickFor,"This section has no claim or decision for the evidence to support: add one first."]);
    }
    build=()=>{const args={text:t.i.value};if(id)args.after=id;if(kind==="evidence"){args.for=ctx.forId||(pickFor?pickFor.value:"");if(sr.i.value)args.src=sr.i.value;}else args.section=section;if(tn&&tn.querySelector("select").value!=="plain")args.tone=tn.querySelector("select").value;if(ow&&ow.i.value.trim())args.owner=ow.i.value.trim();if(du&&du.i.value.trim())args.due=du.i.value.trim();if(pr&&pr.querySelector("select").value!=="not set")args.priority=pr.querySelector("select").value;return {op:"add-"+kind,args};};
  }else{
    const l=auSelect(AU_AUD,AU_AUD[0],"Lens",()=>{}),t=auField("New summary text","textarea");
    fields.append(l,t.wrap);
    need.push([t.i,"Write the summary text first."]);
    build=()=>({op:"add-summary",args:{section,after:id,lens:l.querySelector("select").value,text:t.i.value}});
  }
  const check=()=>{for(const n of need)if(!String(n[0].value||"").trim())return {el:n[0],msg:n[1]};return null;};
  return {nodes,build,check};
}
// A form that is not filled in yet: say which field, in words, and put the cursor there. Nothing is sent.
function auMissing(result,miss){
  result.replaceChildren(auEl("p",{class:"au-err",role:"alert",text:miss.msg}));
  if(miss.el&&typeof miss.el.focus==="function")miss.el.focus();
}
// After a 409: the file changed under the page. One click reloads, and what was typed is put back (auReload).
function auStale(box){
  const b=auEl("button",{type:"button",class:"au-do",text:"Reload page"});
  b.addEventListener("click",auReload);
  box.append(b,auEl("span",{class:"au-note",text:" Reloading keeps what you typed."}));
}
function auBuild(rec){
  const id=rec.dataset.recordId;
  // A stat tile sits in a row of tiles inside its section.
  const host=rec.parentElement&&rec.parentElement.classList.contains("tiles")?rec.parentElement.parentElement:rec.parentElement;
  const top=!!host&&host.classList.contains("doc-section");
  const section=top?host.dataset.section:null;
  const panel=auEl("div",{class:"au-panel",role:"group","aria-label":"Edit "+id,"data-au-rec":id});
  const controls=auEl("div",{class:"au-row"});
  const result=auEl("div",{"aria-live":"polite"});
  const actions=auEl("div",{class:"au-row"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  apply.disabled=true;actions.append(apply,cancel);actions.hidden=true;
  let pending=null,busy=false;
  // A select that showed an unapplied change goes back to what the record has.
  const resetSel=()=>panel.querySelectorAll("select[data-orig]").forEach(x=>{x.value=x.getAttribute("data-orig");});
  const clear=()=>{pending=null;apply.disabled=true;actions.hidden=true;result.replaceChildren();resetSel();};
  panel.auPropose=(op,args,extra)=>propose(op,args,extra);
  panel.auNote=(t)=>{result.replaceChildren(auEl("p",{class:"au-note",text:t}));};
  // An approved record goes back to pending when what it says changes. The author can say the approval stands.
  const keep=auEl("input",{type:"checkbox","data-au":"keep"});
  async function propose(op,args,extra){
    if(busy)return;busy=true;
    if(op==="set"&&args.id===id&&args.key!=="status"&&keep.checked)args=Object.assign({},args,{"keep-status":"1"});
    result.replaceChildren(auEl("p",{class:"au-note",text:"Checking..."}));
    const j=await auPost(op,args,true,extra);busy=false;
    if(!j.ok){
      pending=null;apply.disabled=true;actions.hidden=false;resetSel();
      const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
      const box=auEl("div",{class:"au-err",role:"alert"},ul);
      if(j.status===409)auStale(box);
      result.replaceChildren(box);
      if(panel.auWant){panel.auWant=false;box.setAttribute("tabindex","-1");box.focus();}
      return;
    }
    pending={op,args,extra};apply.disabled=false;actions.hidden=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(j.diff));
    if(panel.auWant){panel.auWant=false;apply.focus();}
  }
  apply.addEventListener("click",async()=>{
    if(!pending||busy)return;busy=true;apply.disabled=true;
    const p0=pending,j=await auPost(pending.op,pending.args,false,pending.extra);busy=false;
    if(j.ok){auDone(j,{focus:/^add-|^duplicate$/.test(p0.op)?j.id:(p0.args&&p0.args.id)||"",say:auSaid(p0.op,j.id)});return;}
    apply.disabled=true;pending=null;
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const box=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(box);
    result.replaceChildren(box);
  });
  cancel.addEventListener("click",clear);
  // set: depth, status, audience
  controls.append(
    auSelect(AU_DEPTH,rec.dataset.depth,"Depth",v=>propose("set",{id,key:"depth",value:v})),
    auSelect(AU_STATUS,rec.dataset.status,"Status",v=>propose("set",{id,key:"status",value:v}))
  );
  if(rec.dataset.status==="approved")controls.append(auEl("label",{class:"au-keep",title:"Without this, changing what an approved record says puts it back to Pending review"},keep,"Keep approved"));
  // A claim's confidence is derived from its evidence unless the author sets one; an impact carries its own.
  if(rec.dataset.type==="claim"||rec.dataset.type==="impact"){
    const derived=rec.dataset.type==="claim"?"derived":"not set";
    const cs=auEl("select");
    for(const o of ["","1","2","3","4","5"]){const op=auEl("option",{value:o,text:o||derived});if(o===(rec.dataset.cf||""))op.selected=true;cs.append(op);}
    cs.addEventListener("change",()=>{
      if(!cs.value&&rec.dataset.type==="impact"){result.replaceChildren(auEl("p",{class:"au-err",role:"alert",text:"An impact keeps a confidence once it has one. Pick 1 to 5."}));return;}
      propose("set",{id,key:"confidence",value:cs.value});
    });
    controls.append(auEl("label",{},"Confidence",cs));
  }
  const aud=(rec.dataset.audience||"").split(",");
  const checks=auEl("div",{class:"au-checks"});
  for(const a of AU_AUD){
    const cb=auEl("input",{type:"checkbox",value:a});cb.checked=aud.includes(a);
    cb.addEventListener("change",()=>{
      const v=[...checks.querySelectorAll("input:checked")].map(x=>x.value);
      if(!v.length){cb.checked=true;result.replaceChildren(auEl("p",{class:"au-err",role:"alert",text:"Keep at least one audience."}));return;}
      propose("set",{id,key:"audience",value:v.join(",")});
    });
    checks.append(auEl("label",{},cb,a));
  }
  controls.append(auEl("div",{class:"au-lbl"},"Audience",checks));
  // Move up / down among the records as this lens lists them. The page pins some records first and (in the Visual
  // lens) lists drawings before text, so the neighbours come from the page, not the file, and the server checks that
  // the file move it makes shows as that move here (move-visible). Where no move is possible the button says why.
  const box=rec.parentElement&&rec.parentElement.classList.contains("tiles")?rec.parentElement.parentElement:rec.parentElement;
  const sibs=[];
  if(box)for(const c of [...box.children]){
    if(!c.classList)continue;
    if(c.classList.contains("rec"))sibs.push(c);
    else if(c.classList.contains("tiles"))for(const t of [...c.children])if(t.classList&&t.classList.contains("rec"))sibs.push(t);
  }
  const ix=sibs.indexOf(rec),grp=rec.dataset.mv||"1";
  const near=(step)=>{for(let k=ix+step;k>=0&&k<sibs.length;k+=step){if(!sibs[k].hidden)return sibs[k];}return null;};
  const why=(step)=>{
    if(ix<0)return "This record is not in a list that can be reordered.";
    if(grp==="0")return "The page pins this record at the top of its section (a summary, or the section's first depth=summary record). Change its depth to move it.";
    const n=near(step);
    if(!n)return step<0?"Already first in this list.":"Already last in this list.";
    for(let k=ix+step;k!==sibs.indexOf(n)+step;k+=step){
      const g=sibs[k].dataset.mv||"1";
      if(g==="0")return "The record "+(step<0?"above":"below")+" is pinned at the top of its section.";
      if(g!==grp)return "This lens lists drawings before text: a record stays in its own group.";
    }
    return "";
  };
  const mv=auEl("div",{class:"au-row"});
  const up=auEl("button",{type:"button",class:"au-do",text:"Move up"}),dn=auEl("button",{type:"button",class:"au-do",text:"Move down"});
  const mvWhy=auEl("p",{class:"au-why","data-au":"mv-why"});
  const wu=why(-1),wd=why(1);
  up.disabled=!!wu;dn.disabled=!!wd;
  if(wu)up.setAttribute("title",wu);if(wd)dn.setAttribute("title",wd);
  mvWhy.textContent=wu&&wd?(wu===wd?wu:"Up: "+wu+" Down: "+wd):wu?"Up: "+wu:wd?"Down: "+wd:"";
  mvWhy.hidden=!mvWhy.textContent;
  const lensNow=()=>(typeof main!=="undefined"&&main.getAttribute("data-lens"))||"po";
  up.addEventListener("click",()=>{const n=near(-1);if(n)propose("move-visible",{id,dir:"up",lens:lensNow(),over:n.dataset.recordId});});
  dn.addEventListener("click",()=>{const n=near(1);if(n)propose("move-visible",{id,dir:"down",lens:lensNow(),over:n.dataset.recordId});});
  mv.append(up,dn,mvWhy);
  panel.append(controls,mv);
  // Set a field: every field the record's type takes (the list set itself checks against), as a dry run first.
  const setKeys=AU_KEYS[rec.dataset.type]||[];
  if(setKeys.length){
    const vals=AU_VALS[id]||{};
    const ks=auEl("select",{"data-au":"set-key","aria-label":"Set a field"});
    ks.append(auEl("option",{value:"",text:"Choose a field..."}));
    for(const k of setKeys)ks.append(auEl("option",{value:k,text:k}));
    const holder=auEl("div",{class:"au-wide","data-au":"set-field"});holder.hidden=true;
    const sb=auEl("button",{type:"button",class:"au-do",text:"Preview set"});sb.hidden=true;
    let input=null;
    const showKey=()=>{
      clear();holder.replaceChildren();input=null;holder.hidden=!ks.value;sb.hidden=!ks.value;
      if(!ks.value)return;
      const cur=vals[ks.value]||"";
      const long=AU_LONG.includes(ks.value)&&(cur.includes("\\n")||cur.length>60||ks.value!=="source");
      input=long?auEl("textarea",{rows:String(Math.min(14,Math.max(3,cur.split("\\n").length+1)))}):auEl("input",{type:"text"});
      input.setAttribute("data-au","set-value");input.value=cur;
      holder.append(auEl("label",{class:"au-wide"},"New value for "+ks.value+(cur?"":" (not set yet)"),input));
    };
    ks.addEventListener("change",showKey);
    panel.auSet=(k,v)=>{ks.value=k;if(ks.value!==k)return false;showKey();if(input&&typeof v==="string")input.value=v;return true;};
    sb.addEventListener("click",()=>{
      if(!input||!ks.value)return;
      if(input.value===(vals[ks.value]||"")){result.replaceChildren(auEl("p",{class:"au-note",text:"The value is unchanged."}));return;}
      propose("set",{id,key:ks.value,value:input.value,raw:"1"});
    });
    panel.append(auEl("div",{class:"au-row","data-au":"set"},auEl("label",{},"Set a field",ks),holder,sb));
  }
  // add after
  if(top){
    const kinds=["note","chart","diagram","flow","sequence","timeline","mock","summary","claim","evidence","decision","risk","term","goal","action","assumption","requirement","conflict","problem","impact","options","figure"];
    const form=auEl("div",{class:"au-panel"});form.hidden=true;form.style.borderLeftColor="var(--hair)";
    const fields=auEl("div",{class:"au-row","data-au":"fields"});
    const preview=auEl("button",{type:"button",class:"au-do",text:"Preview add"});
    let build=null,check=null;
    function show(kind){
      fields.replaceChildren();build=null;check=null;form.hidden=!kind;clear();
      if(!kind)return;
      const f=auKindForm(kind,{section,after:id,forId:id});
      fields.append(...f.nodes);build=f.build;check=f.check;
    }
    const kindSel=auEl("select",{"data-au":"kind"});
    panel.auShow=show;
    kindSel.append(auEl("option",{value:"",text:"Choose..."}));
    for(const k of kinds)kindSel.append(auEl("option",{value:k,text:AU_LABEL[k]||k}));
    kindSel.addEventListener("change",()=>show(kindSel.value));
    preview.addEventListener("click",()=>{
      if(!build)return;
      const miss=check();
      if(miss){clear();auMissing(result,miss);return;}
      const b=build();return propose(b.op,b.args);
    });
    panel.append(auEl("div",{class:"au-row"},auEl("label",{},"Add after this record",kindSel)),form);
    form.append(fields,auEl("div",{class:"au-row"},preview));
  }
  // edit the text, or delete the record: both are dry runs first
  const ed=auEl("div",{class:"au-row"});
  if(Object.prototype.hasOwnProperty.call(AU_BODIES,id)){
    const tx=auField("Edit this "+rec.dataset.type+"'s text","textarea");tx.i.setAttribute("data-au","text");tx.i.value=AU_BODIES[id];tx.i.rows=Math.min(12,Math.max(3,AU_BODIES[id].split("\\n").length+1));
    const tb=auEl("button",{type:"button",class:"au-do",text:"Preview text change"});
    tb.addEventListener("click",()=>{if(tx.i.value===AU_BODIES[id]){result.replaceChildren(auEl("p",{class:"au-note",text:"The text is unchanged."}));return;}propose("set",{id,key:"text",value:tx.i.value||" ",raw:"1"});});
    ed.append(tx.wrap,tb);
  }
  const rm=auEl("button",{type:"button",class:"au-do au-del",text:"Preview delete"});
  rm.addEventListener("click",()=>propose("delete",{id}));
  ed.append(rm);
  panel.append(ed);
  panel.append(result,actions);
  return panel;
}
${on(`function auInstructBox(){
  const box=auEl("div",{class:"au-panel au-ins",role:"group","aria-label":"Instruct"});
  const ta=auEl("textarea",{rows:"2",maxlength:"1000","data-au":"instruct",placeholder:"put a chart of costs after the cost claim"});
  const field=auEl("label",{class:"au-wide"},"Instruct",ta);
  const go=auEl("button",{type:"button",class:"au-do",text:"Preview"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-row"},apply,cancel);actions.hidden=true;
  const note=auEl("p",{class:"au-note",text:"Uses your own claude session (counts against your plan). Preview only, nothing is written until you press Apply."});
  const result=auEl("div",{"aria-live":"polite"});
  let ops=null,busy=false;
  const fail=(j)=>{
    const ul=auEl("ul");for(const e of j.errors||[])ul.append(auEl("li",{text:e}));
    const b=auEl("div",{class:"au-err",role:"alert"},ul);
    if(j.status===409)auStale(b);
    result.replaceChildren(b);
  };
  const clear=()=>{ops=null;actions.hidden=true;result.replaceChildren();};
  go.addEventListener("click",async()=>{
    if(busy||!ta.value.trim())return;
    busy=true;go.disabled=true;clear();
    result.replaceChildren(auEl("p",{class:"au-note",text:"Asking claude, up to 60 seconds..."}));
    let j;
    try{
      const r=await fetch("/author/instruct",{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":AU_TOKEN},body:JSON.stringify({text:ta.value,base:AU_BASE})});
      try{j=await r.json();}catch(e){j={ok:false,errors:["Unexpected reply ("+r.status+")"]};}
      j.status=r.status;if(!r.ok&&!j.errors)j.errors=[j.error||("Request failed ("+r.status+")")];
    }catch(e){j={ok:false,status:0,errors:["Could not reach the server: "+e.message]};}
    busy=false;go.disabled=false;
    if(!j.ok){fail(j);return;}
    ops=j.ops;actions.hidden=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Proposed "+ops.length+" edit"+(ops.length>1?"s":"")+": "+ops.map(o=>o.op).join(", ")+". New records start as pending."}),auDiffNode(j.diff));
  });
  apply.addEventListener("click",async()=>{
    if(!ops||busy)return;busy=true;apply.disabled=true;
    let done=0;const list=ops;
    for(const o of list){
      const j=await auPost(o.op,o.args,false,{instruct:true});
      if(!j.ok){busy=false;apply.disabled=false;ops=null;actions.hidden=true;if(done){j.errors=["Applied "+done+" of "+list.length+" edits, then stopped. Reload to see the file."].concat(j.errors||[]);j.status=409;}fail(j);return;}
      AU_BASE=j.base;done++;
    }
    auDone({ok:true,base:AU_BASE,id:""},{say:"Applied "+done+" edit"+(done===1?"":"s")+" from the instruction."});
  });
  cancel.addEventListener("click",clear);
  box.append(field,auEl("div",{class:"au-row"},go),note,result,actions);
  return box;
}`)}
${DETECT_JS}
const AU_SRC_LABEL={slack:"Slack link",ticket:"Ticket link",notion:"Notion link",verbal:"Verbal note",meeting:"Meeting",email:"Email"};
function auToday(){const d=new Date(),p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());}
// Quick-log: a decision taken after the doc, in one short form. Dry run first, then Apply. No model call.
function auQuickLog(trail){
  let decs=[];try{decs=JSON.parse(trail.dataset.decisions||"[]");}catch(e){}
  const form=auEl("form",{class:"qlog","aria-label":"Quick-log a decision",novalidate:""});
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
  form.append(auEl("h3",{text:"Quick-log a decision"}),grid,auEl("div",{class:"qfoot"},auEl("span",{text:"No AI involved. A sentence, a source, a name and a date."}),go),result,actions);
  return form;
}
// Undo: shown when the server kept a copy ahead of the last change and the file is still as that change left it.
// Like every change here it is previewed first; Apply puts the kept version back.
function auUndoBox(what){
  const box=auEl("div",{class:"au-panel au-undo",role:"status","aria-label":"Undo"});
  const say=auEl("p",{class:"au-why",text:"Last change: "+what+"."});
  const go=auEl("button",{type:"button",class:"au-do","data-au":"undo",text:"Undo last change"});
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
  go.addEventListener("click",async()=>{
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
  return box;
}
// The undo toast is out of the page's flow, so it must never cover what has focus, and it goes away by itself. Escape (or 10 seconds without
// hover or focus) hides it and gives focus back to where it was; the undo itself stays in the Menu ("Undo last change") and brings it back.
let auToastOff=false,auToastTimer=null,auToastPrev=null;
document.addEventListener("focusin",(e)=>{const t=e.target;if(t&&t.closest&&!t.closest(".au-undo"))auToastPrev=t;});
function auToastSize(){
  const t=main.querySelector(".au-undo");
  const h=t&&!t.hidden?Math.ceil(t.getBoundingClientRect().height)+32:0;
  document.documentElement.style.setProperty("--toast-h",h+"px");
}
function auToastHide(back){
  clearTimeout(auToastTimer);auToastOff=true;
  const t=main.querySelector(".au-undo");if(!t)return;
  const had=t.contains(document.activeElement);
  t.hidden=true;auToastSize();
  if(had&&back){const p=auToastPrev;const to=p&&p.isConnected&&!t.contains(p)?p:document.getElementById("more-btn");if(to)to.focus();}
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
  auToastOff=false;
  const t=main.querySelector(".au-undo");if(!t)return;
  t.hidden=false;auToastSize();auToastArm(t,10000);
  const b=t.querySelector('[data-au="undo"]');if(b)b.focus();
}
document.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||e.defaultPrevented)return;
  const t=main.querySelector(".au-undo");if(!t||t.hidden)return;
  const el=e.target;
  if(el&&el.matches&&el.matches("input,textarea,select,[contenteditable]"))return;
  auToastHide(true);
});
function auUndoSync(){
  const mu=document.getElementById("mi-undo");
  if(mu){mu.hidden=auUndoText===null;if(!mu.dataset.wired){mu.dataset.wired="1";mu.addEventListener("click",()=>auToastShow());}}
}
// One change, checked then written: the dry run's diff (or the server's refusal), then Apply. Shared by the inline
// editor, Delete and the record picker. write() skips the preview, for a change with nothing to warn about.
function auProposer(o){
  o=o||{};
  const result=auEl("div",{"aria-live":"polite"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"}),cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-row"},apply,cancel);actions.hidden=true;
  let pending=null,busy=false;
  const fail=(j)=>{
    pending=null;actions.hidden=true;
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
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(j.diff));
    if(focusApply)apply.focus();
  }
  async function write(op,args){
    if(busy)return;busy=true;
    const j=await auPost(op,args,false);busy=false;
    if(j.ok){auDone(j,Object.assign({say:auSaid(op,j.id)},o.done?o.done(j):{}));return;}
    fail(j);
  }
  apply.addEventListener("click",()=>{if(!pending||busy)return;apply.disabled=true;const p=pending;return write(p.op,p.args);});
  cancel.addEventListener("click",clear);
  return {result,actions,propose,write,clear,apply,ready:()=>!!pending&&!busy,note:(t)=>{result.replaceChildren(auEl("p",{class:"au-note",text:t}));}};
}
// What Edit changes on a record: its text, or for a drawing the source it is drawn from. null: nothing to edit in place.
function auInlineKey(rec){
  const id=rec.dataset.recordId,t=rec.dataset.type;
  if(Object.prototype.hasOwnProperty.call(AU_BODIES,id))return "text";
  const k=t==="chart"?"csv":t==="mock"?"body":"source";
  return typeof (AU_VALS[id]||{})[k]==="string"?k:null;
}
const auInlineStart=(id,key)=>key==="text"?AU_BODIES[id]:(AU_VALS[id]||{})[key];
// Edit in place: the record's text in a box where the record stands. Save writes it (base-checked). A change with
// something to warn about is shown as a diff first: an approved record (it goes back to pending), a record that has
// evidence, a drawing's source, a record whose body is structured.
function auInline(rec,btn){
  const id=rec.dataset.recordId,key=auInlineKey(rec),start=auInlineStart(id,key);
  const box=auEl("div",{class:"au-inline"+(key==="text"?"":" au-mono"),role:"group","aria-label":"Edit "+id,"data-au-inline":id});
  const ta=auEl("textarea",{"data-au":"inline-text","aria-label":(key==="text"?"Text of ":"Source of ")+id,rows:String(Math.min(16,Math.max(3,start.split("\\n").length+1)))});
  ta.value=start;
  const save=auEl("button",{type:"button",class:"au-do au-go",text:"Save"}),cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const keep=auEl("input",{type:"checkbox","data-au":"keep"});
  const px=auProposer({done:()=>({focus:id})});
  const approved=rec.dataset.status==="approved",backed=(typeof GD==="object"?GD.recs:[]).some(r=>r.for===id);
  const risky=key!=="text"||approved||backed||["problem","options","figure","impact"].includes(rec.dataset.type);
  const shut=()=>{box.remove();rec.classList.remove("au-editing");btn.setAttribute("aria-expanded","false");btn.focus();};
  // Changed text is never dropped on one key: Esc, Cancel and the Edit button ask here first. Esc on the question keeps editing.
  const keepOn=auEl("button",{type:"button",class:"au-do au-go",text:"Keep editing"}),drop=auEl("button",{type:"button",class:"au-do",text:"Discard"});
  const ask=auEl("div",{class:"au-discard",role:"alertdialog","aria-label":"Discard what you typed?"},auEl("p",{text:"Discard what you typed? It has not been saved."}),auEl("div",{class:"au-row"},keepOn,drop));
  ask.hidden=true;
  const back=()=>{ask.hidden=true;ta.focus();};
  keepOn.addEventListener("click",back);
  drop.addEventListener("click",shut);
  ask.addEventListener("keydown",(e)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();back();}});
  const close=()=>{if(ta.value===start){shut();return;}ask.hidden=false;keepOn.focus();};
  // The chart grid has no Keep approved: a grid save always puts an approved chart back in review.
  const args=()=>{const a={id,key,value:ta.value||" ",raw:"1"};if(keep.checked&&!box.hasAttribute("data-grid"))a["keep-status"]="1";return a;};
  save.addEventListener("click",()=>{
    if(ta.value===start){px.note("Nothing changed.");return;}
    return risky?px.propose("set",args()):px.write("set",args());
  });
  cancel.addEventListener("click",close);
  ta.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){e.preventDefault();close();}
    else if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save.click();}
    // / at the start of an empty line opens the menu to add a record after this one.
    else if(e.key==="/"&&key==="text"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&ta.selectionStart===ta.selectionEnd){
      const v=ta.value,i=ta.selectionStart;
      if((i===0||v.charAt(i-1)==="\\n")&&(i===v.length||v.charAt(i)==="\\n")){e.preventDefault();auSlashAt(rec,ta,ta);}
    }
  });
  // A preview is of the text as it was then: typing on drops it, so Apply can only write what was shown.
  ta.addEventListener("input",()=>px.clear());
  box.auChanged=()=>px.clear();
  const why=[];
  if(approved)why.push("This record is approved. Saving a change puts it back to Pending review, unless you tick Keep approved.");
  if(backed)why.push("Evidence supports this record: you see the change before it is written.");
  const row=auEl("div",{class:"au-row"},save,cancel);
  if(approved)row.append(auEl("label",{class:"au-keep"},keep,"Keep approved"));
  box.append(ta);
  if(why.length)box.append(auEl("p",{class:"au-why",text:why.join(" ")}));
  box.append(row,ask,px.result,px.actions);
  if(key==="csv"&&typeof auGridInit==="function")auGridInit(box,ta);
  box.auClose=close;
  return {box,ta};
}
// Delete: always a dry run first. While other records depend on this one the server refuses and lists them.
function auDeleteBox(rec){
  const id=rec.dataset.recordId;
  const box=auEl("div",{class:"au-inline",role:"group","aria-label":"Delete "+id,"data-au-del":id});
  const px=auProposer();
  box.append(px.result,px.actions);
  box.auGo=()=>px.propose("delete",{id});
  return box;
}
// What a type is called on a button: a note is plain text to the person writing it.
const AU_LABEL={note:"Text"};
const AU_PICK=["note","claim","evidence","decision","risk","term","goal","action","assumption","requirement","problem","impact","options","figure","chart","flow","sequence","timeline","diagram","mock"];
// The record picker: choose a type, fill its fields, preview, apply. The record lands at the end of the section.
function auPicker(section,title,after){
  const panel=auEl("div",{class:"au-panel au-pick",role:"group","aria-label":"Add a record to "+title,"data-au-pick":section});
  const types=auEl("div",{class:"au-types",role:"group","aria-label":"Record type"});
  const fields=auEl("div",{class:"au-row","data-au":"fields"});
  const preview=auEl("button",{type:"button",class:"au-do",text:"Preview add"});preview.hidden=true;
  const px=auProposer({done:(j)=>({focus:j.id,close:after})});
  let build=null,check=null;
  for(const k of AU_PICK){
    const b=auEl("button",{type:"button",class:"au-do au-type","aria-pressed":"false","data-kind":k,text:AU_LABEL[k]||k});
    b.addEventListener("click",()=>{
      types.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));
      px.clear();
      const f=auKindForm(k,{section});
      fields.replaceChildren(...f.nodes);build=f.build;check=f.check;preview.hidden=false;
    });
    types.append(b);
  }
  preview.addEventListener("click",()=>{
    if(!build)return;
    const miss=check();
    if(miss){px.clear();auMissing(px.result,miss);return;}
    const b=build();return px.propose(b.op,b.args);
  });
  panel.append(auEl("p",{class:"au-note",text:"Pick a type. The record goes at the end of "+title+" as Pending review; you see the change before it is written."}),types,fields,auEl("div",{class:"au-row"},preview),px.result,px.actions);
  return panel;
}
// A section's own menu: another id or title, or remove it (its records moved to another section first, if it has any).
// Both are previewed against the file the page shows, then applied; Undo puts either back.
function auSectionPanel(id,title){
  const panel=auEl("div",{class:"au-panel au-secpanel",role:"group","aria-label":"Section "+title,"data-au-sec":id});
  const nid=auEl("input",{type:"text","data-au":"sec-id",maxlength:"60"});nid.value=id;
  const nt=auEl("input",{type:"text","data-au":"sec-title",maxlength:"140"});nt.value=title;
  const rn=auEl("button",{type:"button",class:"au-do",text:"Preview rename"});
  const mv=auEl("select",{"data-au":"sec-move"});
  mv.append(auEl("option",{value:"",text:"Nowhere: the section must be empty"}));
  for(const sc of (typeof GD==="object"?GD.sections:[]))if(sc.id!==id)mv.append(auEl("option",{value:sc.id,text:sc.title}));
  const rm=auEl("button",{type:"button",class:"au-do au-del",text:"Preview delete section"});
  const px=auProposer();
  rn.addEventListener("click",()=>{
    const to=nid.value.trim(),t=nt.value.trim();
    if(!to){px.note("Give the section an id: letters, digits, _ or -, starting with a letter.");return;}
    if(!t){px.note("Give the section a title.");return;}
    if(to===id&&t===title){px.note("Nothing changed.");return;}
    const args={id:id,to:to};if(t!==title)args.title=t;
    return px.propose("rename-section",args);
  });
  rm.addEventListener("click",()=>{const args={id:id};if(mv.value)args["move-to"]=mv.value;return px.propose("delete-section",args);});
  panel.append(
    auEl("div",{class:"au-row"},auEl("label",{},"Section id (records name it in section=)",nid),auEl("label",{},"Section title",nt),rn),
    auEl("div",{class:"au-row"},auEl("label",{},"Delete: move its records to",mv),rm),
    px.result,px.actions);
  return panel;
}
// The author's bar, first in the doc: the guided steps, a new doc, and a record for any section (an empty one too).
function auBar(){
  const bar=auEl("div",{id:"au-bar",class:"au-bar",role:"group","aria-label":"Author tools"},auEl("b",{text:"Author"}));
  const guide=auEl("button",{type:"button",class:"au-do",text:"Guided steps"});
  const fresh=auEl("button",{type:"button",class:"au-do","aria-expanded":"false",text:"New doc"});
  const add=auEl("button",{type:"button",class:"au-do","aria-expanded":"false",text:"Add record"});
  let open=null;
  // The buttons live in the header now (Add record, and Guided steps and New doc under More); this bar is where a panel opens.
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
  add.addEventListener("click",()=>show(add,()=>{
    const wrap=auEl("div",{class:"au-panel"});
    const sel=auEl("select",{"data-au":"add-section"});
    for(const sc of GD.sections)sel.append(auEl("option",{value:sc.id,text:sc.title}));
    const slot=auEl("div");
    const put=()=>{const sc=GD.sections.find(x=>x.id===sel.value);slot.replaceChildren(...(sc?[auPicker(sc.id,sc.title,()=>{if(open&&open.btn===add)add.click();})]:[auEl("p",{class:"au-note",text:"This doc has no sections yet."})]));};
    sel.addEventListener("change",put);put();
    wrap.append(auEl("div",{class:"au-row"},auEl("label",{},"Section",sel)),slot);
    return wrap;
  }));
  bar.append(guide,fresh,add);
  auTop={guide,fresh,add};
  auTopSync(null);
  return bar;
}
// The header's own buttons stand in for the bar's: Add record there, Guided steps and New doc in More.
let auTop=null;
function auTopSync(on){
  if(!auTop)return;
  const m={"top-add":auTop.add,"mi-new":auTop.fresh};
  for(const id of Object.keys(m)){const b=document.getElementById(id);if(b)b.setAttribute("aria-expanded",String(!!on&&on===m[id]));}
}
function auTopFocus(btn){
  const id=btn===auTop.add?"top-add":btn===auTop.fresh?"mi-new":"";
  const b=id&&document.getElementById(id);
  if(b&&typeof b.getClientRects==="function"&&b.getClientRects().length)b.focus();
  else{const t=document.getElementById("top-add");if(t)t.focus();}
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
  hook("top-add","add");hook("mi-new","fresh");hook("mi-guide","guide");
}
// One handle per record and its menu. The menu's items press the record's own (hidden) controls, so every action is the
// one it always was: a dry run first, then Apply. The menu opens the record first (a collapsed record hides its contents).
function auHandle(rec,foot,more,rm,ed){
  const id=rec.dataset.recordId,sum=rec.querySelector(":scope > summary");
  if(!sum)return;
  const h=auEl("button",{type:"button",class:"au-handle","aria-label":"Actions for "+id,"aria-haspopup":"menu","aria-expanded":"false",text:"\\u22EF"});
  const pop=auEl("div",{class:"au-pop"});pop.hidden=true;
  const menu=auEl("div",{class:"au-menu",role:"menu","aria-label":"Actions for "+id});
  const scrim=auEl("div",{class:"au-scrim"});scrim.hidden=true;
  // The controls the menu stands in for are not drawn: focus that would go to one goes to the handle.
  for(const x of [more,rm,ed])if(x)x.focus=()=>h.focus();
  const small=()=>typeof matchMedia==="function"&&matchMedia("(max-width:699px)").matches;
  let lockedFrom=null;
  const closeMenu=(back)=>{
    if(pop.hidden&&lockedFrom===null)return;
    pop.hidden=true;scrim.hidden=true;h.setAttribute("aria-expanded","false");
    if(lockedFrom!==null){document.documentElement.style.overflow=lockedFrom;lockedFrom=null;}
    if(auCloseOpen===closeMenu){auCloseOpen=null;auOpenPop=null;}
    if(back&&h.isConnected!==false)h.focus();
  };
  const item=(label,fn,o)=>{
    o=o||{};
    const b=auEl("button",{type:"button",role:"menuitem",class:"au-mi"+(o.cls?" "+o.cls:"")},label);
    if(o.small)b.append(auEl("small",{text:o.small}));
    b.addEventListener("click",()=>{if(b.getAttribute("aria-disabled")==="true")return;closeMenu(false);fn();});
    menu.append(b);
    return b;
  };
  const shown=()=>{if(!rec.hasAttribute("open"))rec.setAttribute("open","");};
  const panelOf=()=>{shown();if(more.getAttribute("aria-expanded")!=="true")more.click();return rec.querySelector(":scope > .rbody > .au-panel[data-au-rec]");};
  const appr=foot.querySelector(".appr");
  if(appr&&appr.textContent)pop.append(auEl("p",{class:"au-mh",text:appr.textContent}));
  pop.append(menu);
  if(rec.dataset.status!=="approved")item("Approve",()=>{
    const p=panelOf();if(!p)return;
    const st=[...p.querySelectorAll("select")].find(x=>[...x.querySelectorAll("option")].some(o=>o.value==="approved"));
    if(st)st.value="approved";
    p.auWant=true;p.auPropose("set",{id:id,key:"status",value:"approved"},{includeTemplates:true});
  },{cls:"au-primary"});
  if(ed)item("Edit",()=>{
    shown();
    const have=rec.querySelector(":scope > .rbody > .au-inline[data-au-inline]");
    if(have){const t=have.querySelector("textarea");if(t)t.focus();return;}
    ed.click();
  });
  const moves=[];
  const mv=(label)=>{moves.push([label,item(label,()=>{
    const p=panelOf();if(!p)return;
    const b=[...p.querySelectorAll("button")].find(x=>x.textContent===label);
    if(b&&!b.disabled){p.auWant=true;b.click();}
  },{small:" "})]);};
  mv("Move up");mv("Move down");
  item("Set depth and audience",()=>{const p=panelOf();const s=p&&p.querySelector("select");if(s)s.focus();},{small:(rec.dataset.depth||"")+" \\u00B7 "+(rec.dataset.audience||"").split(",").join(", ")});
  const conns=rec.querySelector(":scope > .rbody > .rail > .conns");
  if(conns)item("Connections",()=>{shown();rec.classList.add("conns-on");conns.setAttribute("open","");const sm=conns.querySelector("summary");if(sm)sm.focus();},{small:String(conns.querySelectorAll("li").length)});
  const ask=foot.querySelector(".ask-rec");
  if(ask)item("Ask",()=>{if(typeof openRecordAsk==="function")openRecordAsk(rec,h);else ask.click();});
  item("Add below",()=>{shown();auSlashAt(rec,h);},{small:"/"});
  item("Duplicate",()=>{
    shown();
    let bx=rec.querySelector(":scope > .rbody > .au-inline[data-au-dup]");
    if(!bx){
      bx=auDupBox(rec);foot.parentElement.insertBefore(bx,foot);
      const x=auEl("button",{type:"button",class:"au-do au-dclose",text:"Close"});x.addEventListener("click",()=>{bx.remove();h.focus();});bx.append(x);
    }
    bx.auGo();
  });
  menu.append(auEl("hr"));
  item("Delete",()=>{
    shown();
    const have=rec.querySelector(":scope > .rbody > .au-inline[data-au-del]");
    if(!have)rm.click();
    const bx=rec.querySelector(":scope > .rbody > .au-inline[data-au-del]");
    if(bx){bx.setAttribute("tabindex","-1");bx.focus();}
  },{cls:"au-danger"});
  item("Close",()=>{h.focus();},{cls:"au-close"});
  // Move up/down say so when there is nowhere to go: the same answer the panel gives, read from a panel built apart.
  const refreshMoves=()=>{
    let t=null;try{t=auBuild(rec);}catch(e){return;}
    for(const m of moves){
      const tb=[...t.querySelectorAll("button")].find(x=>x.textContent===m[0]),off=!tb||tb.disabled;
      m[1].setAttribute("aria-disabled",off?"true":"false");
      const why=off&&tb?(tb.getAttribute("title")||""):"",sm=m[1].querySelector("small");
      if(why)m[1].setAttribute("title",why);else m[1].removeAttribute("title");
      if(sm)sm.textContent=!off?"":/first/i.test(why)?"Already first":/last/i.test(why)?"Already last":"Not here";
    }
  };
  // Only what is drawn: the phone-only Close has no box on a wide screen.
  const items=()=>[...menu.querySelectorAll('[role="menuitem"]')].filter(b=>!b.hidden&&(typeof b.getClientRects!=="function"||b.getClientRects().length>0));
  const place=()=>{
    pop.style.left="";pop.style.top="";pop.style.right="";pop.style.maxHeight="";pop.style.overflowY="";
    if(small())return;
    const hr=h.getBoundingClientRect(),rr=rec.getBoundingClientRect();
    if(!hr||!rr||!hr.height)return;
    const left=hr.left-rr.left;
    pop.style.left=Math.max(0,Math.min(left,rr.width-pop.offsetWidth))+"px";pop.style.right="auto";
    // Below the handle if it fits, else above, else the roomier side with the menu scrolling inside it.
    const mh=pop.offsetHeight,below=innerHeight-hr.bottom-8,above=hr.top-8;
    let up=false;
    if(mh>below){if(mh<=above)up=true;else{up=above>below;pop.style.maxHeight=Math.max(120,up?above:below)+"px";pop.style.overflowY="auto";}}
    const used=Math.min(mh,parseFloat(pop.style.maxHeight)||mh);
    pop.style.top=(up?hr.top-rr.top-used+4:hr.bottom-rr.top-4)+"px";
  };
  h.addEventListener("click",()=>{
    if(!pop.hidden){closeMenu(true);return;}
    if(auCloseOpen)auCloseOpen(false);
    shown();refreshMoves();
    if(small()){
      // The sheet is at the foot of the screen: bring the handle to the top first so the sheet never covers it, then hold the page still.
      const r=h.getBoundingClientRect();
      if(typeof scrollBy==="function"&&(r.top>innerHeight*0.3||r.top<70))scrollBy(0,r.top-90);
      lockedFrom=document.documentElement.style.overflow||"";document.documentElement.style.overflow="hidden";scrim.hidden=false;
    }
    pop.hidden=false;h.setAttribute("aria-expanded","true");
    place();auCloseOpen=closeMenu;auOpenPop=pop;
    // place() has put the menu inside the window; a focus scroll (now padded under the bar) would move it back out.
    const first=items()[0];if(first)first.focus({preventScroll:true});
  });
  scrim.addEventListener("click",(e)=>{if(e.preventDefault)e.preventDefault();if(e.stopPropagation)e.stopPropagation();closeMenu(true);});
  const keys=(e)=>{
    if(pop.hidden)return;
    if(e.key==="Escape"){if(e.preventDefault)e.preventDefault();closeMenu(true);return;}
    if(e.key==="Tab"){closeMenu(true);return;}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"||e.key==="Home"||e.key==="End"){
      const all=items(),i=all.indexOf(document.activeElement);
      const n=e.key==="Home"?0:e.key==="End"?all.length-1:e.key==="ArrowDown"?(i+1)%all.length:(i<=0?all.length-1:i-1);
      if(e.preventDefault)e.preventDefault();
      if(all[n])all[n].focus();
    }
  };
  pop.addEventListener("keydown",keys);h.addEventListener("keydown",keys);
  // A press on an item keeps focus where it is until the click lands (Safari does not focus buttons).
  pop.addEventListener("mousedown",(e)=>{if(e.preventDefault)e.preventDefault();});
  pop.addEventListener("focusout",(e)=>{const to=e.relatedTarget;if(to&&!pop.contains(to)&&to!==h)closeMenu(false);});
  sum.append(h);rec.append(pop,scrim);
}
// What the live region says after a write, in words: "Added c-1, pending review."
function auSaid(op,id){
  if(/^add-/.test(op)||op==="log-decision")return "Added "+id+", pending review.";
  if(op==="duplicate")return "Copied to "+id+", pending review.";
  if(op==="delete")return "Deleted "+id+".";
  if(op==="move-visible"||op==="move-record")return "Moved "+id+".";
  return "Saved "+id+".";
}
function auHist(word,j){
  return word+": "+(typeof j.what==="string"&&j.what?j.what:"the last change")+"."+(typeof j.diff==="string"&&j.diff.indexOf("approval comes only from Approve")>=0?" An approval is never brought back: that record is pending.":"");
}
// One polite live region for everything the author does: it speaks after a swap, an undo, a redo.
let auLive=null;
function auSay(t){
  if(!auLive){auLive=auEl("div",{id:"au-live",class:"vh",role:"status","aria-live":"polite"});document.body.append(auLive);}
  auLive.textContent="";
  setTimeout(()=>{auLive.textContent=t;},30);
}
// A write worked. Draw again only what changed, on the page that is already open; if that cannot be done, reload (with a word about why).
function auCanSwap(){return typeof DOMParser==="function"&&typeof lensFragment==="function"&&typeof fetch==="function";}
let auSeq=0;
async function auDone(j,o){
  o=o||{};
  const n=++auSeq;
  if(AU_SLASH)AU_SLASH.close(false);
  if(!auCanSwap()){auReload();return false;}
  let how=false;
  try{how=await auRefresh(j,o,n);}catch(e){how=false;}
  if(how===true||how==="dropped"){
    if(o.close)o.close();
    if(o.say)auSay(o.say);
    return true;
  }
  auReload(how==="conflict"?"The file also changed outside this page, so the page was loaded again to show it. What you typed is kept.":how==="shape"?"This change adds a part of the page that only a fresh load can draw, so the page was loaded again. Your change is saved.":"");
  return false;
}
// The parts of the page that carry their own wiring: swapped only when both pages have them.
const AU_WIRED_PARTS=["why-btn","why","contra-btn","contra","dstrip","trail"];
let auUndoText=null;
async function auRefresh(j,o,n){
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
  if(!nmain||!LENSES.every(l=>nd.getElementById("lens-"+l)))return false;
  for(const id of AU_WIRED_PARTS)if(!document.getElementById(id)!==!nd.getElementById(id))return "shape";
  if(!document.getElementById("pend")&&nd.getElementById("pend"))return "shape";
  const lens=main.getAttribute("data-lens")||LENS0;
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
  // What the lens was, and what it is now, each as its template draws it: only what differs is touched.
  const oldF=lensFragment(lens);
  for(const l of LENSES){
    const t=document.getElementById("lens-"+l);
    if(!t||!t.content)continue;
    const kids=l===LENS0?[...nmain.childNodes].filter(n=>!(n.nodeType===1&&n.id==="${FIGS_ID}")):[...nd.getElementById("lens-"+l).content.childNodes];
    t.content.replaceChildren(...kids.map(n=>document.importNode(n,true)));
  }
  for(const k of Object.keys(heldIx))delete heldIx[k];
  nd.querySelectorAll("[data-fig] img[src]").forEach(i=>{const fg=i.closest("[data-fig]");if(fg&&fg.dataset.fig)FIGS[fg.dataset.fig]=i.src;});
  const store=(id)=>{const e=nd.getElementById(id);try{return JSON.parse((e&&e.textContent)||"{}");}catch(x){return {};}};
  AU_BODIES=store("${BODIES_ID}");AU_VALS=store("${VALS_ID}");
  GD=Object.assign({steps:[],sections:[],recs:[],meter:{done:0,total:0,steps:[]},hidden:[],ai:0},store("${GUIDE_ID}"));
  const um=nd.querySelector('meta[name="${META_UNDO}"]');
  auUndoText=um?(um.getAttribute("content")||"an edit"):null;
  auToastOff=false;
  const newF=lensFragment(lens);
  const added=[],gone=[],replaced=new Set();
  auReconcile(main,[...oldF.children],[...newF.children],added,gone,replaced);
  auSetBase(pg.base);
  auPeri(nd);
  if(gone.some(n=>n.querySelector&&n.querySelector(".pb"))&&typeof playbackReset==="function")playbackReset();
  for(const n of added)auWireTree(n);
  auMainExtras();
  main.querySelectorAll(".doc-section").forEach(applyDepth);
  pendSync();syncDoc();buildJump();
  if(matchMedia("(min-width:1280px)").matches)added.forEach(n=>{if(n.querySelectorAll)n.querySelectorAll(".conns").forEach(d=>{d.open=true;});});
  auWireMedia(added);
  graphDepth();fillFigs();applyAsks();readSync();
  // What was being typed in a record that was drawn again comes back.
  stash.panels=stash.panels.filter(p=>replaced.has(p.id));
  if(stash.inline)stash.inline=stash.inline.filter(p=>replaced.has(p.id));
  const back=auRestore(stash,"This is what you had typed here. Nothing was written: preview it again against the file as it is now.");
  // Focus and place: the new record, or where focus was, or the nearest record when that one is gone.
  const recOf=(id)=>id?[...main.querySelectorAll(".rec")].find(x=>x.dataset.recordId===id):null;
  let target=null;
  if(o.focus){
    target=recOf(o.focus);
    if(target&&target.closest("[hidden]")&&typeof flashRecord==="function"){flashRecord(o.focus,null);target=null;}
  }else if(o.focusSel){target=document.querySelector(o.focusSel);}
  else if(actRec&&act&&!act.isConnected){target=recOf(actRec.dataset.recordId)||recOf(lost[0])||recOf(lost[1]);}
  else if(act&&act!==document.body&&!act.isConnected){target=main;}
  if(target){
    if(target.classList&&target.classList.contains("rec")){
      const sm=target.querySelector(":scope > summary");
      if(sm){sm.focus({preventScroll:true});if(typeof target.scrollIntoView==="function")target.scrollIntoView({block:"nearest"});}
    }else{
      if(target===main)main.setAttribute("tabindex","-1");
      target.focus({preventScroll:true});
    }
  }else{
    const nr=anchor?recOf(anchor.id):null;
    if(nr&&anchor){const d=nr.getBoundingClientRect().top-anchor.top;if(Math.abs(d)>1)scrollBy(0,d);}
    else if(Math.abs(scrollY-y)>1)scrollTo(0,y);
  }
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
    else if(c.contains("lens-summary"))k="sum";
    else if(c.contains("graph-panel"))k="graph";
    else if(c.contains("tiles"))k="t:"+[...n.querySelectorAll(":scope > .rec")].map(x=>x.getAttribute("data-record-id")).join(",");
    else{const t=n.tagName;seen[t]=(seen[t]||0)+1;k="n:"+t+seen[t];}
    out.push([k,n]);
  }
  return out;
}
// Makes the live children of box what newKids are, touching only what differs between oldKids (the same lens before the
// change, drawn the same way) and newKids. A node that is the same stays the same node: focus, an open editor, a playing
// walk and a mock frame are not disturbed. added: nodes put in (they need wiring); gone: nodes taken out.
function auReconcile(box,oldKids,newKids,added,gone,replaced){
  const was=new Map(auKeyed(oldKids)),want=auKeyed(newKids);
  const live=new Map();
  for(const e of auKeyed([...box.children].filter(c=>!c.matches(".au-addrow,#au-bar,.au-ins,.au-hint,.au-undo,.au-flash"))))if(was.has(e[0]))live.set(e[0],e[1]);
  const wantKeys=new Set(want.map(e=>e[0]));
  // The node after the last of ours: new nodes that find no place before it go there (the section's add row stays last).
  let end=null;
  {const mine=[...live.values()];if(mine.length)end=mine[mine.length-1].nextSibling;else end=[...box.children].find(c=>c.classList&&c.classList.contains("au-addrow"))||null;}
  const keep=new Set(),finals=[];
  for(const e of want){
    const k=e[0],fresh=e[1],have=live.get(k),old=was.get(k);
    if(have&&old&&old.outerHTML===fresh.outerHTML){keep.add(have);finals.push(have);continue;}
    if(have&&old&&(k==="sum"||k.charAt(0)==="s")){
      // The same section with something changed inside: go in, record by record.
      auReconcile(have,[...old.children],[...fresh.children],added,gone,replaced);
      keep.add(have);finals.push(have);continue;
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
  for(const e of live){if(!wantKeys.has(e[0])){e[1].querySelectorAll&&e[1].querySelectorAll(".rec").forEach(x=>replaced.add(x.dataset.recordId));gone.push(e[1]);if(end===e[1])end=e[1].nextSibling;e[1].remove();}}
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
  // A heading drawn again (its pending count changed) loses its grip: put it back.
  [node,...node.querySelectorAll(".doc-section")].filter(x=>has(x,"doc-section")).forEach(auGripSec);
  if(has(node,"sec-head")&&node.parentElement&&has(node.parentElement,"doc-section"))auGripSec(node.parentElement);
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
  const lp=document.getElementById("pend"),np=nd.getElementById("pend");
  if(lp&&!np){
    lp.remove();
    if(typeof approvedOnly==="function"&&approvedOnly()&&typeof setApprovedOnly==="function")setApprovedOnly(false);
  }else if(lp&&np){const a=lp.querySelector(".pend-n"),b=np.querySelector(".pend-n");if(a&&b&&a.textContent!==b.textContent)a.textContent=b.textContent;}
  // The Menu's amber dot and its label follow the pending count.
  const mb=document.getElementById("more-btn"),nmb=nd.getElementById("more-btn");
  if(mb&&nmb){
    const l=nmb.getAttribute("aria-label");if(l)mb.setAttribute("aria-label",l);else mb.removeAttribute("aria-label");
    const mt=mb.querySelector(".m-t"),nmt=nmb.querySelector(".m-t");if(mt&&nmt&&mt.innerHTML!==nmt.innerHTML)mt.innerHTML=nmt.innerHTML;
    const dot=mb.querySelector(".menu-dot"),ndot=nmb.querySelector(".menu-dot");
    if(dot&&!ndot)dot.remove();else if(!dot&&ndot)mb.append(imp(ndot));
  }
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
    const q=tr[0].querySelector(".qlog");
    const dirty=!!q&&[...q.querySelectorAll('input[data-au="q-what"],input[data-au="q-link"]')].some(i=>i.value.trim());
    if(q)q.remove();
    tr[0].replaceChildren(...[...tr[1].childNodes].map(imp));
    const dd=tr[1].getAttribute("data-decisions");
    if(dd!==null)tr[0].setAttribute("data-decisions",dd);
    // A form with words in it is the same form; an empty one is drawn again so its list of earlier decisions is current.
    tr[0].append(dirty?q:auQuickLog(tr[0]));
  }
}
// What sits at the top of the doc besides the records: the note that nothing is approved yet, and the last change (undo).
function auMainExtras(){
  main.querySelectorAll(":scope > .au-undo,:scope > .au-hint").forEach(x=>x.remove());
  const nodes=[];
  const all=[...main.querySelectorAll(".rec")].filter(r=>r.dataset.status);
  let hintOff=false;try{hintOff=sessionStorage.getItem("${STORAGE_PREFIX}-hint-off")==="1";}catch(e){}
  if(all.length&&all.every(r=>r.dataset.status==="pending")&&!hintOff){
    const hide=auEl("button",{type:"button",class:"au-do",text:"Hide"});
    const box=auEl("div",{class:"au-panel au-hint",role:"note"},auEl("p",{text:${JSON.stringify(pendingHint({ records: [{ status: "pending" }] } as never))}.replace("<file.md>",document.querySelector('meta[name="${META_DOC}"]')?.content||"<file.md>")}),hide);
    hide.addEventListener("click",()=>{try{sessionStorage.setItem("${STORAGE_PREFIX}-hint-off","1");}catch(e){}box.remove();});
    nodes.push(box);
  }
  let toast=null;
  if(auUndoText!==null){toast=auUndoBox(auUndoText);if(auToastOff)toast.hidden=true;nodes.push(toast);}
  const first=[...main.children].find(c=>!c.matches("#au-bar,.au-ins,.au-flash"));
  for(const n of nodes)main.insertBefore(n,first||null);
  auUndoSync();
  auToastSize();
  if(toast&&!toast.hidden)auToastArm(toast,10000);else clearTimeout(auToastTimer);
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
// The slash menu. Type to filter the record types, arrows to move, Enter to pick, Esc to close. Picking one opens the same
// fields the Add record panel has, in place; the change is previewed and then applied like every other.
const AU_SLASH_KINDS=[["note","Text","Plain writing: paragraphs, lists, quotes","text paragraph write note"],["claim","Claim","A statement evidence can back",""],["decision","Decision","What was decided, and by whom",""],["risk","Risk","Something that could go wrong",""],["chart","Chart","Bars or points from a few rows","graph bars"],["flow","Flow","Boxes and arrows to follow","diagram boxes"],["mock","Mock","A screen you can click through","screen ui prototype"],["figure","Figure","An image beside the doc","image picture screenshot"],["term","Term","A word, defined once","definition glossary"],["goal","Goal","What we are trying to do",""],["action","Action","A task with an owner and a day","task todo owner due"],["assumption","Assumption","Something we take as true","assume check"],["requirement","Requirement","What the work must do","must should could need"],["evidence","Evidence","A source behind a claim","source"],["problem","Problem","A customer's words, as said","quote"],["impact","Impact","A number: who, how many","stat"],["options","Options","A comparison table","compare"],["sequence","Sequence","Who sends what to whom",""],["timeline","Timeline","Dated rows","dates"],["diagram","Diagram","A Mermaid drawing","mermaid"],["summary","Summary","The short version for one audience",""],["conflict","Conflict","Two records that disagree","contradiction"]];
let AU_SLASH=null,auSlashN=0;
// o: anchor (where it opens, and where focus goes back to), field (a textarea it was typed in), place(panel) (where the form goes), ctx {section, after, forId, title}.
function auSlash(o){
  if(AU_SLASH)AU_SLASH.close(false);
  const uid="au-sl"+(++auSlashN);
  const pop=auEl("div",{class:"au-slash",role:"group","aria-label":"Add a record"});
  const input=auEl("input",{type:"text",role:"combobox","aria-label":"Add a record. Type to filter the list","aria-expanded":"true","aria-controls":uid+"-l","aria-autocomplete":"list","aria-haspopup":"listbox",autocomplete:"off",spellcheck:"false","data-au":"slash"});
  const list=auEl("ul",{id:uid+"-l",role:"listbox","aria-label":"Record types"});
  const none=auEl("p",{class:"au-sl-none",text:"No record type matches."});none.hidden=true;
  const live=auEl("p",{class:"vh",role:"status","aria-live":"polite"});
  pop.append(input,list,none,live);
  let shown=[],at=0,closed=false;
  const optId=(k)=>uid+"-"+k;
  const draw=()=>{
    const q=input.value.trim().toLowerCase();
    shown=AU_SLASH_KINDS.filter(x=>!q||x[1].toLowerCase().indexOf(q)>=0||x[0].indexOf(q)>=0||x[3].indexOf(q)>=0);
    shown.sort((a,b)=>{const sa=!q?0:(a[1].toLowerCase().indexOf(q)===0||a[0].indexOf(q)===0)?0:1,sb=!q?0:(b[1].toLowerCase().indexOf(q)===0||b[0].indexOf(q)===0)?0:1;return sa-sb;});
    list.replaceChildren();
    for(const x of shown){
      const li=auEl("li",{id:optId(x[0]),role:"option","aria-selected":"false","data-kind":x[0]},x[1],auEl("small",{text:x[2]}));
      li.addEventListener("mousedown",(e)=>{e.preventDefault();});
      li.addEventListener("click",()=>pick(x[0]));
      list.append(li);
    }
    none.hidden=shown.length>0;list.hidden=!shown.length;
    at=0;mark();
    live.textContent=shown.length?shown.length+(shown.length===1?" record type":" record types")+", "+shown[0][1]+" first":"No record type matches";
  };
  const mark=()=>{
    [...list.children].forEach((li,i)=>li.setAttribute("aria-selected",String(i===at)));
    const cur=list.children[at];
    if(cur){input.setAttribute("aria-activedescendant",cur.id);if(cur.scrollIntoView)cur.scrollIntoView({block:"nearest"});}else input.removeAttribute("aria-activedescendant");
  };
  const place=()=>{
    pop.style.left="";pop.style.top="";
    if(typeof matchMedia==="function"&&matchMedia("(max-width:699px)").matches)return;
    const a=o.anchor;if(!a||!a.getBoundingClientRect)return;
    const r=a.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
    const left=Math.max(8,Math.min(r.left,innerWidth-w-8));
    const below=innerHeight-r.bottom-8,above=r.top-8;
    const top=h<=below||below>=above?r.bottom+4:Math.max(8,r.top-h-4);
    pop.style.left=left+"px";pop.style.top=Math.max(8,Math.min(top,innerHeight-h-8))+"px";
  };
  // back: put focus where it came from. literal: the person wanted the slash itself, so it goes into the field as typed.
  const close=(back,literal)=>{
    if(closed)return;closed=true;
    pop.remove();if(AU_SLASH===api)AU_SLASH=null;
    document.removeEventListener("click",outside,true);
    if(o.field&&literal){
      const f=o.field,i=f.selectionStart,t="/"+(literal===true?input.value:"");
      f.value=f.value.slice(0,i)+t+f.value.slice(f.selectionEnd);
      const c=i+t.length;if(f.setSelectionRange)f.setSelectionRange(c,c);
      if(typeof Event==="function")f.dispatchEvent(new Event("input",{bubbles:true}));
    }
    if(back){const b=o.field||o.anchor;if(b&&b.isConnected&&b.focus)b.focus({preventScroll:true});}
  };
  const outside=(e)=>{if(!pop.contains(e.target))close(false);};
  const pick=(kind)=>{
    close(false);
    auSlashForm(kind,o);
  };
  input.addEventListener("input",()=>{
    const v=input.value;
    // Nothing matches and a space follows: it was not a command, it was text.
    if(!shown.length&&/\\s$/.test(v)){close(true,true);return;}
    draw();
  });
  input.addEventListener("keydown",(e)=>{
    const k=e.key;
    if(k==="ArrowDown"||k==="ArrowUp"||k==="Home"||k==="End"){
      e.preventDefault();
      if(!shown.length)return;
      at=k==="Home"?0:k==="End"?shown.length-1:k==="ArrowDown"?(at+1)%shown.length:(at-1+shown.length)%shown.length;
      mark();
    }else if(k==="Enter"){
      e.preventDefault();
      if(shown[at])pick(shown[at][0]);
    }else if(k==="Escape"){
      e.preventDefault();e.stopPropagation();close(true,o.field?true:false);
    }else if(k==="Backspace"&&!input.value){
      e.preventDefault();close(true,false);
    }else if(k==="Tab"){
      close(false);
    }
  });
  const api={close,input,pop};
  AU_SLASH=api;
  document.body.append(pop);
  draw();place();
  document.addEventListener("click",outside,true);
  input.focus({preventScroll:true});
  return api;
}
// The record a slash menu opened on a record adds after: its section, and (for evidence) the claim or decision it hangs under.
function auSlashAt(rec,back,field){
  const sec=rec.closest(".doc-section");
  if(!sec)return;
  const id=rec.dataset.recordId,t=rec.dataset.type;
  const ctx={section:sec.dataset.section,after:id,forId:t==="claim"||t==="decision"?id:undefined,title:(sec.querySelector("h2")||{}).textContent||sec.dataset.section};
  if(!rec.hasAttribute("open"))rec.setAttribute("open","");
  return auSlash({anchor:back||rec.querySelector(":scope > summary")||rec,field,ctx,place:(panel)=>{
    const foot=rec.querySelector(":scope > .rbody > .rec-foot");
    if(foot)foot.parentElement.insertBefore(panel,foot);else rec.append(panel);
  }});
}
// The fields of the picked type, in place under the record, with the same preview and Apply as Add record.
function auSlashForm(kind,o){
  const ctx=o.ctx;
  const f=auKindForm(kind,{section:ctx.section,after:ctx.after,forId:ctx.forId});
  const word=(AU_LABEL[kind]||kind).toLowerCase();
  const panel=auEl("div",{class:"au-panel au-slashform",role:"group","aria-label":"Add "+word+(ctx.after?" after "+ctx.after:" to "+ctx.title),"data-au-slash":kind});
  const back=()=>{const b=o.field||o.anchor;if(b&&b.isConnected&&b.focus)b.focus({preventScroll:true});};
  const px=auProposer({done:(j)=>({focus:j.id,close:()=>panel.remove()})});
  const preview=auEl("button",{type:"button",class:"au-do",text:"Preview add"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const go=()=>{
    const miss=f.check();
    if(miss){px.clear();auMissing(px.result,miss);return;}
    const b=f.build();
    return px.propose(b.op,b.args,true);
  };
  preview.addEventListener("click",go);
  cancel.addEventListener("click",()=>{panel.remove();back();});
  panel.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();panel.remove();back();}
    else if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();if(px.ready())px.apply.click();else go();}
  });
  // A preview is of the fields as they were then: typing on drops it, so Apply can only write what was shown.
  panel.addEventListener("input",()=>px.clear());
  panel.append(auEl("p",{class:"au-note",text:"A new "+word+" goes "+(ctx.after?"after "+ctx.after:"at the end of "+ctx.title)+" as Pending review. You see the change before it is written."}),auEl("div",{class:"au-row","data-au":"fields"},...f.nodes),auEl("div",{class:"au-row"},preview,cancel),px.result,px.actions);
  o.place(panel);
  const first=panel.querySelector("textarea,input,select");
  if(first)first.focus();
}
// Copy: a preview first, like every change; the copy is pending and takes none of the record's evidence or approval.
function auDupBox(rec){
  const id=rec.dataset.recordId;
  const box=auEl("div",{class:"au-inline",role:"group","aria-label":"Duplicate "+id,"data-au-dup":id});
  const px=auProposer({done:(j)=>({focus:j.id,close:()=>box.remove()})});
  box.append(px.result,px.actions);
  box.auGo=()=>px.propose("duplicate",{id},true);
  return box;
}
function auWireRec(rec){
  if(AU_WIRED.has(rec))return;
  const foot=rec.querySelector(":scope > .rbody > .rec-foot");if(!foot)return;
  AU_WIRED.add(rec);
  const btn=auEl("button",{type:"button",class:"au-btn","aria-expanded":"false",text:"More","aria-label":"More for "+rec.dataset.recordId+": depth, status, audience, move, fields"});
  let panel=null;
  btn.addEventListener("click",()=>{
    if(panel){panel.remove();panel=null;btn.setAttribute("aria-expanded","false");return;}
    panel=auBuild(rec);foot.parentElement.insertBefore(panel,foot);btn.setAttribute("aria-expanded","true");
    const shutP=auEl("button",{type:"button",class:"au-do au-pclose",text:"Close"});shutP.addEventListener("click",()=>{btn.click();btn.focus();});panel.append(shutP);
  });
  foot.append(btn);
  const id=rec.dataset.recordId;
  let boxDel=null;
  if(auInlineKey(rec)){
    const ed=auEl("button",{type:"button",class:"au-lnk au-ed","aria-expanded":"false","aria-label":"Edit "+id,text:"Edit"});
    ed.addEventListener("click",()=>{
      const have=[...foot.parentElement.children].find(c=>c.classList&&c.classList.contains("au-inline")&&c.hasAttribute("data-au-inline"));
      if(have){have.auClose();return;}
      const x=auInline(rec,ed);
      foot.parentElement.insertBefore(x.box,foot);rec.classList.add("au-editing");ed.setAttribute("aria-expanded","true");x.ta.focus();
    });
    foot.append(ed);
  }
  const rm=auEl("button",{type:"button",class:"au-lnk au-rm","aria-label":"Delete "+id,text:"Delete"});
  rm.addEventListener("click",()=>{
    if(boxDel){boxDel.remove();boxDel=null;return;}
    boxDel=auDeleteBox(rec);foot.parentElement.insertBefore(boxDel,foot);
    const shutD=auEl("button",{type:"button",class:"au-do au-dclose",text:"Close"});shutD.addEventListener("click",()=>{rm.click();rm.focus();});boxDel.append(shutD);
    return boxDel.auGo();
  });
  foot.append(rm);
  auHandle(rec,foot,btn,rm,foot.querySelector(".au-ed"));
  auGrip(rec);
  // On a record's own row, / opens the menu to add after it.
  const sum=rec.querySelector(":scope > summary");
  if(sum)sum.addEventListener("keydown",(e)=>{
    if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&e.target===sum){e.preventDefault();auSlashAt(rec,sum);}
  });
}
function auWireSection(sec){
  if(AU_WIRED.has(sec))return;
  AU_WIRED.add(sec);
  const h2=sec.querySelector("h2"),title=h2?h2.textContent:sec.dataset.section;
  const b=auEl("button",{type:"button",class:"au-do au-add","aria-expanded":"false","aria-keyshortcuts":"/",text:"Add to "+title});
  const row=auEl("div",{class:"au-addrow"},b);
  let p=null;
  b.addEventListener("click",()=>{
    if(p){p.remove();p=null;b.setAttribute("aria-expanded","false");return;}
    p=auPicker(sec.dataset.section,title,()=>{if(p)b.click();});row.append(p);b.setAttribute("aria-expanded","true");
  });
  // On this button, / opens the menu to add at the end of the section.
  b.addEventListener("keydown",(e)=>{
    if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();auSlash({anchor:b,ctx:{section:sec.dataset.section,title},place:(panel)=>row.append(panel)});}
  });
  const sb=auEl("button",{type:"button",class:"au-do au-sec","aria-expanded":"false",text:"Rename or delete section","aria-label":"Rename or delete section "+title});
  let sp=null;
  sb.addEventListener("click",()=>{
    if(sp){sp.remove();sp=null;sb.setAttribute("aria-expanded","false");return;}
    sp=auSectionPanel(sec.dataset.section,title);row.append(sp);sb.setAttribute("aria-expanded","true");
  });
  row.append(sb);
  sec.append(row);
  auGripSec(sec);
}
function authorWire(){
  if(!AU_TOKEN)return;
  if(auUndoText===null){const undone=document.querySelector('meta[name="${META_UNDO}"]');if(undone)auUndoText=undone.content||"an edit";}
  auMainExtras();
  const trail=document.getElementById("trail");
  if(trail&&!trail.querySelector(".qlog"))trail.append(auQuickLog(trail));
  ${on("main.prepend(auInstructBox());")}
  auWireTree(main);
  auMarkMocks();
  auFlash();
  main.prepend(auBar());
  auTopWire();
  auHistoryWire();
  auImgWire();
  guideWire();
}
${dragScript()}${imageScript()}${gridScript()}${guideScript(instruct)}
`;
}
