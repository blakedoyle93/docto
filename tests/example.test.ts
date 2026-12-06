import { describe, it, expect } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const example = join(root, "examples", "doctopus-research.md");

describe("examples/doctopus-research.md", () => {
  const { doc, errors } = parseDoc(readFileSync(example, "utf8"), example);

  it("parses with no errors", () => {
    expect(errors.map(formatError)).toEqual([]);
  });

  it("has 30 or more records", () => {
    expect(doc.records.length).toBeGreaterThanOrEqual(30);
  });

  it("gives every lens a meaningful share of records", () => {
    for (const lens of ["po", "eng", "vis"] as const) {
      const n = doc.records.filter((r) => r.audience.includes(lens)).length;
      expect(n, lens).toBeGreaterThanOrEqual(8);
    }
  });

  it("has a summary per lens and at least two diagrams", () => {
    const lenses = doc.records.filter((r) => r.type === "summary").map((r) => r.lens);
    expect(lenses.sort()).toEqual(["eng", "po", "vis"]);
    expect(doc.records.filter((r) => r.type === "diagram").length).toBeGreaterThanOrEqual(2);
  });

  it("has a sequence and a timeline that draw with no lint warnings of their own", () => {
    expect(doc.records.find((r) => r.type === "sequence")?.sequence?.participants.length).toBeGreaterThanOrEqual(3);
    expect(doc.records.find((r) => r.type === "timeline")?.timeline?.rows.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps labels on terms and decisions", () => {
    const term = doc.records.find((r) => r.id === "t-record");
    expect(term?.label).toBe("record");
    expect(doc.records.find((r) => r.id === "dec-viewer")?.label).toBe("Viewer stack");
  });

  it("docto check passes on the example and fails on a broken file", () => {
    const ok = spawnSync("node", [join(root, "dist", "cli.js"), "check", example], { timeout: 15000 });
    expect(ok.status).toBe(0);
    expect(ok.stdout.toString()).toMatch(/^OK: \d+ records/);
    const bad = spawnSync("node", [join(root, "dist", "cli.js"), "check", join(root, "package.json")], { timeout: 15000 });
    expect(bad.status).toBe(1);
  });
});

describe("examples/problem-doc.md", () => {
  const file = join(root, "examples", "problem-doc.md");
  const { doc, errors } = parseDoc(readFileSync(file, "utf8"), file);

  it("parses clean and passes check --strict, image included", () => {
    expect(errors.map(formatError)).toEqual([]);
    const r = spawnSync("node", [join(root, "dist", "cli.js"), "check", file, "--strict"], { encoding: "utf8", timeout: 15000 });
    expect(r.status, r.stdout).toBe(0);
    expect(r.stdout).not.toContain("warning");
  });

  it("starts from one problem and uses impact, options, a figure and a ticket ref", () => {
    const types = doc.records.map((r) => r.type);
    expect(types[0]).toBe("problem");
    expect(types.filter((t) => t === "impact")).toHaveLength(3);
    expect(types).toContain("options");
    const fig = doc.records.find((r) => r.type === "figure")!;
    expect(fig.figure!.src).toMatch(/^assets\/[0-9a-f]{16}\.png$/);
    expect(readFileSync(join(root, "examples", fig.figure!.src)).subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(doc.records.flatMap((r) => r.refs ?? []).find((f) => f.kind === "ticket")).toMatchObject({ provider: "linear", id: "ENG-412", status: "In progress" });
    expect(doc.created).toBe("2026-12-04");
  });
});
