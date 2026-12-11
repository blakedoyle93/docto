// Reader Record P4: `docto record import`. A static page has no server to post to, so it saves one .docto-rec file (REC_MAGIC,
// one JSON header line, the raw media). The author brings it in here: checked like the reader route (size, events through
// cleanDone, 20 minutes, a reader's name), then written through the same store, so walkthroughs/<id>/ has the same shape, role
// "reader", signed with the local listen key. Importing is the author's own act; nothing is processed here.
import { constants, existsSync, lstatSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { CMD } from "./brand.js";
import { loadDocConfig } from "./doc-config.js";
import { loadKey } from "./listen-key.js";
import { docIdOf } from "./reviews.js";
import { checkReaderName } from "./server.js";
import { REC_EXT, REC_MAGIC, WT_CHUNK_MAX, WT_ID, WT_LOG_MAX_BYTES, WT_READER_MAX_MS, WT_TOTAL_MAX, WalkthroughStore, WtError, cleanDone } from "./walkthrough.js";

export type ImportResult = { ok: true; id: string; dir: string; manifest: Record<string, unknown> } | { ok: false; error: string };

const HEADER_MAX = WT_LOG_MAX_BYTES + 64 * 1024;
const shown = (v: unknown) => String(v).replace(/[^\x20-\x7e]/g, "?").slice(0, 60);

/** A fresh id in the page's shape (walkthrough-client wkId): UTC time to the second, then 6 hex. */
function freshId(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `wt-${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}T${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}-${randomBytes(3).toString("hex")}`;
}

/** Does the start of the media look like its mime says? webm (EBML), mp4 (ftyp box) or ogg. */
function looksLike(ext: string, head: Buffer): boolean {
  if (ext === "webm") return head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3;
  if (ext === "mp4") return head.length >= 8 && head.toString("latin1", 4, 8) === "ftyp";
  if (ext === "ogg") return head.length >= 4 && head.toString("latin1", 0, 4) === "OggS";
  return false;
}

async function readAt(fh: FileHandle, pos: number, len: number): Promise<Buffer> {
  const buf = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const { bytesRead } = await fh.read(buf, got, len - got, pos + got);
    if (bytesRead === 0) break;
    got += bytesRead;
  }
  return got === len ? buf : buf.subarray(0, got);
}

/** Opens the file only if it is a regular file with one name, never through a link, and never blocks on a FIFO. */
async function openRec(file: string): Promise<{ fh: FileHandle; size: number } | { error: string }> {
  let st;
  try { st = lstatSync(file); } catch { return { error: `cannot read ${shown(file)}` }; }
  if (!st.isFile()) return { error: `${shown(file)} is not a plain file` };
  if (st.nlink !== 1) return { error: `${shown(file)} has more than one name (a hard link): copy it and import the copy` };
  let fh: FileHandle;
  try { fh = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0)); } catch { return { error: `cannot open ${shown(file)}` }; }
  const fst = await fh.stat();
  if (!fst.isFile() || fst.nlink !== 1 || fst.dev !== st.dev || fst.ino !== st.ino) { await fh.close(); return { error: `${shown(file)} changed while it was opened` }; }
  return { fh, size: fst.size };
}

/** The magic line and the JSON header line after it. headerEnd: the offset of the header's newline. */
async function readHeader(fh: FileHandle, recFile: string): Promise<{ h: Record<string, unknown>; headerEnd: number } | { error: string }> {
  const magic = Buffer.from(REC_MAGIC);
  if (!(await readAt(fh, 0, magic.length)).equals(magic)) return { error: `${shown(recFile)} is not a saved recording (a ${REC_EXT} file)` };
  // The header line: read in pieces up to the cap, until its newline.
  let headerEnd = -1;
  const parts: Buffer[] = [];
  let at = magic.length;
  while (headerEnd < 0 && at - magic.length < HEADER_MAX) {
    const piece = await readAt(fh, at, Math.min(64 * 1024, HEADER_MAX - (at - magic.length)));
    if (!piece.length) break;
    const nl = piece.indexOf(0x0a);
    if (nl >= 0) { parts.push(piece.subarray(0, nl)); headerEnd = at + nl; } else parts.push(piece);
    at += piece.length;
  }
  if (headerEnd < 0) return { error: "the recording's header is cut short or over its size limit" };
  try {
    const v = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
    return { h: v as Record<string, unknown>, headerEnd };
  } catch { return { error: "the recording's header is not readable" }; }
}

