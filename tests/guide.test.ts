// Guided authoring, server side (research 12 slice 4): the steps, the skeletons, the batch route that applies a step
// as one edit under one base check, the opt-in AI draft route and the New doc route.
import { describe, it, expect, afterAll } from "vitest";
import { request, type Server } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { listUndo } from "../src/undo.js";
import { GUIDE_STEPS, completeness, guideData, guidedDoc, runBatch, templateDoc } from "../src/guide.js";

const NOW = new Date("2026-12-07T10:00:00Z");
const parse = (src: string) => {
  const r = parseDoc(src, "t.md");
  if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("; "));
  return r.doc;
};

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...headers };
    if (payload !== undefined) { h["content-type"] = "application/json"; h["content-length"] = String(Buffer.byteLength(payload)); }
    const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }); });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}
const port = (s: Server) => (s.address() as { port: number }).port;
const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1] as string;

const servers: Server[] = [];
afterAll(() => { for (const s of servers) s.close(); });
/** A guided skeleton in its own folder, served in author mode. */
async function served(opts: { author?: boolean; source?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "docto-guide-"));
  const file = join(dir, "d.md");
  const made = guidedDoc({ title: "Seats reset at checkout", now: NOW });
  if (!made.ok) throw new Error(made.errors.join("; "));
  writeFileSync(file, opts.source ?? made.source);
  const calls: string[] = [];
  const logs: string[] = [];
  const s = await startServer({ file, port: 0, log: (l) => void logs.push(l), author: opts.author ?? true });
  servers.push(s);
  const p = port(s);
  const html = (await call(p, "GET", "/")).text;
  const h = { "x-docto-author": meta(html, "docto-author") };
  return { dir, file, p, h, html, base: () => meta(html, "docto-base"), calls, logs, read: () => readFileSync(file, "utf8") };
}
const STEP = [
  { op: "add-impact", args: { section: "impact", id: "g-impact", who: "VAT checkouts paid with fewer seats", count: "60", of: "214", unit: "checkouts", source: "impact_q3.sql" } },
  { op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "Almost all are EU teams of 8 to 30 people.", raw: "1" } },
  { op: "add-evidence", args: { for: "g-impact-who", text: "Helpdesk tag seat-mismatch, 38 tickets.", src: "https://acme.slack.com/archives/C1/p2", raw: "1" } },
];

