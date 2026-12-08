// Record a walkthrough: the upload routes (author token, size caps, ids), the log shape, the line `docto listen` prints,
// and (in real Chrome with fake media devices) the whole path from the Menu: tab capture, the picker cancelled, and the
// Safari-style fallback. Chrome shots go to docs/render-check/record/.
import { afterAll, describe, expect, it, vi } from "vitest";
import { request, type Server } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { startListen } from "../src/listen.js";
import { loadKey, signWalkthrough, verifyWalkthrough } from "../src/listen-key.js";
import { WT_ID, WT_MAX_MS, WalkthroughStore, cleanDone, cleanEvent } from "../src/walkthrough.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { CALM_SRC } from "./calm-fixture.js";

vi.setConfig({ testTimeout: 30_000 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = loadKey(true)!;

const DOC = `---
title: Walk
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a depth=detail status=pending}
Holds expire before a slow bank approval comes back.
:::

:::claim{id=c2 section=a depth=detail status=pending}
Second claim, read aloud.
:::
`;

interface Rig { dir: string; file: string; s: Server; port: number; token: string }
const servers: Server[] = [];
afterAll(() => { for (const s of servers) s.close(); });

function call(port: number, method: string, path: string, body?: Buffer | string, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(body);
    const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...headers };
    if (payload) h["content-length"] = String(payload.length);
    const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }); });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function rig(opts: { author?: boolean; limits?: { walkthroughChunk?: number; walkthroughBytes?: number } } = {}): Promise<Rig> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-wt-")));
  const file = join(dir, "d.md");
  writeFileSync(file, DOC);
  const s = await startServer({ file, port: 0, ...(opts.author === false ? {} : { author: true }), ...(opts.limits ? { limits: opts.limits } : {}) });
  servers.push(s);
  const port = (s.address() as { port: number }).port;
  const html = (await call(port, "GET", "/")).text;
  return { dir, file, s, port, token: /<meta name="docto-author" content="([^"]+)">/.exec(html)?.[1] ?? "" };
}

let n = 0;
const newId = () => `wt-20261208T10${String(Math.floor(n / 60) % 60).padStart(2, "0")}${String(n++ % 60).padStart(2, "0")}-${(0xabc000 + n).toString(16)}`;
const bin = { "content-type": "application/octet-stream" };
const chunk = (r: Rig, id: string, seq: number, data: Buffer | string, headers: Record<string, string> = {}) =>
  call(r.port, "POST", `/author/walkthrough/${id}/chunk?seq=${seq}`, data, { ...bin, "x-docto-author": r.token, ...headers });
const done = (r: Rig, id: string, body: unknown, headers: Record<string, string> = {}) =>
  call(r.port, "POST", `/author/walkthrough/${id}/done`, JSON.stringify(body), { "content-type": "application/json", "x-docto-author": r.token, ...headers });
const LOG = [
  { t: 0, kind: "start", viewport: { w: 1440, h: 900, dpr: 2 }, lens: "po" },
  { t: 120, kind: "move", x: 300, y: 200, recordId: "c1" },
  { t: 900, kind: "select", recordId: "c1", quote: "before a slow bank approval" },
  { t: 1500, kind: "scroll", y: 640 },
  { t: 2000, kind: "stop" },
];
const DONE = { mime: "video/webm;codecs=vp9,opus", surface: "browser", hasAudio: true, durationMs: 2000, log: LOG };

