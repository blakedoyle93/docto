// Flow viewer: static SVG from the build-time layout, plus a small client script for
// neighbour highlight, click-through (data-jump), and pan/zoom. No dagre in the browser.
import type { Flow } from "./flow.js";
import { layoutFlow, type PlacedNode } from "./flow-layout.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function shapeEl(n: PlacedNode): string {
  const { x, y, w, h } = n;
  if (n.shape === "diamond") return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}"/>`;
  const rx = n.shape === "pill" ? h / 2 : n.shape === "round" ? 10 : 2;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
}

export function flowSvg(flow: Flow, title: string): string {
  const L = layoutFlow(flow);
  const groups = L.groups
    .map((g) => `<g class="fl-group"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="4"/><text x="${g.x + 8}" y="${g.y + 15}">${esc(g.title)}</text></g>`)
    .join("");
  const edges = L.edges
    .map((e) => {
      const lab = e.label ? `<text class="fl-elabel" x="${e.lx}" y="${e.ly - 5}" text-anchor="middle">${esc(e.label)}</text>` : "";
      return `<g class="fl-edge fl-${e.style}" data-from="${esc(e.from)}" data-to="${esc(e.to)}"><path d="${e.d}" marker-end="url(#fl-arrow)"/>${lab}</g>`;
    })
    .join("");
  const nodes = L.nodes
    .map((n) => {
      const lines = n.label.split("\n");
      const cy = n.y + n.h / 2 - ((lines.length - 1) * 9);
      const text = lines.map((l, i) => `<tspan x="${n.x + n.w / 2}" y="${cy + i * 18 + 5}">${esc(l.length > 28 ? l.slice(0, 27) + "…" : l)}</tspan>`).join("");
      const jump = n.link ? ` role="button" tabindex="0" data-jump="${esc(n.link)}" aria-label="${esc(n.label)}, open record ${esc(n.link)}"` : "";
      return `<g class="fl-node${n.link ? " fl-link" : ""}" data-id="${esc(n.id)}"${jump}>${shapeEl(n)}<text text-anchor="middle">${text}</text></g>`;
    })
    .join("");
  return (
    `<div class="fl" data-w="${L.width}" data-h="${L.height}">` +
    `<div class="fl-tools"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Fit</button></div>` +
    `<svg class="fl-svg" viewBox="0 0 ${L.width} ${L.height}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMin meet">` +
    `<defs><marker id="fl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>` +
    `${groups}${edges}${nodes}</svg></div>`
  );
}

export const FLOW_CSS = `
.fl{position:relative;border:1px solid var(--hair);background:var(--paper);overflow:hidden}
.fl-svg{display:block;width:100%;height:auto;cursor:grab;touch-action:none;color:var(--graphite)}
.fl-svg.drag{cursor:grabbing}
.fl-tools{display:flex;justify-content:flex-end;gap:4px;padding:4px;border-bottom:1px solid var(--hair)}
.fl-tools button{font:600 var(--t1)/1 var(--sans);min-width:36px;min-height:32px;padding:0 8px;color:var(--blue);background:var(--paper);border:1px solid var(--hair);border-radius:0;cursor:pointer}
.fl-node rect,.fl-node polygon{fill:var(--paper);stroke:var(--ink);stroke-width:1.5}
.fl-node text{fill:var(--ink);font:500 13px var(--sans);pointer-events:none}
.fl-link rect,.fl-link polygon{stroke:var(--blue)}.fl-link{cursor:pointer}
.fl-link:focus-visible rect,.fl-link:focus-visible polygon{stroke-width:3;outline:none}
.fl-edge path{fill:none;stroke:currentColor;stroke-width:1.5}
.fl-dotted path{stroke-dasharray:5 4}.fl-thick path{stroke-width:3}.fl-open path{marker-end:none}
.fl-elabel{fill:var(--graphite);font:italic 500 12px var(--sans)}
.fl-group rect{fill:none;stroke:var(--hair);stroke-dasharray:4 3}
.fl-group text{fill:var(--graphite);font:600 11px var(--sans);letter-spacing:.04em;text-transform:uppercase}
.fl.hl .fl-node:not(.on),.fl.hl .fl-edge:not(.on){opacity:.22}
.fl.hl .fl-node.on rect,.fl.hl .fl-node.on polygon{stroke-width:2.5}
.fl.hl .fl-edge.on{color:var(--ink)}`;

