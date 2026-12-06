// Wave D item 6: undo. Each successful edit keeps what the doc was in <doc dir>/.docto/undo/ (the last 5), the
// terminal and the browser share those copies, a copy holds only what the doc held, and nothing outside the doc's
// folder is read or written.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { applyUndo, keepUndo, listUndo, planUndo, UNDO_KEEP } from "../src/undo.js";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { askPage } from "./ask-page.js";
import { El } from "./fake-dom.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
beforeAll(() => {
  const src = join(root, "src");
  const newest = Math.max(...readdirSync(src).filter((f) => f.endsWith(".ts")).map((f) => statSync(join(src, f)).mtimeMs));
  if (!existsSync(cli) || statSync(cli).mtimeMs < newest) spawnSync("npx", ["tsc"], { cwd: root, encoding: "utf8", timeout: 60000 });
}, 120000);
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });

const DOC = "---\ntitle: Seats\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nHolds expire.\n:::\n";
const fresh = () => { const dir = mkdtempSync(join(tmpdir(), "docto-undo-")); const f = join(dir, "d.md"); writeFileSync(f, DOC); return { dir, f, undo: join(dir, ".docto", "undo") }; };
const read = (f: string) => readFileSync(f, "utf8");

describe("docto undo at the terminal", () => {
  it("an edit keeps what the doc was, says where once, and undo puts it back", () => {
    const { dir, f, undo } = fresh();
    const first = run("set", f, "c1", "text=Holds expire after 10 minutes.");
    expect(first.status).toBe(0);
    expect(first.stdout).toContain(`Undo: the last 5 versions are kept in ${undo}`);
    expect(read(join(undo, "d.md"))).toBe(DOC);
    expect(read(join(dir, ".docto", ".gitignore"))).toBe("*\n");
    const afterFirst = read(f);
    const second = run("set", f, "c1", "depth=summary");
    expect(second.stdout).not.toContain("Undo:");
    expect(read(join(undo, "d.md"))).toBe(afterFirst);
    expect(read(join(undo, "d.md.1"))).toBe(DOC);
    const list = run("undo", f, "--list");
    expect(list.stdout.split("\n").slice(0, 2).map((l) => l.replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/, "T"))).toEqual(["1  T  before: set c1  (11 lines)", "2  T  before: set c1  (11 lines)"]);
    const dry = run("undo", f, "--dry-run");
    expect(dry.stdout).toContain("dry run:");
    expect(read(f)).not.toBe(afterFirst);
    const u1 = run("undo", f);
    expect(`${u1.status} ${u1.stdout.trim()}`).toBe(`0 Undid set c1: ${f} is as it was before (1 more step kept)`);
    expect(read(f)).toBe(afterFirst);
    expect(run("undo", f).status).toBe(0);
    expect(read(f)).toBe(DOC);
    const none = run("undo", f);
    expect(none.status).toBe(1);
    expect(none.stderr).toContain("nothing to undo");
    expect(read(f)).toBe(DOC);
  });
  it("keeps at most the last 5 versions, and every copy is a version the doc really had", () => {
    const { f, undo } = fresh();
    const states = [DOC];
    for (let i = 1; i <= 8; i++) {
      expect(run("add", "claim", f, "--section", "a", "--text", `Claim number ${i}.`).status).toBe(0);
      states.push(read(f));
    }
    const copies = readdirSync(undo).filter((n) => n !== "d.md.json").sort();
    expect(copies).toEqual(["d.md", "d.md.1", "d.md.2", "d.md.3", "d.md.4"]);
    expect(UNDO_KEEP).toBe(5);
    expect(copies.map((n) => states.indexOf(read(join(undo, n))))).toEqual([7, 6, 5, 4, 3]);
    expect(listUndo(f)).toHaveLength(5);
    for (let i = 7; i >= 3; i--) { expect(run("undo", f).status).toBe(0); expect(read(f)).toBe(states[i]); }
    expect(run("undo", f).status).toBe(1);
    expect(readdirSync(undo)).toEqual(["d.md.json"]);
  });
  it("a file changed by hand since the last edit is not overwritten, unless forced", () => {
    const { f } = fresh();
    run("set", f, "c1", "depth=summary");
    const mine = `${read(f)}\n:::claim{id=c2 section=a}\nTyped by hand.\n:::\n`;
    writeFileSync(f, mine);
    const r = run("undo", f);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("has changed since the last docto edit (set c1)");
    expect(r.stderr).toContain("--force");
    expect(read(f)).toBe(mine);
    expect(run("undo", f, "--force").status).toBe(0);
    expect(read(f)).toBe(DOC);
  });
  it("a refused edit, a dry run and a no-change edit keep nothing", () => {
    const { dir, f } = fresh();
    expect(run("set", f, "c1", "depth=nope").status).toBe(1);
    expect(run("set", f, "c1", "depth=summary", "--dry-run").status).toBe(0);
    expect(run("move", f, "c1", "--first").status).toBe(0);
    expect(existsSync(join(dir, ".docto"))).toBe(false);
    expect(read(f)).toBe(DOC);
  });
  it("never writes outside the doc's folder: an undo folder that is a link elsewhere is refused, and the edit still happens", () => {
    for (const which of [".docto", "undo"] as const) {
      const { dir, f } = fresh();
      const elsewhere = mkdtempSync(join(tmpdir(), "docto-elsewhere-"));
      if (which === ".docto") symlinkSync(elsewhere, join(dir, ".docto"));
      else { mkdirSync(join(dir, ".docto")); symlinkSync(elsewhere, join(dir, ".docto", "undo")); }
      const r = run("set", f, "c1", "depth=summary");
      expect(r.status).toBe(0);
      expect(r.stderr).toContain("no undo copy kept");
      expect(r.stderr).toContain("is a link to somewhere else");
      expect(read(f)).toContain("depth=summary");
      expect(readdirSync(elsewhere)).toEqual([]);
      writeFileSync(join(elsewhere, "d.md"), "---\ntitle: Not this doc\n---\n");
      writeFileSync(join(elsewhere, "d.md.json"), JSON.stringify({ versions: [{ after: "x", before: "y", what: "planted", at: "2026-01-01T00:00:00Z" }] }));
      const u = run("undo", f, "--force");
      expect(u.status).toBe(1);
      expect(read(f)).toContain("depth=summary");
    }
  });
  it("a copy that was changed on disk is not restored as if it were the doc", () => {
    const { f, undo } = fresh();
    run("set", f, "c1", "depth=summary");
    writeFileSync(join(undo, "d.md"), "---\ntitle: Swapped\n---\n");
    const now = read(f);
    expect(planUndo(f, now).ok).toBe(false);
    expect(run("undo", f, "--force").status).toBe(1);
    expect(read(f)).toBe(now);
  });
  it("the store itself: keep, plan, apply, with the clock passed in", () => {
    const { f } = fresh();
    const next = DOC.replace("Holds expire.", "Holds expire soon.");
    const kept = keepUndo(f, DOC, next, "set c1", new Date("2026-12-07T10:00:00Z"));
    expect(kept.ok && typeof kept.hint).toBe("string");
    writeFileSync(f, next);
    expect(listUndo(f).map((v) => `${v.n} ${v.what} ${v.at}`)).toEqual(["0 set c1 2026-12-07T10:00:00.000Z"]);
    expect(keepUndo(f, next, next, "nothing").hint).toBeUndefined();
    expect(listUndo(f)).toHaveLength(1);
    const plan = planUndo(f, next);
    expect(plan.ok && plan.source).toBe(DOC);
    if (plan.ok) applyUndo(f, plan);
    expect(read(f)).toBe(DOC);
    expect(listUndo(f)).toEqual([]);
  });
});

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: any }> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, path, method, headers: { ...(data ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(data)) } : {}), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); let json: any = null; try { json = JSON.parse(text); } catch { /* html */ } resolve({ status: res.statusCode ?? 0, text, json }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}
const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]*)">`).exec(html)?.[1];

