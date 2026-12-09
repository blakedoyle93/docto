// `docto export --md`: plain Markdown with no directives, and a --out that follows the file-write rules in
// docs/BUILDER-CHECKLIST.md (never the doc, never over a doc, no link, temp file then one move).
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync, linkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportCmd, exportMarkdown, withoutDirectives } from "../src/export-md.js";
import { parseDoc } from "../src/parse.js";

const DOC = `---
title: Seat holds
sections:
  - id: a
    title: The problem
  - id: b
    title: Options
---

:::claim{id=c1 section=a status=approved}
Holds last 10 minutes.
:::

:::evidence{id=e1 section=a for=c1 src="https://example.com/guide?x=1" status=pending}
The guide says fifteen.
:::

:::note{id=n1 section=a visibility=hidden status=approved}
SECRET background.
:::

:::options{id=o1 section=b chosen=B status=approved}
criteria: Effort | Risk
A | Do nothing | none | high
B | Renew the hold | 4 days | low
:::

:::decision{id=d1 section=b date=2026-12-03 decided_by="Mara Okafor" state=made source=meeting status=approved approved_by="Blake" approved_on=2026-12-04}
Renew the hold once.
:::

:::flow{id=f1 section=b caption="Checkout" status=approved}
\`\`\`flow
flowchart LR
  A[Buyer] -->|pays| B[Checkout]
\`\`\`
:::
`;
const parsed = () => { const p = parseDoc(DOC, "d.md"); expect(p.errors).toEqual([]); return p.doc; };
const run = (args: string[], cwd: string) => { let out = "", err = ""; const code = exportCmd(args, { out: (s) => { out += s; }, err: (s) => { err += s; }, cwd }); return { code, out, err }; };
const temp = () => { const d = mkdtempSync(join(tmpdir(), "docto-export-")); writeFileSync(join(d, "d.md"), DOC); return d; };

describe("export --md: the text", () => {
  it("has no directive line, and each record type in its plain shape", () => {
    const md = exportMarkdown(parsed());
    expect(md.split("\n").some((l) => l.trimStart().startsWith(":::"))).toBe(false);
    expect(md).toContain("# Seat holds");
    expect(md).toContain("## The problem");
    expect(md).toContain("Holds last 10 minutes.");
    expect(md).toContain("> The guide says fifteen.");
    expect(md).toContain("> Source: [example.com/guide](https://example.com/guide?x=1)");
    expect(md).toContain("| Option | Effort | Risk |");
    expect(md).toContain("| **B: Renew the hold (chosen)** | 4 days | low |");
    expect(md).toContain("**Decision:** Renew the hold once.");
    expect(md).toContain("Decided by Mara Okafor on 2026-12-03. Source: meeting.");
    expect(md).toContain("1. Buyer → Checkout: pays");
  });
  it("leaves out hidden records, ids and approval stamps", () => {
    const md = exportMarkdown(parsed(), { markPending: true });
    expect(md).not.toContain("SECRET");
    expect(md).not.toContain("Blake");
    expect(md).not.toContain("2026-12-04");
    expect(md).not.toMatch(/\b(c1|e1|d1|o1|f1)\b/);
  });
  it("marks a pending record only when asked", () => {
    expect(exportMarkdown(parsed())).not.toContain("not reviewed");
    expect(exportMarkdown(parsed(), { markPending: true })).toContain("(not reviewed)");
  });
});

describe("export --md: a line that would read as a directive", () => {
  const cases = [":::claim{id=x}", "- :::note", "> :::note", "1. ::leaf{a=b}", "  :::x", "﻿:::x", "  > - :::x", "　:::x"];
  for (const c of cases) it(`is made plain: ${JSON.stringify(c)}`, () => {
    const out = withoutDirectives(`text\n${c}\nmore`).split("\n")[1] as string;
    expect(out).toContain("\\::");
    expect(out.replace("\\::", "::")).toBe(c);
  });
  it("holds across CRLF and U+2028, and leaves fenced code alone", () => {
    expect(withoutDirectives("a\r\n:::x\r\nb")).toBe("a\n\\:::x\nb");
    expect(withoutDirectives("a :::x")).toBe("a\n\\:::x");
    expect(withoutDirectives("```\n:::x\n```\n:::y")).toBe("```\n:::x\n```\n\\:::y");
  });
  it("is linear on long runs of each line end and space", () => {
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t"]) {
      const t = performance.now();
      withoutDirectives(`${ch.repeat(80_000)}:::x`);
      expect(performance.now() - t).toBeLessThan(2000);
    }
  });
});

