// `docto.config`: the one file docto reads from a project, and only two keys of it: `recordings` (where walkthrough
// recordings are kept) and `keepRecordingsDays` (how long their media lives). Every other line is the agent's (sources,
// scope, glossary, owners) and is never read here. The file is found in the doc's folder or the nearest parent, stopping
// before $HOME and `/`. It is opened like every untrusted file (no link followed, regular, one link, 16 KB) and read line
// by line: no regex, so no backtracking. A bad value is one log line and the default, never an error.
import { lstatSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { readRegular, watchable } from "./watch.js";

export const CONFIG_NAME = "docto.config";
export const CONFIG_MAX_BYTES = 16 * 1024;
export const DEFAULT_RECORDINGS = "walkthroughs";
export const DEFAULT_KEEP_DAYS = 30;
const MAX_LINE = 1000;
const MAX_VALUE = 300;
const MAX_DAYS = 36_500;
const MAX_UP = 64;

export interface DocConfig {
  /** The folder recordings are written to and read from: the default beside the doc, or the configured one (a real path). */
  root: string;
  /** Media older than this many days is deleted at serve start. 0 keeps it forever. */
  keepDays: number;
  /** The whisper model file named by `whisper:` (an absolute path), or undefined: the runner then looks in ~/.cache/whisper-models/. */
  whisper?: string;
  /** The config file that was read, or null. For tests; never printed. */
  from: string | null;
}

/** A control character, a line or paragraph separator, or a bidi override: never part of a folder name or a number. */
function hasOddChar(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f || (c >= 0x80 && c <= 0x9f) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || (c >= 0x200b && c <= 0x200f) || c === 0xfeff) return true;
  }
  return false;
}

