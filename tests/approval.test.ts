// Approvals do not go stale (user testing P3 M5, M8): an approval is of what the record said, and a decision still
// pending review does not strike the one it supersedes.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { addText, deleteRecord, runOp, setAttr, setText, type EditResult } from "../src/edit.js";
import { decisionModel } from "../src/decisions.js";
import { renderDoc } from "../src/render.js";
import { parseHtml } from "./fake-dom.js";
import { approveAll } from "./approve-all.js";

const cli = join(process.cwd(), "dist", "cli.js");
const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
const HEAD = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n`;
const SRC = HEAD +
  `:::claim{id=c1 section=s status=approved}\nThe bank can take ten minutes.\n:::\n\n` +
  `:::evidence{id=e1 section=s for=c1 src="Paywell guide" status=approved}\nUp to ten minutes.\n:::\n\n` +
  `:::claim{id=c2 section=s status=pending}\nStill a draft.\n:::\n\n` +
  `:::claim{id=c3 section=s}\nNo status written, so approved.\n:::\n`;
const must = (r: EditResult) => { if (!r.ok) throw new Error(r.errors.join("|")); return r; };
const status = (src: string, id: string) => parseDoc(src, "t.md").doc.records.find((r) => r.id === id)!.status;
const tmp = (src: string) => { const f = join(mkdtempSync(join(tmpdir(), "docto-approval-")), "doc.md"); writeFileSync(f, src); return f; };

describe("an edit to an approved record takes the approval back", () => {
  it("P3 M5 repro: set text= on approved evidence leaves it pending, and says so", () => {
    const r = must(setAttr(SRC, "t.md", { id: "e1", key: "text", value: "Up to twenty minutes." }));
    expect(status(r.source, "e1")).toBe("pending");
    expect(parseDoc(r.source, "t.md").doc.records.find((x) => x.id === "e1")!.body).toBe("Up to twenty minutes.");
    expect(r.notes).toEqual(["e1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval"]);
    // Nothing else moved: the claim it supports is still approved.
    expect(status(r.source, "c1")).toBe("approved");
  });
  it("the same for an approved claim rewritten under its evidence, and for a record with no status written", () => {
    expect(status(must(setText(SRC, "t.md", { id: "c1", text: "The bank can take an hour." })).source, "c1")).toBe("pending");
    const r = must(setText(SRC, "t.md", { id: "c3", text: "Changed." }));
    expect(status(r.source, "c3")).toBe("pending");
    expect(r.notes).toHaveLength(1);
  });
  it("any attribute that carries content does it too; where a record is placed does not", () => {
    for (const [key, value] of [["confidence", "4"]] as const) {
      const r = must(setAttr(SRC, "t.md", { id: "c1", key, value }));
      expect(status(r.source, "c1"), key).toBe("pending");
      expect(r.notes?.[0], key).toContain(`its ${key} changed after approval`);
    }
    // Nor does what files it: the links beside it, a caption.
    for (const [key, value] of [["depth", "summary"], ["audience", "eng"], ["visibility", "collapsed"], ["refs", "github:a/b#1"], ["caption", "A label"]] as const) {
      const r = must(setAttr(SRC, "t.md", { id: "c1", key, value }));
      expect(status(r.source, "c1"), key).toBe("approved");
      expect(r.notes, key).toBeUndefined();
    }
  });
  it("an edit that changes nothing, or a record that was not approved, is left alone", () => {
    const same = must(setText(SRC, "t.md", { id: "c1", text: "The bank can take ten minutes." }));
    expect(same.source).toBe(SRC);
    expect(same.notes).toBeUndefined();
    const pend = must(setText(SRC, "t.md", { id: "c2", text: "Still a draft, reworded." }));
    expect(status(pend.source, "c2")).toBe("pending");
    expect(pend.notes).toBeUndefined();
  });
  it("--keep-status keeps the approval, in the library, the op and the CLI", () => {
    expect(status(must(setText(SRC, "t.md", { id: "e1", text: "Typo fixed.", keepStatus: true })).source, "e1")).toBe("approved");
    expect(status(must(runOp(SRC, "t.md", "set", { id: "e1", key: "text", value: "Typo fixed.", "keep-status": "1" })).source, "e1")).toBe("approved");
    expect(status(must(runOp(SRC, "t.md", "set", { id: "e1", key: "text", value: "Typo fixed." })).source, "e1")).toBe("pending");
    const f = tmp(SRC);
    const r = run("set", f, "e1", "text=Typo fixed.", "--keep-status");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("now status=pending");
    expect(status(readFileSync(f, "utf8"), "e1")).toBe("approved");
  });
  it("the CLI says it in the dry run and in the write, and the dry-run diff shows the status line change", () => {
    const f = tmp(SRC);
    const dry = run("set", f, "e1", "text=Up to twenty minutes.", "--dry-run");
    expect(dry.status, dry.stderr).toBe(0);
    const lines = dry.stdout.split("\n");
    expect(lines.filter((l) => l.startsWith("-:::evidence{id=e1") && l.includes("status=approved"))).toHaveLength(1);
    expect(lines.filter((l) => l.startsWith("+:::evidence{id=e1") && l.includes("status=pending"))).toHaveLength(1);
    expect(lines).toContain("e1: was approved, now status=pending (its text changed after approval). Approve it again once checked, or pass --keep-status to keep the approval");
    expect(readFileSync(f, "utf8")).toBe(SRC);
    const real = run("set", f, "e1", "text=Up to twenty minutes.");
    expect(real.stdout).toContain("e1: was approved, now status=pending");
    expect(status(readFileSync(f, "utf8"), "e1")).toBe("pending");
    // check now counts it.
    expect(run("check", f).stdout).toContain("Review: 2 pending, 2 approved");
  });
  it("text=... status=approved in one command approves the new text and prints no stale note", () => {
    const f = tmp(SRC);
    const r = run("set", f, "e1", "text=Checked again.", "status=approved");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("now status=pending");
    expect(status(readFileSync(f, "utf8"), "e1")).toBe("approved");
  });
  it("approve --all-pending approves everything", () => {
    const f = tmp(must(setText(SRC, "t.md", { id: "e1", text: "Changed." })).source);
    expect(approveAll(run, f).status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records.map((r) => r.status)).toEqual(["approved", "approved", "approved", "approved"]);
  });
});

describe("a decision supersedes only once it is made and approved", () => {
  const D = (id: string, extra = "") => `:::decision{id=${id} section=s date=2026-12-01 decided_by=Mara source=meeting${extra}}\n${id}.\n:::\n`;
  const states = (src: string) => Object.fromEntries(decisionModel(parseDoc(src, "t.md").doc).items.map((t) => [t.r.id, t.state]));
  const written = (src: string) => Object.fromEntries(parseDoc(src, "t.md").doc.records.filter((r) => r.type === "decision").map((r) => [r.id, r.decision!.state]));

  it("P3 M8 repro: a pending decision that supersedes an approved one leaves it standing, in the view and in the file", () => {
    const src = HEAD + D("d-renew", " status=approved");
    const r = must(addText("decision", src, "t.md", { section: "s", text: "Renew twice.", date: "2026-12-05", by: "Jo", source: "verbal", supersedes: "d-renew", id: "d-twice" }));
    expect(status(r.source, "d-twice")).toBe("pending");
    expect(states(r.source)).toEqual({ "d-renew": "made", "d-twice": "made" });
    expect(written(r.source)).toEqual({ "d-renew": "made", "d-twice": "made" });
    const page = parseHtml(renderDoc(parseDoc(r.source, "t.md").doc));
    const row = (id: string) => page.querySelectorAll("#trail .tr").find((e) => e.getAttribute("data-decision") === id)!;
    expect(row("d-renew").getAttribute("data-state")).toBe("made");
    expect(row("d-renew").querySelector("s")).toBeNull();
    expect(row("d-twice").querySelector(".tr-was")!.textContent).toBe("Would replace, once approved: d-renew.");
    // Review state is the author's (U2b): the author's page marks it, a reader's page does not.
    expect(row("d-twice").querySelector(".dstate-pending")).toBeNull();
    const authored = parseHtml(renderDoc(parseDoc(r.source, "t.md").doc, { token: "t", base: "b" }));
    expect(authored.querySelectorAll("#trail .tr").find((e) => e.getAttribute("data-decision") === "d-twice")!.querySelector(".dstate-pending")!.textContent).toBe("Not reviewed yet");
    expect(authored.querySelectorAll("#why .why-i").find((e) => e.id === "why:d-twice")!.querySelector(".dstate-pending")!.textContent).toBe("Not reviewed yet");
  });
  it("approving it strikes the older one in the same edit; taking the approval back restores it", () => {
    const src = must(addText("decision", HEAD + D("d-renew", " status=approved"), "t.md", { section: "s", text: "Renew twice.", date: "2026-12-05", by: "Jo", source: "verbal", supersedes: "d-renew", id: "d-twice" })).source;
    const ok = must(setAttr(src, "t.md", { id: "d-twice", key: "status", value: "approved" })).source;
    expect(states(ok)).toEqual({ "d-renew": "superseded", "d-twice": "made" });
    expect(written(ok)).toEqual({ "d-renew": "superseded", "d-twice": "made" });
    const okPage = parseHtml(renderDoc(parseDoc(ok, "t.md").doc));
    const trailRow = (id: string) => okPage.querySelectorAll("#trail .tr").find((e) => e.getAttribute("data-decision") === id)!;
    const row = trailRow("d-twice");
    // Re-pinned (R5-7): the replacing row no longer says "Replaces" on the trail; its record does, and the struck row says so once.
    expect(row.querySelector(".tr-was")).toBeNull();
    expect(okPage.querySelector("#rec-d-twice .dec-rel")!.textContent).toMatch(/^Replaces /);
    expect(trailRow("d-renew").querySelector(".tr-sup s")!.textContent).toBe("d-renew.");
    expect(trailRow("d-renew").querySelector(".tr-sup")!.textContent).toContain("Superseded");
    expect(row.querySelector(".dstate-pending")).toBeNull();
    // The older decision's own approval is not touched by being struck.
    expect(status(ok, "d-renew")).toBe("approved");
    const back = must(setAttr(ok, "t.md", { id: "d-twice", key: "status", value: "pending" })).source;
    expect(written(back)).toEqual({ "d-renew": "made", "d-twice": "made" });
    // Rewriting the approved superseder's text takes its approval back, and with it the strike.
    const edited = must(setText(ok, "t.md", { id: "d-twice", text: "Renew three times." }));
    expect(status(edited.source, "d-twice")).toBe("pending");
    expect(written(edited.source)).toEqual({ "d-renew": "made", "d-twice": "made" });
  });
  it("state=made alone is not enough, and approved alone is not enough", () => {
    const base = HEAD + D("a", " status=approved");
    expect(states(base + "\n" + D("b", " supersedes=a status=pending"))).toEqual({ a: "made", b: "made" });
    expect(states(base + "\n" + D("b", " supersedes=a status=draft"))).toEqual({ a: "made", b: "made" });
    expect(states(base + "\n" + D("b", " supersedes=a state=proposed status=approved"))).toEqual({ a: "made", b: "proposed" });
    expect(states(base + "\n" + D("b", " supersedes=a state=rejected status=approved"))).toEqual({ a: "made", b: "rejected" });
    expect(states(base + "\n" + D("b", " supersedes=a status=approved"))).toEqual({ a: "superseded", b: "made" });
  });
  it("a chain is struck link by link, each when its superseder is approved", () => {
    const chain = HEAD + D("a", " status=approved") + "\n" + D("b", " supersedes=a status=pending") + "\n" + D("c", " supersedes=b status=pending");
    expect(states(chain)).toEqual({ a: "made", b: "made", c: "made" });
    // Approving the newest first strikes only the one it names.
    const cFirst = must(setAttr(chain, "t.md", { id: "c", key: "status", value: "approved" })).source;
    expect(written(cFirst)).toEqual({ a: "made", b: "superseded", c: "made" });
    expect(states(cFirst)).toEqual({ a: "made", b: "superseded", c: "made" });
    // b is superseded but was never approved: it still strikes nothing.
    const both = must(setAttr(cFirst, "t.md", { id: "b", key: "status", value: "approved" })).source;
    expect(written(both)).toEqual({ a: "superseded", b: "superseded", c: "made" });
    expect(states(both)).toEqual({ a: "superseded", b: "superseded", c: "made" });
    // Approving in file order gives the same file.
    const bFirst = must(setAttr(must(setAttr(chain, "t.md", { id: "b", key: "status", value: "approved" })).source, "t.md", { id: "c", key: "status", value: "approved" })).source;
    expect(bFirst).toBe(both);
    // Deleting the newest restores the middle one, which keeps the oldest struck.
    expect(written(must(deleteRecord(both, "t.md", { id: "c" })).source)).toEqual({ a: "superseded", b: "made" });
  });
  it("only an approved decision marks what it changes: no 'Changed' chip and no count from a pending one", () => {
    const front = `---\ntitle: T\nshared: 2026-12-02\nsections:\n  - id: s\n    title: S\n---\n\n`;
    const src = front + D("a", " status=approved") + "\n" + `:::decision{id=b section=s date=2026-12-05 decided_by=Jo source=verbal supersedes=a status=pending}\nb.\n:::\n`;
    const m = decisionModel(parseDoc(src, "t.md").doc);
    expect([...m.changed.keys()]).toEqual([]);
    expect(m.changing).toBe(0);
    const ok = decisionModel(parseDoc(src.replace("supersedes=a status=pending", "supersedes=a status=approved"), "t.md").doc);
    expect([...ok.changed.keys()]).toEqual(["a"]);
    expect(ok.changing).toBe(1);
  });
  it("log says the new decision will supersede once approved", () => {
    const f = tmp(HEAD + D("d-renew", " status=approved"));
    const r = run("log", f, "--text", "Renew twice.", "--by", "Jo", "--date", "2026-12-05", "--supersedes", "d-renew", "--id", "d-twice");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`will supersede d-renew once it is approved: docto set ${f} d-twice status=approved`);
    expect(written(readFileSync(f, "utf8"))).toEqual({ "d-renew": "made", "d-twice": "made" });
  });
});
