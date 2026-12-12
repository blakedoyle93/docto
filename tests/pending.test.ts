// Pending (user testing P3 M1), as it stands since the author page stopped asking (cb938ab, U2b): review state is the
// author's. A reader sees no "pending" word; the author's page says it to a screen reader on each record and counts it
// once, in the Menu's "N of M approved" row; a draft says Draft to everyone; check says how many there are.
// The top bar's Review N button these tests once pinned is gone: its tests went with it.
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
  const badgeIn = (root: ReturnType<typeof parseHtml>) => (id: string) => root.querySelector(`[data-record-id="${id}"]`)!.children[0]!.querySelector(".status");
  const body = (html: string) => parseHtml(html.slice(html.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, ""));
  it("a reader sees no pending word on any record; a draft says 'Draft', an approved one carries no badge", () => {
    const badge = badgeIn(parseHtml(renderLens(parse(BODY), "po")));
    expect(badge("c-pend")).toBeNull();
    expect(badge("s0")).toBeNull();
    expect(badge("e-pend")).toBeNull();
    expect(badge("r-draft")!.textContent).toBe("Draft");
    expect(badge("c-ok")).toBeNull();
    expect(badge("e-ok")).toBeNull();
  });
  it("the author's page says 'Not approved yet' on each pending record, to a screen reader only, and counts them once in the Menu", () => {
    const root = body(renderDoc(parse(BODY), { token: "tok", base: "b" }));
    const badge = badgeIn(root);
    for (const id of ["s0", "c-pend", "e-pend"]) {
      expect(badge(id)!.textContent, id).toBe("Not approved yet");
      expect(badge(id)!.className, id).toBe("status status-pending vh");
    }
    expect(badge("r-draft")!.textContent).toBe("Draft");
    expect(badge("c-ok")).toBeNull();
    // No second group heading for unapproved evidence: it sits with the other sources.
    expect(root.querySelector(".ev-pend-h")).toBeNull();
    const row = root.querySelector("#mi-signoff")!;
    expect(row.textContent).toBe("2 of 5 approved");
    // In doc order, never the hidden one; a draft is not waiting for approval.
    expect(row.getAttribute("data-ids")).toBe("s0 e-pend c-pend");
  });
  it("no stylesheet rule hides the badge from a reader, with or without the author token", () => {
    for (const page of [renderDoc(parse(BODY)), renderDoc(parse(BODY), { token: "tok", base: "b" })]) {
      const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
      const hiding = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.status(-pending|-draft)?(?![\w-])/.test(m[1]!) && /display:\s*none/.test(m[2]!));
      expect(hiding.map((m) => m[1])).toEqual([]);
    }
  });
});

describe("nobody is asked to review from the top bar", () => {
  it("no Review N button and no pending count on the reader's page or the author's", () => {
    const p = honestPage(parse(BODY));
    for (const id of ["review-btn", "pend", "pend-btn"]) expect(p.document.getElementById(id), id).toBeNull();
    // A reader has no sign-off row either.
    expect(p.document.getElementById("mi-signoff")).toBeNull();
    expect(renderDoc(parse(BODY), { token: "tok", base: "b" })).not.toContain('id="review-btn"');
  });
  it("a doc with everything approved has no sign-off row to open", () => {
    const html = renderDoc(parse(`:::claim{id=c1 section=s status=approved}\nA.\n:::`), { token: "tok", base: "b" });
    expect(/id="mi-signoff"[^>]*data-ids="([^"]*)"/.exec(html)?.[1] ?? "").toBe("");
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
    // The hidden record is the difference between the file's count and the page's, and check names it.
    expect(r.stdout).toContain("Review: 5 pending (1 draft, 1 hidden, so the viewer's header counts 4), 2 approved");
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
  it("the author's Menu says 0 of 3 approved and every record carries the mark; check warns once the doc is marked decided", () => {
    const d = parse(`:::claim{id=a section=s status=pending}\nA.\n:::\n\n:::decision{id=b section=s status=pending date=2026-12-01 source=verbal}\nB.\n:::\n\n:::risk{id=c section=s status=pending}\nC.\n:::`);
    const html = renderDoc(d, { token: "tok", base: "b" });
    const root = parseHtml(html.slice(html.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, ""));
    expect(root.querySelector("#mi-signoff")!.textContent).toBe("0 of 3 approved");
    expect(root.querySelectorAll("#doc .rec").map((r) => r.children[0]!.querySelector(".status")?.textContent)).toEqual(["Not approved yet", "Not approved yet", "Not approved yet"]);
    expect(reviewTally(d)).toMatchObject({ total: 3, approved: 0, pending: 3 });
  });
});
