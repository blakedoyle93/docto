// Wave A item 4 (E1 M1, M2): a file that starts with a byte-order mark did not parse, and a ::: line inside a fenced
// code block closed the record (and the CLI refused the same text). CRLF files must keep CRLF through every edit.
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { markdownToHtml, renderDoc } from "../src/render.js";
import { addText, runOp, setAttr } from "../src/edit.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const HEAD = `---\ntitle: Text\ncreated: 2026-12-01\nsections:\n  - id: a\n    title: Alpha\n  - id: b\n    title: Beta\n---\n\n`;
const DOC = `${HEAD}:::claim{id=c0 section=a depth=summary}\nFirst claim.\n:::\n\n:::claim{id=c1 section=a}\nSecond claim.\n:::\n\n:::decision{id=d0 section=b date=2026-12-01 decided_by=Dana source=verbal}\nA decision.\n:::\n`;
const BOM = "﻿";
const crlf = (s: string) => s.replace(/\r?\n/g, "\r\n");
/** Line feeds with no carriage return before them. */
const bareLf = (s: string) => (s.match(/(^|[^\r])\n/g) ?? []).length;

let dir: string;
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir });
const read = () => readFileSync(join(dir, "d.md"), "utf8");
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-text-")); });

// Review nits: two byte order marks, or one and then a blank line, gave "content outside a record block (found thematicBreak)".
describe("a byte-order mark that is not alone at the very start", () => {
  it("two marks, and a mark then a blank line, each give one clear error on line 1", () => {
    for (const [src, message] of [
      [BOM + BOM + DOC, /^the file starts with more than one byte order mark/],
      [BOM + BOM + BOM + DOC, /^the file starts with more than one byte order mark/],
      [`${BOM}\n${DOC}`, /^the file starts with a byte order mark and then a blank line: the frontmatter's --- must be the first line/],
      [`${BOM}\r\n \r\n${DOC}`, /^the file starts with a byte order mark and then a blank line/],
      [`\n\n${DOC}`, /^the frontmatter's --- must be the first line of the file: remove the 2 blank lines above it/],
      [` \n${DOC}`, /^the frontmatter's --- must be the first line of the file: remove the blank line above it/],
    ] as const) {
      const { doc, errors } = parseDoc(src, "d.md");
      expect(errors.map((e) => e.message), JSON.stringify(src.slice(0, 8))).toEqual([expect.stringMatching(message)]);
      expect(errors[0]!.line).toBe(1);
      expect(doc.records).toEqual([]);
    }
  });

  it("a mark later in the file is content, and a doc with no frontmatter may start with blank lines", () => {
    expect(parseDoc(DOC.replace("\n:::", `\n${BOM}text\n:::`), "d.md").errors.map((e) => e.message).join(" ")).not.toMatch(/byte order mark/);
    expect(parseDoc("\n\n:::claim{id=c1 section=a}\nx\n:::\n", "d.md").errors.map((e) => e.message).join(" ")).not.toMatch(/frontmatter's ---/);
  });
});

describe("a leading byte-order mark", () => {
  it("parses to the same doc as the file without it, with the same line numbers", () => {
    const plain = parseDoc(DOC, "d.md");
    const bom = parseDoc(BOM + DOC, "d.md");
    expect(bom.errors).toEqual([]);
    expect(bom.doc).toEqual(plain.doc);
    const broken = DOC.replace("section=a}\nSecond", "section=zz}\nSecond");
    expect(parseDoc(BOM + broken, "d.md").errors).toEqual(parseDoc(broken, "d.md").errors);
  });

  it("check, build and every kind of edit work on it, and the mark stays at the start of the file", () => {
    writeFileSync(join(dir, "d.md"), BOM + DOC);
    expect(run("check", "d.md").stdout).toMatch(/^OK: 3 records in 2 sections/);
    for (const args of [
      ["add", "claim", "d.md", "--section", "a", "--text", "Added.", "--id", "claim-a-1"],
      ["add", "section", "d.md", "--id", "c", "--title", "Gamma"],
      ["set", "d.md", "c1", "depth=summary"],
      ["set", "d.md", "c1", "text=Rewritten."],
      ["set-doc", "d.md", "status=decided"],
      ["move", "section", "d.md", "c", "--first"],
      ["move", "d.md", "c1", "--before", "c0"],
      ["log", "d.md", "--text", "Logged.", "--by", "Dana"],
      ["delete", "d.md", "claim-a-1"],
      ["build", "d.md", "-o", "o.html"],
    ]) {
      const r = run(...args);
      expect(r.status, `${args.join(" ")}: ${r.stderr}`).toBe(0);
      expect(read().startsWith(`${BOM}---\n`), args.join(" ")).toBe(true);
      expect(read().indexOf(BOM, 1), args.join(" ")).toBe(-1);
    }
    const { doc, errors } = parseDoc(read(), "d.md");
    expect(errors).toEqual([]);
    expect(doc.status).toBe("decided");
    expect(doc.sections.map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(doc.records.find((r) => r.id === "c1")?.body).toBe("Rewritten.");
  });

  it("a mark with CRLF line endings, as Notepad writes", () => {
    writeFileSync(join(dir, "d.md"), BOM + crlf(DOC));
    expect(run("check", "d.md").status).toBe(0);
    expect(run("add", "claim", "d.md", "--section", "b", "--text", "Line one\\nLine two").status).toBe(0);
    expect(read().startsWith(`${BOM}---\r\n`)).toBe(true);
    expect(bareLf(read())).toBe(0);
  });

  it("a file that is not UTF-8 text is named as such, not reported as stray content", () => {
    const utf16 = Buffer.from(`﻿${DOC}`, "utf16le");
    writeFileSync(join(dir, "d.md"), utf16);
    const r = run("check", "d.md");
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not UTF-8 text/);
    expect(r.stderr).not.toMatch(/content outside a record block/);
    expect(parseDoc(DOC.replace(/\n/g, "\r"), "d.md").errors[0]?.message).toMatch(/CR line endings/);
  });
});

describe("CRLF survives every edit", () => {
  it("add, set, set text=, move, delete, add section, move section, set-doc, log: no bare line feed is written", () => {
    writeFileSync(join(dir, "d.md"), crlf(DOC));
    writeFileSync(join(dir, "body.txt"), "From a file.\r\n\r\nSecond paragraph.\r\n");
    writeFileSync(join(dir, "lf.txt"), "From an LF file.\n\n```\ncode\n```\n");
    for (const args of [
      ["add", "claim", "d.md", "--section", "a", "--text", "One\\n\\nTwo", "--evidence", "log|Seen\\ntwice"],
      ["add", "evidence", "d.md", "--for", "c0", "--text-file", "body.txt"],
      ["add", "risk", "d.md", "--section", "b", "--text-file", "lf.txt"],
      ["add", "flow", "d.md", "--section", "a", "--caption", "F", "--source", "flowchart LR\\nA-->B"],
      ["add", "chart", "d.md", "--section", "a", "--x", "k", "--y", "v", "--unit", "n", "--caption", "C", "--csv", "k,v\\na,1\\nb,2"],
      ["add", "mock", "d.md", "--section", "b", "--caption", "M", "--template", "login"],
      ["add", "section", "d.md", "--id", "c", "--title", "Gamma"],
      ["set", "d.md", "c1", "depth=summary", "audience=po"],
      ["set", "d.md", "c1", "text=New\\n\\nbody"],
      ["set", "d.md", "c0", "--text-file", "lf.txt"],
      ["set-doc", "d.md", "status=built", "shared=2026-12-02"],
      ["move", "d.md", "c1", "--before", "c0"],
      ["move", "section", "d.md", "c", "--first"],
      ["log", "d.md", "--text", "Logged\\nlater", "--by", "Dana", "--supersedes", "d0"],
      ["delete", "d.md", "risk-b-1"],
    ]) {
      const r = run(...args);
      expect(r.status, `${args.join(" ")}: ${r.stderr}`).toBe(0);
      expect(bareLf(read()), args.join(" ")).toBe(0);
    }
    const { doc, errors } = parseDoc(read(), "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.find((r) => r.id === "c1")?.body.replace(/\r\n/g, "\n")).toBe("New\n\nbody");
    expect(doc.records.find((r) => r.id === "c0")?.body.replace(/\r\n/g, "\n")).toBe("From an LF file.\n\n```\ncode\n```");
    // An LF file stays LF.
    writeFileSync(join(dir, "d.md"), DOC);
    expect(run("add", "evidence", "d.md", "--for", "c0", "--text-file", "body.txt").status).toBe(0);
    expect(read()).not.toContain("\r");
  });
});

describe("::: inside a fenced code block is content", () => {
  const rec = (body: string, tail = true) => `${HEAD}:::claim{id=c0 section=a}\n${body}\n:::\n${tail ? "\n:::claim{id=c1 section=a}\nNext record.\n:::\n" : ""}`;
  const bodies: Record<string, string> = {
    "a lone :::": "Before.\n\n```\n:::\n```\n\nAfter.",
    "a tilde fence": "~~~\n:::\n~~~",
    "our own syntax, quoted": "Write it like this:\n\n```markdown\n:::claim{id=x section=a}\nText.\n:::\n```",
    "two records quoted": "```\n:::claim{id=x section=a}\nOne.\n:::\n\n:::evidence{id=y section=a for=x}\nTwo.\n:::\n```",
    "a log with rules": "```text\nstep 1\n:::\n::::\n  :::\nstep 2\n```",
    "yaml": "```yaml\nkey: value\n:::\nlist:\n  - a\n```",
    "a longer fence": "````\n```\n:::\n```\n````",
    "two fences": "```\n:::\n```\n\nmiddle\n\n~~~\n:::\n~~~",
  };

  for (const [name, body] of Object.entries(bodies)) {
    it(`the parser keeps ${name} inside its record`, () => {
      for (const src of [rec(body), crlf(rec(body)), BOM + rec(body)]) {
        const { doc, errors } = parseDoc(src, "d.md");
        expect(errors).toEqual([]);
        expect(doc.records.map((r) => r.id)).toEqual(["c0", "c1"]);
        expect(doc.records[0]!.body.replace(/\r\n/g, "\n")).toBe(body);
        expect(doc.records[1]!.body).toBe("Next record.");
        expect(doc.records[0]!.endLine).toBe(src.replace(/\r\n/g, "\n").split("\n").indexOf(":::claim{id=c1 section=a}") - 1);
      }
      const html = renderDoc(parseDoc(rec(body), "d.md").doc);
      expect(html).toContain(":::");
      expect(html).not.toContain("");
    });
  }

  it("the E1 repro: a record whose body is a fence holding only :::", () => {
    const { doc, errors } = parseDoc(rec("```\n:::\n```", false), "d.md");
    expect(errors).toEqual([]);
    expect(markdownToHtml(doc.records[0]!.body)).toContain("<code><span class=\"cl\">:::</span></code>");
  });

  it("a fenced source keeps its ::: too (a mock screen, a csv annotation) and no placeholder leaks into it", () => {
    const src = `${HEAD}:::mock{id=m1 section=a start=one caption="M"}\n\`\`\`screen one\n<h1>One</h1>\n<p>\n:::\n</p>\n\`\`\`\n:::\n\n:::claim{id=c1 section=a}\nNext.\n:::\n`;
    const { doc, errors } = parseDoc(src, "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => r.id)).toEqual(["m1", "c1"]);
    expect(doc.records[0]!.mock?.screens[0]?.html).toContain("\n:::\n");
    expect(JSON.stringify(doc)).not.toContain("\\ue000");
  });

  it("outside a fence ::: still closes the record, and mid-line ::: is still text", () => {
    const { doc, errors } = parseDoc(`${HEAD}:::claim{id=c0 section=a}\n\`\`\`\ncode\n\`\`\`\ntext ::: not a close\n:::\n\n:::claim{id=c1 section=a}\nNext.\n:::\n`, "d.md");
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => r.body)).toEqual(["```\ncode\n```\ntext ::: not a close", "Next."]);
    const stray = parseDoc(`${HEAD}:::claim{id=c0 section=a}\nBefore.\n:::\nstray\n`, "d.md");
    expect(stray.errors.map((e) => e.message)).toEqual(["content outside a record block (found paragraph)"]);
  });

  it("an unclosed fence does not swallow the records after it", () => {
    const one = parseDoc(`${HEAD}:::claim{id=c0 section=a}\n\`\`\`\nnever closed\n:::\n\n:::claim{id=c1 section=a}\nNext.\n:::\n\n:::claim{id=c2 section=a}\nLast.\n:::\n`, "d.md");
    expect(one.errors).toEqual([]);
    expect(one.doc.records.map((r) => r.id)).toEqual(["c0", "c1", "c2"]);
    // A stray fence in one record and a real fenced block in a later one: the fence does not reach across records.
    const two = parseDoc(`${HEAD}:::claim{id=c0 section=a}\n\`\`\`\nstray\n:::\n\n:::claim{id=c1 section=a}\nNext.\n\n\`\`\`\ncode\n\`\`\`\n:::\n\n:::claim{id=c2 section=a}\nLast.\n:::\n`, "d.md");
    expect(two.errors).toEqual([]);
    expect(two.doc.records.map((r) => r.id)).toEqual(["c0", "c1", "c2"]);
    expect(two.doc.records[1]!.body).toBe("Next.\n\n```\ncode\n```");
  });

  it("the edit guards agree: add and set text= take a fenced :::, and still refuse a bare one", () => {
    for (const [name, body] of Object.entries(bodies)) {
      const added = addText("evidence", DOC, "d.md", { for: "c0", text: body, raw: true });
      expect(added.ok, `add ${name}: ${added.ok ? "" : added.errors.join("; ")}`).toBe(true);
      if (!added.ok) continue;
      const back = parseDoc(added.source, "d.md");
      expect(back.errors, name).toEqual([]);
      expect(back.doc.records.find((r) => r.id === added.id)?.body, name).toBe(body);
      expect(back.doc.records).toHaveLength(4);
      const set = setAttr(DOC, "d.md", { id: "c1", key: "text", value: body, raw: true });
      expect(set.ok, `set ${name}`).toBe(true);
      if (set.ok) expect(parseDoc(set.source, "d.md").doc.records.map((r) => [r.id, r.id === "c1" ? r.body : ""])).toEqual([["c0", ""], ["c1", body], ["d0", ""]]);
      // The same through the author API op, with \n typed as two characters.
      const typed = runOp(DOC, "d.md", "add-claim", { section: "a", text: body.replace(/\n/g, "\\n") });
      expect(typed.ok, `typed ${name}`).toBe(true);
    }
    for (const bad of ["x\n:::\ny", "```\ncode\n```\n:::", "```\n:::", ":::\n```\n```", "~~~\n```\n:::"]) {
      const r = addText("claim", DOC, "d.md", { section: "a", text: bad, raw: true });
      expect(r.ok, JSON.stringify(bad)).toBe(false);
      expect(setAttr(DOC, "d.md", { id: "c1", key: "text", value: bad, raw: true }).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("a full round trip through the CLI: add evidence --text-file, set --text-file, check, build", () => {
    const log = "Deploy log:\n\n```text\nstep 1 ok\n:::\nstep 2 failed\n```\n\nAnd our own syntax:\n\n~~~markdown\n:::claim{id=example section=a}\nA claim.\n:::\n~~~";
    for (const [nl, start] of [["\n", DOC], ["\r\n", crlf(DOC)]] as const) {
      writeFileSync(join(dir, "d.md"), start);
      writeFileSync(join(dir, "log.txt"), log.replace(/\n/g, nl) + nl);
      const add = run("add", "evidence", "d.md", "--for", "c0", "--text-file", "log.txt", "--id", "evidence-a-1");
      expect(add.status, add.stderr).toBe(0);
      const set = run("set", "d.md", "c1", "--text-file", "log.txt");
      expect(set.status, set.stderr).toBe(0);
      expect(run("check", "d.md").stdout).toMatch(/^OK: 4 records/);
      const { doc } = parseDoc(read(), "d.md");
      expect(doc.records.map((r) => r.id)).toEqual(["c0", "evidence-a-1", "c1", "d0"]);
      for (const id of ["evidence-a-1", "c1"]) expect(doc.records.find((r) => r.id === id)?.body.replace(/\r\n/g, "\n")).toBe(log);
      if (nl === "\r\n") expect(bareLf(read())).toBe(0);
      // Editing a neighbour leaves the fenced text alone, and the page shows the code as written.
      expect(run("set", "d.md", "c0", "text=Changed.").status).toBe(0);
      expect(parseDoc(read(), "d.md").doc.records.find((r) => r.id === "c1")?.body.replace(/\r\n/g, "\n")).toBe(log);
      expect(run("build", "d.md", "-o", "o.html").status).toBe(0);
      const html = readFileSync(join(dir, "o.html"), "utf8").replace(/\r\n/g, "\n");
      // The code block writes each line as a span (code-block.ts), so the text is read with the tags taken out.
      const shown = html.replace(/<[^>]*>/g, "");
      expect(shown).toContain("step 1 ok\n:::\nstep 2 failed");
      expect(shown).toContain(":::claim{id=example section=a}\nA claim.\n:::");
    }
    // A bare ::: in a text file is still refused, with the reason.
    writeFileSync(join(dir, "bad.txt"), "x\n:::\n\n:::claim{id=injected section=a}\ny\n");
    const bad = run("add", "evidence", "d.md", "--for", "c0", "--text-file", "bad.txt");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/must not have a line starting with ::/);
  });
});
