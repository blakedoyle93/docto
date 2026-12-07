// Pasting or dropping an image on the author page: POST /author/image. The server names the file, checks every byte, and confines the write.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { request, type Server } from "node:http";
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { createHash, randomBytes } from "node:crypto";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { lintOrphanAssets } from "../src/figure.js";
import { checkImage } from "../src/author-image.js";
import { GIF_HEAD, JPEG_HEAD, tinyPng } from "./png.js";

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

async function rig(): Promise<Rig> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-img-")));
  const file = join(dir, "d.md");
  writeFileSync(file, DOC);
  const s = await startServer({ file, port: 0, answerer: null, author: true });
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

function put(r: Rig, data: Buffer, q: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const qs = new URLSearchParams({ section: "a", alt: "A screenshot", base: baseOf(r.file), ...q });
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

  it("an image over the 2 MB embed limit is saved, told so, and the page says it is not shown", async () => {
    const r = await rig();
    const big = fakePng(1000, 1000, 2.3 * 1024 * 1024);
    const res = await put(r, big);
    expect(res.status).toBe(200);
    expect(res.json().notes.join(" ")).toMatch(/Image not shown/);
    expect((await call(r.port, "GET", "/")).text).toContain("Image not shown");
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
  it("over the size cap", async () => {
    const r = await rig();
    const res = await put(r, Buffer.concat([tinyPng(), Buffer.alloc(5 * 1024 * 1024)]));
    expect([413, 422]).toContain(res.status);
    expect(assets(r)).toEqual([]);
  });
  it("over the 6 MB body cap is refused before it is read", async () => {
    const r = await rig();
    expect((await put(r, Buffer.alloc(6 * 1024 * 1024 + 10))).status).toBe(413);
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
    const s = await startServer({ file, port: 0, answerer: null });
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
    const undo = await call(r.port, "POST", "/author/edit", JSON.stringify({ op: "undo", args: {}, base: baseOf(r.file) }), { "content-type": "application/json", "x-docto-author": r.token });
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
