// P2 M2: the "N asks" list must not live in the header. It opens as a panel of its own (a bottom sheet on a phone),
// and each row says who, when, what it is about and its status.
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
async function boot(extra: (dir: string) => void = () => {}, opts: { author?: boolean } = {}) {
  const dir = folder(["one.md"]);
  put(dir, `${id(1)}.json`, raw(id(1), { created: at(10, 0).toISOString(), reader: "Mara", text: "Why ten minutes?", anchor: { recordId: "c-window", quote: "ten minutes", prefix: "lasts ", suffix: ".", scope: "term", recordHash: "" } }));
  put(dir, `${id(2)}.json`, raw(id(2), { created: at(11, 30).toISOString(), reader: "Jonas", text: "Is this the on-sale week?", anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element: "27 Oct" } }));
  put(dir, `${id(3)}.json`, raw(id(3), { created: at(12, 0).toISOString(), reader: "Priya", text: "Fixed in the text.", status: "resolved" }));
  put(dir, `${id(4)}.json`, raw(id(4), { created: at(12, 5).toISOString(), reader: "Priya", kind: "research", text: "Look at other vendors" }));
  extra(dir);
  const server = await startServer({ file: join(dir, "one.md"), port: 0 });
  servers.push(server);
  const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, now: at(14, 0).getTime(), ...opts });
  const btn = p.$("asks-btn"), panel = p.$("asks-panel"), list = p.$("asks-list");
  const rows = () => list.children;
  return { ...p, dir, btn, panel, list, rows };
}
const key = (el: El, k: string) => el.fire("keydown", { key: k } as never);

