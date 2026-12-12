// E2 M4, M5 and P2 M1: the Ask toolbar is placed clear of what it is about, can be reached and left by keyboard,
// and a stray letter typed on the page never fires an action.
import { describe, it, expect } from "vitest";
import { placePop } from "../src/ask-core.js";
import { askPage } from "./ask-page.js";
import { DOC } from "./review-fixtures.js";
import { El } from "./fake-dom.js";

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const box = (p: { left: number; top: number }, w: number, h: number) => rect(p.left, p.top, w, h);

describe("placePop", () => {
  const W = 1440, H = 900, BAR = 64;
  it("sits above a selection when there is room, centred on it, and never over it", () => {
    const sel = rect(400, 400, 300, 24);
    const p = placePop(sel, 420, 44, W, H, BAR, "above");
    expect(p.side).toBe("above");
    expect(p.top).toBe(400 - 8 - 44);
    expect(p.left).toBe(400 + 150 - 210);
    expect(overlaps(box(p, 420, 44), sel)).toBe(false);
  });
  it("flips below when the header leaves no room above, and above when the page bottom leaves none below", () => {
    const high = rect(400, 80, 300, 24);
    const a = placePop(high, 420, 44, W, H, BAR, "above");
    expect(a.side).toBe("below");
    expect(overlaps(box(a, 420, 44), high)).toBe(false);
    const low = rect(400, 870, 300, 24);
    const b = placePop(low, 420, 44, W, H, BAR, "below");
    expect(b.side).toBe("above");
    expect(overlaps(box(b, 420, 44), low)).toBe(false);
  });
  it("is clamped inside the left and right edges, at every width", () => {
    for (const vw of [320, 390, 700, 1100, 1440]) for (const x of [0, vw / 2, vw - 40]) {
      const pw = Math.min(420, vw - 16);
      const p = placePop(rect(x, 300, 40, 20), pw, 44, vw, H, BAR, "above");
      expect(p.left).toBeGreaterThanOrEqual(8);
      expect(p.left + pw).toBeLessThanOrEqual(vw - 8);
    }
  });
  it("with no room on either side it takes the larger one and stays on screen", () => {
    const tall = rect(100, 70, 600, 800);
    const p = placePop(tall, 420, 200, W, H, BAR, "above");
    expect(p.top).toBeGreaterThanOrEqual(BAR);
    expect(p.top + 200).toBeLessThanOrEqual(H);
  });
});

async function page(opts: { name?: string } = {}) {
  const p = await askPage({ src: DOC("doc.md"), handler: (_u, m, body) => (m === "GET" ? { status: 200, json: { reviews: [], answerer: false } } : { status: 201, json: { id: "ask-20261206T000000-abcd", doc: "doc.md", created: "2026-12-06T00:00:00Z", status: "pending", ...body, answer: "none" } }), ...opts });
  (p.document.querySelector(".bar") as El).box = rect(0, 0, 1440, 64);
  p.pop.box = rect(0, 0, 420, 44);
  // Everything a test opens the toolbar from is on screen, below the header.
  for (const e of p.main.querySelectorAll(".ask-rec, summary")) e.box = rect(200, 500, 44, 44);
  return p;
}
const posts = (p: { sent: { method: string }[] }) => p.sent.filter((s) => s.method === "POST");
const key = (el: El, k: string, init: Record<string, unknown> = {}) => el.fire("keydown", { key: k, ...init } as never);
const pos = (p: { pop: El }) => ({ left: parseFloat(String(p.pop.style["--px"])), top: parseFloat(String(p.pop.style["--py"])) });

