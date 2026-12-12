// Pasting or dropping an image on the author page: POST /author/image. The server names the file, checks every byte, and confines the write.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { request, type Server } from "node:http";
import { connect } from "node:net";
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { createHash, randomBytes } from "node:crypto";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { lintOrphanAssets } from "../src/figure.js";
import { IMAGE_MAX_BYTES, checkImage, storeImage } from "../src/author-image.js";
import { FIGURE_MAX_BYTES } from "../src/figure.js";
import { GIF_HEAD, JPEG_HEAD, tinyPng } from "./png.js";

// A seam on writeSync only: the atomic-write test looks at the folder while the bytes are going down. Everything else passes through.
const spy = vi.hoisted(() => ({ onWrite: null as null | (() => void) }));
vi.mock("node:fs", async (orig) => {
  const a = await orig<typeof import("node:fs")>();
  return { ...a, writeSync: ((...args: Parameters<typeof a.writeSync>) => { spy.onWrite?.(); return (a.writeSync as (...x: unknown[]) => number)(...args); }) as typeof a.writeSync };
});

const DOC = `---
title: Authored
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
---

:::claim{id=c1 section=a depth=detail status=approved approved_by=Ann approved_on=2026-12-01}
First claim.
:::

:::claim{id=c2 section=a depth=detail status=pending}
Second claim.
:::

:::claim{id=c3 section=b depth=detail status=pending}
Third claim.
:::
`;

interface Rig { dir: string; file: string; s: Server; port: number; token: string }
const rigs: Server[] = [];
afterAll(() => { for (const s of rigs) s.close(); });

async function rig(limits?: { bodyIdleMs?: number }): Promise<Rig> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-img-")));
  const file = join(dir, "d.md");
  writeFileSync(file, DOC);
  const s = await startServer({ file, port: 0, author: true, ...(limits ? { limits } : {}) });
  rigs.push(s);
  const port = (s.address() as { port: number }).port;
  const html = (await call(port, "GET", "/")).text;
  return { dir, file, s, port, token: /<meta name="docto-author" content="([^"]+)">/.exec(html)![1]! };
}
const baseOf = (file: string) => createHash("sha1").update(readFileSync(file, "utf8")).digest("hex");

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

// Harness fix (stale-tests pass): once a doc has a figure the page's base is the file's hash plus the images the page shows
// (server.ts sha, figuresDigest), so the hash of the file alone is refused 409. A write carries what the page carries.
async function pageBase(r: Rig): Promise<string> {
  return /<meta name="docto-base" content="([^"]+)">/.exec((await call(r.port, "GET", "/")).text)![1] as string;
}
async function put(r: Rig, data: Buffer, q: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const qs = new URLSearchParams({ section: "a", alt: "A screenshot", base: q.base ?? await pageBase(r), ...q });
  return call(r.port, "POST", `/author/image?${qs}`, data, { "content-type": "application/octet-stream", "x-docto-author": r.token, ...headers });
}
const ids = (r: Rig) => parseDoc(readFileSync(r.file, "utf8"), r.file).doc.records.map((x) => x.id);
const assets = (r: Rig) => (existsSync(join(r.dir, "assets")) ? readdirSync(join(r.dir, "assets")) : []);

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}
/** A PNG with the declared size and an IDAT of the given length (not real pixels: the check reads structure, not pixels). */
function fakePng(w: number, h: number, idat = 10): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(randomBytes(idat), { level: 0 })), chunk("IEND", Buffer.alloc(0))]);
}

