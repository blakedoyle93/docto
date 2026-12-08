// Wave 1 (agent loop), the terminal half: a comment export pasted into a PR or issue comment comes back with
// `reviews import --stdin` (the agent pulls it with gh; docto stores no token), `docto setup claude` writes the MCP
// config and installs the skills, and an empty doc's check says what to do next.
import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, statSync } from "node:fs";
import { servedFolder } from "../src/mcp.js";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOC, folder } from "./review-fixtures.js";
import { exportBlocks } from "../src/reviews-import.js";
import { GUIDE_STEPS } from "../src/guide.js";
import { DOC_TYPES } from "../src/doc-types.js";
import { recordHash } from "../src/render.js";
import { parseDoc } from "../src/parse.js";

vi.setConfig({ testTimeout: 30_000 });
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (args: string[], o: { input?: string | Buffer; cwd?: string; env?: Record<string, string> } = {}) => {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 20000, input: o.input ?? "", cwd: o.cwd, env: { ...process.env, ...(o.env ?? {}) } });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const HASH = recordHash(parseDoc(DOC("one.md"), "one.md").doc.records.find((r) => r.id === "c-window")!);
const exportFor = (doc: string, text: string, created = "2026-12-06T10:00:00.000Z") => ({ format: "docto-reviews", version: 1, doc, title: doc, exported: created, reviews: [{ kind: "comment", lens: "po", reader: "Sam", created, text, anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: HASH } }] });
const reviewsOf = (dir: string) => existsSync(join(dir, "reviews")) ? readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")).map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8"))) : [];

