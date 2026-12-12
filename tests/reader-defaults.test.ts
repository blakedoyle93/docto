// Reader defaults (user testing P1 M4, P2 M13, P3 minor 10): a doc built with plain add commands opens open, and the
// one view really shows all. The Summary/Detail/All levels and the Summary lead cut these tests also pinned left with
// the one simple view (2026-12-08): their tests went with them.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { WORDS_PER_MINUTE } from "../src/reader.js";
import { parseHtml } from "./fake-dom.js";
import { renderLens } from "../src/render.js";
import { honestPage, parse } from "./honest-page.js";

const cli = join(process.cwd(), "dist", "cli.js");
const closed = (p: ReturnType<typeof honestPage>) => p.main.querySelectorAll(".rec").filter((r) => !r.closest("[hidden]") && !r.open).map((r) => r.getAttribute("data-record-id"));

describe("a doc built with plain add commands reads open", () => {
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

  it("the CLI wrote depth=detail, as it always has", () => {
    expect([...new Set(doc.records.map((r) => r.depth))]).toEqual(["detail"]);
  });
  it("P1 M4 repro: no record is closed to a title row (it was 21 of 31)", () => {
    const p = honestPage(doc);
    expect(p.main.querySelectorAll(".rec")).toHaveLength(10);
    expect(closed(p)).toEqual([]);
    expect(p.rec("chart-audit-1")!.open && p.rec("flow-audit-1")!.open && p.rec("sequence-audit-1")!.open).toBe(true);
  });
  it("as rendered, before any script runs, none of them is a closed title row either (wave E 6: it was all 10)", () => {
    const html = parseHtml(renderLens(doc, "po"));
    expect(html.querySelectorAll(".rec").filter((r) => !r.open)).toHaveLength(0);
  });
  it("check --strict has nothing to say about the defaults (no flow-too-big, no depth warning)", () => {
    const out = spawnSync("node", [cli, "check", f], { encoding: "utf8" }).stdout;
    expect(out.split("\n").filter((l) => /warning: .*(depth|flow has)/.test(l))).toEqual([]);
  });
});

describe("the one view opens every record", () => {
  const body = [
    `:::claim{id=c1 section=s depth=summary}\nLead.\n:::`, `:::evidence{id=e1 section=s for=c1 src=x depth=detail}\nFact.\n:::`,
    `:::claim{id=c2 section=s depth=detail}\nDetail claim.\n:::`, `:::risk{id=r1 section=s depth=appendix}\nAppendix risk.\n:::`,
    `:::decision[Hold]{id=d1 section=s depth=detail visibility=collapsed date=2026-12-01 source=verbal}\nCollapsed by the author.\n:::`,
    `:::chart{id=ch section=s depth=detail kind=bar x=week y=n unit=orders caption="Orders a week"}\n\`\`\`csv\nweek,n\nw1,3\n\`\`\`\n:::`,
  ].join("\n\n");
  it("P3 minor 10 / P2 M13 repro: every depth is in the page; only the record its author collapsed rests closed", () => {
    const p = honestPage(parse(body));
    expect(p.main.querySelectorAll(".rec").map((r) => r.getAttribute("data-record-id")).sort()).toEqual(["c1", "c2", "ch", "d1", "e1", "r1"]);
    expect(closed(p)).toEqual(["d1"]);
    expect(p.main.querySelector(".doc-depth, .depth")).toBeNull();
  });
  it("the reading time counts what is open: opening the collapsed record adds its words", () => {
    const p = honestPage(parse(body));
    const before = p.api.readCount(p.api.readItems());
    expect(p.line()).toBe(`${before.minutes} min`);
    expect(before.minutes).toBe(Math.ceil((before.words / WORDS_PER_MINUTE * 60 + before.visuals * 15) / 60));
    p.rec("d1")!.open = true;
    const after = p.api.readCount(p.api.readItems());
    expect(after.words).toBeGreaterThan(before.words);
  });
});
