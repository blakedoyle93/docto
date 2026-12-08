// The one Menu, a floating Docto logo at the bottom right of the page (like a site's chat launcher; it opens upward): View (the level for the whole doc, where the page has no row of its own for it), Share (copy a
// link that opens in one lens), Jump to, Contradictions, Why we chose this, the asks, the author's own items and the
// theme. A button, a popover of plain buttons and links, Esc and arrow keys, focus back on the button, and nothing in a
// closed popover reachable by Tab. The popover is fixed over the page, so opening it moves nothing. Design: DESIGN.md "Header".
import { logoUse } from "./logo.js";
import { MARK_ID, NAME } from "./brand.js";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface ShareOption { lens: string; label: string; depth: string }

/** Share, inside the Menu: a button that opens its three options inline (like Jump to). Every option copies one link: this page plus #lens=..&depth=.. */
export function shareHtml(options: ShareOption[]): string {
  const items = options.map((o) => `<button type="button" class="hm-i keep" data-share="${escapeHtml(o.lens)}" data-depth="${escapeHtml(o.depth)}">${escapeHtml(o.label)}</button>`).join("");
  return (
    `<div class="hm-share" id="share"><button type="button" class="hm-i keep hm-share-btn" id="share-btn" aria-expanded="false" aria-controls="share-pop">Share</button>` +
    `<div class="hm-share-pop" id="share-pop" role="group" aria-label="Copy a link" hidden>` +
    `<p class="hm-h">Copy link that opens as</p>${items}<p class="hm-note" id="share-note" hidden></p>` +
    `<p class="hm-say" id="share-say" role="status" aria-live="polite"></p>` +
    `<div class="hm-share-fb" id="share-fb" hidden><label for="share-url">Copy this link (Ctrl+C or Cmd+C)</label><input type="text" id="share-url" readonly spellcheck="false"></div>` +
    `</div></div>`
  );
}

export interface MenuParts {
  /** The detail level for the whole doc (already HTML), for a page with no row of its own for it. */
  view?: string;
  share: string;
  contra: string;
  why: string;
  /** The author's own items: Guided steps, New doc, Record graph. */
  author?: boolean;
}

/** The one Menu. Every page has it; what is in it depends on the page. Items keep the ids they had before they moved in here. */
export function menuHtml(p: MenuParts): string {
  return (
    `<div class="hm-host hm-more launcher" id="more" data-up><button type="button" class="hm-btn hm-more-btn launcher-btn" id="more-btn" aria-label="${NAME} menu" aria-expanded="false" aria-controls="more-pop"><span class="mark lc-i" aria-hidden="true">${logoUse(MARK_ID, 40)}</span></button>` +
    `<div class="hm-pop hm-more-pop" id="more-pop" role="group" aria-label="Menu" hidden>` +
    (p.view ?? "") + p.share +
    `<div class="jump" id="jump"><button type="button" class="hm-i keep jump-b" id="jump-b" aria-expanded="false" aria-controls="jump-pop">Jump to</button>` +
    `<div class="jump-pop" id="jump-pop" role="navigation" aria-label="Sections" hidden><ol id="jump-list"></ol></div></div>` +
    p.contra + p.why +
    (p.author
      ? `<button type="button" class="hm-i" id="mi-undo" hidden>Undo last change</button>` +
        `<button type="button" class="hm-i" id="mi-guide">Guided steps</button>` +
        `<button type="button" class="hm-i" id="mi-new" aria-expanded="false" aria-controls="au-bar">New doc</button>` +
        `<button type="button" class="hm-i" id="mi-record">Record</button>` +
        `<button type="button" class="hm-i" id="mi-voice">Voice note</button>` +
        `<button type="button" class="hm-i" id="mi-graph" aria-expanded="false" aria-controls="graph-panel" hidden>Record graph</button>`
      : "") +
    `<button type="button" class="hm-i theme-btn" id="theme">Dark</button>` +
    `</div></div>`
  );
}

/** The detail level for the whole document, the one place it is chosen where a page has no row of its own. In the Menu. */
export function menuViewHtml(levels: string): string {
  return `<div class="view" id="view"><div class="doc-depth" role="group" aria-label="Detail level for the whole document"><span class="dd-l">Show</span><span class="dd-b">${levels}</span></div></div>`;
}

