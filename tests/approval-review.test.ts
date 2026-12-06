// What takes an approval back and what does not, what the author is told, and the ways to say "the approval stands":
// the CLI flag, the op argument over HTTP, the checkbox in the edit panel, and the model's instruction.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { request, type Server } from "node:http";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { previewChange, runOp, setAttr, setText, type EditResult } from "../src/edit.js";
import { decisionModel } from "../src/decisions.js";
import { claimConfidence, contradictions } from "../src/reader.js";
import { lintDoc } from "../src/lint.js";
import { startServer } from "../src/server.js";
import { askPage } from "./ask-page.js";
import type { El } from "./fake-dom.js";

const HEAD = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n`;
const SRC = HEAD +
  `:::claim{id=c1 section=s status=approved}\nThe bank can take ten minutes.\n:::\n\n` +
  `:::evidence{id=e1 section=s for=c1 src=guide status=approved}\nUp to ten minutes.\n:::\n\n` +
  `:::claim{id=c2 section=s status=approved}\nThe bank is instant.\n:::\n\n` +
  `:::claim{id=c3 section=s}\nNo status written, so approved.\n:::\n\n` +
  `:::conflict{id=x1 section=s between=c1,c2 status=approved}\nThey disagree.\n:::\n\n` +
  `:::conflict{id=x2 section=s between=c2,c3 status=pending}\nNever approved.\n:::\n\n` +
  `:::decision{id=d1 section=s date=2026-12-01 source=verbal state=superseded status=approved}\nOld.\n:::\n\n` +
  `:::decision{id=d2 section=s date=2026-12-02 source=verbal supersedes=d1 status=approved}\nNew.\n:::\n`;
const must = (r: EditResult) => { if (!r.ok) throw new Error(r.errors.join("|")); return r; };
const doc = (src: string) => { const r = parseDoc(src, "t.md"); if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("|")); return r.doc; };
const rec = (src: string, id: string) => doc(src).records.find((r) => r.id === id)!;
const ring = (src: string, id: string) => claimConfidence(doc(src), rec(src, id), "po");

describe("a conflict's own status is not its content", () => {
  it("resolved= and note= leave an approved conflict approved, with no note", () => {
    for (const [key, value] of [["resolved", "resolved"], ["note", "Settled on the call"]] as const) {
      const r = must(setAttr(SRC, "t.md", { id: "x1", key, value }));
      expect(rec(r.source, "x1").status, key).toBe("approved");
      expect(r.notes, key).toBeUndefined();
    }
  });
  it("rewording an approved open conflict makes it pending, and it keeps counting until re-approved", () => {
    expect(ring(SRC, "c1").disputed).toBe(1);
    const r = must(setText(SRC, "t.md", { id: "x1", text: "They disagree about the bank." }));
    expect(rec(r.source, "x1").status).toBe("pending");
    expect(r.notes).toEqual([
      "x1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval",
      "x1: still counts as an open contradiction until it is approved again or resolved",
    ]);
    expect(ring(r.source, "c1").disputed).toBe(1);
    expect(ring(r.source, "c1").level).toBe(ring(SRC, "c1").level);
    expect(contradictions(doc(r.source)).map((c) => c.id)).toEqual(["x1"]);
    expect(lintDoc(doc(r.source)).filter((w) => /x1/.test(w.message) && /was/.test(w.message))).toEqual([]);
  });
  it("a conflict nobody ever approved does not count, before or after an edit", () => {
    expect(ring(SRC, "c3").disputed).toBe(0);
    const r = must(setText(SRC, "t.md", { id: "x2", text: "Reworded." }));
    expect(r.notes).toBeUndefined();
    expect(ring(r.source, "c3").disputed).toBe(0);
    expect(contradictions(doc(r.source)).map((c) => c.id)).toEqual(["x1"]);
  });
  it("approving it again, or any explicit status, clears the mark; resolving it stops the count", () => {
    const edited = must(setText(SRC, "t.md", { id: "x1", text: "Reworded." })).source;
    expect(rec(edited, "x1").extra.was).toBe("approved");
    const approved = must(setAttr(edited, "t.md", { id: "x1", key: "status", value: "approved" })).source;
    expect([rec(approved, "x1").status, rec(approved, "x1").extra.was]).toEqual(["approved", undefined]);
    const draft = must(setAttr(edited, "t.md", { id: "x1", key: "status", value: "draft" })).source;
    expect(rec(draft, "x1").extra.was).toBeUndefined();
    expect(ring(draft, "c1").disputed).toBe(0);
    const resolved = must(setAttr(edited, "t.md", { id: "x1", key: "resolved", value: "resolved" })).source;
    expect(ring(resolved, "c1").disputed).toBe(0);
  });
  it("was= cannot be set by hand", () => {
    expect(setAttr(SRC, "t.md", { id: "x2", key: "was", value: "approved" }).ok).toBe(false);
    expect(runOp(SRC, "t.md", "set", { id: "x2", key: "was", value: "approved" }).ok).toBe(false);
  });
});

describe("what the author is told", () => {
  it("a record with no status written: the note says so, and the diff shows the status being written", () => {
    const r = must(setText(SRC, "t.md", { id: "c3", text: "Changed." }));
    expect(r.notes).toEqual(["c3: was approved (no status written), now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval"]);
    const diff = previewChange(SRC, r.source).split("\n");
    expect(diff).toContain("-:::claim{id=c3 section=s}");
    expect(diff).toContain("+:::claim{id=c3 section=s status=pending}");
  });
  it("editing an approved superseder says the older decision is no longer struck, and it is not", () => {
    expect(decisionModel(doc(SRC)).items.find((t) => t.r.id === "d1")!.state).toBe("superseded");
    const r = must(setText(SRC, "t.md", { id: "d2", text: "Newer wording." }));
    expect(r.notes).toEqual([
      "d2: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval",
      "d2: d1 is no longer struck through, because d2, which supersedes it, is pending again",
    ]);
    expect(decisionModel(doc(r.source)).items.find((t) => t.r.id === "d1")!.state).toBe("made");
    expect(rec(r.source, "d1").decision!.state).toBe("made");
  });
  it("the CLI prints both notes in the dry run, and neither when the same command approves the new text", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-notes-")), "doc.md");
    writeFileSync(f, SRC);
    const run = (...a: string[]) => spawnSync("node", [join(process.cwd(), "dist", "cli.js"), ...a], { encoding: "utf8", timeout: 15000 }).stdout.split("\n");
    const dry = run("set", f, "d2", "text=Newer wording.", "--dry-run");
    expect(dry.filter((l) => l.startsWith("d2: "))).toHaveLength(2);
    expect(dry).toContain("d2: d1 is no longer struck through, because d2, which supersedes it, is pending again");
    expect(run("set", f, "d2", "text=Newer wording.", "status=approved", "--dry-run").filter((l) => l.startsWith("d2: "))).toEqual([]);
  });
  it("metadata on a decision or a claim is not its statement: date, ticket-status, refs and caption keep the approval", () => {
    const withTicket = must(setAttr(SRC, "t.md", { id: "d2", key: "refs", value: "ticket:linear:ENG-1@https://linear.app/x/issue/ENG-1" }));
    expect(rec(withTicket.source, "d2").status).toBe("approved");
    for (const [id, key, value] of [["d2", "date", "2026-12-03"], ["d2", "ticket-status", "done"], ["d2", "caption", "Label"], ["c1", "refs", "github:a/b#1"], ["c1", "caption", "Label"]] as const) {
      const r = must(setAttr(withTicket.source, "t.md", { id, key, value }));
      expect(rec(r.source, id).status, `${id} ${key}`).toBe("approved");
      expect(r.notes, `${id} ${key}`).toBeUndefined();
    }
  });
  it("what a decision states still does: who decided, its state, its source, what it supersedes", () => {
    for (const [key, value] of [["decided_by", "Jo"], ["state", "rejected"], ["source", "meeting"], ["supersedes", ""]] as const) {
      const r = setAttr(SRC, "t.md", { id: "d2", key, value });
      if (!r.ok) continue;
      expect(rec(r.source, "d2").status, key).toBe("pending");
    }
    expect(rec(must(setAttr(SRC, "t.md", { id: "d2", key: "decided_by", value: "Jo" })).source, "d2").status).toBe("pending");
  });
});

function call(port: number, path: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; json: any }> {
  return new Promise((res, rej) => {
    const payload = JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, method: "POST", path, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)), ...headers } }, (r) => {
      const chunks: Buffer[] = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => res({ status: r.statusCode ?? 0, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", rej); req.write(payload); req.end();
  });
}
const get = (port: number) => new Promise<string>((res, rej) => { request({ host: "127.0.0.1", port, path: "/", headers: { host: `127.0.0.1:${port}` } }, (r) => { const c: Buffer[] = []; r.on("data", (x) => c.push(x)); r.on("end", () => res(Buffer.concat(c).toString("utf8"))); }).on("error", rej).end(); });
const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)![1]!;

describe("keep-status and the notes over HTTP", () => {
  let server: Server; let file: string; let port: number;
  const saved = { bin: process.env.DOCTO_CLAUDE_BIN, reply: process.env.FAKE_REPLY };
  beforeAll(async () => {
    file = join(mkdtempSync(join(tmpdir(), "docto-keep-")), "doc.md");
    writeFileSync(file, SRC);
    process.env.DOCTO_CLAUDE_BIN = resolve("tests/fixtures/fake-claude.sh");
    server = await startServer({ file, port: 0, answerer: null, author: true, instruct: true });
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => { server.close(); process.env.DOCTO_CLAUDE_BIN = saved.bin; process.env.FAKE_REPLY = saved.reply; if (saved.bin === undefined) delete process.env.DOCTO_CLAUDE_BIN; if (saved.reply === undefined) delete process.env.FAKE_REPLY; });
  const post = async (path: string, body: Record<string, unknown>) => { const html = await get(port); return call(port, path, { ...body, base: meta(html, "docto-base") }, { "x-docto-author": meta(html, "docto-author") }); };

  it("POST /author/edit: the dry run shows the note; with keep-status it does not, and the write keeps the approval", async () => {
    const plain = await post("/author/edit", { op: "set", args: { id: "c1", key: "text", value: "The bank can take an hour." }, dry: true });
    expect(plain.status).toBe(200);
    expect(plain.json.diff.split("\n")).toContain("c1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval");
    const kept = await post("/author/edit", { op: "set", args: { id: "c1", key: "text", value: "The bank can take an hour.", "keep-status": "1" }, dry: true });
    expect(kept.json.diff).not.toContain("status=pending");
    expect(readFileSync(file, "utf8")).toBe(SRC);
    expect((await post("/author/edit", { op: "set", args: { id: "c1", key: "text", value: "The bank can take an hour.", "keep-status": "1" } })).status).toBe(200);
    expect(rec(readFileSync(file, "utf8"), "c1")).toMatchObject({ status: "approved", body: "The bank can take an hour." });
  });
  it("POST /author/instruct: the preview carries the notes of every step, in the diff and as a list", async () => {
    process.env.FAKE_REPLY = JSON.stringify([{ op: "set", args: { id: "c2", key: "text", value: "The bank is slow." } }, { op: "set", args: { id: "d2", key: "text", value: "Newer." } }]);
    const r = await post("/author/instruct", { text: "reword c2 and d2" });
    expect(r.status).toBe(200);
    expect(r.json.notes.map((n: string) => n.split(":")[0])).toEqual(["c2", "d2", "d2"]);
    for (const n of r.json.notes) expect(r.json.diff.split("\n")).toContain(n);
  });
  it("POST /author/instruct: a set the model marks keep-status keeps the approval and carries no note", async () => {
    process.env.FAKE_REPLY = JSON.stringify({ op: "set", args: { id: "c2", key: "text", value: "The bank is instant!", "keep-status": "1" } });
    const r = await post("/author/instruct", { text: "fix the typo in c2, the approval stands" });
    expect(r.json.notes).toEqual([]);
    expect(r.json.diff).not.toContain("status=pending");
  });
});

describe("the edit panel's 'Keep approved' box", () => {
  // The page's own author script, with the server's edit route answered by the real runOp.
  const page = async () => {
    const sent: { op: string; args: Record<string, string>; dry: boolean }[] = [];
    const p = await askPage({
      src: SRC, docId: "t.md", edit: true,
      handler: (url, method, body) => {
        if (method === "GET") return { status: 200, json: { reviews: [], answerer: false } };
        if (!url.startsWith("/author/edit")) return { status: 201, json: {} };
        sent.push(body);
        const r = runOp(SRC, "t.md", body.op, body.args);
        return r.ok ? { status: 200, json: { ok: true, diff: previewChange(SRC, r.source) + (r.notes?.length ? `\n${r.notes.join("\n")}` : ""), base: "b" } } : { status: 422, json: { ok: false, errors: r.errors } };
      },
    });
    const open = async (id: string) => { await p.rec(id).querySelector(".au-btn")!.fire("click"); return p.rec(id).querySelector(".au-panel")!; };
    return { p, sent, open };
  };
  const box = (panel: El) => panel.querySelectorAll("input").find((i) => i.getAttribute("data-au") === "keep");
  const btn = (root: El, text: string) => root.querySelectorAll("button").find((b) => b.textContent === text) as El;
  const textBox = (panel: El) => panel.querySelectorAll("textarea").find((t) => t.getAttribute("data-au") === "text") as El;

  it("an approved record has the box, labelled; a pending one does not", async () => {
    const { open } = await page();
    const approved = await open("c1");
    expect(box(approved)).toBeDefined();
    expect(box(approved)!.parent!.textContent).toBe("Keep approved");
    expect(box(await open("x2"))).toBeUndefined();
  });
  it("unticked, a text change is sent as it is and the preview says the approval goes", async () => {
    const { p, sent, open } = await page();
    const panel = await open("c1");
    await p.type(textBox(panel), "The bank can take an hour.");
    await p.press(btn(panel, "Preview text change"));
    expect(sent[0]!.args["keep-status"]).toBeUndefined();
    expect(panel.querySelector(".au-diff")!.textContent).toContain("c1: was approved, now status=pending");
  });
  it("ticked, the op carries keep-status and the preview shows no status change; a status change never carries it", async () => {
    const { p, sent, open } = await page();
    const panel = await open("c1");
    box(panel)!.checked = true;
    await p.type(textBox(panel), "The bank can take an hour.");
    await p.press(btn(panel, "Preview text change"));
    expect(sent[0]).toMatchObject({ op: "set", dry: true, args: { id: "c1", key: "text", "keep-status": "1" } });
    expect(panel.querySelector(".au-diff")!.textContent).not.toContain("status=pending");
    const status = panel.querySelectorAll("select").find((s) => s.parent!.textContent.startsWith("Status"))!;
    status.value = "draft";
    await status.fire("change");
    expect(sent[1]!.args).toEqual({ id: "c1", key: "status", value: "draft" });
  });
});
