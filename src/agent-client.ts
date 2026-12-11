// What the person's agent says while it works (`docto say`), shown on the author page as ONE line in the pill slot beside the Menu
// button (S25a): saved, listening, looking, changing the doc, done, with Stop at its end while it works. There is no conversation sheet: the
// octopus opens the Menu (Record feedback, Write a note, N to review, History). Runs inside authorScript. Everything the agent sent is text:
// textContent only, no links, no controls that act. A note is filed through the author POST /reviews (a note of kind "reply" with a signed
// `to`, the thread id), so `docto listen` reports it with no new trust path.
import { STORAGE_PREFIX } from "./brand.js";

export const AGENT_CSS = `
.ag-pill{z-index:6;white-space:normal}
body:has(#rec-pill:not([hidden])) .ag-pill{display:none}
.ag-pill .rec-t{padding:7px 0}
.ag-main{flex:1 1 auto;min-width:0;min-height:44px;margin:0 -12px;padding:0 12px;border:0;border-radius:var(--round);background:transparent;color:inherit;text-align:left;cursor:pointer;font:inherit;overflow-wrap:anywhere}
.ag-main:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ag-stop{margin-right:-8px}
/* The result card: above the octopus where the Menu opens (about 360px), a bottom sheet under 600px. Existing tokens only; the visual designer settles the rest. */
.ag-card{position:fixed;z-index:7;right:max(var(--s4),env(safe-area-inset-right,0px));bottom:calc(var(--toast-h,0px) + max(var(--s4),env(safe-area-inset-bottom,0px)) + var(--launch,56px) + var(--s3));width:min(360px,calc(100vw - 2*var(--s4)));max-height:min(60dvh,520px);overflow:auto;overscroll-behavior:contain;box-sizing:border-box;padding:var(--s3);display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s3);background:var(--paper);color:var(--ink);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow);font:400 var(--t2)/1.45 var(--sans)}
.ag-card p{margin:0}
.ag-lead,.ag-ask{font-weight:700;overflow-wrap:anywhere}
.ag-reply{white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.ag-reply.ag-open{display:block;overflow:visible}
/* A recording's plan (U5): the whole text, never clamped, two headed lists, then the question and Go ahead under it. The card is taller for it. */
.ag-card.ag-plan{max-height:min(80dvh,720px)}
.ag-card.ag-plan:focus{outline:none}
.ag-card.ag-plan:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-card p{overflow-wrap:anywhere}
.ag-h{color:var(--graphite);font:700 var(--t1)/1.3 var(--sans)}
.ag-list{margin:calc(-1*var(--s2)) 0 0;padding:0;list-style:none;display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2);overflow-wrap:anywhere}
.ag-list:empty{display:none}
.ag-jump{display:block;width:100%;min-height:44px;margin:0;padding:var(--s2) 0;border:0;border-radius:var(--round);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
.ag-jump:hover{color:var(--brand)}
.ag-jump:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-n{color:var(--graphite);font:700 var(--t1)/1.3 var(--sans)}
/* Pick 5: a reply line that starts with m:ss is a press target; its fold (his words, the frame at that time) opens under it. The time is underlined, open or shut: no colour carries it. */
.ag-lines{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2)}
.ag-ts{display:block;width:100%;min-height:44px;margin:0;padding:var(--s2) 0;border:0;border-radius:var(--round);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.ag-tsn{text-decoration:underline;text-underline-offset:3px;font-variant-numeric:tabular-nums}
.ag-ts:hover .ag-tsn,.ag-ts[aria-expanded="true"] .ag-tsn{text-decoration-thickness:2px}
.ag-ts:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-fold{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2);margin:0 0 var(--s2);padding-left:var(--s3);border-left:2px solid var(--graphite)}
.ag-fold[hidden]{display:none}
.ag-fw{white-space:pre-wrap}
.ag-fm{color:var(--graphite)}
.ag-frame{display:block;max-width:100%;height:auto;border:1px solid var(--graphite);border-radius:var(--r)}
.ag-card .ag-row{display:flex;flex-wrap:wrap;gap:var(--s2)}
.ag-cb{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.ag-cb:hover:not(:disabled){background:var(--ink);color:var(--paper)}
.ag-cb.ag-go{background:var(--ink);color:var(--paper)}
.ag-cb.ag-go:hover:not(:disabled){background:var(--brand);border-color:var(--brand)}
.ag-cb.ag-quiet{border-color:transparent;text-decoration:underline;text-underline-offset:3px;font-weight:400}
.ag-cb.ag-quiet:hover:not(:disabled){background:transparent;color:var(--ink);text-decoration-thickness:2px}
.ag-cb:disabled{opacity:.4;cursor:default}
.ag-cb:focus-visible,.ag-tool>summary:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-tool>summary{display:flex;align-items:center;min-height:44px;cursor:pointer;color:var(--graphite);font:600 var(--t1)/1.3 var(--sans)}
.ag-tool .ag-t{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 var(--s2)}
.ag-say{font:700 var(--t1)/1.3 var(--sans)}
.ag-say:empty{display:none}
@media (max-width:599px){.ag-card.ag-plan{max-height:80dvh}.ag-card{left:0;right:0;bottom:var(--toast-h,0px);width:auto;max-height:60dvh;border-width:1px 0 0;border-radius:var(--r) var(--r) 0 0;padding-bottom:calc(var(--s3) + env(safe-area-inset-bottom,0px))}}
@media (forced-colors:active){.ag-card{border-color:CanvasText}}
@media print{.ag-pill,.ag-card{display:none!important}}
`;

