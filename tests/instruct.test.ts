import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startServer } from "../src/server.js";
import { SYSTEM } from "../src/instruct.js";

const DOC = `---
title: Instruct
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a audience=po,eng depth=summary}
Costs run 40 USD per month.
:::
`;

let dir: string;
let file: string;
let on: Server;
let author: Server;
let plain: Server;
const port = (s: Server) => (s.address() as { port: number }).port;
const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1] as string;

function call(p: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((res, rej) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const h: Record<string, string> = { host: `127.0.0.1:${p}`, ...headers };
    if (payload !== undefined) {
      h["content-type"] = "application/json";
      h["content-length"] = String(Buffer.byteLength(payload));
    }
    const req = request({ host: "127.0.0.1", port: p, method, path, headers: h }, (r) => {
      const chunks: Buffer[] = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        res({ status: r.statusCode ?? 0, text, json: () => JSON.parse(text) });
      });
    });
    req.on("error", rej);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

async function ask(text: string, reply: string | undefined, extra: Record<string, string> = {}) {
  process.env.FAKE_REPLY = reply;
  Object.assign(process.env, extra);
  const html = (await call(port(on), "GET", "/")).text;
  const r = await call(port(on), "POST", "/author/instruct", { text, base: meta(html, "docto-base") }, { "x-docto-author": meta(html, "docto-author") });
  for (const k of Object.keys(extra)) delete process.env[k];
  return r;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "docto-instruct-"));
  file = join(dir, "d.md");
  writeFileSync(file, DOC);
  process.env.DOCTO_CLAUDE_BIN = resolve("tests/fixtures/fake-claude.sh");
  on = await startServer({ file, port: 0, answerer: null, author: true, instruct: true });
  author = await startServer({ file, port: 0, answerer: null, author: true });
  plain = await startServer({ file, port: 0, answerer: null });
});
afterAll(() => {
  on.close();
  author.close();
  plain.close();
  delete process.env.DOCTO_CLAUDE_BIN;
});

