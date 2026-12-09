// Two logged gaps (lane gaps-approval, 2026-12-10).
// 1. A figure's approval binds to the image bytes: every approve path stamps a salted checksum (image-hash), reads
//    compare, changed bytes draw the figure as not reviewed and `check` warns. Agents never write, change or see it.
// 2. A doc: ref that cannot be shown is not evidence: claim-no-evidence and assumption-no-evidence still fire.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { parseDoc } from "../src/parse.js";
import { runOp, setAttr } from "../src/edit.js";
import { planApprove } from "../src/approve-many.js";
import { approvalLeak } from "../src/approval-leak.js";
import { IMAGE_HASH, lintFigures, loadFigures } from "../src/figure.js";
import { renderDoc } from "../src/render.js";
import { createMcpServer, hideCite } from "../src/mcp.js";
import { docPass } from "../src/pass.js";

/** A PNG the loader accepts: the signature and an IHDR saying 1 x 1. `tail` makes the bytes differ. */
const png = (tail: number): Buffer => {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(1, 16);
  b.writeUInt32BE(1, 20);
  b[39] = tail;
  return b;
};
const FM = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n";
/** A record with no status= reads as approved: the fixture says pending unless it names a status. */
const figDoc = (attrs: string) => `${FM}:::figure{id=f1 section=a src="assets/a.png" alt="The frame" ${attrs.includes("status=") ? attrs : `status=pending ${attrs}`}}\n:::\n`;
const STAMP = /^[0-9a-f]{8}-[0-9a-f]{16}$/;
const APPROVAL = { by: "Dana", on: "2026-12-09" };

