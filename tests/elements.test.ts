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
import { ELEMENTS_CSS, MAX_ELEMENT_KEY, elementKeys, elementsOf, validElementKey } from "../src/elements.js";
import { startServer, validateRequest, type Review } from "../src/server.js";
import { orphanedAnchors } from "../src/lint.js";
import { buildRequest } from "../src/ask-core.js";
import type { Doc as LDoc, FigureLoad } from "../src/records.js";
import { Doc, El, FakeStorage, h, parseHtml } from "./fake-dom.js";
import { STORAGE_PREFIX } from "../src/brand.js";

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
    // A message, a timeline row and a hotspot are keyed by what they say, with the old position kept for old comments.
    expect(elementsOf(byId(d, "sq")).map((e) => [e.key, e.legacy])).toEqual([["Buyer > Bank: Approve?", "0"], ["Bank > Buyer: Approved", "1"]]);
    expect(elementsOf(byId(d, "tl"))).toEqual([{ key: "2026-12-01 Paid", label: "Moment · 1 Dec 2026: Paid", legacy: "0" }, { key: "2026-12-02 Refunded", label: "Moment · 2 Dec 2026: Refunded", legacy: "1" }]);
    expect(elementsOf(byId(d, "op")).map((e) => e.key)).toEqual(["A", "B"]);
    expect(elementsOf(byId(d, "fg")).map((e) => [e.key, e.legacy])).toEqual([["Hold timer", "1"], ["Pay button", "2"]]);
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
  it("a chart label that holds hidden characters or is far too long is not an element; one with < or > is", () => {
    const long = "x".repeat(MAX_ELEMENT_KEY + 1);
    const hostile = load(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s kind=bar x=w y=n unit=u caption=c status=approved}\n\`\`\`csv\nw,n\n<img src=x onerror=alert(1)>,1\nok,2\n${long},3\n\`\`\`\n:::\n`);
    expect(elementsOf(byId(hostile, "ch")).map((e) => e.key)).toEqual(["<img src=x onerror=alert(1)>", "ok"]);
    // A hidden character in a csv cell is refused by the parser now (the key check below stays as the second wall).
    expect(parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s kind=bar x=w y=n unit=u caption=c status=approved}\n\`\`\`csv\nw,n\na\u202eb,4\n\`\`\`\n:::\n`, "doc.md").errors).toHaveLength(1);
    for (const bad of ["", " lead", "\u0000", "a\u200bb", long, 7, null, undefined, {}]) expect(validElementKey(bad)).toBe(false);
    for (const ok of ["B>C", "a<b", "x < 5 > y", "27 Oct", `it's "quoted" & more`, "__proto__"]) expect(validElementKey(ok)).toBe(true);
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
    for (const el of ["28 Oct", "B>C", "27 oct", "0", "tile", "__proto__", "constructor", "toString", "<img src=x onerror=alert(1)>"]) {
      const r = check({ element: el });
      expect(r).toEqual({ ok: false, error: "anchor.element is not an element of that record" });
    }
    // Another record's key, a record with no elements, a hidden record's key.
    expect(check({ recordId: "cl", element: "27 Oct" }).ok).toBe(false);
    expect(check({ recordId: "secret", element: "w1" }).ok).toBe(false);
  });
  it("a position is never accepted for a new comment: only the content key is", () => {
    for (const [rec, pos] of [["sq", "0"], ["tl", "1"], ["fg", "2"]]) expect(check({ recordId: rec, element: pos })).toEqual({ ok: false, error: "anchor.element is not an element of that record" });
    expect(check({ recordId: "sq", element: "Bank > Buyer: Approved" }).ok).toBe(true);
    expect(check({ recordId: "tl", element: "2026-12-02 Refunded" }).ok).toBe(true);
    expect(check({ recordId: "fg", element: "Pay button" }).ok).toBe(true);
  });
  it("refuses control characters, the wrong type and an over-long key before it looks anything up", () => {
    expect(check({ element: "27 Oct\u0000" })).toEqual({ ok: false, error: "anchor.element must not hold control or direction characters, or spaces at either end" });
    expect(check({ element: "27\u202e Oct" }).ok).toBe(false);
    expect(check({ element: " 27 Oct" }).ok).toBe(false);
    expect(check({ element: "x".repeat(MAX_ELEMENT_KEY + 1) })).toEqual({ ok: false, error: `anchor.element is longer than ${MAX_ELEMENT_KEY} characters` });
    for (const el of [7, null, ["27 Oct"], { key: "27 Oct" }, true]) expect(check({ element: el })).toEqual({ ok: false, error: "anchor.element must be a string" });
  });
  it("without the doc's keys only the shape is checked (the pure helper)", () => {
    expect(validateRequest(req({ element: "anything" })).ok).toBe(true);
    expect(validateRequest(req({ element: "a\u202eb" })).ok).toBe(false);
  });
});

