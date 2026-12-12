// The reader's page running against the renderer's own HTML: the whole built page (tests/whole-page.ts), opened as a
// reader opens it. There is one view now: the lens and depth harness this file once carried left with those controls.
import { parseDoc } from "../src/parse.js";
import type { Doc as RecDoc } from "../src/records.js";
import type { RenderAssets } from "../src/render.js";
import { wholePage } from "./whole-page.js";
import type { El } from "./fake-dom.js";

export function parse(body: string, front = "sections:\n  - id: s\n    title: Section\n  - id: t\n    title: Other\n"): RecDoc {
  const res = parseDoc(`---\ntitle: T\n${front}---\n\n${body}\n`, "t.md");
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
}

export type HonestPage = ReturnType<typeof honestPage>;

/** The built page of a doc, with its script running. */
export function honestPage(doc: RecDoc, opts: { /** The browser's storage: a FakeStorage, or anything that stands in for one (one that throws, say). */ storage?: unknown; assets?: RenderAssets } = {}) {
  const p = wholePage(doc, { ...(opts.storage !== undefined ? { storage: opts.storage } : {}), ...(opts.assets ? { assets: opts.assets } : {}) });
  if (p.errors.length) throw p.errors[0];
  return {
    ...p,
    /** The reading time the meta line shows for what is open on the page: "3 min". */
    line: () => { p.api.readNow(); return p.document.getElementById("meta-min")?.textContent ?? ""; },
    click: async (el: El | null) => { const e = await p.click(el); p.api.readNow(); return e; },
  };
}
