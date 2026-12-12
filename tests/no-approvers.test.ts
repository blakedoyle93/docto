// Review of wave F, 1: an approval stamp carries a person's name (from git user.name or $USER) into every shared
// copy, and nothing said so. share and library now say it, and --no-approvers leaves the name out of the copy (the
// day stays). The source doc is never changed. The built CLI, real output files.
import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { withoutApprovers } from "../src/approval.js";

vi.setConfig({ testTimeout: 60_000 });
const DOC = "---\ntitle: Seat holds\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a audience=po,eng,vis depth=summary status=pending}\nA hold lasts ten minutes.\n\n```\n:::claim{id=x approved_by=\"Dana Lee\"}\n```\n:::\n\n:::risk{id=r1 section=a audience=po,eng,vis depth=summary status=pending}\nHolds may expire early.\n:::\n";
const NOTE = "Approval stamps (approved by NAME on DAY, the name taken from --by, git user.name or $USER) are included in the shared page.";
const all = (dir: string): string => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => readFileSync(join(e.parentPath, e.name), "utf8")).join("\n");

describe("approver names in shared copies", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-noappr-"));
    const run = (...a: string[]) => spawnSync("node", [resolve("dist/cli.js"), ...a], { cwd: dir, encoding: "utf8", timeout: 20000, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z", USER: "robin", GIT_CONFIG_GLOBAL: join(dir, ".none"), GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: dir } });
    writeFileSync(join(dir, "d.md"), DOC);
    expect(run("set", "d.md", "c1,r1", "status=approved", "--by", "Morgan Quill").status).toBe(0);
    return { dir, run, source: readFileSync(join(dir, "d.md"), "utf8") };
  };

  it("share says the stamps are in the page: in what it prints and in README.txt", () => {
    const { dir, run } = setup();
    const r = run("share", "d.md", "-o", "s1");
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.split("\n")).toContain(`${NOTE} Leave the names out with --no-approvers`);
    expect(readFileSync(join(dir, "s1", "README.txt"), "utf8")).toContain(NOTE);
    // Said once, in the doc's status slot under the title (R4-1), not as a stamp on every record.
    expect(readFileSync(join(dir, "s1", "index.html"), "utf8")).toContain('<span class="sl-p">All 2 approved by Morgan Quill, 7 Dec 2026</span>');
    rmSync(dir, { recursive: true, force: true });
  });

  it("share --no-approvers: no file of the copy holds the name, the day stays, the source is untouched", () => {
    const { dir, run, source } = setup();
    const r = run("share", "d.md", "-o", "s2", "--no-approvers");
    expect(r.status, r.stderr).toBe(0);
    expect(all(join(dir, "s2"))).not.toContain("Morgan Quill");
    const page = readFileSync(join(dir, "s2", "index.html"), "utf8");
    expect(page).toContain('<span class="sl-p">All 2 approved, 7 Dec 2026</span>');
    expect(readFileSync(join(dir, "s2", "README.txt"), "utf8")).toContain("Approval stamps in the shared page give the day only: the names were left out (--no-approvers).");
    expect(r.stdout).not.toContain("are included in the shared page");
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(source);
    rmSync(dir, { recursive: true, force: true });
  });

  it("library says the same, and library --no-approvers leaves the name out of every page it writes", () => {
    const { dir, run, source } = setup();
    const withNames = run("library", ".", "-o", "l1");
    expect(withNames.status, withNames.stderr).toBe(0);
    expect(withNames.stdout.split("\n")).toContain(`${NOTE.replace("the shared page", "the library's pages")} Leave the names out with --no-approvers`);
    expect(all(join(dir, "l1"))).toContain("All 2 approved by Morgan Quill, 7 Dec 2026");
    rmSync(join(dir, "l1"), { recursive: true, force: true });
    const without = run("library", ".", "-o", "l2", "--no-approvers");
    expect(without.status, without.stderr).toBe(0);
    const text = all(join(dir, "l2"));
    expect(text).not.toContain("Morgan Quill");
    expect(text).toContain("All 2 approved, 7 Dec 2026");
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(source);
    rmSync(dir, { recursive: true, force: true });
  });

  it("withoutApprovers takes approved_by off record lines only: text in a code fence and every other line stay", () => {
    const src = DOC.replace("status=pending}\nA hold", 'status=approved approved_by="Morgan Quill" approved_on=2026-12-07}\nA hold').replace("status=pending}\nHolds", "status=approved approved_on=2026-12-07 approved_by=robin}\nHolds");
    const out = withoutApprovers(src).split("\n"), was = src.split("\n");
    expect(out.length).toBe(was.length);
    expect(out.filter((l, i) => l !== was[i])).toEqual([
      ":::claim{id=c1 section=a audience=po,eng,vis depth=summary status=approved approved_on=2026-12-07}",
      ":::risk{id=r1 section=a audience=po,eng,vis depth=summary status=approved approved_on=2026-12-07}",
    ]);
    expect(out).toContain(':::claim{id=x approved_by="Dana Lee"}');
    expect(withoutApprovers(DOC)).toBe(DOC);
  });
});
