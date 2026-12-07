// The header's two small menus: Share (copy a link that opens in one lens) and, in the author's page, More (what used to
// crowd the top bar). Both are one pattern: a button, a popover of plain buttons and links, Esc and arrow keys, focus
// back on the button, and nothing in a closed popover reachable by Tab. The popover is fixed over the page, so opening
// it moves nothing. Design: DESIGN.md "Header".
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface ShareOption { lens: string; label: string; depth: string }

/** The Share control: a button and its popover. Every option copies one link: this page plus #lens=..&depth=.. */
export function shareHtml(options: ShareOption[]): string {
  const items = options.map((o) => `<button type="button" class="hm-i keep" data-share="${escapeHtml(o.lens)}" data-depth="${escapeHtml(o.depth)}">${escapeHtml(o.label)}</button>`).join("");
  return (
    `<div class="hm-host hm-share" id="share"><button type="button" class="btn hm-btn hm-share-btn" id="share-btn" aria-expanded="false" aria-controls="share-pop">Share</button>` +
    `<div class="hm-pop hm-share-pop" id="share-pop" role="group" aria-label="Copy a link" hidden>` +
    `<p class="hm-h">Copy link that opens as</p>${items}<p class="hm-note" id="share-note" hidden></p>` +
    `<p class="hm-say" id="share-say" role="status" aria-live="polite"></p>` +
    `<div class="hm-share-fb" id="share-fb" hidden><label for="share-url">Copy this link (Ctrl+C or Cmd+C)</label><input type="text" id="share-url" readonly spellcheck="false"></div>` +
    `</div></div>`
  );
}

/** The author's More menu. `contra` and `why` are the existing header buttons' markup (empty when the doc has none). */
export function moreHtml(contra: string, why: string): string {
  return (
    `<div class="hm-host hm-more" id="more"><button type="button" class="btn hm-btn hm-more-btn" id="more-btn" aria-expanded="false" aria-controls="more-pop">More</button>` +
    `<div class="hm-pop hm-more-pop" id="more-pop" role="group" aria-label="More" hidden>` +
    `<div class="jump" id="jump"><button type="button" class="hm-i keep jump-b" id="jump-b" aria-expanded="false" aria-controls="jump-pop">Jump to</button>` +
    `<div class="jump-pop" id="jump-pop" role="navigation" aria-label="Sections" hidden><ol id="jump-list"></ol></div></div>` +
    contra + why +
    `<button type="button" class="hm-i" id="mi-guide">Guided steps</button>` +
    `<button type="button" class="hm-i" id="mi-new" aria-expanded="false" aria-controls="au-bar">New doc</button>` +
    `<button type="button" class="hm-i" id="mi-graph" aria-expanded="false" aria-controls="graph-panel" hidden>Record graph</button>` +
    `<button type="button" class="hm-i theme-btn" id="theme">Dark</button>` +
    `</div></div>`
  );
}

/** The author's View control: the detail level for the whole document, the one place it is chosen. */
export function authorViewHtml(levels: string): string {
  return `<details class="view" id="view"><summary class="btn view-btn">View</summary><div class="view-pop"><div class="doc-depth" role="group" aria-label="Detail level for the whole document"><span class="dd-l">Show</span>${levels}</div></div></details>`;
}