describe("the eight steps", () => {
  it("are Problem to Share, each with 3 to 5 questions, a hint of what good looks like, and one record id per question", () => {
    expect(GUIDE_STEPS.map((s) => s.name)).toEqual(["Problem", "Impact", "Audit", "Research", "Options", "Mock", "Decide", "Share"]);
    for (const s of GUIDE_STEPS) {
      expect(s.slots.length).toBeGreaterThanOrEqual(3);
      expect(s.slots.length).toBeLessThanOrEqual(5);
      expect(s.good.length).toBeGreaterThan(20);
      expect(s.intro.length).toBeGreaterThan(10);
    }
    const ids = GUIDE_STEPS.flatMap((s) => s.slots.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("the guided skeleton is a valid doc with one section per step and no records", () => {
    const made = guidedDoc({ title: "T", now: NOW });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const doc = parse(made.source);
    expect(doc.sections.map((s) => s.id)).toEqual(GUIDE_STEPS.map((s) => s.id));
    expect(doc.sections.map((s) => s.title)).toEqual(GUIDE_STEPS.map((s) => s.name));
    expect(doc.records).toEqual([]);
    expect((doc as unknown as { created: string }).created).toBe("2026-12-07");
  });
});

describe("new --template problem", () => {
  it("is a skeleton with a problem, an impact, options, a risk and a decision, all pending, under the interview's ids", () => {
    const made = templateDoc("problem", { title: "Seats", now: NOW });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const doc = parse(made.source);
    expect(doc.records.map((r) => r.type)).toEqual(["problem", "impact", "options", "risk", "decision"]);
    expect(doc.records.every((r) => r.status === "pending")).toBe(true);
    expect(doc.records.find((r) => r.type === "decision")!.decision!.state).toBe("proposed");
    const slots = new Set(GUIDE_STEPS.flatMap((s) => s.slots.map((q) => q.id)));
    expect(doc.records.every((r) => slots.has(r.id))).toBe(true);
    // A placeholder is not an error: check only warns.
    expect(lintDoc(doc).every((w) => typeof w.message === "string")).toBe(true);
  });
  it("refuses a template it does not have", () => {
    const made = templateDoc("nope", { title: "T" });
    expect(made.ok).toBe(false);
    if (!made.ok) expect(made.errors[0]).toContain('unknown template "nope"');
  });
});

describe("the completeness meter", () => {
  it("counts steps with at least one pending or approved record, and a draft does not count", () => {
    const made = guidedDoc({ title: "T", now: NOW });
    if (!made.ok) throw new Error("no doc");
    expect(completeness(parse(made.source))).toMatchObject({ done: 0, total: 8 });
    const one = runBatch(made.source, "t.md", STEP);
    if (!one.ok) throw new Error(one.errors.join("; "));
    expect(completeness(parse(one.source))).toMatchObject({ done: 1, total: 8 });
    const draft = runBatch(one.source, "t.md", [{ op: "add-claim", args: { section: "audit", id: "a1", text: "x" } }, { op: "set", args: { id: "a1", key: "status", value: "draft" } }]);
    if (!draft.ok) throw new Error(draft.errors.join("; "));
    expect(completeness(parse(draft.source)).done).toBe(1);
    const approved = runBatch(draft.source, "t.md", [{ op: "set", args: { id: "a1", key: "status", value: "approved" } }]);
    if (!approved.ok) throw new Error(approved.errors.join("; "));
    expect(completeness(parse(approved.source)).done).toBe(2);
  });
});

describe("template placeholders", () => {
  const tpl = () => { const m = templateDoc("problem", { title: "Seats", now: NOW }); if (!m.ok) throw new Error("x"); return m.source; };
  it("are marked template=1 in the file and do not count as a step done", () => {
    const src = tpl();
    expect(src.match(/ template=1/g)).toHaveLength(5);
    expect(completeness(parse(src))).toMatchObject({ done: 0, total: 8 });
    expect(guideData(parse(src)).recs.every((r) => r.template === true)).toBe(true);
    expect(guideData(parse(src)).meter).toEqual(completeness(parse(src)));
  });
  it("lose the mark on the first content edit, and only then count", () => {
    const text = runBatch(tpl(), "t.md", [{ op: "set", args: { id: "g-decide", key: "text", value: "Keep the seat count." } }]);
    if (!text.ok) throw new Error(text.errors.join("; "));
    expect(text.source).toMatch(/:::decision\{id=g-decide [^}]*\}/);
    expect(text.source.match(/ template=1/g)).toHaveLength(4);
    expect(parse(text.source).records.find((r) => r.id === "g-decide")!.extra.template).toBeUndefined();
    expect(completeness(parse(text.source)).done).toBe(1);
    // a field of an impact is content too
    const field = runBatch(tpl(), "t.md", [{ op: "set", args: { id: "g-impact", key: "count", value: "60" } }]);
    if (!field.ok) throw new Error(field.errors.join("; "));
    expect(completeness(parse(field.source)).steps.find((x) => x.id === "impact")!.records).toBe(1);
  });
  it("keep the mark when only status or placement changes: approving a placeholder does not write it", () => {
    const r = runBatch(tpl(), "t.md", [{ op: "set", args: { id: "g-decide", key: "status", value: "approved" } }, { op: "set", args: { id: "g-decide", key: "depth", value: "summary" } }], { includeTemplates: true });
    if (!r.ok) throw new Error(r.errors.join("; "));
    expect(r.source.match(/ template=1/g)).toHaveLength(5);
    expect(completeness(parse(r.source)).done).toBe(0);
  });
  it("cannot be marked by hand through set", () => {
    const made = guidedDoc({ title: "T", now: NOW });
    if (!made.ok) throw new Error("x");
    const r = runBatch(made.source, "t.md", [{ op: "add-claim", args: { section: "audit", id: "a1", text: "x" } }, { op: "set", args: { id: "a1", key: "template", value: "1" } }]);
    expect(r.ok).toBe(false);
  });
});

describe("POST /author/batch", () => {
  it("does not exist without --author", async () => {
    const s = await served({ author: false });
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP, dry: true, base: "x" })).status).toBe(404);
  });
  it("needs the token, and a base even for a preview", async () => {
    const s = await served();
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP, dry: true, base: s.base() })).status).toBe(403);
    const r = await call(s.p, "POST", "/author/batch", { ops: STEP, dry: true }, s.h);
    expect(r.status).toBe(400);
    expect(r.json().error).toContain("base");
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP }, s.h)).status).toBe(400);
  });
  it("previews a whole step as one diff and the section as the doc draws it, and writes nothing", async () => {
    const s = await served();
    const before = s.read();
    const r = await call(s.p, "POST", "/author/batch", { ops: STEP, dry: true, base: s.base(), preview: "impact" }, s.h);
    expect(r.status).toBe(200);
    const j = r.json();
    expect(j.written).toBe(false);
    expect(j.ids).toEqual(["g-impact", "g-impact-who", expect.stringMatching(/^evidence-impact-/)]);
    expect(j.diff).toContain("+:::impact{id=g-impact");
    expect(j.diff).toContain("+Almost all are EU teams of 8 to 30 people.");
    expect(j.diff).toContain("status=pending");
    // The same renderer: the record markup the reader page has, for this section only.
    expect(j.html).toContain('data-record-id="g-impact-who"');
    expect(j.html).toContain('data-section="impact"');
    expect(j.html).not.toContain('data-section="problem"');
    expect(s.read()).toBe(before);
    expect(listUndo(s.file)).toEqual([]);
  });
  it("applies the step in one write under one base check, as one undo entry", async () => {
    const s = await served();
    const before = s.read();
    const r = await call(s.p, "POST", "/author/batch", { ops: STEP, base: s.base(), step: "impact" }, s.h);
    expect(r.status).toBe(200);
    const doc = parse(s.read());
    expect(doc.records.map((x) => [x.id, x.type, x.status])).toEqual([["g-impact", "impact", "pending"], ["g-impact-who", "claim", "pending"], [expect.stringMatching(/^evidence-/), "evidence", "pending"]]);
    const undo = listUndo(s.file);
    expect(undo).toHaveLength(1);
    expect(undo[0]!.what).toContain("guided step Impact");
    // The one entry puts the whole step back.
    const u = await call(s.p, "POST", "/author/edit", { op: "undo", args: {}, base: r.json().base }, s.h);
    expect(u.status).toBe(200);
    expect(s.read()).toBe(before);
  });
  it("answers 409 on a stale file, for a preview and for a write, and writes nothing", async () => {
    const s = await served();
    appendFileSync(s.file, "\n");
    const now = s.read();
    for (const dry of [true, false]) {
      const r = await call(s.p, "POST", "/author/batch", { ops: STEP, dry, base: s.base() }, s.h);
      expect(r.status).toBe(409);
      expect(r.json().errors[0]).toContain("the file changed since you loaded it");
    }
    expect(s.read()).toBe(now);
  });
  it("stops at the first edit that fails, names it, and writes none of them", async () => {
    const s = await served();
    const before = s.read();
    const bad = [STEP[0], { op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "ok\n:::\n\n:::decision{id=x section=impact}\nsmuggled\n:::", raw: "1" } }];
    const r = await call(s.p, "POST", "/author/batch", { ops: bad, base: s.base() }, s.h);
    expect(r.status).toBe(422);
    expect(r.json().errors[0]).toContain("Edit 2 of 2 (add-claim g-impact-who)");
    expect(r.json().errors.join(" ")).toContain("::");
    expect(s.read()).toBe(before);
    // The central URL policy speaks here too.
    const js = await call(s.p, "POST", "/author/batch", { ops: [STEP[1], { op: "add-evidence", args: { for: "g-impact-who", text: "x", src: "javascript:alert(1)" } }], base: s.base() }, s.h);
    expect(js.status).toBe(422);
    expect(js.json().errors.join(" ")).toContain("javascript: address is not allowed");
    expect(s.read()).toBe(before);
  });
  it("a second answer to the same question is refused as an add: the step edits its record by id", async () => {
    const s = await served();
    const first = await call(s.p, "POST", "/author/batch", { ops: [STEP[1]], base: s.base() }, s.h);
    const again = await call(s.p, "POST", "/author/batch", { ops: [STEP[1]], base: first.json().base }, s.h);
    expect(again.status).toBe(422);
    expect(again.json().errors.join(" ")).toContain('id "g-impact-who" is already used');
    const edit = await call(s.p, "POST", "/author/batch", { ops: [{ op: "set", args: { id: "g-impact-who", key: "text", value: "Mostly EU teams.", raw: "1" } }], base: first.json().base }, s.h);
    expect(edit.status).toBe(200);
    expect(parse(s.read()).records.filter((x) => x.id === "g-impact-who").map((x) => x.body)).toEqual(["Mostly EU teams."]);
  });
  it("refuses a body that is not a short list of ops, an unknown op, and a write that changes nothing", async () => {
    const s = await served();
    const post = (body: unknown) => call(s.p, "POST", "/author/batch", body, s.h);
    expect((await post({ ops: "x", base: s.base() })).status).toBe(400);
    expect((await post({ ops: Array.from({ length: 17 }, () => STEP[1]), base: s.base() })).status).toBe(400);
    expect((await post({ ops: [{ op: "undo", args: {} }], base: s.base() })).status).toBe(422);
    expect((await post({ ops: [], base: s.base() })).status).toBe(422);
    // An empty preview is how the page asks for the section as it stands.
    const empty = await post({ ops: [], dry: true, base: s.base(), preview: "impact" });
    expect(empty.status).toBe(200);
    expect(empty.json().diff).toBe("");
  });
});

