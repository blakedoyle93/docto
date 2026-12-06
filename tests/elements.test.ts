// Element anchors: keys, server validation, the orphan lint, and the page (comment dot, composer chip, thread chip, badges).
// The page tests run the real ask and element scripts against the renderer's HTML, parsed into the fake DOM.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { request, type Server } from "node:http";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { askHtml, askScript } from "../src/ask-client.js";
import { MAX_ELEMENT_KEY, elementKeys, elementsOf, validElementKey } from "../src/elements.js";
import { startServer, validateRequest, type Review } from "../src/server.js";
import { orphanedAnchors } from "../src/lint.js";
import { buildRequest } from "../src/ask-core.js";
import type { Doc as LDoc, FigureLoad } from "../src/records.js";
import { Doc, El, h, parseHtml } from "./fake-dom.js";

const SRC = `---
title: Elements
sections:
  - id: s
    title: Section
---

:::chart{id=ch section=s depth=summary kind=bar x=week y=n unit=orders caption="Orders a week" status=approved}
\`\`\`csv
week,n
20 Oct,11
27 Oct,31
"3 Nov, late",44
27 Oct,2
\`\`\`
:::

:::flow{id=fl section=s depth=summary caption="One checkout" status=approved}
\`\`\`flow
flowchart LR
  B[Buyer] -->|picks seats| C[Checkout]
  C --> P[Paywell]
  C --> P
  link P cl
\`\`\`
:::

:::sequence{id=sq section=s depth=summary caption="Calls" status=approved}
\`\`\`sequence
participants Buyer, Bank
Buyer->>Bank: Approve?
Note over Buyer,Bank: slow
Bank-->>Buyer: Approved
\`\`\`
:::

:::timeline{id=tl section=s depth=summary caption="One order" status=approved}
\`\`\`timeline
2026-12-02 | Refunded | By hand
2026-12-01 | Paid
\`\`\`
:::

:::options{id=op section=s depth=summary chosen=B status=approved}
criteria: Effort
A | Longer hold | 1 day
B | Renew the hold | 4 days
:::

:::impact{id=im section=s depth=summary who="Paid orders that lost seats" count=214 unit=orders source=export status=approved}
:::

:::figure{id=fg section=s depth=summary src=assets/x.png alt="Checkout" status=approved}
25,25,Hold timer
75,75,Pay button
:::

:::claim{id=cl section=s depth=summary status=approved}
Plain text has no elements.
:::

:::chart{id=secret section=s visibility=hidden kind=bar x=week y=n unit=orders caption="Hidden" status=approved}
\`\`\`csv
week,n
w1,1
\`\`\`
:::
`;

function load(src = SRC): LDoc {
  const { doc, errors } = parseDoc(src, "doc.md");
  expect(errors).toEqual([]);
  return doc;
}
const byId = (d: LDoc, id: string) => d.records.find((r) => r.id === id)!;

