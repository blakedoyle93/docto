// Regression net for the SupDoc to loupe rename: the old name may appear only in the deprecation paths listed here.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const OLD = /supdoc/gi;

// The only places the old name is allowed, each one a deprecation or migration path.
const ALLOWED_IN_VIEWER = ['const old="supdoc-"+k.slice(6);']; // reads a pre-rename localStorage key once, then migrates it
const ALIAS_NOTICE = "supdoc is deprecated: the command is now loupe. Run loupe instead.\n";
const ALLOWED_IN_SRC: Record<string, RegExp[]> = {
  "supdoc.ts": [/^\/\/ Deprecated alias: /, /^process\.stderr\.write\("supdoc is deprecated: /],
  "env.ts": [/SUPDOC_/],
  "store-client.ts": [/Before the rename they were supdoc-\*/, /const old="supdoc-"\+k\.slice\(6\);/],
};

function strip(text: string, allowed: string[]): string {
  let out = text;
  for (const a of allowed) {
    expect(out.split(a).length - 1, `allowed string should appear exactly once: ${a}`).toBe(1);
    out = out.replace(a, "");
  }
  return out;
}

describe("nothing still says supdoc", () => {
  const fixture = join(root, "examples", "decision-trail.md");
  const source = readFileSync(fixture, "utf8");

  it("the fixture itself does not carry the old name", () => {
    expect(source.match(OLD)).toBeNull();
  });

  it("built viewer HTML: reader, author and author with instruct", () => {
    const doc = parseDoc(source, fixture).doc;
    for (const html of [renderDoc(doc), renderDoc(doc, { token: "t", base: "b" }), renderDoc(doc, { token: "t", base: "b", instruct: true })]) {
      expect(html).toContain("loupe");
      expect(strip(html, ALLOWED_IN_VIEWER).match(OLD)).toBeNull();
    }
  });

  it("the file `loupe build` writes", () => {
    const out = join(mkdtempSync(join(tmpdir(), "loupe-rename-")), "o.html");
    const r = spawnSync("node", [cli, "build", fixture, "-o", out], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect((r.stdout + r.stderr).match(OLD)).toBeNull();
    expect(strip(readFileSync(out, "utf8"), ALLOWED_IN_VIEWER).match(OLD)).toBeNull();
  });

  it("--help, no arguments, --version and an unknown command", () => {
    for (const args of [["--help"], [], ["--version"], ["nope"], ["check"], ["add"], ["log"], ["serve"]]) {
      const r = spawnSync("node", [cli, ...args], { encoding: "utf8" });
      expect((r.stdout + r.stderr).match(OLD), args.join(" ") || "(no args)").toBeNull();
    }
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8" }).stdout;
    expect(help).toMatch(/^loupe: /);
    expect(help).toContain("loupe check <file.md>");
  });

  it("the deprecated supdoc alias says the old name only in its one stderr notice", () => {
    const r = spawnSync("node", [join(root, "dist", "supdoc.js"), "--help"], { encoding: "utf8" });
    expect(r.stdout.match(OLD)).toBeNull();
    expect(r.stderr).toBe(ALIAS_NOTICE);
  });

  it("source files: only the alias, the env fallback and the storage migration name it", () => {
    for (const f of readdirSync(join(root, "src")).filter((n) => n.endsWith(".ts"))) {
      const allowed = ALLOWED_IN_SRC[f] ?? [];
      readFileSync(join(root, "src", f), "utf8").split("\n").forEach((line, i) => {
        if (!OLD.test(line)) return;
        OLD.lastIndex = 0;
        expect(allowed.some((a) => a.test(line)), `src/${f}:${i + 1}: ${line.trim().slice(0, 120)}`).toBe(true);
      });
    }
  });

  it("package.json: loupe is the command, supdoc only the alias entry", () => {
    const pkg = readFileSync(join(root, "package.json"), "utf8");
    expect(pkg.match(OLD)).toEqual(["supdoc", "supdoc"]);
    expect(pkg).toContain('"supdoc": "dist/supdoc.js"');
  });
});
