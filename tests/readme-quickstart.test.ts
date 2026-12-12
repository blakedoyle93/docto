// RETEST N2/N4: the README did not take a new author from nothing to an approved, built doc. Its quickstart now does,
// and this test runs it: every fenced `sh` block in README.md whose first line is "# test" is run, in order, in one
// empty folder, with `docto` on the PATH being the built CLI. A command the README shows that stops working fails here.
import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { delimiter, dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { CMD } from "../src/brand.js";

vi.setConfig({ testTimeout: 60_000 });
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readme = readFileSync(join(root, "README.md"), "utf8");

/** The fenced sh blocks marked for testing, without the mark. */
function testBlocks(md: string): string[] {
  const out: string[] = [];
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== "```sh") continue;
    let j = i + 1;
    while (j < lines.length && lines[j] !== "```") j++;
    if (lines[i + 1]?.trim() === "# test") out.push(lines.slice(i + 2, j).join("\n"));
    i = j;
  }
  return out;
}

describe("the README quickstart, run as written", () => {
  const blocks = testBlocks(readme);
  it("has the steps a new author needs: new, add, approve, check, build", () => {
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    const all = blocks.join("\n");
    for (const step of [`${CMD} new `, `${CMD} add problem `, `${CMD} add claim `, `${CMD} add evidence `, `${CMD} add decision `, `${CMD} approve holds.md --all-pending`, `${CMD} check holds.md --strict`, `${CMD} build holds.md`, `${CMD} library `, `${CMD} share holds.md`]) expect(all, step).toContain(step);
  });

  it("every marked block runs clean in an empty folder, and leaves an approved doc that checks and a built page", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-readme-"));
    const bin = join(dir, ".bin");
    mkdirSync(bin);
    writeFileSync(join(bin, CMD), `#!/bin/sh\nexec "${process.execPath}" "${join(root, "dist", "cli.js")}" "$@"\n`);
    chmodSync(join(bin, CMD), 0o755);
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, USER: "robin", GIT_CONFIG_GLOBAL: join(dir, ".none"), GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: dir };
    const said: string[] = [];
    for (const [n, block] of blocks.entries()) {
      const r = spawnSync("sh", ["-e", "-c", block], { cwd: dir, env, encoding: "utf8", timeout: 30_000 });
      expect([n, r.status, block.includes("--print-command") ? "" : r.stderr], block).toEqual([n, 0, ""]);
      said.push(r.stdout);
      // The README says to run the printed line yourself: the test is that person (its words are all quoted, so it is one command).
      if (block.includes("--print-command")) {
        const line = r.stdout.trim().split("\n").pop() as string;
        expect(line).toMatch(/^docto approve holds\.md --all-pending --base [0-9a-f]{40} --yes$/);
        const a = spawnSync("sh", ["-e", "-c", line], { cwd: dir, env, encoding: "utf8", timeout: 30_000 });
        expect([a.status, a.stderr]).toEqual([0, ""]);
      }
    }
    const { doc, errors } = parseDoc(readFileSync(join(dir, "holds.md"), "utf8"), "holds.md");
    expect(errors).toEqual([]);
    expect(doc.records.map((r) => r.type).sort()).toEqual(["claim", "decision", "evidence", "evidence", "problem"]);
    for (const r of doc.records) expect([r.id, r.status, r.extra.approved_by], r.id).toEqual([r.id, "approved", "robin"]);
    expect(existsSync(join(dir, "out", "holds.html"))).toBe(true);
    // The library and share one-liners, on the doc the quickstart made: approvals with their names do not trouble either.
    expect(readFileSync(join(dir, "out", "library", "index.html"), "utf8")).toContain("Seat holds expire early");
    for (const f of ["index.html", "reviews-export.json", "README.txt"]) expect(existsSync(join(dir, "out", "share", "holds", f)), f).toBe(true);
    expect(readFileSync(join(dir, "out", "share", "holds", "index.html"), "utf8")).toMatch(/<span class="sl-p">All \d+ approved by robin, \d+ [A-Z][a-z]{2} \d{4}<\/span>/); // R4-1: the reader page says the approver once, in the status slot
    // Before approving, the README's own build tells the author how; the README says what that line means.
    expect(said.join("\n")).toContain(`Everything here is pending review. Approve with \`${CMD} approve holds.md --all-pending\``);
    expect(readme).toContain("Everything here is pending review");
    rmSync(dir, { recursive: true, force: true });
  });

  it("the commands that keep running (serve) are shown but not marked for the test", () => {
    for (const b of blocks) expect(b).not.toMatch(/\bserve\b|--guided/);
    expect(readme).toContain(`${CMD} serve holds.md --author`);
  });

  it("leads with the agent: setup, then a plain sentence to the agent, before the CLI by hand", () => {
    const setup = readme.indexOf(`${CMD} setup claude docs/`);
    const byHand = readme.indexOf("<summary><b>Without an agent");
    expect(setup).toBeGreaterThan(0);
    expect(byHand).toBeGreaterThan(setup);
    expect(readme.slice(setup, byHand)).toMatch(/Start a docto doc on/);
    expect(readme.indexOf("```sh\n# test")).toBeGreaterThan(byHand);
  });
});
