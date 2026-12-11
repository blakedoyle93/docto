// Step-through playback for flow and sequence drawings. The steps and their captions are worked out at build time
// from the labels the author already wrote (no extra text, no model); the page script only walks them.
import type { Flow } from "./flow.js";
import type { Sequence } from "./sequence.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** One step. Flow: `n` the node reached, `e` the edge walked (index into flow.edges, absent on a start). Sequence: `m` the message index. `c` the caption. */
export interface PlayStep { n?: string; e?: number; m?: number; c: string }

/** Dots are drawn up to this many steps; a longer walk shows the "Step 5 of 40" count only. */
export const MAX_DOTS = 24;

const one = (label: string) => label.replace(/\s*\n\s*/g, " ").trim();

/**
 * The walk through a flow: start at the first node, then every edge in breadth-first order (a node's outgoing edges in
 * the order they were written). Nodes the first one never reaches start a new walk in source order, so every node and
 * every edge is a step exactly once.
 */
export function flowSteps(flow: Flow): PlayStep[] {
  const label = new Map(flow.nodes.map((n) => [n.id, one(n.label)]));
  const out = new Map<string, number[]>();
  flow.edges.forEach((e, i) => out.set(e.from, [...(out.get(e.from) ?? []), i]));
  const steps: PlayStep[] = [];
  const seen = new Set<string>();
  const walked = new Set<number>();
  // Start where nothing leads in (in the order written), so the walk follows the arrows even when the source
  // names a later box first. A flow that is one loop has no such box: it starts at the first one written.
  const fed = new Set(flow.edges.filter((e) => e.from !== e.to).map((e) => e.to));
  const starts = [...flow.nodes.filter((n) => !fed.has(n.id)), ...flow.nodes.filter((n) => fed.has(n.id))];
  for (const start of starts) {
    if (seen.has(start.id)) continue;
    seen.add(start.id);
    steps.push({ n: start.id, c: `${steps.length ? "Also starts at" : "Start at"} ${label.get(start.id)}` });
    const queue = [start.id];
    while (queue.length) {
      const at = queue.shift() as string;
      for (const i of out.get(at) ?? []) {
        if (walked.has(i)) continue;
        walked.add(i);
        const e = flow.edges[i]!;
        steps.push({ n: e.to, e: i, c: `${label.get(e.from)} → ${label.get(e.to)}${e.label ? `: ${one(e.label)}` : ""}` });
        if (!seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
      }
    }
  }
  return steps;
}

/** The walk through a sequence: one step a message, in order. A note written just before a message is read out with it. */
export function sequenceSteps(seq: Sequence): PlayStep[] {
  const steps: PlayStep[] = [];
  let note = "";
  let m = 0;
  for (const s of seq.steps) {
    if (s.kind === "note") { note = note ? `${note} ${s.text}` : s.text; continue; }
    steps.push({ m: m++, c: `${seq.labels?.[s.from] ?? s.from} → ${seq.labels?.[s.to] ?? s.to}: ${s.label}${note ? ` (${note})` : ""}` });
    note = "";
  }
  return steps;
}

/** The control under a drawing: caption line, Play, back, forward, a dot a step. Reads without script as "9 steps". */
export function playbackHtml(steps: PlayStep[], kind: "flow" | "sequence", title: string): string {
  if (steps.length < 2) return "";
  const dots = steps.length <= MAX_DOTS ? `<span class="pb-dots">${steps.map((_s, i) => `<button type="button" class="pb-dot" data-i="${i}" tabindex="-1" aria-label="Step ${i + 1}"></button>`).join("")}</span>` : "";
  return (
    `<div class="pb" data-pb="${kind}" role="group" tabindex="0" aria-label="Step through: ${esc(title)}" aria-keyshortcuts="Space ArrowLeft ArrowRight" data-steps="${esc(JSON.stringify(steps))}">` +
    `<p class="pb-cap"><span class="pb-k">${steps.length} steps</span><span class="pb-t"></span></p>` +
    `<div class="pb-bar"><button type="button" class="pb-play" aria-pressed="false">Play</button>` +
    `<button type="button" class="pb-prev" aria-label="Previous step" disabled>‹</button>` +
    `<button type="button" class="pb-next" aria-label="Next step">›</button>${dots}</div><span class="pb-say" aria-live="polite"></span></div>`
  );
}

/**
 * A flow, diagram or sequence record's step list under its player: a closed fold row "Steps · N" (P4: the drawing is the
 * short version, the rows restate it). Open in print and with script off; a sequence's starts open under 480px, where it is the only view.
 */
export function stepsFoldHtml(n: number, list: string): string {
  return `<details class="pb-fold"><summary>Steps · ${n}</summary>${list}</details>`;
}

/**
 * Everything upstream and downstream of one node: `pairs` are the edges as [from, to].
 * Written without closures so it can be inlined into the page script.
 */
export function flowPath(pairs: [string, string][], id: string): { up: string[]; down: string[] } {
  const up: Record<string, boolean> = {}, down: Record<string, boolean> = {};
  up["$" + id] = true; down["$" + id] = true;
  let grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < pairs.length; i++) {
      const a = "$" + (pairs[i] as [string, string])[0], b = "$" + (pairs[i] as [string, string])[1];
      if (down[a] && !down[b]) { down[b] = true; grew = true; }
      if (up[b] && !up[a]) { up[a] = true; grew = true; }
    }
  }
  return { up: Object.keys(up).map((k) => k.slice(1)), down: Object.keys(down).map((k) => k.slice(1)) };
}