export const CHROME_CSS = `
.hm-host{position:relative}
.hm-pop{position:fixed;z-index:8;left:0;top:0;display:block;min-width:200px;width:max-content;max-width:calc(100vw - 16px);overflow-y:auto;overscroll-behavior:contain;padding:6px 0;background:var(--paper);border:1px solid var(--ink);border-radius:var(--r);box-shadow:var(--shadow);font:500 var(--t2)/1.3 var(--sans)}
.hm-pop[hidden]{display:none}
.hm-share-pop{width:280px}
.hm-btn:hover,.hm-btn[aria-expanded="true"]{background:var(--brand-tint);color:var(--ink)}
.hm-note{margin:0;padding:2px 14px 6px;color:var(--graphite);font-size:var(--t1);line-height:1.3}
.hm-h{margin:0;padding:6px 14px 4px;color:var(--graphite);font-size:var(--t1)}
.hm-i,.hm-more-pop .contra-btn,.hm-more-pop .why-btn,.hm-more-pop .asks-btn,.hm-more-pop .theme-btn{display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;min-height:44px;margin:0;padding:4px 14px;border:0;border-radius:0;background:none;color:var(--ink);font:500 var(--t2)/1.3 var(--sans);letter-spacing:0;text-align:left;text-decoration:none;cursor:pointer;box-sizing:border-box}
.hm-more-pop button:hover,.hm-more-pop a:hover,.hm-share-pop button:hover{background:var(--brand-tint);color:var(--ink)}
.hm-i:focus-visible,.hm-pop a:focus-visible,.hm-more-pop button:focus-visible{outline:2px solid var(--brand-pink);outline-offset:-2px}
.hm-more-pop [aria-expanded="true"]:not(.jump-b),.hm-more-pop [aria-pressed="true"]{background:none;color:var(--ink);font-weight:700}
.hm-more-pop [aria-expanded="true"]:not(.jump-b):not(.why-btn)::after,.hm-more-pop [aria-pressed="true"]:not(.why-btn)::after{content:"On";margin-left:auto;color:var(--ink);font:700 var(--t1)/1 var(--sans)}
.jump-b::after{content:"+";margin-left:auto;color:var(--graphite)}
.jump-b[aria-expanded="true"]::after{content:"\\2212"}
.hm-more-pop .jump-pop{position:static;width:auto;max-height:none;padding:0 0 4px 14px;border-left:3px solid var(--hair);margin-left:14px;box-shadow:none;background:none;overflow:visible}
.hm-more-pop .jump-pop ol{margin:0;padding:0;list-style:none}
.hm-more-pop .jump a{padding:4px 12px}
.hm-more-pop .jump.nosec{display:none}
.hm-more-pop .why-c{margin-left:auto}
.hm-more-pop .why-btn[aria-pressed="true"] .why-c{display:none}
.why-back{margin-left:auto}
.hm-say{margin:0;padding:6px 14px;min-height:calc(1.3em + 12px);color:var(--ink);font-weight:700;font-size:var(--t1)}
.hm-share-fb{display:grid;gap:4px;padding:0 14px 8px}
.hm-share-fb label{font-size:var(--t1);color:var(--graphite)}
.hm-share-fb input{min-height:44px;padding:0 8px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);color:var(--ink);font:400 var(--t2)/1 var(--sans)}
.btn-primary{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.btn-primary:hover{background:var(--brand);border-color:var(--brand);color:var(--paper)}
.bar-br{display:none}
body[data-simple] .view>summary{border-color:var(--graphite);color:var(--ink)}
html[data-author] .bar-in{gap:8px 12px}
html[data-author] .bar .lens legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);float:none}
html[data-author] .view{position:relative}
html[data-author] .view>summary{white-space:nowrap;list-style:none;border-color:var(--graphite);color:var(--ink);font-weight:500}
html[data-author] .view>summary:hover,html[data-author] .view[open]>summary{background:var(--brand-tint);color:var(--ink)}
html[data-author] .lens input:checked+label{background:var(--brand-tint);color:var(--ink);box-shadow:inset 0 -2px 0 var(--brand)}
html[data-author] .view>summary::-webkit-details-marker{display:none}
html[data-author] .view-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:7;display:grid;gap:10px;width:max-content;max-width:calc(100vw - 2*var(--pad));padding:12px;background:var(--paper);border:1px solid var(--hair);border-radius:8px;box-shadow:var(--shadow)}
html[data-author] .view-pop .doc-depth{flex-wrap:nowrap;padding:0}
html[data-author] .view-pop button,html[data-author] .view-pop .dd-l{white-space:nowrap;overflow-wrap:normal;word-break:keep-all}
html[data-author] .graph-panel:not([open]){display:none}
html[data-author] .graph-panel{scroll-margin-top:var(--bar-h,80px)}
html[data-author] .au-bar{scroll-margin-top:var(--bar-h,80px)}
@media (max-width:699px){
.hm-share-btn,.hm-more-btn,html[data-author] .bar .btn{padding:0 10px;min-width:0}
html[data-author] .bar-in{flex-wrap:wrap;gap:6px 8px}
html[data-author] .tools{display:contents}
html[data-author] .wm{display:none}
html[data-author] .brand{padding:0;border:0}
html[data-author] .bar-br{display:block;flex:0 0 100%;height:0}
html[data-author] #top-add{flex:1 1 0}
html[data-author] .view{position:static}
html[data-author] .view-pop{position:fixed;left:var(--pad);right:var(--pad);top:calc(var(--bar-h,60px) + 4px);width:auto}
.hm-pop{max-width:calc(100vw - 16px)}
}
@media (max-width:479px){html:not([data-author]) body:not([data-simple]) .wm{display:none}}
@media (max-width:379px){html body[data-simple] .bar-in{gap:4px}html body[data-simple] .bar .btn{padding:0 6px}html[data-author] .bar-in{gap:6px 4px}html[data-author] .view-pop .dd-l{display:none}html[data-author] .view-pop{padding:8px}html[data-author] .view-pop .doc-depth button{padding:0 10px}}
@media print{.hm-host,.bar-br,.why-back{display:none!important}}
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
    const r=btn.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=innerHeight||600,pad=8;
    pop.style.maxHeight=Math.max(120,vh-r.bottom-6-pad)+"px";
    const w=pop.offsetWidth;
    let x=Math.min(r.right-w,vw-pad-w);if(x<pad)x=pad;
    pop.style.left=x+"px";pop.style.top=Math.round(r.bottom+6)+"px";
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
// The sticky header's height, for what hangs from it on a phone.
function chBar(){const b=document.querySelector(".bar");if(b)root.style.setProperty("--bar-h",Math.round(b.getBoundingClientRect().height)+"px");}
chBar();addEventListener("resize",chBar);
if(document.fonts&&document.fonts.ready&&typeof document.fonts.ready.then==="function")document.fonts.ready.then(chBar);

// Share: one link per lens. The address is this page's, the lens and level are the ones the link opens at.
const chShare=chPop(document.getElementById("share"));
if(chShare){
  const say=document.getElementById("share-say"),fb=document.getElementById("share-fb"),url=document.getElementById("share-url");
  const note=document.getElementById("share-note");
  chShare.onClose=()=>{say.textContent="";fb.hidden=true;url.value="";};
  // This page's address with no query and the lens and level the link opens at.
  function linkFor(b){
    let base=location.href.split("#")[0];
    try{const u=new URL(location.href);u.search="";u.hash="";base=u.href;}catch(e){}
    return base+"#lens="+encodeURIComponent(b.dataset.share)+"&depth="+encodeURIComponent(b.dataset.depth);
  }
  // A file or a loopback address opens nowhere else; the author's page is the author view, not what a reader gets.
  function placeNote(){
    const h=location.hostname,local=location.href.indexOf("file:")===0||h==="localhost"||/\.localhost$/.test(h)||h==="[::1]"||h==="::1"||h==="[::]"||h==="::"||h==="0.0.0.0"||/^127\./.test(h);
    const au=root.hasAttribute("data-author");
    const t=au?"This opens the author page and only works on this computer. To send a reader link, share the built page.":local?"This link only opens on this computer.":"";
    note.textContent=t;note.hidden=!t;
  }
  chShare.onOpen=()=>{url.value="";fb.hidden=true;placeNote();};
  // The Clipboard API where the page may use it; else a text field the link is selected in and copied from.
  function copyText(text,done){
    const field=()=>{
      if(!chShare.open)return;
      url.value=text;fb.hidden=false;chShare.place();
      let ok=false;
      try{url.focus();url.select();url.setSelectionRange(0,text.length);ok=!!document.execCommand("copy");}catch(e){}
      if(ok){fb.hidden=true;chShare.place();}
      done(ok);
    };
    if(typeof navigator!=="undefined"&&navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
      let p;try{p=navigator.clipboard.writeText(text);}catch(e){field();return;}
      if(p&&typeof p.then==="function")p.then(()=>{if(chShare.open)done(true);},field);else done(true);
    }else field();
  }
  chShare.pop.addEventListener("click",(e)=>{
    const b=e.target.closest&&e.target.closest("[data-share]");if(!b)return;
    const what=b.textContent;
    say.textContent="";
    copyText(linkFor(b),(ok)=>{
      say.textContent=ok?"Link copied: "+what:"";
      if(ok)b.focus();
    });
  });
}

// More (the author's page): the buttons that moved in keep their own panels and their own wiring.
const chMore=chPop(document.getElementById("more"));
if(chMore){
  const jb=document.getElementById("jump-b"),jp=document.getElementById("jump-pop"),graphI=document.getElementById("mi-graph");
  // A moved button that closed with its panel puts focus back on the button; while the menu is shut that is More.
  for(const id of ["contra-btn","why-btn","asks-btn"]){
    const el=document.getElementById(id);if(!el)continue;
    const own=el.focus.bind(el);
    el.focus=(o)=>{if(chMore.open)own(o);else chMore.btn.focus(o);};
  }
  jb.addEventListener("click",()=>{const on=jp.hidden;jp.hidden=!on;jb.setAttribute("aria-expanded",String(on));chMore.place();});
  chMore.onClose=()=>{jp.hidden=true;jb.setAttribute("aria-expanded","false");};
  const graphOf=()=>main.querySelector(".graph-panel");
  chMore.onOpen=()=>{const g=graphOf();graphI.hidden=!g;if(g){if(!g.id)g.id="graph-panel";graphI.setAttribute("aria-expanded",String(g.open));}};
  // A redrawn page takes an open panel (and the focus in it) away: focus goes back to More.
  let inPanel=false,opener=null;
  document.addEventListener("focusin",(e)=>{
    inPanel=!!(e.target.closest&&e.target.closest(".au-bar,.graph-panel"));
    // The button that opened the panel the focus is in: Add record when it is the one pressed, else More.
    const top=document.getElementById("top-add");
    opener=e.target.closest&&e.target.closest(".au-bar")&&top&&top.getAttribute("aria-expanded")==="true"?top:chMore.btn;
  });
  const lost=()=>setTimeout(()=>{const a=document.activeElement;if(inPanel&&(!a||a===document.body)){inPanel=false;(opener||chMore.btn).focus();}},0);
  addEventListener("hashchange",lost);addEventListener("popstate",lost);
  graphI.addEventListener("click",()=>{
    const g=graphOf();if(!g)return;
    g.open=!g.open;
    if(g.open){g.scrollIntoView({block:"start"});const s=g.querySelector("summary");if(s)s.focus({preventScroll:true});}
  });
  document.getElementById("jump-list").addEventListener("click",()=>{chMore.close(false);});
}
`;
