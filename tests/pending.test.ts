// Pending is information, not something to hide (user testing P3 M1): every reader sees which records nobody has
// approved, the header counts them and can filter them out, and check says how many there are.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { renderDoc, renderLens } from "../src/render.js";
import { lintDoc, reviewTally } from "../src/lint.js";
import { parseDoc } from "../src/parse.js";
import { parseHtml } from "./fake-dom.js";
import { honestPage, parse } from "./honest-page.js";
import { approveAll } from "./approve-all.js";

const cli = join(process.cwd(), "dist", "cli.js");
const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });

const BODY =
  `:::summary{id=s0 section=s lens=po audience=po status=pending}\nThe lede.\n:::\n\n` +
  `:::claim{id=c-ok section=s depth=summary status=approved}\nApproved claim.\n:::\n\n` +
  `:::evidence{id=e-ok section=s for=c-ok src=x status=approved}\nApproved evidence.\n:::\n\n` +
  `:::evidence{id=e-pend section=s for=c-ok src=y status=pending}\nPending evidence.\n:::\n\n` +
  `:::claim{id=c-pend section=s status=pending}\nPending claim.\n:::\n\n` +
  `:::risk{id=r-draft section=t status=draft}\nDraft risk.\n:::\n\n` +
  `:::risk{id=r-hidden section=t status=pending visibility=hidden}\nHidden risk.\n:::`;

describe("the pending mark on a record", () => {
  const root = parseHtml(renderLens(parse(BODY), "po"));
  const badge = (id: string) => root.querySelector(`[data-record-id="${id}"]`)!.children[0]!.querySelector(".status");
  it("a pending record says 'Pending review' in its title row, a draft says 'Draft', an approved one carries no badge", () => {
    expect(badge("c-pend")!.textContent).toBe("Pending review");
    expect(badge("c-pend")!.classList.contains("status-pending")).toBe(true);
    // Evidence says it once, in its group's heading ("1 pending"), not again on the item.
    expect(badge("e-pend")).toBeNull();
    expect(root.querySelector(".ev-pending .ev-pend-h")!.textContent).toBe("1 pending");
    expect(badge("r-draft")!.textContent).toBe("Draft");
    expect(badge("c-ok")).toBeNull();
    expect(badge("e-ok")).toBeNull();
  });
  it("no stylesheet rule hides the badge from a reader, with or without the author token", () => {
    for (const page of [renderDoc(parse(BODY)), renderDoc(parse(BODY), { token: "tok", base: "b" })]) {
      const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
      const hiding = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.status(-pending|-draft)?(?![\w-])/.test(m[1]!) && /display:\s*none/.test(m[2]!));
      expect(hiding.map((m) => m[1])).toEqual([]);
    }
  });
});

