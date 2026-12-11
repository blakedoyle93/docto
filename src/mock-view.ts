// Mock viewer: sandboxed iframe (allow-scripts, no same-origin) holding every screen, plus a press-trace panel.
// Parent trusts only messages whose source is the frame, and only ids it already knows from the parsed mock.
import { randomBytes } from "node:crypto";
import type { DocRecord } from "./records.js";
import { externalSends, screenLabel, type MockData, type MockTrace } from "./mock.js";
import { flowSteps, playbackHtml, stepsFoldHtml } from "./playback.js";
import { elAttrs, type ElementRef } from "./elements.js";
import { FLOW_CSS, FLOW_SCRIPT, flowListHtml, flowSvg } from "./flow-view.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FRAME_CSS = `
:root{color-scheme:light;--paper:#FBFBFA;--ink:#141A38;--soft:#565A72;--blue:#1D2B53;--ring:#D83F8B;--hair:#141A3847}
html[data-theme="dark"]{color-scheme:dark;--paper:#111835;--ink:#F2EEE6;--soft:#AEB3CE;--blue:#A9B9F0;--ring:#FF8DB6;--hair:#F2EEE64D}
*{box-sizing:border-box}
body{margin:0;padding:16px;background:var(--paper);color:var(--ink);font:16px/1.45 system-ui,sans-serif}
h1{font-size:22px;margin:0 0 12px}h2{font-size:18px}h3,h4{font-size:16px}
section[hidden]{display:none}
label{display:block;margin:0 0 10px;font-size:14px}
input,textarea,select{display:block;width:100%;margin-top:4px;padding:8px 10px;font:inherit;color:inherit;background:transparent;border:1px solid var(--soft);border-radius:2px}
button{font:inherit;padding:9px 14px;color:var(--paper);background:var(--blue);border:0;border-radius:2px;cursor:pointer;min-height:40px}
a{color:var(--blue)}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--hair);padding:6px 8px;text-align:left}
:focus-visible{outline:2px solid var(--ring);outline-offset:2px}`;

/** Runs inside the frame, nonced. Posts only {k:"go"|"sends"|"h"|"esc"}. */
function bootstrap(start: string): string {
  return `(function(){
var last=null;
function post(m){parent.postMessage(m,"*");}
function size(){post({k:"h",px:document.documentElement.scrollHeight});}
function show(id,move){
  var secs=document.querySelectorAll("section[data-s]"),cur=null;
  for(var i=0;i<secs.length;i++){var on=secs[i].getAttribute("data-s")===id;secs[i].hidden=!on;if(on)cur=secs[i];}
  if(cur)scrollTo(0,0);
  if(cur&&move){var h=cur.querySelector("h1");if(h){h.tabIndex=-1;h.focus({preventScroll:true});}post({k:"go",screen:id});}
  size();
}
document.addEventListener("click",function(e){
  var t=e.target.closest&&e.target.closest("[data-go],[data-sends]");if(!t)return;
  e.preventDefault();last=t;
  var s=t.getAttribute("data-sends"),g=t.getAttribute("data-go");
  if(g)show(g,true);
  if(s)post({k:"sends",id:s});
});
document.addEventListener("keydown",function(e){if(e.key==="Escape")post({k:"esc"});});
addEventListener("message",function(e){
  if(e.source!==parent)return;var d=e.data;if(!d)return;
  if(d.k==="theme")document.documentElement.setAttribute("data-theme",d.dark?"dark":"light");
  if(d.k==="refocus"&&last&&!last.closest("[hidden]"))last.focus();
  if(d.k==="show"&&typeof d.screen==="string"&&document.querySelector('section[data-s="'+CSS.escape(d.screen)+'"]'))show(d.screen,false);
});
new ResizeObserver(size).observe(document.body);
show(${JSON.stringify(start)},false);
})();`;
}

/** The one script a mock frame runs. The page's Content-Security-Policy names it by hash: a srcdoc frame inherits that policy. */
export const frameScript = (mock: MockData): string => bootstrap(mock.start);

export function frameDoc(mock: MockData, nonce: string): string {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'`;
  const secs = mock.screens.map((s) => `<section data-s="${esc(s.id)}" hidden>${s.html}</section>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${FRAME_CSS}</style></head><body>${secs}<script nonce="${nonce}">${bootstrap(mock.start)}</script></body></html>`;
}