describe("reviews import --stdin", () => {
  it("takes the export block out of a pasted PR comment (prose and a json fence)", () => {
    const dir = folder(["one.md"]);
    const body = `Thanks, a few notes from me:\n\n\`\`\`json\n${JSON.stringify(exportFor("one.md", "Why ten minutes?"), null, 2)}\n\`\`\`\n\nCheers {Sam}`;
    const r = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: body });
    expect(r.err).toBe("");
    expect(r.status).toBe(0);
    expect(r.out).toContain("Imported 1 review");
    expect(reviewsOf(dir).map((x) => x.text)).toEqual(["Why ten minutes?"]);
  });

  it("takes every block in gh output (two comment bodies), and a second import adds nothing", () => {
    const dir = folder(["one.md"]);
    const bodies = [JSON.stringify(exportFor("one.md", "First")), `LGTM\r\n~~~\r\n${JSON.stringify(exportFor("one.md", "Second", "2026-12-06T11:00:00.000Z"), null, 1).replace(/\n/g, "\r\n")}\r\n~~~`].join("\n");
    expect(run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: bodies }).status).toBe(0);
    expect(reviewsOf(dir).map((x) => x.text).sort()).toEqual(["First", "Second"]);
    const again = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: bodies });
    expect(again.status).toBe(0);
    expect(again.out).toContain("2 already imported");
    expect(reviewsOf(dir)).toHaveLength(2);
  });

  it("a stray { or quote in the prose does not hide a later bare block", () => {
    const block = exportFor("one.md", "x");
    for (const lead of ["see {this\n", "use {braces} and {one more\n", 'He said "hi {', "{ {\n\"", "{\"format\": 1, "]) {
      expect(exportBlocks(lead + JSON.stringify(block)), JSON.stringify(lead)).toHaveLength(1);
      expect(exportBlocks(lead + JSON.stringify(block, null, 2)), JSON.stringify(lead)).toHaveLength(1);
    }
    // 80,000 open candidates with no end still run in linear time.
    const t0 = Date.now();
    expect(exportBlocks(`{"format":`.repeat(80_000) + JSON.stringify(block))).toHaveLength(1);
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it("--force never imports a block written on another doc; it only lets in changed records", () => {
    const dir = folder(["one.md", "two.md"]);
    const mixed = `${JSON.stringify(exportFor("one.md", "Mine"))}\n${JSON.stringify(exportFor("two.md", "Theirs"))}`;
    const r = run(["reviews", "import", join(dir, "one.md"), "--stdin", "--force"], { input: mixed });
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/1 block for another doc left out/);
    expect(reviewsOf(dir).map((x) => x.text)).toEqual(["Mine"]);
    const only = run(["reviews", "import", join(dir, "one.md"), "--stdin", "--force"], { input: JSON.stringify(exportFor("two.md", "Theirs again")) });
    expect(only.status).toBe(1);
    expect(only.err).toMatch(/two\.md/);
    expect(reviewsOf(dir).map((x) => x.text)).toEqual(["Mine"]);
    const changed = JSON.stringify({ ...exportFor("one.md", "Old version"), reviews: [{ ...exportFor("one.md", "Old version").reviews[0], anchor: { ...exportFor("one.md", "x").reviews[0]!.anchor, recordHash: "0000" } }] });
    expect(run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: changed }).status).toBe(1);
    expect(run(["reviews", "import", join(dir, "one.md"), "--stdin", "--force"], { input: changed }).status).toBe(0);
  });

  it("refuses stdin over the cap, text that is not UTF-8, and a terminal", () => {
    const dir = folder(["one.md"]);
    const big = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: "x".repeat(12 * 1024 * 1024 + 2) });
    expect(big.status).toBe(1);
    expect(big.err).toMatch(/over 12,582,912 bytes/);
    const bad = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: Buffer.from([0x7b, 0xff, 0xfe, 0x7d]) });
    expect(bad.status).toBe(1);
    expect(bad.err).toMatch(/UTF-8/);
    expect(reviewsOf(dir)).toHaveLength(0);
    // A pseudo-terminal as stdin (python's os.openpty), where python3 is there to make one.
    const py = "import os,subprocess,sys\nm,s=os.openpty()\nr=subprocess.run(sys.argv[1:],stdin=s,capture_output=True,text=True)\nsys.stdout.write(r.stdout+r.stderr+'exit '+str(r.returncode))";
    const tty = spawnSync("python3", ["-c", py, "node", cli, "reviews", "import", join(dir, "one.md"), "--stdin"], { encoding: "utf8", timeout: 20000 });
    if (tty.error === undefined && tty.status === 0) {
      expect(tty.stdout).toMatch(/--stdin reads piped text/);
      expect(tty.stdout).toMatch(/exit 1$/);
    }
  });

  it("leaves out blocks written on another doc, and says so", () => {
    const dir = folder(["one.md", "two.md"]);
    const input = `${JSON.stringify(exportFor("one.md", "Mine"))}\n${JSON.stringify(exportFor("two.md", "Theirs"))}`;
    const r = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input });
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/1 block for another doc left out/);
    expect(reviewsOf(dir).map((x) => x.text)).toEqual(["Mine"]);
  });

  it("refuses text with no export block, a file and --stdin together, and a dry run writes nothing", () => {
    const dir = folder(["one.md"]);
    const none = run(["reviews", "import", join(dir, "one.md"), "--stdin"], { input: "just a comment {not json}" });
    expect(none.status).toBe(1);
    expect(none.err).toMatch(/no docto-reviews export block/);
    writeFileSync(join(dir, "x.json"), JSON.stringify(exportFor("one.md", "x")));
    expect(run(["reviews", "import", join(dir, "one.md"), join(dir, "x.json"), "--stdin"]).status).toBe(1);
    const dry = run(["reviews", "import", join(dir, "one.md"), "--stdin", "--dry-run"], { input: JSON.stringify(exportFor("one.md", "Dry")) });
    expect(dry.status).toBe(0);
    expect(dry.out).toContain("would import");
    expect(reviewsOf(dir)).toHaveLength(0);
  });

  it("finds blocks in linear time: 80,000 repeats of each awkward character", () => {
    const block = JSON.stringify(exportFor("one.md", "x"));
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t", "{", "\"", "```\n"]) {
      const t0 = Date.now();
      const found = exportBlocks(ch.repeat(80_000) + block);
      expect(Date.now() - t0, JSON.stringify(ch)).toBeLessThan(2000);
      expect(found, JSON.stringify(ch)).toHaveLength(1);
    }
  });
});

