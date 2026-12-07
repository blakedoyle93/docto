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
import { runOp, setDoc } from "../src/edit.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const doc = (fm: string) => `---\ntitle: T\n${fm}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s refs="github:a/b#1"}\nx\n:::\n`;

describe("doc lifecycle in frontmatter", () => {
  it("parses status, created and shared", () => {
    const { doc: d, errors } = parseDoc(doc("status: shipped\ncreated: 2026-12-01\nshared: 2026-12-04\n"), "a.md");
    expect(errors).toEqual([]);
    expect(d.status).toBe("shipped");
    expect(d.created).toBe("2026-12-01");
    expect(d.shared).toBe("2026-12-04");
    expect(parseDoc(doc(""), "a.md").doc.status).toBeUndefined();
  });
  it("a bad status or date is a lint warning with its real line, is ignored, and the doc still builds", () => {
    const p = (fm: string) => parseDoc(doc(fm), "a.md");
    const bad = p("status: done\ncreated: 2026-02-30\nshared: yesterday\n");
    expect(bad.errors).toEqual([]);
    expect(bad.doc).toMatchObject({ title: "T" });
    expect(bad.doc.status).toBeUndefined();
    expect(bad.doc.created).toBeUndefined();
    expect(bad.doc.shared).toBeUndefined();
    expect(lintDoc(bad.doc).filter((w) => w.rule === "frontmatter-bad-value")).toEqual([
      { line: 3, rule: "frontmatter-bad-value", message: 'frontmatter status "done" ignored, use one of researching, decided, built, shipped, archived' },
      { line: 4, rule: "frontmatter-bad-value", message: 'frontmatter created "2026-02-30" ignored, write a real date as YYYY-MM-DD' },
      { line: 5, rule: "frontmatter-bad-value", message: 'frontmatter shared "yesterday" ignored, write a real date as YYYY-MM-DD' },
    ]);
    const html = renderDoc(bad.doc);
    expect(html).toContain('id="rec-c1"');
    expect(html).not.toContain('class="doc-status');
    // One bad value does not take the good ones with it.
    expect(p("status: nope\nshared: 2026-12-04\n").doc).toMatchObject({ shared: "2026-12-04" });
    expect(p("").doc.warnings).toBeUndefined();
  });
  it("hostile frontmatter values are ignored and never reach the page", () => {
    for (const fm of ["status: [shipped]\n", "status: '<b>shipped</b>'\n", "created: '<img src=x onerror=alert(1)>'\n", "shared: {a: 1}\n", "status: 7\n", `status: "${"x".repeat(500)}"\n`]) {
      const r = parseDoc(doc(fm), "a.md");
      expect(r.errors, fm).toEqual([]);
      expect(r.doc.warnings, fm).toHaveLength(1);
      expect(r.doc.warnings![0]!.line).toBe(3);
      expect(r.doc.warnings![0]!.message.length).toBeLessThan(160);
      const html = renderDoc(r.doc);
      expect(html).not.toContain("<b>shipped</b>");
      expect(html).not.toContain("<img src=x");
      expect(html).not.toContain('class="doc-status');
    }
  });
  it("takes the date part of an ISO timestamp for created and shared", () => {
    const d = parseDoc(doc("created: 2026-12-01T09:30:00Z\nshared: '2026-12-04 18:05:00+11:00'\n"), "a.md");
    expect(d.errors).toEqual([]);
    expect(d.doc).toMatchObject({ created: "2026-12-01", shared: "2026-12-04" });
    expect(d.doc.warnings).toBeUndefined();
    expect(parseDoc(doc("created: 2026-02-30T09:30:00Z\n"), "a.md").doc.warnings).toHaveLength(1);
    expect(parseDoc(doc("created: 2026-12-01Tgarbage\n"), "a.md").doc.created).toBeUndefined();
  });
  it("check prints the warning with the file line and still exits 0; --strict fails", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-fm-")), "a.md");
    writeFileSync(f, doc("status: done\n"));
    const r = spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`${f}:3: warning: frontmatter status "done" ignored`);
    expect(spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(1);
    expect(spawnSync("node", [cli, "build", f, "-o", join(dirname(f), "a.html")], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
  });
});

describe("setDoc", () => {
  const read = (r: ReturnType<typeof setDoc>) => {
    if (!r.ok) throw new Error(r.errors.join());
    return r.source;
  };
  it("adds a key above sections, replaces it, and removes it with an empty value", () => {
    const a = read(setDoc(doc(""), "a.md", { key: "status", value: "researching" }));
    expect(a).toBe(doc("status: researching\n"));
    const b = read(setDoc(a, "a.md", { key: "status", value: "decided" }));
    expect(b).toBe(doc("status: decided\n"));
    const c = read(setDoc(b, "a.md", { key: "shared", value: "2026-12-04" }));
    expect(parseDoc(c, "a.md").doc).toMatchObject({ status: "decided", shared: "2026-12-04" });
    expect(read(setDoc(b, "a.md", { key: "status", value: "" }))).toBe(doc(""));
  });
  it("keeps CRLF and touches no other line", () => {
    const crlf = doc("status: built\n").replace(/\n/g, "\r\n");
    const out = read(setDoc(crlf, "a.md", { key: "status", value: "shipped" }));
    expect(out).toBe(crlf.replace("built", "shipped"));
  });
  it("refuses unknown keys, bad values and anything that would add a line", () => {
    const bad: [string, string, RegExp][] = [
      ["author", "x", /cannot set "author"/],
      ["title", "x\nsections: []", /one line/],
      ["status", "done", /status must be one of/],
      ["status", "shipped\nsections: []", /status must be one of/],
      ["status", "<script>", /status must be one of/],
      ["created", "2026-13-01", /real date/],
      ["shared", "2026-12-04 # x", /real date/],
    ];
    for (const [key, value, re] of bad) {
      const r = setDoc(doc(""), "a.md", { key, value });
      expect(r.ok, key + value).toBe(false);
      if (!r.ok) expect(r.errors.join(" ")).toMatch(re);
    }
    expect(setDoc(":::claim{id=c1 section=s}\nx\n:::\n", "a.md", { key: "status", value: "built" }).ok).toBe(false);
  });
  it("reports the line it wrote, on insert, replace and remove", () => {
    const ins = setDoc(doc(""), "a.md", { key: "status", value: "built" });
    if (!ins.ok) throw new Error(ins.errors.join());
    expect(ins.source.split("\n")[ins.at - 1]).toBe("status: built");
    expect(ins.at).toBe(3);
    const second = setDoc(ins.source, "a.md", { key: "shared", value: "2026-12-04" });
    if (!second.ok) throw new Error(second.errors.join());
    expect(second.source.split("\n")[second.at - 1]).toBe("shared: 2026-12-04");
    expect(second.at).toBe(4);
    const rep = setDoc(second.source, "a.md", { key: "shared", value: "2026-12-05" });
    expect(rep.ok && rep.at).toBe(4);
    const noSections = setDoc("---\ntitle: T\n---\n", "a.md", { key: "status", value: "built" });
    if (!noSections.ok) throw new Error(noSections.errors.join());
    expect(noSections.source.split("\n")[noSections.at - 1]).toBe("status: built");
  });
  it("replaces a bad value that was only a warning", () => {
    const r = setDoc(doc("status: done\n"), "a.md", { key: "status", value: "shipped" });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).toBe(doc("status: shipped\n"));
    expect(parseDoc(r.source, "a.md").doc.warnings).toBeUndefined();
  });
  it("runs as an op", () => {
    const r = runOp(doc(""), "a.md", "set-doc", { key: "status", value: "archived" });
    expect(r.ok && parseDoc(r.source, "a.md").doc.status).toBe("archived");
  });
});

describe("doc status in the viewer", () => {
  it("shows a chip with the status word, and none when the doc has no status", () => {
    const html = renderDoc(parseDoc(doc("status: shipped\n"), "a.md").doc);
    expect(html).toMatch(/<span class="doc-status ds-shipped"[^>]*>(<[^>]+>)*Shipped<\/span>/);
    expect(renderDoc(parseDoc(doc(""), "a.md").doc)).not.toMatch(/class="doc-status/);
  });
});

describe("cli: set-doc", () => {
  it("sets several keys, supports --dry-run, and is in --help", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-life-"));
    const f = join(dir, "d.md");
    writeFileSync(f, doc(""));
    const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
    const dry = run("set-doc", f, "status=decided", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/\+status: decided/);
    expect(readFileSync(f, "utf8")).toBe(doc(""));
    expect(run("set-doc", f, "status=decided", "shared=2026-12-04").status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc).toMatchObject({ status: "decided", shared: "2026-12-04" });
    const bad = run("set-doc", f, "status=finished");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/status must be one of/);
    expect(run("set-doc", f).status).toBe(1);
    expect(run("check", f, "--strict").status).toBe(0);
    expect(run("--help").stdout).toContain("docto set-doc");
  });
});
