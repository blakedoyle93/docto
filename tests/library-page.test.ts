// Slice 6: the library page's own script, run as written against the page's own markup in the fake DOM.
// Nothing is timed: the debounce timer is collected and run by the test.
import { describe, it, expect } from "vitest";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { Doc, El, cssEscape, parseHtml } from "./fake-dom.js";
import { CLAIM, HOSTILE, NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

function openPage(html: string) {
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)![1] as string;
  const bodyHtml = /<body>([\s\S]*)<\/body>/.exec(html)![1] as string;
  const document = new Doc();
  const data = [...bodyHtml.matchAll(/<script type="application\/json" id="([\w-]+)">([\s\S]*?)<\/script>/g)];
  document.body.append(...parseHtml(bodyHtml.replace(/<script[\s\S]*?<\/script>/g, "")).kids);
  for (const d of data) { const s = new El("script"); s.setAttribute("type", "application/json"); s.id = d[1] as string; s.append(d[2] as string); document.body.append(s); }
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const location = { href: "index.html", hash: "" };
  const env: Record<string, unknown> = {
    document, location,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn: () => void) => { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout: (id: number) => { timers.delete(id); },
    CSS: { escape: cssEscape },
  };
  const names = Object.keys(env);
  new Function(...names, script)(...names.map((k) => env[k]));
  const $ = (id: string) => { const e = document.getElementById(id); if (!e) throw new Error(`no #${id}`); return e; };
  const flush = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const cards = () => $("lib-docs").children.filter((c) => !c.hidden);
  return {
    document, location, $, flush, timers,
    cards,
    titles: () => cards().map((c) => c.querySelector(".card-t")!.textContent),
    decs: () => $("lib-decs").children.filter((c) => !c.hidden),
    type: async (text: string) => { const q = $("lib-q"); q.value = text; await q.fire("input"); },
    search: async (text: string) => { const q = $("lib-q"); q.value = text; await q.fire("input"); flush(); },
    click: async (sel: string) => { const e = document.querySelector(sel); if (!e) throw new Error(`nothing matches ${sel}`); await e.fire("click", { button: 0 }); flush(); },
    key: async (key: string, on?: El) => (on ?? document.body).fire("keydown", { key }),
    live: () => $("lib-live").textContent,
    snippet: (card: El) => card.querySelector(".card-s")!,
  };
}

function library() {
  const root = tempDir("page");
  put(root, "holds.md", docSource({
    title: "Seat holds", status: "decided", front: "tags: [checkout]\nowner: Ada\n",
    body: claim("c1", "Holds expire before the bank approves the payment.") + claim("c2", "Pending thought about zebras.", "status=pending")
      + decision("d1", "Renew the hold when approval starts.", "status=approved date=2026-11-20 source=verbal decided_by=Ada")
      + decision("d0", "Keep the ten minute hold.", "status=approved date=2026-10-02 source=verbal state=rejected"),
  }), "2026-12-01");
  put(root, "refunds.md", docSource({
    title: "Refund policy", status: "researching",
    body: claim("c1", "Refunds take five days. Seat prices vary.") + decision("d2", "Proposed: refund at the door.", "status=pending state=proposed"),
  }), "2026-12-03");
  put(root, "cache.md", docSource({ title: "Cache plan", status: "shipped", body: CLAIM + decision("d3", "Ship the read cache for seat maps.", "status=approved date=2026-11-25 source=verbal") }), "2026-11-01");
  put(root, "zeta.md", docSource({ title: "Approval flow", body: claim("c1", "Nothing about chairs here.") }), "2026-12-05");
  put(root, "old.md", docSource({ title: "Old research", status: "researching" }), "2026-01-01");
  return collectLibrary(root, { now: NOW });
}

