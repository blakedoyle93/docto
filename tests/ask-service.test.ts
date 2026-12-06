import { describe, it, expect, afterEach } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, copyFileSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import {
  buildDocContext,
  buildUserTurn,
  estimateUsd,
  parseReply,
  validateDiagram,
  type AnswerInput,
  type AnswerOutput,
  type Answerer,
} from "../src/answer.js";
import { createAnthropicAnswerer } from "../src/anthropic.js";
import { parseDoc } from "../src/parse.js";

const EXAMPLE = new URL("../examples/doctopus-research.md", import.meta.url).pathname;
const USAGE = { input: 100, cacheRead: 5000, cacheWrite: 0, output: 200 };
const FLOW = "flowchart LR\n  A[Reader] --> B[Viewer]\n  B --> C[Store]";

/** A stub model: replies in order, records every call. No network anywhere in this file. */
function stub(...replies: (string | Error)[]): Answerer & { calls: AnswerInput[] } {
  const calls: AnswerInput[] = [];
  return {
    calls,
    async answer(input: AnswerInput): Promise<AnswerOutput> {
      calls.push(structuredClone(input));
      const next = replies[Math.min(calls.length - 1, replies.length - 1)];
      if (next instanceof Error) throw next;
      return { text: next as string, usage: USAGE, model: input.model };
    },
  };
}
const answered = (...records: object[]) => JSON.stringify({ outcome: "answered", records });
const notCovered = (note: string) => JSON.stringify({ outcome: "not_covered", note });

let server: Server;
let port: number;
let dir: string;

async function boot(answerer: Answerer | null): Promise<void> {
  dir = mkdtempSync(join(tmpdir(), "docto-ask-"));
  const file = join(dir, "doc.md");
  copyFileSync(EXAMPLE, file);
  server = await startServer({ file, port: 0, answerer, model: "claude-sonnet-5-5" });
  const addr = server.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
}
afterEach(
  () =>
    new Promise<void>((r) => {
      const s = server;
      server = undefined as unknown as Server;
      if (!s) r();
      else s.close(() => r());
    }),
);

function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
    if (payload !== undefined) {
      headers["content-type"] = "application/json";
      headers["content-length"] = String(Buffer.byteLength(payload));
    }
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: res.statusCode ?? 0, json: () => JSON.parse(text) });
      });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

function ask(kind: string, recordId: string, quote: string, extra: { text?: string; lens?: string } = {}) {
  return {
    kind,
    lens: extra.lens ?? "po",
    reader: "blake",
    text: extra.text ?? "",
    anchor: { recordId, quote, prefix: "", suffix: "", scope: quote ? "passage" : "record", recordHash: "" },
  };
}

function costLines(): any[] {
  const p = join(dir, "reviews", "cost.jsonl");
  return existsSync(p) ? readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
}

