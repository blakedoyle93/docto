import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const example = join(root, "examples", "living-doc-research.md");

describe("examples/living-doc-research.md", () => {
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

  it("keeps labels on terms and decisions", () => {
    const term = doc.records.find((r) => r.id === "t-record");
    expect(term?.label).toBe("record");
    expect(doc.records.find((r) => r.id === "dec-viewer")?.label).toBe("Viewer stack");
  });

  it("ldoc check passes on the example and fails on a broken file", () => {
    const ok = spawnSync("node", [join(root, "dist", "cli.js"), "check", example]);
    expect(ok.status).toBe(0);
    expect(ok.stdout.toString()).toMatch(/^OK: \d+ records/);
    const bad = spawnSync("node", [join(root, "dist", "cli.js"), "check", join(root, "package.json")]);
    expect(bad.status).toBe(1);
  });
});
