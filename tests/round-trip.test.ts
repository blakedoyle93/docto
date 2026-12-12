// The comment round trip (gap review 7a C1, C2, C3, C7): share embeds saved comments and replies like build does, the
// colleague sees one thread, the reply shows on the card, and the author imports a comments file from the page.
// Written red first.
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { request, type Server } from "node:http";
import { startServer } from "../src/server.js";
import { shareDoc } from "../src/library.js";
import { parseDoc } from "../src/parse.js";
import { recordHash } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { DOC, folder, put, raw } from "./review-fixtures.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (...args: string[]) => { const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const A = "ask-20261206T100001-aaaa01";
const REPLY_SEEN = "Per doc for now: the bank sets ten minutes.";
const REPLY = { ts: "2026-12-06T12:00:00.000Z", by: "Blake", text: "The bank sets ten minutes: see c-window." };
const saved = (html: string): { reviews: any[] } | null => {
  const m = /<script type="application\/json" id="docto-saved">([^<]*)<\/script>/.exec(html);
  return m ? JSON.parse(m[1]!) : null;
};
function withReply() {
  const dir = folder(["one.md"]);
  put(dir, `${A}.json`, raw(A, { text: "Why ten minutes?", replies: [REPLY] }));
  return { dir, file: join(dir, "one.md") };
}

describe("C1: share embeds the saved comments and replies like build", () => {
  it("share and build carry the same docto-saved block, reply text included", () => {
    const { dir, file } = withReply();
    const out = join(mkdtempSync(join(tmpdir(), "docto-share-")), "one");
    const built = join(dir, "built.html");
    expect(run("build", file, "-o", built).status).toBe(0);
    const res = shareDoc(file, out);
    expect(res.ok).toBe(true);
    const shared = readFileSync(join(out, "index.html"), "utf8");
    const s = saved(shared), b = saved(readFileSync(built, "utf8"));
    expect(b?.reviews).toHaveLength(1);
    expect(s?.reviews).toHaveLength(1);
    expect(s!.reviews[0].replies).toEqual([REPLY]);
    expect(s!.reviews[0].text).toBe(b!.reviews[0].text);
    expect(s!.reviews.map((r) => r.id)).toEqual(b!.reviews.map((r) => r.id));
  });
  it("a comment on a hidden record is not in the page, and a discarded one is not either", () => {
    const dir = folder(["one.md"]);
    put(dir, `${A}.json`, raw(A, { status: "discarded", text: "Dropped words" }));
    const out = join(mkdtempSync(join(tmpdir(), "docto-share-")), "one");
    expect(shareDoc(join(dir, "one.md"), out).ok).toBe(true);
    expect(readFileSync(join(out, "index.html"), "utf8")).not.toContain("Dropped words");
  });
  it("a hostile comment is data in the block: no tag closes the script", () => {
    const dir = folder(["one.md"]);
    put(dir, `${A}.json`, raw(A, { text: "</script><img src=x onerror=alert(1)>", replies: [{ ts: REPLY.ts, by: "<b>x</b>", text: "</script><svg onload=1>" }] }));
    const out = join(mkdtempSync(join(tmpdir(), "docto-share-")), "one");
    expect(shareDoc(join(dir, "one.md"), out).ok).toBe(true);
    const html = readFileSync(join(out, "index.html"), "utf8");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<svg onload");
    expect(saved(html)!.reviews[0].text).toContain("</script>");
  });
});