describe("docto serve: element comments are stored through /reviews", () => {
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
    dir = mkdtempSync(join(tmpdir(), "docto-el-"));
    // The figure's file is not needed to comment on its hotspots; the doc only has to parse.
    writeFileSync(join(dir, "doc.md"), SRC);
    server = await startServer({ file: join(dir, "doc.md"), port: 0 });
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

describe("orphaned anchors (docto check)", () => {
  const d = load();
  const ID = (i: number) => `ask-2026120${i}T000000-abcd`;
  const setup = (reviews: Record<string, unknown>[]) => {
    const dir = mkdtempSync(join(tmpdir(), "docto-orph-"));
    mkdirSync(join(dir, "reviews"));
    // Named as the server names them, the id inside matching: check reads no other file.
    reviews.forEach((r, i) => writeFileSync(join(dir, "reviews", `${ID(i)}.json`), JSON.stringify(typeof r === "object" ? { ...r, id: ID(i) } : r)));
    return join(dir, "doc.md");
  };
  const rev = (id: string, anchor: Record<string, unknown>, status = "pending") => ({ id, kind: "comment", status, text: "t", anchor: { recordId: "ch", quote: "", ...anchor } });
  it("warns when the element is gone, at the record's line", () => {
    const w = orphanedAnchors(setup([rev("ask-1", { element: "28 Oct" }), rev("ask-2", { element: "27 Oct" }), rev("ask-3", {})]), d);
    expect(w).toHaveLength(1);
    expect(w[0]).toEqual({ line: byId(d, "ch").line, rule: "comment-orphaned-anchor", message: `ch: comment ${ID(0)} points at "28 Oct", which no longer exists; resolve the comment or re-anchor it` });
  });
  it("warns when the whole record is gone, and leaves resolved and discarded threads alone", () => {
    const w = orphanedAnchors(setup([rev("ask-1", { recordId: "deleted", element: "x" }), rev("ask-2", { element: "gone" }, "resolved"), rev("ask-3", { element: "gone" }, "discarded")]), d);
    expect(w.map((x) => x.message)).toEqual([`deleted: comment ${ID(0)} points at "x", which no longer exists; resolve the comment or re-anchor it`]);
    expect(w[0]!.line).toBe(1);
  });
  it("a hand-edited review file cannot inject into the terminal or flood it", () => {
    const w = orphanedAnchors(setup([{ id: "ask-20261200T000000-abcd", kind: "comment", anchor: { recordId: "ch\u0007\u001b[31mred", element: "e\u001b[2J" + "z".repeat(5000) } }, { anchor: { element: 7 } }, "not an object" as never, { anchor: null }]), d);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).not.toMatch(/[\u0000-\u001f]/);
    expect(w[0]!.message.length).toBeLessThan(260);
  });
  it("reads only the files the server would serve: its id pattern, the id inside matching the name", () => {
    const file = setup([]);
    const dir = join(file, "..", "reviews");
    const body = (id: string) => JSON.stringify(rev(id, { element: "gone" }));
    writeFileSync(join(dir, "notes.json"), body("notes"));
    writeFileSync(join(dir, "ask-20261201T000000-abcd.json"), body("ask-20261209T999999-zzzz"));
    writeFileSync(join(dir, "ask-20261202T000000-ABCD.json"), body("ask-20261202T000000-ABCD"));
    expect(orphanedAnchors(file, d)).toEqual([]);
  });
  it("a comment on a record that was hidden afterwards is not reported: its element is not gone, the record is not drawn", () => {
    const hid = load(SRC.replace(":::chart{id=ch section=s depth=summary", ":::chart{id=ch section=s visibility=hidden depth=summary"));
    expect(byId(hid, "ch").visibility).toBe("hidden");
    expect(orphanedAnchors(setup([rev("x", { element: "27 Oct" }), rev("x", { element: "no such bar" })]), hid)).toEqual([]);
  });
  it("a comment saved by position is reported: a position moves when the drawing is edited", () => {
    const w = orphanedAnchors(setup([rev("x", { recordId: "tl", element: "1" }), rev("x", { recordId: "tl", element: "2026-12-02 Refunded" }), rev("x", { recordId: "tl", element: "7" })]), d);
    expect(w.map((x) => x.message)).toEqual([
      `tl: comment ${ID(0)} is anchored by position ("1"), which moves when the drawing is edited; comment on the element again and resolve this one`,
      `tl: comment ${ID(2)} points at "7", which no longer exists; resolve the comment or re-anchor it`,
    ]);
  });
  it("no reviews folder, no warnings", () => {
    expect(orphanedAnchors(join(mkdtempSync(join(tmpdir(), "docto-orph-")), "doc.md"), d)).toEqual([]);
  });
});

describe("a comment never moves to another element", () => {
  // The doc as it was when the comments were made, and after an earlier row, message and hotspot were put in.
  const before = load();
  const AFTER = SRC
    .replace("2026-12-01 | Paid", "2026-12-01 | Paid\n2026-11-30 | Seats held")
    .replace("Buyer->>Bank: Approve?", "Buyer->>Bank: Hello\nBuyer->>Bank: Approve?")
    .replace("25,25,Hold timer\n75,75,Pay button", "75,75,Pay button\n50,50,New spot\n25,25,Hold timer");
  const after = load(AFTER);
  const hashOf = (d: LDoc, id: string) => /data-hash="([^"]*)"/.exec(new RegExp(`<details[^>]*data-record-id="${id}"[^>]*>`).exec(renderLens(d, "po"))![0])![1]!;

  it("content keys are the same before and after for the elements that did not change", () => {
    for (const [id, key] of [["tl", "2026-12-02 Refunded"], ["tl", "2026-12-01 Paid"], ["sq", "Buyer > Bank: Approve?"], ["sq", "Bank > Buyer: Approved"], ["fg", "Hold timer"], ["fg", "Pay button"]] as const) {
      expect(elementKeys(before).get(id)!.has(key)).toBe(true);
      expect(elementKeys(after).get(id)!.has(key)).toBe(true);
    }
    // The positions did change: that is why they are not keys any more.
    expect(elementsOf(byId(before, "tl")).find((e) => e.key === "2026-12-01 Paid")!.legacy).toBe("0");
    expect(elementsOf(byId(after, "tl")).find((e) => e.key === "2026-12-01 Paid")!.legacy).toBe("1");
  });
  it("two messages or rows that say the same thing are told apart by a count, and stay valid keys", () => {
    const twice = load(SRC.replace("Bank-->>Buyer: Approved", "Buyer->>Bank: Approve?\nBank-->>Buyer: Approved"));
    expect(elementsOf(byId(twice, "sq")).map((e) => e.key)).toEqual(["Buyer > Bank: Approve?", "Buyer > Bank: Approve? #2", "Bank > Buyer: Approved"]);
    // Long content is cut, so the key always fits; two that are the same once cut are still told apart.
    const figs = load(SRC.replace("25,25,Hold timer", `25,25,${"x".repeat(110)}a\n30,30,${"x".repeat(110)}b`));
    const fk = elementsOf(byId(figs, "fg")).map((e) => e.key);
    for (const k of fk) expect(validElementKey(k)).toBe(true);
    expect(new Set(fk).size).toBe(3);
  });
  it("after an earlier timeline row, message and hotspot are inserted, each comment is still on the element it was made on", async () => {
    const saved = [review("ask-20261206T000000-aaaa", "tl", "2026-12-02 Refunded"), review("ask-20261206T000001-aaaa", "sq", "Bank > Buyer: Approved"), review("ask-20261206T000002-aaaa", "fg", "Hold timer")];
    const p = await page({ doc: after, reviews: saved });
    const badged = (id: string) => p.rec(id).querySelectorAll("[data-el]").filter((e) => e.querySelector(".el-n") || e.nextElementSibling?.classList.contains("el-n")).map((e) => e.getAttribute("data-el-label"));
    expect(badged("tl")).toEqual(["Moment · 2 Dec 2026: Refunded"]);
    expect([...new Set(badged("sq"))]).toEqual(["Message · Bank → Buyer: Approved"]);
    // The hotspot moved from first to third: the comment went with it, not to whatever is first now.
    expect(badged("fg")).toEqual(["Spot 3 · Hold timer"]);
    expect(cardOn(p.rec("fg").querySelector(".query") as El)).toBe("Spot 3 · Hold timer");
    expect(p.main.querySelectorAll('.query[data-state="outdated"]')).toHaveLength(0);
  });
  it("a comment whose element was reworded is orphaned, not moved to its neighbour", async () => {
    const reworded = load(SRC.replace("2026-12-02 | Refunded | By hand", "2026-12-02 | Money returned | By hand"));
    const p = await page({ doc: reworded, reviews: [review("ask-20261206T000000-aaaa", "tl", "2026-12-02 Refunded")] });
    expect(p.rec("tl").querySelectorAll(".el-n")).toHaveLength(0);
    expect(p.rec("tl").querySelector(".q-el-gone")!.textContent).toBe("2026-12-02 RefundedElement no longer exists");
  });
  it("a comment saved by position still shows on its element while the record is unchanged", async () => {
    const legacy = review("ask-20261206T000000-aaaa", "tl", "1");
    legacy.anchor.recordHash = hashOf(before, "tl");
    const p = await page({ reviews: [legacy] });
    expect(badgeN(p.part("tl", "2026-12-02 Refunded").querySelector(".el-n") as El)).toBe(1);
    expect(p.rec("tl").querySelector(".query")!.getAttribute("data-state")).toBe("open");
    // The card names the element it found by position.
    expect(cardOn(p.rec("tl").querySelector(".query") as El)).toBe("Moment · 2 Dec 2026: Refunded");
  });
  it("once the record changes, a comment saved by position is outdated and shown on no element at all", async () => {
    const olds = [["tl", "1"], ["sq", "1"], ["fg", "1"]].map(([rec, pos], i) => {
      const r = review(`ask-20261206T00000${i}-aaaa`, rec!, pos!);
      r.anchor.recordHash = hashOf(before, rec!);
      return r;
    });
    expect(hashOf(after, "tl")).not.toBe(hashOf(before, "tl"));
    const p = await page({ doc: after, reviews: olds });
    // Position 1 is now another row, another message, another hotspot: none of them gets the badge or the chip.
    expect(p.main.querySelectorAll(".el-n")).toHaveLength(0);
    for (const id of ["tl", "sq", "fg"]) {
      const card = p.rec(id).querySelector(".query")!;
      expect(card.getAttribute("data-state")).toBe("outdated");
      expect(cardOn(card)).toBe("a part of a drawing");
      expect(card.querySelector(".q-el-gone")!.textContent).toBe("1The drawing changed since this comment");
      expect(card.querySelector(".qtext")!.textContent).toBe("Why?");
    }
    expect(p.document.getElementById("asks-list")!.querySelectorAll(".status-outdated").map((e) => e.textContent)).toEqual(["Text changed", "Text changed", "Text changed"]);
    // A position with no hash on file cannot be trusted either.
    const q = await page({ reviews: [review("ask-20261206T000000-aaaa", "tl", "1")] });
    expect(q.main.querySelectorAll(".el-n")).toHaveLength(0);
    expect(q.rec("tl").querySelector(".query")!.getAttribute("data-state")).toBe("outdated");
  });
  it("a new comment on a message is saved under its content key", async () => {
    const p = await page();
    await p.comment(p.part("sq", "Bank > Buyer: Approved"), "How late?");
    expect(p.store[0]!.anchor.element).toBe("Bank > Buyer: Approved");
  });
});