export const PLAYBACK_CSS = `
.pb{position:relative;margin-top:10px;display:grid;gap:10px}
.pb-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.pb:focus-visible{outline:2px solid var(--brand-pink);outline-offset:4px}
.rbody .pb-cap,.pb-cap{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin:0;padding:10px 14px;min-height:44px;border-radius:8px;background:var(--blue-tint);color:var(--ink);font:500 var(--t2)/1.45 var(--sans)}
.pb-k{flex:none;color:var(--graphite);font:600 var(--t2)/1.45 var(--sans);font-variant-numeric:lining-nums tabular-nums}
.pb-t{flex:1 1 12em;min-width:0}
.pb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.pb-bar>button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 12px;border:1px solid var(--hair);border-radius:8px;background:var(--paper);color:var(--ink);font:600 var(--t2)/1 var(--sans);cursor:pointer}
.pb-bar>button:hover:not(:disabled){border-color:var(--ink)}
.pb-bar>button:disabled{opacity:.4;cursor:default}
/* Play is the line variant with a graphite edge (3:1 on paper), not a solid: the page keeps one solid button. */
.pb-bar>.pb-play{min-width:84px;padding:0 16px;border-color:var(--graphite);background:var(--paper);color:var(--ink)}
.pb-play::before{content:"";width:0;height:0;margin-right:8px;border:6px solid transparent;border-left:9px solid currentColor;border-right:0}
.pb-play[aria-pressed="true"]::before{width:3px;height:12px;border:0;border-left:3px solid currentColor;border-right:3px solid currentColor;box-sizing:content-box}
.pb-prev,.pb-next{font-size:var(--t4)!important;line-height:1}
.pb-dots{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px;margin-left:4px}
.pb-dot{position:relative;width:14px;height:24px;padding:0;border:0;background:none;cursor:pointer}
.pb-dot::before{content:"";position:absolute;left:3px;top:8px;width:8px;height:8px;border-radius:50%;background:var(--hair)}
.pb-dot.seen::before{background:var(--k-evidence)}
.pb-dot.now::before{left:1px;top:6px;width:12px;height:12px;background:var(--blue)}
.fl.play .fl-node:not(.pb-seen):not(.pb-now),.fl.play .fl-edge:not(.pb-seen):not(.pb-now){opacity:.25}
.fl.play .fl-edge.pb-seen,.fl.play .fl-edge.pb-now{color:var(--k-evidence)}
.fl.play .fl-edge.pb-now path{stroke-width:2.5}
.fl.play .fl-node.pb-now>rect,.fl.play .fl-node.pb-now>polygon{stroke:var(--blue);stroke-width:2.5;fill:var(--blue-tint)}
.sq.play .sq-msg:not(.pb-seen):not(.pb-now),.sq.play .sq-note{opacity:.25}
.sq.play .sq-part:not(.pb-now){opacity:.5}
.sq.play .sq-msg.pb-now{color:var(--blue)}.sq.play .sq-msg.pb-now line{stroke-width:2.5}
.sq.play .sq-part.pb-now rect{stroke:var(--blue);stroke-width:2.5;fill:var(--blue-tint)}
.hops li.pb-now{background:var(--blue-tint);box-shadow:-6px 0 0 var(--blue-tint),6px 0 0 var(--blue-tint)}
/* The step list's fold row: the fold pattern (44px, graphite). Its chevron is the page's one disclosure glyph, drawn in reader.ts. */
.pb-fold>summary{display:flex;align-items:center;gap:var(--s2);width:fit-content;min-height:44px;padding:0 4px;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans);font-variant-numeric:lining-nums tabular-nums;cursor:pointer;list-style:none}
.pb-fold>summary::-webkit-details-marker{display:none}
.pb-fold>summary:hover{color:var(--ink)}
/* R4-12: one row per drawing. Play sits at the right end of the "Steps · N" row (P26: one row, one job each), with the play triangle so it reads as pressable.
   Play and a step row drive the same step function (go). Without script and in print the row is gone (below), so Play is too. */
.pb-list>.pb-head{position:absolute;top:0;right:0;z-index:1;padding:0}
.pb-list>.pb-head>.pb-play{display:inline-flex;align-items:center;padding:0 4px}
.pb-list>.pb-head>.pb-play::before{content:"";width:0;height:0;margin-right:6px;border:5px solid transparent;border-left:8px solid currentColor;border-right:0}
.pb-list>.pb-head>.pb-play[aria-pressed="true"]::before{width:2px;height:10px;border:0;border-left:3px solid currentColor;border-right:3px solid currentColor;box-sizing:content-box}
@media print,(scripting:none){.pb-fold::details-content{content-visibility:visible!important;display:block!important;height:auto!important}.pb-fold>summary{display:none}.pb-list>.pb-head{display:none}}
.fl-node,.fl-edge,.sq-msg,.sq-part{transition:opacity .25s var(--ease)}
@media print{.pb{display:none}.fl.play .fl-node,.fl.play .fl-edge,.sq.play .sq-msg,.sq.play .sq-note,.sq.play .sq-part{opacity:1!important}}
`;