describe("where the toolbar opens", () => {
  it("from a record's Ask button it opens below the button, not on top of the record (P2 M1, E2 M4)", async () => {
    const p = await page();
    const btn = p.rec("c-window").querySelector(".ask-rec") as El;
    btn.box = rect(200, 500, 44, 44);
    p.rec("c-window").box = rect(180, 300, 900, 250);
    await btn.fire("click");
    const at = box(pos(p), 420, 44);
    expect(at.top).toBe(544 + 8);
    expect(overlaps(at, p.rec("c-window").box as never)).toBe(false);
    expect(p.pop.getAttribute("data-side")).toBe("below");
  });
  it("at the foot of the window it flips above the button", async () => {
    const p = await page();
    const btn = p.rec("c-window").querySelector(".ask-rec") as El;
    btn.box = rect(200, 850, 44, 44);
    await btn.fire("click");
    expect(pos(p).top).toBe(850 - 8 - 44);
    expect(p.pop.getAttribute("data-side")).toBe("above");
  });
  it("on a part of a drawing the composer never covers the part", async () => {
    const p = await page();
    const part = p.rec("ch").querySelector("[data-el]") as El;
    part.box = rect(300, 80, 500, 30);
    p.pop.box = rect(0, 0, 340, 220);
    await key(part, "c");
    expect(p.$("ask-more").hidden).toBe(false);
    expect(overlaps(box(pos(p), 340, 220), part.box as never)).toBe(false);
  });
});

