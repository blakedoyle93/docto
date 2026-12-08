// Record a walkthrough from the Menu (author pages only). One MediaRecorder gets the tab (getDisplayMedia, this tab
// offered first, cursor drawn) and the microphone (getUserMedia); chunks go to the server every second. Next to the
// media the page keeps a pointer log: where the mouse is (about 10 a second) and which record is under it, what text is
// selected, how far the page is scrolled, all with milliseconds from the start of the recording. If the screen picker
// is cancelled, the voice and the log are still recorded. Runs inside authorScript. Doctopus transcribes nothing: the
// person's agent does (see the docto skill).
import { AUTHOR_HEADER } from "./brand.js";
import { WT_MAX_EVENTS, WT_MAX_MS } from "./walkthrough.js";

export const WALK_CSS = `
.rec-pill{position:fixed;z-index:6;right:calc(max(var(--s4),env(safe-area-inset-right,0px)) + var(--launch,56px) + var(--s3));bottom:calc(max(var(--s4),env(safe-area-inset-bottom,0px)) + (var(--launch,56px) - 36px) / 2);display:flex;align-items:center;gap:8px;min-height:36px;margin:0;padding:0 12px;box-sizing:border-box;max-width:calc(100vw - var(--launch,56px) - 3 * var(--s4));border:1px solid var(--hair);border-radius:var(--round);background:var(--paper);color:var(--ink);box-shadow:var(--shadow);font:500 var(--t1)/1.2 var(--sans)}
.rec-pill[hidden]{display:none}
button.rec-pill{min-height:44px;cursor:pointer;font-family:var(--sans)}
button.rec-pill:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.rec-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--brand-pink)}
button.rec-pill:hover .rec-dot,button.rec-pill:focus-visible .rec-dot{border-radius:1px}
.rec-t{font-variant-numeric:tabular-nums}
@media (forced-colors:active){.rec-pill{border-color:CanvasText}.rec-dot{background:CanvasText}}
@media print{.rec-pill{display:none!important}}
`;

