// Figure files: the only place a doc reaches the disk for an image. The path and the bytes are both untrusted.
// A file is embedded only when it resolves inside the doc's directory, is a regular file of at most 2 MB, and its
// first bytes say it is the raster type its name claims. SVG is never accepted (it can carry script).
import { createHash, createHmac, randomBytes } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, readdirSync, openSync, readFileSync, readSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { figureSrcError } from "./intake.js";
import type { LintWarning } from "./lint.js";
import type { Doc, FigureLoad, Status } from "./records.js";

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

export const FIGURE_MAX_SIDE = 8000;
export const FIGURE_MAX_PIXELS = 40_000_000;

/** Width and height as the file's own header declares them, or null when the header does not say. */
export function imageSize(b: Buffer, kind: ImageKind): { w: number; h: number } | null {
  if (kind === "png") return b.length >= 24 ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null;
  if (kind === "gif") return b.length >= 10 ? { w: b.readUInt16LE(6), h: b.readUInt16LE(8) } : null;
  if (kind === "webp") {
    const tag = b.subarray(12, 16).toString("latin1");
    if (tag === "VP8X" && b.length >= 30) return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (tag === "VP8L" && b.length >= 25) { const n = b.readUInt32LE(21); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    if (tag === "VP8 " && b.length >= 30) return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    return null;
  }
  // JPEG: walk the segments to the first start-of-frame.
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1] as number;
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) return null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Why the declared canvas is too big to hand a browser, or null. */
function tooLarge(b: Buffer, kind: ImageKind, name: string): string | null {
  const s = imageSize(b, kind);
  if (!s) return null;
  if (s.w > FIGURE_MAX_SIDE || s.h > FIGURE_MAX_SIDE || s.w * s.h > FIGURE_MAX_PIXELS) {
    return `${name} is ${s.w.toLocaleString("en-US")} x ${s.h.toLocaleString("en-US")} pixels, the limit is ${FIGURE_MAX_SIDE} on a side and ${FIGURE_MAX_PIXELS / 1e6} megapixels`;
  }
  return null;
}

const insideDir = (dir: string, p: string) => p === dir || p.startsWith(dir + sep);
const bytesText = (n: number) => `${n.toLocaleString("en-US")} bytes, the limit is 2 MB`;

