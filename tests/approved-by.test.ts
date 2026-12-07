// RETEST N2 (approval is hard to find, and an approval says nothing about who gave it or when).
// `set status=approved` writes approved_by and approved_on beside the status; the viewer shows them; a content edit
// that puts the record back to pending takes them off and says so; a doc where nothing is approved yet tells its
// author how to approve, in author mode and in what build prints. Docs without the two attributes work as before.
import { describe, it, expect, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { runOp, setAttr } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { approver, pendingHint } from "../src/approval.js";
import { El, parseHtml } from "./fake-dom.js";
import { closeAll, openPage, serveDoc } from "./guide-page.js";
import { approveAll } from "./approve-all.js";

vi.setConfig({ testTimeout: 30_000 });
afterAll(closeAll);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

const DOC = `---
title: Holds
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a audience=po,eng,vis depth=summary status=pending}
A seat hold lasts ten minutes.
:::

:::risk{id=r1 section=a audience=po,eng,vis depth=summary status=pending}
Holds may expire early.
:::
`;
const ok = (r: ReturnType<typeof setAttr>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r; };
const rec = (src: string, id: string) => { const p = parseDoc(src, "d.md"); expect(p.errors).toEqual([]); return p.doc.records.find((r) => r.id === id)!; };
const opening = (src: string, id: string) => src.split("\n").find((l) => l.includes(`id=${id} `))!;
const WHO = { by: "Dana Lee", on: "2026-12-07" };

describe("approving writes who and when", () => {
  it("set status=approved writes approved_by and approved_on on the record, and the doc still checks clean", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    expect(opening(a.source, "c1")).toBe(':::claim{id=c1 section=a audience=po,eng,vis depth=summary status=approved approved_by="Dana Lee" approved_on=2026-12-07}');
    expect(rec(a.source, "c1").status).toBe("approved");
    expect(rec(a.source, "c1").extra).toEqual({ approved_by: "Dana Lee", approved_on: "2026-12-07" });
    expect(opening(a.source, "r1")).toBe(opening(DOC, "r1"));
    expect(lintDoc(parseDoc(a.source, "d.md").doc).filter((w) => /approved_/.test(w.message))).toEqual([]);
  });

  it("approving again by someone else replaces the name and the day, it does not add a second pair", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    const b = ok(setAttr(a.source, "d.md", { id: "c1", key: "status", value: "approved", approval: { by: "Sam", on: "2026-12-09" } }));
    expect(opening(b.source, "c1")).toBe(":::claim{id=c1 section=a audience=po,eng,vis depth=summary status=approved approved_by=Sam approved_on=2026-12-09}");
  });

  it("a content edit that puts the record back to pending takes both off, and says so", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    const b = ok(setAttr(a.source, "d.md", { id: "c1", key: "text", value: "A seat hold lasts five minutes." }));
    expect(opening(b.source, "c1")).toBe(":::claim{id=c1 section=a audience=po,eng,vis depth=summary status=pending}");
    expect(b.notes).toEqual(["c1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval. Its approved_by and approved_on (Dana Lee, 2026-12-07) were taken off"]);
  });

  it("--keep-status keeps the approval and who gave it; a placement change keeps them too", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    const kept = ok(setAttr(a.source, "d.md", { id: "c1", key: "text", value: "A seat hold lasts five minutes.", keepStatus: true }));
    expect(rec(kept.source, "c1").extra).toEqual({ approved_by: "Dana Lee", approved_on: "2026-12-07" });
    const moved = ok(setAttr(a.source, "d.md", { id: "c1", key: "depth", value: "detail" }));
    expect(rec(moved.source, "c1").extra).toEqual({ approved_by: "Dana Lee", approved_on: "2026-12-07" });
  });

  it("status set back to pending or draft by hand takes them off", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    for (const value of ["pending", "draft"]) {
      const b = ok(setAttr(a.source, "d.md", { id: "c1", key: "status", value }));
      expect(opening(b.source, "c1")).toBe(`:::claim{id=c1 section=a audience=po,eng,vis depth=summary status=${value}}`);
    }
  });

  it("backwards compatible: with nobody named nothing is added, and an approved record without them is left as it is", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved" }));
    expect(opening(a.source, "c1")).toBe(":::claim{id=c1 section=a audience=po,eng,vis depth=summary status=approved}");
    const b = ok(setAttr(a.source, "d.md", { id: "c1", key: "text", value: "Changed." }));
    expect(b.notes).toEqual(["c1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval"]);
  });

  it("neither can be set by hand, and a name cannot break out of its attribute", () => {
    const hand = setAttr(DOC, "d.md", { id: "c1", key: "approved_by", value: "Mallory" });
    expect(hand.ok).toBe(false);
    const odd = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: { by: approver('Da"na}\n:::claim{id=x', {}, () => ""), on: "2026-12-07" } }));
    expect(parseDoc(odd.source, "d.md").doc.records.map((r) => r.id)).toEqual(["c1", "r1"]);
    expect(rec(odd.source, "c1").extra.approved_by).toBe("Dana :::claim id=x");
  });

  it("the browser's status control goes the same way: the server says who and when", () => {
    const r = ok(runOp(DOC, "d.md", "set", { id: "c1", key: "status", value: "approved" }, { approval: WHO }));
    expect(rec(r.source, "c1").extra).toEqual({ approved_by: "Dana Lee", approved_on: "2026-12-07" });
    // The page cannot name the approver itself.
    const forged = runOp(DOC, "d.md", "set", { id: "c1", key: "status", value: "approved", approved_by: "Mallory" }, { approval: WHO });
    expect(forged.ok && rec(forged.source, "c1").extra.approved_by).toBe("Dana Lee");
  });

  it("review 4: a name's direction marks and zero-width characters are taken out, from --by, git or $USER alike", () => {
    const rlo = String.fromCharCode(0x202e), zw = String.fromCharCode(0x200b), lri = String.fromCharCode(0x2066), bom = String.fromCharCode(0xfeff);
    expect(approver(`${rlo}Eve`, {}, () => "")).toBe("Eve");
    expect(approver(undefined, {}, () => `Da${zw}na ${lri}Lee${bom}`)).toBe("Dana Lee");
    expect(approver(undefined, { USER: `${rlo}${zw}` }, () => "")).toBe("");
    expect(approver("Eve <b>*x*</b> [y] `z`", {}, () => "")).toBe("Eve b x /b y z");
  });

  it("approver: --by, else git's user.name, else $USER, else nobody; trimmed and kept to one line", () => {
    expect(approver("  Dana  ", { USER: "u" }, () => "Git Name")).toBe("Dana");
    expect(approver(undefined, { USER: "u" }, () => "Git Name\n")).toBe("Git Name");
    expect(approver(undefined, { USER: "u" }, () => "")).toBe("u");
    expect(approver(undefined, { USER: "u" }, () => { throw new Error("no git"); })).toBe("u");
    expect(approver(undefined, {}, () => "")).toBe("");
    expect(approver("x".repeat(200), {}, () => "")).toHaveLength(80);
  });
});

