// Flow and sequence playback, and the path trace on a flow box.
// Two players share one script (flow pick 7, 589aff1): a flow or sequence RECORD is walked from its step list (a row a
// step, Play on the fold row); a mock's press TRACE keeps the strip (caption, Play, back, forward, a dot a step).
// The page scripts run against the renderer's own HTML, parsed into the fake DOM. Nothing is grepped.
import { describe, it, expect } from "vitest";
import { parseFlow, type Flow } from "../src/flow.js";
import { parseSequence, type Sequence } from "../src/sequence.js";
import { FLOW_SCRIPT, flowListHtml, flowRecordHtml, flowSvg } from "../src/flow-view.js";
import { SEQ_SCRIPT, sequenceRecordHtml } from "../src/sequence-view.js";
import { MAX_DOTS, PLAYBACK_SCRIPT, flowPath, flowSteps, playbackHtml, sequenceSteps } from "../src/playback.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { El, parseHtml } from "./fake-dom.js";

const flow = (src: string): Flow => { const r = parseFlow(src); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.flow; };
const seq = (src: string): Sequence => { const r = parseSequence(src); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.seq; };

const CHECKOUT = "flowchart LR\nB[Buyer] -->|picks seats| C[Checkout]\nC -->|holds seats| I[Inventory]\nC --> P[Paywell]\nP -->|asks the bank| K[Bank]\nK -->|approves late| P\nP --> O[Orders]";
const CALLS = "participants Buyer, Checkout, Bank\nBuyer->>Checkout: Pay\nNote over Checkout,Bank: up to 15 minutes\nCheckout->>Bank: Approve?\nBank-->>Checkout: Approved";

interface Page { root: El; fl: El; pb: El; timers: (() => void)[]; cleared: number; reveals: El[]; wire: () => void; reset: () => void }

