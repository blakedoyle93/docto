// `docto import`, the disk half: find the pages, csv files and images, confine every path, run the converter
// (import.ts), then write the doc and copy the images. Read-only on the input: the original is never opened for writing.
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync, realpathSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { importFigure } from "./figure.js";
import { IMPORT_LIMITS, importDocs, reportText, type ImageFound, type ImportPage } from "./import.js";

export interface ImportOptions {
  from: string;
  out: string;
  title?: string;
  /** Overwrite a doc that is already there (only a regular file, never a link). */
  force?: boolean;
  /** Plan and report, write nothing. */
  dry?: boolean;
  /** Every path (input, doc, images) must sit inside this folder: the MCP server's folder. */
  root?: string;
  now?: Date;
}
export type ImportOutcome = { ok: true; out: string; records: number; sections: number; images: number; report: string; source: string; written: boolean } | { ok: false; errors: string[] };

const fail = (...errors: string[]): ImportOutcome => ({ ok: false, errors });
const MD = /\.(md|markdown|mdx)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const inside = (dir: string, p: string): boolean => p === dir || p.startsWith(dir + sep);
const real = (p: string): string => realpathSync.native(p);
const idOf = (p: string): string => { const st = lstatSync(p); return `${st.dev}:${st.ino}`; };
/** What the doc records as its source: never an absolute path (the doc may be shared). Relative to the folder, else to where the command ran, else the name alone. */
function shownSource(abs: string, root: string | undefined, cwdReal: string): string {
  const rel = relative(root ?? cwdReal, abs);
  return rel && !rel.startsWith("..") && !rel.startsWith(sep) ? rel.split(sep).join("/") : basename(abs);
}
const WALK = { entries: 3_000, depth: 6 };

