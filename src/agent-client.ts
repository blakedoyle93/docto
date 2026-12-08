// What the person's agent says while it works (`docto say`), shown on the author page in the one pill slot beside the
// Menu button, with a thread behind it and a short field to talk back. Runs inside authorScript. Everything the agent
// sent is text: textContent only, no links, no controls that act. A reply to a note goes on the note (PATCH reply); a
// reply to a walkthrough thread is a note of kind "reply" with a signed `to` (the thread id), filed through the same author
// POST /reviews as any other note, so `docto listen` reports it with no new trust path.

export const AGENT_CSS = `
.ag-pill{z-index:6}
body:has(#rec-pill:not([hidden])) .ag-pill,body:has(#rec-pill:not([hidden])) .ag-thread{display:none}
/* The conversation sheet: above the octopus, not modal (the page behind stays scrollable and selectable). A bottom sheet on a phone. */
.query.ag-thread{position:fixed;z-index:7;margin:0;box-sizing:border-box;display:flex;flex-direction:column;right:calc(max(var(--s4),env(safe-area-inset-right,0px)));bottom:calc(max(var(--s4),env(safe-area-inset-bottom,0px)) + var(--launch,56px) + var(--s3));width:min(400px,calc(100vw - 2 * var(--s4)));max-width:none;max-height:min(70vh,calc(100vh - max(var(--s4),env(safe-area-inset-bottom,0px)) - var(--launch,56px) - var(--s3) - var(--s4)));overflow:hidden;padding:0;background:var(--paper);color:var(--ink);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow)}
.ag-thread[hidden]{display:none}
.ag-thread:focus{outline:none}
.ag-head{display:flex;flex-wrap:wrap;align-items:center;flex:none;padding:0 4px 0 12px;border-bottom:1px solid var(--hair)}
.ag-tw{flex:1 1 0;min-width:0;display:flex;align-items:center}
.ag-title{flex:0 1 auto;min-width:0;min-height:44px;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 8px 0 0;border:0;background:transparent;color:var(--ink);text-align:left;cursor:pointer;font:700 var(--t2)/1.3 var(--sans)}
.ag-back{flex:none;padding:0 12px 0 0;text-align:left}
.ag-title:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ag-dot{flex:none;width:6px;height:6px;margin:0 8px 0 0;border-radius:50%;background:var(--blue)}
.ag-tw>[hidden],.ag-dot[hidden],.ag-list[hidden],.ag-log[hidden],.ag-form[hidden]{display:none}
.ag-list{flex:1 1 auto;min-height:72px;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}
.ag-row{display:block;width:100%;box-sizing:border-box;min-height:44px;margin:0;padding:8px 12px;border:0;border-bottom:1px solid var(--hair);background:transparent;color:var(--ink);text-align:left;cursor:pointer;font:inherit}
.ag-row:hover{background:var(--brand-tint)}
.ag-row:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ag-rt{display:flex;align-items:center;gap:8px;font:600 var(--t2)/1.3 var(--sans)}
.ag-rt>span:first-child{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ag-rt .ag-dot{margin:0}
.ag-new .ag-rt{font-weight:700}
.ag-rm{display:block;color:var(--graphite);font:500 var(--t1)/1.3 var(--sans)}
.ag-b{min-height:44px;min-width:44px;margin:0;padding:0 10px;border:0;background:transparent;color:var(--ink);font:600 var(--t2)/1 var(--sans);cursor:pointer}
.ag-b:focus-visible,.ag-retry:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.ag-off{flex:1 0 100%;display:flex;align-items:center;gap:8px;margin:0;padding:0 0 0 0;color:var(--graphite);font:500 var(--t1)/1.3 var(--sans)}
.ag-off[hidden],.ag-off [hidden]{display:none}
.ag-off-t{flex:1 1 0;min-width:0;overflow-wrap:anywhere}
.ag-off-b{flex:none;margin-left:auto}
.ag-off-b:disabled{opacity:.55;cursor:default}
.ag-log{flex:1 1 auto;min-height:72px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px;padding:12px;overflow-wrap:anywhere}
.ag-m{margin:0;white-space:pre-wrap;font:400 var(--t2)/1.45 var(--sans)}
.ag-me{align-self:flex-end;max-width:88%;padding:6px 10px;background:var(--brand-tint);border-radius:var(--r)}
.ag-ask{border-top:1px solid color-mix(in srgb,var(--ink) 25%,transparent);padding-top:10px}
.ag-sub{align-self:flex-end;display:flex;align-items:center;gap:8px;margin:-6px 0 0;color:var(--graphite);font:500 var(--t1)/1.3 var(--sans)}
.ag-bad{color:var(--ink);font-weight:700}
.ag-retry{min-height:44px;margin:-8px -8px -8px 0;padding:0 10px;border:0;background:transparent;color:var(--ink);font:700 var(--t1)/1 var(--sans);text-decoration:underline;cursor:pointer}
.ag-live{margin:0;color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.ag-form{flex:none;display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;padding:10px 12px 12px;border-top:1px solid var(--hair)}
.ag-form input[type=text]{flex:1 0 100%;box-sizing:border-box;min-height:44px;padding:8px;font:400 var(--t2)/1.3 var(--sans);color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r)}
.ag-form textarea{flex:1 1 0;min-width:0;box-sizing:border-box;min-height:44px;max-height:140px;margin:0;padding:10px 8px;resize:none;font:400 var(--t2)/1.3 var(--sans);color:var(--ink);background:var(--paper);border:1px solid var(--ink);border-radius:var(--r)}
.ag-form textarea:focus-visible,.ag-form input:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-form .go{flex:none;min-height:44px;padding:0 14px;font:700 var(--t2)/1 var(--sans);background:var(--ink);color:var(--paper);border:0;border-radius:var(--r);cursor:pointer}
.ag-form .go:disabled{opacity:.55;cursor:default}
.ag-form .go:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.ag-thread .qerr{margin:0;padding:0 12px 10px;color:var(--ink);font-weight:700}
/* The Menu opened from the sheet's More: the launcher's stacking context rises over the sheet. On a phone the popover is its own sheet at the foot and the octopus steps out of sight while it is open. */
#more[data-ags]{z-index:8}
@media (max-width:600px){#more[data-ags] .launcher-btn{visibility:hidden}
#more[data-ags] .hm-more-pop{top:auto!important;bottom:8px!important;left:auto!important;right:8px;width:min(280px,calc(100vw - 16px));max-height:min(70vh,480px)!important}}
@media (max-width:600px){body:has(.ag-thread:not([hidden])) .au-undo{display:none}.query.ag-thread{left:0;right:0;bottom:0;width:auto;max-height:85vh;max-height:85dvh;border-width:1px 0 0;border-radius:0;padding-bottom:env(safe-area-inset-bottom,0px)}}
@media print{.ag-pill,.ag-thread{display:none!important}}
`;