let work: string;
let file: string;
beforeEach(() => {
  work = realpathSync(mkdtempSync(join(tmpdir(), "docto-gaps-")));
  mkdirSync(join(work, "assets"));
  writeFileSync(join(work, "assets", "a.png"), png(1));
  file = join(work, "doc.md");
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

const rec = (src: string, id = "f1") => parseDoc(src, file).doc.records.find((r) => r.id === id)!;
const approvedSrc = (): string => {
  const res = setAttr(figDoc(""), file, { id: "f1", key: "status", value: "approved", approval: APPROVAL });
  if (!res.ok) throw new Error(res.errors.join(" "));
  return res.source;
};

describe("figure approval binds to the image bytes: every approve path stamps", () => {
  it("set status=approved (the CLI's set and approve) writes image-hash", () => {
    const r = rec(approvedSrc());
    expect(r.status).toBe("approved");
    expect(r.extra[IMAGE_HASH]).toMatch(STAMP);
  });
  it("approve-many (docto approve, Sign off all, MCP approve_many) writes image-hash", () => {
    const p = planApprove(figDoc(""), file, { ids: ["f1"], approval: APPROVAL });
    expect(p.ok).toBe(true);
    expect(p.ok && rec(p.source).extra[IMAGE_HASH]).toMatch(STAMP);
    const all = planApprove(figDoc(""), file, { allPending: true, approval: APPROVAL });
    expect(all.ok && rec(all.source).extra[IMAGE_HASH]).toMatch(STAMP);
  });
  it("runOp set with an approval (the author page, MCP approve) writes image-hash", () => {
    const res = runOp(figDoc(""), file, "set", { id: "f1", key: "status", value: "approved" }, { approval: APPROVAL });
    expect(res.ok && rec(res.source).extra[IMAGE_HASH]).toMatch(STAMP);
  });
  it("a record that is not a figure gets no image-hash", () => {
    const src = `${FM}:::claim{id=c1 section=a status=pending}\nA claim.\n:::\n`;
    const res = setAttr(src, file, { id: "c1", key: "status", value: "approved", approval: APPROVAL });
    expect(res.ok && rec(res.source, "c1").extra[IMAGE_HASH]).toBeUndefined();
  });
});

describe("figure approval: reads compare the bytes", () => {
  it("same bytes: approved, no warning", () => {
    const src = approvedSrc();
    writeFileSync(file, src);
    const { doc } = parseDoc(src, file);
    expect(lintFigures(doc, file).filter((w) => w.rule === "figure-image-changed")).toEqual([]);
    const html = renderDoc(doc, undefined, { figures: loadFigures(doc, file) });
    expect(html).toMatch(/data-record-id="f1"[^>]*data-status="approved"/);
    expect(html).not.toContain("Image changed since approved");
  });
  it("overwritten bytes under the same name: drawn not reviewed, says so, and check warns", () => {
    const src = approvedSrc();
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const { doc } = parseDoc(src, file);
    const w = lintFigures(doc, file).filter((x) => x.rule === "figure-image-changed");
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/^f1: /);
    const html = renderDoc(doc, undefined, { figures: loadFigures(doc, file) });
    expect(html).toMatch(/data-record-id="f1"[^>]*data-status="pending"/);
    expect(html).toContain("Image changed since approved");
    expect(html).toContain("9 Dec");
    expect(html).not.toContain("Approved by Dana");
  });
  it("a legacy approved figure with no stamp keeps today's behaviour", () => {
    const src = figDoc("status=approved approved_by=Dana approved_on=2026-12-09");
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const { doc } = parseDoc(src, file);
    expect(lintFigures(doc, file).filter((x) => x.rule === "figure-image-changed")).toEqual([]);
    const html = renderDoc(doc, undefined, { figures: loadFigures(doc, file) });
    expect(html).toMatch(/data-record-id="f1"[^>]*data-status="approved"/);
  });
  it("a stamp that does not parse fails closed", () => {
    const src = figDoc("status=approved approved_by=Dana approved_on=2026-12-09 image-hash=nonsense");
    const { doc } = parseDoc(src, file);
    expect(lintFigures(doc, file).filter((x) => x.rule === "figure-image-changed")).toHaveLength(1);
  });
  it("approving again after a change stamps the new bytes (named, and --all-pending)", () => {
    const src = approvedSrc();
    writeFileSync(join(work, "assets", "a.png"), png(2));
    for (const o of [{ ids: ["f1"] }, { allPending: true }]) {
      const p = planApprove(src, file, { ...o, approval: { by: "Dana", on: "2026-12-10" } });
      expect(p.ok && p.approve.map((l) => l.id)).toEqual(["f1"]);
      if (!p.ok) continue;
      expect(rec(p.source).extra[IMAGE_HASH]).not.toBe(rec(src).extra[IMAGE_HASH]);
      const { doc } = parseDoc(p.source, file);
      expect(lintFigures(doc, file).filter((x) => x.rule === "figure-image-changed")).toEqual([]);
    }
  });
});

describe("figure approval: the stamp goes with the approval and only a person's approve writes it", () => {
  it("set refuses image-hash", () => {
    for (const src of [figDoc(""), approvedSrc()]) expect(setAttr(src, file, { id: "f1", key: IMAGE_HASH, value: "0011aabb-0011223344556677" }).ok).toBe(false);
  });
  it("a new src drops it with the approval; captured keeps both", () => {
    const src = approvedSrc();
    writeFileSync(join(work, "assets", "b.png"), png(3));
    const moved = setAttr(src, file, { id: "f1", key: "src", value: "assets/b.png" });
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(rec(moved.source).status).toBe("pending");
      expect(rec(moved.source).extra[IMAGE_HASH]).toBeUndefined();
    }
    const dated = setAttr(src, file, { id: "f1", key: "captured", value: "2026-12-10" });
    expect(dated.ok && rec(dated.source).status).toBe("approved");
    expect(dated.ok && rec(dated.source).extra[IMAGE_HASH]).toBe(rec(src).extra[IMAGE_HASH]);
  });
  it("set status=pending takes it off", () => {
    const res = setAttr(approvedSrc(), file, { id: "f1", key: "status", value: "pending" });
    expect(res.ok && rec(res.source).extra[IMAGE_HASH]).toBeUndefined();
  });
  it("the approval wall refuses adding, changing or removing it on a record nobody named", () => {
    const src = approvedSrc();
    const h = rec(src).extra[IMAGE_HASH] as string;
    const changed = src.replace(h, "0011aabb-0011223344556677");
    expect(approvalLeak(src, changed, file)).toBeTruthy();
    const removed = src.replace(` ${IMAGE_HASH}=${h}`, "").replace(` ${IMAGE_HASH}="${h}"`, "");
    expect(removed).not.toContain(h);
    expect(approvalLeak(src, removed, file)).toBeTruthy();
    const legacy = figDoc("status=approved approved_by=Dana approved_on=2026-12-09");
    expect(approvalLeak(legacy, legacy.replace("approved_on=2026-12-09", `approved_on=2026-12-09 ${IMAGE_HASH}=0011aabb-0011223344556677`), file)).toBeTruthy();
    expect(approvalLeak(src, src, file)).toBeUndefined();
  });
  it("diffs and text shown to an agent hide it", () => {
    const src = approvedSrc();
    const h = rec(src).extra[IMAGE_HASH] as string;
    expect(hideCite(src)).not.toContain(h);
    expect(hideCite(src)).toContain("approved_by=Dana");
  });

  let client: Client;
  async function connect() {
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-10", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  }
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    let json: any = null;
    try { json = JSON.parse(r.content[0]?.text ?? ""); } catch { /* sdk message */ }
    return { isError: r.isError === true, json, text: r.content[0]?.text ?? "" };
  };
  it("MCP: read_doc hides it, set_record and batch_edit cannot write it, an edit leaves it as it was", async () => {
    const src = approvedSrc();
    writeFileSync(file, src);
    const h = rec(src).extra[IMAGE_HASH] as string;
    await connect();
    const read = await call("read_doc", { path: "doc.md" });
    expect(read.text).not.toContain(h);
    const base = read.json.base as string;
    const a = await call("set_record", { path: "doc.md", id: "f1", key: IMAGE_HASH, value: "0011aabb-0011223344556677", base });
    expect(a.isError).toBe(true);
    const b = await call("batch_edit", { path: "doc.md", ops: [{ op: "set", args: { id: "f1", key: IMAGE_HASH, value: "0011aabb-0011223344556677" } }], base });
    expect(b.isError).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(src);
    const c = await call("set_record", { path: "doc.md", id: "f1", key: "captured", value: "2026-12-10", base });
    expect(c.isError).toBe(false);
    expect(c.text).not.toContain(h);
    expect(rec(readFileSync(file, "utf8")).extra[IMAGE_HASH]).toBe(h);
  });
  it("MCP approve stamps the bytes", async () => {
    writeFileSync(file, figDoc(""));
    await connect();
    const base = (await call("read_doc", { path: "doc.md" })).json.base as string;
    const a = await call("approve", { path: "doc.md", id: "f1", base });
    expect(a.isError).toBe(false);
    expect(rec(readFileSync(file, "utf8")).extra[IMAGE_HASH]).toMatch(STAMP);
  });
});

