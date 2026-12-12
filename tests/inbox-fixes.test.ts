// Critic round 1 on the comments inbox: each test failed before its fix.
import { describe, it, expect, afterEach } from "vitest";
import type { Server } from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { readInbox } from "../src/lint.js";
import { readReview, type Review } from "../src/reviews.js";
import { AUTHOR_HEADER, META_AUTHOR } from "../src/brand.js";
import { askPage } from "./ask-page.js";
import { FakeStorage } from "./fake-dom.js";
import { DOC, comment, folder, put, raw, serve } from "./review-fixtures.js";

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
const at = (h: number, m: number) => new Date(2026, 11, 6, h, m, 0);
const id = (n: number) => `ask-20261206T10000${n}-aaaa0${n}`;
const A = id(1);

async function boot(extra: { session?: FakeStorage; dir?: string; base?: string; author?: boolean } = {}) {
  let { dir, base } = extra;
  if (!dir || !base) {
    dir = folder(["one.md"]);
    put(dir, `${id(1)}.json`, raw(id(1), { created: at(10, 0).toISOString(), reader: "Mara", text: "Why ten minutes?" }));
    put(dir, `${id(2)}.json`, raw(id(2), { created: at(11, 30).toISOString(), reader: "Jonas", text: "Noted.", fyi: true }));
    put(dir, `${id(3)}.json`, raw(id(3), { created: at(12, 0).toISOString(), reader: "Priya", text: "Done.", status: "resolved" }));
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  }
  const p = await askPage({ src: DOC("one.md"), base, now: at(14, 0).getTime(), name: "Mara", ...(extra.session ? { session: extra.session } : {}), ...(extra.author ? { author: true } : {}) });
  return { ...p, dir, base };
}

describe("1: the Needs action box survives Change name", () => {
  it("a ticked box is still ticked, and the words typed, after the name step", async () => {
    const p = await boot();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Please act");
    p.$("ask-needs").checked = true; await p.$("ask-needs").fire("change");
    await p.$("ask-as").querySelector("button")!.fire("click");
    p.$("ask-name").value = "Mara B"; await p.$("ask-name").fire("input");
    await p.$("ask-who").fire("submit");
    expect(p.$("ask-needs").checked).toBe(true);
    expect(p.$("ask-text").value).toBe("Please act");
  });
  it("a new composer starts unticked again", async () => {
    const p = await boot();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    p.$("ask-needs").checked = true; await p.$("ask-needs").fire("change");
    p.hide();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    expect(p.$("ask-needs").checked).toBe(false);
  });
});

describe("2: a question typed as a comment ticks Needs action, once, unless the writer chose", () => {
  it("a ? ticks the box; untick it and it stays off", async () => {
    const p = await boot();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Why ten");
    expect(p.$("ask-needs").checked).toBe(false);
    await p.type(p.$("ask-text"), "Why ten?");
    expect(p.$("ask-needs").checked).toBe(true);
    p.$("ask-needs").checked = false; await p.$("ask-needs").fire("change");
    await p.type(p.$("ask-text"), "Why ten minutes?");
    expect(p.$("ask-needs").checked).toBe(false);
  });
});

describe("2b: the top-bar chip says how many are FYI", () => {
  it("keeps its text, and gives the counts in the title and the label", async () => {
    // The author's is the work left; "open" is the one word for it, in the text, the title and the label.
    const p = await boot({ author: true });
    expect(p.$("cm-chip").textContent).toBe("1open");
    expect(p.$("cm-chip").getAttribute("title")).toBe("1 open, 1 FYI");
    expect(p.$("cm-chip").getAttribute("aria-label")).toContain("1 FYI");
    // A reader's counts what is placed on the page, FYI included.
    const r = await boot();
    expect(r.$("cm-chip").textContent).toBe("2comments");
    expect(r.$("cm-chip").getAttribute("title")).toBe("2 open comments on this page: 1 open, 1 FYI");
  });
});

describe("3: readInbox leaves FYI comments out", () => {
  it("an FYI is not unanswered work for the author", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-inbox-"));
    writeFileSync(join(dir, "doc.md"), `:::claim{id=c1 section=s}\nx\n:::\n`);
    mkdirSync(join(dir, "reviews"));
    const w = (n: string, over: object) => writeFileSync(join(dir, "reviews", `ask-20261206T00000${n}-rev${n}.json`), JSON.stringify({ id: `ask-20261206T00000${n}-rev${n}`, kind: "comment", status: "pending", text: "t", anchor: { recordId: "c1" }, ...over }));
    w("1", {}); w("2", { fyi: true });
    expect(readInbox(join(dir, "doc.md")).map((i) => i.id)).toEqual(["ask-20261206T000001-rev1"]);
  });
});

describe("4: fyi only means something on a comment", () => {
  it("a file with fyi on an ask reads without it", () => {
    expect((readReview(raw(A, { kind: "clarify", fyi: true }), A) as Review).fyi).toBeUndefined();
    expect((readReview(raw(A, { kind: "comment", fyi: true }), A) as Review).fyi).toBe(true);
  });
});