describe("walkthrough upload routes", () => {
  it("need the author token, and exist only in author mode", async () => {
    const r = await rig();
    const id = newId();
    expect((await chunk(r, id, 0, "abc", { "x-docto-author": "" })).status).toBe(403);
    expect((await chunk(r, id, 0, "abc", { "x-docto-author": "wrong" })).status).toBe(403);
    expect((await done(r, id, DONE, { "x-docto-author": "wrong" })).status).toBe(403);
    expect((await call(r.port, "GET", `/author/walkthrough/${id}/chunk?seq=0`, undefined, { "x-docto-author": r.token })).status).toBe(405);
    expect(existsSync(join(r.dir, "walkthroughs"))).toBe(false);
    const reader = await rig({ author: false });
    expect((await chunk(reader, id, 0, "abc", { "x-docto-author": "x" })).status).toBe(404);
    // A foreign Host is refused like every route.
    expect((await call(r.port, "POST", `/author/walkthrough/${id}/chunk?seq=0`, "abc", { ...bin, host: "evil.test", "x-docto-author": r.token })).status).toBe(403);
  });

  it("refuse an id that is not the page's own shape, before any path is made", async () => {
    const r = await rig();
    // (A dot-dot path is folded away by the URL parser before the route sees it: it reaches no route at all.)
    expect((await chunk(r, "%2e%2e", 0, "abc")).status).toBe(404);
    for (const bad of ["wt-bad","wt-20261208T100000-ABCDEF", "wt-20261208T100000-abcdef0", "x".repeat(300), "a%2Fb"]) {
      const res = await chunk(r, bad, 0, "abc");
      expect(res.status, bad).toBe(400);
    }
    expect((await call(r.port, "POST", "/author/walkthrough/../../x/chunk?seq=0", "abc", { ...bin, "x-docto-author": r.token })).status).toBeGreaterThanOrEqual(400);
    expect(existsSync(join(r.dir, "walkthroughs"))).toBe(false);
    expect(WT_ID.test(newId())).toBe(true);
  });

  it("cap one chunk and one recording, and say so without writing", async () => {
    const r = await rig({ limits: { walkthroughChunk: 1024, walkthroughBytes: 3000 } });
    const big = await chunk(r, newId(), 0, Buffer.alloc(2000, 1));
    expect(big.status).toBe(413);
    expect(existsSync(join(r.dir, "walkthroughs"))).toBe(false);
    const r2 = await rig({ limits: { walkthroughChunk: 2000, walkthroughBytes: 3000 } });
    const id = newId();
    expect((await chunk(r2, id, 0, Buffer.alloc(2000, 1))).status).toBe(200);
    const over = await chunk(r2, id, 1, Buffer.alloc(2000, 2));
    expect(over.status).toBe(413);
    expect(over.json().error).toMatch(/limited to/);
    expect(readFileSync(join(r2.dir, "walkthroughs", id, "media.part"))).toHaveLength(2000);
  });

  it("want the octet-stream type, chunks in order, and one recording at a time", async () => {
    const r = await rig();
    const id = newId();
    expect((await chunk(r, id, 0, "abc", { "content-type": "application/json" })).status).toBe(415);
    expect((await chunk(r, id, 1, "abc")).status).toBe(404);
    expect((await call(r.port, "POST", `/author/walkthrough/${id}/chunk?seq=-1`, "abc", { ...bin, "x-docto-author": r.token })).status).toBe(400);
    expect((await chunk(r, id, 0, "abc")).status).toBe(200);
    expect((await chunk(r, id, 0, "abc")).status).toBe(409);
    expect((await chunk(r, id, 2, "abc")).status).toBe(409);
    expect((await chunk(r, id, 1, "def")).status).toBe(200);
    expect(readFileSync(join(r.dir, "walkthroughs", id, "media.part"), "utf8")).toBe("abcdef");
    const other = await chunk(r, newId(), 0, "zzz");
    expect(other.status).toBe(409);
    expect(other.json().error).toMatch(/wait a minute/);
    // Finishing the first frees the place.
    expect((await done(r, id, DONE)).status).toBe(200);
    expect((await chunk(r, newId(), 0, "zzz")).status).toBe(200);
  });

  it("finish writes the media, the log and a manifest signed with the listen key", async () => {
    const r = await rig();
    const id = newId();
    await chunk(r, id, 0, "AAAA");
    await chunk(r, id, 1, "BBBB");
    const res = await done(r, id, DONE);
    expect(res.status).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, id, dir: `walkthroughs/${id}`, media: "media.webm", signed: true });
    const dir = join(r.dir, "walkthroughs", id);
    expect(readdirSync(dir).sort()).toEqual(["events.jsonl", "manifest.json", "media.webm"]);
    expect(readFileSync(join(dir, "media.webm"), "utf8")).toBe("AAAABBBB");
    const lines = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toEqual(LOG);
    const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    expect(m).toMatchObject({ id, doc: "d.md", mime: "video/webm", media: "media.webm", bytes: 8, hasVideo: true, hasAudio: true, surface: "browser", durationMs: 2000, eventCount: 5 });
    expect(verifyWalkthrough(key, m, m.sig)).toBe(true);
    // A done for a recording that is not running, or twice, is refused.
    expect((await done(r, id, DONE)).status).toBe(404);
    expect((await done(r, newId(), DONE)).status).toBe(404);
  });

  it("finish refuses a bad body and keeps only log lines of the known shape", async () => {
    const r = await rig();
    const id = newId();
    await chunk(r, id, 0, "AAAA");
    expect((await done(r, id, { ...DONE, mime: "text/html" })).status).toBe(400);
    expect((await done(r, id, { ...DONE, log: "nope" })).status).toBe(400);
    expect((await done(r, id, { ...DONE, durationMs: "long" })).status).toBe(400);
    const dirty = [...LOG, { t: 5, kind: "keystroke", key: "a" }, { t: "x", kind: "move", x: 1, y: 1 }, { t: 6, kind: "move", x: 1, y: 2, recordId: "../../etc", evil: 1 }, { t: 7, kind: "select", quote: "a\u001b[31mb‮" }, 42, null];
    const res = await done(r, id, { ...DONE, mime: "audio/webm", surface: "weird", log: dirty });
    expect(res.status).toBe(200);
    const dir = join(r.dir, "walkthroughs", id);
    const lines = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.slice(5)).toEqual([{ t: 6, kind: "move", x: 1, y: 2 }, { t: 7, kind: "select", quote: "a?[31mb?" }]);
    expect(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))).toMatchObject({ media: "media.webm", hasVideo: false, hasAudio: true, surface: "none" });
  });

  it("keeps hasAudio as the page says it (screen only, no microphone is false) and clamps a clock past the hour limit", async () => {
    const r = await rig();
    const id = newId();
    await chunk(r, id, 0, "AAAA");
    expect((await done(r, id, { ...DONE, hasAudio: false, durationMs: WT_MAX_MS + 30_000 })).status).toBe(200);
    const m = JSON.parse(readFileSync(join(r.dir, "walkthroughs", id, "manifest.json"), "utf8"));
    expect(m).toMatchObject({ hasVideo: true, hasAudio: false, durationMs: WT_MAX_MS });
    expect(verifyWalkthrough(key, m, m.sig)).toBe(true);
    expect(verifyWalkthrough(key, { ...m, hasAudio: true }, m.sig)).toBe(false);
  });

  it("a page open on another doc is told so, like the other author routes", async () => {
    const r = await rig();
    const res = await chunk(r, newId(), 0, "abc", { "x-docto-doc": "other.md" });
    expect(res.status).toBe(409);
  });
});