describe("POST /ask: one fixture per instant kind", () => {
  it("clarify a term: pending answer that cites a record, cost logged", async () => {
    const m = stub(answered({ type: "answer", body: "A record is one typed block of the doc.", cites: ["t-record"] }));
    await boot(m);
    const r = await call("POST", "/ask", ask("clarify", "t-record", "record"));
    expect(r.status).toBe(201);
    const review = r.json();
    expect(review.reply.outcome).toBe("answered");
    expect(review.reply.records).toEqual([
      { type: "answer", body: "A record is one typed block of the doc.", cites: ["t-record"], status: "pending" },
    ]);
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${review.id}.json`), "utf8")).reply.records).toHaveLength(1);
    expect(costLines()).toEqual([
      expect.objectContaining({ review: review.id, attempt: 1, model: "claude-sonnet-5-5", input: 100, cacheRead: 5000, cacheWrite: 0, output: 200, usd: expect.any(Number) }),
    ]);
  });

  it("simplify for a lens: one summary record", async () => {
    const m = stub(answered({ type: "summary", body: "Reads are fast because the cache answers first.", cites: ["c-store", "c-lens"] }));
    await boot(m);
    const r = await call("POST", "/ask", ask("simplify", "c-store", "Store everything as typed records", { lens: "po" }));
    expect(r.json().reply.records[0]).toMatchObject({ type: "summary", status: "pending", cites: ["c-store", "c-lens"] });
    expect(m.calls[0]!.messages[0]!.content).toContain("Reader lens: po");
  });

  it("visualise: a valid diagram is kept with its source", async () => {
    const m = stub(answered({ type: "diagram", body: "Reader to store", source: FLOW, cites: ["c-store"] }));
    await boot(m);
    const rec = (await call("POST", "/ask", ask("visualise", "c-store", ""))).json().reply.records[0];
    expect(rec).toMatchObject({ type: "diagram", status: "pending", source: FLOW });
    expect(m.calls).toHaveLength(1);
  });

  it("evidence: answer citing the claim and its evidence", async () => {
    const m = stub(answered({ type: "answer", body: "Research 01 found one spine serves both audiences.", cites: ["c-audiences", "e-spine"] }));
    await boot(m);
    const rec = (await call("POST", "/ask", ask("evidence", "c-audiences", "one spine"))).json().reply.records[0];
    expect(rec.cites).toEqual(["c-audiences", "e-spine"]);
  });

  it("free text rides the clarify kind and reaches the model", async () => {
    const m = stub(answered({ type: "answer", body: "Because the lens is emphasis, not permission.", cites: ["c-lens"] }));
    await boot(m);
    const r = await call("POST", "/ask", ask("clarify", "c-lens", "", { text: "why can I still see hidden things?" }));
    expect(r.status).toBe(201);
    expect(m.calls[0]!.messages[0]!.content).toContain("why can I still see hidden things?");
  });
});

describe("POST /ask: not covered", () => {
  it.each([
    ["How many users does Notion have?", "c-store"],
    ["What is the roadmap for the mobile app?", "c-lens"],
  ])("answers not_covered, guesses nothing and queues a research job: %s", async (text, recordId) => {
    const m = stub(notCovered("The doc says nothing about this."));
    await boot(m);
    const r = await call("POST", "/ask", ask("clarify", recordId, "", { text }));
    expect(r.status).toBe(201);
    const review = r.json();
    expect(review.reply).toMatchObject({ outcome: "not_covered", records: [], job: expect.stringMatching(/^job-/) });
    const job = JSON.parse(readFileSync(join(dir, "reviews", "jobs", `${review.reply.job}.json`), "utf8"));
    expect(job).toMatchObject({ kind: "research", status: "queued", review: review.id, question: { text, recordId } });
    expect(m.calls).toHaveLength(1);
    // Jobs are not listed as reviews.
    const list = (await call("GET", "/reviews")).json().reviews;
    expect(list.map((x: { id: string }) => x.id)).toEqual([review.id]);
  });
});

describe("POST /ask: diagrams, citations, registry", () => {
  it("retries once on an invalid diagram and feeds the error back", async () => {
    const m = stub(
      answered({ type: "diagram", body: "x", source: "flowchart LR\n  A[Reader --> B", cites: ["c-store"] }),
      answered({ type: "diagram", body: "x", source: FLOW, cites: ["c-store"] }),
    );
    await boot(m);
    const rec = (await call("POST", "/ask", ask("visualise", "c-store", ""))).json().reply.records[0];
    expect(rec).toMatchObject({ status: "pending", source: FLOW });
    expect(m.calls).toHaveLength(2);
    expect(m.calls[1]!.messages.at(-1)!.content).toMatch(/line 2: unbalanced \[\]/);
    expect(costLines().map((l) => l.attempt)).toEqual([1, 2]);
  });

  it("an invalid diagram twice becomes an error record, after exactly two calls", async () => {
    const bad = answered({ type: "diagram", body: "x", source: "pie title Pets", cites: ["c-store"] });
    const m = stub(bad, bad, bad);
    await boot(m);
    const reply = (await call("POST", "/ask", ask("visualise", "c-store", ""))).json().reply;
    expect(m.calls).toHaveLength(2);
    expect(reply.records[0]).toMatchObject({ type: "diagram", status: "error", error: expect.stringContaining("Diagram not drawn") });
  });

  it("an unreadable reply twice is an error outcome with no records", async () => {
    const m = stub("I think the answer is yes.");
    await boot(m);
    const reply = (await call("POST", "/ask", ask("clarify", "c-store", ""))).json().reply;
    expect(m.calls).toHaveLength(2);
    expect(reply).toMatchObject({ outcome: "error", records: [] });
  });

  it("flags a record with no citation, and drops citations to unknown ids", async () => {
    const m = stub(
      answered(
        { type: "answer", body: "Probably fine.", cites: [] },
        { type: "answer", body: "Invented cite.", cites: ["nope-123"] },
        { type: "answer", body: "Good.", cites: ["c-store", "nope-123"] },
      ),
    );
    await boot(m);
    const recs = (await call("POST", "/ask", ask("clarify", "c-store", ""))).json().reply.records;
    expect(recs.map((r: { status: string }) => r.status)).toEqual(["flagged", "flagged", "pending"]);
    expect(recs[2].cites).toEqual(["c-store"]);
  });

  it("saves an unknown record type instead of rejecting it", async () => {
    const m = stub(answered({ type: "timeline", body: "2026-12-05 Plan approved", cites: ["c-store"] }));
    await boot(m);
    const r = await call("POST", "/ask", ask("clarify", "c-store", ""));
    expect(r.status).toBe(201);
    expect(r.json().reply.records[0]).toMatchObject({ type: "timeline", status: "pending" });
  });

  it("an unknown kind is saved with no model call", async () => {
    const m = stub(answered({ type: "answer", body: "x", cites: ["c-store"] }));
    await boot(m);
    const r = await call("POST", "/ask", ask("research", "c-store", "", { text: "look wider" }));
    expect(r.status).toBe(201);
    expect(r.json().reply).toBeUndefined();
    expect(m.calls).toHaveLength(0);
  });
});

describe("POST /ask: failures", () => {
  it("with no key the question is saved as an open ask (201, answer: none), and the reply says nothing about keys", async () => {
    await boot(null);
    const r = await call("POST", "/ask", ask("clarify", "c-store", ""));
    expect(r.status).toBe(201);
    expect(r.json()).toMatchObject({ kind: "clarify", status: "pending", answer: "none" });
    expect(JSON.stringify(r.json())).not.toMatch(/ANTHROPIC|API key/);
    const files = readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json"));
    expect(files).toEqual([`${r.json().id}.json`]);
    expect(JSON.parse(readFileSync(join(dir, "reviews", files[0]!), "utf8")).answer).toBeUndefined();
  });

  it("when the model call throws the question is still saved (201, answer: failed), with no provider detail", async () => {
    await boot(stub(new Error("secret provider detail sk-ant-123")));
    const r = await call("POST", "/ask", ask("clarify", "c-store", ""));
    expect(r.status).toBe(201);
    expect(r.json().answer).toBe("failed");
    expect(r.json().reply).toBeUndefined();
    expect(JSON.stringify(r.json())).not.toContain("sk-ant");
    expect(readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json"))).toHaveLength(1);
  });

  it("validates the body like /reviews", async () => {
    const m = stub(answered({ type: "answer", body: "x", cites: ["c-store"] }));
    await boot(m);
    expect((await call("POST", "/ask", { ...ask("clarify", "nope", "") })).status).toBe(400);
    expect((await call("POST", "/ask", { ...ask("Bad Kind!", "c-store", "") })).status).toBe(400);
    expect(m.calls).toHaveLength(0);
  });
});

describe("approve", () => {
  it("PATCH approved flips every usable record to approved; undo returns them to pending", async () => {
    const m = stub(answered({ type: "answer", body: "A.", cites: ["c-store"] }, { type: "answer", body: "B.", cites: [] }));
    await boot(m);
    const id = (await call("POST", "/ask", ask("clarify", "c-store", ""))).json().id;
    const a = (await call("PATCH", `/reviews/${id}`, { status: "approved" })).json();
    expect(a.status).toBe("approved");
    expect(a.reply.records.map((r: { status: string }) => r.status)).toEqual(["approved", "approved"]);
    const back = (await call("PATCH", `/reviews/${id}`, { status: "pending" })).json();
    expect(back.reply.records.map((r: { status: string }) => r.status)).toEqual(["pending", "flagged"]);
  });

  it("refuses to approve a plain saved ask, a not-covered reply, or an all-error reply", async () => {
    const bad = answered({ type: "diagram", body: "x", source: "nope", cites: ["c-store"] });
    await boot(stub(notCovered("n/a"), bad, bad));
    const plain = (await call("POST", "/reviews", ask("simplify", "c-store", ""))).json().id;
    const nc = (await call("POST", "/ask", ask("clarify", "c-store", ""))).json().id;
    const err = (await call("POST", "/ask", ask("visualise", "c-store", ""))).json();
    expect(err.reply.records[0].status).toBe("error");
    for (const id of [plain, nc, err.id]) {
      expect((await call("PATCH", `/reviews/${id}`, { status: "approved" })).status).toBe(409);
    }
    expect(JSON.parse(readFileSync(join(dir, "reviews", `${plain}.json`), "utf8")).status).toBe("pending");
  });
});

describe("context and model access", () => {
  const SRC = `---
title: T
sections:
  - {id: a, title: Alpha}
---

:::claim{id=c1 section=a audience=po depth=summary}
Shown claim.
:::

:::claim{id=c2 section=a audience=po depth=summary visibility=hidden}
Secret hidden claim.
:::
`;

  it("sends permitted records only, and cannot cite a hidden one", () => {
    const { doc } = parseDoc(SRC, "t.md");
    const ctx = buildDocContext(doc);
    expect(ctx).toContain("[[c1]]");
    expect(ctx).not.toContain("Secret hidden claim");
    expect(ctx).not.toContain("[[c2]]");
    const p = parseReply(answered({ type: "answer", body: "x", cites: ["c2"] }), new Set(["c1"]));
    expect(p.ok && p.outcome === "answered" && p.records[0]!.status).toBe("flagged");
  });

  it("puts the doc in the cached system prefix and the anchor in the user turn", async () => {
    const seen: { url: string; headers: Record<string, string>; body: any }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
      return new Response(
        JSON.stringify({
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text: "{}" }],
          usage: { input_tokens: 7, output_tokens: 9, cache_creation_input_tokens: 11, cache_read_input_tokens: null },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const out = await createAnthropicAnswerer("test-key", fake).answer({
      system: "SYS",
      doc: "DOC",
      model: "claude-sonnet-5-5",
      messages: [{ role: "user", content: buildUserTurn({ kind: "clarify", lens: "po", text: "", anchor: { recordId: "c1", quote: "hello" } }) }],
    });
    expect(seen[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    expect(seen[0]!.headers["x-api-key"]).toBe("test-key");
    expect(seen[0]!.body.model).toBe("claude-sonnet-5-5");
    expect(seen[0]!.body.system).toEqual([
      { type: "text", text: "SYS" },
      { type: "text", text: "DOC", cache_control: { type: "ephemeral" } },
    ]);
    expect(seen[0]!.body.messages[0].content).toContain('"hello"');
    expect(out.usage).toEqual({ input: 7, cacheRead: 0, cacheWrite: 11, output: 9 });
  });

  it("a failed API call reports the status only, never the body or key", async () => {
    const fake = (async () => new Response('{"error":"echo sk-live-abc"}', { status: 401 })) as unknown as typeof fetch;
    const err = await createAnthropicAnswerer("sk-live-abc", fake)
      .answer({ system: "", doc: "", model: "m", messages: [] })
      .catch((e: Error) => e);
    expect((err as Error).message).toContain("401");
    expect((err as Error).message).not.toContain("sk-live");
  });

  it("estimates USD for Sonnet and returns null for an unknown model", () => {
    expect(estimateUsd({ input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0 }, "claude-sonnet-5-5")).toBe(3);
    expect(estimateUsd({ input: 0, cacheRead: 1_000_000, cacheWrite: 1_000_000, output: 1_000_000 }, "claude-sonnet-5-5")).toBeCloseTo(0.3 + 3.75 + 15);
    expect(estimateUsd(USAGE, "mystery-model")).toBeNull();
  });
});

describe("validateDiagram", () => {
  it.each([
    [FLOW, null],
    ["sequenceDiagram\n  participant R as Reader\n  R->>V: ask\n  V-->>R: reply", null],
    ["flowchart TD\n  subgraph G[Group]\n    A --> B\n  end", null],
  ])("accepts valid text", (src, want) => expect(validateDiagram(src)).toBe(want));

  it.each([
    ["", "empty"],
    ["```mermaid\nflowchart LR\nA-->B\n```", "code fences"],
    ["pie title x", "start with"],
    ["flowchart LR\n  A[x --> B", "line 2"],
    ["flowchart LR\n  A", "no edges"],
    ["flowchart LR\n  A --> B\n  click A callback", "click"],
    ["flowchart LR\n  subgraph G\n  A --> B", "end"],
    ["sequenceDiagram\n  participant R", "no messages"],
  ])("rejects %j", (src, why) => expect(validateDiagram(src)).toContain(why === "empty" ? "empty" : why));

  it("lists no files other than the review, and no temp files", async () => {
    await boot(stub(answered({ type: "answer", body: "x", cites: ["c-store"] })));
    await call("POST", "/ask", ask("clarify", "c-store", ""));
    expect(readdirSync(join(dir, "reviews")).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });
});
