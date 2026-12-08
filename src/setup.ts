// Getting an agent going on a doc: the next step an empty doc's check prints, and `docto setup claude`, which writes
// the MCP config and installs the skills into a project. Local files only: no network, no keys, no credentials.
import { randomBytes } from "node:crypto";
import { closeSync, constants, existsSync, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { CMD } from "./brand.js";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";
import { isPlaceholder, plainMsg, type Doc } from "./records.js";

/** One word of a command line, quoted for a POSIX shell when it needs it. Text from a doc never goes into a line unquoted. */
export const shellWord = (w: string): string => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`);

/** The skill that guides an agent through gathering sources and writing a doc. */
export const INTAKE_SKILL = `${CMD}pus-intake`;

/**
 * What to do next with a doc that has nothing written in it yet (no records, or only template placeholders), or null.
 * `person`: a line for the terminal, with a command to run (every doc-derived word quoted). `agent`: a line for a tool answer.
 */
export function emptyDocNext(doc: Doc, who: "person" | "agent", file = "doc.md"): string | null {
  const real = doc.records.filter((r) => !isPlaceholder(r));
  if (real.length > 0) return null;
  const only = doc.records.length > 0 ? "only template placeholders" : "no records yet";
  if (who === "agent") {
    return `This doc has ${only}. Follow the ${INTAKE_SKILL} skill: ask the person what is missing for each record type, gather their sources, write pending records (batch_edit or add_record), run check again, then tell them the gaps. Never approve.`;
  }
  const section = doc.sections[0]?.id;
  const add = section ? `${CMD} add claim ${shellWord(file)} --section ${shellWord(section)} --text '...'` : `${CMD} add section ${shellWord(file)} --id problem --title Problem`;
  return `Next: this doc has ${only}. Ask your agent to fill it with the ${INTAKE_SKILL} skill (${CMD} setup claude <docs-folder> installs it and the MCP server), or write the first record yourself: ${plainMsg(add)}`;
}

// ---- `docto setup claude` ----

/** The skills folder that ships with this build (beside dist/). */
const SKILLS_DIR = fileURLToPath(new URL("../skills/", import.meta.url));
/** This build's entry point: what the MCP config runs. */
const CLI_JS = fileURLToPath(new URL("./cli.js", import.meta.url));
/** The most a .mcp.json or an installed SKILL.md may be before it is read. */
const READ_MAX = 1024 * 1024;

const out = (s: string) => process.stdout.write(`${s}\n`);
const err = (s: string) => process.stderr.write(`${s}\n`);
/** A path for a message: control and direction characters never reach the terminal. */
const shown = (p: string) => plainMsg(p);

/** A real folder that is not home, a folder above it, or a secrets folder; or why not. */
function safeFolder(raw: string, what: string): { ok: true; real: string } | { ok: false; error: string } {
  let real: string;
  try { real = realpathSync.native(resolve(raw)); } catch { return { ok: false, error: `${what} ${shown(raw)} does not exist` }; }
  let st;
  try { st = statSync(real); } catch { return { ok: false, error: `${what} ${shown(raw)} cannot be read` }; }
  if (!st.isDirectory()) return { ok: false, error: `${what} ${shown(raw)} is not a folder` };
  let home = "";
  try { home = realpathSync.native(homedir()); } catch { /* no home: nothing to compare */ }
  const fold = (p: string) => (process.platform === "darwin" || process.platform === "win32" ? p.toLowerCase() : p);
  const r = fold(real), h = fold(home);
  if (real === sep || (h && (r === h || h.startsWith(r.endsWith(sep) ? r : r + sep)))) return { ok: false, error: `${what} is your home folder or a folder above it: pick the project folder itself` };
  if (real.split(sep).some((s) => s !== "" && deniedSegment(s)) || inSystemSecrets(real)) return { ok: false, error: `${what} ${shown(raw)} is in a folder that holds keys or settings: not used` };
  return { ok: true, real };
}

/** A file the setup may replace: absent, or a plain file with one name, not a link. Its text when it exists. */
function readTarget(path: string, label: string): { ok: true; text: string | null } | { ok: false; error: string } {
  let st;
  try { st = lstatSync(path); } catch { return { ok: true, text: null }; }
  if (st.isSymbolicLink()) return { ok: false, error: `${label} is a link: not written through` };
  if (!st.isFile() || st.nlink !== 1) return { ok: false, error: `${label} is not a plain file with one name: not touched` };
  if (st.size > READ_MAX) return { ok: false, error: `${label} is over ${READ_MAX.toLocaleString("en-US")} bytes: not read` };
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    const f = fstatSync(fd);
    if (!f.isFile() || f.ino !== st.ino || f.dev !== st.dev) return { ok: false, error: `${label} changed while it was read: not touched` };
    return { ok: true, text: readFileSync(fd, "utf8") };
  } catch {
    return { ok: false, error: `${label} cannot be read` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Each folder level below `base` is a real folder (or missing), never a link. */
function plainDirs(base: string, parts: string[]): string | null {
  let at = base;
  for (const p of parts) {
    at = join(at, p);
    let st;
    try { st = lstatSync(at); } catch { return null; }
    if (st.isSymbolicLink() || !st.isDirectory()) return `${shown(relative(base, at))} is a link or not a folder: not written into`;
  }
  return null;
}

/** Written beside the target (created new, never through a link) and renamed over it. A file it replaces keeps its mode. */
function writeAtomic(target: string, text: string): void {
  mkdirSync(dirname(target), { recursive: true });
  let mode = 0o644;
  try { const st = lstatSync(target); if (st.isFile()) mode = st.mode & 0o7777; } catch { /* a new file */ }
  const tmp = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString("hex")}.tmp`);
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), mode);
  // The umask may have taken bits off at create: set the mode exactly.
  try { fchmodSync(fd, mode); writeSync(fd, text); } finally { closeSync(fd); }
  try { renameSync(tmp, target); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}