describe("element keys", () => {
  const d = load();
  it("are deterministic for each drawn type", () => {
    expect(elementsOf(byId(d, "ch")).map((e) => e.key)).toEqual(["20 Oct", "27 Oct", "3 Nov, late"]);
    expect(elementsOf(byId(d, "fl")).map((e) => e.key)).toEqual(["B", "C", "P", "B>C", "C>P"]);
    expect(elementsOf(byId(d, "sq")).map((e) => e.key)).toEqual(["0", "1"]);
    // Timeline rows are keyed in date order, the order they are drawn in.
    expect(elementsOf(byId(d, "tl"))).toEqual([{ key: "0", label: "Moment · 1 Dec 2026: Paid" }, { key: "1", label: "Moment · 2 Dec 2026: Refunded" }]);
    expect(elementsOf(byId(d, "op")).map((e) => e.key)).toEqual(["A", "B"]);
    expect(elementsOf(byId(d, "fg")).map((e) => e.key)).toEqual(["1", "2"]);
    expect(elementsOf(byId(d, "im"))).toEqual([{ key: "tile", label: "Tile · Paid orders that lost seats" }]);
    expect(elementsOf(byId(d, "cl"))).toEqual([]);
  });
  it("say what they are in the chip text", () => {
    expect(elementsOf(byId(d, "ch"))[1]).toEqual({ key: "27 Oct", label: "Bar · 27 Oct: 31 orders" });
    expect(elementsOf(byId(d, "fl"))[3]!.label).toBe("Arrow · Buyer → Checkout: picks seats");
    expect(elementsOf(byId(d, "sq"))[1]!.label).toBe("Message · Bank → Buyer: Approved");
  });
  it("a hidden record has none, so a comment cannot probe for it", () => {
    const keys = elementKeys(d);
    expect(keys.has("secret")).toBe(false);
    expect([...keys.get("ch")!]).toEqual(["20 Oct", "27 Oct", "3 Nov, late"]);
  });
  it("a chart label that is markup, hidden characters or far too long is not an element", () => {
    const long = "x".repeat(MAX_ELEMENT_KEY + 1);
    const hostile = load(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s kind=bar x=w y=n unit=u caption=c status=approved}\n\`\`\`csv\nw,n\n<img src=x onerror=alert(1)>,1\nok,2\n${long},3\na\u202eb,4\n\`\`\`\n:::\n`);
    expect(elementsOf(byId(hostile, "ch")).map((e) => e.key)).toEqual(["ok"]);
    for (const bad of ["", " lead", "a<b", "a>b<", "\u0000", "a\u200bb", long, 7, null, undefined, {}]) expect(validElementKey(bad)).toBe(false);
    for (const ok of ["B>C", "27 Oct", `it's "quoted" & more`, "__proto__"]) expect(validElementKey(ok)).toBe(true);
  });
});

describe("buildRequest", () => {
  const base = { slot: "comment", recordId: "ch", recordHash: "h", quote: "", prefix: "", suffix: "", text: "why", lens: "po", reader: "blake" };
  it("carries the element key in the anchor, and leaves it out when there is none", () => {
    expect(buildRequest({ ...base, element: "27 Oct" }).anchor).toEqual({ recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "h", element: "27 Oct" });
    expect("element" in buildRequest({ ...base, element: "" }).anchor).toBe(false);
    expect("element" in buildRequest(base).anchor).toBe(false);
  });
});