describe("POST /author/batch takes a step's edits only", () => {
  it("refuses delete, set-doc and an id over 80 characters, and says a body over 16 KB in plain words", async () => {
    const one = runBatch((guidedDoc({ title: "Seats", now: NOW }) as { source: string }).source, "d.md", STEP);
    if (!one.ok) throw new Error("x");
    const s = await served({ source: one.source });
    const post = (ops: unknown[]) => call(s.p, "POST", "/author/batch", { ops, dry: true, base: s.base() }, s.h);
    const del = await post([{ op: "delete", args: { id: "g-impact-who" } }]);
    expect(del.status).toBe(400);
    expect(del.json().error).toContain("a batch does not take delete");
    const doc = await post([{ op: "set-doc", args: { key: "title", value: "Other" } }]);
    expect(doc.status).toBe(400);
    expect(doc.json().error).toContain("a batch does not take set-doc");
    const long = await post([{ op: "add-claim", args: { section: "impact", id: "a" + "b".repeat(80), text: "x" } }]);
    expect(long.status).toBe(400);
    expect(long.json().error).toContain("over 80 characters");
    const big = await post([{ op: "add-claim", args: { section: "impact", id: "big", text: "x".repeat(17 * 1024) } }]);
    expect(big.status).toBe(413);
    expect(big.json().error).toBe("that is too much to send at once (over 16 KB): shorten the text, or apply it in smaller parts");
    expect(s.read()).toBe(one.source);
  });
});

