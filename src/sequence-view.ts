// Sequence viewer: static SVG lanes built at render time (no CDN, no layout library), plus a small client script.
// Pan, zoom, fit and print reuse the flow wiring (the container carries the same `.fl` hooks); this file adds
// message highlight and the participant jump link.
import type { Sequence, SeqStep } from "./sequence.js";
import { sequenceSteps, stepsFoldHtml } from "./playback.js";
import { elAttrs, type ElementRef } from "./elements.js";
import { FLOW_TOOLS } from "./flow-tools.js";
import { FLOW_CUE } from "./flow-view.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

const COL = 180;
const PAD = 16;
const HEAD_Y = 8;
const HEAD_H = 34;
const LINE_H = 15;
const CHAR_W = 7.2;
/** How far a call to itself reaches right of the lifeline. */
const SELF_W = 28;

/** Greedy word wrap to a character budget; a word longer than the budget is split. */
export function wrapText(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let w = word;
    while (w.length > max) {
      if (cur) { out.push(cur); cur = ""; }
      out.push(w.slice(0, max));
      w = w.slice(max);
    }
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

const tspans = (lines: string[], x: number, y0: number) =>
  lines.map((l, i) => `<tspan class="sq-l" x="${x}" y="${y0 + i * LINE_H}">${esc(l)}</tspan>`).join("");

export function sequenceSvg(seq: Sequence, title: string, uid = "", elements?: Map<string, ElementRef>): string {
  const arrow = `sq-arrow-${safeId(uid)}`;
  const n = seq.participants.length;
  const W = PAD * 2 + n * COL;
  const cx = (p: string) => PAD + seq.participants.indexOf(p) * COL + COL / 2;
  const nm = (p: string) => seq.labels?.[p] ?? p;
  let y = HEAD_Y + HEAD_H + 14;
  const body: string[] = [];
  let i = 0;
  for (const s of seq.steps as SeqStep[]) {
    if (s.kind === "msg" && s.from === s.to) {
      // A call to itself: a short loop to the right of the lifeline, the label beside it.
      const x1 = cx(s.from);
      const tx = x1 + SELF_W + 8;
      const lines = wrapText(s.label, Math.max(8, Math.floor((W - 8 - tx) / CHAR_W)));
      const drop = Math.max(16, lines.length * LINE_H - 2);
      const h = drop + 22;
      const aria = `${nm(s.from)} to itself: ${s.label}`;
      body.push(
        `<g class="sq-msg sq-self${s.dashed ? " sq-dashed" : ""}" data-i="${i}" data-from="${esc(s.from)}" data-to="${esc(s.to)}" role="button" tabindex="0" aria-pressed="false" aria-label="${esc(aria)}"${elAttrs(elements?.get(String(i)), { at: { x: x1 + SELF_W - 12, y: y + 9 }, tab: false })}>` +
          `<rect class="sq-hit" x="${x1 - 4}" y="${y - 2}" width="${W - 4 - (x1 - 4)}" height="${h}"/>` +
          `<text class="sq-label" text-anchor="start">${tspans(lines, tx, y + 14)}</text>` +
          `<line x1="${x1}" y1="${y + 6}" x2="${x1 + SELF_W}" y2="${y + 6}"/><line x1="${x1 + SELF_W}" y1="${y + 6}" x2="${x1 + SELF_W}" y2="${y + 6 + drop}"/>` +
          `<line x1="${x1 + SELF_W}" y1="${y + 6 + drop}" x2="${x1}" y2="${y + 6 + drop}" marker-end="url(#${esc(arrow)})"/></g>`,
      );
      y += h;
    } else if (s.kind === "msg") {
      const x1 = cx(s.from);
      const x2 = cx(s.to);
      const span = Math.abs(x2 - x1);
      const lines = wrapText(s.label, Math.max(8, Math.floor((span - 24) / CHAR_W)));
      const h = lines.length * LINE_H + 22;
      const ay = y + lines.length * LINE_H + 8;
      const mid = (x1 + x2) / 2;
      const aria = `${nm(s.from)} to ${nm(s.to)}: ${s.label}`;
      body.push(
        `<g class="sq-msg${s.dashed ? " sq-dashed" : ""}" data-i="${i}" data-from="${esc(s.from)}" data-to="${esc(s.to)}" role="button" tabindex="0" aria-pressed="false" aria-label="${esc(aria)}"${elAttrs(elements?.get(String(i)), { at: { x: Math.max(x1, x2) - 12, y: y + 9 }, tab: false })}>` +
          `<rect class="sq-hit" x="${Math.min(x1, x2) - 4}" y="${y - 2}" width="${span + 8}" height="${h}"/>` +
          `<text class="sq-label" text-anchor="middle">${tspans(lines, mid, y + 11)}</text>` +
          `<line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" marker-end="url(#${esc(arrow)})"/></g>`,
      );
      y += h;
    } else {
      const a = cx(s.over[0] as string);
      const b = cx(s.over[s.over.length - 1] as string);
      const half = (COL - 30) / 2;
      const x = a - half;
      const w = b - a + half * 2;
      const lines = wrapText(s.text, Math.max(8, Math.floor((w - 16) / CHAR_W)));
      const h = lines.length * LINE_H + 12;
      body.push(
        `<g class="sq-note"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>` +
          `<text text-anchor="middle">${tspans(lines, x + w / 2, y + 17)}</text></g>`,
      );
      y += h + 10;
    }
    if (s.kind === "msg") i++;
  }
  const H = y + 8;
  const lanes = seq.participants
    .map((p) => `<line class="sq-life" x1="${cx(p)}" y1="${HEAD_Y + HEAD_H}" x2="${cx(p)}" y2="${H}"/>`)
    .join("");
  const heads = seq.participants
    .map((p) => {
      const rec = seq.links[p];
      const jump = rec ? ` role="button" tabindex="0" data-jump="${esc(rec)}" aria-label="${esc(nm(p))}, open record ${esc(rec)}"` : "";
      return (
        `<g class="sq-part${rec ? " sq-link" : ""}" data-id="${esc(p)}"${jump}>` +
        `<rect x="${cx(p) - (COL - 24) / 2}" y="${HEAD_Y}" width="${COL - 24}" height="${HEAD_H}" rx="8"/>` +
        `<text x="${cx(p)}" y="${HEAD_Y + 22}" text-anchor="middle">${esc(nm(p))}</text></g>`
      );
    })
    .join("");
  return (
    `<div class="fl sq" data-w="${W}" data-h="${H}" data-maxh="900" data-min="0.85">` +
    FLOW_TOOLS +
    FLOW_CUE +
    `<svg class="fl-svg sq-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(title)}" preserveAspectRatio="xMidYMin meet">` +
    `<defs><marker id="${esc(arrow)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0.6L10 5L0 9.4z" fill="currentColor"/></marker></defs>` +
    `${lanes}${body.join("")}${heads}</svg></div>`
  );
}

export const SEQ_CSS = `
.sq-life{stroke:var(--hair);stroke-width:1.5;stroke-dasharray:4 4}
.sq-part rect{fill:color-mix(in oklch,var(--k-diagram) 7%,var(--paper));stroke:var(--k-diagram);stroke-width:1.5}
.sq-part text{fill:var(--ink);font:600 13px var(--sans);pointer-events:none}
.sq-link rect{stroke:var(--blue)}.sq-link{cursor:pointer}
.sq-link:focus-visible rect{stroke:var(--brand-pink);stroke-width:3}.sq-part:focus-visible{outline:none}
.sq-msg{cursor:pointer;color:var(--graphite)}
.sq-msg line{stroke:currentColor;stroke-width:1.5}
.sq-dashed line{stroke-dasharray:5 4}
.sq-hit{fill:transparent;stroke:none}
.sq-label{fill:var(--ink);font:500 13px var(--sans);pointer-events:none}
.sq-msg:focus-visible{outline:none}.sq-msg:focus-visible .sq-hit{stroke:var(--blue);stroke-width:2}
.sq-note rect{fill:var(--paper);stroke:var(--hair);stroke-dasharray:4 3}
.sq-note text{fill:var(--graphite);font:italic 500 13px var(--sans)}
.sq.hl .sq-msg:not(.on),.sq.hl .sq-note{opacity:.25}
.sq.hl .sq-part:not(.on){opacity:.45}
.sq.hl .sq-msg.on{color:var(--ink)}.sq.hl .sq-msg.on line{stroke-width:2.5}
.seqrec{margin:0;max-width:880px}
@media (max-width:479px){.seqrec[data-narrow-list] .sq{display:none}}
@media print{.seqrec[data-narrow-list] .sq{display:block}}
.rec[data-type="sequence"]>.rbody{max-width:none}
.seqrec figcaption{margin-top:8px;color:var(--graphite);font-size:var(--t2)}
.hops li.hop-note{color:var(--graphite);font-style:italic}
.seqrec>.pb-list{display:block;margin-top:var(--s2)}
.seqrec .fl-steps>li.hop-note{cursor:default;font-weight:400}
.seqrec .fl-steps>li.hop-note:hover{background:none}
.seqrec .fl-steps>li.hop-note>.fl-step-t{padding-left:34px}
@media print{.seqrec>.pb-list{display:block}}
@media print{.sq.hl .sq-msg:not(.on),.sq.hl .sq-note,.sq.hl .sq-part:not(.on){opacity:1}}`;

/**
 * A sequence's step list, which is also its playback, on the flow record's pattern (flowStepsHtml): one numbered row a
 * message, in order, in a "Steps · N" fold with Play on its row (closed, but open by default under 480px, where the drawing is hidden). A row's number
 * is its button; Play is a text control on the list's first line. A note is its own plain row with no number, before
 * the message it is read out with. A participant that links to a record is an underlined name in its row.
 */
export function sequenceStepsHtml(seq: Sequence, title: string, elements?: Map<string, ElementRef>): string {
  const steps = sequenceSteps(seq);
  if (steps.length < 2) return "";
  const who = (p: string) => {
    const rec = seq.links[p];
    const name = esc(seq.labels?.[p] ?? p);
    return rec ? `<button type="button" class="hop-link" data-jump="${esc(rec)}">${name}</button>` : `<b>${name}</b>`;
  };
  let m = 0;
  const rows = seq.steps
    .map((s) => {
      if (s.kind === "note") return `<li class="hop-note"><span class="fl-step-t">Note over ${s.over.map(who).join(", ")}: ${esc(s.text)}</span></li>`;
      const i = m++;
      const ref = elements?.get(String(i));
      const text = `${who(s.from)} <span class="hop-arrow" aria-hidden="true">${s.dashed ? "⇢" : "→"}</span> ${who(s.to)} <span class="hop-label">${esc(s.label)}</span>`;
      return `<li${elAttrs(ref, { cell: true })}><button type="button" class="fl-step" data-i="${i}" tabindex="${i ? -1 : 0}" aria-label="Step ${i + 1}: ${esc((steps[i] as { c: string }).c)}"${ref ? ' aria-keyshortcuts="c"' : ""}>${i + 1}</button><span class="fl-step-t">${text}</span></li>`;
    })
    .join("");
  return (
    `<div class="pb pb-list" data-pb="sequence" role="group" aria-label="Step through: ${esc(title)}" data-steps="${esc(JSON.stringify(steps))}">` +
    `<p class="pb-head"><button type="button" class="pb-play" aria-pressed="false">Play</button></p>` +
    stepsFoldHtml(steps.length, `<ol class="hops fl-steps">${rows}</ol>`) + `<span class="pb-say" aria-live="polite"></span></div>`
  );
}

export function sequenceRecordHtml(seq: Sequence, caption: string, id = "", elements?: Map<string, ElementRef>): string {
  return `<figure class="seqrec" data-narrow-list>${sequenceSvg(seq, caption, id, elements)}${sequenceStepsHtml(seq, caption, elements)}<figcaption class="vh">${esc(caption)}</figcaption></figure>`;
}

/** Call wireSequences(root) after content is placed. Pan, zoom and print come from wireFlows. Uses flashRecord. */
export const SEQ_SCRIPT = `
function wireSequences(root){
  root.querySelectorAll(".seqrec:not([data-wired])").forEach(fig=>{
    fig.dataset.wired="1";
    // The step list is a "Steps · N" fold like a flow's; under 480px it is the one view (the drawing is hidden), so it starts open there.
    if(matchMedia("(max-width:479px)").matches){const f=fig.querySelector(".pb-fold");if(f)f.open=true;}
    // Under 480px the drawing needs a pan to read every lane, so the step list is the view and the drawing is hidden (CSS).
    const sq=fig.querySelector(".sq"),msgs=[...sq.querySelectorAll(".sq-msg")],parts=[...sq.querySelectorAll(".sq-part")];
    fig.querySelectorAll(".hop-link[data-jump]").forEach(b=>b.addEventListener("click",()=>flashRecord(b.dataset.jump,b)));
    let pinned=null;
    const hl=(m)=>{
      msgs.forEach(x=>{x.classList.toggle("on",x===m);x.setAttribute("aria-pressed",String(x===m));});
      parts.forEach(p=>p.classList.toggle("on",!!m&&(p.dataset.id===m.dataset.from||p.dataset.id===m.dataset.to)));
      sq.classList.toggle("hl",!!m);
    };
    msgs.forEach(m=>{
      const flip=()=>{pinned=pinned===m?null:m;hl(pinned);};
      m.addEventListener("click",flip);
      m.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flip();}});
    });
    parts.forEach(p=>{
      if(!p.dataset.jump)return;
      p.addEventListener("click",()=>flashRecord(p.dataset.jump,p));
      p.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();flashRecord(p.dataset.jump,p);}});
    });
    sq.querySelector("svg").addEventListener("click",e=>{if(pinned&&!e.target.closest(".sq-msg")){e.preventDefault();pinned=null;hl(null);}});
  });
}
`;