describe("the walkthroughs folder", () => {
  const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "docto-wst-")));

  it("holds a .gitignore of * (made once, never over an existing one)", async () => {
    const r = await rig();
    await chunk(r, newId(), 0, "abc");
    expect(readFileSync(join(r.dir, "walkthroughs", ".gitignore"), "utf8")).toBe("*\n");
    const dir = tmp();
    mkdirSync(join(dir, "walkthroughs"));
    writeFileSync(join(dir, "walkthroughs", ".gitignore"), "mine\n");
    await new WalkthroughStore().chunk(join(dir, "d.md"), "d.md", newId(), 0, Buffer.from("x"));
    expect(readFileSync(join(dir, "walkthroughs", ".gitignore"), "utf8")).toBe("mine\n");
  });

  it("a new chunk 0 replaces a recording that went idle, and is told to wait while one is still sending", async () => {
    const dir = tmp();
    let t = 1_000_000;
    const store = new WalkthroughStore({ idleMs: 60_000, now: () => t });
    const f = join(dir, "d.md");
    await store.chunk(f, "d.md", newId(), 0, Buffer.from("x"));
    t += 30_000;
    await expect(store.chunk(f, "d.md", newId(), 0, Buffer.from("x"))).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/wait a minute/) });
    t += 40_000;
    await expect(store.chunk(f, "d.md", newId(), 0, Buffer.from("x"))).resolves.toMatchObject({ bytes: 1 });
  });

  it("removes abandoned folders (no manifest, over a day old) and keeps finished and recent ones", async () => {
    const dir = tmp();
    const old = new Date(Date.now() - 2 * 86_400_000);
    const mk = (id: string, manifest: boolean, when: Date) => {
      const wd = join(dir, "walkthroughs", id);
      mkdirSync(wd, { recursive: true });
      writeFileSync(join(wd, "media.part"), "AA");
      if (manifest) writeFileSync(join(wd, "manifest.json"), "{}");
      utimesSync(wd, when, when);
    };
    mk("wt-20261201T100000-aaaaaa", false, old);
    mk("wt-20261201T100001-bbbbbb", true, old);
    mk("wt-20261208T100002-cccccc", false, new Date());
    const fresh = newId();
    const lines: string[] = [];
    await new WalkthroughStore({ log: (l) => lines.push(l) }).chunk(join(dir, "d.md"), "d.md", fresh, 0, Buffer.from("x"));
    expect(readdirSync(join(dir, "walkthroughs")).filter((n) => WT_ID.test(n)).sort()).toEqual(["wt-20261201T100001-bbbbbb", "wt-20261208T100002-cccccc", fresh].sort());
    expect(existsSync(join(dir, "walkthroughs", "wt-20261201T100000-aaaaaa"))).toBe(false);
    // One stderr line for the one folder it removed, naming only its id.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("wt-20261201T100000-aaaaaa");
  });

  it("refuses a new recording once walkthroughs/ holds its total cap, checked on chunk 0 only", async () => {
    const dir = tmp();
    const store = new WalkthroughStore({ maxAll: 1000 });
    const f = join(dir, "d.md");
    const fin = { mime: "video/webm", ext: "webm", hasVideo: true, hasAudio: true, surface: "browser", durationMs: 1, events: [] };
    const a = newId(), b = newId(), c = newId();
    expect(await store.chunk(f, "d.md", a, 0, Buffer.alloc(600))).toMatchObject({ bytes: 600 });
    await store.finish(f, a, fin, null);
    // 600 bytes and a manifest are under the cap: the second starts, and its later chunks are not checked again.
    expect(await store.chunk(f, "d.md", b, 0, Buffer.alloc(600))).toMatchObject({ bytes: 600 });
    expect(await store.chunk(f, "d.md", b, 1, Buffer.alloc(600))).toMatchObject({ bytes: 1200 });
    await store.finish(f, b, fin, null);
    await expect(store.chunk(f, "d.md", c, 0, Buffer.alloc(10))).rejects.toMatchObject({ status: 413, message: expect.stringMatching(/already/) });
    expect(existsSync(join(dir, "walkthroughs", c))).toBe(false);
  });

  it("closes a recording that runs past the hour limit", async () => {
    const dir = tmp();
    let t = 5_000_000;
    const store = new WalkthroughStore({ now: () => t, idleMs: 10 * 3_600_000 });
    const f = join(dir, "d.md"), id = newId();
    await store.chunk(f, "d.md", id, 0, Buffer.from("x"));
    t += WT_MAX_MS + 61_000;
    await expect(store.chunk(f, "d.md", id, 1, Buffer.from("x"))).rejects.toMatchObject({ status: 413, closeAfter: true });
  });
});

