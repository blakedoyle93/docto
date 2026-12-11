// Reader Record P4: transport. A same-machine reader tab posts its recording to the reader route; a static page saves one
// .docto-rec file that the author brings in with `docto record import`. Both land walkthroughs/<id>/ with role "reader".
import { afterAll, describe, expect, it, vi } from "vitest";
import { request, type Server } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { loadKey, verifyWalkthrough } from "../src/listen-key.js";
import { WT_READER_MAX_MS, WT_READER_UPLOAD, WalkthroughStore, WtError, cleanDone } from "../src/walkthrough.js";

vi.setConfig({ testTimeout: 30_000 });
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
`;

interface Rig { dir: string; file: string; port: number; token: string }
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
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr4-")));
  const file = join(dir, "d.md");
  writeFileSync(file, DOC);
  const s = await startServer({ file, port: 0, ...(opts.author ? { author: true } : {}), ...(opts.limits ? { limits: opts.limits } : {}) });
  servers.push(s);
  const port = (s.address() as { port: number }).port;
  const html = (await call(port, "GET", "/")).text;
  return { dir, file, port, token: /<meta name="docto-author" content="([^"]+)">/.exec(html)?.[1] ?? "" };
}

let n = 0;
const newId = () => `wt-20261211T11${String(Math.floor(n / 60) % 60).padStart(2, "0")}${String(n++ % 60).padStart(2, "0")}-${(0xcde000 + n).toString(16)}`;
const bin = { "content-type": "application/octet-stream" };
const rchunk = (r: Rig, id: string, seq: number, data: Buffer | string, headers: Record<string, string> = {}) =>
  call(r.port, "POST", `${WT_READER_UPLOAD}${id}/chunk?seq=${seq}`, data, { ...bin, ...headers });
const rdone = (r: Rig, id: string, body: unknown, headers: Record<string, string> = {}) =>
  call(r.port, "POST", `${WT_READER_UPLOAD}${id}/done`, JSON.stringify(body), { "content-type": "application/json", ...headers });
const LOG = [
  { t: 0, kind: "start", v: 2, role: "author", viewport: { w: 1440, h: 900, dpr: 2 }, hashes: { c1: "abcd1234" } },
  { t: 120, kind: "move", x: 300, y: 200, recordId: "c1" },
  { t: 900, kind: "view", ids: ["c1"] },
  { t: 2000, kind: "stop" },
];
const DONE = { mime: "video/webm;codecs=vp9,opus", surface: "browser", hasAudio: true, durationMs: 2000, log: LOG, reader: "Mara" };
const manifestOf = (r: Rig, id: string) => JSON.parse(readFileSync(join(r.dir, "walkthroughs", id, "manifest.json"), "utf8"));

describe("item 1: the same-machine reader route", () => {
  it("takes a reader's recording with no author token and lands walkthroughs/<id>/ marked reader, signed", async () => {
    const r = await rig();
    const id = newId();
    expect((await rchunk(r, id, 0, "abc")).status).toBe(200);
    expect((await rchunk(r, id, 1, "def")).status).toBe(200);
    const d = await rdone(r, id, DONE);
    expect(d.status, d.text).toBe(200);
    expect(d.json()).toMatchObject({ ok: true, id, signed: true });
    const dir = join(r.dir, "walkthroughs", id);
    expect(readFileSync(join(dir, "media.webm"), "utf8")).toBe("abcdef");
    const m = manifestOf(r, id);
    expect(m.role).toBe("reader");
    expect(m.reader).toBe("Mara");
    expect(m.doc).toBe("d.md");
    expect(verifyWalkthrough(key, m, m.sig)).toBe(true);
    // The start event says reader whatever the page sent: the route is the reader's.
    const ev = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(ev[0]).toMatchObject({ kind: "start", v: 2, role: "reader" });
    expect(ev.find((e) => e.kind === "view")).toBeTruthy();
    // Nothing is processed here: no transcript, no reviews.
    expect(readdirSync(dir).sort()).toEqual(["events.jsonl", "manifest.json", "media.webm"]);
    expect(existsSync(join(r.dir, "reviews"))).toBe(false);
  });

  it("works on an author server too, and an author token does not make it the author's", async () => {
    const r = await rig({ author: true });
    const id = newId();
    expect((await rchunk(r, id, 0, "abc", { "x-docto-author": r.token })).status).toBe(200);
    expect((await rdone(r, id, DONE, { "x-docto-author": r.token })).status).toBe(200);
    expect(manifestOf(r, id).role).toBe("reader");
  });

  it("needs the reader's name, by the review rule, and frees the place when it is missing", async () => {
    const r = await rig();
    for (const bad of [undefined, "", "   ", "​⠀", 7, "x".repeat(65)]) {
      const id = newId();
      expect((await rchunk(r, id, 0, "abc")).status).toBe(200);
      const res = await rdone(r, id, { ...DONE, reader: bad });
      expect(res.status, String(bad)).toBe(400);
      expect(res.text).toMatch(/reader/);
      expect(existsSync(join(r.dir, "walkthroughs", id))).toBe(false);
    }
    // A name with hidden characters is kept plain.
    const id = newId();
    await rchunk(r, id, 0, "abc");
    expect((await rdone(r, id, { ...DONE, reader: "Ma‮ra" })).status).toBe(200);
    expect(manifestOf(r, id).reader).toBe("Mara");
  });

  it("one reader recording at a time: 409 while one is open", async () => {
    const r = await rig();
    const a = newId(), b = newId();
    expect((await rchunk(r, a, 0, "abc")).status).toBe(200);
    expect((await rchunk(r, b, 0, "abc")).status).toBe(409);
    expect((await rdone(r, a, DONE)).status).toBe(200);
    expect((await rchunk(r, b, 0, "abc")).status).toBe(200);
  });

  it("refuses a recording over 20 minutes, and drops it", async () => {
    const r = await rig();
    const id = newId();
    await rchunk(r, id, 0, "abc");
    const res = await rdone(r, id, { ...DONE, durationMs: WT_READER_MAX_MS + 61_000 });
    expect(res.status).toBe(413);
    expect(res.text).toMatch(/20 minutes/);
    expect(existsSync(join(r.dir, "walkthroughs", id))).toBe(false);
    // Up to the limit (and the minute's grace for a slow stop) is fine.
    const ok = newId();
    await rchunk(r, ok, 0, "abc");
    expect((await rdone(r, ok, { ...DONE, durationMs: WT_READER_MAX_MS + 2000 })).status).toBe(200);
  });

  it("the chunk clock stops a reader recording at 20 minutes (store level)", async () => {
    let t = 1_000_000;
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr4s-")));
    writeFileSync(join(dir, "d.md"), DOC);
    const s = new WalkthroughStore({ maxMs: WT_READER_MAX_MS, now: () => t });
    const id = newId();
    await s.chunk(join(dir, "d.md"), "d", id, 0, Buffer.from("a"));
    t += WT_READER_MAX_MS + 61_000;
    await expect(s.chunk(join(dir, "d.md"), "d", id, 1, Buffer.from("b"))).rejects.toThrow(/20 minutes/);
    await expect(s.chunk(join(dir, "d.md"), "d", id, 1, Buffer.from("b"))).rejects.toBeInstanceOf(WtError);
  });

  it("same chunk and size limits, same Host and Origin rule, POST only", async () => {
    const r = await rig({ limits: { walkthroughChunk: 1024, walkthroughBytes: 3000 } });
    expect((await rchunk(r, newId(), 0, Buffer.alloc(2000, 1))).status).toBe(413);
    expect((await rchunk(r, newId(), 0, "abc", { host: "evil.test" })).status).toBe(403);
    expect((await rchunk(r, newId(), 0, "abc", { origin: "http://evil.test" })).status).toBe(403);
    expect((await rchunk(r, newId(), 0, "abc", { "content-type": "application/json" })).status).toBe(415);
    expect((await call(r.port, "GET", `${WT_READER_UPLOAD}${newId()}/chunk?seq=0`)).status).toBe(405);
    expect((await rchunk(r, "wt-bad", 0, "abc")).status).toBe(400);
    expect(existsSync(join(r.dir, "walkthroughs"))).toBe(false);
  });

  it("a page showing another doc is refused", async () => {
    const r = await rig();
    expect((await rchunk(r, newId(), 0, "abc", { "x-docto-doc": "other" })).status).toBe(409);
  });

  it("cleanDone still clamps and the reader name is not part of the author's done", () => {
    const c = cleanDone(DONE);
    expect(c.ok).toBe(true);
    if (c.ok) expect((c.value as unknown as Record<string, unknown>).reader).toBeUndefined();
  });
});

// ---- item 2: `docto record import`. The file format is pinned here byte for byte: magic line, one JSON header line, the media.
import { linkSync, mkdirSync, symlinkSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { REC_EXT, REC_MAGIC } from "../src/walkthrough.js";
import { importRecording } from "../src/record-import.js";

const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(20_000, 7)]);
const HEADER = { v: 1, id: "wt-20261211T120000-a1b2c3", doc: "d.md", title: "Walk", reader: "Mara", mime: "video/webm;codecs=vp9,opus", surface: "browser", hasAudio: true, durationMs: 2000, log: LOG };
const pack = (h: Record<string, unknown>, media: Buffer, o: { magic?: string; mediaBytes?: number } = {}) =>
  Buffer.concat([Buffer.from(o.magic ?? REC_MAGIC), Buffer.from(`${JSON.stringify({ ...h, mediaBytes: o.mediaBytes ?? media.length })}\n`), media]);
function place(h: Record<string, unknown> = HEADER, media = WEBM, o: { magic?: string; mediaBytes?: number } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr4i-")));
  const doc = join(dir, "d.md");
  writeFileSync(doc, DOC);
  const rec = join(dir, `walk${REC_EXT}`);
  writeFileSync(rec, pack(h, media, o));
  return { dir, doc, rec };
}

describe("item 2: docto record import", () => {
  it("lands the same walkthroughs/<id>/ shape as the route: role reader, the name, signed, media byte for byte", async () => {
    const p = place();
    const r = await importRecording(p.doc, p.rec, { reader: "Ana" });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (!r.ok) return;
    const dir = join(p.dir, "walkthroughs", HEADER.id);
    expect(readdirSync(dir).sort()).toEqual(["events.jsonl", "manifest.json", "media.webm"]);
    expect(readFileSync(join(dir, "media.webm")).equals(WEBM)).toBe(true);
    const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    expect(m).toMatchObject({ id: HEADER.id, doc: "d.md", role: "reader", reader: "Ana", mime: "video/webm", media: "media.webm", bytes: WEBM.length, hasVideo: true, hasAudio: true, durationMs: 2000 });
    expect(verifyWalkthrough(key, m, m.sig)).toBe(true);
    const ev = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(ev[0]).toMatchObject({ kind: "start", role: "reader" });
    expect(ev).toHaveLength(LOG.length);
    expect(readFileSync(join(p.dir, "walkthroughs", ".gitignore"), "utf8")).toBe("*\n");
  });

  it("takes the name from the file when --reader is not given, and needs one from somewhere", async () => {
    const p = place();
    const r = await importRecording(p.doc, p.rec, {});
    expect(r.ok && r.manifest.reader).toBe("Mara");
    const q = place({ ...HEADER, reader: "  " });
    const s = await importRecording(q.doc, q.rec, {});
    expect(s.ok).toBe(false);
    if (!s.ok) expect(s.error).toMatch(/--reader/);
    expect(existsSync(join(q.dir, "walkthroughs", HEADER.id))).toBe(false);
  });

  it("refuses what the route refuses, and writes nothing", async () => {
    const cases: [string, Record<string, unknown>, Buffer, { magic?: string; mediaBytes?: number }, RegExp][] = [
      ["magic", HEADER, WEBM, { magic: "NOT-A-REC 1\n" }, /not a .*recording/],
      ["truncated", HEADER, WEBM, { mediaBytes: WEBM.length + 10 }, /cut short|size/],
      ["over 20 min", { ...HEADER, durationMs: WT_READER_MAX_MS + 61_000 }, WEBM, {}, /20 minutes/],
      ["mime", { ...HEADER, mime: "text/html" }, WEBM, {}, /mime/],
      ["media not its type", HEADER, Buffer.from("<html>not a video</html>"), {}, /does not look like/],
      ["no log", { ...HEADER, log: "x" }, WEBM, {}, /log/],
      ["empty media", HEADER, Buffer.alloc(0), {}, /no media/],
      ["version", { ...HEADER, v: 9 }, WEBM, {}, /version/],
    ];
    for (const [what, h, media, o, re] of cases) {
      const p = place(h, media, o);
      const r = await importRecording(p.doc, p.rec, { reader: "Ana" });
      expect(r.ok, what).toBe(false);
      if (!r.ok) expect(r.error, what).toMatch(re);
      expect(existsSync(join(p.dir, "walkthroughs", String(h.id))), what).toBe(false);
    }
  });

  it("a recording made on another doc is refused unless --force; the same file twice is refused", async () => {
    const p = place({ ...HEADER, doc: "other.md" });
    const r = await importRecording(p.doc, p.rec, { reader: "Ana" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/other\.md/);
    expect((await importRecording(p.doc, p.rec, { reader: "Ana", force: true })).ok).toBe(true);
    const again = await importRecording(p.doc, p.rec, { reader: "Ana", force: true });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toMatch(/already/);
  });

  it("an id that is not the page's shape gets a fresh one", async () => {
    const p = place({ ...HEADER, id: "../../etc" });
    const r = await importRecording(p.doc, p.rec, { reader: "Ana" });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.id).toMatch(/^wt-\d{8}T\d{6}-[0-9a-f]{6}$/); expect(existsSync(join(p.dir, "walkthroughs", r.id, "manifest.json"))).toBe(true); }
  });

  it("reads only a regular file with one name, never through a link, and never hangs on a FIFO", async () => {
    const p = place();
    const link = join(p.dir, `link${REC_EXT}`);
    symlinkSync(p.rec, link);
    expect((await importRecording(p.doc, link, { reader: "Ana" })).ok).toBe(false);
    const hard = join(p.dir, `hard${REC_EXT}`);
    linkSync(p.rec, hard);
    expect((await importRecording(p.doc, hard, { reader: "Ana" })).ok).toBe(false);
    mkdirSync(join(p.dir, "folder"));
    expect((await importRecording(p.doc, join(p.dir, "folder"), { reader: "Ana" })).ok).toBe(false);
    const fifo = join(p.dir, `fifo${REC_EXT}`);
    execFileSync("mkfifo", [fifo]);
    const t0 = Date.now();
    expect((await importRecording(p.doc, fifo, { reader: "Ana" })).ok).toBe(false);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(existsSync(join(p.dir, "walkthroughs", HEADER.id))).toBe(false);
  });

  it("the CLI: `docto record import <file> --reader Name` finds the doc the file names in this folder; one line on stdout", () => {
    const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
    const p = place();
    const r = spawnSync("node", [cli, "record", "import", `walk${REC_EXT}`, "--reader", "Ana"], { cwd: p.dir, encoding: "utf8", timeout: 20_000 });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`walkthroughs/${HEADER.id}\n`);
    expect(r.stderr).toMatch(/Ana/);
    // The two-argument form, like reviews import.
    const q = place({ ...HEADER, id: "wt-20261211T120001-a1b2c4" });
    const s = spawnSync("node", [cli, "record", "import", q.doc, q.rec], { encoding: "utf8", timeout: 20_000 });
    expect(s.status, s.stderr).toBe(0);
    const bad = spawnSync("node", [cli, "record", "import"], { encoding: "utf8", timeout: 20_000 });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/usage/);
  });
});

// ---- item 3: a page with no server saves one .docto-rec file instead of posting. The recorder's own functions, run with stubs.
import { walkScript } from "../src/walkthrough-client.js";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";

function recorder(o: { protocol: string; token?: string; name?: string }) {
  const posts: string[] = [];
  const fetch = async (url: string) => { posts.push(url); return { ok: true, status: 200, json: async () => ({}) }; };
  const store: Record<string, string> = o.name === undefined ? {} : { "docto-name": o.name };
  const localStorage = { getItem: (k: string) => store[k] ?? null };
  const pre = o.token ? `const AU_TOKEN=${JSON.stringify(o.token)};` : "";
  const run = new Function("fetch", "window", "location", "localStorage", `${pre}${walkScript()}\nreturn {wk,wkSend,wkPack,wkDoneBody,wkFileName,wkNoServer};`);
  return { api: run(fetch, {}, { protocol: o.protocol }, localStorage), posts };
}

describe("item 3: Save recording on a page with no server", () => {
  it("a built page always saves (its script is told it has no server); a served page posts", () => {
    const d = parseDoc(DOC, "d.md").doc;
    expect(renderDoc(d, undefined, { standalone: true, docId: "d.md" })).toContain("function wkNoServer(){return !wkTok()&&true;}");
    expect(renderDoc(d)).toContain('function wkNoServer(){return !wkTok()&&location.protocol!=="http:";}');
    expect(recorder({ protocol: "file:" }).api.wkNoServer()).toBe(true);
    expect(recorder({ protocol: "http:" }).api.wkNoServer()).toBe(false);
    expect(recorder({ protocol: "file:", token: "t" }).api.wkNoServer()).toBe(false);
  });

  it("in save mode the chunks stay in the page: nothing is posted", async () => {
    const { api, posts } = recorder({ protocol: "file:" });
    api.wk.save = true; api.wk.parts = []; api.wk.bytes = 0; api.wk.id = HEADER.id;
    api.wkSend(new Blob([WEBM.subarray(0, 100)]));
    api.wkSend(new Blob([WEBM.subarray(100)]));
    await api.wk.q;
    expect(posts).toEqual([]);
    expect(api.wk.parts).toHaveLength(2);
    expect(api.wk.seq).toBe(2);
  });

  it("the file the page builds round-trips through record import to the route's shape", async () => {
    const { api } = recorder({ protocol: "file:" });
    const blob: Blob = api.wkPack([new Blob([WEBM.subarray(0, 5000)]), new Blob([WEBM.subarray(5000)])], { id: HEADER.id, doc: "d.md", title: "Walk", reader: "Mara", mime: HEADER.mime, surface: "browser", hasAudio: true, durationMs: 2000, log: LOG });
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr4s-")));
    writeFileSync(join(dir, "d.md"), DOC);
    const name = api.wkFileName("d.md", HEADER.id);
    expect(name).toBe(`d-${HEADER.id}${REC_EXT}`);
    writeFileSync(join(dir, name), Buffer.from(await blob.arrayBuffer()));
    const r = await importRecording(join(dir, "d.md"), join(dir, name), {});
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (!r.ok) return;
    expect(r.manifest).toMatchObject({ id: HEADER.id, doc: "d.md", role: "reader", reader: "Mara", bytes: WEBM.length, mime: "video/webm" });
    expect(readFileSync(join(dir, "walkthroughs", HEADER.id, "media.webm")).equals(WEBM)).toBe(true);
  });

  it("a file name is safe whatever the doc is called", () => {
    const { api } = recorder({ protocol: "file:" });
    expect(api.wkFileName("../We ird/<x>.md", HEADER.id)).toMatch(new RegExp(`^[A-Za-z0-9._-]+-${HEADER.id}\\${REC_EXT}$`));
    expect(api.wkFileName("", HEADER.id)).toBe(`recording-${HEADER.id}${REC_EXT}`);
  });

  it("a reader's done body carries the name the page keeps; the author's does not", () => {
    const r = recorder({ protocol: "http:", name: "  Mara " }).api;
    expect(r.wkDoneBody(1000, "")).toMatchObject({ reader: "Mara", durationMs: 1000 });
    const a = recorder({ protocol: "http:", token: "t", name: "Mara" }).api;
    expect(a.wkDoneBody(1000, "")).not.toHaveProperty("reader");
  });
});

// ---- from rr-p3: (a) a reader's role and name are under the manifest signature; (b) listen never prints a reader's recording to the author's agent.
import { unanswered, startListen } from "../src/listen.js";

async function landed() {
  const p = place();
  const r = await importRecording(p.doc, p.rec, { reader: "Ana" });
  if (!r.ok) throw new Error(r.error);
  return { ...p, mf: join(p.dir, "walkthroughs", HEADER.id, "manifest.json"), ev: join(p.dir, "walkthroughs", HEADER.id, "events.jsonl") };
}

describe("rr-p3 follow-ups: role is signed, listen keeps quiet", () => {
  it("(a) a reader's recording verifies with its role and name, and reaches the runner marked reader", async () => {
    const p = await landed();
    const got = unanswered(p.dir, key).filter((u) => u.kind === "walkthrough");
    expect(got).toHaveLength(1);
    expect(got[0]!.line).toMatchObject({ role: "reader", reader: "Ana" });
  });

  it("(a) a stripped role, or a changed name, no longer verifies: it never reaches the author path", async () => {
    for (const edit of [
      (m: Record<string, unknown>) => { delete m.role; delete m.reader; },
      (m: Record<string, unknown>) => { delete m.role; },
      (m: Record<string, unknown>) => { m.reader = "Blake"; },
    ]) {
      const p = await landed();
      const m = JSON.parse(readFileSync(p.mf, "utf8"));
      edit(m);
      writeFileSync(p.mf, JSON.stringify(m));
      // The log's start event says author too: still refused.
      writeFileSync(p.ev, readFileSync(p.ev, "utf8").replace('"role":"reader"', '"role":"author"'));
      expect(verifyWalkthrough(key, m, m.sig)).toBe(false);
      expect(unanswered(p.dir, key).filter((u) => u.kind === "walkthrough")).toEqual([]);
    }
  });

  it("(a) an author's recording is still signed v2: the ones already on disk keep verifying", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr4a-")));
    writeFileSync(join(dir, "d.md"), DOC);
    const s = new WalkthroughStore();
    await s.chunk(join(dir, "d.md"), "d.md", HEADER.id, 0, WEBM);
    const done = cleanDone({ ...DONE, reader: undefined });
    if (!done.ok) throw new Error(done.error);
    const out = await s.finish(join(dir, "d.md"), HEADER.id, done.value, key);
    expect(out.manifest).not.toHaveProperty("role");
    expect(verifyWalkthrough(key, out.manifest as never, out.manifest.sig)).toBe(true);
    const got = unanswered(dir, key).filter((u) => u.kind === "walkthrough");
    expect(got).toHaveLength(1);
    expect(got[0]!.line).not.toHaveProperty("role");
  });

  it("(b) listen prints neither a reader's recording in the backlog nor a new one; the author's still prints", async () => {
    const p = await landed();
    const lines: string[] = [];
    const l = startListen(p.dir, (x) => lines.push(x), () => undefined, { pollMs: 50 });
    try {
      const q = place({ ...HEADER, id: "wt-20261211T120002-a1b2c5" });
      // A second reader recording, landing while listen runs, in the same folder.
      const r = await importRecording(p.doc, q.rec, { reader: "Ana" });
      expect(r.ok).toBe(true);
      const s = new WalkthroughStore();
      const aid = "wt-20261211T120003-a1b2c6";
      await s.chunk(p.doc, "d.md", aid, 0, WEBM);
      const done = cleanDone(DONE);
      if (!done.ok) throw new Error(done.error);
      await s.finish(p.doc, aid, done.value, key);
      await new Promise((res) => setTimeout(res, 400));
    } finally { l.close(); }
    const ev = lines.map((x) => JSON.parse(x));
    expect(ev.filter((e) => e.event === "walkthrough").map((e) => e.id)).toEqual(["wt-20261211T120003-a1b2c6"]);
    expect(lines.join("\n")).not.toMatch(/"role":"reader"/);
  });
});
