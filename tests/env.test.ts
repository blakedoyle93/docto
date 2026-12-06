import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { answererFromEnv } from "../dist/anthropic.js";
import { envVar } from "../dist/env.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Any other prefix: only DOCTO_* is read.
const OTHER = "OLDNAME";

describe("environment variables: DOCTO_* only", () => {
  it("reads DOCTO_<name>", () => {
    expect(envVar("MODEL", { DOCTO_MODEL: "m1" })).toBe("m1");
    expect(answererFromEnv({ DOCTO_PROVIDER: "claude-cli" })).not.toBeNull();
  });

  it("reads no other prefix", () => {
    expect(envVar("MODEL", { [`${OTHER}_MODEL`]: "m0", MODEL: "m0" })).toBeUndefined();
    expect(answererFromEnv({ [`${OTHER}_PROVIDER`]: "claude-cli" })).toBeNull();
  });

  it("is undefined when unset", () => {
    expect(envVar("MODEL", {})).toBeUndefined();
  });
});

describe("environment variables through the CLI", () => {
  const log = (env: Record<string, string>) => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-env-")), "d.md");
    copyFileSync(join(root, "examples", "decision-trail.md"), f);
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^DOCTO_/.test(k)));
    return spawnSync("node", [join(root, "dist", "cli.js"), "log", f, "--text", "Pilot starts Monday.", "--by", "Tess", "--dry-run"], { encoding: "utf8", timeout: 15000, env: { ...clean, ...env } });
  };

  it("DOCTO_NOW pins the date and prints nothing on stderr", () => {
    const r = log({ DOCTO_NOW: "2031-03-04T12:00:00" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("2031-03-04");
    expect(r.stderr).toBe("");
  });

  it("a NOW under any other prefix is ignored", () => {
    const r = log({ [`${OTHER}_NOW`]: "2031-03-04T12:00:00" });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain("2031-03-04");
    expect(r.stderr).toBe("");
  });
});
