// E2 m2: after a 409 (the file changed since the page loaded) "Reload page" threw away what the author had typed.
// What is typed and unsent is stashed in the tab's session storage under the doc id and put back after the reload.
import { describe, it, expect } from "vitest";
import { STORAGE_PREFIX } from "../src/brand.js";
import { docKeyOf } from "../src/render.js";
import { askPage } from "./ask-page.js";
import { DOC, raw } from "./review-fixtures.js";
import { El, FakeStorage } from "./fake-dom.js";

const KEY = `${STORAGE_PREFIX}-draft:${docKeyOf("one.md", "one.md")}`;
const STALE = { status: 409, json: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
const REVIEW = raw("ask-20261206T100001-aaaa01");
/** An author page whose every edit comes back 409: the file has changed under it. */
function author(session: FakeStorage, opts: { instruct?: boolean } = {}) {
  return askPage({
    src: DOC("one.md"), docId: "one.md", edit: true, instruct: !!opts.instruct, session,
    handler: (url, method) => (method === "GET" ? { status: 200, json: { reviews: [REVIEW], answerer: false } } : url.startsWith("/author/") ? STALE : { status: 201, json: {} }),
  });
}
type Page = Awaited<ReturnType<typeof author>>;
const btn = (root: El, text: string) => root.querySelectorAll("button").find((b) => b.textContent === text) as El;
async function openEdit(p: Page, id: string) {
  await p.rec(id).querySelector(".au-btn")!.fire("click");
  return p.rec(id).querySelector(".au-panel")!;
}
const textBox = (panel: El) => panel.querySelectorAll("textarea").find((t) => t.getAttribute("data-au") === "text") as El;

describe("409 then Reload page keeps what was typed (E2 m2)", () => {
  it("the record's text edit comes back in its open panel, and the stash is used once", async () => {
    const session = new FakeStorage();
    const p = await author(session);
    const panel = await openEdit(p, "c-window");
    await p.type(textBox(panel), "A seat hold lasts fifteen minutes.");
    await p.press(btn(panel, "Preview text change"));
    expect(panel.querySelector(".au-err")!.textContent).toContain("the file changed since you loaded it");
    await btn(panel, "Reload page").fire("click");
    expect(p.reloads).toHaveLength(1);
    expect(JSON.parse(session.get(KEY)!).author.panels).toEqual([{ id: "c-window", text: "A seat hold lasts fifteen minutes." }]);
    // The page loads again.
    const again = await author(session);
    const back = again.rec("c-window").querySelector(".au-panel")!;
    expect(back).not.toBeNull();
    expect(textBox(back).value).toBe("A seat hold lasts fifteen minutes.");
    expect(back.querySelector(".au-note")!.textContent).toContain("what you had typed before the reload");
    expect(again.rec("c-window").querySelector(".au-btn")!.getAttribute("aria-expanded")).toBe("true");
    again.flush();
    expect(again.$("live").textContent).toContain("is back");
    // Nothing was sent by restoring, and a second reload does not bring it back again.
    expect(again.sent.filter((s) => s.method !== "GET")).toEqual([]);
    expect(session.get(KEY)).toBeUndefined();
    expect((await author(session)).rec("c-window").querySelector(".au-panel")).toBeNull();
  });
  it("a half-filled 'add after this record' form comes back with its kind and fields", async () => {
    const session = new FakeStorage();
    const p = await author(session);
    const panel = await openEdit(p, "c-window");
    const kind = panel.querySelectorAll("select").find((s) => s.getAttribute("data-au") === "kind")!;
    kind.value = "evidence";
    await kind.fire("change");
    const fields = () => panel.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select");
    await p.type(fields()[0]!, "The bank's own guide says ten.");
    await p.type(fields()[1]!, "docs/bank.md#holds");
    await p.press(btn(panel, "Preview add"));
    await btn(panel, "Reload page").fire("click");
    const again = await author(session);
    const back = again.rec("c-window").querySelector(".au-panel")!;
    expect(back.querySelectorAll("select").find((s) => s.getAttribute("data-au") === "kind")!.value).toBe("evidence");
    const got = back.querySelectorAll("[data-au]").find((e) => e.getAttribute("data-au") === "fields")!.querySelectorAll("input,textarea,select").map((f) => f.value);
    expect(got).toEqual(["The bank's own guide says ten.", "docs/bank.md#holds"]);
    // The text box was not touched, so it is as the file has it.
    expect(textBox(back).value).toBe("A seat hold lasts ten minutes.");
  });
  it("an unsent comment in the composer and an unsent reply come back too", async () => {
    const session = new FakeStorage();
    const p = await author(session);
    await p.rec("c-window").querySelector(".q-reply")!.fire("click");
    await p.type(p.rec("c-window").querySelector(".reply-form textarea")!, "Half a reply");
    await p.openAsk("ch");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Half a comment");
    const panel = await openEdit(p, "c-window");
    await p.type(textBox(panel), "Changed");
    await p.press(btn(panel, "Preview text change"));
    await btn(panel, "Reload page").fire("click");
    const again = await author(session);
    expect(again.$("ask-more").hidden).toBe(false);
    expect(again.pop.hidden).toBe(false);
    expect(again.$("ask-text").value).toBe("Half a comment");
    expect(again.$("ask-label").textContent).toBe("Your comment");
    expect(again.getCur()!.recordId).toBe("ch");
    expect(again.$("ask-more").querySelector(".go")!.disabled).toBe(false);
    expect(again.rec("c-window").querySelector(".reply-form textarea")!.value).toBe("Half a reply");
    expect(again.rec("c-window").querySelector(".reply-form .go")!.disabled).toBe(false);
    // Sending the restored comment works as if it had never left.
    await again.press(again.$("ask-more"), "submit");
    expect(again.sent.filter((s) => s.method === "POST").map((s) => [s.url, s.body.text, s.body.anchor.recordId])).toEqual([["/reviews", "Half a comment", "ch"]]);
  });
  it("the instruct box keeps its text across its own 409 reload", async () => {
    const session = new FakeStorage();
    const p = await author(session, { instruct: true });
    const box = p.main.querySelector(".au-ins")!;
    await p.type(box.querySelector("textarea")!, "put a chart of weekly orders after the window claim");
    await p.press(btn(box, "Preview"));
    expect(box.querySelector(".au-err")!.textContent).toContain("the file changed");
    await btn(box, "Reload page").fire("click");
    expect(p.reloads).toHaveLength(1);
    const again = await author(session, { instruct: true });
    expect(again.main.querySelector(".au-ins textarea")!.value).toBe("put a chart of weekly orders after the window claim");
  });
  it("another doc's stash in the same tab is not this doc's", async () => {
    const session = new FakeStorage({ [`${STORAGE_PREFIX}-draft:${docKeyOf("two.md", "two.md")}`]: JSON.stringify({ author: { panels: [{ id: "c-window", text: "From the other doc" }] } }) });
    const p = await author(session);
    expect(p.rec("c-window").querySelector(".au-panel")).toBeNull();
    expect(session.get(`${STORAGE_PREFIX}-draft:${docKeyOf("two.md", "two.md")}`)).toBeDefined();
  });
  it("with session storage blocked the reload still happens, and a junk stash is ignored", async () => {
    const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } } as unknown as FakeStorage;
    const p = await author(blocked);
    const panel = await openEdit(p, "c-window");
    await p.type(textBox(panel), "Changed");
    await p.press(btn(panel, "Preview text change"));
    await btn(panel, "Reload page").fire("click");
    expect(p.reloads).toHaveLength(1);
    for (const junk of ["{not json", "[]", '"x"', '{"composer":7,"replies":"x","author":{"panels":[{"id":7},null,{"id":"gone","text":"x"}]}}']) {
      const q = await author(new FakeStorage({ [KEY]: junk }));
      expect(q.main.querySelectorAll(".au-panel[data-au-rec]")).toHaveLength(0);
      expect(q.pop.hidden).toBe(true);
    }
  });
});

