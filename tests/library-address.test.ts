// The library page keeps its search and filters in the address (after #) and has a tag filter. The page's own script
// is run against its own markup in the fake DOM, with a history and a location the test can read and move.
import { describe, it, expect } from "vitest";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { Doc, El, cssEscape, parseHtml } from "./fake-dom.js";
import { NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

function library() {
  const root = tempDir("addr");
  put(root, "holds.md", docSource({ title: "Seat holds", status: "decided", front: "tags: [checkout, payments]\n", body: claim("c1", "Holds expire early.") + decision("d1", "Renew the hold.") }), "2026-12-01");
  put(root, "refunds.md", docSource({ title: "Refund policy", status: "researching", front: "tags: [payments, \"a,b\", \"<b>x</b>\"]\n", body: claim("c1", "Refunds take five days.") }), "2026-12-03");
  put(root, "cache.md", docSource({ title: "Cache plan", status: "decided", front: "tags: [infra]\n" }), "2026-11-01");
  return renderLibrary(collectLibrary(root, { now: NOW }));
}

function openPage(html: string, hash = "") {
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)![1] as string;
  const bodyHtml = /<body>([\s\S]*)<\/body>/.exec(html)![1] as string;
  const document = new Doc();
  const data = [...bodyHtml.matchAll(/<script type="application\/json" id="([\w-]+)">([\s\S]*?)<\/script>/g)];
  document.body.append(...parseHtml(bodyHtml.replace(/<script[\s\S]*?<\/script>/g, "")).kids);
  for (const d of data) { const s = new El("script"); s.setAttribute("type", "application/json"); s.id = d[1] as string; s.append(d[2] as string); document.body.append(s); }
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const location = { href: "index.html", hash, pathname: "/index.html", search: "" };
  const stack: string[] = [hash];
  let at = 0;
  const listeners: Record<string, (() => void)[]> = {};
  const set = (url: string) => { location.hash = url.startsWith("#") ? url : ""; };
  const history = {
    pushState: (_s: unknown, _t: string, url: string) => { set(url); stack.splice(at + 1); stack.push(location.hash); at = stack.length - 1; },
    replaceState: (_s: unknown, _t: string, url: string) => { set(url); stack[at] = location.hash; },
  };
  const env: Record<string, unknown> = {
    document, location, history,
    addEventListener: (type: string, fn: () => void) => { (listeners[type] ??= []).push(fn); },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn: () => void) => { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout: (id: number) => { timers.delete(id); },
    CSS: { escape: cssEscape },
  };
  const names = Object.keys(env);
  new Function(...names, script)(...names.map((k) => env[k]));
  const $ = (id: string) => { const e = document.getElementById(id); if (!e) throw new Error(`no #${id}`); return e; };
  const flush = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const go = (n: number) => { at = Math.max(0, Math.min(stack.length - 1, at + n)); location.hash = stack[at] as string; for (const fn of listeners.popstate ?? []) fn(); };
  return {
    document, location, $, stack,
    titles: () => $("lib-docs").children.filter((c) => !c.hidden).map((c) => c.querySelector(".card-t")!.textContent).sort(),
    pressed: () => document.querySelectorAll("button").filter((b) => b.getAttribute("aria-pressed") === "true" && b.dataset.view === undefined).map((b) => b.querySelector(".tn")?.textContent ?? b.textContent.trim()).sort(),
    search: async (text: string) => { const q = $("lib-q"); q.value = text; await q.fire("input"); flush(); },
    click: async (sel: string) => { const e = document.querySelector(sel); if (!e) throw new Error(`nothing matches ${sel}`); await e.fire("click", { button: 0 }); flush(); },
    tag: async (name: string) => { const b = document.querySelectorAll("#lib-tags button").find((x) => x.querySelector(".tn")?.textContent === name); if (!b) throw new Error(`no tag chip ${name}`); await b.fire("click", { button: 0 }); },
    back: () => go(-1), forward: () => go(1),
    hashchange: (h: string) => { location.hash = h; for (const fn of listeners.hashchange ?? []) fn(); },
    params: () => new URLSearchParams(location.hash.replace(/^#/, "")),
  };
}

describe("library page: tag filter", () => {
  const html = library();
  it("lists each tag once with its count, most used first, as escaped text", () => {
    const p = openPage(html);
    const chips = p.document.querySelectorAll("#lib-tags button").filter((b) => b.dataset.tag !== undefined);
    expect(chips.map((b) => b.textContent.replace(/\s+/g, " ").trim())).toEqual(["payments 2", "<b>x</b> 1", "a,b 1", "checkout 1", "infra 1"]);
    expect(html).not.toContain("<b>x</b>");
  });
  it("shows only docs that carry every picked tag, from a chip or from a card's own tag", async () => {
    const p = openPage(html);
    await p.tag("payments");
    expect(p.titles()).toEqual(["Refund policy", "Seat holds"]);
    await p.click('.card button[data-tag="3"]');
    expect(p.titles()).toEqual(["Seat holds"]);
    expect(p.pressed()).toEqual(["checkout", "checkout", "payments", "payments", "payments"]);
    expect(p.params().getAll("tag")).toEqual(["payments", "checkout"]);
  });
});

describe("library page: search and filters in the address", () => {
  const html = library();
  it("writes each change to the address: typing replaces, a filter adds a step", async () => {
    const p = openPage(html);
    await p.search("ref");
    await p.search("refund");
    expect(p.location.hash).toBe("#q=refund");
    expect(p.stack.length).toBe(1);
    await p.click('button[data-status="researching"]');
    expect(p.params().get("status")).toBe("researching");
    expect(p.stack.length).toBe(2);
    await p.tag("a,b");
    expect(p.params().getAll("tag")).toEqual(["a,b"]);
    expect(p.stack.length).toBe(3);
  });
  it("Back and Forward restore the search, the chips and the list", async () => {
    const p = openPage(html);
    await p.search("hold");
    await p.click('button[data-status="decided"]');
    await p.tag("checkout");
    expect(p.titles()).toEqual(["Seat holds"]);
    p.back(); p.back();
    expect(p.location.hash).toBe("#q=hold");
    expect(p.pressed()).toEqual([]);
    expect(p.$("lib-q").value).toBe("hold");
    p.forward();
    expect(p.titles()).toEqual(["Cache plan", "Seat holds"].filter((t) => t === "Seat holds"));
    expect(p.params().get("status")).toBe("decided");
    expect(p.document.querySelector('button[data-status="decided"]')!.getAttribute("aria-pressed")).toBe("true");
  });
  it("a pasted link opens on its state, and ignores what this page does not have", () => {
    const p = openPage(html, "#q=hold&status=decided,nope,constructor&tag=payments&tag=%3Cscript%3E&tag=__proto__&sort=title&attn=1&x=1");
    expect(p.$("lib-q").value).toBe("hold");
    expect(p.titles()).toEqual(["Seat holds"]);
    expect(p.document.querySelector('button[data-status="decided"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(p.$("lib-sort").value).toBe("title");
    expect(p.pressed().filter((x) => x === "payments").length).toBeGreaterThan(0);
    const d = openPage(html, "#view=decisions");
    expect(d.$("lib-docs").hidden).toBe(true);
    expect(d.$("lib-decs").hidden).toBe(false);
    const s = openPage(html, "#sort=__proto__&view=<img>");
    expect(s.$("lib-sort").value).toBe("updated");
    expect(s.titles().length).toBe(3);
  });
  it("the skip link's #lib changes nothing, and Clear empties the address", async () => {
    const p = openPage(html);
    await p.click('button[data-status="decided"]');
    p.hashchange("#lib");
    expect(p.titles()).toEqual(["Cache plan", "Seat holds"]);
    await p.tag("infra");
    await p.tag("checkout");
    expect(p.titles()).toEqual([]);
    await p.click("#lib-clear");
    expect(p.location.hash).toBe("");
    expect(p.titles().length).toBe(3);
    expect(p.pressed()).toEqual([]);
  });
});
