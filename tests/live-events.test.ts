// /events lifecycle: the stream cap, the watcher's life, a watcher that fails, New doc, close, and one hash for both sides.
import { request } from "node:http";
import { renameSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll, vi } from "vitest";
import { AUTHOR_HEADER, META_AUTHOR, META_BASE } from "../src/brand.js";
import { call, closeAll, meta, serveDoc } from "./guide-page.js";

const spy = vi.hoisted(() => ({ opened: 0, closed: 0, onError: [] as (() => void)[], fail: false }));
vi.mock("../src/watch.js", async (orig) => {
  const m = await orig<typeof import("../src/watch.js")>();
  return {
    ...m,
    watchDoc: (file: string, cb: (h: string) => void, o: { debounceMs?: number; onError?: () => void } = {}) => {
      const w = m.watchDoc(file, cb, { debounceMs: 30, ...o });
      if (!w) return w;
      // The server's history keeps a watcher of its own on the doc for as long as it serves it (versions.ts): not the /events one counted here.
      if (/versions\.[tj]s/.test(new Error().stack ?? "")) return w;
      spy.opened++;
      if (o.onError) spy.onError.push(o.onError);
      return { close: () => { spy.closed++; w.close(); } };
    },
  };
});

afterAll(closeAll);
const DOC = `---\ntitle: Holds\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=pending}\nA hold lasts ten minutes.\n:::\n`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function open(port: number, token: string): Promise<{ status: number; lines: string[]; ended: () => boolean; close: () => void }> {
  return new Promise((resolve, reject) => {
    const lines: string[] = [];
    let ended = false;
    const req = request({ host: "127.0.0.1", port, path: "/events", headers: { host: `127.0.0.1:${port}`, [AUTHOR_HEADER]: token } }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (c: string) => lines.push(...c.split("\n")));
      res.on("end", () => { ended = true; });
      res.on("close", () => { ended = true; });
      resolve({ status: res.statusCode ?? 0, lines, ended: () => ended, close: () => req.destroy() });
    });
    req.on("error", (e) => { if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") reject(e); });
    req.end();
  });
}
const tokenOf = async (port: number) => meta((await call(port, "GET", "/")).text, META_AUTHOR);

describe("/events lifecycle", () => {
  it("refuses the ninth stream with 429 and takes one again when one closes", async () => {
    const s = await serveDoc(DOC);
    const tok = await tokenOf(s.port);
    const streams = [];
    for (let i = 0; i < 8; i++) streams.push(await open(s.port, tok));
    expect(streams.map((x) => x.status)).toEqual(Array(8).fill(200));
    expect((await open(s.port, tok)).status).toBe(429);
    streams[0]!.close();
    await sleep(100);
    const again = await open(s.port, tok);
    expect(again.status).toBe(200);
    again.close();
    for (const x of streams) x.close();
  });
  it("starts one watcher for any number of streams and stops it when the last one closes", async () => {
    const s = await serveDoc(DOC);
    const tok = await tokenOf(s.port);
    const o0 = spy.opened, c0 = spy.closed;
    const a = await open(s.port, tok), b = await open(s.port, tok);
    expect(spy.opened - o0).toBe(1);
    a.close();
    await sleep(100);
    expect(spy.closed - c0).toBe(0);
    b.close();
    await sleep(100);
    expect(spy.closed - c0).toBe(1);
  });
  it("a failing watcher is closed and cleared, every stream is ended, and the next stream gets a fresh one", async () => {
    const s = await serveDoc(DOC);
    const tok = await tokenOf(s.port);
    const a = await open(s.port, tok);
    const o0 = spy.opened, c0 = spy.closed;
    spy.onError.at(-1)!();
    await sleep(100);
    expect(spy.closed - c0).toBe(1);
    expect(a.ended()).toBe(true);
    const b = await open(s.port, tok);
    expect(b.status).toBe(200);
    expect(spy.opened - o0).toBe(1);
    b.close();
  });
  it("New doc (POST /author/new) stops the watcher and ends every stream", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const tok = meta(html, META_AUTHOR);
    const a = await open(s.port, tok);
    const c0 = spy.closed;
    const r = await call(s.port, "POST", "/author/new", { title: "Another one", name: "another.md", base: meta(html, META_BASE) }, { [AUTHOR_HEADER]: tok });
    expect(r.status).toBe(201);
    await sleep(100);
    expect(spy.closed - c0).toBe(1);
    expect(a.ended()).toBe(true);
  });
  it("server.close() ends open streams and stops the watcher", async () => {
    const s = await serveDoc(DOC);
    const tok = await tokenOf(s.port);
    const a = await open(s.port, tok);
    const c0 = spy.closed;
    closeAll();
    await sleep(150);
    expect(a.ended()).toBe(true);
    expect(spy.closed - c0).toBe(1);
  });
});

describe("one hash on both sides", () => {
  it("the hash in 'changed' equals the base the page then loads, for CRLF and bytes that are not UTF-8", async () => {
    const s = await serveDoc(DOC);
    const tok = await tokenOf(s.port);
    const a = await open(s.port, tok);
    await sleep(100);
    const [pre, post] = DOC.split("ten minutes.").map((x) => x.replace(/\n/g, "\r\n"));
    const bytes = Buffer.concat([Buffer.from(pre as string), Buffer.from("ten "), Buffer.from([0xff]), Buffer.from(" minutes."), Buffer.from(post as string)]);
    const t = `${s.file}.t`;
    writeFileSync(t, bytes);
    renameSync(t, s.file);
    await sleep(500);
    const sent = a.lines.filter((l) => l.startsWith("data:"));
    expect(sent).toHaveLength(1);
    const base = meta((await call(s.port, "GET", "/")).text, META_BASE);
    expect(JSON.parse(sent[0]!.slice(5)).hash).toBe(base);
    a.close();
  });
});

describe("which comments carry the author token", () => {
  it("one saved by a click this session does; one the page kept earlier and re-sends does not", async () => {
    const { askPage } = await import("./ask-page.js");
    const { FakeStorage } = await import("./fake-dom.js");
    const { STORAGE_PREFIX } = await import("../src/brand.js");
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const authorPage = { token: meta(html, META_AUTHOR), base: meta(html, META_BASE) };
    const local = new FakeStorage({ [`${STORAGE_PREFIX}-name`]: "Dana" });
    const open = (base?: string) => askPage({ src: s.read(), docId: "d.md", edit: true, authorPage, local, ...(base ? { base } : {}) });
    // The server is away: the comment stays in this browser's storage, which other pages on the same port can read.
    const away = await open();
    await away.compose("c1", "Kept while away");
    const back = await open(`http://127.0.0.1:${s.port}`);
    await back.idle();
    const resent = back.sent.filter((x) => x.method === "POST" && x.url === "/reviews");
    expect(resent).toHaveLength(1);
    expect(resent[0]!.headers[AUTHOR_HEADER]).toBeUndefined();
    await back.compose("c1", "Typed now");
    await back.idle();
    const typed = back.sent.filter((x) => x.method === "POST" && x.url === "/reviews").at(-1)!;
    expect(typed.body.text).toBe("Typed now");
    expect(typed.headers[AUTHOR_HEADER]).toBe(authorPage.token);
  });
});