/** The two keys, from the text of a config file. A repeated key: the last line wins. Nothing else is looked at. */
export function parseConfig(text: string): { recordings?: string; keepRecordingsDays?: string; whisper?: string } {
  const out: { recordings?: string; keepRecordingsDays?: string; whisper?: string } = {};
  let from = 0;
  if (text.charCodeAt(0) === 0xfeff) from = 1;
  while (from <= text.length) {
    let nl = text.indexOf("\n", from);
    if (nl < 0) nl = text.length;
    const line = text.slice(from, Math.min(nl, from + MAX_LINE)).trim();
    from = nl + 1;
    if (line === "" || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    if (key === "recordings") out.recordings = line.slice(colon + 1).trim();
    else if (key === "keepRecordingsDays") out.keepRecordingsDays = line.slice(colon + 1).trim();
    else if (key === "whisper") out.whisper = line.slice(colon + 1).trim();
  }
  return out;
}

/** The path with its deepest existing part made real (links resolved), so a link cannot carry a folder to somewhere refused. */
function realish(p: string): string {
  const rest: string[] = [];
  let cur = p;
  for (let i = 0; i < MAX_UP * 4; i++) {
    try {
      const r = realpathSync.native(cur);
      return rest.length ? join(r, ...rest.reverse()) : r;
    } catch {
      const up = dirname(cur);
      if (up === cur) return p;
      rest.push(basename(cur));
      cur = up;
    }
  }
  return p;
}

/** The nearest docto.config at or above `dir`, as its folder and bytes. Stops at a folder docto will not watch ($HOME, its parents, `/`, secrets). */
function findConfig(dir: string, log?: (line: string) => void): { dir: string; text: string } | null {
  let cur: string;
  try {
    cur = realpathSync.native(dir);
  } catch {
    return null;
  }
  for (let i = 0; i < MAX_UP; i++) {
    if (!watchable(cur)) return null;
    const path = join(cur, CONFIG_NAME);
    let present = false;
    try {
      lstatSync(path);
      present = true;
    } catch {
      /* none here: look one folder up */
    }
    if (present) {
      const bytes = readRegular(path, CONFIG_MAX_BYTES);
      if (!bytes) {
        log?.(`${CONFIG_NAME}: not read (it must be a plain file of yours, not a link, under 16 KB): using the defaults`);
        return null;
      }
      return { dir: cur, text: bytes.toString("utf8") };
    }
    const up = dirname(cur);
    if (up === cur || up === sep) return null;
    cur = up;
  }
  return null;
}

function keepDaysOf(raw: string | undefined, log?: (line: string) => void): number {
  if (raw === undefined) return DEFAULT_KEEP_DAYS;
  let ok = raw.length >= 1 && raw.length <= 5;
  for (let i = 0; ok && i < raw.length; i++) ok = raw.charCodeAt(i) >= 48 && raw.charCodeAt(i) <= 57;
  const n = ok ? Number(raw) : NaN;
  if (!ok || n > MAX_DAYS) {
    log?.(`${CONFIG_NAME}: keepRecordingsDays must be a whole number of days (0 keeps them forever): using ${DEFAULT_KEEP_DAYS}`);
    return DEFAULT_KEEP_DAYS;
  }
  return n;
}

/** The whisper model path from `whisper:`: "~/" is the home folder, else an absolute path outside the config's folder tree. Only a plain .bin name; anything else is logged and ignored. */
function whisperOf(raw: string | undefined, dir: string, log?: (line: string) => void): string | undefined {
  if (raw === undefined) return undefined;
  const bad = raw === "" || raw.length > MAX_VALUE || hasOddChar(raw) || /["'`]/.test(raw) || !raw.endsWith(".bin");
  if (bad) {
    log?.(`${CONFIG_NAME}: whisper must be the path of a ggml model file (ending .bin): looking in ~/.cache/whisper-models/ instead`);
    return undefined;
  }
  // Only "~/" or an absolute path: a relative one would point into the doc tree, which a shared doc could fill with its own file.
  const p = raw.startsWith("~/") ? join(homedir(), raw.slice(2)) : isAbsolute(raw) ? resolve(raw) : null;
  const real = p === null ? null : realish(p);
  const root = realish(dir);
  if (real === null || real === root || real.startsWith(`${root}${sep}`)) {
    log?.(`${CONFIG_NAME}: whisper must start with ~/ or be an absolute path outside this project: looking in ~/.cache/whisper-models/ instead`);
    return undefined;
  }
  return real;
}

/** Why a folder cannot hold recordings, or null. `docDir` is the folder of the doc: it may not sit inside the recordings folder (the `*` .gitignore would hide the whole project). */
function folderProblem(root: string, docDir: string): string | null {
  const real = realish(root);
  if (!watchable(real)) return "that is a home folder, a root, or a place that holds keys or secrets";
  const docReal = realish(docDir);
  if (docReal === real || docReal.startsWith(`${real}${sep}`)) return "the doc lives inside it";
  return null;
}

/** What docto reads from the project's `docto.config` for a doc in `docDir`. Never throws; a bad value is logged and the default is used. */
export function loadDocConfig(docDir: string, log?: (line: string) => void): DocConfig {
  const def: DocConfig = { root: join(docDir, DEFAULT_RECORDINGS), keepDays: DEFAULT_KEEP_DAYS, from: null };
  const found = findConfig(docDir, log);
  if (!found) return def;
  const keys = parseConfig(found.text);
  const cfg: DocConfig = { ...def, from: join(found.dir, CONFIG_NAME), keepDays: keepDaysOf(keys.keepRecordingsDays, log) };
  const w = whisperOf(keys.whisper, found.dir, log);
  if (w) cfg.whisper = w;
  const v = keys.recordings;
  if (v === undefined) return cfg;
  // "~/x" and "x" in quotes are taken literally by nothing else here: refuse them rather than make a folder named ~ or "x".
  if (v === "" || v.length > MAX_VALUE || hasOddChar(v) || v.startsWith("~") || /["'`]/.test(v)) {
    log?.(`${CONFIG_NAME}: recordings must be a folder name or path: using ${DEFAULT_RECORDINGS}/`);
    return cfg;
  }
  const abs = isAbsolute(v) ? resolve(v) : resolve(found.dir, v);
  const why = folderProblem(abs, docDir);
  if (why) {
    log?.(`${CONFIG_NAME}: recordings is not a folder docto will use (${why}): using ${DEFAULT_RECORDINGS}/`);
    return cfg;
  }
  return { ...cfg, root: realish(abs) };
}
