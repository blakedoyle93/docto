// Shared fixtures for the review tests: a small doc, a folder of docs, a served doc, review bodies.
import { afterEach } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";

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

export async function serve(file: string, author = false): Promise<{ port: number; call: (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }> }> {
  const server = await startServer({ file, port: 0, answerer: null, author });
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = body === undefined ? "" : JSON.stringify(body);
    const rq = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)), ...headers } }, (res) => {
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
