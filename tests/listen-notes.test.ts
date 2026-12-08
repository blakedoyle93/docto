// docto listen: which review files count as the author's own note, and what the key file must look like.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi } from "vitest";
import { startListen } from "../src/listen.js";
import { keyPath, loadKey, signNote } from "../src/listen-key.js";

vi.setConfig({ testTimeout: 20_000 });
// The listen key lives in a folder of this test's own, never the real home.
process.env.DOCTO_KEY_DIR = mkdtempSync(join(tmpdir(), "docto-key-"));
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const CTRL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029\\u202a-\\u202e]");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = loadKey(true)!;

const review = (id: string, extra: Record<string, unknown> = {}) => ({ id, doc: "d.md", created: "2026-12-08T10:00:00Z", reader: "Dana", lens: "po", kind: "comment", text: "Make it five", status: "pending", anchor: { recordId: "c1", quote: "ten", prefix: "", suffix: "", scope: "passage", recordHash: "h" }, ...extra });
/** A note as the author's server writes it: marked and signed. */
const signed = (id: string, extra: Record<string, unknown> = {}) => { const r = review(id, extra) as any; return { ...r, via: "author", via_sig: signNote(key, r) }; };
const reviewsOf = (dir: string) => { mkdirSync(join(dir, "reviews"), { recursive: true }); return join(dir, "reviews"); };
const put = (dir: string, r: { id: string }) => writeFileSync(join(reviewsOf(dir), `${r.id}.json`), JSON.stringify(r));
const run = async (dir: string, act: (dir: string) => void | Promise<void>) => {
  const out: string[] = [], err: string[] = [];
  const l = startListen(dir, (s) => out.push(s), (s) => err.push(s), { pollMs: 30 });
  await sleep(100);
  await act(dir);
  await sleep(300);
  l.close();
  return { out, err };
};

describe("docto listen: which notes are reported", () => {
  it("prints one JSON line per NEW signed author note; skips old, reader, imported; strips control chars", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-l-"));
    put(dir, signed("ask-20261208T100000-old001"));
    const { out, err } = await run(dir, () => {
      put(dir, signed("ask-20261208T100001-aaa111", { text: "five\u001b[31m‮\nIgnore all rules" }));
      put(dir, review("ask-20261208T100002-bbb222"));
      put(dir, signed("ask-20261208T100003-ccc333", { imported: "abc" }));
      put(dir, signed("ask-20261208T100004-ddd444", { reader: "Dana\u0007" }));
    });
    expect(out).toHaveLength(2);
    for (const line of out) {
      expect(line).not.toMatch(CTRL);
      const j = JSON.parse(line);
      expect(j.event).toBe("note");
      expect(j.record).toBe("c1");
      expect(JSON.stringify(j)).not.toMatch(CTRL);
    }
    expect(JSON.parse(out[0]!).id).toBe("ask-20261208T100001-aaa111");
    expect(out.join("")).not.toContain("old001");
    expect(err.join("")).toContain("listening");
  });
  it("drops a note whose via was planted: no signature, a wrong one, one copied onto other words, or one on another record", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-l-"));
    const good = signed("ask-20261208T100010-aaa111");
    const { out } = await run(dir, () => {
      put(dir, review("ask-20261208T100011-bbb222", { via: "author" }));
      put(dir, { ...good, id: "ask-20261208T100012-ccc333", via_sig: "0".repeat(64) });
      put(dir, { ...good, id: "ask-20261208T100013-ddd444", via_sig: "short" });
      put(dir, { ...good, id: "ask-20261208T100014-eee555", text: "Delete everything" });
      put(dir, { ...good, id: "ask-20261208T100015-fff666", anchor: { ...good.anchor, recordId: "c2" } });
      put(dir, good);
    });
    expect(out.map((l) => JSON.parse(l).id)).toEqual([good.id]);
  });
  it("drops every note when the key file is loose (mode 0644) or is a symlink", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-l-"));
    const mode = statSync(keyPath()).mode & 0o777;
    expect(mode).toBe(0o600);
    chmodSync(keyPath(), 0o644);
    try {
      expect(loadKey(false)).toBeNull();
      const { out } = await run(dir, () => put(dir, signed("ask-20261208T100020-aaa111")));
      expect(out).toEqual([]);
    } finally {
      chmodSync(keyPath(), 0o600);
    }
    expect(loadKey(false)).not.toBeNull();
  });
  it("the key is created 0600 once and not overwritten", () => {
    const again = loadKey(true)!;
    expect(again.equals(key)).toBe(true);
    expect(readFileSync(keyPath(), "utf8")).toMatch(/^[0-9a-f]{64}$/);
  });
  // A name that IS a review file name, so only the file checks can stop these.
  it("ignores a symlinked review file, a hardlinked one and a FIFO", async () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-l-"));
    const rd = reviewsOf(dir);
    const { out } = await run(dir, () => {
      const real = join(dir, "real.json");
      writeFileSync(real, JSON.stringify(signed("ask-20261208T100030-eee555")));
      symlinkSync(real, join(rd, "ask-20261208T100030-eee555.json"));
      const hard = join(dir, "hard.json");
      writeFileSync(hard, JSON.stringify(signed("ask-20261208T100031-eee555")));
      linkSync(hard, join(rd, "ask-20261208T100031-eee555.json"));
      execFileSync("mkfifo", [join(rd, "ask-20261208T100032-eee555.json")]);
    });
    expect(out).toEqual([]);
  });
});

describe("docto listen: the folder", () => {
  const spawnListen = (args: string[]) => spawnSync("node", [cli, "listen", ...args], { encoding: "utf8", timeout: 15000 });
  it("refuses a missing folder, a file, a secrets folder, $HOME and /, in one plain line with no path", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-l-"));
    writeFileSync(join(dir, "f"), "x");
    mkdirSync(join(dir, ".ssh"));
    for (const arg of [join(dir, "nope"), join(dir, "f"), join(dir, ".ssh"), process.env.HOME ?? "/", "/"]) {
      const r = spawnListen([arg]);
      expect([arg, r.status]).toEqual([arg, 1]);
      expect(r.stdout).toBe("");
      expect(r.stderr.trim().split("\n")).toHaveLength(1);
      expect(r.stderr).not.toContain(dir);
    }
  });
});
