// S10: `docto.config` read for two keys (recordings, keepRecordingsDays), the folder both save and listen use, and the
// serve-start sweep of old media. The refusals keep the defaults and say so in one log line with no absolute path.
import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDocConfig, parseConfig } from "../src/doc-config.js";
import { startServer } from "../src/server.js";
import { startListen } from "../src/listen.js";
import { loadKey } from "../src/listen-key.js";
import { WalkthroughStore, sweepOldMedia } from "../src/walkthrough.js";

const DAY = 24 * 60 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "docto-cfg-")));
const DOC = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n";
const DONE = { mime: "video/webm", ext: "webm", hasVideo: true, hasAudio: true, surface: "browser", durationMs: 1000, events: [] as Record<string, unknown>[] };
let seq = 0;
const newId = () => `wt-20261208T11${String(Math.floor(seq / 60) % 60).padStart(2, "0")}${String(seq++ % 60).padStart(2, "0")}-${(0xdef000 + seq).toString(16)}`;

const oldHome = process.env.HOME;
const servers: Server[] = [];
afterEach(() => {
  process.env.HOME = oldHome;
  for (const s of servers.splice(0)) s.close();
});

/** A project folder with a docto.config and a doc in docs/ below it. */
function project(config: string) {
  const root = tmp();
  const docs = join(root, "docs");
  mkdirSync(docs);
  writeFileSync(join(root, "docto.config"), config);
  writeFileSync(join(docs, "d.md"), DOC);
  return { root, docs, file: join(docs, "d.md") };
}

/** A finished recording on disk, finished `ageDays` ago by its manifest. */
function putRec(root: string, id: string, ageDays: number, opts: { created?: boolean } = {}) {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "media.webm"), "AAAA");
  writeFileSync(join(dir, "events.jsonl"), "{}\n");
  writeFileSync(join(dir, "transcript.json"), "{\"t\":1}\n");
  const when = new Date(Date.now() - ageDays * DAY);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(opts.created === false ? { id } : { id, created: when.toISOString() }));
  if (opts.created === false) utimesSync(join(dir, "manifest.json"), when, when);
  return dir;
}

describe("docto.config: the two keys", () => {
  it("reads recordings and keepRecordingsDays and nothing else; comments, CRLF, a BOM and repeats", () => {
    const k = parseConfig("﻿# note\r\nsource: Notion | x\r\nrecordings: a\r\nrecordings: b\r\nscope: recordings: nope\r\nkeepRecordingsDays: 7\r\n  # recordings: c\n");
    expect(k).toEqual({ recordings: "b", keepRecordingsDays: "7" });
    expect(parseConfig("source: x\nglossary: recordings = y\n")).toEqual({});
  });

  it("scans line by line: 80,000 repeats of each separator stay fast", () => {
    for (const sep of ["\n", "\r", "\r\n", " ", " ", " ", "\t"]) {
      const t0 = Date.now();
      parseConfig(`${sep.repeat(80_000)}recordings: x${sep.repeat(80_000)}`);
      parseConfig(`recordings:${sep.repeat(80_000)}`);
      expect(Date.now() - t0, JSON.stringify(sep)).toBeLessThan(2000);
    }
  });

  it("finds the config in the doc's folder or the nearest parent, defaults without one", () => {
    const p = project("recordings: rec\nkeepRecordingsDays: 5\n");
    const c = loadDocConfig(p.docs);
    expect(c).toMatchObject({ root: join(p.root, "rec"), keepDays: 5, from: join(p.root, "docto.config") });
    writeFileSync(join(p.docs, "docto.config"), "keepRecordingsDays: 0\n");
    expect(loadDocConfig(p.docs)).toMatchObject({ root: join(p.docs, "walkthroughs"), keepDays: 0 });
    const bare = tmp();
    expect(loadDocConfig(bare)).toEqual({ root: join(bare, "walkthroughs"), keepDays: 30, from: null });
  });

  it("allows an absolute folder", () => {
    const away = tmp();
    const p = project(`recordings: ${join(away, "media")}\n`);
    expect(loadDocConfig(p.docs).root).toBe(join(away, "media"));
  });

  it("a bad keepRecordingsDays is one log line and the default", () => {
    for (const bad of ["abc", "-1", "1.5", "999999", "", "7 days", "0x10"]) {
      const p = project(`keepRecordingsDays: ${bad}\n`);
      const log: string[] = [];
      expect(loadDocConfig(p.docs, (l) => log.push(l)).keepDays, bad).toBe(30);
      expect(log, bad).toHaveLength(1);
      expect(log[0]).not.toContain(p.root);
    }
  });
});

