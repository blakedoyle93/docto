// Where the reader is, in the address: lens, detail level and the thing last jumped to. Every in-doc jump writes it
// and adds a history entry, so Back and Forward work and a copied address opens the same view on another machine.
//   #lens=eng&depth=detail&r=<record id>     (also s=<section id>, t=<trail entry>, a=<comment id>, view=why)
// The old form #rec-<id> is still read. Nothing here is stored: with storage blocked the address alone carries the view.

/** Reading and writing the address. Plain JS, no DOM: shared by the page script and the tests. */
export const NAV_JS = `
const NAV_LEVELS={summary:1,detail:1,all:1},NAV_KEYS={r:1,s:1,t:1,a:1},NAV_MAX=4096;
const navOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function navParse(hash){
  const out={lens:null,depth:null,why:false,r:null,s:null,t:null,a:null};
  let h=String(hash||"");if(h.charAt(0)==="#")h=h.slice(1);
  if(!h||h.length>NAV_MAX)return out;
  const dec=(v)=>{try{return decodeURIComponent(v);}catch(e){return null;}};
  if(h.indexOf("rec-")===0&&h.indexOf("=")<0){const id=dec(h.slice(4));if(id)out.r=id;return out;}
  for(const part of h.split("&")){
    const i=part.indexOf("=");if(i<1)continue;
    const k=part.slice(0,i),v=dec(part.slice(i+1));
    if(v===null||v==="")continue;
    if(k==="lens")out.lens=v;
    else if(k==="depth"){if(navOwn(NAV_LEVELS,v))out.depth=v;}
    else if(k==="view")out.why=v==="why";
    else if(navOwn(NAV_KEYS,k))out[k]=v;
  }
  return out;
}
function navBuild(st){
  const p=["lens="+encodeURIComponent(st.lens)];
  if(st.depth&&navOwn(NAV_LEVELS,st.depth))p.push("depth="+st.depth);
  if(st.why)p.push("view=why");
  for(const k of ["r","s","t","a"])if(st[k])p.push(k+"="+encodeURIComponent(st[k]));
  return "#"+p.join("&");
}
`;

/** The note a jump that goes nowhere leaves on the page. */
export function navNoteHtml(): string {
  return `<p class="nav-note" id="nav-note" role="status" hidden><span class="nn-t"></span><button type="button" class="nn-x" id="nav-note-x">Dismiss</button></p>`;
}

export const NAV_CSS = `
.nav-note{position:fixed;z-index:9;left:50%;bottom:calc(20px + var(--lift,0px));transform:translateX(-50%);display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100vw - 2*var(--pad));margin:0;padding:6px 6px 6px 16px;border:1px solid var(--ink);border-radius:var(--r);background:var(--ink);color:var(--paper);font:500 var(--t2)/1.4 var(--sans);box-shadow:var(--shadow)}
.nn-t{min-width:0}
.nn-x{flex:none;min-height:44px;min-width:44px;padding:0 12px;border:1px solid var(--paper);border-radius:var(--r);background:transparent;color:var(--paper);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer}
.doc-section>.sec-head>h2:focus{outline:none}
.doc-section>.sec-head>h2:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
@media print{.nav-note{display:none!important}}
`;

/**
 * Page script. Needs NAV_JS, main, LENSES, LABELS, applyLens, revealRecord, findRec, flashOnly, say, reducedMotion,
 * navDepth, depthFromLink and depthRefresh (DEPTH_STATE_JS) in scope; trailGo, trailSync, whyOn and focusAsk are used when the page has them.
 */
