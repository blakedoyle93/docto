import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { addConflict, runOp } from "../src/edit.js";
import { buildGraph } from "../src/graph.js";
import { renderDoc, renderLens } from "../src/render.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

const DOC = `---
title: T
sections:
  - id: s
    title: Money
  - id: t
    title: Other
---

:::claim[Fixed fee]{id=c-a section=s}
The fee is a fixed 5 dollars.
:::

:::claim{id=c-b section=s}
The fee is tiered by order size.
:::

:::claim{id=c-c section=t audience=eng}
Engineer only.
:::
`;
const errs = (src: string) => parseDoc(src, "a.md").errors.map(formatError);
const conflict = (attrs: string, body = "The two sources disagree.") => `${DOC}\n:::conflict{id=x1 section=s ${attrs}}\n${body}\n:::\n`;

describe("conflict record", () => {
  it("parses with both ids", () => {
    const { doc, errors } = parseDoc(conflict('between="c-a,c-b"'), "a.md");
    expect(errors).toEqual([]);
    const r = doc.records.find((x) => x.id === "x1");
    expect(r?.type).toBe("conflict");
    expect(r?.between).toEqual(["c-a", "c-b"]);
    expect(r?.extra).toEqual({});
  });
  it("needs between, exactly two different ids, both in the doc, with the line number", () => {
    expect(errs(conflict(""))).toEqual([`a.md:22: x1: conflict needs between="id-a,id-b" (the two records that disagree)`]);
    expect(errs(conflict("between=c-a"))[0]).toMatch(/^a\.md:22: x1: conflict needs between=/);
    expect(errs(conflict('between="c-a,c-b,c-c"'))[0]).toMatch(/conflict needs between=/);
    expect(errs(conflict('between="c-a,c-a"'))).toEqual([`a.md:22: x1: conflict "between" names the same record twice`]);
    expect(errs(conflict('between="c-a,nope"'))).toEqual([`a.md:22: x1: conflict "between" points at unknown id "nope"`]);
    expect(errs(conflict('between="x1,c-a"'))[0]).toMatch(/cannot name itself/);
    expect(errs(conflict('between="c-a,c-b"', ""))[0]).toMatch(/x1: conflict needs text/);
  });
  it("gives the graph an edge to each side", () => {
    const g = buildGraph(parseDoc(conflict('between="c-a,c-b"'), "a.md").doc);
    expect(g.edges).toContainEqual({ from: "x1", to: "c-a", kind: "conflict" });
    expect(g.edges).toContainEqual({ from: "x1", to: "c-b", kind: "conflict" });
  });
});

