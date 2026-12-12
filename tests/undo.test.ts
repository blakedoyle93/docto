// Wave D item 6: undo. Each successful edit keeps what the doc was in <doc dir>/.docto/undo/ (the last 5), the
// terminal and the browser share those copies, a copy holds only what the doc held, and nothing outside the doc's
// folder is read or written.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { applyRedo, applyUndo, discardedPath, keepUndo, listUndo, planRedo, planUndo, stampDoc, writeDocFile, writeWithUndo, REDO_KEEP, UNDO_KEEP } from "../src/undo.js";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { askPage } from "./ask-page.js";
import { El } from "./fake-dom.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });

const DOC = "---\ntitle: Seats\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nHolds expire.\n:::\n";
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const fresh = () => { const dir = tmp("docto-undo-"); const f = join(dir, "d.md"); writeFileSync(f, DOC); return { dir, f, undo: join(dir, ".docto", "undo", "d.md") }; };
const read = (f: string) => readFileSync(f, "utf8");

describe("docto undo at the terminal", () => {
  it("an edit keeps what the doc was, says where once, and undo puts it back", () => {
    const { dir, f, undo } = fresh();
    const first = run("set", f, "c1", "text=Holds expire after 10 minutes.");
    expect(first.status).toBe(0);
    expect(first.stdout).toContain(`Undo: the last 5 versions are kept in ${join(dir, ".docto", "undo")}`);
    expect(read(join(undo, "0.md"))).toBe(DOC);
    expect(read(join(dir, ".docto", ".gitignore"))).toBe("*\n");
    const afterFirst = read(f);
    const second = run("set", f, "c1", "depth=summary");
    expect(second.stdout).not.toContain("Undo:");
    expect(read(join(undo, "0.md"))).toBe(afterFirst);
    expect(read(join(undo, "1.md"))).toBe(DOC);
    const list = run("undo", f, "--list");
    // Local time, with the zone it is in.
    expect(list.stdout.split("\n").slice(0, 2).map((l) => l.replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d [+-]\d\d:\d\d/, "T"))).toEqual(["1  T  before: set c1  (11 lines)", "2  T  before: set c1  (11 lines)"]);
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
    const copies = readdirSync(undo).filter((n) => n !== "meta.json").sort();
    expect(copies).toEqual(["0.md", "1.md", "2.md", "3.md", "4.md"]);
    expect(UNDO_KEEP).toBe(5);
    expect(copies.map((n) => states.indexOf(read(join(undo, n))))).toEqual([7, 6, 5, 4, 3]);
    expect(listUndo(f)).toHaveLength(5);
    for (let i = 7; i >= 3; i--) { expect(run("undo", f).status).toBe(0); expect(read(f)).toBe(states[i]); }
    expect(run("undo", f).status).toBe(1);
    expect(readdirSync(undo)).toEqual(["meta.json"]);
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
    const forced = run("undo", f, "--force");
    expect(forced.status).toBe(0);
    expect(read(f)).toBe(DOC);
    // What was thrown away is kept, and the command says where.
    expect(read(discardedPath(f))).toBe(mine);
    expect(forced.stdout).toContain(discardedPath(f));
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
    for (const which of [".docto", "undo", "d.md"] as const) {
      const { dir, f } = fresh();
      const elsewhere = tmp("docto-elsewhere-");
      if (which === ".docto") symlinkSync(elsewhere, join(dir, ".docto"));
      else if (which === "undo") { mkdirSync(join(dir, ".docto")); symlinkSync(elsewhere, join(dir, ".docto", "undo")); }
      else { mkdirSync(join(dir, ".docto", "undo"), { recursive: true }); symlinkSync(elsewhere, join(dir, ".docto", "undo", "d.md")); }
      const r = run("set", f, "c1", "depth=summary");
      expect(r.status).toBe(0);
      expect(r.stderr).toContain("no undo copy kept");
      expect(r.stderr).toContain("is a link to somewhere else");
      expect(read(f)).toContain("depth=summary");
      expect(readdirSync(elsewhere)).toEqual([]);
      const u = run("undo", f, "--force");
      expect(u.status).toBe(1);
      expect(u.stderr).toContain("is a link to somewhere else");
      expect(read(f)).toContain("depth=summary");
      expect(readdirSync(elsewhere)).toEqual([]);
    }
  });
  it("review 1: a doc reached through a link stays a link, the real file is written, and undo restores the real file", () => {
    const { dir, f } = fresh();
    const link = join(dir, "link.md");
    symlinkSync(f, link);
    expect(run("set", link, "c1", "depth=summary").status).toBe(0);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(read(f)).toContain("depth=summary");
    const u = run("undo", link);
    expect(`${u.status} ${u.stderr}`).toBe("0 ");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(lstatSync(f).isFile()).toBe(true);
    expect(read(f)).toBe(DOC);
    expect(read(link)).toBe(DOC);
  });
  it("review 1: the doc keeps its permissions through an edit and an undo, and so do the copies", () => {
    const { f, undo } = fresh();
    chmodSync(f, 0o600);
    expect(run("set", f, "c1", "depth=summary").status).toBe(0);
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(statSync(join(undo, "0.md")).mode & 0o777).toBe(0o600);
    expect(run("undo", f).status).toBe(0);
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(read(f)).toBe(DOC);
  });
  it("review 8: an edit that cannot be written keeps nothing (no entry for a change that never happened)", () => {
    const { dir, f } = fresh();
    chmodSync(f, 0o444);
    const r = run("set", f, "c1", "depth=summary");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^Cannot write .*d\.md: EACCES/);
    expect(read(f)).toBe(DOC);
    expect(existsSync(join(dir, ".docto"))).toBe(false);
    expect(listUndo(f)).toEqual([]);
    expect(() => writeWithUndo(f, DOC, DOC.replace("Holds", "Seats"), "set c1")).toThrow(/EACCES/);
    expect(listUndo(f)).toEqual([]);
    // After one good edit, a failed one adds no second entry.
    chmodSync(f, 0o644);
    expect(run("set", f, "c1", "depth=summary").status).toBe(0);
    chmodSync(f, 0o444);
    expect(run("set", f, "c1", "depth=detail").status).toBe(1);
    expect(listUndo(f).map((v) => v.what)).toEqual(["set c1"]);
    chmodSync(f, 0o644);
  });
  it("review 8: a rotation that stopped half way reads as nothing to undo, never as the wrong version", () => {
    const { f, undo } = fresh();
    const a = DOC.replace("Holds expire.", "A.");
    const b = DOC.replace("Holds expire.", "B.");
    writeWithUndo(f, DOC, a, "one");
    writeWithUndo(f, a, b, "two");
    // As if the process died after the copies stepped back and before the new list was written.
    writeFileSync(join(undo, "meta.json"), JSON.stringify({ versions: listUndo(f).slice(1) }));
    expect(listUndo(f)).toEqual([]);
    expect(planUndo(f, b).ok).toBe(false);
    expect(readdirSync(undo).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
  it("nit: two docs in one folder never share a copy, whatever they are called", () => {
    const { dir, f } = fresh();
    const g = join(dir, "d.md.1");
    const other = DOC.replace("title: Seats", "title: Other");
    writeFileSync(g, other);
    writeWithUndo(f, DOC, DOC.replace("Holds expire.", "A."), "one");
    writeWithUndo(f, DOC.replace("Holds expire.", "A."), DOC.replace("Holds expire.", "B."), "two");
    writeWithUndo(g, other, other.replace("Holds expire.", "C."), "three");
    expect(listUndo(f).map((v) => v.what)).toEqual(["two", "one"]);
    expect(listUndo(g).map((v) => v.what)).toEqual(["three"]);
    const plan = planUndo(g, read(g));
    expect(plan.ok && plan.source).toBe(other);
  });
  it("a copy that was changed on disk is not restored as if it were the doc", () => {
    const { f, undo } = fresh();
    run("set", f, "c1", "depth=summary");
    writeFileSync(join(undo, "0.md"), "---\ntitle: Swapped\n---\n");
    const now = read(f);
    expect(planUndo(f, now).ok).toBe(false);
    expect(run("undo", f, "--force").status).toBe(1);
    expect(read(f)).toBe(now);
  });
  it("the store itself: keep, plan, apply, with the clock passed in", () => {
    const { f } = fresh();
    const next = DOC.replace("Holds expire.", "Holds expire soon.");
    const kept = keepUndo(f, DOC, next, "set c1", { now: new Date("2026-12-07T10:00:00Z") });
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
    chmodSync(f, 0o600);
    server = await startServer({ file: f, port: 0, author: true });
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
    expect(read(join(undo, "0.md"))).toBe(DOC);
    // Review 1: the server's write keeps the file's permissions too.
    expect(statSync(f).mode & 0o777).toBe(0o600);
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
    // The edit took c1's approval away (a record with no status written reads as approved); undo does not bring it back: the text returns, the record is pending.
    expect(read(f)).toBe(DOC.replace("c1 section=a}", "c1 section=a status=pending}"));
    expect((await post({ op: "add-claim", args: { section: "a", text: "From the page." } })).status).toBe(200);
    expect(parseDoc(read(f), f).doc.records).toHaveLength(2);
    expect(run("undo", f).status).toBe(0);
    expect(read(f)).toBe(DOC.replace("c1 section=a}", "c1 section=a status=pending}"));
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
    // U3 toast (00081c0): the change in plain words and one Undo; the Menu row keeps "Undo last change".
    expect(box.querySelector(".au-why")!.textContent).toBe("Edit saved.");
    expect(btn(box, "Undo").getAttribute("aria-label")).toBe("Undo: Edit saved.");
    await p.press(btn(box, "Undo"));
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
    await p.press(btn(box, "Undo"));
    expect(box.querySelector(".au-err")!.textContent).toContain("the file changed since you loaded it");
    expect(btn(box, "Reload page")).toBeDefined();
  });
});

describe("redo: a bounded stack that any new write clears", () => {
  const edit = (f: string, before: string, text: string, what: string) => { const after = before.replace(/(:::claim\{id=c1 section=a\}\n)[^\n]*/, `$1${text}`); writeWithUndo(f, before, after, what); return after; };
  const undoNow = (f: string) => { const plan = planUndo(f, read(f)); if (!plan.ok) throw new Error(plan.errors.join(";")); applyUndo(f, plan, { redo: true }); return plan; };
  it("undo then redo puts the change back, and undo works on it again", () => {
    const { f } = fresh();
    const v1 = edit(f, DOC, "Holds expire after 10 minutes.", "set c1");
    expect(planRedo(f, read(f))).toMatchObject({ ok: false });
    undoNow(f);
    expect(read(f)).toBe(DOC);
    const plan = planRedo(f, read(f));
    expect(plan).toMatchObject({ ok: true, what: "set c1", left: 0 });
    if (!plan.ok) return;
    applyRedo(f, read(f), plan);
    expect(read(f)).toBe(v1);
    expect(planRedo(f, read(f))).toMatchObject({ ok: false });
    undoNow(f);
    expect(read(f)).toBe(DOC);
  });
  it("two undos are two redos, newest undone comes back first", () => {
    const { f } = fresh();
    const v1 = edit(f, DOC, "One.", "first");
    const v2 = edit(f, v1, "Two.", "second");
    undoNow(f); undoNow(f);
    expect(read(f)).toBe(DOC);
    for (const [want, what] of [[v1, "first"], [v2, "second"]] as const) {
      const plan = planRedo(f, read(f));
      expect(plan).toMatchObject({ ok: true, what });
      if (plan.ok) applyRedo(f, read(f), plan);
      expect(read(f)).toBe(want);
    }
  });
  it("any new write clears the redo stack, by this tool or the terminal's own writes", () => {
    const { f } = fresh();
    const v1 = edit(f, DOC, "One.", "first");
    undoNow(f);
    expect(planRedo(f, read(f)).ok).toBe(true);
    writeWithUndo(f, read(f), read(f).replace("Holds expire.", "Other."), "other");
    expect(planRedo(f, read(f))).toMatchObject({ ok: false });
    expect(v1).not.toBe(read(f));
  });
  it("a doc changed by hand after the undo is not overwritten by redo", () => {
    const { f } = fresh();
    edit(f, DOC, "One.", "first");
    undoNow(f);
    writeFileSync(f, `${read(f)}\nBy hand.\n`);
    const plan = planRedo(f, read(f));
    expect(plan.ok).toBe(false);
    expect(!plan.ok && plan.errors[0]).toContain("has changed since");
  });
  it("is bounded: only the last REDO_KEEP undone changes come back", () => {
    const { f } = fresh();
    let cur = DOC;
    for (let i = 1; i <= UNDO_KEEP; i++) cur = edit(f, cur, `V${i}.`, `e${i}`);
    for (let i = 0; i < UNDO_KEEP; i++) undoNow(f);
    let n = 0;
    for (;;) { const plan = planRedo(f, read(f)); if (!plan.ok) break; applyRedo(f, read(f), plan); n++; }
    expect(n).toBe(REDO_KEEP);
    expect(read(f)).toBe(cur);
  });
  it("a redo file that was changed on disk is not trusted", () => {
    const { f, undo } = fresh();
    edit(f, DOC, "One.", "first");
    undoNow(f);
    const p = join(undo, "redo.json");
    writeFileSync(p, readFileSync(p, "utf8").replace("One.", "Evil."));
    expect(planRedo(f, read(f)).ok).toBe(false);
  });
});

describe("round 2: undo and redo books are read safely and writes check the file they read", () => {
  const one = (f: string) => { const after = read(f).replace("Holds expire.", "One."); writeWithUndo(f, read(f), after, "first"); };
  it("a FIFO named redo.json does not hang planRedo, and a link is not followed", () => {
    const { f, undo } = fresh();
    one(f);
    const plan = planUndo(f, read(f));
    if (!plan.ok) throw new Error("no plan");
    applyUndo(f, plan, { redo: true });
    expect(planRedo(f, read(f)).ok).toBe(true);
    rmSync(join(undo, "redo.json"));
    spawnSync("mkfifo", [join(undo, "redo.json")]);
    const t = Date.now();
    expect(planRedo(f, read(f)).ok).toBe(false);
    expect(Date.now() - t).toBeLessThan(2000);
    rmSync(join(undo, "redo.json"));
    const real = join(undo, "elsewhere.json");
    writeFileSync(real, "{\"entries\":[]}");
    symlinkSync(real, join(undo, "redo.json"));
    expect(planRedo(f, read(f)).ok).toBe(false);
  });
  it("a FIFO named meta.json does not hang listUndo", () => {
    const { f, undo } = fresh();
    one(f);
    rmSync(join(undo, "meta.json"));
    spawnSync("mkfifo", [join(undo, "meta.json")]);
    const t = Date.now();
    expect(listUndo(f)).toEqual([]);
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it("redo.json is written with the doc's mode", () => {
    const { f, undo } = fresh();
    chmodSync(f, 0o600);
    one(f);
    const plan = planUndo(f, read(f));
    if (!plan.ok) throw new Error("no plan");
    applyUndo(f, plan, { redo: true });
    expect(statSync(join(undo, "redo.json")).mode & 0o777).toBe(0o600);
  });
  it("a write that follows a read refuses if the doc was written in between (size or mtime), for edit, undo and redo", () => {
    const { f } = fresh();
    one(f);
    const stamp = stampDoc(f)!;
    writeFileSync(f, `${read(f)}\nA CLI write landed.\n`);
    expect(() => writeWithUndo(f, "x", "y", "late", { expect: stamp })).toThrow(/changed while/);
    expect(read(f)).toContain("A CLI write landed.");
    const plan = planUndo(f, read(f), { force: true });
    if (!plan.ok) throw new Error("no plan");
    expect(() => applyUndo(f, plan, { expect: stamp })).toThrow(/changed while/);
    expect(read(f)).toContain("A CLI write landed.");
    const fresh2 = stampDoc(f)!;
    expect(() => writeDocFile(f, "ok\n", fresh2)).not.toThrow();
  });
});
