// The whole built page in the fake DOM: the body renderDoc wrote, and the page's own script, exactly the text the
// file carries, run as written. No part of the viewer is a stand-in here; only the browser is (history, storage, layout).
import { parseDoc } from "../src/parse.js";
import { renderDoc, type RenderAssets } from "../src/render.js";
import type { Doc as RecDoc } from "../src/records.js";
import { Doc, El, FakeStorage, cssEscape, parseHtml } from "./fake-dom.js";

export interface WholeOpts {
  /** The address the page is opened at, "#lens=eng&r=c1". */
  hash?: string;
  /** The browser's storage, or anything standing in for it (an object whose methods throw, for blocked cookies). */
  storage?: unknown;
  width?: number;
  /** Last word on the page's globals before its script runs: a history that refuses, say. */
  before?: (env: Record<string, unknown>) => void;
  assets?: RenderAssets;
  /** prefers-reduced-motion. Default true: the fake has no animation clock. */
  reducedMotion?: boolean;
}

type Listener = (e: Record<string, unknown>) => void;

/** A browser history: entries are addresses; back and forward move between them and tell the page, as a browser does. */
export class FakeHistory {
  entries: string[];
  states: unknown[] = [null];
  at = 0;
  pushes = 0;
  replaces = 0;
  constructor(private loc: { hash: string }, private fire: (type: string) => void) { this.entries = [loc.hash]; }
  get length(): number { return this.entries.length; }
  get state(): unknown { return this.states[this.at] ?? null; }
  pushState(s: unknown, _t: string, url: string): void { this.entries.length = this.states.length = this.at + 1; this.entries.push(url); this.states.push(s); this.at++; this.loc.hash = url; this.pushes++; }
  replaceState(s: unknown, _t: string, url: string): void { this.entries[this.at] = url; this.states[this.at] = s; this.loc.hash = url; this.replaces++; }
  private go(to: number): boolean {
    if (to < 0 || to >= this.entries.length) return false;
    const was = this.loc.hash;
    this.at = to; this.loc.hash = this.entries[to] as string;
    this.fire("popstate");
    if (was !== this.loc.hash) this.fire("hashchange");
    return true;
  }
  /** False when there is nothing to go back to: the browser would leave the document. */
  back(): boolean { return this.go(this.at - 1); }
  forward(): boolean { return this.go(this.at + 1); }
  /** The reader types an address (or follows a plain #link): a new entry, then the events. */
  navigate(hash: string): void { const was = this.loc.hash; this.entries.length = this.states.length = this.at + 1; this.entries.push(hash); this.states.push(null); this.at++; this.loc.hash = hash; this.fire("popstate"); if (was !== hash) this.fire("hashchange"); }
}

const built = new Map<string, string>();

