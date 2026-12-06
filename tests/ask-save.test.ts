// P2 B1: asking a question must always save it. With no answerer the reader is told it was saved for the author:
// no key names, no environment variables. The author finds it in check and in the viewer.
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../src/server.js";
import { readInbox } from "../src/lint.js";
import type { Answerer } from "../src/answer.js";
import { askPage } from "./ask-page.js";
import { DOC, folder } from "./review-fixtures.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
async function boot(answerer: Answerer | null) {
  const dir = folder(["doc.md"]);
  const server = await startServer({ file: join(dir, "doc.md"), port: 0, answerer });
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const saved = () => (existsSync(join(dir, "reviews")) ? readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8"))) : []);
  return { dir, base, saved, page: () => askPage({ src: DOC("doc.md"), base }) };
}
const LECTURE = /API key|ANTHROPIC|_KEY|environment|restart|serve\b/i;

describe("Ask with no answerer set up (P2 B1)", () => {
  it("Ask > Explain saves the question as an open ask and says so, with no word about keys", async () => {
    const t = await boot(null);
    const p = await t.page();
    await p.openAsk("c-window");
    await p.press(p.slot("clarify"));
    const files = t.saved();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ kind: "simplify", status: "pending", doc: "doc.md", anchor: { recordId: "c-window" } });
    expect(files[0].reply).toBeUndefined();
    expect(files[0].answer).toBeUndefined();
    // The reader sees the saved ask on the record, and the popup is gone: no error state.
    expect(p.pop.hidden).toBe(true);
    const card = p.rec("c-window").querySelector(".query")!;
    expect(card.querySelector(".qnote")!.textContent).toBe("Saved. No answerer is set up; the author will see it");
    p.flush();
    expect(p.$("live").textContent).toBe("Saved. No answerer is set up; the author will see it");
    expect(p.text()).not.toMatch(LECTURE);
  });
  it("Ask > More > a typed question is saved with its words", async () => {
    const t = await boot(null);
    const p = await t.page();
    await p.compose("c-window", "Why ten minutes and not fifteen?", "more");
    expect(t.saved()).toHaveLength(1);
    expect(t.saved()[0]).toMatchObject({ kind: "clarify", text: "Why ten minutes and not fifteen?", status: "pending" });
    expect(p.rec("c-window").querySelector(".qtext")!.textContent).toBe("Why ten minutes and not fifteen?");
    expect(p.text()).not.toMatch(LECTURE);
  });
  it("after a reload the saved ask is still there with the same note", async () => {
    const t = await boot(null);
    await (await t.page()).compose("c-window", "Why ten?", "more");
    const again = await t.page();
    expect(again.rec("c-window").querySelector(".qnote")!.textContent).toBe("Saved. No answerer is set up; the author will see it");
  });
  it("the author sees it: check lists the open ask, and the inbox has it", async () => {
    const t = await boot(null);
    const p = await t.page();
    await p.compose("c-window", "Why ten?", "more");
    await p.openAsk("c-window");
    await p.press(p.slot("clarify"));
    expect(readInbox(join(t.dir, "doc.md")).map((i) => [i.kind, i.recordId, i.text])).toEqual([["ask", "c-window", "Why ten?"], ["ask", "c-window", "Explain"]]);
    const out = spawnSync("node", [cli, "check", join(t.dir, "doc.md")], { encoding: "utf8", timeout: 15000 }).stdout;
    expect(out).toContain("Inbox: 2 open");
    expect(out).toMatch(/ask ask-\d{8}T\d{6}-[a-z0-9]+ on c-window: Why ten\?/);
  });
  it("POST /ask answers 201 with the saved ask and answer: none; nothing about keys in the body", async () => {
    const t = await boot(null);
    const r = await fetch(`${t.base}/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "clarify", lens: "po", reader: "Mara", text: "", anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }) });
    expect(r.status).toBe(201);
    const body = await r.text();
    expect(JSON.parse(body)).toMatchObject({ kind: "clarify", status: "pending", answer: "none" });
    expect(body).not.toMatch(LECTURE);
    expect((await (await fetch(`${t.base}/reviews`)).json()).answerer).toBe(false);
  });
});

describe("Ask when the answerer fails", () => {
  it("the question is still saved, the reader is told the author will see it, and no provider detail leaks", async () => {
    const t = await boot({ async answer() { throw new Error("secret provider detail sk-ant-123"); } } as unknown as Answerer);
    const p = await t.page();
    await p.openAsk("c-window");
    await p.press(p.slot("clarify"));
    expect(t.saved()).toHaveLength(1);
    expect(t.saved()[0].reply).toBeUndefined();
    expect(p.rec("c-window").querySelector(".qnote")!.textContent).toBe("Saved. The answer did not arrive; the author will see it");
    expect(p.text()).not.toMatch(/sk-ant|secret/);
  });
});

describe("answering stays opt-in", () => {
  it("with an answerer set up, Explain still gets its answer, saved with the ask", async () => {
    let calls = 0;
    const answerer = { async answer() { calls++; return { model: "stub", usage: { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }, text: JSON.stringify({ outcome: "answered", records: [{ type: "claim", body: "Ten minutes is the bank's limit.", cites: ["c-window"] }] }) }; } } as unknown as Answerer;
    const t = await boot(answerer);
    const p = await t.page();
    await p.openAsk("c-window");
    await p.press(p.slot("clarify"));
    expect(calls).toBe(1);
    expect(t.saved()[0].reply.outcome).toBe("answered");
    expect(p.rec("c-window").querySelector(".pbody")!.textContent).toBe("Ten minutes is the bank's limit.");
  });
  it("a comment or a research ask never calls the answerer", async () => {
    let calls = 0;
    const t = await boot({ async answer() { calls++; throw new Error("no"); } } as unknown as Answerer);
    const p = await t.page();
    await p.compose("c-window", "A comment");
    expect(calls).toBe(0);
    expect(t.saved()[0]).toMatchObject({ kind: "comment", text: "A comment" });
  });
});