describe("POST /author/new", () => {
  it("writes a guided skeleton next to the doc and serves it from then on", async () => {
    const s = await served();
    const r = await call(s.p, "POST", "/author/new", { title: "Holds expire early", name: "holds.md", base: s.base() }, s.h);
    expect(r.status).toBe(201);
    expect(r.json()).toMatchObject({ ok: true, name: "holds.md", url: "/?guide=1" });
    // The terminal says which file is served now.
    expect(s.logs.filter((l) => l.startsWith(`Now serving ${join(s.dir, "holds.md")}`))).toHaveLength(1);
    const made = parse(readFileSync(join(s.dir, "holds.md"), "utf8"));
    expect(made.title).toBe("Holds expire early");
    expect(made.sections.map((x) => x.id)).toEqual(GUIDE_STEPS.map((x) => x.id));
    const page = (await call(s.p, "GET", "/")).text;
    expect(page).toContain("<title>Holds expire early");
    // An edit from the page of the doc served before is planned against another file: it is stale.
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP, base: s.base() }, s.h)).status).toBe(409);
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP, base: meta(page, "docto-base") }, s.h)).status).toBe(200);
    expect(parse(readFileSync(join(s.dir, "holds.md"), "utf8")).records).toHaveLength(3);
    expect(parse(s.read()).records).toHaveLength(0);
  });
  it("after the switch, a page still open on the old doc cannot read or write comments: every reviews call names its doc", async () => {
    const one = runBatch((guidedDoc({ title: "Seats", now: NOW }) as { source: string }).source, "d.md", STEP);
    if (!one.ok) throw new Error("x");
    const s = await served({ source: one.source });
    const comment = { kind: "comment", lens: "po", reader: "Mara", text: "Is this right?", anchor: { recordId: "g-impact-who" } };
    const old = { "x-docto-doc": "d.md" };
    const first = await call(s.p, "POST", "/reviews", comment, old);
    expect(first.text).toContain('"doc":"d.md"');
    expect(first.status).toBe(201);
    expect((await call(s.p, "POST", "/author/new", { title: "Holds expire early", name: "holds.md", base: s.base() }, s.h)).status).toBe(201);
    const before = readdirSync(join(s.dir, "reviews"));
    for (const [method, path, body] of [["GET", "/reviews", undefined], ["POST", "/reviews", comment], ["PATCH", `/reviews/${first.json().id}`, { status: "resolved" }]] as const) {
      const r = await call(s.p, method, path, body, old);
      expect([method, path, r.status]).toEqual([method, path, 409]);
      expect(r.json().error).toContain("this page shows d.md, the server now serves holds.md");
    }
    expect(readdirSync(join(s.dir, "reviews"))).toEqual(before);
    // The new doc's own page is served as before, and its comment is filed under the new doc.
    const page = (await call(s.p, "GET", "/")).text;
    expect((await call(s.p, "POST", "/author/batch", { ops: STEP, base: meta(page, "docto-base") }, s.h)).status).toBe(200);
    const mine = await call(s.p, "POST", "/reviews", comment, { "x-docto-doc": "holds.md" });
    expect(mine.status).toBe(201);
    expect(mine.json().doc).toBe("holds.md");
    expect((await call(s.p, "GET", "/reviews", undefined, { "x-docto-doc": "holds.md" })).json().reviews).toHaveLength(1);
  });
  it("refuses names Windows reserves, a title over 200 characters, and more than 10 new docs a minute", async () => {
    const s = await served();
    const post = (body: unknown) => call(s.p, "POST", "/author/new", body, s.h);
    for (const name of ["CON.md", "nul.md", "com1.md", "LPT9.md", "aux.notes.md"]) {
      const r = await post({ title: "T", name, base: s.base() });
      expect([name, r.status]).toEqual([name, 400]);
      expect(r.json().error).toContain("reserved name on Windows");
    }
    const long = await post({ title: "x".repeat(201), name: "long.md", base: s.base() });
    expect(long.status).toBe(400);
    expect(long.json().error).toBe("the title is 201 characters, the limit is 200: shorten it");
    expect(existsSync(join(s.dir, "long.md"))).toBe(false);
    // Ten creates go through (each switches the served doc, so each needs the new page's base); the eleventh waits.
    let base = s.base();
    for (let i = 0; i < 10; i++) {
      const r = await post({ title: `Doc ${i}`, name: `n${i}.md`, base });
      expect([i, r.status]).toEqual([i, 201]);
      base = meta((await call(s.p, "GET", "/")).text, "docto-base");
    }
    const over = await post({ title: "One more", name: "n10.md", base });
    expect(over.status).toBe(429);
    expect(over.json().errors[0]).toContain("10 new docs in a minute");
    expect(existsSync(join(s.dir, "n10.md"))).toBe(false);
  });
  it("never overwrites, never leaves the doc's folder, and needs the token and a base", async () => {
    const s = await served();
    const post = (body: unknown, h = s.h) => call(s.p, "POST", "/author/new", body, h);
    expect((await post({ title: "T", name: "d.md", base: s.base() })).status).toBe(409);
    for (const name of ["../x.md", "a/b.md", "/tmp/x.md", "x.txt", ".hidden.md", "x.md\n"]) {
      const r = await post({ title: "T", name, base: s.base() });
      expect([name, r.status]).toEqual([name, 400]);
    }
    expect((await post({ title: "", name: "ok.md", base: s.base() })).status).toBe(422);
    expect((await post({ title: "T", name: "ok.md" })).status).toBe(400);
    expect((await post({ title: "T", name: "ok.md", base: "0".repeat(40) })).status).toBe(409);
    expect((await post({ title: "T", name: "ok.md", base: s.base() }, {})).status).toBe(403);
    expect(existsSync(join(s.dir, "ok.md"))).toBe(false);
    const off = await served({ author: false });
    expect((await call(off.p, "POST", "/author/new", { title: "T", name: "ok.md", base: "x" })).status).toBe(404);
  });
});
