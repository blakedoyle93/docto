// Drag to reorder on the author's page: a grip on every record and section, pointer (mouse, pen, touch) and keyboard.
// It adds no new edit: a drop is one move-visible, move-record or move-section through the same serialized write the
// Move up / Move down buttons use, so it is one undo step, never reloads (the swap draws what changed) and cannot touch
// an approval (a move changes where a record is, never what it is; the server's own check says so again).
// The code runs inside the author page's script (see authorScript); it uses auEl, auPost, auDone, auSay, auDrop there.

export const DRAG_CSS = `
/* Drag grips: beside the record's own ... handle (44px each, always reserved), quiet until hovered or focused on a mouse, always there on touch. */
html[data-author] .rec>summary{padding-right:88px}
.au-grip{position:absolute;top:-8px;right:36px;z-index:1;display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;background:none;border:0;border-radius:var(--r);color:var(--brand-pink);cursor:grab;opacity:0;touch-action:none;-webkit-user-select:none;user-select:none;transition:opacity 120ms var(--ease)}
.rec.q[open]>summary>.au-grip{display:grid}
.au-grip::before{content:"";width:10px;height:15px;background:radial-gradient(circle,currentColor 1.4px,transparent 1.8px) 0 0/5px 5px}
.rec:hover:not(:has(.rec:hover))>summary .au-grip,.rec:focus-within:not(:has(.rec:focus-within))>summary .au-grip,.au-grip:focus-visible,.au-grip[aria-pressed="true"]{opacity:1}
.au-grip:hover{background:var(--hair-soft);color:var(--ink)}
.au-grip[aria-pressed="true"]{background:var(--hair);color:var(--ink);box-shadow:inset 0 0 0 2px var(--graphite)}
@media (hover:none){.au-grip{opacity:.85}}
.sec-head>.au-grip{position:static;order:99;margin:0 0 0 auto}
@media (hover:hover){.sec-head:hover>.au-grip{opacity:1}}
.sec-head:focus-within>.au-grip{opacity:1}
.au-dragging{opacity:.45}
body.au-dragging-on{cursor:grabbing;-webkit-user-select:none;user-select:none}
.au-drop{position:fixed;z-index:12;height:3px;border-radius:2px;background:var(--brand-pink);pointer-events:none}
.au-drop[hidden]{display:none}
.au-drop.au-drop-bad{background:repeating-linear-gradient(90deg,var(--red) 0 6px,transparent 6px 10px)}
.au-dragmsg{position:fixed;z-index:13;left:var(--edge);bottom:calc(var(--toast-h,0px) + var(--s4));max-width:min(440px,calc(100vw - 2*var(--pad)));margin:0;padding:var(--s2) var(--s3);background:var(--paper);font:400 var(--t2)/1.4 var(--sans)}
.au-dragmsg[hidden]{display:none}
@media (prefers-reduced-motion:reduce){.au-grip{transition:none}}
@media print{.au-grip,.au-drop,.au-dragmsg{display:none!important}}
`;