describe("library page: search", () => {
  it("opens with every doc, the ones that need attention first, then newest change first, and says how many", () => {
    const p = openPage(renderLibrary(library()));
    expect(p.titles()).toEqual(["Seat holds", "Old research", "Approval flow", "Refund policy", "Cache plan"]);
    expect(p.live()).toMatch(/5 docs/);
  });

  it("typing narrows the cards to the docs that match, best first, each with a snippet that marks the match", async () => {
    const p = openPage(renderLibrary(library()));
    await p.search("seat");
    // Title, then a decision, then a claim.
    expect(p.titles()).toEqual(["Seat holds", "Cache plan", "Refund policy"]);
    expect(p.live()).toMatch(/3 of 5 docs/);
    // The hit is the card's latest decision: marked in place, no second copy (review-J J7), and the title opens it.
    const cache = p.cards()[1]!;
    expect(p.snippet(cache).hidden).toBe(true);
    expect(cache.querySelector(".card-dd bdi")!.querySelectorAll("mark").map((m) => m.textContent)).toEqual(["seat"]);
    expect(cache.querySelector(".card-dd bdi")!.textContent).toBe("Ship the read cache for seat maps.");
    expect(cache.querySelector(".card-t")!.getAttribute("href")).toBe("cache.html#r=d3");
    const refunds = p.snippet(p.cards()[2]!);
    expect(refunds.hidden).toBe(false);
    expect(refunds.querySelectorAll("mark").map((m) => m.textContent)).toEqual(["Seat"]);
    await p.search("");
    expect(cache.querySelector(".card-dd bdi")!.querySelectorAll("mark")).toHaveLength(0);
  });

  it("waits for the typing to stop: five keystrokes are one search", async () => {
    const p = openPage(renderLibrary(library()));
    for (const t of ["s", "se", "sea", "seat", "seat "]) await p.type(t);
    expect(p.timers.size).toBe(1);
    expect(p.cards()).toHaveLength(5);
    p.flush();
    expect(p.cards()).toHaveLength(3);
  });

  it("clearing the box brings every doc back in the chosen order and takes the snippets away", async () => {
    const p = openPage(renderLibrary(library()));
    await p.search("seat");
    await p.search("");
    expect(p.titles()).toEqual(["Seat holds", "Old research", "Approval flow", "Refund policy", "Cache plan"]);
    expect(p.cards().every((c) => p.snippet(c).hidden)).toBe(true);
  });

  it("no result is said in words, with a way back", async () => {
    const p = openPage(renderLibrary(library()));
    await p.search("xylophone");
    expect(p.cards()).toHaveLength(0);
    const none = p.$("lib-none");
    expect(none.hidden).toBe(false);
    expect(none.textContent).toMatch(/No docs match/);
    expect(none.textContent).toContain("xylophone");
    await p.click("#lib-clear");
    expect(none.hidden).toBe(true);
    expect(p.cards()).toHaveLength(5);
    expect(p.$("lib-q").value).toBe("");
  });

  it("hostile text in a title, a record, a decision or a tag is only ever text", async () => {
    const root = tempDir("evil");
    put(root, "evil.md", docSource({
      title: `Evil ${HOSTILE.script}`, front: `tags: [${JSON.stringify(HOSTILE.script)}]\n`,
      body: claim("c1", `needle ${HOSTILE.script} ${HOSTILE.quotes} ${HOSTILE.rtl} ${HOSTILE.emoji}`) + decision("d1", `verdict ${HOSTILE.script} ${HOSTILE.quotes}`),
    }));
    put(root, "long.md", docSource({ title: `haystack ${"L".repeat(9_990)}` }));
    const p = openPage(renderLibrary(collectLibrary(root, { now: NOW })));
    const made = () => p.document.body.all().filter((e) => ["script", "img", "iframe", "b"].includes(e.tag) && e.getAttribute("type") !== "application/json");
    for (const q of ["needle", "verdict", "evil", "pwned", "onerror", "haystack", "caf"]) {
      await p.search(q);
      expect(p.cards().length, q).toBeGreaterThan(0);
      expect(made(), q).toHaveLength(0);
      for (const e of p.document.body.all()) for (const k of Object.keys(e.attrs)) expect(k.startsWith("on"), `${q} ${e.tag} ${k}`).toBe(false);
    }
    await p.search("needle");
    const snip = p.snippet(p.cards()[0]!);
    expect(snip.textContent).toContain("<script>window.pwned=1</script>");
    expect(snip.querySelectorAll("mark").map((m) => m.textContent)).toEqual(["needle"]);
    await p.search("haystack");
    expect(p.snippet(p.cards()[0]!).textContent.length).toBeLessThan(260);
  });
});