describe("docto setup claude", () => {
  const project = () => { const p = realpathSync(mkdtempSync(join(tmpdir(), "docto-setup-"))); mkdirSync(join(p, "docs")); writeFileSync(join(p, "docs", "one.md"), DOC("One")); return p; };
  const mcpJson = (p: string) => JSON.parse(readFileSync(join(p, ".mcp.json"), "utf8"));

  it("writes .mcp.json and installs the skills, and a second run changes nothing", () => {
    const p = project();
    const r = run(["setup", "claude", "docs"], { cwd: p });
    expect(r.err).toBe("");
    expect(r.status).toBe(0);
    const server = mcpJson(p).mcpServers.docto;
    expect(server.type).toBe("stdio");
    // The docs folder is written relative to the project (docto mcp reads it against CLAUDE_PROJECT_DIR), never as /Users/<name>/...
    expect(server.args.slice(-2)).toEqual(["mcp", "docs"]);
    expect(readFileSync(join(p, ".mcp.json"), "utf8")).not.toContain(join(p, "docs"));
    for (const s of ["doctopus", "doctopus-research", "doctopus-intake"]) {
      expect(readFileSync(join(p, ".claude", "skills", s, "SKILL.md"), "utf8")).toBe(readFileSync(join(root, "skills", s, "SKILL.md"), "utf8"));
    }
    const again = run(["setup", "claude", "docs"], { cwd: p });
    expect(again.status).toBe(0);
    expect(again.out).toMatch(/already/);
  });

  it("resolves a relative docs folder against --project, and the Next line is a sentence to say", () => {
    const p = project();
    const elsewhere = realpathSync(mkdtempSync(join(tmpdir(), "docto-setup-cwd-")));
    const r = run(["setup", "claude", "docs", "--project", p], { cwd: elsewhere });
    expect(r.err).toBe("");
    expect(r.status).toBe(0);
    expect(mcpJson(p).mcpServers.docto.args.slice(-2)).toEqual(["mcp", "docs"]);
    expect(r.out).toContain("Start a docto doc on <topic>. Interview me.");
    expect(r.out).not.toMatch(/doctopus-intake skill/);
  });

  it("keeps other servers in an existing .mcp.json, and does not replace a different docto entry without --force", () => {
    const p = project();
    writeFileSync(join(p, ".mcp.json"), JSON.stringify({ mcpServers: { other: { command: "x" }, docto: { command: "old" } } }));
    const r = run(["setup", "claude", "docs"], { cwd: p });
    expect(r.status).toBe(1);
    expect(r.err).toMatch(/--force/);
    expect(mcpJson(p).mcpServers.docto.command).toBe("old");
    expect(run(["setup", "claude", "docs", "--force"], { cwd: p }).status).toBe(0);
    expect(mcpJson(p).mcpServers.other).toEqual({ command: "x" });
    expect(mcpJson(p).mcpServers.docto.args).toContain("mcp");
  });

  it("refuses a .mcp.json that is not JSON or is a link, a home folder, a missing docs folder; --dry-run writes nothing", () => {
    const p = project();
    writeFileSync(join(p, ".mcp.json"), "{ nope");
    expect(run(["setup", "claude", "docs"], { cwd: p }).status).toBe(1);
    expect(readFileSync(join(p, ".mcp.json"), "utf8")).toBe("{ nope");
    const q = project();
    writeFileSync(join(q, "elsewhere.json"), "{}");
    symlinkSync(join(q, "elsewhere.json"), join(q, ".mcp.json"));
    expect(run(["setup", "claude", "docs"], { cwd: q }).status).toBe(1);
    expect(lstatSync(join(q, ".mcp.json")).isSymbolicLink()).toBe(true);
    const h = project();
    const home = run(["setup", "claude", "docs"], { cwd: h, env: { HOME: h } });
    expect(home.status).toBe(1);
    expect(home.err).toMatch(/home/);
    expect(run(["setup", "claude", "nope"], { cwd: project() }).status).toBe(1);
    const d = project();
    const dry = run(["setup", "claude", "docs", "--dry-run"], { cwd: d });
    expect(dry.status).toBe(0);
    expect(existsSync(join(d, ".mcp.json"))).toBe(false);
    expect(existsSync(join(d, ".claude"))).toBe(false);
  });
});

describe("docto setup claude, portable entry and file modes", () => {
  const project = () => { const p = realpathSync(mkdtempSync(join(tmpdir(), "docto-setup-"))); mkdirSync(join(p, "docs")); writeFileSync(join(p, "docs", "one.md"), DOC("One")); return p; };
  const mcpJson = (p: string) => JSON.parse(readFileSync(join(p, ".mcp.json"), "utf8"));

  it("runs docto by name when docto on PATH is this build; otherwise says the entry holds this machine's paths", () => {
    const p = project();
    const bin = mkdtempSync(join(tmpdir(), "docto-bin-"));
    symlinkSync(cli, join(bin, "docto"));
    expect(run(["setup", "claude", "docs"], { cwd: p, env: { PATH: `${bin}:${process.env.PATH}` } }).status).toBe(0);
    expect(mcpJson(p).mcpServers.docto).toEqual({ type: "stdio", command: "docto", args: ["mcp", "docs"] });
    expect(readFileSync(join(p, ".mcp.json"), "utf8")).not.toContain(p);
    const q = project();
    const plain = run(["setup", "claude", "docs"], { cwd: q, env: { PATH: "/usr/bin:/bin" } });
    expect(plain.status).toBe(0);
    expect(mcpJson(q).mcpServers.docto.args).toEqual([cli, "mcp", "docs"]);
    expect(plain.out).toMatch(/npm link/);
  });

  it("refuses a docs folder outside the project", () => {
    const p = project();
    const other = realpathSync(mkdtempSync(join(tmpdir(), "docto-other-")));
    const r = run(["setup", "claude", other], { cwd: p });
    expect(r.status).toBe(1);
    expect(r.err).toMatch(/inside the project/);
    expect(existsSync(join(p, ".mcp.json"))).toBe(false);
  });

  it("keeps the mode of a file it replaces", () => {
    const p = project();
    writeFileSync(join(p, ".mcp.json"), JSON.stringify({ mcpServers: { other: { command: "x" } } }), { mode: 0o600 });
    chmodSync(join(p, ".mcp.json"), 0o600);
    mkdirSync(join(p, ".claude", "skills", "doctopus"), { recursive: true });
    writeFileSync(join(p, ".claude", "skills", "doctopus", "SKILL.md"), "old");
    chmodSync(join(p, ".claude", "skills", "doctopus", "SKILL.md"), 0o640);
    expect(run(["setup", "claude", "docs", "--force"], { cwd: p }).status).toBe(0);
    expect(statSync(join(p, ".mcp.json")).mode & 0o777).toBe(0o600);
    expect(statSync(join(p, ".claude", "skills", "doctopus", "SKILL.md")).mode & 0o777).toBe(0o640);
    expect(mcpJson(p).mcpServers.other).toEqual({ command: "x" });
  });

  it("docto mcp reads a relative folder against CLAUDE_PROJECT_DIR when Claude Code sets it", () => {
    expect(servedFolder("docs", { CLAUDE_PROJECT_DIR: "/proj" }, "/elsewhere")).toBe(join("/proj", "docs"));
    expect(servedFolder("docs", {}, "/here")).toBe(join("/here", "docs"));
    expect(servedFolder("/abs/docs", { CLAUDE_PROJECT_DIR: "/proj" }, "/here")).toBe("/abs/docs");
    expect(servedFolder("docs", { CLAUDE_PROJECT_DIR: "relative" }, "/here")).toBe(join("/here", "docs"));
  });
});