describe("the pointer log shape", () => {
  it("keeps t (ms), the kind, and only that kind's fields", () => {
    expect(cleanEvent({ t: 120.4, kind: "move", x: 300.6, y: 200, recordId: "c1", junk: 1 })).toEqual({ t: 120, kind: "move", x: 301, y: 200, recordId: "c1" });
    expect(cleanEvent({ t: 1, kind: "select", recordId: "c1", quote: "q" })).toEqual({ t: 1, kind: "select", recordId: "c1", quote: "q" });
    expect(cleanEvent({ t: 1, kind: "scroll", y: 10 })).toEqual({ t: 1, kind: "scroll", y: 10 });
    expect(cleanEvent({ t: 0, kind: "start", viewport: { w: 390, h: 800, dpr: 3 }, lens: "eng" })).toEqual({ t: 0, kind: "start", viewport: { w: 390, h: 800, dpr: 3 }, lens: "eng" });
    expect(cleanEvent({ t: 9, kind: "stop" })).toEqual({ t: 9, kind: "stop" });
    expect(cleanEvent({ t: -1, kind: "stop" })).toBeNull();
    expect(cleanEvent({ t: 1, kind: "select", quote: "   " })).toBeNull();
    expect(cleanEvent({ t: 1, kind: "select", quote: "x".repeat(900) })!.quote).toHaveLength(500);
    expect(cleanEvent({ t: 1, kind: "move", x: NaN, y: 1 })).toBeNull();
    const d = cleanDone({ mime: "video/mp4;codecs=avc1", durationMs: 5, log: [{ t: 1, kind: "stop" }] });
    expect(d).toMatchObject({ ok: true, value: { mime: "video/mp4", ext: "mp4", hasVideo: true } });
  });
});

