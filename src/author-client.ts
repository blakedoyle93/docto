// Author mode viewer UI (5b). Only emitted by renderDoc when the server passes an author token, so a
// normal build or serve has no toolbar code, markup or meta. Every change is a dry run first, then Apply.
import { AUDIENCES, DECISION_STATES, DEPTHS, PROBLEM_SOURCES, RECORD_TYPES, SOURCE_KINDS, STATUSES } from "./records.js";
import { BODY_KEYS, MOCK_TEMPLATES, settableKeys } from "./edit.js";
import { DETECT_JS } from "./decisions.js";
import { GUIDE_CSS, guideScript } from "./guide-client.js";
import { pendingHint } from "./approval.js";
import { AUTHOR_HEADER, BODIES_ID, META_DOC, META_AUTHOR, META_BASE, META_UNDO, STORAGE_PREFIX, VALS_ID } from "./brand.js";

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
html[data-author] .rec>.rbody>.conns{display:none}
html[data-author] .rec.conns-on>.rbody>.conns{display:block}
.au-handle{position:absolute;top:-8px;right:-8px;z-index:1;display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;background:none;border:0;border-radius:var(--r);color:var(--brand-pink);font:700 20px/1 var(--sans);cursor:pointer;opacity:0;transition:opacity 120ms var(--ease)}
.rec:hover:not(:has(.rec:hover))>summary .au-handle,.rec:focus-within:not(:has(.rec:focus-within))>summary .au-handle,.au-handle[aria-expanded="true"],.au-handle:focus-visible{opacity:1}
@media (hover:none){.au-handle{opacity:.85}}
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
.au-ins,.au-undo,.au-hint{margin:0 0 16px}
.au-hint{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.au-hint p{margin:0;flex:1 1 240px;font-size:var(--t2);overflow-wrap:anywhere}
.au-undo button.au-do{justify-self:start}
.tiles>.rec:has(.au-panel){grid-column:1/-1;max-width:none}
.au-ins h2{margin:0;font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;color:var(--graphite)}
.au-ins textarea{font-family:var(--sans);font-size:var(--t2)}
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
${GUIDE_CSS}`;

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
async function auPost(op,args,dry,extra){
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
function auCollect(){
  const out={panels:[]};
  document.querySelectorAll(".au-panel[data-au-rec]").forEach(p=>{
    const id=p.getAttribute("data-au-rec"),one={id:id};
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
    if(tx&&rec&&tx.value!==auInlineStart(id,auInlineKey(rec)))inl.push({id:id,text:tx.value});
  });
  if(inl.length)out.inline=inl;
  ${on(`const ins=document.querySelector('textarea[data-au="instruct"]');
  if(ins&&ins.value.trim())out.instruct=ins.value;`)}
  const qw=document.querySelector('input[data-au="q-what"]'),ql=document.querySelector('input[data-au="q-link"]');
  if((qw&&qw.value.trim())||(ql&&ql.value.trim()))out.qlog={what:qw?qw.value:"",link:ql?ql.value:""};
  return out;
}
function auReload(){
  if(typeof stashDraft==="function")stashDraft({author:auCollect()});
  location.reload();
}
// Puts back what auCollect took. Returns how many things came back.
function auRestore(d){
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
    if(typeof p.auNote==="function")p.auNote("This is what you had typed before the reload. Nothing was written: preview it again against the new file.");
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
  }else if(kind==="note"||kind==="claim"||kind==="evidence"||kind==="risk"||kind==="term"||kind==="goal"){
    const t=auField(kind==="note"?"New text (plain writing: paragraphs, lists, quotes, tables)":"New "+kind+" text","textarea"),tn=kind==="note"?auSelect(["plain","info","warn","tip"],"plain","Callout style (warn is for a caution)",()=>{}):null,sr=kind==="evidence"?auField("Source","input","docs/file.md#heading"):null;
    fields.append(t.wrap);if(sr)fields.append(sr.wrap);if(tn)fields.append(tn);
    need.push([t.i,kind==="note"?"Write the text first.":"Write the "+kind+" text first."]);
    // Evidence from a section's picker has no record to hang under: it says which claim or decision it supports.
    let pickFor=null;
    if(kind==="evidence"&&!ctx.forId){
      pickFor=auEl("select");
      for(const r of (typeof GD==="object"?GD.recs:[]))if(r.section===section&&(r.type==="claim"||r.type==="decision"))pickFor.append(auEl("option",{value:r.id,text:r.id}));
      fields.append(auEl("label",{},"Supports (a claim or decision in this section)",pickFor));
      need.push([pickFor,"This section has no claim or decision for the evidence to support: add one first."]);
    }
    build=()=>{const args={text:t.i.value};if(id)args.after=id;if(kind==="evidence"){args.for=ctx.forId||(pickFor?pickFor.value:"");if(sr.i.value)args.src=sr.i.value;}else args.section=section;if(tn&&tn.querySelector("select").value!=="plain")args.tone=tn.querySelector("select").value;return {op:"add-"+kind,args};};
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
    const j=await auPost(pending.op,pending.args,false,pending.extra);busy=false;
    if(j.ok){location.reload();return;}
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
    const kinds=["note","chart","diagram","flow","sequence","timeline","mock","summary","claim","evidence","decision","risk","term","goal","conflict","problem","impact","options","figure"];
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
    location.reload();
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
    if(j.ok){location.reload();return;}
    fail(j);
  });
  cancel.addEventListener("click",()=>{pending=null;actions.hidden=true;result.replaceChildren();});
  form.append(auEl("h3",{text:"Quick-log a decision"}),grid,auEl("div",{class:"qfoot"},auEl("span",{text:"No AI involved. A sentence, a source, a name and a date."}),go),result,actions);
  return form;
}
// Undo: shown when the server kept a copy ahead of the last change and the file is still as that change left it.
// Like every change here it is previewed first; Apply puts the kept version back.
function auUndoBox(what){
  const box=auEl("div",{class:"au-panel au-undo",role:"group","aria-label":"Undo"});
  const say=auEl("p",{class:"au-why",text:"Last change: "+what+"."});
  const go=auEl("button",{type:"button",class:"au-do","data-au":"undo",text:"Undo last change"});
  const apply=auEl("button",{type:"button",class:"au-do au-go",text:"Apply"});
  const cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const actions=auEl("div",{class:"au-actions"},apply,cancel);actions.hidden=true;
  const result=auEl("div",{class:"au-result","aria-live":"polite"});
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
    if(j.ok){auReload();return;}
    fail(j);
  });
  cancel.addEventListener("click",()=>{actions.hidden=true;result.replaceChildren();});
  box.append(say,go,result,actions);
  return box;
}
// One change, checked then written: the dry run's diff (or the server's refusal), then Apply. Shared by the inline
// editor, Delete and the record picker. write() skips the preview, for a change with nothing to warn about.
function auProposer(){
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
  async function propose(op,args){
    if(busy)return;busy=true;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Checking..."}));
    const j=await auPost(op,args,true);busy=false;
    if(!j.ok){fail(j);return;}
    pending={op,args};actions.hidden=false;apply.disabled=false;
    result.replaceChildren(auEl("p",{class:"au-note",text:"Preview only, nothing written yet."}),auDiffNode(j.diff));
  }
  async function write(op,args){
    if(busy)return;busy=true;
    const j=await auPost(op,args,false);busy=false;
    if(j.ok){location.reload();return;}
    fail(j);
  }
  apply.addEventListener("click",()=>{if(!pending||busy)return;apply.disabled=true;const p=pending;return write(p.op,p.args);});
  cancel.addEventListener("click",clear);
  return {result,actions,propose,write,clear,note:(t)=>{result.replaceChildren(auEl("p",{class:"au-note",text:t}));}};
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
  const px=auProposer();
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
  const args=()=>{const a={id,key,value:ta.value||" ",raw:"1"};if(keep.checked)a["keep-status"]="1";return a;};
  save.addEventListener("click",()=>{
    if(ta.value===start){px.note("Nothing changed.");return;}
    return risky?px.propose("set",args()):px.write("set",args());
  });
  cancel.addEventListener("click",close);
  ta.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){e.preventDefault();close();}
    else if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save.click();}
  });
  // A preview is of the text as it was then: typing on drops it, so Apply can only write what was shown.
  ta.addEventListener("input",()=>px.clear());
  const why=[];
  if(approved)why.push("This record is approved. Saving a change puts it back to Pending review, unless you tick Keep approved.");
  if(backed)why.push("Evidence supports this record: you see the change before it is written.");
  const row=auEl("div",{class:"au-row"},save,cancel);
  if(approved)row.append(auEl("label",{class:"au-keep"},keep,"Keep approved"));
  box.append(ta);
  if(why.length)box.append(auEl("p",{class:"au-why",text:why.join(" ")}));
  box.append(row,ask,px.result,px.actions);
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
const AU_PICK=["note","claim","evidence","decision","risk","term","goal","problem","impact","options","figure","chart","flow","sequence","timeline","diagram","mock"];
// The record picker: choose a type, fill its fields, preview, apply. The record lands at the end of the section.
function auPicker(section,title){
  const panel=auEl("div",{class:"au-panel au-pick",role:"group","aria-label":"Add a record to "+title,"data-au-pick":section});
  const types=auEl("div",{class:"au-types",role:"group","aria-label":"Record type"});
  const fields=auEl("div",{class:"au-row","data-au":"fields"});
  const preview=auEl("button",{type:"button",class:"au-do",text:"Preview add"});preview.hidden=true;
  const px=auProposer();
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
    const put=()=>{const sc=GD.sections.find(x=>x.id===sel.value);slot.replaceChildren(...(sc?[auPicker(sc.id,sc.title)]:[auEl("p",{class:"au-note",text:"This doc has no sections yet."})]));};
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
  const conns=rec.querySelector(":scope > .rbody > .conns");
  if(conns)item("Connections",()=>{shown();rec.classList.add("conns-on");conns.setAttribute("open","");const sm=conns.querySelector("summary");if(sm)sm.focus();},{small:String(conns.querySelectorAll("li").length)});
  const ask=foot.querySelector(".ask-rec");
  if(ask)item("Ask",()=>{if(typeof openRecordAsk==="function")openRecordAsk(rec,h);else ask.click();});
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
function authorWire(){
  if(!AU_TOKEN)return;
  const undone=document.querySelector('meta[name="${META_UNDO}"]');
  if(undone)main.prepend(auUndoBox(undone.content||"an edit"));
  // Nothing approved yet: say how to approve, until the author puts the note away.
  const all=[...main.querySelectorAll(".rec")].filter(r=>r.dataset.status);
  let hintOff=false;try{hintOff=sessionStorage.getItem("${STORAGE_PREFIX}-hint-off")==="1";}catch(e){}
  if(all.length&&all.every(r=>r.dataset.status==="pending")&&!hintOff){
    const hide=auEl("button",{type:"button",class:"au-do",text:"Hide"});
    const box=auEl("div",{class:"au-panel au-hint",role:"note"},auEl("p",{text:${JSON.stringify(pendingHint({ records: [{ status: "pending" }] } as never))}.replace("<file.md>",document.querySelector('meta[name="${META_DOC}"]')?.content||"<file.md>")}),hide);
    hide.addEventListener("click",()=>{try{sessionStorage.setItem("${STORAGE_PREFIX}-hint-off","1");}catch(e){}box.remove();});
    main.prepend(box);
  }
  const trail=document.getElementById("trail");
  if(trail&&!trail.querySelector(".qlog"))trail.append(auQuickLog(trail));
  ${on("main.prepend(auInstructBox());")}
  main.querySelectorAll(".rec").forEach(rec=>{
    const foot=rec.querySelector(":scope > .rbody > .rec-foot");if(!foot)return;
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
  });
  // A record picker at the end of every section.
  main.querySelectorAll(".doc-section").forEach(sec=>{
    const h2=sec.querySelector("h2"),title=h2?h2.textContent:sec.dataset.section;
    const b=auEl("button",{type:"button",class:"au-do au-add","aria-expanded":"false",text:"Add to "+title});
    const row=auEl("div",{class:"au-addrow"},b);
    let p=null;
    b.addEventListener("click",()=>{
      if(p){p.remove();p=null;b.setAttribute("aria-expanded","false");return;}
      p=auPicker(sec.dataset.section,title);row.append(p);b.setAttribute("aria-expanded","true");
    });
    const sb=auEl("button",{type:"button",class:"au-do au-sec","aria-expanded":"false",text:"Rename or delete section","aria-label":"Rename or delete section "+title});
    let sp=null;
    sb.addEventListener("click",()=>{
      if(sp){sp.remove();sp=null;sb.setAttribute("aria-expanded","false");return;}
      sp=auSectionPanel(sec.dataset.section,title);row.append(sp);sb.setAttribute("aria-expanded","true");
    });
    row.append(sb);
    sec.append(row);
  });
  main.prepend(auBar());
  auTopWire();
  guideWire();
}
${guideScript(instruct)}
`;
}
