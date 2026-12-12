// Behaviour of the client scripts: they are executed against a small fake DOM, not grepped.
import { describe, it, expect } from "vitest";
import { TRAIL_SCRIPT } from "../src/decisions-view.js";
import { authorScript } from "../src/author-client.js";
import { walkScript } from "../src/walkthrough-client.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { STORE_JS } from "../src/store-client.js";
import { Doc, El, FakeStorage, h } from "./fake-dom.js";

function trailPage(hash = "#lens=eng", reduced = false) {
  const document = new Doc();
  const btn = h("button", { id: "why-btn", "aria-pressed": "false" }, "Why we chose this", h("span", { class: "why-c" }, "2"));
  const main = h("main", { id: "doc", "data-lens": "eng" },
    h("div", { id: "rec-d-a" }, h("a", { class: "chg", href: "#trail:d-b", "data-goto": "trail:d-b" }, "Changed 5 Dec")));
  const strip = h("a", { id: "dstrip", href: "#trail", "data-goto": "trail" }, h("b", {}, "2 decisions since this doc."));
  const trail = h("section", { id: "trail" },
    h("ol", {}, h("li", { id: "trail:d-a" }, h("a", { href: "#d-a", "data-jump": "d-a" }, "Hold ten")), h("li", { id: "trail:d-b" }, "Hold fifteen")));
  const why = h("section", { id: "why" },
    h("ol", {}, h("li", { id: "why:d-b" }, h("div", { class: "body" }, h("a", { href: "#c1" }, "the claim")), h("a", { href: "#why:d-a", "data-goto": "why:d-a" }, "replaces")), h("li", { id: "why:d-a" }, "Old")));
  why.hidden = true;
  document.body.append(btn, strip, main, trail, why);
  const location = { hash, pathname: "/d.html", search: "" };
  const replaced: string[] = [];
  const history = { replaceState: (_s: unknown, _t: string, url: string) => { replaced.push(url); } };
  const flashed: string[] = [];
  const scrolls: unknown[] = [];
  const timers: (() => void)[] = [];
  const said: string[] = [];
  const api = new Function("document", "main", "location", "history", "reducedMotion", "flashRecord", "scrollTo", "setTimeout", "say",
    `${TRAIL_SCRIPT}\nreturn {setWhy,trailGo,trailSync,whyOn};`)(
    document, main, location, history, () => reduced, (id: string) => { flashed.push(id); }, (o: unknown) => { scrolls.push(o); }, (fn: () => void) => { timers.push(fn); }, (t: string) => { said.push(t); },
  ) as { setWhy: (on: boolean, keepHash?: boolean) => void; trailGo: (id: string) => void; trailSync: () => void; whyOn: () => boolean };
  const get = (id: string) => document.getElementById(id) as El;
  return { document, main, btn, why, trail, location, replaced, flashed, scrolls, timers, said, get, ...api };
}

describe("setWhy", () => {
  it("shows the Why view, flips the button and rewrites the hash without a hashchange", () => {
    const p = trailPage();
    p.setWhy(true);
    expect(p.whyOn()).toBe(true);
    expect(p.document.body.classList.contains("view-why")).toBe(true);
    expect(p.why.hidden).toBe(false);
    expect(p.btn.getAttribute("aria-pressed")).toBe("true");
    expect(p.btn.firstChild?.textContent).toBe("Back to the doc");
    expect(p.btn.querySelector(".why-c")?.textContent).toBe("2");
    // One view: the address names the Why view and nothing else (no lens).
    expect(p.replaced).toEqual(["#view=why"]);
    p.setWhy(false);
    expect(p.whyOn()).toBe(false);
    expect(p.why.hidden).toBe(true);
    expect(p.btn.getAttribute("aria-pressed")).toBe("false");
    expect(p.btn.firstChild?.textContent).toBe("Why we chose this");
    // Leaving the Why view clears the hash: the address is the page's own path again.
    expect(p.replaced).toEqual(["#view=why", "/d.html"]);
    // The doc was never rebuilt: it is the same node with the same children.
    expect(p.main.children).toHaveLength(1);
  });
  it("keepHash leaves the address alone", () => {
    const p = trailPage();
    p.setWhy(true, true);
    expect(p.whyOn()).toBe(true);
    expect(p.replaced).toEqual([]);
  });
  it("trailSync follows the hash, and only an exact view=why turns it on", () => {
    const p = trailPage("#lens=po&view=why");
    p.trailSync();
    expect(p.whyOn()).toBe(true);
    expect(p.replaced).toEqual([]);
    for (const hash of ["#lens=po", "#lens=po&view=whyever", "#preview=why", ""]) {
      p.location.hash = hash;
      p.trailSync();
      expect(p.whyOn(), hash).toBe(false);
    }
    p.location.hash = "#view=why&lens=po";
    p.trailSync();
    expect(p.whyOn()).toBe(true);
  });
  it("the button toggles it and scrolls to the top", async () => {
    const p = trailPage();
    await p.btn.fire("click");
    expect(p.whyOn()).toBe(true);
    expect(p.scrolls).toEqual([{ top: 0 }]);
    expect(p.said).toEqual(["Showing why we chose this"]);
    await p.btn.fire("click");
    expect(p.whyOn()).toBe(false);
    expect(p.said[1]).toBe("Back to the doc");
  });
});