describe("docto.config: refused, defaults kept", () => {
  const refuses = (p: { docs: string; root: string }, why: string) => {
    const log: string[] = [];
    const c = loadDocConfig(p.docs, (l) => log.push(l));
    expect(c.root, why).toBe(join(p.docs, "walkthroughs"));
    expect(c.keepDays, why).toBe(30);
    expect(log, why).toHaveLength(1);
    expect(log[0], why).not.toContain(p.root);
  };

  it("a config that is a symlink, a FIFO, a second hard link or over 16 KB is not read", () => {
    const real = join(tmp(), "real.config");
    writeFileSync(real, "recordings: rec\nkeepRecordingsDays: 1\n");
    const a = project("");
    execFileSync("rm", [join(a.root, "docto.config")]);
    symlinkSync(real, join(a.root, "docto.config"));
    refuses(a, "symlink");

    const b = project("");
    execFileSync("rm", [join(b.root, "docto.config")]);
    execFileSync("mkfifo", [join(b.root, "docto.config")]);
    refuses(b, "fifo");

    const c = project("");
    execFileSync("rm", [join(c.root, "docto.config")]);
    linkSync(real, join(c.root, "docto.config"));
    refuses(c, "hard link");

    refuses(project(`recordings: rec\n# ${"x".repeat(17 * 1024)}\n`), "too big");
  });

  it("$HOME, a parent of it, / and a link to it are not recordings folders", () => {
    const home = tmp();
    process.env.HOME = home;
    const root = join(home, "proj");
    const docs = join(root, "docs");
    mkdirSync(docs, { recursive: true });
    writeFileSync(join(docs, "d.md"), DOC);
    symlinkSync(home, join(root, "homelink"));
    for (const v of [home, join(home, ".."), "/", "../..", "../../..", "homelink"]) {
      writeFileSync(join(root, "docto.config"), `recordings: ${v}\nkeepRecordingsDays: 1\n`);
      const log: string[] = [];
      const c = loadDocConfig(docs, (l) => log.push(l));
      expect(c.root, v).toBe(join(docs, "walkthroughs"));
      expect(c.keepDays, v).toBe(1);
      expect(log, v).toHaveLength(1);
      expect(log[0], v).not.toContain(home);
    }
  });

  it("a config in $HOME itself, or above it, is never looked at", () => {
    const home = tmp();
    process.env.HOME = home;
    writeFileSync(join(home, "docto.config"), "recordings: rec\nkeepRecordingsDays: 1\n");
    mkdirSync(join(home, "proj"));
    expect(loadDocConfig(join(home, "proj"))).toMatchObject({ root: join(home, "proj", "walkthroughs"), keepDays: 30, from: null });
    expect(loadDocConfig(home)).toMatchObject({ root: join(home, "walkthroughs"), from: null });
  });

  it("a secrets or key folder name anywhere in the path is refused", () => {
    for (const v of [".ssh/rec", "rec/.env", ".aws", "keys/id_rsa", "x/.git/y", "/etc/ssh/rec", "/root/rec"]) {
      refuses(project(`recordings: ${v}\n`), v);
    }
  });

  it("a folder holding the doc is refused (its * .gitignore would hide the project)", () => {
    refuses(project("recordings: .\n"), "config folder");
    refuses(project("recordings: docs\n"), "doc folder");
    refuses(project("recordings: ..\n"), "parent of the config folder");
  });

  it("an empty value, a control character or an over-long value", () => {
    refuses(project("recordings:\n"), "empty");
    refuses(project("recordings: a‮b\n"), "bidi");
    refuses(project("recordings: a\u0007b\n"), "bell");
    refuses(project(`recordings: ${"a".repeat(400)}\n`), "long");
  });
});

