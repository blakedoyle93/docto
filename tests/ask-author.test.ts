// P2 M4: a comment says who wrote it and when, and so does every reply. The reader gives a name once;
// it is remembered under the brand's storage prefix and never filled in silently.
import { describe, it, expect, afterEach } from "vitest";
import type { Server } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { fmtWhen } from "../src/ask-core.js";
import { STORAGE_PREFIX } from "../src/brand.js";
import { askPage } from "./ask-page.js";
import { DOC, folder, put, raw } from "./review-fixtures.js";

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
async function boot() {
  const dir = folder(["one.md"]);
  const server = await startServer({ file: join(dir, "one.md"), port: 0, answerer: null });
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const saved = () => readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")).sort().map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8")));
  return { dir, base, saved };
}
// Local times, so the test reads the same in any time zone.
const at = (h: number, m: number, day = 6) => new Date(2026, 11, day, h, m, 0);
const KEY = `${STORAGE_PREFIX}-name`;

describe("fmtWhen", () => {
  const now = at(16, 2).getTime();
  it("writes the time as 'Dec 6, 14:02' and how long ago", () => {
    expect(fmtWhen(at(14, 2).toISOString(), now)).toEqual({ abs: "Dec 6, 14:02", rel: "2 h ago" });
    expect(fmtWhen(at(9, 5).toISOString(), now)!.abs).toBe("Dec 6, 09:05");
    expect(fmtWhen(at(16, 1, 6).toISOString(), now)!.rel).toBe("1 min ago");
    expect(fmtWhen(at(16, 2).toISOString(), now)!.rel).toBe("just now");
    expect(fmtWhen(at(16, 2, 5).toISOString(), now)!.rel).toBe("1 day ago");
    expect(fmtWhen(at(16, 2, 1).toISOString(), now)!.rel).toBe("5 days ago");
    expect(fmtWhen(new Date(2026, 8, 6, 12, 0).toISOString(), now)!.rel).toBe("3 months ago");
  });
  it("adds the year when it is not this year, treats a clock ahead of ours as now, and gives nothing for no date", () => {
    expect(fmtWhen(new Date(2025, 0, 3, 8, 30).toISOString(), now)).toEqual({ abs: "Jan 3 2025, 08:30", rel: "1 year ago" });
    expect(fmtWhen(at(17, 0).toISOString(), now)!.rel).toBe("just now");
    expect(fmtWhen("", now)).toBeNull();
    expect(fmtWhen("not a date", now)).toBeNull();
  });
});

describe("the reader's name", () => {
  it("a first comment asks for a name before anything is sent, then sends it and remembers it", async () => {
    const t = await boot();
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "" });
    await p.compose("c-window", "Why ten minutes?");
    // Nothing went out without a name.
    expect(p.sent.filter((s) => s.method === "POST")).toEqual([]);
    expect(p.$("ask-who").hidden).toBe(false);
    expect(p.$("ask-more").hidden).toBe(true);
    await p.type(p.$("ask-name"), "  Priya Nair ");
    await p.press(p.$("ask-who"), "submit");
    expect(t.saved()).toHaveLength(1);
    expect(t.saved()[0]).toMatchObject({ reader: "Priya Nair", text: "Why ten minutes?", kind: "comment" });
    expect(p.local.get(KEY)).toBe("Priya Nair");
    // The second comment goes straight out under the same name.
    await p.compose("c-window", "And who chose it?");
    expect(p.$("ask-who").hidden).toBe(true);
    expect(t.saved().map((r) => r.reader)).toEqual(["Priya Nair", "Priya Nair"]);
  });
  it("a one-click ask (Explain) asks for the name the first time too", async () => {
    const t = await boot();
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "" });
    await p.openAsk("c-window");
    await p.press(p.slot("clarify"));
    expect(p.sent.filter((s) => s.method === "POST")).toEqual([]);
    await p.type(p.$("ask-name"), "Priya");
    await p.press(p.$("ask-who"), "submit");
    expect(t.saved()[0]).toMatchObject({ reader: "Priya", kind: "simplify" });
  });
  it("an empty name is not accepted", async () => {
    const t = await boot();
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "" });
    await p.compose("c-window", "Why?");
    await p.type(p.$("ask-name"), "   ");
    expect(p.$("ask-who").querySelector(".go")!.disabled).toBe(true);
    await p.press(p.$("ask-who"), "submit");
    expect(p.sent.filter((s) => s.method === "POST")).toEqual([]);
  });
  it("a remembered name is shown in the composer and can be changed there", async () => {
    const t = await boot();
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "Mara" });
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    expect(p.$("ask-as").textContent).toContain("Posting as Mara");
    await p.type(p.$("ask-text"), "Half written");
    await p.$("ask-as").querySelector("button")!.fire("click");
    expect(p.$("ask-who").hidden).toBe(false);
    expect(p.$("ask-name").value).toBe("Mara");
    await p.type(p.$("ask-name"), "Mara Okafor");
    await p.press(p.$("ask-who"), "submit");
    // Back in the composer with the text intact; nothing sent by changing the name.
    expect(p.$("ask-more").hidden).toBe(false);
    expect(p.$("ask-text").value).toBe("Half written");
    expect(p.sent.filter((s) => s.method === "POST")).toEqual([]);
    expect(p.local.get(KEY)).toBe("Mara Okafor");
  });
  it("storage that throws does not stop a comment: the name is asked and used", async () => {
    const t = await boot();
    const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
    const p = await askPage({ src: DOC("one.md"), base: t.base, local: broken as never });
    await p.compose("c-window", "Why?");
    await p.type(p.$("ask-name"), "Priya");
    await p.press(p.$("ask-who"), "submit");
    expect(t.saved()[0].reader).toBe("Priya");
  });
});