describe("trailGo", () => {
  it("scrolls a trail row to the centre and flashes it, then clears the flash", () => {
    const p = trailPage();
    p.trailGo("trail:d-b");
    const row = p.get("trail:d-b");
    expect(row.scrolled).toEqual([{ behavior: "smooth", block: "center" }]);
    expect(row.classList.contains("flash")).toBe(true);
    expect(p.timers).toHaveLength(1);
    p.timers[0]!();
    expect(row.classList.contains("flash")).toBe(false);
  });
  it("scrolls the trail section to the start and does not flash it", () => {
    const p = trailPage();
    p.trailGo("trail");
    expect(p.trail.scrolled).toEqual([{ behavior: "smooth", block: "start" }]);
    expect(p.trail.classList.contains("flash")).toBe(false);
    expect(p.timers).toEqual([]);
  });
  it("does not animate when the reader asked for reduced motion", () => {
    const p = trailPage("#lens=eng", true);
    p.trailGo("trail:d-a");
    expect(p.get("trail:d-a").scrolled).toEqual([{ behavior: "auto", block: "center" }]);
  });
  it("leaves the Why view for a target outside it, stays for a target inside it", () => {
    const p = trailPage();
    p.setWhy(true);
    p.trailGo("why:d-a");
    expect(p.whyOn()).toBe(true);
    expect(p.get("why:d-a").classList.contains("flash")).toBe(true);
    p.trailGo("trail:d-b");
    expect(p.whyOn()).toBe(false);
    expect(p.why.hidden).toBe(true);
  });
  it("ignores an id that is not on the page", () => {
    const p = trailPage();
    p.setWhy(true);
    expect(() => p.trailGo("trail:nope")).not.toThrow();
    expect(p.whyOn()).toBe(true);
    expect(p.timers).toEqual([]);
  });
  it("a click on the strip or a Changed chip goes there without changing the hash", async () => {
    const p = trailPage();
    const e = await p.get("dstrip").querySelector("b")!.fire("click");
    expect(e.defaultPrevented).toBe(true);
    expect(p.trail.scrolled).toHaveLength(1);
    const chip = await p.main.querySelector(".chg")!.fire("click");
    expect(chip.defaultPrevented).toBe(true);
    expect(p.get("trail:d-b").classList.contains("flash")).toBe(true);
    expect(p.replaced).toEqual([]);
  });
  it("a modified click is left to the browser", async () => {
    const p = trailPage();
    for (const mod of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
      const e = await p.get("dstrip").fire("click", mod);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(p.trail.scrolled).toEqual([]);
  });
  it("a record link in the trail or the Why view closes Why and flashes the record", async () => {
    const p = trailPage();
    p.setWhy(true);
    const e = await p.why.querySelector(".body a")!.fire("click");
    expect(e.defaultPrevented).toBe(true);
    expect(p.whyOn()).toBe(false);
    expect(p.flashed).toEqual(["c1"]);
    await p.trail.querySelector("a")!.fire("click");
    expect(p.flashed).toEqual(["c1", "d-a"]);
  });
});

interface Sent { op: string; args: Record<string, string>; dry: boolean; base?: string }

function authorPage(reply: (s: Sent) => { status?: number; body: Record<string, unknown> } = () => ({ body: { ok: true, diff: "+:::decision{id=x}\n-old" } }), stored: Record<string, string> = { "docto-who": "Tess" }) {
  const document = new Doc();
  document.head.append(h("meta", { name: "docto-author", content: "tok" }), h("meta", { name: "docto-base", content: "base1" }));
  const decisions = [{ id: "d-a", title: "Hold ten", date: "2026-12-03" }, { id: "d-x", title: "<img src=x onerror=alert(1)>" }];
  const trail = h("section", { id: "trail", "data-decisions": JSON.stringify(decisions) });
  const main = h("main", { id: "doc" });
  document.body.append(main, trail);
  const sent: Sent[] = [];
  const headers: Record<string, string>[] = [];
  const store = new FakeStorage(stored);
  const localStorage = store;
  let reloads = 0;
  const location = { reload: () => { reloads++; } };
  const fetch = async (_url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    const s = (init?.body ? JSON.parse(init.body) : {}) as Sent;
    // The author page asks for other things as it loads (its own page for the swap baseline, held comments): only edits are the trail's.
    if (typeof s.op !== "string") return { ok: false, status: 404, json: async () => ({}) };
    sent.push(s);
    headers.push(init?.headers ?? {});
    const r = reply(s);
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.body };
  };
  const api = new Function("document", "localStorage", "location", "fetch", "main", `${STORE_JS}${walkScript()}${authorScript()}\nreturn {auQuickLog,authorWire};`)(
    document, localStorage, location, fetch, main,
  ) as { auQuickLog: (t: El) => El; authorWire: () => void };
  api.authorWire();
  const form = trail.querySelector("form") as El;
  const [what, link, who, when] = form.querySelectorAll("input") as [El, El, El, El];
  const [kind, sup] = form.querySelectorAll("select") as [El, El];
  const det = form.querySelector("em") as El;
  const buttons = form.querySelectorAll("button");
  const button = (text: string) => buttons.find((b) => b.textContent === text) as El;
  const type = async (el: El, v: string) => { el.value = v; await el.fire("input"); };
  const pick = async (el: El, v: string) => { el.value = v; await el.fire("change"); };
  const submit = () => form.fire("submit");
  return { api, document, trail, form, what, link, who, when, kind, sup, det, button, type, pick, submit, sent, headers, store, reloads: () => reloads };
}

