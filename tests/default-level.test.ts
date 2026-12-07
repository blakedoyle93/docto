// Wave E 6 (user testing P2 "the default depth on every doc was All", P3 minor 10, the wave E row "default depth=detail
// collapses a fresh doc"): a doc opens at Detail, with its records open; Summary is one click, All opens everything,
// and the reader's choice is kept per doc, in storage when there is one and in memory when there is not.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { DEFAULT_LEVEL, renderDoc, renderLens } from "../src/render.js";
import { FakeStorage, parseHtml, type El } from "./fake-dom.js";
import { honestPage, parse } from "./honest-page.js";
import { wholePage } from "./whole-page.js";

const cli = join(process.cwd(), "dist", "cli.js");
const closed = (p: ReturnType<typeof honestPage>) => p.main.querySelectorAll(".rec").filter((r) => !r.closest("[hidden]") && !r.open).map((r) => r.getAttribute("data-record-id"));
const pressed = (p: ReturnType<typeof honestPage>) => p.main.querySelectorAll(".doc-depth button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.getAttribute("data-level"));
const secLevel = (p: ReturnType<typeof honestPage>, id: string) => p.api.levelOf(p.main.querySelectorAll(".doc-section").find((s) => s.getAttribute("data-section") === id) as El);

const pressedIn = (p: ReturnType<typeof wholePage>) => p.main.querySelectorAll(".doc-depth button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.getAttribute("data-level"));

const body = [
  `:::claim{id=c1 section=s depth=summary}\nLead.\n:::`, `:::evidence{id=e1 section=s for=c1 src=x depth=detail}\nFact.\n:::`,
  `:::claim{id=c2 section=s depth=detail}\nDetail claim.\n:::`, `:::risk{id=r1 section=s depth=appendix}\nAppendix risk.\n:::`,
  `:::decision{id=d1 section=s depth=detail visibility=collapsed date=2026-12-01 source=verbal}\nCollapsed by the author.\n:::`,
  `:::chart{id=ch section=s depth=detail kind=bar x=week y=n unit=orders caption="Orders a week"}\n\`\`\`csv\nweek,n\nw1,3\n\`\`\`\n:::`,
].join("\n\n");

describe("a doc opens at Detail", () => {
  it("the default level is Detail: the switch says so before any script runs, and the page script agrees", () => {
    expect(DEFAULT_LEVEL).toBe("detail");
    const html = renderDoc(parse(body));
    expect(html).toContain('data-level="detail" aria-pressed="true"');
    expect(html).not.toContain('data-level="all" aria-pressed="true"');
    const p = honestPage(parse(body), { level: null });
    expect(secLevel(p, "s")).toBe("detail");
    expect(pressed(p)).toEqual(["detail"]);
  });
  it("at Detail the appendix is off the page and every other record is open, bar the one its author collapsed", () => {
    const p = honestPage(parse(body), { level: null });
    // Changed with the calm reader: the evidence e1 is behind its claim's "1 source" chip at Detail.
    expect(p.shown()).toEqual(["c1", "c2", "d1", "ch"]);
    expect(closed(p)).toEqual(["d1"]);
  });
  it("wave E repro: a doc built with plain add commands (all depth=detail) opens with no record closed to a title row", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-default-")), "seats.md");
    const run = (...a: string[]) => { const r = spawnSync("node", [cli, ...a], { encoding: "utf8" }); if (r.status !== 0) throw new Error(`${a.join(" ")}: ${r.stderr}`); };
    run("new", f, "--title", "Seats", "--section", "audit:Audit", "--section", "decisions:Decisions");
    run("add", "claim", f, "--section", "audit", "--text", "Holds expire too early.", "--evidence", "orders export|214 of 9,120 orders lost a seat.");
    run("add", "flow", f, "--section", "audit", "--caption", "Checkout", "--source", "flowchart LR\\nA[Cart] -->|pay| B[Bank]\\nB -->|approve| C[Seat]");
    run("add", "risk", f, "--section", "audit", "--text", "Longer holds block resale.");
    run("add", "decision", f, "--section", "decisions", "--text", "Renew the hold once.", "--date", "2026-12-01", "--source", "verbal");
    const doc = parseDoc(readFileSync(f, "utf8"), f).doc;
    expect([...new Set(doc.records.map((r) => r.depth))]).toEqual(["detail"]);
    const p = honestPage(doc, { level: null });
    expect(p.main.querySelectorAll(".rec")).toHaveLength(5);
    expect(p.shown()).toHaveLength(5);
    expect(closed(p)).toEqual([]);
    // Without the script too: the file as written has them open.
    expect(parseHtml(renderLens(doc, "po")).querySelectorAll(".rec").filter((r) => !r.open)).toEqual([]);
  });
  it("Summary is one click and shows the lead alone; All is one click and opens every record, the collapsed one too", async () => {
    const p = honestPage(parse(body), { level: null });
    await p.level("summary");
    expect(p.shown()).toEqual(["c1"]);
    await p.level("all");
    expect(p.shown()).toEqual(["c1", "e1", "c2", "r1", "d1", "ch"]);
    expect(closed(p)).toEqual([]);
    await p.level("detail");
    expect(closed(p)).toEqual(["d1"]);
  });
});

describe("the reader's level is remembered for the doc", () => {
  it("a click is stored under the doc's own key, and the next visit opens at it", async () => {
    const storage = new FakeStorage();
    const p = honestPage(parse(body), { level: null, storage });
    await p.level("summary");
    expect(storage.keys().filter((k) => /-depth:T\|all$/.test(k))).toHaveLength(1);
    const again = honestPage(parse(body), { level: null, storage });
    expect(secLevel(again, "s")).toBe("summary");
    expect(again.shown()).toEqual(["c1"]);
  });
  it("another doc is not touched by it: its level stays the default, and a choice there does not come back here (the whole page, one storage)", async () => {
    const src = (title: string) => `---\ntitle: ${title}\nsections:\n  - id: s\n    title: S\n---\n\n${body}\n`;
    const storage = new FakeStorage();
    const one = wholePage(src("One"), { storage });
    await one.level("summary");
    expect(one.shown()).toEqual(["c1"]);
    const other = wholePage(src("Other"), { storage });
    expect(pressedIn(other)).toEqual(["detail"]);
    expect(other.shown().length).toBeGreaterThan(1);
    await other.level("all");
    expect(storage.keys().filter((k) => /-depth:.*\|all$/.test(k))).toHaveLength(2);
    const again = wholePage(src("One"), { storage });
    expect([pressedIn(again), again.shown()]).toEqual([["summary"], ["c1"]]);
  });
  it("storage that throws on every call (cookies blocked): the page opens at Detail, a click still changes the level, nothing is thrown", async () => {
    const boom = () => { throw new Error("SecurityError"); };
    const p = honestPage(parse(body), { level: null, storage: { getItem: boom, setItem: boom, removeItem: boom } });
    expect(secLevel(p, "s")).toBe("detail");
    await p.level("summary");
    expect(secLevel(p, "s")).toBe("summary");
    expect(p.shown()).toEqual(["c1"]);
    await p.level("all");
    expect(closed(p)).toEqual([]);
  });
  it("a stored value that is not a level is ignored", () => {
    const junk = new FakeStorage();
    const first = honestPage(parse(body), { level: null, storage: junk });
    void first;
    // The page asked for its level: without that, writing junk under "every key read" would write nothing.
    const asked = [...new Set(junk.reads)].filter((k) => /-depth:/.test(k));
    expect(asked.length).toBeGreaterThan(0);
    for (const k of new Set(junk.reads)) junk.setItem(k, "<img src=x onerror=1>");
    expect(junk.getItem(asked[0] as string)).toBe("<img src=x onerror=1>");
    const p = honestPage(parse(body), { level: null, storage: junk });
    expect(secLevel(p, "s")).toBe("detail");
    expect(p.document.querySelectorAll("img").filter((i) => i.getAttribute("onerror"))).toEqual([]);
    // A real level under the same key is taken: the junk was refused for what it was, not the key ignored.
    for (const k of asked) junk.setItem(k, "summary");
    expect(secLevel(honestPage(parse(body), { level: null, storage: junk }), "s")).toBe("summary");
  });
});
