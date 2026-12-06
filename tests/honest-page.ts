// The reader's page script running against the renderer's own HTML (parsed into the fake DOM): the real depth, read-line
// and filter code, the real markup. The viewer functions the script calls but this file does not test are stand-ins.
import { parseDoc } from "../src/parse.js";
import { APPLY_DEPTH_JS, APPLY_LENS_JS, DEPTH_JS, DEPTH_STATE_JS, renderDoc } from "../src/render.js";
import { READ_JS, READER_SCRIPT } from "../src/reader.js";
import { GRAPH_SCRIPT } from "../src/graph-view.js";
import { STORE_JS } from "../src/store-client.js";
import type { Doc as RecDoc } from "../src/records.js";
import { Doc, El, FakeStorage, parseHtml } from "./fake-dom.js";

export function parse(body: string, front = "sections:\n  - id: s\n    title: Section\n  - id: t\n    title: Other\n"): RecDoc {
  const res = parseDoc(`---\ntitle: T\n${front}---\n\n${body}\n`, "t.md");
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
}

export interface HonestPage {
  document: Doc; main: El; said: string[]; storage: FakeStorage;
  rec: (id: string) => El | null;
  /** Ids of the records on screen: not hidden, and inside nothing hidden. */
  shown: () => string[];
  level: (lv: "summary" | "detail" | "all") => Promise<void>;
  lens: (l: "po" | "eng" | "vis") => void;
  line: () => string;
  click: (el: El | null) => Promise<void>;
  api: { readCount: (items: unknown[]) => { shown: number; total: number; words: number; visuals: number; minutes: number }; readItems: () => unknown[]; levelOf: (sec: El) => string };
}

/** The built page of a doc, with its script running. Starts in the PO lens at the level given (All unless told; `level: null` is the page's own default). */
export function honestPage(doc: RecDoc, opts: { /** null: the level the page itself opens at. */ level?: string | null; /** The browser's storage: a FakeStorage, or anything that stands in for one (one that throws, say). */ storage?: unknown } = {}): HonestPage {
  const html = renderDoc(doc);
  const body = parseHtml(/<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
  const document = new Doc();
  document.body.append(...body.kids);
  for (const t of document.querySelectorAll("template")) {
    const content = new El("div");
    content.append(...t.kids);
    t.tplContent = content;
  }
  const main = document.getElementById("doc") as El;
  const storage = (opts.storage ?? new FakeStorage()) as FakeStorage;
  const said: string[] = [];
  const findRec = (id: string) => main.querySelector(`[data-record-id="${id.replace(/["\\]/g, "")}"]`);
  const env: Record<string, unknown> = {
    document: Object.assign(Object.create(document) as Doc, { title: "T · Doctopus" }), main, localStorage: storage, say: (t: string) => { said.push(t); }, reducedMotion: () => true,
    setTimeout: () => 0, findRec, flashRecord: () => {}, LENSES: ["po", "eng", "vis"], LABELS: { po: "PO", eng: "Engineer", vis: "Visual" },
    history: { pushState: () => {}, replaceState: () => {} }, buildJump: () => {}, addEventListener: () => {},
    // Viewer parts the lens switch calls and these tests do not look at.
    fillFigs: () => {}, wireMocks: () => {}, wireFlows: () => {}, wireSequences: () => {}, wirePlayback: () => {}, trailSync: () => {}, hide: () => {}, applyAsks: () => {},
    matchMedia: () => ({ matches: false }),
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${STORE_JS}${DEPTH_JS}${READ_JS}${DEPTH_STATE_JS}\n${opts.level === null ? "" : `docLevel=${JSON.stringify(opts.level ?? "all")};`}${APPLY_DEPTH_JS}${READER_SCRIPT}${GRAPH_SCRIPT}
    let curLens="po";function lensFromHash(){return curLens;}
    ${APPLY_LENS_JS}
    function setLens(l){curLens=l;applyLens();}
    return {applyLens:setLens,readNow,readCount,readItems,levelOf};`)(...names.map((k) => env[k])) as HonestPage["api"] & { applyLens: (l: string) => void; readNow: () => void };
  api.applyLens("po");
  const up = (e: El): boolean => (e === main ? true : e.hidden ? false : e.parent ? up(e.parent) : true);
  return {
    document, main, said, storage, api,
    rec: findRec,
    shown: () => main.querySelectorAll(".rec").filter(up).map((e) => e.getAttribute("data-record-id") as string),
    level: async (lv) => { await (main.querySelector(`.doc-depth button[data-level="${lv}"]`) as El).fire("click"); api.readNow(); },
    lens: (l) => { api.applyLens(l); },
    line: () => { api.readNow(); return document.getElementById("readline")?.querySelector(".rl-long")?.textContent ?? ""; },
    click: async (el) => { if (!el) throw new Error("nothing to click"); await el.fire("click"); api.readNow(); },
  };
}