describe("POST /author/image: the good path", () => {
  it("saves under a name the server chose, adds a pending figure, one undo step, no client name anywhere", async () => {
    const r = await rig();
    const png = tinyPng();
    const res = await put(r, png, { name: "../../etc/passwd.png", filename: "C:\\Users\\blake\\Secret shot.png" }, { "x-filename": "/home/blake/me.png" });
    expect(res.status).toBe(200);
    const j = res.json();
    const hash = createHash("sha256").update(png).digest("hex").slice(0, 16);
    expect(j.src).toBe(`assets/${hash}.png`);
    expect(assets(r)).toEqual([`${hash}.png`]);
    expect(readFileSync(join(r.dir, "assets", `${hash}.png`)).equals(png)).toBe(true);
    const doc = parseDoc(readFileSync(r.file, "utf8"), r.file).doc;
    const fig = doc.records.find((x) => x.id === j.id)!;
    expect(fig.type).toBe("figure");
    expect(fig.status).toBe("pending");
    expect(fig.figure?.alt).toBe("A screenshot");
    const text = readFileSync(r.file, "utf8");
    for (const leak of ["passwd", "Secret", "blake", "me.png", "Users", tmpdir()]) expect(text).not.toContain(leak);
    expect(res.text).not.toContain(r.dir);
    const page = (await call(r.port, "GET", "/")).text;
    expect(page).toContain("data:image/png;base64,");
    expect(page).not.toContain("Secret");
    // Undo removes the record; the file stays and the orphan lint says so.
    const undo = await call(r.port, "POST", "/author/edit", JSON.stringify({ op: "undo", args: {}, base: j.base }), { "content-type": "application/json", "x-docto-author": r.token });
    expect(undo.status).toBe(200);
    expect(ids(r)).not.toContain(j.id);
    expect(assets(r)).toEqual([`${hash}.png`]);
    const after = parseDoc(readFileSync(r.file, "utf8"), r.file).doc;
    expect(lintOrphanAssets(after, r.file).map((w) => w.rule)).toEqual(["orphan-asset"]);
  });

  it("takes caption and a place after a record; the same image twice reuses the file", async () => {
    const r = await rig();
    const png = tinyPng(3, 3);
    const a = await put(r, png, { after: "c1", caption: "The hold screen" });
    expect(a.status).toBe(200);
    expect(ids(r)).toEqual(["c1", a.json().id, "c2", "c3"]);
    const b = await put(r, png, { section: "b" });
    expect(b.status).toBe(200);
    expect(assets(r).length).toBe(1);
    expect(parseDoc(readFileSync(r.file, "utf8"), r.file).doc.records.find((x) => x.id === a.json().id)?.caption).toBe("The hold screen");
  });

  it("accepts JPEG, GIF and WebP by their bytes", async () => {
    const r = await rig();
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 4, 0, 4, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), Buffer.from([0xff, 0xd9])]);
    expect(checkImage(jpeg).ok).toBe(true);
    const gif = Buffer.concat([Buffer.from("GIF89a\x02\x00\x02\x00\x00\x00\x00", "latin1"), Buffer.from([0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, 2, 0x44, 1, 0, 0x3b])]);
    expect(checkImage(gif).ok).toBe(true);
    const vp8x = Buffer.concat([Buffer.from("WEBPVP8X", "latin1"), Buffer.from([10, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 3, 0, 0])]);
    const webp = Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.from([vp8x.length, 0, 0, 0]), vp8x]);
    expect(checkImage(webp).ok).toBe(true);
    expect((await put(r, jpeg)).json().src).toMatch(/\.jpg$/);
    expect((await put(r, gif)).json().src).toMatch(/\.gif$/);
    expect((await put(r, webp)).json().src).toMatch(/\.webp$/);
  });

  it("the image cap and the embed cap are one number, exactly that many bytes is taken, and 3 MB is refused with the limit named", () => {
    expect(IMAGE_MAX_BYTES).toBe(FIGURE_MAX_BYTES);
    expect(checkImage(fakePng(1000, 1000, 3 * 1024 * 1024))).toMatchObject({ ok: false, error: expect.stringMatching(/^that image is 3\.\d MB, the limit is 2 MB$/) });
    const sized = (n: number) => { let idat = n; for (let i = 0; i < 4; i++) idat += n - fakePng(1000, 1000, idat).length; return fakePng(1000, 1000, idat); };
    const exact = sized(FIGURE_MAX_BYTES);
    expect(exact.length).toBe(FIGURE_MAX_BYTES);
    expect(checkImage(exact).ok).toBe(true);
    expect(checkImage(Buffer.concat([exact.subarray(0, exact.length - 12), chunk("tEXt", Buffer.from("a")), exact.subarray(exact.length - 12)]))).toMatchObject({ ok: false, error: expect.stringMatching(/limit is 2 MB/) });
  });
});