export const NAV_SCRIPT = `
// What the current history entry points at: a record, a section, a trail entry or a comment. One at a time.
let navT={r:null,s:null,t:null,a:null};
// The address as this script last wrote or read it: a hashchange that carries the same one is its own echo.
let navSeen=location.hash;
let navAskWait=null;
const navNote=document.getElementById("nav-note");
function navTell(text){
  if(!navNote){say(text);return;}
  navNote.hidden=false;
  const t=navNote.querySelector(".nn-t");if(t)t.textContent=text;
}
function navQuiet(){if(navNote)navNote.hidden=true;}
if(navNote)navNote.addEventListener("click",(e)=>{if(e.target.closest(".nn-x"))navQuiet();});
function navState(){
  return {lens:main.dataset.lens||LENSES[0],depth:navDepth(),why:typeof whyOn==="function"&&whyOn(),r:navT.r,s:navT.s,t:navT.t,a:navT.a};
}
// push: a jump adds a history entry; anything else (a depth click, a view toggle) rewrites the one the reader is on.
function navWrite(push){
  const h=navBuild(navState());
  if(h===location.hash){navSeen=h;if(!push)try{history.replaceState({n:1},"",h);}catch(e){}return false;}
  navSeen=h;
  // The entry is marked as written here: going back to it keeps the level the reader has now (navApply).
  try{if(push)history.pushState({n:1},"",h);else history.replaceState({n:1},"",h);}
  catch(e){try{location.hash=h;}catch(_){}}
  return true;
}
// After the reader's own change of level: a record the address named that the new level hides is no longer the
// place, and an address that kept it would raise the section again when opened.
function navTrim(){
  if(!navT.r)return;
  const rec=findRec(navT.r);
  if(!rec||rec.closest("[hidden]"))navT.r=null;
}
function navTarget(k,v,push){
  navT={r:null,s:null,t:null,a:null};
  if(k)navT[k]=v;
  navQuiet();
  navWrite(push!==false);
}
// The lens control: a new entry, so Back returns to the lens the reader came from.
function navLens(l){
  if(!LENSES.includes(l))return;
  navT={r:null,s:null,t:null,a:null};navQuiet();
  if(main.dataset.lens!==l)applyLens(l);
  navWrite(true);
}
// A record: revealed (depth, lens and the approved-only filter all give way), opened, scrolled to, focused and flashed.
// Returns the record, or null when the doc has no such record: then nothing moves.
function navShow(id,instant){
  const rec=revealRecord(id);
  if(!rec)return null;
  let p=rec.parentElement?rec.parentElement.closest("details"):null;
  while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
  rec.open=true;
  rec.scrollIntoView({behavior:instant||reducedMotion()?"auto":"smooth",block:"center"});
  const s=[...rec.children].find(c=>c.tagName==="SUMMARY");if(s)s.focus({preventScroll:true});
  flashOnly(rec);
  return rec;
}
function navSecEl(id){return [...main.querySelectorAll(".doc-section")].find(s=>s.getAttribute("data-section")===id)||null;}
function navSection(id,instant){
  const sec=navSecEl(id);
  if(!sec)return null;
  // A section the detail level empties is raised for this visit, like a record a jump lands on.
  if(sec.hidden){raised[id]="all";applyDepth(sec);syncDoc();buildJump();graphDepth();readSync();}
  sec.scrollIntoView({behavior:instant||reducedMotion()?"auto":"smooth",block:"start"});
  const h=sec.querySelector("h2");
  if(h){h.setAttribute("tabindex","-1");h.focus({preventScroll:true});}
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
  let lens=st.lens&&LENSES.includes(st.lens)?st.lens:null;
  if(st.lens&&!lens)note="There is no \\""+String(st.lens).slice(0,40)+"\\" pull. Showing "+LABELS[LENSES[0]]+".";
  // A page built with --lens opens there when the address names no lens; a level the reader saved still wins over the lens's own.
  if(!lens&&!st.lens&&initial){
    const dl=main.getAttribute("data-default-lens");
    if(dl&&LENSES.includes(dl)){
      lens=dl;
      const saved=validLevel(docLevel)||Object.keys(levels).some(k=>validLevel(levels[k]));
      if(!st.depth&&!saved)depthFromLink(dl==="po"?"summary":"detail");
    }
  }
  if(!lens)lens=LENSES[0];
  // A level in the address is taken at load and from an address the reader typed or was sent. Going Back to an entry
  // this page wrote keeps the level the reader has since chosen: Back is about place, not about undoing a choice.
  let mine=false;try{mine=!initial&&!!history.state&&history.state.n===1;}catch(e){}
  const depthMoved=!mine&&!!st.depth&&st.depth!==navDepth();
  if(depthMoved)depthFromLink(st.depth);
  if(initial||lens!==main.dataset.lens)applyLens(lens);
  else{if(depthMoved)depthRefresh();if(typeof trailSync==="function")trailSync();}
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
    if(typeof trailGo==="function"&&navTrailEl(st.t))trailGo(st.t,true);else{note="That entry is not in this doc";keep=true;}
  }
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
