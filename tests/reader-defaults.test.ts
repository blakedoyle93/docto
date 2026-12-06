// Reader defaults (user testing P1 M4, P2 M13, P3 minor 10): a doc built with plain add commands opens open, "All"
// really shows all, and a Summary read stays short because a section's lead is cut to a few lines.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { LEAD_WORDS, WORDS_PER_MINUTE } from "../src/reader.js";
import type { El } from "./fake-dom.js";
import { honestPage, parse } from "./honest-page.js";

const cli = join(process.cwd(), "dist", "cli.js");
const words = (n: number, w = "word") => Array.from({ length: n }, () => w).join(" ") + ".";
const closed = (p: ReturnType<typeof honestPage>) => p.main.querySelectorAll(".rec").filter((r) => !r.closest("[hidden]") && !r.open).map((r) => r.getAttribute("data-record-id"));
const sec = (p: ReturnType<typeof honestPage>, id: string) => p.main.querySelectorAll(".doc-section").find((s) => s.getAttribute("data-section") === id) as El;

describe("a doc built with plain add commands opens with its records open", () => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-fresh-")), "seats.md");
  const run = (...a: string[]) => { const r = spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 }); if (r.status !== 0) throw new Error(`${a.join(" ")}: ${r.stderr}`); return r.stdout; };
  run("new", f, "--title", "Seats", "--section", "audit:Audit", "--section", "decisions:Decisions");
  run("add", "claim", f, "--section", "audit", "--text", "Holds expire too early.", "--evidence", "orders export|214 of 9,120 orders lost a seat.");
  run("add", "claim", f, "--section", "audit", "--text", "Support sees three a week.");
  run("add", "chart", f, "--section", "audit", "--x", "week", "--y", "n", "--unit", "orders", "--caption", "Orders a week", "--csv", "week,n\\nw1,3\\nw2,9");
  run("add", "flow", f, "--section", "audit", "--caption", "Checkout", "--source", "flowchart LR\\nA[Cart] -->|pay| B[Bank]\\nB -->|approve| C[Seat]");
  run("add", "sequence", f, "--section", "audit", "--caption", "Calls", "--source", "participants Web, Api\\nWeb->>Api: hold\\nApi-->>Web: ok");
  run("add", "risk", f, "--section", "audit", "--text", "Longer holds block resale.");
  for (const t of ["Renew the hold once.", "Keep ten minutes as the base.", "Ship behind a flag."]) run("add", "decision", f, "--section", "decisions", "--text", t, "--date", "2026-12-01", "--source", "verbal");
  const doc = parseDoc(readFileSync(f, "utf8"), f).doc;

  it("the CLI wrote depth=summary on everything but the evidence", () => {
    expect(Object.fromEntries(doc.records.map((r) => [r.id, r.depth]))).toEqual({
      "claim-audit-1": "summary", "evidence-audit-1": "detail", "claim-audit-2": "summary", "chart-audit-1": "summary", "flow-audit-1": "summary",
      "sequence-audit-1": "summary", "risk-audit-1": "summary", "decision-decisions-1": "summary", "decision-decisions-2": "summary", "decision-decisions-3": "summary",
    });
  });
  it("P1 M4 repro: at All, the default, no record is closed to a title row (it was 21 of 31)", () => {
    const p = honestPage(doc);
    expect(p.main.querySelectorAll(".rec")).toHaveLength(10);
    expect(closed(p)).toEqual([]);
    expect(p.rec("chart-audit-1")!.open && p.rec("flow-audit-1")!.open && p.rec("sequence-audit-1")!.open).toBe(true);
  });
  it("as rendered, before any script runs, only the evidence is a closed row", () => {
    const p = honestPage(doc, { level: "detail" });
    expect(closed(p)).toEqual(["evidence-audit-1"]);
  });
  it("check --strict has nothing to say about the defaults (no flow-too-big, no depth warning)", () => {
    const out = spawnSync("node", [cli, "check", f], { encoding: "utf8" }).stdout;
    expect(out.split("\n").filter((l) => /warning: .*(depth|flow has)/.test(l))).toEqual([]);
  });
});

describe("All opens every record", () => {
  const body = [
    `:::claim{id=c1 section=s depth=summary}\nLead.\n:::`, `:::evidence{id=e1 section=s for=c1 src=x depth=detail}\nFact.\n:::`,
    `:::claim{id=c2 section=s depth=detail}\nDetail claim.\n:::`, `:::risk{id=r1 section=s depth=appendix}\nAppendix risk.\n:::`,
    `:::decision{id=d1 section=s depth=detail visibility=collapsed date=2026-12-01 source=verbal}\nCollapsed by the author.\n:::`,
    `:::chart{id=ch section=s depth=detail kind=bar x=week y=n unit=orders caption="Orders a week"}\n\`\`\`csv\nweek,n\nw1,3\n\`\`\`\n:::`,
  ].join("\n\n");
  it("P3 minor 10 / P2 M13 repro: depth=detail records, a chart and an author-collapsed record are all open at All", () => {
    const p = honestPage(parse(body));
    expect(closed(p)).toEqual([]);
    expect(p.shown()).toEqual(["c1", "e1", "c2", "r1", "d1", "ch"]);
  });
  it("leaving All puts the title rows back, and coming back opens them again", async () => {
    const p = honestPage(parse(body));
    await p.level("detail");
    expect(closed(p).sort()).toEqual(["c2", "ch", "d1", "e1"]);
    await p.level("all");
    expect(closed(p)).toEqual([]);
  });
  it("a record the reader closes by hand at All stays closed while the level stays All", async () => {
    const p = honestPage(parse(body));
    p.rec("c2")!.open = false;
    await p.click(sec(p, "s").querySelector('.depth button[data-level="all"]'));
    expect(closed(p)).toEqual(["c2"]);
  });
});

