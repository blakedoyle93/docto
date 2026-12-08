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
/* Calm author record: the label row only. The one cue that a record can be edited is the text cursor and a faint wash under the words. */
html[data-author] .rec .rid,html[data-author] .rec .pulls{display:none}
html[data-author] .rec:not(.au-editing)>.rbody>:is(.body,.pq):hover{cursor:text;background:var(--hair-soft)}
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
.au-ren button.au-do,.au-inline button.au-del{min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.au-inline button.au-del{margin-left:auto;color:var(--red);border-color:var(--red)}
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
function auReload(note){
  if(wkActive()){wkLater(()=>auReload(note));return;}
  if(note){try{sessionStorage.setItem(AU_NOTE_KEY,note);}catch(e){}}
  if(typeof stashDraft==="function")stashDraft({author:auCollect()});
  location.reload();
}
const AU_NOTE_KEY="${STORAGE_PREFIX}-au-note";
// Puts back what auCollect took. Returns how many things came back.
function auRestore(d,gone){
  let n=0;
  if(!d||typeof d!=="object")return 0;
  (Array.isArray(d.inline)?d.inline:[]).forEach(one=>{
    const rec=one&&typeof one.id==="string"&&typeof one.text==="string"?[...main.querySelectorAll(".rec")].find(r=>r.dataset.recordId===one.id):null;
    if(!rec)return;
    auEditRec(rec);
    const tx=rec.querySelector(":scope > .rbody > .au-inline textarea");
    if(tx){tx.value=one.text;n++;}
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
  if(el&&el.closest&&el.closest(".au-changes"))return;
  auToastHide(true);
});
function auUndoSync(){
  const mu=document.getElementById("mi-undo");
  if(mu){mu.hidden=auUndoText===null;if(!mu.dataset.wired){mu.dataset.wired="1";mu.addEventListener("click",()=>auToastShow());}}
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
  auVer={ref:j.ref&&typeof j.ref.id==="string"?j.ref:null,items:j.items.filter(it=>it&&typeof it.id==="string")};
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
}
function auVerClose(back){
  if(!auVerPanel)return;
  auVerPanel.remove();auVerPanel=null;auVerRows=new Map();
  if(back){const b=document.getElementById("more-btn");if(b)b.focus();}
}
function auVerOpen(){
  if(auVerPanel){auVerPanel.focus();return;}
  if(!auVerItems().length)return;
  auVerPanel=auEl("div",{class:"au-panel au-changes",role:"dialog","aria-label":"Changes",tabindex:"-1"});
  auVerRows=new Map();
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
// Escape closes the panel only from inside it: an Escape meant for a popover elsewhere on the page leaves it alone.
document.addEventListener("keydown",(e)=>{
  if(e.key!=="Escape"||e.defaultPrevented||!auVerPanel)return;
  const el=e.target;
  if(!(el instanceof Node)||!auVerPanel.contains(el))return;
  if(el.matches&&el.matches("input,textarea,select,[contenteditable]"))return;
  e.preventDefault();auVerClose(true);
});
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
// What a click on a record's words edits: its text. A record with no text of its own (a drawing) is changed from the CLI or MCP.
function auInlineKey(rec){return Object.prototype.hasOwnProperty.call(AU_BODIES,rec.dataset.recordId)?"text":null;}
// Edit in place: the record's text in a box where the record stands. Save writes it (base-checked). A change with
// something to warn about is shown as a diff first: an approved record (it goes back to pending), a record that has
// evidence, a record whose body is structured. Delete is here too, and only here: it shows up while the record is open for editing.
function auInline(rec){
  const id=rec.dataset.recordId,start=AU_BODIES[id];
  const box=auEl("div",{class:"au-inline",role:"group","aria-label":"Edit "+id,"data-au-inline":id});
  const ta=auEl("textarea",{"data-au":"inline-text","aria-label":"Text of "+id,rows:String(Math.min(16,Math.max(3,start.split("\\n").length+1)))});
  ta.value=start;
  const save=auEl("button",{type:"button",class:"au-do au-go",text:"Save"}),cancel=auEl("button",{type:"button",class:"au-do",text:"Cancel"});
  const del=auEl("button",{type:"button",class:"au-del",text:"Delete","aria-label":"Delete "+id});
  const keep=auEl("input",{type:"checkbox","data-au":"keep"});
  // After a save the record is drawn again and focus lands on its Yes (its summary when it is no longer pending).
  const px=auProposer({done:()=>({focus:id,yes:true})});
  const dx=auProposer();
  const approved=rec.dataset.status==="approved",backed=(typeof GD==="object"?GD.recs:[]).some(r=>r.for===id);
  const risky=approved||backed||["problem","options","figure","impact"].includes(rec.dataset.type);
  const sum=rec.querySelector(":scope > summary");
  // Closed without saving: focus goes back to Fix it when the record asks one, else to its row.
  const shut=()=>{box.remove();rec.classList.remove("au-editing");const fx=rec.querySelector(':scope > .rbody > .rv-ask [data-rv="fix"]');if(fx)fx.focus();else if(sum)sum.focus();};
  // Changed text is never dropped on one key: Esc and Cancel ask here first. Esc on the question keeps editing.
  const keepOn=auEl("button",{type:"button",class:"au-do au-go",text:"Keep editing"}),drop=auEl("button",{type:"button",class:"au-do",text:"Discard"});
  const ask=auEl("div",{class:"au-discard",role:"alertdialog","aria-label":"Discard what you typed?"},auEl("p",{text:"Discard what you typed? It has not been saved."}),auEl("div",{class:"au-row"},keepOn,drop));
  ask.hidden=true;
  const back=()=>{ask.hidden=true;ta.focus();};
  keepOn.addEventListener("click",back);
  drop.addEventListener("click",shut);
  ask.addEventListener("keydown",(e)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();back();}});
  const close=()=>{if(ta.value===start){shut();return;}ask.hidden=false;keepOn.focus();};
  const args=()=>{const a={id,key:"text",value:ta.value||" ",raw:"1"};if(keep.checked)a["keep-status"]="1";return a;};
  save.addEventListener("click",()=>{
    if(ta.value===start){px.note("Nothing changed.");return;}
    return risky?px.propose("set",args()):px.write("set",args());
  });
  cancel.addEventListener("click",close);
  del.addEventListener("click",()=>dx.propose("delete",{id}));
  ta.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){e.preventDefault();close();}
    else if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();save.click();}
  });
  // A preview is of the text as it was then: typing on drops it, so Apply can only write what was shown.
  ta.addEventListener("input",()=>px.clear());
  box.auChanged=()=>px.clear();
  const why=[];
  if(approved)why.push("This record is approved. Saving a change puts it back to Needs your review, unless you tick Keep approved.");
  if(backed)why.push("Evidence supports this record: you see the change before it is written.");
  const row=auEl("div",{class:"au-row"},save,cancel,del);
  if(approved)row.append(auEl("label",{class:"au-keep"},keep,"Keep approved"));
  box.append(ta);
  if(why.length)box.append(auEl("p",{class:"au-why",text:why.join(" ")}));
  box.append(row,ask,px.result,px.actions,dx.result,dx.actions);
  box.auClose=close;
  return {box,ta};
}
// Opens the record's text for editing where it stands, or puts the cursor back in the editor that is already open.
function auEditRec(rec){
  if(!auInlineKey(rec))return false;
  const rb=rec.querySelector(":scope > .rbody");if(!rb)return false;
  const have=rb.querySelector(":scope > .au-inline[data-au-inline]");
  if(have){const t=have.querySelector("textarea");if(t)t.focus();return true;}
  if(!rec.hasAttribute("open"))rec.setAttribute("open","");
  const x=auInline(rec),foot=rb.querySelector(":scope > .rec-foot");
  rb.insertBefore(x.box,foot||null);rec.classList.add("au-editing");x.ta.focus();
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
// A write worked. Draw again only what changed, on the page that is already open; if that cannot be done, reload (with a word about why).
function auCanSwap(){return typeof DOMParser==="function"&&typeof fetch==="function";}
let auSeq=0;
async function auDone(j,o){
  o=o||{};
  const n=++auSeq;
  if(!auCanSwap()){auReload();return false;}
  let how=false;
  try{how=await auRefresh(j,o,n);}catch(e){how=false;}
  if(how===true||how==="dropped"){
    if(o.close)o.close();
    if(o.say)auSay(typeof o.say==="function"?o.say():o.say);
    auVerLoad();
    return true;
  }
  auReload(how==="conflict"?"The file also changed outside this page, so the page was loaded again to show it. What you typed is kept.":how==="shape"?"This change adds a part of the page that only a fresh load can draw, so the page was loaded again. Your change is saved.":"");
  return false;
}
// The parts of the page that carry their own wiring: swapped only when both pages have them.
const AU_WIRED_PARTS=["why-btn","why","contra-btn","contra","dstrip","trail"];
let auUndoText=null;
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
  if(!document.getElementById("review-btn")&&nd.getElementById("review-btn"))return "shape";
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
  auToastOff=false;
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
  rvSync();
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
    // After a save, focus lands on the record's Yes when it still asks one.
    else if(target&&o.yes){const yb=rvAsk(target)?rvAsk(target).querySelector('[data-rv="yes"]'):null;if(yb)target=yb;}
  }else if(o.focusSel){target=document.querySelector(o.focusSel);}
  else if(actRec&&act&&!act.isConnected){
    target=recOf(actRec.dataset.recordId)||recOf(lost[0])||recOf(lost[1]);
    // Focus was on a Yes or Fix it that the redraw replaced: the same button on the same record, never a neighbour's.
    const rk=act.getAttribute?act.getAttribute("data-rv"):null;
    if(rk&&target&&target.classList.contains("rec")){
      if(target.dataset.recordId===actRec.dataset.recordId){if(rvAsk(target)){const nb=rvAsk(target).querySelector('[data-rv="'+rk+'"]');if(nb)target=nb;}}
      else auSay("The record you were on changed, so focus moved to a neighbouring one.");
    }
  }
  else if(act&&act!==document.body&&!act.isConnected){target=main;}
  if(target){
    if(target.classList&&target.classList.contains("rec")){
      // A record inside a closed fold cannot take focus: open the folds around it first.
      for(let d=target.parentElement?target.parentElement.closest("details.fold,details.rec"):null;d;d=d.parentElement?d.parentElement.closest("details.fold,details.rec"):null)d.open=true;
      const sm=target.querySelector(":scope > summary");
      if(sm){sm.focus({preventScroll:true});if(typeof target.scrollIntoView==="function")target.scrollIntoView({block:"nearest"});}
    }else{
      if(target===main)main.setAttribute("tabindex","-1");
      target.focus({preventScroll:true});
      if(target.hasAttribute&&target.hasAttribute("data-rv")){rvFocusEl=target;rvFocusAt=Date.now();if(typeof target.scrollIntoView==="function")target.scrollIntoView({block:"nearest"});}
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
  // "N to review" follows the records still pending. With none left it reads "All reviewed" until the page is loaded again.
  const lr=document.getElementById("review-btn"),nr=nd.getElementById("review-btn");
  if(lr&&!nr){
    if(!lr.hasAttribute("data-done")){lr.setAttribute("data-done","1");lr.setAttribute("data-ids","");lr.setAttribute("aria-label","All reviewed");lr.textContent="All reviewed";}
  }
  else if(lr&&nr){lr.removeAttribute("data-done");for(const k of ["data-ids","aria-label"])lr.setAttribute(k,nr.getAttribute(k)||"");if(lr.innerHTML!==nr.innerHTML)lr.innerHTML=nr.innerHTML;}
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
  if(auUndoText!==null){toast=auUndoBox(auUndoText);if(auToastOff)toast.hidden=true;nodes.push(toast);}
  const first=[...main.children].find(c=>!c.matches("#au-bar,.au-flash"));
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
// The review flow: "N to review" in the bar, and on each pending record a question with Yes and Fix it (the server draws them:
// render.ts reviewAskHtml, so a record drawn again brings its ask with it). Yes is the only approval the page sends: status=approved
// on one named record id, from a trusted click or key (isTrusted), through the same queued write as every other change. Who and when
// come from the server, and template text is refused there. Nothing here approves in bulk, by default or from a script.
let rvCur=null;
const rvBusy=new Set(),rvFixed=new Set();
// The record under review shows its question: one rule by id in its own style element, so a record drawn again keeps it.
function rvMark(){
  let st=document.getElementById("rv-cur-css");
  if(!st){st=document.createElement("style");st.id="rv-cur-css";document.head.append(st);}
  st.textContent=rvCur?'.rec[data-record-id="'+CSS.escape(rvCur)+'"]>.rbody>.rv-ask{display:flex}':"";
}
function rvAsk(rec){return rec?rec.querySelector(":scope > .rbody > .rv-ask"):null;}
function rvAskOf(id){return rvAsk(findRec(id));}
// A pending record that takes focus becomes the one under review, so its question stays when a click moves focus away (Safari does not focus a clicked button).
// Focus that a pointer press brought (a click on a record's own button or text) does not: the question would open under the pointer and move the button it pressed. The keyboard, the review step and j/k still do.
let rvPointer=false,rvPointerT=0;
document.addEventListener("pointerdown",()=>{rvPointer=true;clearTimeout(rvPointerT);rvPointerT=setTimeout(()=>{rvPointer=false;},80);},true);
document.addEventListener("keydown",()=>{rvPointer=false;},true);
document.addEventListener("focusin",(e)=>{
  if(rvPointer)return;
  const r=e.target&&e.target.closest?e.target.closest(".rec"):null;
  if(!r||r.dataset.status!=="pending"||!rvAsk(r)||r.dataset.recordId===rvCur)return;
  rvCur=r.dataset.recordId;rvMark();
});
// The records waiting for a yes, in the order they stand on the page (one entry per record).
function rvPend(){
  const seen=new Set(),out=[];
  main.querySelectorAll('.rec[data-status="pending"]').forEach(r=>{const id=r.dataset.recordId;if(!id||seen.has(id)||!rvAsk(r))return;seen.add(id);out.push(r);});
  return out;
}
// Where a record stands on screen: a record inside a closed fold has no box, so its nearest rendered ancestor (the fold's row) is measured.
function rvTop(r){let e=r;while(e&&e!==document.body&&!e.getClientRects().length)e=e.parentElement;return e?e.getBoundingClientRect().top:0;}
// A record whose text is open for editing is not approved or fixed from the keyboard until that is closed.
function rvEditing(rec){return rec.classList.contains("au-editing")||!!rec.querySelector(":scope > .rbody > .au-inline");}
// The button the page itself just focused (after a save or a redraw): a held Enter on Save would otherwise click it again.
let rvFocusEl=null,rvFocusAt=0;
// Records whose text is not what Fix it should open a plain editor on: it is a drawing's source or a structured body.
const RV_NOEDIT=["problem","options","figure","impact"];
function rvIdx(list,id){return list.findIndex(r=>r.dataset.recordId===id);}
// The one to step to: after (or before) the current one, wrapping; with no current one, the first below the top bar.
function rvPick(dir){
  const list=rvPend();if(!list.length)return null;
  const at=rvCur?rvIdx(list,rvCur):-1;
  if(at>=0){
    const i=at+dir;
    if(i>=list.length)return {rec:list[0],wrapped:true};
    if(i<0)return {rec:list[list.length-1],wrapped:true};
    return {rec:list[i],wrapped:false};
  }
  const bar=document.querySelector(".bar"),barB=bar?bar.getBoundingClientRect().bottom:0;
  if(dir>0){const f=list.find(r=>rvTop(r)>barB+1);return f?{rec:f,wrapped:false}:{rec:list[0],wrapped:true};}
  for(let i=list.length-1;i>=0;i--)if(rvTop(list[i])<barB-1)return {rec:list[i],wrapped:false};
  return {rec:list[list.length-1],wrapped:true};
}
// Opens what holds it (folds, closed records, the sources group), scrolls it clear of the bar, flashes it, focuses its summary row. No history entry.
function rvGo(rec,wrapped,back){
  const id=rec.dataset.recordId;rvCur=id;rvMark();
  const r=(typeof revealRecord==="function"?revealRecord(id):null)||rec;
  for(let p=r.parentElement?r.parentElement.closest("details"):null;p;p=p.parentElement?p.parentElement.closest("details"):null)p.open=true;
  r.open=true;
  r.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  const sm=[...r.children].find(c=>c.tagName==="SUMMARY");if(sm){sm.classList.add("jf");sm.addEventListener("blur",()=>sm.classList.remove("jf"),{once:true});sm.focus({preventScroll:true});}
  r.classList.remove("flash");void r.offsetWidth;r.classList.add("flash");setTimeout(()=>r.classList.remove("flash"),1800);
  if(wrapped)auSay(back?"Back at the last one":"Back at the first one");
}
function rvStep(dir){
  const p=rvPick(dir);
  if(!p){auSay("Nothing to review");return;}
  rvGo(p.rec,p.wrapped,dir<0);
}
// The record that comes next once this one is approved (wrapping), or null when it is the only one.
function rvAfter(id){
  const list=rvPend(),i=rvIdx(list,id);
  return i<0||list.length<2?null:list[(i+1)%list.length].dataset.recordId;
}
function rvToReview(){
  const b=document.getElementById("review-btn");
  return b&&!b.hasAttribute("data-done")?(b.getAttribute("data-ids")||"").split(" ").filter(Boolean).length:0;
}
async function rvYes(rec){
  const id=rec.dataset.recordId;
  // Set before any await: a second press (double click, held key, two tabs of the same press) finds it and does nothing.
  if(!id||rvBusy.has(id)||rec.dataset.status!=="pending"||!rvAsk(rec)||rvEditing(rec))return;
  rvBusy.add(id);
  const ask=rvAsk(rec),yes=ask.querySelector('[data-rv="yes"]'),err=ask.querySelector(".rv-err");
  if(yes)yes.disabled=true;
  if(err){err.hidden=true;err.textContent="";}
  const t=rec.querySelector(":scope > summary .rtitle"),ttl=t&&t.textContent?t.textContent:id;
  const next=rvAfter(id);
  let j;
  try{j=await auPost("set",{id:id,key:"status",value:"approved"},false);}
  catch(e){j={ok:false,status:0,errors:[]};}
  try{
    if(j.ok){
      rvCur=next;rvMark();
      const o={say:()=>{const n=rvToReview();return "Approved "+ttl.replace(/[.!?\u2026]+$/,"")+". "+(n?n+" to review.":"All reviewed.");}};
      if(next)o.focus=next;else o.focusSel="#review-btn";
      await auDone(j,o);
      return;
    }
    // The record may have been drawn again while the write was out: its ask is looked up again.
    const a2=rvAskOf(id);
    if(!a2)return;
    const y2=a2.querySelector('[data-rv="yes"]'),e2=a2.querySelector(".rv-err");
    if(y2)y2.disabled=false;
    if(e2){
      const why=j.status===0?"The server is not answering.":(j.errors&&j.errors[0]?String(j.errors[0]):"Try again.");
      e2.textContent="Could not approve. "+why;e2.hidden=false;
      if(j.status===409)auStale(e2);
    }
  }finally{rvBusy.delete(id);}
}
// Fix it: a text record opens its editor; a drawing or structured record files a whole-record comment (the author's note for docto listen).
function rvFix(rec){
  const ask=rvAsk(rec);
  if(!ask||ask.querySelector('[data-rv="fixed"]')||rvEditing(rec))return;
  if(auInlineKey(rec)&&RV_NOEDIT.indexOf(rec.dataset.type)<0){auEditRec(rec);return;}
  const btn=ask.querySelector('[data-rv="fix"]');
  if(btn&&typeof openWholeComment==="function")openWholeComment(rec,btn);
}
// The whole-record comment from Fix it was saved: the ask says so, and Yes stays.
function rvFixAsked(id){
  rvFixed.add(id);
  rvSync();
  auSay("Fix asked.");
}
// After every draw: the asks that said "Fix asked" still do, and one for a record that is no longer pending is forgotten.
function rvSync(){
  main.querySelectorAll(".rv-ask").forEach(ask=>{
    const id=ask.getAttribute("data-rv-ask"),fix=ask.querySelector('[data-rv="fix"]');
    if(fix&&rvFixed.has(id))fix.replaceWith(auEl("p",{class:"rv-fixed","data-rv":"fixed",text:"Fix asked"}));
  });
  for(const id of [...rvFixed])if(!rvAskOf(id))rvFixed.delete(id);
}
let rvWired=false;
function rvWire(){
  if(rvWired)return;
  rvWired=true;
  // Only a person's own click or key counts: a script's dispatched or synthetic event (isTrusted false) approves nothing.
  document.addEventListener("click",(e)=>{
    if(!e.isTrusted)return;
    const t=e.target;if(!t||!t.closest)return;
    if(t.closest("#review-btn")){rvStep(1);return;}
    const b=t.closest("[data-rv]");
    if(!b||!main.contains(b))return;
    const rec=b.closest(".rec");if(!rec)return;
    // A button the page just focused (after a save or a redraw) ignores a click that is a held key repeating.
    if(b===rvFocusEl&&Date.now()-rvFocusAt<600)return;
    const k=b.getAttribute("data-rv");
    if(k==="yes")rvYes(rec);else if(k==="fix")rvFix(rec);
  });
  // j next, k previous, y Yes, f Fix it. No modifier, never on a held key, never in a field or an open editor.
  document.addEventListener("keydown",(e)=>{
    if(!e.isTrusted||e.repeat||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    const k=e.key;
    if(k!=="j"&&k!=="k"&&k!=="y"&&k!=="f")return;
    const t=e.target;
    if(auTyping(t)||(t&&t.closest&&t.closest(".au-inline,#ask-pop,.au-undo,.au-rename,.au-ren")))return;
    if(k==="j"||k==="k"){e.preventDefault();rvStep(k==="j"?1:-1);return;}
    const rec=t&&t.closest?t.closest(".rec"):null;
    if(!rec||!main.contains(rec)||!rvAsk(rec)||rvEditing(rec))return;
    e.preventDefault();
    if(k==="y")rvYes(rec);else rvFix(rec);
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
  rvWire();
  if(auUndoText===null){const undone=document.querySelector('meta[name="${META_UNDO}"]');if(undone)auUndoText=undone.content||"an edit";}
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
}
${imageScript()}${walkScript()}${agentScript()}${guideScript()}
`;
}