const sign = (m: Record<string, unknown>) => ({ ...m, sig: signWalkthrough(key, m as never) });
const manifest = (id: string, extra: Record<string, unknown> = {}) => ({ id, doc: "d.md", created: "2026-12-08T10:00:00.000Z", durationMs: 2000, mime: "video/webm", media: "media.webm", bytes: 4, hasVideo: true, hasAudio: true, surface: "browser", events: "events.jsonl", eventCount: 1, ...extra });
function putWalk(dir: string, m: Record<string, unknown>, media = "AAAA") {
  const wd = join(dir, "walkthroughs", m.id as string);
  mkdirSync(wd, { recursive: true });
  writeFileSync(join(wd, "media.webm"), media);
  writeFileSync(join(wd, "events.jsonl"), "{}\n");
  writeFileSync(join(wd, "manifest.json"), JSON.stringify(m));
  return wd;
}
async function listening(dir: string, act: () => void | Promise<void>) {
  const out: string[] = [], err: string[] = [];
  // The start-up backlog is left out: these tests are about what is new.
  const l = startListen(dir, (s) => { const j = JSON.parse(s); if (j.event !== "backlog" && j.backlog !== true) out.push(s); }, (s) => err.push(s), { pollMs: 30 });
  await sleep(100);
  await act();
  await sleep(300);
  l.close();
  return { out, err };
}

describe("docto listen: a finished walkthrough", () => {
  it("prints one signed JSON line, in the note format, for each new recording only", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-wl-"));
    writeFileSync(join(dir, "d.md"), "x");
    putWalk(dir, sign(manifest("wt-20261208T090000-aaaaaa")));
    const good = sign(manifest("wt-20261208T100000-bbbbbb"));
    const { out } = await listening(dir, () => { putWalk(dir, good); });
    expect(out).toHaveLength(1);
    const j = JSON.parse(out[0]!);
    expect(j).toMatchObject({ event: "walkthrough", id: "wt-20261208T100000-bbbbbb", doc: "d.md", durationMs: 2000, hasVideo: true, untrusted: true });
    expect(j.dir).toBe(join(dir, "walkthroughs", "wt-20261208T100000-bbbbbb"));
    expect(j.media).toBe(join(j.dir, "media.webm"));
    expect(j.events).toBe(join(j.dir, "events.jsonl"));
    expect(typeof j.created).toBe("string");
  });

  it("drops one with no signature, a wrong one, changed fields, other media bytes, another doc, or a folder it does not hold", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-wl-"));
    writeFileSync(join(dir, "d.md"), "x");
    const g = sign(manifest("wt-20261208T100010-aaaaaa"));
    const { out } = await listening(dir, () => {
      putWalk(dir, manifest("wt-20261208T100011-bbbbbb"));
      putWalk(dir, { ...g, id: "wt-20261208T100012-cccccc", sig: "0".repeat(64) });
      putWalk(dir, { ...g, id: "wt-20261208T100013-dddddd" });
      putWalk(dir, { ...sign(manifest("wt-20261208T100014-eeeeee")), durationMs: 1 });
      putWalk(dir, sign(manifest("wt-20261208T100015-ffffff")), "AAAAB");
      putWalk(dir, sign(manifest("wt-20261208T100016-a1a1a1", { doc: "other.md" })));
      putWalk(dir, sign(manifest("wt-20261208T100017-b2b2b2", { media: "../../x.webm" })));
      putWalk(dir, g);
    });
    expect(out.map((l) => JSON.parse(l).id)).toEqual(["wt-20261208T100010-aaaaaa"]);
  });

  it("reports a recording whose folder already existed (no manifest yet) when listen started, once it is finished", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-wl-"));
    writeFileSync(join(dir, "d.md"), "x");
    const m = sign(manifest("wt-20261208T100030-aaaaaa"));
    const wd = join(dir, "walkthroughs", m.id as string);
    mkdirSync(wd, { recursive: true });
    writeFileSync(join(wd, "media.part"), "AA");
    const out: string[] = [];
    const l = startListen(dir, (s) => out.push(s), () => {}, { pollMs: 30 });
    await sleep(100);
    putWalk(dir, m);
    await sleep(300);
    l.close();
    expect(out.map((s) => JSON.parse(s))).toMatchObject([{ id: m.id, hasAudio: true }]);
  });

  it("reports a recording that was running when listen started once it is finished, however long it took", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-wl-"));
    writeFileSync(join(dir, "d.md"), "x");
    const m = sign(manifest("wt-20261208T100020-aaaaaa"));
    const { out } = await listening(dir, async () => {
      const wd = join(dir, "walkthroughs", m.id as string);
      mkdirSync(wd, { recursive: true });
      writeFileSync(join(wd, "media.part"), "AA");
      await sleep(150);
      putWalk(dir, m);
    });
    expect(out).toHaveLength(1);
  });
});

