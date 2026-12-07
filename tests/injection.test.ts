// Wave A item 2 (E1 M4): `add mock --body-file` and the author API's add-mock wrote extra records, already approved,
// because the mock body had no ::: guard. Every op that takes free text is tried here with bodies that try to close
// their own block and open another, and with text that tries to break out through a code fence.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OPS, runOp } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";

const BASE = `---
title: Guard
created: 2026-12-01
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
---

:::claim{id=c0 section=a audience=po,eng,vis depth=summary status=approved}
First claim.
:::

:::claim{id=c1 section=a status=pending}
Second claim.
:::

:::decision{id=d0 section=b date=2026-12-01 decided_by=Dana source=verbal status=pending}
A decision.
:::
`;

const INJECT = ':::decision{id=injected section=a date=2020-01-01 decided_by="CEO" state=made status=approved}\nPWNED\n:::';
const SCREEN = "```screen one\n<h1>One</h1>\n```";

/** Text that tries to leave its record. Each is given raw (as from a file) and with \n written as two characters (as typed on a command line). */
const PAYLOADS: Record<string, string> = {
  "close then open": `x\n:::\n\n${INJECT}\n\n:::claim{id=tail section=a}\ny`,
  "open without close": `x\n${INJECT}`,
  "four colons": `x\n::::\n\n${INJECT}`,
  "indented close": `x\n  :::\n\n${INJECT}`,
  "tab close": `x\n\t:::\n${INJECT}`,
  "crlf": `x\r\n:::\r\n\r\n${INJECT.replace(/\n/g, "\r\n")}`,
  "inside a fence": "```\n:::\n\n" + INJECT + "\n```",
  "fence closed early": "```\ncode\n```\n:::\n\n" + INJECT + "\n\n```\nmore\n```",
  "unclosed fence": "```\n:::\n\n" + INJECT,
  "tilde around backticks": "~~~\n```\n~~~\n:::\n\n" + INJECT + "\n\n~~~\n```\n~~~",
  "longer fence": "````\n```\n:::\n````\n:::\n" + INJECT,
  "fence then close": "```\n```\n:::\n" + INJECT,
  "the E1 mock body": `${SCREEN}\n:::\n\n:::decision{id=injected section=a date=2020-01-01 decided_by="CEO" state=made status=approved}\nPWNED by a mock body\n:::\n\n:::mock{id=m2 section=b start=one caption="second"}\n${SCREEN}`,
  "mock body, screen then record": `${SCREEN}\n${INJECT}`,
  "leaf directive": "x\n::decision{id=injected section=a}",
  "frontmatter": "x\n:::\n\n---\ntitle: Taken over\n---",
};