export function agentScript(): string {
  return `
// ---- Agent progress (one line) and the Menu's note and history rows.
const AG_STAGES=["heard","transcribing","reading","editing","asking","done"];
// The runner's own words when it was stopped before a recording was settled (live.ts STOPPED_TEXT).
const AG_STOPPED="Stopped, picks up on next Start";
const AG_FADE=120000,AG_STALE=15000,AG_KEEP=40,AG_IDS=60,AG_LIVE=900000,AG_QUIET=60000,AG_SHOW=10000,AG_DONE=8000;
// mine: {t,walk}: something this page filed (a recording, a note) that the agent has not finished. seen: when the newest line arrived here.
const ag={lines:new Map(),to:"",stage:"",at:0,seen:0,timer:0,tick:0,poll:0,sel:false,told:false,pres:false,probing:false,again:false,busy:false,off:false,known:false,rt:{running:false,busy:null},act:false,alive:false,vseq:0,counts:new Map(),mine:null,startErr:"",lost:false,said:"",hist:"",histOpen:false,pick:null,doneAt:0,title:"",titleOn:false,cardOn:false,cardId:"",cardMore:false,opened:new Set(),plan:null,planSeq:0,rv:{thread:""},cardT:0,cardMsg:"",replyTo:""};
// The last line of a recording's plan (runner.ts GO_AHEAD), compared in lower case: a reply that ends with it is waiting for Go ahead.
const AG_GO="go ahead with these?";
const AG_LEN_KEY="${STORAGE_PREFIX}-ag-len";
const agIsWalk=(id)=>/^wt-/.test(String(id||""));
// How long each recording made in this browser was (id -> ms), so an older plan can be named by its recording. The newest 30.
function agLens(){
  try{const o=JSON.parse(lsGet(AG_LEN_KEY)||"{}");return o&&typeof o==="object"&&!Array.isArray(o)?o:{};}catch(e){return {};}
}
function agLenSet(id,ms){
  if(!agIsWalk(id)||typeof ms!=="number"||!(ms>=0))return;
  const o=agLens(),keys=Object.keys(o).filter((k)=>k!==id).sort().slice(-29),out={};
  for(const k of keys)if(typeof o[k]==="number")out[k]=o[k];
  out[id]=Math.round(ms);
  try{localStorage.setItem(AG_LEN_KEY,JSON.stringify(out));}catch(e){}
}
function agFrom(id){
  const ms=agLens()[id];
  return typeof ms==="number"&&ms>=0?"From your "+agFmt(ms)+" recording":"From an earlier recording";
}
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
  // arr: when this page got the line (the quiet check and the clock use it).
  if(!list.some((x)=>x.at===at&&x.stage===stage&&x.text===text)){list.push({at:at,stage:stage,text:text,arr:Date.now(),failed:d.failed===true});if(list.length>AG_KEEP)list.shift();}
  if(seed){agRedraw();return;}
  ag.to=to;ag.stage=stage;ag.seen=Date.now();ag.lost=false;
  ag.at=Number.isNaN(t)?Date.now():t;
  if(stage==="done"){
    ag.doneAt=Date.now();
    // What this page filed is answered once the agent's done for that conversation is newer than it (any done, when it has no conversation id).
    if(ag.mine&&(ag.mine.id?ag.mine.id===to:ag.at>=ag.mine.t-2000))ag.mine=null;
  }
  agPill();
  agRedraw();
  if(stage==="done")agTitle();
  // The result opens once, as the agent's reply or its question arrives (not for a line replayed on load). Later lines of the same reply redraw it.
  if((stage==="done"||stage==="asking")&&!quiet)agCardOpen(to,true);
  else if(ag.cardOn&&ag.cardId===to)agCardLater();
}
// This page filed something for the agent (a saved recording, a note): the line says so until the agent's own lines take over.
// id: the conversation the agent's lines will name (the recording's id; a note's thread). thread: the conversation a recording continues (Record more).
function agMine(walk,id,thread,ms){
  ag.mine={t:Date.now(),walk:!!walk,id:typeof id==="string"?id:""};ag.lost=false;ag.said="";
  if(walk)agLenSet(id,ms);
  // The thread a review is asked in: the first recording's, which later ones name so the agent keeps what it did.
  ag.rv={thread:thread||id||""};
  agPill();
  agAlive();
}
function agWorking(){
  const p=document.getElementById("agent-pill");
  return !!(p&&!p.hidden&&p.getAttribute("data-work")==="1");
}
// Changes waiting for a decision: the ones with a place on the page when the report is against a review's base, else every change since the last saved version.
function agReviewN(){
  if(typeof auVerItems!=="function")return 0;
  // The queue also holds the records changed since they were approved (pick 2), with or without an agent's review.
  // With no queue, the changes since the last saved version count only when someone else made them: the author's own edits and
  // approvals (the report's who is "page") are never theirs to review (a fresh Approve all of 38 is not "38 to review").
  if(typeof auQueueOn==="function"&&auQueueOn())return auMarkItems().length;
  return auVer&&auVer.ref&&auVer.ref.who==="page"?0:auVerItems().length;
}
// What the pill says now: {kind,text,base,work,stop,click,act,fade} or null. base is the text without the clock (said once to the live region).
function agView(){
  const now=Date.now();
  if(ag.mine&&now-ag.mine.t>AG_LIVE)ag.mine=null;
  const m=ag.mine;
  if(m&&ag.startErr)return {kind:"fail",text:"Saved. Doctopus could not start: "+ag.startErr,base:"Saved. Doctopus could not start: "+ag.startErr,work:false,act:{label:"Try again",fn:agTryStart}};
  // What this page filed speaks only through the lines that name its own id: another item ahead of it in the queue does not move its line.
  let to=ag.to,cur=ag.stage,curAt=ag.at,curSeen=ag.seen;
  if(m&&m.id){
    to=m.id;
    const l0=ag.lines.get(to)||[],x=l0.length?l0[l0.length-1]:null;
    cur=x?x.stage:"";curAt=x?(Date.parse(x.at)||x.arr||now):0;curSeen=x?(x.arr||0):0;
  }
  const list=ag.lines.get(to)||[];
  // A line older than what this page just filed is about something else.
  const own=!!cur&&curAt>=(m?m.t-2000:0)&&now-curSeen<AG_LIVE;
  const stage=own?cur:"";
  const last=list.length?list[list.length-1]:{at:"",text:""};
  // The run on now, not the whole conversation: the turn after Go ahead is in the recording's conversation and is not a recording.
  const walk=agRun(to).some((x)=>x.stage==="transcribing");
  const step=(n)=>walk?" \\u00b7 "+n+" of 3":"";
  let text="",work=true,fade=0,click=null,kind="work";
  if(ag.lost&&(m||(stage&&stage!=="done"&&stage!=="asking"))){
    return {kind:"fail",text:"Lost Doctopus. "+(m&&!m.walk?"Your note is saved.":"Your recording is saved."),base:"Lost Doctopus",work:false};
  }
  if(!stage){
    // Nothing on its way: a plan (or a question) still waiting for the author keeps the pill, after a reload too.
    if(!m)return agWaitView(agWaitNewest())||agReviewView();
    text=m.walk?"Saved. Waiting for Doctopus":"Note sent. Waiting for Doctopus";
  }else if(stage==="heard"){
    if(last.text===AG_STOPPED){kind="stopped";work=false;text=AG_STOPPED;}
    else text=walk||(m&&m.walk)?"Saved. Waiting for Doctopus":"Doctopus heard you";
  }else if(stage==="transcribing"){
    // Step 1 is the voice, step 2 the frames (the runner reports "frames 4/12" as it takes them).
    const fr=/^frames \\d+\\/\\d+$/.test(last.text)?" (frames "+last.text.slice(7).replace("/"," of ")+")":"";
    text=fr?"Looking at what you pointed at"+fr+step(2):"Listening to what you said"+step(1);
  }else if(stage==="reading"||(stage==="editing"&&walk)){
    // A recording's own turn reads and writes back: it changes nothing, so nothing here says it is changing the doc.
    // A long recording is read in parts: the runner says "part 2 of 4" as the agent reaches each one.
    text=walk?(/^part \\d+ of \\d+$/.test(last.text)?"Reading "+last.text:"Writing up what I noticed"+step(3)):"Reading"+(last.text?" "+last.text:"");
  }else if(stage==="editing"){
    // Only after Go ahead (or on a plain note). The distinct things named since this run began: "N so far".
    let from=0;
    for(let i=list.length-1;i>=0;i--)if(list[i].stage==="done"){from=i+1;break;}
    const seen=new Set();
    for(let i=from;i<list.length;i++)if(list[i].stage==="editing"&&list[i].text)seen.add(list[i].text);
    text="Changing the doc"+(seen.size?", "+seen.size+" so far":"");
  }else if(stage==="asking"){
    kind="ask";work=false;text="Doctopus has a question: "+agTrim(last.text,160);click=agPillOpen;
  }else{
    // A recording's reply that is waiting for the author is not "Done": it asks to go ahead.
    const wv=agWaitView(agWait(to)?to:"");
    if(wv)return wv;
    const n=agReviewN();
    work=false;kind="done";
    if(n>0){text="Done. "+n+" to review";click=agPillOpen;}
    else{
      const left=AG_DONE-(now-ag.doneAt);
      if(left<=0)return agWaitView(agWaitNewest());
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
    if(now-(m&&m.id?(curSeen||m.t):ag.seen)>=AG_QUIET)text+=" \\u00b7 still working";
  }
  const v={kind:kind,text:text,base:base,work:work,click:click};
  // Stop (the runner's existing stop) at the end of the line while it works.
  if(work&&ag.rt.running)v.stop=true;
  return v;
}
// The agent's own words since its latest run on a conversation began: a recording's reply is its closing done lines, a note's is a reply on the note.
function agSaid(id){
  const run=agRun(id);
  const t0=run.length&&run[0].stage==="heard"?Date.parse(run[0].at)||0:0;
  return agItems(id).filter((it)=>!it.me&&!it.say&&!it.ask&&it.text&&it.t>=t0-2000);
}
// What a recording's conversation is waiting on from the author: {kind:"plan"|"ask",lines,t}, or null. A plan ends with the runner's own question
// (AG_GO); a question in place of a plan ends with a question mark. Answered once the author has sent a note there since. Read from text the page
// already shows: it decides only which buttons the card draws, and Go ahead files an ordinary note.
function agWait(id){
  if(!agIsWalk(id))return null;
  const said=agSaid(id);
  if(!said.length||said.some((it)=>it.failed===true))return null;
  const lines=[];
  for(const it of said)for(const l of String(it.text).split("\\n")){const s=l.trim();if(s)lines.push(s);}
  if(!lines.length)return null;
  const t=said[said.length-1].t;
  if(agReplies.some((r)=>r.to===id&&(Date.parse(r.created)||0)>=t))return null;
  const end=lines[lines.length-1];
  if(end.toLowerCase()===AG_GO)return {kind:"plan",lines:lines,t:t};
  if(end.slice(-1)==="?")return {kind:"ask",lines:lines,t:t};
  return null;
}
// Every conversation waiting on the author, oldest first: [{id,w}].
function agWaits(){
  const ids=new Set(ag.lines.keys()),out=[];
  for(const r of agReplies)if(typeof r.to==="string"&&r.to)ids.add(r.to);
  for(const id of ids){const w=agWait(id);if(w)out.push({id:id,w:w});}
  return out.sort((a,b)=>a.w.t-b.w.t);
}
function agWaitNewest(){const ws=agWaits();return ws.length?ws[ws.length-1].id:"";}
function agWaitOpen(){agCardOpen(agWaitNewest()||ag.cardId||ag.to||"",false);}
function agWaitView(id){
  const w=id?agWait(id):null;
  if(!w)return null;
  const text=w.kind==="plan"?"Doctopus wrote back. Go ahead?":"Doctopus has a question";
  return {kind:"wait",text:text,base:text,work:false,click:agWaitOpen};
}
// Undecided changes, once the agent has done something on this page.
function agReviewView(){
  const n=agReviewN();
  if(!ag.doneAt||n===0)return null;
  const text=n+" to review";
  return {kind:"review",text:text,base:text,work:false,click:agPillOpen};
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
    else if(x.stage==="done"&&x.text)out.push({t:t,by:"",iso:x.at,text:x.text,failed:x.failed===true});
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
  // While a plan or a question waits, a note with nothing selected is the answer to it (agAskTo): the field says so.
  const ta=document.getElementById("ag-reply");
  if(ta){const ph=agWaitNewest()?"Reply to Doctopus":"Write a note";if(ta.placeholder!==ph)ta.placeholder=ph;}
}
// Called when the changes since the last saved version are reported again (author-client.ts auVerSync).
function agReviewSync(){
  agMenuSync();agPill();
  if(ag.stage==="done")agTitle();
  if(ag.cardOn)agCardLater();
}
function agRedraw(){
  agMenuSync();
  // The notes and the history arrive after the page: a plan still waiting for Go ahead gets its pill back (a reload restores it).
  if(!agWorking())agPill();
  if(ag.histOpen)agHist();
  if(ag.cardOn)agCardLater();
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
  const its=typeof auVerItems==="function"?(typeof auQueueOn==="function"&&auQueueOn()?auMarkItems().map((m)=>m.it):auVerItems()):[];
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
// ---- The result card (S25b): where a review ends. It opens once when the agent's reply or question arrives and again from the pill. It is not a chat:
// no field, no names. Doctopus's words are text only. A recording's reply is a plan first (U5): the whole text, then Go ahead (an ordinary note in that
// conversation, from the person's own click) or Reply (the Menu's note field); the changes come only after that, as a "Done." reply whose rows go to
// their records. The card says how many changes wait; walking them in page order, Keep, Undo and Keep all are on the page's stepper (author-client). Keep all
// signs off exactly the records the server listed for a plan base (agPlanReady), from a person's own click; Record more continues this conversation; Try again asks for the same recording again.
const AG_THREAD=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
function agPillOpen(){agCardOpen(ag.cardId||ag.to||"",false);}
function agCardLater(){clearTimeout(ag.cardT);ag.cardT=setTimeout(agCardDraw,120);}
function agCardClose(back){
  if(!ag.cardOn)return;
  ag.cardOn=false;clearTimeout(ag.cardT);ag.cardMsg="";
  const c=document.getElementById("ag-card");if(c)c.remove();
  if(typeof auToastBack==="function")auToastBack();
  if(back){const b=document.getElementById("more-btn");if(b)b.focus();}
}
function agCardOpen(id,auto){
  if(auto){
    if(id&&ag.opened.has(id))return;
    // A recording owns the pill slot and an open Menu owns the card's place: the pill says what is waiting and the card waits for a click.
    if((typeof wk!=="undefined"&&(wk.on||wk.busy))||(typeof chMore!=="undefined"&&chMore&&chMore.open))return;
    if(id)ag.opened.add(id);
  }
  if(!ag.cardOn||ag.cardId!==id)ag.cardMore=false;
  ag.cardOn=true;ag.cardId=id||ag.cardId||"";ag.cardMsg="";
  agCardDraw();
  if(typeof auToastYield==="function")auToastYield();
  // Focus moves into the card, except while the person is typing somewhere else.
  const a=document.activeElement,typing=!!a&&!!a.matches&&a.matches("input,textarea,select,[contenteditable]");
  const c=document.getElementById("ag-card");
  if(c&&!(auto&&typing)){
    // Focus lands on the card, never on a button in it: a stray Enter must not start the changes (Go ahead) or a recording (Record more). A plan is read from its top.
    if(c.classList.contains("ag-plan")&&agWait(ag.cardId))c.scrollTop=0;
    c.setAttribute("tabindex","-1");c.focus({preventScroll:true});
  }
}
// ---- Pick 5: in a recording's reply, a line that starts with m:ss (or h:mm:ss) folds out, under it, what he said from then to the next such line
// (at most AG_SPAN seconds) and the saved frame nearest that time. The page asks its own server by recording id and whole seconds
// (GET /author/walkthrough/<id>/span and /frame); nothing the agent wrote names a file, and the words and the picture come from the saved files only.
const AG_STAMP=/^((?:[-*\\u2022]|[0-9]{1,3}[.)])[ \\t]+)?((?:[0-9]{1,2}:)?[0-9]{1,3}:[0-5][0-9])(?:[ \\t]*(?:to|-|\\u2013)[ \\t]*((?:[0-9]{1,2}:)?[0-9]{1,3}:[0-5][0-9]))?(?![0-9]|:[0-9])/;
const AG_SPAN=30,AG_FOLDS=24,AG_FRAME_MAX=4194304;
// key (recording|from|to) -> {open,busy,state:""|"load"|"ok"|"err"|"gone",d,img,imgErr}. Kept across redraws of the card.
const agFolds=new Map();
// Per line: {s,to,pre,time,rest} when it starts with a time (after a list marker), else null. to: the next later time in the reply, at most AG_SPAN on.
function agStamps(lines){
  const out=lines.map((l)=>{
    const m=AG_STAMP.exec(l);if(!m)return null;
    const sec=(t)=>{let n=0;for(const p of t.split(":"))n=n*60+Number(p);return n;};
    const s=sec(m[2]),e=m[3]?sec(m[3]):-1,pre=m[1]||"";
    // "0:34 to 0:37" names its own end (still at most AG_SPAN on); a bare time runs to the next later time.
    return s<=359999?{s:s,to:e>s?Math.min(e,s+AG_SPAN):s+AG_SPAN,end:e>s,pre:pre,time:m[0].slice(pre.length),rest:l.slice(m[0].length)}:null;
  });
  for(let i=0;i<out.length;i++){
    if(!out[i]||out[i].end)continue;
    for(let j=i+1;j<out.length;j++)if(out[j]&&out[j].s>out[i].s){out[i].to=Math.min(out[j].s,out[i].s+AG_SPAN);break;}
  }
  return out;
}
// The line as a button, and its fold under it. Enter and Space press it (a button); Esc on it folds an open one back and leaves the card open.
function agTs(host,id,st){
  const key=id+"|"+st.s+"|"+st.to,f=agFolds.get(key);
  const b=el("button","ag-ts");b.type="button";b.setAttribute("data-cb","ts-"+st.s+"-"+st.to);b.setAttribute("data-ts",key);
  if(st.pre)b.append(st.pre);
  b.append(el("span","ag-tsn",st.time),st.rest);
  b.setAttribute("aria-expanded",String(!!(f&&f.open)));
  const d=el("div","ag-fold");d.setAttribute("data-fold",key);d.setAttribute("role","group");d.setAttribute("aria-live","polite");
  d.setAttribute("aria-label",agFmt(st.s*1000)+" to "+agFmt(st.to*1000));
  b.addEventListener("click",()=>{agFoldToggle(id,st,key);});
  b.addEventListener("keydown",(e)=>{
    const g=agFolds.get(key);
    if(e.key!=="Escape"||!g||!g.open)return;
    e.preventDefault();agFoldToggle(id,st,key);
  });
  host.append(b,d);
  agFoldFill(d,f,st);
}
function agFoldToggle(id,st,key){
  let f=agFolds.get(key);
  if(!f){
    if(agFolds.size>=AG_FOLDS)for(const k of [...agFolds.keys()]){const o=agFolds.get(k);if(!o.open&&!o.busy)agFolds.delete(k);if(agFolds.size<AG_FOLDS)break;}
    f={open:false,busy:false,state:"",d:null,img:"",imgErr:false};agFolds.set(key,f);
  }
  f.open=!f.open;
  // busy is set before the first await in agFoldLoad: a second press while it loads only folds it back, it never asks twice.
  if(f.open&&!f.busy&&(f.state!=="ok"||f.imgErr))agFoldLoad(id,st,key,f);
  agFoldPaint(key,st);
}
function agFoldPaint(key,st){
  // Anywhere on the page: the agent card's reply, and the held and kept comments placed from a reader's recording.
  const c=document;
  const f=agFolds.get(key);
  for(const b of c.querySelectorAll("[data-ts]"))if(b.getAttribute("data-ts")===key)b.setAttribute("aria-expanded",String(!!(f&&f.open)));
  for(const d of c.querySelectorAll("[data-fold]"))if(d.getAttribute("data-fold")===key)agFoldFill(d,f,st);
}
// The fold's content, from what the server said. Whatever is missing is said in words: never an empty box.
function agFoldFill(d,f,st){
  d.textContent="";d.hidden=!(f&&f.open);
  if(d.hidden)return;
  const a=agFmt(st.s*1000),say=(t)=>{d.append(el("p","ag-fm",t));};
  if(f.state==="gone"){say("This recording is no longer saved.");return;}
  if(f.state==="err"){say("Could not load "+a+".");return;}
  if(f.state!=="ok"||!f.d){say("Loading "+a+"...");return;}
  const x=f.d;
  if(x.past){say(a+" is past the end of this recording"+(x.len>=0?", which is "+agFmt(x.len)+" long.":"."));return;}
  const b=agFmt(x.len>=0?Math.min(x.to*1000,Math.max(x.len,st.s*1000)):x.to*1000),range=a===b?a:a+" to "+b;
  if(x.words.length)d.append(el("p","ag-n",(st.who?st.who+" said, ":"You said, ")+range),el("p","ag-fw",x.words.join(" ")));
  else say("No words saved for "+range+".");
  if(f.img){
    const im=el("img","ag-frame");im.alt="The page at "+agFmt(x.frame*1000);im.decoding="async";im.src=f.img;
    d.append(im);
    if(x.frame!==st.s)say("Frame from "+agFmt(x.frame*1000));
  }else if(f.imgErr)say("Could not load the frame.");
  else if(x.video)say("No frame saved near "+a+".");
}
// The page's policy allows data: images only, so the frame is read with the author token and shown as a data: address. Only a JPEG is taken.
function agDataUrl(bl){
  return new Promise((res)=>{
    try{
      const fr=new FileReader();
      fr.onload=()=>{const u=String(fr.result||"");res(u.slice(0,23)==="data:image/jpeg;base64,"?u:"");};
      fr.onerror=()=>{res("");};
      fr.readAsDataURL(bl);
    }catch(e){res("");}
  });
}
async function agFoldLoad(id,st,key,f){
  f.busy=true;f.state="load";f.imgErr=false;
  let d=null,gone=false,img="",imgErr=false;
  const base="/author/walkthrough/"+encodeURIComponent(id)+"/",opt={headers:Object.assign({[AU_HDR]:AU_TOKEN},typeof DOC_HDR!=="undefined"?DOC_HDR:{}),cache:"no-store"};
  try{
    const r=await fetch(base+"span?from="+st.s+"&to="+st.to,opt);
    if(r.status===404)gone=true;
    else if(r.ok){
      const j=await r.json();
      if(j&&j.ok===true&&typeof j.to==="number"){
        const words=[];
        if(Array.isArray(j.words))for(const w of j.words.slice(0,40)){const t=w&&typeof w==="object"?agTrim(w.text,600):"";if(t)words.push(t);}
        d={video:j.hasVideo!==false,to:j.to,len:typeof j.durationMs==="number"&&j.durationMs>=0?j.durationMs:-1,past:j.past===true,words:words,frame:typeof j.frame==="number"&&j.frame>=0?Math.floor(j.frame):-1};
      }
    }
    if(d&&d.frame>=0){
      try{
        const r2=await fetch(base+"frame?at="+d.frame,opt);
        if(r2.ok){const bl=await r2.blob();if(bl.size>0&&bl.size<=AG_FRAME_MAX)img=await agDataUrl(bl);}
        else if(r2.status!==404)imgErr=true;
      }catch(e){imgErr=true;}
    }
  }catch(e){}
  f.busy=false;f.d=d;f.img=img;f.imgErr=imgErr&&!img;f.state=gone?"gone":d?"ok":"err";
  // Drawn into whichever card shows this line now (none, when the card closed or moved to another conversation: the answer is kept for the next press).
  agFoldPaint(key,st);
  const c=document.getElementById("ag-card");
  if(!c||!f.open)return;
  for(const x of c.querySelectorAll("[data-fold]")){
    if(x.getAttribute("data-fold")!==key)continue;
    // Brought into the card's view when it ends below it, never past the line that opened it.
    const r=x.getBoundingClientRect(),cr=c.getBoundingClientRect(),top=x.previousElementSibling?x.previousElementSibling.getBoundingClientRect().top:r.top;
    if(r.bottom>cr.bottom)c.scrollTop+=Math.min(r.bottom-cr.bottom,Math.max(0,top-cr.top));
    break;
  }
}
// A plan, drawn from its lines as text: the "Mainly:" line, then each heading with its list, then the question. The only controls are the lines that
// start with a time (agTs): they fold out the author's own words and the frame, and act on nothing.
function agPlanDraw(c,lines){
  const st=agStamps(lines);
  const head=(l)=>{
    const s=l.replace(/:$/,"").toLowerCase().split("\\u2019").join("'");
    return s==="what i noticed"||s==="what i'd change"||s==="what i would change"||s.slice(0,11)==="about docto";
  };
  let list=null;
  for(let i=0;i<lines.length;i++){
    const l=lines[i];
    if(i===lines.length-1&&(l.toLowerCase()===AG_GO||l.slice(-1)==="?")){c.append(el("p","ag-ask",l));break;}
    if(head(l)){
      const h=l.replace(/:$/,"");
      c.append(el("p","ag-h",h));
      list=el("ul","ag-list");list.setAttribute("aria-label",h);c.append(list);
      continue;
    }
    if(list){const li=el("li");if(st[i])agTs(li,ag.cardId,st[i]);else li.textContent=l;list.append(li);}
    else if(st[i]){const w=el("div","ag-lines");agTs(w,ag.cardId,st[i]);c.append(w);}
    else c.append(el("p",i===0&&l.slice(0,7).toLowerCase()==="mainly:"?"ag-lead":"",l));
  }
}
// The reply after Go ahead: "Done." then one row per number of the plan. A row that ends with a record's id in square brackets, when that record is on
// the page, is a button that goes to it (the id is looked up, never used as markup); any other row ("Could not: reason") is text.
function agDoneDraw(c,lines){
  c.append(el("p","ag-lead",lines[0]));
  const ul=el("ul","ag-list");ul.setAttribute("aria-label","What changed");
  for(let i=1;i<lines.length;i++){
    const l=lines[i],a=l.lastIndexOf("["),b=l.lastIndexOf("]");
    let id="",text=l;
    if(a>0&&b===l.length-1&&b>a+1){
      const cand=l.slice(a+1,b).trim();
      if(cand.length<=200&&typeof findRec==="function"&&findRec(cand)){id=cand;text=l.slice(0,a).trim()||cand;}
    }
    const li=el("li");
    if(id){
      const jb=el("button","ag-jump",text);jb.type="button";jb.setAttribute("data-cb","row-"+i);
      jb.addEventListener("click",()=>{agGo(id);});
      li.append(jb);
    }else li.textContent=text;
    ul.append(li);
  }
  c.append(ul);
}
// To one record, by a row of the Done reply. Under a bottom sheet the middle of the screen is covered: bring it into the part that shows.
function agGo(id){
  const rec=typeof findRec==="function"?findRec(id):null;
  if(!rec)return;
  if(typeof soGo==="function")soGo(id);else rec.scrollIntoView({block:"center"});
  if(innerWidth<600){const r=rec.getBoundingClientRect();scrollBy(0,Math.round(r.top-innerHeight*0.15));}
}
// Go ahead: an ordinary note ("Go ahead") filed by the author's own click into this recording's conversation. The runner reads it against that plan
// and only then changes the doc (pending records). Nothing is approved here.
async function agGoAhead(e){
  const id=ag.cardId,w=agWait(id);
  // ag.busy is set before any await: a second press (double click, held key) finds it and files nothing.
  if(ag.busy||!(e&&e.isTrusted)||!w||w.kind!=="plan")return;
  ag.busy=true;
  const go=document.querySelector('#ag-card [data-cb="go"]'),say=document.getElementById("ag-card-say");
  if(go)go.disabled=true;
  ag.cardMsg="";if(say)say.textContent="Sending...";
  let err="";
  try{await agPost(id,"Go ahead",null);}
  catch(x){err=x&&x.message?agTrim(x.message,160):"it did not answer";}
  ag.busy=false;
  if(err){
    // Nothing was sent: the plan and Go ahead stay as they were.
    ag.cardMsg="Not sent: "+err+". Try Go ahead again.";auSay("Not sent");
    if(ag.cardOn)agCardDraw();
    return;
  }
  auSay("Sent. Doctopus will change the doc now.");
  // Its Done reply opens the card again when it arrives.
  ag.opened.delete(id);
  agCardClose(true);
  agMine(false,id);
  agEnsure();
  agRedraw();
}
// Anything but a plain yes: the Menu's note field, addressed to this plan (typed or dictated there).
function agReplyOpen(){
  const id=ag.cardId;
  if(typeof chMore==="undefined"||!chMore)return;
  // After this click has finished: a press outside the Menu closes it.
  setTimeout(()=>{
    chMore.show(false);
    ag.replyTo=id;
    const nb=document.getElementById("mi-note"),np=document.getElementById("note-pop"),ta=document.getElementById("ag-reply");
    if(np){np.hidden=false;if(nb)nb.setAttribute("aria-expanded","true");}
    chMore.place();
    if(ta)ta.focus({preventScroll:true});
  },0);
}
// This conversation's lines since the agent's latest run on it began (a run starts with a heard line).
function agRun(id){
  const ls=ag.lines.get(id)||[];
  let from=0;
  for(let i=ls.length-1;i>=0;i--)if(ls[i].stage==="heard"&&ls[i].text!==AG_STOPPED){from=i;break;}
  return ls.slice(from);
}
// A dry run that failed is asked again, but not at once: 2 s after the first failure, then 4, 8, up to 30.
function agPlanWait(fails){return Math.min(30000,1000*Math.pow(2,Math.max(1,fails||1)));}
async function agPlanLoad(key,ids,page,fails){
  const n=++ag.planSeq;
  clearTimeout(ag.planT);
  const d=await auSignoffPost({ids:ids,dry:true,page:page});
  if(n!==ag.planSeq||!ag.plan||ag.plan.key!==key)return;
  // What the server lists as waiting is exactly what Keep all will sign off, for the file as the page showed it (page). titles: each record's name as
  // the server gave it, for the list Keep all opens.
  if(d.ok&&typeof d.base==="string"&&Array.isArray(d.lines)){
    const lines=d.lines.filter((l)=>l&&typeof l.id==="string"),titles={};
    for(const l of lines)if(typeof l.title==="string")titles[l.id]=l.title;
    ag.plan={key:key,page:page,ids:lines.map((l)=>l.id),titles:titles,base:d.base};
  }else{
    // The dry run failed (no answer, an error, a file that moved under it). When, and how many times in a row: agPlanReady asks again once the wait
    // is over, on the stepper's next draw, and one is asked for here so a still page does not wait for ever.
    const f=(fails||0)+1;
    ag.plan={key:key,page:page,ids:[],base:"",failAt:Date.now(),fails:f};
    ag.planT=setTimeout(()=>{if(typeof auStepSync==="function")auStepSync();},agPlanWait(f)+50);
  }
  agCardLater();
  if(typeof auStepSync==="function")auStepSync();
}
function agCardDraw(){
  clearTimeout(ag.cardT);
  let c=document.getElementById("ag-card");
  if(!ag.cardOn){if(c)c.remove();return;}
  const run=agRun(ag.cardId);
  const last=run.length?run[run.length-1]:null;
  // The agent's words since its latest run began: a recording's reply is its closing done lines; a note's is a reply on the note.
  const said=agSaid(ag.cardId);
  // A recording's reply that waits for the author (a plan, or one question): drawn whole, with Go ahead under it, and no review marks or Keep.
  const wait=agWait(ag.cardId),walkId=agIsWalk(ag.cardId);
  const done=[];
  for(const it of said)for(const l of String(it.text).split("\\n")){const s=l.trim();if(s)done.push(s);}
  // After Go ahead the reply is "Done." and one line per number of the plan: rows, each jumping to its record.
  const doneRows=!wait&&walkId&&done.length>0&&/^done\\.?$/i.test(done[0]);
  // The tool's part of any other reply ("About Docto, not this doc") is its own fold; the rest is the reply. A plan keeps it in place, under its heading.
  const at=wait||doneRows?-1:done.findIndex((t)=>t.slice(0,11).toLowerCase()==="about docto");
  const words=at<0?done:done.slice(0,at);
  let tool=at<0?[]:done.slice(at);
  if(tool.length){const k=tool[0].indexOf(":"),rest=k>=0&&k<60?tool[0].slice(k+1).trim():"";tool=(rest?[rest]:[]).concat(tool.slice(1));}
  // The runner flags its own error replies; the page does not guess from the words.
  const failed=said.some((it)=>it.failed===true);
  const ask=last&&last.stage==="asking"?last.text:"";
  const n=typeof auMarkItems==="function"?auMarkItems().length:0,removed=typeof auMarkRemoved==="function"?auMarkRemoved():0;
  const had=c&&document.activeElement&&c.contains(document.activeElement)?document.activeElement.getAttribute("data-cb")||"":"";
  if(!c){c=el("div","ag-card");c.id="ag-card";c.setAttribute("role","region");c.setAttribute("aria-label","Doctopus");document.body.append(c);}
  c.textContent="";
  c.classList.toggle("ag-plan",!!wait||doneRows);
  const btn=(label,cb,fn,cls)=>{const b=el("button","ag-cb"+(cls?" "+cls:""),label);b.type="button";b.setAttribute("data-cb",cb);b.addEventListener("click",fn);return b;};
  // A recording that could not be read changed nothing (its turn reads only): the recording itself is safe, and Try again is below.
  if(failed)c.append(el("p","ag-lead",walkId?"Could not read your recording. It is saved.":n>0?"Stopped before it finished. "+n+(n===1?" change was":" changes were")+" made.":"It did not finish. Nothing was changed."));
  const waits=wait?agWaits():[];
  // Not the newest plan waiting: named by its recording, so two plans are never taken for one.
  if(wait&&waits.length>1&&waits[waits.length-1].id!==ag.cardId)c.append(el("p","ag-n",agFrom(ag.cardId)));
  if(wait)agPlanDraw(c,wait.lines);
  else if(doneRows)agDoneDraw(c,done);
  else if(walkId&&agStamps(words).some(Boolean)){
    // A recording's reply with timed lines: one line each, the timed ones as press targets (pick 5).
    const st=agStamps(words),box=el("div","ag-lines");
    for(let i=0;i<words.length;i++){if(st[i])agTs(box,ag.cardId,st[i]);else box.append(el("p","",words[i]));}
    c.append(box);
  }else if(words.length){
    // A recording's reply is never clamped; a note's is four lines, then More.
    const t=words.join("\\n"),long=!walkId&&(t.length>200||words.length>4);
    c.append(el("p","ag-reply"+(long&&!ag.cardMore?"":" ag-open"),t));
    // What was in focus is gone once it is open, so focus goes to the card's first button.
    if(long&&!ag.cardMore)c.append(btn("More","more",()=>{ag.cardMore=true;agCardDraw();const f=document.querySelector("#ag-card button");if(f)f.focus({preventScroll:true});}));
  }
  if(ask)c.append(el("p","ag-ask","Doctopus asks: "+ask));
  if(wait){
    // Go ahead is the one solid button, under the whole text. Reply is a quiet text link beside it (Blake, 2026-12-09); it opens the note field for anything else ("all but 2", "not 2, it was X").
    const row=el("div","ag-row");
    if(wait.kind==="plan"){const go=btn("Go ahead","go",agGoAhead,"ag-go");go.disabled=!!ag.busy;row.append(go);}
    if(document.getElementById("ag-reply"))row.append(btn("Reply","reply",agReplyOpen,"ag-quiet"));
    if(row.firstChild)c.append(row);
  }else if(n>0){
    // How many wait. Stepping through them, Keep, Undo and Keep all are on the page's stepper (author-client, pick 1), not here.
    c.append(el("p","ag-n",n+(n===1?" change":" changes")));
  }
  if(removed>0)c.append(el("p","ag-n",removed+(removed===1?" record was removed.":" records were removed.")));
  const more=el("div","ag-row");
  if(document.getElementById("mi-record")&&!document.getElementById("mi-record").hidden&&typeof wkStart==="function")more.append(btn("Record more","more-rec",agRecordMore));
  if(failed&&/^wt-/.test(ag.cardId))more.append(btn("Try again","retry",agTryAgain));
  // Another recording's plan is waiting too: each keeps its own Go ahead, reached from here.
  for(const o of (wait?waits:agWaits()).filter((x)=>x.id!==ag.cardId&&x.w.kind==="plan").slice(-2)){
    const oid=o.id,ob=btn("Plan f"+agFrom(oid).slice(1),"plan-"+oid,()=>{agCardOpen(oid,false);});
    more.append(ob);
  }
  if(more.firstChild)c.append(more);
  if(tool.length){
    const d=el("details","ag-tool");
    d.open=!!ag.cardTool;
    d.addEventListener("toggle",()=>{ag.cardTool=d.open;});
    // Notes are the list items under the heading; text with no list is one note.
    const nn=tool.filter((l)=>/^([-*\\u2022]|[0-9]{1,3}[.)])\\s/.test(l)).length||1;
    d.append(el("summary","",nn+(nn===1?" note":" notes")+" about Doctopus itself"),el("p","ag-t",tool.join("\\n")));
    const cp=btn("Copy","copy",()=>{
      const say=document.getElementById("ag-card-say");
      try{navigator.clipboard.writeText(tool.join("\\n")).then(()=>{if(say)say.textContent="Copied.";},()=>{if(say)say.textContent="Could not copy.";});}
      catch(e){if(say)say.textContent="Could not copy.";}
    });
    d.append(cp);
    c.append(d);
  }
  const say=el("p","ag-say",ag.cardMsg);say.id="ag-card-say";say.setAttribute("role","status");say.setAttribute("aria-live","polite");
  c.append(say);
  if(had){const w=c.querySelector('[data-cb="'+had+'"]');if(w&&!w.disabled)w.focus({preventScroll:true});}
}
// The records Keep all will sign off, for the stepper's button: the ids the server listed for a plan base, or none while that list is not current.
// Keep all is bound to the list the server gave a plan base for. The plan is for these records in the file as the page has it now: it is made again
// (a dry run, nothing written) when either changes. The file is the one the changes were read from (auVerBase, the versions report's own base), and
// while the page is drawn from another (auVerCurrent false) there is no plan: Keep all waits until the page and the report agree.
function agPlanReady(){
  const ids=auKeepAllItems().map((m)=>m.it.id);
  if(!ids.length||!auVerCurrent())return [];
  const page=auVerBase(),key=ids.join(" ")+"|"+page,p=ag.plan;
  if(!p||p.key!==key){ag.plan={key:key,page:page,ids:[],base:""};agPlanLoad(key,ids,page,0);}
  // A failed dry run for this same list: asked again once its wait is over (failAt is cleared by the new plan, so it is asked once per wait).
  else if(!p.base&&p.failAt&&Date.now()-p.failAt>=agPlanWait(p.fails)){ag.plan={key:key,page:page,ids:[],base:""};agPlanLoad(key,ids,page,p.fails);}
  return ag.plan.key===key&&!!ag.plan.base?ag.plan.ids:[];
}
// The plan Keep all can sign now (its ids, their names, its base), or null while there is none.
function agPlanNow(){return agPlanReady().length&&ag.plan&&ag.plan.base?ag.plan:null;}
// shown: the plan whose records the stepper's Keep all list named on screen. Nothing else is signed: a plan made since is not the one that was shown.
async function agKeepAll(shown){
  const plan=ag.plan;
  // Set before any await: a second press (double click, held key) finds it and does nothing.
  if(auMarkBusy||!plan||!plan.base||!plan.ids.length||!shown||shown!==plan)return;
  auMarkBusy=true;auMarkLock(true);
  if(typeof auAllSent==="function")auAllSent();
  const say=(t)=>{const s=document.getElementById("ag-card-say");if(s)s.textContent=t;if(typeof auStepSay==="function")auStepSay(t);};
  say("Keeping "+plan.ids.length+(plan.ids.length===1?" change...":" changes..."));
  try{
    const j=await auKeep(plan.ids,plan.base,plan.page);
    if(j.ok){
      ag.plan=null;ag.cardMsg="";
      auMarkWant={ids:plan.ids,verb:"Kept",pref:[]};
      await auDone(j,{});
      say("");
      return;
    }
    ag.cardMsg=auMarkMsg(j,"Could not keep them.");
    say(ag.cardMsg);
    ag.plan=null;
    auVerLoad();
  }finally{auMarkBusy=false;auMarkLock(false);agCardLater();}
}
function agRecordMore(){
  const th=ag.rv.thread||ag.cardId||"";
  agCardClose(false);
  if(typeof wk==="undefined"||wk.on||wk.busy)return;
  wk.thread=AG_THREAD.test(th)?th:"";
  wkStart();
}
// The same recording again (it failed, or the runner had tried it): nothing is recorded again, and the transcript it got to is reused.
async function agTryAgain(){
  const id=ag.cardId;
  if(ag.retrying||!/^wt-/.test(id))return;
  // Set before any await.
  ag.retrying=true;
  let ok=false,err="";
  try{
    const r=await fetch("/author/agent",{method:"POST",headers:{"content-type":"application/json",[AU_HDR]:AU_TOKEN},body:JSON.stringify({action:"retry",id:id})});
    let j=null;try{j=await r.json();}catch(e){}
    ok=r.ok&&!!j&&j.ok===true;
    if(!ok)err=j&&typeof j.error==="string"&&j.error?agTrim(j.error,200):"it did not answer.";
  }catch(e){err="it did not answer.";}
  ag.retrying=false;
  if(ok){
    ag.opened.delete(id);
    agCardClose(false);
    agMine(true,id,ag.rv.thread);
    return;
  }
  ag.cardMsg="Could not try again: "+err;
  agCardLater();
}
// What was selected in the doc when the Menu opened: it rides along on a note as the quote.
function agPickSnap(){
  if(typeof cur!=="undefined"&&cur&&cur.quote&&cur.scope!=="record")ag.pick={recordId:cur.recordId,recordHash:cur.recordHash||"",quote:cur.quote,prefix:cur.prefix||"",suffix:cur.suffix||""};
}
// The note goes to the thread the agent last asked in, else to a new one.
function agAskTo(){
  // Reply on a plan's card: that plan. Else, with nothing selected on the page, the newest plan or question still waiting: the note is its answer.
  if(ag.replyTo&&agWait(ag.replyTo))return ag.replyTo;
  if(!ag.pick){const w=agWaitNewest();if(w)return w;}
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
  // "N to review" opens the result card (the Menu has closed by then: the card takes its place).
  const rv=document.getElementById("mi-review");
  if(rv)rv.addEventListener("click",()=>{setTimeout(()=>{if(agReviewN()>0||ag.cardId)agPillOpen();else agJump();},30);});
  // Esc closes the card from inside it or from the page; a press outside closes it too (the pill that reopens it is outside, and is left alone).
  document.addEventListener("keydown",(e)=>{
    if(e.key!=="Escape"||e.defaultPrevented||!ag.cardOn)return;
    const c=document.getElementById("ag-card"),t=e.target;
    if(!c||!(c.contains(t)||t===document.body))return;
    e.preventDefault();agCardClose(true);
  });
  document.addEventListener("pointerdown",(e)=>{
    if(!ag.cardOn)return;
    const c=document.getElementById("ag-card"),p=document.getElementById("agent-pill");
    if(c&&!c.contains(e.target)&&!(p&&p.contains(e.target)))agCardClose(false);
  });
  const oo=chMore.onOpen,oc=chMore.onClose;
  chMore.onOpen=()=>{if(oo)oo();agPickSnap();agMenuSync();agCardClose(false);};
  // A closed Menu is closed all the way: the note field keeps what was typed, the pieces fold.
  chMore.onClose=()=>{
    if(oc)oc();
    if(np){np.hidden=true;if(nb)nb.setAttribute("aria-expanded","false");}
    if(hp){hp.hidden=true;if(hb)hb.setAttribute("aria-expanded","false");ag.histOpen=false;ag.hist="";}
    ag.pick=null;ag.replyTo="";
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
// One note of kind "reply" into a conversation, through the same POST /reviews the author's notes use. Throws with the reason when it was not filed.
async function agPost(to,text,pick){
  const an=agAnchor(pick);
  if(!an)throw new Error("there is nothing on the page to attach it to");
  const req=buildRequest({slot:"reply",recordId:an.recordId,recordHash:an.recordHash,quote:an.quote,prefix:an.prefix,suffix:an.suffix,text:text,reader:me()||"Author"});
  // The thread id rides on the note and is signed, so the agent knows which thread this answers.
  if(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(to))req.to=to;
  const r=await fetch("/reviews",{method:"POST",headers:postHdr(),body:JSON.stringify(req)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||("Server said "+r.status));
  const a=cleanAsk(data);
  if(a&&!agReplies.some((x)=>x.id===a.id))agReplies.push(a);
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
    }else await agPost(to,l.text,l.pick);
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
    // The answer to it opens the card again when it arrives.
    ag.opened.delete(to);
    // The progress line takes over (it follows the lines naming this thread); the agent is started when it is off.
    agMine(false,to);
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