export function dragScript(): string {
  return `
// ---- Drag to reorder. One drag at a time; a drop waits for its write before another can start.
let auDrag=null,auDragBusy=false,auDragMsgTimer=0;
function auVisible(e){return !!e&&!e.hidden&&!(e.closest&&e.closest("[hidden]"))&&typeof e.getClientRects==="function"&&e.getClientRects().length>0;}
function auTopRecs(sec){return [...sec.querySelectorAll(":scope > .rec, :scope > .tiles > .rec")];}
function auSecs(){return [...main.querySelectorAll(":scope > .doc-section[data-section]")].filter(auVisible);}
function auSlots(sec,skip){return auTopRecs(sec).filter(r=>r!==skip&&auVisible(r));}
function auSecTitle(sec){const h=sec&&sec.querySelector("h2");return h?h.textContent:(sec?sec.dataset.section:"");}
function auDragMsg(t){
  auSay(t);
  let m=document.getElementById("au-dragmsg");
  if(!m){m=auEl("p",{id:"au-dragmsg",class:"au-dragmsg au-err",role:"alert"});document.body.append(m);}
  m.textContent=t;m.hidden=false;
  clearTimeout(auDragMsgTimer);auDragMsgTimer=setTimeout(()=>{m.hidden=true;},7000);
}
function auDropWhy(d,t){
  if(!t||!t.sec||!auVisible(t.sec))return "That part of the page is hidden: show it first, or pick another place.";
  if(d.kind==="sec")return "";
  if((d.el.dataset.mv||"1")==="0")return d.id+" is pinned at the top of its section (a summary, or the section's first depth=summary record). Change its depth to move it.";
  const g=Number(d.el.dataset.mv||"1"),mv=(x)=>Number(x.dataset.mv||"1");
  if(t.rs.slice(t.p).some(x=>mv(x)===0))return "The top of "+auSecTitle(t.sec)+" is held by a pinned record: place it below that.";
  if(t.rs.slice(0,t.p).some(x=>mv(x)>g)||t.rs.slice(t.p).some(x=>mv(x)<g))return "This lens lists drawings before text: a record stays in its own group.";
  return "";
}
function auRecTargetAt(d,y){
  const secs=auSecs();
  let sec=null;
  for(const s of secs){if(y<s.getBoundingClientRect().bottom){sec=s;break;}}
  if(!sec)sec=secs[secs.length-1];
  if(!sec)return null;
  const rs=auSlots(sec,d.el);let p=rs.length;
  for(let k=0;k<rs.length;k++){const b=rs[k].getBoundingClientRect();if(y<b.top+b.height/2){p=k;break;}}
  return {sec,p,rs};
}
function auSecTargetAt(d,y){
  const rs=auSecs().filter(s=>s!==d.el);let p=rs.length;
  for(let k=0;k<rs.length;k++){const b=rs[k].getBoundingClientRect();if(y<b.top+Math.min(b.height/2,200)){p=k;break;}}
  return {sec:rs[p]||rs[rs.length-1]||d.el,p,rs};
}
function auDragMark(d){
  let m=document.getElementById("au-drop");
  if(!m){m=auEl("div",{id:"au-drop",class:"au-drop","aria-hidden":"true"});m.hidden=true;document.body.append(m);}
  const t=d&&d.t;
  if(!t){m.hidden=true;return;}
  let ref,top,left,width;
  if(d.kind==="rec"){
    ref=t.rs[t.p]||t.rs[t.rs.length-1];
    const sb=t.sec.getBoundingClientRect(),hd=t.sec.querySelector(".sec-head");
    if(ref){const b=ref.getBoundingClientRect();top=t.p<t.rs.length?b.top-4:b.bottom+4;left=b.left;width=b.width;}
    else{const b=(hd||t.sec).getBoundingClientRect();top=b.bottom+4;left=sb.left;width=sb.width;}
  }else{
    const o=t.rs[t.p],l=t.rs[t.rs.length-1];
    if(o){const b=o.getBoundingClientRect();top=b.top-8;left=b.left;width=b.width;}
    else if(l){const b=l.getBoundingClientRect();top=b.bottom+8;left=b.left;width=b.width;}
    else{m.hidden=true;return;}
  }
  m.style.top=Math.round(top)+"px";m.style.left=Math.round(left)+"px";m.style.width=Math.round(width)+"px";
  m.hidden=false;
  m.classList.toggle("au-drop-bad",!!auDropWhy(d,t));
}
// The edit a drop makes, or noop. Within one section the page's own list decides (move-visible, which the server
// checks against what the lens will show); into another section the record is placed by a neighbour (move-record).
function auDropOp(d,t){
  const lens=(typeof main!=="undefined"&&main.getAttribute("data-lens"))||"po";
  if(d.kind==="sec"){
    const all=auSecs(),i=all.indexOf(d.el);
    if(t.p===i)return {noop:true};
    return t.p<t.rs.length?{name:"move-section",args:{id:d.id,before:t.rs[t.p].dataset.section}}:{name:"move-section",args:{id:d.id,after:t.rs[t.rs.length-1].dataset.section}};
  }
  if(t.sec===d.sec){
    const list=auSlots(d.sec,null),i=list.indexOf(d.el);
    if(t.p===i)return {noop:true};
    return {name:"move-visible",args:{id:d.id,dir:t.p<i?"up":"down",lens:lens,over:list[t.p].dataset.recordId}};
  }
  const sid=t.sec.dataset.section;
  if(!t.rs.length)return {name:"move-record",args:{id:d.id,section:sid,last:true}};
  return t.p<t.rs.length?{name:"move-record",args:{id:d.id,before:t.rs[t.p].dataset.recordId}}:{name:"move-record",args:{id:d.id,after:t.rs[t.rs.length-1].dataset.recordId}};
}
function auDragEnd(){
  const d=auDrag;auDrag=null;
  if(!d)return;
  clearInterval(d.timer);
  d.el.classList.remove("au-dragging");
  document.body.classList.remove("au-dragging-on");
  d.grip.setAttribute("aria-pressed","false");
  auDragMark(null);
  if(d.mode==="pointer"){try{d.grip.releasePointerCapture(d.pid);}catch(e){}}
}
function auDragCancel(say){
  const d=auDrag;if(!d)return;
  auDragEnd();
  if(say!==false)auSay("Cancelled. "+d.id+" stays where it was.");
}
async function auDragDrop(d,t){
  const why=auDropWhy(d,t);
  if(why){auDragMsg(why);return;}
  const op=auDropOp(d,t);
  if(op.noop){auSay("Dropped "+d.id+" where it was. Nothing changed.");return;}
  const title=auSecTitle(t.sec);
  const said=d.kind==="sec"?"Moved section "+title+" to position "+(t.p+1)+" of "+(t.rs.length+1)+".":"Moved "+d.id+" to position "+(t.p+1)+" of "+(t.rs.length+1)+" in "+title+".";
  auDragBusy=true;
  try{
    const j=await auPost(op.name,op.args,false);
    if(j.ok){
      const sel=d.kind==="sec"?'.doc-section[data-section="'+d.id+'"] > .sec-head > .au-grip':'.rec[data-record-id="'+d.id+'"] > summary .au-grip';
      await auDone(j,{say:said,focusSel:sel});
      return;
    }
    if(j.status===409){auReload("The file changed outside this page, so it was loaded again. Nothing was moved: drag it again if you still want that.");return;}
    auDragMsg((j.errors&&j.errors[0])?String(j.errors[0]):"That move was not made.");
  }finally{auDragBusy=false;}
}
function auDragPlace(d){
  d.t=d.kind==="rec"?auRecTargetAt(d,d.y):auSecTargetAt(d,d.y);
  auDragMark(d);
}
function auDragBegin(d){
  d.started=true;
  if(typeof auDrop==="function")auDrop();
  d.el.classList.add("au-dragging");
  document.body.classList.add("au-dragging-on");
  d.grip.setAttribute("aria-pressed","true");
}
function auGripDown(e,grip,kind,el){
  if(auDrag||auDragBusy){if(auDragBusy)auDragMsg("Still saving the last move: wait a moment.");return;}
  if(e.pointerType==="mouse"&&e.button!==0)return;
  const id=kind==="sec"?el.dataset.section:el.dataset.recordId;
  const d={kind,el,id,grip,sec:kind==="rec"?el.closest(".doc-section"):null,mode:"pointer",x0:e.clientX,y0:e.clientY,y:e.clientY,pid:e.pointerId,started:false,t:null};
  auDrag=d;
  try{grip.setPointerCapture(e.pointerId);}catch(x){}
  if(e.cancelable)e.preventDefault();
  d.timer=setInterval(()=>{
    if(!d.started)return;
    const bar=document.querySelector(".bar"),top=(bar?bar.getBoundingClientRect().bottom:0)+36;
    if(d.y<top)scrollBy(0,-14);else if(d.y>innerHeight-36)scrollBy(0,14);
    auDragPlace(d);
  },16);
}
function auGripMove(e){
  const d=auDrag;if(!d||d.mode!=="pointer"||e.pointerId!==d.pid)return;
  d.y=e.clientY;
  if(!d.started){if(Math.abs(e.clientX-d.x0)+Math.abs(e.clientY-d.y0)<4)return;auDragBegin(d);}
  auDragPlace(d);
}
function auGripUp(e){
  const d=auDrag;if(!d||d.mode!=="pointer"||e.pointerId!==d.pid)return;
  const started=d.started;
  if(started){d.y=e.clientY;auDragPlace(d);}
  const t=d.t;
  auDragEnd();
  if(started)auDragDrop(d,t);
}
function auKeyLift(d){
  d.mode="key";
  auDrag=d;
  auDragBegin(d);
  if(d.kind==="rec"){const rs=auSlots(d.sec,d.el);let p=0;for(const r of rs){if(r.compareDocumentPosition(d.el)&Node.DOCUMENT_POSITION_PRECEDING)break;p++;}d.t={sec:d.sec,p,rs};}
  else{const rs=auSecs().filter(s=>s!==d.el);let p=0;for(const r of rs){if(r.compareDocumentPosition(d.el)&Node.DOCUMENT_POSITION_PRECEDING)break;p++;}d.t={sec:rs[p]||rs[rs.length-1]||d.el,p,rs};}
  auDragMark(d);
  auSay("Lifted "+(d.kind==="sec"?"section "+auSecTitle(d.el):d.id)+(d.kind==="rec"?". Position "+(d.t.p+1)+" of "+(d.t.rs.length+1)+" in "+auSecTitle(d.t.sec):". Position "+(d.t.p+1)+" of "+(d.t.rs.length+1))+". Arrow keys move it, Space drops it, Escape cancels.");
}
function auKeyStep(d,dir){
  const t=d.t;
  if(d.kind==="rec"){
    let sec=t.sec,p=t.p;const secs=auSecs(),rs=auSlots(sec,d.el);
    if(dir>0){if(p<rs.length)p++;else{const n=secs[secs.indexOf(sec)+1];if(!n){auSay("Last place.");return;}sec=n;p=0;}}
    else{if(p>0)p--;else{const n=secs[secs.indexOf(sec)-1];if(!n){auSay("First place.");return;}sec=n;p=auSlots(n,d.el).length;}}
    d.t={sec,p,rs:auSlots(sec,d.el)};
    auSay("Position "+(p+1)+" of "+(d.t.rs.length+1)+" in "+auSecTitle(sec)+".");
    const ref=d.t.rs[p]||d.t.rs[d.t.rs.length-1]||sec;if(ref.scrollIntoView)ref.scrollIntoView({block:"nearest"});
  }else{
    const rs=t.rs;let p=t.p+dir;
    if(p<0){auSay("First place.");return;}
    if(p>rs.length){auSay("Last place.");return;}
    d.t={sec:rs[p]||rs[rs.length-1]||d.el,p,rs};
    auSay("Position "+(p+1)+" of "+(rs.length+1)+".");
    const ref=rs[p]||rs[rs.length-1];if(ref&&ref.scrollIntoView)ref.scrollIntoView({block:"nearest"});
  }
  auDragMark(d);
}
function auGripKey(e,grip,kind,el){
  const d=auDrag;
  if(e.key===" "||e.key==="Spacebar"){
    e.preventDefault();
    if(d&&d.mode==="key"&&d.grip===grip){const t=d.t;auDragEnd();auDragDrop(d,t);return;}
    if(d)return;
    if(auDragBusy){auDragMsg("Still saving the last move: wait a moment.");return;}
    const id=kind==="sec"?el.dataset.section:el.dataset.recordId;
    auKeyLift({kind,el,id,grip,sec:kind==="rec"?el.closest(".doc-section"):null,mode:"key",started:false,t:null});
    return;
  }
  if(!d||d.mode!=="key"||d.grip!==grip)return;
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();auKeyStep(d,e.key==="ArrowDown"?1:-1);}
  else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();auDragCancel();}
  else if(e.key==="Tab")auDragCancel();
}
function auGripBuild(kind,el,label){
  const grip=auEl("button",{type:"button",class:"au-grip","aria-label":label,"aria-roledescription":"drag handle","aria-keyshortcuts":"Space","aria-pressed":"false",title:"Drag to move. Or press Space, then the arrow keys."});
  grip.addEventListener("pointerdown",(e)=>auGripDown(e,grip,kind,el));
  grip.addEventListener("pointermove",auGripMove);
  grip.addEventListener("pointerup",auGripUp);
  grip.addEventListener("pointercancel",()=>{if(auDrag&&auDrag.grip===grip&&auDrag.mode==="pointer")auDragCancel();});
  grip.addEventListener("keydown",(e)=>auGripKey(e,grip,kind,el));
  grip.addEventListener("blur",()=>{if(auDrag&&auDrag.grip===grip&&auDrag.mode==="key")auDragCancel();});
  grip.addEventListener("click",(e)=>{e.preventDefault();e.stopPropagation();});
  return grip;
}
function auGrip(rec){
  const sum=rec.querySelector(":scope > summary");
  if(!sum||sum.querySelector(".au-grip"))return;
  if(!rec.closest(".doc-section[data-section]")||(rec.parentElement&&rec.parentElement.closest(".rec")))return;
  sum.append(auGripBuild("rec",rec,"Move "+rec.dataset.recordId+": drag, or press Space and use the arrow keys"));
}
function auGripSec(sec){
  const head=sec.querySelector(":scope > .sec-head");
  if(!head||head.querySelector(".au-grip")||!sec.dataset.section)return;
  head.append(auGripBuild("sec",sec,"Move section "+auSecTitle(sec)+": drag, or press Space and use the arrow keys"));
}
globalThis.__au={dropWhy:auDropWhy};
if(typeof document!=="undefined")document.addEventListener("keydown",(e)=>{if(e.key==="Escape"&&auDrag&&auDrag.mode==="pointer"){e.preventDefault();auDragCancel();}},true);
`;
}
