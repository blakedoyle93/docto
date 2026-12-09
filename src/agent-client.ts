// What the person's agent says while it works (`docto say`), shown on the author page as ONE line in the pill slot beside the Menu
// button (S25a): saved, listening, looking, changing the doc, done, with Stop at its end while it works. There is no conversation sheet: the
// octopus opens the Menu (Record feedback, Write a note, N to review, History). Runs inside authorScript. Everything the agent sent is text:
// textContent only, no links, no controls that act. A note is filed through the author POST /reviews (a note of kind "reply" with a signed
// `to`, the thread id), so `docto listen` reports it with no new trust path.

export const AGENT_CSS = `
.ag-pill{z-index:6;white-space:normal}
body:has(#rec-pill:not([hidden])) .ag-pill{display:none}
.ag-pill .rec-t{padding:7px 0}
.ag-main{flex:1 1 auto;min-width:0;min-height:44px;margin:0 -12px;padding:0 12px;border:0;border-radius:var(--round);background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;overflow-wrap:anywhere}
.ag-main:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}
.ag-stop{margin-right:-8px}
@media print{.ag-pill{display:none!important}}
`;

export function agentScript(): string {
  return `
// ---- Agent progress (one line) and the Menu's note and history rows.
const AG_STAGES=["heard","transcribing","reading","editing","asking","done"];
// The runner's own words when it was stopped before a recording was settled (live.ts STOPPED_TEXT).
const AG_STOPPED="Stopped, picks up on next Start";
const AG_FADE=120000,AG_STALE=15000,AG_KEEP=40,AG_IDS=60,AG_LIVE=900000,AG_QUIET=60000,AG_SHOW=10000,AG_DONE=8000;
// mine: {t,walk}: something this page filed (a recording, a note) that the agent has not finished. seen: when the newest line arrived here.
const ag={lines:new Map(),to:"",stage:"",at:0,seen:0,timer:0,tick:0,poll:0,sel:false,told:false,pres:false,probing:false,again:false,busy:false,off:false,known:false,rt:{running:false,busy:null},act:false,alive:false,vseq:0,counts:new Map(),mine:null,startErr:"",lost:false,said:"",hist:"",histOpen:false,pick:null,doneAt:0,title:"",titleOn:false};
// A new conversation's id, the same shape the server makes (live.ts newThreadId): c-<YYYYMMDDHHmmss UTC>-<6 hex>.
function agNewId(){
  const a=new Uint8Array(3);crypto.getRandomValues(a);
  return "c-"+new Date().toISOString().slice(0,19).replace(/[-:T]/g,"")+"-"+[...a].map((b)=>b.toString(16).padStart(2,"0")).join("");
}
const agTrim=(v,n)=>typeof v==="string"?v.replace(/[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]/g," ").trim().slice(0,n):"";
const agFmt=(ms)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");};
// One line from the server: {at,to,stage,text}. Anything of another shape is dropped.
// seed: history from the server. The line is kept for its thread, but the pill and the current id are left alone.
function agTake(d,quiet,seed){
  if(!d||typeof d!=="object"||Array.isArray(d))return;
  const stage=typeof d.stage==="string"&&AG_STAGES.indexOf(d.stage)>=0?d.stage:"";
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
  if(seed){agRedraw();return;}
  ag.to=to;ag.stage=stage;ag.seen=Date.now();ag.lost=false;
  ag.at=Number.isNaN(t)?Date.now():t;
  if(stage==="done"){
    ag.doneAt=Date.now();
    // What this page filed is answered once the agent's done is newer than it.
    if(ag.mine&&ag.at>=ag.mine.t-2000)ag.mine=null;
  }
  agPill();
  agRedraw();
  if(stage==="done")agTitle();
}
// This page filed something for the agent (a saved recording, a note): the line says so until the agent's own lines take over.
function agMine(walk){
  ag.mine={t:Date.now(),walk:!!walk};ag.lost=false;ag.said="";
  agPill();
  agAlive();
}
function agWorking(){
  const p=document.getElementById("agent-pill");
  return !!(p&&!p.hidden&&p.getAttribute("data-work")==="1");
}
function agReviewN(){return typeof auVerItems==="function"?auVerItems().length:0;}
// What the pill says now: {kind,text,base,work,stop,click,act,fade} or null. base is the text without the clock (said once to the live region).
function agView(){
  const now=Date.now();
  if(ag.mine&&now-ag.mine.t>AG_LIVE)ag.mine=null;
  const m=ag.mine;
  if(m&&ag.startErr)return {kind:"fail",text:"Saved. Doctopus could not start: "+ag.startErr,base:"Saved. Doctopus could not start: "+ag.startErr,work:false,act:{label:"Try again",fn:agTryStart}};
  const list=ag.lines.get(ag.to)||[];
  // A line older than what this page just filed is about something else.
  const own=!!ag.stage&&ag.at>=(m?m.t-2000:0)&&now-ag.seen<AG_LIVE;
  const stage=own?ag.stage:"";
  const last=list.length?list[list.length-1]:{at:"",text:""};
  const walk=list.some((x)=>x.stage==="transcribing");
  const step=(n)=>walk?" \\u00b7 "+n+" of 3":"";
  let text="",work=true,fade=0,click=null,kind="work";
  if(ag.lost&&(m||(stage&&stage!=="done"&&stage!=="asking"))){
    return {kind:"fail",text:"Lost Doctopus. "+(m&&!m.walk?"Your note is saved.":"Your recording is saved."),base:"Lost Doctopus",work:false};
  }
  if(!stage){
    if(!m)return agReviewView();
    text=m.walk?"Saved. Waiting for Doctopus":"Note sent. Waiting for Doctopus";
  }else if(stage==="heard"){
    if(last.text===AG_STOPPED){kind="stopped";work=false;text=AG_STOPPED;}
    else text=walk||(m&&m.walk)?"Saved. Waiting for Doctopus":"Doctopus heard you";
  }else if(stage==="transcribing"){
    const d=last.text==="audio"?"getting the audio ready":last.text==="words"?"writing out the words":/^frames \\d+\\/\\d+$/.test(last.text)?"frames "+last.text.slice(7).replace("/"," of "):"";
    text="Listening to what you said"+(d?" ("+d+")":"")+step(1);
  }else if(stage==="reading"){
    text=walk?"Looking at what you pointed at"+step(2):"Reading"+(last.text?" "+last.text:"");
  }else if(stage==="editing"){
    // The distinct things named since this run began: "N so far".
    let from=0;
    for(let i=list.length-1;i>=0;i--)if(list[i].stage==="done"){from=i+1;break;}
    const seen=new Set();
    for(let i=from;i<list.length;i++)if(list[i].stage==="editing"&&list[i].text)seen.add(list[i].text);
    text="Changing the doc"+(seen.size?", "+seen.size+" so far":"")+step(3);
  }else if(stage==="asking"){
    kind="ask";work=false;text="Doctopus has a question: "+agTrim(last.text,160);
  }else{
    const n=agReviewN();
    work=false;kind="done";
    if(n>0){text="Done. "+n+" to review";click=agJump;}
    else{
      const left=AG_DONE-(now-ag.doneAt);
      if(left<=0)return null;
      text="Done";fade=left;
    }
    return {kind:kind,text:text,base:text,work:false,click:click,fade:fade};
  }
  const base=text;
  if(work){
    // The clock shows from ten seconds; there is no estimate. No new line for a minute: still working.
    let t0=m?m.t:0;
    if(!t0){let from=0;for(let i=list.length-1;i>=0;i--)if(list[i].stage==="done"){from=i+1;break;}t0=Date.parse((list[from]||last).at)||ag.at||now;}
    const el=now-t0;
    if(el>=AG_SHOW)text+=" \\u00b7 "+agFmt(el);
    if(now-ag.seen>=AG_QUIET)text+=" \\u00b7 still working";
  }
  const v={kind:kind,text:text,base:base,work:work,click:null};
  // Stop (the runner's existing stop) at the end of the line while it works.
  if(work&&ag.rt.running)v.stop=true;
  return v;
}
// Undecided changes, once the agent has done something on this page.
function agReviewView(){
  const n=agReviewN();
  if(!ag.doneAt||n===0)return null;
  const text=n+" to review";
  return {kind:"review",text:text,base:text,work:false,click:agJump};
}
function agPill(){
  const v=agView();
  let p=document.getElementById("agent-pill");
  if(!v){
    if(p)p.remove();
    clearInterval(ag.tick);ag.tick=0;clearInterval(ag.poll);ag.poll=0;clearTimeout(ag.timer);
    if(typeof wkBusy==="function")wkBusy();
    return;
  }
  if(!p){p=auEl("div",{id:"agent-pill",class:"rec-pill ag-pill"});document.body.append(p);}
  const sig=v.kind+"|"+(v.stop?"s":"")+(v.act?v.act.label:"")+(v.click?"c":"");
  if(p.getAttribute("data-sig")!==sig){
    // A new shape: drawn again, and focus stays on the same kind of button if it was on one.
    const a=document.activeElement,had=a&&p.contains(a)?a.className:"";
    p.textContent="";
    if(v.click){const b=auEl("button",{class:"ag-main",type:"button"});b.addEventListener("click",v.click);p.append(b);}
    else p.append(auEl("span",{class:"rec-t"}));
    if(v.stop){const s=auEl("button",{class:"rec-act ag-stop",type:"button",text:"Stop"});s.setAttribute("aria-label","Stop Doctopus");s.addEventListener("click",agStop);p.append(s);}
    if(v.act){const b=auEl("button",{class:"rec-act",type:"button",text:v.act.label});b.addEventListener("click",v.act.fn);p.append(b);}
    p.setAttribute("data-sig",sig);
    if(had){const w=p.querySelector("."+String(had).split(" ").join("."));if(w)w.focus({preventScroll:true});}
  }
  const t=p.querySelector(".ag-main,.rec-t");
  if(t&&t.textContent!==v.text)t.textContent=v.text;
  p.setAttribute("data-work",v.work||(ag.mine&&v.kind!=="stopped"&&v.kind!=="fail")?"1":"0");
  p.hidden=false;
  // Each step is said once.
  if(v.base!==ag.said){ag.said=v.base;auSay(v.base);}
  // The clock and the "still working" check tick while it works; the server is asked every five seconds whether anyone is still there.
  if(v.work){
    if(!ag.tick)ag.tick=setInterval(agPill,1000);
    if(!ag.poll)ag.poll=setInterval(()=>{if(!document.hidden)agAlive();},5000);
  }else{
    clearInterval(ag.tick);ag.tick=0;clearInterval(ag.poll);ag.poll=0;
  }
  clearTimeout(ag.timer);
  if(v.fade)ag.timer=setTimeout(agPill,v.fade+50);
  if(typeof wkBusy==="function")wkBusy();
}
// The tab says how many changes are waiting while it was in the background when the agent finished, until it is seen.
function agTitle(){
  if(!document.hidden||ag.titleOn)return;
  const n=agReviewN();if(n<1)return;
  ag.title=document.title;ag.titleOn=true;
  document.title="("+n+(n===1?" change) ":" changes) ")+ag.title;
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
// A thread: this page's lines for one id, in time order, with the note's own replies when the id is a note.
// Item flags: me (the author's message), say (a stage line: stage, raw), ask (a question from the agent).
function agItems(to){
  const out=[];
  for(const x of ag.lines.get(to)||[]){
    const t=Date.parse(x.at)||0;
    // A question is shown as the question, with no stage word before it.
    if(x.stage==="asking")out.push({t:t,by:"",iso:x.at,text:x.text,ask:true});
    // The agent's closing words are its summary: a plain message. A done with no words shows nothing.
    else if(x.stage==="done"&&x.text)out.push({t:t,by:"",iso:x.at,text:x.text});
    else out.push({t:t,by:"",iso:x.at,text:x.stage+(x.text?": "+x.text:""),say:true,stage:x.stage,raw:x.text});
  }
  const note=asks.find((a)=>a.id===to);
  if(note)for(const r of note.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text,me:!!me()&&r.by===me()});
  // Replies filed from this page carry the thread id, so they are here after a reload too.
  for(const m of agReplies){
    if(m.to!==to)continue;
    out.push({t:Date.parse(m.created)||0,by:m.reader||"You",iso:m.created,text:m.text,me:true});
    for(const r of m.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text});
  }
  return out.sort((a,b)=>a.t-b.t);
}
// Every thread this page knows, oldest first: [{id,first,last,items,rec}].
function agThreads(){
  const out=[];
  const ids=new Set(ag.lines.keys());
  for(const m of agReplies)if(typeof m.to==="string"&&m.to)ids.add(m.to);
  for(const id of ids){
    const items=agItems(id);
    if(!items.length)continue;
    out.push({id:id,first:items[0].t,last:items[items.length-1].t,items:items,rec:(ag.lines.get(id)||[]).some((x)=>x.stage==="transcribing")});
  }
  return out.sort((a,b)=>a.last-b.last);
}
function agDay(t){
  const d=new Date(t),n=new Date();
  const k=(x)=>x.getFullYear()*10000+x.getMonth()*100+x.getDate();
  if(k(d)===k(n))return "Today";
  const y=new Date(n.getFullYear(),n.getMonth(),n.getDate()-1);
  if(k(d)===k(y))return "Yesterday";
  return d.toLocaleDateString("en-GB",{day:"numeric",month:"short"});
}
// The Menu's rows that follow the page: "N to review" (while there are changes) and History (once there is something).
function agMenuSync(){
  const rv=document.getElementById("mi-review"),n=agReviewN();
  if(rv){rv.hidden=n===0;rv.textContent=n+" to review";}
  const hw=document.getElementById("mi-hist-w");
  if(hw)hw.hidden=agThreads().length===0;
}
// Called when the changes since the last saved version are reported again (author-client.ts auVerSync).
function agReviewSync(){
  agMenuSync();agPill();
  if(ag.stage==="done")agTitle();
}
function agRedraw(){
  agMenuSync();
  if(ag.histOpen)agHist();
}
// History: a plain list, newest first (day, "Recording" or the note's first words, "changed N records"). A row opens its words, read only, with Back.
function agHist(){
  const pop=document.getElementById("hist-pop");if(!pop)return;
  const had=document.activeElement&&pop.contains(document.activeElement)?(document.activeElement.getAttribute("data-id")||(document.activeElement.classList.contains("ag-back")?"\\u0000back":null)):null;
  pop.textContent="";
  const th=ag.hist?agThreads().find((x)=>x.id===ag.hist):null;
  if(ag.hist&&!th)ag.hist="";
  if(!ag.hist){
    const box=el("div","ag-hist");
    for(const t of agThreads().reverse().slice(0,30)){
      const first=t.items.find((it)=>it.me&&it.text)||t.items.find((it)=>!it.say&&it.text)||t.items[0];
      const b=el("button","ag-row");b.type="button";b.setAttribute("data-id",t.id);
      b.append(el("span","ag-rt",t.rec?"Recording":agTrim(first.text,60)||"Note"));
      const n=ag.counts.get(t.id)||0;
      b.append(el("span","ag-rm",agDay(t.last)+(n>0?" \\u00b7 changed "+n+(n===1?" record":" records"):"")));
      b.addEventListener("click",()=>{ag.hist=t.id;agHist();const bk=pop.querySelector(".ag-back");if(bk)bk.focus({preventScroll:true});chMore.place();});
      box.append(b);
    }
    pop.append(box);
  }else{
    const bk=el("button","ag-back","Back");bk.type="button";
    bk.addEventListener("click",()=>{const id=ag.hist;ag.hist="";agHist();const w=[...pop.querySelectorAll("button")].find((x)=>x.getAttribute("data-id")===id);if(w)w.focus({preventScroll:true});chMore.place();});
    pop.append(bk);
    const box=el("div","ag-hist");
    for(const it of th.items){
      if(it.say||!it.text)continue;
      box.append(el("p","ag-m"+(it.me?" ag-me":""),it.text));
    }
    if(!box.firstChild)box.append(el("p","ag-m ag-me","No words yet."));
    pop.append(box);
  }
  if(had!==null&&had!=="\\u0000back"){const w=[...pop.querySelectorAll("button")].find((x)=>x.getAttribute("data-id")===had);if(w)w.focus({preventScroll:true});}
}
// Distinct record ids in the checkpoints taken while a thread was going on: from its first line to ten minutes after its last, or the next thread's start.
async function agCounts(){
  if(typeof fetch!=="function"||!AU_TOKEN)return;
  const n=++ag.vseq;
  let vs;
  try{
    const r=await fetch("/author/versions",{method:"POST",headers:{"content-type":"application/json",[AU_HDR]:AU_TOKEN},body:"{}"});
    const j=await r.json();
    if(!r.ok||!j||!Array.isArray(j.versions))return;
    vs=j.versions;
  }catch(e){return;}
  if(n!==ag.vseq)return;
  const all=agThreads(),ver=[];
  for(const v of vs){
    if(!v||typeof v!=="object")continue;
    const t=Date.parse(v.at);if(Number.isNaN(t))continue;
    const ids=[];
    for(const k of ["added","changed","removed"])if(Array.isArray(v[k]))for(const x of v[k])if(typeof x==="string")ids.push(x);
    ver.push({t:t,ids:ids});
  }
  ag.counts.clear();
  for(const th of all){
    let end=th.last+600000;
    for(const o of all)if(o!==th&&o.first>th.first&&o.first<end)end=o.first;
    const set=new Set();
    for(const v of ver)if(v.t>=th.first&&v.t<=end)for(const x of v.ids)set.add(x);
    if(set.size)ag.counts.set(th.id,set.size);
  }
  if(ag.histOpen&&!ag.hist)agHist();
}
// Whether anything is listening, and the runner's state (for Stop): asked while the agent works. A server that does not answer while something is
// on its way is "Lost Doctopus" until it does.
async function agAlive(){
  if(ag.alive||typeof fetch!=="function")return;
  ag.alive=true;
  try{
    const r=await fetch("/author/live",{headers:{[AU_HDR]:AU_TOKEN},cache:"no-store"});
    if(!r.ok)throw new Error("live");
    const j=await r.json();
    ag.off=!j||typeof j.listenAgeMs!=="number"||j.listenAgeMs>AG_STALE;
    const rt=j&&j.runner&&typeof j.runner==="object"?j.runner:null;
    ag.rt={running:!!rt&&rt.running===true,busy:rt&&rt.busy?String(rt.busy):null};
    ag.known=true;ag.lost=false;
  }catch(e){ag.lost=true;}
  finally{ag.alive=false;}
  agPill();
}
// Agent off when a recording starts or a note is sent: the page starts it, with no button. A fresh listener (another agent already answering) counts as on.
async function agEnsure(){
  if(typeof fetch!=="function"||!AU_TOKEN)return;
  ag.startErr="";
  try{
    const r=await fetch("/author/live",{headers:{[AU_HDR]:AU_TOKEN},cache:"no-store"});
    if(!r.ok)return;
    const j=await r.json();
    const rt=j&&j.runner&&typeof j.runner==="object"?j.runner:null;
    if(rt&&rt.running===true){ag.rt={running:true,busy:rt.busy?String(rt.busy):null};return;}
    if(j&&typeof j.listenAgeMs==="number"&&j.listenAgeMs<=AG_STALE)return;
  }catch(e){return;}
  await agStart();
}
async function agStart(){
  if(ag.act)return;
  ag.act=true;
  let err="";
  try{
    const r=await fetch("/author/agent",{method:"POST",headers:{"content-type":"application/json",[AU_HDR]:AU_TOKEN},body:JSON.stringify({action:"start"})});
    let j=null;
    try{j=await r.json();}catch(e){}
    if(!r.ok||!j||j.ok!==true)err=j&&typeof j.error==="string"&&j.error?agTrim(j.error,200):"it did not answer.";
    else ag.rt={running:true,busy:j.runner&&j.runner.busy?String(j.runner.busy):null};
  }catch(e){err="it did not answer.";}
  ag.act=false;
  ag.startErr=err;
  agPill();
}
function agTryStart(){ag.startErr="";ag.said="";agPill();agStart();}
async function agStop(){
  if(ag.act||typeof fetch!=="function")return;
  ag.act=true;
  let bad=false;
  try{
    const r=await fetch("/author/agent",{method:"POST",headers:{"content-type":"application/json",[AU_HDR]:AU_TOKEN},body:JSON.stringify({action:"stop"})});
    let j=null;try{j=await r.json();}catch(e){}
    bad=!r.ok||!j||j.ok!==true;
    if(!bad)ag.rt={running:false,busy:null};
  }catch(e){bad=true;}
  ag.act=false;
  if(bad)wkSay("Could not stop Doctopus.",6000);
  agPill();
  agAlive();
}
// First undecided change, scrolled to and focused; the Changes list when it has no place on the page (a removed record).
function agJump(){
  const its=typeof auVerItems==="function"?auVerItems():[];
  for(const it of its){
    const e=main.querySelector('[data-record-id="'+String(it.id).replace(/["\\\\]/g,"")+'"]');
    if(!e)continue;
    if(!e.hasAttribute("tabindex"))e.setAttribute("tabindex","-1");
    e.focus({preventScroll:true});
    e.scrollIntoView({block:"center"});
    return;
  }
  if(typeof auVerOpen==="function")auVerOpen();
}
// What was selected in the doc when the Menu opened: it rides along on a note as the quote.
function agPickSnap(){
  if(typeof cur!=="undefined"&&cur&&cur.quote&&cur.scope!=="record")ag.pick={recordId:cur.recordId,recordHash:cur.recordHash||"",quote:cur.quote,prefix:cur.prefix||"",suffix:cur.suffix||""};
}
// The note goes to the thread the agent last asked in, else to a new one.
function agAskTo(){
  const list=ag.to?ag.lines.get(ag.to):null;
  if(list&&list.length&&list[list.length-1].stage==="asking")return ag.to;
  return agNewId();
}
// The Menu: Write a note and History open inline, as Share does. The octopus is not touched here (it opens the Menu, or stops a recording: walkthrough-client.ts).
function agWire(){
  const host=document.getElementById("more"),btn=document.getElementById("more-btn");
  if(!host||!btn||host.hasAttribute("data-ag")||typeof chMore==="undefined"||!chMore)return;
  host.setAttribute("data-ag","1");
  const nb=document.getElementById("mi-note"),np=document.getElementById("note-pop");
  const hb=document.getElementById("mi-hist"),hp=document.getElementById("hist-pop");
  if(nb&&np){
    np.append(agForm());
    nb.addEventListener("click",()=>{
      const on=np.hidden;np.hidden=!on;nb.setAttribute("aria-expanded",String(on));
      chMore.place();
      if(on){const ta=document.getElementById("ag-reply");if(ta)ta.focus({preventScroll:true});}
    });
  }
  if(hb&&hp){
    hb.addEventListener("click",()=>{
      const on=hp.hidden;hp.hidden=!on;hb.setAttribute("aria-expanded",String(on));ag.histOpen=on;
      if(on){ag.hist="";agHist();agCounts();}
      chMore.place();
    });
  }
  btn.addEventListener("pointerdown",agPickSnap,true);
  const oo=chMore.onOpen,oc=chMore.onClose;
  chMore.onOpen=()=>{if(oo)oo();agPickSnap();agMenuSync();};
  // A closed Menu is closed all the way: the note field keeps what was typed, the pieces fold.
  chMore.onClose=()=>{
    if(oc)oc();
    if(np){np.hidden=true;if(nb)nb.setAttribute("aria-expanded","false");}
    if(hp){hp.hidden=true;if(hb)hb.setAttribute("aria-expanded","false");ag.histOpen=false;ag.hist="";}
    ag.pick=null;
  };
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&ag.titleOn){document.title=ag.title;ag.titleOn=false;}
  });
  agMenuSync();
}
// The note field: one field (its label is its placeholder), Send. Enter sends, Shift+Enter breaks the line. No name is asked on the author page.
function agForm(){
  const f=el("form","mi-form");
  const ta=el("textarea");ta.id="ag-reply";ta.rows=2;ta.maxLength=2000;ta.placeholder="Write a note";ta.setAttribute("aria-label","Note");ta.setAttribute("autocomplete","off");
  const go=el("button","go","Send");go.type="submit";go.disabled=true;
  const say=el("p","hm-say");say.id="ag-note-say";say.setAttribute("role","status");say.setAttribute("aria-live","polite");
  const ready=()=>{go.disabled=ag.busy||!ta.value.trim();};
  const grow=()=>{ta.style.height="auto";ta.style.height=Math.min(ta.scrollHeight+2,140)+"px";if(typeof chMore!=="undefined"&&chMore&&chMore.open)chMore.place();};
  ta.addEventListener("input",()=>{ready();grow();if(go.textContent!=="Send"){go.textContent="Send";say.textContent="";say.classList.remove("mi-bad");}});
  ta.addEventListener("keydown",(e)=>{
    if(e.key!=="Enter"||e.shiftKey||e.isComposing)return;
    e.preventDefault();
    if(typeof f.requestSubmit==="function")f.requestSubmit();else f.dispatchEvent(new Event("submit",{cancelable:true}));
  });
  f.addEventListener("submit",(e)=>{
    e.preventDefault();
    // ag.busy is set before any await (in agSend): a second Send while one is on its way files nothing.
    if(ag.busy)return;
    const t=ta.value.trim();if(!t)return;
    agSend({to:agAskTo(),text:t,pick:ag.pick},ta,go,say,ready,grow);
  });
  f.append(ta,go,say);
  return f;
}
// Files one note: a reply to a note goes on the note; any other thread id is a note of kind "reply" with a signed "to", through the same POST /reviews.
// A failure keeps the text in the field (Not sent, Retry).
async function agSend(l,ta,go,say,ready,grow){
  if(ag.busy)return;
  // Set before any await.
  ag.busy=true;
  go.disabled=true;say.textContent="";say.classList.remove("mi-bad");
  const to=l.to,who=me()||"Author";
  let ok=false;
  try{
    const note=asks.find((a)=>a.id===to);
    if(note){
      const data=await patch(to,{reply:l.text,by:who});
      const i=asks.findIndex((x)=>x.id===to);if(i>=0)asks[i]=data;
      if(typeof applyAsks==="function")applyAsks();
    }else{
      const an=agAnchor(l.pick);
      if(!an)throw new Error("there is nothing on the page to attach it to");
      const req=buildRequest({slot:"reply",recordId:an.recordId,recordHash:an.recordHash,quote:an.quote,prefix:an.prefix,suffix:an.suffix,text:l.text,reader:who});
      // The thread id rides on the note and is signed, so the agent knows which thread this answers.
      if(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(to))req.to=to;
      const r=await fetch("/reviews",{method:"POST",headers:postHdr(),body:JSON.stringify(req)});
      const data=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(data.error||("Server said "+r.status));
      const a=cleanAsk(data);
      if(a&&!agReplies.some((x)=>x.id===a.id))agReplies.push(a);
    }
    ok=true;
  }catch(err){
    const why=err&&err.message?agTrim(err.message,160):"";
    say.textContent="Not sent"+(why?": "+why:".");say.classList.add("mi-bad");go.textContent="Retry";
    auSay("Not sent");
  }
  ag.busy=false;
  if(ok){
    ta.value="";go.textContent="Send";grow();ag.pick=null;
    auSay("Note sent");
    // The progress line takes over; the agent is started when it is off.
    agMine(false);
    agEnsure();
    agRedraw();
    if(typeof chMore!=="undefined"&&chMore&&chMore.open)chMore.close(true);
  }
  ready();
}
// Where the note is filed: the selected passage when there was one, else the first record on the page.
function agAnchor(pick){
  if(pick&&pick.recordId&&main.querySelector('[data-record-id="'+String(pick.recordId).replace(/["\\\\]/g,"")+'"]'))return {recordId:pick.recordId,recordHash:pick.recordHash||"",quote:pick.quote||"",prefix:pick.prefix||"",suffix:pick.suffix||""};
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
      agRedraw();
    }while(ag.again);
  }finally{ag.probing=false;}
}
// Nobody is listening: said once, only after the person filed a comment while the listener is stale. Resolves true when it should be said now.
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
  if(typeof wk!=="undefined"&&wk.on)auSay(t);
  else wkSay(t,8000);
}
`;
}
