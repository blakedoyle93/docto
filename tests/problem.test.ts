// The `problem` record: the customer's own words, where they came from, and the follow-up questions still open.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { OPS, addProblem, runOp } from "../src/edit.js";
import { renderLens } from "../src/render.js";
import { SYSTEM } from "../src/instruct.js";
import { authorScript } from "../src/author-client.js";
import { PROBLEM_QUOTE_MAX } from "../src/intake.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: problem\n    title: The problem\n  - id: other\n    title: Other\n---\n\n";
const doc = (body: string) => parseDoc(HEAD + body, "d.md");
const block = (attrs: string, body: string) => `:::problem{id=p1 section=problem ${attrs}}\n${body}\n:::\n`;
const errs = (attrs: string, body = "It hurts.") => doc(block(attrs, body)).errors.map((e) => `${e.line}: ${e.message}`);

describe("problem: parse", () => {
  it("reads the quote, the source, who said it, the date, and the open questions", () => {
    const { doc: d, errors } = doc(block('source=slack url="https://acme.slack.com/archives/C1/p2" from="Odile Marsh" date=2026-11-28',
      "Forty people paid and found their seats sold.\n\nWe refunded all of them.\n\n- [ ] who is affected\n- [x] how many last month\n- [ ] what happens today"));
    expect(errors).toEqual([]);
    const p = d.records[0]!.problem!;
    expect(p).toEqual({
      source: "slack", url: "https://acme.slack.com/archives/C1/p2", from: "Odile Marsh", date: "2026-11-28",
      quote: "Forty people paid and found their seats sold.\n\nWe refunded all of them.",
      questions: [{ text: "who is affected", done: false }, { text: "how many last month", done: true }, { text: "what happens today", done: false }],
    });
    expect(d.records[0]!.extra).toEqual({});
  });

  it("needs only a source and some words", () => {
    const { doc: d, errors } = doc(block("source=call", "They cannot check in."));
    expect(errors).toEqual([]);
    expect(d.records[0]!.problem).toEqual({ source: "call", quote: "They cannot check in.", questions: [] });
  });

  it("reports each bad attribute on the record's opening line", () => {
    expect(errs("")).toEqual(['10: p1: problem needs source=slack|email|meeting|ticket|call|other']);
    expect(errs("source=fax")).toEqual(['10: p1: invalid source "fax" (use slack, email, meeting, ticket, call, other)']);
    expect(errs("source=slack url=http://acme.slack.com/x")).toEqual(["10: p1: url must be an https link"]);
    expect(errs('source=slack url="javascript:alert(1)"')).toEqual(["10: p1: url must be an https link"]);
    expect(errs('source=slack url="https://u:p@acme.slack.com/"')).toEqual(["10: p1: url must not carry a user name or password"]);
    expect(errs('source=slack from="<b>Odile</b>"')).toEqual(["10: p1: from must be plain text (no markup, quotes, brackets or control characters)"]);
    expect(errs("source=slack date=2026-02-30")).toEqual(['10: p1: date "2026-02-30" is not a real date written YYYY-MM-DD']);
  });

  it("limits the quote and the questions, with the line of the offending question", () => {
    expect(errs("source=slack", "- [ ] only a question")).toEqual(["10: p1: problem needs the customer's words as text"]);
    expect(errs("source=slack", "x".repeat(PROBLEM_QUOTE_MAX + 1))).toEqual([`10: p1: the quote is ${PROBLEM_QUOTE_MAX + 1} characters, the limit is ${PROBLEM_QUOTE_MAX}`]);
    expect(errs("source=slack", "x".repeat(PROBLEM_QUOTE_MAX))).toEqual([]);
    expect(errs("source=slack", `Words.\n\n- [ ] ok\n- [ ] ${"q".repeat(201)}`)).toEqual(["14: p1: a follow-up question is over 200 characters"]);
    expect(errs("source=slack", `Words.\n\n${Array.from({ length: 13 }, (_, i) => `- [ ] q${i}`).join("\n")}`)).toEqual(["10: p1: 13 follow-up questions, the limit is 12"]);
  });
});

