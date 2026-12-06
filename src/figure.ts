// Figure files: the only place a doc reaches the disk for an image. The path and the bytes are both untrusted.
// A file is embedded only when it resolves inside the doc's directory, is a regular file of at most 2 MB, and its
// first bytes say it is the raster type its name claims. SVG is never accepted (it can carry script).
import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { figureSrcError } from "./intake.js";
import type { LintWarning } from "./lint.js";
import type { Doc, FigureLoad } from "./records.js";

export const FIGURE_MAX_BYTES = 2 * 1024 * 1024;
/** All figures of one doc together. The page is one file; this keeps it openable. */
export const FIGURES_TOTAL_BYTES = 8 * 1024 * 1024;
export type ImageKind = "png" | "jpeg" | "gif" | "webp";

const MIME: Record<ImageKind, string> = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const NAME: Record<ImageKind, string> = { png: "PNG", jpeg: "JPEG", gif: "GIF", webp: "WebP" };
const EXT_KIND: Record<string, ImageKind> = { ".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".gif": "gif", ".webp": "webp" };
const STORE_EXT: Record<ImageKind, string> = { png: "png", jpeg: "jpg", gif: "gif", webp: "webp" };
const NOT_IMAGE = "is not a PNG, JPEG, WebP or GIF image (its first bytes say otherwise)";

/** The raster type the first bytes declare, or null. The file name plays no part. */
export function sniffImage(b: Buffer): ImageKind | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("latin1"))) return "gif";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

const insideDir = (dir: string, p: string) => p === dir || p.startsWith(dir + sep);
const bytesText = (n: number) => `${n.toLocaleString("en-US")} bytes, the limit is 2 MB`;

/** Read a regular file of at most FIGURE_MAX_BYTES through one descriptor. `name` is what errors call it. */
function readBounded(path: string, name: string): { ok: true; data: Buffer } | { ok: false; error: string } {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return { ok: false, error: `Cannot read ${name}` };
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) return { ok: false, error: `${name} is not a file` };
    if (st.size > FIGURE_MAX_BYTES) return { ok: false, error: `${name} is ${bytesText(st.size)}` };
    const data = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) {
      const n = readSync(fd, data, got, st.size - got, got);
      if (n <= 0) break;
      got += n;
    }
    return { ok: true, data: data.subarray(0, got) };
  } catch {
    return { ok: false, error: `Cannot read ${name}` };
  } finally {
    closeSync(fd);
  }
}

/** Load the image a figure names. `src` is relative to the doc's directory and may never leave it, by `..` or by symlink. */
export function loadFigure(docFile: string, src: string): FigureLoad {
  const shape = figureSrcError(src);
  if (shape) return { ok: false, error: `src ${shape}` };
  let dir: string;
  try {
    dir = realpathSync(dirname(resolve(docFile)));
  } catch {
    return { ok: false, error: "the doc's directory cannot be read" };
  }
  let real: string;
  try {
    real = realpathSync(join(dir, src));
  } catch {
    return { ok: false, error: `${src} was not found next to the doc` };
  }
  if (!insideDir(dir, real) || real === dir) return { ok: false, error: `${src} resolves outside the doc's directory` };
  const read = readBounded(real, src);
  if (!read.ok) return read;
  const kind = sniffImage(read.data);
  if (!kind) return { ok: false, error: `${src} ${NOT_IMAGE}` };
  if (EXT_KIND[extname(src).toLowerCase()] !== kind) return { ok: false, error: `${src} holds a ${NAME[kind]} image, rename it to match` };
  return { ok: true, mime: MIME[kind], bytes: read.data.length, dataUri: `data:${MIME[kind]};base64,${read.data.toString("base64")}` };
}

/** Every figure in the doc, loaded once, by record id. */
export function loadFigures(doc: Doc, docFile: string): Map<string, FigureLoad> {
  const out = new Map<string, FigureLoad>();
  let total = 0;
  for (const r of doc.records) {
    if (r.type !== "figure" || !r.figure) continue;
    let l: FigureLoad;
    try {
      l = loadFigure(docFile, r.figure.src);
    } catch {
      l = { ok: false, error: `${r.figure.src} could not be read` };
    }
    if (l.ok && total + l.bytes > FIGURES_TOTAL_BYTES) l = { ok: false, error: `${r.figure.src} would take this doc past 8 MB of embedded images` };
    if (l.ok) total += l.bytes;
    out.set(r.id, l);
  }
  return out;
}

/** Warnings for figures whose file is missing, too big, the wrong type or outside the doc's directory. */
export function lintFigures(doc: Doc, docFile: string): LintWarning[] {
  const out: LintWarning[] = [];
  const loaded = loadFigures(doc, docFile);
  for (const r of doc.records) {
    const l = loaded.get(r.id);
    if (l && !l.ok) out.push({ line: r.line, rule: "figure-file", message: `${r.id}: ${l.error}` });
  }
  return out;
}

/**
 * Check an image anywhere on disk and plan its copy to `assets/<content hash>.<ext>` next to the doc.
 * Nothing is written until `write()` is called. The extension comes from the bytes, not from the name.
 */
export function importFigure(docFile: string, from: string): { ok: true; src: string; write: () => void } | { ok: false; error: string } {
  const name = basename(from);
  const read = readBounded(from, name);
  if (!read.ok) return read;
  const kind = sniffImage(read.data);
  if (!kind) return { ok: false, error: `${name} ${NOT_IMAGE}` };
  let dir: string;
  try {
    dir = realpathSync(dirname(resolve(docFile)));
  } catch {
    return { ok: false, error: "the doc's directory cannot be read" };
  }
  const assets = join(dir, "assets");
  const assetsOk = (): string | null => {
    if (!existsSync(assets)) return null;
    let real: string;
    try {
      real = realpathSync(assets);
    } catch {
      return "assets cannot be read, nothing copied";
    }
    return insideDir(dir, real) && real !== dir ? null : "assets resolves outside the doc's directory, nothing copied";
  };
  const bad = assetsOk();
  if (bad) return { ok: false, error: bad };
  const file = `${createHash("sha256").update(read.data).digest("hex").slice(0, 16)}.${STORE_EXT[kind]}`;
  return {
    ok: true,
    src: `assets/${file}`,
    write: () => {
      mkdirSync(assets, { recursive: true });
      const again = assetsOk();
      if (again) throw new Error(again);
      if (!existsSync(join(assets, file))) writeFileSync(join(assets, file), read.data, { flag: "wx" });
    },
  };
}
