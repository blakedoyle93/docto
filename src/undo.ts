// Undo: every successful edit keeps what the doc was in <doc dir>/.docto/undo/, the last few versions. A copy holds
// exactly the bytes the doc had before that edit, never anything else, and nothing here reads or writes outside the
// doc's own folder: an undo folder that is a link elsewhere is refused.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { CMD } from "./brand.js";

/** How many versions back undo can go. */
export const UNDO_KEEP = 5;
export const UNDO_HOME = `.${CMD}`;
const sha = (s: string) => createHash("sha1").update(s).digest("hex");

export interface UndoVersion {
  /** sha1 of the doc as the edit left it: undo applies only while the doc still reads that way. */
  after: string;
  /** sha1 of the copy, so a copy changed on disk is not restored as if it were the doc. */
  before: string;
  /** What made the change, for --list: "set c1", "move c1". */
  what: string;
  at: string;
}

interface Place { dir: string; name: string; meta: string }
const place = (file: string): Place => {
  const dir = join(dirname(file), UNDO_HOME, "undo");
  const name = basename(file);
  return { dir, name, meta: join(dir, `${name}.json`) };
};
/** The copy n steps back: 0 is <name>, then <name>.1 .. <name>.4. */
const copyPath = (p: Place, n: number) => join(p.dir, n === 0 ? p.name : `${p.name}.${n}`);

/** Why the undo folder cannot be used, or null. It must be a real folder inside the doc's folder, not a link. */
function unsafe(file: string): string | null {
  const home = join(dirname(file), UNDO_HOME);
  for (const d of [home, join(home, "undo")]) {
    if (!existsSync(d)) { try { lstatSync(d); return `${d} is a broken link`; } catch { continue; } }
    const st = lstatSync(d);
    if (st.isSymbolicLink()) return `${d} is a link to somewhere else`;
    if (!st.isDirectory()) return `${d} is not a folder`;
  }
  if (existsSync(join(home, "undo"))) {
    const root = realpathSync(dirname(file));
    const real = realpathSync(join(home, "undo"));
    if (real !== join(root, UNDO_HOME, "undo") && !real.startsWith(root + sep)) return `${join(home, "undo")} is outside the doc's folder`;
  }
  return null;
}

function readMeta(p: Place): UndoVersion[] {
  try {
    const raw = JSON.parse(readFileSync(p.meta, "utf8")) as { versions?: unknown };
    if (!Array.isArray(raw.versions)) return [];
    return raw.versions.filter((v): v is UndoVersion => typeof v === "object" && v !== null && typeof (v as UndoVersion).after === "string" && typeof (v as UndoVersion).before === "string").slice(0, UNDO_KEEP);
  } catch {
    return [];
  }
}
function atomic(target: string, text: string): void {
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, text, { flag: "wx" });
  renameSync(tmp, target);
}
const writeMeta = (p: Place, versions: UndoVersion[]) => atomic(p.meta, `${JSON.stringify({ versions }, null, 2)}\n`);

export interface Kept { ok: boolean; /** Said once, when the folder is first made. */ hint?: string; /** Why no copy was kept. */ warning?: string }

/**
 * Keep `before` (what the doc was) as the newest undo copy, ahead of an edit that leaves the doc as `after`.
 * Never throws: an edit is not lost because its undo copy could not be kept, the caller is told instead.
 */
export function keepUndo(file: string, before: string, after: string, what: string, now: Date = new Date()): Kept {
  if (before === after) return { ok: true };
  try {
    const bad = unsafe(file);
    if (bad) return { ok: false, warning: `no undo copy kept: ${bad}` };
    const p = place(file);
    const fresh = !existsSync(join(dirname(file), UNDO_HOME));
    mkdirSync(p.dir, { recursive: true });
    const ignore = join(dirname(file), UNDO_HOME, ".gitignore");
    if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
    const versions = readMeta(p);
    // Oldest out, the rest one step back, then the new one in front.
    for (let n = UNDO_KEEP - 1; n >= 1; n--) {
      const from = copyPath(p, n - 1);
      if (n - 1 < versions.length && existsSync(from)) renameSync(from, copyPath(p, n));
      else rmSync(copyPath(p, n), { force: true });
    }
    atomic(copyPath(p, 0), before);
    writeMeta(p, [{ after: sha(after), before: sha(before), what: what.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120), at: now.toISOString() }, ...versions].slice(0, UNDO_KEEP));
    return { ok: true, ...(fresh ? { hint: `Undo: the last ${UNDO_KEEP} versions are kept in ${join(dirname(file), UNDO_HOME, "undo")} (${CMD} undo ${file}). The folder ignores itself in git.` } : {}) };
  } catch (e) {
    return { ok: false, warning: `no undo copy kept: ${(e as Error).message}` };
  }
}

export interface UndoEntry extends UndoVersion { n: number; lines: number }

/** The copies there are, newest first. A copy that is missing or no longer what was kept ends the list. */
export function listUndo(file: string): UndoEntry[] {
  if (unsafe(file)) return [];
  const p = place(file);
  const out: UndoEntry[] = [];
  for (const [n, v] of readMeta(p).entries()) {
    let text: string;
    try { text = readFileSync(copyPath(p, n), "utf8"); } catch { break; }
    if (sha(text) !== v.before) break;
    out.push({ ...v, n, lines: text.split("\n").length });
  }
  return out;
}

export type UndoPlan = { ok: true; source: string; what: string; left: number } | { ok: false; errors: string[] };

/** What undo would put back, given the doc as it is now. Writes nothing. */
export function planUndo(file: string, current: string, o: { force?: boolean } = {}): UndoPlan {
  const bad = unsafe(file);
  if (bad) return { ok: false, errors: [`cannot undo: ${bad}`] };
  const list = listUndo(file);
  const top = list[0];
  if (!top) return { ok: false, errors: [`nothing to undo for ${file}: no earlier version is kept (a copy is kept each time ${CMD} changes the doc)`] };
  if (sha(current) !== top.after && !o.force) {
    return { ok: false, errors: [`${file} has changed since the last ${CMD} edit (${top.what}), by hand or by another tool: undo would throw that change away. To go back to the kept version anyway: ${CMD} undo ${file} --force`] };
  }
  return { ok: true, source: readFileSync(copyPath(place(file), 0), "utf8"), what: top.what, left: list.length - 1 };
}

/** Put the newest copy back as the doc and drop it from the list. The doc must be what `plan` was made from. */
export function applyUndo(file: string, plan: Extract<UndoPlan, { ok: true }>): void {
  const p = place(file);
  const versions = readMeta(p);
  atomic(file, plan.source);
  for (let n = 0; n < UNDO_KEEP; n++) {
    const next = copyPath(p, n + 1);
    if (n + 1 < versions.length && existsSync(next)) renameSync(next, copyPath(p, n));
    else rmSync(copyPath(p, n), { force: true });
  }
  writeMeta(p, versions.slice(1));
}