describe("the header count and the approved-only filter", () => {
  it("counts the records nobody approved out of those a reader can meet, never a hidden one", () => {
    const p = honestPage(parse(BODY));
    expect(p.document.getElementById("pend")!.querySelector(".pend-n")!.textContent).toBe("4 of 6 pending review");
    expect(p.document.getElementById("pend-btn")!.textContent).toBe("Show only approved");
  });
  it("the filter holds across a lens switch: the next lens's pending lede is taken out too", async () => {
    const p = honestPage(parse(BODY + `\n\n:::summary{id=s-eng section=s lens=eng audience=eng status=pending}\nThe engineer lede.\n:::\n\n:::summary{id=s-vis section=s lens=vis audience=vis status=approved}\nThe visual lede.\n:::`));
    await p.click(p.document.getElementById("pend-btn"));
    p.lens("eng");
    expect(p.rec("s-eng")).not.toBeNull();
    expect(p.shown()).not.toContain("s-eng");
    p.lens("vis");
    expect(p.shown()).toContain("s-vis");
    await p.click(p.document.getElementById("pend-btn"));
    p.lens("eng");
    expect(p.shown()).toContain("s-eng");
  });
  it("a doc with everything approved has no count and no filter", () => {
    const p = honestPage(parse(`:::claim{id=c1 section=s status=approved}\nA.\n:::`));
    expect(p.document.getElementById("pend")).toBeNull();
    expect(p.document.getElementById("pend-btn")).toBeNull();
  });
  it("one click leaves only approved records on the page, in every lens, and a second click brings the rest back", async () => {
    const p = honestPage(parse(BODY));
    const btn = p.document.getElementById("pend-btn")!;
    expect(p.shown()).toEqual(["s0", "c-ok", "e-ok", "e-pend", "c-pend", "r-draft"]);
    await p.click(btn);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.textContent).toBe("Show pending too");
    expect(p.shown()).toEqual(["c-ok", "e-ok"]);
    expect(p.said).toEqual(["Showing approved records only"]);
    expect(p.line()).toBe("Showing 2 of 6 blocks, about 1 min");
    p.lens("eng");
    expect(p.shown()).toEqual(["c-ok", "e-ok"]);
    await p.click(btn);
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(p.shown()).toEqual(["c-ok", "e-ok", "e-pend", "c-pend", "r-draft"]);
    expect(p.storage.writes).toEqual([]);
  });
  it("at Summary the evidence count is of approved evidence while the filter is on", async () => {
    const p = honestPage(parse(BODY), { level: "summary" });
    const chip = p.rec("c-ok")!.querySelector(".ev-chip")!;
    // Changed with the calm reader: the chip counts settled evidence only. Pending evidence is its own group beside it, so the count is 1 with the filter off and on.
    expect(chip.textContent).toBe("1 source");
    await p.click(p.document.getElementById("pend-btn"));
    expect(chip.textContent).toBe("1 source");
    await p.click(chip);
    expect(p.shown()).toEqual(["c-ok", "e-ok"]);
  });
});

describe("'Show only approved' where nothing is approved", () => {
  const ALL = [`:::claim{id=a1 section=s depth=summary status=pending}\nOne.\n:::`, `:::claim{id=a2 section=s depth=detail status=pending}\nTwo.\n:::`, `:::risk{id=a3 section=s depth=appendix status=draft}\nThree.\n:::`,
    `:::claim{id=b1 section=t status=pending}\nOnly one depth here, so no switch.\n:::`].join("\n\n");
  const sec = (p: ReturnType<typeof honestPage>, id: string) => p.main.querySelectorAll(".doc-section").find((s) => s.getAttribute("data-section") === id)!;
  const empty = (p: ReturnType<typeof honestPage>, id: string) => sec(p, id).children.find((c) => c.classList.contains("sec-empty"))!;
  it("each section stays, with a line saying nothing in it is approved yet, and goes back on the second click", async () => {
    const p = honestPage(parse(ALL));
    expect([empty(p, "s").hidden, empty(p, "t").hidden]).toEqual([true, true]);
    await p.click(p.document.getElementById("pend-btn"));
    expect(p.shown()).toEqual([]);
    for (const [id, n] of [["s", 3], ["t", 1]] as const) {
      expect(sec(p, id).hidden, id).toBe(false);
      expect(empty(p, id).hidden, id).toBe(false);
      expect(empty(p, id).textContent, id).toBe(`Nothing approved in this section yet (${n} pending review).`);
    }
    await p.click(p.document.getElementById("pend-btn"));
    expect([empty(p, "s").hidden, empty(p, "t").hidden, empty(p, "s").textContent]).toEqual([true, true, ""]);
    expect(p.shown()).toEqual(["a1", "a2", "a3", "b1"]);
  });
  it("the line holds at every level, and a section with one approved record has no such line", async () => {
    const p = honestPage(parse(ALL + `\n\n:::claim{id=b2 section=t status=approved}\nApproved.\n:::`));
    await p.click(p.document.getElementById("pend-btn"));
    for (const lv of ["summary", "detail", "all"] as const) {
      await p.level(lv);
      expect([sec(p, "s").hidden, empty(p, "s").hidden], lv).toEqual([false, false]);
      expect(empty(p, "t").hidden, lv).toBe(true);
      expect(p.shown(), lv).toEqual(["b2"]);
    }
  });
  it("the 'N hidden' note counts what the detail level hides, never what the filter took out", async () => {
    const p = honestPage(parse(ALL + `\n\n:::claim{id=a4 section=s depth=detail status=approved}\nApproved detail.\n:::\n\n:::claim{id=a5 section=s depth=summary status=approved}\nApproved lead.\n:::`));
    const note = () => sec(p, "s").querySelector(".depth-note")!.textContent;
    expect(note()).toBe("");
    await p.click(p.document.getElementById("pend-btn"));
    expect(note()).toBe("");
    await p.level("summary");
    // Hidden by the level: a4 only. a2 and a3 are out because of the filter, and are not counted.
    expect(p.shown()).toEqual(["a5"]);
    expect(note()).toBe("1 hidden");
    await p.click(p.document.getElementById("pend-btn"));
    expect(note()).toBe("3 hidden");
  });
});