/** A regular file read through one descriptor, never followed through a link at the end, at most `max` bytes. */
function readText(path: string, max: number): { ok: true; text: string } | { ok: false; error: string } {
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile()) return { ok: false, error: "is not a regular file" };
    if (st.size > max) return { ok: false, error: `is ${st.size.toLocaleString("en-US")} bytes, over the limit of ${max.toLocaleString("en-US")}` };
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) { const k = readSync(fd, buf, got, st.size - got, got); if (k <= 0) break; got += k; }
    const slice = buf.subarray(0, got);
    if (slice.includes(0)) return { ok: false, error: "looks binary (it holds a NUL byte), not text" };
    return { ok: true, text: slice.toString("utf8") };
  } catch (e) {
    return { ok: false, error: `cannot be read (${(e as NodeJS.ErrnoException).code ?? "error"})` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

interface Walked { pages: string[]; csvs: string[]; images: number; skipped: string[]; cut: boolean }
/** The folder's files: no link is followed or listed, no file with another name (hard link), no dot file. Sorted, so the order is the same every time. */
function walk(root: string): Walked {
  const w: Walked = { pages: [], csvs: [], images: 0, skipped: [], cut: false };
  let seen = 0;
  const go = (dir: string, rel: string, depth: number): void => {
    let names: string[];
    try { names = readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); } catch { w.skipped.push(`${rel || "."}: folder cannot be read`); return; }
    // Files before folders, so the top page of an export comes before its subpages.
    const files: string[] = [];
    const dirs: string[] = [];
    for (const name of names) {
      if (++seen > WALK.entries) { w.cut = true; return; }
      const r = rel ? `${rel}/${name}` : name;
      if (name.startsWith(".")) continue;
      let st;
      try { st = lstatSync(join(dir, name)); } catch { continue; }
      if (st.isSymbolicLink()) { w.skipped.push(`${r}: a link, not followed`); continue; }
      if (st.isDirectory()) { if (depth < WALK.depth) dirs.push(name); else w.skipped.push(`${r}: folder nested deeper than ${WALK.depth} levels, not read`); continue; }
      if (!st.isFile()) { w.skipped.push(`${r}: not a regular file`); continue; }
      if (st.nlink > 1) { w.skipped.push(`${r}: has more than one hard link, not read`); continue; }
      files.push(name);
    }
    for (const name of files) {
      const r = rel ? `${rel}/${name}` : name;
      if (MD.test(name)) w.pages.push(r);
      else if (/\.csv$/i.test(name)) w.csvs.push(r);
      else if (IMAGE.test(name)) w.images++;
      else w.skipped.push(`${r}: not Markdown, csv or an image, not imported`);
    }
    for (const name of dirs) { go(join(dir, name), rel ? `${rel}/${name}` : name, depth + 1); if (w.cut) return; }
  };
  go(root, "", 0);
  return w;
}

/** Import a document into a new doc. The converter does the reading of text; this checks every path and does the writing. */
export function importDoc(o: ImportOptions): ImportOutcome {
  let from: string;
  try { from = real(resolve(o.from)); } catch { return fail(`${o.from} is not there`); }
  let rootReal: string | undefined;
  if (o.root !== undefined) {
    try { rootReal = real(o.root); } catch { return fail("the folder cannot be read"); }
    if (!inside(rootReal, from) || (o.from !== from && resolve(o.from) !== from)) return fail("the input must stay inside the folder: a link along its path is not followed");
  }
  let st;
  try { st = lstatSync(from); } catch { return fail(`${o.from} cannot be read`); }
  const isDir = st.isDirectory();
  if (!isDir && !st.isFile()) return fail(`${o.from} is not a file or a folder`);
  if (!isDir && st.nlink > 1) return fail(`${o.from} has more than one hard link: not read`);
  const inputId = idOf(from);
  const base = isDir ? from : dirname(from);
  if (!o.out.toLowerCase().endsWith(".md")) return fail("--out must be a .md file");

  // The doc's path: its folder must exist (never made), nothing may be written inside the input, never over the original.
  const outAbs = resolve(o.out);
  let outDir: string;
  try { outDir = real(dirname(outAbs)); } catch { return fail(`the folder for ${o.out} does not exist: import does not make folders`); }
  const outPath = join(outDir, basename(outAbs));
  if (rootReal && !inside(rootReal, outDir)) return fail("the doc must be written inside the folder");
  if (outPath === from || (isDir && inside(from, outPath))) return fail("the doc cannot be written over or inside the input: the original is never changed. Pick another --out");
  // By identity, not spelling: a folder above the doc that is the input (another case, a link) puts the doc and assets/ inside it.
  if (isDir) {
    for (let d = outDir; ; d = dirname(d)) {
      if (idOf(d) === inputId) return fail("the doc cannot be written over or inside the input: the original is never changed. Pick another --out");
      if (dirname(d) === d) break;
    }
  }
  let exists = false;
  try {
    const ost = lstatSync(outPath);
    exists = true;
    if (ost.isSymbolicLink()) return fail(`${o.out} is a link: not written through`);
    if (!ost.isFile()) return fail(`${o.out} is not a regular file`);
    if (!o.force) return fail(`${o.out} already exists, not overwriting (add --force to replace it)`);
    if (ost.nlink > 1) return fail(`${o.out} has more than one hard link: not written`);
  } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT" && !exists) return fail(`${o.out} cannot be checked`); }

  // Pages and csv files.
  const pages: ImportPage[] = [];
  const csvs: ImportPage[] = [];
  const skipped: string[] = [];
  const cap = IMPORT_LIMITS.chars * 4;
  let used = 0;
  const load = (rel: string, into: ImportPage[]): string | null => {
    const r = readText(isDir ? join(from, ...rel.split("/")) : from, cap);
    if (!r.ok) return `${rel}: ${r.error}`;
    used += r.text.length;
    if (used > IMPORT_LIMITS.chars * 2) return `the input is over ${(IMPORT_LIMITS.chars).toLocaleString("en-US")} characters: nothing written. Import fewer pages, or a part of the folder`;
    into.push({ rel, text: r.text });
    return null;
  };
  let folderImages = 0;
  if (isDir) {
    const w = walk(from);
    folderImages = w.images;
    skipped.push(...w.skipped);
    if (w.cut) skipped.push(`the folder has more than ${WALK.entries.toLocaleString("en-US")} entries: the walk stopped, the rest was not read`);
    // The page that shares a folder's name is the export's top page; pages are otherwise in path order, top level first.
    const pageRels = [...w.pages].sort((a, b) => a.split("/").length - b.split("/").length);
    if (pageRels.length > IMPORT_LIMITS.files) skipped.push(`${pageRels.length - IMPORT_LIMITS.files} pages over the limit of ${IMPORT_LIMITS.files} were not imported (the last ones in path order)`);
    for (const rel of pageRels.slice(0, IMPORT_LIMITS.files)) { const e = load(rel, pages); if (e) { if (e.startsWith("the input")) return fail(e); skipped.push(e); } }
    for (const rel of w.csvs.slice(0, IMPORT_LIMITS.files)) { const e = load(rel, csvs); if (e) { if (e.startsWith("the input")) return fail(e); skipped.push(e); } }
  } else {
    const rel = basename(from);
    if (MD.test(rel)) { const e = load(rel, pages); if (e) return fail(e); }
    else if (/\.csv$/i.test(rel)) { const e = load(rel, csvs); if (e) return fail(e); }
    else return fail(`${o.from} is not a Markdown (.md) or csv file, or a folder of them`);
  }

  if (exists) {
    const outId = idOf(outPath);
    const ids = new Set<string>([inputId]);
    const reads = isDir ? [...pages, ...csvs].map((p) => join(from, ...p.rel.split("/"))) : [];
    for (const f of reads) { try { ids.add(idOf(f)); } catch { /* gone: nothing to protect */ } }
    if (ids.has(outId)) return fail("the doc cannot be written over or inside the input: the original is never changed. Pick another --out");
  }
  const home = (() => { try { return real(homedir()); } catch { return ""; } })();

  // Images: only a path inside the input folder with no link along it, a regular file of one name, copied by figure.ts's checks.
  const planned: { src: string; write: () => boolean; undo: () => void }[] = [];
  let bytes = 0;
  const image = (ref: string, fromRel: string): ImageFound | string => {
    if (!ref || ref.includes("\0") || ref.includes("\\")) return "the path is not usable";
    if (!isDir && (base === home || base === dirname(base))) return "the file is directly in your home folder (or the top of a disk), so no images are copied from there: put the page in its own folder";
    if (!IMAGE.test(ref)) return "not a png, jpg, gif or webp file";
    const abs = join(base, dirname(fromRel), ref);
    let rl: string;
    try { rl = real(abs); } catch { return "the file is not in the export"; }
    if (!inside(base, rl) || rl !== resolve(abs)) return "outside the export or behind a link";
    let ist;
    try { ist = lstatSync(rl); } catch { return "the file cannot be read"; }
    if (!ist.isFile() || ist.nlink > 1) return "not a plain file";
    const plan = importFigure(outPath, rl);
    if (!plan.ok) return plan.error;
    if (!planned.some((p) => p.src === plan.src)) {
      bytes += ist.size;
      if (bytes > 8 * 1024 * 1024) return "over 8 MB of images in all";
      planned.push({ src: plan.src, write: plan.write, undo: plan.undo });
    }
    return { src: plan.src };
  };

  const now = o.now ? { now: o.now } : {};
  const res = importDocs({ pages, csvs, source: shownSource(rootReal ? from : from, rootReal, (() => { try { return real(process.cwd()); } catch { return ""; } })()), ...(o.title ? { title: o.title } : {}), image, ...now });
  if (!res.ok) return fail(...res.errors);
  const used2 = new Set(res.source.split("\n").filter((l) => l.startsWith(":::figure{")).map((l) => (/ src="([^"]+)"/.exec(l)?.[1]) ?? ""));
  const copies = planned.filter((p) => used2.has(p.src));
  // Counted after the copy plan, so only the images no page shows are reported (the count can include ones a page names but that failed a check: those have their own note).
  const unused = Math.max(0, folderImages - copies.length);
  if (unused) skipped.push(`${unused} image file${unused === 1 ? "" : "s"} in the folder no page shows: not copied`);
  const report = reportText({ ...res.report, notes: [...res.report.notes, ...skipped] }, { from: o.from, out: o.out, images: copies.length });
  if (o.dry) return { ok: true, out: o.out, records: res.records, sections: res.sections, images: copies.length, report, source: res.source, written: false };

  // Write: images first (each is checked again as it is written), then the doc. A failure takes back what this run made.
  const made: typeof copies = [];
  try {
    for (const c of copies) { c.write(); made.push(c); }
    let fd: number | undefined;
    try {
      fd = openSync(outPath, constants.O_WRONLY | constants.O_CREAT | (o.force ? constants.O_TRUNC : constants.O_EXCL) | (constants.O_NOFOLLOW ?? 0), 0o644);
      writeSync(fd, res.source);
    } finally { if (fd !== undefined) closeSync(fd); }
  } catch (e) {
    for (const c of made) c.undo();
    return fail(`could not write ${o.out}: ${(e as Error).message}`);
  }
  return { ok: true, out: o.out, records: res.records, sections: res.sections, images: copies.length, report, source: res.source, written: true };
}
