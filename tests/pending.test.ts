// Pending is information, not something to hide (user testing P3 M1): every reader sees which records nobody has
// approved, the top bar's Review N counts them and goes to each in turn, and check says how many there are.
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
  it("a pending record says 'Needs your review' in its title row, a draft says 'Draft', an approved one carries no badge", () => {
    expect(badge("c-pend")!.textContent).toBe("Needs your review");
    expect(badge("c-pend")!.classList.contains("status-pending")).toBe(true);
    // Evidence says it once, in its group's heading ("1 needs your review"), not again on the item.
    expect(badge("e-pend")).toBeNull();
    expect(root.querySelector(".ev-pending .ev-pend-h")!.textContent).toBe("1 needs your review");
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

describe("Review N in the top bar", () => {
  it("counts the records nobody approved that a reader can meet, never a hidden one, in doc order", () => {
    const p = honestPage(parse(BODY));
    const btn = p.document.getElementById("review-btn")!;
    expect(btn.textContent.replace(/\s+/g, " ").trim()).toBe("Review 4");
    expect(btn.getAttribute("data-ids")).toBe("s0 e-pend c-pend r-draft");
    // Wave 2: Review N replaced the count and its "Show only approved" filter.
    expect(p.document.getElementById("pend")).toBeNull();
    expect(p.document.getElementById("pend-btn")).toBeNull();
  });
  it("a doc with everything approved has no button", () => {
    const p = honestPage(parse(`:::claim{id=c1 section=s status=approved}\nA.\n:::`));
    expect(p.document.getElementById("review-btn")).toBeNull();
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
    // The top bar of the same doc says "Review 4": the hidden record is the difference, and check names it.
    expect(r.stdout).toContain("Review: 5 pending (1 draft, 1 hidden, so the viewer's header counts 4), 2 approved");
    expect(honestPage(parse(BODY)).document.getElementById("review-btn")!.textContent.replace(/\s+/g, " ").trim()).toBe("Review 4");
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
  it("every record carries the badge and the top bar says Review 3", () => {
    const d = parse(`:::claim{id=a section=s status=pending}\nA.\n:::\n\n:::decision{id=b section=s status=pending date=2026-12-01 source=verbal}\nB.\n:::\n\n:::risk{id=c section=s status=pending}\nC.\n:::`);
    const p = honestPage(d);
    expect(p.document.getElementById("review-btn")!.textContent.replace(/\s+/g, " ").trim()).toBe("Review 3");
    expect(p.main.querySelectorAll(".rec").map((r) => r.children[0]!.querySelector(".status")?.textContent)).toEqual(["Needs your review", "Needs your review", "Needs your review"]);
  });
});
