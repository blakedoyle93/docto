// Mock viewer: sandboxed iframe (allow-scripts, no same-origin) holding every screen, plus a press-trace panel.
// Parent trusts only messages whose source is the frame, and only ids it already knows from the parsed mock.
import { randomBytes } from "node:crypto";
import type { DocRecord } from "./records.js";
import { externalSends, type MockData, type MockTrace } from "./mock.js";
import { FLOW_CSS, FLOW_SCRIPT, flowSvg } from "./flow-view.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FRAME_CSS = `
:root{color-scheme:light;--paper:#f2f6f3;--ink:#16202e;--soft:#4b5563;--blue:#1d4ed8;--hair:#16202e47}
html[data-theme="dark"]{color-scheme:dark;--paper:#1c2420;--ink:#dfe8e0;--soft:#a3b0a8;--blue:#8fb4ff;--hair:#dfe8e04d}
*{box-sizing:border-box}
body{margin:0;padding:16px;background:var(--paper);color:var(--ink);font:16px/1.45 system-ui,sans-serif}
h1{font-size:22px;margin:0 0 12px}h2{font-size:18px}h3,h4{font-size:16px}
section[hidden]{display:none}
label{display:block;margin:0 0 10px;font-size:14px}
input,textarea,select{display:block;width:100%;margin-top:4px;padding:8px 10px;font:inherit;color:inherit;background:transparent;border:1px solid var(--hair);border-radius:2px}
button{font:inherit;padding:9px 14px;color:var(--paper);background:var(--blue);border:0;border-radius:2px;cursor:pointer;min-height:40px}
a{color:var(--blue)}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid var(--hair);padding:6px 8px;text-align:left}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}`;

/** Runs inside the frame, nonced. Posts only {k:"go"|"sends"|"h"|"esc"}. */
function bootstrap(start: string): string {
  return `(function(){
var last=null;
function post(m){parent.postMessage(m,"*");}
function size(){post({k:"h",px:document.documentElement.scrollHeight});}
function show(id,move){
  var secs=document.querySelectorAll("section[data-s]"),cur=null;
  for(var i=0;i<secs.length;i++){var on=secs[i].getAttribute("data-s")===id;secs[i].hidden=!on;if(on)cur=secs[i];}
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
});
new ResizeObserver(size).observe(document.body);
show(${JSON.stringify(start)},false);
})();`;
}

export function frameDoc(mock: MockData, nonce: string): string {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'`;
  const secs = mock.screens.map((s) => `<section data-s="${esc(s.id)}" hidden>${s.html}</section>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${FRAME_CSS}</style></head><body>${secs}<script nonce="${nonce}">${bootstrap(mock.start)}</script></body></html>`;
}

/** Light-only copy of the frame styles for the flat print view: :root becomes :host, body becomes the wrapper. */
const FLAT_CSS = FRAME_CSS.replace(/html\[data-theme="dark"\]\{[^}]*\}\n/, "").replace(":root{", ":host{display:block;").replace("body{margin:0;padding:16px;", ".s{margin:0;padding:16px;");

/** Print and static-export fallback: every screen flat, one after another, each captioned with its id. wireMocks moves each template into a shadow root (cloneNode of a lens template drops declarative shadow DOM), which keeps a screen's <style> from leaking into the page. Screens never run script here. */
function flatHtml(m: MockData): string {
  return (
    `<div class="mock-flat">` +
    m.screens
      .map((sc) => `<figure class="mock-flat-screen"><figcaption>Screen: ${esc(sc.id)}${sc.id === m.start ? " (start)" : ""}</figcaption><div class="mock-flat-shadow"><template data-flat><style>${FLAT_CSS}</style><div class="s">${sc.html}</div></template></div></figure>`)
      .join("") +
    `</div>`
  );
}

function traceHtml(r: DocRecord, t: MockTrace): string {
  const f = t.flow;
  const label = (id: string) => {
    const n = f.nodes.find((x) => x.id === id);
    const rec = f.links[id];
    const text = esc(n?.label ?? id);
    return rec ? `<button type="button" class="hop-link" data-jump="${esc(rec)}">${text}</button>` : `<b>${text}</b>`;
  };
  const hops = f.edges
    .map((e) => `<li>${label(e.from)} <span class="hop-arrow" aria-hidden="true">${e.style === "dotted" ? "⇢" : "→"}</span> ${label(e.to)}${e.label ? ` <span class="hop-label">${esc(e.label)}</span>` : ""}</li>`)
    .join("");
  return `<template data-trace="${esc(t.id)}">${flowSvg(f, "What happens: " + t.id)}<details class="hops-alt"><summary>List view</summary><ol class="hops">${hops}</ol></details></template>`;
}