describe("check counts pending and approved", () => {
  const dir = mkdtempSync(join(tmpdir(), "docto-pending-"));
  const file = (name: string, front: string) => { const f = join(dir, name); writeFileSync(f, `---\ntitle: T\n${front}sections:\n  - id: s\n    title: S\n  - id: t\n    title: T\n---\n\n${BODY}\n`); return f; };
  it("tallies every record in the file", () => {
    expect(reviewTally(parse(BODY))).toEqual({ total: 7, approved: 2, pending: 5, draft: 1, hidden: 1 });
  });
  it("prints the tally, and stays quiet about it while the doc is still being researched", () => {
    const r = run("check", file("a.md", "status: researching\n"), "--strict");
    // The header of the same doc says "4 of 6 pending review": the hidden record is the difference, and check names it.
    expect(r.stdout).toContain("Review: 5 pending (1 draft, 1 hidden, so the viewer's header counts 4), 2 approved");
    expect(honestPage(parse(BODY)).document.getElementById("pend")!.querySelector(".pend-n")!.textContent).toBe("4 of 6 pending review");
    expect(r.stdout).not.toContain("still pending review");
  });
  it("warns, and does not error, when a doc marked decided, built or shipped still has pending records", () => {
    for (const st of ["decided", "built", "shipped"]) {
      const f = file(`${st}.md`, `status: ${st}\n`);
      const loose = run("check", f);
      expect(loose.status, st).toBe(0);
      expect(loose.stdout, st).toContain(`warning: the doc is marked ${st} and 5 of 7 records are still pending review`);
      expect(run("check", f, "--strict").status, st).toBe(1);
    }
    const d = parseDoc(readFileSync(file("x.md", "status: shipped\n"), "utf8"), "x.md").doc;
    expect(lintDoc(d).filter((w) => w.rule === "pending-in-finished-doc")).toHaveLength(1);
  });
  it("approve --all-pending clears it", () => {
    const f = file("all.md", "status: decided\n");
    const s = approveAll(run, f);
    expect(s.status).toBe(0);
    const r = run("check", f);
    // A draft is not pending: --all-pending leaves it, and check still counts it as unapproved.
    expect(r.stdout).toContain("Review: 1 pending (1 draft), 6 approved");
    expect(run("set", f, "r-draft", "status=approved").status).toBe(0);
    const r2 = run("check", f);
    expect(r2.stdout).toContain("Review: 0 pending, 7 approved");
    expect(r2.stdout).not.toContain("still pending review");
  });
});

describe("regression: P3 M1, a doc where everything is pending no longer looks finished", () => {
  it("every record carries the badge and the header says 3 of 3", () => {
    const d = parse(`:::claim{id=a section=s status=pending}\nA.\n:::\n\n:::decision{id=b section=s status=pending date=2026-12-01 source=verbal}\nB.\n:::\n\n:::risk{id=c section=s status=pending}\nC.\n:::`);
    const p = honestPage(d);
    expect(p.document.getElementById("pend")!.querySelector(".pend-n")!.textContent).toBe("3 of 3 pending review");
    expect(p.main.querySelectorAll(".rec").map((r) => r.children[0]!.querySelector(".status")?.textContent)).toEqual(["Pending review", "Pending review", "Pending review"]);
  });
});