describe("5: only the author can make a comment FYI", () => {
  it("plain server: fyi true is a 403, fyi false is a 200", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${A}.json`, raw(A));
    put(dir, `${id(2)}.json`, raw(id(2), { fyi: true }));
    const { call } = await serve(join(dir, "one.md"));
    const no = await call("PATCH", `/reviews/${A}`, { fyi: true });
    expect(no.status).toBe(403);
    const ok = await call("PATCH", `/reviews/${id(2)}`, { fyi: false });
    expect(ok.status).toBe(200);
    expect(ok.json.fyi).toBeUndefined();
    expect((await call("GET", "/reviews")).json.reviews.find((r: Review) => r.id === A).fyi).toBeUndefined();
  });
  it("author server: 403 without the token (and with a wrong one), 200 with it", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${A}.json`, raw(A));
    const { call } = await serve(join(dir, "one.md"), true);
    const html = (await call("GET", "/")).json as string;
    const token = new RegExp(`<meta name="${META_AUTHOR}" content="([^"]+)"`).exec(html)![1]!;
    expect((await call("PATCH", `/reviews/${A}`, { fyi: true })).status).toBe(403);
    expect((await call("PATCH", `/reviews/${A}`, { fyi: true }, { [AUTHOR_HEADER]: "nope" })).status).toBe(403);
    const ok = await call("PATCH", `/reviews/${A}`, { fyi: true }, { [AUTHOR_HEADER]: token });
    expect(ok.status).toBe(200);
    expect(ok.json.fyi).toBe(true);
  });
  it("the page: a writer can take their FYI back to needs action, but is not offered Mark FYI", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${id(1)}.json`, raw(id(1), { reader: "Mara" }));
    put(dir, `${id(2)}.json`, raw(id(2), { reader: "Mara", fyi: true }));
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, name: "Mara" });
    // The flip lives on the comments list row, not the card.
    const flip = (n: number) => p.$("asks-list").querySelector(`li[data-id="${id(n)}"] .ai-fyi-btn`);
    expect(p.document.querySelectorAll(".q-fyi")).toEqual([]);
    expect(flip(1)).toBeNull();
    expect(flip(2)!.textContent).toBe("Needs action");
  });
  it("the page sends the author token with a flip", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${id(1)}.json`, raw(id(1), { reader: "Jonas" }));
    const { port } = await serve(join(dir, "one.md"), true);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${port}`, name: "Mara", edit: true, authorPage: { token: "tok", base: "b" } });
    p.sent.length = 0;
    const flip = p.$("asks-list").querySelector(`li[data-id="${id(1)}"] .ai-fyi-btn`)!;
    expect(flip.textContent).toBe("Mark FYI");
    await p.press(flip);
    const sent = p.sent.find((s) => s.method === "PATCH")!;
    expect(sent.body).toEqual({ fyi: true });
    expect(Object.values(sent.headers)).toContain("tok");
  });
});

describe("6: closing the panel puts focus on a control that is on screen", () => {
  it("the Menu button, when the top-bar chip is hidden", async () => {
    const p = await boot();
    const chip = p.$("cm-chip"), asks = p.$("asks-btn");
    await chip.fire("click");
    (chip as unknown as { gone: boolean }).gone = true;
    (asks as unknown as { gone: boolean }).gone = true;
    await p.$("asks-panel").querySelector(".ap-close")!.fire("click");
    expect(p.document.activeElement).toBe(p.$("more-btn"));
  });
  it("the chip, when it is on screen", async () => {
    const p = await boot();
    await p.$("cm-chip").fire("click");
    await p.$("asks-panel").querySelector(".ap-close")!.fire("click");
    expect(p.document.activeElement).toBe(p.$("cm-chip"));
  });
});

describe("7: a reply draft", () => {
  it("is gone once the reply is sent from the thread card", async () => {
    const p = await boot();
    await p.$("cm-chip").fire("click");
    const form = () => p.$("asks-list").querySelector(`form[data-ask-id="${id(1)}"]`)!;
    await p.type(form().querySelector("textarea")!, "half a thought");
    await p.press(p.document.getElementById(`q-${id(1)}`)!.querySelector(".q-reply")!);
    const cf = p.document.getElementById(`q-${id(1)}`)!.querySelector(".reply-form")!;
    await p.type(cf.querySelector("textarea")!, "Card reply");
    await p.press(cf, "submit");
    expect(form().querySelector("textarea")!.value).toBe("");
  });
  it("comes back after a reload for an open thread only, not a resolved one", async () => {
    const p1 = await boot();
    await p1.$("cm-chip").fire("click");
    await p1.type(p1.$("asks-list").querySelector(`form[data-ask-id="${id(1)}"] textarea`)!, "keep me");
    p1.stashDraft();
    const key = p1.session.keys().find((k) => k.includes("draft"))!;
    const d = JSON.parse(p1.session.get(key)!);
    d.replies.push({ id: id(3), text: "stale" });
    const s2 = new FakeStorage({ [key]: JSON.stringify(d) });
    // The author, who can reopen a thread someone else resolved.
    const p2 = await boot({ session: s2, dir: p1.dir, base: p1.base, author: true });
    await p2.$("cm-chip").fire("click");
    expect(p2.$("asks-list").querySelector(`form[data-ask-id="${id(1)}"] textarea`)!.value).toBe("keep me");
    await p2.$("asks-filter").querySelectorAll("button").find((b) => b.getAttribute("data-f") === "resolved")!.fire("click");
    await p2.press(p2.$("asks-list").querySelector(`li[data-id="${id(3)}"] .ai-resolve`)!);
    expect(p2.$("asks-list").querySelector(`form[data-ask-id="${id(3)}"] textarea`)!.value).toBe("");
  });
});
