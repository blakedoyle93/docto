// An image pasted or dropped on the author's page. Every byte and every name is untrusted: the SERVER picks the file
// name (content hash plus an extension taken from the sniffed type), checks the bytes whole (not only the first ones),
// and writes through a descriptor it opened itself (O_EXCL, O_NOFOLLOW) into an assets folder that is a real folder
// inside the doc's own. Nothing the client called the file, or where it came from, is read, stored or echoed.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, realpathSync, unlinkSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { crc32 } from "node:zlib";
import { FIGURES_TOTAL_BYTES, FIGURE_MAX_BYTES, FIGURE_MAX_PIXELS, FIGURE_MAX_SIDE, imageSize, sniffImage, type ImageKind } from "./figure.js";

/** One number with the embed limit, so an image that is accepted is an image the page can show. */
export const IMAGE_MAX_BYTES = FIGURE_MAX_BYTES;
export const ASSETS_MAX_BYTES = 20 * 1024 * 1024;
const EXT: Record<ImageKind, string> = { png: "png", jpeg: "jpg", gif: "gif", webp: "webp" };

export type ImageCheck = { ok: true; kind: ImageKind; w: number; h: number } | { ok: false; error: string };
const no = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Text that makes a file more than a picture: markup or script a viewer, a sniffing browser or another tool could act on. */
const MARKUP = ["<script", "<svg", "<html", "<!doctype", "<iframe", "<object", "<embed", "<?php", "javascript:"];

function pngWhole(b: Buffer): boolean {
  let at = 8;
  let first = true;
  for (let n = 0; n < 100_000; n++) {
    if (at + 12 > b.length) return false;
    const len = b.readUInt32BE(at);
    const type = b.subarray(at + 4, at + 8);
    if (!type.every((c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122))) return false;
    if (len > b.length - at - 12) return false;
    const t = type.toString("latin1");
    if (first && (t !== "IHDR" || len !== 13)) return false;
    first = false;
    if (crc32(b.subarray(at + 4, at + 8 + len)) >>> 0 !== b.readUInt32BE(at + 8 + len)) return false;
    at += 12 + len;
    if (t === "IEND") return at === b.length && len === 0;
  }
  return false;
}

function gifWhole(b: Buffer): boolean {
  if (b.length < 14) return false;
  let at = 13 + ((b[10] as number) & 0x80 ? 3 * (1 << (((b[10] as number) & 7) + 1)) : 0);
  const subs = (): boolean => {
    for (;;) {
      if (at >= b.length) return false;
      const n = b[at++] as number;
      if (n === 0) return true;
      at += n;
    }
  };
  while (at < b.length) {
    const t = b[at++] as number;
    if (t === 0x3b) return at === b.length;
    if (t === 0x21) { at++; if (!subs()) return false; }
    else if (t === 0x2c) {
      if (at + 9 > b.length) return false;
      const f = b[at + 8] as number;
      at += 9 + (f & 0x80 ? 3 * (1 << ((f & 7) + 1)) : 0) + 1;
      if (!subs()) return false;
    } else return false;
  }
  return false;
}

function webpWhole(b: Buffer): boolean {
  if (b.length < 20 || b.readUInt32LE(4) !== b.length - 8) return false;
  return ["VP8 ", "VP8L", "VP8X"].includes(b.subarray(12, 16).toString("latin1"));
}

function jpegWhole(b: Buffer): boolean {
  return b.length > 4 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
}

/** Is this one whole PNG, JPEG, WebP or GIF of sane size, and nothing else? The name never comes into it. */
export function checkImage(b: Buffer): ImageCheck {
  if (b.length === 0) return no("that file is empty");
  if (b.length > IMAGE_MAX_BYTES) return no(`that image is ${(b.length / 1024 / 1024).toFixed(1)} MB, the limit is ${IMAGE_MAX_BYTES / 1024 / 1024} MB`);
  const kind = sniffImage(b);
  if (!kind) return no("that is not a PNG, JPEG, WebP or GIF image (its first bytes say otherwise; SVG is never accepted)");
  const whole = kind === "png" ? pngWhole(b) : kind === "gif" ? gifWhole(b) : kind === "webp" ? webpWhole(b) : jpegWhole(b);
  if (!whole) return no(`that ${kind.toUpperCase()} is cut short, or has more after the image: it was not added`);
  const low = b.toString("latin1").toLowerCase();
  if (MARKUP.some((m) => low.includes(m))) return no("that file also holds markup or script, so it is not just an image: it was not added");
  const s = imageSize(b, kind);
  if (!s || s.w < 1 || s.h < 1) return no("the image's size cannot be read from its header: it was not added");
  if (s.w > FIGURE_MAX_SIDE || s.h > FIGURE_MAX_SIDE || s.w * s.h > FIGURE_MAX_PIXELS) return no(`the image is ${s.w} x ${s.h} pixels, the limit is ${FIGURE_MAX_SIDE} on a side and ${FIGURE_MAX_PIXELS / 1e6} megapixels`);
  return { ok: true, kind, w: s.w, h: s.h };
}

