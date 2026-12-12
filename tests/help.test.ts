// RETEST N3: `docto set --help` printed "unknown flag --help" and `docto --help` was one wall. Every command now
// answers --help (and `docto help <command>`) with its own usage, flags, examples and exit codes.
import { describe, it, expect, vi } from "vitest";
import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ADD_FLAGS, ADD_REQUIRED, COMMANDS, GROUPS, commandHelp, overview } from "../src/help.js";
import { settableHelp } from "../src/edit.js";

vi.setConfig({ testTimeout: 30_000 });
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (cwd: string, ...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000, cwd });
// Async twin of run, so the every-command test can start all its CLIs at once (about 60 node starts in a row ran
// past the 30 s budget under full-suite load).
const runAsync = (cwd: string, ...args: string[]) =>
  new Promise<{ status: number | null; stdout: string; stderr: string }>((done) => {
    execFile("node", [cli, ...args], { encoding: "utf8", timeout: 15000, cwd }, (err, stdout, stderr) =>
      done({ status: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout, stderr }));
  });
const DOC = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a status=pending}\nOne.\n:::\n";

describe("per-command help", () => {
  it("replays N3: docto set --help prints set's usage and the keys per record type, exit 0, nothing on stderr", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-help-"));
    const r = run(dir, "set", "--help");
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    const lines = r.stdout.split("\n");
    expect(lines[0]).toBe("docto set: change fields of records that are already in the doc");
    for (const head of ["Usage:", "Flags:", "Examples:", "Exit codes:", "Keys, by record type:"]) expect(lines, head).toContain(head);
    // The same table set itself refuses from (wave D), every line of it.
    for (const l of settableHelp()) expect(lines).toContain(`  ${l}`);
    expect(lines).toContain("  docto set <file.md> --all-pending key=value");
    rmSync(dir, { recursive: true, force: true });
  });

  it("every command answers --help and `help <command>` with the same text: usage, examples, exit codes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-help-"));
    expect(COMMANDS.map((c) => c.name)).toEqual(expect.arrayContaining(["new", "serve", "build", "check", "graph", "add", "log", "set", "edit", "move", "rename-id", "delete", "set-doc", "undo", "rename-section", "delete-section", "reviews", "library", "share", "help"]));
    const outs = await Promise.all(COMMANDS.map((c) => Promise.all([runAsync(dir, c.name, "--help"), runAsync(dir, "help", c.name)])));
    for (const [i, c] of COMMANDS.entries()) {
      const [a, b] = outs[i];
      expect([c.name, a.status, a.stderr]).toEqual([c.name, 0, ""]);
      expect(b.stdout, c.name).toBe(a.stdout);
      expect(a.stdout.split("\n")[0], c.name).toBe(`docto ${c.name}: ${c.summary}`);
      for (const head of ["Usage:", "Examples:", "Exit codes:"]) expect(a.stdout.split("\n"), `${c.name} ${head}`).toContain(head);
      // What the page says is what the function says.
      expect(a.stdout).toBe(commandHelp(c.name, [], readHelp())!);
    }
    expect(readdirSync(dir)).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  it("--help after other arguments is still help, and nothing is read or written", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-help-"));
    writeFileSync(join(dir, "d.md"), DOC);
    for (const args of [["set", "d.md", "c1", "status=approved", "--help"], ["delete", "d.md", "c1", "--help"], ["add", "claim", "d.md", "--section", "a", "--text", "x", "--help"], ["new", "n.md", "--title", "N", "--help"], ["set", "-h"]]) {
      const r = run(dir, ...args);
      expect([args.join(" "), r.status, r.stderr]).toEqual([args.join(" "), 0, ""]);
      expect(r.stdout.split("\n")).toContain("Usage:");
    }
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(DOC);
    expect(readdirSync(dir)).toEqual(["d.md"]);
    rmSync(dir, { recursive: true, force: true });
  });

  it("add --help lists every record type, and add <type> --help lists that type's flags with the required ones marked", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-help-"));
    const top = run(dir, "add", "--help").stdout.split("\n");
    for (const kind of Object.keys(ADD_FLAGS)) {
      expect(top.some((l) => l.startsWith(`  ${kind} `)), kind).toBe(true);
      const r = run(dir, "add", kind, "--help");
      expect([kind, r.status, r.stderr]).toEqual([kind, 0, ""]);
      const lines = r.stdout.split("\n");
      expect(lines[0]!.startsWith(`docto add ${kind}: `), kind).toBe(true);
      const flagsAt = lines.indexOf("Flags:");
      const flagLines = lines.slice(flagsAt + 1, lines.indexOf("", flagsAt));
      const named = flagLines.map((l) => /^ {2}--([a-z-]+)/.exec(l)?.[1]);
      for (const f of ADD_FLAGS[kind]!) expect(named, `${kind} --${f}`).toContain(f);
      for (const f of ADD_REQUIRED[kind]!) expect(flagLines.find((l) => l.startsWith(`  --${f} `)), `${kind} --${f}`).toMatch(/\(required\)/);
      expect(run(dir, "help", "add", kind).stdout).toBe(r.stdout);
    }
    // The flags add refuses and the flags the help lists are one table: a flag the help names is taken.
    writeFileSync(join(dir, "d.md"), DOC);
    const made = run(dir, "add", "impact", "d.md", "--section", "a", "--who", "Buyers", "--count", "3", "--unit", "orders", "--dry-run");
    expect(made.status, made.stderr).toBe(0);
    expect(run(dir, "add", "nope", "--help").status).toBe(1);
    rmSync(dir, { recursive: true, force: true });
  });

  it("docto --help opens with the commands in groups, each with one line, before the full reference", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-help-"));
    const out = run(dir, "--help").stdout;
    expect(out.startsWith(overview())).toBe(true);
    const head = overview().split("\n");
    for (const g of GROUPS) expect(head.includes(`${g}:`), g).toBe(COMMANDS.some((c) => c.group === g));
    for (const c of COMMANDS) expect(head.some((l) => l.startsWith(`  docto ${c.name} `) && l.endsWith(c.summary)), c.name).toBe(true);
    expect(head).toContain("  docto <command> --help   That command's usage, flags, examples and exit codes");
    // `docto help` with no command is the same page as --help; an unknown one is refused with the list.
    expect(run(dir, "help").stdout).toBe(out);
    const bad = run(dir, "help", "nope");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toBe(`docto has no command "nope". Commands: ${COMMANDS.map((c) => c.name).join(", ")}\n`);
    rmSync(dir, { recursive: true, force: true });
  });
});

/** The full reference, as --help prints it after the overview. */
let reference: string | undefined;
function readHelp(): string {
  reference ??= spawnSync("node", [cli, "--help"], { encoding: "utf8" }).stdout.slice(overview().length);
  return reference;
}
