// One output file, written the way docs/BUILDER-CHECKLIST.md "Files and paths" asks: the path is resolved once, no
// segment of it names a secret, a link or a folder in the way is refused, the bytes go to a temp file made with
// O_EXCL beside the target and are moved into place in one step, and a file that is replaced is rechecked first.
// Used by `export --out` and `share --zip`.
import { randomBytes } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readSync, realpathSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve, sep } from "node:path";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";

type Stamp = { dev: number; ino: number; size: number; mtimeMs: number; mode: number };
export type OutPlan = { ok: true; path: string; parent: string; name: string; /** The file there now, ours to replace, as it was when checked. */ old?: Stamp } | { ok: false; error: string };

/** A doc read without blocking on a pipe or following a link placed after the path was resolved. Text is UTF-8 or it is refused. */
export function readRegular(file: string, cap: number): { ok: true; text: string; real: string; dev: number; ino: number } | { ok: false; error: string } {
  let fd: number | undefined;
  try {
    const real = realpathSync.native(file);
    fd = openSync(real, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile()) return { ok: false, error: "it is not a regular file" };
    if (st.size > cap) return { ok: false, error: `it is over ${cap.toLocaleString("en-US")} bytes` };
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) {
      const n = readSync(fd, buf, got, st.size - got, got);
      if (n === 0) break;
      got += n;
    }
    try { return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, got)), real, dev: st.dev, ino: st.ino }; } catch { return { ok: false, error: "it is not valid UTF-8 text" }; }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { ok: false, error: code === "ENOENT" ? "no such file" : code === "EISDIR" ? "it is a folder" : code === "EACCES" ? "it may not be read" : `it could not be read (${code ?? "unknown error"})` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * Where one output file may go. `ext`: the endings it may have. `own`: is the regular file there one this command may
 * replace? `never`: real paths (the source doc) that are never written. `mkdir`: make the folder above when it is missing.
 */
export function planOut(arg: string, o: { flag: string; ext: readonly string[]; own: (path: string, size: number) => boolean; notOwn: string; never?: readonly { dev: number; ino: number }[]; mkdir?: boolean; cwd?: string }): OutPlan {
  const no = (error: string): OutPlan => ({ ok: false, error });
  if (arg === "" || arg.includes("\u0000")) return no(`${o.flag} needs a file path`);
  const abs = isAbsolute(arg) ? resolve(arg) : resolve(o.cwd ?? process.cwd(), arg);
  const name = basename(abs);
  if (!o.ext.some((x) => name.toLowerCase().endsWith(x)) || name.startsWith(".")) return no(`${o.flag} must be a file ending in ${o.ext.join(" or ")}`);
  if (abs.split(sep).some((s) => s !== "" && deniedSegment(s))) return no(`${o.flag} names a secret or credentials file or folder: not written`);
  if (o.mkdir) {
    // Check the deepest folder that is there before making anything under it: a link in the path may lead into secrets.
    let have = dirname(abs);
    while (!existsSync(have) && dirname(have) !== have) have = dirname(have);
    let real: string;
    try { real = realpathSync.native(have); } catch { return no(`${o.flag}: the folder above it cannot be made`); }
    if (inSystemSecrets(real) || real.split(sep).some((s) => s !== "" && deniedSegment(s))) return no(`${o.flag} is in a folder that holds secrets or internals: not written`);
    try { mkdirSync(dirname(abs), { recursive: true }); } catch { return no(`${o.flag}: the folder above it cannot be made`); }
  }
  let parent: string;
  try { parent = realpathSync.native(dirname(abs)); } catch { return no(`${o.flag} is in a folder that does not exist`); }
  if (inSystemSecrets(parent) || parent.split(sep).some((s) => s !== "" && deniedSegment(s))) return no(`${o.flag} is in a folder that holds secrets or internals: not written`);
  const path = parent + sep + name;
  let st: ReturnType<typeof lstatSync>;
  try { st = lstatSync(path); } catch { return { ok: true, path, parent, name }; }
  if (!st.isFile()) return no(`${o.flag} is a link or a folder: not written`);
  if (st.nlink > 1) return no(`${o.flag} has a second name (a hard link): not written`);
  if ((o.never ?? []).some((n) => n.dev === st.dev && n.ino === st.ino)) return no(`${o.flag} is the doc itself: not written`);
  if (!o.own(path, st.size)) return no(o.notOwn);
  return { ok: true, path, parent, name, old: { dev: st.dev, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, mode: st.mode & 0o777 } };
}

/** Write the planned file whole, or not at all. Returns why it was not written, or null. Never an OS error text or a full path. */
export function writeOut(plan: Extract<OutPlan, { ok: true }>, data: string | Uint8Array): string | null {
  const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  const tmp = `${plan.parent}${sep}.${plan.name}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  let fd: number | undefined;
  let made = false;
  try {
    fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), plan.old ? plan.old.mode : 0o644);
    made = true;
    let at = 0;
    while (at < bytes.length) at += writeSync(fd, bytes, at, bytes.length - at);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    if (plan.old) {
      const now = lstatSync(plan.path);
      const was = plan.old;
      if (!now.isFile() || now.nlink > 1 || now.dev !== was.dev || now.ino !== was.ino || now.size !== was.size || now.mtimeMs !== was.mtimeMs) return "it changed while the output was made: nothing was replaced";
      renameSync(tmp, plan.path);
      made = false;
      return null;
    }
    // A new name is taken with link(), which fails when anything has appeared there; rename would replace it.
    try { linkSync(tmp, plan.path); return null; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "EEXIST") return "a file appeared there while the output was made: nothing was written";
      if (code !== "EPERM" && code !== "ENOTSUP" && code !== "EOPNOTSUPP") return `it could not be written (${code ?? "unknown error"})`;
    }
    // A disk with no hard links: make the name itself, still only if nothing is there.
    let nfd: number | undefined;
    let ours = false;
    try {
      nfd = openSync(plan.path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o644);
      ours = true;
      let w = 0;
      while (w < bytes.length) w += writeSync(nfd, bytes, w, bytes.length - w);
      fsyncSync(nfd);
      closeSync(nfd);
      nfd = undefined;
      ours = false;
      return null;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      return code === "EEXIST" ? "a file appeared there while the output was made: nothing was written" : `it could not be written (${code ?? "unknown error"})`;
    } finally {
      if (nfd !== undefined) closeSync(nfd);
      // A file cut off halfway (a full disk) is taken away: the output is whole or absent.
      if (ours) { try { unlinkSync(plan.path); } catch { /* nothing more can be done */ } }
    }
  } catch (e) {
    return `it could not be written (${(e as NodeJS.ErrnoException).code ?? "unknown error"})`;
  } finally {
    if (fd !== undefined) closeSync(fd);
    if (made) { try { unlinkSync(tmp); } catch { /* the temp name stays; the output itself is whole or absent */ } }
  }
}
