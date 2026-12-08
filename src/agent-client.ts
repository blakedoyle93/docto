// What the person's agent says while it works (`docto say`), shown on the author page in the one pill slot beside the
// Menu button, with a thread behind it and a short field to talk back. Runs inside authorScript. Everything the agent
// sent is text: textContent only, no links, no controls that act. A reply to a note goes on the note (PATCH reply); a
// reply to a walkthrough thread is a note of kind "reply" with a signed `to` (the thread id), filed through the same author
// POST /reviews as any other note, so `docto listen` reports it with no new trust path.

export const AGENT_CSS = `
.ag-pill{z-index:6}
body:has(#rec-pill:not([hidden])) .ag-pill,body:has(#rec-pill:not([hidden])) .ag-thread{display:none}
.query.ag-thread{position:fixed;z-index:7;margin:0;box-sizing:border-box;right:calc(max(var(--s4),env(safe-area-inset-right,0px)));bottom:calc(max(var(--s4),env(safe-area-inset-bottom,0px)) + var(--launch,56px) + var(--s3));width:min(360px,calc(100vw - 2 * var(--s4)));max-height:min(60vh,520px);overflow:auto;padding:12px;background:var(--paper);color:var(--ink);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow)}
.ag-thread[hidden]{display:none}
.ag-thread header{justify-content:space-between}
.ag-thread .ag-x{min-height:44px;min-width:44px;margin:-8px -8px -8px 0;padding:0 10px;border:0;background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.ag-thread .ag-x:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.ag-thread .thread{overflow-wrap:anywhere}
.ag-thread .qreply-t{display:block}
.ag-thread .ag-ask{border-top:1px solid color-mix(in srgb,var(--ink) 25%,transparent);padding-top:8px}
.ag-thread .reply-form{margin-top:10px}
.ag-thread .reply-form .go:disabled{opacity:.55}
.ag-thread .qerr{margin:0;color:var(--ink);font-weight:700}
@media print{.ag-pill,.ag-thread{display:none!important}}
`;