/** The doc a saved recording names (its header's doc), for `record import <file>` without a doc. */
export async function recordingDocName(recFile: string): Promise<{ ok: true; doc: string } | { ok: false; error: string }> {
  const opened = await openRec(recFile);
  if ("error" in opened) return { ok: false, error: opened.error };
  try {
    const head = await readHeader(opened.fh, recFile);
    if ("error" in head) return { ok: false, error: head.error };
    const d = head.h.doc;
    if (typeof d !== "string" || !/^[^/\\\0]{1,255}$/.test(d) || d === "." || d === ".." || !d.toLowerCase().endsWith(".md")) return { ok: false, error: "the recording does not name its doc: give it, as record import <doc.md> <file>" };
    return { ok: true, doc: d };
  } finally { await opened.fh.close(); }
}

/** Brings a saved reader recording into walkthroughs/ beside the doc. reader: overrides the name in the file. force: the file was made on another doc. */
export async function importRecording(docFile: string, recFile: string, opts: { reader?: string; force?: boolean } = {}): Promise<ImportResult> {
  const opened = await openRec(recFile);
  if ("error" in opened) return { ok: false, error: opened.error };
  const { fh, size } = opened;
  const store = new WalkthroughStore({ maxMs: WT_READER_MAX_MS });
  let id = "";
  let started = false;
  try {
    const head = await readHeader(fh, recFile);
    if ("error" in head) return { ok: false, error: head.error };
    const { h, headerEnd } = head;
    if (h.v !== 1) return { ok: false, error: `this recording is version ${shown(h.v)}; this ${CMD} reads version 1: update it` };
    const mediaAt = headerEnd + 1;
    const left = size - mediaAt;
    if (!Number.isSafeInteger(h.mediaBytes) || (h.mediaBytes as number) < 0) return { ok: false, error: "the recording's header has no media size" };
    if ((h.mediaBytes as number) !== left) return { ok: false, error: left < (h.mediaBytes as number) ? `the recording is cut short: ${left} of ${h.mediaBytes} media bytes` : `the recording is the wrong size: ${left} media bytes, the header says ${h.mediaBytes}` };
    if (left === 0) return { ok: false, error: "the recording has no media" };
    if (left > WT_TOTAL_MAX) return { ok: false, error: `the recording is over the ${Math.round(WT_TOTAL_MAX / 1024 / 1024)} MB size limit` };
    const done = cleanDone(h);
    if (!done.ok) return { ok: false, error: done.error };
    if (typeof h.durationMs === "number" && h.durationMs > WT_READER_MAX_MS + 60_000) return { ok: false, error: `a reader's recording is limited to ${WT_READER_MAX_MS / 60_000} minutes` };
    if (!looksLike(done.value.ext, await readAt(fh, mediaAt, 12))) return { ok: false, error: `the media does not look like ${done.value.mime}` };
    const name = checkReaderName(opts.reader ?? h.reader);
    if (!name.ok) return { ok: false, error: `the recording has no reader's name: give one with --reader "Name"` };
    const me = docIdOf(docFile);
    if (h.doc !== me && !opts.force) return { ok: false, error: `this recording was made on ${typeof h.doc === "string" ? shown(h.doc) : "an unnamed doc"}, not ${shown(me)}: pass --force to bring it in here` };
    id = typeof h.id === "string" && WT_ID.test(h.id) ? h.id : freshId();
    const root = loadDocConfig(dirname(docFile)).root;
    if (existsSync(join(root, id))) return { ok: false, error: `${id} is already imported (${basename(root)}/${id})` };
    // Through the store, in route-sized chunks: the same caps, folder checks and writer as the reader route.
    for (let seq = 0, pos = mediaAt; pos < size; seq++) {
      const buf = await readAt(fh, pos, Math.min(WT_CHUNK_MAX, size - pos));
      if (!buf.length) throw new WtError(400, "the recording is cut short");
      await store.chunk(docFile, me, id, seq, buf);
      started = true;
      pos += buf.length;
    }
    const out = await store.finish(docFile, id, done.value, loadKey(true), { reader: name.value });
    return { ok: true, id, dir: out.dir, manifest: out.manifest };
  } catch (e) {
    // abort acts only on a recording this store opened, so a folder that was already there is never removed.
    if (id) await store.abort(id);
    if (e instanceof WtError) return { ok: false, error: e.status === 409 && !started ? `${id} is already imported` : e.message };
    return { ok: false, error: `could not import the recording: ${(e as Error).message}` };
  } finally {
    await fh.close();
  }
}