// ---- import through the author server ----
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
async function author(file: string) {
  const server = await startServer({ file, port: 0, author: true });
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  const page = await new Promise<string>((res, rej) => { import("node:http").then((h) => h.get({ host: "127.0.0.1", port, path: "/" }, (r) => { const c: Buffer[] = []; r.on("data", (d) => c.push(d)); r.on("end", () => res(Buffer.concat(c).toString())); }).on("error", rej)); });
  const token = /name="docto-author" content="([^"]+)"/.exec(page)?.[1] ?? /AU_TOKEN\s*=\s*"([0-9a-f]+)"/.exec(page)?.[1] ?? "";
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, rawBody?: string) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = rawBody ?? (body === undefined ? "" : JSON.stringify(body));
    const rq = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)), "x-docto-author": token, ...headers } }, (r) => {
      const chunks: Buffer[] = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => { const t = Buffer.concat(chunks).toString("utf8"); let json: any = null; try { json = JSON.parse(t); } catch { json = t; } resolve({ status: r.statusCode ?? 0, json }); });
    });
    rq.on("error", reject); rq.end(payload);
  });
  return { port, call, token };
}
const exportOf = (reviews: unknown[], over: Record<string, unknown> = {}) => ({ format: "docto-reviews", version: 1, doc: "one.md", title: "one.md", exported: "2026-12-06T10:00:00.000Z", reviews, ...over });
const HASH = recordHash(parseDoc(DOC("one.md"), "one.md").doc.records.find((r) => r.id === "c-window")!);
const theirs = (text: string, over: Record<string, unknown> = {}) => ({ kind: "comment", lens: "po", reader: "Priya", created: "2026-12-05T09:00:00.000Z", text, anchor: { recordId: "c-window", quote: "ten minutes", prefix: "", suffix: "", scope: "term", recordHash: HASH }, ...over });

describe("C7: Import comments in author mode", () => {
  it("a preview counts, names the authors and writes nothing; Apply writes the same as the CLI", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const file = exportOf([theirs("Why ten minutes?"), theirs("<img src=x onerror=1> second", { reader: "Jonas" })]);
    const dry = await a.call("POST", "/author/import", { export: file, dry: true });
    expect(dry.status).toBe(200);
    expect(dry.json).toMatchObject({ ok: true, count: 2, authors: ["Priya", "Jonas"] });
    expect(dry.json.items.map((i: any) => i.text)).toEqual(["Why ten minutes?", "<img src=x onerror=1> second"]);
    expect(existsSync(join(dir, "reviews"))).toBe(false);
    const applied = await a.call("POST", "/author/import", { export: file });
    expect(applied.status).toBe(200);
    expect(applied.json).toMatchObject({ ok: true, imported: 2 });
    const names = readdirSync(join(dir, "reviews"));
    expect(names).toHaveLength(2);
    const rs = names.map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8")));
    for (const r of rs) expect(r.status).toBe("pending");
    // The same file again adds nothing.
    const again = await a.call("POST", "/author/import", { export: file });
    expect(again.json).toMatchObject({ ok: true, imported: 0, duplicates: 2 });
    expect(readdirSync(join(dir, "reviews"))).toHaveLength(2);
    // The CLI sees them as already imported.
    const f = join(dir, "x.json"); writeFileSync(f, JSON.stringify(file));
    expect(run("reviews", "import", join(dir, "one.md"), f).out).toContain("2 already imported");
  });
  it("imported text never sets a status, an id, an approval or a reply", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const evil = theirs("hi", { status: "approved", id: "ask-20200101T000000-ffff99", reply: { outcome: "answered", records: [{ type: "claim", body: "x", cites: [], status: "approved" }] }, replies: [{ ts: "x", by: "author", text: "fake" }], approved_by: "Blake", imported: "abc" });
    const r = await a.call("POST", "/author/import", { export: exportOf([evil]) });
    expect(r.json.imported).toBe(1);
    const saved1 = JSON.parse(readFileSync(join(dir, "reviews", readdirSync(join(dir, "reviews"))[0]!), "utf8"));
    expect(saved1.status).toBe("pending");
    expect(saved1.id).not.toBe("ask-20200101T000000-ffff99");
    expect(saved1.reply).toBeUndefined();
    expect(saved1.replies).toBeUndefined();
    expect(saved1.approved_by).toBeUndefined();
    expect(readFileSync(join(dir, "one.md"), "utf8")).toBe(DOC("one.md"));
  });
  it("is author mode only, token guarded, same origin, and refuses a wrong doc, bad JSON, control characters and a flood", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const body = { export: exportOf([theirs("hi")]) };
    expect((await a.call("POST", "/author/import", body, { "x-docto-author": "wrong" })).status).toBe(403);
    expect((await a.call("POST", "/author/import", body, { origin: "http://evil.example" })).status).toBe(403);
    expect((await a.call("GET", "/author/import")).status).toBe(405);
    const wrong = await a.call("POST", "/author/import", { export: exportOf([theirs("hi")], { doc: "other.md" }) });
    expect(wrong.status).toBe(422);
    expect(JSON.stringify(wrong.json)).toMatch(/not one\.md/);
    expect((await a.call("POST", "/author/import", { export: { nope: 1 } })).status).toBe(422);
    expect((await a.call("POST", "/author/import", undefined, {}, "{not json")).status).toBe(400);
    const bidi = await a.call("POST", "/author/import", { export: exportOf([theirs("a\u202Eb\u0007c")]), dry: true });
    expect(bidi.status).toBe(200);
    expect(bidi.json.items[0].text).toBe("abc");
    const many = await a.call("POST", "/author/import", { export: exportOf(Array.from({ length: 501 }, (_, i) => theirs(`c${i}`))) });
    expect(many.status).toBe(422);
    const huge = await a.call("POST", "/author/import", undefined, {}, JSON.stringify({ export: exportOf([theirs("x".repeat(7 * 1024 * 1024))]) }));
    expect(huge.status).toBe(413);
    expect(JSON.stringify(huge.json)).toContain("reviews import");
    expect(existsSync(join(dir, "reviews"))).toBe(false);
    // Not an author server: no route at all.
    const plain = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(plain);
    const r = await new Promise<number>((res) => { const rq = request({ host: "127.0.0.1", port: (plain.address() as any).port, method: "POST", path: "/author/import", headers: { "content-type": "application/json" } }, (x) => { x.resume(); res(x.statusCode ?? 0); }); rq.end("{}"); });
    expect(r).toBe(404);
  });
});