describe("the asks list is a panel, not part of the header (P2 M2)", () => {
  it("the header holds only a button: the list is outside it, hidden until asked for", async () => {
    const p = await boot();
    const bar = p.document.querySelector(".bar")!;
    // The Menu is the floating launcher, outside the bar: the asks button is in it, the list and panel are in neither.
    const menu = p.$("more");
    expect(bar.contains(menu)).toBe(false);
    expect(menu.contains(p.btn)).toBe(true);
    expect(bar.contains(p.list)).toBe(false);
    expect(bar.contains(p.panel)).toBe(false);
    expect(menu.contains(p.list)).toBe(false);
    expect(menu.querySelectorAll("ol").map((o) => o.id)).toEqual(["jump-list"]);
    expect(p.panel.hidden).toBe(true);
    expect(p.btn.getAttribute("aria-expanded")).toBe("false");
    expect(p.btn.getAttribute("aria-controls")).toBe("asks-panel");
    // Re-pinned: the Menu is grouped now (Feedback, Doc, View); the asks button is in the first group, after Record.
    expect(p.document.querySelector(".tools")!.children.map((c) => c.id)).toEqual(["cm-chip"]);
    expect(p.document.querySelector("#more-pop")!.children.map((c) => [c.id, c.children.map((k) => k.id).filter(Boolean)])).toEqual([["mg-feedback", ["mi-record", "asks-btn"]], ["mg-doc", ["share", "jump"]], ["mg-view", ["theme"]]]);
  });
  it("the button counts what is still open, and opens the panel", async () => {
    const p = await boot();
    expect(p.btn.textContent).toBe("3 comments");
    await p.btn.fire("click");
    expect(p.panel.hidden).toBe(false);
    expect(p.btn.getAttribute("aria-expanded")).toBe("true");
    expect(p.panel.getAttribute("role")).toBe("dialog");
    expect(p.panel.getAttribute("aria-label")).toBeTruthy();
    expect(p.document.activeElement).toBe(p.panel);
    await p.btn.fire("click");
    expect(p.panel.hidden).toBe(true);
  });
  it("each row shows the author, the time, what it is anchored to, the words and the status", async () => {
    const p = await boot();
    await p.btn.fire("click");
    // Document order: the three on c-window by when they were written, then the one on the chart.
    const [quote, done, research, bar] = p.rows();
    expect(quote!.querySelector(".ai-by")!.textContent).toBe("Mara");
    expect(quote!.querySelector("time")!.textContent).toBe("Dec 6, 10:00 · 4 h ago");
    expect(quote!.querySelector(".ai-quote")!.textContent).toBe("ten minutes");
    expect(quote!.querySelector(".ai-text")!.textContent).toBe("Why ten minutes?");
    expect(quote!.querySelector(".status")!.textContent).toBe("Open");
    // A comment on a part of a drawing carries the part as a chip.
    expect(bar!.querySelector(".ai-chip")!.textContent).toBe("Bar · 27 Oct: 31 orders");
    expect(bar!.querySelector(".ai-by")!.textContent).toBe("Jonas");
    expect(done!.querySelector(".status")!.textContent).toBe("Resolved");
    expect(done!.getAttribute("data-state")).toBe("resolved");
    // An ask an older page saved (a research stub) still lists, by its kind, as open: the page draws no answer.
    expect(research!.querySelector(".ai-what")!.textContent).toContain("research");
    expect(research!.querySelector(".status")!.textContent).toBe("Open");
  });
  it("Escape closes the panel and gives focus back to its button", async () => {
    const p = await boot();
    await p.btn.fire("click");
    await key(p.panel, "Escape");
    expect(p.panel.hidden).toBe(true);
    expect(p.btn.getAttribute("aria-expanded")).toBe("false");
    expect(p.document.activeElement).toBe(p.btn);
    // Wherever focus is, Escape closes it.
    await p.btn.fire("click");
    await key(p.document.body, "Escape");
    expect(p.panel.hidden).toBe(true);
  });
  it("the Close button and a press outside close it too; a press inside does not", async () => {
    const p = await boot();
    await p.btn.fire("click");
    await p.rows()[0]!.fire("pointerdown");
    expect(p.panel.hidden).toBe(false);
    await p.main.fire("pointerdown");
    expect(p.panel.hidden).toBe(true);
    await p.btn.fire("click");
    await p.panel.querySelector(".ap-close")!.fire("click");
    expect(p.panel.hidden).toBe(true);
  });
  // Re-pinned: the sheet is where a thread is read and answered now. The first tap opens the card in the sheet; a tap on
  // the open card closes the sheet and goes to its place in the page.
  it("on a phone, the first tap on a row opens its card in the sheet; a tap on the open card goes to its place and closes the sheet", async () => {
    const p = await boot();
    p.view.innerWidth = 390;
    await p.btn.fire("click");
    await p.rows()[0]!.querySelector("a")!.fire("click");
    expect(p.panel.hidden).toBe(false);
    expect(p.rows()[0]!.hasAttribute("data-cur")).toBe(true);
    expect(p.rows()[0]!.querySelector("a")!.getAttribute("aria-current")).toBe("true");
    await p.rows()[0]!.querySelector("a")!.fire("click");
    expect(p.panel.hidden).toBe(true);
    const card = p.document.getElementById(`q-${id(1)}`)!;
    expect(p.document.activeElement).toBe(card);
    expect(card.scrolled).toHaveLength(1);
  });
  // Re-pinned: a reader with ten comments or fewer gets a plain list (asksPlain); the tabs are the author's, or come past
  // ten. The counts moved out of the words into a badge, and the name a screen reader hears carries the number.
  it("a reader with a few comments gets a plain list, no tabs: every thread, resolved ones too", async () => {
    const p = await boot();
    await p.btn.fire("click");
    expect(p.$("asks-filter").hidden).toBe(true);
    expect(p.rows().filter((li) => !li.hidden)).toHaveLength(4);
    expect(p.btn.textContent).toBe("3 comments");
  });
  it("the author's panel opens on what is open; Resolved and All are one press away, each with its count (P3: resolved threads pile up)", async () => {
    const p = await boot(() => {}, { author: true });
    await p.btn.fire("click");
    const f = (name: string) => p.$("asks-filter").querySelectorAll("button").find((b) => b.getAttribute("data-f") === name)!;
    const shown = () => p.rows().filter((li) => !li.hidden).map((li) => li.querySelector(".ai-by")!.textContent);
    expect(p.$("asks-filter").hidden).toBe(false);
    expect(p.$("asks-filter").querySelectorAll("button").filter((b) => !b.hidden).map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-pressed")])).toEqual([["Needs action, 3", "true"], ["FYI, 0", "false"], ["Resolved, 1", "false"], ["All, 4", "false"]]);
    expect(f("open").querySelector(".ap-n")!.textContent).toBe("3");
    expect(f("fyi").querySelector(".ap-n")).toBeNull();
    // Text changed is a tab only while a thread's text has changed under it.
    expect(f("changed").hidden).toBe(true);
    expect(shown()).toEqual(["Mara", "Priya", "Jonas"]);
    await f("resolved").fire("click");
    expect(shown()).toEqual(["Priya"]);
    expect(p.rows().filter((li) => !li.hidden)[0]!.querySelector(".status")!.textContent).toBe("Resolved");
    expect(f("resolved").getAttribute("aria-pressed")).toBe("true");
    await f("all").fire("click");
    expect(shown()).toHaveLength(4);
    // Resolving one in the page moves it between the lists without a reload; the filter stays where it was put.
    await f("open").fire("click");
    await p.press(p.rec("c-window").querySelector(".q-resolve")!);
    expect(shown()).toEqual(["Priya", "Jonas"]);
    expect(f("open").getAttribute("aria-label")).toBe("Needs action, 2");
    expect(p.btn.textContent).toBe("2 open comments");
  });
  it("with everything resolved the author's Open list says so instead of looking empty; a reader's plain list shows the thread", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${id(3)}.json`, raw(id(3), { status: "resolved" }));
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const p = await askPage({ src: DOC("one.md"), base, author: true });
    expect(p.$("asks-btn").textContent).toBe("Comments");
    await p.$("asks-btn").fire("click");
    expect(p.$("asks-empty").hidden).toBe(false);
    expect(p.$("asks-empty").textContent).toBe("Nothing open. 1 resolved.");
    const r = await askPage({ src: DOC("one.md"), base });
    expect(r.$("asks-btn").textContent).toBe("Comments");
    await r.$("asks-btn").fire("click");
    expect(r.$("asks-empty").hidden).toBe(true);
    expect(r.$("asks-list").children.filter((li) => !li.hidden)).toHaveLength(1);
  });
  it("with nothing saved there is no button at all", async () => {
    const dir = folder(["one.md"]);
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
    expect(p.$("asks-btn").hidden).toBe(true);
    expect(p.$("asks-panel").hidden).toBe(true);
  });
  it("the panel is told where the header ends, so it opens under it and never over Jump to or Dark", async () => {
    const p = await boot();
    (p.document.querySelector(".bar") as El).box = { left: 0, top: 0, right: 1440, bottom: 65, width: 1440, height: 65 };
    await p.btn.fire("click");
    expect(p.panel.style["--ap-top"]).toBe("65px");
  });
});