/** Parent-side wiring; call wireFlows(root) after content is placed. Uses flashRecord from the ask script. */
export const FLOW_SCRIPT = `
function wireFlows(root){
  root.querySelectorAll(".fl:not([data-wired])").forEach(fl=>{
    fl.dataset.wired="1";
    const svg=fl.querySelector("svg"),W=+fl.dataset.w,H=+fl.dataset.h;
    const cw=svg.getBoundingClientRect().width||W,boxH=Math.min(H,380),ar=boxH/cw;
    svg.style.height=boxH+"px";
    const start=()=>{const w=Math.min(W,cw/0.75);return {x:0,y:0,w:w,h:w*ar};};
    let vb=start();
    const apply=()=>svg.setAttribute("viewBox",vb.x+" "+vb.y+" "+vb.w+" "+vb.h);
    const zoom=(k)=>{const cx=vb.x+vb.w/2,cy=vb.y+vb.h/2;vb.w=Math.min(W*4,Math.max(W/6,vb.w*k));vb.h=vb.w*ar;vb.x=cx-vb.w/2;vb.y=cy-vb.h/2;apply();};
    apply();
    fl.querySelector(".fl-tools").addEventListener("click",e=>{const z=e.target.closest("[data-z]");if(!z)return;
      if(z.dataset.z==="fit"){const k=Math.max(W/cw,H/boxH);vb={x:0,y:0,w:cw*k,h:boxH*k};apply();}else zoom(z.dataset.z==="in"?0.8:1.25);});
    let drag=null;
    svg.addEventListener("pointerdown",e=>{if(e.target.closest(".fl-link"))return;drag={x:e.clientX,y:e.clientY};svg.classList.add("drag");svg.setPointerCapture(e.pointerId);});
    svg.addEventListener("pointermove",e=>{if(!drag)return;const k=vb.w/svg.getBoundingClientRect().width;vb.x-=(e.clientX-drag.x)*k;vb.y-=(e.clientY-drag.y)*k;drag={x:e.clientX,y:e.clientY};apply();});
    const end=()=>{drag=null;svg.classList.remove("drag");};
    svg.addEventListener("pointerup",end);svg.addEventListener("pointercancel",end);
    const nodes=[...fl.querySelectorAll(".fl-node")],edges=[...fl.querySelectorAll(".fl-edge")];
    const hl=(id)=>{
      nodes.forEach(n=>n.classList.remove("on"));edges.forEach(x=>x.classList.remove("on"));
      if(!id){fl.classList.remove("hl");return;}
      fl.classList.add("hl");const near=new Set([id]);
      edges.forEach(x=>{if(x.dataset.from===id||x.dataset.to===id){x.classList.add("on");near.add(x.dataset.from);near.add(x.dataset.to);}});
      nodes.forEach(n=>{if(near.has(n.dataset.id))n.classList.add("on");});
    };
    nodes.forEach(n=>{
      n.addEventListener("pointerenter",()=>hl(n.dataset.id));n.addEventListener("pointerleave",()=>hl(null));
      n.addEventListener("focus",()=>hl(n.dataset.id));n.addEventListener("blur",()=>hl(null));
      if(n.dataset.jump){
        n.addEventListener("click",()=>flashRecord(n.dataset.jump,n));
        n.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flashRecord(n.dataset.jump,n);}});
      }
    });
  });
}
`;