// ---- the whole trip in real Chrome: colleague comments, author imports and replies, colleague opens the new share ----
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("round-trip Chrome tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });
const shots = process.env.DOCTO_SHOTS ? join(root, "docs", "render-check") : "";

async function openAsks(page: any) {
  if (!(await page.locator("#asks-btn").isVisible())) await page.locator("#more-btn").click();
  await page.locator("#asks-btn").click();
}

/** The colleague's browser stays open (file:// storage is not kept across contexts): the caller closes ctx. */
async function colleagueComments(width: number, out1: string, saveTo: string) {
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width, height: 900 }, acceptDownloads: true });
  try {
    await ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Priya"); } catch { /* none */ } });
    const page = await ctx.newPage();
    await page.goto("file://" + join(out1, "index.html"));
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const p = document.querySelector('[data-record-id="c-window"] .body p')!;
      const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode() as Text;
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 10);
      const s = getSelection()!; s.removeAllRanges(); s.addRange(r);
    });
    await page.waitForTimeout(600);
    await page.locator('button[data-slot="comment"]').click();
    await page.fill("#ask-text", "Why ten minutes?");
    await page.check("#ask-needs");
    await page.locator("#ask-more .go").click();
    await page.waitForSelector(".query");
    await openAsks(page);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".ap-download").click()]);
    const name = dl.suggestedFilename();
    await dl.saveAs(saveTo);
    return { name, ctx, page };
  } catch (e) { await ctx.close(); throw e; }
}

