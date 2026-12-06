// Wave A item 3 (E1 M3): `docto build d.md -o d.md` wrote 450 KB of HTML over the markdown and said "Wrote d.md".
// build must never write onto a source doc, however the output path is spelled.
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENV_PREFIX } from "../src/brand.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const DOC = `---\ntitle: Keep me\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nThe source must survive.\n:::\n`;

let dir: string;
const run = (args: string[], cwd = dir) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd });
const src = (name = "d.md") => readFileSync(join(dir, name), "utf8");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "docto-build-"));
  writeFileSync(join(dir, "d.md"), DOC);
  mkdirSync(join(dir, "sub"));
});

/** Refused: exit 1, one readable line, no stack trace, the source untouched. */
function expectRefused(r: ReturnType<typeof run>, what: string, message: RegExp): void {
  expect(r.status, what).toBe(1);
  expect(r.stderr, what).toMatch(message);
  expect(r.stderr, what).not.toMatch(/\n\s+at |node:internal|node:fs/);
  expect(r.stderr.trim().split("\n").length, what).toBe(1);
  expect(r.stdout, what).not.toMatch(/Wrote/);
  expect(src(), what).toBe(DOC);
}

describe("build -o never overwrites a source doc", () => {
  it("the same path, as in the report", () => {
    expectRefused(run(["build", "d.md", "-o", "d.md"]), "same", /would overwrite the source/);
  });

  it("the same file by another spelling: ./, a parent hop, an absolute path, --out", () => {
    for (const out of ["./d.md", "sub/../d.md", join(dir, "d.md"), "./sub/.././d.md"]) expectRefused(run(["build", "d.md", "-o", out]), out, /would overwrite the source/);
    expectRefused(run(["build", "d.md", "--out", "d.md"]), "--out", /would overwrite the source/);
    expectRefused(run(["build", "../d.md", "-o", "../d.md"], join(dir, "sub")), "from a subfolder", /would overwrite the source/);
    expectRefused(run(["build", join(dir, "d.md"), "-o", "d.md"]), "absolute source", /would overwrite the source/);
  });

  it("a symlink to the source, and a symlinked folder that holds it", () => {
    symlinkSync(join(dir, "d.md"), join(dir, "link.html"));
    expectRefused(run(["build", "d.md", "-o", "link.html"]), "symlink", /would overwrite the source/);
    symlinkSync(dir, join(dir, "sub", "back"));
    expectRefused(run(["build", "d.md", "-o", "sub/back/d.md"]), "symlinked dir", /would overwrite the source/);
    // The source given through a symlink, the output by its real name.
    symlinkSync(join(dir, "d.md"), join(dir, "alias.md"));
    expectRefused(run(["build", "alias.md", "-o", "d.md"]), "source is a link", /would overwrite the source/);
  });

  it("a hard link to the source", () => {
    linkSync(join(dir, "d.md"), join(dir, "hard.html"));
    expectRefused(run(["build", "d.md", "-o", "hard.html"]), "hardlink", /would overwrite the source/);
  });

  it("the same name in another case: refused where the file system folds case, and the source survives everywhere", () => {
    writeFileSync(join(dir, "notes.txt"), DOC);
    const folds = existsSync(join(dir, "NOTES.TXT"));
    const r = run(["build", "notes.txt", "-o", "NOTES.TXT"]);
    if (folds) {
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/would overwrite the source/);
    }
    expect(src("notes.txt")).toBe(DOC);
    expectRefused(run(["build", "d.md", "-o", "D.MD"]), "D.MD", /would overwrite the source|markdown file/);
  });

  it("any markdown file: another doc, a new .md, .markdown, in any case, or a link that lands on one", () => {
    writeFileSync(join(dir, "other.md"), DOC);
    for (const out of ["other.md", "new.md", "sub/new.MD", "x.markdown", "x.Md"]) expectRefused(run(["build", "d.md", "-o", out]), out, /markdown file/);
    expect(src("other.md")).toBe(DOC);
    expect(existsSync(join(dir, "new.md"))).toBe(false);
    symlinkSync(join(dir, "other.md"), join(dir, "page.html"));
    expectRefused(run(["build", "d.md", "-o", "page.html"]), "link to a doc", /markdown file/);
    expect(src("other.md")).toBe(DOC);
  });

  it("a path inside the source, and a folder", () => {
    expectRefused(run(["build", "d.md", "-o", "d.md/x.html"]), "inside", /is a file, not a folder/);
    expectRefused(run(["build", "d.md", "-o", "sub"]), "a folder", /is a folder/);
    expectRefused(run(["build", "d.md", "-o", "."]), "dot", /is a folder/);
  });

  it("-o with no path, an unknown flag and a second file are refused before anything is written", () => {
    expectRefused(run(["build", "d.md", "-o"]), "no path", /-o needs a path/);
    expectRefused(run(["build", "d.md", "--dry-run"]), "unknown flag", /unknown flag --dry-run/);
    expectRefused(run(["build", "d.md", "-o", "x.html", "extra.md"]), "extra", /exactly one file/);
    expect(existsSync(join(dir, "out"))).toBe(false);
    expect(existsSync(join(dir, "x.html"))).toBe(false);
  });

  it("an ordinary build still writes: default out/<name>.html, -o to a new folder, -o over an old page", () => {
    const a = run(["build", "d.md"]);
    expect(a.status).toBe(0);
    expect(readFileSync(join(dir, "out", "d.html"), "utf8")).toMatch(/^<!doctype html>/);
    const b = run(["build", "d.md", "-o", "site/deep/page.html"]);
    expect(b.status).toBe(0);
    expect(b.stdout).toMatch(/Wrote site\/deep\/page\.html/);
    expect(run(["build", "d.md", "-o", "site/deep/page.html"]).status).toBe(0);
    expect(src()).toBe(DOC);
  });
});

