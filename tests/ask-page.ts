// The reader page with the real ask script running in the fake DOM: the renderer's own header, records and popup markup.
// `fetch` goes to a real server when `base` is given, to `handler` otherwise, and fails like a dead server with neither.
import { parseDoc } from "../src/parse.js";
import { renderBody, renderDoc } from "../src/render.js";
import { askHtml, askScript } from "../src/ask-client.js";
import { authorScript } from "../src/author-client.js";
import { walkScript } from "../src/walkthrough-client.js";
import { STORE_JS } from "../src/store-client.js";
import { STORAGE_PREFIX } from "../src/brand.js";
import type { Review } from "../src/reviews.js";
import { Doc, El, FakeStorage, h, parseHtml } from "./fake-dom.js";

export interface PageOpts {
  src: string;
  /** http://127.0.0.1:port of a server started by the test. */
  base?: string;
  handler?: (url: string, method: string, body: any) => { status: number; json: unknown } | Promise<{ status: number; json: unknown }>;
  /** "file:" for a built page opened from disk. */
  protocol?: string;
  author?: boolean;
  /** The reader's remembered name. Pass "" for a first visit. */
  name?: string;
  local?: FakeStorage;
  session?: FakeStorage;
  width?: number;
  height?: number;
  now?: number;
  docId?: string;
  /** Run the author's edit script too (author mode). */
  edit?: boolean;
  /** Author mode: what the last change was, when the server can undo it. */
  undo?: string;
  /** The lens the ask client still reads from main (S4 removes it); the draw is the same whatever it says. */
  lens?: "po" | "eng" | "vis";
  /** Author mode against a real server: the token and file hash that server put in its page. */
  authorPage?: { token: string; base: string };
  /** The query of the address the page was opened at, such as "?guide=1". */
  search?: string;
}