describe("POST /author/image: hostile files", () => {
  const refused = async (data: Buffer, why?: RegExp) => {
    const r = await rig();
    const before = readFileSync(r.file, "utf8");
    const res = await put(r, data);
    expect(res.status).toBe(422);
    if (why) expect(res.json().errors.join(" ")).toMatch(why);
    expect(readFileSync(r.file, "utf8")).toBe(before);
    expect(assets(r)).toEqual([]);
  };
  it("SVG, even named .png in the query", () => refused(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), /not a PNG/));
  it("HTML and plain text", async () => { await refused(Buffer.from("<html><script>1</script></html>")); await refused(Buffer.from("hello")); });
  it("a GIF header with a script after it", () => refused(Buffer.concat([GIF_HEAD, Buffer.from("<script>alert(1)</script>")]), /cut short|more after|markup/));
  it("a whole PNG with a script in a text chunk", () => refused(Buffer.concat([tinyPng().subarray(0, 33), chunk("tEXt", Buffer.from("Comment\0<script>alert(1)</script>")), tinyPng().subarray(33)]), /markup/));
  it("a PNG with a zip or HTML appended after IEND", async () => {
    await refused(Buffer.concat([tinyPng(), Buffer.from("PK\x03\x04junk")]), /more after/);
    await refused(Buffer.concat([tinyPng(), Buffer.from("<html>")]));
  });
  it("a truncated PNG, JPEG and GIF", async () => {
    await refused(tinyPng().subarray(0, 40), /cut short/);
    await refused(Buffer.concat([JPEG_HEAD.subarray(0, 20)]), /cut short/);
    await refused(GIF_HEAD.subarray(0, 12), /cut short/);
  });
  it("a PNG whose checksum is wrong", () => { const p = Buffer.from(tinyPng()); p[20] = (p[20] as number) ^ 1; return refused(p, /cut short|size/); });
  it("huge declared dimensions", async () => { await refused(fakePng(60000, 60000), /pixels/); await refused(fakePng(8001, 10), /pixels/); });
  it("zero bytes", () => refused(Buffer.alloc(0), /empty/));
});

/** Talk to the server on a bare socket: what it answers, and whether it then closes the connection by itself within waitMs. */
function raw(r: Rig, head: string, body: Buffer | null, waitMs: number): Promise<{ text: string; closed: boolean }> {
  return new Promise((resolve) => {
    const sock = connect(r.port, "127.0.0.1");
    let text = "";
    const timer = setTimeout(() => { sock.destroy(); resolve({ text, closed: false }); }, waitMs);
    sock.on("data", (d) => { text += d.toString("latin1"); });
    sock.on("error", () => { /* a reset after the answer is how a torn-down socket can look */ });
    sock.on("close", () => { clearTimeout(timer); resolve({ text, closed: true }); });
    sock.write(head);
    if (body) sock.write(body);
  });
}
const rawHead = (r: Rig, extra: string) => `POST /author/image?${new URLSearchParams({ section: "a", alt: "x", base: baseOf(r.file) })} HTTP/1.1\r\nhost: 127.0.0.1:${r.port}\r\ncontent-type: application/octet-stream\r\nx-docto-author: ${r.token}\r\n${extra}\r\n`;

describe("POST /author/image: a body that is too big or too slow", () => {
  it("a 3 MB image is refused 413 naming the limit before any of it is read, and with the whole body sent the socket is cut and nothing is written", async () => {
    const r = await rig();
    const before = readFileSync(r.file, "utf8");
    const body = fakePng(1000, 1000, 3 * 1024 * 1024);
    // The length is declared up front: the answer does not wait for the body.
    const said = await raw(r, rawHead(r, `content-length: ${body.length}\r\n`), null, 1000);
    expect(said.text).toMatch(/^HTTP\/1\.1 413 /);
    expect(said.text).toContain("the limit for one image");
    expect(said.text.toLowerCase()).toContain("connection: close");
    // With the 3 MB already on its way the client may see the answer or a reset, never a save.
    const sent = await raw(r, rawHead(r, `content-length: ${body.length}\r\n`), body, 2000);
    expect(sent.closed).toBe(true);
    expect(readFileSync(r.file, "utf8")).toBe(before);
    expect(assets(r)).toEqual([]);
  });
  it("one that outgrows the cap while streaming is answered 413 with connection: close, and the socket is torn down", async () => {
    const r = await rig();
    const n = IMAGE_MAX_BYTES + 1;
    // Chunked, so there is no declared length to refuse early: the server counts as it reads, and the last byte sent is the one that tips it over. The client never ends the body.
    const out = await raw(r, rawHead(r, "transfer-encoding: chunked\r\n"), Buffer.concat([Buffer.from(`${n.toString(16)}\r\n`), Buffer.alloc(n)]), 1500);
    expect(out.text).toMatch(/^HTTP\/1\.1 413 /);
    expect(out.text.toLowerCase()).toContain("connection: close");
    expect(out.closed).toBe(true);
    expect(assets(r)).toEqual([]);
  });
  it("one that declares a huge length is answered 413 with connection: close at once, with no body sent", async () => {
    const r = await rig();
    const out = await raw(r, rawHead(r, `content-length: ${1024 * 1024 * 1024}\r\n`), null, 1000);
    expect(out.text).toMatch(/^HTTP\/1\.1 413 /);
    expect(out.text.toLowerCase()).toContain("connection: close");
    expect(out.closed).toBe(true);
  });
  it("a sender that stalls is answered 408 and cut off, and nothing is saved", async () => {
    const r = await rig({ bodyIdleMs: 150 });
    const out = await raw(r, rawHead(r, "content-length: 5000\r\n"), Buffer.alloc(10), 1500);
    expect(out.text).toMatch(/^HTTP\/1\.1 408 /);
    expect(out.closed).toBe(true);
    expect(assets(r)).toEqual([]);
    expect(ids(r)).toEqual(["c1", "c2", "c3"]);
  });
});