// E1 m4: build into a folder it cannot write, or under a path that cannot be made, printed a Node stack trace.
describe("build says in one line why it cannot write", () => {
  const oneLine = (r: ReturnType<typeof run>, message: RegExp) => {
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
    expect(r.stderr).not.toMatch(/\n\s+at |node:fs|Error:/);
    expect(r.stdout).not.toMatch(/Wrote/);
  };

  it("a read-only folder", () => {
    mkdirSync(join(dir, "ro"));
    chmodSync(join(dir, "ro"), 0o555);
    try {
      oneLine(run(["build", "d.md", "-o", "ro/o.html"]), /^Cannot write ro\/o\.html: the folder ro is read-only \(permission denied\)/);
      expect(existsSync(join(dir, "ro", "o.html"))).toBe(false);
      // A folder that would have to be made inside it.
      oneLine(run(["build", "d.md", "-o", "ro/sub/o.html"]), /^Cannot write ro\/sub\/o\.html: the folder ro\/sub cannot be created \(permission denied\)/);
    } finally {
      chmodSync(join(dir, "ro"), 0o755);
    }
  });

  it("a path under a file, and a read-only file", () => {
    writeFileSync(join(dir, "plain.txt"), "x");
    oneLine(run(["build", "d.md", "-o", "plain.txt/o.html"]), /^Cannot write plain\.txt\/o\.html: plain\.txt is a file, not a folder/);
    // A page build wrote earlier, now read-only.
    expect(run(["build", "d.md", "-o", "locked.html"]).status).toBe(0);
    const old = readFileSync(join(dir, "locked.html"), "utf8");
    chmodSync(join(dir, "locked.html"), 0o444);
    writeFileSync(join(dir, "d.md"), DOC.replace("Keep me", "Changed"));
    oneLine(run(["build", "d.md", "-o", "locked.html"]), /^Cannot write locked\.html: the file is read-only \(permission denied\)/);
    expect(readFileSync(join(dir, "locked.html"), "utf8")).toBe(old);
  });

  it("a folder that does not exist yet is made, as before", () => {
    const r = run(["build", "d.md", "-o", "new/deep/o.html"]);
    expect(r.status).toBe(0);
    expect(existsSync(join(dir, "new", "deep", "o.html"))).toBe(true);
  });

  it("an edit to a read-only doc is one line too", () => {
    chmodSync(join(dir, "d.md"), 0o444);
    try {
      oneLine(run(["set", "d.md", "c1", "depth=detail"]), /^Cannot write d\.md: EACCES: permission denied/);
    } finally {
      chmodSync(join(dir, "d.md"), 0o644);
    }
  });

  it("the source is untouched by every refusal", () => {
    expect(src()).toBe(DOC);
  });
});