/** Whether `docto` on the PATH is this very build (npm link makes it a link to dist/cli.js). */
function onPath(): boolean {
  let me: string;
  try { me = realpathSync.native(CLI_JS); } catch { return false; }
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue;
    try { if (realpathSync.native(join(dir, CMD)) === me) return true; } catch { /* not there */ }
  }
  return false;
}

export const SETUP_USAGE =`usage: ${CMD} setup claude <docs-folder> [--project DIR] [--force] [--dry-run]`;

/**
 * `docto setup claude <docs-folder>`: in the project folder (the current one, or --project), add a `docto` server to
 * .mcp.json that runs this build's `mcp <docs-folder>` (other servers are kept), and copy the skills into
 * .claude/skills/<name>/SKILL.md. Everything is checked before anything is written; a different entry or skill already
 * there is replaced only with --force. Writes no key, no token, nothing outside the project folder.
 */
export function setupCmd(args: string[]): number {
  const pos: string[] = [];
  const f: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--force" || a === "--dry-run") { if (f[a]) return err(`${a} given twice`), 1; f[a] = "1"; }
    else if (a === "--project") { const v = args[++i]; if (v === undefined || v.startsWith("--") || f[a] !== undefined) return err(SETUP_USAGE), 1; f[a] = v; }
    else if (a.startsWith("--")) return err(`unknown flag ${shown(a)}\n${SETUP_USAGE}`), 1;
    else pos.push(a);
  }
  if (pos[0] !== "claude" || pos.length !== 2) return err(`${SETUP_USAGE}\n  Only claude (Claude Code) is set up for now.`), 1;
  const force = Boolean(f["--force"]), dry = Boolean(f["--dry-run"]);
  const project = safeFolder(f["--project"] ?? process.cwd(), "the project folder");
  if (!project.ok) return err(project.error), 1;
  const docs = safeFolder(resolve(project.real, pos[1] as string), "the docs folder"); // a relative folder is the project's, not the shell's
  if (!docs.ok) return err(docs.error), 1;

  const plan: { path: string; text: string; say: string }[] = [];
  const same: string[] = [];
  const problems: string[] = [];

  // .mcp.json: the docto entry, every other key kept as it was.
  const mcpPath = join(project.real, ".mcp.json");
  // The docs folder relative to the project root: `mcp` reads a relative folder against CLAUDE_PROJECT_DIR, which
  // Claude Code sets for the server, so the file holds no /Users/<name>/ path for the docs.
  const rel = relative(project.real, docs.real);
  if (rel.startsWith("..") || isAbsolute(rel)) return err(`the docs folder must be inside the project folder (${shown(project.real)}), so .mcp.json can name it relative to the project. Nothing was written`), 1;
  const docsArg = rel === "" ? "." : rel.split(sep).join("/");
  // docto on the PATH (npm link) when it is this build: the entry is then the same on every machine. Otherwise node and
  // this build by their full paths, and the person is told.
  const portable = onPath();
  const entry = portable ? { type: "stdio", command: CMD, args: ["mcp", docsArg] } : { type: "stdio", command: process.execPath, args: [CLI_JS, "mcp", docsArg] };
  const cur = readTarget(mcpPath, ".mcp.json");
  if (!cur.ok) problems.push(cur.error);
  else {
    let json: Record<string, unknown> = {};
    let readable = true;
    if (cur.text !== null) {
      try {
        const v = JSON.parse(cur.text.replace(/^﻿/, "")) as unknown;
        if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("not an object");
        json = v as Record<string, unknown>;
      } catch { readable = false; problems.push(".mcp.json is not a JSON object: fix or remove it by hand"); }
    }
    const servers = json.mcpServers;
    if (readable && servers !== undefined && (typeof servers !== "object" || servers === null || Array.isArray(servers))) { readable = false; problems.push(".mcp.json has an mcpServers that is not an object: fix it by hand"); }
    if (readable) {
      const list = (servers ?? {}) as Record<string, unknown>;
      const had = list[CMD];
      if (had !== undefined && JSON.stringify(had) === JSON.stringify(entry)) same.push(".mcp.json");
      else if (had !== undefined && !force) problems.push(`.mcp.json already has a ${CMD} server that runs something else: --force replaces it`);
      else plan.push({ path: mcpPath, text: `${JSON.stringify({ ...json, mcpServers: { ...list, [CMD]: entry } }, null, 2)}\n`, say: `.mcp.json: ${had === undefined ? "added" : "replaced"} the ${CMD} server (${CMD} mcp ${shown(docs.real)})` });
    }
  }

  // The skills that ship with this build.
  let names: string[] = [];
  try { names = readdirSync(SKILLS_DIR).filter((n) => /^[a-z0-9-]{1,64}$/.test(n) && existsSync(join(SKILLS_DIR, n, "SKILL.md"))).sort(); } catch { problems.push("this build has no skills folder to install from"); }
  for (const n of names) {
    const where = [".claude", "skills", n];
    const badDir = plainDirs(project.real, where);
    if (badDir) { problems.push(badDir); continue; }
    const target = join(project.real, ...where, "SKILL.md");
    const text = readFileSync(join(SKILLS_DIR, n, "SKILL.md"), "utf8");
    const label = `.claude/skills/${n}/SKILL.md`;
    const have = readTarget(target, label);
    if (!have.ok) { problems.push(have.error); continue; }
    if (have.text === text) same.push(`.claude/skills/${n}`);
    else if (have.text !== null && !force) problems.push(`${label} is already there and differs: --force replaces it`);
    else plan.push({ path: target, text, say: `${label}: ${have.text === null ? "installed" : "replaced"}` });
  }

  if (problems.length) { for (const p of problems) err(p); err("nothing was written"); return 1; }
  for (const p of plan) out(dry ? `would write ${p.say}` : p.say);
  if (same.length) out(`already set up: ${same.join(", ")}`);
  if (!portable) out(`Note: ${CMD} is not on your PATH, so the entry runs node and this build by their full paths on this machine (${shown(process.execPath)}, ${shown(CLI_JS)}). For an entry that works on any machine, run npm link in the ${CMD} repo, then ${CMD} setup claude ${shellWord(docsArg)} --force.`);
  if (dry) return out(`dry run: nothing written in ${shown(project.real)}`), 0;
  try {
    for (const p of plan) writeAtomic(p.path, p.text);
  } catch (e) {
    return err(`could not write: ${(e as NodeJS.ErrnoException).code ?? "error"}${plan.length > 1 ? " (some files may be written: run setup again)" : ""}`), 1;
  }
  out(`Next: start Claude Code in ${shown(project.real)} (restart it if it is open), approve the ${CMD} server when asked, then say: Start a ${CMD} doc on <topic>. Interview me. Approving records stays yours: the server starts without --allow-approve.`);
  return 0;
}