export function agentScript(): string {
  return `
// ---- Agent status and talk back.
const AG_WORD={heard:"heard you",transcribing:"transcribing",reading:"reading",editing:"editing",asking:"asks",done:"done"};
const AG_FADE=120000,AG_STALE=15000,AG_KEEP=40,AG_IDS=60;
const ag={lines:new Map(),to:"",view:"",at:0,stage:"",timer:0,sel:false,open:false,told:false,pres:false,probing:false,again:false,busy:false};
const agTrim=(v,n)=>typeof v==="string"?v.replace(/[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]/g," ").trim().slice(0,n):"";
// One line from the server: {at,to,stage,text}. Anything of another shape is dropped.
// seed: history from the server. The line is kept for its thread, but the pill, the fade and the current id are left alone.
function agTake(d,quiet,seed){
  if(!d||typeof d!=="object"||Array.isArray(d))return;
  const stage=typeof d.stage==="string"&&Object.prototype.hasOwnProperty.call(AG_WORD,d.stage)?d.stage:"";
  const to=agTrim(d.to,200),at=agTrim(d.at,40),text=agTrim(d.text,600);
  if(!stage||!to)return;
  // On load or after a reconnect an old line is history, not news.
  const t=Date.parse(at);
  // A question still waiting for its answer is not history, however old.
  if(quiet&&!seed&&stage!=="asking"&&!Number.isNaN(t)&&Date.now()-t>AG_FADE)return;
  let list=ag.lines.get(to);
  if(!list){
    if(ag.lines.size>=AG_IDS)ag.lines.delete(ag.lines.keys().next().value);
    list=[];ag.lines.set(to,list);
  }
  if(!list.some((x)=>x.at===at&&x.stage===stage&&x.text===text)){list.push({at:at,stage:stage,text:text});if(list.length>AG_KEEP)list.shift();}
  if(seed){if(ag.open)agLines();return;}
  ag.to=to;ag.stage=stage;
  // The fade runs from when the line was said, so a reconnect that brings the same line back does not start it again.
  ag.at=Number.isNaN(t)?Date.now():t;
  agPill();
  if(ag.open){agLines();if(to===ag.view)agFocusAsk();}
}
// The newest line of the viewed id is a question: the Reply field is where the person goes next. Not while they type in another field.
function agFocusAsk(){
  const list=ag.lines.get(ag.view);
  if(!ag.open||!list||!list.length||list[list.length-1].stage!=="asking")return;
  const f=document.getElementById("ag-reply");if(!f||f.disabled)return;
  const a=document.activeElement;
  if(a&&a!==f&&a!==document.body&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))return;
  f.focus();
}
function agPill(){
  let p=document.getElementById("agent-pill");
  if(!p){
    p=auEl("button",{id:"agent-pill",class:"rec-pill ag-pill",type:"button","aria-expanded":"false"});
    p.addEventListener("click",()=>{if(ag.open)agClose(true);else agOpen();});
    document.body.append(p);
  }
  p.textContent="";
  p.append(auEl("span",{class:"rec-t",text:ag.stage==="asking"?"Agent asks":"Agent: "+AG_WORD[ag.stage]}));
  p.hidden=false;
  clearTimeout(ag.timer);
  // Fades after two quiet minutes, unless the agent said it is done or is waiting on an answer. An open thread stays.
  if(ag.stage!=="done"&&ag.stage!=="asking")ag.timer=setTimeout(agFade,Math.max(0,AG_FADE-(Date.now()-(ag.at||Date.now()))));
}
function agFade(){
  if(ag.open){ag.timer=setTimeout(agFade,AG_FADE);return;}
  const p=document.getElementById("agent-pill");if(p)p.remove();
}
async function agFetch(){
  if(typeof fetch!=="function")return;
  try{
    const r=await fetch("/author/live?history=1",{headers:{[AU_HDR]:AU_TOKEN},cache:"no-store"});
    if(!r.ok)return;
    const j=await r.json();
    // Earlier lines first (stored only), then the newest through the quiet path as before.
    if(j&&Array.isArray(j.history))for(const h of j.history.slice(-100))agTake(h,true,true);
    if(j&&j.agent)agTake(j.agent,true);
  }catch(e){}
}
// The thread: this page's lines for one id, in time order, with the note's own replies when the id is a note, then the field.
function agItems(to){
  const out=[];
  for(const x of ag.lines.get(to)||[]){
    const w=AG_WORD[x.stage];
    // A question is shown as the question, with no stage word before it.
    if(x.stage==="asking")out.push({t:Date.parse(x.at)||0,by:"",iso:x.at,text:x.text,ask:true});
    else out.push({t:Date.parse(x.at)||0,by:"",iso:x.at,text:w.charAt(0).toUpperCase()+w.slice(1)+(x.text?": "+x.text:"")});
  }
  const note=asks.find((a)=>a.id===to);
  if(note)for(const r of note.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text});
  // Replies filed from this thread carry its id, so they are here after a reload too.
  for(const m of agReplies){
    if(m.to!==to)continue;
    out.push({t:Date.parse(m.created)||0,by:m.reader||"You",iso:m.created,text:m.text});
    for(const r of m.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text});
  }
  return out.sort((a,b)=>a.t-b.t);
}
// Every thread this page knows, newest last: [{id,first,last,items}]. Not drawn yet (slice 4 renders it).
function agThreads(){
  const out=[];
  for(const id of ag.lines.keys()){
    const items=agItems(id);
    if(!items.length)continue;
    out.push({id:id,first:items[0].t,last:items[items.length-1].t,items:items});
  }
  return out.sort((a,b)=>a.last-b.last);
}
function agLines(){
  const box=document.getElementById("ag-lines");if(!box)return;
  box.textContent="";
  for(const it of agItems(ag.view)){
    const m=metaLine(it.by,it.iso);
    // Lines from the agent sit under the AGENT header: no name on each.
    if(!it.by){const b=m.querySelector(".q-by");if(b)b.remove();}
    const p=el("p",it.ask?"qreply ag-ask":"qreply");p.append(m,el("span","qreply-t",it.text));box.append(p);
  }
}
function agOpen(){
  if(!ag.to)return;
  let th=document.getElementById("ag-thread");
  if(!th){
    th=el("aside","query ag-thread");th.id="ag-thread";th.tabIndex=-1;th.setAttribute("aria-label","Agent thread");
    const head=el("header");const x=el("button","ag-x","Close");x.type="button";x.addEventListener("click",()=>agClose(true));
    head.append(el("span","","Agent"),x);
    const lines=el("div","thread");lines.id="ag-lines";lines.setAttribute("role","log");lines.setAttribute("aria-live","polite");
    th.append(head,lines,agForm());
    th.addEventListener("keydown",(e)=>{if(e.key==="Escape"){e.stopPropagation();agClose(true);}});
    document.body.append(th);
  }
  th.hidden=false;ag.open=true;
  // A status line left from an earlier open is not news in this one.
  const old=document.getElementById("ag-note");if(old)old.remove();
  // The thread shown is the one that was open when it was opened: a newer line for another id does not swap it under the person.
  ag.view=ag.to;
  const p=document.getElementById("agent-pill");if(p){p.setAttribute("aria-expanded","true");p.setAttribute("aria-controls","ag-thread");}
  agLines();
  th.focus();
  agFocusAsk();
}
function agClose(back){
  const th=document.getElementById("ag-thread");if(th)th.hidden=true;
  ag.open=false;
  const p=document.getElementById("agent-pill");
  if(p){p.setAttribute("aria-expanded","false");if(back)p.focus();}
}
function agForm(){
  const f=el("form","reply-form");
  const lab=el("label","","Reply");const ta=el("input");ta.type="text";ta.maxLength=2000;ta.id="ag-reply";lab.htmlFor=ta.id;ta.autocomplete="off";
  const go=el("button","go","Send");go.type="submit";go.disabled=true;
  let nm=null,nl=null;
  if(!me()){nl=el("label","","Your name");nm=el("input");nm.type="text";nm.maxLength=64;nm.id="ag-name";nl.htmlFor=nm.id;}
  const ready=()=>{go.disabled=!ta.value.trim()||!(me()||(nm&&nm.value.trim()));};
  ta.addEventListener("input",ready);if(nm)nm.addEventListener("input",ready);
  f.addEventListener("submit",async(e)=>{
    e.preventDefault();
    // Set before any await: a second Send while the first is on its way files nothing.
    if(ag.busy)return;
    const t=ta.value.trim();if(!t)return;
    if(!me()){if(!nm||!nm.value.trim())return;setMe(nm.value);}
    ag.busy=true;go.disabled=true;ta.disabled=true;
    f.querySelector(".qerr")?.remove();
    const gone=document.getElementById("ag-note");if(gone)gone.remove();
    const to=ag.view;
    let form=f;
    try{
      const note=asks.find((a)=>a.id===to);
      if(note){
        // A thread on a note: the reply goes on the note, as any reply to it does.
        const data=await patch(to,{reply:t,by:me()});
        const i=asks.findIndex((x)=>x.id===to);if(i>=0)asks[i]=data;
        if(typeof applyAsks==="function")applyAsks();
      }else{
        const an=agAnchor(to);
        if(!an)throw new Error("there is nothing on the page to attach it to");
        const req=buildRequest({slot:"reply",recordId:an.recordId,recordHash:an.recordHash,quote:an.quote,prefix:an.prefix,suffix:an.suffix,text:t,reader:me()});
        // The thread id rides on the note and is signed, so the agent knows which thread this answers.
        if(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(to))req.to=to;
        const r=await fetch("/reviews",{method:"POST",headers:postHdr(),body:JSON.stringify(req)});
        const data=await r.json().catch(()=>({}));
        if(!r.ok)throw new Error(data.error||("Server said "+r.status));
        const a=cleanAsk(data);
        if(a)agReplies.push(a);
      }
      ta.value="";
      // A name given once is saved: the form is rebuilt without the field.
      if(nm){form=agForm();f.replaceWith(form);}
      auSay("Reply sent");
      agLines();
      agPresence().then((told)=>{if(told)agTell("Nobody is listening.");});
    }catch(err){
      f.append(el("p","qerr","Not sent: "+(err&&err.message?err.message:"try again")));
    }finally{
      ag.busy=false;
      if(form===f){ta.disabled=false;ready();ta.focus();}
      else{const t2=form.querySelector("#ag-reply");if(t2)t2.focus();}
    }
  });
  if(nm)f.append(nl,nm);
  f.append(lab,ta,go);
  return f;
}
// Where the reply is filed: the note's own place when the id is a note, else the first record on the page.
function agAnchor(to){
  const n=asks.find((a)=>a.id===to);
  if(n)return {recordId:n.anchor.recordId,recordHash:n.anchor.recordHash||"",quote:n.anchor.quote||"",prefix:n.anchor.prefix||"",suffix:n.anchor.suffix||""};
  const r=main.querySelector("[data-record-id]");
  return r?{recordId:r.getAttribute("data-record-id"),recordHash:r.getAttribute("data-hash")||"",quote:"",prefix:"",suffix:""}:null;
}
// Replies and notes changed on disk: fetch them again, one at a time. A reply being typed in a card is put back, and focus stays where it was.
async function agProbe(){
  if(typeof probe!=="function")return;
  if(ag.probing){ag.again=true;return;}
  ag.probing=true;
  try{
    do{
      ag.again=false;
      // A passage selected on the page would be lost by a redraw: wait until it is let go.
      const sel=window.getSelection?window.getSelection():null;
      if(sel&&!sel.isCollapsed&&sel.anchorNode&&main.contains(sel.anchorNode)){
        if(!ag.sel){ag.sel=true;document.addEventListener("selectionchange",function again(){const s=window.getSelection();if(s&&!s.isCollapsed&&s.anchorNode&&main.contains(s.anchorNode))return;document.removeEventListener("selectionchange",again);ag.sel=false;agProbe();});}
        break;
      }
      const was=document.activeElement,wasId=was&&was.id?was.id:"",keep=[];
      // Every open reply form is put back, with what was typed (text and name), and focus returns by id.
      main.querySelectorAll(".query .reply-form").forEach((f)=>{const ta=f.querySelector("textarea"),nm=f.querySelector("input[type=text]"),q=f.closest(".query");if(ta&&q)keep.push({id:q.id.slice(2),text:ta.value,name:nm?nm.value:"",focus:!!(was&&f.contains(was))?wasId:""});});
      await probe();
      for(const k of keep){
        const card=document.getElementById("q-"+k.id),btn=card?card.querySelector(".q-reply"):null;
        if(!btn)continue;
        openReply(k.id,btn,true);
        const ta=card.querySelector(".reply-form textarea"),nm=card.querySelector(".reply-form input[type=text]");
        if(nm&&k.name)nm.value=k.name;
        if(ta){ta.value=k.text;ta.dispatchEvent(new Event("input"));}
        if(k.focus){const w=document.getElementById(k.focus);if(w)w.focus({preventScroll:true});}
      }
      if(!keep.some((k)=>k.focus)&&wasId){const w=document.getElementById(wasId);if(w&&w!==document.activeElement)w.focus({preventScroll:true});}
      else if(!keep.some((k)=>k.focus)&&was&&was!==document.body&&document.contains(was))was.focus({preventScroll:true});
      if(ag.open)agLines();
    }while(ag.again);
  }finally{ag.probing=false;}
}
function agRedraw(){if(ag.open)agLines();}
// Nobody is listening: said once, only after the person filed a note or stopped a walkthrough while the listener is stale. Resolves true when it should be said now.
async function agPresence(){
  if(ag.pres)return false;
  ag.pres=true;
  try{
    const r=await fetch("/author/live",{headers:{[AU_HDR]:AU_TOKEN},cache:"no-store"});
    if(!r.ok)return false;
    const j=await r.json();
    const stale=!j||typeof j.listenAgeMs!=="number"||j.listenAgeMs>AG_STALE;
    if(!stale){ag.told=false;return false;}
    if(ag.told)return false;
    ag.told=true;return true;
  }catch(e){return false;}
  finally{ag.pres=false;}
}
// Said on the pill when nothing else owns it, and always to the live region. A recording in progress keeps its pill.
function agTell(t){
  // A live recording owns the pill, and an open thread must not be hidden by it: both get the live region only. The open thread shows the line in itself.
  if((typeof wk!=="undefined"&&wk.on)||ag.open){
    auSay(t);
    if(ag.open){const th=document.getElementById("ag-thread");if(th){let n=document.getElementById("ag-note");if(!n){n=el("p","qerr");n.id="ag-note";th.append(n);}n.textContent=t;}}
  }else wkSay(t,8000);
}
`;
}