describe("library page: filters, sort and views", () => {
  it("status chips carry counts, combine, and can be taken off", async () => {
    const p = openPage(renderLibrary(library()));
    const chip = (s: string) => p.document.querySelector(`#lib-status button[data-status="${s}"]`)!;
    expect(chip("researching").textContent).toMatch(/Researching\s*2/);
    expect(chip("decided").textContent).toMatch(/Decided\s*1/);
    expect(p.document.querySelector(`#lib-status button[data-status="built"]`)).toBeNull();
    await p.click(`#lib-status button[data-status="researching"]`);
    expect(chip("researching").getAttribute("aria-pressed")).toBe("true");
    expect(p.titles()).toEqual(["Old research", "Refund policy"]);
    await p.click(`#lib-status button[data-status="shipped"]`);
    expect(p.titles()).toEqual(["Old research", "Refund policy", "Cache plan"]);
    await p.search("seat");
    expect(p.titles()).toEqual(["Cache plan", "Refund policy"]);
    await p.search("");
    await p.click(`#lib-status button[data-status="researching"]`);
    await p.click(`#lib-status button[data-status="shipped"]`);
    expect(p.cards()).toHaveLength(5);
  });

  it("Needs attention keeps the docs with a reason, and each says why", async () => {
    const p = openPage(renderLibrary(library()));
    expect(p.$("lib-attn").textContent).toMatch(/Needs attention\s*2/);
    await p.click("#lib-attn");
    expect(p.titles()).toEqual(["Seat holds", "Old research"]);
    expect(p.cards()[0]!.querySelector(".card-a")!.textContent).toMatch(/1 record to review in a decided doc/);
    expect(p.cards()[1]!.querySelector(".card-a")!.textContent).toMatch(/No change for 340 days/);
  });

  it("sorts by title, by last change and by status", async () => {
    const p = openPage(renderLibrary(library()));
    const sort = async (v: string) => { const s = p.$("lib-sort"); s.value = v; await s.fire("change"); p.flush(); };
    await sort("title");
    expect(p.titles()).toEqual(["Approval flow", "Cache plan", "Old research", "Refund policy", "Seat holds"]);
    await sort("status");
    expect(p.titles()).toEqual(["Old research", "Refund policy", "Seat holds", "Cache plan", "Approval flow"]);
    await sort("updated");
    expect(p.titles()[0]).toBe("Approval flow");
  });

  it("Decisions lists every decision of every doc, newest first, each linked to its record", async () => {
    const p = openPage(renderLibrary(library()));
    await p.click(`button[data-view="decisions"]`);
    expect(p.$("lib-docs").hidden).toBe(true);
    expect(p.$("lib-decs").hidden).toBe(false);
    const rows = p.decs();
    expect(rows.map((r) => r.querySelector("a")!.getAttribute("href"))).toEqual(["cache.html#r=d3", "holds.html#r=d1", "holds.html#r=d0", "refunds.html#r=d2"]);
    expect(rows.map((r) => r.dataset.state)).toEqual(["made", "made", "rejected", "proposed"]);
    expect(rows[3]!.textContent).toMatch(/To review/);
    expect(p.live()).toMatch(/4 decisions/);
  });

  it("state chips and the search box narrow the decisions", async () => {
    const p = openPage(renderLibrary(library()));
    await p.click(`button[data-view="decisions"]`);
    await p.click(`#lib-states button[data-state="made"]`);
    expect(p.decs().map((r) => r.dataset.state)).toEqual(["made", "made"]);
    await p.click(`#lib-states button[data-state="proposed"]`);
    expect(p.decs()).toHaveLength(3);
    await p.search("renew");
    expect(p.decs().map((r) => r.querySelector("a")!.getAttribute("href"))).toEqual(["holds.html#r=d1"]);
    await p.search("ada");
    expect(p.decs()).toHaveLength(1);
    await p.search("nothing-like-this");
    expect(p.decs()).toHaveLength(0);
    expect(p.$("lib-none").hidden).toBe(false);
    expect(p.$("lib-none").textContent).toMatch(/No decisions match/);
    // The search stays when the view changes: no doc matches it either, and clearing it brings the docs back.
    await p.click(`button[data-view="docs"]`);
    expect(p.$("lib-decs").hidden).toBe(true);
    expect(p.$("lib-none").textContent).toMatch(/No docs match/);
    await p.search("");
    expect(p.$("lib-docs").hidden).toBe(false);
    expect(p.cards()).toHaveLength(5);
  });
});