/** A flow or sequence record in a fake page with the real wiring. `still`: the reader asked for no motion. */
function page(html: string, still = false): Page {
  const root = parseHtml(html);
  const timers: (() => void)[] = [];
  const p = { root, timers, cleared: 0, reveals: [] as El[] } as Page;
  const env: Record<string, unknown> = {
    // The flow script asks the page for its fonts (label boxes are fitted once the type loads) and, for print, its flow figures.
    document: { fonts: undefined, querySelectorAll: (sel: string) => root.querySelectorAll(sel) },
    flashRecord: () => {}, reducedMotion: () => still, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: () => {},
    ResizeObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => { p.cleared++; timers.length = 0; },
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${FLOW_SCRIPT}${SEQ_SCRIPT}${PLAYBACK_SCRIPT}\nreturn {wireFlows,wireSequences,wirePlayback,playbackReset};`)(...names.map((k) => env[k])) as Record<string, (r: El) => void>;
  p.reset = () => (api.playbackReset as unknown as () => void)();
  p.wire = () => { api.wireFlows!(root); api.wireSequences!(root); api.wirePlayback!(root); };
  p.wire();
  p.fl = root.querySelector(".fl") as El;
  p.pb = root.querySelector(".pb") as El;
  // The pan and zoom frame is not measured in the fake page; stand in for its hook and record what playback asks it to show.
  (p.fl as unknown as { __reveal: (e: El) => void }).__reveal = (e) => { p.reveals.push(e); };
  return p;
}
/** A mock's press trace as src/mock-view.ts builds it: the drawing, the strip, then the list. */
const traceHtml = (f: Flow, title: string) => `<div class="mock-trace-body">${flowSvg(f, title, "trace-t")}${playbackHtml(flowSteps(f), "flow", title)}${flowListHtml(f)}</div>`;
const ids = (els: El[]) => els.map((e) => e.getAttribute("data-id") ?? `${e.getAttribute("data-from")}>${e.getAttribute("data-to")}`);
const now = (p: Page) => ids(p.fl.querySelectorAll(".pb-now"));
const seen = (p: Page) => ids(p.fl.querySelectorAll(".pb-seen"));
const cap = (p: Page) => `${p.pb.querySelector(".pb-k")!.textContent} | ${p.pb.querySelector(".pb-t")!.textContent}`;
const key = (p: Page, k: string, target: El = p.pb) => target.fire("keydown", { key: k } as never);
/** The step list of a record: its rows (notes left out) and their numbered buttons. */
const rows = (p: Page) => p.pb.querySelectorAll(".fl-steps > li").filter((li) => !li.classList.contains("hop-note"));
const steps = (p: Page) => rows(p).map((r) => r.querySelector(".fl-step") as El);
const rowNow = (p: Page) => rows(p).map((r) => (r.classList.contains("pb-now") ? "N" : ".")).join("");

describe("playback: what is read out, and what a redraw stops", () => {
  const said = (p: Page) => p.pb.querySelector(".pb-say")!.textContent;
  it("only the hidden line is live, and it holds the caption alone", async () => {
    const p = page(traceHtml(flow(CHECKOUT), "One checkout"));
    expect(p.pb.querySelectorAll("[aria-live]").map((e) => e.getAttribute("class"))).toEqual(["pb-say"]);
    expect(p.pb.querySelector(".pb-cap")!.getAttribute("aria-live")).toBeNull();
    expect(said(p)).toBe("");
    await (p.pb.querySelector(".pb-next") as El).fire("click");
    expect(said(p)).toBe("Start at Buyer");
    await key(p, "ArrowRight");
    expect(said(p)).toBe("Buyer → Checkout: picks seats");
    expect(said(p)).not.toMatch(/Step|of/);
    await key(p, "Escape");
    expect(said(p)).toBe("");
  });
  it("a record's step list: the one live line says the row the reader pressed, and Escape clears it", async () => {
    const p = page(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"));
    expect(p.pb.querySelectorAll("[aria-live]").map((e) => e.getAttribute("class"))).toEqual(["pb-say"]);
    expect(said(p)).toBe("");
    await steps(p)[1]!.fire("click");
    expect(said(p)).toBe("Buyer → Checkout: picks seats");
    expect(steps(p)[1]!.getAttribute("aria-current")).toBe("step");
    await key(p, "Escape");
    expect(said(p)).toBe("");
    expect(rowNow(p)).toBe(".......");
  });
  it("a walk that plays itself is not read out step by step", async () => {
    const p = page(traceHtml(flow(CHECKOUT), "One checkout"));
    await (p.pb.querySelector(".pb-play") as El).fire("click");
    p.timers.shift()!();
    p.timers.shift()!();
    expect(p.pb.querySelector(".pb-k")!.textContent).toBe("Step 3 of 7");
    expect(said(p)).toBe("");
    // The reader takes over: now it is.
    await (p.pb.querySelector(".pb-prev") as El).fire("click");
    expect(said(p)).toBe("Buyer → Checkout: picks seats");
  });
  it("under reduced motion Play is a manual step, so it is read out", async () => {
    const p = page(traceHtml(flow(CHECKOUT), "One checkout"), true);
    await key(p, " ");
    expect(said(p)).toBe("Start at Buyer");
  });
  it("playbackReset stops every walk that is playing: no timer is left to fire on a drawing that is gone", async () => {
    const p = page(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"));
    const play = p.pb.querySelector(".pb-play") as El;
    await play.fire("click");
    expect(p.timers).toHaveLength(1);
    expect(play.getAttribute("aria-pressed")).toBe("true");
    p.reset();
    expect(p.timers).toHaveLength(0);
    expect(play.getAttribute("aria-pressed")).toBe("false");
    // A redraw wires its own drawings; a second reset has nothing old to stop and does no harm.
    p.reset();
    expect(p.timers).toHaveLength(0);
  });
});

describe("flowSteps", () => {
  it("starts at the first node and walks every edge breadth first, each once", () => {
    const steps = flowSteps(flow(CHECKOUT));
    expect(steps.map((s) => s.n)).toEqual(["B", "C", "I", "P", "K", "O", "P"]);
    expect(steps.map((s) => s.e)).toEqual([undefined, 0, 1, 2, 3, 5, 4]);
    expect(steps[0]!.c).toBe("Start at Buyer");
    expect(steps[1]!.c).toBe("Buyer → Checkout: picks seats");
    expect(steps[3]!.c).toBe("Checkout → Paywell");
  });
  it("a loop ends, and a part the first node never reaches gets its own start", () => {
    const steps = flowSteps(flow("flowchart TD\nA --> B\nB --> A\nX[Cron] --> B"));
    // Cron is the only box nothing leads into, so the walk starts there and follows the arrows round the loop.
    expect(steps.map((s) => s.c)).toEqual(["Start at Cron", "Cron → B", "B → A", "A → B"]);
  });
  it("starts where nothing leads in, whatever order the source names the boxes in", () => {
    const steps = flowSteps(flow("flowchart LR\nB --> C\nA --> B\nC --> B"));
    expect(steps.map((s) => s.c)).toEqual(["Start at A", "A → B", "B → C", "C → B"]);
    // Two such boxes: in the order written. A pure loop has none: the first box written.
    expect(flowSteps(flow("flowchart LR\nM --> Z\nY --> Z\nX --> Z")).filter((s) => s.e === undefined).map((s) => s.n)).toEqual(["M", "Y", "X"]);
    expect(flowSteps(flow("flowchart LR\nP --> Q\nQ --> P"))[0]!.c).toBe("Start at P");
    // A box that only points at itself is still a start.
    expect(flowSteps(flow("flowchart LR\nS --> S\nS --> T"))[0]!.c).toBe("Start at S");
    expect(new Set(steps.map((s) => s.e).filter((e) => e !== undefined)).size).toBe(3);
  });
  it("the largest flow the parser allows still yields one step an edge plus the starts", () => {
    const src = "flowchart LR\n" + Array.from({ length: 59 }, (_x, i) => `n${i} --> n${i + 1}`).join("\n");
    expect(flowSteps(flow(src))).toHaveLength(60);
  });
});

describe("sequenceSteps", () => {
  it("is one step a message, with the note before it read out", () => {
    const steps = sequenceSteps(seq(CALLS));
    expect(steps.map((s) => s.m)).toEqual([0, 1, 2]);
    expect(steps[1]!.c).toBe("Checkout → Bank: Approve? (up to 15 minutes)");
    expect(steps[2]!.c).toBe("Bank → Checkout: Approved");
  });
});

describe("flowPath", () => {
  const pairs: [string, string][] = [["B", "C"], ["C", "I"], ["C", "P"], ["P", "K"], ["K", "P"], ["P", "O"]];
  it("gives everything upstream and downstream of a box", () => {
    expect(flowPath(pairs, "I")).toEqual({ up: ["I", "C", "B"], down: ["I"] });
    const p = flowPath(pairs, "P");
    expect(p.up.sort()).toEqual(["B", "C", "K", "P"]);
    expect(p.down.sort()).toEqual(["K", "O", "P"]);
  });
  it("a node id that is a property name is only a node id", () => {
    expect(flowPath([["constructor", "__proto__"], ["__proto__", "toString"]], "__proto__")).toEqual({ up: ["__proto__", "constructor"], down: ["__proto__", "toString"] });
  });
});

describe("playback markup", () => {
  it("sits under the drawing, names itself and carries the steps as data", () => {
    const root = parseHtml(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"));
    const fig = root.querySelector(".flowrec") as El;
    expect(fig.children.map((c) => c.className.split(" ")[0])).toEqual(["fl", "fl-alt", "pb", "vh"]); // fl-alt: the drawing a phone gets (wave E 2), in a template; vh: the caption, said once in the title row
    const pb = fig.querySelector(".pb") as El;
    expect(pb.classList.contains("pb-list")).toBe(true);
    expect(pb.getAttribute("role")).toBe("group");
    expect(pb.getAttribute("aria-label")).toBe("Step through: One checkout");
    expect(JSON.parse(pb.getAttribute("data-steps")!)).toHaveLength(7);
    // The list is the control: one closed fold row "Steps · 7" with Play, a numbered button a step, and no strip.
    expect(pb.querySelector(".pb-fold > summary")!.textContent).toBe("Steps · 7");
    expect((pb.querySelector(".pb-fold") as El).open).toBe(false);
    expect(pb.querySelectorAll(".pb-play")).toHaveLength(1);
    expect(pb.querySelectorAll(".fl-steps > li > button.fl-step").map((b) => b.getAttribute("aria-label"))[1]).toBe("Step 2: Buyer → Checkout: picks seats");
    expect(pb.querySelectorAll(".fl-steps > li")).toHaveLength(7);
    expect(pb.querySelectorAll(".pb-dot, .pb-next, .pb-prev, .pb-cap")).toHaveLength(0);
  });
  it("the strip (a mock trace's player) names itself, is one tab stop and has a dot a step", () => {
    const pb = parseHtml(playbackHtml(flowSteps(flow(CHECKOUT)), "flow", "One checkout")).querySelector(".pb") as El;
    expect(pb.getAttribute("role")).toBe("group");
    expect(pb.getAttribute("tabindex")).toBe("0");
    expect(pb.getAttribute("aria-label")).toBe("Step through: One checkout");
    expect(JSON.parse(pb.getAttribute("data-steps")!)).toHaveLength(7);
    expect(pb.querySelectorAll(".pb-dot")).toHaveLength(7);
    expect(pb.querySelector(".pb-k")!.textContent).toBe("7 steps");
  });
  it("a single step is not worth a control, and a long walk drops the dots", () => {
    expect(playbackHtml([{ n: "a", c: "x" }], "flow", "t")).toBe("");
    const long = Array.from({ length: MAX_DOTS + 1 }, (_x, i) => ({ m: i, c: "m" }));
    expect(parseHtml(playbackHtml(long, "sequence", "t")).querySelectorAll(".pb-dot")).toHaveLength(0);
  });
  it("hostile labels reach the page as text in the caption, never as markup", async () => {
    // The flow parser refuses angle brackets; quotes, ampersands and entity look-alikes are legal label text.
    const evil = `flowchart LR\nA["x'     expect(html).not.toMatch(/<img|<script/);
    expect(parseHtml(html).all().flatMap((e) => Object.keys(e.attrs)).filter((k) => /^on/i.test(k))).toEqual([]);alert(1)"] -->|&lt;img src=x onerror=alert(2)&gt; " &amp;| B["</p&gt; \\"><script"]`;
    const r = parseFlow(evil);
    expect(r.ok).toBe(false);
    const ok = flow(`flowchart LR\nA["x' onmouseover='alert(1)"] -->|&lt;img src=x onerror=alert(2)&gt; &amp;| B[it's "quoted"]`);
    const html = flowRecordHtml(ok, `cap" onfocus="alert(3)`, "f1");
    expect(html).not.toMatch(/<img|<script/);
    // Parsed as a browser would: no label or caption became an attribute of its own.
    expect(parseHtml(html).all().flatMap((e) => Object.keys(e.attrs)).filter((k) => /^on/i.test(k))).toEqual([]);
    const p = page(html);
    await steps(p)[1]!.fire("click");
    const words = `x' onmouseover='alert(1) → it's "quoted": &lt;img src=x onerror=alert(2)&gt; &amp;`;
    expect(p.pb.querySelector(".pb-say")!.textContent).toBe(words);
    expect(p.pb.querySelector(".pb-say")!.children).toHaveLength(0);
    expect(p.pb.getAttribute("aria-label")).toBe(`Step through: cap" onfocus="alert(3)`);
    // The strip's caption is set as text too: no element was created from it.
    const t = page(traceHtml(ok, `cap" onfocus="alert(3)`));
    expect(parseHtml(traceHtml(ok, "c")).all().flatMap((e) => Object.keys(e.attrs)).filter((k) => /^on/i.test(k))).toEqual([]);
    await key(t, "ArrowRight"); await key(t, "ArrowRight");
    expect(t.pb.querySelector(".pb-t")!.textContent).toBe(words);
    expect(t.pb.querySelector(".pb-t")!.children).toHaveLength(0);
  });
  it("is in the built page with its script, and the CSP is unchanged", () => {
    const { doc, errors } = parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::flow{id=f1 section=s caption="One checkout"}\n\`\`\`flow\n${CHECKOUT}\n\`\`\`\n:::\n\n:::sequence{id=q1 section=s caption="Calls"}\n\`\`\`sequence\n${CALLS}\n\`\`\`\n:::\n`, "t.md");
    expect(errors).toEqual([]);
    const html = renderDoc(doc);
    expect(html).toMatch(/http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
    const main = parseHtml(/<main[^>]*>([\s\S]*?)<\/main>/.exec(html)![1]!);
    expect(main.querySelectorAll(".flowrec > .pb")).toHaveLength(1);
    expect(main.querySelectorAll(".seqrec > .pb")).toHaveLength(1);
    const js = /<script type="module">([\s\S]*)<\/script>/.exec(html)![1]!;
    expect(() => new Function(js.replace(/\bawait import\(/g, "await imp("))).not.toThrow();
    expect(js).toContain("wirePlayback(main)");
  });
});

describe("a flow record's step list is its player", () => {
  const start = (still = false) => page(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"), still);
  it("is idle until asked: nothing dimmed, no row current, one tab stop on the first step", () => {
    const p = start();
    expect(p.fl.classList.contains("play")).toBe(false);
    expect(now(p)).toEqual([]);
    expect(rowNow(p)).toBe(".......");
    expect(steps(p).map((b) => b.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1", "-1", "-1", "-1"]);
  });
  it("pressing a row shows its hop: the box and edge are marked, what came before stays lit, and pressing it again lets go", async () => {
    const p = start();
    await steps(p)[3]!.fire("click");
    expect(p.fl.classList.contains("play")).toBe(true);
    expect(now(p).sort()).toEqual(["C>P", "P"]);
    expect(seen(p).sort()).toEqual(["B", "B>C", "C", "C>I", "I"]);
    expect(rowNow(p)).toBe("...N...");
    expect(steps(p).map((b) => b.getAttribute("tabindex")).indexOf("0")).toBe(3);
    expect(p.reveals.map((e) => e.getAttribute("data-id"))).toEqual(["P"]);
    // A pointer press (detail 1) on the row being shown lets it go.
    await steps(p)[3]!.fire("click", { detail: 1 } as never);
    expect(p.fl.classList.contains("play")).toBe(false);
    expect(rowNow(p)).toBe(".......");
  });
  it("arrow keys on a step walk the rows and stop at the ends; Home and End jump", async () => {
    const p = start();
    // The first press shows the row the reader is on.
    await key(p, "ArrowDown", steps(p)[0]!);
    expect(rowNow(p)).toBe("N......");
    await key(p, "ArrowDown", steps(p)[0]!);
    expect(rowNow(p)).toBe(".N.....");
    expect(steps(p)[1]!.focused).toBe(1);
    await key(p, "End", steps(p)[1]!);
    expect(rowNow(p)).toBe("......N");
    await key(p, "ArrowDown", steps(p)[6]!);
    expect(rowNow(p)).toBe("......N");
    await key(p, "Home", steps(p)[6]!);
    expect(rowNow(p)).toBe("N......");
    // A shortcut with a modifier belongs to the browser.
    await steps(p)[0]!.fire("keydown", { key: "ArrowDown", metaKey: true } as never);
    expect(rowNow(p)).toBe("N......");
  });
  it("Play advances on a timer, Pause holds, the end stops the timer, and a press on a row pauses", async () => {
    const p = start();
    const play = p.pb.querySelector(".pb-play") as El;
    await play.fire("click");
    expect(play.getAttribute("aria-pressed")).toBe("true");
    expect(play.textContent).toBe("Pause");
    expect(rowNow(p)).toBe("N......");
    expect(p.timers).toHaveLength(1);
    p.timers.shift()!();
    expect(rowNow(p)).toBe(".N.....");
    await play.fire("click");
    expect(play.getAttribute("aria-pressed")).toBe("false");
    expect(p.timers).toHaveLength(0);
    await play.fire("click");
    expect(rowNow(p)).toBe("..N....");
    for (let k = 0; k < 10 && p.timers.length; k++) p.timers.shift()!();
    expect(rowNow(p)).toBe("......N");
    expect(play.getAttribute("aria-pressed")).toBe("false");
    // Play at the end starts over; a row pressed by hand pauses the walk.
    await play.fire("click");
    expect(rowNow(p)).toBe("N......");
    await steps(p)[4]!.fire("click");
    expect(play.getAttribute("aria-pressed")).toBe("false");
    expect(p.timers).toHaveLength(0);
    expect(rowNow(p)).toBe("....N..");
  });
  it("with reduced motion there is no Play, and the rows still step", async () => {
    const p = start(true);
    expect((p.pb.querySelector(".pb-play") as El).hidden).toBe(true);
    await steps(p)[1]!.fire("click");
    expect(p.timers).toHaveLength(0);
    expect(now(p).sort()).toEqual(["B>C", "C"]);
  });
  it("wiring twice (a redraw re-runs it) does not double the handlers", async () => {
    const p = start();
    p.wire();
    await key(p, "ArrowDown", steps(p)[0]!);
    expect(rowNow(p)).toBe("N......");
  });
});

describe("the strip player in the page (a mock's press trace)", () => {
  const start = (still = false) => page(traceHtml(flow(CHECKOUT), "One checkout"), still);

  it("is idle until asked: nothing dimmed, Back disabled", () => {
    const p = start();
    expect(p.fl.classList.contains("play")).toBe(false);
    expect(now(p)).toEqual([]);
    expect(p.pb.querySelector(".pb-prev")!.disabled).toBe(true);
    expect(cap(p)).toBe("7 steps | ");
  });
  it("Next walks node by node: the active box and edge are marked, what came before stays lit, the rest dims", async () => {
    const p = start();
    const next = p.pb.querySelector(".pb-next") as El;
    await next.fire("click");
    expect(p.fl.classList.contains("play")).toBe(true);
    expect(now(p)).toEqual(["B"]);
    expect(cap(p)).toBe("Step 1 of 7 | Start at Buyer");
    await next.fire("click");
    expect(now(p).sort()).toEqual(["B>C", "C"]);
    expect(seen(p)).toEqual(["B"]);
    expect(cap(p)).toBe("Step 2 of 7 | Buyer → Checkout: picks seats");
    await next.fire("click"); await next.fire("click");
    expect(now(p).sort()).toEqual(["C>P", "P"]);
    expect(seen(p).sort()).toEqual(["B", "B>C", "C", "C>I", "I"]);
    // The list view follows: the row for the edge being walked.
    const rows = p.root.querySelectorAll(".hops li");
    expect(rows.map((r) => r.classList.contains("pb-now"))).toEqual([false, false, true, false, false, false]);
    // The dots: three behind, one current.
    const dots = p.pb.querySelectorAll(".pb-dot");
    expect(dots.map((d) => (d.classList.contains("now") ? "N" : d.classList.contains("seen") ? "s" : ".")).join("")).toBe("sssN...");
    // Each step asks the frame to bring its box into view.
    expect(p.reveals.map((e) => e.getAttribute("data-id"))).toEqual(["B", "C", "I", "P"]);
  });
  it("stops at the last step and Back returns to idle", async () => {
    const p = start();
    await key(p, "End");
    expect(cap(p)).toBe("Step 7 of 7 | Bank → Paywell: approves late");
    expect(p.pb.querySelector(".pb-next")!.disabled).toBe(true);
    await key(p, "ArrowRight");
    expect(cap(p)).toContain("Step 7 of 7");
    await key(p, "Home");
    expect(cap(p)).toContain("Step 1 of 7");
    await key(p, "ArrowLeft");
    expect(p.fl.classList.contains("play")).toBe(false);
    expect(now(p).concat(seen(p))).toEqual([]);
    expect(cap(p)).toBe("7 steps | ");
    await key(p, "ArrowLeft");
    expect(cap(p)).toContain("7 steps");
  });
  it("Play advances on a timer, Pause holds, and the end stops the timer", async () => {
    const p = start();
    const play = p.pb.querySelector(".pb-play") as El;
    await play.fire("click");
    expect(play.getAttribute("aria-pressed")).toBe("true");
    expect(play.textContent).toBe("Pause");
    expect(cap(p)).toContain("Step 1 of 7");
    expect(p.timers).toHaveLength(1);
    p.timers.shift()!();
    expect(cap(p)).toContain("Step 2 of 7");
    await play.fire("click");
    expect(play.getAttribute("aria-pressed")).toBe("false");
    expect(p.timers).toHaveLength(0);
    expect(cap(p)).toContain("Step 2 of 7");
    await play.fire("click");
    expect(cap(p)).toContain("Step 3 of 7");
    for (let k = 0; k < 10 && p.timers.length; k++) p.timers.shift()!();
    expect(cap(p)).toContain("Step 7 of 7");
    expect(play.getAttribute("aria-pressed")).toBe("false");
    expect(p.timers).toHaveLength(0);
    // Play at the end starts over.
    await play.fire("click");
    expect(cap(p)).toContain("Step 1 of 7");
  });
  it("space toggles Play on the control, arrows step, and stepping by hand pauses", async () => {
    const p = start();
    const e = await key(p, " ");
    expect(e.defaultPrevented).toBe(true);
    expect(p.pb.querySelector(".pb-play")!.getAttribute("aria-pressed")).toBe("true");
    await key(p, "ArrowRight");
    expect(p.pb.querySelector(".pb-play")!.getAttribute("aria-pressed")).toBe("false");
    expect(cap(p)).toContain("Step 2 of 7");
    // Space on a button is left to the button: the key handler must not fire Play as well.
    const onBtn = await key(p, " ", p.pb.querySelector(".pb-next") as El);
    expect(onBtn.defaultPrevented).toBe(false);
    expect(p.pb.querySelector(".pb-play")!.getAttribute("aria-pressed")).toBe("false");
    // A shortcut with a modifier belongs to the browser.
    await p.pb.fire("keydown", { key: "ArrowRight", metaKey: true } as never);
    expect(cap(p)).toContain("Step 2 of 7");
  });
  it("a dot jumps to its step", async () => {
    const p = start();
    await (p.pb.querySelectorAll(".pb-dot")[4] as El).fire("click");
    expect(cap(p)).toBe("Step 5 of 7 | Paywell → Bank: asks the bank");
  });
  it("with reduced motion nothing plays by itself, and stepping still works", async () => {
    const p = start(true);
    const play = p.pb.querySelector(".pb-play") as El;
    expect(play.hidden).toBe(true);
    await key(p, " ");
    expect(p.timers).toHaveLength(0);
    expect(cap(p)).toContain("Step 1 of 7");
    await key(p, "ArrowRight");
    expect(cap(p)).toContain("Step 2 of 7");
    expect(now(p).sort()).toEqual(["B>C", "C"]);
  });
  it("wiring twice (a redraw re-runs it) does not double the handlers", async () => {
    const p = start();
    p.wire();
    await key(p, "ArrowRight");
    expect(cap(p)).toContain("Step 1 of 7");
  });
  it("damaged step data leaves the drawing alone", () => {
    const html = flowRecordHtml(flow(CHECKOUT), "c", "f1").replace(/data-steps="[^"]*"/, 'data-steps="{not json"');
    expect(() => page(html)).not.toThrow();
    expect(() => page(traceHtml(flow(CHECKOUT), "c").replace(/data-steps="[^"]*"/, 'data-steps="{not json"'))).not.toThrow();
  });
});

describe("point at a box to trace", () => {
  it("hover lights the whole path through the box and leaving clears it", async () => {
    const p = page(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"));
    const node = (id: string) => p.fl.querySelectorAll(".fl-node").find((n) => n.getAttribute("data-id") === id) as El;
    await node("I").fire("pointerenter");
    expect(p.fl.classList.contains("hl")).toBe(true);
    expect(ids(p.fl.querySelectorAll(".on")).sort()).toEqual(["B", "B>C", "C", "C>I", "I"]);
    await node("I").fire("pointerleave");
    expect(p.fl.classList.contains("hl")).toBe(false);
    expect(p.fl.querySelectorAll(".on")).toHaveLength(0);
  });
  it("keyboard focus traces too", async () => {
    const p = page(flowRecordHtml(flow(CHECKOUT), "One checkout", "f1"));
    const o = p.fl.querySelectorAll(".fl-node").find((n) => n.getAttribute("data-id") === "O") as El;
    await o.fire("focus");
    expect(ids(p.fl.querySelectorAll(".on")).sort()).toEqual(["B", "B>C", "C", "C>P", "K", "K>P", "O", "P", "P>K", "P>O"]);
    await o.fire("blur");
    expect(p.fl.querySelectorAll(".on")).toHaveLength(0);
  });
});

describe("sequence playback in the page", () => {
  it("walks message by message from its step list, lighting the two participants and the row", async () => {
    const p = page(sequenceRecordHtml(seq(CALLS), "Calls", "q1"));
    const msgs = p.fl.querySelectorAll(".sq-msg");
    // Three messages are three rows; the note is a row of its own and not a step.
    expect(p.pb.querySelectorAll(".fl-steps > li")).toHaveLength(4);
    expect(rows(p)).toHaveLength(3);
    await key(p, "ArrowDown", steps(p)[0]!);
    expect(p.pb.querySelector(".pb-say")!.textContent).toBe("Buyer → Checkout: Pay");
    expect(msgs.map((m) => m.classList.contains("pb-now"))).toEqual([true, false, false]);
    expect(now(p).filter((x) => !x.includes(">")).sort()).toEqual(["Buyer", "Checkout"]);
    await key(p, "ArrowDown", steps(p)[0]!);
    expect(msgs.map((m) => (m.classList.contains("pb-now") ? "N" : m.classList.contains("pb-seen") ? "s" : ".")).join("")).toBe("sN.");
    expect(now(p).filter((x) => !x.includes(">")).sort()).toEqual(["Bank", "Checkout"]);
    expect(rowNow(p)).toBe(".N.");
    expect(p.fl.classList.contains("play")).toBe(true);
  });
});