describe("export --md: --out", () => {
  it("prints to stdout without --out, and says the rest on stderr", () => {
    const d = temp();
    const r = run(["d.md", "--md"], d);
    expect(r.code).toBe(0);
    expect(r.out.startsWith("# Seat holds\n")).toBe(true);
    expect(r.err).toContain("1 not reviewed");
  });
  it("writes a new file and leaves no temp file", () => {
    const d = temp();
    expect(run(["d.md", "--md", "--out", "o.md"], d).code).toBe(0);
    expect(readFileSync(join(d, "o.md"), "utf8")).toContain("## Options");
    expect(readdirSync(d).sort()).toEqual(["d.md", "o.md"]);
  });
  it("never writes the doc itself, by any name", () => {
    const d = temp();
    symlinkSync(join(d, "d.md"), join(d, "alias.md"));
    for (const o of ["d.md", "./d.md", "alias.md"]) {
      const r = run(["d.md", "--md", "--out", o, "--force"], d);
      expect(r.code).toBe(1);
    }
    expect(readFileSync(join(d, "d.md"), "utf8")).toBe(DOC);
  });
  it("replaces a file only with --force, and never a doc, a link or a hard-linked file", () => {
    const d = temp();
    writeFileSync(join(d, "o.md"), "mine");
    expect(run(["d.md", "--out", "o.md"], d).code).toBe(1);
    expect(readFileSync(join(d, "o.md"), "utf8")).toBe("mine");
    expect(run(["d.md", "--out", "o.md", "--force"], d).code).toBe(0);
    expect(readFileSync(join(d, "o.md"), "utf8")).toContain("# Seat holds");
    writeFileSync(join(d, "other.md"), DOC);
    expect(run(["d.md", "--out", "other.md", "--force"], d).code).toBe(1);
    writeFileSync(join(d, "t.md"), "x");
    symlinkSync(join(d, "t.md"), join(d, "l.md"));
    expect(run(["d.md", "--out", "l.md", "--force"], d).code).toBe(1);
    linkSync(join(d, "t.md"), join(d, "h.md"));
    expect(run(["d.md", "--out", "h.md", "--force"], d).code).toBe(1);
    expect(readFileSync(join(d, "t.md"), "utf8")).toBe("x");
  });
  it("refuses a secret name, a folder that is not there and another ending", () => {
    const d = temp();
    expect(run(["d.md", "--out", ".env.md"], d).code).toBe(1);
    expect(run(["d.md", "--out", "nope/o.md"], d).code).toBe(1);
    expect(run(["d.md", "--out", "o.html"], d).code).toBe(1);
  });
  it("exports nothing from a doc with errors", () => {
    const d = temp();
    writeFileSync(join(d, "bad.md"), `${DOC}\n:::claim{id=c1 section=a}\ndup\n:::\n`);
    const r = run(["bad.md", "--out", "o.md"], d);
    expect(r.code).toBe(1);
    expect(readdirSync(d)).not.toContain("o.md");
  });
});

describe("export --md: paths on this machine", () => {
  it("takes a \\\\host\\share path out of a source and a body before backslashes are written as Markdown", () => {
    const d = mkdtempSync(join(tmpdir(), "docto-exp-unc-"));
    const src = `---\ntitle: Paths\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nSee \\\\corpserver\\share\\blake\\plan.docx for the plan.\n:::\n\n:::evidence{id=e1 section=a for=c1 src="\\\\corpserver\\share\\blake\\data.csv"}\nThe numbers.\n:::\n`;
    writeFileSync(join(d, "p.md"), src);
    const r = run(["p.md", "--md"], d);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/corpserver/);
    expect(r.err).toMatch(/local path replaced/);
  });
});