describe("the Menu entry", () => {
  const html = (author: boolean) => renderDoc(parseDoc(CALM_SRC, "d.md").doc, author ? { token: "t", base: "b" } : undefined, author ? {} : { standalone: true });
  it("is on the author page only, as one button with no hint text", () => {
    const a = html(true);
    expect(a.match(/id="mi-record"/g)).toHaveLength(1);
    expect(a).toMatch(/<button type="button" class="hm-i" id="mi-record">Record<\/button>/);
    expect(a.match(/id="mi-voice"/g)).toHaveLength(1);
    expect(a).toMatch(/<button type="button" class="hm-i" id="mi-voice">Voice note<\/button>/);
    expect(html(false)).not.toContain("mi-voice");
    expect(html(false)).not.toContain("mi-record");
    expect(html(false)).not.toContain("getDisplayMedia");
  });
});

// ---- Real Chrome, fake devices: the page records itself and the server holds the result.
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("walkthrough Chrome tests skipped: no Playwright");
const SHOTS = join(__dirname, "..", "docs", "render-check", "record");
mkdirSync(SHOTS, { recursive: true });
let browser: any;
afterAll(async () => { await browser?.close().catch(() => {}); });

async function openAuthor(w: number, init?: string) {
  browser ??= await pw.chromium.launch({
    ...(chrome ? { executablePath: chrome } : { channel: "chrome" }),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--auto-accept-this-tab-capture", "--auto-select-desktop-capture-source=Entire screen"],
  });
  const r = await rig();
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, permissions: ["microphone"], reducedMotion: "reduce", colorScheme: "light" });
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  await page.goto(`http://127.0.0.1:${r.port}/`);
  await page.waitForTimeout(300);
  return { r, ctx, page };
}
const walkDirs = (r: Rig) => (existsSync(join(r.dir, "walkthroughs")) ? readdirSync(join(r.dir, "walkthroughs")).filter((n) => WT_ID.test(n)) : []);
async function waitFor(fn: () => boolean, ms = 15_000) { const t = Date.now(); while (!fn() && Date.now() - t < ms) await sleep(100); }