describe("the viewer shows who approved a record", () => {
  const page = (src: string) => parseHtml(renderDoc(parseDoc(src, "d.md").doc, undefined, { standalone: true }));
  const el = (root: El, id: string) => root.querySelectorAll(".rec").find((r) => r.getAttribute("data-record-id") === id)!;
  it("an approved record with a name carries the line and the tooltip; one without, and a pending one, carry neither", () => {
    const a = ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO }));
    const b = ok(setAttr(a.source, "d.md", { id: "r1", key: "status", value: "approved" }));
    const doc = page(b.source);
    // Changed with the calm reader: the stamp is not a bare line in the record's footer any more, it is in a closed disclosure (Engineer lens, by CSS).
    const line = el(doc, "c1").querySelector(".rec-foot > .appr-d > .appr")!;
    expect(line.textContent).toBe("Approved by Dana Lee on 2026-12-07");
    expect(el(doc, "c1").querySelector("summary .rid")!.getAttribute("title")).toBe("Approved by Dana Lee on 2026-12-07");
    expect(el(doc, "r1").querySelector(".appr")).toBeNull();
    expect(el(doc, "r1").querySelector("summary .rid")!.getAttribute("title")).toBeNull();
    expect(el(page(DOC), "c1").querySelector(".appr")).toBeNull();
  });
  it("a name with markup in it is shown as text; a pending record never shows a stale approval", () => {
    const src = DOC.replace("status=pending}\nA seat", 'status=approved approved_by="<img src=x onerror=alert(1)>" approved_on=2026-12-07}\nA seat').replace("status=pending}\nHolds", "status=pending approved_by=Old approved_on=2026-01-01}\nHolds");
    const doc = page(src);
    expect(el(doc, "c1").querySelector(".appr")!.textContent).toBe("Approved by img src=x onerror=alert(1) on 2026-12-07");
    // Cleaned on read as on write: the brackets that could open markup are gone, not just escaped.
    expect(el(doc, "c1").querySelectorAll("img")).toEqual([]);
    expect(el(doc, "r1").querySelector(".appr")).toBeNull();
    // Only the day is written, by hand or not: anything else in approved_on is left out.
    const odd = page(DOC.replace("status=pending}\nA seat", 'status=approved approved_by=Dana approved_on="yesterday"}\nA seat'));
    expect(el(odd, "c1").querySelector(".appr")!.textContent).toBe("Approved by Dana");
  });
});