/** Light-only copy of the frame styles for the flat print view: :root becomes :host, body becomes the wrapper. */
const FLAT_CSS = FRAME_CSS.replace(/html\[data-theme="dark"\]\{[^}]*\}\n/, "").replace(":root{", ":host{display:block;").replace("body{margin:0;padding:16px;", ".s{margin:0;padding:16px;");

/** Print and static-export fallback: every screen flat, one after another, each captioned with its id. wireMocks moves each template into a shadow root, which keeps a screen's <style> from leaking into the page. Screens never run script here. */
function flatHtml(m: MockData): string {
  return (
    `<div class="mock-flat">` +
    m.screens
      .map((sc) => `<figure class="mock-flat-screen"><figcaption>Screen: ${esc(sc.id)}${sc.id === m.start ? " (start)" : ""}</figcaption><div class="mock-flat-shadow"><template data-flat><style>${FLAT_CSS}</style><div class="s">${sc.html}</div></template></div></figure>`)
      .join("") +
    `</div>`
  );
}

/** The words on the button that opens a trace (its `data-sends`), so the panel can say what was pressed. Null when no button says. */
export function pressLabel(m: MockData, id: string): string | null {
  const q = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<button\\b[^>]*\\bdata-sends=(?:"${q}"|'${q}')[^>]*>([\\s\\S]*?)</button>`, "i");
  for (const sc of m.screens) {
    const hit = re.exec(sc.html);
    if (!hit) continue;
    const text = (hit[1] as string).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    if (text) return text.length > 60 ? `${text.slice(0, 59)}\u2026` : text;
  }
  return null;
}

export const TRACE_PREFIX = "What happens when you press: ";
export const TRACE_FALLBACK = "What happens when this is pressed";

function traceHtml(r: DocRecord, t: MockTrace, m: MockData): string {
  const f = t.flow;
  const label = pressLabel(m, t.id);
  const title = label ? TRACE_PREFIX + label : TRACE_FALLBACK;
  // Drawing, the payload on the hop being walked, Play and the step buttons (src/playback.ts, as a flow record has), then the list.
  return `<template data-trace="${esc(t.id)}"${label ? ` data-title="${esc(label)}"` : ""}>${flowSvg(f, title, "trace-" + t.id)}<p class="mock-payload" aria-hidden="true" hidden></p>${playbackHtml(flowSteps(f), "flow", title)}${flowListHtml(f)}</template>`;
}

/**
 * A mock, live: the framed app, drawn the same wherever the page is read. Under it the live caption says the step, then
 * the step list folds to one closed "Steps · N" row (a flow's markup, src/playback.ts; P4), open in print and with script
 * off. The title row says the caption, so the figcaption is kept for a screen reader (and as the Skip mock target) only.
 */
export function mockHtml(r: DocRecord, elements?: Map<string, ElementRef>): string {
  const m = r.mock!;
  const nonce = randomBytes(12).toString("base64");
  const cap = esc(r.caption ?? "");
  const device = m.device ?? "phone";
  const n = m.screens.length;
  const labels = m.screens.map(screenLabel);
  const at = Math.max(0, m.screens.findIndex((x) => x.id === m.start));
  const steps = m.screens
    .map((sc, i) => {
      // The li is the screen's part but not a tab stop (cell: pointed at, never walked to): the step button inside it is the one stop,
      // and c on that button comments on the screen (elements.ts). A focusable li around a button was a second, unlabelled stop.
      const part = elements?.get(`screen ${sc.id}`);
      return `<li${elAttrs(part, { cell: true })}><button type="button" class="mock-step"${part ? ' aria-keyshortcuts="c"' : ""} data-i="${i}" data-s="${esc(sc.id)}"${i === at ? ' aria-current="step"' : ""}><span class="mock-step-n">${i + 1}</span>${esc(labels[i] as string)}</button></li>`;
    })
    .join("");
  const dev = (d: string, name: string) => `<button type="button" class="mock-dev" data-d="${d}" aria-pressed="${device === d}">${name}</button>`;
  return (
    `<figure class="mock" data-mock="${esc(r.id)}" data-diagrams="${esc(externalSends(m).join(" "))}" data-device="${device}" data-start="${esc(m.start)}" data-cap="${cap}">` +
    `<div class="mock-bar"><span class="mock-badge">Mock, not built</span><span class="mock-tools"><span class="mock-seg" role="group" aria-label="Screen size">${dev("phone", "Phone")}${dev("desktop", "Desktop")}</span>` +
    `<button type="button" class="mock-present" aria-pressed="false" hidden>Present</button>` +
    `<a class="mock-skip" href="#after-${esc(r.id)}">Skip mock</a></span></div>` +
    `<div class="mock-device"><div class="mock-bezel"><div class="mock-screen">` +
    `<iframe class="mock-frame" sandbox="allow-scripts" title="${cap}. Mock, step ${at + 1} of ${n}: ${esc(labels[at] as string)}" referrerpolicy="no-referrer" srcdoc="${esc(frameDoc(m, nonce))}"></iframe>` +
    `</div></div></div>` +
    `<p class="mock-live" aria-live="polite"><b>Step ${at + 1} of ${n}</b> ${esc(labels[at] as string)}</p>` +
    stepsFoldHtml(n, `<ol class="mock-steps" aria-label="Steps of this mock">${steps}</ol>`) +
    `<div class="mock-trace" role="region" aria-label="What happens when pressed" hidden tabindex="-1">` +
    `<div class="mock-trace-head"><b class="mock-trace-title"></b><button type="button" class="mock-trace-close">Close</button></div>` +
    `<div class="mock-trace-body"></div></div>` +
    m.traces.map((t) => traceHtml(r, t, m)).join("") +
    flatHtml(m) +
    `<figcaption class="vh" id="after-${esc(r.id)}">${cap}</figcaption></figure>`
  );
}

/** The drawn records that need the wide measure: a section holding one of these does not put its mock beside the text. */
const DRAWN = `:is([data-type="flow"],[data-type="sequence"],[data-type="diagram"],[data-type="chart"],[data-type="schema"])`;
/**
 * A section whose live mock goes beside the text: no other drawn record is in it. With a flow, a sequence, a diagram, a
 * chart or a schema in the section the side panel would hold those to the measure and cut them, so the mock stacks inline
 * where the author put it and they keep their width (review-CD-critic #3). Nor does a section with a second mock: both
 * stack in the prose column, so two phones never share a viewport, one stuck beside the other (R3-E, 2026-12-11).
 */
const SIDE = `.doc-section:has(>.rec[data-type="mock"]:not([hidden]) .mock):not(:has(>.rec${DRAWN}:not([hidden]))):not(:has(>.rec[data-type="mock"]:not([hidden]) ~ .rec[data-type="mock"]:not([hidden])))`;

export const MOCK_CSS = FLOW_CSS + `
.hops-alt{margin:10px 0 0}.hops-alt summary{cursor:pointer;color:var(--graphite);font:600 var(--t1)/1.6 var(--sans)}.hops-alt .hops{margin-top:8px}
.mock{margin:0}
.mock-flat{display:none}
@media print{
.mock-bar,.mock-device,.mock-live,.mock-trace{display:none!important}
.mock-flat{display:grid;gap:12px;margin:0 0 8px}
.mock-flat-screen{margin:0;break-inside:avoid}
.mock-flat-screen:not(:first-child){display:none}
.mock-flat-screen figcaption{font:600 var(--t2)/1.4 var(--sans);margin:0 0 4px}
.mock-flat-shadow{max-width:390px;border:1px solid var(--hair)}
.mock-steps{display:block}
.mock-step{display:block;width:auto;min-height:0;padding:2px 0;border:0}
}
.mock-bar{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 12px;margin:0 0 var(--s2);font:600 var(--t2)/1 var(--sans)}
/* Labels around the device are sentence case at the secondary size, no tracking (DESIGN.md: labels). "Mock, not built" is plain graphite words, no box. */
.mock-badge{color:var(--graphite)}
.mock-tools{display:flex;flex-wrap:wrap;align-items:center;gap:0 12px}
.mock-seg{display:inline-flex}
/* A phone has no Desktop: the script shows Phone under 700px (R6-8). */
@media (max-width:699px){.mock .mock-seg{display:none}}
.mock-dev,.mock-present{min-height:44px;min-width:44px;padding:0 12px;border:1px solid var(--graphite);margin-left:-1px;background:transparent;color:var(--ink);font:600 var(--t2)/1 var(--sans);cursor:pointer}
.mock-dev:first-child{margin-left:0}
.mock-present{margin-left:0}
/* The chosen size and Present when on: the schema's segmented pattern, a brand tint with a 3px brand rule and brand text (never the tint alone). */
.mock-dev:hover{background:var(--brand-tint)}
.mock-dev[aria-pressed="true"],.mock-present[aria-pressed="true"]{background:var(--brand-tint);color:var(--brand);box-shadow:inset 0 -3px 0 var(--brand)}
.mock-skip{display:inline-flex;align-items:center;min-height:44px;color:var(--blue)}
/* A keyboard skip link: seen only while it has focus, as "Skip to the doc" is. */
.mock-skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* The device: a bezel drawn in CSS, no image. Phone is 390 wide inside it and never wider than the column; desktop is a 1024 screen scaled to the panel. */
.mock-device{margin:0 auto;width:100%}
.mock[data-device="phone"] .mock-device{max-width:414px}
.mock-bezel{position:relative;padding:22px 10px 18px;border:2px solid var(--ink);border-radius:28px;background:var(--paper)}
.mock-bezel::before{content:"";position:absolute;top:8px;left:50%;width:48px;height:5px;margin-left:-24px;border-radius:var(--round);background:var(--ink)}
.mock[data-device="desktop"] .mock-bezel{padding:22px 0 0;border-radius:var(--r)}
.mock[data-device="desktop"] .mock-bezel::before{top:8px;left:10px;width:6px;height:6px;margin:0;border-radius:var(--round);background:var(--ink);box-shadow:12px 0 0 var(--ink),24px 0 0 var(--ink)}
.mock-screen{position:relative;overflow:hidden;border:1px solid var(--hair);background:var(--paper)}
.mock-frame{display:block;width:100%;height:320px;border:0;background:var(--paper);transform-origin:0 0}
.mock-live{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:var(--s3) 0 0;padding:10px 14px;min-height:44px;border-radius:8px;background:var(--blue-tint);color:var(--ink);font:500 var(--t2)/1.45 var(--sans)}
.mock-live b{flex:none;color:var(--graphite);font:600 var(--t2)/1.45 var(--sans);font-variant-numeric:lining-nums tabular-nums}
/* Hidden while the step list shows the current step: it stays the polite live region. */
.mock-live.vh{min-height:0;margin:0;padding:0}
.mock-steps{margin:var(--s2) 0 0;padding:0;list-style:none}
.mock-step{display:flex;align-items:baseline;gap:10px;width:100%;min-height:44px;padding:8px 4px 8px 12px;border:0;border-top:1px solid var(--hair);background:none;color:var(--ink);font:500 var(--t2)/1.4 var(--sans);text-align:left;cursor:pointer;overflow-wrap:anywhere}
.mock-step[aria-current="step"]{font-weight:700;box-shadow:inset 3px 0 0 var(--brand)}
.mock-step:hover{background:var(--brand-tint)}
.mock-step-n{flex:none;min-width:1.4em;color:var(--blue);font:700 var(--t1)/1.6 var(--sans);font-variant-numeric:lining-nums tabular-nums}
.mock-trace{margin:12px 0 0;padding:12px 14px;border:1px solid var(--hair);border-left:2px solid var(--blue);max-height:min(70dvh,560px);overflow:auto}
.mock-trace-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 8px}
.mock-trace-close,.hop-link{font:inherit;color:var(--blue);background:none;border:1px solid var(--hair);padding:2px 8px;cursor:pointer;min-height:32px}
.mock-trace-close{flex:none;min-height:44px;min-width:44px;white-space:nowrap}
.hop-link{border-color:var(--blue)}
.mock-payload{margin:8px 0 0;padding:4px 10px;max-width:100%;max-height:5.8em;overflow:hidden;overflow-wrap:anywhere;border:1px dashed var(--blue);color:var(--ink);font:600 var(--t2)/1.4 var(--sans)}
.mock-dot{fill:var(--blue);stroke:var(--paper);stroke-width:2;pointer-events:none}
.hops{margin:0;padding:0;list-style:none;display:grid;gap:8px}
.hops li{font-size:var(--t2)}
.hop-arrow{color:var(--graphite);margin:0 4px}
.hop-label{color:var(--graphite);font-style:italic}
.mock figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}
/* Beside the text: a section with a live mock is two columns, the prose on the measure and one left edge, the mock a sticky panel
   (fixed height, so opening a trace scrolls inside it and never makes the page taller). From 1200px: the prose keeps the measure and the one left edge, the panel starts after the gap and runs on past the rail to the page padding. Under 1200px everything stacks. */
