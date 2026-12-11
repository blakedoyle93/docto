// The key that tells a note the author's own server filed from a file someone dropped into reviews/ (a git pull, a
// sync, an unzip). The server signs each author note with it; `docto listen` reports only notes whose signature
// holds. The key sits in ~/.docto/listen.key (DOCTO_KEY_DIR moves it, for tests), made 0600 and never overwritten.
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, writeSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { CMD, ENV_PREFIX, STORAGE_PREFIX } from "./brand.js";

/** The env var that moves the key folder (tests, or a person who wants it elsewhere). */
export const KEY_ENV = `${ENV_PREFIX}_KEY_DIR`;

export const keyDir = (): string => process.env[KEY_ENV] || join(homedir(), `.${STORAGE_PREFIX}`);
export const keyPath = (): string => join(keyDir(), "listen.key");

/** Why the key folder cannot be trusted, or null. It must be an absolute path to a real folder (not a link) that is ours and mode 0700. */
export function keyDirProblem(): string | null {
  const dir = keyDir();
  if (!isAbsolute(dir)) return "the key folder is not an absolute path";
  try {
    const st = lstatSync(dir);
    const me = typeof process.getuid === "function" ? process.getuid() : st.uid;
    if (!st.isDirectory()) return "the key folder is not a folder (or is a link)";
    if (st.uid !== me) return "the key folder is not yours";
    if ((st.mode & 0o777) !== 0o700) return "the key folder is not mode 0700";
    return null;
  } catch {
    return "the key folder is missing";
  }
}

/** The key, or null when there is none or the file is not safe to trust: not a regular file, not ours, not exactly 0600, or too short. `create` makes it first when it is missing. */
export function loadKey(create: boolean): Buffer | null {
  // The default folder is made on first use. A folder named by DOCTO_KEY_DIR is the person's to make.
  if (create && !process.env[KEY_ENV]) {
    try { mkdirSync(keyDir(), { recursive: true, mode: 0o700 }); } catch { /* checked next */ }
  }
  if (keyDirProblem()) return null;
  const path = keyPath();
  const read = (): Buffer | null => {
    let fd: number | undefined;
    try {
      fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
      const st = fstatSync(fd);
      const me = typeof process.getuid === "function" ? process.getuid() : st.uid;
      if (!st.isFile() || st.nlink !== 1 || st.uid !== me || (st.mode & 0o777) !== 0o600 || st.size < 32 || st.size > 256) return null;
      const buf = Buffer.alloc(st.size);
      const n = readSync(fd, buf, 0, st.size, 0);
      return n === st.size ? buf : null;
    } catch {
      return null;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };
  const have = read();
  if (have || !create) return have;
  try {
    const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      writeSync(fd, randomBytes(32).toString("hex"));
    } finally {
      closeSync(fd);
    }
  } catch {
    /* it exists (another process made it first) or cannot be made: read decides */
  }
  return read();
}

interface Signed {
  id: string;
  doc: string;
  created: string;
  kind: string;
  /** Present only on notes written before the one view: it still goes into the hash (as "" when absent), so old signatures hold. */
  lens?: string;
  reader: string;
  text: string;
  /** The thread a reply answers. Absent on every other note: it joins the hash only when set, so older signatures hold. */
  to?: string;
  anchor: { recordId: string; scope: string; quote: string };
}

/** HMAC-SHA256 over the fields that make the note what it is. Length-prefixed, so no field can run into the next. */
export function signNote(key: Buffer, r: Signed): string {
  const h = createHmac("sha256", key);
  // Every field `docto listen` prints is in here, and a version tag leads, so a later change of the list cannot match an old signature.
  const fields = [`${CMD}-listen-v1`, r.id, r.doc, r.created, r.kind, r.lens ?? "", r.reader, r.text, r.anchor.recordId, r.anchor.scope, r.anchor.quote];
  if (r.to) fields.push(`to:${r.to}`);
  for (const f of fields) {
    const b = Buffer.from(String(f ?? ""), "utf8");
    h.update(`${b.length}:`);
    h.update(b);
  }
  return h.digest("hex");
}

interface SignedWalkthrough {
  id: string;
  doc: string;
  created: string;
  durationMs: number;
  mime: string;
  media: string;
  bytes: number;
  hasVideo: boolean;
  hasAudio: boolean;
  eventCount: number;
  /** "reader" on a reader's recording (Reader Record), with the reader's name. Absent on the author's. */
  role?: unknown;
  reader?: unknown;
}

/**
 * The same kind of signature for a finished walkthrough: every field `docto listen` prints is in it, under its own version tag (so a
 * note's signature never fits a walkthrough). A reader's recording (role "reader") is signed under v3, which also covers the role and
 * the reader's name: a role stripped from the manifest leaves a v2 check that fails, so it can never pass as the author's.
 * An author's recording stays v2, so the ones already on disk still verify.
 */
export function signWalkthrough(key: Buffer, m: SignedWalkthrough): string {
  const h = createHmac("sha256", key);
  const base = [m.id, m.doc, m.created, m.durationMs, m.mime, m.media, m.bytes, m.hasVideo, m.hasAudio, m.eventCount];
  const fields = m.role === "reader" ? [`${CMD}-listen-walkthrough-v3`, ...base, "reader", m.reader] : [`${CMD}-listen-walkthrough-v2`, ...base];
  for (const f of fields) {
    const b = Buffer.from(String(f ?? ""), "utf8");
    h.update(`${b.length}:`);
    h.update(b);
  }
  return h.digest("hex");
}

export function verifyWalkthrough(key: Buffer, m: SignedWalkthrough, sig: unknown): boolean {
  if (typeof sig !== "string" || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signWalkthrough(key, m), "hex"));
}

/** The author's own reply on a note, signed so `docto listen` can tell it from one an agent or a reader added. */
export function signReply(key: Buffer, noteId: string, doc: string, r: { ts: string; by: string; text: string }): string {
  const h = createHmac("sha256", key);
  for (const f of [`${CMD}-listen-reply-v2`, noteId, doc, r.ts, r.by, r.text]) {
    const b = Buffer.from(String(f ?? ""), "utf8");
    h.update(`${b.length}:`);
    h.update(b);
  }
  return h.digest("hex");
}

export function verifyReply(key: Buffer, noteId: string, doc: string, r: { ts: string; by: string; text: string }, sig: unknown): boolean {
  if (typeof sig !== "string" || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signReply(key, noteId, doc, r), "hex"));
}

export function verifyNote(key: Buffer, r: Signed, sig: unknown): boolean {
  if (typeof sig !== "string" || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signNote(key, r), "hex"));
}
