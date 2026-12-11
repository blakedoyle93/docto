// Record a walkthrough from the Menu (author pages only). One MediaRecorder gets the tab (getDisplayMedia, this tab
// offered first, cursor drawn) and the microphone (getUserMedia); chunks go to the server every second. Next to the
// media the page keeps a pointer log: where the mouse is (about 10 a second) and which record is under it, what text is
// selected, how far the page is scrolled, all with milliseconds from the start of the recording. If the screen picker
// is cancelled, the voice and the log are still recorded. On every page, author or reader: with the author token it posts
// to the author's routes, without one to the reader upload path (no token header); a reader's page with no server saves
// one .docto-rec file instead (record import). The Record row is on every page; a reader gives a name before it records. Uses auEl/auSay/agEnsure/agMine when the author script is there, its own small stand-ins when not.
import { AUTHOR_HEADER, META_DOC, META_DOC_TITLE, STORAGE_PREFIX } from "./brand.js";
import { REC_EXT, REC_MAGIC, WT_LOG_HASHES_MAX, WT_LOG_VIEW_MAX, WT_MAX_EVENTS, WT_MAX_MS, WT_READER_MAX_MS, WT_READER_UPLOAD, WT_TOTAL_MAX } from "./walkthrough.js";
import { MAX_ELEMENT_KEY } from "./elements.js";

export const WALK_CSS = `
.rec-pill{position:fixed;z-index:6;right:calc(max(var(--s4),env(safe-area-inset-right,0px)) + var(--launch,56px) + var(--s3));bottom:calc(max(var(--s4),env(safe-area-inset-bottom,0px)) + (var(--launch,56px) - 36px) / 2);display:flex;align-items:center;gap:8px;min-height:36px;margin:0;padding:0 12px;box-sizing:border-box;max-width:calc(100vw - var(--launch,56px) - 3 * var(--s4));border:1px solid var(--hair);border-radius:var(--round);background:var(--paper);color:var(--ink);box-shadow:var(--shadow);font:500 var(--t1)/1.2 var(--sans)}
.rec-pill[hidden]{display:none}
button.rec-pill{min-height:44px;cursor:pointer;font-family:var(--sans)}
button.rec-pill:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.rec-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--brand-pink)}
button.rec-pill:hover .rec-dot,button.rec-pill:focus-visible .rec-dot{border-radius:1px}
.rec-t{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.rec-stop{font-weight:700;text-decoration:underline;text-underline-offset:2px}
.rec-act{flex:none;min-height:44px;min-width:44px;margin:0 -6px 0 0;padding:0 10px;border:0;background:transparent;color:var(--ink);font:700 var(--t1)/1 var(--sans);text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.rec-act:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
p.rec-pill:has(.rec-act),div.rec-pill:has(.rec-act),div.rec-pill:has(.rec-main){min-height:44px}
@media (max-width:699px){.rec-pill{white-space:normal}}
@media (forced-colors:active){.rec-pill{border-color:CanvasText}.rec-dot{background:CanvasText}}
@media print{.rec-pill{display:none!important}}
`;