describe("leaving and coming back (should-fix 9)", () => {
  const reader = (session: FakeStorage) => askPage({ src: DOC("one.md"), docId: "one.md", session, handler: () => ({ status: 200, json: { reviews: [] } }) });
  it("the page stashes on pagehide through the window listener it registered", async () => {
    const session = new FakeStorage();
    const p = await reader(session);
    expect(p.win.has("pagehide")).toBe(true);
    expect(p.win.has("pageshow")).toBe(true);
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "First words");
    p.win.fire("pagehide");
    expect(JSON.parse(session.get(KEY)!).composer.text).toBe("First words");
  });
  it("back from the back/forward cache the stash is cleared and the next leave stashes what is typed then, not the old words", async () => {
    const session = new FakeStorage();
    const p = await reader(session);
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "First words");
    p.win.fire("pagehide");
    // Back: the same page, text still in the box. The stash has done its job.
    p.win.fire("pageshow", { persisted: true });
    expect(session.get(KEY)).toBeUndefined();
    expect(p.$("ask-text").value).toBe("First words");
    await p.type(p.$("ask-text"), "First words, and more");
    p.win.fire("pagehide");
    expect(JSON.parse(session.get(KEY)!).composer.text).toBe("First words, and more");
    // And once nothing is typed any more, leaving leaves no stash behind to surprise a later visit.
    p.win.fire("pageshow", { persisted: true });
    await p.press(p.$("ask-more"), "submit");
    p.win.fire("pagehide");
    expect(session.get(KEY)).toBeUndefined();
  });
  it("an ordinary first show (not from the cache) changes nothing", async () => {
    const session = new FakeStorage();
    const p = await reader(session);
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Words");
    p.win.fire("pagehide");
    p.win.fire("pageshow", { persisted: false });
    expect(session.get(KEY)).toBeDefined();
  });
  it("a stash is used once: the reload that reads it removes it", async () => {
    const session = new FakeStorage({ [KEY]: JSON.stringify({ composer: { text: "Kept", mode: "comment", recordId: "c-window" } }) });
    const p = await reader(session);
    expect(p.$("ask-text").value).toBe("Kept");
    expect(session.get(KEY)).toBeUndefined();
  });
});

describe("a reader's accidental reload", () => {
  it("leaving the page stashes a half-written comment; nothing is stashed when nothing is typed", async () => {
    const session = new FakeStorage();
    const p = await askPage({ src: DOC("one.md"), docId: "one.md", session, handler: () => ({ status: 200, json: { reviews: [] } }) });
    p.stashDraft();
    expect(session.get(KEY)).toBeUndefined();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Not sent yet");
    p.stashDraft();
    expect(JSON.parse(session.get(KEY)!).composer).toMatchObject({ text: "Not sent yet", mode: "comment", recordId: "c-window" });
    const again = await askPage({ src: DOC("one.md"), docId: "one.md", session, handler: () => ({ status: 200, json: { reviews: [] } }) });
    expect(again.$("ask-text").value).toBe("Not sent yet");
  });
});
