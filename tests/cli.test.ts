import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

describe("loupe cli", () => {
  it("prints help", () => {
    const out = execFileSync("node", [cli, "--help"]).toString();
    expect(out).toContain("loupe: store research");
  });

  it("prints version", () => {
    const out = execFileSync("node", [cli, "--version"]).toString();
    expect(out.trim()).toBe("0.0.1");
  });

  it("exits non-zero on an unknown command", () => {
    const r = spawnSync("node", [cli, "nope"], { timeout: 15000 });
    expect(r.status).toBe(1);
    expect(r.stderr.toString()).toContain("Unknown command: nope");
  });

  it("has one command name and no alias", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.bin).toEqual({ loupe: "dist/cli.js" });
    expect(pkg.name).toBe("@loupe-docs/loupe");
    expect(pkg.private).toBe(true);
  });
});
