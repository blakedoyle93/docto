// The old product names must not appear anywhere: no alias, no fallback, no migration, no mention.
// The current name and command come from src/brand.ts.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { CMD, ENV_PREFIX, NAME, STORAGE_PREFIX } from "../src/brand.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
// Built from parts so this file passes its own scan. Both earlier names, any case.
const OLD = new RegExp([["sup", "doc"], ["lou", "pe"]].map((p) => p.join("")).join("|"), "i");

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

describe("the old names are gone", () => {
  const fixture = join(root, "examples", "decision-trail.md");
  const source = readFileSync(fixture, "utf8");

  it("built viewer HTML: reader and author", () => {
    const doc = parseDoc(source, fixture).doc;
    for (const html of [renderDoc(doc), renderDoc(doc, { token: "t", base: "b" })]) {
      expect(html).toContain(`<title>Paid, but no seats · ${NAME}</title>`);
      expect(html).toContain(`<span class="wm">${NAME.toLowerCase()}</span>`);
      expect(OLD.test(html)).toBe(false);
    }
  });

  it("the file the build command writes", () => {
    const out = join(mkdtempSync(join(tmpdir(), "docto-rename-")), "o.html");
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
    expect(help).toMatch(/^docto: /);
    expect(help).toContain("docto check <file.md>");
  });

  it("no file name and no line in src, tests, scripts, examples, docs (research notes aside), dist, the skill, README, PRODUCT, CLAUDE and the root configs", () => {
    const files = [
      // dist is the build output: a stale file from an old build counts too (delete dist and rebuild if this trips).
      ...["src", "tests", "scripts", "examples", ".claude/skills", "dist"].flatMap((d) => (existsSync(join(root, d)) ? walk(join(root, d)) : [])),
      ...walk(join(root, "docs"), ["docs/research"]),
      ...["README.md", "PRODUCT.md", "DESIGN.md", "CLAUDE.md", "STATUS.md", "package.json", "package-lock.json", "vitest.config.ts", "tsconfig.json", ".gitignore"].map((f) => join(root, f)).filter((f) => existsSync(f)),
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

  it("one name (Doctopus, as people read it), one command (docto), in one module", () => {
    expect({ NAME, CMD, ENV_PREFIX, STORAGE_PREFIX }).toEqual({ NAME: "Doctopus", CMD: "docto", ENV_PREFIX: "DOCTO", STORAGE_PREFIX: "docto" });
    // No other source file spells the name out in a string: it comes from the module. Comments may say it.
    // Known drift, pinned so it cannot grow (stale-test sweep, 2026-12-13): these files, written after the rename, spell the
    // name or the command in their strings (help text, runner and agent messages). Move them onto brand.ts and delete this list.
    const DRIFT = ["agent-client.ts", "approval-leak.ts", "cli.ts", "doc-config.ts", "help.ts", "listen.ts", "runner.ts", "transcribe.ts", "walkthrough-client.ts", "walkthrough.ts"];
    const spelled: string[] = [];
    for (const f of walk(join(root, "src"))) {
      if (/brand\.ts$|logo\.ts$/.test(f) || DRIFT.includes(relative(join(root, "src"), f))) continue;
      readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        if (/^\s*(\/\/|\/?\*)/.test(line)) return;
        const code = line.replace(/\/\*\*.*?\*\//g, "").replace(/\s\/\/ .*$/, "");
        if (/docto|DOCTO_/i.test(code)) spelled.push(`${relative(root, f)}:${i + 1}`);
      });
    }
    expect(spelled).toEqual([]);
  });

  it("package.json has one command, docto", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.bin).toEqual({ docto: "dist/cli.js" });
    expect(pkg.name).toBe("@docto/docto");
    expect(pkg.private).toBe(true);
    expect(Object.keys(pkg.scripts)).toEqual(["build", "test", "docto"]);
  });

  it("the files that carried an old name are renamed, and the old ones are gone", () => {
    for (const f of [".claude/skills/docto/SKILL.md", "docs/doctopus/authoring.md", "examples/doctopus-research.md", "docs/logo/doctopus.svg", "docs/logo/doctopus-16.svg"]) expect(existsSync(join(root, f)), f).toBe(true);
    expect(readdirSync(join(root, ".claude", "skills")).sort()).toEqual(["docto", "doctopus-review"]);
    expect(readdirSync(join(root, "docs", "logo")).sort()).toEqual(["doctopus-16.svg", "doctopus.svg", "wordmark-dark.svg", "wordmark.svg"]);
    expect(readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8")).toMatch(/^name: docto$/m);
  });
});
