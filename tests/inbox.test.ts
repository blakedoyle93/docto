// The comments inbox: the top-bar count, section counts, the panel as a triage list (filters, order, Next, j and k),
// threads read in place with a reply box, FYI comments, and a read-only copy that says so. Fake DOM against a real server.
import { describe, it, expect, afterEach } from "vitest";
import type { Server } from "node:http";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { askPage } from "./ask-page.js";
import { DOC, folder, put, raw } from "./review-fixtures.js";
import type { El } from "./fake-dom.js";

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
const at = (h: number, m: number) => new Date(2026, 11, 6, h, m, 0);
const id = (n: number) => `ask-20261206T10000${n}-aaaa0${n}`;
async function boot(opts: { name?: string; author?: boolean } = {}) {
  const dir = folder(["one.md"]);
  put(dir, `${id(1)}.json`, raw(id(1), { created: at(10, 0).toISOString(), reader: "Mara", text: "Why ten minutes?", replies: [{ ts: at(11, 0).toISOString(), by: "Blake", text: "The bank sets it." }] }));
  put(dir, `${id(2)}.json`, raw(id(2), { created: at(11, 30).toISOString(), reader: "Jonas", text: "Noted.", fyi: true, anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
  put(dir, `${id(3)}.json`, raw(id(3), { created: at(12, 0).toISOString(), reader: "Priya", text: "Done.", status: "resolved" }));
  put(dir, `${id(4)}.json`, raw(id(4), { created: at(12, 5).toISOString(), reader: "Priya", text: "Is the chart right?", anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
  const server = await startServer({ file: join(dir, "one.md"), port: 0, answerer: null });
  servers.push(server);
  const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, now: at(14, 0).getTime(), ...(opts.name !== undefined ? { name: opts.name } : {}), ...(opts.author ? { author: true } : {}) });
  const rows = () => p.$("asks-list").children;
  const shown = () => rows().filter((li) => !li.hidden).map((li) => li.querySelector(".ai-by")!.textContent);
  const f = (name: string) => p.$("asks-filter").querySelectorAll("button").find((b) => b.getAttribute("data-f") === name)!;
  return { ...p, dir, rows, shown, f, chip: p.$("cm-chip") };
}
const key = (el: El, k: string, init: Record<string, unknown> = {}) => el.fire("keydown", { key: k, ...init } as never);

describe("the count in the top bar", () => {
  it("is always there, says what needs action, and opens the panel; an FYI is not counted", async () => {
    const p = await boot();
    expect(p.document.querySelector(".tools")!.children[0]!.id).toBe("cm-chip");
    expect(p.chip.textContent).toBe("2open");
    expect(p.chip.getAttribute("aria-label")).toContain("2 need action");
    await p.chip.fire("click");
    expect(p.$("asks-panel").hidden).toBe(false);
    expect(p.chip.getAttribute("aria-expanded")).toBe("true");
    await p.chip.fire("click");
    expect(p.$("asks-panel").hidden).toBe(true);
  });
  it("with no comments it still shows, as 0 open, and the panel says how to start one", async () => {
    const dir = folder(["one.md"]);
    const server = await startServer({ file: join(dir, "one.md"), port: 0, answerer: null });
    servers.push(server);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
    expect(p.$("cm-chip").textContent).toBe("0open");
    await p.$("cm-chip").fire("click");
    expect(p.$("asks-empty").textContent).toContain("No comments yet");
  });
  it("counts what needs action beside each section name in the Jump list", async () => {
    const p = await boot();
    const list = p.$("jump-list");
    list.append(...[0].map(() => { const li = p.document.createElement("li"), a = p.document.createElement("a"); a.href = "#sec-0"; a.textContent = "Section"; li.append(a); return li; }));
    p.main.querySelectorAll(".doc-section").forEach((s, i) => { s.id = `sec-${i}`; });
    p.applyAsks();
    expect(list.querySelector(".sec-n")!.textContent).toBe("2");
    expect(list.querySelector(".sec-n")!.getAttribute("aria-label")).toBe("2 need action");
  });
});

describe("the panel as an inbox", () => {
  it("opens on Needs action, with FYI, Resolved and All a press away, each with its count", async () => {
    const p = await boot();
    await p.chip.fire("click");
    expect(p.$("asks-filter").querySelectorAll("button").map((b) => b.textContent)).toEqual(["Needs action (2)", "FYI (1)", "Resolved (1)", "All (4)"]);
    expect(p.shown()).toEqual(["Mara", "Priya"]);
    await p.f("fyi").fire("click");
    expect(p.shown()).toEqual(["Jonas"]);
    expect(p.rows().find((li) => !li.hidden)!.querySelector(".status")!.textContent).toBe("FYI");
    await p.f("all").fire("click");
    expect(p.shown()).toHaveLength(4);
  });
  it("Mine shows what the reader wrote or replied to; with no name it says why nothing shows", async () => {
    const p = await boot({ name: "Mara" });
    await p.chip.fire("click");
    await p.f("all").fire("click");
    await p.$("asks-mine").fire("click");
    expect(p.shown()).toEqual(["Mara"]);
    const q = await boot({ name: "" });
    await q.chip.fire("click");
    await q.$("asks-mine").fire("click");
    expect(q.$("asks-empty").textContent).toContain("Mine needs your name");
  });
  it("a section choice narrows the list; the order switches to newest first", async () => {
    const p = await boot();
    await p.chip.fire("click");
    await p.f("all").fire("click");
    expect(p.$("asks-sec").children[0]!.textContent).toBe("All sections");
    // The page gives its sections their ids when it builds the Jump list; here the test does.
    p.main.querySelectorAll(".doc-section").forEach((x, i) => { x.id = `sec-${i}`; });
    p.applyAsks();
    expect(p.$("asks-sec").children[1]!.textContent).toBe("Section (2 need action)");
    p.$("asks-sec").value = "sec-0";
    await p.$("asks-sec").fire("change");
    expect(p.shown()).toHaveLength(4);
    p.$("asks-sec").value = "";
    await p.$("asks-sec").fire("change");
    expect(p.shown()).toEqual(["Mara", "Priya", "Jonas", "Priya"]);
    p.$("asks-sort").value = "new";
    await p.$("asks-sort").fire("change");
    expect(p.shown()).toEqual(["Priya", "Priya", "Jonas", "Mara"]);
  });
  it("each row says the quoted words or the record, the record and section, who, when and the reply count", async () => {
    const p = await boot();
    await p.chip.fire("click");
    const first = p.rows()[0]!;
    expect(first.querySelector(".ai-where")!.textContent).toContain("Section");
    expect(first.querySelector(".ai-rn")!.textContent).toBe("1 reply");
    expect(first.querySelector("time")!.textContent).toContain("Dec 6");
  });
  it("the whole thread is in the panel: the words in full and every reply, no extra click", async () => {
    const p = await boot();
    await p.chip.fire("click");
    const first = p.rows()[0]!;
    expect(first.querySelector(".ai-text")!.textContent).toBe("Why ten minutes?");
    expect(first.querySelectorAll(".ai-reply").map((r) => r.textContent)).toEqual([expect.stringContaining("The bank sets it.")]);
  });
  it("Next unresolved goes to a thread that needs action and flashes it, skipping FYI; j and k step", async () => {
    const p = await boot();
    await p.chip.fire("click");
    await p.f("all").fire("click");
    await p.$("asks-next").fire("click");
    const cur = () => p.rows().find((li) => li.hasAttribute("data-cur"))!.querySelector(".ai-by")!.textContent;
    expect(cur()).toBe("Mara");
    expect(p.rec("c-window").classList.contains("flash")).toBe(true);
    await p.$("asks-next").fire("click");
    expect(cur()).toBe("Priya");
    await p.$("asks-next").fire("click");
    expect(cur()).toBe("Mara");
    await key(p.document.body, "j");
    expect(cur()).toBe("Priya");
    await key(p.document.body, "k");
    expect(cur()).toBe("Mara");
  });
});

describe("replying from the panel", () => {
  it("Ctrl+Enter sends, the thread shows it, and nothing about approval is sent", async () => {
    const p = await boot({ name: "Mara" });
    await p.chip.fire("click");
    const form = p.rows()[0]!.querySelector("form.ai-form")!;
    const ta = form.querySelector("textarea")!;
    await p.type(ta, "Thanks, checking.");
    p.sent.length = 0;
    await p.press(ta, "keydown", { key: "Enter", ctrlKey: true });
    const patches = p.sent.filter((s) => s.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(patches[0]!.body).toEqual({ reply: "Thanks, checking.", by: "Mara" });
    expect(p.rows()[0]!.querySelectorAll(".ai-reply")).toHaveLength(2);
  });
  it("the draft survives closing the panel", async () => {
    const p = await boot({ name: "Mara" });
    await p.chip.fire("click");
    await p.type(p.rows()[0]!.querySelector("textarea")!, "half a thought");
    await key(p.$("asks-panel"), "Escape");
    expect(p.$("asks-panel").hidden).toBe(true);
    await p.chip.fire("click");
    expect(p.rows()[0]!.querySelector("textarea")!.value).toBe("half a thought");
  });
  it("Resolve is one tap and sends a status of resolved, nothing else; Reopen sends pending", async () => {
    const p = await boot({ name: "Mara" });
    await p.chip.fire("click");
    p.sent.length = 0;
    await p.press(p.rows()[0]!.querySelector(".ai-resolve")!);
    expect(p.sent.filter((s) => s.method === "PATCH").map((s) => s.body)).toEqual([{ status: "resolved" }]);
    await p.f("resolved").fire("click");
    p.sent.length = 0;
    await p.press(p.rows().find((li) => !li.hidden)!.querySelector(".ai-resolve")!);
    expect(p.sent.filter((s) => s.method === "PATCH").map((s) => s.body)).toEqual([{ status: "pending" }]);
  });
});

describe("FYI", () => {
  it("a highlight comment is FYI unless the box is ticked, and the words next to it say so", async () => {
    const p = await boot({ name: "Mara" });
    await p.compose("c-window", "Just a remark.", "comment", false);
    let posted = p.sent.filter((s) => s.method === "POST" && s.url === "/reviews").pop()!;
    expect(posted.body.fyi).toBe(true);
    expect(p.$("ask-needs-h").textContent).toContain("FYI");
    await p.compose("c-window", "Please act.");
    posted = p.sent.filter((s) => s.method === "POST" && s.url === "/reviews").pop()!;
    expect("fyi" in posted.body).toBe(false);
  });
  it("an FYI card has the label, no Resolve button, and a one-tap Needs action for its writer", async () => {
    const p = await boot({ name: "Jonas" });
    const card = p.document.getElementById(`q-${id(2)}`)!;
    expect(card.querySelector(".status")!.textContent).toBe("FYI");
    expect(card.querySelector(".q-resolve")).toBeNull();
    p.sent.length = 0;
    await p.press(card.querySelector(".q-fyi")!);
    expect(p.sent.filter((s) => s.method === "PATCH").map((s) => s.body)).toEqual([{ fyi: false }]);
    expect(p.chip.textContent).toBe("3open");
  });
  it("only the author or the writer can flip it: another reader sees no flip button", async () => {
    const p = await boot({ name: "Priya" });
    expect(p.document.getElementById(`q-${id(2)}`)!.querySelector(".q-fyi")).toBeNull();
    const a = await boot({ name: "Priya", author: true });
    expect(a.document.getElementById(`q-${id(2)}`)!.querySelector(".q-fyi")).not.toBeNull();
  });
  it("an exported (kept on the page) comment carries fyi", async () => {
    const p = await askPage({ src: DOC("one.md"), protocol: "file:", name: "Mara" });
    await p.compose("c-window", "Remark", "comment", false);
    expect(JSON.parse(p.$("asks-export-text").value).reviews[0].fyi).toBe(true);
  });
});

describe("a read-only copy", () => {
  it("says so plainly, offers the export, and has no reply box or Resolve button", async () => {
    const p = await askPage({ src: DOC("one.md"), protocol: "file:", name: "Mara" });
    await p.compose("c-window", "Please act.");
    await p.$("cm-chip").fire("click");
    expect(p.$("asks-ro").hidden).toBe(false);
    expect(p.$("asks-ro").textContent).toContain("read-only copy");
    expect(p.$("asks-ro").textContent).toContain("copy or download");
    expect(p.$("asks-list").querySelector("form")).toBeNull();
    expect(p.$("asks-list").querySelector(".ai-resolve")).toBeNull();
    expect(p.$("asks-export").hidden).toBe(false);
  });
  it("with no comments it says so in words, not a dead button", async () => {
    const p = await askPage({ src: DOC("one.md"), protocol: "file:", name: "Mara" });
    await p.$("cm-chip").fire("click");
    expect(p.$("asks-empty").textContent).toContain("No comments on this copy yet");
    expect(p.$("asks-ro").textContent).toContain("select words");
  });
});