describe("POST /author/image: guards", () => {
  it("needs the token, a local host, a same origin, the octet-stream type, alt, a section and the current base", async () => {
    const r = await rig();
    const png = tinyPng();
    expect((await put(r, png, {}, { "x-docto-author": "nope" })).status).toBe(403);
    expect((await put(r, png, {}, { host: "evil.example" })).status).toBe(403);
    expect((await put(r, png, {}, { origin: "http://evil.example" })).status).toBe(403);
    expect((await put(r, png, {}, { "content-type": "image/png" })).status).toBe(415);
    expect((await put(r, png, { alt: "  " })).status).toBe(400);
    expect((await put(r, png, { section: "nope" })).status).toBe(422);
    expect((await put(r, png, { base: "0".repeat(40) })).status).toBe(409);
    expect((await call(r.port, "GET", "/author/image")).status).toBe(405);
    expect(assets(r)).toEqual([]);
    expect(ids(r)).toEqual(["c1", "c2", "c3"]);
  });
  it("is 404 without --author", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-img-off-"));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    const s = await startServer({ file, port: 0 });
    rigs.push(s);
    const port = (s.address() as { port: number }).port;
    expect((await call(port, "POST", "/author/image?section=a&alt=x&base=y", tinyPng(), { "content-type": "application/octet-stream" })).status).toBe(404);
  });
  it("an agent over MCP has no way in: the MCP server never imports the image module", () => {
    for (const f of ["../src/mcp.ts"]) expect(readFileSync(join(__dirname, f), "utf8")).not.toMatch(/author-image|author\/image/);
  });
});

describe("POST /author/image: the assets folder", () => {
  it("a symlinked assets folder is refused and nothing is written through it", async () => {
    const r = await rig();
    const out = join(r.dir, "outside");
    mkdirSync(out);
    symlinkSync(out, join(r.dir, "assets"));
    const res = await put(r, tinyPng());
    expect(res.status).toBe(422);
    expect(readdirSync(out)).toEqual([]);
    expect(ids(r)).toEqual(["c1", "c2", "c3"]);
    expect(res.text).not.toContain(r.dir);
  });
  it("a symlink standing at the file's name is not followed, and a different file there is not overwritten", async () => {
    const r = await rig();
    const png = tinyPng();
    const name = `${createHash("sha256").update(png).digest("hex").slice(0, 16)}.png`;
    mkdirSync(join(r.dir, "assets"));
    writeFileSync(join(r.dir, "target.png"), "keep me");
    symlinkSync(join(r.dir, "target.png"), join(r.dir, "assets", name));
    expect((await put(r, png)).status).toBe(422);
    expect(readFileSync(join(r.dir, "target.png"), "utf8")).toBe("keep me");
    const r2 = await rig();
    mkdirSync(join(r2.dir, "assets"));
    writeFileSync(join(r2.dir, "assets", name), "someone else's bytes");
    expect((await put(r2, png)).status).toBe(422);
    expect(readFileSync(join(r2.dir, "assets", name), "utf8")).toBe("someone else's bytes");
    expect(ids(r2)).toEqual(["c1", "c2", "c3"]);
  });
  it("a hardlinked file at that name is refused even when the bytes match", async () => {
    const r = await rig();
    const png = tinyPng();
    const name = `${createHash("sha256").update(png).digest("hex").slice(0, 16)}.png`;
    mkdirSync(join(r.dir, "assets"));
    writeFileSync(join(r.dir, "orig.png"), png);
    linkSync(join(r.dir, "orig.png"), join(r.dir, "assets", name));
    expect(lstatSync(join(r.dir, "orig.png")).nlink).toBe(2);
    expect((await put(r, png)).status).toBe(422);
    expect(ids(r)).toEqual(["c1", "c2", "c3"]);
  });
  it("the assets folder is capped at 20 MB", async () => {
    const r = await rig();
    mkdirSync(join(r.dir, "assets"));
    for (let i = 0; i < 4; i++) writeFileSync(join(r.dir, "assets", `old${i}.bin`), Buffer.alloc(5 * 1024 * 1024));
    writeFileSync(join(r.dir, "assets", "old4.bin"), Buffer.alloc(100));
    const res = await put(r, tinyPng());
    expect(res.status).toBe(422);
    expect(res.json().errors.join(" ")).toMatch(/20 MB/);
    expect(assets(r).some((n) => n.endsWith(".png"))).toBe(false);
  });
});

