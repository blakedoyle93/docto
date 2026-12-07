// What was still open from the accessibility pass (user testing E2 m16, m17, m19 and P2 m7): a way past the header
// for a keyboard, names that say which record a control belongs to, and controls a finger can hit on a phone.

/** First thing in the page: one Tab from the address bar, then Enter, and the reader is in the doc. */
export const SKIP_HTML = `<a class="skip" href="#doc">Skip to the doc</a>`;

export const A11Y_CSS = `
.skip{position:absolute;left:8px;top:-80px;z-index:20;display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:2px solid var(--blue);border-radius:var(--r);background:var(--paper);color:var(--ink);font:700 var(--t2)/1 var(--sans);text-decoration:none}
.skip:focus{top:8px}
#doc:focus,#why:focus,#trail:focus{outline:none}
/* The sticky bar must not cover what has focus: a scroll to a focused control, a link or an arrow-key walk stops below it (--bar-h is measured by the page script). */
html{scroll-padding-top:calc(var(--bar-h,72px) + 8px)}
/* A phone, or any screen a finger is used on: every control is at least 44px on the side a finger comes at it from. */
@media (max-width:699px),(pointer:coarse){
.hops-alt>summary,.ch-data>summary{display:flex;align-items:center;min-height:44px;min-width:44px;width:max-content;max-width:100%;padding:0}
.hops li{min-height:44px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}
.hop-link{min-height:44px;min-width:44px}
.conns>summary{min-height:44px}
.conns li{padding:0}
.conns li>a{display:inline-block;padding:13px 0}
.tr-to>a,.tr-from>a{display:inline-block;padding:4px 0;min-height:44px;box-sizing:border-box}
.ref-ticket,.ref-github{min-height:44px;display:inline-flex;align-items:center}
.opt-t,.tr-open,.chg,.tl-toggle,.mock-skip{position:relative}
.opt-t,.cf-t{display:inline-block;padding:12px 0}
.mock-skip{display:inline-block;padding:17px 0}
.tr-open{display:inline-flex;align-items:center;min-height:44px}
.chg{min-height:44px}
.tl-toggle{min-height:44px;min-width:44px}
.el-dot::before{inset:-8px}
.el-n::before{content:"";position:absolute;inset:-11px}
/* The step dots show where playback is. On a phone they are not something to press: the arrows beside them are. */
.pb-dot{pointer-events:none}
}
`;

/** Page script. Needs `main`. The skip link moves focus as well as the scroll, so the next Tab is inside the doc. */
export const A11Y_SCRIPT = `
(()=>{
  const skip=document.querySelector("a.skip");
  if(!skip)return;
  skip.addEventListener("click",(e)=>{
    e.preventDefault();
    // What is on screen: the doc, or the Why view while it is on (decisions-view.ts keeps the href right).
    const to=document.querySelector(skip.getAttribute("href"))||main;
    to.setAttribute("tabindex","-1");
    to.focus({preventScroll:true});
    to.scrollIntoView({block:"start"});
  });
})();
`;