export function walkScript(): string {
  return `
// ---- Record a walkthrough.
const WK_UP="/author/walkthrough/";
const WK_MAX=${WT_MAX_EVENTS};
// A lower limit may be set by a test (window.__wkMaxMs); never a higher one.
const WK_MAX_MS=(typeof window!=="undefined"&&typeof window.__wkMaxMs==="number"&&window.__wkMaxMs>0&&window.__wkMaxMs<${WT_MAX_MS})?window.__wkMaxMs:${WT_MAX_MS};
const wk={later:[],poll:0,busy:false,on:false,stopping:false,fin:false,id:"",t0:0,t1:0,log:[],seq:0,q:Promise.resolve(),fail:false,rec:null,mic:null,disp:null,mime:"",surface:"none",tick:0,note:0,off:null,failWhy:"",audio:false,cap:0,capped:false,guard:null};
const wkHdr=(h)=>Object.assign({"${AUTHOR_HEADER}":AU_TOKEN},typeof DOC_HDR!=="undefined"?DOC_HDR:{},h);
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
// One quiet line beside the Menu button. While recording it is a button that stops the recording and shows the time; otherwise it says one thing and goes.
function wkPill(text,rec,ms){
  let p=document.getElementById("rec-pill");
  if(p&&(p.tagName==="BUTTON")!==!!rec){
    // The Stop button goes away when the recording ends: keyboard focus moves to the Menu button, not to the page.
    const had=document.activeElement===p;p.remove();p=null;
    if(had){const m=document.getElementById("more-btn");if(m)m.focus();}
  }
  if(!p){
    if(rec){p=auEl("button",{id:"rec-pill",class:"rec-pill",type:"button","aria-label":"Stop recording"});p.addEventListener("click",()=>{wkStop();});}
    else p=auEl("p",{id:"rec-pill",class:"rec-pill"});
    document.body.append(p);
  }
  p.textContent="";
  if(rec)p.append(auEl("span",{class:"rec-dot","aria-hidden":"true"}));
  p.append(auEl("span",{class:"rec-t",text:text}));
  p.hidden=false;
  clearTimeout(wk.note);
  if(ms)wk.note=setTimeout(()=>{if(!wk.on)p.hidden=true;},ms);
}
// While a recording is on, the Menu item says Stop.
function wkLabel(){
  const r=document.getElementById("mi-record");
  if(r)r.textContent=wk.on?"Stop recording":"Record";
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
function wkSay(t,ms){wkPill(t,false,ms||6000);auSay(t);}
function wkSend(blob){
  const seq=wk.seq++,id=wk.id;
  wk.q=wk.q.then(()=>wkPostChunk(id,seq,blob));
}
async function wkPostChunk(id,seq,blob){
  if(wk.fail)return;
  for(let n=0;n<4;n++){
    try{
      const r=await fetch(WK_UP+id+"/chunk?seq="+seq,{method:"POST",headers:wkHdr({"content-type":"application/octet-stream"}),body:blob});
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
  push({t:0,kind:"start",viewport:{w:innerWidth,h:innerHeight,dpr:window.devicePixelRatio||1}});
  let lx=-1,ly=-1,lm=-1000;
  const onMove=(e)=>{
    const n=T();if(n-lm<100)return;
    const x=Math.round(e.clientX),y=Math.round(e.clientY);if(x===lx&&y===ly)return;
    lm=n;lx=x;ly=y;
    const o={t:n,kind:"move",x:x,y:y},r=recOf(e.target);if(r)o.recordId=r;push(o);
  };
  let selT=0,lq="";
  const onSel=()=>{
    const at=T();clearTimeout(selT);
    selT=setTimeout(()=>{
      const s=typeof getSelection==="function"?getSelection():null,q=s?String(s).trim():"";
      if(!q||q===lq)return;
      lq=q;
      const o={t:at,kind:"select",quote:q.slice(0,500)},r=recOf(s.anchorNode);if(r)o.recordId=r;push(o);
    },300);
  };
  let scT=0;
  const onScroll=()=>{if(scT)return;scT=setTimeout(()=>{scT=0;push({t:T(),kind:"scroll",y:Math.round(scrollY)});},250);};
  addEventListener("pointermove",onMove,{passive:true,capture:true});
  document.addEventListener("selectionchange",onSel);
  addEventListener("scroll",onScroll,{passive:true});
  wk.off=()=>{removeEventListener("pointermove",onMove,{capture:true});document.removeEventListener("selectionchange",onSel);removeEventListener("scroll",onScroll);clearTimeout(selT);clearTimeout(scT);};
}
async function wkStart(){
  // Set before any await: a second click while the picker is open starts nothing.
  if(wk.busy||wk.on)return;
  wk.busy=true;
  const md=navigator.mediaDevices;
  if(!md||typeof MediaRecorder==="undefined"||typeof md.getUserMedia!=="function"){wk.busy=false;wkSay("This browser cannot record.");return;}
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
  if(!mic&&!disp){wk.busy=false;wkSay("Recording needs a microphone or a screen.");return;}
  const video=!!disp;
  const stream=new MediaStream([...(disp?disp.getVideoTracks():[]),...(mic?mic.getAudioTracks():[])]);
  const stopAll=()=>{for(const s of [disp,mic])if(s)s.getTracks().forEach((x)=>x.stop());};
  // A share ended while the picker or the microphone prompt was open leaves a dead track: nothing to record.
  if(stream.getTracks().some((x)=>x.readyState!=="live")){stopAll();wk.busy=false;wkSay("The recording could not start.");return;}
  const mime=wkMime(video);
  let rec;
  try{rec=new MediaRecorder(stream,Object.assign({audioBitsPerSecond:64000},video?{videoBitsPerSecond:1000000}:{},mime?{mimeType:mime}:{}));}
  catch(e){stopAll();wk.busy=false;wkSay("This browser cannot record.");return;}
  wk.id=wkId();wk.seq=0;wk.q=Promise.resolve();wk.fail=false;wk.failWhy="";wk.log=[];wk.stopping=false;wk.fin=false;wk.capped=false;wk.audio=!!mic;
  wk.rec=rec;wk.disp=disp;wk.mic=mic;
  const st=disp?disp.getVideoTracks()[0].getSettings().displaySurface:"";
  wk.surface=disp?(st==="browser"||st==="window"||st==="monitor"?st:"window"):"none";
  rec.ondataavailable=(ev)=>{if(ev.data&&ev.data.size>0)wkSend(ev.data);};
  // The log runs from the moment start() is called. The media's own time zero is the start event, a little later: what happened before it is moved back by that gap (and what falls before zero is dropped), so times line up with the media and the words.
  rec.onstart=()=>{
    const d=Math.round(performance.now()-wk.t0);wk.t0+=d;
    wk.log=wk.log.map((o)=>o.kind==="start"?o:Object.assign({},o,{t:o.t-d})).filter((o)=>o.t>=0);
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
  // One quiet line beside the Menu: the time, and (only when the screen was not shared) that it is the voice and the log that are recorded.
  const what=!disp?"Recording voice only":!mic?"Recording screen only, no microphone":"Recording";
  wkPill(what+" 0:00",true,0);
  auSay(what+".");
  // Closing the tab mid-recording would lose it: the browser asks first.
  wk.guard=(e)=>{e.preventDefault();e.returnValue="";};
  addEventListener("beforeunload",wk.guard);
  // The hour limit: the recording stops itself and says so.
  clearTimeout(wk.cap);
  wk.cap=setTimeout(()=>{if(wk.on){wk.capped=true;wkStop();}},WK_MAX_MS);
  clearInterval(wk.tick);
  wk.tick=setInterval(()=>{const t=document.querySelector("#rec-pill .rec-t");if(t&&wk.on)t.textContent=what+" "+wkFmt(performance.now()-wk.t1);},1000);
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
  wk.log.push({t:ms,kind:"stop"});
  wkPill("Saving the recording",false,0);
  await wk.q;
  let ok=false,signed=true;
  // Sent after a failure too: it frees the server's place (and keeps what was written up to the failure).
  if(wk.seq>0){
    try{
      const r=await fetch(WK_UP+wk.id+"/done",{method:"POST",headers:wkHdr({"content-type":"application/json"}),body:JSON.stringify({mime:wk.mime,surface:wk.surface,hasAudio:wk.audio,durationMs:ms,log:wk.log})});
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
  const unsigned=signed?"":" Your agent will not hear about it: there is no listen key.";
  const Lab=lab.charAt(0).toUpperCase()+lab.slice(1);
  if(ok&&!failed)wkSay((capped?Lab+" saved. It stopped at the 60 minute limit.":Lab+" saved.")+unsigned,capped||!signed?9000:0);
  else if(ok)wkSay(Lab+" saved, but it stopped early"+(why?": "+why:".")+unsigned,9000);
  else wkSay("The "+lab+" could not be saved"+(why?": "+why:"."),9000);
  // Saved and signed, so an agent is meant to hear it: if nobody is listening, say so once.
  if(ok&&signed&&typeof agPresence==="function")agPresence().then((t)=>{if(t)agTell(Lab+" saved. Nobody is listening.");});
}
function walkWire(){
  const b=document.getElementById("mi-record");
  if(!b)return;
  // No recorder in this browser: no button that does nothing.
  if(!navigator.mediaDevices||typeof MediaRecorder==="undefined"){b.hidden=true;return;}
  b.addEventListener("click",()=>{if(wk.on)wkStop();else wkStart();});
}
`;
}