describe("a comment on a record that is hidden", () => {
  const HIDDEN_SRC = SRC.replace(":::chart{id=ch section=s depth=summary", ":::chart{id=ch section=s visibility=hidden depth=summary");
  it("GET /reviews leaves out the element and the quoted words once the record is hidden; the file keeps them", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-hid-"));
    writeFileSync(join(dir, "doc.md"), SRC);
    const server = await startServer({ file: join(dir, "doc.md"), port: 0 });
    const port = (server.address() as { port: number }).port;
    const call = (method: string, body?: unknown) => new Promise<{ status: number; json: any }>((resolve, reject) => {
      const payload = body === undefined ? "" : JSON.stringify(body);
      const rq = request({ host: "127.0.0.1", port, method, path: "/reviews", headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) } }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
      });
      rq.on("error", reject); rq.end(payload);
    });
    try {
      const anchor = { recordId: "ch", prefix: "", suffix: "", scope: "record", recordHash: "" };
      const el = await call("POST", { kind: "comment", lens: "po", reader: "blake", text: "On the bar", anchor: { ...anchor, quote: "", element: "27 Oct" } });
      const quote = await call("POST", { kind: "comment", lens: "po", reader: "blake", text: "On the words", anchor: { ...anchor, scope: "passage", quote: "Orders a week", prefix: "secret before ", suffix: " secret after" } });
      const other = await call("POST", { kind: "comment", lens: "po", reader: "blake", text: "Elsewhere", anchor: { ...anchor, recordId: "tl", quote: "", element: "2026-12-01 Paid" } });
      expect([el.status, quote.status, other.status]).toEqual([201, 201, 201]);
      const shown = (await call("GET")).json.reviews as Review[];
      expect(shown.find((r) => r.id === el.json.id)!.anchor.element).toBe("27 Oct");
      expect(shown.find((r) => r.id === quote.json.id)!.anchor.quote).toBe("Orders a week");
      // The author hides the chart.
      writeFileSync(join(dir, "doc.md"), HIDDEN_SRC);
      const after = (await call("GET")).json.reviews as Review[];
      const a = after.find((r) => r.id === el.json.id)!, b = after.find((r) => r.id === quote.json.id)!;
      expect("element" in a.anchor).toBe(false);
      expect(a.text).toBe("On the bar");
      expect(b.anchor).toMatchObject({ recordId: "ch", quote: "", prefix: "", suffix: "" });
      expect(JSON.stringify(after)).not.toMatch(/27 Oct|Orders a week|secret/);
      // A comment on a record still shown is untouched.
      expect(after.find((r) => r.id === other.json.id)!.anchor.element).toBe("2026-12-01 Paid");
      // Nothing was rewritten on disk: showing the record again brings the anchor back.
      expect(JSON.parse(readFileSync(join(dir, "reviews", `${el.json.id}.json`), "utf8")).anchor.element).toBe("27 Oct");
      writeFileSync(join(dir, "doc.md"), SRC);
      expect(((await call("GET")).json.reviews as Review[]).find((r) => r.id === el.json.id)!.anchor.element).toBe("27 Oct");
    } finally { server.close(); }
  });
  it("a hidden record's comment, as the server now sends it, draws nothing and names nothing", async () => {
    const hid = load(HIDDEN_SRC);
    const stripped = review("ask-20261206T000000-aaaa", "ch", "");
    delete (stripped.anchor as { element?: string }).element;
    const p = await page({ doc: hid, reviews: [stripped] });
    expect(p.main.querySelectorAll(".query, .el-n, .q-el-gone")).toHaveLength(0);
    expect(p.document.getElementById("asks-list")!.textContent).toContain("Whole record (That record is not in this doc)");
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
  // The fake DOM has no layout, and the dot is not shown for a part with no box on screen (scrolled under the bar): every part and record is given one.
  for (const e of main.querySelectorAll("[data-el], [data-record-id]")) e.box = { left: 100, top: 100, right: 300, bottom: 140, width: 200, height: 40 };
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
    // A reader who has already given their name: the name step has its own tests (ask-author.test.ts).
    localStorage: new FakeStorage({ [`${STORAGE_PREFIX}-name`]: "blake" }),
  };
  const names = Object.keys(env);
  const api = new Function(...names, `${askScript()}\nreturn {probe,applyAsks,elFind,elHide,hide,getElAt:()=>elAt,getCur:()=>cur,getAsks:()=>asks};`)(...names.map((k) => env[k])) as {
    probe: () => Promise<void>; applyAsks: () => void; elHide: () => void; hide: () => void; getElAt: () => El | null; elFind: (rec: El | null, key: string) => El | null; getCur: () => Record<string, unknown> | null; getAsks: () => Review[];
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
    (document.getElementById("ask-needs") as El).checked = true;
    await (document.getElementById("ask-more") as El).fire("submit");
  };
  return { document, main, rec, part, dot, pop, sent, store, timers, comment, ...api };
}
const review = (id: string, recordId: string, element: string, extra: Partial<Review> = {}): Review => ({ id, doc: "doc.md", created: "2026-12-06T00:00:00Z", reader: "jonas", lens: "po", kind: "comment", text: "Why?", status: "pending", anchor: { recordId, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", element }, ...extra });

/** What a card says it is on: its one line's name, "jonas, on <part>: <words>". The target chip left with U4 (fbf037b). */
const cardOn = (card: El) => /, on (.*): [^:]*$/.exec(card.querySelector(".q-tg")!.getAttribute("aria-label") ?? "")?.[1] ?? null;
/** A badge's count: the glyph alone for one thread, the number beside it past one (r2-editing 5, bfe71cf). */
const badgeN = (b: El) => Number(/^(\d+) comments? on /.exec(b.getAttribute("aria-label") ?? "")![1]);

describe("element markup", () => {
  it("every commentable part carries its key and chip text, and is a tab stop", async () => {
    const p = await page();
    // A drawing and its list view carry the same keys, so each is listed once here.
    const keysIn = (id: string) => [...new Set(p.rec(id).querySelectorAll("[data-el]").map((e) => e.getAttribute("data-el")))];
    expect(keysIn("ch")).toEqual(["20 Oct", "27 Oct", "3 Nov, late"]);
    expect(keysIn("fl").sort()).toEqual(["B", "B>C", "C", "C>P", "P"]);
    expect(keysIn("sq")).toEqual(["Buyer > Bank: Approve?", "Bank > Buyer: Approved"]);
    expect(keysIn("tl")).toEqual(["2026-12-01 Paid", "2026-12-02 Refunded"]);
    expect(keysIn("op")).toEqual(["A", "B"]);
    expect(keysIn("fg")).toEqual(["Hold timer", "Pay button"]);
    expect(keysIn("im")).toEqual(["tile"]);
    expect(keysIn("cl")).toEqual([]);
    // Reachable by keyboard: every part can take focus (a tab stop, or reached with the arrow keys from one).
    // A step-list row is pointed at, never walked to (data-el-cell): its numbered step button is the keyboard's part.
    for (const e of p.main.querySelectorAll("[data-el]")) {
      if (e.hasAttribute("data-el-cell")) { expect(e.getAttribute("tabindex")).toBeNull(); expect(["0", "-1"]).toContain(e.querySelector("button.fl-step")!.getAttribute("tabindex")); }
      else expect(["0", "-1"]).toContain(e.getAttribute("tabindex"));
    }
    // The page marks up exactly the keys the server will accept.
    const keys = elementKeys(load());
    for (const e of p.main.querySelectorAll("[data-el]")) expect(keys.get(e.closest("[data-record-id]")!.getAttribute("data-record-id")!)!.has(e.getAttribute("data-el")!)).toBe(true);
  });
  it("the second arrow between the same two boxes, and the second row with the same label, are drawn but not keyed", async () => {
    const p = await page();
    expect(p.rec("fl").querySelectorAll(".fl-edge")).toHaveLength(3);
    expect(p.rec("fl").querySelectorAll(".fl-edge[data-el]")).toHaveLength(2);
    // The step list is the playback: "Start at Buyer", then a row an arrow.
    expect(p.rec("fl").querySelectorAll(".hops li")).toHaveLength(4);
    expect(p.rec("fl").querySelectorAll(".hops li[data-el]").map((e) => e.getAttribute("data-el"))).toEqual(["B>C", "C>P"]);
    // A sequence's list rows are keyed like its messages; the note row is not an element.
    expect(p.rec("sq").querySelectorAll(".hops li").map((e) => e.getAttribute("data-el"))).toEqual(["Buyer > Bank: Approve?", null, "Bank > Buyer: Approved"]);
    expect(p.rec("ch").querySelectorAll(".ch-row, .chp-col")).toHaveLength(4);
  });
});

describe("keyboard: one tab stop a drawing, arrows inside it", () => {
  const stops = (rec: El, within: string) => rec.querySelectorAll(`${within} [data-el]`).filter((e) => e.getAttribute("tabindex") === "0").map((e) => e.getAttribute("data-el"));
  it("each drawing has exactly one tab stop, its first part", async () => {
    const p = await page();
    expect(stops(p.rec("ch"), ".chp-plot")).toEqual(["20 Oct"]);
    expect(stops(p.rec("fl"), ".fl-svg")).toHaveLength(1);
    // The step list's one stop is a step button, not a row.
    expect(stops(p.rec("fl"), ".hops")).toEqual([]);
    expect(p.rec("fl").querySelectorAll(".hops button.fl-step").filter((b) => b.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(stops(p.rec("tl"), ".tl")).toEqual(["2026-12-01 Paid"]);
    expect(stops(p.rec("op"), ".opts")).toEqual(["A"]);
    expect(stops(p.rec("fg"), ".fig-img")).toEqual(["Hold timer"]);
    // A drawing and its list view are two stops, not one shared: a message in the drawing, a step button in the list.
    expect(p.rec("sq").querySelectorAll(".fl-svg [data-el]").filter((e) => e.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(p.rec("sq").querySelectorAll(".hops button.fl-step").filter((b) => b.getAttribute("tabindex") === "0")).toHaveLength(1);
  });
  it("the arrow keys, Home and End move focus and the tab stop from part to part, and stop at the ends", async () => {
    const p = await page();
    const bars = p.rec("ch").querySelectorAll(".chp-plot [data-el]");
    const press = async (el: El, key: string) => el.fire("keydown", { key } as never);
    const e = await press(bars[0]!, "ArrowRight");
    expect(e.defaultPrevented).toBe(true);
    expect(bars[1]!.focused).toBe(1);
    expect(stops(p.rec("ch"), ".chp-plot")).toEqual(["27 Oct"]);
    await press(bars[1]!, "ArrowDown");
    expect(bars[2]!.focused).toBe(1);
    await press(bars[2]!, "ArrowRight");
    expect(bars[2]!.focused).toBe(1);
    await press(bars[2]!, "Home");
    expect(bars[0]!.focused).toBe(1);
    await press(bars[0]!, "ArrowLeft");
    expect(bars[0]!.focused).toBe(1);
    await press(bars[0]!, "End");
    expect(stops(p.rec("ch"), ".chp-plot")).toEqual(["3 Nov, late"]);
    // Never out of the drawing into another one.
    expect(p.rec("tl").querySelectorAll("[data-el]").every((r) => r.focused === 0)).toBe(true);
    // With a modifier the key is the browser's.
    const alt = await bars[2]!.fire("keydown", { key: "ArrowLeft", altKey: true } as never);
    expect(alt.defaultPrevented).toBe(false);
  });
  it("a part that is not laid out is skipped, and c still opens the composer on the part reached", async () => {
    const p = await page();
    const rows = p.rec("tl").querySelectorAll(".tl [data-el]");
    await rows[0]!.fire("keydown", { key: "ArrowDown" } as never);
    expect(rows[1]!.focused).toBe(1);
    await rows[1]!.fire("keydown", { key: "c" } as never);
    expect(p.document.getElementById("ask-chip")!.textContent).toBe("Moment · 2 Dec 2026: Refunded");
    const bars = p.rec("ch").querySelectorAll(".chp-plot [data-el]");
    bars[1]!.gone = true;
    await bars[0]!.fire("keydown", { key: "ArrowRight" } as never);
    expect(bars[1]!.focused).toBe(0);
    expect(bars[2]!.focused).toBe(1);
  });
  it("the stop the reader left in a drawing survives the cards being redrawn", async () => {
    const p = await page();
    const bars = p.rec("ch").querySelectorAll(".chp-plot [data-el]");
    await bars[0]!.fire("keydown", { key: "ArrowRight" } as never);
    await p.comment(bars[1]!, "Why?");
    expect(stops(p.rec("ch"), ".chp-plot")).toEqual(["27 Oct"]);
  });
  it("chart rows are named groups", () => {
    const csv = "week,n\n" + Array.from({ length: 14 }, (_, i) => `w${i},${i + 1}`).join("\n");
    const d = load(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s depth=summary kind=bar x=week y=n unit=orders caption=c status=approved}\n\`\`\`csv\n${csv}\n\`\`\`\n:::\n`);
    const rows = parseHtml(renderLens(d, "po")).querySelectorAll(".ch-row");
    expect(rows).toHaveLength(14);
    expect(rows[3]!.getAttribute("role")).toBe("group");
    expect(rows[3]!.getAttribute("aria-label")).toBe("w3: 4 orders");
  });
});

describe("badges, the composer and the pointer", () => {
  it("a chart label with < or > is a key the server accepts and the page finds", async () => {
    const d = load(SRC.replace("20 Oct,11", "<5 days,11"));
    expect(elementKeys(d).get("ch")!.has("<5 days")).toBe(true);
    const p = await page({ doc: d, reviews: [review("ask-20261206T000000-aaaa", "ch", "<5 days")] });
    expect(badgeN(p.part("ch", "<5 days").querySelector(".el-n") as El)).toBe(1);
  });
  it("a badge for one thread goes straight to its card; for several it opens a list, a row a thread", async () => {
    const two = [review("ask-20261206T000000-aaaa", "ch", "27 Oct"), review("ask-20261206T000001-aaaa", "ch", "27 Oct"), review("ask-20261206T000002-aaaa", "ch", "20 Oct")];
    two[1]!.text = "Second   thought\nhere";
    two[1]!.status = "resolved";
    const p = await page({ reviews: two });
    const menu = p.document.body.querySelector(".el-menu")!;
    const one = p.part("ch", "20 Oct").querySelector(".el-n")!, many = p.part("ch", "27 Oct").querySelector(".el-n")!;
    expect(one.getAttribute("aria-haspopup")).toBeNull();
    expect(many.getAttribute("aria-haspopup")).toBe("menu");
    await one.fire("click");
    expect(menu.hidden).toBe(true);
    expect(p.document.getElementById("q-ask-20261206T000002-aaaa")!.focused).toBe(1);
    await many.fire("click");
    expect(menu.hidden).toBe(false);
    const rows = menu.querySelectorAll("button");
    expect(rows.map((b) => b.textContent)).toEqual(["1. Why?", "2. Second thought here (resolved)"]);
    expect(rows[0]!.focused).toBe(1);
    // No card was jumped to yet.
    expect(p.document.getElementById("q-ask-20261206T000000-aaaa")!.focused).toBe(0);
    await rows[0]!.fire("keydown", { key: "ArrowDown" } as never);
    expect(rows[1]!.focused).toBe(1);
    await rows[1]!.fire("click");
    expect(menu.hidden).toBe(true);
    expect(p.document.getElementById("q-ask-20261206T000001-aaaa")!.focused).toBe(1);
    // Escape closes it and gives focus back to the badge.
    await many.fire("click");
    await menu.querySelector("button")!.fire("keydown", { key: "Escape" } as never);
    expect(menu.hidden).toBe(true);
    expect(many.focused).toBe(1);
  });
  it("hostile comment text in the list is text, cut to a line", async () => {
    const r = [review("ask-20261206T000000-aaaa", "ch", "27 Oct"), review("ask-20261206T000001-aaaa", "ch", "27 Oct")];
    r[0]!.text = `<img src=x onerror=alert(1)>${"y".repeat(200)}`;
    const p = await page({ reviews: r });
    await p.part("ch", "27 Oct").querySelector(".el-n")!.fire("click");
    const row = p.document.body.querySelector(".el-menu")!.querySelector("button")!;
    expect(row.querySelectorAll("img")).toHaveLength(0);
    expect(row.textContent.startsWith("1. <img src=x")).toBe(true);
    expect(row.textContent.length).toBeLessThanOrEqual(64);
  });
  it("focus goes back to the part once the comment is sent, or the composer is closed with Escape", async () => {
    const p = await page();
    const bar = p.part("ch", "27 Oct");
    await bar.fire("keydown", { key: "c" } as never);
    expect(p.pop.hidden).toBe(false);
    const before = bar.focused;
    await p.document.body.fire("keydown", { key: "Escape" } as never);
    expect(p.pop.hidden).toBe(true);
    expect(bar.focused).toBe(before + 1);
    await p.comment(bar, "Why?");
    expect(bar.focused).toBeGreaterThan(before + 1);
    // A composer opened on words, not on a part, has nothing to go back to.
    expect(p.getCur()).toBeNull();
  });
  it("an arrow has no pointer cursor: clicking it does nothing; a box does", () => {
    expect(ELEMENTS_CSS).toContain(".fl-node[data-el]{cursor:pointer}");
    expect(ELEMENTS_CSS).not.toMatch(/\.fl-edge\[data-el\][^{]*\{[^}]*cursor:pointer/);
  });
});

describe("the comment dot lets go of its element", () => {
  it("elHide, which a lens switch calls, hides the dot and drops the element it was on", async () => {
    const p = await page();
    const bar = p.part("ch", "27 Oct");
    await bar.fire("pointerover");
    expect(p.getElAt()).toBe(bar);
    p.elHide();
    expect(p.getElAt()).toBeNull();
    expect(p.dot.hidden).toBe(true);
    // A click on the dot after that opens nothing: there is no element behind it.
    await p.dot.fire("click");
    expect(p.pop.hidden).toBe(true);
  });
});

describe("100 element comments on a 500-record doc", () => {
  const charts = Array.from({ length: 100 }, (_, i) => `:::chart{id=ch${i} section=s depth=summary kind=bar x=week y=n unit=orders caption="C${i}" status=approved}\n\`\`\`csv\nweek,n\na,1\nb,2\nc,3\nd,4\n\`\`\`\n:::\n`);
  const claims = Array.from({ length: 400 }, (_, i) => `:::claim{id=c${i} section=s depth=summary status=approved}\nClaim ${i}.\n:::\n`);
  const BIG = `---\ntitle: Big\nsections:\n  - id: s\n    title: S\n---\n\n${[...charts, ...claims].join("\n")}`;
  // 100 comments on 34 charts, three bars each (the last has one).
  const reviews = Array.from({ length: 100 }, (_, i) => review(`ask-20261206T00${String(i).padStart(4, "0")}-aaaa`, `ch${Math.floor(i / 3)}`, ["a", "b", "c"][i % 3]!));

  it("reads the page once per commented record, and finishes reading before it writes the first card", { timeout: 60_000 }, async () => {
    const d = load(BIG);
    expect(d.records).toHaveLength(500);
    const p = await page({ doc: d, reviews: [] });
    p.getAsks().push(...reviews);
    const log: string[] = [];
    let scans = 0;
    const proto = El.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const real = { rects: proto.getClientRects!, insert: proto.insertBefore!, appendChild: proto.appendChild!, qsa: proto.querySelectorAll! };
    proto.getClientRects = function (this: El, ...a: unknown[]) { log.push("read"); return real.rects.apply(this, a); };
    proto.insertBefore = function (this: El, ...a: unknown[]) { if ((a[0] as El).classList?.contains("query")) log.push("write"); return real.insert.apply(this, a); };
    // A card goes into its record's margin column with appendChild (U4); either way in is a write.
    proto.appendChild = function (this: El, ...a: unknown[]) { if ((a[0] as El).classList?.contains("query")) log.push("write"); return real.appendChild.apply(this, a); };
    // Every lookup the pass makes, of any kind: tree searches (querySelectorAll, and querySelector through it), id
    // lookups, walks up the tree, and passes over the list of asks itself. That is the work that grows with the page.
    const count = { searches: 0, byId: 0, closest: 0, listScans: 0, listVisited: 0 };
    proto.querySelectorAll = function (this: El, ...a: unknown[]) { count.searches++; if (a[0] === "[data-el]" && this !== p.main) scans++; return real.qsa.apply(this, a); };
    const realClosest = proto.closest!;
    proto.closest = function (this: El, ...a: unknown[]) { count.closest++; return realClosest.apply(this, a); };
    const docProto = Object.getPrototypeOf(p.document) as Record<string, (...a: unknown[]) => unknown>;
    const realById = docProto.getElementById!;
    docProto.getElementById = function (this: unknown, ...a: unknown[]) { count.byId++; return realById.apply(this, a); };
    // The list of asks: every method that walks it is counted with the number of asks it walks.
    const list = p.getAsks() as unknown as Record<string, unknown> & unknown[];
    const WALKS = ["find", "findIndex", "filter", "some", "every", "forEach", "map", "indexOf", "includes", "reduce", "slice", "concat", "sort", "flatMap", "findLast", "entries", "values", "keys"] as const;
    for (const m of WALKS) {
      const fn = (Array.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)[m]!;
      Object.defineProperty(list, m, { configurable: true, value(this: unknown[], ...a: unknown[]) { count.listScans++; count.listVisited += this.length; return fn.apply(this, a); } });
    }
    Object.defineProperty(list, Symbol.iterator, { configurable: true, value(this: unknown[]) { count.listScans++; count.listVisited += this.length; return Array.prototype[Symbol.iterator].call(this); } });
    try {
      p.applyAsks();
    } finally {
      Object.assign(proto, { getClientRects: real.rects, insertBefore: real.insert, appendChild: real.appendChild, querySelectorAll: real.qsa, closest: realClosest });
      docProto.getElementById = realById;
      for (const m of [...WALKS, Symbol.iterator]) delete (list as unknown as Record<string | symbol, unknown>)[m];
    }
    expect(p.main.querySelectorAll(".query")).toHaveLength(100);
    expect(p.main.querySelectorAll(".el-n")).toHaveLength(100);
    expect(p.rec("ch0").querySelectorAll(".el-n").map(badgeN)).toEqual([1, 1, 1]);
    // Layout is asked for 100 times (once a comment), all of it before the first of the 100 cards goes in.
    expect(log.filter((x) => x === "write")).toHaveLength(100);
    expect(log.lastIndexOf("read")).toBeLessThan(log.indexOf("write"));
    // The parts of a record are listed once for all its comments (34 records), plus once a drawing for its tab stop:
    // not once a comment for the card, again for the list and again for the badge.
    expect(scans).toBeLessThanOrEqual(34 + 100);
    // Counted, not timed (a clock fails under load). Every kind of lookup has its own budget, each a small fixed
    // number per comment; a pass that is quadratic in comments (each of the 100 looking at the other 100, by a tree
    // search, an id lookup, a walk up the tree or a pass over the list of asks) makes 10,000 or more of that kind.
    // Today: 639 tree searches, 1036 walks up, 4 id lookups, and the list of 100 asks is walked twice (200 visits).
    expect(count.searches).toBeLessThan(1500);
    expect(count.closest).toBeLessThan(2500);
    expect(count.byId).toBeLessThan(200);
    expect(count.listVisited).toBeLessThan(2000);
    expect(count.listScans).toBeLessThan(20);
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
    await p.part("tl", "2026-12-02 Refunded").fire("focusin");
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
    expect(post.body).toMatchObject({ kind: "comment", text: "Is this the mandate?", anchor: { recordId: "ch", element: "27 Oct", quote: "", scope: "record" } });
    // One view: a comment carries no lens.
    expect("lens" in post.body).toBe(false);
    expect(p.store).toHaveLength(1);
    expect(p.pop.hidden).toBe(true);
    expect(p.document.getElementById("ask-chip")!.hidden).toBe(true);
  });
  it("the thread shows in the record and names its part, and the element carries a badge", async () => {
    const p = await page();
    await p.comment(p.part("ch", "27 Oct"), "Is this the mandate?");
    const card = p.rec("ch").querySelector(".query") as El;
    expect(card.getAttribute("data-state")).toBe("open");
    expect(cardOn(card)).toBe("Bar · 27 Oct: 31 orders");
    expect(card.querySelector(".q-el-gone")).toBeNull();
    expect(card.querySelector(".qquote")).toBeNull();
    expect(card.querySelector(".qtext")!.textContent).toBe("Is this the mandate?");
    const badge = p.part("ch", "27 Oct").querySelector(".el-n") as El;
    // One thread: the comment glyph alone, no number.
    expect(badge.textContent).toBe("");
    expect(badge.querySelector("svg")).not.toBeNull();
    expect(badge.getAttribute("aria-label")).toBe("1 comment on Bar · 27 Oct: 31 orders");
    expect(p.part("ch", "20 Oct").querySelector(".el-n")).toBeNull();
    // A second comment on the same bar: one badge, counting two.
    await p.comment(p.part("ch", "27 Oct"), "And the on-sale?");
    expect(p.rec("ch").querySelectorAll(".el-n").map((b) => b.textContent)).toEqual(["2"]);
    // The header list names the element, not "Whole record".
    expect(p.document.getElementById("asks-list")!.textContent).toContain("Comment: Bar · 27 Oct: 31 orders");
  });
  it("an open card marks the element it is about for as long as it is open; the badge goes to the thread", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "tl", "2026-12-02 Refunded")] });
    const row = p.part("tl", "2026-12-02 Refunded");
    const card = p.rec("tl").querySelector(".query") as El;
    expect(row.classList.contains("el-on")).toBe(false);
    await (card.querySelector(".q-tg") as El).fire("click");
    expect(card.getAttribute("data-open")).toBe("1");
    expect(row.classList.contains("el-on")).toBe(true);
    // The mark is held, not a flash: timers running out do not clear it; closing the card does.
    for (const t of p.timers.splice(0)) t();
    expect(row.classList.contains("el-on")).toBe(true);
    await (card.querySelector(".q-tg") as El).fire("click");
    expect(row.classList.contains("el-on")).toBe(false);
    await (row.querySelector(".el-n") as El).fire("click");
    expect(card.focused).toBe(1);
  });
  it("badges inside a drawing are drawn in the drawing, on boxes, arrows and messages", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "fl", "B>C"), review("ask-20261206T000001-aaaa", "fl", "P"), review("ask-20261206T000002-aaaa", "sq", "Bank > Buyer: Approved")] });
    const edge = p.part("fl", "B>C");
    const b = edge.querySelector(".el-n") as El;
    expect(b.tag).toBe("g");
    expect(b.querySelector("circle")!.getAttribute("cx")).toBe(edge.getAttribute("data-bx"));
    // One thread: the glyph is drawn (a path), no number.
    expect(b.querySelector("text")).toBeNull();
    expect(b.querySelector("path")).not.toBeNull();
    expect(badgeN(b)).toBe(1);
    expect(b.getAttribute("role")).toBe("button");
    expect(p.part("fl", "P").querySelector(".el-n")).not.toBeNull();
    expect(p.part("sq", "Bank > Buyer: Approved").querySelector(".el-n")).not.toBeNull();
    // The list view of the same drawing carries the badge too: under 480px it is the view.
    expect(p.rec("sq").querySelectorAll(".hops li .el-n")).toHaveLength(1);
    expect(p.rec("fl").querySelectorAll(".hops li .el-n")).toHaveLength(1);
    // Enter on the drawn badge opens the thread, as a click does.
    const card = p.rec("fl").querySelector(".query") as El;
    await b.fire("keydown", { key: "Enter" } as never);
    expect(card.focused).toBe(1);
  });
  it("an options row and a figure hotspot keep valid markup: the badge sits in the heading cell, or beside the dot", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "op", "B"), review("ask-20261206T000001-aaaa", "fg", "Pay button"), review("ask-20261206T000002-aaaa", "im", "tile")] });
    const row = p.part("op", "B");
    expect(badgeN(row.querySelector("th .el-n") as El)).toBe(1);
    expect(row.children.every((c) => c.tag === "th" || c.tag === "td")).toBe(true);
    const spot = p.part("fg", "Pay button");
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
    expect(cardOn(card)).toBe("a part of a drawing");
    expect(p.main.querySelectorAll(".el-n")).toHaveLength(0);
    // Not "outdated": the comment still reads; only its anchor is gone.
    expect(card.getAttribute("data-state")).toBe("open");
    expect(p.document.getElementById("asks-list")!.textContent).toContain("28 Oct (element no longer exists)");
  });
  it("a changed number does not make an element comment stale", async () => {
    const p = await page({ reviews: [review("ask-20261206T000000-aaaa", "ch", "27 Oct", { anchor: { recordId: "ch", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "an-old-hash", element: "27 Oct" } })] });
    expect(p.rec("ch").querySelector(".query")!.getAttribute("data-state")).toBe("open");
    expect(p.rec("ch").querySelector(".q-el-gone")).toBeNull();
    expect(cardOn(p.rec("ch").querySelector(".query") as El)).toBe("Bar · 27 Oct: 31 orders");
    expect(p.part("ch", "27 Oct").querySelector(".el-n")).not.toBeNull();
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
  it("hostile label text reaches the card as text", async () => {
    const d = load(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::chart{id=ch section=s depth=summary kind=bar x=w y=n unit=u caption=c status=approved}\n\`\`\`csv\nw,n\n"a"" onmouseover=""alert(1)",1\n&lt;b&gt;,2\n\`\`\`\n:::\n`);
    const p = await page({ doc: d });
    const key = `a" onmouseover="alert(1)`;
    const row = p.part("ch", key);
    expect(Object.keys(row.attrs).filter((k) => /^on/.test(k))).toEqual([]);
    await p.comment(row, "hm");
    expect(p.store[0]!.anchor.element).toBe(key);
    expect(cardOn(p.rec("ch").querySelector(".query") as El)).toBe(`Bar · ${key}: 1 u`);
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
  it("with no server the dot still opens the comment box: the comment is kept on the page", async () => {
    const p = await page({ up: false });
    await p.comment(p.part("ch", "27 Oct"), "Kept here");
    expect(p.sent.filter((x) => x.method !== "GET")).toEqual([]);
    expect(p.rec("ch").querySelector(".query")!.getAttribute("data-state")).toBe("local");
    expect(p.rec("ch").querySelector(".query .qtext")!.textContent).toBe("Kept here");
  });

});
