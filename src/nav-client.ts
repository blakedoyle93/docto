// Where the reader is, in the address: the thing last jumped to. Every in-doc jump writes it and adds a history entry,
// so Back and Forward work and a copied address opens the same place on another machine.
//   #r=<record id>     (also s=<section id>, t=<trail entry>, a=<comment id>, view=why)
// The old forms #rec-<id> and #lens=..&depth=..&r=.. are still read; the lens and the level are ignored. Nothing here is stored: with storage blocked the address alone carries the view.

/** Reading and writing the address. Plain JS, no DOM: shared by the page script and the tests. */
export const NAV_JS = `
const NAV_KEYS={r:1,s:1,t:1,a:1},NAV_MAX=4096;
const navOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function navParse(hash){
  const out={why:false,r:null,s:null,t:null,a:null};
  let h=String(hash||"");if(h.charAt(0)==="#")h=h.slice(1);
  if(!h||h.length>NAV_MAX)return out;
  const dec=(v)=>{try{return decodeURIComponent(v);}catch(e){return null;}};
  if(h.indexOf("rec-")===0&&h.indexOf("=")<0){const id=dec(h.slice(4));if(id)out.r=id;return out;}
  for(const part of h.split("&")){
    const i=part.indexOf("=");if(i<1)continue;
    const k=part.slice(0,i),v=dec(part.slice(i+1));
    if(v===null||v==="")continue;
    // An old address's lens and level are read past and dropped: the page is one view.
    if(k==="view")out.why=v==="why";
    else if(navOwn(NAV_KEYS,k))out[k]=v;
  }
  return out;
}
// One view: the address carries no lens and no level.
function navBuild(st){
  const p=[];
  if(st.why)p.push("view=why");
  for(const k of ["r","s","t","a"])if(st[k])p.push(k+"="+encodeURIComponent(st[k]));
  return p.length?"#"+p.join("&"):"";
}
`;

/** The note a jump that goes nowhere leaves on the page. */
export function navNoteHtml(): string {
  return `<p class="nav-note" id="nav-note" role="status" hidden><span class="nn-t"></span><button type="button" class="nn-x" id="nav-note-x">Dismiss</button></p>`;
}

export const NAV_CSS = `
/* The dead-link note (F10): plain words and Dismiss; it also goes on the reader's next scroll or jump, fading out like a toast. */
.nav-note{transition:opacity 150ms var(--ease)}
.nav-note.nn-out{opacity:0}
.nav-note{position:fixed;z-index:9;left:50%;bottom:calc(20px + var(--lift,0px));transform:translateX(-50%);display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100vw - 2*var(--pad));margin:0;padding:6px 6px 6px 16px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:500 var(--t2)/1.4 var(--sans);box-shadow:var(--shadow)}
.nn-t{min-width:0}
.nn-x{flex:none;min-height:44px;min-width:44px;padding:0 12px;border:1px solid var(--paper);border-radius:var(--r);background:transparent;color:var(--paper);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.doc-section>.sec-head>h2:focus{outline:none}
.doc-section>.sec-head>h2:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
/* The #r= box hugs the record's text column (the measure), not the margin-note gutter beside it; drawn (wide) records are boxed across. */
/* The arrival mark (F3) is drawn from .jf alone, not :focus-visible (which the browser grants or withholds by how the focus came), so it reads the same
   at every width; it stays until the reader's next click or scroll. The jump's flash tint is drawn inside the same box, behind the text, so it hugs the
   measure too and does not run into the margin gutter. Once the box has gone (the reader scrolled or clicked), the summary the jump focused (.jd, kept
   until it blurs) draws no focus ring of its own either: it would box the title row across the whole record. Tab away and back gives the usual ring. */
@supports selector(:has(a)){.rec>summary:is(.jf,.jd){outline:none}.rec:has(>summary.jf){isolation:isolate}.rec.flash:has(>summary.jf){background:none}.rec:has(>summary.jf)::before{content:"";position:absolute;z-index:-1;top:-8px;bottom:-8px;left:-8px;width:calc(min(100%,var(--measure)) + 16px);border:2px solid var(--brand-pink);border-radius:4px;pointer-events:none}.rec.flash:has(>summary.jf)::before{background:var(--blue-tint);animation:jf-tint 1.8s ease-in both}.rec:is([data-type="flow"],[data-type="sequence"],[data-type="timeline"],[data-type="mock"],[data-type="schema"],[data-type="chart"],[data-type="diagram"],[data-type="problem"],[data-type="options"],[data-type="figure"]):has(>summary.jf)::before{width:auto;right:-8px}
/* A drawn record (R4-14, P13, P2): no tint, only the ring. A flow, sequence or diagram is narrower than its record (the margin gutter), so the ring sits on
   the drawing's own frame instead, laid over its hairline, and the record box is not drawn: the mark lands on the figure, not a panel around it. */
.rec:is([data-type="flow"],[data-type="sequence"],[data-type="timeline"],[data-type="mock"],[data-type="schema"],[data-type="chart"],[data-type="diagram"],[data-type="problem"],[data-type="options"],[data-type="figure"]).flash:has(>summary.jf)::before{background:none;animation:none}
.rec:is([data-type="flow"],[data-type="sequence"],[data-type="diagram"]):has(>summary.jf):has(>.rbody>figure>.fl)::before{content:none}
.rec:is([data-type="flow"],[data-type="sequence"],[data-type="diagram"]):has(>summary.jf)>.rbody>figure>.fl{outline:2px solid var(--brand-pink);outline-offset:-1px}}
@keyframes jf-tint{0%,40%{background-color:var(--blue-tint)}100%{background-color:transparent}}
@media print{.nav-note{display:none!important}}
`;