export function mockHtml(r: DocRecord): string {
  const m = r.mock!;
  const nonce = randomBytes(12).toString("base64");
  const cap = esc(r.caption ?? "");
  return (
    `<figure class="mock" data-mock="${esc(r.id)}" data-diagrams="${esc(externalSends(m).join(" "))}">` +
    `<div class="mock-bar"><span class="mock-badge">Mock, not built</span><a class="mock-skip" href="#after-${esc(r.id)}">Skip mock</a></div>` +
    `<iframe class="mock-frame" sandbox="allow-scripts" title="${cap}" referrerpolicy="no-referrer" srcdoc="${esc(frameDoc(m, nonce))}"></iframe>` +
    `<div class="mock-trace" role="region" aria-label="What happens when pressed" hidden tabindex="-1">` +
    `<div class="mock-trace-head"><b class="mock-trace-title"></b><button type="button" class="mock-trace-close">Close</button></div>` +
    `<div class="mock-trace-body"></div></div>` +
    m.traces.map((t) => traceHtml(r, t)).join("") +
    flatHtml(m) +
    `<figcaption id="after-${esc(r.id)}">${cap}</figcaption></figure>`
  );
}

export const MOCK_CSS = FLOW_CSS + `
.hops-alt{margin:10px 0 0}.hops-alt summary{cursor:pointer;color:var(--graphite);font:600 var(--t1)/1.6 var(--sans)}.hops-alt .hops{margin-top:8px}
.mock{margin:0}
.mock-flat{display:none}
@media print{
.mock-bar,.mock-frame,.mock-trace{display:none!important}
.mock-flat{display:grid;gap:12px;margin:0 0 8px}
.mock-flat-screen{margin:0;break-inside:avoid}
.mock-flat-screen figcaption{font:600 var(--t1)/1.4 var(--sans);letter-spacing:.06em;text-transform:uppercase;margin:0 0 4px}
.mock-flat-shadow{max-width:390px;border:1px solid #16202e47}
}
.mock-bar{display:flex;justify-content:space-between;align-items:center;margin:0 0 6px;font:600 var(--t1)/1 var(--sans);letter-spacing:.06em;text-transform:uppercase}
.mock-badge{padding:3px 6px;border:1px solid var(--hair);color:var(--graphite)}
.mock-skip{color:var(--blue)}
.mock-frame{display:block;width:100%;max-width:390px;height:320px;border:1px solid var(--hair);background:var(--paper)}
@media (min-width:900px){.mock-frame{max-width:520px}}
.mock-trace{margin:12px 0 0;padding:12px 14px;border:1px solid var(--hair);border-left:3px solid var(--blue)}
.mock-trace-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 8px}
.mock-trace-close,.hop-link{font:inherit;color:var(--blue);background:none;border:1px solid var(--hair);padding:2px 8px;cursor:pointer;min-height:32px}
.hop-link{border-color:var(--blue)}
.hops{margin:0;padding:0;list-style:none;display:grid;gap:8px}
.hops li{font-size:var(--t2)}
.hop-arrow{color:var(--graphite);margin:0 4px}
.hop-label{color:var(--graphite);font-style:italic}
.mock figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}`;

/** Parent-side wiring, spliced into the viewer script after the ask script (uses its flashRecord). */
export const MOCK_SCRIPT = FLOW_SCRIPT + `
const mockFrames=new Map();
function mockTheme(){mockFrames.forEach((f,w)=>{try{w.postMessage({k:"theme",dark:isDark()},"*");}catch(e){}});}
function wireMocks(){
  mockFrames.clear();
  main.querySelectorAll(".mock-flat-shadow").forEach(h=>{const t=h.querySelector("template[data-flat]");if(t&&!h.shadowRoot){h.attachShadow({mode:"open"}).appendChild(t.content.cloneNode(true));t.remove();}});
  main.querySelectorAll("figure.mock").forEach(fig=>{
    const frame=fig.querySelector("iframe.mock-frame");
    const panel=fig.querySelector(".mock-trace");
    const body=fig.querySelector(".mock-trace-body");
    const known=new Set([...fig.querySelectorAll("template[data-trace]")].map(t=>t.dataset.trace));
    const diagrams=new Set((fig.dataset.diagrams||"").split(" ").filter(Boolean));
    const send=(m)=>frame.contentWindow&&frame.contentWindow.postMessage(m,"*");
    const close=()=>{if(panel.hidden)return;panel.hidden=true;send({k:"refocus"});};
    frame.addEventListener("load",()=>{mockFrames.set(frame.contentWindow,frame);send({k:"theme",dark:isDark()});});
    fig.querySelector(".mock-trace-close").addEventListener("click",close);
    panel.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
    body.addEventListener("click",e=>{const b=e.target.closest("[data-jump]");if(b)flashRecord(b.dataset.jump,b);});
    fig._mock={frame,known,onMsg(d){
      if(d.k==="h"&&typeof d.px==="number"){frame.style.height=Math.min(1200,Math.max(200,Math.ceil(d.px)+2))+"px";}
      else if(d.k==="go"){panel.hidden=true;}
      else if(d.k==="esc"){close();}
      else if(d.k==="sends"&&typeof d.id==="string"&&diagrams.has(d.id)){panel.hidden=true;flashRecord(d.id,null);}
      else if(d.k==="sends"&&typeof d.id==="string"&&known.has(d.id)){
        const t=fig.querySelector('template[data-trace="'+CSS.escape(d.id)+'"]');
        body.replaceChildren(t.content.cloneNode(true));
        panel.querySelector(".mock-trace-title").textContent="What happens: "+d.id;
        panel.hidden=false;wireFlows(body);panel.focus({preventScroll:true});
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