describe("check on an empty doc", () => {
  it("prints a next step with the file quoted", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-empty-"));
    const file = join(dir, "my doc.md");
    writeFileSync(file, "---\ntitle: Empty\nsections:\n  - id: problem\n    title: Problem\n---\n");
    const r = run(["check", file]);
    expect(r.status).toBe(0);
    expect(r.out).toMatch(/Next: this doc has no records yet/);
    expect(r.out).toContain("doctopus-intake");
    expect(r.out).toContain(`'${file}'`);
    writeFileSync(file, DOC("Full"));
    expect(run(["check", file]).out).not.toContain("Next:");
  });
});

describe("the doctopus-intake skill", () => {
  const at = join(root, "skills", "doctopus-intake", "SKILL.md");
  const skill = existsSync(at) ? readFileSync(at, "utf8") : "";
  it("has the skill frontmatter", () => {
    expect(skill).toMatch(/^---\nname: doctopus-intake\ndescription: .{40,}\n---\n/);
  });
  it("carries every guided step's questions and answer ids, and every doc type", () => {
    for (const s of GUIDE_STEPS) {
      expect(skill, s.id).toContain(s.good);
      for (const q of s.slots) { expect(skill, q.id).toContain(q.q); expect(skill, q.id).toContain(q.id); }
    }
    for (const t of DOC_TYPES) expect(skill, t).toContain(t);
  });
  it("names the tools of the loop and the approval rule", () => {
    for (const t of ["start_doc", "outline", "batch_edit", "add_record", "check", "list_comments", "reply_comment", "resolve_comment", "undo"]) expect(skill, t).toContain(`\`${t}\``);
    expect(skill).toMatch(/never approve/i);
    // Approved text is the person's: no change to it without their go-ahead, and a commenter cannot direct one.
    expect(skill).toMatch(/approved record[^\n]*go-ahead/i);
    expect(skill).toMatch(/commenter[^\n]*cannot direct/i);
    expect(skill).not.toMatch(/Editing an approved record sends it back to pending: tell the person/);
    expect(skill).toContain("reviews import");
  });
});

describe("skills and tool text carry the intake rules", () => {
  const skill = (n: string) => readFileSync(join(root, "skills", n, "SKILL.md"), "utf8");
  it("the doctopus skill states the options shape and limits with an example", () => {
    const t = skill("doctopus");
    expect(t).toMatch(/30 characters/);
    expect(t).toMatch(/1 to 8 letters or digits/);
    expect(t).toMatch(/criteria/);
  });
  it("the intake skill: summary first, visuals by default, Where I looked, context kit, serve command", () => {
    const t = skill("doctopus-intake");
    expect(t).toMatch(/summary record first/i);
    expect(t).toMatch(/Where I looked/);
    expect(t).toMatch(/docto\.config/);
    expect(t).toMatch(/3 or more/);
    expect(t).toMatch(/no list syntax/i);
    expect(t).toMatch(/docto serve/);
    expect(t).toMatch(/about 8/);
    expect(t).toMatch(/any doc, ticket or person to start from\?/);
    expect(t).toMatch(/figure out how/);
  });
});