describe("a custom recordings folder is used by save and by listen", () => {
  it("saves under it (with the .gitignore), not under walkthroughs/, and listen reports from it", async () => {
    const key = loadKey(true)!;
    const p = project("recordings: media/walks\n");
    const out: string[] = [];
    const l = startListen(p.docs, (s) => out.push(s), () => {}, { pollMs: 30 });
    await sleep(100);
    const store = new WalkthroughStore({});
    const id = newId();
    await store.chunk(p.file, "d.md", id, 0, Buffer.from("AAAA"));
    const res = await store.finish(p.file, id, DONE, key);
    await sleep(300);
    l.close();
    const folder = join(p.root, "media", "walks");
    expect(res.dir).toBe(join(folder, id));
    expect(readFileSync(join(folder, ".gitignore"), "utf8")).toBe("*\n");
    expect(readdirSync(join(folder, id)).sort()).toEqual(["events.jsonl", "manifest.json", "media.webm"]);
    expect(existsSync(join(p.docs, "walkthroughs"))).toBe(false);
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0]!)).toMatchObject({ event: "walkthrough", id, dir: join(folder, id) });
  });

  it("over HTTP, the answer names the folder it used and no absolute path", async () => {
    const p = project("recordings: rec\n");
    const s = await startServer({ file: p.file, port: 0, author: true, log: () => {} });
    servers.push(s);
    const port = (s.address() as { port: number }).port;
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    const token = /<meta name="docto-author" content="([^"]+)">/.exec(html)?.[1] ?? "";
    const id = newId();
    const h = { "x-docto-author": token };
    const c = await fetch(`http://127.0.0.1:${port}/author/walkthrough/${id}/chunk?seq=0`, { method: "POST", headers: { ...h, "content-type": "application/octet-stream" }, body: "AAAA" });
    expect(c.status).toBe(200);
    const d = await fetch(`http://127.0.0.1:${port}/author/walkthrough/${id}/done`, { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ mime: "video/webm", surface: "browser", hasAudio: true, durationMs: 10, log: [] }) });
    expect(d.status).toBe(200);
    expect(((await d.json()) as { dir: string }).dir).toBe(`rec/${id}`);
    expect(existsSync(join(p.root, "rec", id, "media.webm"))).toBe(true);
    expect(existsSync(join(p.docs, "walkthroughs"))).toBe(false);
  });

  it("a refused folder falls back to walkthroughs/ beside the doc for save and listen alike", async () => {
    const home = tmp();
    process.env.HOME = home;
    const root = join(home, "proj");
    mkdirSync(root);
    writeFileSync(join(root, "d.md"), DOC);
    writeFileSync(join(root, "docto.config"), `recordings: ${home}\n`);
    const store = new WalkthroughStore({ log: () => {} });
    const id = newId();
    await store.chunk(join(root, "d.md"), "d.md", id, 0, Buffer.from("AAAA"));
    expect(existsSync(join(root, "walkthroughs", id))).toBe(true);
    expect(loadDocConfig(root).root).toBe(join(root, "walkthroughs"));
  });
});