export const CHROME_CSS = `
.hm-host{position:relative}
.hm-pop{position:fixed;z-index:8;left:0;top:0;display:block;min-width:200px;width:max-content;max-width:calc(100vw - 16px);overflow-y:auto;overscroll-behavior:contain;padding:6px 0;background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow);font:500 var(--t2)/1.3 var(--sans)}
.hm-pop[hidden]{display:none}
.hm-more-pop{width:280px}
/* The launcher: the Docto mark, fixed bottom right (clear of the safe area), above the page and below every panel, toast and popover. The popover opens upward from it. The page gets room at its foot so nothing is read under it. */
:root{--launch:56px;--lift:0px}
body{padding-bottom:calc(var(--launch) + 2*var(--s4) + env(safe-area-inset-bottom,0px))}
.launcher{position:fixed;z-index:6;right:max(var(--s4),env(safe-area-inset-right,0px));bottom:max(var(--s4),env(safe-area-inset-bottom,0px))}
/* The mark alone: no border, fill or shadow on the button. A 2px paper edge keeps its pixels readable over text, then one soft ground shadow. Float, hop and hover use translate, rotate, scale and transform, so they never fight. */
.launcher-btn{display:flex;align-items:center;justify-content:center;position:relative;width:var(--launch);height:var(--launch);padding:0;border:0;border-radius:var(--r);background:none;color:var(--ink);box-shadow:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.launcher-btn:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
.launcher-btn .lc-i{display:block;width:44px;height:44px;transform-origin:50% 88%;
  filter:drop-shadow(2px 0 0 var(--paper)) drop-shadow(-2px 0 0 var(--paper)) drop-shadow(0 2px 0 var(--paper)) drop-shadow(0 -2px 0 var(--paper)) drop-shadow(0 6px 6px rgb(20 26 56 / .22));
  transition:transform 220ms cubic-bezier(.34,1.56,.64,1);
  animation:lc-float 6s ease-in-out infinite,lc-hop 24s linear infinite}
.launcher-btn .lc-i svg{display:block;width:100%;height:100%}
@keyframes lc-float{0%,100%{translate:0 0;rotate:-1.5deg}50%{translate:0 -4px;rotate:1.5deg}}
/* A 24s loop; the hop is the last 1.1s. */
@keyframes lc-hop{0%,95.4%{scale:1 1}96.2%{scale:1.08 .9}97.4%{scale:.94 1.1}98.6%{scale:1.04 .96}100%{scale:1 1}}
.launcher-btn:focus-visible .lc-i{transform:scale(1.18) rotate(-6deg);animation-play-state:paused}
.launcher-btn:active .lc-i{transform:scale(.94);transition-duration:90ms;transition-timing-function:ease-out}
.launcher-btn::before,.launcher-btn::after{content:"";position:absolute;opacity:0;pointer-events:none;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%)}
.launcher-btn::before{width:12px;height:12px;top:-2px;right:0;background:var(--brand-pink)}
.launcher-btn::after{width:8px;height:8px;top:10px;left:-2px;background:var(--brand)}
.launcher-btn:focus-visible::before{animation:lc-spark 620ms cubic-bezier(.16,1,.3,1) 60ms 1 both}
.launcher-btn:focus-visible::after{animation:lc-spark 520ms cubic-bezier(.16,1,.3,1) 200ms 1 both}
@media (hover:hover){
.launcher-btn:hover .lc-i{transform:scale(1.18) rotate(-6deg);animation-play-state:paused}
.launcher-btn:hover::before{animation:lc-spark 620ms cubic-bezier(.16,1,.3,1) 60ms 1 both}
.launcher-btn:hover::after{animation:lc-spark 520ms cubic-bezier(.16,1,.3,1) 200ms 1 both}}
@keyframes lc-spark{0%{opacity:0;transform:scale(0) rotate(0)}35%{opacity:1;transform:scale(1.15) rotate(45deg)}60%{opacity:1;transform:scale(.9) rotate(70deg)}100%{opacity:0;transform:scale(0) rotate(90deg)}}
/* Open: the mark holds still and slightly large, no sparkles. */
.launcher-btn[aria-expanded="true"] .lc-i{animation:none;transform:scale(1.1) rotate(0)}
.launcher-btn[aria-expanded="true"]::before,.launcher-btn[aria-expanded="true"]::after{animation:none;opacity:0}
@media (max-width:699px){:root{--lift:calc(var(--launch) + var(--s3) + env(safe-area-inset-bottom,0px))}
.launcher-btn .lc-i{width:36px;height:36px}
/* Phone tuck: while the page scrolls down the mark slides 55% off the right edge, back 400ms after it stops or at once on scroll up (chrome script sets data-tuck). */
.launcher{transition:translate 180ms var(--ease),opacity 180ms var(--ease)}
.launcher[data-tuck]{translate:55% 0;opacity:.7}}
@media (prefers-reduced-motion:reduce){
.launcher-btn .lc-i{animation:none;transition:none}
.launcher-btn:hover .lc-i,.launcher-btn:focus-visible .lc-i{transform:none}
.launcher-btn:hover::before,.launcher-btn:focus-visible::before,.launcher-btn:hover::after,.launcher-btn:focus-visible::after{animation:none;opacity:1}
.launcher-btn[aria-expanded="true"] .lc-i{transform:none}
.launcher,.launcher[data-tuck]{transition:none;translate:none;opacity:1}}
.hm-btn:hover,.hm-btn[aria-expanded="true"]{color:var(--ink)}
.hm-note{margin:0;padding:2px 14px 6px 0;color:var(--graphite);font-size:var(--t1);line-height:1.3}
.hm-h{margin:0;padding:6px 14px 4px 0;color:var(--graphite);font-size:var(--t1)}
.hm-i,.hm-more-pop .contra-btn,.hm-more-pop .why-btn,.hm-more-pop .asks-btn,.hm-more-pop .theme-btn{display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;min-height:44px;margin:0;padding:4px 14px;border:0;border-radius:0;background:none;color:var(--ink);font:500 var(--t2)/1.3 var(--sans);letter-spacing:0;text-align:left;text-decoration:none;cursor:pointer;box-sizing:border-box}
.hm-more-pop button:hover,.hm-more-pop a:hover{background:var(--brand-tint);color:var(--ink)}
.hm-i:focus-visible,.hm-pop a:focus-visible,.hm-more-pop button:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.hm-more-pop [aria-expanded="true"]:not(.jump-b):not(.hm-share-btn),.hm-more-pop [aria-pressed="true"]{background:none;color:var(--ink);font-weight:700}
.hm-more-pop [aria-expanded="true"]:not(.jump-b):not(.hm-share-btn):not(.why-btn)::after,.hm-more-pop [aria-pressed="true"]:not(.why-btn):not([data-level])::after{content:"On";margin-left:auto;color:var(--ink);font:700 var(--t1)/1 var(--sans)}
.jump-b::after,.hm-share-btn::after{content:"+";margin-left:auto;color:var(--graphite)}
.jump-b[aria-expanded="true"]::after,.hm-share-btn[aria-expanded="true"]::after{content:"\\2212"}
.hm-more-pop .jump-pop,.hm-more-pop .hm-share-pop{position:static;width:auto;max-height:none;padding:0 0 4px 14px;border-left:2px solid var(--hair);margin-left:14px;box-shadow:none;background:none;overflow:visible}
.hm-more-pop .jump-pop ol{margin:0;padding:0;list-style:none}
.hm-more-pop .jump a{padding:4px 12px}
.hm-more-pop .jump.nosec{display:none}
.hm-more-pop .why-c{margin-left:auto}
.hm-more-pop .why-btn[aria-pressed="true"] .why-c{display:none}
.hm-more-pop .view{padding:6px 14px 8px;border-bottom:1px solid var(--hair);margin-bottom:6px}
.hm-more-pop .view .doc-depth{flex-wrap:wrap;padding:0}
.hm-more-pop .view button,.hm-more-pop .view .dd-l{white-space:nowrap;overflow-wrap:normal;word-break:keep-all}
.hm-more-pop .view .dd-b{padding:0;gap:2px;background:none}
.hm-more-pop .view .dd-b button{min-height:44px;min-width:56px;background:var(--brand-tint)}
.hm-more-pop .view .dd-b button[aria-pressed="true"]{background:var(--surface)}
.hm-more-pop .view .dd-b button::before{inset:0}
.hm-more-pop .view button:not([data-level]):hover{background:var(--brand);color:var(--paper)}
.why-back{margin-left:auto}
.hm-say{margin:0;padding:6px 14px 6px 0;min-height:calc(1.3em + 12px);color:var(--ink);font-weight:700;font-size:var(--t1)}
.hm-share-fb{display:grid;gap:4px;padding:0 14px 8px 0}
.hm-share-fb label{font-size:var(--t1);color:var(--graphite)}
.hm-share-fb input{min-height:44px;padding:0 8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1 var(--sans)}
.btn-primary{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.btn-primary:hover{background:var(--brand);border-color:var(--brand);color:var(--paper)}
.bar-br{display:none}
html[data-author] .graph-panel:not([open]){display:none}
html[data-author] .graph-panel{scroll-margin-top:var(--bar-h,80px)}
html[data-author] .au-bar{scroll-margin-top:var(--bar-h,80px)}
/* The author's bar keeps Add record, so on a phone it is two short rows in reading order: wordmark and lens, then Add record and the Menu. */
@media (max-width:699px){
html[data-author] .bar-in{flex-wrap:wrap;height:auto;padding-top:6px;padding-bottom:6px;gap:6px 8px}
html[data-author] .tools{display:contents}
html[data-author] .brand{margin-right:0}
html[data-author] .bar-br{display:block;flex:0 0 100%;height:0}
.hm-pop{max-width:calc(100vw - 16px)}
}
@media (max-width:359px){.hm-more-pop{width:min(280px,calc(100vw - 16px))}.hm-more-pop .view .dd-l{display:none}.hm-more-pop .view .doc-depth button{padding:0 10px}}
@media (forced-colors:active){.launcher-btn::before,.launcher-btn::after{display:none}.launcher-btn .lc-i{filter:none}.launcher-btn:focus-visible{outline-color:CanvasText}.launcher-btn[aria-expanded="true"]{outline:2px solid CanvasText}.review-btn{border-color:CanvasText;color:CanvasText}}
@media print{.hm-host,.bar-br,.why-back{display:none!important}body{padding-bottom:0!important}}
`;