describe("POST /author/instruct", () => {
  it("valid op gives a diff and writes nothing", async () => {
    const r = await ask("add a summary", JSON.stringify({ op: "add-summary", args: { section: "a", lens: "po", text: "Short.", after: "c1" } }));
    expect(r.status).toBe(200);
    expect(r.json().ops).toHaveLength(1);
    expect(r.json().diff).toMatch(/\+:::summary/);
    expect(r.json().diff).toMatch(/status=pending/);
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("drops empty optional args the model padded in", async () => {
    const r = await ask("add a summary", JSON.stringify({ op: "add-summary", args: { section: "a", lens: "po", text: "Short.", after: "", before: null, depth: "" } }));
    expect(r.status).toBe(200);
    expect(r.json().diff).toMatch(/\+:::summary/);
  });

  it("retries once when the first reply is not JSON, and counts the calls", async () => {
    const counter = join(dir, "n.txt");
    writeFileSync(counter, "0");
    const good = JSON.stringify({ op: "set", args: { id: "c1", key: "depth", value: "detail" } });
    const r = await ask("x", good, { FAKE_COUNTER: counter, FAKE_FIRST_REPLY: "Sure, here you go!" });
    expect(r.status).toBe(200);
    expect(readFileSync(counter, "utf8").trim()).toBe("2");
    writeFileSync(counter, "0");
    const bad = await ask("x", "still prose", { FAKE_COUNTER: counter, FAKE_FIRST_REPLY: "prose" });
    expect(bad.status).toBe(422);
    expect(bad.json().errors[0]).toMatch(/twice/);
    expect(readFileSync(counter, "utf8").trim()).toBe("2");
  });

  it("add-flow: a valid flow gives a diff, a dangling link is refused, the doc is untouched", async () => {
    const ok = await ask("draw the flow", JSON.stringify({ op: "add-flow", args: { section: "a", caption: "Read path", source: "flowchart LR\\nA[Client] --> B[Cache]\\nlink B c1", after: "c1" } }));
    expect(ok.status).toBe(200);
    expect(ok.json().diff).toMatch(/\+:::flow\{id=flow-a-1 /);
    expect(ok.json().diff).toMatch(/\+link B c1/);
    const bad = await ask("draw the flow", JSON.stringify({ op: "add-flow", args: { section: "a", caption: "x", source: "flowchart LR\\nA-->B\\nlink B nope" } }));
    expect(bad.status).toBe(422);
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("add-sequence and add-timeline: valid sources give a diff, a bad one is refused, the prompt teaches both", async () => {
    const seq = await ask("draw the calls", JSON.stringify({ op: "add-sequence", args: { section: "a", caption: "Calls", source: "participants A, B\\nA->>B: hi\\nlink B c1", after: "c1" } }));
    expect(seq.status).toBe(200);
    expect(seq.json().diff).toMatch(/\+:::sequence\{id=sequence-a-1 /);
    const tl = await ask("add the dates", JSON.stringify({ op: "add-timeline", args: { section: "a", caption: "Dates", source: "2026-01 | Start\\n2026 | Year" } }));
    expect(tl.status).toBe(200);
    expect(tl.json().diff).toMatch(/\+:::timeline\{id=timeline-a-1 /);
    const bad = await ask("draw", JSON.stringify({ op: "add-sequence", args: { section: "a", caption: "x", source: "participants A, B\\nA->>C: no" } }));
    expect(bad.status).toBe(422);
    expect(readFileSync(file, "utf8")).toBe(DOC);
    expect(SYSTEM).toMatch(/add-sequence[\s\S]*add-timeline[\s\S]*Sequence source[\s\S]*Timeline source/);
  });

  it("the prompt teaches the text ops, and a claim with evidence gives a diff", async () => {
    for (const op of ["add-claim", "add-evidence", "add-decision", "add-risk", "add-term", "add-goal"]) expect(SYSTEM).toContain(`- ${op}:`);
    const r = await ask("add a claim", JSON.stringify({ op: "add-claim", args: { section: "a", text: "It is cheap.", evidence: "price list|4 USD", after: "c1" } }));
    expect(r.status).toBe(200);
    expect(r.json().diff).toMatch(/\+:::claim[\s\S]*\+:::evidence/);
  });

  it("first=1 puts a new block at the top of its section, not the end", async () => {
    const r = await ask("top summary", JSON.stringify({ op: "add-summary", args: { section: "a", lens: "po", text: "Lead.", first: "1" } }));
    expect(r.status).toBe(200);
    const d: string = r.json().diff;
    expect(d).toMatch(/\+:::summary/);
    expect(d).toMatch(/^@@ line \d+, -0 \+\d+ @@\n ---\n \n\+:::summary/);
  });

  it("accepts a list of up to 3 and chains the dry run", async () => {
    const ops = [
      { op: "add-section", args: { id: "z", title: "Zed" } },
      { op: "add-summary", args: { section: "z", lens: "eng", text: "In the new section." } },
    ];
    const r = await ask("new section with summary", JSON.stringify(ops));
    expect(r.status).toBe(200);
    expect(r.json().ops).toHaveLength(2);
    expect(r.json().diff).toMatch(/Zed/);
    const four = await ask("x", JSON.stringify([...ops, ...ops]));
    expect(four.status).toBe(422);
    expect(four.json().errors.join()).toMatch(/limit is 3/);
  });

  it("tolerates a code fence around the JSON", async () => {
    const r = await ask("x", "```json\n" + JSON.stringify({ op: "set", args: { id: "c1", key: "depth", value: "detail" } }) + "\n```");
    expect(r.status).toBe(200);
  });

  it("junk and bad JSON give a readable error", async () => {
    const r = await ask("x", "Sure! I added a chart for you.");
    expect(r.status).toBe(422);
    expect(r.json().errors[0]).toMatch(/did not return valid JSON/);
    expect((await ask("x", undefined)).status).toBe(422);
  });

  it("rejects an unknown op and never runs it", async () => {
    const r = await ask("x", JSON.stringify({ op: "delete-record", args: { id: "c1" } }));
    expect(r.status).toBe(422);
    expect(r.json().errors[0]).toMatch(/unknown op "delete-record"/);
  });

  it("surfaces an op that would break the doc, and a model refusal", async () => {
    const bad = await ask("x", JSON.stringify({ op: "add-summary", args: { section: "nope", lens: "po", text: "t" } }));
    expect(bad.status).toBe(422);
    expect(bad.json().errors.join()).toMatch(/Step 1 \(add-summary\) would not apply/);
    const no = await ask("x", JSON.stringify({ error: "cannot do that" }));
    expect(no.json().errors[0]).toMatch(/declined: cannot do that/);
  });

  it("reports a failing claude binary, and empty or oversized instructions", async () => {
    const r = await ask("x", "{}", { FAKE_FAIL: "1" });
    expect(r.status).toBe(502);
    expect(r.json().errors[0]).toMatch(/failed or timed out/);
    expect((await ask("   ", "{}")).status).toBe(400);
    expect((await ask("y".repeat(1001), "{}")).status).toBe(400);
  });

  it("allows one instruct at a time", async () => {
    process.env.FAKE_REPLY = JSON.stringify({ op: "set", args: { id: "c1", key: "depth", value: "detail" } });
    process.env.FAKE_SLEEP = "1";
    const html = (await call(port(on), "GET", "/")).text;
    const h = { "x-docto-author": meta(html, "docto-author") };
    const body = { text: "x", base: meta(html, "docto-base") };
    const first = call(port(on), "POST", "/author/instruct", body, h);
    await new Promise((r) => setTimeout(r, 300));
    const second = await call(port(on), "POST", "/author/instruct", body, h);
    expect(second.status).toBe(429);
    expect((await first).status).toBe(200);
    delete process.env.FAKE_SLEEP;
  });

  it("needs the token and the current base", async () => {
    const html = (await call(port(on), "GET", "/")).text;
    expect((await call(port(on), "POST", "/author/instruct", { text: "x" })).status).toBe(403);
    process.env.FAKE_REPLY = "{}";
    const stale = await call(port(on), "POST", "/author/instruct", { text: "x", base: "0".repeat(40) }, { "x-docto-author": meta(html, "docto-author") });
    expect(stale.status).toBe(409);
  });

  it("has no route without --instruct, even with --author or neither", async () => {
    const aHtml = (await call(port(author), "GET", "/")).text;
    const r = await call(port(author), "POST", "/author/instruct", { text: "x" }, { "x-docto-author": meta(aHtml, "docto-author") });
    expect(r.status).toBe(404);
    expect((await call(port(plain), "POST", "/author/instruct", { text: "x" })).status).toBe(404);
  });

  it("renders the box only with --instruct", async () => {
    expect((await call(port(on), "GET", "/")).text).toMatch(/main\.prepend\(auInstructBox\(\)\)/);
    // Without the flag the box's code is not in the page at all, author or not (tests/instruct-optin.test.ts).
    expect((await call(port(author), "GET", "/")).text).not.toMatch(/auInstructBox|\/author\/instruct/);
    expect((await call(port(plain), "GET", "/")).text).not.toMatch(/auInstructBox|\/author\/instruct/);
  });
});