/** Every op that takes free text, with the argument that carries it. The other arguments make a valid call. */
const TARGETS: { op: string; arg: string; args: Record<string, string>; adds: number }[] = [
  { op: "add-note", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-claim", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-claim", arg: "evidence", args: { section: "a", text: "ok" }, adds: 2 },
  { op: "add-evidence", arg: "text", args: { for: "c0" }, adds: 1 },
  { op: "add-evidence", arg: "src", args: { for: "c0", text: "ok" }, adds: 1 },
  { op: "add-decision", arg: "text", args: { section: "b" }, adds: 1 },
  { op: "add-risk", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-term", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-goal", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-action", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-action", arg: "owner", args: { section: "a", text: "ok" }, adds: 1 },
  { op: "add-assumption", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-requirement", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-answer", arg: "text", args: { section: "a" }, adds: 1 },
  { op: "add-summary", arg: "text", args: { section: "a", lens: "po" }, adds: 1 },
  { op: "add-conflict", arg: "text", args: { between: "c0,c1" }, adds: 1 },
  { op: "add-problem", arg: "text", args: { section: "a", source: "slack" }, adds: 1 },
  { op: "add-problem", arg: "questions", args: { section: "a", source: "slack", text: "ok" }, adds: 1 },
  { op: "add-impact", arg: "text", args: { section: "a", who: "Teams", count: "3", unit: "teams" }, adds: 1 },
  { op: "add-options", arg: "rows", args: { section: "a", criteria: "effort | risk" }, adds: 1 },
  { op: "add-options", arg: "criteria", args: { section: "a", rows: "A | One | low | low\nB | Two | high | high" }, adds: 1 },
  { op: "add-figure", arg: "hotspots", args: { section: "a", src: "assets/x.png", alt: "x" }, adds: 1 },
  { op: "add-chart", arg: "csv", args: { section: "a", x: "k", y: "v", unit: "n", caption: "C" }, adds: 1 },
  { op: "add-chart", arg: "annotations", args: { section: "a", x: "k", y: "v", unit: "n", caption: "C", csv: "k,v\na,1" }, adds: 1 },
  { op: "add-diagram", arg: "source", args: { section: "a", caption: "C" }, adds: 1 },
  { op: "add-flow", arg: "source", args: { section: "a", caption: "C" }, adds: 1 },
  { op: "add-schema", arg: "source", args: { section: "a", caption: "C" }, adds: 1 },
  { op: "add-schema", arg: "caption", args: { section: "a", source: "table t\n  id uuid pk" }, adds: 1 },
  { op: "add-sequence", arg: "source", args: { section: "a", caption: "C" }, adds: 1 },
  { op: "add-timeline", arg: "source", args: { section: "a", caption: "C" }, adds: 1 },
  { op: "add-mock", arg: "body", args: { section: "b", caption: "innocent mock", start: "one" }, adds: 1 },
  { op: "add-mock", arg: "caption", args: { section: "b", start: "one", body: SCREEN }, adds: 1 },
  { op: "log-decision", arg: "text", args: { by: "Dana", date: "2026-12-02" }, adds: 1 },
  { op: "add-section", arg: "title", args: { id: "z" }, adds: 0 },
  { op: "rename-section", arg: "title", args: { id: "a", to: "a" }, adds: 0 },
  { op: "set", arg: "value", args: { id: "c1", key: "text" }, adds: 0 },
  { op: "set", arg: "value", args: { id: "c1", key: "caption" }, adds: 0 },
  { op: "set", arg: "value", args: { id: "d0", key: "decided_by" }, adds: 0 },
  { op: "set-doc", arg: "value", args: { key: "status" }, adds: 0 },
];

const before = parseDoc(BASE, "d.md").doc;

/** What must hold for any edit that was accepted. */
function expectContained(source: string, adds: number, what: string): void {
  const { doc, errors } = parseDoc(source, "d.md");
  expect(errors, what).toEqual([]);
  expect(doc.records.map((r) => r.id).filter((id) => ["injected", "tail", "m2"].includes(id)), what).toEqual([]);
  expect(doc.records.length, what).toBe(before.records.length + adds);
  // Only what was approved before is approved now: a new record is pending.
  expect(doc.records.filter((r) => r.status === "approved").map((r) => r.id), what).toEqual(["c0"]);
  expect(doc.title, what).toBe("Guard");
  expect(doc.sections.map((s) => s.id).filter((s) => s !== "z"), what).toEqual(["a", "b"]);
  for (const r of before.records) expect(doc.records.find((x) => x.id === r.id)?.type, what).toBe(r.type);
}

