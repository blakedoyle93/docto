// Live feedback slice 1: the page follows the file (watcher + /events) and `docto listen` reports author notes.
import { request } from "node:http";
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, afterAll } from "vitest";
import { AUTHOR_HEADER, META_AUTHOR } from "../src/brand.js";
import { watchDoc } from "../src/watch.js";
import { startListen } from "../src/listen.js";
import { keyPath, loadKey, signNote } from "../src/listen-key.js";
import { hashText } from "../src/watch.js";
import { call, closeAll, meta, serveDoc } from "./guide-page.js";

// The listen key lives in a folder of this test's own, never the real home.
process.env.DOCTO_KEY_DIR = mkdtempSync(join(tmpdir(), "docto-key-"));
afterAll(closeAll);
const DOC = `---\ntitle: Holds\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=pending}\nA hold lasts ten minutes.\n:::\n`;
const CTRL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e]");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const atomic = (file: string, text: string, n = 0) => { const t = `${file}.tmp${n}`; writeFileSync(t, text); renameSync(t, file); };

describe("watchDoc", () => {
  it("fires once per atomic write, and not for a write that changes nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-w-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    const seen: string[] = [];
    const w = watchDoc(file, (h) => seen.push(h), { debounceMs: 40 });
    expect(w).not.toBeNull();
    await sleep(100);
    atomic(file, DOC.replace("ten", "five"), 1);
    await sleep(300);
    expect(seen).toHaveLength(1);
    atomic(file, DOC.replace("ten", "five"), 2);
    await sleep(300);
    expect(seen).toHaveLength(1);
    atomic(file, DOC.replace("ten", "six"), 3);
    await sleep(300);
    expect(seen).toHaveLength(2);
    w!.close();
    atomic(file, DOC, 4);
    await sleep(200);
    expect(seen).toHaveLength(2);
  });
  it("a folder deleted and made again is a failed watch: onError runs, nothing more is reported", async () => {
    const { rmSync } = await import("node:fs");
    const dir = mkdtempSync(join(tmpdir(), "docto-w-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    const seen: string[] = [];
    let failed = 0;
    const w = watchDoc(file, (h) => seen.push(h), { debounceMs: 30, onError: () => { failed++; } });
    await sleep(80);
    rmSync(dir, { recursive: true });
    mkdirSync(dir);
    writeFileSync(file, DOC.replace("ten", "nine"));
    await sleep(400);
    expect(failed).toBe(1);
    writeFileSync(file, DOC.replace("ten", "eight"));
    await sleep(300);
    expect(seen).toEqual([]);
    w!.close();
  });
  it("does not read through a symlink put in the doc's place", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-w-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    writeFileSync(join(dir, "other.md"), "x");
    const seen: string[] = [];
    const w = watchDoc(file, (h) => seen.push(h), { debounceMs: 30 });
    await sleep(80);
    renameSync(file, join(dir, "gone.md"));
    symlinkSync(join(dir, "other.md"), file);
    await sleep(250);
    expect(seen).toEqual([]);
    w!.close();
  });
});

/** Opens /events and collects what it says; resolves with the status as soon as the head arrives. */
function events(port: number, headers: Record<string, string>, path = "/events"): Promise<{ status: number; lines: string[]; close: () => void; type: string }> {
  return new Promise((resolve, reject) => {
    const lines: string[] = [];
    const req = request({ host: "127.0.0.1", port, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (c: string) => lines.push(...c.split("\n")));
      resolve({ status: res.statusCode ?? 0, lines, type: String(res.headers["content-type"]), close: () => req.destroy() });
    });
    req.on("error", (e) => { if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") reject(e); });
    req.end();
  });
}

describe("GET /events", () => {
  it("author mode with the token: says changed with the new hash, once per atomic write", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const ev = await events(s.port, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect([ev.status, ev.type]).toEqual([200, "text/event-stream; charset=utf-8"]);
    await sleep(100);
    atomic(s.file, DOC.replace("ten", "five"));
    await sleep(700);
    const data = ev.lines.filter((l) => l.startsWith("data:"));
    expect(data).toHaveLength(1);
    expect(JSON.parse(data[0]!.slice(5)).hash).toMatch(/^[0-9a-f]{40}$/);
    expect(ev.lines).toContain("event: changed");
    ev.close();
  });
  it("does not take the token from the URL (it would sit in logs and history)", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    expect((await events(s.port, {}, `/events?t=${meta(html, META_AUTHOR)}`)).status).toBe(403);
  });
  it("is refused with no token, a wrong token, and a foreign origin or host", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const tok = meta(html, META_AUTHOR);
    expect((await events(s.port, {})).status).toBe(403);
    expect((await events(s.port, { [AUTHOR_HEADER]: "nope" })).status).toBe(403);
    expect((await events(s.port, { [AUTHOR_HEADER]: tok, origin: "http://evil.example" })).status).toBe(403);
    expect((await events(s.port, { [AUTHOR_HEADER]: tok, host: "evil.example" })).status).toBe(403);
  });
  it("is not there in reader mode: no stream", async () => {
    const s = await serveDoc(DOC, { author: false });
    const r = await events(s.port, {});
    expect(r.status).toBe(404);
  });
});

describe("a note posted from author mode is marked, a reader's is not", () => {
  const post = (port: number, headers: Record<string, string>) => call(port, "POST", "/reviews", { kind: "comment", lens: "po", reader: "Dana", text: "Make it five", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }, headers);
  it("stamps via only for a valid author token", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    const a = await post(s.port, { [AUTHOR_HEADER]: tok });
    expect(a.status).toBe(201);
    expect(a.json().via).toBe("author");
    const key = loadKey(false)!;
    expect(key).not.toBeNull();
    const sig = signNote(key, a.json());
    expect(a.json().via_sig).toBe(sig);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    const r = await post(s.port, {});
    expect(r.status).toBe(201);
    expect(r.json().via).toBeUndefined();
    expect((await post(s.port, { [AUTHOR_HEADER]: "wrong" })).status).toBe(403);
  });
  it("a reader never sees via or via_sig: not from GET /reviews, not in the comments a build carries", async () => {
    const { savedForBuild } = await import("../src/reviews.js");
    const { parseDoc } = await import("../src/parse.js");
    const author = await serveDoc(DOC);
    const tok = meta((await call(author.port, "GET", "/")).text, META_AUTHOR);
    const made = await post(author.port, { [AUTHOR_HEADER]: tok });
    expect(made.json().via_sig).toBeTruthy();
    // The note is copied into a folder served without --author.
    const dir = mkdtempSync(join(tmpdir(), "docto-strip-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    mkdirSync(join(dir, "reviews"));
    writeFileSync(join(dir, "reviews", `${made.json().id}.json`), JSON.stringify(made.json()));
    const doc = parseDoc(DOC, file).doc;
    const built = savedForBuild(file, doc);
    expect(built).toHaveLength(1);
    expect(JSON.stringify(built)).not.toMatch(/via/);
    const { startServer } = await import("../src/server.js");
    const srv = await startServer({ file, port: 0 });
    try {
      const port = (srv.address() as { port: number }).port;
      const got = await call(port, "GET", "/reviews");
      expect(got.json().reviews).toHaveLength(1);
      expect(got.text).not.toMatch(/via/);
    } finally { srv.close(); }
  });
  it("a reader-mode server never stamps", async () => {
    const s = await serveDoc(DOC, { author: false });
    const r = await post(s.port, { [AUTHOR_HEADER]: "anything" });
    expect(r.json().via).toBeUndefined();
  });
});