describe("validateRequest: anchor.element", () => {
  const d = load();
  const ids = new Set(d.records.map((r) => r.id));
  const keys = elementKeys(d);
  const req = (anchor: Record<string, unknown>) => ({ kind: "comment", lens: "po", reader: "blake", text: "why", anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", ...anchor } });
  const check = (anchor: Record<string, unknown>) => validateRequest(req(anchor), ids, keys);
  it("accepts a real element of the record and returns it", () => {
    const r = check({ element: "27 Oct" });
    expect(r.ok && r.value.anchor.element).toBe("27 Oct");
    expect(check({ recordId: "fl", element: "B>C" }).ok).toBe(true);
    expect(check({ recordId: "im", element: "tile" }).ok).toBe(true);
  });
  it("an anchor without an element is unchanged", () => {
    const r = check({});
    expect(r.ok && "element" in r.value.anchor).toBe(false);
    const empty = check({ element: "" });
    expect(empty.ok && "element" in empty.value.anchor).toBe(false);
  });
  it("refuses a key the record does not have", () => {
    for (const el of ["28 Oct", "B>C", "27 oct", "0", "tile", "__proto__", "constructor", "toString"]) {
      const r = check({ element: el });
      expect(r).toEqual({ ok: false, error: "anchor.element is not an element of that record" });
    }
    // Another record's key, a record with no elements, a hidden record's key.
    expect(check({ recordId: "cl", element: "27 Oct" }).ok).toBe(false);
    expect(check({ recordId: "secret", element: "w1" }).ok).toBe(false);
  });
  it("refuses markup, control characters, the wrong type and an over-long key before it looks anything up", () => {
    expect(check({ element: "<img src=x onerror=alert(1)>" })).toEqual({ ok: false, error: "anchor.element must be plain text with no markup or control characters" });
    expect(check({ element: "27 Oct\u0000" }).ok).toBe(false);
    expect(check({ element: "27\u202e Oct" }).ok).toBe(false);
    expect(check({ element: " 27 Oct" }).ok).toBe(false);
    expect(check({ element: "x".repeat(MAX_ELEMENT_KEY + 1) })).toEqual({ ok: false, error: `anchor.element is longer than ${MAX_ELEMENT_KEY} characters` });
    for (const el of [7, null, ["27 Oct"], { key: "27 Oct" }, true]) expect(check({ element: el })).toEqual({ ok: false, error: "anchor.element must be a string" });
  });
  it("without the doc's keys only the shape is checked (the pure helper)", () => {
    expect(validateRequest(req({ element: "anything" })).ok).toBe(true);
    expect(validateRequest(req({ element: "<b>" })).ok).toBe(false);
  });
});

describe("loupe serve: element comments are stored through /reviews", () => {
  let server: Server, port: number, dir: string;
  const post = (body: unknown) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = JSON.stringify(body);
    const rq = request({ host: "127.0.0.1", port, method: "POST", path: "/reviews", headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    rq.on("error", reject); rq.write(payload); rq.end();
  });
  const body = (element: unknown, recordId = "ch") => ({ kind: "comment", lens: "po", reader: "blake", text: "Is this the mandate?", anchor: { recordId, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element } });
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "loupe-el-"));
    // The figure's file is not needed to comment on its hotspots; the doc only has to parse.
    writeFileSync(join(dir, "doc.md"), SRC);
    server = await startServer({ file: join(dir, "doc.md"), port: 0, answerer: null });
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => { server.close(); });

  it("saves the anchor with its element in the reviews inbox", async () => {
    const r = await post(body("27 Oct"));
    expect(r.status).toBe(201);
    expect(r.json.anchor.element).toBe("27 Oct");
    const saved = JSON.parse(readFileSync(join(dir, "reviews", `${r.json.id}.json`), "utf8")) as Review;
    expect(saved.anchor).toEqual({ recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element: "27 Oct" });
    expect(saved.kind).toBe("comment");
  });
  it("writes nothing for an unknown or hostile key", async () => {
    const before = readdirSync(join(dir, "reviews")).length;
    for (const el of ["28 Oct", "<script>alert(1)</script>", "x".repeat(500), 42, "B>C"]) {
      const r = await post(body(el));
      expect(r.status).toBe(400);
      expect(r.json.error).toMatch(/^anchor\.element/);
    }
    expect((await post(body("w1", "secret"))).status).toBe(400);
    expect(readdirSync(join(dir, "reviews")).length).toBe(before);
  });
});

