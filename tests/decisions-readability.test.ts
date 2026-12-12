// Decisions a product manager can read at a glance (user testing P2 M6, M7, M12): a proposal never reads as a decision,
// Summary never drops a section's decisions without a line saying so, the undated list is short, and the counts agree.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { renderDoc, renderLens } from "../src/render.js";
import { decisionModel } from "../src/decisions.js";
import { parseDoc } from "../src/parse.js";
import { setAttr } from "../src/edit.js";
import { parseHtml, type El } from "./fake-dom.js";
import type { Doc as RecDoc } from "../src/records.js";

// Was honest-page's parse (that harness ran the removed Summary/Detail/All script; it is lane st-unit's file).
function parse(body: string, front = "sections:\n  - id: s\n    title: Section\n  - id: t\n    title: Other\n"): RecDoc {
  const res = parseDoc(`---\ntitle: T\n${front}---\n\n${body}\n`, "t.md");
  if (res.errors.length) throw new Error(res.errors.map((e) => e.message).join("; "));
  return res.doc;
}

const cli = join(process.cwd(), "dist", "cli.js");
const dec = (id: string, attrs: string, text = `${id} text.`, section = "s") => `:::decision{id=${id} section=${section} ${attrs}}\n${text}\n:::`;
const page = (body: string, front?: string) => parseHtml(renderDoc(parse(body, front)));
const text = (e: El | null | undefined) => e?.textContent ?? null;

describe("a proposal is labelled Proposed, a decision Decision", () => {
  const body = [dec("d-made", "date=2026-12-01 source=verbal"), dec("d-prop", "date=2026-12-02 state=proposed"), dec("d-rej", "date=2026-12-03 source=verbal state=rejected")].join("\n\n");
  it("on the record's tab in the doc", () => {
    const root = parseHtml(renderLens(parse(body), "po"));
    const chip = (id: string) => root.querySelector(`[data-record-id="${id}"]`)!.querySelector(".chip")!;
    expect(chip("d-made").textContent).toBe("Decision");
    expect(chip("d-prop").textContent).toBe("Proposed");
    expect(chip("d-prop").classList.contains("chip-proposed")).toBe(true);
    expect(chip("d-made").classList.contains("chip-proposed")).toBe(false);
    expect(chip("d-rej").textContent).toBe("Decision");
  });
  it("on the trail and in the Why view", () => {
    const root = page(body);
    const kind = (sel: string) => Object.fromEntries(root.querySelectorAll(sel).map((e) => [e.getAttribute("data-decision") ?? e.id, text(e.querySelector(".tr-k"))]));
    // r1 item 1: the trail drops the Decision kicker. Re-pinned (R5-7): Proposed is no kicker either; every state word
    // sits under the title in the row's meta line ("Proposed", "Rejected"), and a decided row says none.
    expect(kind("#trail .tr")).toEqual({ "d-made": null, "d-prop": null, "d-rej": null });
    const state = Object.fromEntries(root.querySelectorAll("#trail .tr").map((e) => [e.getAttribute("data-decision"), text(e.querySelector(".tr-meta .dstate"))]));
    expect(state).toEqual({ "d-made": null, "d-prop": "Proposed", "d-rej": "Rejected" });
    expect(kind("#why .why-i")).toEqual({ "why:d-rej": "Decision", "why:d-prop": "Proposed", "why:d-made": "Decision" });
    expect(root.querySelectorAll("#trail .dstate-proposed")).toHaveLength(1);
  });
  it("P2 M12 repro: a proposed record in a section no longer carries the DECISION label", () => {
    const root = parseHtml(renderLens(parse(dec("d1", "state=proposed", "Check domains and trademarks.")), "po"));
    expect(root.querySelectorAll(".chip").map((c) => c.textContent)).toEqual(["Proposed"]);
  });
});

// Deleted (stale-tests pass): "Summary never hides a section's decisions without saying so" (5 tests, P2 M6). They pinned
// the Summary level's "N decisions, latest <date>. Show" line. There is one view now and every decision is on the page.

