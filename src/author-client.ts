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
.au-panel select,.au-panel input[type=text],.au-panel input[type=date],.au-panel textarea,.au-ren input[type=text]{min-height:44px;padding:8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1.4 var(--sans);text-transform:none;letter-spacing:0;max-width:100%}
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
.au-err{margin:0;padding:8px;border:1px solid var(--red);border-radius:var(--r);color:var(--red)}
.au-err ul{list-style:disc;padding-left:20px}
.au-note{margin:0;color:var(--graphite);font-size:var(--t1)}
.au-why{margin:0;flex:1 1 100%;color:var(--graphite);font:400 var(--t1)/1.4 var(--sans);text-transform:none;letter-spacing:0}
.au-ren{display:grid;gap:8px;margin:0 0 var(--s4)}
.au-ren .au-row{align-items:center}
.au-ren input[type=text]{flex:1 1 240px;min-width:0;font-size:var(--t3)}
.au-ren button.au-do{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
/* Undo is a toast: fixed at the foot of the screen, out of the page's flow, so nothing sits above the first line. Same box, same buttons, same preview and live region; it takes no focus when it appears. */
html[data-author]{scroll-padding-bottom:var(--toast-h,0px)}
html[data-author] body{padding-bottom:calc(var(--toast-h,0px) + var(--launch,56px) + 2*var(--s4) + env(safe-area-inset-bottom,0px))}
.au-undo{position:fixed;font-size:17px;left:var(--edge);bottom:calc(var(--s4) + var(--lift,0px));z-index:9;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);margin:0;max-width:min(440px,calc(100vw - 2*var(--pad)));max-height:min(60dvh,420px);overflow:auto;padding:var(--s2) var(--s3);background:var(--paper);border:1px solid var(--ink);box-shadow:var(--shadow)}
.au-undo .au-why{flex:1 1 auto;margin:0}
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
/* Review in place: a record the agent changed carries its state word, Keep and Undo. Beside the text in the margin from 1100px, under the record below that and under a drawn record at every width. The fold sits under the record. Existing tokens only; the visual designer settles colour and type. */
.au-mark{display:contents}
.au-mhead{display:flex;align-items:center;flex-wrap:wrap;gap:0 var(--s3);margin:var(--s3) 0 0;font:500 var(--t1)/1.3 var(--sans)}
.au-mrow{display:flex;gap:var(--s2)}
.au-ms{min-height:44px;padding:0;border:0;background:none;color:var(--ink);font:700 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase;text-decoration:underline dashed var(--warn) 2px;text-underline-offset:5px;cursor:pointer}
.au-mb{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.au-mb:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.au-mb.au-mk{background:var(--ink);color:var(--paper)}
.au-mb.au-mk:hover:not(:disabled){background:var(--brand);border-color:var(--brand)}
.au-mb:disabled{opacity:.4;cursor:default}
.au-ms:focus-visible,.au-mb:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.au-mfold{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2);min-width:0;margin:var(--s2) 0 0}
.au-mfold[hidden]{display:none}
.au-mout{margin:var(--s1) 0 0;color:var(--ink);font:700 var(--t1)/1.3 var(--sans)}
.au-mout:empty{display:none}
@media (min-width:1100px){
.rec>.rbody>.au-mark>.au-mhead{grid-column:3;grid-row:1;align-self:start}
.rec>.rbody>.au-mark>.au-mfold,.rec>.rbody>.au-mark>.au-mout{grid-column:1}
.rec>.rbody:has(>.au-mark)>.rail{margin-top:calc(var(--s2) + var(--s3) + 44px)}}
@media (forced-colors:active){.au-ms{text-decoration-color:CanvasText}}
@media print{.au-mark{display:none!important}}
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
function auSetBase(b){AU_BASE=b;auOwn.push(b);if(auOwn.length>20)auOwn.shift();const mb=document.querySelector('meta[name="${META_BASE}"]');if(mb)mb.setAttribute("content",b);}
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
    if(qw&&typeof d.qlog.what==="string"){qw.value=d.qlog.what;n++;}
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
const AU_SRC_LABEL={slack:"Slack link",ticket:"Ticket link",notion:"Notion link",verbal:"Verbal note",meeting:"Meeting",email:"Email"};
function auToday(){const d=new Date(),p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());}
// Quick-log: a decision taken after the doc, in one short form. Dry run first, then Apply. No model call. A doc with one
// decision has no use for it yet: it is not drawn (null) until there are two.
function auQuickLog(trail){
  let decs=[];try{decs=JSON.parse(trail.dataset.decisions||"[]");}catch(e){}
  if(decs.length<2)return null;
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
// quick: right after a delete or a sign off the toast says what was done and Undo is one press (it puts the file back as it was before
// that one change; the server refuses if the file has moved since, and an approval is never brought back by it).
function auUndoBox(what,quick){
  const box=auEl("div",{class:"au-panel au-undo",role:"status","aria-label":"Undo"});
  const say=auEl("p",{class:"au-why",text:quick?quick:"Last change: "+what+"."});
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
  if(quick){
    go.textContent="Undo";go.setAttribute("aria-label","Undo: "+quick);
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
  return box;
}
// The undo toast is out of the page's flow, so it must never cover what has focus, and it goes away by itself. Escape (or 10 seconds without
// hover or focus) hides it and gives focus back to where it was; the undo itself stays in the Menu ("Undo last change") and brings it back.
let auToastOff=false,auToastTimer=null,auToastPrev=null,auToastPress=false;
// True for a node inside the undo toast. A press that starts there (Safari gives a button no focus, so focusout has no relatedTarget) is remembered until its click is over.
function auOnToast(n){return !!(n&&n.closest&&n.closest(".au-undo"));}
document.addEventListener("pointerdown",(e)=>{auToastPress=auOnToast(e.target);},true);
document.addEventListener("click",()=>{setTimeout(()=>{auToastPress=false;},0);},true);
document.addEventListener("pointercancel",()=>{auToastPress=false;},true);
document.addEventListener("focusin",(e)=>{
  const t=e.target;if(t&&t.closest&&!t.closest(".au-undo"))auToastPrev=t;
  // Focus never sits under the toast: if the page left it there, scroll it clear.
  const toast=main.querySelector(".au-undo");
  if(!toast||toast.hidden||!t||!t.getBoundingClientRect||toast.contains(t))return;
  const tb=toast.getBoundingClientRect(),ab=t.getBoundingClientRect();
  if(ab.width>0&&ab.bottom>tb.top&&ab.top<tb.bottom&&ab.right>tb.left&&ab.left<tb.right)scrollBy(0,ab.bottom-tb.top+16);
});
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
  // While review marks are on the page their Keep and Undo take the place of the toast (it would cover the result card); the Menu row still opens it.
  if(!auToastForce&&typeof auMarkItems==="function"&&auMarkItems().length>0)return;
  auToastOff=false;
  // Asked for from the Menu while the Changes panel or the result card is open: they give the corner back.
  if(auVerPanel)auVerClose(false);
  if(typeof agCardClose==="function")agCardClose(false);
  const t=main.querySelector(".au-undo");if(!t)return;
  t.hidden=false;auToastSize();auToastArm(t,auQuick?12000:10000);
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
  if(mu){mu.hidden=auUndoText===null;if(!mu.dataset.wired){mu.dataset.wired="1";mu.addEventListener("click",()=>{auToastForce=true;try{auToastShow();}finally{auToastForce=false;}});}}
}
// Changes: what differs from the newest saved version, one row per record. Shown only when there is something. Every row's text
// goes in through textContent. Revert is a dry run first, then Apply, which carries the base that dry run read: if the file moved
// since, the server refuses (409), so nothing the preview did not show is written. A row is kept across reports while its change
// is the same, so an open diff, a preview, a dry run on its way and focus all survive a refresh. A row put back is hidden until
// the next report, which is asked for straight after; nothing is stored.
let auVer=null,auVerSeq=0,auVerPanel=null,auVerDone=new Set(),auVerRows=new Map();
function auVerKey(ref,it){return ref.id+"\\n"+it.id+"\\n"+it.state+"\\n"+(typeof it.diff==="string"?it.diff:"");}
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
  auVer={ref:j.ref&&typeof j.ref.id==="string"?j.ref:null,items:j.items.filter(it=>it&&typeof it.id==="string"),review:j.review===true};
  auVerSync();
}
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
  if(auVerPanel||document.getElementById("ag-card"))return;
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
// ---- Review in place (S25b). The records the agent's last review changed carry a state word (a fold that shows what changed), Keep and Undo,
// drawn from the same /author/versions items as the Changes panel (the server reports against the version taken when the review began).
// Keep signs that one record off through the Menu's sign-off write (/author/signoff: dry run for the plan base, then the write bound to it), only
// from a person's own click. Undo puts that one record back through the row's revert. Both go in line with every other write; both wait for the server.
let auMarkBusy=false,auMarkWant=null,auToastForce=false;
// The undecided changes that have a place on the page, in page order: the record is there and still pending. A removed record has no place.
function auMarkItems(){
  const out=[];
  if(!auVer||!auVer.review||!auVer.ref)return out;
  for(const it of auVerItems()){
    if(it.state==="removed")continue;
    const rec=findRec(it.id);
    if(!rec||rec.getAttribute("data-status")!=="pending")continue;
    out.push({it:it,rec:rec});
  }
  out.sort((a,b)=>a.rec===b.rec?0:(a.rec.compareDocumentPosition(b.rec)&Node.DOCUMENT_POSITION_FOLLOWING)?-1:1);
  return out;
}
function auMarkRemoved(){
  if(!auVer||!auVer.review)return 0;
  return auVerItems().filter(it=>it.state==="removed").length;
}
const auMarkKey=(it)=>it.id+"\\n"+it.state+"\\n"+(typeof it.diff==="string"?it.diff:"");
function auMarkLock(on){document.querySelectorAll(".au-mb,.ag-cb").forEach(b=>{b.disabled=on;});}
// The marks follow the list: one for each undecided record, none for the rest. A mark that stays is kept (open fold, focus); one whose change moved is drawn again.
function auMarkSync(){
  if(typeof main==="undefined"||!main)return;
  const list=auMarkItems(),want=new Map();
  for(const m of list)want.set(m.it.id,m);
  const had=new Map();
  main.querySelectorAll(".au-mark").forEach(x=>{
    const id=x.getAttribute("data-au-mark"),m=want.get(id);
    const host=m?(m.rec.querySelector(":scope > .rbody")||m.rec):null;
    if(m&&x.parentNode===host&&x.getAttribute("data-k")===auMarkKey(m.it))return;
    const sw=x.querySelector(".au-ms"),a=document.activeElement;
    had.set(id,{open:!!sw&&sw.getAttribute("aria-expanded")==="true",focus:a&&x.contains(a)?a.getAttribute("data-au")||"":""});
    x.remove();
  });
  for(const m of list){
    const host=m.rec.querySelector(":scope > .rbody")||m.rec;
    if(host.querySelector(":scope > .au-mark"))continue;
    const h=had.get(m.it.id),box=auMark(m.it,h&&h.open);
    host.append(box);
    if(h&&h.focus){const b=box.querySelector('[data-au="'+h.focus+'"]');if(b)b.focus({preventScroll:true});}
  }
  // A decision was made: focus goes to Keep on the next undecided change (the octopus after the last), and the live region says what is left.
  const w=auMarkWant;
  if(w&&!w.ids.some(id=>want.has(id))){
    auMarkWant=null;
    auSay(w.verb+"."+(list.length?" "+list.length+" left.":""));
    const next=(w.pref||[]).find(id=>want.has(id));
    const k=next?main.querySelector('.au-mark[data-au-mark="'+CSS.escape(next)+'"] [data-au="keep"]'):null;
    if(k)k.focus();
    else if(!list.length){const mb=document.getElementById("more-btn");if(mb)mb.focus();}
  }
}
function auMark(it,open){
  const name=typeof it.title==="string"&&it.title?it.title:it.id;
  const word=it.state==="added"?"New":it.state==="renamed"?"Renamed":"Changed";
  const box=auEl("div",{class:"au-mark",role:"group","aria-label":word+": "+name,"data-au-mark":it.id,"data-k":auMarkKey(it)});
  // The state word is the fold's button: it says what happened and, when pressed, what changed.
  const sw=auEl("button",{type:"button",class:"au-ms","aria-expanded":"false",text:word});
  const fold=auEl("div",{class:"au-mfold",hidden:""});
  fold.append(auDiffNode(typeof it.diff==="string"?it.diff:""));
  if(!it.revertable&&typeof it.why==="string"&&it.why)fold.append(auEl("p",{class:"au-why",text:it.why}));
  const out=auEl("div",{class:"au-mout",role:"status","aria-live":"polite"});
  const keep=auEl("button",{type:"button",class:"au-mb au-mk","data-au":"keep",text:"Keep","aria-label":"Keep "+name});
  const acts=auEl("div",{class:"au-mrow"},keep);
  let undo=null;
  if(it.revertable){undo=auEl("button",{type:"button",class:"au-mb","data-au":"undo",text:"Undo","aria-label":"Undo "+name});acts.append(undo);}
  box.append(auEl("div",{class:"au-mhead"},sw,acts),fold,out);
  const show=(o)=>{sw.setAttribute("aria-expanded",o?"true":"false");fold.hidden=!o;};
  if(open)show(true);
  sw.addEventListener("click",()=>show(sw.getAttribute("aria-expanded")!=="true"));
  // Only a person's own click or key signs anything off: a script's dispatched event (isTrusted false) does nothing.
  keep.addEventListener("click",(e)=>{if(!e.isTrusted)return;auKeepOne(it,name,out,keep);});
  if(undo)undo.addEventListener("click",()=>auUndoOne(it,name,out,undo));
  return box;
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
  if(auMarkBusy)return;
  auMarkBusy=true;auMarkLock(true);out.textContent="";
  try{
    const pref=auMarkPref(it.id);
    const j=await auKeep([it.id]);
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
async function auUndoOne(it,name,out,btn){
  if(auMarkBusy)return;
  auMarkBusy=true;auMarkLock(true);out.textContent="";
  const ref=auVer&&auVer.ref;
  let preview=null,pref=[];
  try{
    if(!ref){out.textContent="The doc changed. Check it again.";return;}
    pref=auMarkPref(it.id);
    // The dry run gives the base of the file it read: the write is refused (409) when the file moved since, so nothing the preview did not see is written.
    const d=await auPost("revert",{version:ref.id,id:it.id},true);
    if(!d.ok||typeof d.base!=="string"){out.textContent=auMarkMsg(d,"Could not put it back.");auVerLoad();return;}
    // The server says the record is not as the agent left it (a hand edit): Undo would drop that too, so it previews first.
    if(it.handEdited){preview=d;return;}
    await auUndoWrite(it,ref,d.base,pref,out);
  }finally{auMarkBusy=false;auMarkLock(false);if(preview)auUndoPreview(it,ref,preview,out,btn,pref);else if(btn&&btn.isConnected&&!auMarkWant)btn.focus({preventScroll:true});}
}
async function auUndoWrite(it,ref,base,pref,out){
  const w=await auPost("revert",{version:ref.id,id:it.id},false,{base:base});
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
  apply.addEventListener("click",async()=>{
    if(auMarkBusy)return;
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
  // Resolves true when the change is written (and the page drawn again), false when it is not (the reason is shown in result).
  async function write(op,args,extra){
    if(busy)return false;busy=true;
    const j=await auPost(op,args,false);busy=false;
    if(j.ok){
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
function auInline(rec){
  const id=rec.dataset.recordId,start=AU_BODIES[id];
  const box=auEl("div",{class:"au-inline",role:"group","aria-label":"Edit "+id,"data-au-inline":id});
  const ta=auEl("textarea",{"data-au":"inline-text","aria-label":"Text of "+id,rows:String(Math.min(16,Math.max(3,start.split("\\n").length+1)))});
  ta.value=start;
  const more=auEl("button",{type:"button",class:"au-more","aria-label":"More for "+id,"aria-haspopup":"true","aria-expanded":"false",text:"\\u2026"});
  const menu=auEl("div",{class:"au-menu"});menu.hidden=true;
  const del=auEl("button",{type:"button",text:"Delete","aria-label":"Delete "+id});
  menu.append(del);
  const keep=auEl("input",{type:"checkbox","data-au":"keep"});
  const keepRow=auEl("label",{class:"au-keep"},keep,"Keep approved");keepRow.hidden=true;
  // Focus goes back to the record's row only when the person asked for the save with the keyboard (or pressed Apply); a save caused by clicking elsewhere never takes focus from where they went.
  let wantFocus=false,closed=false,saving=null;
  const px=auProposer({done:()=>({tick:id,focus:wantFocus?id:undefined,focusBody:wantFocus})});
  const dx=auProposer();
  px.apply.addEventListener("click",()=>{wantFocus=true;});
  const approved=rec.dataset.status==="approved",backed=(typeof GD==="object"?GD.recs:[]).some(r=>r.for===id);
  const risky=approved||backed||["problem","options","figure","impact"].includes(rec.dataset.type);
  const sum=rec.querySelector(":scope > summary");
  // Focus goes back to the record's body, not its summary row: focusing the summary draws the header row and moves the text under the pointer.
  const shut=(back)=>{closed=true;document.removeEventListener("click",outside,true);box.remove();rec.classList.remove("au-editing");if(back)auFocusBody(rec);};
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
  more.addEventListener("click",()=>{
    const on=menu.hidden;menu.hidden=!on;more.setAttribute("aria-expanded",String(on));
    if(on)del.focus();
  });
  del.addEventListener("click",async()=>{
    menuShut(false);
    del.disabled=true;
    const ok=await dx.write("delete",{id},{quick:"Deleted "+id+"."});
    if(!ok)del.disabled=false;
  });
  keep.addEventListener("change",()=>{propose(false);});
  px.actions.addEventListener("click",()=>{keepRow.hidden=!(approved&&px.ready());});
  ta.addEventListener("keydown",(e)=>{
    if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save("key");}
  });
  // Esc cancels: what was typed is dropped and the record is as the file has it. (Esc with the "..." open only shuts that.)
  box.addEventListener("keydown",(e)=>{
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
function auRename(sec){
  const h2=sec.querySelector(":scope > .sec-head > h2"),head=sec.querySelector(":scope > .sec-head");
  if(!h2||!head)return;
  const have=sec.querySelector(":scope > .au-ren");
  if(have){const i=have.querySelector("input");if(i)i.focus();return;}
  const id=sec.dataset.section,title=h2.textContent;
  const box=auEl("div",{class:"au-ren",role:"group","aria-label":"Rename section "+title});
  const inp=auEl("input",{type:"text",maxlength:"140","aria-label":"Section title","data-au":"sec-title"});inp.value=title;
  const save=auEl("button",{type:"button",class:"au-do au-go",text:"Save"}),cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const px=auProposer();
  const shut=()=>{box.remove();h2.focus();};
  const go=()=>{
    const t=inp.value.trim();
    if(!t){px.note("Give the section a title.");return;}
    if(t===title){px.note("Nothing changed.");return;}
    return px.write("rename-section",{id:id,to:id,title:t});
  };
  save.addEventListener("click",go);
  cancel.addEventListener("click",shut);
  inp.addEventListener("keydown",(e)=>{
    if(e.key==="Enter"){e.preventDefault();go();}
    else if(e.key==="Escape"){e.preventDefault();shut();}
  });
  box.append(inp,auEl("div",{class:"au-row"},save,cancel),px.result,px.actions);
  head.after(box);
  inp.focus();if(inp.select)inp.select();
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
  if(/^add-/.test(op)||op==="log-decision")return "Added "+id+". It needs your review.";
  if(op==="delete")return "Deleted "+id+".";
  if(op==="rename-section")return "Renamed the section.";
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
  let target=null;
  if(o.focus){
    target=recOf(o.focus);
    if(target&&target.closest("[hidden]")&&typeof flashRecord==="function"){flashRecord(o.focus,null);target=null;}
  }else if(o.focusSel){target=document.querySelector(o.focusSel);}
  else if(actRec&&act&&!act.isConnected){
    target=recOf(actRec.dataset.recordId)||recOf(lost[0])||recOf(lost[1]);
    if(target&&target.classList.contains("rec")&&target.dataset.recordId!==actRec.dataset.recordId)auSay("The record you were on changed, so focus moved to a neighbouring one.");
  }
  else if(act&&act!==document.body&&!act.isConnected){target=main;}
  if(target){
    if(target.classList&&target.classList.contains("rec")){
      // A record inside a closed fold cannot take focus: open the folds around it first.
      for(let d=target.parentElement?target.parentElement.closest("details.fold,details.rec"):null;d;d=d.parentElement?d.parentElement.closest("details.fold,details.rec"):null)d.open=true;
      const sm=target.querySelector(":scope > summary");
      // After an edit saved from the keyboard focus returns to the record's body: the summary would draw its header row and move the text.
      if(o.focusBody)auFocusBody(target);
      else if(sm)sm.focus({preventScroll:true});
      if((o.focusBody||sm)&&typeof target.scrollIntoView==="function")target.scrollIntoView({block:"nearest"});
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
  // "N not signed off" in the Menu follows the file.
  soSync(nd);
  // Records drawn again lose their mark: it is put back on the ones still waiting for a decision.
  auMarkSync();
  if(typeof agReviewSync==="function")agReviewSync();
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
    const f=dirty?q:auQuickLog(tr[0]);
    if(f)tr[0].append(f);
  }
}
// What sits at the top of the doc besides the records: the last change (undo).
function auMainExtras(){
  main.querySelectorAll(":scope > .au-undo").forEach(x=>x.remove());
  const nodes=[];
  let toast=null;
  if(auUndoText!==null){toast=auUndoBox(auUndoText,auQuick);if(auToastOff||auVerPanel||document.getElementById("ag-card"))toast.hidden=true;nodes.push(toast);}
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
function auWireSection(sec){
  if(AU_WIRED.has(sec))return;
  AU_WIRED.add(sec);
  const h2=sec.querySelector(":scope > .sec-head > h2");
  if(!h2)return;
  h2.setAttribute("tabindex","0");
  h2.addEventListener("click",()=>{if(auSelected())return;auRename(sec);});
  h2.addEventListener("keydown",(e)=>{if(e.key==="Enter"&&e.target===h2){e.preventDefault();auRename(sec);}});
}
// Sign off: "N not signed off" is one quiet row in the Menu (the server draws it: chrome-client.ts signoffHtml). It opens a list by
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
function soDraw(lines){
  const list=document.getElementById("so-list"),all=document.getElementById("so-all");
  if(!list||!all)return;
  const groups=new Map();
  for(const l of lines){const s=soSection(l.id);if(!groups.has(s))groups.set(s,[]);groups.get(s).push(l);}
  const kids=[];
  for(const [s,ls] of groups){
    kids.push(auEl("p",{class:"so-sec",text:s}));
    for(const l of ls)kids.push(auEl("button",{type:"button",class:"so-row","data-so":l.id},auEl("span",{class:"so-t",text:l.title||l.id})));
  }
  list.replaceChildren(...kids);
  all.disabled=!lines.length||soBusy;
  all.textContent=lines.length?"Sign off all "+lines.length:"Sign off all";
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
  soSay("Signing off "+sent.ids.length+(sent.ids.length===1?" record...":" records..."));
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
      const said="Signed off "+j.count+(j.count===1?" record.":" records.");
      // The toast's Undo puts back exactly what this press changed (one undo step: the file as it was before). It approves nothing.
      await auDone(j,{say:said,quick:j.undo===false?undefined:said});
      return;
    }
    const msg=j.status===0?"The server is not answering.":j.status===409?"The file changed. The list is drawn again.":(j.errors&&j.errors[0]?String(j.errors[0]):"Could not sign off.");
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
  for(const i of document.querySelectorAll(".au-ren input")){const h=i.closest(".doc-section")?.querySelector(":scope > .sec-head > h2");if(!h||i.value!==h.textContent)return true;}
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