export function wholePage(input: string | RecDoc, o: WholeOpts = {}) {
  let doc: RecDoc;
  if (typeof input === "string") { const res = parseDoc(input, "doc.md"); if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; ")); doc = res.doc; } else doc = input;
  // One build per source: a test that opens the same doc at fifty addresses renders it once.
  const key = typeof input === "string" && !o.assets ? input : null;
  const html = (key !== null && built.get(key)) || renderDoc(doc, undefined, { standalone: true, ...o.assets });
  if (key !== null) built.set(key, html);
  // The page swallows what its first navApply throws (a browser must still open the doc); here it is kept in `errors`, so a test can say why nothing moved.
  const script = (/<script type="module">([\s\S]*?)<\/script>/.exec(html)![1] as string).replace("try{navApply(true);}catch(e){}", "try{navApply(true);}catch(e){__errors.push(e);}");
  const bodyHtml = /<body>([\s\S]*)<\/body>/.exec(html)![1] as string;
  const document = new Doc();
  // Data blocks stay in the page (the script reads them); the page script itself is run below, not parsed.
  const data = [...bodyHtml.matchAll(/<script type="application\/json" id="([\w-]+)">([\s\S]*?)<\/script>/g)];
  document.body.append(...parseHtml(bodyHtml.replace(/<script[\s\S]*?<\/script>/g, "")).kids);
  // The page's meta tags (the doc id and key a served or built page carries), where the script looks for them.
  for (const m of html.matchAll(/<meta name="([^"]+)" content="([^"]*)">/g)) { const e = new El("meta"); e.setAttribute("name", m[1] as string); e.setAttribute("content", (m[2] as string).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")); document.head.append(e); }
  for (const d of data) { const s = new El("script"); s.setAttribute("type", "application/json"); s.id = d[1] as string; s.append(d[2] as string); document.body.append(s); }
  // Outermost first: a template's children (inner templates too) move into its content, as the browser parses them.
  const tpl = (e: El) => { for (const c of [...e.children]) { if (c.tag === "template") tpl(c.content as El); else tpl(c); } };
  tpl(document.body);
  const main = document.getElementById("doc") as El;
  const storage = (o.storage ?? new FakeStorage()) as FakeStorage;
  const winOn = new Map<string, Listener[]>();
  const fire = (type: string, ev: Record<string, unknown> = {}) => { for (const fn of winOn.get(type) ?? []) fn({ type, ...ev }); };
  const location = { hash: o.hash ?? "", protocol: "file:", reload() {} };
  const history = new FakeHistory(location, fire);
  const timers: (() => void)[] = [];
  const frames: (() => void)[] = [];
  const width = o.width ?? 1440;
  const errors: unknown[] = [];
  const env: Record<string, unknown> = {
    document: Object.assign(Object.create(document) as Doc, { title: /<title>([^<]*)<\/title>/.exec(html)![1], fonts: undefined }),
    location, history, localStorage: storage, sessionStorage: new FakeStorage(),
    matchMedia: (q: string) => ({ matches: /prefers-reduced-motion/.test(q) ? o.reducedMotion !== false : /max-width:\s*(\d+)px/.test(q) ? width <= +(/max-width:\s*(\d+)px/.exec(q) as RegExpExecArray)[1]! : /min-width:\s*1280px/.test(q) ? width >= 1280 : false, addEventListener() {} }),
    addEventListener: (type: string, fn: Listener) => { winOn.set(type, [...(winOn.get(type) ?? []), fn]); },
    innerWidth: width, innerHeight: 900, visualViewport: undefined,
    // No layout here: a computed style has no value for any property (the outline's scroll-spy reads --bar-h and falls back).
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    // One frame: everything asked for since the last flush runs once, as a browser's next frame would.
    requestAnimationFrame: (fn: () => void) => { frames.push(fn); return frames.length; },
    getSelection: () => ({ rangeCount: 0, isCollapsed: true, removeAllRanges() {} }), NodeFilter: { SHOW_TEXT: 4 },
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => {},
    fetch: async () => { throw new TypeError("Failed to fetch"); },
    navigator: { clipboard: { writeText: async () => {} } },
    ResizeObserver: class { observe() {} disconnect() {} }, CSS: { escape: cssEscape },
    scrollTo: () => {}, open: () => null, print: () => {}, postMessage: () => {},
    Blob: class {}, URL: globalThis.URL, Element: El, __errors: errors,
  };
  o.before?.(env);
  const names = Object.keys(env);
  // Only what the script still has: the depth helpers (levelOf, applyDepth) left with the one simple view (s3b).
  const pick = ["readNow", "readCount", "readItems", "navParse", "navBuild"].map((k) => `${k}:typeof ${k}==="undefined"?undefined:${k}`).join(",");
  const api = new Function(...names, `${script}\nreturn {${pick}};`)(...names.map((k) => env[k])) as {
    readNow: () => void; readCount: (items: unknown[]) => { shown: number; total: number; words: number; visuals: number; minutes: number }; readItems: () => unknown[]; navParse: (h: string) => Record<string, unknown>; navBuild: (s: Record<string, unknown>) => string;
  };
  const up = (e: El): boolean => (e === main ? true : e.hidden ? false : e.parent ? up(e.parent) : true);
  const rec = (id: string) => main.querySelectorAll("[data-record-id]").find((e) => e.getAttribute("data-record-id") === id) ?? null;
  const flush = () => { for (const f of frames.splice(0)) f(); for (const t of timers.splice(0)) t(); for (const f of frames.splice(0)) f(); };
  /** What a reader can see: the text of main, leaving out everything hidden and everything inside a closed record. */
  const seen = (e: El): string => {
    if (e.hidden || e.tag === "template" || e.tag === "style") return "";
    const closed = e.tag === "details" && !e.open;
    return e.kids.map((k) => (k instanceof El ? (closed && k.tag !== "summary" ? "" : seen(k)) : k.textContent)).join("");
  };
  return {
    document, main, storage, location, history, api, errors, flush, fire, rec, html,
    shown: () => main.querySelectorAll(".rec").filter(up).map((e) => e.getAttribute("data-record-id") as string),
    visible: (id: string) => { const r = rec(id); return !!r && up(r); },
    text: () => seen(main).replace(/\s+/g, " ").trim(),
    note: () => { const n = document.getElementById("nav-note") as El; return n.hidden ? "" : n.textContent.replace(/Dismiss$/, ""); },
    click: async (el: El | null) => { if (!el) throw new Error("nothing to click"); const e = await el.fire("click", { button: 0 }); flush(); return e; },
    active: () => document.activeElement,
  };
}