describe("a doc: ref that cannot be shown is not evidence", () => {
  const OTHER = `${FM}:::claim{id=d1 section=a}\nThe other doc's claim.\n:::\n`;
  const warn = (body: string) => {
    writeFileSync(join(work, "other.md"), OTHER);
    writeFileSync(file, `${FM}${body}`);
    return docPass(readFileSync(file, "utf8"), file).warnings.map((w) => w.rule);
  };
  it("claim-no-evidence fires when its only refs are missing doc refs", () => {
    expect(warn(`:::claim{id=c1 section=a refs="doc:gone.md#x"}\nA claim.\n:::\n`)).toContain("claim-no-evidence");
    expect(warn(`:::claim{id=c1 section=a refs="doc:other.md#nope doc:gone.md#x"}\nA claim.\n:::\n`)).toContain("claim-no-evidence");
  });
  it("a doc ref that can be shown, or any other ref, still counts", () => {
    expect(warn(`:::claim{id=c1 section=a refs="doc:other.md#d1"}\nA claim.\n:::\n`)).not.toContain("claim-no-evidence");
    expect(warn(`:::claim{id=c1 section=a refs="doc:gone.md#x github:o/r#1"}\nA claim.\n:::\n`)).not.toContain("claim-no-evidence");
  });
  it("assumption-no-evidence fires the same way", () => {
    expect(warn(`:::assumption{id=a1 section=a state=holds refs="doc:gone.md#x"}\nIt holds.\n:::\n`)).toContain("assumption-no-evidence");
    expect(warn(`:::assumption{id=a1 section=a state=holds refs="doc:other.md#d1"}\nIt holds.\n:::\n`)).not.toContain("assumption-no-evidence");
  });
});