describe("keepRecordingsDays: the sweep", () => {
  it("removes media from a recording finished 31 days ago, keeps its transcript, log and manifest; a fresh one is untouched", () => {
    const root = tmp();
    const old = putRec(root, "wt-20261101T100000-aaaaaa", 31);
    const young = putRec(root, "wt-20261201T100000-bbbbbb", 29);
    const log: string[] = [];
    expect(sweepOldMedia(root, 30, Date.now(), (l) => log.push(l))).toBe(1);
    expect(readdirSync(old).sort()).toEqual(["events.jsonl", "manifest.json", "transcript.json"]);
    expect(readFileSync(join(old, "transcript.json"), "utf8")).toBe("{\"t\":1}\n");
    expect(readdirSync(young).sort()).toEqual(["events.jsonl", "manifest.json", "media.webm", "transcript.json"]);
    expect(log).toEqual(["recordings: removed media.webm from wt-20261101T100000-aaaaaa (older than 30 days)"]);
    expect(log.join("\n")).not.toContain(root);
  });

  it("without a readable finish time in the manifest the file time decides", () => {
    const root = tmp();
    const old = putRec(root, "wt-20261101T100000-aaaaaa", 40, { created: false });
    const fresh = putRec(root, "wt-20261201T100000-bbbbbb", 1, { created: false });
    sweepOldMedia(root, 30, Date.now());
    expect(existsSync(join(old, "media.webm"))).toBe(false);
    expect(existsSync(join(fresh, "media.webm"))).toBe(true);
  });

  it("0 keeps everything, however old", () => {
    const root = tmp();
    const old = putRec(root, "wt-20200101T100000-aaaaaa", 2000);
    expect(sweepOldMedia(root, 0, Date.now())).toBe(0);
    expect(existsSync(join(old, "media.webm"))).toBe(true);
  });

  it("leaves a folder with no manifest (still recording), a link, and names that are not recordings", () => {
    const root = tmp();
    const live = join(root, "wt-20261101T100000-cccccc");
    mkdirSync(live);
    writeFileSync(join(live, "media.part"), "AA");
    const other = join(root, "notes");
    mkdirSync(other);
    writeFileSync(join(other, "media.webm"), "AA");
    const target = tmp();
    writeFileSync(join(target, "media.webm"), "AA");
    symlinkSync(target, join(root, "wt-20261101T100000-dddddd"));
    expect(sweepOldMedia(root, 1, Date.now() + 100 * DAY)).toBe(0);
    expect(existsSync(join(live, "media.part"))).toBe(true);
    expect(existsSync(join(other, "media.webm"))).toBe(true);
    expect(existsSync(join(target, "media.webm"))).toBe(true);
    expect(sweepOldMedia(join(root, "missing"), 30, Date.now())).toBe(0);
  });

  it("never sweeps through a link in place of the recordings folder (an archive linked there keeps its media)", () => {
    const archive = tmp();
    const old = putRec(archive, "wt-20261101T100000-eeeeee", 31);
    const docDir = tmp();
    symlinkSync(archive, join(docDir, "walkthroughs"));
    expect(sweepOldMedia(join(docDir, "walkthroughs"), 30, Date.now())).toBe(0);
    expect(existsSync(join(old, "media.webm"))).toBe(true);
  });

  it("refuses an existing folder that holds other files, so its files are never hidden by our .gitignore", async () => {
    const p = project("recordings: assets\n");
    mkdirSync(join(p.root, "assets"), { recursive: true });
    writeFileSync(join(p.root, "assets", "logo.svg"), "<svg/>");
    const store = new WalkthroughStore({ log: () => {} });
    await expect(store.chunk(join(p.docs, "d.md"), "d.md", newId(), 0, Buffer.from("AAAA"))).rejects.toThrow(/already holds other files/);
    expect(existsSync(join(p.root, "assets", ".gitignore"))).toBe(false);
  });

  it("refuses ~ and quoted values for recordings", () => {
    const p = project('recordings: ~/Movies\n');
    expect(loadDocConfig(p.docs).root).toBe(join(p.docs, "walkthroughs"));
    writeFileSync(join(p.root, "docto.config"), 'recordings: "rec"\n');
    expect(loadDocConfig(p.docs).root).toBe(join(p.docs, "walkthroughs"));
  });

  it("runs when serve starts, in the configured folder, with the configured days", async () => {
    const p = project("recordings: rec\nkeepRecordingsDays: 10\n");
    const rec = join(p.root, "rec");
    const a = putRec(rec, "wt-20261101T100000-aaaaaa", 11);
    const b = putRec(rec, "wt-20261101T100001-bbbbbb", 9);
    const log: string[] = [];
    servers.push(await startServer({ file: p.file, port: 0, log: (l) => log.push(l) }));
    expect(existsSync(join(a, "media.webm"))).toBe(false);
    expect(existsSync(join(a, "transcript.json"))).toBe(true);
    expect(existsSync(join(b, "media.webm"))).toBe(true);
    expect(log.filter((l) => l.startsWith("recordings: removed"))).toHaveLength(1);
    expect(log.join("\n")).not.toContain(p.root);
  });

  it("with the default 30 days and no config, a 31-day-old media file goes at serve start", async () => {
    const root = tmp();
    const file = join(root, "d.md");
    writeFileSync(file, DOC);
    const old = putRec(join(root, "walkthroughs"), "wt-20261101T100000-aaaaaa", 31);
    servers.push(await startServer({ file, port: 0, log: () => {} }));
    expect(existsSync(join(old, "media.webm"))).toBe(false);
    expect(existsSync(join(old, "transcript.json"))).toBe(true);
  });
});
