// Undo: every successful edit keeps what the doc was in <doc dir>/.docto/undo/<doc name>/, the last few versions.
// A copy holds exactly the bytes the doc had before that edit. An edit that also rewrote review files (rename-id)
// keeps those beside the copy, and undo puts them back together with the doc or not at all. Nothing here reads or
// writes outside the doc's own folder: an undo folder that is a link elsewhere is refused.
import { createHash, randomBytes } from "node:crypto";
import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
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
  /** How many review files the edit rewrote too (rename-id). */
  files?: number;
}
/** A file the edit rewrote besides the doc: where (relative to the doc's folder), what it held, and the hash of what the edit left. */
interface SideFile { path: string; before: string; after: string }

interface Place { home: string; dir: string; meta: string }
/** One folder per doc, named after it, so two docs' copies can never be taken for each other's. */
const place = (file: string): Place => {
  const home = join(dirname(file), UNDO_HOME);
  const dir = join(home, "undo", basename(file));
  return { home, dir, meta: join(dir, "meta.json") };
};
/** The copy n steps back: 0.md is the newest. */
const copyPath = (p: Place, n: number) => join(p.dir, `${n}.md`);
const sidePath = (p: Place, n: number) => join(p.dir, `${n}.files.json`);

/** Why the undo folder cannot be used, or null. Each level must be a real folder, not a link. */
function unsafe(file: string): string | null {
  const p = place(file);
  for (const d of [p.home, join(p.home, "undo"), p.dir]) {
    let st;
    try { st = lstatSync(d); } catch { continue; }
    if (st.isSymbolicLink()) return `${d} is a link to somewhere else`;
    if (!st.isDirectory()) return `${d} is not a folder`;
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
/** Written beside the target and renamed over it: a reader sees the old file or the new one, never half. */
function atomic(target: string, text: string, mode?: number): void {
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, text, { flag: "wx", ...(mode !== undefined ? { mode } : {}) });
    if (mode !== undefined) chmodSync(tmp, mode);
    renameSync(tmp, target);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
const writeMeta = (p: Place, versions: UndoVersion[]) => atomic(p.meta, `${JSON.stringify({ versions }, null, 2)}\n`);

/**
 * Write a doc that exists. A doc reached through a link stays a link (the file it points at is written), the file
 * keeps its permissions, and a file that may not be written is not replaced.
 */
export function writeDocFile(file: string, text: string, expect?: { dev: number; ino: number }): void {
  const real = realpathSync(file);
  // `expect`: the file the caller read. If something else has taken its place (a link, a swapped file) nothing is written.
  if (expect) {
    const st = statSync(real);
    if (real !== file || st.ino !== expect.ino || st.dev !== expect.dev) throw new Error(`${file} changed while it was being edited: not written`);
  }
  accessSync(real, constants.W_OK);
  atomic(real, text, statSync(real).mode & 0o7777);
}
const docMode = (file: string): number | undefined => { try { return statSync(file).mode & 0o7777; } catch { return undefined; } };

export interface Kept { ok: boolean; /** Said once, when the folder is first made. */ hint?: string; /** Why no copy was kept. */ warning?: string }
export interface KeepOpts { /** The file the caller read (device and inode): the write is refused if the path now leads elsewhere. */ expect?: { dev: number; ino: number }; now?: Date; /** Review files the same edit rewrote, by absolute path. */ extra?: { path: string; before: string; after: string }[] }

/**
 * Keep `before` (what the doc was) as the newest undo copy. Call it after the doc was written as `after`: an edit
 * that failed keeps nothing. Never throws: the caller is told why no copy was kept.
 * The new copy is written whole under a temporary name first, the older ones step back, then it takes its place and
 * the list is rewritten; a stop in between leaves a list whose first entry does not match its copy, which reads as
 * "nothing to undo", never as a wrong version.
 */
export function keepUndo(file: string, before: string, after: string, what: string, o: KeepOpts = {}): Kept {
  if (before === after) return { ok: true };
  let tmp: string | undefined, tmpSide: string | undefined;
  try {
    const bad = unsafe(file);
    if (bad) return { ok: false, warning: `no undo copy kept: ${bad}` };
    const p = place(file);
    const fresh = !existsSync(p.home);
    mkdirSync(p.dir, { recursive: true });
    const ignore = join(p.home, ".gitignore");
    // wx: never through a link (a dangling one would create its target), and an existing file is left as it is.
    try { writeFileSync(ignore, "*\n", { flag: "wx" }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
    const versions = readMeta(p);
    const mode = docMode(file);
    const side: SideFile[] = (o.extra ?? []).map((x) => ({ path: relative(dirname(file), x.path).split(sep).join("/"), before: x.before, after: sha(x.after) }));
    tmp = join(p.dir, `new.${randomBytes(4).toString("hex")}.tmp`);
    writeFileSync(tmp, before, { flag: "wx", ...(mode !== undefined ? { mode } : {}) });
    if (mode !== undefined) chmodSync(tmp, mode);
    if (side.length) {
      tmpSide = `${tmp}.files`;
      writeFileSync(tmpSide, JSON.stringify(side), { flag: "wx", ...(mode !== undefined ? { mode } : {}) });
    }
    for (let n = UNDO_KEEP - 1; n >= 1; n--) {
      for (const at of [copyPath, sidePath]) {
        if (n - 1 < versions.length && existsSync(at(p, n - 1))) renameSync(at(p, n - 1), at(p, n));
        else rmSync(at(p, n), { force: true });
      }
    }
    renameSync(tmp, copyPath(p, 0));
    tmp = undefined;
    if (tmpSide) { renameSync(tmpSide, sidePath(p, 0)); tmpSide = undefined; } else rmSync(sidePath(p, 0), { force: true });
    const entry: UndoVersion = { after: sha(after), before: sha(before), what: what.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120), at: (o.now ?? new Date()).toISOString(), ...(side.length ? { files: side.length } : {}) };
    writeMeta(p, [entry, ...versions].slice(0, UNDO_KEEP));
    return { ok: true, ...(fresh ? { hint: `Undo: the last ${UNDO_KEEP} versions are kept in ${join(p.home, "undo")} (${CMD} undo ${file}). The folder ignores itself in git.` } : {}) };
  } catch (e) {
    for (const t of [tmp, tmpSide]) if (t) rmSync(t, { force: true });
    return { ok: false, warning: `no undo copy kept: ${(e as Error).message}` };
  }
}

/** Write the doc, then keep what it was. If the write fails it throws and no copy is kept. */
export function writeWithUndo(file: string, before: string, after: string, what: string, o: KeepOpts = {}): Kept {
  writeDocFile(file, after, o.expect);
  return keepUndo(file, before, after, what, o);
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

export type UndoPlan =
  | { ok: true; source: string; what: string; left: number; /** Review files that go back with the doc, by absolute path. */ files: { path: string; before: string; now: string }[]; /** The doc as it is now, when undo is about to discard a change made by hand (--force). */ discards?: string }
  | { ok: false; errors: string[] };

/** A review file a kept entry may put back: reviews/<name>.json or reviews/jobs/<name>.json in the doc's folder, a plain file. */
const SIDE_PATH = /^reviews\/(?:jobs\/)?[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

/** What undo would put back, given the doc as it is now. Writes nothing. */
export function planUndo(file: string, current: string, o: { force?: boolean } = {}): UndoPlan {
  const bad = unsafe(file);
  if (bad) return { ok: false, errors: [`cannot undo: ${bad}`] };
  const list = listUndo(file);
  const top = list[0];
  if (!top) return { ok: false, errors: [`nothing to undo for ${file}: no earlier version is kept (a copy is kept each time ${CMD} changes the doc)`] };
  const changed = sha(current) !== top.after;
  if (changed && !o.force) {
    return { ok: false, errors: [`${file} has changed since the last ${CMD} edit (${top.what}), by hand or by another tool: undo would throw that change away. To go back to the kept version anyway: ${CMD} undo ${file} --force (the file as it is now is kept beside the undo copies)`] };
  }
  const p = place(file);
  const files: { path: string; before: string; now: string }[] = [];
  if (top.files) {
    let side: SideFile[];
    try {
      side = JSON.parse(readFileSync(sidePath(p, 0), "utf8")) as SideFile[];
      if (!Array.isArray(side) || side.length !== top.files) throw new Error("not the list that was kept");
    } catch (e) {
      return { ok: false, errors: [`cannot undo ${top.what}: the review files it changed were kept with it and that list cannot be read (${(e as Error).message}). Nothing was changed`] };
    }
    const moved: string[] = [];
    for (const s of side) {
      if (typeof s?.path !== "string" || typeof s.before !== "string" || typeof s.after !== "string" || !SIDE_PATH.test(s.path)) return { ok: false, errors: [`cannot undo ${top.what}: its list of review files names something that is not a review file of this doc. Nothing was changed`] };
      const abs = join(dirname(file), ...s.path.split("/"));
      let now: string;
      try {
        if (!lstatSync(abs).isFile()) throw new Error("not a plain file");
        now = readFileSync(abs, "utf8");
      } catch {
        moved.push(`${s.path} (gone)`);
        continue;
      }
      if (sha(now) !== s.after) moved.push(s.path);
      files.push({ path: abs, before: s.before, now });
    }
    // All or nothing: the reviews go back with the doc, so one that moved on since stops the whole undo.
    if (moved.length) return { ok: false, errors: [`cannot undo ${top.what}: ${moved.length} review file${moved.length === 1 ? "" : "s"} it changed ${moved.length === 1 ? "has" : "have"} changed again since (${moved.slice(0, 5).join(", ")}), and they would have to go back together with the doc. Nothing was changed. To reverse a rename, run rename-id the other way (${CMD} rename-id ${file} <new-id> <old-id>)`] };
  }
  return { ok: true, source: readFileSync(copyPath(p, 0), "utf8"), what: top.what, left: list.length - 1, files, ...(changed ? { discards: current } : {}) };
}

/** Where --force leaves the file as it was just before it was replaced. */
export const discardedPath = (file: string) => join(place(file).dir, `${basename(file)}.discarded`);

/**
 * Put the newest copy back as the doc, with the review files kept beside it, and drop it from the list.
 * All or nothing: if a write fails, the files already written are put back as they were and the error is thrown.
 */
export function applyUndo(file: string, plan: Extract<UndoPlan, { ok: true }>): void {
  const p = place(file);
  const versions = readMeta(p);
  if (plan.discards !== undefined) atomic(discardedPath(file), plan.discards, docMode(file));
  const done: { path: string; now: string }[] = [];
  try {
    for (const f of plan.files) { atomic(f.path, f.before); done.push(f); }
    writeDocFile(file, plan.source);
  } catch (e) {
    for (const d of done) { try { atomic(d.path, d.now); } catch { /* reported by the throw below */ } }
    throw e;
  }
  // The list first: from here on the entry that was just used is gone, whatever happens to the files below.
  writeMeta(p, versions.slice(1));
  for (let n = 0; n < UNDO_KEEP; n++) {
    for (const at of [copyPath, sidePath]) {
      if (n + 1 < versions.length && existsSync(at(p, n + 1))) renameSync(at(p, n + 1), at(p, n));
      else rmSync(at(p, n), { force: true });
    }
  }
}