describe("undo in the browser uses the same copies", () => {
  let server: Server, port: number, f: string, undo: string;
  beforeAll(async () => {
    ({ f, undo } = fresh());
    server = await startServer({ file: f, port: 0, answerer: null, author: true });
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => { server.close(); });
  const page = async () => (await call(port, "GET", "/")).text;
  const post = async (body: Record<string, unknown>, base?: string) => { const html = await page(); return call(port, "POST", "/author/edit", { ...body, ...(base === "" ? {} : { base: base ?? meta(html, "docto-base") }) }, { "x-docto-author": meta(html, "docto-author") as string }); };

  it("the page offers no undo until a change was made; an applied edit keeps a copy and the page then names it", async () => {
    expect(meta(await page(), "docto-undo")).toBeUndefined();
    const dry = await post({ op: "set", args: { id: "c1", key: "depth", value: "summary" }, dry: true });
    expect(dry.status).toBe(200);
    expect(existsSync(undo)).toBe(false);
    const done = await post({ op: "set", args: { id: "c1", key: "depth", value: "summary" } });
    expect(done.json).toMatchObject({ ok: true, written: true, undo: true });
    expect(read(join(undo, "d.md"))).toBe(DOC);
    expect(meta(await page(), "docto-undo")).toBe("set c1 (in the browser)");
  });
  it("undo needs the page's base, previews first, and Apply puts the file back", async () => {
    const edited = read(f);
    expect((await post({ op: "undo", args: {} }, "")).status).toBe(400);
    const stale = await post({ op: "undo", args: {} }, "0000");
    expect(stale.status).toBe(409);
    const dry = await post({ op: "undo", args: {}, dry: true });
    expect(dry.json).toMatchObject({ ok: true, written: false });
    expect(dry.json.diff).toContain("-:::claim{id=c1 section=a depth=summary}");
    expect(dry.json.diff).toContain("+:::claim{id=c1 section=a}");
    expect(read(f)).toBe(edited);
    const done = await post({ op: "undo", args: {} });
    expect(done.json).toMatchObject({ ok: true, written: true });
    expect(read(f)).toBe(DOC);
    expect(meta(await page(), "docto-undo")).toBeUndefined();
    expect((await post({ op: "undo", args: {} })).status).toBe(422);
  });
  it("a change made at the terminal can be undone from the page, and one made in the page from the terminal", async () => {
    expect(run("set", f, "c1", "confidence=4").status).toBe(0);
    expect(meta(await page(), "docto-undo")).toBe("set c1");
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(read(f)).toBe(DOC);
    expect((await post({ op: "add-claim", args: { section: "a", text: "From the page." } })).status).toBe(200);
    expect(parseDoc(read(f), f).doc.records).toHaveLength(2);
    expect(run("undo", f).status).toBe(0);
    expect(read(f)).toBe(DOC);
  });
  it("a file edited by hand after the change: the page is not offered an undo, and the server refuses one", async () => {
    await post({ op: "set", args: { id: "c1", key: "depth", value: "summary" } });
    writeFileSync(f, `${read(f)}\n:::claim{id=c9 section=a}\nBy hand.\n:::\n`);
    expect(meta(await page(), "docto-undo")).toBeUndefined();
    const r = await post({ op: "undo", args: {} });
    expect(r.status).toBe(422);
    expect(r.json.errors[0]).toContain("has changed since the last docto edit");
    expect(read(f)).toContain("By hand.");
  });
});

describe("the Undo button on the author's page", () => {
  const btn = (root: El, text: string) => root.querySelectorAll("button").find((b) => b.textContent === text) as El;
  it("is not there when nothing can be undone", async () => {
    const p = await askPage({ src: DOC, edit: true, handler: () => ({ status: 200, json: { reviews: [], answerer: false } }) });
    expect(p.main.querySelector(".au-undo")).toBeNull();
  });
  it("names the last change, previews the undo, and Apply sends it with the base and reloads", async () => {
    const p = await askPage({
      src: DOC, edit: true, undo: "set c1 (in the browser)",
      handler: (_url, method, body) => method === "GET" ? { status: 200, json: { reviews: [], answerer: false } } : { status: 200, json: { ok: true, id: "", diff: "@@ line 8, -1 +1 @@\n-:::claim{id=c1 section=a depth=summary}\n+:::claim{id=c1 section=a}\nUndo: set c1", written: body.dry !== true, base: "b1" } },
    });
    const box = p.main.querySelector(".au-undo")!;
    expect(box.textContent).toContain("Last change: set c1 (in the browser).");
    await p.press(btn(box, "Undo last change"));
    expect(p.sent.at(-1)!.body).toEqual({ op: "undo", args: {}, dry: true, base: "base0" });
    expect(box.querySelector(".au-diff")!.textContent).toContain("+:::claim{id=c1 section=a}");
    expect(p.reloads).toHaveLength(0);
    await p.press(btn(box, "Apply"));
    expect(p.sent.at(-1)!.body).toEqual({ op: "undo", args: {}, dry: false, base: "base0" });
    expect(p.reloads).toHaveLength(1);
  });
  it("a refusal is shown, with Reload when the file moved on", async () => {
    const p = await askPage({ src: DOC, edit: true, undo: "set c1", handler: (_u, method) => method === "GET" ? { status: 200, json: { reviews: [], answerer: false } } : { status: 409, json: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } } });
    const box = p.main.querySelector(".au-undo")!;
    await p.press(btn(box, "Undo last change"));
    expect(box.querySelector(".au-err")!.textContent).toContain("the file changed since you loaded it");
    expect(btn(box, "Reload page")).toBeDefined();
  });
});