// Fix round 1 (critic, 2026-12-10).
import { request as httpRequest, type Server } from "node:http";
import { unlinkSync } from "node:fs";
import { planRestoreApproved, sinceApproved, takeVersion } from "../src/versions.js";
import { startServer } from "../src/server.js";
import { exportCmd } from "../src/export-md.js";
import { factsOf } from "../src/library.js";

describe("fix 1: image-hash is part of the stamp to the saved versions too", () => {
  it("a stamped figure set back to pending is not 'changed since approved'", () => {
    const src = approvedSrc();
    writeFileSync(file, src);
    expect(takeVersion(file, src, "page").ok).toBe(true);
    const back = setAttr(src, file, { id: "f1", key: "status", value: "pending" });
    if (!back.ok) throw new Error(back.errors.join(" "));
    writeFileSync(file, back.source);
    expect(sinceApproved(file, back.source).items).toEqual([]);
  });
  it("Undo on a stamped figure changed since approved puts it back approved, and the page never shows the stamp", () => {
    const src = approvedSrc();
    const h = rec(src).extra[IMAGE_HASH] as string;
    writeFileSync(file, src);
    expect(takeVersion(file, src, "page").ok).toBe(true);
    const moved = setAttr(src, file, { id: "f1", key: "alt", value: "Another frame" });
    if (!moved.ok) throw new Error(moved.errors.join(" "));
    expect(rec(moved.source).status).toBe("pending");
    writeFileSync(file, moved.source);
    const item = sinceApproved(file, moved.source).items.find((i) => i.id === "f1");
    expect(item).toBeDefined();
    // The changed-attribute rows name only what a reader sees (alt), never the stamp (round 2 takes it out of the line diff too).
    expect(JSON.stringify(item!.attrs ?? [])).not.toContain(h);
    expect((item!.attrs ?? []).map((a) => a.name)).toEqual(["Alt text"]);
    const plan = planRestoreApproved(file, moved.source, item!.ver, "f1", item!.ah, { by: "Dana", on: "2026-12-10" });
    expect(plan.ok ? "" : plan.errors.join(" ")).toBe("");
    if (plan.ok) {
      expect(rec(plan.source).status).toBe("approved");
      expect(rec(plan.source).extra[IMAGE_HASH]).toMatch(STAMP);
    }
  });
});

function post(port: number, path: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; json: any }> {
  return new Promise((res, rej) => {
    const payload = JSON.stringify(body);
    const req = httpRequest({ host: "127.0.0.1", port, method: "POST", path, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)), ...headers } }, (r) => {
      const chunks: Buffer[] = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => res({ status: r.statusCode ?? 0, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", rej); req.write(payload); req.end();
  });
}
const getPage = (port: number) => new Promise<string>((res, rej) => { httpRequest({ host: "127.0.0.1", port, path: "/", headers: { host: `127.0.0.1:${port}` } }, (r) => { const c: Buffer[] = []; r.on("data", (x) => c.push(x)); r.on("end", () => res(Buffer.concat(c).toString("utf8"))); }).on("error", rej).end(); });
const metaOf = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)![1]!;