describe("a doc where everything is pending tells its author how to approve", () => {
  const HINT = "Everything here is pending review. Approve with `docto approve <file.md> --all-pending` (it previews first and prints the line that applies it) or per record in author mode (More, then Status).";
  const env = (dir: string, extra: Record<string, string> = {}) => ({ ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z", GIT_CONFIG_GLOBAL: join(dir, "no-gitconfig"), GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: dir, USER: "robin", ...extra });
  const run = (dir: string, args: string[], extra?: Record<string, string>) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000, cwd: dir, env: env(dir, extra) });

  it("pendingHint: only when there are records and every one is pending", () => {
    const doc = (s: string) => parseDoc(s, "d.md").doc;
    expect(pendingHint(doc(DOC))).toBe(HINT);
    expect(pendingHint(doc(ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved" })).source))).toBe("");
    expect(pendingHint(doc(DOC.slice(0, DOC.indexOf(":::claim"))))).toBe("");
  });

  it("the built CLI: build says it, --all-pending approves with the name and the day, and build stops saying it", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-appr-"));
    writeFileSync(join(dir, "d.md"), DOC);
    const first = run(dir, ["build", "d.md", "-o", "d.html"]);
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout.split("\n")).toContain(HINT.replace("<file.md>", "d.md"));
    const set = approveAll((...a) => run(dir, a), "d.md", "--by", "Dana Lee");
    expect(set.status, set.stderr).toBe(0);
    const src = readFileSync(join(dir, "d.md"), "utf8");
    for (const id of ["c1", "r1"]) expect(rec(src, id).extra).toEqual({ approved_by: "Dana Lee", approved_on: "2026-12-07" });
    const again = run(dir, ["build", "d.md", "-o", "d.html"]);
    expect(again.stdout).not.toContain("pending review");
    // The two attributes are no finding of check's, strict or not (the claim's missing evidence is its only one).
    const check = run(dir, ["check", "d.md", "--strict"]);
    expect((check.stdout + check.stderr).split("\n").filter((l) => /warning|error/.test(l))).toEqual(["d.md:8: warning: c1: claim has no evidence record and no refs", "1 warning"]);
    // A content edit says the approval and its name went.
    const edit = run(dir, ["set", "d.md", "c1", "text=A seat hold lasts five minutes."]);
    expect(edit.stdout).toContain("Its approved_by and approved_on (Dana Lee, 2026-12-07) were taken off");
    expect(rec(readFileSync(join(dir, "d.md"), "utf8"), "c1").extra).toEqual({});
    rmSync(dir, { recursive: true, force: true });
  });

  it("the built CLI: without --by the name is $USER outside a git repo, and git's user.name inside one", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-appr-"));
    writeFileSync(join(dir, "d.md"), DOC);
    expect(run(dir, ["set", "d.md", "c1", "status=approved"]).status).toBe(0);
    expect(rec(readFileSync(join(dir, "d.md"), "utf8"), "c1").extra).toEqual({ approved_by: "robin", approved_on: "2026-12-07" });
    writeFileSync(join(dir, "no-gitconfig"), "[user]\n\tname = Git Person\n");
    expect(run(dir, ["set", "d.md", "r1", "status=approved"]).status).toBe(0);
    expect(rec(readFileSync(join(dir, "d.md"), "utf8"), "r1").extra).toEqual({ approved_by: "Git Person", approved_on: "2026-12-07" });
    // Review 4 and nits: a --by with a direction mark, or with nothing in it, is refused before anything is written.
    const before = readFileSync(join(dir, "d.md"), "utf8");
    const rlo = run(dir, ["set", "d.md", "c1", "status=approved", "--by", `${String.fromCharCode(0x202e)}Eve`]);
    expect([rlo.status, rlo.stderr]).toEqual([1, "--by must be plain text (no markup, quotes, brackets or control characters)\n"]);
    for (const empty of ["", "   "]) {
      const e = run(dir, ["set", "d.md", "c1", "status=approved", "--by", empty]);
      expect([e.status, e.stderr]).toEqual([1, "--by needs a name (leave --by out to use git's user.name or $USER)\n"]);
    }
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(before);
    // --by with a key that is not status=approved is refused: it would be dropped without a word.
    const bad = run(dir, ["set", "d.md", "c1", "depth=detail", "--by", "Dana"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toBe("--by names who approves: use it with status=approved\n");
    rmSync(dir, { recursive: true, force: true });
  });

  it("author mode: the hint is on the page while everything is pending, can be put away, and is not on a reader's page", async () => {
    const s = await serveDoc(DOC);
    const p = await openPage(s, { guide: false });
    const hint = p.document.querySelector(".au-hint")!;
    expect(hint.querySelector("p")!.textContent).toBe(HINT.replace("<file.md>", "d.md"));
    await p.button("Hide", hint).fire("click");
    expect(p.document.querySelector(".au-hint")).toBeNull();
    // Put away is remembered for this doc.
    const again = await openPage(s, { guide: false, session: p.session });
    expect(again.document.querySelector(".au-hint")).toBeNull();
  });

  it("author mode: no hint once a record is approved", async () => {
    const s = await serveDoc(ok(setAttr(DOC, "d.md", { id: "c1", key: "status", value: "approved", approval: WHO })).source);
    const p = await openPage(s, { guide: false });
    expect(p.document.querySelector(".au-hint")).toBeNull();
    // (This served page is the reader's: the stamp is in the closed Engineer-lens disclosure now, not a bare line.)
    expect(p.rec("c1").querySelector(".rec-foot .appr")!.textContent).toBe("Approved by Dana Lee on 2026-12-07");
  });
});
