// Reviews belong to a doc. Two docs in one folder share reviews/, and neither may see the other's comments:
// not in the viewer, not from GET /reviews, not in check, not in lint, not in the delete guard.
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { request, type Server } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../src/server.js";
import { docIdOf, loadReviews, type Review } from "../src/reviews.js";
import { orphanedAnchors, readInbox, reviewItemsFor } from "../src/lint.js";
import { parseDoc } from "../src/parse.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

export const DOC = (title: string) => `---
title: ${title}
sections:
  - id: s
    title: Section
---

:::claim{id=c-window section=s depth=summary status=approved refs="github:a/b#1"}
A seat hold lasts ten minutes.
:::

:::chart{id=ch section=s depth=summary kind=bar x=week y=n unit=orders caption="Orders a week" status=approved}
\`\`\`csv
week,n
20 Oct,11
27 Oct,31
\`\`\`
:::
`;

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });

export async function serve(file: string, author = false): Promise<{ port: number; call: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }> }> {
  const server = await startServer({ file, port: 0, answerer: null, author });
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  const call = (method: string, path: string, body?: unknown) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = body === undefined ? "" : JSON.stringify(body);
    const rq = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const t = Buffer.concat(chunks).toString("utf8"); let json: any = null; try { json = JSON.parse(t); } catch { json = t; } resolve({ status: res.statusCode ?? 0, json }); });
    });
    rq.on("error", reject); rq.end(payload);
  });
  return { port, call };
}

