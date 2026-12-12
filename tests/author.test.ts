import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { OPS, runOp } from "../src/edit.js";

const DOC = `---
title: Authored
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
---

:::claim{id=c1 section=a audience=po,eng depth=summary}
First claim.
:::

:::claim{id=c2 section=a audience=po,eng depth=detail}
Second claim.
:::
`;

let dir: string;
let file: string;
let on: Server;
let off: Server;
let onPort: number;
let offPort: number;

function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...headers };
    if (payload !== undefined) {
      h["content-type"] = "application/json";
      h["content-length"] = String(Buffer.byteLength(payload));
    }
    const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) });
      });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

const port = (s: Server) => (s.address() as { port: number }).port;
const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1] as string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "docto-author-"));
  file = join(dir, "d.md");
  writeFileSync(file, DOC);
  on = await startServer({ file, port: 0, author: true });
  off = await startServer({ file, port: 0 });
  onPort = port(on);
  offPort = port(off);
});
afterAll(() => {
  on.close();
  off.close();
});

describe("POST /author/edit", () => {
  it("is 404 without --author, and the page carries no token", async () => {
    const r = await call(offPort, "POST", "/author/edit", { op: "set", args: {} }, { "x-docto-author": "x" });
    expect(r.status).toBe(404);
    // Re-pinned: the reader page runs the Record script, which names the header "x-docto-author" (sent only when a token is there). The token itself is the meta.
    expect((await call(offPort, "GET", "/")).text).not.toMatch(/<meta name="docto-author"/);
    expect((await call(onPort, "GET", "/")).text).toMatch(/<meta name="docto-author" content="[0-9a-f]{32}">/);
  });

  it("rejects a missing or wrong token and does not write", async () => {
    const body = { op: "set", args: { id: "c1", key: "depth", value: "detail" } };
    expect((await call(onPort, "POST", "/author/edit", body)).status).toBe(403);
    expect((await call(onPort, "POST", "/author/edit", body, { "x-docto-author": "nope" })).status).toBe(403);
  });

  it("accepts only x-docto-author: a right token under any other header name is refused", async () => {
    const token = meta((await call(onPort, "GET", "/")).text, "docto-author");
    const body = { op: "set", args: { id: "c1", key: "depth", value: "detail" }, dry: true };
    expect((await call(onPort, "POST", "/author/edit", body, { "x-author": token })).status).toBe(403);
    expect((await call(onPort, "POST", "/author/edit", body, { "x-docto-author": token })).status).toBe(200);
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("rejects a foreign origin even with the token", async () => {
    const token = meta((await call(onPort, "GET", "/")).text, "docto-author");
    const r = await call(onPort, "POST", "/author/edit", { op: "set", args: {} }, { "x-docto-author": token, origin: "http://evil.test" });
    expect(r.status).toBe(403);
  });

  it("dry run returns a diff and writes nothing; apply writes and returns a new base", async () => {
    const html = (await call(onPort, "GET", "/")).text;
    const token = meta(html, "docto-author");
    const base = meta(html, "docto-base");
    const body = { op: "set", args: { id: "c2", key: "depth", value: "summary" }, base };
    const dry = await call(onPort, "POST", "/author/edit", { ...body, dry: true }, { "x-docto-author": token });
    expect(dry.status).toBe(200);
    expect(dry.json()).toMatchObject({ ok: true, written: false });
    expect(dry.json().diff).toMatch(/^@@ line \d+, -1 \+1 @@/);
    expect(readFileSync(file, "utf8")).toBe(DOC);
    const real = await call(onPort, "POST", "/author/edit", body, { "x-docto-author": token });
    expect(real.json()).toMatchObject({ ok: true, written: true });
    expect(parseDoc(readFileSync(file, "utf8"), file).doc.records.find((r) => r.id === "c2")?.depth).toBe("summary");
    // the old base is now stale
    const stale = await call(onPort, "POST", "/author/edit", body, { "x-docto-author": token });
    expect(stale.status).toBe(409);
    writeFileSync(file, DOC);
  });

  it("returns 422 with the parser's errors for a bad edit and leaves the file alone", async () => {
    const html = (await call(onPort, "GET", "/")).text;
    const token = meta(html, "docto-author");
    const r = await call(onPort, "POST", "/author/edit", { op: "set", args: { id: "c1", key: "depth", value: "bogus" }, base: meta(html, "docto-base") }, { "x-docto-author": token });
    expect(r.status).toBe(422);
    expect(r.json().errors.join("\n")).toMatch(/invalid depth "bogus"/);
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("rejects unknown ops and non-string args", async () => {
    const html = (await call(onPort, "GET", "/")).text;
    const h = { "x-docto-author": meta(html, "docto-author") };
    const base = meta(html, "docto-base");
    expect((await call(onPort, "POST", "/author/edit", { op: "rm-rf", args: {}, base }, h)).status).toBe(422);
    expect((await call(onPort, "POST", "/author/edit", { op: "set", args: { id: 1 }, base }, h)).status).toBe(422);
    expect((await call(onPort, "POST", "/author/edit", { args: {} }, h)).status).toBe(400);
  });

  it("serialises concurrent edits: two planned against the same file do not both land, the second is told to reload", async () => {
    const html = (await call(onPort, "GET", "/")).text;
    const h = { "x-docto-author": meta(html, "docto-author") };
    const base = meta(html, "docto-base");
    const [a, b] = await Promise.all([
      call(onPort, "POST", "/author/edit", { op: "add-section", args: { id: "x1", title: "X1" }, base }, h),
      call(onPort, "POST", "/author/edit", { op: "add-section", args: { id: "x2", title: "X2" }, base }, h),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const landed = a.status === 200 ? "x1" : "x2";
    expect(parseDoc(readFileSync(file, "utf8"), file).doc.sections.map((s) => s.id).sort()).toEqual(["a", "b", landed]);
    // With the base the first one returned, the second lands too: nothing is lost, nothing is written blind.
    const again = await call(onPort, "POST", "/author/edit", { op: "add-section", args: landed === "x1" ? { id: "x2", title: "X2" } : { id: "x1", title: "X1" }, base: (a.status === 200 ? a : b).json().base }, h);
    expect(again.status).toBe(200);
    expect(parseDoc(readFileSync(file, "utf8"), file).doc.sections.map((s) => s.id).sort()).toEqual(["a", "b", "x1", "x2"]);
    writeFileSync(file, DOC);
  });
});

describe("runOp", () => {
  it("covers every op name", () => {
    expect(runOp(DOC, "d.md", "move-record", { id: "c2", before: "c1" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "move-section", { id: "b", first: "1" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "add-summary", { section: "a", lens: "po", text: "hi" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "add-flow", { section: "a", caption: "c", source: "flowchart LR\\nA-->B" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "add-sequence", { section: "a", caption: "c", source: "participants A, B\\nA->>B: hi" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "add-timeline", { section: "a", caption: "c", source: "2026-01 | Start" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "add-chart", { section: "a", x: "k", y: "v", unit: "u", caption: "c", csv: "k,v\\nA,1" }).ok).toBe(true);
  });
});

describe("viewer author UI", () => {
  it("is absent without --author and present with it", async () => {
    const offHtml = (await call(offPort, "GET", "/")).text;
    expect(offHtml).not.toMatch(/function authorWire|au-panel|docto-base/);
    const onHtml = (await call(onPort, "GET", "/")).text;
    expect(onHtml).toMatch(/function authorWire/);
    expect(onHtml).toMatch(/\.au-panel\{/);
    expect(onHtml).toMatch(/data-status="/);
    // Wave 3: the page no longer adds records or drawings; that is the CLI and MCP.
    expect(onHtml).not.toMatch(/top-add|au-handle|au-addrow/);
  });
});

describe("review 6: every write through POST /author/edit needs the base it was planned against", () => {
  it("no op writes without base: 400 and the file untouched, for every op there is; with a stale base, 409", async () => {
    writeFileSync(file, DOC);
    const html = (await call(onPort, "GET", "/")).text;
    const h = { "x-docto-author": meta(html, "docto-author") };
    const base = meta(html, "docto-base");
    const named: { op: string; args: Record<string, string> }[] = [
      { op: "move-visible", args: { id: "c2", dir: "up", lens: "po" } },
      { op: "move-record", args: { id: "c2", first: "1" } },
      { op: "set", args: { id: "c2", key: "depth", value: "summary" } },
      { op: "set", args: { id: "c2", key: "status", value: "approved" } },
      { op: "add-claim", args: { section: "a", text: "New." } },
      { op: "set-doc", args: { key: "status", value: "decided" } },
      { op: "undo", args: {} },
    ];
    // And every op name the server knows, with whatever arguments: the refusal comes before the op is looked at.
    const all = [...named, ...OPS.map((op) => ({ op, args: {} }))];
    for (const o of all) {
      const none = await call(onPort, "POST", "/author/edit", o, h);
      expect(`${o.op} ${none.status} ${none.text.includes("needs base")}`).toBe(`${o.op} 400 true`);
      const typed = await call(onPort, "POST", "/author/edit", { ...o, base: 12 }, h);
      expect(`${o.op} ${typed.status}`).toBe(`${o.op} 400`);
      const stale = await call(onPort, "POST", "/author/edit", { ...o, base: "0".repeat(40) }, h);
      expect(`${o.op} ${stale.status}`).toBe(`${o.op} 409`);
    }
    expect(readFileSync(file, "utf8")).toBe(DOC);
    // A preview of a change that removes nothing still needs none; the same change with the page's base is written.
    expect((await call(onPort, "POST", "/author/edit", { ...named[2], dry: true }, h)).status).toBe(200);
    expect(readFileSync(file, "utf8")).toBe(DOC);
    expect((await call(onPort, "POST", "/author/edit", { ...named[2], base }, h)).status).toBe(200);
    expect(readFileSync(file, "utf8")).not.toBe(DOC);
    writeFileSync(file, DOC);
  });
});

describe("POST /author/edit: a destructive op needs the base it was planned against", () => {
  it("delete, set text and move-section are refused without base, even as a dry run; with a stale base they are a conflict", async () => {
    writeFileSync(file, DOC);
    const html = (await call(onPort, "GET", "/")).text;
    const token = meta(html, "docto-author");
    const base = meta(html, "docto-base");
    const h = { "x-docto-author": token };
    const ops = [
      { op: "delete", args: { id: "c2" } },
      { op: "set", args: { id: "c2", key: "text", value: "Rewritten." } },
      { op: "move-section", args: { id: "a", last: "1" } },
    ];
    for (const o of ops) {
      for (const dry of [true, false]) {
        const r = await call(onPort, "POST", "/author/edit", { ...o, dry }, h);
        expect(r.status, o.op).toBe(400);
        expect(r.text, o.op).toContain("needs base");
      }
      expect((await call(onPort, "POST", "/author/edit", { ...o, base: 12 }, h)).status, o.op).toBe(400);
      expect((await call(onPort, "POST", "/author/edit", { ...o, base: "0".repeat(64) }, h)).status, o.op).toBe(409);
    }
    expect(readFileSync(file, "utf8")).toBe(DOC);
    // A plain attribute change still works without one, as before.
    expect((await call(onPort, "POST", "/author/edit", { op: "set", args: { id: "c2", key: "depth", value: "summary" }, dry: true }, h)).status).toBe(200);
    const ok = await call(onPort, "POST", "/author/edit", { op: "set", args: { id: "c2", key: "text", value: "Rewritten." }, base }, h);
    expect(ok.status).toBe(200);
    expect(readFileSync(file, "utf8")).toContain("Rewritten.");
    writeFileSync(file, DOC);
  });
});
