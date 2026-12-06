import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { answererFromEnv } from "../dist/anthropic.js";
import { envVar, resetEnvWarning } from "../dist/env.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOTICE = /^SUPDOC_\w+ is deprecated: SUPDOC_\* environment variables are now LOUPE_\*\. Set LOUPE_\w+ instead\.\n$/;

describe("environment variables: LOUPE_* with the old SUPDOC_* as a fallback", () => {
  let err: string[];
  beforeEach(() => {
    err = [];
    resetEnvWarning();
    vi.spyOn(process.stderr, "write").mockImplementation((s) => { err.push(String(s)); return true; });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("reads the new name with no notice", () => {
    expect(envVar("MODEL", { LOUPE_MODEL: "m1" })).toBe("m1");
    expect(answererFromEnv({ LOUPE_PROVIDER: "claude-cli" })).not.toBeNull();
    expect(err).toEqual([]);
  });

  it("still reads the old name, with one deprecation line per process", () => {
    expect(envVar("MODEL", { SUPDOC_MODEL: "m0" })).toBe("m0");
    expect(envVar("MODEL", { SUPDOC_MODEL: "m0" })).toBe("m0");
    expect(answererFromEnv({ SUPDOC_PROVIDER: "claude-cli" })).not.toBeNull();
    expect(answererFromEnv({ SUPDOC_OPENAI_BASE_URL: "http://x/v1", SUPDOC_MODEL: "m" })).not.toBeNull();
    expect(err).toHaveLength(1);
    expect(err[0]).toMatch(NOTICE);
    expect(err[0]).toContain("Set LOUPE_MODEL instead");
  });

  it("prefers the new name when both are set, with no notice", () => {
    expect(envVar("MODEL", { LOUPE_MODEL: "new", SUPDOC_MODEL: "old" })).toBe("new");
    expect(err).toEqual([]);
  });

  it("is undefined when neither is set", () => {
    expect(envVar("MODEL", {})).toBeUndefined();
    expect(err).toEqual([]);
  });
});

describe("environment variables through the CLI", () => {
  const log = (env: Record<string, string>) => {
    const f = join(mkdtempSync(join(tmpdir(), "loupe-env-")), "d.md");
    copyFileSync(join(root, "examples", "decision-trail.md"), f);
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SUPDOC|LOUPE)_/.test(k)));
    return spawnSync("node", [join(root, "dist", "cli.js"), "log", f, "--text", "Pilot starts Monday.", "--by", "Tess", "--dry-run"], { encoding: "utf8", env: { ...clean, ...env } });
  };

  it("LOUPE_NOW pins the date and prints no notice", () => {
    const r = log({ LOUPE_NOW: "2031-03-04T12:00:00" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("2031-03-04");
    expect(r.stderr).not.toMatch(/deprecated/);
  });

  it("SUPDOC_NOW still pins the date and prints the notice exactly once", () => {
    const r = log({ SUPDOC_NOW: "2031-03-04T12:00:00" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("2031-03-04");
    expect(r.stderr.match(/deprecated/g)).toHaveLength(1);
    expect(r.stderr).toMatch(/^SUPDOC_NOW is deprecated: .*Set LOUPE_NOW instead\.$/m);
  });
});
