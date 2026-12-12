// One view: `build|share|library --lens X` is accepted with any value and ignored. It prints one stderr line, exits 0,
// and the page carries no data-default-lens. help no longer teaches the flag.
import { describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const cli = join(ROOT, "dist", "cli.js");
const SRC = join(ROOT, "examples", "problem-doc.md");
const work = mkdtempSync(join(tmpdir(), "docto-lens-flag-"));
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", cwd: work, timeout: 30000 });
const NOTE = "(--lens is no longer used, one view)";
const mainTag = (html: string) => /<main id="doc"[^>]*>/.exec(html)![0];
const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("the flag is accepted and ignored", () => {
  it("build with any value exits 0, says so once, and the page has no default lens", () => {
    const md = join(work, "plan.md");
    copyFileSync(SRC, md);
    for (const v of ["bogus", "po", "PO", "po,eng", ""]) {
      const out = join(work, `b-${v || "empty"}.html`);
      const r = run("build", md, "--lens", v, "-o", out);
      expect([v, r.status]).toEqual([v, 0]);
      expect(count(r.stderr, NOTE)).toBe(1);
      expect(mainTag(readFileSync(out, "utf8"))).not.toContain("data-default-lens");
    }
    const bare = run("build", md, "--lens", "-o", join(work, "bare.html"));
    expect(bare.status).toBe(0);
    expect(bare.stderr).toContain(NOTE);
    const none = run("build", md, "-o", join(work, "none.html"));
    expect(none.stderr).not.toContain("--lens");
  });
  it("share ignores it: exit 0, the note, no data-default-lens", () => {
    const md = join(work, "plan.md");
    copyFileSync(SRC, md);
    const r = run("share", md, "--lens", "eng", "-o", join(work, "s-eng"));
    expect(r.status).toBe(0);
    expect(count(r.stderr, NOTE)).toBe(1);
    const page = readdirSync(join(work, "s-eng")).find((f) => f.endsWith(".html"))!;
    expect(mainTag(readFileSync(join(work, "s-eng", page), "utf8"))).not.toContain("data-default-lens");
  });
  it("library ignores it: exit 0, the note, no data-default-lens", () => {
    const lib = join(work, "lib-src");
    mkdirSync(lib, { recursive: true });
    copyFileSync(SRC, join(lib, "a.md"));
    const r = run("library", lib, "--lens", "bogus", "-o", join(work, "lib-out"));
    expect(r.status).toBe(0);
    expect(count(r.stderr, NOTE)).toBe(1);
    expect(mainTag(readFileSync(join(work, "lib-out", "a.html"), "utf8"))).not.toContain("data-default-lens");
  });
  it("a bad flag still fails before anything is written", () => {
    const md = join(work, "plan.md");
    copyFileSync(SRC, md);
    const r = run("build", md, "--nope", "-o", join(work, "never.html"));
    expect(r.status).toBe(1);
    expect(existsSync(join(work, "never.html"))).toBe(false);
  });
});

describe("help", () => {
  it("build, share and library no longer teach --lens or the Summary/Detail/All levels", () => {
    for (const c of ["build", "share", "library"]) {
      const h = run("help", c).stdout;
      expect(h, c).not.toMatch(/lens/i);
      expect(h, c).not.toContain("Summary, Engineer");
    }
  });
  it("--depth and audience read as author attributes", () => {
    const h = run("help", "add", "claim").stdout + run("help", "set").stdout;
    expect(h).toContain("author attribute: summary, detail or appendix; detail folds next to what it explains");
    // a49dbdb: audience is an old attribute, still read from old files.
    expect(h).toContain("old attribute, po, eng, vis comma separated: still read from old files, ignored by the viewer");
  });
});
