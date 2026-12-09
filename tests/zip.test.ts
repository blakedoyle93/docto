// src/zip.ts: the hand-written archive, read back by a second reader written here and by the system unzip when there is one.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { SHARE_ZIP_MARK, shareDoc, shareZipFolder } from "../src/library.js";
import { crc32, zipBytes, zipHasComment, zipNameProblem } from "../src/zip.js";

/** Reads the archive from its end record, as an unzip does. */
function unzip(b: Buffer): { name: string; data: Buffer }[] {
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  expect(end).toBeGreaterThanOrEqual(0);
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out: { name: string; data: Buffer }[] = [];
  for (let i = 0; i < count; i++) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    const method = b.readUInt16LE(at + 10), crc = b.readUInt32LE(at + 16), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), nameLen = b.readUInt16LE(at + 28), local = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    expect(b.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const body = b.subarray(start, start + packed);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    out.push({ name, data });
    at += 46 + nameLen + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}

describe("zip", () => {
  it("crc32 matches the standard check value", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    expect(crc32(Buffer.alloc(0))).toBe(0);
  });
  it("round-trips text, bytes that do not compress, an empty file and a UTF-8 name", () => {
    const files = [
      { name: "doc/index.html", data: Buffer.from("<p>hello</p>".repeat(500)) },
      { name: "doc/noise.bin", data: randomBytes(4096) },
      { name: "doc/empty.txt", data: Buffer.alloc(0) },
      { name: "doc/caf\u00e9.txt", data: Buffer.from("x") },
    ];
    const z = zipBytes(files, { now: new Date(2026, 11, 10, 9, 30, 0), comment: "mark" });
    const back = unzip(z);
    expect(back.map((f) => f.name)).toEqual(files.map((f) => f.name));
    back.forEach((f, i) => expect(f.data.equals(files[i]!.data)).toBe(true));
    expect(z.length).toBeLessThan(4096 + 1200);
    expect(zipHasComment(z.subarray(z.length - 26), "mark")).toBe(true);
    expect(zipHasComment(z.subarray(z.length - 26), "mork")).toBe(false);
  });
  it("refuses a name that would unpack outside its folder, and one name twice", () => {
    for (const bad of ["", "/abs", "../up", "a/../b", "a//b", "a\\b", "C:/x", "a/./b", "a\nb"]) expect(zipNameProblem(bad)).not.toBeNull();
    expect(zipNameProblem("a/b.txt")).toBeNull();
    expect(() => zipBytes([{ name: "../x", data: Buffer.from("x") }])).toThrow();
    expect(() => zipBytes([{ name: "a", data: Buffer.from("x") }, { name: "A", data: Buffer.from("y") }])).toThrow();
    expect(() => zipBytes([])).toThrow();
  });
  it("names the folder inside from the file name, in safe characters only", () => {
    expect(shareZipFolder("docs/Seat holds (v2).md")).toBe("Seat-holds--v2-");
    expect(shareZipFolder("../.hidden.md")).toBe("hidden");
    expect(shareZipFolder("con.md")).toBe("doc");
    expect(shareZipFolder("\u00e9.md")).toBe("doc");
  });
});

describe("share --zip", () => {
  const DOC = "---\ntitle: Zip me\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a status=approved}\nA claim.\n:::\n";
  const temp = () => { const d = mkdtempSync(join(tmpdir(), "docto-zip-")); writeFileSync(join(d, "plan.md"), DOC); return d; };
  it("writes one zip with the three share files, and replaces only its own", () => {
    const d = temp();
    const out = join(d, "out", "plan.zip");
    const res = shareDoc(join(d, "plan.md"), out, { zip: true });
    expect(res.ok).toBe(true);
    const back = unzip(readFileSync(out));
    expect(back.map((f) => f.name)).toEqual(["plan/index.html", "plan/reviews-export.json", "plan/README.txt"]);
    expect(back[0]!.data.toString("utf8")).toContain("A claim.");
    expect(readdirSync(join(d, "out"))).toEqual(["plan.zip"]);
    expect(zipHasComment(readFileSync(out), SHARE_ZIP_MARK)).toBe(true);
    expect(shareDoc(join(d, "plan.md"), out, { zip: true }).ok).toBe(true);
    const other = join(d, "out", "mine.zip");
    writeFileSync(other, "not ours");
    expect(shareDoc(join(d, "plan.md"), other, { zip: true }).ok).toBe(false);
    expect(readFileSync(other, "utf8")).toBe("not ours");
    const un = spawnSync("unzip", ["-t", out], { encoding: "utf8" });
    if (!un.error) expect(un.status).toBe(0);
  });
  it("writes nothing when the doc has errors", () => {
    const d = temp();
    writeFileSync(join(d, "plan.md"), `${DOC}:::claim{id=c1 section=a}\ndup\n:::\n`);
    expect(shareDoc(join(d, "plan.md"), join(d, "o.zip"), { zip: true }).ok).toBe(false);
    expect(readdirSync(d)).toEqual(["plan.md"]);
  });
});
