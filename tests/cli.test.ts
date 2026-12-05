import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

describe("ldoc cli", () => {
  it("prints help", () => {
    const out = execFileSync("node", [cli, "--help"]).toString();
    expect(out).toContain("ldoc: living doc tool");
  });

  it("prints version", () => {
    const out = execFileSync("node", [cli, "--version"]).toString();
    expect(out.trim()).toBe("0.0.1");
  });

  it("exits non-zero on an unknown command", () => {
    const r = spawnSync("node", [cli, "nope"]);
    expect(r.status).toBe(1);
    expect(r.stderr.toString()).toContain("Unknown command: nope");
  });
});
