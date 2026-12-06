// list_docs says so when the folder walk stopped early.
import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

vi.mock("../src/library.js", () => ({ walkMarkdown: () => ({ files: [], skipped: [], cut: true }) }));

describe("list_docs on a cut walk", () => {
  it("says the list is incomplete", async () => {
    const { createMcpServer } = await import("../src/mcp.js");
    const dir = mkdtempSync(join(tmpdir(), "docto-mcp-cut-"));
    writeFileSync(join(dir, "a.md"), "x");
    const server = createMcpServer(dir);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = (await client.callTool({ name: "list_docs", arguments: {} })) as { content: { text: string }[] };
    const j = JSON.parse(r.content[0]!.text);
    expect(j.truncated).toBe(true);
    expect(j.skipped.join(" ")).toMatch(/stopped|not listed|incomplete/);
  });
});