export interface Stored { src: string; /** True when this call made the file (a repeat of the same image reuses it). */ created: boolean; /** Removes the file this call made. */ rollback: () => void; /** Said to the author when the page cannot show it. */ notes: string[] }

/** "same": a plain file with exactly these bytes is at the name. "absent": nothing is. Anything else there is refused. */
function atName(path: string, name: string, data: Buffer): "same" | "absent" {
  // A file already under that name must be a plain file holding these bytes: the name is a promise about the content.
  let rd = -1;
  try {
    rd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    throw new Error(`assets/${name} already exists and is not this image (or is linked from elsewhere), so nothing was saved`);
  }
  try {
    const s = fstatSync(rd);
    const have = Buffer.alloc(Math.min(s.size, data.length + 1));
    let got = 0;
    while (got < have.length) { const n = readSync(rd, have, got, have.length - got, got); if (n <= 0) break; got += n; }
    if (!s.isFile() || s.nlink !== 1 || s.size !== data.length || !have.subarray(0, got).equals(data)) throw new Error("x");
  } catch {
    throw new Error(`assets/${name} already exists and is not this image (or is linked from elsewhere), so nothing was saved`);
  } finally { closeSync(rd); }
  return "same";
}

/**
 * Put the checked bytes at assets/<hash>.<ext> next to the doc. Throws a plain Error (no path) when it must refuse.
 * The bytes go to a hidden temp file in the same folder first (O_EXCL, O_NOFOLLOW), are flushed to disk, and only then
 * linked to their name: a crash leaves at worst a stray `.tmp`, never a short file under a name that promises the whole image.
 */
export function storeImage(docFile: string, data: Buffer, kind: ImageKind): Stored {
  const dir = realpathSync(dirname(resolve(docFile)));
  const assets = join(dir, "assets");
  let st = null as ReturnType<typeof lstatSync> | null;
  try { st = lstatSync(assets); } catch { st = null; }
  if (!st) {
    mkdirSync(assets, { mode: 0o755 });
    st = lstatSync(assets);
  }
  if (st.isSymbolicLink() || !st.isDirectory() || realpathSync(assets) !== assets) throw new Error("assets is not a plain folder inside the doc's folder, so nothing was saved");
  const name = `${createHash("sha256").update(data).digest("hex").slice(0, 16)}.${EXT[kind]}`;
  const path = join(assets, name);
  const notes: string[] = [];
  const reused = (): Stored => ({ src: `assets/${name}`, created: false, rollback: () => {}, notes });
  if (atName(path, name, data) === "same") return reused();
  let used = 0;
  for (const f of readdirSync(assets)) {
    try { const s = lstatSync(join(assets, f)); if (s.isFile()) used += s.size; } catch { /* gone since the listing */ }
  }
  if (used + data.length > ASSETS_MAX_BYTES) throw new Error(`the assets folder would pass ${ASSETS_MAX_BYTES / 1024 / 1024} MB, so nothing was saved`);
  const tmp = join(assets, `.${randomBytes(8).toString("hex")}.tmp`);
  let made: ReturnType<typeof fstatSync>;
  try {
    const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
    try {
      let at = 0;
      while (at < data.length) at += writeSync(fd, data, at, data.length - at);
      fsyncSync(fd);
      made = fstatSync(fd);
    } finally { closeSync(fd); }
  } catch {
    try { unlinkSync(tmp); } catch { /* never made, or already gone */ }
    throw new Error("the image could not be saved");
  }
  try {
    linkSync(tmp, path);
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* already gone */ }
    // Someone made the name between the look above and the link: fine when it is these bytes, refused when it is not.
    if ((e as NodeJS.ErrnoException).code === "EEXIST" && atName(path, name, data) === "same") return reused();
    throw new Error("the image could not be saved");
  }
  try { unlinkSync(tmp); } catch { /* the name is made; a stray temp file is only clutter */ }
  if (used + data.length > FIGURES_TOTAL_BYTES) notes.push(`With this image the embedded figures pass ${FIGURES_TOTAL_BYTES / 1024 / 1024} MB, so the page will say so on the ones that do not fit.`);
  return {
    src: `assets/${name}`,
    created: true,
    notes,
    rollback: () => {
      try {
        const now = lstatSync(path);
        if (now.isFile() && now.ino === made.ino && now.dev === made.dev) unlinkSync(path);
      } catch { /* nothing to remove */ }
    },
  };
}