describe("fix 2: Approve stamps the bytes the page showed", () => {
  let server: Server | undefined;
  afterEach(() => { server?.close(); server = undefined; });
  const open = async () => {
    server = await startServer({ file, port: 0, author: true, log: () => {} });
    const port = (server.address() as { port: number }).port;
    const html = await getPage(port);
    return { port, base: metaOf(html, "docto-base"), au: { "x-docto-author": metaOf(html, "docto-author") } };
  };
  it("Approve is refused when the image changed after the page was drawn; a fresh page approves the new bytes", async () => {
    writeFileSync(file, figDoc(""));
    const p = await open();
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const r = await post(p.port, "/author/edit", { op: "set", args: { id: "f1", key: "status", value: "approved" }, base: p.base }, p.au);
    expect(r.status).toBe(409);
    expect(readFileSync(file, "utf8")).toBe(figDoc(""));
    const base2 = metaOf(await getPage(p.port), "docto-base");
    expect(base2).not.toBe(p.base);
    const ok = await post(p.port, "/author/edit", { op: "set", args: { id: "f1", key: "status", value: "approved" }, base: base2 }, p.au);
    expect(ok.status).toBe(200);
    const { doc } = parseDoc(readFileSync(file, "utf8"), file);
    expect(doc.records[0]?.status).toBe("approved");
    expect(lintFigures(doc, file).filter((w) => w.rule === "figure-image-changed")).toEqual([]);
  });
  it("Sign off all is refused when the image changed after the list was shown", async () => {
    writeFileSync(file, figDoc(""));
    const p = await open();
    const dry = await post(p.port, "/author/signoff", { ids: ["f1"], dry: true }, p.au);
    expect(dry.json.lines?.map((l: { id: string }) => l.id)).toEqual(["f1"]);
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const r = await post(p.port, "/author/signoff", { ids: ["f1"], base: dry.json.base }, p.au);
    expect(r.status).toBe(409);
    expect(readFileSync(file, "utf8")).toBe(figDoc(""));
  });
  it("a doc with no figure keeps the plain file hash as its base", async () => {
    const src = `${FM}:::claim{id=c1 section=a status=pending}\nA claim.\n:::\n`;
    writeFileSync(file, src);
    const p = await open();
    const { hashText } = await import("../src/watch.js");
    expect(p.base).toBe(hashText(src));
  });
});

describe("fix 3: a figure whose image is not on show cannot be approved", () => {
  it("a missing file: set, approve-many and runOp refuse, saying why", () => {
    unlinkSync(join(work, "assets", "a.png"));
    const a = setAttr(figDoc(""), file, { id: "f1", key: "status", value: "approved", approval: APPROVAL });
    expect(a.ok).toBe(false);
    expect(a.ok ? "" : a.errors.join(" ")).toMatch(/f1.*image/);
    expect(planApprove(figDoc(""), file, { ids: ["f1"], approval: APPROVAL }).ok).toBe(false);
    expect(runOp(figDoc(""), file, "set", { id: "f1", key: "status", value: "approved" }, { approval: APPROVAL }).ok).toBe(false);
  });
  it("a figure the 8 MB budget leaves off the page is refused; one on show is not", () => {
    const big = (tail: number) => { const b = Buffer.alloc(1_900_000); png(tail).copy(b, 0); return b; };
    const recs: string[] = [];
    for (let i = 1; i <= 5; i++) { writeFileSync(join(work, "assets", `b${i}.png`), big(i)); recs.push(`:::figure{id=g${i} section=a src="assets/b${i}.png" alt="Frame ${i}" status=pending}\n:::\n`); }
    const src = `${FM}${recs.join("\n")}`;
    expect([...loadFigures(parseDoc(src, file).doc, file).values()].map((l) => l.ok)).toEqual([true, true, true, true, false]);
    const cut = setAttr(src, file, { id: "g5", key: "status", value: "approved", approval: APPROVAL });
    expect(cut.ok).toBe(false);
    const shown = setAttr(src, file, { id: "g1", key: "status", value: "approved", approval: APPROVAL });
    expect(shown.ok && rec(shown.source, "g1").extra[IMAGE_HASH]).toMatch(STAMP);
  });
});

