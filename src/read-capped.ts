// Reading a file or stdin with a cap, shared by the commands that take text from either.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

/** A file or stdin (-), read in chunks and never past `cap` bytes, so a device that does not end cannot fill memory. */
export function readCapped(from: string, cap: number): { text: string } | { over: true } | { error: string } {
  let fd: number | undefined;
  try {
    fd = from === "-" ? 0 : openSync(from, "r");
    if (fd !== 0 && fstatSync(fd).isFile() && fstatSync(fd).size > cap) return { over: true };
    const chunks: Buffer[] = [];
    let total = 0;
    let waited = 0;
    for (;;) {
      const buf = Buffer.alloc(Math.min(65_536, cap - total));
      let n: number;
      try { n = readSync(fd, buf, 0, buf.length, null); } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === "EOF") break;
        // A non-blocking stdin with nothing to read yet: wait a moment and look again, for up to a minute.
        if (code === "EAGAIN" && waited < 60_000) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); waited += 20; continue; }
        throw e;
      }
      if (n === 0) break;
      chunks.push(buf.subarray(0, n));
      total += n;
      if (total >= cap) return { over: true };
    }
    const all = Buffer.concat(chunks);
    // Text is UTF-8 or it is refused: a lossy decode would write replacement characters into the doc without a word.
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(all) }; } catch { return { error: "it is not valid UTF-8 text" }; }
  } catch (e) {
    return { error: (e as Error).message };
  } finally {
    if (fd !== undefined && fd !== 0) closeSync(fd);
  }
}
