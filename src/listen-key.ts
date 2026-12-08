// The key that tells a note the author's own server filed from a file someone dropped into reviews/ (a git pull, a
// sync, an unzip). The server signs each author note with it; `docto listen` reports only notes whose signature
// holds. The key sits in ~/.docto/listen.key (DOCTO_KEY_DIR moves it, for tests), made 0600 and never overwritten.
import { closeSync, constants, fstatSync, mkdirSync, openSync, readSync, writeSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

export const keyDir = (): string => process.env.DOCTO_KEY_DIR || join(homedir(), ".docto");
export const keyPath = (): string => join(keyDir(), "listen.key");

/** The key, or null when there is none or the file is not safe to trust: not a regular file, not ours, not exactly 0600, or too short. `create` makes it first when it is missing. */
export function loadKey(create: boolean): Buffer | null {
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
    mkdirSync(keyDir(), { recursive: true, mode: 0o700 });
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
  text: string;
  anchor: { recordId: string };
}

/** HMAC-SHA256 over the fields that make the note what it is. Length-prefixed, so no field can run into the next. */
export function signNote(key: Buffer, r: Signed): string {
  const h = createHmac("sha256", key);
  for (const f of [r.id, r.doc, r.created, r.text, r.anchor.recordId]) {
    const b = Buffer.from(String(f), "utf8");
    h.update(`${b.length}:`);
    h.update(b);
  }
  return h.digest("hex");
}

export function verifyNote(key: Buffer, r: Signed, sig: unknown): boolean {
  if (typeof sig !== "string" || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signNote(key, r), "hex"));
}