describe("orphaned anchors (loupe check)", () => {
  const d = load();
  const setup = (reviews: Record<string, unknown>[]) => {
    const dir = mkdtempSync(join(tmpdir(), "loupe-orph-"));
    mkdirSync(join(dir, "reviews"));
    reviews.forEach((r, i) => writeFileSync(join(dir, "reviews", `ask-2026120${i}T000000-abcd.json`), JSON.stringify(r)));
    return join(dir, "doc.md");
  };
  const rev = (id: string, anchor: Record<string, unknown>, status = "pending") => ({ id, kind: "comment", status, text: "t", anchor: { recordId: "ch", quote: "", ...anchor } });
  it("warns when the element is gone, at the record's line", () => {
    const w = orphanedAnchors(setup([rev("ask-1", { element: "28 Oct" }), rev("ask-2", { element: "27 Oct" }), rev("ask-3", {})]), d);
    expect(w).toHaveLength(1);
    expect(w[0]).toEqual({ line: byId(d, "ch").line, rule: "comment-orphaned-anchor", message: 'ch: comment ask-1 points at "28 Oct", which no longer exists; resolve the comment or re-anchor it' });
  });
  it("warns when the whole record is gone, and leaves resolved and discarded threads alone", () => {
    const w = orphanedAnchors(setup([rev("ask-1", { recordId: "deleted", element: "x" }), rev("ask-2", { element: "gone" }, "resolved"), rev("ask-3", { element: "gone" }, "discarded")]), d);
    expect(w.map((x) => x.message)).toEqual(['deleted: comment ask-1 points at "x", which no longer exists; resolve the comment or re-anchor it']);
    expect(w[0]!.line).toBe(1);
  });
  it("a hand-edited review file cannot inject into the terminal or flood it", () => {
    const w = orphanedAnchors(setup([{ id: "ask-\u001b[31mred", kind: "comment", anchor: { recordId: "ch\u0007", element: "e\u001b[2J" + "z".repeat(5000) } }, { anchor: { element: 7 } }, "not an object" as never, { anchor: null }]), d);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).not.toMatch(/[\u0000-\u001f]/);
    expect(w[0]!.message.length).toBeLessThan(260);
  });
  it("no reviews folder, no warnings", () => {
    expect(orphanedAnchors(join(mkdtempSync(join(tmpdir(), "loupe-orph-")), "doc.md"), d)).toEqual([]);
  });
});

describe("examples/fixtures/problem-doc-reviews", () => {
  it("every fixture comment is one the server would accept for examples/problem-doc.md, and is not orphaned", () => {
    const file = join(process.cwd(), "examples", "problem-doc.md");
    const { doc, errors } = parseDoc(readFileSync(file, "utf8"), file);
    expect(errors).toEqual([]);
    const dir = join(process.cwd(), "examples", "fixtures", "problem-doc-reviews");
    const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const r = JSON.parse(readFileSync(join(dir, f), "utf8")) as Review;
      expect(f).toBe(`${r.id}.json`);
      const c = validateRequest({ kind: r.kind, lens: r.lens, reader: r.reader, text: r.text, anchor: r.anchor }, new Set(doc.records.map((x) => x.id)), elementKeys(doc));
      expect(c).toMatchObject({ ok: true });
      expect(r.anchor.element).toBeTruthy();
    }
  });
});