/** Read a regular file of at most FIGURE_MAX_BYTES through one descriptor. `name` is what errors call it. */
function readBounded(path: string, name: string): { ok: true; data: Buffer } | { ok: false; error: string } {
  // Resolve first, look without opening (a FIFO or device would block or misbehave on open), then open without following or blocking.
  let fd: number;
  try {
    const real = realpathSync(path);
    if (!lstatSync(real).isFile()) return { ok: false, error: `${name} is not a file` };
    fd = openSync(real, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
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
  const l = loadFigureData(docFile, src);
  return l.ok ? { ok: true, mime: l.mime, bytes: l.bytes, dataUri: l.dataUri } : l;
}

function loadFigureData(docFile: string, src: string): { ok: true; mime: string; bytes: number; dataUri: string; data: Buffer } | { ok: false; error: string } {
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
  const large = tooLarge(read.data, kind, src);
  if (large) return { ok: false, error: large };
  return { ok: true, mime: MIME[kind], bytes: read.data.length, dataUri: `data:${MIME[kind]};base64,${read.data.toString("base64")}`, data: read.data };
}

// An approved figure is approved for the image it showed. A person's approve writes a salted checksum of the file's
// bytes beside the stamp (image-hash, salt-mac); a read that finds other bytes under the same name draws the figure as
// not reviewed. Like doc-hash (cite-doc.ts): no tool an agent calls writes, changes or sees it. A figure approved before
// this existed carries none and reads as before.
export const IMAGE_HASH = "image-hash";
const HEX = /^[0-9a-f]+$/;
const imageMac = (salt: string, data: Buffer): string => createHmac("sha256", salt).update(data).digest("hex").slice(0, 16);

/**
 * The stamp for figure `id` as the page draws it now. A figure whose image is not on show (missing, unreadable, refused, or left off by the
 * 8 MB budget) cannot be approved: nobody saw it, so there is nothing to bind the approval to.
 */
export function imageStamp(doc: Doc, docFile: string, id: string): { ok: true; stamp: string } | { ok: false; error: string } {
  const l = loadAll(doc, docFile).get(id);
  if (!l) return { ok: false, error: `${id} is not a figure with an image` };
  if (!l.load.ok || !l.data) return { ok: false, error: l.load.ok ? `${id}: its image could not be read` : l.load.error };
  const salt = randomBytes(4).toString("hex");
  return { ok: true, stamp: `${salt}-${imageMac(salt, l.data)}` };
}

/**
 * A plain digest of the images a page shows, figure by figure ("" for a doc with no figure). The author page's base and Sign off all's plan
 * base carry it, so an Approve made on a page drawn with other bytes is refused before anything is stamped.
 */
export function figuresDigest(loads: ReadonlyMap<string, FigureLoad>): string {
  if (!loads.size) return "";
  const h = createHash("sha1");
  for (const [id, l] of loads) h.update(id).update("\0").update(l.ok ? createHash("sha1").update(l.dataUri).digest("hex") : "-").update("\0");
  return h.digest("hex");
}

/** A record's review state as a reader is shown it: an approved figure whose image changed since (imageChangedIds) is not reviewed. */
export const reviewStatus = (r: { id: string; status: Status }, changed: ReadonlySet<string>): Status => (changed.has(r.id) ? "pending" : r.status);

/** The doc with every record read through reviewStatus, for the counts and marks a reader is given. The file is not touched. */
export function asReviewed(doc: Doc, changed: ReadonlySet<string>): Doc {
  if (!changed.size) return doc;
  return { ...doc, records: doc.records.map((r) => (changed.has(r.id) ? { ...r, status: "pending" as const } : r)) };
}

/** True when a stamp holds these bytes. A stamp that does not read as salt-mac holds nothing: it fails closed. */
function stampHolds(stamp: string, data: Buffer): boolean {
  if (stamp.length !== 25 || stamp[8] !== "-") return false;
  const [salt, m] = [stamp.slice(0, 8), stamp.slice(9)];
  return HEX.test(salt) && HEX.test(m) && imageMac(salt, data) === m;
}

/** An approved figure with a stamp whose image is not the one approved: the day it was approved, or "" when that is not known. */
const changedSince = (r: Doc["records"][number], data: Buffer | undefined): string | undefined => {
  const stamp = r.extra?.[IMAGE_HASH];
  if (r.type !== "figure" || r.status !== "approved" || stamp === undefined) return undefined;
  if (data && stampHolds(stamp, data)) return undefined;
  const on = r.extra?.approved_on;
  return typeof on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(on) ? on : "";
};

/** Ids of approved figures whose image changed since a person approved it: drawn and listed as waiting for review. */
export function imageChangedIds(doc: Doc, docFile: string): Set<string> {
  const out = new Set<string>();
  for (const r of doc.records) {
    if (r.type !== "figure" || !r.figure || r.status !== "approved" || r.extra?.[IMAGE_HASH] === undefined) continue;
    let data: Buffer | undefined;
    try { const l = loadFigureData(docFile, r.figure.src); data = l.ok ? l.data : undefined; } catch { data = undefined; }
    if (changedSince(r, data) !== undefined) out.add(r.id);
  }
  return out;
}

/** Every figure in the doc, loaded once, by record id. */
export function loadFigures(doc: Doc, docFile: string): Map<string, FigureLoad> {
  return new Map([...loadAll(doc, docFile)].map(([id, l]) => [id, l.load]));
}

/** loadFigures, with the bytes of each figure on show. */
function loadAll(doc: Doc, docFile: string): Map<string, { load: FigureLoad; data?: Buffer }> {
  const out = new Map<string, { load: FigureLoad; data?: Buffer }>();
  let total = 0;
  for (const r of doc.records) {
    if (r.type !== "figure" || !r.figure) continue;
    let l: FigureLoad;
    let data: Buffer | undefined;
    try {
      const d = loadFigureData(docFile, r.figure.src);
      if (d.ok) data = d.data;
      l = d.ok ? { ok: true, mime: d.mime, bytes: d.bytes, dataUri: d.dataUri } : d;
    } catch {
      l = { ok: false, error: `${r.figure.src} could not be read` };
    }
    if (l.ok && total + l.bytes > FIGURES_TOTAL_BYTES) l = { ok: false, error: `${r.figure.src} would take this doc past 8 MB of embedded images` };
    if (l.ok) total += l.bytes;
    const since = changedSince(r, data);
    if (since !== undefined) l = { ...l, imageChanged: since };
    out.set(r.id, l.ok && data ? { load: l, data } : { load: l });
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
    if (l?.imageChanged !== undefined) out.push({ line: r.line, rule: "figure-image-changed", message: `${r.id}: the image ${r.figure?.src ?? ""} changed since it was approved${l.imageChanged ? ` on ${l.imageChanged}` : ""}: the page shows it as not reviewed. Look at it again and approve it, or put the approved image back` });
  }
  return out;
}

/** The text of every other .md file next to the doc, for a plain substring check. Unreadable files count as empty. */
function siblingText(docFile: string): string {
  const file = resolve(docFile);
  try {
    return readdirSync(dirname(file))
      .filter((n) => n.endsWith(".md") && join(dirname(file), n) !== file)
      .map((n) => { try { return readFileSync(join(dirname(file), n), "utf8"); } catch { return ""; } })
      .join("\n");
  } catch {
    return "";
  }
}

/** Image files in assets/ that no figure names: left behind when an added figure was undone or deleted. Never removed for you. */
export function lintOrphanAssets(doc: Doc, docFile: string): LintWarning[] {
  let names: string[];
  try {
    const dir = join(realpathSync(dirname(resolve(docFile))), "assets");
    if (lstatSync(dir).isSymbolicLink()) return [];
    // Each entry on its own: one that vanished since the listing must not hide every other orphan.
    names = readdirSync(dir).filter((n) => {
      if (!/\.(png|jpe?g|webp|gif)$/i.test(n)) return false;
      try { return lstatSync(join(dir, n)).isFile(); } catch { return false; }
    });
  } catch {
    return [];
  }
  const used = new Set(doc.records.flatMap((r) => (r.figure ? [r.figure.src] : [])));
  // assets/ is shared by every doc in the folder: a file a sibling doc names is not an orphan.
  const siblings = siblingText(docFile);
  return names.filter((n) => !used.has(`assets/${n}`) && !siblings.includes(`assets/${n}`)).sort().map((n) => ({ line: 1, rule: "orphan-asset" as const, message: `assets/${n} is not used by any figure; delete it if you no longer want it` }));
}

/**
 * Check an image anywhere on disk and plan its copy to `assets/<content hash>.<ext>` next to the doc.
 * Nothing is written until `write()` is called. The extension comes from the bytes, not from the name.
 */
export function importFigure(docFile: string, from: string): { ok: true; src: string; /** Copies the image; true when it made the file. */ write: () => boolean; /** Removes the copy, if write made it. */ undo: () => void } | { ok: false; error: string } {
  const name = basename(from);
  const read = readBounded(from, name);
  if (!read.ok) return read;
  const kind = sniffImage(read.data);
  if (!kind) return { ok: false, error: `${name} ${NOT_IMAGE}` };
  const large = tooLarge(read.data, kind, name);
  if (large) return { ok: false, error: large };
  let dir: string;
  try {
    dir = realpathSync(dirname(resolve(docFile)));
  } catch {
    return { ok: false, error: "the doc's directory cannot be read" };
  }
  const assets = join(dir, "assets");
  const assetsOk = (): string | null => {
    let there = false;
    try {
      there = !!lstatSync(assets);
    } catch {
      return null;
    }
    if (there && !existsSync(assets)) return "assets is a link that points nowhere, nothing copied";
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
  const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 16);
  const file = `${hash(read.data)}.${STORE_EXT[kind]}`;
  // A file already under that name must hold those bytes: the name is a promise about the content.
  const sameThere = (): string | null => {
    if (!existsSync(join(assets, file))) return null;
    let ok = false;
    try {
      ok = lstatSync(join(assets, file)).isFile() && hash(readFileSync(join(assets, file))) === hash(read.data);
    } catch {
      ok = false;
    }
    return ok ? null : `assets/${file} already exists and holds different bytes than its name says; remove it and add the figure again`;
  };
  const clash = sameThere();
  if (clash) return { ok: false, error: clash };
  let made = false;
  return {
    ok: true,
    src: `assets/${file}`,
    write: () => {
      mkdirSync(assets, { recursive: true });
      const again = assetsOk() ?? sameThere();
      if (again) throw new Error(again);
      if (existsSync(join(assets, file))) return false;
      writeFileSync(join(assets, file), read.data, { flag: "wx" });
      made = true;
      return true;
    },
    undo: () => {
      if (made) rmSync(join(assets, file), { force: true });
      made = false;
    },
  };
}