describe("the trail's undated decisions", () => {
  const fourteen = Array.from({ length: 14 }, (_, i) => dec(`d${i}`, i === 3 ? "state=proposed" : "", `2026-11-${String(10 + i).padStart(2, "0")} Decision number ${i}.`)).join("\n\n");
  it("P2 M7 repro: fourteen undated decisions are one short sentence and a closed list of titles with no date in front", () => {
    // r1 item 2: with nothing dated there is no trail for a reader; the undated list shows beside a dated one (below).
    expect(page(fourteen).querySelector("#trail")).toBeNull();
    const trail = page(fourteen + "\n\n" + dec("dz", "date=2026-12-01 source=verbal")).querySelector("#trail")!;
    expect(trail.querySelector(".empty")).toBeNull();
    expect(trail.querySelector(".trail-undated p")!.textContent).toBe("14 more decisions have no date, so they are not on the trail.");
    const list = trail.querySelector("details.tu")!;
    expect(list.open).toBe(false);
    expect(list.querySelector("summary")!.textContent).toBe("Show the 14 undated");
    const items = list.querySelectorAll("li");
    expect(items).toHaveLength(14);
    expect(items[0]!.querySelector("a")!.textContent).toBe("Decision number 0.");
    expect(items.filter((li) => /^\d{4}-\d{2}-\d{2}/.test(li.querySelector("a")!.textContent))).toEqual([]);
    expect(items[3]!.querySelector(".tu-k")!.textContent).toBe("Proposed");
    expect(items[0]!.querySelector("a")!.getAttribute("data-jump")).toBe("d0");
  });
  it("the author is told how to date one, the reader is not", () => {
    const d = parse(fourteen + "\n\n" + dec("dz", "date=2026-12-01 source=verbal"));
    expect(parseHtml(renderDoc(d)).querySelector("#trail .tu-hint")).toBeNull();
    expect(parseHtml(renderDoc(d, { token: "t", base: "b" })).querySelector("#trail .tu-hint")!.textContent).toBe("Date one to put it on the trail: docto set <file> <id> date=YYYY-MM-DD");
  });
  it("set <id> date= backfills a date and the decision lands on the trail", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-dates-")), "doc.md");
    writeFileSync(f, `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${dec("d1", "source=verbal")}\n`);
    expect(decisionModel(parseDoc(readFileSync(f, "utf8"), f).doc).undated).toHaveLength(1);
    const r = spawnSync("node", [cli, "set", f, "d1", "date=2026-11-30", "--keep-status"], { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    const m = decisionModel(parseDoc(readFileSync(f, "utf8"), f).doc);
    expect(m.undated).toHaveLength(0);
    expect(m.dated.map((t) => t.r.decision!.date)).toEqual(["2026-11-30"]);
    expect(parseHtml(renderDoc(parseDoc(readFileSync(f, "utf8"), f).doc)).querySelector("#trail .trail-undated")).toBeNull();
    const bad = setAttr(readFileSync(f, "utf8"), f, { id: "d1", key: "date", value: "2026-02-30" });
    expect(bad.ok).toBe(false);
  });
});

describe("the 'since this doc' count agrees with the list under it", () => {
  const front = "shared: 2026-12-03\nsections:\n  - id: s\n    title: Section\n";
  // Before the doc: 2. After: 3 decided and 2 proposed.
  const body = [
    dec("b1", "date=2026-12-01 source=verbal"), dec("b2", "date=2026-12-02 source=verbal"),
    dec("a1", "date=2026-12-03 source=verbal"), dec("a2", "date=2026-12-04 source=verbal supersedes=b1"), dec("a3", "date=2026-12-06 source=verbal"),
    dec("p1", "date=2026-12-04 state=proposed"), dec("p2", "date=2026-12-05 state=proposed"),
  ].join("\n\n");
  it("P2 M12 repro: banner, heading count and rows under the marker all say the same thing", () => {
    const root = page(body, front);
    expect(root.querySelector("#dstrip .ds-t")!.textContent).toBe("3 decisions since, 1 of them changes this doc");
    expect(root.querySelector("#dstrip")!.getAttribute("title")).toBe("3 decisions since this doc. Latest 6 Dec. 1 of them changes what the doc says. 2 more are still proposed. See the trail.");
    expect(root.querySelector("#dstrip")!.getAttribute("data-goto")).toBe("trail");
    // r1 item 1: the count is said once, on the Doc shared row.
    expect(root.querySelector("#trail .trail-n")).toBeNull();
    const rows = root.querySelectorAll("#trail .trail > .tr");
    const at = rows.findIndex((r) => r.classList.contains("tr-base"));
    const below = rows.slice(at + 1);
    expect(below).toHaveLength(5);
    expect(below.filter((r) => r.getAttribute("data-state") === "proposed")).toHaveLength(2);
    expect(rows[at]!.querySelector(".tr-meta")!.textContent).toBe("Everything below is dated after this: 3 decided, 2 still proposed.");
  });
  it("with no proposals the wording stays plain, and with nothing after the doc the marker says so", () => {
    const plain = page([dec("b1", "date=2026-12-01 source=verbal"), dec("a1", "date=2026-12-04 source=verbal")].join("\n\n"), front);
    expect(plain.querySelector("#trail .trail-n")).toBeNull();
    expect(plain.querySelector("#trail .tr-base .tr-meta")!.textContent).toBe("Everything below was decided after this.");
    expect(plain.querySelector("#dstrip .ds-t")!.textContent).toBe("1 decision since");
    expect(plain.querySelector("#dstrip")!.getAttribute("title")).toBe("1 decision since this doc. Latest 4 Dec. See the trail.");
    const none = page(dec("b1", "date=2026-12-01 source=verbal"), front);
    expect(none.querySelector("#dstrip")).toBeNull();
    // r1 item 2: nothing dated after the doc, so a reader gets no trail at all.
    expect(none.querySelector("#trail")).toBeNull();
  });
});
