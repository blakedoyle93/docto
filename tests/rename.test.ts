// The old product name must not appear anywhere: no alias, no fallback, no migration, no mention.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
// Built from parts so this file passes its own scan.
const OLD = new RegExp(["sup", "doc"].join(""), "i");

/** Every file under `dir`, skipping `skip` (paths relative to the repo root). */
function walk(dir: string, skip: string[] = []): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const rel = relative(root, p);
    if (skip.includes(rel)) continue;
    if (statSync(p).isDirectory()) out.push(...walk(p, skip));
    else out.push(p);
  }
  return out;
}

const BINARY = /\.(png|jpe?g|gif|webp|woff2?|ico)$/i;

describe("the old name is gone", () => {
  const fixture = join(root, "examples", "decision-trail.md");
  const source = readFileSync(fixture, "utf8");

  it("built viewer HTML: reader, author and author with instruct", () => {
    const doc = parseDoc(source, fixture).doc;
    for (const html of [renderDoc(doc), renderDoc(doc, { token: "t", base: "b" }), renderDoc(doc, { token: "t", base: "b", instruct: true })]) {
      expect(html).toContain("loupe");
      expect(OLD.test(html)).toBe(false);
    }
  });

  it("the file `loupe build` writes", () => {
    const out = join(mkdtempSync(join(tmpdir(), "loupe-rename-")), "o.html");
    const r = spawnSync("node", [cli, "build", "examples/decision-trail.md", "-o", out], { encoding: "utf8", timeout: 15000, cwd: root });
    expect(r.status).toBe(0);
    expect(OLD.test(readFileSync(out, "utf8"))).toBe(false);
  });

  it("--help, no arguments, --version and an unknown command", () => {
    for (const args of [["--help"], [], ["--version"], ["nope"], ["check"], ["add"], ["log"], ["serve"]]) {
      const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });
      expect(OLD.test(r.stdout + r.stderr), args.join(" ") || "(no args)").toBe(false);
    }
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout;
    expect(help).toMatch(/^loupe: /);
    expect(help).toContain("loupe check <file.md>");
  });

  it("no file name and no line in src, tests, scripts, examples, docs (research notes aside), README, PRODUCT, package files", () => {
    const files = [
      // dist is the build output: a stale file from an old build counts too (delete dist and rebuild if this trips).
      ...["src", "tests", "scripts", "examples", ".claude/skills", "dist"].flatMap((d) => (existsSync(join(root, d)) ? walk(join(root, d)) : [])),
      ...walk(join(root, "docs"), ["docs/research"]),
      ...["README.md", "PRODUCT.md", "DESIGN.md", "CLAUDE.md", "STATUS.md", "package.json", "package-lock.json", "vitest.config.ts", "tsconfig.json"].map((f) => join(root, f)).filter((f) => existsSync(f)),
    ];
    expect(files.length).toBeGreaterThan(60);
    const hits: string[] = [];
    for (const f of files) {
      const rel = relative(root, f);
      if (OLD.test(rel)) hits.push(`${rel}: file name`);
      if (BINARY.test(f)) continue;
      readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        if (OLD.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("package.json has one command, loupe", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.bin).toEqual({ loupe: "dist/cli.js" });
    expect(pkg.name).toBe("@loupe-docs/loupe");
    expect(pkg.private).toBe(true);
  });
});