describe("at Summary a section's lead is cut to a few lines and read as far as the cut", () => {
  const body = [`:::claim{id=c1 section=s depth=summary}\n${words(140)}\n:::`, `:::claim{id=c2 section=s depth=summary}\nSecond.\n:::`, `:::claim{id=c3 section=s depth=detail}\nThird.\n:::`,
    `:::claim{id=k1 section=t depth=summary}\nShort lead.\n:::`, `:::claim{id=k2 section=t depth=detail}\nMore.\n:::`].join("\n\n");
  it("marks the lead at Summary only, and counts at most LEAD_WORDS words for it", async () => {
    const p = honestPage(parse(body));
    expect(p.rec("c1")!.getAttribute("data-lead")).toBeNull();
    await p.level("summary");
    expect(p.shown()).toEqual(["c1", "k1"]);
    expect(p.rec("c1")!.getAttribute("data-lead")).toBe("1");
    const items = p.api.readItems() as { shown: boolean; lead: boolean }[];
    expect(items.filter((i) => i.shown && i.lead)).toHaveLength(2);
    expect(p.api.readCount(items).words).toBe(LEAD_WORDS + 2);
    await p.level("detail");
    expect(p.rec("c1")!.getAttribute("data-lead")).toBeNull();
    expect(p.api.readCount(p.api.readItems()).words).toBe(140 + 1 + 1 + 2 + 1);
  });
  it("'Show all' on the lead uncaps it and the read line counts every word again", async () => {
    const p = honestPage(parse(body));
    await p.level("summary");
    const more = p.rec("c1")!.children.find((c) => c.classList.contains("rbody"))!.children.find((c) => c.classList.contains("ev-more"))!;
    await p.click(more);
    expect(p.rec("c1")!.getAttribute("data-uncap")).toBe("1");
    expect(p.api.readCount(p.api.readItems()).words).toBe(140 + 2);
    await p.click(more);
    expect(p.api.readCount(p.api.readItems()).words).toBe(LEAD_WORDS + 2);
  });
  it("a doc shaped like the booking doc (a lede, eight section leads of 35 to 110 words, four drawings) reads in 5 minutes at PO Summary, not 6", async () => {
    const lens = [35, 83, 110, 54, 62, 32, 35, 60];
    const secs = lens.map((_, i) => `  - id: s${i}\n    title: Section ${i}\n`).join("");
    const drawn = (i: number) => `:::chart{id=ch${i} section=s${i % 8} depth=summary kind=bar x=week y=n unit=orders caption="Orders a week by cause"}\n\`\`\`csv\nweek,n\nw1,3\n\`\`\`\n:::`;
    const body = [`:::summary{id=lede section=s0 lens=po audience=po depth=summary}\n${words(143)}\n:::`,
      ...lens.flatMap((n, i) => [
        `:::summary{id=sum${i} section=s${i} lens=po audience=po depth=summary}\n${words(n)}\n:::`,
        `:::decision{id=d${i} section=s${i} depth=${i < 2 ? "summary" : "detail"} date=2026-12-01 source=verbal}\n${words(40)}\n:::`,
        `:::risk{id=r${i} section=s${i} depth=${i < 3 ? "summary" : "detail"}}\n${words(36)}\n:::`,
        // The drawings sit in sections whose lead is short, so no lead folds behind one (that is the teaser, tested elsewhere).
        ...(i === 0 ? [drawn(0), drawn(8)] : i === 5 || i === 6 ? [drawn(i)] : []),
        `:::claim{id=c${i} section=s${i} depth=detail}\n${words(30)}\n:::`,
      ])].join("\n\n");
    const p = honestPage(parse(body, `sections:\n${secs}`));
    await p.level("summary");
    const items = p.api.readItems() as { shown: boolean; open: boolean; lead: boolean; w: number; type: string }[];
    const c = p.api.readCount(items);
    // What the same page cost before the cap: every lead in full.
    const uncapped = p.api.readCount(items.map((i) => ({ ...i, lead: false })));
    expect(uncapped.minutes).toBe(6);
    expect(c.minutes).toBe(5);
    expect(c.visuals).toBe(4);
    expect(c.words).toBeLessThanOrEqual(4 * WORDS_PER_MINUTE);
    expect(uncapped.words - c.words).toBe(lens.filter((n) => n > LEAD_WORDS).reduce((a, n) => a + n - LEAD_WORDS, 0));
    expect(p.line()).toMatch(/^Showing \d+ of \d+ blocks, about 5 min$/);
  });
});