/** Call wirePlayback(root) after wireFlows and wireSequences. Uses reducedMotion from the ask script. */
export const PLAYBACK_SCRIPT = `
const PB_MS=1700;
// Every running walk's stop. A lens switch replaces the drawings: playbackReset() ends the walks that were on them.
let pbStops=[];
function playbackReset(){const s=pbStops;pbStops=[];s.forEach(f=>f());}
function wirePlayback(root){
  root.querySelectorAll(".pb").forEach(pb=>{
    if(pb.getAttribute("data-wired"))return;
    pb.setAttribute("data-wired","1");
    let steps;try{steps=JSON.parse(pb.getAttribute("data-steps")||"[]");}catch(e){steps=[];}
    const fig=pb.parentElement;
    // The drawing shown: a flow record under 700px shows its top-to-bottom copy (flowNarrow), which says "fl-swap".
    const shown=()=>fig?fig.querySelector(".fl:not([hidden])")||fig.querySelector(".fl"):null;
    let fl=shown();
    if(!fl||!Array.isArray(steps)||!steps.length)return;
    const isSeq=pb.getAttribute("data-pb")==="sequence";
    let nodes=[],edges=[];
    const parts=()=>{nodes=[...fl.querySelectorAll(isSeq?".sq-part":".fl-node")];edges=[...fl.querySelectorAll(isSeq?".sq-msg":".fl-edge")];};
    parts();
    // A flow or sequence record's step list is the control itself (flowStepsHtml, sequenceStepsHtml): a row a step, in
    // the order of the walk, and no caption strip, arrows or dots. A mock trace keeps those, with its list beside it.
    const list=pb.classList.contains("pb-list");
    const rows=[...(list?pb.querySelectorAll(".fl-steps > li"):fig.querySelectorAll(".hops li"))].filter(li=>!li.classList.contains("hop-note"));
    const btns=list?rows.map(r=>r.querySelector(".fl-step")):[];
    const cap=pb.querySelector(".pb-t"),count=pb.querySelector(".pb-k"),play=pb.querySelector(".pb-play"),prev=pb.querySelector(".pb-prev"),next=pb.querySelector(".pb-next");
    if(!play||(!list&&(!cap||!count||!prev||!next)))return;
    const dots=[...pb.querySelectorAll(".pb-dot")],idle=cap?cap.textContent:"",idleCount=count?count.textContent:"";
    // No motion asked for: nothing moves on its own, the reader steps.
    if(reducedMotion()){play.hidden=true;if(list&&play.parentElement)play.parentElement.hidden=true;}
    let i=-1,timer=0;
    const mark=(el,now,seen)=>{if(!el)return;el.classList.toggle("pb-now",now);el.classList.toggle("pb-seen",seen);};
    const draw=()=>{
      const on=i>=0;
      fl.classList.toggle("play",on);
      const seenN={},seenE={};
      for(let k=0;k<i;k++){const s=steps[k];if(isSeq)seenE[s.m]=1;else{seenN[s.n]=1;if(s.e!==undefined)seenE[s.e]=1;}}
      const s=on?steps[i]:null;
      if(isSeq){
        const m=s?edges[s.m]:null;
        edges.forEach((e,k)=>mark(e,e===m,!!seenE[k]));
        nodes.forEach(p=>mark(p,!!m&&(p.getAttribute("data-id")===m.getAttribute("data-from")||p.getAttribute("data-id")===m.getAttribute("data-to")),false));
        if(!list)rows.forEach((r,k)=>r.classList.toggle("pb-now",!!s&&k===s.m));
      }else{
        // The box the step left from stays lit with the ones before it.
        if(s&&s.e!==undefined&&edges[s.e])seenN[edges[s.e].getAttribute("data-from")]=1;
        nodes.forEach(n=>{const id=n.getAttribute("data-id");mark(n,!!s&&id===s.n,!!seenN[id]);});
        edges.forEach((e,k)=>mark(e,!!s&&k===s.e,!!seenE[k]));
        if(!list)rows.forEach((r,k)=>r.classList.toggle("pb-now",!!s&&k===s.e));
      }
      if(list){
        // One tab stop for the list: the row being shown, or the first when none is. A row is a step, flow or sequence.
        const stopAt=on?i:0;
        rows.forEach((r,k)=>{
          r.classList.toggle("pb-now",k===i);
          const b=btns[k];if(!b)return;
          if(k===i)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");
          b.setAttribute("tabindex",k===stopAt?"0":"-1");
        });
      }
      if(count)count.textContent=on?"Step "+(i+1)+" of "+steps.length:idleCount;
      if(cap)cap.textContent=on?String(s.c):idle;
      dots.forEach((d,k)=>{d.classList.toggle("now",k===i);d.classList.toggle("seen",k<i);});
      if(prev)prev.disabled=!on;
      if(next)next.disabled=i>=steps.length-1;
      // Inside the pan and zoom frame the step may be off to one side: bring it in.
      const at=on?(isSeq?edges[s.m]:nodes.find(n=>n.getAttribute("data-id")===s.n)):null;
      if(at&&typeof fl.__reveal==="function")fl.__reveal(at);
    };
    const say=pb.querySelector(".pb-say");
    const stop=()=>{clearTimeout(timer);timer=0;play.setAttribute("aria-pressed","false");play.textContent="Play";};
    pbStops.push(stop);
    const go=(k)=>{i=Math.max(-1,Math.min(steps.length-1,k));draw();};
    // Read out the caption, and only that, when the reader steps by hand. A walk that plays itself stays quiet.
    const tell=()=>{if(say)say.textContent=i>=0?String(steps[i].c):"";};
    const tick=()=>{
      if(i>=steps.length-1){stop();return;}
      go(i+1);
      if(i>=steps.length-1){stop();return;}
      timer=setTimeout(tick,PB_MS);
    };
    const toggle=()=>{
      if(timer){stop();return;}
      if(reducedMotion()){go(i>=steps.length-1?0:i+1);tell();return;}
      // A shut list with no drawing in view (a sequence under 480px): Play opens the list, so the walk is seen.
      const fold=pb.querySelector(".pb-fold");if(fold&&!fold.open&&!fl.getClientRects().length)fold.open=true;
      if(i>=steps.length-1)i=-1;
      play.setAttribute("aria-pressed","true");play.textContent="Pause";
      go(i+1);
      timer=setTimeout(tick,PB_MS);
    };
    draw();
    if(typeof fig.addEventListener==="function")fig.addEventListener("fl-swap",()=>{const was=fl;fl=shown();if(fl===was)return;was.classList.remove("play");parts();draw();});
    if(list){
      // A press anywhere on a row shows its hop; a press on the row being shown lets it go. A linked box and a
      // comment mark in a row keep their own press, and so does text the reader has just selected.
      pb.addEventListener("click",e=>{
        const t=e.target;if(!t||!t.closest)return;
        if(t.closest(".pb-play")){toggle();return;}
        if(t.closest(".hop-link,.el-n,a"))return;
        const li=t.closest(".fl-steps > li"),k=li?rows.indexOf(li):-1;if(k<0)return;
        const onBtn=!!t.closest(".fl-step"),sel=typeof getSelection==="function"?getSelection():null;
        if(!onBtn&&sel&&!sel.isCollapsed)return;
        stop();
        // Enter or Space on the number (a click with no pointer) always shows the row.
        go(k===i&&e.detail>0?-1:k);
        // A pointer press on the number moves focus to it, which reads the step out; any other press needs it said.
        if(!onBtn||!e.detail)tell();
      });
      // Arrow keys on a row go to the next one and show it (the first press shows the row the reader is on).
      pb.addEventListener("keydown",e=>{
        if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
        const k=e.key,b=e.target&&e.target.closest?e.target.closest(".fl-step"):null;
        if(k==="Escape"){if(i<0)return;e.preventDefault();stop();go(-1);tell();return;}
        if(!b)return;
        const d=k==="ArrowDown"||k==="ArrowRight"?1:k==="ArrowUp"||k==="ArrowLeft"?-1:0;
        if(!d&&k!=="Home"&&k!=="End")return;
        e.preventDefault();stop();
        const at=btns.indexOf(b),last=steps.length-1;
        const to=k==="Home"?0:k==="End"?last:Math.max(0,Math.min(last,i<0&&d>0?at:at+d));
        go(to);
        if(btns[to]&&btns[to]!==b)btns[to].focus();else tell();
      });
      return;
    }
    pb.addEventListener("click",e=>{
      const t=e.target.closest("button");if(!t)return;
      if(t===play){toggle();return;}
      stop();
      if(t===prev)go(i-1);else if(t===next)go(i+1);else if(t.classList.contains("pb-dot"))go(Number(t.getAttribute("data-i")));else return;
      tell();
    });
    pb.addEventListener("keydown",e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      const k=e.key;
      // Space on one of the buttons is that button's own click.
      if(k===" "||k==="Spacebar"){if(e.target.closest("button"))return;e.preventDefault();toggle();return;}
      if(k!=="ArrowRight"&&k!=="ArrowLeft"&&k!=="Home"&&k!=="End"&&k!=="Escape")return;
      e.preventDefault();stop();
      go(k==="ArrowRight"?i+1:k==="ArrowLeft"?i-1:k==="End"?steps.length-1:k==="Home"?0:-1);
      tell();
    });
  });
}
`;