describe("POST /author/image: the write is atomic", () => {
  it("the hash name does not exist while the bytes go down, no temp file is left, and rollback still removes the file", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-img-")));
    const file = join(dir, "d.md");
    writeFileSync(file, DOC);
    const png = tinyPng();
    const final = join(dir, "assets", `${createHash("sha256").update(png).digest("hex").slice(0, 16)}.png`);
    const seen: boolean[] = [];
    spy.onWrite = () => seen.push(existsSync(final));
    let st: ReturnType<typeof storeImage>;
    try { st = storeImage(file, png, "png"); } finally { spy.onWrite = null; }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(true);
    expect(readdirSync(join(dir, "assets"))).toEqual([final.split("/").pop()]);
    expect(lstatSync(final).nlink).toBe(1);
    expect(readFileSync(final).equals(png)).toBe(true);
    st.rollback();
    expect(existsSync(final)).toBe(false);
  });
  it("a temp file left by a crash does not block pasting the same image, and is not touched", async () => {
    const r = await rig();
    const png = tinyPng();
    const hash = createHash("sha256").update(png).digest("hex").slice(0, 16);
    mkdirSync(join(r.dir, "assets"));
    const stale = ".0123456789ab.tmp";
    writeFileSync(join(r.dir, "assets", stale), png.subarray(0, png.length >> 1));
    const a = await put(r, png);
    expect(a.status).toBe(200);
    expect(readFileSync(join(r.dir, "assets", `${hash}.png`)).equals(png)).toBe(true);
    expect(readFileSync(join(r.dir, "assets", stale)).length).toBe(png.length >> 1);
    expect((await put(r, png, { section: "b" })).status).toBe(200);
    expect(assets(r).sort()).toEqual([stale, `${hash}.png`]);
  });
});

describe("POST /author/image: writes in a row", () => {
  it("six at once from one page state: one lands, the rest are told the file changed, no stray files in the record list", async () => {
    const r = await rig();
    const base = baseOf(r.file);
    const out = await Promise.all(Array.from({ length: 6 }, (_, i) => put(r, tinyPng(2 + i, 2), { base })));
    expect(out.filter((x) => x.status === 200).length).toBe(1);
    expect(out.filter((x) => x.status === 409).length).toBe(5);
    expect(ids(r).filter((x) => x.startsWith("figure")).length).toBe(1);
  });
  it("six in turn each carrying the last base all land, and undo steps back one at a time", async () => {
    const r = await rig();
    for (let i = 0; i < 6; i++) expect((await put(r, tinyPng(2 + i, 2))).status).toBe(200);
    expect(ids(r).filter((x) => x.startsWith("figure")).length).toBe(6);
    const undo = await call(r.port, "POST", "/author/edit", JSON.stringify({ op: "undo", args: {}, base: await pageBase(r) }), { "content-type": "application/json", "x-docto-author": r.token });
    expect(undo.status).toBe(200);
    expect(ids(r).filter((x) => x.startsWith("figure")).length).toBe(5);
  });
  it("an image write never approves anything and leaves the approved claim approved", async () => {
    const r = await rig();
    await put(r, tinyPng());
    const doc = parseDoc(readFileSync(r.file, "utf8"), r.file).doc;
    expect(doc.records.filter((x) => x.status === "approved").map((x) => x.id)).toEqual(["c1"]);
  });
});
