import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { OPS, logDecision, runOp, setAttr } from "../src/edit.js";
import { today, decisionModel } from "../src/decisions.js";

// A fixed clock: no test here depends on the day it runs.
const NOW = new Date(2031, 2, 4, 23, 59);
import { SYSTEM } from "../src/instruct.js";
import { approveAll } from "./approve-all.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

const DOC = `---
title: T
sections:
  - id: design
    title: Design
  - id: decisions
    title: Decisions
  - id: risks
    title: Risks
---

:::decision{id=d0 section=design date=2026-12-01 source=meeting}
Hold for ten minutes.
:::
`;
const rec = (src: string, id: string) => parseDoc(src, "a.md").doc.records.find((r) => r.id === id);

describe("logDecision (the quick-log)", () => {
  it("defaults the date to today, the source to verbal, the state to made and the section to decisions", () => {
    const r = logDecision(DOC, "a.md", { text: "Pilot starts Monday.", by: "Tess", now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    const d = rec(r.source, r.id);
    expect(d?.section).toBe("decisions");
    expect(today(NOW)).toBe("2031-03-04");
    expect(today(new Date(2031, 0, 1, 0, 0))).toBe("2031-01-01");
    expect(d?.decision).toEqual({ date: "2031-03-04", by: "Tess", state: "made", source: "verbal" });
    expect(d?.status).toBe("pending");
  });
  it("reads the source kind off the link and lands next to the decision it supersedes", () => {
    const r = logDecision(DOC, "a.md", { text: "Hold for fifteen.", by: "Priya Rao", date: "2026-12-05", url: "https://acme.slack.com/archives/C1/p2", supersedes: "d0" });
    if (!r.ok) throw new Error(r.errors.join());
    const d = rec(r.source, r.id);
    expect(d?.section).toBe("design");
    expect(d?.decision).toEqual({ date: "2026-12-05", by: "Priya Rao", state: "made", source: "slack", url: "https://acme.slack.com/archives/C1/p2", supersedes: "d0" });
    const m = decisionModel(parseDoc(r.source, "a.md").doc);
    // Logged decisions are pending review: d0 stands until the new one is approved.
    expect(m.items.find((t) => t.r.id === "d0")?.state).toBe("made");
    const ok = setAttr(r.source, "a.md", { id: r.id, key: "status", value: "approved" });
    if (!ok.ok) throw new Error(ok.errors.join());
    expect(decisionModel(parseDoc(ok.source, "a.md").doc).items.find((t) => t.r.id === "d0")?.state).toBe("superseded");
  });
  it("falls back to the last decision's section, then the last section", () => {
    const noDec = DOC.replace("  - id: decisions\n    title: Decisions\n", "");
    const a = logDecision(noDec, "a.md", { text: "x", by: "B" });
    expect(a.ok && rec(a.source, a.id)?.section).toBe("design");
    const none = noDec.replace(/:::decision[\s\S]*$/, "");
    const b = logDecision(none, "a.md", { text: "x", by: "B" });
    expect(b.ok && rec(b.source, b.id)?.section).toBe("risks");
    const c = logDecision(DOC, "a.md", { text: "x", by: "B", section: "risks" });
    expect(c.ok && rec(c.source, c.id)?.section).toBe("risks");
  });
  it("refuses a missing name, hostile input and a doc with no sections", () => {
    const bad: [Parameters<typeof logDecision>[2], RegExp][] = [
      [{ text: "x", by: "" }, /needs --by/],
      [{ text: "", by: "B" }, /--text is empty/],
      [{ text: "x", by: "<b>B</b>" }, /--by must be plain text/],
      [{ text: "x\n:::\n:::claim{id=evil section=design}", by: "B" }, /line starting with ::/],
      [{ text: "x", by: "B", date: "12/05/2026" }, /--date/],
      [{ text: "x", by: "B", url: "javascript:alert(1)" }, /--url/],
      [{ text: "x", by: "B", url: "https://wiki.example/page" }, /--url needs --source/],
      [{ text: "x", by: "B", supersedes: "ghost" }, /--supersedes: no record/],
      [{ text: "x", by: "B", section: "nope" }, /section "nope" is not declared/],
    ];
    for (const [o, re] of bad) {
      const r = logDecision(DOC, "a.md", o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
    expect(logDecision("---\ntitle: T\nsections: []\n---\n", "a.md", { text: "x", by: "B" }).ok).toBe(false);
  });
  it("runs as the log-decision op, and add-decision and add-conflict are ops too", () => {
    for (const op of ["add-decision", "add-conflict", "log-decision", "set-doc"]) expect(OPS).toContain(op);
    const r = runOp(DOC, "a.md", "log-decision", { text: "x", by: "B", date: "2026-12-06", source: "meeting" });
    expect(r.ok && rec(r.source, r.id)?.decision?.source).toBe("meeting");
    expect(runOp(DOC, "a.md", "log-decision", { text: "x" }).ok).toBe(false);
  });
});

describe("set on decision attributes", () => {
  it("sets state, date and supersedes, and the parser still guards them", () => {
    const two = `${DOC}\n:::decision{id=d1 section=design}\nNew.\n:::\n`;
    const a = setAttr(two, "a.md", { id: "d1", key: "supersedes", value: "d0" });
    expect(a.ok && rec(a.source, "d1")?.decision?.supersedes).toBe("d0");
    const b = setAttr(two, "a.md", { id: "d0", key: "state", value: "rejected" });
    expect(b.ok && rec(b.source, "d0")?.decision?.state).toBe("rejected");
    expect(setAttr(two, "a.md", { id: "d0", key: "supersedes", value: "d0" }).ok).toBe(false);
    expect(setAttr(two, "a.md", { id: "d0", key: "date", value: "soon" }).ok).toBe(false);
    expect(setAttr(two, "a.md", { id: "d0", key: "decided_by", value: "<i>x</i>" }).ok).toBe(false);
  });
});

describe("instruct prompt", () => {
  it("teaches the trail ops", () => {
    for (const op of ["add-decision", "add-conflict", "log-decision", "set-doc"]) expect(SYSTEM).toContain(`- ${op}:`);
    expect(SYSTEM).toMatch(/supersedes/);
  });
});

describe("cli only: a doc with a superseded decision and a conflict", () => {
  it("new, add, log, add conflict, set-doc, check --strict, build", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-trail-"));
    const f = join(dir, "doc.md");
    const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
    const sd = (...a: string[]) => {
      const r = run(...a);
      if (r.status !== 0) throw new Error(`docto ${a.join(" ")}: ${r.stderr}`);
      return r.stdout;
    };
    sd("new", f, "--title", "Seat holds", "--section", "problem:The problem", "--section", "decisions:Decisions");
    sd("set-doc", f, "status=decided", "shared=2026-12-04");
    sd("add", "claim", f, "--section", "problem", "--id", "c-ten", "--text", "Holds last ten minutes.", "--evidence", "config|HOLD_TTL=600");
    sd("add", "claim", f, "--section", "problem", "--id", "c-bank", "--text", "Bank approval can take fifteen minutes.", "--evidence", "Paywell guide|up to 15 minutes");
    sd("add", "conflict", f, "--between", "c-ten,c-bank", "--text", "The hold is shorter than the approval window.");
    sd("add", "decision", f, "--section", "decisions", "--id", "d-ten", "--text", "Renew the hold by ten minutes.", "--date", "2026-12-03", "--by", "Mara Okafor", "--source", "meeting");
    sd("add", "evidence", f, "--for", "d-ten", "--text", "Option B in the doc.", "--src", "this doc");
    const before = readFileSync(f, "utf8");
    const dry = sd("log", f, "--text", "Renew the hold by fifteen minutes, see [the bank claim](#c-bank).", "--by", "Priya Rao", "--date", "2026-12-05", "--url", "https://acme.slack.com/archives/C04/p1", "--supersedes", "d-ten", "--dry-run");
    expect(dry).toMatch(/\+:::decision\{id=decision-decisions-1 .*supersedes=d-ten/);
    expect(dry).toMatch(/dry run/);
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(sd("log", f, "--text", "Renew the hold by fifteen minutes, see [the bank claim](#c-bank).", "--by", "Priya Rao", "--date", "2026-12-05", "--url", "https://acme.slack.com/archives/C04/p1", "--supersedes", "d-ten")).toMatch(/Logged decision-decisions-1 .*2026-12-05, slack/);
    const pinned = spawnSync("node", [cli, "log", f, "--text", "Pilot starts Monday.", "--by", "Tess", "--dry-run"], { encoding: "utf8", timeout: 15000, env: { ...process.env, DOCTO_NOW: "2031-03-04T12:00:00" } });
    expect(pinned.stdout).toContain("date=2031-03-04");
    for (const tz of ["America/Los_Angeles", "Pacific/Auckland"]) {
      const bare = spawnSync("node", [cli, "log", f, "--text", "Pilot starts Monday.", "--by", "Tess", "--dry-run"], { encoding: "utf8", timeout: 15000, env: { ...process.env, TZ: tz, DOCTO_NOW: "2031-03-04" } });
      expect(bare.stdout).toContain("date=2031-03-04");
    }
    const bad = spawnSync("node", [cli, "log", f, "--text", "x", "--by", "Tess", "--dry-run"], { encoding: "utf8", timeout: 15000, env: { ...process.env, DOCTO_NOW: "soon" } });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/is not a day or a time/);
    expect(sd("log", f, "--text", "Pilot starts Monday.", "--by", "Tess", "--date", "2026-12-06")).toContain("decision-decisions-2");
    expect(run("log", f, "--text", "x").stderr).toMatch(/needs --by/);
    expect(run("log", f, "--by", "B").stderr).toMatch(/needs --text/);
    expect(run("log", f, "--text", "x", "--by", "<script>").status).toBe(1);
    approveAll(run, f);
    const out = sd("check", f, "--strict");
    expect(out).toMatch(/OK: 9 records in 2 sections/);
    expect(out).toMatch(/Conflicts: 1 open/);
    const { doc, errors } = parseDoc(readFileSync(f, "utf8"), f);
    expect(errors).toEqual([]);
    const m = decisionModel(doc);
    expect(m.items.find((t) => t.r.id === "d-ten")?.state).toBe("superseded");
    expect(m.since.map((t) => t.r.decision?.by)).toEqual(["Priya Rao", "Tess"]);
    expect(m.changed.get("c-bank")?.date).toBe("2026-12-05");
    sd("build", f, "-o", join(dir, "out.html"));
    const html = readFileSync(join(dir, "out.html"), "utf8");
    expect(html).toContain("Seat holds");
    expect(html).toMatch(/class="conflict"/);
    const help = sd("--help");
    for (const c of ["docto log", "docto add conflict", "docto set-doc", "docto add decision"]) expect(help).toContain(c);
  });
});