/**
 * Page script. Needs NAV_JS, main, wirePage, revealRecord, findRec, flashOnly, say, reducedMotion, setApprovedOnly
 * and approvedOnly in scope; trailGo, trailSync, whyOn and focusAsk are used when the page has them.
 */
export const NAV_SCRIPT = `
// What the current history entry points at: a record, a section, a trail entry or a comment. One at a time.
let navT={r:null,s:null,t:null,a:null};
// The address as this script last wrote or read it: a hashchange that carries the same one is its own echo.
let navSeen=location.hash;
let navAskWait=null;
const navNote=document.getElementById("nav-note");
let navNoteT=0,navNoteArmed=false;
function navTell(text){
  if(!navNote){say(text);return;}
  clearTimeout(navNoteT);navNote.classList.remove("nn-out");
  navNote.hidden=false;
  const t=navNote.querySelector(".nn-t");if(t)t.textContent=text;
  // The page's own settling (a load, a restore) is let through: the next scroll after 400ms closes it.
  navNoteArmed=false;navNoteT=setTimeout(()=>{navNoteArmed=true;},400);
}
// Fades out (150ms; at once under reduced motion), then leaves the tree.
function navQuiet(){
  if(!navNote||navNote.hidden)return;
  clearTimeout(navNoteT);navNoteArmed=false;
  if(reducedMotion()){navNote.hidden=true;return;}
  navNote.classList.add("nn-out");
  navNoteT=setTimeout(()=>{navNote.hidden=true;navNote.classList.remove("nn-out");},160);
}
addEventListener("scroll",()=>{if(navNote&&!navNote.hidden&&navNoteArmed)navQuiet();},{passive:true});
if(navNote)navNote.addEventListener("click",(e)=>{if(e.target.closest(".nn-x"))navQuiet();});
function navState(){
  return {why:typeof whyOn==="function"&&whyOn(),r:navT.r,s:navT.s,t:navT.t,a:navT.a};
}
// push: a jump adds a history entry; anything else (a view toggle) rewrites the one the reader is on.
function navWrite(push){
  const h=navBuild(navState());
  if(h===location.hash){navSeen=h;if(!push)try{history.replaceState({n:1},"",h);}catch(e){}return false;}
  navSeen=h;
  // The entry is marked as written here (navApply).
  try{if(push)history.pushState({n:1},"",h);else history.replaceState({n:1},"",h);}
  catch(e){try{location.hash=h;}catch(_){}}
  return true;
}
function navTarget(k,v,push){
  navT={r:null,s:null,t:null,a:null};
  if(k)navT[k]=v;
  // A trail jump (trailGo) comes through here, the rail's row for the trail included.
  if(k==="t")navHold(document.getElementById(v));
  navQuiet();
  navWrite(push!==false);
}
// A jump glides only when its target is within 2 viewports (F4): a long smooth scroll was still under way 2s later. Farther, it lands at once and
// the arrival mark carries the continuity. Reduced motion and the first load always land at once.
function navGlide(el,instant){
  if(instant||reducedMotion())return false;
  const r=el.getBoundingClientRect(),vh=innerHeight||800;
  return Math.abs(r.top+r.height/2-vh/2)<=2*vh;
}
// A record: revealed (its folds, its sources chip and the approved-only filter give way), opened, scrolled to, focused and flashed.
// Returns the record, or null when the doc has no such record: then nothing moves.
function navShow(id,instant){
  const rec=revealRecord(id);
  if(!rec)return null;
  let p=rec.parentElement?rec.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  rec.open=true;
  rec.scrollIntoView({behavior:navGlide(rec,instant)?"smooth":"auto",block:"center"});
  const s=[...rec.children].find(c=>c.tagName==="SUMMARY");if(s){navMark(s);s.focus({preventScroll:true});}
  flashOnly(rec);
  // The rail and the crumb name the record's own section until the reader scrolls (render.ts spyHoldOn).
  navHold(rec);
  return rec;
}
// Every jump replaces what the rail and the crumb hold (R4-2): a jump made while an earlier one still holds them (its glide not yet settled, so the hold
// is not armed for release) used to be read as that jump's own scroll, and the old section stayed marked after the page had moved on. A target outside
// the sections (the why view, a plain anchor) clears the hold and gives the mark back to the spy.
function navHold(el){if(typeof spyHoldOn==="function")spyHoldOn(el&&el.closest?el.closest(".doc-section,#trail"):null);}
// The arrival mark (F3): one record at a time, kept until the reader's next click or scroll. The jump's own scroll is let through until it has been
// quiet for 250ms; a wheel, a touch move or a scroll key clears it at once.
let navMarked=null,navMarkArmed=false,navMarkT=0;
function navMarkOff(){if(!navMarked)return;navMarked.classList.remove("jf");navMarked=null;clearTimeout(navMarkT);}
function navMarkWait(){clearTimeout(navMarkT);navMarkT=setTimeout(()=>{navMarkArmed=true;},250);}
function navMark(s){navMarkOff();navMarked=s;navMarkArmed=false;s.classList.add("jf","jd");s.addEventListener("blur",()=>s.classList.remove("jd"),{once:true});navMarkWait();}
addEventListener("scroll",()=>{if(!navMarked)return;if(navMarkArmed)navMarkOff();else navMarkWait();},{passive:true});
for(const ev of ["pointerdown","wheel","touchmove"])addEventListener(ev,navMarkOff,{passive:true});
addEventListener("keydown",(e)=>{if(/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key))navMarkOff();});
function navSecEl(id){return [...main.querySelectorAll(".doc-section")].find(s=>s.getAttribute("data-section")===id)||null;}
function navSection(id,instant){
  const sec=navSecEl(id);
  if(!sec)return null;
  // A section the approved-only filter emptied gives way to the jump, like a record a jump lands on.
  if(sec.hidden&&approvedOnly())setApprovedOnly(false);
  sec.scrollIntoView({behavior:navGlide(sec,instant)?"smooth":"auto",block:"start"});
  const h=sec.querySelector("h2");
  if(h){h.setAttribute("tabindex","-1");h.focus({preventScroll:true});}
  navHold(sec);
  return sec;
}
function navTrailEl(id){
  const el=document.getElementById(id);
  return el&&(id==="trail"||(el.closest&&el.closest("#trail,#why")))?el:null;
}
// Set once the comments have been read: from then on an address that names a comment is answered at once.
let navAsksIn=false;
function navAsks(){
  navAsksIn=true;
  if(!navAskWait)return;
  const id=navAskWait;navAskWait=null;
  if(typeof focusAsk==="function"&&document.getElementById("q-"+id))focusAsk(id,true);
  else navTell("That comment is not in this doc");
}
// Reads the address and makes the page match it. Run at load, and whenever Back, Forward or a typed address changes it.
function navApply(initial){
  const st=navParse(location.hash);
  navSeen=location.hash;
  navQuiet();
  let note="",keep=false;
  if(initial)wirePage();
  else if(typeof trailSync==="function")trailSync();
  navT={r:st.r,s:st.s,t:st.t,a:st.a};
  // A reload would put the scroll back where it was after this script has moved it to the target. For this load the
  // page places itself; once loaded the browser's own restoring is back on, for Back and Forward.
  if(initial&&(st.r||st.s||st.t||st.a)){
    try{history.scrollRestoration="manual";addEventListener("load",()=>setTimeout(()=>{try{history.scrollRestoration="auto";}catch(e){}},0));}catch(e){}
  }
  if(st.r){
    if(!navShow(st.r,initial)){note="That record is not in this doc";keep=true;}
  }else if(st.s){
    if(!navSection(st.s,initial)){note="That section is not in this doc";keep=true;}
  }else if(st.t){
    if(typeof trailGo==="function"&&navTrailEl(st.t)){navHold(navTrailEl(st.t));trailGo(st.t,true);}else{note="That entry is not in this doc";keep=true;}
  }else if(!initial)navHold(null);
  if(st.a){
    if(typeof focusAsk==="function"&&document.getElementById("q-"+st.a))focusAsk(st.a,true);
    // Comments arrive after the page: the jump waits for them (navAsks).
    // On an open page they are already here: a comment that is not among them is not coming, so say so now.
    else{navAskWait=st.a;if(navAsksIn)navAsks();}
  }
  // An address that points at nothing is left as typed, so the reader can see and fix it. Any other is put in the one form.
  if(!keep&&location.hash)navWrite(false);
  if(note)navTell(note);
}
function navOnHash(){if(location.hash===navSeen)return;try{navApply(false);}catch(e){}}
addEventListener("popstate",navOnHash);
addEventListener("hashchange",navOnHash);
`;