describe("library page: keyboard", () => {
  it("/ puts the cursor in the search box, but not while typing in it", async () => {
    const p = openPage(renderLibrary(library()));
    const e = await p.key("/");
    expect(p.document.activeElement).toBe(p.$("lib-q"));
    expect(e.defaultPrevented).toBe(true);
    const typed = await p.key("/", p.$("lib-q"));
    expect(typed.defaultPrevented).toBe(false);
  });

  it("arrow keys walk the results from the search box and back, Enter opens the first", async () => {
    const p = openPage(renderLibrary(library()));
    await p.key("/");
    await p.search("seat");
    const q = p.$("lib-q");
    await p.key("ArrowDown", q);
    const links = p.cards().map((c) => c.querySelector(".card-t")!);
    expect(p.document.activeElement).toBe(links[0]);
    await p.key("ArrowDown", links[0]);
    expect(p.document.activeElement).toBe(links[1]);
    await p.key("ArrowDown", links[1]);
    await p.key("ArrowDown", links[2]);
    expect(p.document.activeElement).toBe(links[2]);
    await p.key("ArrowUp", links[2]);
    expect(p.document.activeElement).toBe(links[1]);
    await p.key("ArrowUp", links[1]);
    await p.key("ArrowUp", links[0]);
    expect(p.document.activeElement).toBe(q);
    await p.key("Enter", q);
    expect(p.location.href).toBe("holds.html");
  });

  it("Enter runs a search still waiting on the debounce, and opens nothing when nothing matches", async () => {
    const p = openPage(renderLibrary(library()));
    await p.type("cache");
    await p.key("Enter", p.$("lib-q"));
    expect(p.location.href).toBe("cache.html");
    const p2 = openPage(renderLibrary(library()));
    await p2.type("xylophone");
    await p2.key("Enter", p2.$("lib-q"));
    expect(p2.location.href).toBe("index.html");
  });

  it("Escape empties the search box", async () => {
    const p = openPage(renderLibrary(library()));
    await p.search("seat");
    await p.key("Escape", p.$("lib-q"));
    p.flush();
    expect(p.$("lib-q").value).toBe("");
    expect(p.cards()).toHaveLength(5);
  });
});

describe("library page: a doc that could not be built", () => {
  it("has a card with the file and the error, no link, and can be found by its file name", async () => {
    const root = tempDir("err");
    put(root, "fine.md", docSource({ title: "Fine" }));
    put(root, "broken-plan.md", docSource({ title: "Broken", body: `:::claim{id=c1 section=nowhere}\nx\n:::\n` }));
    const p = openPage(renderLibrary(collectLibrary(root, { now: NOW })));
    const bad = p.cards().find((c) => c.classList.contains("card-err"))!;
    expect(bad.textContent).toContain("broken-plan.md");
    expect(bad.textContent).toMatch(/nowhere/);
    expect(bad.querySelector("a")).toBeNull();
    await p.search("broken");
    expect(p.cards()).toHaveLength(1);
    expect(p.cards()[0]).toBe(bad);
  });
});

describe("library page: a snippet says when what it quotes is not approved", () => {
  it("a match in a pending claim is labelled pending, in a draft one draft, and an approved one carries no mark", async () => {
    const root = tempDir("pend");
    put(root, "a.md", docSource({ title: "Alpha", body: claim("c1", "Approved words about walruses.") + claim("c2", "Unreviewed words about zebras.", "status=pending") + claim("c3", "Early words about okapis.", "status=draft")
      + decision("d1", "Maybe adopt the quagga plan.", "status=pending state=proposed") }));
    const p = openPage(renderLibrary(collectLibrary(root, { now: NOW })));
    const label = async (q: string) => { await p.search(q); return p.snippet(p.cards()[0]!).querySelector(".k")!.textContent; };
    expect(await label("walruses")).toBe("Claim");
    expect(await label("zebras")).toBe("Claim · to review");
    expect(await label("okapis")).toBe("Claim · draft");
    // The only decision is the latest one, shown on the card: marked there, with no snippet (review-J J7).
    await p.search("quagga");
    expect(p.snippet(p.cards()[0]!).hidden).toBe(true);
    expect(p.cards()[0]!.querySelector(".card-dd mark")!.textContent).toBe("quagga");
  });
});

describe("library page: with scripts off", () => {
  it("the markup shows both lists, the Decisions one under its own heading; the script then shows one at a time", () => {
    const root = tempDir("noscript");
    put(root, "a.md", docSource({ title: "Alpha", body: CLAIM + decision("d1", "Go ahead.") }));
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    const plain = parseHtml(/<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    expect(plain.querySelector("#lib-docs")!.hidden).toBe(false);
    expect(plain.querySelector("#lib-decs")!.hidden).toBe(false);
    const heading = plain.querySelector("#lib-decs-h")!;
    expect([heading.textContent, heading.hidden]).toEqual(["Decisions", false]);
    const p = openPage(html);
    expect(p.document.querySelector("#lib-decs")!.hidden).toBe(true);
    expect(p.document.querySelector("#lib-decs-h")!.hidden).toBe(true);
    expect(p.document.querySelector("#lib-docs")!.hidden).toBe(false);
  });
});
