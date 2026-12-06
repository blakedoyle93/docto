// A doc in its own folder behind a real author server, and the author's real page script running against it in the
// fake DOM: every request the page makes goes to that server and every write lands in that file.
import { request, type Server } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { guidedDoc } from "../src/guide.js";
import { askPage } from "./ask-page.js";
import { El, FakeStorage } from "./fake-dom.js";

export function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...headers };
    if (payload !== undefined) { h["content-type"] = "application/json"; h["content-length"] = String(Buffer.byteLength(payload)); }
    const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }); });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}
export const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1] as string;

const servers: Server[] = [];
export function closeAll(): void { for (const s of servers.splice(0)) s.close(); }

export const SKELETON = (() => { const m = guidedDoc({ title: "Seats reset at checkout", now: new Date("2026-12-07T10:00:00Z") }); if (!m.ok) throw new Error("no skeleton"); return m.source; })();

export interface Served { dir: string; file: string; port: number; calls: string[]; read: () => string; doc: () => ReturnType<typeof parseDoc>["doc"]; instruct: boolean }

/** `reply`: what the author's claude says when asked (the test seam for the binary). Its presence turns --instruct on. */
export async function serveDoc(source: string = SKELETON, opts: { reply?: () => string; author?: boolean } = {}): Promise<Served> {
  const dir = mkdtempSync(join(tmpdir(), "docto-gpage-"));
  const file = join(dir, "d.md");
  writeFileSync(file, source);
  const calls: string[] = [];
  const instruct = !!opts.reply;
  const s = await startServer({ file, port: 0, answerer: null, author: opts.author ?? true, instruct, instructRunner: async (_b, _a, stdin) => { calls.push(stdin); return JSON.stringify({ result: (opts.reply as () => string)() }); } });
  servers.push(s);
  const read = () => readFileSync(file, "utf8");
  return { dir, file, port: (s.address() as { port: number }).port, calls, read, instruct, doc: () => { const r = parseDoc(read(), file); if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("; ")); return r.doc; } };
}

/** The author's page as the server gives it right now (its token, the hash of the file as it stands). A "reload" in a test is opening it again with the same session storage. */
export async function openPage(s: Served, o: { guide?: boolean; session?: FakeStorage; width?: number; author?: boolean } = {}) {
  const html = (await call(s.port, "GET", "/")).text;
  const edit = o.author ?? true;
  const p = await askPage({
    src: s.read(), base: `http://127.0.0.1:${s.port}`, docId: "d.md", edit, instruct: s.instruct, session: o.session ?? new FakeStorage(),
    ...(edit ? { authorPage: { token: meta(html, "docto-author"), base: meta(html, "docto-base") } } : {}),
    ...(meta(html, "docto-undo") ? { undo: meta(html, "docto-undo") } : {}),
    search: o.guide === false ? "" : "?guide=1", ...(o.width ? { width: o.width } : {}),
  });
  await p.idle();
  const guide = () => p.document.getElementById("guide") as El;
  const gd = (name: string, root: El = guide()) => root.querySelectorAll("[data-gd]").find((e) => e.getAttribute("data-gd") === name) as El;
  const q = (slot: string) => guide().querySelectorAll(".gd-q").find((e) => e.getAttribute("data-slot") === slot) as El;
  const field = (slot: string, f = "text") => q(slot).querySelectorAll("[data-f]").find((e) => e.getAttribute("data-f") === f) as El;
  /** Type into a field and leave it, as a person does: input, then change. */
  const fill = async (el: El, text: string) => { el.value = text; await el.fire("input"); await p.press(el, "change"); };
  const button = (text: string, root: El = p.document.body) => root.querySelectorAll("button").find((b) => b.textContent === text && !hiddenUp(b)) as El;
  const hiddenUp = (e: El | null): boolean => (!e ? false : e.hidden ? true : hiddenUp(e.parent));
  const posts = (path: string) => p.sent.filter((x) => x.method === "POST" && x.url === path);
  return { ...p, guide, gd, q, field, fill, button, posts, steps: () => guide().querySelectorAll(".gd-step"), chip: (slot: string) => q(slot).querySelector(".gd-chip")!.textContent };
}
export type GuidePage = Awaited<ReturnType<typeof openPage>>;
