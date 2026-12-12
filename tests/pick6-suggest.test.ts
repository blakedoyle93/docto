// Pick 6: the agent answers an ask with a suggestion on that same card. It writes the review file and never the doc,
// is checked like a reader's suggestion, and approves nothing.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { recordHash } from "../src/render.js";
import { suggestOnReview } from "../src/reviews-cli.js";
import { readReview, type Review } from "../src/reviews.js";
import { validateRequest } from "../src/server.js";

const DOC = `---
title: Seats
sections:
  - id: s
    title: Section
---

:::claim{id=c1 section=s depth=summary status=approved approved_by=Dana approved_on=2026-12-01}
Holds expire after ten minutes of inactivity on the seat map.
:::

:::claim{id=c2 section=s depth=summary status=pending}
A second claim.
:::
`;

let dir: string;
let file: string;
const ASK = "ask-20261209T100000-aaaaaa";
const COMMENT = "ask-20261209T100100-bbbbbb";
const hashOf = (id: string) => recordHash(parseDoc(readFileSync(file, "utf8"), file).doc.records.find((r) => r.id === id)!);
const saved = (id: string) => JSON.parse(readFileSync(join(dir, "reviews", `${id}.json`), "utf8")) as Review;
function put(id: string, over: Record<string, unknown> = {}): void {
  const r = { id, doc: "holds.md", created: "2026-12-09T10:00:00.000Z", reader: "Blake", kind: "simpler", text: "", status: "pending", anchor: { recordId: "c1", quote: "ten minutes of inactivity", prefix: "after ", suffix: " on the", scope: "passage", recordHash: hashOf("c1") }, ...over };
  writeFileSync(join(dir, "reviews", `${id}.json`), `${JSON.stringify(r, null, 2)}\n`);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "docto-pick6-"));
  file = join(dir, "holds.md");
  writeFileSync(file, DOC);
  mkdirSync(join(dir, "reviews"));
  put(ASK);
  put(COMMENT, { kind: "comment", text: "Can this be shorter?" });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("reviews suggest (the agent's answer to an ask)", () => {
  it("puts one suggestion on a Simpler ask, written against the record as it reads now, by agent", () => {
    const res = suggestOnReview(file, ASK, "Holds expire after ten idle minutes.\n");
    expect(res.ok).toBe(true);
    const r = saved(ASK);
    expect(r.suggestion).toEqual({ v: 1, kind: "text", base: hashOf("c1"), before: "Holds expire after ten minutes of inactivity on the seat map.", after: "Holds expire after ten idle minutes.", by: "agent" });
    // The ask is still open: Accept or Decline is the author's.
    expect(r.status).toBe("pending");
    expect(typeof readReview(r, ASK)).toBe("object");
  });

  it("never writes the doc: the approved record keeps its text and its approval", () => {
    suggestOnReview(file, ASK, "Holds expire after ten idle minutes.");
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("takes a plain comment too, and the id may be its unique ending", () => {
    const res = suggestOnReview(file, "bbbbbb", "Holds expire after ten minutes.");
    expect(res.ok).toBe(true);
    expect(saved(COMMENT).suggestion?.by).toBe("agent");
  });

  it("a dry run writes nothing", () => {
    const res = suggestOnReview(file, ASK, "Holds expire after ten idle minutes.", { dry: true });
    expect(res.ok && res.written).toBe(false);
    expect(saved(ASK).suggestion).toBeUndefined();
  });

  it("holds one suggestion only: the agent may replace its own waiting one, never a reader's, and none on a settled ask", () => {
    // Pick 6 critic round (6170c21): the author's reply reaches the agent, which may put a new text in place of its own.
    expect(suggestOnReview(file, ASK, "First.").ok).toBe(true);
    expect(suggestOnReview(file, ASK, "Second.").ok).toBe(true);
    expect(saved(ASK).suggestion?.after).toBe("Second.");
    put(ASK, { suggestion: { ...saved(ASK).suggestion, by: "reader" } });
    const over = suggestOnReview(file, ASK, "Third.");
    expect(over.ok).toBe(false);
    expect(saved(ASK).suggestion?.after).toBe("Second.");
    put(COMMENT, { kind: "comment", text: "x", status: "resolved" });
    expect(suggestOnReview(file, COMMENT, "Shorter.").ok).toBe(false);
  });

  it("refuses what a reader's suggestion is refused for: a fence, a :: line, HTML, hidden characters, nothing changed, too long", () => {
    for (const bad of ["a\n```\ncode\n```", "x\n:::\n:::claim{id=evil section=s status=approved}\ny", "- ::claim", "<b>bold</b>", "hid‮den", "Holds expire after ten minutes of inactivity on the seat map.", "  ", "x".repeat(8001)]) {
      const res = suggestOnReview(file, ASK, bad);
      expect(res.ok, JSON.stringify(bad.slice(0, 30))).toBe(false);
    }
    expect(saved(ASK).suggestion).toBeUndefined();
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("refuses a kind that takes no suggestion, a comment on a part of a drawing and a record that is gone", () => {
    put(ASK, { kind: "reply" });
    expect(suggestOnReview(file, ASK, "Shorter.").ok).toBe(false);
    put(ASK, { anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element: "bar:1" } });
    expect(suggestOnReview(file, ASK, "Shorter.").ok).toBe(false);
    put(ASK, { anchor: { recordId: "nope", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });
    expect(suggestOnReview(file, ASK, "Shorter.").ok).toBe(false);
  });

  it("a reader cannot post a suggestion on an ask, nor claim to be the agent", () => {
    const base = hashOf("c1");
    const body = (kind: string, extra: Record<string, unknown> = {}) => ({ kind, reader: "Priya", text: "why", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", recordHash: base }, suggestion: { v: 1, kind: "text", base, before: "a", after: "b", ...extra } });
    expect(validateRequest(body("comment")).ok).toBe(true);
    expect(validateRequest(body("simpler")).ok).toBe(false);
    expect(validateRequest(body("comment", { by: "agent" })).ok).toBe(false);
  });

  it("a stored suggestion with another writer than agent, or on another kind, is not read", () => {
    const base = hashOf("c1");
    const sg = { v: 1, kind: "text", base, before: "a", after: "b" };
    const raw = (kind: string, s: Record<string, unknown>) => ({ id: ASK, kind, anchor: { recordId: "c1" }, suggestion: s });
    expect(typeof readReview(raw("more-detail", { ...sg, by: "agent" }), ASK)).toBe("object");
    expect(typeof readReview(raw("simpler", { ...sg, by: "author" }), ASK)).toBe("string");
    expect(typeof readReview(raw("reply", sg), ASK)).toBe("string");
  });
});

describe("suggest_comment over MCP", () => {
  let client: Client;
  beforeEach(async () => {
    const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-09" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
  });
  afterEach(async () => { await client.close(); });
  const call = async (args: Record<string, unknown>) => {
    const r = (await client.callTool({ name: "suggest_comment", arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: r.isError === true, text: r.content[0]?.text ?? "" };
  };

  it("suggests on the ask, leaves the doc as it was, and says nothing is approved", async () => {
    const r = await call({ path: "holds.md", id: ASK, text: "Holds expire after ten idle minutes." });
    expect(r.isError).toBe(false);
    expect(JSON.parse(r.text)).toMatchObject({ ok: true, id: ASK, record: "c1", written: true });
    expect(saved(ASK).suggestion?.by).toBe("agent");
    expect(readFileSync(file, "utf8")).toBe(DOC);
  });

  it("a refusal carries no absolute path", async () => {
    const r = await call({ path: "holds.md", id: "ask-20261209T100000-zzzzzz", text: "x" });
    expect(r.isError).toBe(true);
    expect(r.text).not.toContain(dir);
  });

  it("list_comments says a comment already carries a suggestion", async () => {
    await call({ path: "holds.md", id: ASK, text: "Holds expire after ten idle minutes." });
    const r = (await client.callTool({ name: "list_comments", arguments: { path: "holds.md" } })) as { content: { text: string }[] };
    const got = JSON.parse(r.content[0]!.text).comments.find((c: { id: string }) => c.id === ASK);
    expect(got.suggestion_by).toBe("agent");
  });
});
