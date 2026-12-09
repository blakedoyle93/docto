// A .zip written by hand: node:zlib's raw deflate and a CRC-32 table, no dependency. Enough of the format for a
// handful of small files that any unzip opens: local headers, a central directory and the end record. No zip64
// (sizes and counts are checked), no encryption, no data descriptors.
import { deflateRawSync } from "node:zlib";

export interface ZipFile { /** Path inside the archive, with / between parts. */ name: string; data: Uint8Array }

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 as zip, gzip and PNG use it. crc32("123456789") is 0xCBF43926. */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = (TABLE[(c ^ (data[i] as number)) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export const ZIP_MAX_FILES = 1000;
const MAX_BYTES = 0xfffffffe;

/** Why a name may not go into an archive, or null. A name that unzips outside its folder, or over a device, is refused. */
export function zipNameProblem(name: string): string | null {
  if (name === "" || Buffer.byteLength(name, "utf8") > 240) return "is empty or over 240 bytes";
  if (name.startsWith("/") || name.includes("\\") || name.includes(":")) return "must be a relative path with / between parts";
  for (const ch of name) { const c = ch.codePointAt(0) as number; if (c < 32 || (c >= 127 && c <= 159)) return "holds a control character"; }
  const parts = name.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return "has an empty part, . or ..";
  return null;
}

/** MS-DOS date and time, local clock, as the format stores it. Years before 1980 read as 1980. */
function dosStamp(d: Date): { time: number; date: number } {
  const y = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/**
 * The archive as bytes. Each file is deflated, or stored when deflate does not make it smaller. Names are UTF-8
 * (flag bit 11). `comment` is the archive comment at the very end: a reader can tell who wrote the file from its tail.
 */
export function zipBytes(files: readonly ZipFile[], o: { now?: Date; comment?: string } = {}): Buffer {
  if (files.length === 0) throw new Error("a zip needs at least one file");
  if (files.length > ZIP_MAX_FILES) throw new Error(`a zip here holds at most ${ZIP_MAX_FILES} files`);
  const seen = new Set<string>();
  const { time, date } = dosStamp(o.now ?? new Date());
  const comment = Buffer.from(o.comment ?? "", "utf8");
  if (comment.length > 0xffff) throw new Error("the zip comment is too long");
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const why = zipNameProblem(f.name);
    if (why) throw new Error(`zip entry name ${why}`);
    // One name twice (also when only the case differs: macOS and Windows would unpack one over the other).
    const key = f.name.toLowerCase();
    if (seen.has(key)) throw new Error("two zip entries have one name");
    seen.add(key);
    const name = Buffer.from(f.name, "utf8");
    const raw = f.data;
    const packed = deflateRawSync(raw, { level: 9 });
    const stored = packed.length >= raw.length;
    const body = stored ? Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength) : packed;
    if (raw.length > MAX_BYTES || offset + body.length > MAX_BYTES) throw new Error("too large for a plain zip");
    const crc = crc32(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4); // version needed: 2.0 (deflate)
    head.writeUInt16LE(0x0800, 6); // names are UTF-8
    head.writeUInt16LE(stored ? 0 : 8, 8);
    head.writeUInt16LE(time, 10);
    head.writeUInt16LE(date, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    local.push(head, name, body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(0x0314, 4); // made by: unix, 2.0
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(stored ? 0 : 8, 10);
    cen.writeUInt16LE(time, 12);
    cen.writeUInt16LE(date, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt16LE(0, 30); // extra
    cen.writeUInt16LE(0, 32); // comment
    cen.writeUInt16LE(0, 34); // disk
    cen.writeUInt16LE(0, 36); // internal attributes
    cen.writeUInt32LE((0o100644 << 16) >>> 0, 38); // a regular file, rw-r--r--
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...local, dir, end, comment]);
}

/** Does this file's tail say an archive ends here with exactly this comment? */
export function zipHasComment(tail: Uint8Array, comment: string): boolean {
  const c = Buffer.from(comment, "utf8");
  if (tail.length < 22 + c.length) return false;
  const b = Buffer.from(tail.buffer, tail.byteOffset, tail.byteLength);
  const at = b.length - c.length - 22;
  return b.readUInt32LE(at) === 0x06054b50 && b.readUInt16LE(at + 20) === c.length && b.subarray(at + 22).equals(c);
}