export function walkScript(): string {
  return `
// ---- Record a walkthrough.
// The author's token, read when used (the author script that holds it runs after this one), or "" on a reader's page.
function wkTok(){return typeof AU_TOKEN==="string"&&AU_TOKEN?AU_TOKEN:"";}
function wkUp(){return wkTok()?"/author/walkthrough/":"${WT_READER_UPLOAD}";}
// A reader's page with no server to post to (opened from a file, or a built copy hosted anywhere) saves the recording as one
// ${REC_EXT} file for record import. Decided at the start, by the page's own rule (render.ts fileOnly rewrites this test to
// true in a built page, whose CSP refuses every request anyway), so no chunk is lost waiting for a 404 to say so.
function wkNoServer(){return !wkTok()&&location.protocol!=="http:";}
// The reader's name, as the comment form keeps it (its own copy first: storage can be refused, and the form still knows the name).
function wkReader(){if(typeof me==="function"){const n=me();if(n)return n;}try{return String(localStorage.getItem("${STORAGE_PREFIX}-name")||"").trim().slice(0,64);}catch(e){return "";}}
// A reader's recording carries their name: the reader route refuses one without it, and a saved file needs one for record import.
function wkNeedsName(){return !wkTok()&&!wkReader();}
function wkMeta(n){const m=typeof document!=="undefined"?document.querySelector('meta[name="'+n+'"]'):null;return m?m.getAttribute("content")||"":"";}
// The saved file: the magic line, one JSON header line, the media as recorded. JSON.stringify writes no raw newline, so the header is one line.
function wkPack(parts,h){let n=0;for(const p of parts)n+=p.size;return new Blob([${JSON.stringify(REC_MAGIC)},JSON.stringify(Object.assign({v:1},h,{mediaBytes:n}))+"\\n"].concat(parts));}
function wkFileName(doc,id){const b=String(doc||"").replace(/\\.md$/i,"").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/^[.-]+/,"").slice(0,60)||"recording";return b+"-"+id+"${REC_EXT}";}
function wkDownload(blob,name){const u=URL.createObjectURL(blob),a=wkEl("a",{href:u,download:name});a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
// What the finishing call sends. A reader's carries the name: the reader route requires it.
function wkDoneBody(ms,thr){return Object.assign({mime:wk.mime,surface:wk.surface,hasAudio:wk.audio,durationMs:ms,log:wk.log},thr?{thread:thr}:{},wkTok()?{}:{reader:wkReader()});}
function wkEl(tag,attrs){
  if(typeof auEl==="function")return auEl(tag,attrs);
  const e=document.createElement(tag);
  for(const k in attrs||{}){if(k==="class")e.className=attrs[k];else if(k==="text")e.textContent=attrs[k];else e.setAttribute(k,attrs[k]);}
  return e;
}
let wkLive=null;
function wkVoice(t){
  if(typeof auSay==="function"){auSay(t);return;}
  if(!wkLive){wkLive=wkEl("div",{id:"wk-live",class:"vh",role:"status","aria-live":"polite"});document.body.append(wkLive);}
  wkLive.textContent="";
  setTimeout(()=>{wkLive.textContent=t;},30);
}
const WK_MAX=${WT_MAX_EVENTS};
// The length limit: 60 minutes for the author, 20 for a reader. A lower limit may be set by a test (window.__wkMaxMs); never a higher one.
function wkRoleCap(){return wkTok()?${WT_MAX_MS}:${WT_READER_MAX_MS};}
function wkCapMs(){const c=wkRoleCap();return (typeof window!=="undefined"&&typeof window.__wkMaxMs==="number"&&window.__wkMaxMs>0&&window.__wkMaxMs<c)?window.__wkMaxMs:c;}
function wkCapWords(){return Math.round(wkRoleCap()/60000)+" minute";}
const wk={save:false,parts:[],bytes:0,view:null,later:[],poll:0,busy:false,on:false,stopping:false,fin:false,id:"",t0:0,t1:0,log:[],seq:0,q:Promise.resolve(),fail:false,rec:null,mic:null,disp:null,mime:"",surface:"none",tick:0,note:0,off:null,failWhy:"",audio:false,cap:0,capped:false,guard:null,thread:""};
const wkHdr=(h)=>Object.assign(wkTok()?{"${AUTHOR_HEADER}":wkTok()}:{},typeof DOC_HDR!=="undefined"?DOC_HDR:{},h);
// What the server said when it refused: its words, plain.
async function wkWhy(r){try{const j=await r.json();return String(j.error||(j.errors&&j.errors[0])||"").slice(0,200);}catch(e){return "";}}
function wkId(){
  const d=new Date(),p=(n)=>String(n).padStart(2,"0"),b=new Uint8Array(3);
  crypto.getRandomValues(b);
  return "wt-"+d.getUTCFullYear()+p(d.getUTCMonth()+1)+p(d.getUTCDate())+"T"+p(d.getUTCHours())+p(d.getUTCMinutes())+p(d.getUTCSeconds())+"-"+[...b].map((x)=>p(x.toString(16))).join("");
}
function wkMime(video){
  const c=video?["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm","video/mp4"]:["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"];
  if(typeof MediaRecorder.isTypeSupported!=="function")return "";
  for(const m of c)if(MediaRecorder.isTypeSupported(m))return m;
  return "";
}
function wkFmt(ms){const s=Math.floor(ms/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");}
// One quiet line beside the Menu button. While recording it is a button that stops the recording: dot, time, the word Stop. Otherwise it says one thing
// (with buttons for what to do next, when there are any) and goes.
function wkPill(text,rec,ms,acts){
  let p=document.getElementById("rec-pill");
  if(p&&(p.tagName==="BUTTON")!==!!rec){
    // The Stop button goes away when the recording ends: keyboard focus moves to the Menu button, not to the page.
    const had=document.activeElement===p;p.remove();p=null;
    if(had){const m=document.getElementById("more-btn");if(m)m.focus();}
  }
  if(!p){
    if(rec){p=wkEl("button",{id:"rec-pill",class:"rec-pill",type:"button","aria-label":"Stop recording"});p.addEventListener("click",()=>{wkStop();});}
    else p=wkEl("p",{id:"rec-pill",class:"rec-pill"});
    document.body.append(p);
  }
  p.textContent="";
  if(rec)p.append(wkEl("span",{class:"rec-dot","aria-hidden":"true"}));
  p.append(wkEl("span",{class:"rec-t",text:text}));
  if(rec)p.append(wkEl("span",{class:"rec-stop","aria-hidden":"true",text:"Stop"}));
  for(const a of acts||[]){
    const b=wkEl("button",{class:"rec-act",type:"button",text:a.label});
    b.addEventListener("click",()=>{wkPillOff();a.fn();});
    p.append(b);
  }
  p.hidden=false;
  clearTimeout(wk.note);
  if(ms)wk.note=setTimeout(()=>{if(!wk.on){p.hidden=true;wkBusy();}},ms);
  wkBusy();
}
function wkPillOff(){
  const p=document.getElementById("rec-pill");
  clearTimeout(wk.note);
  if(p&&p.tagName!=="BUTTON")p.hidden=true;
  wkBusy();
}
// The Menu button stays put (no phone tuck) while a recording, a save or the agent's work is on, and the octopus is the Stop button while recording.
function wkBusy(){
  const h=document.getElementById("more"),p=document.getElementById("rec-pill");
  const on=wk.on||wk.busy||!!(p&&!p.hidden)||(typeof agWorking==="function"&&agWorking());
  if(h){if(on){h.setAttribute("data-pill","");h.removeAttribute("data-tuck");}else h.removeAttribute("data-pill");}
}
function wkLabel(){
  const b=document.getElementById("more-btn");
  if(b){
    if(wk.on){if(!b.hasAttribute("data-label"))b.setAttribute("data-label",b.getAttribute("aria-label")||"");b.setAttribute("aria-label","Stop recording");}
    else if(b.hasAttribute("data-label")){b.setAttribute("aria-label",b.getAttribute("data-label"));b.removeAttribute("data-label");}
  }
  wkBusy();
}
// A page reload would end the recording and lose it. Anything that would reload waits here until it is saved.
function wkActive(){return wk.on||wk.busy;}
function wkLater(fn){
  wk.later.push(fn);
  if(wk.poll)return;
  wk.poll=setInterval(()=>{
    if(wkActive())return;
    clearInterval(wk.poll);wk.poll=0;
    const l=wk.later;wk.later=[];
    for(const f of l){try{f();}catch(e){}}
  },300);
}
function wkSay(t,ms,acts){wkPill(t,false,ms||6000,acts);wkVoice(t);}
// The microphone is required (a recording with no voice has nothing to transcribe): refused or missing, nothing records.
function wkNoMic(){
  wkSay("Doctopus could not hear you. Allow the microphone for this page in the address bar.",20000,[{label:"Record again",fn:()=>{wkStart();}}]);
}
function wkSend(blob){
  if(wk.save){
    wk.seq++;wk.bytes+=blob.size;
    if(wk.bytes>${WT_TOTAL_MAX}){wkFail("it reached the "+${Math.round(WT_TOTAL_MAX / 1024 / 1024)}+" MB limit");return;}
    wk.parts.push(blob);return;
  }
  const seq=wk.seq++,id=wk.id;
  wk.q=wk.q.then(()=>wkPostChunk(id,seq,blob));
}
async function wkPostChunk(id,seq,blob){
  if(wk.fail)return;
  for(let n=0;n<4;n++){
    try{
      const r=await fetch(wkUp()+id+"/chunk?seq="+seq,{method:"POST",headers:wkHdr({"content-type":"application/octet-stream"}),body:blob});
      if(r.ok)return;
      // A refusal (another recording running, over the size cap, wrong order) will not change on a second try.
      if(r.status<500&&r.status!==408&&r.status!==429){wkFail(await wkWhy(r));return;}
    }catch(e){}
    await new Promise((res)=>setTimeout(res,500*Math.pow(2,n)));
  }
  wkFail("");
}
function wkFail(why){wk.fail=true;wk.failWhy=why;wkStop();}
// The pointer log. Times are milliseconds from the recorder's start event, so they line up with the media and the words.
function wkLogOn(){
  const T=()=>Math.round(performance.now()-wk.t0);
  const push=(o)=>{if(wk.log.length<WK_MAX)wk.log.push(o);};
  const recOf=(n)=>{const e=n&&n.nodeType===1?n:n&&n.parentElement;const r=e&&e.closest?e.closest("[data-record-id]"):null;return r?r.getAttribute("data-record-id"):"";};
  // v2: the element under the pointer (its data-el key), only inside the record it belongs to.
  const elOf=(n,rid)=>{const e=n&&n.nodeType===1?n:n&&n.parentElement;const x=e&&e.closest?e.closest("[data-el]"):null;if(!x||!rid)return "";const k=x.getAttribute("data-el")||"";const r=x.closest("[data-record-id]");return k&&k.length<=${MAX_ELEMENT_KEY}&&r&&r.getAttribute("data-record-id")===rid?k:"";};
  // v2: each record's hash as drawn, so a comment placed later can tell a record that changed since.
  const hashes=Object.create(null);let nh=0;
  for(const r of document.querySelectorAll("[data-record-id][data-hash]")){
    if(nh>=${WT_LOG_HASHES_MAX})break;
    const id=r.getAttribute("data-record-id");
    if(id&&!Object.prototype.hasOwnProperty.call(hashes,id)){hashes[id]=r.getAttribute("data-hash")||"";nh++;}
  }
  push({t:0,kind:"start",v:2,role:wkTok()?"author":"reader",viewport:{w:innerWidth,h:innerHeight,dpr:window.devicePixelRatio||1},hashes:hashes});
  // v2: the records at least half on screen (or filling half of it), when the scroll settles and every 5 s; the same list twice is skipped.
  let lv=null,vT=0;
  const view=()=>{
    const H=innerHeight,ids=[];
    for(const r of document.querySelectorAll("[data-record-id]")){
      if(ids.length>=${WT_LOG_VIEW_MAX})break;
      const id=r.getAttribute("data-record-id");
      if(!id||ids.includes(id))continue;
      const b=r.getBoundingClientRect();
      if(b.height<=0||b.width<=0)continue;
      const vis=Math.min(b.bottom,H)-Math.max(b.top,0);
      if(vis>0&&vis>=Math.min(b.height,H)/2)ids.push(id);
    }
    const k=ids.join(" ");if(k===lv)return;lv=k;
    push({t:T(),kind:"view",ids:ids});
  };
  // Called again when the media starts: what was logged before it is dropped, so the first view is written again.
  wk.view=()=>{lv=null;view();};
  view();
  const vTick=setInterval(view,5000);
  let lx=-1,ly=-1,lm=-1000;
  const onMove=(e)=>{
    const n=T();if(n-lm<100)return;
    const x=Math.round(e.clientX),y=Math.round(e.clientY);if(x===lx&&y===ly)return;
    lm=n;lx=x;ly=y;
    const o={t:n,kind:"move",x:x,y:y},r=recOf(e.target);if(r){o.recordId=r;const k=elOf(e.target,r);if(k)o.el=k;}push(o);
  };
  let selT=0,lq="";
  const onSel=()=>{
    const at=T();clearTimeout(selT);
    selT=setTimeout(()=>{
      const s=typeof getSelection==="function"?getSelection():null,q=s?String(s).trim():"";
      if(!q||q===lq)return;
      lq=q;
      const o={t:at,kind:"select",quote:q.slice(0,500)},r=recOf(s.anchorNode);if(r){o.recordId=r;const k=elOf(s.anchorNode,r);if(k)o.el=k;}push(o);
    },300);
  };
  let scT=0;
  const onScroll=()=>{clearTimeout(vT);vT=setTimeout(view,300);if(scT)return;scT=setTimeout(()=>{scT=0;push({t:T(),kind:"scroll",y:Math.round(scrollY)});},250);};
  // v2: a record opened or closed (the record itself, or a fold or Show all inside it).
  const onToggle=(e)=>{const d=e.target;if(!d||d.tagName!=="DETAILS")return;const r=recOf(d);if(r)push({t:T(),kind:d.open?"open":"close",recordId:r});};
  const onClick=(e)=>{
    const at=T(),r=recOf(e.target),o={t:at,kind:"click"};
    if(r){o.recordId=r;const k=elOf(e.target,r);if(k)o.el=k;}
    push(o);
    const x=r&&e.target&&e.target.closest?e.target.closest("[aria-expanded]"):null;
    if(x&&!x.closest("#rec-pill"))setTimeout(()=>{const v=x.getAttribute("aria-expanded");if(v==="true"||v==="false")push({t:T(),kind:v==="true"?"open":"close",recordId:r});},0);
  };
  addEventListener("pointermove",onMove,{passive:true,capture:true});
  document.addEventListener("selectionchange",onSel);
  addEventListener("scroll",onScroll,{passive:true});
  document.addEventListener("toggle",onToggle,true);
  addEventListener("click",onClick,{passive:true,capture:true});
  wk.off=()=>{removeEventListener("pointermove",onMove,{capture:true});document.removeEventListener("selectionchange",onSel);removeEventListener("scroll",onScroll);document.removeEventListener("toggle",onToggle,true);removeEventListener("click",onClick,{capture:true});clearTimeout(selT);clearTimeout(scT);clearTimeout(vT);clearInterval(vTick);wk.view=null;};
}
async function wkStart(){
  // Set before any await: a second click while the picker is open starts nothing.
  if(wk.busy||wk.on)return;
  wk.busy=true;
  const md=navigator.mediaDevices;
  if(!md||typeof MediaRecorder==="undefined"||typeof md.getUserMedia!=="function"){wk.busy=false;wkSay("This browser cannot record.");return;}
  wkPill("Starting",false,0);
  // The screen first: the picker needs the click that opened it. Chrome offers this tab first; Safari and Firefox offer windows and screens.
  let disp=null;
  if(typeof md.getDisplayMedia==="function"){
    try{disp=await md.getDisplayMedia({video:{displaySurface:"browser",cursor:"always"},audio:false,preferCurrentTab:true,selfBrowserSurface:"include"});}
    catch(e){
      if(!(e&&(e.name==="NotAllowedError"||e.name==="AbortError"))){try{disp=await md.getDisplayMedia({video:true});}catch(e2){}}
    }
  }
  let mic=null;
  try{mic=await md.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}catch(e){}
  // No microphone (refused, or none): nothing records, and a screen already shared is let go.
  if(!mic){if(disp)disp.getTracks().forEach((x)=>x.stop());wk.busy=false;wkNoMic();return;}
  const video=!!disp;
  const stream=new MediaStream([...(disp?disp.getVideoTracks():[]),...(mic?mic.getAudioTracks():[])]);
  const stopAll=()=>{for(const s of [disp,mic])if(s)s.getTracks().forEach((x)=>x.stop());};
  // A share ended while the picker or the microphone prompt was open leaves a dead track: nothing to record.
  if(stream.getTracks().some((x)=>x.readyState!=="live")){stopAll();wk.busy=false;wkSay("The recording could not start.");return;}
  const mime=wkMime(video);
  let rec;
  try{rec=new MediaRecorder(stream,Object.assign({audioBitsPerSecond:64000},video?{videoBitsPerSecond:1000000}:{},mime?{mimeType:mime}:{}));}
  catch(e){stopAll();wk.busy=false;wkSay("This browser cannot record.");return;}
  wk.id=wkId();wk.save=wkNoServer();wk.parts=[];wk.bytes=0;wk.seq=0;wk.q=Promise.resolve();wk.fail=false;wk.failWhy="";wk.log=[];wk.stopping=false;wk.fin=false;wk.capped=false;wk.audio=!!mic;
  wk.rec=rec;wk.disp=disp;wk.mic=mic;
  const st=disp?disp.getVideoTracks()[0].getSettings().displaySurface:"";
  wk.surface=disp?(st==="browser"||st==="window"||st==="monitor"?st:"window"):"none";
  rec.ondataavailable=(ev)=>{if(ev.data&&ev.data.size>0)wkSend(ev.data);};
  // The log runs from the moment start() is called. The media's own time zero is the start event, a little later: what happened before it is moved back by that gap (and what falls before zero is dropped), so times line up with the media and the words.
  rec.onstart=()=>{
    const d=Math.round(performance.now()-wk.t0);wk.t0+=d;
    wk.log=wk.log.map((o)=>o.kind==="start"?o:Object.assign({},o,{t:o.t-d})).filter((o)=>o.t>=0);
    if(wk.view)wk.view();
  };
  rec.onstop=()=>{wkFinish();};
  rec.onerror=()=>{wkFail("");};
  // The browser's own "stop sharing" ends the screen track: that is Stop too.
  if(disp)disp.getVideoTracks()[0].addEventListener("ended",()=>{wkStop();});
  wk.t0=performance.now();wk.t1=wk.t0;
  // start() can throw (a track that ended in the meantime, an encoder that will not open): nothing is left running if it does.
  try{rec.start(1000);}
  catch(e){stopAll();wk.rec=null;wk.disp=null;wk.mic=null;wk.busy=false;wkSay("The recording could not start.");return;}
  wkLogOn();
  wk.mime=rec.mimeType||mime||(video?"video/webm":"audio/webm");
  wk.on=true;wk.busy=false;
  wkLabel();
  // One quiet line beside the Menu: the dot, the time (with "Voice only" before it when the screen was not shared) and the word Stop.
  const what=!disp?"Voice only ":"";
  wkPill(what+"0:00",true,0);
  wkVoice((!disp?"Recording, voice only.":"Recording.")+" Press the Doctopus button to stop.");
  // Focus goes to the page, not to a Stop control: Space and the arrow keys scroll instead of stopping.
  {const a=document.activeElement;if(a&&a!==document.body&&typeof a.blur==="function")a.blur();}
  // Agent off: start it now, while the recording runs.
  if(typeof agEnsure==="function")agEnsure();
  // Closing the tab mid-recording would lose it: the browser asks first.
  wk.guard=(e)=>{e.preventDefault();e.returnValue="";};
  addEventListener("beforeunload",wk.guard);
  // The length limit: the recording stops itself and says so.
  clearTimeout(wk.cap);
  wk.cap=setTimeout(()=>{if(wk.on){wk.capped=true;wkStop();}},wkCapMs());
  clearInterval(wk.tick);
  wk.tick=setInterval(()=>{const t=document.querySelector("#rec-pill .rec-t");if(t&&wk.on)t.textContent=what+wkFmt(performance.now()-wk.t1);},1000);
}
function wkStop(){
  if(!wk.on||wk.stopping)return;
  wk.stopping=true;
  try{if(wk.rec&&wk.rec.state!=="inactive"){const id=wk.id;wk.rec.stop();setTimeout(()=>{if(wk.id===id&&wk.on&&!wk.fin)wkFinish();},5000);}else wkFinish();}catch(e){wkFinish();}
}
async function wkFinish(){
  if(wk.fin)return;
  wk.fin=true;
  const ms=Math.max(0,Math.round(performance.now()-wk.t0));
  if(wk.off){wk.off();wk.off=null;}
  clearInterval(wk.tick);clearTimeout(wk.cap);
  for(const s of [wk.disp,wk.mic])if(s)s.getTracks().forEach((x)=>x.stop());
  // A select is timed from when the selection began, written 300 ms later: put the log back in time order (a stable sort, so start stays first).
  wk.log.sort((a,b)=>a.t-b.t);
  wk.log.push({t:ms,kind:"stop"});
  wkPill("Saving your recording",false,0);
  // The recording and the conversation it continues (Record more), kept before anything awaited: a new recording may start while this one saves.
  const rid=wk.id,thr=wk.thread;
  await wk.q;
  let ok=false,signed=true,saved="";
  if(wk.save){
    // No server: the reader downloads the recording and sends it to the author, who brings it in with record import.
    if(wk.seq>0){
      try{
        const doc=wkMeta("${META_DOC}");saved=wkFileName(doc,rid);
        wkDownload(wkPack(wk.parts,{id:rid,doc:doc,title:wkMeta("${META_DOC_TITLE}")||document.title,reader:wkReader(),mime:wk.mime,surface:wk.surface,hasAudio:wk.audio,durationMs:ms,log:wk.log}),saved);
        ok=true;
      }catch(e){saved="";}
    }
    wk.parts=[];wk.bytes=0;
  }else if(wk.seq>0){
    // Sent after a failure too: it frees the server's place (and keeps what was written up to the failure).
    try{
      const r=await fetch(wkUp()+rid+"/done",{method:"POST",headers:wkHdr({"content-type":"application/json"}),body:JSON.stringify(wkDoneBody(ms,thr))});
      ok=r.ok;
      if(ok){try{signed=(await r.clone().json()).signed!==false;}catch(e){}}
      if(!ok&&!wk.failWhy)wk.failWhy=await wkWhy(r);
    }catch(e){}
  }
  // The guard stays until the server has the whole recording: closing the tab while saving would lose it.
  if(wk.guard){removeEventListener("beforeunload",wk.guard);wk.guard=null;}
  const capped=wk.capped,failed=wk.fail,why=wk.failWhy,lab="walkthrough";
  wk.on=false;wk.stopping=false;wk.busy=false;wk.rec=null;wk.disp=null;wk.mic=null;wk.log=[];
  wkLabel();
  const Lab=lab.charAt(0).toUpperCase()+lab.slice(1);
  if(!ok){wkSay("The "+lab+" could not be saved"+(why?": "+why:"."),12000,[{label:"Record again",fn:()=>{wkStart();}}]);return;}
  // Saved: the progress line (agent-client.ts) takes the pill slot. A word first when something was cut short.
  const cut=failed?Lab+" saved, but it stopped early"+(why?": "+why:"."):capped?Lab+" saved. It stopped at the "+wkCapWords()+" limit.":"";
  if(saved){wkSay((cut?cut+" ":"")+"Downloaded as "+saved+". Send that file to the author.",12000);return;}
  // A reader's tab on this computer: it is with the author now.
  if(!wkTok()){wkSay((cut?cut+" ":"")+"Sent to the author.",8000);return;}
  const unsigned=signed?"":"Saved, but Doctopus cannot be told about it on this computer.";
  if(signed&&typeof agMine==="function")agMine(true,rid,thr,ms);
  if(cut||unsigned)wkSay((cut&&unsigned?cut+" ":cut)+unsigned,9000);
  else wkPillOff();
}
// The Menu's Record row. A recording from the Menu starts a new conversation; Record more (the result card) names the one it continues.
// A reader with no name gives it first, in the comment form's own name step (over the Menu button); its Continue is the click that opens the screen picker.
function wkGo(){
  if(wk.on||wk.busy)return;
  wk.thread="";
  if(wkNeedsName()&&typeof askWho==="function"){askWho(document.getElementById("more-btn"),()=>{if(!wk.on&&!wk.busy&&!wkNeedsName())wkStart();});return;}
  wkStart();
}
function walkWire(){
  const b=document.getElementById("mi-record");
  if(!b)return;
  // No recorder in this browser: no Record row, and Write a note is the solid one.
  if(!navigator.mediaDevices||typeof MediaRecorder==="undefined"||typeof navigator.mediaDevices.getUserMedia!=="function"){
    b.hidden=true;
    const n=document.getElementById("mi-note");if(n)n.classList.add("hm-solid");
    return;
  }
  b.addEventListener("click",wkGo);
  // The octopus that started the recording stops it: no menu during a recording, a save or while the share and microphone prompts are open.
  const host=document.getElementById("more"),btn=document.getElementById("more-btn");
  if(host&&btn){
    host.addEventListener("click",(e)=>{
      if(!btn.contains(e.target)||!(wk.on||wk.busy))return;
      e.stopPropagation();e.preventDefault();
      if(wk.on)wkStop();
    },true);
    host.addEventListener("keydown",(e)=>{
      if(e.target===btn&&(wk.on||wk.busy)&&e.key==="ArrowDown"){e.preventDefault();e.stopPropagation();}
    },true);
  }
}
// The author script wires its own Menu row; a reader's page wires here.
if(typeof document!=="undefined"&&!document.documentElement.hasAttribute("data-author"))walkWire();
`;
}