describe("localStorage keys: docto-* only", () => {
  const lsGet = (store: FakeStorage) => new Function("localStorage", `${STORE_JS}\nreturn lsGet;`)(store) as (k: string) => string | null;

  it("the remembered name under docto-who fills the quick-log", () => {
    const p = authorPage(undefined, { "docto-who": "Priya" });
    expect(p.who.value).toBe("Priya");
    expect(p.store.writes).toEqual([]);
  });

  it("reads exactly the key asked for: no other prefix, no copy, no removal", () => {
    const store = new FakeStorage({ "other-who": "Tess", "other-depth:My doc": "{}" });
    expect(lsGet(store)("docto-who")).toBeNull();
    expect(lsGet(store)("docto-depth:My doc")).toBeNull();
    expect(store.reads).toEqual(["docto-who", "docto-depth:My doc"]);
    expect(store.writes).toEqual([]);
    expect(store.keys().sort()).toEqual(["other-depth:My doc", "other-who"]);
  });

  it("survives a storage that throws", () => {
    const broken = { getItem: () => { throw new Error("denied"); } } as unknown as FakeStorage;
    expect(lsGet(broken)("docto-who")).toBeNull();
  });

  it("the built page reads storage through the helper, defined once", () => {
    const html = renderDoc(parseDoc("---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n", "x.md").doc, { token: "t", base: "b" });
    expect(html.match(/function lsGet\(/g)).toHaveLength(1);
    // One view: no level is kept, so no depth key is read.
    expect(html).not.toContain("docto-depth:");
    expect(html).toContain('lsGet("docto-who")');
    expect(html).toContain('<meta name="docto-author" content="t"><meta name="docto-base" content="b">');
    expect(html).not.toContain("removeItem(old)");
  });
});

describe("auQuickLog", () => {
  it("is wired into the trail once, with the name remembered and the decisions to supersede as plain text", () => {
    const p = authorPage();
    expect(p.trail.querySelectorAll("form")).toHaveLength(1);
    p.api.authorWire();
    expect(p.trail.querySelectorAll("form")).toHaveLength(1);
    expect(p.who.value).toBe("Tess");
    expect(p.when.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const opts = p.sup.children;
    expect(opts.map((o) => o.getAttribute("value"))).toEqual(["", "d-a", "d-x"]);
    expect(opts[1]?.textContent).toBe("2026-12-03: Hold ten");
    // A hostile title is text in an option, never markup.
    expect(opts[2]?.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(opts[2]?.children).toEqual([]);
  });
  it("a verbal note sends no source and no url", async () => {
    const p = authorPage();
    expect(p.kind.value).toBe("");
    expect(p.det.textContent).toBe("Verbal note");
    await p.type(p.what, "  Pilot starts Monday.  ");
    p.when.value = "2026-12-06";
    await p.submit();
    expect(p.sent).toEqual([{ op: "log-decision", args: { text: "Pilot starts Monday.", by: "Tess", date: "2026-12-06" }, dry: true, base: "base1" }]);
    expect(p.headers[0]).toMatchObject({ "x-docto-author": "tok" });
  });
  it("a known link sets the kind and sends it with the url", async () => {
    const p = authorPage();
    await p.type(p.what, "Hold fifteen.");
    await p.type(p.link, " https://acme.slack.com/archives/C1/p2 ");
    expect(p.kind.value).toBe("slack");
    expect(p.det.textContent).toBe("Slack link");
    await p.pick(p.sup, "d-a");
    await p.submit();
    expect(p.sent[0]?.args).toMatchObject({ source: "slack", url: "https://acme.slack.com/archives/C1/p2", supersedes: "d-a" });
  });
  it("changing the link to an unknown host clears the detected kind: no source goes with it", async () => {
    const p = authorPage();
    await p.type(p.what, "Hold fifteen.");
    await p.type(p.link, "https://acme.slack.com/archives/C1/p2");
    expect(p.kind.value).toBe("slack");
    await p.type(p.link, "https://example.com/some/page");
    expect(p.kind.value).toBe("");
    expect(p.det.textContent).toBe("Link, pick the kind");
    await p.submit();
    const args = p.sent[0]?.args ?? {};
    expect(args.url).toBe("https://example.com/some/page");
    expect("source" in args).toBe(false);
    // Clearing the link goes back to a verbal note, still with no source sent.
    await p.type(p.link, "");
    expect(p.det.textContent).toBe("Verbal note");
    await p.submit();
    expect(p.sent[1]?.args).toEqual({ text: "Hold fifteen.", by: "Tess", date: p.when.value });
  });
  it("an explicit pick is sent, survives a new link, and Auto hands control back to the link", async () => {
    const p = authorPage();
    await p.type(p.what, "Agreed in standup.");
    await p.type(p.link, "https://example.com/notes");
    await p.pick(p.kind, "meeting");
    expect(p.det.textContent).toBe("Meeting");
    await p.submit();
    expect(p.sent[0]?.args).toMatchObject({ source: "meeting", url: "https://example.com/notes" });
    await p.type(p.link, "https://acme.slack.com/archives/C1/p2");
    expect(p.kind.value).toBe("meeting");
    await p.pick(p.kind, "");
    await p.type(p.link, "https://acme.slack.com/archives/C1/p3");
    expect(p.kind.value).toBe("slack");
    await p.type(p.link, "https://example.org/x");
    expect(p.kind.value).toBe("");
  });
  it("asks for what and who before it calls the server", async () => {
    const p = authorPage();
    await p.submit();
    expect(p.sent).toEqual([]);
    expect(p.form.querySelector("[role=alert]")?.textContent).toBe("Say what was decided and who decided it.");
    await p.type(p.what, "x");
    p.who.value = "   ";
    await p.submit();
    expect(p.sent).toEqual([]);
  });
  it("previews first, writes only on Apply, remembers the name and reloads", async () => {
    const p = authorPage();
    await p.type(p.what, "Pilot starts Monday.");
    p.who.value = "Priya Rao";
    const e = await p.submit();
    expect(e.defaultPrevented).toBe(true);
    expect(p.sent.map((s) => s.dry)).toEqual([true]);
    const diff = p.form.querySelector("pre") as El;
    expect(diff.children.map((c) => c.className)).toEqual(["add", "del"]);
    const apply = p.button("Apply");
    expect((apply.parent as El).hidden).toBe(false);
    expect(p.reloads()).toBe(0);
    await apply.fire("click");
    expect(p.sent.map((s) => s.dry)).toEqual([true, false]);
    expect(p.sent[1]?.args).toEqual(p.sent[0]?.args);
    expect(p.store.get("docto-who")).toBe("Priya Rao");
    expect(p.reloads()).toBe(1);
  });
  it("Cancel drops the preview, and Apply then does nothing", async () => {
    const p = authorPage();
    await p.type(p.what, "Pilot starts Monday.");
    await p.submit();
    await p.button("Cancel").fire("click");
    expect(p.form.querySelector("pre")).toBeNull();
    await p.button("Apply").fire("click");
    expect(p.sent).toHaveLength(1);
    expect(p.reloads()).toBe(0);
  });
  it("shows server errors as text, and offers a reload when the file changed underneath", async () => {
    const p = authorPage(() => ({ status: 409, body: { ok: false, errors: ["<b>stale</b>", "reload first"] } }));
    await p.type(p.what, "Pilot starts Monday.");
    await p.submit();
    const alert = p.form.querySelector("[role=alert]") as El;
    expect(alert.querySelectorAll("li").map((l) => l.textContent)).toEqual(["<b>stale</b>", "reload first"]);
    expect(alert.querySelectorAll("b")).toEqual([]);
    expect((p.button("Apply").parent as El).hidden).toBe(true);
    const reload = alert.querySelector("button") as El;
    expect(reload.textContent).toBe("Reload page");
    await reload.fire("click");
    expect(p.reloads()).toBe(1);
  });
});