describe("a conflict never leaks a hidden record", () => {
  const SECRET = "Unannounced layoffs figure";
  const src = `${DOC}\n:::claim[${SECRET}]{id=c-secret section=s visibility=hidden}\nSecret body text.\n:::\n\n:::conflict{id=x1 section=s between="c-a,c-secret"}\nThey disagree.\n:::\n`;
  it("naming a hidden record is a parse error with the line", () => {
    expect(errs(src)).toEqual([`a.md:26: x1: conflict "between" names hidden record "c-secret" (a hidden record is never shown, so it cannot be one side of a card)`]);
  });
  it("even if rendered anyway, the hidden title, id and body are in no part of the page", () => {
    const { doc } = parseDoc(src, "a.md");
    const html = renderDoc(doc);
    const main = /<main[\s\S]*?<\/main>/.exec(html)?.[0] ?? "";
    // Re-pinned: one view, drawn once. There are no per-lens templates to leak through any more.
    const templates = [...html.matchAll(/<template id="lens-(\w+)">([\s\S]*?)<\/template>/g)];
    expect(templates).toEqual([]);
    expect(main).toContain('class="conflict"');
    for (const part of [main, ...templates.map((t) => t[2] as string), html]) {
      expect(part).not.toContain(SECRET);
      expect(part).not.toContain("c-secret");
      expect(part).not.toContain("Secret body text");
    }
    // r1 item 4: the sides are one Between line; a hidden side is named only as "a record not shown here".
    expect(main).toMatch(/<span class="cf-side cf-out"><span class="cf-note">a record not shown here<\/span><\/span>/);
    for (const lens of ["po", "eng", "vis"] as const) expect(renderLens(doc, lens)).not.toContain(SECRET);
  });
  it("add-conflict refuses a hidden side", () => {
    const hidden = `${DOC}\n:::claim{id=c-secret section=s visibility=hidden}\nx\n:::\n`;
    const r = addConflict(hidden, "a.md", { between: "c-a,c-secret", text: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/is hidden/);
  });
});

describe("add-conflict", () => {
  it("writes a pending conflict in the first record's section", () => {
    const r = addConflict(DOC, "a.md", { between: "c-a,c-b", text: "Fee model: fixed vs tiers." });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).toContain(`:::conflict{id=conflict-s-1 section=s depth=detail between=c-a,c-b status=pending}\nFee model: fixed vs tiers.\n:::`);
    expect(parseDoc(r.source, "a.md").errors).toEqual([]);
  });
  it("takes spaces around the comma, and runs as an op", () => {
    const r = runOp(DOC, "a.md", "add-conflict", { between: " c-a , c-c ", text: "x", section: "t" });
    if (!r.ok) throw new Error(r.errors.join());
    const rec = parseDoc(r.source, "a.md").doc.records.find((x) => x.id === r.id);
    expect(rec?.between).toEqual(["c-a", "c-c"]);
    expect(rec?.section).toBe("t");
    expect(runOp(DOC, "a.md", "add-conflict", { text: "x" }).ok).toBe(false);
  });
  it("refuses bad ids and hostile text, and writes nothing", () => {
    const cases: [{ between: string; text: string }, RegExp][] = [
      [{ between: "c-a", text: "x" }, /two record ids/],
      [{ between: "c-a,c-a", text: "x" }, /same record twice/],
      [{ between: "c-a,nope", text: "x" }, /no record "nope"/],
      [{ between: 'c-a,c-b" onclick="x', text: "x" }, /no record|two record ids/],
      [{ between: "c-a,c-b", text: "" }, /--text is empty/],
      [{ between: "c-a,c-b", text: "x\n:::\n\n:::claim{id=evil section=s}\ny" }, /line starting with ::/],
      [{ between: "c-a,c-b", text: "```js\nx" }, /unclosed code fence/],
    ];
    for (const [o, re] of cases) {
      const r = addConflict(DOC, "a.md", o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
  });
});

describe("conflict in the viewer", () => {
  const src = conflict('between="c-a,c-c"', "Fixed <b>fee</b> vs tiers.");
  const { doc } = parseDoc(src, "a.md");
  it("renders one Between line linking both records (r1 item 4: no boxes, no vs)", () => {
    const html = renderLens(doc, "eng");
    expect(html).toMatch(/<p class="conflict">Between /);
    expect(html).toMatch(/class="cf-side"[^>]*>.*Fixed fee/);
    expect(html).toMatch(/data-jump="c-a"/);
    expect(html).toMatch(/data-jump="c-c"/);
    expect(html).not.toMatch(/class="cf-vs"/);
    expect(html).not.toContain("<b>fee</b>");
  });
  it("counts conflicts in the section header, per lens", () => {
    expect(renderLens(doc, "eng")).toMatch(/<h2>Money<\/h2><a class="sec-conf"[^>]*>1 conflict<\/a>/);
    expect(renderLens(doc, "eng")).not.toMatch(/<h2>Other<\/h2><a class="sec-conf"/);
    const two = parseDoc(`${src}\n:::conflict{id=x2 section=s between="c-b,c-a"}\nAgain.\n:::\n`, "a.md").doc;
    expect(renderLens(two, "po")).toMatch(/>2 conflicts<\/a>/);
  });
  // Re-pinned: with one view every side that is in the doc is shown, whatever its audience; "not shown here" is left for a hidden side.
  it("a side written for another audience is still shown, and the record has a tab colour", () => {
    expect(renderLens(doc, "po")).not.toMatch(/cf-side cf-out/);
    expect(renderDoc(doc)).toContain(`[data-type="conflict"]{--k:`);
  });
});

describe("cli: add conflict and check", () => {
  it("adds a conflict and check lists it without failing --strict", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-conf-"));
    const f = join(dir, "d.md");
    writeFileSync(f, DOC.replace(/:::claim(\[Fixed fee\])?\{id=(c-\w) /g, ':::claim$1{id=$2 refs="github:a/b#1" '));
    const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
    const before = readFileSync(f, "utf8");
    const dry = run("add", "conflict", f, "--between", "c-a,c-b", "--text", "Fixed fee vs tiers.", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/\+:::conflict\{id=conflict-s-1 /);
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(run("add", "conflict", f, "--between", "c-a,c-b", "--text", "Fixed fee vs tiers.").status).toBe(0);
    expect(run("add", "conflict", f, "--between", "c-a", "--text", "x").status).toBe(1);
    expect(run("add", "conflict", f, "--text", "x").stderr).toMatch(/needs --between/);
    const check = run("check", f, "--strict");
    expect(check.status).toBe(0);
    expect(check.stdout).toMatch(/Conflicts: 1 open\n {2}conflict-s-1: c-a vs c-b: Fixed fee vs tiers\./);
    expect(run("--help").stdout).toContain("docto add conflict");
  });
});