export const comment = (recordId: string, text: string, extra: Record<string, unknown> = {}) => ({ kind: "comment", lens: "po", reader: "Mara", text, anchor: { recordId, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", ...extra } });
export const raw = (id: string, over: Record<string, unknown> = {}) => ({ id, doc: "one.md", created: "2026-12-06T10:00:00.000Z", reader: "Mara", lens: "po", kind: "comment", text: "Why ten?", status: "pending", anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" }, ...over });

export function folder(docs: string[] = ["one.md", "two.md"]): string {
  const dir = mkdtempSync(join(tmpdir(), "docto-rev-"));
  for (const d of docs) writeFileSync(join(dir, d), DOC(d));
  return dir;
}
export function put(dir: string, name: string, content: unknown): void {
  mkdirSync(join(dir, "reviews"), { recursive: true });
  writeFileSync(join(dir, "reviews", name), typeof content === "string" ? content : JSON.stringify(content, null, 2));
}
const check = (file: string, ...args: string[]) => { const r = spawnSync("node", [cli, "check", file, ...args], { encoding: "utf8", timeout: 15000 }); return { status: r.status, out: r.stdout + r.stderr }; };

describe("the doc id", () => {
  it("is the doc's file name, the value the server writes into a review's doc field", async () => {
    expect(docIdOf("/some/where/problem-doc.md")).toBe("problem-doc.md");
    const dir = folder();
    const one = await serve(join(dir, "one.md"));
    const made = await one.call("POST", "/reviews", comment("c-window", "Why ten?"));
    expect(made.status).toBe(201);
    expect(made.json.doc).toBe("one.md");
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${made.json.id}.json`), "utf8")).doc).toBe("one.md");
  });
});

describe("two docs in one folder (E2 M2, P2 M3)", () => {
  it("a comment left on one.md is not served to two.md, though both have a record with that id", async () => {
    const dir = folder();
    const one = await serve(join(dir, "one.md")), two = await serve(join(dir, "two.md"));
    const made = await one.call("POST", "/reviews", comment("c-window", "Why ten?"));
    expect((await one.call("GET", "/reviews")).json.reviews.map((r: Review) => r.id)).toEqual([made.json.id]);
    const other = (await two.call("GET", "/reviews")).json;
    expect(other.reviews).toEqual([]);
    expect(other.others).toBe(1);
  });
  it("two.md cannot resolve, reply to or discard one.md's comment", async () => {
    const dir = folder();
    const one = await serve(join(dir, "one.md")), two = await serve(join(dir, "two.md"));
    const id = (await one.call("POST", "/reviews", comment("c-window", "Why ten?"))).json.id;
    const before = readFileSync(join(dir, "reviews", `${id}.json`), "utf8");
    expect((await two.call("PATCH", `/reviews/${id}`, { status: "resolved" })).status).toBe(404);
    expect((await two.call("PATCH", `/reviews/${id}`, { reply: "hello" })).status).toBe(404);
    expect(readFileSync(join(dir, "reviews", `${id}.json`), "utf8")).toBe(before);
    expect((await one.call("PATCH", `/reviews/${id}`, { status: "resolved" })).status).toBe(200);
  });
  it("a review whose doc names a file that does not exist is shown to nobody", async () => {
    const dir = folder();
    put(dir, "ask-20261206T100000-aaaa01.json", raw("ask-20261206T100000-aaaa01", { doc: "gone.md" }));
    for (const d of ["one.md", "two.md"]) expect((await (await serve(join(dir, d))).call("GET", "/reviews")).json.reviews).toEqual([]);
  });
  it("check lists only this doc's inbox and says how many reviews belong to other docs", () => {
    const dir = folder();
    put(dir, "ask-20261206T100000-aaaa01.json", raw("ask-20261206T100000-aaaa01"));
    put(dir, "ask-20261206T100001-aaaa02.json", raw("ask-20261206T100001-aaaa02"));
    put(dir, "ask-20261206T100002-aaaa03.json", raw("ask-20261206T100002-aaaa03", { doc: "two.md" }));
    const one = check(join(dir, "one.md"));
    expect(one.out).toContain("Inbox: 2 open");
    expect(one.out).toContain("1 review belongs to other docs and is ignored here (two.md: 1)");
    expect(one.out).not.toContain("aaaa03");
    const two = check(join(dir, "two.md"), "--strict");
    expect(two.status).toBe(0);
    expect(two.out).toContain("Inbox: 1 open");
    expect(two.out).toContain("2 reviews belong to other docs and are ignored here (one.md: 2)");
    expect(two.out).not.toMatch(/aaaa01|aaaa02/);
  });
  it("lint, the inbox and the delete guard read only this doc's reviews and jobs", () => {
    const dir = folder();
    // A comment on a chart bar one.md has; in two.md's name it would be an orphan, were it read.
    put(dir, "ask-20261206T100000-aaaa01.json", raw("ask-20261206T100000-aaaa01", { anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element: "no such bar" } }));
    mkdirSync(join(dir, "reviews", "jobs"), { recursive: true });
    writeFileSync(join(dir, "reviews", "jobs", "job-1.json"), JSON.stringify({ id: "job-1", status: "queued", review: "ask-20261206T100000-aaaa01", question: { text: "why?", recordId: "ch" } }));
    const one = join(dir, "one.md"), two = join(dir, "two.md");
    const doc = (f: string) => parseDoc(readFileSync(f, "utf8"), f).doc;
    expect(orphanedAnchors(one, doc(one))).toHaveLength(1);
    expect(orphanedAnchors(two, doc(two))).toEqual([]);
    expect(readInbox(one).map((i) => i.id)).toEqual(["job-1", "ask-20261206T100000-aaaa01"]);
    expect(readInbox(two)).toEqual([]);
    expect(reviewItemsFor(one, "ch")).toHaveLength(2);
    expect(reviewItemsFor(two, "ch")).toEqual([]);
  });
});

describe("old review files with no doc field", () => {
  const old = (id: string) => { const { doc: _d, ...rest } = raw(id); return rest; };
  it("belong to the doc when it is the only doc in the folder", async () => {
    const dir = folder(["one.md"]);
    writeFileSync(join(dir, "NOTES.md"), "# Notes\n\nNot a doc: no frontmatter.\n");
    put(dir, "ask-20250101T000000-old001.json", old("ask-20250101T000000-old001"));
    expect((await (await serve(join(dir, "one.md"))).call("GET", "/reviews")).json.reviews.map((r: Review) => r.id)).toEqual(["ask-20250101T000000-old001"]);
    expect(check(join(dir, "one.md")).out).toContain("Inbox: 1 open");
  });
  it("in a folder of several docs they are unassigned: hidden from readers, shown marked to the author, counted by check", async () => {
    const dir = folder();
    put(dir, "ask-20250101T000000-old001.json", old("ask-20250101T000000-old001"));
    const reader = (await (await serve(join(dir, "one.md"))).call("GET", "/reviews")).json;
    expect(reader.reviews).toEqual([]);
    expect(reader.unassigned).toBe(1);
    const author = (await (await serve(join(dir, "one.md"), true)).call("GET", "/reviews")).json;
    expect(author.reviews).toHaveLength(1);
    expect(author.reviews[0].unassigned).toBe(true);
    const c = check(join(dir, "one.md"));
    expect(c.out).toContain("1 review has no doc field");
    expect(c.out).toContain("unassigned");
    expect(c.out).not.toContain("Inbox");
  });
  it("nothing is migrated: reading, listing and checking leave every file byte for byte", async () => {
    const dir = folder();
    put(dir, "ask-20250101T000000-old001.json", old("ask-20250101T000000-old001"));
    put(dir, "ask-20261206T100000-aaaa01.json", raw("ask-20261206T100000-aaaa01"));
    const snap = () => readdirSync(join(dir, "reviews")).sort().map((n) => `${n}\n${readFileSync(join(dir, "reviews", n), "utf8")}`).join("\n");
    const before = snap();
    await (await serve(join(dir, "one.md"), true)).call("GET", "/reviews");
    check(join(dir, "one.md"));
    loadReviews(join(dir, "two.md"));
    expect(snap()).toBe(before);
  });
});
