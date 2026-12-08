// Review of wave B, should-fix 6 and 11: no change to a review is lost to another one made at the same moment, and
// the reviews folder cannot be filled without limit. (Should-fix 7, a failed AI answer, went with the in-page AI.)
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer, type ServeOptions } from "../src/server.js";
import { loadStats, updateReview, withReviewLock, type Review } from "../src/reviews.js";
import { readInbox } from "../src/lint.js";
import { askPage } from "./ask-page.js";
import { DOC, comment, folder, put, raw } from "./review-fixtures.js";

vi.setConfig({ testTimeout: 30_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const run = (...args: string[]) => { const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
const A = "ask-20261206T100001-aaaa01";
async function boot(over: Partial<ServeOptions> = {}, docs?: string[]) {
  const dir = folder(docs);
  const logs: string[] = [];
  const server = await startServer({ file: join(dir, "one.md"), port: 0, log: (l) => logs.push(l), ...over });
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(base + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as any }; };
  const read = (id: string) => JSON.parse(readFileSync(join(dir, "reviews", `${id}.json`), "utf8")) as Review;
  const files = () => (existsSync(join(dir, "reviews")) ? readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")) : []);
  return { dir, one: join(dir, "one.md"), base, call, read, files, logs };
}

describe("one change at a time per review file (should-fix 6)", () => {
  it("updateReview applies the change to what is on disk now, not to an older copy", () => {
    const dir = folder();
    put(dir, `${A}.json`, raw(A));
    const one = join(dir, "one.md");
    updateReview(one, A, (cur) => {
      // Someone else's write lands between our read and our change being computed: with the lock it cannot, so this
      // simulates the old code path by writing through a second, nested update that must wait or fail, never interleave.
      expect(() => updateReview(one, A, (c) => ({ ok: true, review: { ...c, status: "discarded" } }), "author", 60)).toThrow(/is being changed by another process/);
      return { ok: true, review: { ...cur, status: "resolved" } };
    });
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${A}.json`), "utf8")).status).toBe("resolved");
    expect(existsSync(join(dir, "reviews", `${A}.lock`))).toBe(false);
  });
  it("a lock left by a process that died is taken over; a live one makes the command say so and change nothing", () => {
    const dir = folder();
    put(dir, `${A}.json`, raw(A));
    const one = join(dir, "one.md");
    const lock = join(dir, "reviews", `${A}.lock`);
    writeFileSync(lock, "999999");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    expect(run("reviews", "resolve", one, A).status).toBe(0);
    expect(existsSync(lock)).toBe(false);
    // The lock is released even when the change throws.
    expect(() => withReviewLock(one, A, () => { throw new Error("boom"); })).toThrow("boom");
    expect(existsSync(lock)).toBe(false);
  });
  it("six replies sent at once from six processes are all there afterwards, and so is a resolve", async () => {
    const dir = folder();
    put(dir, `${A}.json`, raw(A));
    const one = join(dir, "one.md");
    const go = (args: string[]) => new Promise<number>((res) => { const c = spawn("node", [cli, ...args], { stdio: "ignore" }); c.on("exit", (code) => res(code ?? 1)); });
    const codes = await Promise.all([...[1, 2, 3, 4, 5, 6].map((n) => go(["reviews", "reply", one, A, "--text", `reply ${n}`])), go(["reviews", "resolve", one, A])]);
    expect(codes).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const r = JSON.parse(readFileSync(join(dir, "reviews", `${A}.json`), "utf8"));
    expect(r.replies.map((x: { text: string }) => x.text).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `reply ${n}`));
    expect(r.status).toBe("resolved");
    expect(readdirSync(join(dir, "reviews")).filter((n) => !n.endsWith(".json"))).toEqual([]);
  });
  it("the server's PATCH and a CLI reply at the same moment both land", async () => {
    const t = await boot();
    const id = (await t.call("POST", "/reviews", comment("c-window", "Why ten?"))).json.id;
    const child = new Promise<number>((res) => { const c = spawn("node", [cli, "reviews", "reply", t.one, id, "--text", "from the terminal"], { stdio: "ignore" }); c.on("exit", (code) => res(code ?? 1)); });
    const patches = await Promise.all([1, 2, 3].map((n) => t.call("PATCH", `/reviews/${id}`, { reply: `from the page ${n}` })));
    expect(await child).toBe(0);
    expect(patches.map((p) => p.status)).toEqual([200, 200, 200]);
    expect(t.read(id).replies!.map((r) => r.text).sort()).toEqual(["from the page 1", "from the page 2", "from the page 3", "from the terminal"]);
  });
});

describe("limits on what a page can write (should-fix 11)", () => {
  it("a doc that already has its limit of reviews takes no more, and says why", async () => {
    const t = await boot({ limits: { maxReviews: 3 } });
    for (let i = 0; i < 3; i++) expect((await t.call("POST", "/reviews", comment("c-window", `n${i}`))).status).toBe(201);
    const full = await t.call("POST", "/reviews", comment("c-window", "one too many"));
    expect(full.status).toBe(507);
    expect(full.json.error).toContain("this doc already has 3 reviews");
    expect(t.files()).toHaveLength(3);
    // Another doc's reviews in the folder do not count against this one.
    const u = await boot({ limits: { maxReviews: 1 } });
    put(u.dir, `${A}.json`, raw(A, { doc: "two.md" }));
    expect((await u.call("POST", "/reviews", comment("c-window", "mine"))).status).toBe(201);
  });
  it("a reviews folder past its size limit takes no more", async () => {
    const t = await boot({ limits: { maxBytes: 5000 } });
    put(t.dir, "big.bin", "x".repeat(6000));
    const r = await t.call("POST", "/reviews", comment("c-window", "one"));
    expect(r.status).toBe(507);
    expect(r.json.error).toContain("the reviews folder is full");
    expect(t.files()).toEqual([]);
  });
  it("the real limits are 2000 reviews and 50 MB", async () => {
    const m = await import("../src/server.js");
    expect([m.MAX_REVIEWS, m.MAX_REVIEWS_BYTES]).toEqual([2000, 50 * 1024 * 1024]);
  });
  it("the page shows the refusal as not saved, with the words kept", async () => {
    const t = await boot({ limits: { maxReviews: 0 } });
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "Mara" });
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Why ten?");
    await p.press(p.$("ask-more"), "submit");
    expect(p.$("ask-msg").textContent).toContain("Not saved: this doc already has 0 reviews");
    expect(p.$("ask-text").value).toBe("Why ten?");
  });
});

describe("GET /reviews does not read an unchanged folder again (should-fix 11)", () => {
  it("reads every file once, then only after something changes: a new review, a change, a file edited in place", async () => {
    const t = await boot();
    for (let i = 0; i < 5; i++) await t.call("POST", "/reviews", comment("c-window", `n${i}`));
    const get = async () => { const before = loadStats.parsed; const r = await t.call("GET", "/reviews"); return { read: loadStats.parsed - before, n: r.json.reviews.length, json: r.json }; };
    expect(await get()).toMatchObject({ read: 5, n: 5 });
    expect(await get()).toMatchObject({ read: 0, n: 5 });
    expect(await get()).toMatchObject({ read: 0, n: 5 });
    const id = (await t.call("POST", "/reviews", comment("c-window", "sixth"))).json.id;
    expect((await get()).n).toBe(6);
    expect((await get()).read).toBe(0);
    await t.call("PATCH", `/reviews/${id}`, { status: "resolved" });
    const after = await get();
    expect(after.json.reviews.find((r: Review) => r.id === id).status).toBe("resolved");
    // Edited by hand, in place, same folder listing: the size or time differs, so it is read again.
    const file = join(t.dir, "reviews", `${id}.json`);
    writeFileSync(file, readFileSync(file, "utf8").replace('"sixth"', '"sixth, edited by hand"'));
    expect(statSync(file).size).toBeGreaterThan(0);
    const edited = await get();
    expect(edited.read).toBe(6);
    expect(edited.json.reviews.find((r: Review) => r.id === id).text).toBe("sixth, edited by hand");
    // A second doc appearing beside it changes who an unlabelled review belongs to: read again.
    expect((await get()).read).toBe(0);
    writeFileSync(join(t.dir, "three.md"), DOC("three.md"));
    expect((await get()).read).toBe(6);
  });
});

describe("names and replies shown to other people (nits)", () => {
  it("control and text-direction characters are taken out of a name and a reply; a name of nothing else is refused", async () => {
    const t = await boot();
    const made = await t.call("POST", "/reviews", { ...comment("c-window", "Hi"), reader: "Ma‮ra\u0007​" });
    expect(made.json.reader).toBe("Mara");
    expect((await t.call("POST", "/reviews", { ...comment("c-window", "Hi"), reader: "‮​" })).status).toBe(400);
    const r = await t.call("PATCH", `/reviews/${made.json.id}`, { reply: "line one\nline⁦ two\u0000", by: "Bl‭ake" });
    expect(r.json.replies[0]).toMatchObject({ by: "Blake", text: "line one\nline two" });
    expect((await t.call("PATCH", `/reviews/${made.json.id}`, { reply: "​​" })).status).toBe(400);
  });
  it("a status this version does not know is read as open, on the page and in check, and the file is left as it is", async () => {
    const t = await boot();
    put(t.dir, `${A}.json`, raw(A, { status: "exploded" }));
    const before = readFileSync(join(t.dir, "reviews", `${A}.json`), "utf8");
    expect((await t.call("GET", "/reviews")).json.reviews[0].status).toBe("pending");
    expect(run("check", t.one).out).toContain("Inbox: 1 open");
    expect(run("reviews", "list", t.one).out).toContain(`${A}  open`);
    expect(readFileSync(join(t.dir, "reviews", `${A}.json`), "utf8")).toBe(before);
  });
});