// Review nits: build wrote through a dangling link to a .md path, and over any existing file that was not markdown.
describe("build only creates a file or replaces a page it wrote", () => {
  it("a link whose target does not exist is refused, whatever the target is called", () => {
    symlinkSync(join(dir, "missing.md"), join(dir, "out.html"));
    symlinkSync(join(dir, "nowhere", "x.html"), join(dir, "out2.html"));
    expectRefused(run(["build", "d.md", "-o", "out.html"]), "dangling link to .md", /Not building: -o out\.html is a link to .*missing\.md, which is a markdown file/);
    expect(existsSync(join(dir, "missing.md"))).toBe(false);
    expectRefused(run(["build", "d.md", "-o", "out2.html"]), "dangling link", /Not building: -o out2\.html is a link to a file that does not exist/);
    // A chain of links ending at a doc.
    symlinkSync(join(dir, "d.md"), join(dir, "hop1"));
    symlinkSync(join(dir, "hop1"), join(dir, "hop2.html"));
    expectRefused(run(["build", "d.md", "-o", "hop2.html"]), "chain", /would overwrite the source doc/);
  });

  it("an existing file that is not a built page is never overwritten", () => {
    mkdirSync(join(dir, "assets"));
    mkdirSync(join(dir, "reviews"));
    const others: [string, string | Buffer][] = [
      ["assets/pic.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], ["reviews/ask-1.json", '{"id":"ask-1"}'], ["notes.txt", "notes"], ["index.html", "<!doctype html><title>My site</title>"],
      ["page.html", "<!DOCTYPE html>\n<html><head><title>T · Something else</title></head></html>"], ["data.csv", "a,b\n1,2\n"], ["noext", "x"], ["script.js", "alert(1)"],
    ];
    for (const [name, content] of others) {
      writeFileSync(join(dir, name), content);
      const r = run(["build", "d.md", "-o", name]);
      expectRefused(r, name, /Not building: -o \S+ already exists and is not a page this command wrote/);
      expect(readFileSync(join(dir, name)).equals(Buffer.from(content)), name).toBe(true);
    }
  });

  it("a new path, an empty file and a page built before are all written", () => {
    expect(run(["build", "d.md", "-o", "new.html"]).status).toBe(0);
    writeFileSync(join(dir, "empty.html"), "");
    expect(run(["build", "d.md", "-o", "empty.html"]).status).toBe(0);
    expect(readFileSync(join(dir, "empty.html"), "utf8")).toContain("Keep me");
    writeFileSync(join(dir, "d.md"), DOC.replace("Keep me", "Second build"));
    for (const name of ["new.html", "empty.html"]) {
      expect(run(["build", "d.md", "-o", name]).status, name).toBe(0);
      expect(readFileSync(join(dir, name), "utf8"), name).toContain("Second build");
    }
    // The default out/<name>.html too, twice.
    expect(run(["build", "d.md"]).status).toBe(0);
    expect(run(["build", "d.md"]).status).toBe(0);
    // A link to a page built before is followed.
    symlinkSync(join(dir, "new.html"), join(dir, "latest.html"));
    expect(run(["build", "d.md", "-o", "latest.html"]).status).toBe(0);
  });
});

describe("a closed pipe is not an error", () => {
  it("check | head -1: no EPIPE, exit 0", async () => {
    const { spawn } = await import("node:child_process");
    const many = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n${Array.from({ length: 2500 }, (_, i) => `:::claim{id=c${i} section=a}\nA claim with no evidence, number ${i}.\n:::\n`).join("\n")}`;
    writeFileSync(join(dir, "many.md"), many);
    // Other test files run beside this one: the command's own 10 s deadline is not what is being tested here.
    const env = { ...process.env, [`${ENV_PREFIX}_BUDGET_MS`]: "120000" };
    const res = await new Promise<{ code: number | null; err: string; got: number }>((done) => {
      const child = spawn("node", [cli, "check", "many.md"], { cwd: dir, env });
      let err = "";
      let got = 0;
      child.stderr.on("data", (d: Buffer) => { err += d.toString(); });
      // Read the first chunk, then close our end, as head does.
      child.stdout.once("data", (d: Buffer) => { got = d.length; child.stdout.destroy(); });
      child.on("exit", (code) => done({ code, err, got }));
    });
    expect(res.got).toBeGreaterThan(0);
    expect(res.err).toBe("");
    expect(res.code).toBe(0);
    const piped = spawnSync("sh", ["-c", `node "${cli}" check many.md | head -1`], { cwd: dir, encoding: "utf8", timeout: 100000, env });
    expect(piped.stdout).toBe("OK: 2500 records in 1 sections\n");
    expect(piped.stderr).toBe("");
  }, 240000);
});