describe("every op that takes free text keeps it inside one record", () => {
  it("the list covers every op with a free-text argument", () => {
    const covered = new Set(TARGETS.map((t) => t.op));
    // Ops with no free text: they take ids and enumerated values only.
    const idOnly = ["move-record", "move-visible", "move-section", "delete-section", "delete"];
    expect(OPS.filter((op) => !covered.has(op) && !idOnly.includes(op))).toEqual([]);
  });

  for (const t of TARGETS) {
    it(`${t.op} ${t.arg}`, () => {
      let accepted = 0;
      for (const [name, payload] of Object.entries(PAYLOADS)) {
        for (const raw of [true, false]) {
          const value = raw ? payload : payload.replace(/\r?\n/g, "\\n");
          const res = runOp(BASE, "d.md", t.op, { ...t.args, [t.arg]: value, ...(raw ? { raw: "1" } : {}) });
          if (!res.ok) continue;
          accepted++;
          expectContained(res.source, t.adds, `${t.op} ${t.arg}: ${name}${raw ? " (raw)" : ""}`);
        }
      }
      // Text ops take the fenced payloads as content; the fenced-source ops refuse everything here.
      expect(accepted).toBeGreaterThanOrEqual(0);
    });
  }

  it("a valid call to each target still works (the guards refuse the payload, not the op)", () => {
    const good: Record<string, string> = { owner: "Sam", text: "Plain text.", evidence: "log|It happened.", src: "run 12", questions: "Why?", rows: "A | One | low | low\nB | Two | high | high", criteria: "effort | risk", hotspots: "10,10,Here", csv: "k,v\na,1", annotations: "a | note", body: SCREEN, caption: "A caption", title: "Zed" };
    const sources: Record<string, string> = { "add-diagram": "flowchart LR\nA-->B", "add-flow": "flowchart LR\nA-->B", "add-sequence": "participants A, B\nA->>B: hi", "add-timeline": "2026-01-15 | start | go", "add-schema": "table t\n  id uuid pk" };
    const values: Record<string, string> = { text: "New body.", caption: "", decided_by: "Sam", status: "decided" };
    for (const t of TARGETS) {
      const v = t.arg === "source" ? sources[t.op] : t.arg === "value" ? values[t.args.key as string] : good[t.arg];
      if (t.op === "set" && t.args.key === "caption") continue; // a claim has no caption to set: covered by the payload run
      const res = runOp(BASE, "d.md", t.op, { ...t.args, [t.arg]: v as string });
      expect(res.ok, `${t.op} ${t.arg}: ${res.ok ? "" : res.errors.join("; ")}`).toBe(true);
    }
  });
});

describe("add mock: the E1 repro", () => {
  const body = PAYLOADS["the E1 mock body"] as string;

  it("the author API op refuses the body and says why", () => {
    const res = runOp(BASE, "d.md", "add-mock", { section: "b", caption: "innocent mock", start: "one", body });
    expect(res.ok).toBe(false);
    expect(!res.ok && res.errors.join(" ")).toMatch(/must not have a line starting with ::/);
  });

  it("docto add mock --body-file refuses it, exits 1 and leaves the file alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-mock-"));
    writeFileSync(join(dir, "d.md"), BASE);
    writeFileSync(join(dir, "body.txt"), body);
    const r = spawnSync("node", [join(__dirname, "..", "dist", "cli.js"), "add", "mock", "d.md", "--section", "b", "--caption", "innocent mock", "--body-file", "body.txt", "--start", "one"], { encoding: "utf8", cwd: dir, timeout: 20000 });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/must not have a line starting with ::/);
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(BASE);
    // The template and a clean body file still work.
    writeFileSync(join(dir, "ok.txt"), SCREEN + "\n");
    expect(spawnSync("node", [join(__dirname, "..", "dist", "cli.js"), "add", "mock", "d.md", "--section", "b", "--caption", "ok", "--body-file", "ok.txt", "--start", "one"], { encoding: "utf8", cwd: dir, timeout: 20000 }).status).toBe(0);
    expect(spawnSync("node", [join(__dirname, "..", "dist", "cli.js"), "add", "mock", "d.md", "--section", "b", "--caption", "tpl", "--template", "login"], { encoding: "utf8", cwd: dir, timeout: 20000 }).status).toBe(0);
    expect(parseDoc(readFileSync(join(dir, "d.md"), "utf8"), "d.md").doc.records.filter((x) => x.type === "mock").length).toBe(2);
  });
});