describe("who and when on a comment and its replies", () => {
  it("the card shows the author, the time as 'Dec 6, 14:02' and how long ago", async () => {
    const t = await boot();
    put(t.dir, "ask-20261206T140200-aaaa01.json", raw("ask-20261206T140200-aaaa01", { created: at(14, 2).toISOString(), reader: "Jonas Weber" }));
    const p = await askPage({ src: DOC("one.md"), base: t.base, now: at(16, 2).getTime() });
    const card = p.rec("c-window").querySelector(".query")!;
    expect(card.querySelector(".q-by")!.textContent).toBe("Jonas Weber");
    const when = card.querySelector("time.q-when")!;
    expect(when.textContent).toBe("Dec 6, 14:02 · 2 h ago");
    expect(when.getAttribute("datetime")).toBe(at(14, 2).toISOString());
    expect(card.getAttribute("aria-label")).toContain("by Jonas Weber");
  });
  it("a review with no author or no date says so instead of leaving a gap", async () => {
    const t = await boot();
    put(t.dir, "ask-20261206T140200-aaaa01.json", raw("ask-20261206T140200-aaaa01", { created: "", reader: "" }));
    const p = await askPage({ src: DOC("one.md"), base: t.base });
    const card = p.rec("c-window").querySelector(".query")!;
    expect(card.querySelector(".q-by")!.textContent).toBe("No name");
    expect(card.querySelector("time.q-when")).toBeNull();
  });
  it("a reply is sent under the reader's name and shows name and time", async () => {
    const t = await boot();
    put(t.dir, "ask-20261206T140200-aaaa01.json", raw("ask-20261206T140200-aaaa01", { created: at(14, 2).toISOString(), replies: [{ ts: at(15, 2).toISOString(), by: "Blake", text: "The bank sets it." }] }));
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "Mara", now: at(16, 2).getTime() });
    const first = p.rec("c-window").querySelector(".qreply")!;
    expect(first.querySelector(".q-by")!.textContent).toBe("Blake");
    expect(first.querySelector("time")!.textContent).toBe("Dec 6, 15:02 · 1 h ago");
    expect(first.querySelector(".qreply-t")!.textContent).toBe("The bank sets it.");
    await p.rec("c-window").querySelector(".q-reply")!.fire("click");
    const form = p.rec("c-window").querySelector(".reply-form")!;
    await p.type(form.querySelector("textarea")!, "Thanks");
    await p.press(form, "submit");
    expect(t.saved()[0].replies.map((r: { by: string; text: string }) => [r.by, r.text])).toEqual([["Blake", "The bank sets it."], ["Mara", "Thanks"]]);
    expect(p.rec("c-window").querySelectorAll(".qreply .q-by").map((e) => e.textContent)).toEqual(["Blake", "Mara"]);
  });
  it("a first-time reader replying is asked for a name in the reply form", async () => {
    const t = await boot();
    put(t.dir, "ask-20261206T140200-aaaa01.json", raw("ask-20261206T140200-aaaa01"));
    const p = await askPage({ src: DOC("one.md"), base: t.base, name: "" });
    await p.rec("c-window").querySelector(".q-reply")!.fire("click");
    const form = p.rec("c-window").querySelector(".reply-form")!;
    const name = form.querySelector("input")!;
    await p.type(form.querySelector("textarea")!, "Agreed");
    expect(form.querySelector(".go")!.disabled).toBe(true);
    await p.type(name, "Priya");
    expect(form.querySelector(".go")!.disabled).toBe(false);
    await p.press(form, "submit");
    expect(t.saved()[0].replies[0]).toMatchObject({ by: "Priya", text: "Agreed" });
    expect(p.local.get(KEY)).toBe("Priya");
  });
});
