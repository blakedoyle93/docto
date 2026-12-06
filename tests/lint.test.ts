import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { lintDoc, readInbox } from "../src/lint.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

const lint = (src: string) => lintDoc(parseDoc(src, "a.md").doc).map((w) => `${w.rule}`);

describe("lintDoc", () => {
  it("flags a claim with no evidence and no refs", () => {
    expect(lint(`:::claim{id=c1 section=s}\nx\n:::\n`)).toEqual(["claim-no-evidence"]);
  });
  it("accepts a claim backed by evidence or by refs", () => {
    expect(lint(`:::claim{id=c1 section=s}\nx\n:::\n\n:::evidence{id=e1 section=s for=c1}\ny\n:::\n`)).toEqual([]);
    expect(lint(`:::claim{id=c1 section=s refs="github:a/b#1"}\nx\n:::\n`)).toEqual([]);
  });
  it("flags a chart with no source unless approved", () => {
    const chart = (attrs: string) => `:::chart{id=ch1 section=s x=k y=v unit=u caption=c${attrs}}\n\`\`\`csv\nk,v\nA,1\n\`\`\`\n:::\n`;
    expect(lint(chart(" status=pending"))).toEqual(["chart-no-source"]);
    expect(lint(chart(""))).toEqual([]);  // status defaults to approved
    expect(lint(chart(" status=pending source=c1"))).toEqual([]);
    expect(lint(chart(" status=approved"))).toEqual([]);
  });
  it("flags a flow over 12 nodes shown at summary depth; a link into another section is fine", () => {
    const chain = (n: number) => "flowchart LR\n" + Array.from({ length: n - 1 }, (_, i) => `N${i} --> N${i + 1}`).join("\n");
    const flow = (id: string, section: string, depth: string, body: string) => `:::flow{id=${id} section=${section} depth=${depth} caption=c status=approved}\n\`\`\`flow\n${body}\n\`\`\`\n:::\n\n`;
    const claim = (id: string, section: string) => `:::claim{id=${id} section=${section} refs="github:a/b#1"}\nx\n:::\n\n`;
    expect(lint(flow("f1", "s", "summary", chain(13)))).toEqual(["flow-too-big"]);
    expect(lint(flow("f1", "s", "summary", chain(12)))).toEqual([]);
    expect(lint(flow("f1", "s", "detail", chain(13)))).toEqual([]);
    expect(lint(flow("f1", "s", "summary", chain(13)) + flow("f2", "s", "summary", chain(4)))).toEqual(["flow-too-big"]);
    const w = lintDoc(parseDoc(flow("f1", "s", "summary", chain(13)), "a.md").doc)[0]!;
    expect(w.message).toMatch(/13 nodes.*depth=detail/);
    const link = (target: string) => flow("f1", "s", "detail", "flowchart LR\nA --> B\nlink B " + target) + claim("c1", "s") + claim("c2", "t");
    expect(lint(link("c1"))).toEqual([]);
    expect(lint(link("c2"))).toEqual([]);
  });
  it("warns on a sequence participant that never sends or receives, not on one that only receives", () => {
    const seq = (body: string) => `:::sequence{id=q1 section=s caption=c}\n\`\`\`sequence\n${body}\n\`\`\`\n:::\n`;
    expect(lint(seq("participants A, B, C\nA->>B: x\nB-->>A: y"))).toEqual(["sequence-idle-participant"]);
    expect(lint(seq("participants A, B, C\nA->>B: x\nB-->>C: y"))).toEqual([]);
    expect(lint(seq("participants A, B, C\nA->>B: x\nNote over C: lonely"))).toEqual(["sequence-idle-participant"]);
    const w = lintDoc(parseDoc(seq("participants A, B, Zed\nA->>B: x"), "a.md").doc)[0]!;
    expect(w.message).toMatch(/participant Zed never sends or receives/);
  });
  it("warns on a timeline with duplicate dates, not on the same year and a different month", () => {
    const tl = (body: string) => `:::timeline{id=t1 section=s caption=c}\n\`\`\`timeline\n${body}\n\`\`\`\n:::\n`;
    expect(lint(tl("2026-03-01 | A\n2026-03-01 | B"))).toEqual(["timeline-duplicate-date"]);
    expect(lint(tl("2026 | A\n2026-03 | B\n2026-03-01 | C"))).toEqual([]);
    expect(lint(tl("2026 | A\n2026 | B\n2026 | C"))).toEqual(["timeline-duplicate-date", "timeline-duplicate-date"]);
  });
  it("flags bare refs and urls but not links or code", () => {
    expect(lint(`:::risk{id=d1 section=s}\nSee acme/app#12 and https://www.notion.so/x\n:::\n`)).toEqual(["ref-not-link", ]);
    expect(lint(`:::risk{id=d1 section=s}\nSee [PR](https://github.com/a/b/pull/1), \`a/b#2\`, <https://slack.com/x>\n:::\n`)).toEqual([]);
  });
});

describe("readInbox and docto check", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-lint-"));
    writeFileSync(join(dir, "doc.md"), `:::claim{id=c1 section=s refs="github:a/b#1"}\nx\n:::\n`);
    mkdirSync(join(dir, "reviews", "jobs"), { recursive: true });
    writeFileSync(join(dir, "reviews", "jobs", "job-1.json"), JSON.stringify({ id: "job-1", status: "queued", question: { text: "why?", recordId: "c1" } }));
    writeFileSync(join(dir, "reviews", "job-2.json"), JSON.stringify({ id: "job-2", status: "queued" }));
    writeFileSync(join(dir, "reviews", "ask-20261206T000001-reva.json"), JSON.stringify({ id: "ask-20261206T000001-reva", kind: "comment", status: "open", text: "hmm", anchor: { recordId: "c1" } }));
    writeFileSync(join(dir, "reviews", "ask-20261206T000002-revb.json"), JSON.stringify({ id: "ask-20261206T000002-revb", kind: "comment", status: "resolved", text: "done", anchor: { recordId: "c1" } }));
    writeFileSync(join(dir, "reviews", "ask-20261206T000003-revc.json"), JSON.stringify({ id: "ask-20261206T000003-revc", kind: "comment", status: "open", text: "answered", replies: [{ text: "r" }], anchor: { recordId: "c1" } }));
    return dir;
  };
  it("lists queued jobs and unanswered open comments only", () => {
    const dir = setup();
    expect(readInbox(join(dir, "doc.md")).map((i) => i.id)).toEqual(["job-1", "ask-20261206T000001-reva"]);
  });
  it("check prints the inbox and exits 0; --strict fails only on warnings", () => {
    const dir = setup();
    const ok = spawnSync("node", [cli, "check", join(dir, "doc.md"), "--strict"], { timeout: 15000 });
    expect(ok.status).toBe(0);
    expect(ok.stdout.toString()).toContain("Inbox: 2 open");
    writeFileSync(join(dir, "w.md"), `:::claim{id=c1 section=s}\nx\n:::\n`);
    const lax = spawnSync("node", [cli, "check", join(dir, "w.md")], { timeout: 15000 });
    expect(lax.status).toBe(0);
    expect(lax.stdout.toString()).toContain("warning: c1");
    expect(spawnSync("node", [cli, "check", join(dir, "w.md"), "--strict"], { timeout: 15000 }).status).toBe(1);
  });
});
