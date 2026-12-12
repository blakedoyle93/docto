import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer, isLocalHost, isValidReviewId, validateRequest, MAX_BODY_BYTES } from "../src/server.js";

const DOC = `---
title: Served
sections:
  - {id: a, title: Alpha}
---

:::claim{id=c1 section=a audience=po,eng depth=summary}
Reads hit the cache first, so p95 stays under 200 ms.
:::
`;

let server: Server;
let port: number;
let dir: string;

interface Res {
  status: number;
  body: string;
  json: () => any;
}

function call(method: string, path: string, opts: { body?: string; headers?: Record<string, string> } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${port}`, ...opts.headers };
    if (opts.body !== undefined) {
      headers["content-type"] ??= "application/json";
      headers["content-length"] = String(Buffer.byteLength(opts.body));
    }
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        resolve({ status: res.statusCode ?? 0, body, json: () => JSON.parse(body) });
      });
    });
    req.on("error", reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

const good = {
  kind: "simplify",
  lens: "po",
  reader: "blake",
  text: "",
  anchor: { recordId: "c1", quote: "p95 stays under 200 ms", prefix: "cache first, so ", suffix: ".", scope: "passage", recordHash: "9f2c1a" },
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "docto-serve-"));
  const file = join(dir, "doc.md");
  writeFileSync(file, DOC);
  server = await startServer({ file, port: 0 });
  const addr = server.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
});

afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("docto serve: binding and Host", () => {
  it("binds 127.0.0.1 only", () => {
    const addr = server.address();
    expect(typeof addr === "object" && addr?.address).toBe("127.0.0.1");
  });

  it("serves the viewer at / to a local Host", async () => {
    const r = await call("GET", "/");
    expect(r.status).toBe(200);
    expect(r.body).toContain("<!doctype html>");
    expect(r.body).toContain('data-record-id="c1"');
  });

  it("accepts localhost on the bound port", async () => {
    const r = await call("GET", "/reviews", { headers: { host: `localhost:${port}` } });
    expect(r.status).toBe(200);
  });

  it.each(["evil.example", `evil.example:${port}`, "127.0.0.1:1", "localhost", "[::1]:80", "0.0.0.0:" + 80])(
    "rejects Host %s with 403",
    async (host) => {
      for (const [m, p] of [["GET", "/"], ["GET", "/reviews"], ["POST", "/reviews"], ["POST", "/ask"]] as const) {
        const r = await call(m, p, { headers: { host }, body: m === "POST" ? JSON.stringify(good) : undefined });
        expect(r.status).toBe(403);
      }
    },
  );

  it("rejects a cross-origin POST", async () => {
    const r = await call("POST", "/reviews", { body: JSON.stringify(good), headers: { origin: "http://evil.example" } });
    expect(r.status).toBe(403);
    expect(existsSync(join(dir, "reviews"))).toBe(false);
  });

  it("exposes nothing but / and /reviews (no files, no /ask)", async () => {
    expect((await call("GET", "/ask")).status).toBe(404);
    expect((await call("GET", "/jobs")).status).toBe(404);
    expect((await call("GET", "/doc.md")).status).toBe(404);
    expect((await call("GET", "/reviews/../doc.md")).status).toBe(404);
  });
});

describe("docto serve: /reviews", () => {
  it("saves one atomic JSON file per ask and lists it", async () => {
    const r = await call("POST", "/reviews", { body: JSON.stringify(good) });
    expect(r.status).toBe(201);
    const saved = r.json();
    expect(saved).toMatchObject({ kind: "simplify", lens: "po", reader: "blake", status: "pending", doc: "doc.md" });
    expect(saved.anchor).toMatchObject({ recordId: "c1", quote: "p95 stays under 200 ms" });
    expect(saved.id).toMatch(/^ask-\d{8}T\d{6}-[a-z0-9]+$/);
    const files = readdirSync(join(dir, "reviews"));
    expect(files).toContain(`${saved.id}.json`);
    expect(files.filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${saved.id}.json`), "utf8")).id).toBe(saved.id);

    const list = (await call("GET", "/reviews")).json();
    expect(list.reviews.map((x: { id: string }) => x.id)).toContain(saved.id);
  });

  it("saves an unknown kind and lens as written (shape is validated, membership is not)", async () => {
    const r = await call("POST", "/reviews", { body: JSON.stringify({ ...good, kind: "translate-to-french", lens: "legal" }) });
    expect(r.status).toBe(201);
    expect(r.json()).toMatchObject({ kind: "translate-to-french", lens: "legal" });
  });

  it("one view: an ask with no lens saves without a lens field and lists; lens bogus is not rejected", async () => {
    const { lens: _l, ...noLens } = good;
    const r = await call("POST", "/reviews", { body: JSON.stringify(noLens) });
    expect(r.status).toBe(201);
    expect(r.json()).not.toHaveProperty("lens");
    const b = await call("POST", "/reviews", { body: JSON.stringify({ ...good, lens: "bogus" }) });
    expect(b.status).toBe(201);
    const list = (await call("GET", "/reviews")).json();
    const ids = list.reviews.map((x: { id: string }) => x.id);
    expect(ids).toContain(r.json().id);
    expect(ids).toContain(b.json().id);
  });

  it("one view: a review stored with lens eng still lists and keeps its lens", async () => {
    const id = "ask-20261201T090000-stor01";
    const stored = { id, doc: "doc.md", created: "2026-12-01T09:00:00Z", reader: "blake", lens: "eng", kind: "comment", text: "old", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "h" } };
    writeFileSync(join(dir, "reviews", `${id}.json`), JSON.stringify(stored));
    const found = (await call("GET", "/reviews")).json().reviews.find((x: { id: string }) => x.id === id);
    expect(found).toMatchObject({ id, lens: "eng", text: "old" });
  });

  it("PATCH discards and restores, and keeps the file", async () => {
    const saved = (await call("POST", "/reviews", { body: JSON.stringify(good) })).json();
    const d = await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify({ status: "discarded" }) });
    expect(d.status).toBe(200);
    expect(d.json().status).toBe("discarded");
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${saved.id}.json`), "utf8")).status).toBe("discarded");
    const u = await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify({ status: "pending", outdated: true }) });
    expect(u.json()).toMatchObject({ status: "pending", outdated: true });
  });

  it("comments thread: reply appends, resolve and reopen keep the thread, bad replies are 400", async () => {
    const saved = (await call("POST", "/reviews", { body: JSON.stringify({ ...good, kind: "comment", text: "Why not option B?" }) })).json();
    const r1 = await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify({ reply: "  B costs more.  ", by: "blake" }) });
    expect(r1.status).toBe(200);
    expect(r1.json().replies).toMatchObject([{ by: "blake", text: "B costs more." }]);
    const r2 = await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify({ reply: "See e-b.", status: "resolved" }) });
    expect(r2.json()).toMatchObject({ status: "resolved" });
    expect(r2.json().replies.map((x: { by: string }) => x.by)).toEqual(["blake", "author"]);
    const r3 = await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify({ status: "pending" }) });
    expect(r3.json().replies).toHaveLength(2);
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${saved.id}.json`), "utf8")).replies).toHaveLength(2);
    for (const body of [{ reply: "" }, { reply: "   " }, { reply: 5 }, { reply: "x".repeat(2001) }, { reply: "x", by: "y".repeat(65) }]) {
      expect((await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify(body) })).status).toBe(400);
    }
  });

  it("rejects bad ids and path traversal", async () => {
    for (const id of ["..", "..%2F..%2Fetc%2Fpasswd", "ask-1", "x.json", "%2e%2e", "ask-20260101T000000-ab"]) {
      const r = await call("PATCH", `/reviews/${id}`, { body: JSON.stringify({ status: "discarded" }) });
      expect([400, 404, 405]).toContain(r.status);
    }
    const missing = await call("PATCH", "/reviews/ask-20260101T000000-abcdef", { body: JSON.stringify({ status: "discarded" }) });
    expect(missing.status).toBe(404);
    expect(isValidReviewId("ask-20260101T000000-abcdef")).toBe(true);
    expect(isValidReviewId("../ask-20260101T000000-abcdef")).toBe(false);
    expect(isValidReviewId("ask-20260101T000000-abcdef/../x")).toBe(false);
  });

  it("rejects a bad PATCH body", async () => {
    const saved = (await call("POST", "/reviews", { body: JSON.stringify(good) })).json();
    for (const body of [{ status: "rejected" }, {},{ outdated: "yes" }, []]) {
      expect((await call("PATCH", `/reviews/${saved.id}`, { body: JSON.stringify(body) })).status).toBe(400);
    }
  });

  it("accepts unknown kinds and lenses of valid shape (registries, not walls)", async () => {
    const r = await call("POST", "/reviews", { body: JSON.stringify({ ...good, kind: "ask-the-moon", lens: "ceo" }) });
    expect(r.status).toBe(201);
  });

  it("rejects bad request bodies and an unknown record", async () => {
    const bad = [
      { ...good, kind: "Ask The Moon!" },
      { ...good, lens: "../ceo" },
      { ...good, reader: "" },
      { ...good, text: "x".repeat(2001) },
      { ...good, anchor: { ...good.anchor, recordId: "../../x" } },
      { ...good, anchor: { ...good.anchor, recordId: "nope" } },
      { ...good, anchor: { ...good.anchor, quote: "q".repeat(281) } },
      { ...good, anchor: "c1" },
    ];
    for (const b of bad) expect((await call("POST", "/reviews", { body: JSON.stringify(b) })).status).toBe(400);
    expect((await call("POST", "/reviews", { body: "{nope" })).status).toBe(400);
  });

  it("caps the body size and requires JSON", async () => {
    // S26a (aeca2e8): POST /reviews takes up to 64 KB so a suggestion fits; past the general cap a too-long text is a 400.
    const big = JSON.stringify({ ...good, text: "x".repeat(64 * 1024) });
    expect((await call("POST", "/reviews", { body: big })).status).toBe(413);
    expect((await call("POST", "/reviews", { body: JSON.stringify({ ...good, text: "x".repeat(MAX_BODY_BYTES) }) })).status).toBe(400);
    const t = await call("POST", "/reviews", { body: JSON.stringify(good), headers: { "content-type": "text/plain" } });
    expect(t.status).toBe(415);
  });
});

describe("validation helpers", () => {
  it("matches only the loopback names on our port", () => {
    expect(isLocalHost("127.0.0.1:4747", 4747)).toBe(true);
    expect(isLocalHost("LOCALHOST:4747", 4747)).toBe(true);
    expect(isLocalHost("127.0.0.1:4748", 4747)).toBe(false);
    expect(isLocalHost("127.0.0.1.evil.example:4747", 4747)).toBe(false);
    expect(isLocalHost(undefined, 4747)).toBe(false);
  });

  it("returns only known fields", () => {
    const r = validateRequest({ ...good, extra: "x", anchor: { ...good.anchor, evil: 1 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.value).sort()).toEqual(["anchor", "kind", "lens", "reader", "text"]);
      const { lens: _l, ...noLens } = good;
      const n = validateRequest(noLens);
      expect(n.ok && Object.keys(n.value).sort()).toEqual(["anchor", "kind", "reader", "text"]);
      expect(Object.keys(r.value.anchor).sort()).toEqual(["prefix", "quote", "recordHash", "recordId", "scope", "suffix"]);
    }
  });
});