describe.skipIf(!canRun)("the round trip in real Chrome (C2, C3, C7)", () => {
  it("colleague comment, author import with preview, author reply, new share: one thread with the reply on the card", async () => {
    const dir = folder(["one.md"]);
    const file = join(dir, "one.md");
    const out1 = join(mkdtempSync(join(tmpdir(), "docto-rt1-")), "one");
    expect(shareDoc(file, out1).ok).toBe(true);
    const exportFile = join(mkdtempSync(join(tmpdir(), "docto-rt-dl-")), "got.json");
    const { name, ctx, page } = await colleagueComments(1440, out1, exportFile);
    // C7: named after the doc and the day, not doc-comments.json
    const d = new Date(), p2 = (n: number) => String(n).padStart(2, "0");
    expect(name).toBe(`one-comments-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`);
    const exported = JSON.parse(readFileSync(exportFile, "utf8"));
    expect(exported.reviews).toHaveLength(1);

    // The author imports it from the page: preview first, nothing written until Apply.
    const a = await author(file);
    const { ctx: actx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 } });
    try {
      await actx.addInitScript(() => { try { localStorage.setItem("docto-name", "Blake"); } catch { /* none */ } });
      const ap = await actx.newPage();
      const errs: string[] = [];
      ap.on("pageerror", (e: Error) => errs.push(String(e)));
      await ap.goto(`http://127.0.0.1:${a.port}/`);
      await ap.waitForTimeout(500);
      // Re-pinned (stale-tests pass): the way in is the Menu's Import comments row (opens the file picker), not the comments panel, which has
      // no row while no comment is open (r2-chrome 9 2b29d69); the preview then shows at the top of the panel.
      await ap.locator("#more-btn").click();
      expect(await ap.locator("#mi-import").isVisible()).toBe(true);
      await ap.setInputFiles("#imp-file", exportFile);
      await ap.waitForSelector("#imp-prev:not([hidden])");
      expect(await ap.locator("#imp-sum").textContent()).toMatch(/1 new comment from Priya/);
      expect(await ap.locator("#imp-list").textContent()).toContain("Why ten minutes?");
      expect(existsSync(join(dir, "reviews"))).toBe(false);
      if (shots) {
        await ap.screenshot({ path: join(shots, "roundtrip-import-1440.png") });
        await ap.setViewportSize({ width: 390, height: 844 });
        await ap.waitForTimeout(300);
        await ap.screenshot({ path: join(shots, "roundtrip-import-390.png") });
        await ap.setViewportSize({ width: 1440, height: 900 });
      }
      await ap.locator(".imp-apply").click();
      // Re-pinned (stale-tests pass): since Pick 9 1391976 a comment card rests folded to its header (data-open="0"); the author opens it to reply.
      await ap.waitForSelector(".query .q-tg");
      expect(readdirSync(join(dir, "reviews"))).toHaveLength(1);
      // The Comments panel stays open after Apply (the import preview lives in it) and covers the margin at 1440: the author shuts it first.
      await ap.locator("#asks-panel .ap-close").click();
      await ap.locator(".query .q-tg").first().click();
      await ap.locator(".query .q-reply").click();
      await ap.fill(".reply-form textarea", REPLY_SEEN);
      await ap.locator(".reply-form .go").click();
      await ap.waitForSelector(".query .qreply");
      expect(errs).toEqual([]);
    } finally { await actx.close(); }

    // The author shares again into the same folder; the colleague reloads the page in the browser that wrote the comment.
    expect(shareDoc(file, out1).ok).toBe(true);
    try {
      const errs: string[] = [];
      page.on("pageerror", (e: Error) => errs.push(String(e)));
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("file://" + join(out1, "index.html"));
        await page.reload();
        await page.waitForTimeout(500);
        // The browser still holds the colleague's own Not sent copy: the page must not show it as a second thread.
        const keyed = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("docto-local:")).map((k) => JSON.parse(localStorage.getItem(k)!).length));
        expect(keyed).toEqual([1]);
        expect(await page.locator(".query").count()).toBe(1);
        await openAsks(page);
        expect(await page.locator("#asks-btn").textContent()).toBe("1 comment");
        // Re-pinned (stale-tests pass): since U2b 8916d38 a reader's panel with 10 or fewer comments is a plain list, no filter, every row shown.
        expect(await page.locator("#asks-filter").isHidden()).toBe(true);
        expect(await page.locator("#asks-list li:not([hidden])").count()).toBe(1);
        const row = await page.locator("#asks-list li:not([hidden])").textContent();
        expect(row).not.toContain("Not sent");
        // C3: the reply is on the row with who and when, and on the card in the page.
        expect(row).toContain("Blake");
        expect(row).toContain(REPLY_SEEN);
        expect(await page.locator("#asks-list .ai-reply time").count()).toBe(1);
        expect(await page.locator(".query .qreply").textContent()).toContain(REPLY_SEEN);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
        if (shots) await page.screenshot({ path: join(shots, `roundtrip-thread-reply-${width}.png`) });
      }
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  }, 120_000);

  it("a local comment that is not in the saved set stays; the import box is not on a page that is not author mode", async () => {
    const { file } = withReply();
    const out = join(mkdtempSync(join(tmpdir(), "docto-rt3-")), "one");
    expect(shareDoc(file, out).ok).toBe(true);
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      await page.goto("file://" + join(out, "index.html"));
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        const key = "docto-local:" + (document.querySelector('meta[name="docto-doc-key"]') as HTMLMetaElement).content;
        const base = { kind: "comment", lens: "po", reader: "Mara", status: "pending", local: true, anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } };
        localStorage.setItem(key, JSON.stringify([
          { ...base, id: "local-a", created: "2026-12-06T10:00:00.000Z", text: "Why ten minutes?" },
          { ...base, id: "local-b", created: "2026-12-07T10:00:00.000Z", text: "A new thought" },
        ]));
      });
      await page.reload();
      await page.waitForTimeout(400);
      const texts = await page.locator(".query .qtext").allTextContents();
      expect(texts.sort()).toEqual(["A new thought", "Why ten minutes?"]);
      expect(await page.locator("#asks-import:not([hidden])").count()).toBe(0);
    } finally { await ctx.close(); }
  }, 60_000);
});