describe("problem: lint", () => {
  it("warns on a second problem in the doc, at its line", () => {
    const two = doc(block("source=slack", "One.") + "\n" + block("source=email", "Two.").replace("id=p1", "id=p2"));
    expect(two.errors).toEqual([]);
    expect(lintDoc(two.doc).map((w) => [w.line, w.rule])).toEqual([[14, "problem-more-than-one"]]);
    expect(lintDoc(doc(block("source=slack", "One.")).doc)).toEqual([]);
  });
});

describe("problem: add", () => {
  const base = HEAD + ":::claim{id=c1 section=problem refs=\"github:a/b#1\"}\nA claim.\n:::\n\n:::claim{id=c2 section=other refs=\"github:a/b#2\"}\nB.\n:::\n";
  const add = (o: Partial<Parameters<typeof addProblem>[2]> = {}) => addProblem(base, "d.md", { section: "problem", text: "It hurts.", source: "slack", ...o });

  it("lands first in its section, pending, at summary depth, and reads back exactly", () => {
    const r = add({ url: "https://acme.slack.com/archives/C1/p2", from: "Odile Marsh", date: "2026-11-28", questions: "who is affected\nhow many" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    const { doc: d, errors } = parseDoc(r.source, "d.md");
    expect(errors).toEqual([]);
    expect(d.records.map((x) => x.id)).toEqual(["problem-problem-1", "c1", "c2"]);
    const rec = d.records[0]!;
    expect([rec.type, rec.status, rec.depth, rec.section]).toEqual(["problem", "pending", "summary", "problem"]);
    expect(rec.problem).toEqual({ source: "slack", url: "https://acme.slack.com/archives/C1/p2", from: "Odile Marsh", date: "2026-11-28", quote: "It hurts.", questions: [{ text: "who is affected", done: false }, { text: "how many", done: false }] });
  });

  it("is an op, with the same result through runOp", () => {
    expect(OPS).toContain("add-problem");
    const r = runOp(base, "d.md", "add-problem", { section: "other", text: "Words.", source: "email", questions: "why now" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    expect(parseDoc(r.source, "d.md").doc.records.map((x) => x.id)).toEqual(["c1", "problem-other-1", "c2"]);
    expect(runOp(base, "d.md", "add-problem", { section: "other", text: "Words." })).toEqual({ ok: false, errors: ["add-problem needs source"] });
  });

  it("refuses hostile input and writes nothing", () => {
    const bad: [Partial<Parameters<typeof addProblem>[2]>, RegExp][] = [
      [{ text: "ok\n:::\n:::claim{id=x section=problem}\nInjected\n:::" }, /line starting with ::/],
      [{ text: "```\nunclosed" }, /unclosed code fence/],
      [{ text: "   " }, /empty/],
      [{ text: "x".repeat(PROBLEM_QUOTE_MAX + 1) }, /limit is 1200/],
      [{ source: "fax" }, /source must be one of/],
      [{ url: "http://x.example/" }, /https/],
      [{ url: "javascript:alert(1)" }, /https/],
      [{ from: 'Odile" id="evil' }, /plain text/],
      [{ from: "Odile}\n:::claim{id=x" }, /plain text/],
      [{ date: "yesterday" }, /real date/],
      [{ questions: Array.from({ length: 13 }, (_, i) => `q${i}`).join("\n") }, /limit is 12/],
      [{ section: "nope" }, /not declared/],
      [{ id: "bad id" }, /bad id/],
    ];
    for (const [o, re] of bad) {
      const r = add(o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
  });

  it("a question that looks like markup or a second record stays one question", () => {
    const r = add({ questions: "<img src=x onerror=alert(1)>\n- [x] already ticked" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    const d = parseDoc(r.source, "d.md");
    expect(d.errors).toEqual([]);
    expect(d.doc.records.length).toBe(3);
    expect(d.doc.records[0]!.problem!.questions).toEqual([{ text: "<img src=x onerror=alert(1)>", done: false }, { text: "- [x] already ticked", done: false }]);
  });

  it("the CLI adds one with repeated --ask, and --dry-run writes nothing", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-problem-")), "d.md");
    writeFileSync(f, base);
    const args = ["add", "problem", f, "--section", "problem", "--text", "Forty people paid.\\nSeats were gone.", "--source", "slack", "--url", "https://acme.slack.com/archives/C1/p2", "--from", "Odile Marsh", "--date", "2026-11-28", "--ask", "who is affected", "--ask", "how many"];
    const dry = spawnSync("node", [cli, ...args, "--dry-run"], { encoding: "utf8", timeout: 15000 });
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("+:::problem{id=problem-problem-1 ");
    expect(readFileSync(f, "utf8")).toBe(base);
    const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });
    expect(r.status, r.stderr).toBe(0);
    const p = parseDoc(readFileSync(f, "utf8"), f).doc.records[0]!.problem!;
    expect(p.quote).toBe("Forty people paid.\nSeats were gone.");
    expect(p.questions.map((q) => q.text)).toEqual(["who is affected", "how many"]);
    expect(spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    const miss = spawnSync("node", [cli, "add", "problem", f, "--section", "problem", "--text", "x"], { encoding: "utf8", timeout: 15000 });
    expect(miss.status).toBe(1);
    expect(miss.stderr).toContain("--source");
  });
});

describe("problem: view", () => {
  const html = (attrs: string, body: string, lens: "po" | "eng" | "vis" = "po") => renderLens(doc(block(attrs, body)).doc, lens);

  it("is a quote card with a source chip, the name, the date and an open checklist, in every lens", () => {
    for (const lens of ["po", "eng", "vis"] as const) {
      const h = html('source=slack url="https://acme.slack.com/archives/C1/p2" from="Odile Marsh" date=2026-11-28', "Forty people paid.\n\nSeats were gone.\n\n- [ ] who is affected\n- [x] how many", lens);
      expect(h).toContain('<details class="rec record type-problem" id="rec-p1"');
      expect(h).toMatch(/<details class="rec record type-problem"[^>]* open>/);
      expect(h).toContain("<blockquote><p>Forty people paid.</p><p>Seats were gone.</p></blockquote>");
      expect(h).toContain('<a class="src-chip pq-src" href="https://acme.slack.com/archives/C1/p2" target="_blank" rel="noopener noreferrer"><span class="src-k">Slack</span>');
      expect(h).toContain("<b>Odile Marsh</b>");
      expect(h).toContain('<time datetime="2026-11-28">28 Nov 2026</time>');
      expect(h).toContain("Follow-up questions");
      expect(h).toContain("1 open");
      expect(h).toContain('<li class="pq-q"><span class="pq-box" aria-hidden="true"></span><span class="vh">Open: </span>who is affected</li>');
      expect(h).toContain('<li class="pq-q pq-done"><span class="pq-box" aria-hidden="true"></span><span class="vh">Answered: </span>how many</li>');
    }
  });

  it("with no link the chip is not a link, and with no questions there is no checklist", () => {
    const h = html("source=meeting", "Words.");
    expect(h).toContain('<span class="src-chip pq-src"><span class="src-k">Meeting</span></span>');
    expect(h).not.toContain("Follow-up questions");
  });

  it("shows the customer's words as text: no HTML, no markdown links, no images", () => {
    const h = html("source=other", 'Hi <script>alert(1)</script> <img src=x onerror=alert(2)> [click](javascript:alert(3)) ![i](https://evil.example/x.png)\n\n- [ ] <b onmouseover=alert(4)>q</b>');
    expect(h).not.toMatch(/<script|<img|<b onmouseover|href="javascript/i);
    expect(h).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(h).toContain("[click](javascript:alert(3))");
    expect(h).toContain("&lt;b onmouseover=alert(4)&gt;q&lt;/b&gt;");
  });
});

describe("problem: instruct, help, skill and author menu", () => {
  it("is in the instruct prompt, --help, the skill and the author's add menu", () => {
    expect(SYSTEM).toContain("- add-problem:");
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout;
    expect(help).toContain("docto add problem <file.md>");
    expect(readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8")).toContain("`add problem <file>");
    const js = authorScript();
    expect(js).toContain('"problem"');
    expect(js).toContain('op:"add-problem"');
  });
});
