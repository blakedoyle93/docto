// Live feedback: tell the author's page when the doc changed on disk. The folder is watched (not the file), because an
// editor, an agent or docto itself replaces the file by writing a temp file and renaming it over the old one, which
// leaves a watch on the old inode silent. Each event is debounced, the file is re-read through a safe open, and
// the callback fires only when the bytes differ from what was last seen: one call per real change.
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync, watch, type FSWatcher } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, sep } from "node:path";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";

const WATCH_MAX_BYTES = 8 * 1024 * 1024;

/**
 * The bytes of a regular file, or null. Opened O_NONBLOCK|O_NOFOLLOW before any stat (a FIFO cannot hang it, a symlink
 * is not followed), then fstat: a regular file with one link and a sane size.
 */
export function readRegular(path: string, cap = WATCH_MAX_BYTES): Buffer | null {
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > cap) return null;
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) {
      const n = readSync(fd, buf, got, st.size - got, got);
      if (n === 0) break;
      got += n;
    }
    return buf.subarray(0, got);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export const hashBytes = (b: Buffer): string => createHash("sha1").update(b).digest("hex");

export interface DocWatch {
  close(): void;
}

/** Whether a folder is one docto will watch: not `/`, `$HOME`'s parents or itself, and no secret-named or system segment. */
function watchable(real: string): boolean {
  if (inSystemSecrets(real)) return false;
  const home = process.env.HOME;
  if (real === sep || (home && (real === home || home.startsWith(`${real}${sep}`)))) return false;
  return !real.split(sep).some((seg) => seg !== "" && deniedSegment(seg));
}

/**
 * Calls `onChange(hash)` once for each change to the doc's bytes. Returns null when the doc or its folder cannot be
 * watched (denied folder, missing file, no watch support). Nothing is read until an event arrives.
 */
export function watchDoc(file: string, onChange: (hash: string) => void, opts: { debounceMs?: number } = {}): DocWatch | null {
  let dir: string;
  let name: string;
  try {
    const real = realpathSync.native(file);
    dir = dirname(real);
    name = basename(real);
    if (!watchable(dir)) return null;
  } catch {
    return null;
  }
  const first = readRegular(join(dir, name));
  if (!first) return null;
  let last = hashBytes(first);
  let timer: NodeJS.Timeout | null = null;
  let closed = false;
  const debounce = opts.debounceMs ?? 120;
  const check = () => {
    timer = null;
    if (closed) return;
    const b = readRegular(join(dir, name));
    if (!b) return;
    const h = hashBytes(b);
    if (h === last) return;
    last = h;
    onChange(h);
  };
  let w: FSWatcher;
  try {
    w = watch(dir, { persistent: false }, (_ev, filename) => {
      if (closed) return;
      if (filename !== null && filename !== undefined && String(filename) !== name) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(check, debounce);
    });
    w.on("error", () => {});
  } catch {
    return null;
  }
  return {
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      w.close();
    },
  };
}