export async function askPage(o: PageOpts) {
  const { doc, errors } = parseDoc(o.src, "doc.md");
  if (errors.length) throw new Error(errors.map((e) => e.message).join("; "));
  const document = new Doc();
  if (o.author) document.documentElement.setAttribute("data-author", "");
  const full = renderDoc(doc, o.edit ? { token: o.authorPage?.token ?? "tok", base: o.authorPage?.base ?? "base0", ...(o.undo !== undefined ? { undo: o.undo } : {}) } : undefined, o.docId ? { docId: o.docId } : undefined);
  if (o.edit) document.documentElement.setAttribute("data-author", "");
  const header = /<header class="bar">[\s\S]*?<\/header>/.exec(full)![0];
  // The Menu is the floating launcher at the foot of the page, outside the header: the one line after the ask markup.
  const launcher = /<div class="hm-host hm-more launcher"[^\n]*/.exec(full)![0];
  const metas =[...full.matchAll(/<meta name="[^"]+" content="[^"]*">/g)].map((m) => m[0]).join("");
  document.head.append(...parseHtml(metas).kids);
  const main = h("main", { id: "doc", "data-lens": o.lens ?? "po" });
  main.append(...parseHtml(renderBody(doc)).kids);
  document.body.append(...parseHtml(header).kids, main, ...parseHtml(askHtml()).kids, ...parseHtml(launcher).kids);
  // The record bodies the author's text editor starts from, as the page carries them.
  for (const data of full.matchAll(/<script type="application\/json" id="([\w-]+)">([\s\S]*?)<\/script>/g)) document.body.append(h("script", { type: "application/json", id: data[1] as string }, data[2] as string));
  const local = o.local ?? new FakeStorage(o.name === "" ? {} : { [`${STORAGE_PREFIX}-name`]: o.name ?? "Mara" });
  const session = o.session ?? new FakeStorage();
  const sent: { url: string; method: string; body: any; headers: Record<string, string> }[] = [];
  let pending = 0;
  const fetch = async (url: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    // The author page's live feed is a stream that never ends, which this JSON-only shim cannot read: answer it the way a
    // server without one does (404 ends the feed), and leave it out of `sent` and `pending`. tests/live-author covers it in Chrome.
    if (url === "/events") return { ok: false, status: 404, json: async () => ({}) };
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body) : undefined;
    sent.push({ url, method, body, headers: init?.headers ?? {} });
    pending++;
    try {
      if (o.base) {
        const r = await globalThis.fetch(o.base + url, init as RequestInit);
        const json = await r.json().catch(() => ({}));
        return { ok: r.ok, status: r.status, json: async () => json };
      }
      if (!o.handler) throw new TypeError("Failed to fetch");
      const r = await o.handler(url, method, body);
      return { ok: r.status < 300, status: r.status, json: async () => r.json };
    } finally { pending--; }
  };
  /** Resolves once no request is in flight and the page has had a turn to act on the answers. */
  const idle = async () => {
    for (let quiet = 0; quiet < 3;) { await new Promise((r) => globalThis.setTimeout(r, 1)); quiet = pending === 0 ? quiet + 1 : 0; }
  };
  const timers: (() => void)[] = [];
  const view = { innerWidth: o.width ?? 1440, innerHeight: o.height ?? 900 };
  const blobs: string[] = [];
  El.clicked = [];
  /** Files the page has offered for download: an <a download> it made and clicked. */
  const downloads = { get list() { return El.clicked.filter((a) => a.tag === "a" && a.hasAttribute("download")).map((a) => ({ name: a.getAttribute("download") as string, text: blobs[Number(String((a as unknown as { href: string }).href).slice(5))] as string })); } };
  const clipboard: string[] = [];
  const reloads: number[] = [];
  /** Addresses the page went to by itself (location.assign). */
  const assigned: string[] = [];
  /** Listeners the page put on the window (resize, pagehide, pageshow), so a test can fire them. */
  const winOn = new Map<string, ((e: unknown) => void)[]>();
  const win = { fire(type: string, ev: Record<string, unknown> = {}) { for (const fn of winOn.get(type) ?? []) fn({ type, ...ev }); }, has: (type: string) => (winOn.get(type) ?? []).length > 0 };
  const env: Record<string, unknown> = {
    document, main, fetch, location: { protocol: o.protocol ?? "http:", search: o.search ?? "", reload: () => { reloads.push(1); }, assign: (u: string) => { assigned.push(u); } },
    matchMedia: (q: string) => ({ matches: /max-width:\s*699px/.test(q) ? view.innerWidth < 700 : false, addEventListener() {} }), addEventListener: (type: string, fn: (e: unknown) => void) => { winOn.set(type, [...(winOn.get(type) ?? []), fn]); },
    innerWidth: view.innerWidth, innerHeight: view.innerHeight,
    getSelection: () => ({ rangeCount: 0, isCollapsed: true, removeAllRanges() {} }), NodeFilter: { SHOW_TEXT: 4 },
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => {},
    localStorage: local, sessionStorage: session,
    Date: o.now === undefined ? Date : class extends Date { constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(o.now as number); } static override now() { return o.now as number; } },
    navigator: { clipboard: { writeText: async (t: string) => { clipboard.push(t); } } },
    Blob: class { constructor(public parts: string[], public opts?: unknown) {} },
    URL: Object.assign(class extends URL {}, { createObjectURL: (b: { parts: string[] }) => { blobs.push(b.parts.join("")); return `blob:${blobs.length - 1}`; }, revokeObjectURL() {} }),
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${askScript()}\n${o.edit ? `${STORE_JS}${walkScript()}${authorScript()}\nauthorWire();` : ""}\nreturn {probe,applyAsks,hide,getCur:()=>cur,getAsks:()=>asks,position,restoreDraft,stashDraft};`)(...names.map((k) => env[k])) as {
    probe: () => Promise<void>; applyAsks: () => void; hide: () => void; getCur: () => Record<string, unknown> | null; getAsks: () => Review[]; position: () => void; restoreDraft: () => void; stashDraft: (extra?: unknown) => void;
  };
  await api.probe();
  const $ = (id: string) => document.getElementById(id) as El;
  const rec = (id: string) => main.querySelectorAll("[data-record-id]").find((e) => e.getAttribute("data-record-id") === id) as El;
  const pop = $("ask-pop");
  const slot = (id: string) => pop.querySelectorAll("button").find((b) => b.getAttribute("data-slot") === id) as El;
  /** Press the record's Ask button, as a reader would. */
  const openAsk = async (id: string) => { const b = rec(id).querySelector(".ask-rec") as El; await b.fire("click"); return b; };
  /** Fire an event and wait for the requests it starts to come back. */
  const press = async (el: El, type = "click", init: Record<string, unknown> = {}) => { const e = await el.fire(type, init); await idle(); return e; };
  const type = async (el: El, text: string) => { el.value = text; await el.fire("input"); };
  /** Ask > Comment (or More), write, send. A comment is sent as needing action unless `needs` is false: the composer's own default is FYI. */
  const compose = async (id: string, text: string, how: "comment" | "more" = "comment", needs = true) => {
    await openAsk(id);
    await slot(how).fire("click");
    await type($("ask-text"), text);
    if (how === "comment" && needs) { $("ask-needs").checked = true; await $("ask-needs").fire("change"); }
    await press($("ask-more"), "submit");
  };
  const flush = () => { for (const t of timers.splice(0)) t(); };
  /** What a reader can see: the page's text, leaving out everything under a hidden element. */
  const seen = (e: El): string => (e.hidden ? "" : e.kids.map((k) => (k instanceof El ? seen(k) : k.textContent)).join(""));
  const text = () => seen(document.body);
  return { document, main, pop, $, rec, slot, openAsk, press, idle, type, compose, flush, text, sent, timers, local, session, view, win, get downloads() { return downloads.list; }, clipboard, reloads, assigned, ...api };
}
