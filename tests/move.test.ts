// Wave D items 2 and 3 (file side): a moved record takes the section it lands in, order is kept, links hold, and a
// "move up" asked of the page is a move up on the page. Replays P1 M2, P1 M3 and P3 minor 4.
import { describe, it, expect, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { moveRecord, moveSection, moveVisible, runOp, type EditResult } from "../src/edit.js";
import { visibleSiblings } from "../src/order.js";
import { buildGraph } from "../src/graph.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const DOC = `---
title: Seats
sections:
  - id: decisions
    title: Decisions
  - id: risks
    title: Risks
  - id: appendix
    title: Appendix
  - id: last
    title: Last
---

:::claim{id=c-window section=decisions status=approved}
The window is ten minutes. See [the risk](#risk-risks-1).
:::

:::evidence{id=e-near section=decisions for=c-window}
Written under the claim.
:::

:::goal{id=goal-risks-1 section=decisions status=approved}
No lost seats.
:::

:::evidence{id=e-far section=decisions for=c-window}
Written further down.
:::

:::risk{id=risk-risks-1 section=risks}
Double booking.
:::

:::risk{id=risk-risks-2 section=risks depth=summary}
Stale holds.
:::

:::conflict{id=x1 section=risks between="c-window,goal-risks-1"}
They disagree.
:::

:::term{id=term-audit-1 section=last}
Hold: a seat kept for a buyer.
:::
`;

const ok = (r: EditResult) => {
  if (!r.ok) throw new Error(r.errors.join(" | "));
  return r;
};
const parsed = (src: string) => {
  const { doc, errors } = parseDoc(src, "d.md");
  expect(errors).toEqual([]);
  return doc;
};
const order = (src: string) => parsed(src).records.map((r) => `${r.id}@${r.section}`);
const edges = (src: string) => buildGraph(parsed(src)).edges.map((e) => `${e.from}>${e.kind}>${e.to}`).sort();

describe("move takes the section it lands in", () => {
  it("replays P1 M2: --after a record of another section rewrites section=, and says so", () => {
    const r = ok(moveRecord(DOC, "d.md", { id: "goal-risks-1", after: "risk-risks-1" }));
    expect(order(r.source)).toEqual(["c-window@decisions", "e-near@decisions", "e-far@decisions", "risk-risks-1@risks", "goal-risks-1@risks", "risk-risks-2@risks", "x1@risks", "term-audit-1@last"]);
    expect(r.notes).toEqual(["goal-risks-1: section decisions -> risks"]);
    // It was approved and still is: where a record sits is not what it says.
    expect(parsed(r.source).records.find((x) => x.id === "goal-risks-1")?.status).toBe("approved");
  });
  it("--before does the same, and a move inside one section leaves section= alone", () => {
    const r = ok(moveRecord(DOC, "d.md", { id: "goal-risks-1", before: "risk-risks-2" }));
    expect(order(r.source).slice(3, 6)).toEqual(["risk-risks-1@risks", "goal-risks-1@risks", "risk-risks-2@risks"]);
    const same = ok(moveRecord(DOC, "d.md", { id: "x1", before: "risk-risks-1" }));
    expect(order(same.source).slice(4, 7)).toEqual(["x1@risks", "risk-risks-1@risks", "risk-risks-2@risks"]);
    expect(same.notes).toBeUndefined();
  });
  it("--first and --last, in its own section or another", () => {
    expect(order(ok(moveRecord(DOC, "d.md", { id: "x1", first: true })).source).slice(4, 7)).toEqual(["x1@risks", "risk-risks-1@risks", "risk-risks-2@risks"]);
    expect(order(ok(moveRecord(DOC, "d.md", { id: "risk-risks-1", last: true })).source).slice(4, 7)).toEqual(["risk-risks-2@risks", "x1@risks", "risk-risks-1@risks"]);
    expect(order(ok(moveRecord(DOC, "d.md", { id: "term-audit-1", section: "risks", first: true })).source).slice(4)).toEqual(["term-audit-1@risks", "risk-risks-1@risks", "risk-risks-2@risks", "x1@risks"]);
    expect(order(ok(moveRecord(DOC, "d.md", { id: "goal-risks-1", section: "risks" })).source).slice(3)).toEqual(["risk-risks-1@risks", "risk-risks-2@risks", "x1@risks", "goal-risks-1@risks", "term-audit-1@last"]);
  });
  it("replays P1 M2 (related): --section on a section with no records yet works, and the block sits where that section's records go", () => {
    const r = ok(moveRecord(DOC, "d.md", { id: "term-audit-1", section: "appendix" }));
    expect(order(r.source).at(-1)).toBe("term-audit-1@appendix");
    const up = ok(moveRecord(DOC, "d.md", { id: "c-window", section: "appendix" }));
    // After the risks (the nearest earlier section with records), before the "last" section's records.
    expect(order(up.source)).toEqual(["goal-risks-1@decisions", "e-far@appendix", "risk-risks-1@risks", "risk-risks-2@risks", "x1@risks", "c-window@appendix", "e-near@appendix", "term-audit-1@last"]);
  });
  it("a section that does not exist is refused with the list of sections", () => {
    expect(moveRecord(DOC, "d.md", { id: "x1", section: "nope" })).toEqual({ ok: false, errors: ['no section "nope". Sections: decisions (Decisions), risks (Risks), appendix (Appendix), last (Last)'] });
    expect(moveRecord(DOC, "d.md", { id: "x1", section: "nope", first: true }).ok).toBe(false);
    expect((moveRecord(DOC, "d.md", { id: "x1", after: "c-window", section: "risks" }) as { errors: string[] }).errors.join()).toMatch(/c-window is in section "decisions", not "risks"/);
    expect((moveRecord(DOC, "d.md", { id: "x1", first: true, last: true }) as { errors: string[] }).errors).toEqual(["give one of --before, --after, --first, --last"]);
  });
  it("replays P3 minor 4: a claim's evidence goes with it, the block under it and the one written elsewhere", () => {
    const r = ok(moveRecord(DOC, "d.md", { id: "c-window", after: "risk-risks-1" }));
    expect(order(r.source)).toEqual(["goal-risks-1@decisions", "e-far@risks", "risk-risks-1@risks", "c-window@risks", "e-near@risks", "risk-risks-2@risks", "x1@risks", "term-audit-1@last"]);
    expect(r.notes).toEqual(["c-window: section decisions -> risks (with its evidence e-near, e-far)"]);
    expect((moveRecord(DOC, "d.md", { id: "c-window", after: "e-near" }) as { errors: string[] }).errors.join()).toMatch(/its own evidence, which moves with it/);
    // After a claim means after the evidence written under it.
    const after = ok(moveRecord(DOC, "d.md", { id: "x1", after: "c-window" }));
    expect(order(after.source).slice(0, 3)).toEqual(["c-window@decisions", "e-near@decisions", "x1@decisions"]);
  });
  it("what links to a moved record still does: for=, between=, a link in text", () => {
    for (const o of [{ id: "c-window", after: "risk-risks-2" }, { id: "risk-risks-1", section: "appendix" }, { id: "goal-risks-1", section: "last", first: true }]) {
      const r = ok(moveRecord(DOC, "d.md", o));
      expect(edges(r.source)).toEqual(edges(DOC));
    }
  });
  it("a move that changes nothing says so and returns the file as it was", () => {
    const r = ok(moveRecord(DOC, "d.md", { id: "risk-risks-2", after: "risk-risks-1" }));
    expect(r.source).toBe(DOC);
    expect(r.notes).toEqual(["risk-risks-2 is already there: nothing moved"]);
  });
  it("move-section moves the heading and every record keeps its section", () => {
    const r = ok(moveSection(DOC, "d.md", { id: "risks", first: true }));
    const doc = parsed(r.source);
    expect(doc.sections.map((s) => s.id)).toEqual(["risks", "decisions", "appendix", "last"]);
    expect(order(r.source)).toEqual(order(DOC));
    expect(edges(r.source)).toEqual(edges(DOC));
  });
});

describe("move-visible: up and down as the page lists the records", () => {
  const shown = (src: string, id: string) => visibleSiblings(parsed(src), id)!.map((x) => x.r.id);
  it("the fixture: the depth=summary risk is second in the file and first on the page", () => {
    expect(shown(DOC, "risk-risks-1")).toEqual(["risk-risks-2", "risk-risks-1", "x1"]);
  });
  it("replays P1 M3: the pinned record cannot be moved, and the reason names its depth; nothing comes back as an empty change", () => {
    const down = moveVisible(DOC, "d.md", { id: "risk-risks-2", dir: "down" });
    expect(down.ok).toBe(false);
    expect((down as { errors: string[] }).errors.join()).toMatch(/risk-risks-2 cannot be moved down here: it is the first depth=summary record of its section, which leads the section\. Change its depth/);
    const up = moveVisible(DOC, "d.md", { id: "risk-risks-1", dir: "up" });
    expect((up as { errors: string[] }).errors.join()).toMatch(/risk-risks-1 cannot move above risk-risks-2: it is the first depth=summary record/);
  });
  it("a free record moves past its neighbour on the page, whatever lies between them in the file", () => {
    const r = ok(moveVisible(DOC, "d.md", { id: "x1", dir: "up" }));
    expect(shown(r.source, "x1")).toEqual(["risk-risks-2", "x1", "risk-risks-1"]);
    const back = ok(moveVisible(r.source, "d.md", { id: "x1", dir: "down" }));
    expect(shown(back.source, "x1")).toEqual(["risk-risks-2", "risk-risks-1", "x1"]);
    expect(moveVisible(DOC, "d.md", { id: "x1", dir: "down" })).toEqual({ ok: false, errors: ["x1 is already last in this list"] });
  });
  it("past a neighbour named by the page (the nearest one on screen), skipping what is folded away between", () => {
    const src = DOC.replace(":::conflict{id=x1", ":::risk{id=r3 section=risks}\nThird.\n:::\n\n:::conflict{id=x1");
    const r = ok(moveVisible(src, "d.md", { id: "x1", dir: "up", over: "risk-risks-1" }));
    expect(shown(r.source, "x1")).toEqual(["risk-risks-2", "x1", "risk-risks-1", "r3"]);
    expect((moveVisible(src, "d.md", { id: "x1", dir: "up", over: "risk-risks-2" }) as { errors: string[] }).errors.join()).toMatch(/x1 cannot move above risk-risks-2/);
    expect((moveVisible(src, "d.md", { id: "x1", dir: "down", over: "r3" }) as { errors: string[] }).errors).toEqual(["r3 is not below x1 in this list"]);
  });
  it("a claim's evidence moves among that claim's evidence", () => {
    expect(shown(DOC, "e-far")).toEqual(["e-near", "e-far"]);
    const r = ok(moveVisible(DOC, "d.md", { id: "e-far", dir: "up" }));
    expect(shown(r.source, "e-far")).toEqual(["e-far", "e-near"]);
  });
  it("drawings are listed after the lead and before the text, and a record stays in its group", () => {
    const src = `${DOC}\n:::flow{id=f1 section=risks caption="Flow"}\n\`\`\`flow\nflowchart LR\nA --> B\n\`\`\`\n:::\n\n:::timeline{id=t1 section=risks caption="When"}\n\`\`\`timeline\n2026-01 | Start\n\`\`\`\n:::\n`;
    expect(shown(src, "f1")).toEqual(["risk-risks-2", "f1", "t1", "risk-risks-1", "x1"]);
    const r = ok(moveVisible(src, "d.md", { id: "t1", dir: "up" }));
    expect(shown(r.source, "f1")).toEqual(["risk-risks-2", "t1", "f1", "risk-risks-1", "x1"]);
    expect((moveVisible(src, "d.md", { id: "t1", dir: "down" }) as { errors: string[] }).errors.join()).toMatch(/t1 cannot move below risk-risks-1: drawings are listed before text/);
    expect((moveVisible(src, "d.md", { id: "risk-risks-1", dir: "up", over: "t1" }) as { errors: string[] }).errors.join()).toMatch(/cannot move above t1/);
  });
  it("a lens argument from an older client is accepted and ignored", () => {
    expect(moveVisible(DOC, "d.md", { id: "x1", dir: "up", lens: "vis" })).toEqual(moveVisible(DOC, "d.md", { id: "x1", dir: "up" }));
  });
  it("what is written always shows as the move that was asked for (a second depth=summary record next to the lead)", () => {
    // r2 is depth=summary too: moved above the lead in the file it would become the lead, which is not "up one".
    const src = DOC.replace(":::conflict{id=x1", ":::risk{id=r2 section=risks depth=summary}\nAlso a summary.\n:::\n\n:::conflict{id=x1");
    expect(shown(src, "r2")).toEqual(["risk-risks-2", "risk-risks-1", "r2", "x1"]);
    const r = ok(moveVisible(src, "d.md", { id: "r2", dir: "up" }));
    expect(shown(r.source, "r2")).toEqual(["risk-risks-2", "r2", "risk-risks-1", "x1"]);
    const src2 = src.replace(":::risk{id=risk-risks-1 section=risks}\nDouble booking.\n:::\n\n:::risk{id=risk-risks-2 section=risks depth=summary}\nStale holds.\n:::", ":::risk{id=risk-risks-2 section=risks depth=summary}\nStale holds.\n:::\n\n:::risk{id=risk-risks-1 section=risks}\nDouble booking.\n:::");
    // Every move in this section: it is either made exactly as asked, or refused with the reason. Nothing in between.
    const outcome: Record<string, string> = {};
    for (const id of ["risk-risks-1", "r2", "x1"]) for (const dir of ["up", "down"]) {
      const res = moveVisible(src2, "d.md", { id, dir });
      const before = shown(src2, id);
      const i = before.indexOf(id);
      const want = [...before];
      want.splice(i, 1);
      want.splice(dir === "up" ? i - 1 : i + 1, 0, id);
      outcome[`${id} ${dir}`] = res.ok ? (JSON.stringify(shown(res.source, id)) === JSON.stringify(want) ? "moved one place" : `WRONG ORDER ${shown(res.source, id).join(",")}`) : `refused: ${res.errors[0]}`;
    }
    expect(outcome).toEqual({
      "risk-risks-1 up": "refused: risk-risks-1 cannot move above risk-risks-2: it is the first depth=summary record of its section, which leads the section",
      "risk-risks-1 down": "moved one place",
      "r2 up": "moved one place",
      "r2 down": "moved one place",
      "x1 up": "moved one place",
      "x1 down": "refused: x1 is already last in this list",
    });
  });
  it("runs as an op, like the server runs it", () => {
    expect(runOp(DOC, "d.md", "move-visible", { id: "x1", dir: "up" }).ok).toBe(true);
    expect(runOp(DOC, "d.md", "move-visible", { id: "x1", dir: "sideways" })).toEqual({ ok: false, errors: ['dir must be "up" or "down"'] });
    expect(runOp(DOC, "d.md", "move-record", { id: "term-audit-1", section: "appendix", first: "1" }).ok).toBe(true);
  });
});