describe("fix 4: a changed figure is not reviewed anywhere it is counted", () => {
  const changedDoc = (front = "") => {
    const src = approvedSrc().replace("title: T\n", `title: T\n${front}`);
    writeFileSync(file, src);
    writeFileSync(join(work, "assets", "a.png"), png(2));
    return src;
  };
  it("export --md --mark-pending marks it and counts it", () => {
    changedDoc();
    let out = "", err = "";
    expect(exportCmd([file, "--md", "--mark-pending"], { out: (s) => { out += s; }, err: (s) => { err += s; } })).toBe(0);
    expect(out).toContain("(not reviewed)");
    expect(err).toContain("1 not reviewed");
  });
  it("the library counts it pending", () => {
    const src = changedDoc();
    const facts = factsOf({ abs: file, rel: "doc.md", size: src.length, mtimeMs: Date.now() }, src, docPass(src, file));
    expect(facts.pending).toBe(1);
  });
  it("check: a doc marked decided warns pending-in-finished-doc", () => {
    const src = changedDoc("status: decided\n");
    expect(docPass(src, file).warnings.map((w) => w.rule)).toContain("pending-in-finished-doc");
  });
});

// Fix round 2 (critic round 2, 2026-12-10).
import { figureReads, loadFigureSet } from "../src/figure.js";
import { previewApprove } from "../src/approve-many.js";

const claimRec = (id: string) => `:::claim{id=${id} section=a status=pending}\nClaim ${id}.\n:::\n`;
const figRec = (id: string, src: string) => `:::figure{id=${id} section=a src="${src}" alt="Frame ${id}" status=pending}\n:::\n`;

describe("round 2, 1: an unshown figure does not block a bulk approve", () => {
  const src = () => `${FM}${claimRec("c1")}\n${figRec("f9", "assets/gone.png")}\n${figRec("f1", "assets/a.png")}`;
  it("--all-pending skips it, lists it, and approves the rest", () => {
    const p = planApprove(src(), file, { allPending: true, approval: APPROVAL });
    expect(p.ok ? "" : p.errors.join(" ")).toBe("");
    if (!p.ok) return;
    expect(p.approve.map((l) => l.id)).toEqual(["c1", "f1"]);
    expect(p.unshown).toEqual(["f9"]);
    expect(rec(p.source, "f9").status).toBe("pending");
    expect(previewApprove(p, { file: "doc.md", by: "Dana", on: "2026-12-10", again: "x" }).join("\n")).toMatch(/f9/);
  });
  it("named by id it is still refused", () => {
    expect(planApprove(src(), file, { ids: ["f9"], approval: APPROVAL }).ok).toBe(false);
    expect(planApprove(src(), file, { ids: ["c1", "f9"], approval: APPROVAL }).ok).toBe(false);
  });
  let server: Server | undefined;
  afterEach(() => { server?.close(); server = undefined; });
  it("the server's Sign off all list and the Menu leave it out; the rest signs off", async () => {
    writeFileSync(file, src());
    server = await startServer({ file, port: 0, author: true, log: () => {} });
    const port = (server.address() as { port: number }).port;
    const html = await getPage(port);
    const au = { "x-docto-author": metaOf(html, "docto-author") };
    const ids = /id="mi-signoff"[^>]*data-ids="([^"]*)"/.exec(html)![1]!.split(" ");
    expect(ids).toEqual(["c1", "f1"]);
    const dry = await post(port, "/author/signoff", { ids: ["c1", "f9", "f1"], dry: true }, au);
    expect(dry.json.lines.map((l: { id: string }) => l.id)).toEqual(["c1", "f1"]);
    const bad = await post(port, "/author/signoff", { ids: ["c1", "f9"], base: dry.json.base }, au);
    expect(bad.status).toBe(409);
    const ok = await post(port, "/author/signoff", { ids: ["c1", "f1"], base: dry.json.base }, au);
    expect(ok.status).toBe(200);
    const after = readFileSync(file, "utf8");
    expect([rec(after, "c1").status, rec(after, "f1").status, rec(after, "f9").status]).toEqual(["approved", "approved", "pending"]);
  });
});