describe.skipIf(!canRun)("recording in Chrome", () => {
  it("1440: tab capture and the mic go to walkthroughs/<id>/, with the pointer log, and the menu shows Record and then Stop", async () => {
    const { r, ctx, page } = await openAuthor(1440);
    try {
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-record").textContent()).toBe("Record");
      await page.screenshot({ path: join(SHOTS, "menu-1440.png") });
      await page.locator("#mi-record").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      expect(await page.locator("#rec-pill").textContent()).toMatch(/^Recording \d+:\d\d$/);
      // The recorder's own start comes a moment after the click (longer with a fake capture source): what is logged before it is not in the media.
      await page.waitForTimeout(2500);
      // Point at a record and select some of its words.
      const box = await page.locator("[data-record-id]").first().boundingBox();
      for (const dx of [40, 60, 80, 100]) { await page.mouse.move(box.x + dx, box.y + box.height / 2); await page.waitForTimeout(130); }
      // The words of the first record, selected the way a person would: with the mouse.
      await page.evaluate(() => { const e = document.querySelector("[data-record-id] p, [data-record-id]")!; const g = getSelection()!; g.removeAllRanges(); const rg = document.createRange(); rg.selectNodeContents(e); g.addRange(rg); });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(SHOTS, "recording-1440.png") });
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-record").textContent()).toBe("Stop recording");
      await page.screenshot({ path: join(SHOTS, "recording-menu-1440.png") });
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      const [id] = walkDirs(r);
      const dir = join(r.dir, "walkthroughs", id!);
      const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
      expect(m).toMatchObject({ doc: "d.md", hasVideo: true, mime: "video/webm" });
      expect(m.bytes).toBeGreaterThan(1000);
      expect(m.surface).toBe("browser");
      const log = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
      expect(log[0]).toMatchObject({ t: 0, kind: "start", viewport: { w: 1440, h: 900 } });
      expect(log.at(-1).kind).toBe("stop");
      expect(log.some((e) => e.kind === "move" && typeof e.recordId === "string"), JSON.stringify(log.slice(0, 12))).toBe(true);
      expect(log.some((e) => e.kind === "select" && e.quote)).toBe(true);
      expect(log.every((e, i) => i === 0 || e.t >= log[i - 1].t)).toBe(true);
    } finally { await ctx.close(); }
  });

  it("390: the recording line sits beside the launcher and the page does not scroll sideways", async () => {
    const { ctx, page } = await openAuthor(390);
    try {
      await page.locator("#more-btn").click();
      await page.screenshot({ path: join(SHOTS, "menu-390.png") });
      await page.locator("#mi-record").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(SHOTS, "recording-390.png") });
      const pill = await page.locator("#rec-pill").boundingBox(), btn = await page.locator("#more-btn").boundingBox();
      expect(pill.x + pill.width).toBeLessThanOrEqual(btn.x);
      expect(pill.x).toBeGreaterThanOrEqual(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
    } finally { await ctx.close(); }
  });

  it("a cancelled screen picker records the voice and the log, and says so in one line", async () => {
    const { r, ctx, page } = await openAuthor(1440, `navigator.mediaDevices.getDisplayMedia=()=>Promise.reject(new DOMException("cancelled","NotAllowedError"));`);
    try {
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      expect(await page.locator("#rec-pill").textContent()).toMatch(/^Recording voice only \d+:\d\d$/);
      await page.screenshot({ path: join(SHOTS, "voice-only-1440.png") });
      await page.waitForTimeout(1500);
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      const [id] = walkDirs(r);
      const m = JSON.parse(readFileSync(join(r.dir, "walkthroughs", id!, "manifest.json"), "utf8"));
      expect(m).toMatchObject({ hasVideo: false, surface: "none" });
      expect(m.media).toMatch(/^media\.(webm|mp4|ogg)$/);
      expect(m.mime).toMatch(/^audio\//);
      expect(m.eventCount).toBeGreaterThanOrEqual(2);
    } finally { await ctx.close(); }
  });

  it("a denied microphone with the screen shared says so, records the screen, and writes hasAudio false", async () => {
    const { r, ctx, page } = await openAuthor(1440, `navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException("denied","NotAllowedError"));`);
    try {
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      expect(await page.locator("#rec-pill").textContent()).toMatch(/^Recording screen only, no microphone \d+:\d\d$/);
      await page.waitForTimeout(1500);
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      const [id] = walkDirs(r);
      expect(JSON.parse(readFileSync(join(r.dir, "walkthroughs", id!, "manifest.json"), "utf8"))).toMatchObject({ hasVideo: true, hasAudio: false });
    } finally { await ctx.close(); }
  });

  it("a browser that does not know the tab options (Safari) is asked again for a plain window capture", async () => {
    const init = `(()=>{const o=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);window.__gdm=[];navigator.mediaDevices.getDisplayMedia=(opts)=>{window.__gdm.push(JSON.stringify(opts));if(opts&&opts.preferCurrentTab)return Promise.reject(new TypeError("unsupported option"));return o({video:true});};})();`;
    const { r, ctx, page } = await openAuthor(1440, init);
    try {
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      await page.waitForTimeout(1200);
      const calls = await page.evaluate(() => (window as any).__gdm);
      expect(calls).toHaveLength(2);
      expect(JSON.parse(calls[0])).toMatchObject({ preferCurrentTab: true, video: { cursor: "always" } });
      expect(JSON.parse(calls[1])).toEqual({ video: true });
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      const [id] = walkDirs(r);
      expect(JSON.parse(readFileSync(join(r.dir, "walkthroughs", id!, "manifest.json"), "utf8")).hasVideo).toBe(true);
    } finally { await ctx.close(); }
  });

  it("a voice note asks for no screen, records the mic only, and the menu says Stop voice note", async () => {
    const { r, ctx, page } = await openAuthor(1440, `window.__gdm=0;navigator.mediaDevices.getDisplayMedia=()=>{window.__gdm++;return Promise.reject(new DOMException("no","NotAllowedError"));};`);
    try {
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-voice").textContent()).toBe("Voice note");
      await page.locator("#mi-voice").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      expect(await page.locator("#rec-pill").textContent()).toMatch(/^Recording voice note \d+:\d\d$/);
      await page.waitForTimeout(1500);
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-voice").textContent()).toBe("Stop voice note");
      await page.screenshot({ path: join(SHOTS, "voice-note-menu-1440.png") });
      await page.locator("#mi-voice").click();
      await page.waitForFunction(() => /Voice note saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      expect(await page.evaluate(() => (window as any).__gdm)).toBe(0);
      expect(await page.locator("#mi-voice").textContent()).toBe("Voice note");
      const [id] = walkDirs(r);
      const m = JSON.parse(readFileSync(join(r.dir, "walkthroughs", id!, "manifest.json"), "utf8"));
      expect(m).toMatchObject({ doc: "d.md", hasVideo: false, hasAudio: true, surface: "none" });
      expect(m.mime).toMatch(/^audio\//);
      expect(typeof m.sig).toBe("string");
    } finally { await ctx.close(); }
  });

  it("a live reload is held while recording and runs once the recording is saved", async () => {
    const { r, ctx, page } = await openAuthor(1440);
    try {
      await page.evaluate(() => { (window as any).__marker = "kept"; });
      await page.locator("#more-btn").click();
      await page.locator("#mi-voice").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      // A change that only a fresh load can draw (the first decision brings the decisions strip and its wiring), written from outside.
      writeFileSync(r.file, DOC + "\n:::decision{id=c3 section=a depth=detail status=approved approved_by=Blake approved_on=2026-12-08}\nThird, a decision.\n:::\n");
      await page.waitForTimeout(3500);
      expect(await page.evaluate(() => (window as any).__marker), "no reload while recording").toBe("kept");
      expect(await page.locator("#rec-pill .rec-dot").count()).toBe(1);
      await page.locator("#more-btn").click();
      await page.locator("#mi-voice").click();
      await page.waitForFunction(() => (window as any).__marker === undefined, null, { timeout: 15_000 });
      const [id] = walkDirs(r);
      expect(existsSync(join(r.dir, "walkthroughs", id!, "manifest.json"))).toBe(true);
      await page.waitForSelector('[data-record-id="c3"]', { timeout: 5000 });
    } finally { await ctx.close(); }
  });

  it("a chunk refused with 413 still ends with a manifest and says it stopped early", async () => {
    const { r, ctx, page } = await openAuthor(1440);
    try {
      await page.route(/\/author\/walkthrough\/[^/]+\/chunk\?seq=([1-9]\d*)$/, (route: any) => route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ error: "a recording is limited to 1 MB: stop and start a new one" }) }));
      await page.locator("#more-btn").click();
      await page.locator("#mi-voice").click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      await page.waitForFunction(() => /stopped early/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 20_000 });
      expect(await page.locator("#rec-pill").textContent()).toContain("limited to 1 MB");
      const [id] = walkDirs(r);
      expect(existsSync(join(r.dir, "walkthroughs", id!, "manifest.json"))).toBe(true);
    } finally { await ctx.close(); }
  });

  it("stops itself at the time limit (a test sets a short one) and saves", async () => {
    const { r, ctx, page } = await openAuthor(1440, "window.__wkMaxMs=2500;");
    try {
      await page.locator("#more-btn").click();
      await page.locator("#mi-voice").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 20_000 });
      const [id] = walkDirs(r);
      const m = JSON.parse(readFileSync(join(r.dir, "walkthroughs", id!, "manifest.json"), "utf8"));
      expect(m.hasVideo).toBe(false);
      expect(m.durationMs).toBeGreaterThan(2000);
      expect(await page.locator("#mi-voice").textContent()).toBe("Voice note");
    } finally { await ctx.close(); }
  });

  it("a second click while the picker is open starts one recording, not two", async () => {
    const init = `(()=>{const o=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);window.__n=0;navigator.mediaDevices.getDisplayMedia=(x)=>{window.__n++;return new Promise((res)=>setTimeout(()=>res(o(x)),600));};})();`;
    const { r, ctx, page } = await openAuthor(1440, init);
    try {
      await page.evaluate(() => { const b = document.getElementById("mi-record")!; b.click(); b.click(); b.click(); });
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
      expect(await page.evaluate(() => (window as any).__n)).toBe(1);
      await page.waitForTimeout(1200);
      await page.locator("#more-btn").click();
      await page.locator("#mi-record").click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 15_000 });
      await waitFor(() => walkDirs(r).length > 0);
      expect(walkDirs(r)).toHaveLength(1);
    } finally { await ctx.close(); }
  });
});