/** The reader page for SRC with the ask and element scripts running. `reviews`: what the server already holds. */
async function page(opts: { reviews?: Review[]; up?: boolean; doc?: LDoc } = {}) {
  const d = opts.doc ?? load();
  const figures = new Map<string, FigureLoad>([["fg", { ok: true, mime: "image/png", bytes: 4, dataUri: "data:image/png;base64,AAAA" }]]);
  const document = new Doc();
  const main = h("main", { id: "doc", "data-lens": "po" });
  main.append(...parseHtml(renderLens(d, "po", { figures })).kids);
  const bar = h("header", { class: "bar" }, h("div", { class: "tools" }, h("button", { id: "theme" })));
  document.body.append(bar, main, ...parseHtml(askHtml()).kids);
  const store: Review[] = [...(opts.reviews ?? [])];
  const sent: { url: string; method: string; body: any }[] = [];
  const ids = new Set(d.records.map((r) => r.id)), keys = elementKeys(d);
  let n = 0;
  // The server's own validation answers the page, so a key the page sends is checked as it would be for real.
  const fetch = async (url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body) : undefined;
    sent.push({ url, method, body });
    const res = (status: number, json: unknown) => ({ ok: status < 300, status, json: async () => json });
    if (method === "GET") return res(200, { reviews: [...store] });
    if (method === "POST") {
      const c = validateRequest(body, ids, keys);
      if (!c.ok) return res(400, { error: c.error });
      const r = { id: `ask-20261206T00000${n++}-abcd`, doc: "doc.md", created: "2026-12-06T00:00:00Z", ...c.value, status: "pending" } as Review;
      store.push(r);
      return res(201, r);
    }
    const r = store.find((x) => url.endsWith(x.id))!;
    Object.assign(r, body.status ? { status: body.status } : {});
    return res(200, r);
  };
  const timers: (() => void)[] = [];
  const env: Record<string, unknown> = {
    document, main, fetch, location: { protocol: opts.up === false ? "file:" : "http:" },
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: () => {}, innerWidth: 1440, innerHeight: 900,
    getSelection: () => ({ rangeCount: 0, isCollapsed: true, removeAllRanges() {} }), NodeFilter: { SHOW_TEXT: 4 },
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => {},
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${askScript()}\nreturn {probe,applyAsks,elFind,getCur:()=>cur,getAsks:()=>asks};`)(...names.map((k) => env[k])) as {
    probe: () => Promise<void>; applyAsks: () => void; elFind: (rec: El | null, key: string) => El | null; getCur: () => Record<string, unknown> | null; getAsks: () => Review[];
  };
  await api.probe();
  const rec = (id: string) => main.querySelectorAll("[data-record-id]").find((e) => e.getAttribute("data-record-id") === id) as El;
  const part = (id: string, key: string) => api.elFind(rec(id), key) as El;
  const dot = document.body.querySelector(".el-dot") as El;
  const pop = document.getElementById("ask-pop") as El;
  /** Point at an element, press its dot, write a comment and send it. */
  const comment = async (el: El, text: string) => {
    await el.fire("pointerover");
    await dot.fire("click");
    (document.getElementById("ask-text") as El).value = text;
    await (document.getElementById("ask-text") as El).fire("input");
    await (document.getElementById("ask-more") as El).fire("submit");
  };
  return { document, main, rec, part, dot, pop, sent, store, timers, comment, ...api };
}
const review = (id: string, recordId: string, element: string, extra: Partial<Review> = {}): Review => ({ id, doc: "doc.md", created: "2026-12-06T00:00:00Z", reader: "jonas", lens: "po", kind: "comment", text: "Why?", status: "pending", anchor: { recordId, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element }, ...extra });

describe("element markup", () => {
  it("every commentable part carries its key and chip text, and is a tab stop", async () => {
    const p = await page();
    // A drawing and its list view carry the same keys, so each is listed once here.
    const keysIn = (id: string) => [...new Set(p.rec(id).querySelectorAll("[data-el]").map((e) => e.getAttribute("data-el")))];
    expect(keysIn("ch")).toEqual(["20 Oct", "27 Oct", "3 Nov, late"]);
    expect(keysIn("fl").sort()).toEqual(["B", "B>C", "C", "C>P", "P"]);
    expect(keysIn("sq")).toEqual(["0", "1"]);
    expect(keysIn("tl")).toEqual(["0", "1"]);
    expect(keysIn("op")).toEqual(["A", "B"]);
    expect(keysIn("fg")).toEqual(["1", "2"]);
    expect(keysIn("im")).toEqual(["tile"]);
    expect(keysIn("cl")).toEqual([]);
    // Reachable by keyboard: a tab stop of its own, or already a button or a link node.
    for (const e of p.main.querySelectorAll("[data-el]")) expect(e.getAttribute("tabindex") === "0" || e.tag === "button").toBe(true);
    // The page marks up exactly the keys the server will accept.
    const keys = elementKeys(load());
    for (const e of p.main.querySelectorAll("[data-el]")) expect(keys.get(e.closest("[data-record-id]")!.getAttribute("data-record-id")!)!.has(e.getAttribute("data-el")!)).toBe(true);
  });
  it("the second arrow between the same two boxes, and the second row with the same label, are drawn but not keyed", async () => {
    const p = await page();
    expect(p.rec("fl").querySelectorAll(".fl-edge")).toHaveLength(3);
    expect(p.rec("fl").querySelectorAll(".fl-edge[data-el]")).toHaveLength(2);
    expect(p.rec("fl").querySelectorAll(".hops li")).toHaveLength(3);
    expect(p.rec("fl").querySelectorAll(".hops li[data-el]").map((e) => e.getAttribute("data-el"))).toEqual(["B>C", "C>P"]);
    // A sequence's list rows are keyed like its messages; the note row is not an element.
    expect(p.rec("sq").querySelectorAll(".hops li").map((e) => e.getAttribute("data-el"))).toEqual(["0", null, "1"]);
    expect(p.rec("ch").querySelectorAll(".ch-row, .chp-col")).toHaveLength(4);
  });
});

describe("commenting on an element", () => {
  it("pointing at a bar shows the comment dot, named for the bar", async () => {
    const p = await page();
    expect(p.dot.hidden).toBe(true);
    await p.part("ch", "27 Oct").fire("pointerover");
    expect(p.dot.hidden).toBe(false);
    expect(p.dot.getAttribute("aria-label")).toBe("Comment on Bar · 27 Oct: 31 orders");
    // Leaving starts a wait, then the dot goes.
    await p.main.fire("pointerleave");
    expect(p.dot.hidden).toBe(false);
    p.timers.pop()!();
    expect(p.dot.hidden).toBe(true);
  });
  it("keyboard focus shows it too", async () => {
    const p = await page();
    await p.part("tl", "1").fire("focusin");
    expect(p.dot.hidden).toBe(false);
    expect(p.dot.getAttribute("aria-label")).toBe("Comment on Moment · 2 Dec 2026: Refunded");
  });
  it("the dot opens the existing comment composer with the anchor chip", async () => {
    const p = await page();
    await p.part("ch", "27 Oct").fire("pointerover");
    await p.dot.fire("click");
    expect(p.pop.hidden).toBe(false);
    expect(p.document.getElementById("ask-more")!.hidden).toBe(false);
    const chip = p.document.getElementById("ask-chip") as El;
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe("Bar · 27 Oct: 31 orders");
    expect(p.document.getElementById("ask-label")!.textContent).toBe("Your comment");
    expect(p.getCur()).toMatchObject({ recordId: "ch", element: "27 Oct", scope: "record" });
    expect(p.dot.hidden).toBe(true);
  });
  it("c on a focused element opens it from the keyboard; other keys and modified keys do not", async () => {
    const p = await page();
    const box = p.part("fl", "C");
    await box.fire("keydown", { key: "x" } as never);
    await box.fire("keydown", { key: "c", metaKey: true } as never);
    expect(p.pop.hidden).toBe(true);
    const e = await box.fire("keydown", { key: "c" } as never);
    expect(e.defaultPrevented).toBe(true);
    expect(p.pop.hidden).toBe(false);
    expect(p.document.getElementById("ask-chip")!.textContent).toBe("Box · Checkout");
    // c typed somewhere that is not an element does nothing here.
    const q = await page();
    await q.rec("cl").fire("keydown", { key: "c" } as never);
    expect(q.pop.hidden).toBe(true);
  });
  it("sending saves a comment anchored to (record, element) through /reviews", async () => {
    const p = await page();
    await p.comment(p.part("ch", "27 Oct"), "Is this the mandate?");
    const post = p.sent.find((s) => s.method === "POST")!;
    expect(post.url).toBe("/reviews");
    expect(post.body).toMatchObject({ kind: "comment", text: "Is this the mandate?", lens: "po", anchor: { recordId: "ch", element: "27 Oct", quote: "", scope: "record" } });
    expect(p.store).toHaveLength(1);
    expect(p.pop.hidden).toBe(true);
    expect(p.document.getElementById("ask-chip")!.hidden).toBe(true);
  });
  it("the thread shows in the record with the anchor chip, and the element carries a count badge", async () => {
    const p = await page();
    await p.comment(p.part("ch", "27 Oct"), "Is this the mandate?");
    const card = p.rec("ch").querySelector(".query") as El;
    expect(card.getAttribute("data-state")).toBe("open");
    const chip = card.querySelector("button.q-el") as El;
    expect(chip.textContent).toBe("Bar · 27 Oct: 31 orders");
    expect(card.querySelector(".qquote")).toBeNull();
    expect(card.querySelector(".qtext")!.textContent).toBe("Is this the mandate?");
    const badge = p.part("ch", "27 Oct").querySelector(".el-n") as El;
    expect(badge.textContent).toBe("1");
    expect(badge.getAttribute("aria-label")).toBe("1 comment on Bar · 27 Oct: 31 orders");
    expect(p.part("ch", "20 Oct").querySelector(".el-n")).toBeNull();
    // A second comment on the same bar: one badge, counting two.
    await p.comment(p.part("ch", "27 Oct"), "And the on-sale?");
    expect(p.rec("ch").querySelectorAll(".el-n").map((b) => b.textContent)).toEqual(["2"]);
    // The header list names the element, not "Whole record".
    expect(p.document.getElementById("asks-list")!.textContent).toContain("Comment: Bar · 27 Oct: 31 orders");
  });
  it("the chip scrolls to the element and flashes it; the badge goes to the thread", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "tl", "1")] });
    const row = p.part("tl", "1");
    const chip = p.rec("tl").querySelector("button.q-el") as El;
    await chip.fire("click");
    expect(row.scrolled).toHaveLength(1);
    expect(row.classList.contains("el-flash")).toBe(true);
    for (const t of p.timers.splice(0)) t();
    expect(row.classList.contains("el-flash")).toBe(false);
    const card = p.rec("tl").querySelector(".query") as El;
    await (row.querySelector(".el-n") as El).fire("click");
    expect(card.focused).toBe(1);
  });
  it("badges inside a drawing are drawn in the drawing, on boxes, arrows and messages", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "fl", "B>C"), review("ask-20261206T000001-aaaa", "fl", "P"), review("ask-20261206T000002-aaaa", "sq", "1")] });
    const edge = p.part("fl", "B>C");
    const b = edge.querySelector(".el-n") as El;
    expect(b.tag).toBe("g");
    expect(b.querySelector("circle")!.getAttribute("cx")).toBe(edge.getAttribute("data-bx"));
    expect(b.querySelector("text")!.textContent).toBe("1");
    expect(b.getAttribute("role")).toBe("button");
    expect(p.part("fl", "P").querySelector(".el-n")).not.toBeNull();
    expect(p.part("sq", "1").querySelector(".el-n")).not.toBeNull();
    // The list view of the same drawing carries the badge too: under 480px it is the view.
    expect(p.rec("sq").querySelectorAll(".hops li .el-n")).toHaveLength(1);
    expect(p.rec("fl").querySelectorAll(".hops li .el-n")).toHaveLength(1);
    // Enter on the drawn badge opens the thread, as a click does.
    const card = p.rec("fl").querySelector(".query") as El;
    await b.fire("keydown", { key: "Enter" } as never);
    expect(card.focused).toBe(1);
  });
  it("an options row and a figure hotspot keep valid markup: the badge sits in the heading cell, or beside the dot", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "op", "B"), review("ask-20261206T000001-aaaa", "fg", "2"), review("ask-20261206T000002-aaaa", "im", "tile")] });
    const row = p.part("op", "B");
    expect(row.querySelector("th .el-n")!.textContent).toBe("1");
    expect(row.children.every((c) => c.tag === "th" || c.tag === "td")).toBe(true);
    const spot = p.part("fg", "2");
    expect(spot.querySelector(".el-n")).toBeNull();
    expect(spot.nextElementSibling?.classList.contains("el-n")).toBe(true);
    expect(p.part("im", "tile").querySelector(".el-n")).not.toBeNull();
  });
  it("a resolved thread keeps a quiet badge; a discarded one has none", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "ch", "20 Oct", { status: "resolved" }), review("ask-20261206T000001-aaaa", "ch", "27 Oct", { status: "discarded" })] });
    expect(p.part("ch", "20 Oct").querySelector(".el-n")!.classList.contains("done")).toBe(true);
    expect(p.part("ch", "27 Oct").querySelector(".el-n")).toBeNull();
  });
  it("an orphaned anchor still lists the thread, with an 'element no longer exists' chip and no badge", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "ch", "28 Oct")] });
    const card = p.rec("ch").querySelector(".query") as El;
    expect(card.querySelector(".qtext")!.textContent).toBe("Why?");
    const gone = card.querySelector(".q-el-gone") as El;
    expect(gone.textContent).toBe("28 OctElement no longer exists");
    expect(gone.tag).toBe("p");
    expect(card.querySelector("button.q-el")).toBeNull();
    expect(p.main.querySelectorAll(".el-n")).toHaveLength(0);
    // Not "outdated": the comment still reads; only its anchor is gone.
    expect(card.getAttribute("data-state")).toBe("open");
    expect(p.document.getElementById("asks-list")!.textContent).toContain("28 Oct (element no longer exists)");
  });
  it("a changed number does not make an element comment stale", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "ch", "27 Oct", { anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "an-old-hash", element: "27 Oct" } })] });
    expect(p.rec("ch").querySelector(".query")!.getAttribute("data-state")).toBe("open");
    expect(p.rec("ch").querySelector("button.q-el")).not.toBeNull();
  });
  it("a hostile key in a hand-edited review is shown as text and matches nothing", async () => {
    const evil = `"],[data-el] <img src=x onerror=alert(1)> <script>alert(2)</script>`;
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "ch", evil), review("ask-20261206T000001-aaaa", "ch", "__proto__")] });
    const gone = p.rec("ch").querySelectorAll(".q-el-gone");
    expect(gone).toHaveLength(2);
    expect(gone[0]!.querySelector(".q-el-k")!.textContent).toBe(evil);
    // Text, not markup: the only image in the page is the figure's own, and no script element exists.
    expect(p.main.querySelectorAll("img")).toHaveLength(1);
    expect(p.main.querySelectorAll("script")).toHaveLength(0);
    expect(p.main.querySelectorAll(".el-n")).toHaveLength(0);
  });
  it("hostile label text reaches the chip as text", async () => {
    const d = load(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s depth=summary kind=bar x=w y=n unit=u caption=c status=approved}\n\`\`\`csv\nw,n\n"a"" onmouseover=""alert(1)",1\n&lt;b&gt;,2\n\`\`\`\n:::\n`);
    const p = await page({ doc: d });
    const key = `a" onmouseover="alert(1)`;
    const row = p.part("ch", key);
    expect(Object.keys(row.attrs).filter((k) => /^on/.test(k))).toEqual([]);
    await p.comment(row, "hm");
    expect(p.store[0]!.anchor.element).toBe(key);
    expect(p.rec("ch").querySelector("button.q-el")!.textContent).toBe(`Bar · ${key}: 1 u`);
    expect(p.part("ch", "&lt;b&gt;").getAttribute("data-el-label")).toBe(`Bar · &lt;b&gt;: 2 u`);
  });
  it("when the server refuses the key nothing is drawn and the composer says why", async () => {
    const p = await page();
    const row = p.part("ch", "27 Oct");
    row.setAttribute("data-el", "tampered");
    await p.comment(row, "x");
    expect(p.store).toHaveLength(0);
    expect(p.main.querySelectorAll(".query, .el-n")).toHaveLength(0);
    expect(p.document.getElementById("ask-msg")!.textContent).toContain("anchor.element is not an element of that record");
  });
  it("with no server the dot explains instead of opening a form that cannot save", async () => {
    const p = await page({ up: false });
    await p.part("ch", "27 Oct").fire("pointerover");
    await p.dot.fire("click");
    expect(p.pop.hidden).toBe(false);
    expect(p.document.getElementById("ask-more")!.hidden).toBe(true);
    expect(p.document.getElementById("ask-msg")!.textContent).toContain("server is not running");
  });
});