describe("round 2, 2-3: images are read once per request and the stamp is the bytes the digest hashed", () => {
  const many = (n: number) => {
    const recs: string[] = [];
    for (let i = 1; i <= n; i++) { writeFileSync(join(work, "assets", `m${i}.png`), png(10 + i)); recs.push(figRec(`m${i}`, `assets/m${i}.png`)); }
    return `${FM}${recs.join("\n")}`;
  };
  it("--all-pending over 8 figures reads each image at most once", () => {
    const src = many(8);
    const before = figureReads();
    const p = planApprove(src, file, { allPending: true, approval: APPROVAL });
    expect(p.ok && p.approve.length).toBe(8);
    expect(figureReads() - before).toBeLessThanOrEqual(8);
  });
  it("a figure past the 8 MB budget is not read", () => {
    const big = (tail: number) => { const b = Buffer.alloc(1_900_000); png(tail).copy(b, 0); return b; };
    const recs: string[] = [];
    for (let i = 1; i <= 5; i++) { writeFileSync(join(work, "assets", `b${i}.png`), big(i)); recs.push(figRec(`g${i}`, `assets/b${i}.png`)); }
    const before = figureReads();
    loadFigureSet(parseDoc(`${FM}${recs.join("\n")}`, file).doc, file);
    expect(figureReads() - before).toBe(4);
  });
  it("Sign off all over 8 figures reads each image at most once more than the page did", async () => {
    writeFileSync(file, many(8));
    const server = await startServer({ file, port: 0, author: true, log: () => {} });
    try {
      const port = (server.address() as { port: number }).port;
      const au = { "x-docto-author": metaOf(await getPage(port), "docto-author") };
      const ids = Array.from({ length: 8 }, (_, i) => `m${i + 1}`);
      const dry = await post(port, "/author/signoff", { ids, dry: true }, au);
      const before = figureReads();
      const ok = await post(port, "/author/signoff", { ids, base: dry.json.base }, au);
      expect(ok.status).toBe(200);
      expect(figureReads() - before).toBeLessThanOrEqual(8);
    } finally { server.close(); }
  });
  it("planApprove given the loads stamps those bytes, not what is on disk later", () => {
    const src = figDoc("");
    const set = loadFigureSet(parseDoc(src, file).doc, file);
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const p = planApprove(src, file, { ids: ["f1"], approval: APPROVAL, figures: set });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const changed = () => lintFigures(parseDoc(p.source, file).doc, file).filter((w) => w.rule === "figure-image-changed");
    expect(changed()).toHaveLength(1);
    writeFileSync(join(work, "assets", "a.png"), png(1));
    expect(changed()).toEqual([]);
  });
});

describe("round 2, 6-7: the stamp never shows, and the outline reports what a reader sees", () => {
  it("the line diff of a figure changed since approved hides image-hash", () => {
    const src = approvedSrc();
    const h = rec(src).extra[IMAGE_HASH] as string;
    writeFileSync(file, src);
    expect(takeVersion(file, src, "page").ok).toBe(true);
    const moved = setAttr(src, file, { id: "f1", key: "alt", value: "Another frame" });
    if (!moved.ok) throw new Error(moved.errors.join(" "));
    writeFileSync(file, moved.source);
    const item = sinceApproved(file, moved.source).items.find((i) => i.id === "f1");
    expect(item?.diff).toBeDefined();
    expect(item!.diff).not.toContain(h);
    expect(item!.diff).not.toContain(IMAGE_HASH);
  });
  it("the author page's approve diff hides image-hash", async () => {
    writeFileSync(file, figDoc(""));
    const server = await startServer({ file, port: 0, author: true, log: () => {} });
    try {
      const port = (server.address() as { port: number }).port;
      const html = await getPage(port);
      const r = await post(port, "/author/edit", { op: "set", args: { id: "f1", key: "status", value: "approved" }, base: metaOf(html, "docto-base") }, { "x-docto-author": metaOf(html, "docto-author") });
      expect(r.status).toBe(200);
      expect(r.json.diff).not.toContain(IMAGE_HASH);
    } finally { server.close(); }
  });
  it("MCP outline reports a changed figure as pending", async () => {
    writeFileSync(file, approvedSrc());
    writeFileSync(join(work, "assets", "a.png"), png(2));
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-10", allowApprove: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const c = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), c.connect(b)]);
    const r = (await c.callTool({ name: "outline", arguments: { path: "doc.md" } })) as { content: { text: string }[] };
    const out = JSON.parse(r.content[0]!.text);
    expect(out.sections[0].records[0].status).toBe("pending");
  });
});