export function agentScript(): string {
  return `
// ---- Agent status and talk back.
const AG_WORD={heard:"heard you",transcribing:"transcribing",reading:"reading",editing:"editing",asking:"asks",done:"done"};
const AG_FADE=120000,AG_STALE=15000,AG_KEEP=40,AG_IDS=60,AG_LIVE=900000;
// local: messages sent from this sheet that the server has not confirmed (or could not take). ready: the composer's Send state.
const ag={lines:new Map(),to:"",view:"",at:0,stage:"",timer:0,sel:false,open:false,told:false,pres:false,probing:false,again:false,busy:false,local:[],off:false,known:false,rt:{running:false,busy:null},act:false,err:"",errKind:"",force:false,ready:null,hooked:false,poll:0,alive:false,list:false,dots:new Set(),counts:new Map(),vseq:0};
// A new conversation's id, the same shape the server makes (live.ts newThreadId): c-<YYYYMMDDHHmmss UTC>-<6 hex>.
function agNewId(){
  const a=new Uint8Array(3);crypto.getRandomValues(a);
  return "c-"+new Date().toISOString().slice(0,19).replace(/[-:T]/g,"")+"-"+[...a].map((b)=>b.toString(16).padStart(2,"0")).join("");
}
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
  // A line for a conversation that is not the one shown: a dot on the title button and on its row.
  if(!quiet&&to!==ag.view){ag.dots.add(to);if(ag.dots.size>AG_IDS)ag.dots.delete(ag.dots.values().next().value);}
  // The fade runs from when the line was said, so a reconnect that brings the same line back does not start it again.
  ag.at=Number.isNaN(t)?Date.now():t;
  agPill();
  if(ag.open){agLines();if(ag.list)agList();else if(to===ag.view)agFocusAsk();}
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
    p.addEventListener("click",()=>{if(ag.open)agClose(true);else agOpen("pill");});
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
// Item flags: me (Blake's message), say (a stage line: stage, raw), ask (a question from the agent), local (a message the server has not confirmed).
function agItems(to){
  const out=[];
  for(const x of ag.lines.get(to)||[]){
    const w=AG_WORD[x.stage],t=Date.parse(x.at)||0;
    // A question is shown as the question, with no stage word before it.
    if(x.stage==="asking")out.push({t:t,by:"",iso:x.at,text:x.text,ask:true});
    // The agent's closing words are its summary: a plain message. A done with no words shows nothing.
    else if(x.stage==="done"&&x.text)out.push({t:t,by:"",iso:x.at,text:x.text});
    else out.push({t:t,by:"",iso:x.at,text:w.charAt(0).toUpperCase()+w.slice(1)+(x.text?": "+x.text:""),say:true,stage:x.stage,raw:x.text});
  }
  const note=asks.find((a)=>a.id===to);
  if(note)for(const r of note.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text,me:!!me()&&r.by===me()});
  // Replies filed from this thread carry its id, so they are here after a reload too.
  for(const m of agReplies){
    if(m.to!==to)continue;
    out.push({t:Date.parse(m.created)||0,by:m.reader||"You",iso:m.created,text:m.text,me:true});
    for(const r of m.replies)out.push({t:Date.parse(r.ts)||0,by:r.by,iso:r.ts,text:r.text});
  }
  // A message sent from the sheet shows at once. Once the server's own copy is in, the local one steps aside.
  for(const l of ag.local){
    if(l.to!==to)continue;
    if(l.state==="sending"&&agReplies.some((m)=>m.to===to&&m.text===l.text&&(Date.parse(m.created)||0)>=l.t-2000))continue;
    out.push({t:l.t,by:"",iso:l.iso,text:l.text,me:true,local:l});
  }
  return out.sort((a,b)=>a.t-b.t);
}
// Every thread this page knows, newest last: [{id,first,last,items}].
function agThreads(){
  const out=[];
  const ids=new Set(ag.lines.keys());
  for(const m of agReplies)if(typeof m.to==="string"&&m.to)ids.add(m.to);
  for(const l of ag.local)ids.add(l.to);
  for(const id of ids){
    const items=agItems(id);
    if(!items.length)continue;
    out.push({id:id,first:items[0].t,last:items[items.length-1].t,items:items});
  }
  return out.sort((a,b)=>a.last-b.last);
}
// The log: Blake's messages (right, on a tint), the agent's replies and questions (plain), "Waiting" under his newest while nothing newer is
// from the agent, and ONE live line at the foot. Older stage lines are not listed.
function agLines(){
  const box=document.getElementById("ag-lines");if(!box)return;
  const items=agItems(ag.view);
  const stick=ag.force||box.scrollHeight-box.scrollTop-box.clientHeight<48;ag.force=false;
  box.textContent="";
  let lastMe=-1,lastMsgT=0,stage=null;
  items.forEach((it,i)=>{if(it.say)stage=it;else{lastMsgT=it.t;if(it.me)lastMe=i;}});
  const waiting=lastMe>=0&&lastMe===items.length-1;
  items.forEach((it,i)=>{
    if(it.say||!it.text)return;
    box.append(el("p","ag-m"+(it.me?" ag-me":"")+(it.ask?" ag-ask":""),it.text));
    const l=it.local;
    if(l&&l.state==="failed"){
      const s=el("div","ag-sub ag-bad");s.append(el("span","","Not sent"));
      const rb=el("button","ag-retry","Retry");rb.type="button";rb.addEventListener("click",()=>agSend(l));
      s.append(rb);box.append(s);
    }else if(waiting&&i===lastMe&&!(l&&l.state==="sending"))box.append(el("p","ag-sub","Waiting"));
  });
  if(stage&&stage.stage!=="done"&&stage.t>lastMsgT&&Date.now()-stage.t<AG_LIVE){
    const w=AG_WORD[stage.stage];
    box.append(el("p","ag-live",w.charAt(0).toUpperCase()+w.slice(1)+(stage.raw?": "+stage.raw:"")));
  }
  if(stick)box.scrollTop=box.scrollHeight;
  // The title is Blake's first message here, cut to one line by the stylesheet.
  const ti=document.getElementById("ag-title");
  if(ti){const first=items.find((it)=>it.me&&it.text);ti.textContent=first?first.text:"New conversation";}
  // Being shown in the log is being seen.
  if(!ag.list)ag.dots.delete(ag.view);
  agDot();
  agStatus();
}
// The dot after the title button: news in a conversation other than the one shown.
function agDot(){
  const d=document.getElementById("ag-dot"),ti=document.getElementById("ag-title");if(!d||!ti)return;
  let on=false;
  for(const id of ag.dots)if(id!==ag.view){on=true;break;}
  d.hidden=!on;
  if(on)ti.setAttribute("aria-label",ti.textContent+", new messages elsewhere");else ti.removeAttribute("aria-label");
}
function agDay(t){
  const d=new Date(t),n=new Date();
  const k=(x)=>x.getFullYear()*10000+x.getMonth()*100+x.getDate();
  if(k(d)===k(n))return "Today";
  const y=new Date(n.getFullYear(),n.getMonth(),n.getDate()-1);
  if(k(d)===k(y))return "Yesterday";
  return d.toLocaleDateString("en-GB",{day:"numeric",month:"short"});
}
// The list: "New conversation", then past ones newest first. Counts of changed records come from the checkpoints, when the server gives them.
function agList(){
  const ul=document.getElementById("ag-list");if(!ul)return;
  const had=document.activeElement&&ul.contains(document.activeElement)?document.activeElement.getAttribute("data-id"):null;
  ul.textContent="";
  const row=(id,cls)=>{const li=el("li");const b=el("button","ag-row"+cls);b.type="button";b.setAttribute("data-id",id);li.append(b);ul.append(li);return b;};
  const nb=row(""," ag-new");const nt=el("span","ag-rt");nt.append(el("span","","New conversation"));nb.append(nt);
  nb.addEventListener("click",()=>agPick(agNewId()));
  const all=agThreads().reverse();
  for(const th of all){
    const first=th.items.find((it)=>it.me&&it.text)||th.items.find((it)=>!it.say&&it.text)||th.items[0];
    const b=row(th.id,"");
    if(th.id===ag.view)b.setAttribute("aria-current","true");
    const t=el("span","ag-rt");t.append(el("span","",first.text));
    if(ag.dots.has(th.id)&&th.id!==ag.view){const d=el("span","ag-dot");d.setAttribute("aria-hidden","true");t.append(d);b.setAttribute("aria-label",first.text+", new messages");}
    const n=ag.counts.get(th.id)||0;
    b.append(t,el("span","ag-rm",agDay(th.last)+(n>0?" · changed "+n+(n===1?" record":" records"):"")));
    b.addEventListener("click",()=>agPick(th.id));
  }
  if(had!==null){const w=[...ul.querySelectorAll("button")].find((x)=>x.getAttribute("data-id")===had);if(w)w.focus({preventScroll:true});}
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
  if(ag.open&&ag.list)agList();
}
// Log or list: the same sheet. The composer's draft is the same field either way (hidden, not rebuilt).
function agMode(){
  const th=document.getElementById("ag-thread");if(!th)return;
  const set=(id,h)=>{const e=document.getElementById(id);if(e)e.hidden=h;};
  set("ag-lines",ag.list);set("ag-list",!ag.list);
  const f=th.querySelector(".ag-form");if(f)f.hidden=ag.list;
  set("ag-back",!ag.list);set("ag-title",ag.list);
  const ti=document.getElementById("ag-title");if(ti)ti.setAttribute("aria-expanded",String(ag.list));
}
function agShowList(){
  ag.list=true;agMode();agList();agCounts();
  const b=document.querySelector("#ag-list .ag-row");if(b)b.focus({preventScroll:true});
}
function agBackToLog(focus){
  ag.list=false;agMode();ag.force=true;agLines();
  const t=document.getElementById(focus==="field"?"ag-reply":"ag-title");if(t&&!t.disabled)t.focus({preventScroll:true});
}
function agPick(id){
  ag.view=id;ag.dots.delete(id);
  agBackToLog("field");
}
// Whether anything is listening: the header says "Agent is off" only when the listener's beat is stale or absent.
async function agAlive(){
  if(ag.alive||typeof fetch!=="function")return;
  ag.alive=true;
  try{
    const r=await fetch("/author/live",{headers:{[AU_HDR]:AU_TOKEN},cache:"no-store"});
    if(!r.ok)return;
    const j=await r.json();
    ag.off=!j||typeof j.listenAgeMs!=="number"||j.listenAgeMs>AG_STALE;
    const rt=j&&j.runner&&typeof j.runner==="object"?j.runner:null;
    ag.rt={running:!!rt&&rt.running===true,busy:rt&&rt.busy?String(rt.busy):null};
    ag.known=true;
    agStatus();
  }catch(e){}
  finally{ag.alive=false;}
}
// The one status row in the sheet's head (#ag-off). Runner on: Waiting (or nothing while it works, the stage lines say what) and Stop.
// Runner off and nobody listening: "Agent is off" and Start. Runner off but a listener is fresh (Monitor): Waiting, no button.
function agStatus(){
  const row=document.getElementById("ag-off"),tx=document.getElementById("ag-off-t"),bt=document.getElementById("ag-off-b");
  if(!row||!tx||!bt)return;
  let kind="",text="";
  if(ag.rt.running){kind="stop";text=ag.rt.busy?"":"Waiting";}
  else if(ag.off){kind="start";text="Agent is off";}
  else if(ag.known)text="Waiting";
  if(ag.errKind!==kind)ag.err="";
  if(ag.err)text=ag.err;
  tx.textContent=text;
  bt.hidden=!kind;bt.disabled=ag.act;
  if(kind){bt.textContent=kind==="stop"?"Stop":"Start";bt.setAttribute("data-act",kind);}else bt.removeAttribute("data-act");
  row.hidden=!text&&!kind;
}
async function agRun(kind){
  if(ag.act||typeof fetch!=="function")return;
  ag.act=true;ag.err="";agStatus();
  const bad="Could not "+kind+" the agent.";
  try{
    const r=await fetch("/author/agent",{method:"POST",headers:{"content-type":"application/json",[AU_HDR]:AU_TOKEN},body:JSON.stringify({action:kind})});
    let j=null;
    try{j=await r.json();}catch(e){}
    if(!r.ok||!j||j.ok!==true){ag.err=j&&typeof j.error==="string"&&j.error?j.error.slice(0,200):bad;ag.errKind=kind;}
  }catch(e){ag.err=bad;ag.errKind=kind;}
  finally{ag.act=false;agStatus();}
  agAlive();
}
// The Menu popover keeps the octopus's aria-expanded for the sheet, and More's own for the menu.
function agHooks(){
  if(ag.hooked||typeof chMore==="undefined"||!chMore)return;
  ag.hooked=true;
  const fix=()=>{
    const b=document.getElementById("more-btn");if(b)b.setAttribute("aria-expanded",String(ag.open));
    const m=document.getElementById("ag-more");if(m)m.setAttribute("aria-expanded",String(chMore.open));
  };
  const oo=chMore.onOpen,oc=chMore.onClose;
  const host=document.getElementById("more");
  chMore.onOpen=()=>{if(oo)oo();if(host&&ag.open)host.setAttribute("data-ags","");fix();};
  chMore.onClose=()=>{if(oc)oc();if(host)host.removeAttribute("data-ags");fix();};
}
function agBtn(on){
  const h=document.getElementById("more"),b=document.getElementById("more-btn");
  if(h&&b&&h.hasAttribute("data-ag"))b.setAttribute("aria-expanded",String(on));
}
// The octopus opens the sheet (author page). Escape from the Menu goes back to the sheet's More. Reader pages never run this.
function agWire(){
  const host=document.getElementById("more"),btn=document.getElementById("more-btn");
  if(!host||!btn||host.hasAttribute("data-ag"))return;
  host.setAttribute("data-ag","1");
  const label=(btn.getAttribute("aria-label")||"").replace(/menu$/i,"").trim();
  btn.setAttribute("aria-label",(label?label+" ":"")+"conversation");
  btn.setAttribute("aria-controls","ag-thread");
  btn.setAttribute("aria-expanded","false");
  host.addEventListener("click",(e)=>{
    if(!btn.contains(e.target))return;
    e.stopPropagation();e.preventDefault();
    const menu=typeof chMore!=="undefined"&&chMore&&chMore.open;
    if(menu)chMore.close(false);
    if(ag.open&&!menu)agClose(true);else agOpen("octopus");
  },true);
  host.addEventListener("keydown",(e)=>{
    if(e.target===btn&&e.key==="ArrowDown"){e.preventDefault();e.stopPropagation();return;}
    if(e.key==="Escape"&&ag.open&&typeof chMore!=="undefined"&&chMore&&chMore.open){
      e.preventDefault();e.stopPropagation();chMore.close(false);
      const m=document.getElementById("ag-more");if(m)m.focus();
    }
  },true);
}
function agOpen(from){
  let th=document.getElementById("ag-thread");
  if(!th){
    th=el("aside","query ag-thread");th.id="ag-thread";th.tabIndex=-1;th.setAttribute("aria-label","Conversation");
    const head=el("div","ag-head");
    const tw=el("div","ag-tw");
    const title=el("button","ag-title","New conversation");title.type="button";title.id="ag-title";title.setAttribute("aria-expanded","false");title.setAttribute("aria-controls","ag-list");
    title.addEventListener("click",agShowList);
    const dot=el("span","ag-dot");dot.id="ag-dot";dot.hidden=true;dot.setAttribute("aria-hidden","true");
    const back=el("button","ag-b ag-back","Back");back.type="button";back.id="ag-back";back.hidden=true;
    back.addEventListener("click",()=>agBackToLog("title"));
    tw.append(back,title,dot);
    const more=el("button","ag-b","More");more.type="button";more.id="ag-more";more.setAttribute("aria-expanded","false");more.setAttribute("aria-controls","more-pop");
    more.addEventListener("click",(e)=>{
      e.stopPropagation();agHooks();
      if(typeof chMore==="undefined"||!chMore)return;
      if(chMore.open)chMore.close(false);else chMore.show(true);
    });
    const x=el("button","ag-b","Close");x.type="button";x.addEventListener("click",()=>agClose(true));
    const off=el("div","ag-off");off.id="ag-off";off.hidden=true;
    const offT=el("span","ag-off-t");offT.id="ag-off-t";
    const offB=el("button","ag-b ag-off-b");offB.type="button";offB.id="ag-off-b";offB.hidden=true;
    offB.addEventListener("click",()=>{const k=offB.getAttribute("data-act");if(k)agRun(k);});
    off.append(offT,offB);
    head.append(tw,more,x,off);
    const lines=el("div","ag-log");lines.id="ag-lines";lines.setAttribute("role","log");lines.setAttribute("aria-live","polite");
    const list=el("ul","ag-list");list.id="ag-list";list.hidden=true;
    th.append(head,lines,list,agForm());
    th.addEventListener("keydown",(e)=>{
      if(e.key!=="Escape")return;
      e.stopPropagation();
      if(typeof chMore!=="undefined"&&chMore&&chMore.open)chMore.close(false);
      // In the list, Esc goes back to the log; Esc again closes the sheet.
      if(ag.list){agBackToLog("title");return;}
      agClose(true);
    });
    document.body.append(th);
  }
  th.hidden=false;ag.open=true;ag.list=false;agMode();
  // A status line left from an earlier open is not news in this one.
  const old=document.getElementById("ag-note");if(old)old.remove();
  // Which conversation: the pill goes to the one the agent last spoke to. Otherwise the one already in view, unless it is still empty:
  // then the newest this page knows, else a fresh one. A newer line for another id never swaps it while the sheet is open.
  if(from==="pill"&&ag.to)ag.view=ag.to;
  else if(!ag.view||!agItems(ag.view).length){const all=agThreads();ag.view=all.length?all[all.length-1].id:agNewId();}
  const p=document.getElementById("agent-pill");if(p){p.setAttribute("aria-expanded","true");p.setAttribute("aria-controls","ag-thread");}
  agBtn(true);
  ag.force=true;agLines();
  agAlive();
  clearInterval(ag.poll);ag.poll=setInterval(()=>{if(!document.hidden)agAlive();},5000);
  const f=document.getElementById("ag-reply");if(f&&!f.disabled)f.focus({preventScroll:true});
  agFocusAsk();
}
function agClose(back){
  const th=document.getElementById("ag-thread");if(th)th.hidden=true;
  ag.open=false;ag.list=false;clearInterval(ag.poll);
  const p=document.getElementById("agent-pill");
  if(p)p.setAttribute("aria-expanded","false");
  agBtn(false);
  if(back){const b=document.getElementById("more-btn");if(b)b.focus();}
}
// The composer: one field (its label is its placeholder), Send. Enter sends, Shift+Enter breaks the line. The name field shows only while me() is empty.
function agForm(){
  const f=el("form","ag-form");
  const ta=el("textarea");ta.id="ag-reply";ta.rows=1;ta.maxLength=2000;ta.placeholder="Message";ta.setAttribute("aria-label","Message");ta.setAttribute("autocomplete","off");
  const go=el("button","go","Send");go.type="submit";go.disabled=true;
  let nm=null;
  if(!me()){nm=el("input");nm.type="text";nm.maxLength=64;nm.id="ag-name";nm.placeholder="Your name";nm.setAttribute("aria-label","Your name");}
  const ready=()=>{go.disabled=ag.busy||!ta.value.trim()||!(me()||(nm&&nm.value.trim()));};
  ag.ready=ready;
  const grow=()=>{ta.style.height="auto";ta.style.height=Math.min(ta.scrollHeight+2,140)+"px";};
  ta.addEventListener("input",()=>{ready();grow();});
  if(nm)nm.addEventListener("input",ready);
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
    if(!me()){if(!nm||!nm.value.trim()){if(nm)nm.focus();return;}setMe(nm.value);}
    if(nm){nm.remove();nm=null;}
    ta.value="";grow();
    const gone=document.getElementById("ag-note");if(gone)gone.remove();
    const l={to:ag.view,text:t,t:Date.now(),iso:new Date().toISOString(),state:"sending",err:""};
    ag.local.push(l);ag.force=true;
    agSend(l);
    ta.focus();
  });
  if(nm)f.append(nm);
  f.append(ta,go);
  return f;
}
// Files one message: a reply to a note goes on the note; any other thread id is a note of kind "reply" with a signed "to", through the same POST /reviews.
// A failure keeps the message (Not sent, Retry) and its text.
async function agSend(l){
  if(ag.busy)return;
  // Set before any await.
  ag.busy=true;l.state="sending";l.err="";
  if(ag.ready)ag.ready();
  agLines();agRefocus();
  const to=l.to;
  try{
    const note=asks.find((a)=>a.id===to);
    if(note){
      const data=await patch(to,{reply:l.text,by:me()});
      const i=asks.findIndex((x)=>x.id===to);if(i>=0)asks[i]=data;
      if(typeof applyAsks==="function")applyAsks();
    }else{
      const an=agAnchor(to);
      if(!an)throw new Error("there is nothing on the page to attach it to");
      const req=buildRequest({slot:"reply",recordId:an.recordId,recordHash:an.recordHash,quote:an.quote,prefix:an.prefix,suffix:an.suffix,text:l.text,reader:me()});
      // The thread id rides on the note and is signed, so the agent knows which thread this answers.
      if(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(to))req.to=to;
      const r=await fetch("/reviews",{method:"POST",headers:postHdr(),body:JSON.stringify(req)});
      const data=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(data.error||("Server said "+r.status));
      const a=cleanAsk(data);
      if(a&&!agReplies.some((x)=>x.id===a.id))agReplies.push(a);
    }
    ag.local=ag.local.filter((x)=>x!==l);
    auSay("Message sent");
    agAlive();
  }catch(err){
    l.state="failed";l.err=err&&err.message?err.message:"";
    auSay("Not sent");
  }finally{
    ag.busy=false;
    if(ag.ready)ag.ready();
    agLines();agRefocus();
  }
}
// A redraw of the log removes the Retry button that had focus: focus goes back to the Message field.
function agRefocus(){
  const a=document.activeElement;
  if(!ag.open||(a&&a!==document.body))return;
  const f=document.getElementById("ag-reply");if(f&&!f.disabled)f.focus({preventScroll:true});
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
  }else wkSay(t,8000);
}
`;
}