describe("the CLI", () => {
  const dir = tmp("docto-move-");
  const run = (args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });
  const fresh = (name: string) => {
    const f = join(dir, name);
    writeFileSync(f, DOC);
    return f;
  };
  it("P1 M2 at the terminal: the goal shows under Risks after one command, and check is clean", () => {
    const f = fresh("m2.md");
    const r = run(["move", f, "goal-risks-1", "--after", "risk-risks-1"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("goal-risks-1: section decisions -> risks");
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records.find((x) => x.id === "goal-risks-1")?.section).toBe("risks");
    expect(run(["move", f, "term-audit-1", "--section", "appendix"]).status).toBe(0);
    expect(run(["check", f]).status).toBe(0);
  });
  it("refuses a missing section with the list, and says when nothing changed", () => {
    const f = fresh("m2b.md");
    const r = run(["move", f, "x1", "--section", "nope"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no section "nope". Sections: decisions (Decisions), risks (Risks), appendix (Appendix), last (Last)');
    const same = run(["move", f, "risk-risks-2", "--after", "risk-risks-1"]);
    expect(same.status).toBe(0);
    expect(same.stdout).toContain("risk-risks-2 is already there: nothing moved");
    expect(same.stdout).toContain("No change");
    expect(same.stdout).not.toContain("Updated");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const dry = run(["move", f, "x1", "--first", "--dry-run"]);
    expect(dry.stdout).toContain("+:::conflict{id=x1");
    expect(readFileSync(f, "utf8")).toBe(DOC);
  });
});