// ---- critic round: items 2, 4, 5, 6, 7, 8, 9, 10 (server side) ----
import { chmodSync, mkdirSync, symlinkSync } from "node:fs";
import { applyImport, planImport } from "../src/reviews-import.js";
const ZWJ = String.fromCharCode(0x200d), ZWSP = String.fromCharCode(0x200b), HI = String.fromCharCode(0xd83d), FAMILY = `${String.fromCodePoint(0x1f469)}${ZWJ}${String.fromCodePoint(0x1f4bb)}`;
const docOf = (dir: string) => parseDoc(readFileSync(join(dir, "one.md"), "utf8"), "one.md").doc;

describe("critic round: the import path", () => {
  it("4: the same comment is not imported twice when its text had unseen characters or no date", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const dirty = theirs(`a${ZWSP}b`);
    const file = exportOf([dirty]);
    expect((await a.call("POST", "/author/import", { export: file })).json.imported).toBe(1);
    expect((await a.call("POST", "/author/import", { export: file })).json).toMatchObject({ imported: 0, duplicates: 1 });
    // No date: two files with the same comment in a different place are the same comment.
    const { created: _c, ...nodate } = theirs("no date here") as any;
    expect((await a.call("POST", "/author/import", { export: exportOf([nodate]) })).json.imported).toBe(1);
    expect((await a.call("POST", "/author/import", { export: exportOf([theirs("other", { created: undefined }), nodate]) })).json).toMatchObject({ imported: 1, duplicates: 1 });
    // The key is ISO-normalised: the same instant written another way is a duplicate.
    expect((await a.call("POST", "/author/import", { export: exportOf([theirs("a b", { created: "2026-12-05T09:00:00Z" })]) })).json.imported).toBe(1);
    expect((await a.call("POST", "/author/import", { export: exportOf([theirs("a b", { created: "2026-12-05T09:00:00.000Z" })]) })).json.imported).toBe(0);
  });
  it("5/8: a joiner inside an emoji stays, other zero-widths and a lone surrogate go; clientId is kept in the file but not shared", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const text = `${FAMILY} x${ZWJ}${ZWSP} y${HI}z`;
    const r = await a.call("POST", "/author/import", { export: exportOf([theirs(text, { clientId: "local-abc-0-xyz" })]), dry: true });
    expect(r.json.items[0].text).toBe(`${FAMILY} x yz`);
    await a.call("POST", "/author/import", { export: exportOf([theirs("cid", { clientId: "local-abc-0-xyz" })]) });
    const saved1 = JSON.parse(readFileSync(join(dir, "reviews", readdirSync(join(dir, "reviews"))[0]!), "utf8"));
    expect(saved1.clientId).toBe("local-abc-0-xyz");
    const out = join(mkdtempSync(join(tmpdir(), "docto-share-")), "one");
    expect(shareDoc(join(dir, "one.md"), out).ok).toBe(true);
    // A shared copy never carries the ids a browser gave (the page matches on reader, date and words instead).
    expect(readFileSync(join(out, "index.html"), "utf8")).not.toContain("local-abc-0-xyz");
  });
  it("6: a legal 500-comment export (about 3 MB) is accepted", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const big = Array.from({ length: 500 }, (_, i) => theirs(`${i}-` + String.fromCharCode(0x2603).repeat(1990), { reader: "R".repeat(60), anchor: { recordId: "c-window", quote: "q".repeat(270), prefix: "", suffix: "", scope: "passage", recordHash: HASH } }));
    const body = JSON.stringify({ export: exportOf(big), dry: true });
    expect(Buffer.byteLength(body)).toBeGreaterThan(2.5 * 1024 * 1024);
    const r = await a.call("POST", "/author/import", undefined, {}, body);
    expect(r.status).toBe(200);
    expect(r.json.count).toBe(500);
  });
  it("7: the preview runs the room check, so Apply cannot be refused after N new", async () => {
    const dir = folder(["one.md"]);
    const server = await startServer({ file: join(dir, "one.md"), port: 0, author: true, limits: { maxReviews: 1 } });
    servers.push(server);
    const port = (server.address() as { port: number }).port;
    const page = await new Promise<string>((res) => { import("node:http").then((h) => h.get({ host: "127.0.0.1", port, path: "/" }, (r) => { const c: Buffer[] = []; r.on("data", (d) => c.push(d)); r.on("end", () => res(Buffer.concat(c).toString())); })); });
    const token = /name="docto-author" content="([^"]+)"/.exec(page)![1]!;
    const post = (body: unknown) => new Promise<{ status: number; json: any }>((resolve) => { const s = JSON.stringify(body); const rq = request({ host: "127.0.0.1", port, method: "POST", path: "/author/import", headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(s)), "x-docto-author": token } }, (x) => { const c: Buffer[] = []; x.on("data", (d) => c.push(d)); x.on("end", () => resolve({ status: x.statusCode ?? 0, json: JSON.parse(Buffer.concat(c).toString()) })); }); rq.end(s); });
    const two = exportOf([theirs("one"), theirs("two")]);
    expect((await post({ export: two, dry: true })).status).toBe(507);
    expect((await post({ export: two })).status).toBe(507);
    expect((await post({ export: exportOf([theirs("one")]), dry: true })).status).toBe(200);
  });
  it("2: a failure part-way says how many were written; importing again adds the rest", () => {
    const dir = folder(["one.md"]);
    const file = join(dir, "one.md");
    const plan = planImport(docOf(dir), file, exportOf([theirs("a"), theirs("b"), theirs("c")]), { from: "x", commentsOnly: true });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    let n = 0;
    const flaky = (f: string, r: any) => { if (++n === 3) throw new Error("EACCES: permission denied, open '/Users/me/secret/reviews/x.json'"); writeFileSync(join(dir, `w${n}.txt`), r.id); };
    const res = applyImport(file, plan, flaky);
    expect(res.written).toBe(2);
    expect(res.error).toBeTruthy();
    expect(res.error).not.toContain("/Users");
  });
  it("2: a reviews folder the server cannot write is a clear error with nothing written", async () => {
    if (process.getuid?.() === 0) return;
    const dir = folder(["one.md"]);
    mkdirSync(join(dir, "reviews"));
    chmodSync(join(dir, "reviews"), 0o555);
    try {
      const a = await author(join(dir, "one.md"));
      const r = await a.call("POST", "/author/import", { export: exportOf([theirs("a")]) });
      expect(r.status).toBe(500);
      expect(r.json).toMatchObject({ ok: false, imported: 0 });
      expect(JSON.stringify(r.json)).not.toContain(dir);
    } finally { chmodSync(join(dir, "reviews"), 0o755); }
  });
  it("9: a reviews folder that is a symbolic link is never written into (CLI and server)", async () => {
    const dir = folder(["one.md"]);
    const elsewhere = mkdtempSync(join(tmpdir(), "docto-elsewhere-"));
    symlinkSync(elsewhere, join(dir, "reviews"));
    const a = await author(join(dir, "one.md"));
    const r = await a.call("POST", "/author/import", { export: exportOf([theirs("a")]) });
    expect(r.status).toBe(500);
    expect(readdirSync(elsewhere)).toEqual([]);
    const f = join(dir, "x.json"); writeFileSync(f, JSON.stringify(exportOf([theirs("a")])));
    const cliRun = run("reviews", "import", join(dir, "one.md"), f);
    expect(cliRun.status).toBe(1);
    expect(readdirSync(elsewhere)).toEqual([]);
  });
  it("10: a file from the page imports comments only; asks are left out and counted (the CLI keeps every kind)", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const r = await a.call("POST", "/author/import", { export: exportOf([theirs("c1"), theirs("q1", { kind: "research" })]), dry: true });
    expect(r.json).toMatchObject({ count: 1, skipped: 1 });
    expect(r.json.items.map((i: any) => i.kind)).toEqual(["comment"]);
  });
});