describe("keyboard (E2 M5)", () => {
  // Re-pinned: the toolbar is one verb row on both pages, Simpler, More detail, Comment (ask-client askHtml, lane r4-reading).
  it("opening from the Comment button moves focus into the toolbar; the arrow keys move along its three actions and wrap", async () => {
    const p = await page();
    const btn = await p.openAsk("c-window");
    const slots = p.pop.querySelector(".slots")!.querySelectorAll("button");
    expect(slots.map((b) => b.getAttribute("data-slot"))).toEqual(["simpler", "more-detail", "comment"]);
    expect(p.document.activeElement).toBe(slots[0]);
    // One tab stop: the action in focus.
    expect(slots.map((b) => b.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    for (const [k, at] of [["ArrowRight", 1], ["ArrowRight", 2], ["ArrowRight", 0], ["ArrowLeft", 2], ["Home", 0], ["End", 2]] as const) {
      await key(p.document.activeElement as El, k);
      expect(p.document.activeElement, k).toBe(slots[at]);
      expect(slots.map((b) => b.getAttribute("tabindex")), k).toEqual(slots.map((_b, i) => (i === at ? "0" : "-1")));
    }
    // Escape closes and gives focus back to the button that opened it.
    await key(slots[0]!, "Escape");
    expect(p.pop.hidden).toBe(true);
    expect(p.document.activeElement).toBe(btn);
    expect(posts(p)).toEqual([]);
  });
  it("Escape from the comment box closes it and returns focus to the Ask button, not to the page top", async () => {
    const p = await page();
    const btn = await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    expect(p.document.activeElement).toBe(p.$("ask-text"));
    await key(p.$("ask-text"), "Escape");
    expect(p.pop.hidden).toBe(true);
    expect(p.document.activeElement).toBe(btn);
  });
  it("Tab and Shift+Tab stay on the toolbar and never close it; only Escape does", async () => {
    const p = await page();
    const btn = await p.openAsk("c-window");
    // Re-pinned: three actions now, so Tab goes round them (it stayed on the one before).
    expect(p.document.activeElement).toBe(p.slot("simpler"));
    for (const [shiftKey, at] of [[false, "more-detail"], [false, "comment"], [false, "simpler"], [true, "comment"], [true, "more-detail"]] as const) {
      const e = await key(p.document.activeElement as El, "Tab", { shiftKey });
      expect(e.defaultPrevented).toBe(true);
      expect(p.pop.hidden).toBe(false);
      // Focus never leaves for the end of the page.
      expect(p.document.activeElement).toBe(p.slot(at));
    }
    await key(p.document.activeElement as El, "Escape");
    expect(p.pop.hidden).toBe(true);
    expect(p.document.activeElement).toBe(btn);
  });
  it("in the comment box Tab goes from the text to its buttons and back round, still inside the popup", async () => {
    const p = await page();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Why ten?");
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await key(p.document.activeElement as El, "Tab");
      const a = p.document.activeElement as El;
      expect(p.pop.contains(a)).toBe(true);
      seen.push(a.id || a.textContent);
      if (a === p.$("ask-text")) break;
    }
    // Then the other kinds, then round to the name's Change and back to the text: every control, once.
    // The text, then "Suggest a change", "I need an answer", then Comment: every control, in page order (re-pinned: Suggest a change is new).
    expect(seen[0]).toBe("ask-sg-link");
    expect(seen[1]).toBe("ask-needs");
    expect(seen[2]).toBe("Comment");
    expect(seen.slice(-2)).toEqual(["Change", "ask-text"]);
    expect(new Set(seen).size).toBe(seen.length);
    // The toolbar's action is not showing, so Tab does not land on it.
    expect(seen.filter((s) => s === "Comment")).toHaveLength(1);
    await key(p.$("ask-text"), "Tab", { shiftKey: true });
    expect((p.document.activeElement as El).textContent).toBe("Change");
    expect(p.pop.hidden).toBe(false);
  });
  it("when the server stops answering, 'Check again' can be reached with Tab and pressed", async () => {
    let up = true;
    const p = await askPage({ src: DOC("T"), name: "Mara", handler: (_u, method) => { if (!up) throw new Error("down"); return method === "GET" ? { status: 200, json: { reviews: [], answerer: false } } : { status: 201, json: {} }; } });
    (p.rec("c-window").querySelector(".ask-rec") as El).box = rect(10, 300, 44, 44);
    await p.openAsk("c-window");
    up = false;
    await p.slot("comment").fire("click");
    await p.type(p.$("ask-text"), "Why ten?");
    // A comment the server could not take is kept on the page: the composer closes and says so.
    await p.press(p.$("ask-more"), "submit");
    expect(p.pop.hidden).toBe(true);
    expect(p.getAsks().some((a: { local?: boolean; text: string }) => a.local && a.text === "Why ten?")).toBe(true);
    // Opened again with the server still away, the toolbar offers Check again, reachable with Tab.
    await p.openAsk("c-window");
    const retry = p.$("ask-retry");
    expect(retry.hidden).toBe(false);
    expect(retry.disabled).toBe(false);
    const stops: El[] = [];
    for (let i = 0; i < 6; i++) { await key(p.document.activeElement as El, "Tab"); stops.push(p.document.activeElement as El); }
    expect(stops).toContain(retry);
    up = true;
    await p.press(retry);
    expect(p.pop.hidden).toBe(false);
    expect(p.$("ask-msg").hidden).toBe(true);
  });
  it("Tab is left alone while something on the page is being typed into, toolbar showing or not", async () => {
    const p = await askPage({ src: DOC("T"), name: "Mara", handler: (_u, method) => ({ status: method === "GET" ? 200 : 201, json: method === "GET" ? { reviews: [{ id: "ask-20261206T100001-aaaa01", doc: "doc.md", created: "2026-12-06T10:00:00.000Z", reader: "Mara", lens: "po", kind: "comment", text: "Why?", status: "pending", anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }] } : {} }) });
    await p.rec("c-window").querySelector(".q-reply")!.fire("click");
    const ta = p.rec("c-window").querySelector(".reply-form textarea") as El;
    (p.rec("c-window").querySelector(".ask-rec") as El).box = rect(10, 300, 44, 44);
    await p.openAsk("c-window");
    ta.focus();
    const e = await key(ta, "Tab");
    expect(e.defaultPrevented).toBe(false);
    expect(p.document.activeElement).toBe(ta);
  });
  it("with the toolbar showing for a selection, Tab from the page goes into it and Escape comes back", async () => {
    const p = await page();
    const summary = p.rec("c-window").querySelector("summary") as El;
    summary.focus();
    await p.openAsk("c-window");
    // As after a text selection: the toolbar is up but focus is still in the text.
    summary.focus();
    const e = await key(summary, "Tab");
    expect(e.defaultPrevented).toBe(true);
    expect(p.document.activeElement).toBe(p.slot("simpler"));
    await key(p.slot("simpler"), "Escape");
    expect(p.document.activeElement).toBe(summary);
  });
  it("every action has a name a screen reader can say, and the popup is a labelled group, not a dialog", async () => {
    const p = await page();
    await p.openAsk("c-window");
    // It is not modal and takes no focus of its own: a group holding a toolbar, each with its own name.
    expect(p.pop.getAttribute("role")).toBe("group");
    expect(p.pop.getAttribute("aria-label")).not.toBe(p.pop.querySelector(".slots")!.getAttribute("aria-label"));
    expect(p.pop.getAttribute("aria-label")).toBeTruthy();
    expect(p.pop.querySelector(".slots")!.getAttribute("role")).toBe("toolbar");
    const names = p.pop.querySelector(".slots")!.querySelectorAll("button").map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Ask for simpler wording of this record", "Ask for more detail on this record", "Comment on this record"]);
    // The visible word is in the name, so voice control can find the button by what it shows.
    p.pop.querySelector(".slots")!.querySelectorAll("button").forEach((b) => expect(b.getAttribute("aria-label")!.toLowerCase()).toContain(b.textContent.toLowerCase().split(" ")[0]!));
  });
});

describe("single-letter shortcuts", () => {
  it("a letter typed on the page fires nothing while the toolbar is open (E2 M5)", async () => {
    const p = await page();
    await p.openAsk("c-window");
    for (const from of [p.document.body, p.main, p.rec("c-window").querySelector("summary") as El]) for (const k of ["e", "d", "v", "c", "m"]) await key(from, k);
    await p.idle();
    expect(posts(p)).toEqual([]);
    expect(p.$("ask-more").hidden).toBe(true);
  });
  it("no letter fires from an input or the comment box", async () => {
    const p = await page();
    await p.openAsk("c-window");
    await p.slot("comment").fire("click");
    for (const k of ["e", "d", "v", "c", "m", "a"]) await key(p.$("ask-text"), k);
    await p.idle();
    expect(posts(p)).toEqual([]);
    expect(p.$("ask-more").hidden).toBe(false);
  });
  // Re-pinned: d is More detail's own key now (s is Simpler's), each one press that files the ask and closes the toolbar.
  it("with focus in the toolbar, c opens the comment box, s and d file their one-click ask, and e, v, m do nothing", async () => {
    for (const [k, kind] of [["s", "simpler"], ["d", "more-detail"]] as const) {
      const q = await page();
      await q.openAsk("c-window");
      await key(q.slot("comment"), k);
      await q.idle();
      expect(posts(q).map((x) => [(x as unknown as { url: string }).url, (x as unknown as { body: { kind: string } }).body.kind])).toEqual([["/reviews", kind]]);
      expect(q.pop.hidden).toBe(true);
    }
    const p = await page();
    await p.openAsk("c-window");
    for (const k of ["e", "v", "m"]) await key(p.slot("comment"), k);
    await p.idle();
    expect(posts(p)).toEqual([]);
    expect(p.$("ask-more").hidden).toBe(true);
    await key(p.slot("comment"), "c");
    expect(p.$("ask-more").hidden).toBe(false);
    expect(p.$("ask-label").textContent).toBe("Your comment");
  });
  it("a modified key (Cmd+E, Ctrl+C) is left to the browser even in the toolbar", async () => {
    const p = await page();
    await p.openAsk("c-window");
    await key(p.slot("comment"), "e", { metaKey: true });
    await key(p.slot("comment"), "c", { ctrlKey: true });
    await p.idle();
    expect(posts(p)).toEqual([]);
    expect(p.$("ask-more").hidden).toBe(true);
  });
});