/** Needs main, root and the page's own say/jump pieces in scope. Safe to run where there is no Share or More. */
export const CHROME_SCRIPT = `
const chPops=[];
function chShown(el){
  if(el.hidden)return false;
  for(let p=el.parentElement;p;p=p.parentElement)if(p.hidden)return false;
  return typeof el.getClientRects!=="function"||el.getClientRects().length>0;
}
function chItems(pop){return [...pop.querySelectorAll("button,a[href]")].filter(chShown);}
// One popover: its button, its list, and what closing it puts back.
function chPop(host){
  const btn=host&&host.querySelector(".hm-btn"),pop=host&&host.querySelector(".hm-pop");
  if(!btn||!pop)return null;
  const api={host:host,btn:btn,pop:pop,open:false,onOpen:null,onClose:null};
  function place(){
    const r=btn.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight||innerHeight||600,pad=8,up=host.hasAttribute("data-up");
    pop.style.maxHeight=Math.max(120,(up?r.top:vh-r.bottom)-6-pad)+"px";
    const w=pop.offsetWidth;
    let x=Math.min(r.right-w,vw-pad-w);if(x<pad)x=pad;
    pop.style.left=x+"px";
    // From the launcher the popover opens upward: its foot sits 6px over the button.
    if(up){pop.style.top="auto";pop.style.bottom=Math.round(vh-r.top+6)+"px";}
    else{pop.style.bottom="";pop.style.top=Math.round(r.bottom+6)+"px";}
  }
  api.place=place;
  api.show=(focusFirst)=>{
    chPops.forEach(p=>{if(p!==api)p.close(false);});
    pop.hidden=false;api.open=true;btn.setAttribute("aria-expanded","true");
    if(api.onOpen)api.onOpen();
    place();
    if(focusFirst){const it=chItems(pop)[0];if(it)it.focus();}
  };
  api.close=(back)=>{
    if(!api.open)return;
    pop.hidden=true;api.open=false;btn.setAttribute("aria-expanded","false");
    if(api.onClose)api.onClose();
    if(back)btn.focus();
  };
  // Opened from the keyboard, focus goes to the first item; opened with a pointer, it stays on the button.
  let kb=false;
  btn.addEventListener("keydown",(e)=>{kb=e.key==="Enter"||e.key===" ";});
  btn.addEventListener("pointerdown",()=>{kb=false;});
  btn.addEventListener("click",(e)=>{const k=kb||e.detail===0;kb=false;if(api.open)api.close(false);else api.show(k);});
  host.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"&&api.open){e.preventDefault();e.stopPropagation();api.close(true);return;}
    if(e.target===btn){if(e.key==="ArrowDown"){e.preventDefault();if(!api.open)api.show(true);else{const it=chItems(pop)[0];if(it)it.focus();}}return;}
    if(!api.open)return;
    if(e.key==="Tab"){api.close(true);return;}
    // A text field in the popover keeps its own arrow, Home and End keys.
    if(e.target&&e.target.tagName==="INPUT")return;
    const its=chItems(pop);if(!its.length)return;
    const i=its.indexOf(document.activeElement);let to=-1;
    if(e.key==="ArrowDown")to=(i+1)%its.length;
    else if(e.key==="ArrowUp")to=i<=0?its.length-1:i-1;
    else if(e.key==="Home")to=0;
    else if(e.key==="End")to=its.length-1;
    if(to>=0){e.preventDefault();its[to].focus();}
  });
  // A choice closes the popover and puts focus back, unless the choice moved it somewhere on purpose.
  pop.addEventListener("click",(e)=>{
    const t=e.target.closest&&e.target.closest("button,a[href]");
    if(!t||t.classList.contains("keep"))return;
    api.close(false);
    {const a=document.activeElement;if(a&&a!==document.body&&pop.contains(a))btn.focus();}
    setTimeout(()=>{const a=document.activeElement;if(!a||a===document.body||pop.contains(a))btn.focus();},0);
  });
  chPops.push(api);
  return api;
}
document.addEventListener("click",(e)=>{chPops.forEach(p=>{if(p.open&&!p.host.contains(e.target))p.close(false);});});
addEventListener("resize",()=>{chPops.forEach(p=>{if(p.open)p.place();});});
// The sticky header's height, for what hangs from it on a phone, and the hairline it gets once the page has moved under it.
function chBar(){const b=document.querySelector(".bar");if(b)root.style.setProperty("--bar-h",Math.round(b.getBoundingClientRect().height)+"px");}
function chStuck(){const b=document.querySelector(".bar");if(b)b.classList.toggle("stuck",(typeof scrollY==="number"?scrollY:0)>0);}
chBar();chStuck();addEventListener("resize",chBar);addEventListener("scroll",chStuck,{passive:true});
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(chBar);

// The one Menu: Share, Jump to, the doc's own buttons and (on the author's page) the author's items. The buttons that moved in keep their own panels and their own wiring.
const chMore=chPop(document.getElementById("more"));
if(chMore){
  const jb=document.getElementById("jump-b"),jp=document.getElementById("jump-pop"),graphI=document.getElementById("mi-graph");
  const sb=document.getElementById("share-btn"),sp=document.getElementById("share-pop");
  // A moved button that closed with its panel puts focus back on the button; while the menu is shut that is the Menu.
  for(const id of ["contra-btn","why-btn","asks-btn"]){
    const el=document.getElementById(id);if(!el)continue;
    const own=el.focus.bind(el);
    el.focus=(o)=>{if(chMore.open)own(o);else chMore.btn.focus(o);};
  }
  jb.addEventListener("click",()=>{const on=jp.hidden;jp.hidden=!on;jb.setAttribute("aria-expanded",String(on));chMore.place();});
  // Share: one link per lens, opened inline. The address is this page's, the lens and level are the ones the link opens at.
  const say=document.getElementById("share-say"),fb=document.getElementById("share-fb"),url=document.getElementById("share-url");
  const note=document.getElementById("share-note");
  function shareClear(){say.textContent="";fb.hidden=true;url.value="";}
  // This page's address with no query and the lens and level the link opens at.
  function linkFor(b){
    let base=location.href.split("#")[0];
    try{const u=new URL(location.href);u.search="";u.hash="";base=u.href;}catch(e){}
    return base+"#lens="+encodeURIComponent(b.dataset.share)+"&depth="+encodeURIComponent(b.dataset.depth);
  }
  // A file or a loopback address opens nowhere else; the author's page is the author view, not what a reader gets.
  function placeNote(){
    const h=location.hostname,local=location.href.indexOf("file:")===0||h==="localhost"||/\\.localhost$/.test(h)||h==="[::1]"||h==="::1"||h==="[::]"||h==="::"||h==="0.0.0.0"||/^127\\./.test(h);
    const au=root.hasAttribute("data-author");
    const t=au?"This opens the author page and only works on this computer. To send a reader link, share the built page.":local?"This link only opens on this computer.":"";
    note.textContent=t;note.hidden=!t;
  }
  sb.addEventListener("click",()=>{const on=sp.hidden;sp.hidden=!on;sb.setAttribute("aria-expanded",String(on));if(on)placeNote();else shareClear();chMore.place();});
  chMore.onClose=()=>{jp.hidden=true;jb.setAttribute("aria-expanded","false");sp.hidden=true;sb.setAttribute("aria-expanded","false");shareClear();};
  // The Clipboard API where the page may use it; else a text field the link is selected in and copied from.
  function copyText(text,done){
    const live=()=>chMore.open&&!sp.hidden;
    const field=()=>{
      if(!live())return;
      url.value=text;fb.hidden=false;chMore.place();
      let ok=false;
      try{url.focus();url.select();url.setSelectionRange(0,text.length);ok=!!document.execCommand("copy");}catch(e){}
      if(ok){fb.hidden=true;chMore.place();}
      done(ok);
    };
    if(typeof navigator!=="undefined"&&navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
      let p;try{p=navigator.clipboard.writeText(text);}catch(e){field();return;}
      if(p&&typeof p.then==="function")p.then(()=>{if(live())done(true);},field);else done(true);
    }else field();
  }
  sp.addEventListener("click",(e)=>{
    const b=e.target.closest&&e.target.closest("[data-share]");if(!b)return;
    const what=b.textContent;
    say.textContent="";
    copyText(linkFor(b),(ok)=>{
      say.textContent=ok?"Link copied: "+what:"";
      if(ok)b.focus();
    });
  });
  const graphOf=()=>main.querySelector(".graph-panel");
  chMore.onOpen=()=>{const g=graphOf();if(graphI){graphI.hidden=!g;if(g){if(!g.id)g.id="graph-panel";graphI.setAttribute("aria-expanded",String(g.open));}}};
  // A redrawn page takes an open panel (and the focus in it) away: focus goes back to the Menu.
  let inPanel=false,opener=null;
  document.addEventListener("focusin",(e)=>{
    inPanel=!!(e.target.closest&&e.target.closest(".au-bar,.graph-panel"));
    // The button that opened the panel the focus is in: the Menu.
    opener=chMore.btn;
  });
  const lost=()=>setTimeout(()=>{const a=document.activeElement;if(inPanel&&(!a||a===document.body)){inPanel=false;(opener||chMore.btn).focus();}},0);
  addEventListener("hashchange",lost);addEventListener("popstate",lost);
  if(graphI)graphI.addEventListener("click",()=>{
    const g=graphOf();if(!g)return;
    g.open=!g.open;
    if(g.open){g.scrollIntoView({block:"start"});const s=g.querySelector("summary");if(s)s.focus({preventScroll:true});}
  });
  document.getElementById("jump-list").addEventListener("click",()=>{chMore.close(false);});
  // Phone tuck: the mark steps aside while the page scrolls down (CSS moves it under 700px), comes back at once on scroll up and 400ms after the scrolling stops. Never while the menu is open.
  {let ly=typeof scrollY==="number"?scrollY:0,tt=0;
    const back=()=>{clearTimeout(tt);chMore.host.removeAttribute("data-tuck");};
    addEventListener("scroll",()=>{
      const y=scrollY,d=y-ly;ly=y;
      if(innerWidth>=700||chMore.open){back();return;}
      if(d>0&&y>0){chMore.host.setAttribute("data-tuck","");clearTimeout(tt);tt=setTimeout(back,400);}
      else if(d<0)back();
    },{passive:true});
    chMore.btn.addEventListener("click",back);}
}
`;