describe.skipIf(!canRun)("critic round: the import box in real Chrome (items 1, 3)", () => {
  it("Import anyway is usable after an earlier import; focus lands on the result after Apply and on the Comments heading after Cancel", async () => {
    const dir = folder(["one.md"]);
    const a = await author(join(dir, "one.md"));
    const tmp = mkdtempSync(join(tmpdir(), "docto-imp-"));
    const good = join(tmp, "good.json"), wrong = join(tmp, "wrong.json");
    writeFileSync(good, JSON.stringify(exportOf([theirs("Why ten minutes?")])));
    writeFileSync(wrong, JSON.stringify(exportOf([theirs("From another doc")], { doc: "other.md" })));
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      await page.goto(`http://127.0.0.1:${a.port}/`);
      await page.waitForTimeout(500);
      // Re-pinned (stale-tests pass): import lives in the Menu (Pick 9 1391976), not the comments panel, which has no row while nothing is open.
      await page.locator("#more-btn").click();
      expect(await page.locator("#mi-import").isVisible()).toBe(true);
      await page.setInputFiles("#imp-file", good);
      await page.waitForSelector("#imp-prev:not([hidden])");
      await page.locator(".imp-apply").click();
      await page.waitForFunction(() => /Imported 1/.test(document.getElementById("imp-sum")!.textContent || ""));
      expect(await page.evaluate(() => document.activeElement?.id)).toBe("imp-sum");
      await page.setInputFiles("#imp-file", wrong);
      await page.waitForFunction(() => /Nothing was imported/.test(document.getElementById("imp-sum")!.textContent || ""));
      const any = page.locator(".imp-apply");
      expect(await any.isVisible()).toBe(true);
      expect(await any.textContent()).toBe("Import anyway");
      expect(await any.isDisabled()).toBe(false);
      await page.locator(".imp-cancel").click();
      // Re-pinned (stale-tests pass): there is no picker button in the panel any more (Pick 9 1391976); since rr-p5 a712f50 Cancel lands on the Comments heading.
      expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.id)).toBe("asks-h");
    } finally { await ctx.close(); }
  }, 60_000);
});