@media (min-width:1200px){
${SIDE}{display:grid;grid-template-columns:minmax(0,var(--measure)) var(--gap) minmax(360px,1fr);column-gap:0;align-items:start;margin-right:calc(-1 * max(0px, (100vw - var(--lead) - var(--comp)) / 2 - var(--pad)))}
${SIDE}>*{grid-column:1}
${SIDE}>:is(.sec-head,.sec-empty,.dec-stub){grid-column:1/-1}
${SIDE}>.rec[data-type="mock"]{grid-column:3;grid-row:2/span 80;position:sticky;top:calc(var(--bar-h,64px) + var(--s4));max-height:calc(100dvh - var(--bar-h,64px) - 2 * var(--s4));overflow-y:auto;margin-bottom:0}
/* A panel taller than the window pins under the bar and scrolls on its own, so its top can sit beside any row of the prose (Blake, walkthrough 2026-12-09). At its end the wheel carries on into the page. */
${SIDE}>.rec[data-type="mock"][open]{--mock-h:clamp(360px,calc(100dvh - var(--bar-h,64px) - 400px),844px)}
${SIDE}>.rec[data-type="mock"] .mock-screen{height:var(--mock-h)}
${SIDE}>.rec[data-type="mock"] .mock-trace{max-height:none;overflow:visible}
/* Connections sit under the text here: the right gutter is the mock's. */
${SIDE}>.rec:not([data-type="mock"])>.rbody{display:block!important;max-width:var(--measure)}
/* A code block here stops at the measure and scrolls inside itself (it never runs under the mock); its edge fades are the page script's (data-ml / data-mr). */
${SIDE}>.rec:not([data-type="mock"]) .codeblock{width:auto!important;min-width:0!important;max-width:100%!important}
}
`;

/** Parent-side wiring, spliced into the viewer script after the ask script (uses its flashRecord). Doc text only ever goes in through textContent. */
export const MOCK_SCRIPT = FLOW_SCRIPT + `
const mockFrames=new Map(),mockNarrow=matchMedia("(max-width:699px)");
function mockTheme(){mockFrames.forEach((f,w)=>{try{w.postMessage({k:"theme",dark:isDark()},"*");}catch(e){}});}
function mockOpenClick(a,e){
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey)return;
  e.preventDefault();
  // One jump, one history entry (flashRecord writes it).
  flashRecord(a.dataset.openMock,null);
}
function mockSide(){return typeof matchMedia==="function"&&matchMedia("(min-width:1100px)").matches;}
// This mock is the one beside the text: wide enough, and its record is the sticky panel (a second mock in a section is not).
function mockSided(fig){const r=fig.closest(".rec");return mockSide()&&!!r&&getComputedStyle(r).position==="sticky";}
function mockBar(){const b=document.querySelector(".bar");if(b)document.documentElement.style.setProperty("--bar-h",Math.round(b.getBoundingClientRect().height)+"px");}
// A link in the text to a step of a mock: (#mock-id.3) or (#mock-id.screen-id). True when it was handled here.
function mockStepLink(ref){
  const dot=String(ref).indexOf(".");
  if(dot<1)return false;
  const id=ref.slice(0,dot),tok=ref.slice(dot+1);
  const rec=typeof revealRecord==="function"?revealRecord(id):findRec(id);
  const fig=rec?rec.querySelector("figure.mock"):null;
  // No live mock to move (Visual lens shows a stand-in): the jump goes to the record, as a link to it would.
  if(rec&&fig&&!fig._mock){flashRecord(id,null);return true;}
  if(!fig||!fig._mock){say("That step is not in this doc");return true;}
  const i=fig._mock.index(tok);
  if(i<0){say("That step is not in this mock");return true;}
  fig._mock.setStep(i,{});
  // The panel stays in view beside its own section; from another section it is brought on screen, nearest edge, no centring.
  const r=rec.getBoundingClientRect();
  if(r.bottom<0||r.top>innerHeight)rec.scrollIntoView({block:"nearest",behavior:reducedMotion()?"auto":"smooth"});
  return true;
}
// Present: the mock follows the text. Each opted-in mock moves to the step named by the link nearest the reading line.
let mockObs=null;
function mockPresentSync(){
  if(mockObs){mockObs.disconnect();mockObs=null;}
  const on=[...main.querySelectorAll("figure.mock")].filter(f=>f._mock&&f._mock.present());
  if(!on.length||typeof IntersectionObserver!=="function")return;
  const at=new Map();
  main.querySelectorAll(".rec:not([data-type='mock']) .body a[href^='#']").forEach(a=>{
    const h=a.getAttribute("href").slice(1),dot=h.indexOf(".");
    if(dot<1)return;
    const fig=on.find(f=>f.dataset.mock===h.slice(0,dot));if(!fig)return;
    const blk=a.closest("p,li,blockquote,td")||a.closest(".body");if(!blk)return;
    if(!at.has(blk))at.set(blk,{fig,tok:h.slice(dot+1)});
  });
  if(!at.size)return;
  mockObs=new IntersectionObserver(es=>{
    es.forEach(en=>{
      if(!en.isIntersecting)return;
      const x=at.get(en.target),i=x?x.fig._mock.index(x.tok):-1;
      if(i>=0&&x.fig._mock.current()!==i)x.fig._mock.setStep(i,{quiet:true});
    });
  },{rootMargin:"-35% 0px -55% 0px"});
  at.forEach((x,blk)=>mockObs.observe(blk));
}
// A dot walks the hop being played, and the hop's payload is shown beside the drawing. Reduced motion: the dot sits at the end of the hop.
function mockDots(body){
  const svg=body.querySelector("svg.fl-svg"),chip=body.querySelector(".mock-payload");
  if(!svg||typeof MutationObserver!=="function")return;
  let dot=null,raf=0,now=null;
  const place=(path,t)=>{const L=path.getTotalLength(),p=path.getPointAtLength(L*t);dot.setAttribute("cx",String(p.x));dot.setAttribute("cy",String(p.y));};
  const halt=()=>{if(raf){cancelAnimationFrame(raf);raf=0;}};
  const clear=()=>{halt();if(dot){dot.remove();dot=null;}if(chip){chip.hidden=true;chip.textContent="";}};
  const walk=(edge)=>{
    const path=edge.querySelector("path"),lab=edge.querySelector(".fl-elabel");
    if(chip){let t=lab?lab.textContent:"";t=t.replace(/[\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u206f\\ufeff]/g,"");chip.textContent=t.length>140?t.slice(0,139)+"…":t;chip.hidden=!t;}
    if(!path||typeof path.getTotalLength!=="function")return;
    if(!dot){dot=document.createElementNS("http://www.w3.org/2000/svg","circle");dot.setAttribute("r","6");dot.setAttribute("class","mock-dot");svg.appendChild(dot);}
    halt();
    if(reducedMotion()){place(path,1);return;}
    const t0=performance.now();
    const tick=(n)=>{const t=Math.min(1,(n-t0)/700);place(path,t);raf=t<1?requestAnimationFrame(tick):0;};
    place(path,0);raf=requestAnimationFrame(tick);
  };
  new MutationObserver(()=>{
    const e=svg.querySelector(".fl-edge.pb-now");
    if(e===now)return;
    now=e;
    if(e)walk(e);else clear();
  }).observe(svg,{attributes:true,subtree:true,attributeFilter:["class"]});
}
function wireMocks(){
  mockFrames.clear();mockBar();
  if(mockObs){mockObs.disconnect();mockObs=null;}
  main.querySelectorAll("a.mock-open").forEach(a=>a.addEventListener("click",e=>mockOpenClick(a,e)));
  main.querySelectorAll(".mock-flat-shadow").forEach(h=>{const t=h.querySelector("template[data-flat]");if(t&&!h.shadowRoot){h.attachShadow({mode:"open"}).appendChild(t.content.cloneNode(true));t.remove();}});
  const named=new Set();
  main.querySelectorAll(".rec:not([data-type='mock']) .body a[href^='#']").forEach(a=>{const h=a.getAttribute("href").slice(1),d=h.indexOf(".");if(d>0)named.add(h.slice(0,d));});
  main.querySelectorAll("figure.mock").forEach(fig=>{
    const frame=fig.querySelector("iframe.mock-frame");
    if(!frame)return;
    const panel=fig.querySelector(".mock-trace");
    const body=fig.querySelector(".mock-trace-body");
    const wrap=fig.querySelector(".mock-screen"),live=fig.querySelector(".mock-live"),present=fig.querySelector(".mock-present");
    const steps=[...fig.querySelectorAll(".mock-step")],ids=steps.map(b=>b.dataset.s);
    const known=new Set([...fig.querySelectorAll("template[data-trace]")].map(t=>t.dataset.trace));
    const diagrams=new Set((fig.dataset.diagrams||"").split(" ").filter(Boolean));
    const send=(m)=>frame.contentWindow&&frame.contentWindow.postMessage(m,"*");
    let cur=Math.max(0,ids.indexOf(fig.dataset.start)),contentH=320,chosen=fig.dataset.device==="desktop"?"desktop":"phone",device=chosen,on=false;
    // Sizes. Phone: the frame is as wide as the panel (never past 390). Desktop: a 1024 screen scaled to the panel. Beside the text the
    // screen has the height the panel gives it and scrolls inside; stacked it is as tall as the screen's own content.
    // Under 700px a desktop screen cannot be shown at size: the switch is hidden (CSS) and the mock shows Phone; a wider
    // window gets the chosen size back (R6-8).
    const layout=()=>{
      const d=mockNarrow.matches?"phone":chosen;
      if(d!==device){device=d;fig.dataset.device=d;fig.querySelectorAll(".mock-dev").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.d===d)));}
      const k=device==="desktop"?Math.min(1,wrap.clientWidth/1024):1;
      frame.style.width=device==="desktop"?"1024px":"100%";
      frame.style.transform=k<1?"scale("+k+")":"";
      if(mockSided(fig)){wrap.style.height="";frame.style.height=Math.round(wrap.clientHeight/k)+"px";}
      else{const h=Math.min(1200,Math.max(200,Math.ceil(contentH)+2));frame.style.height=h+"px";wrap.style.height=Math.ceil(h*k)+"px";}
    };
    let key="";
    new ResizeObserver(()=>{mockBar();const n=wrap.clientWidth+"x"+(mockSided(fig)?wrap.clientHeight:0);if(n!==key){key=n;layout();if(fig._presentSync)fig._presentSync();}}).observe(wrap);
    const hideTrace=()=>{
      if(panel.hidden)return;
      const p=body.querySelector(".pb-play");if(p&&p.getAttribute("aria-pressed")==="true")p.click();
      panel.hidden=true;
    };
    const label=(i)=>steps[i].lastChild.textContent;
    const setStep=(i,o)=>{
      if(!(i>=0&&i<ids.length))return;
      const changed=i!==cur;cur=i;
      steps.forEach((b,k)=>{if(k===i)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");});
      const n="Step "+(i+1)+" of "+ids.length;
      const bold=document.createElement("b");bold.textContent=n;
      // A step the text moved the mock to while scrolling is shown, not announced: the reader is already reading.
      if(o&&o.quiet){live.setAttribute("aria-live","off");live.replaceChildren(bold," "+label(i));setTimeout(()=>live.setAttribute("aria-live","polite"),60);}
      else live.replaceChildren(bold," "+label(i));
      frame.title=(fig.dataset.cap||"")+". Mock, "+n.toLowerCase()+": "+label(i);
      if(!(o&&o.fromFrame))send({k:"show",screen:ids[i]});
      if(changed)hideTrace();
    };
    steps.forEach((b,k)=>b.addEventListener("click",()=>setStep(k,{})));
    fig.querySelectorAll(".mock-dev").forEach(b=>b.addEventListener("click",()=>{
      chosen=b.dataset.d==="desktop"?"desktop":"phone";
      layout();
    }));
    if(present){
      // Present is offered only while the mock is beside the text and some text names one of its steps. A mock that stacks
      // (a narrow window, or a section with other drawn records) has nothing to follow: Present is hidden and off.
      const sync=()=>{const no=!named.has(fig.dataset.mock)||!mockSided(fig);if(present.hidden!==no)present.hidden=no;if(no&&on){on=false;present.setAttribute("aria-pressed","false");mockPresentSync();}};
      sync();fig._presentSync=sync;
      present.addEventListener("click",()=>{on=!on;present.setAttribute("aria-pressed",String(on));mockPresentSync();say(on?"Present on: the mock follows the text":"Present off");});
    }
    // Said now and again on load: a srcdoc frame often loads before this script runs, and then its load event has gone by
    // (it kept the light theme on a dark page, R6-8). A message sent before the frame's own page is up is dropped; load resends it.
    const hello=()=>{mockFrames.set(frame.contentWindow,frame);send({k:"theme",dark:isDark()});send({k:"show",screen:ids[cur]});layout();};
    frame.addEventListener("load",hello);hello();
    const close=()=>{if(panel.hidden)return;hideTrace();send({k:"refocus"});};
    fig.querySelector(".mock-trace-close").addEventListener("click",close);
    panel.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
    body.addEventListener("click",e=>{const b=e.target.closest("[data-jump]");if(b)flashRecord(b.dataset.jump,b);});
    fig._mock={frame,known,present:()=>on,current:()=>cur,setStep,index:(t)=>{const i=ids.indexOf(t);return /^[1-9][0-9]{0,2}$/.test(t)?(Number(t)<=ids.length?Number(t)-1:-1):i;},onMsg(d){
      if(d.k==="h"&&typeof d.px==="number"){contentH=d.px;layout();}
      else if(d.k==="go"&&typeof d.screen==="string"&&ids.includes(d.screen)){hideTrace();setStep(ids.indexOf(d.screen),{fromFrame:true});}
      else if(d.k==="esc"){close();}
      else if(d.k==="sends"&&typeof d.id==="string"&&diagrams.has(d.id)){hideTrace();flashRecord(d.id,null);}
      else if(d.k==="sends"&&typeof d.id==="string"&&known.has(d.id)){
        hideTrace();
        const t=fig.querySelector('template[data-trace="'+CSS.escape(d.id)+'"]');
        body.replaceChildren(t.content.cloneNode(true));
        panel.querySelector(".mock-trace-title").textContent=t.dataset.title?"${TRACE_PREFIX}"+t.dataset.title:"${TRACE_FALLBACK}";
        // Nothing scrolls: the trace opens under the steps and the screen the reader pressed stays where it was.
        panel.hidden=false;wireFlows(body);wirePlayback(body);mockDots(body);panel.focus({preventScroll:true});
      }
    }};
  });
}
addEventListener("message",e=>{
  if(!e.data||typeof e.data.k!=="string")return;
  for(const fig of main.querySelectorAll("figure.mock")){
    if(fig._mock&&e.source===fig._mock.frame.contentWindow){fig._mock.onMsg(e.data);return;}
  }
});
`;
