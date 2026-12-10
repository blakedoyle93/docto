// r1-page item 7 (P22): a comment a reader typed is never lost by closing the composer. It is kept for what it was written on,
// put back when the composer opens there again, and gone once it is sent.
import { describe, it, expect } from "vitest";
import { askPage } from "./ask-page.js";
import { DOC } from "./review-fixtures.js";
import { FakeStorage } from "./fake-dom.js";

const TEXT = "Is ten minutes a vendor limit?";
const reader = (session: FakeStorage, handler?: Parameters<typeof askPage>[0]["handler"]) =>
  askPage({ src: DOC("one.md"), docId: "one.md", name: "", session, handler: handler ?? (() => ({ status: 200, json: { reviews: [] } })) });
const open = async (p: Awaited<ReturnType<typeof reader>>, id: string) => { await p.openAsk(id); await p.slot("comment").fire("click"); };

describe("item 7: the reader's comment keeps its text", () => {
  it("sent with no name, then closed at the name step: the words are back when the composer opens on the same record", async () => {
    const p = await reader(new FakeStorage());
    await open(p, "c-window");
    await p.type(p.$("ask-text"), TEXT);
    await p.press(p.$("ask-more"), "submit");
    // The name is asked after the send, and nothing was sent.
    expect(p.$("ask-who").hidden).toBe(false);
    expect(p.sent.filter((s) => s.method === "POST")).toEqual([]);
    p.hide();
    expect(p.$("ask-text").value).toBe("");
    await open(p, "c-window");
    expect(p.$("ask-text").value).toBe(TEXT);
    expect(p.$("ask-more").querySelector(".go")!.disabled).toBe(false);
  });

  it("the draft belongs to what it was written on: another record's composer opens empty", async () => {
    const p = await reader(new FakeStorage());
    await open(p, "c-window");
    await p.type(p.$("ask-text"), TEXT);
    p.hide();
    await open(p, "ch");
    expect(p.$("ask-text").value).toBe("");
    p.hide();
    await open(p, "c-window");
    expect(p.$("ask-text").value).toBe(TEXT);
  });

  it("it survives a reload of the tab, and another tab does not see it", async () => {
    const session = new FakeStorage();
    const p = await reader(session);
    await open(p, "c-window");
    await p.type(p.$("ask-text"), TEXT);
    p.hide();
    const again = await reader(session);
    await open(again, "c-window");
    expect(again.$("ask-text").value).toBe(TEXT);
    const other = await reader(new FakeStorage());
    await open(other, "c-window");
    expect(other.$("ask-text").value).toBe("");
  });

  it("emptied by the reader, it is not kept", async () => {
    const session = new FakeStorage();
    const p = await reader(session);
    await open(p, "c-window");
    await p.type(p.$("ask-text"), TEXT);
    p.hide();
    await open(p, "c-window");
    await p.type(p.$("ask-text"), "");
    p.hide();
    await open(p, "c-window");
    expect(p.$("ask-text").value).toBe("");
  });

  it("once sent with a name it is a comment, not a draft: the composer opens empty", async () => {
    const saved: any[] = [];
    const p = await reader(new FakeStorage(), (_url, method, body) => {
      if (method !== "POST") return { status: 200, json: { reviews: saved } };
      const r = { id: "ask-20261206T100001-aaaa01", doc: "one.md", created: "2026-12-06T10:00:00.000Z", status: "pending", ...body };
      saved.push(r);
      return { status: 201, json: r };
    });
    await open(p, "c-window");
    await p.type(p.$("ask-text"), TEXT);
    await p.press(p.$("ask-more"), "submit");
    await p.type(p.$("ask-name"), "Mara");
    await p.press(p.$("ask-who"), "submit");
    expect(p.sent.filter((s) => s.method === "POST").map((s) => s.body.text)).toEqual([TEXT]);
    await open(p, "c-window");
    expect(p.$("ask-text").value).toBe("");
  });

  it("junk in the tab's storage is ignored", async () => {
    const session = new FakeStorage();
    const p0 = await reader(session);
    await open(p0, "c-window");
    await p0.type(p0.$("ask-text"), TEXT);
    p0.hide();
    const key = session.writes.find((k) => k.includes("cdraft"));
    expect(key, "the draft is kept in this tab's session storage").toBeTruthy();
    session.setItem(key as string, "{not json");
    const p = await reader(session);
    await open(p, "c-window");
    expect(p.$("ask-text").value).toBe("");
  });
});
