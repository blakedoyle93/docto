// A recorded walkthrough, as `serve --author` keeps it: the page uploads the media in chunks and, at the end, the pointer
// log. Everything lands in walkthroughs/<id>/ next to the doc: media.<ext>, events.jsonl and a manifest.json signed with
// the local listen key, which is what `docto listen` reports. This store only writes bytes: it runs no model. With the runner on
// (`docto start`), runner.ts transcribes the recording itself (transcribe.ts); otherwise the agent does it from the files (see the docto skill).
import { closeSync, constants, lstatSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { loadDocConfig } from "./doc-config.js";
import { readRegular } from "./watch.js";
import { plainMsg } from "./records.js";
import { signWalkthrough } from "./listen-key.js";

/** An id the page makes up: wt-<day>T<time>-<6 hex>. Anything else is refused before a path is built from it. */
export const WT_ID = /^wt-\d{8}T\d{6}-[0-9a-f]{6}$/;
export const WT_DIR = "walkthroughs";
export const WT_CHUNK_MAX = 8 * 1024 * 1024;
export const WT_TOTAL_MAX = 1024 * 1024 * 1024;
/** Everything under walkthroughs/ together: a new recording is refused past this. */
export const WT_ALL_MAX = 5 * 1024 * 1024 * 1024;
/** A folder with no manifest this old is an abandoned recording and is removed. */
export const WT_STALE_MS = 24 * 60 * 60 * 1000;
export const WT_LOG_MAX_BYTES = 8 * 1024 * 1024;
export const WT_MAX_MS = 60 * 60 * 1000;
export const WT_MAX_EVENTS = 100_000;
/** A recording that sent nothing for this long is over (a closed tab): the next one may start. */
export const WT_IDLE_MS = 60_000;

export class WtError extends Error {
  constructor(readonly status: number, message: string, readonly closeAfter = false) {
    super(message);
  }
}

const MIME = /^(video|audio)\/(webm|mp4|ogg)(?:;.*)?$/i;
const SURFACES = ["browser", "window", "monitor", "none"] as const;
const RECORD_ID = /^[A-Za-z0-9_.:-]{1,100}$/;
const LENS = /^[a-z0-9][a-z0-9-]{0,39}$/;

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);

/** One log line, cut to the shape the page writes: unknown kinds and fields are dropped, text is plain and short. */
export function cleanEvent(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  const t = num(e.t, 0, WT_MAX_MS + 60_000);
  if (t === null || typeof e.kind !== "string") return null;
  const rid = typeof e.recordId === "string" && RECORD_ID.test(e.recordId) ? { recordId: e.recordId } : {};
  switch (e.kind) {
    case "start": {
      const v = (e.viewport ?? {}) as Record<string, unknown>;
      const w = num(v.w, 0, 100_000), h = num(v.h, 0, 100_000);
      const dpr = typeof v.dpr === "number" && v.dpr > 0 && v.dpr <= 16 ? Math.round(v.dpr * 100) / 100 : null;
      return { t, kind: "start", ...(w !== null && h !== null ? { viewport: { w, h, ...(dpr !== null ? { dpr } : {}) } } : {}), ...(typeof e.lens === "string" && LENS.test(e.lens) ? { lens: e.lens } : {}) };
    }
    case "move": {
      const x = num(e.x, -100_000, 100_000), y = num(e.y, -100_000, 100_000);
      return x === null || y === null ? null : { t, kind: "move", x, y, ...rid };
    }
    case "select": {
      if (typeof e.quote !== "string") return null;
      const quote = plainMsg(e.quote).slice(0, 500);
      return quote.trim() ? { t, kind: "select", ...rid, quote } : null;
    }
    case "scroll": {
      const y = num(e.y, -1_000_000, 1_000_000);
      return y === null ? null : { t, kind: "scroll", y };
    }
    case "stop":
      return { t, kind: "stop" };
    default:
      return null;
  }
}

/** A conversation id: a recording's id or a note's thread id. */
export const THREAD_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/** thread: the conversation this recording continues (Record more), so the runner resumes it. Not signed: it only picks which saved session to resume. */
export interface WtDone { mime: string; ext: string; hasVideo: boolean; hasAudio: boolean; surface: string; durationMs: number; events: Record<string, unknown>[]; thread?: string }

/** The body of the finishing call, checked. Events that do not fit the shape are dropped, not an error. */
export function cleanDone(body: unknown): { ok: true; value: WtDone } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, error: "body must be a JSON object" };
  const o = body as Record<string, unknown>;
  const m = typeof o.mime === "string" ? MIME.exec(o.mime.trim()) : null;
  if (!m) return { ok: false, error: "mime must be a video or audio webm, mp4 or ogg" };
  // A clock that ran past the hour limit is clamped to it, not refused: the recording is still worth keeping.
  const rawMs = num(o.durationMs, 0, Number.MAX_SAFE_INTEGER);
  const durationMs = rawMs === null ? null : Math.min(rawMs, WT_MAX_MS);
  if (durationMs === null) return { ok: false, error: "durationMs must be a number of milliseconds" };
  if (!Array.isArray(o.log)) return { ok: false, error: "log must be a list" };
  if (o.log.length > WT_MAX_EVENTS) return { ok: false, error: `the log has more than ${WT_MAX_EVENTS} events` };
  const events: Record<string, unknown>[] = [];
  for (const r of o.log) {
    const c = cleanEvent(r);
    if (c) events.push(c);
  }
  const surface = typeof o.surface === "string" && (SURFACES as readonly string[]).includes(o.surface) ? o.surface : "none";
  const kind = (m[1] as string).toLowerCase();
  const thread = typeof o.thread === "string" && THREAD_RE.test(o.thread) ? { thread: o.thread } : {};
  return { ok: true, value: { mime: `${kind}/${(m[2] as string).toLowerCase()}`, ext: (m[2] as string).toLowerCase(), hasVideo: kind === "video", hasAudio: o.hasAudio === true, surface, durationMs, events, ...thread } };
}

const REPLY_FILE = "reply.json";
const REPLY_MAX_BYTES = 64 * 1024;
const REPLY_KEEP = 20;

/** The runner's reply to a recording, kept in its folder so it outlives the say log's window. Temp file in the folder, then rename. Throws on failure. */
export function writeReply(dir: string, lines: string[], at: string): void {
  const tmp = join(dir, `${REPLY_FILE}.${process.pid}.tmp`);
  rmSync(tmp, { force: true });
  try {
    const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try { writeFileSync(fd, `${JSON.stringify({ lines, at })}\n`); } finally { closeSync(fd); }
    renameSync(tmp, join(dir, REPLY_FILE));
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

/** The newest recordings' replies, as untrusted data (the caller cleans the text): id, time, lines. Oldest first. */
export function readReplies(root: string): { id: string; at: string; lines: string[] }[] {
  let names: string[] = [];
  try { if (lstatSync(root).isDirectory()) names = readdirSync(root).filter((n) => WT_ID.test(n)).sort().slice(-REPLY_KEEP); } catch { return []; }
  const out: { id: string; at: string; lines: string[] }[] = [];
  for (const id of names) {
    try {
      if (!lstatSync(join(root, id)).isDirectory()) continue;
      const b = readRegular(join(root, id, REPLY_FILE), REPLY_MAX_BYTES);
      if (!b) continue;
      const o = JSON.parse(b.toString("utf8")) as Record<string, unknown>;
      if (typeof o !== "object" || o === null || typeof o.at !== "string" || !Number.isFinite(Date.parse(o.at)) || !Array.isArray(o.lines)) continue;
      const lines = o.lines.filter((l): l is string => typeof l === "string").slice(0, 24);
      if (lines.length) out.push({ id, at: o.at, lines });
    } catch { /* not a reply we can use */ }
  }
  return out;
}

const MEDIA_EXT = [".webm", ".mp4", ".ogg", ".m4a", ".mp3", ".wav", ".mov", ".mkv", ".opus", ".flac", ".aac", ".part"];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes media files from finished recordings older than `days` (0 keeps all). Age is the manifest's finish time, else
 * its file time. transcript.json, events.jsonl and manifest.json stay. One log line per file, never a path.
 */
export function sweepOldMedia(root: string, days: number, now: number, log?: (line: string) => void): number {
  if (days <= 0) return 0;
  let names: string[];
  // A link in place of the folder is not ours (save and listen refuse it too): an archive linked there is never swept.
  try { if (!lstatSync(root).isDirectory()) return 0; names = readdirSync(root); } catch { return 0; }
  let removed = 0;
  for (const n of names) {
    if (!WT_ID.test(n)) continue;
    const dir = join(root, n);
    try {
      const dst = lstatSync(dir);
      if (!dst.isDirectory()) continue;
      const mf = join(dir, "manifest.json");
      const mst = lstatSync(mf);
      if (!mst.isFile()) continue;
      let finished = mst.mtimeMs;
      const bytes = readRegular(mf, 16 * 1024);
      if (bytes) {
        try {
          const m: unknown = JSON.parse(bytes.toString("utf8"));
          const c = typeof m === "object" && m !== null ? (m as Record<string, unknown>).created : undefined;
          const t = typeof c === "string" ? Date.parse(c) : NaN;
          if (Number.isFinite(t)) finished = t;
        } catch { /* the file time stands */ }
      }
      if (now - finished <= days * DAY_MS) continue;
      // The folder must still be the one checked above, not a link swapped in since.
      const same = (p: string, st: { ino: number; dev: number }): boolean => { const a = lstatSync(p); return a.isDirectory() && a.ino === st.ino && a.dev === st.dev; };
      for (const f of readdirSync(dir)) {
        if (!(MEDIA_EXT.some((x) => f.endsWith(x)) || f === "transcript.vtt") || f.length > 80) continue;
        try {
          if (!lstatSync(join(dir, f)).isFile()) continue;
          if (!same(dir, dst)) break;
          unlinkSync(join(dir, f));
          removed++;
          log?.(`recordings: removed ${plainMsg(f)} from ${n} (older than ${days} days)`);
        } catch { /* gone, or not ours to remove */ }
      }
      // Frames the runner cut: frames/*.jpg (a real folder only, never a link).
      try {
        const fdir = join(dir, "frames");
        const fst = lstatSync(fdir);
        if (fst.isDirectory() && same(dir, dst)) {
          for (const f of readdirSync(fdir)) {
            if (!/^f-\d{1,6}\.jpg$/.test(f)) continue;
            try {
              if (!lstatSync(join(fdir, f)).isFile() || !same(fdir, fst) || !same(dir, dst)) continue;
              unlinkSync(join(fdir, f));
              removed++;
              log?.(`recordings: removed frame ${plainMsg(f)} from ${n} (older than ${days} days)`);
            } catch { /* gone, or not ours to remove */ }
          }
        }
      } catch { /* no frames */ }
    } catch { /* not a finished recording */ }
  }
  return removed;
}

interface Session { next: number; bytes: number; doc: string; dir: string; started: number; last: number; chain: Promise<void>; failed: boolean }

/** Which recordings are under way, and the files they write. One at a time. */
export class WalkthroughStore {
  private live = new Map<string, Session>();
  constructor(private opts: { maxChunk?: number; maxTotal?: number; maxAll?: number; idleMs?: number; now?: () => number; log?: (line: string) => void } = {}) {}
  private now = () => (this.opts.now ?? Date.now)();

  private dirOf(docFile: string, id: string): { root: string; dir: string } {
    // `recordings:` in docto.config may move the folder; the default is walkthroughs/ beside the doc.
    const root = loadDocConfig(dirname(docFile), this.opts.log).root;
    return { root, dir: join(root, id) };
  }

  /** The folder beside the doc must be a real folder of ours, not a link someone put there. */
  private ensureRoot(root: string): void {
    try {
      const st = lstatSync(root);
      if (!st.isDirectory()) throw new WtError(500, "the recordings folder is not a folder: move it aside");
      // An existing folder that already holds other work (no .gitignore, no recordings) would have its files hidden from git
      // by our `*` .gitignore: refuse it, so `recordings: assets` cannot quietly untrack a project folder.
      let names: string[] = [];
      try { names = readdirSync(root); } catch { /* unreadable: the writes below will say so */ }
      if (names.length && !names.includes(".gitignore") && !names.some((n) => WT_ID.test(n))) throw new WtError(500, "the recordings folder already holds other files: name a new or empty folder in docto.config");
    } catch (e) {
      if (e instanceof WtError) throw e;
      try { mkdirSync(root, { mode: 0o700, recursive: true }); } catch { throw new WtError(500, "could not make the recordings folder"); }
    }
    // Recordings are the person's, and large: never committed by accident. wx: never through a link, and an existing file is left as it is.
    try { writeFileSync(join(root, ".gitignore"), "*\n", { flag: "wx" }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw new WtError(500, "could not make the recordings folder"); }
  }

  /** Removes folders with no manifest that are over a day old (a tab that never finished), and returns the bytes the rest hold. */
  private sweep(root: string): number {
    let total = 0;
    const t = this.now();
    let names: string[] = [];
    try { names = readdirSync(root); } catch { return 0; }
    for (const n of names) {
      if (!WT_ID.test(n) || this.live.has(n)) continue;
      const dir = join(root, n);
      try {
        const st = lstatSync(dir);
        if (!st.isDirectory()) continue;
        let finished = false;
        try { finished = lstatSync(join(dir, "manifest.json")).isFile(); } catch { /* no manifest */ }
        if (!finished && t - st.mtimeMs > WT_STALE_MS) { rmSync(dir, { recursive: true, force: true }); this.opts.log?.(`walkthroughs: removed ${n} (never finished, over a day old)`); continue; }
        for (const f of readdirSync(dir)) {
          try { const fs = lstatSync(join(dir, f)); if (fs.isFile()) total += fs.size; } catch { /* gone */ }
        }
      } catch { /* not ours to size */ }
    }
    return total;
  }

  /** Appends chunk `seq` of recording `id`. Chunks arrive in order: 0 first, then each next one. */
  async chunk(docFile: string, docName: string, id: string, seq: number, data: Buffer): Promise<{ bytes: number }> {
    if (!WT_ID.test(id)) throw new WtError(400, "invalid walkthrough id");
    if (!Number.isInteger(seq) || seq < 0) throw new WtError(400, "seq must be a whole number from 0");
    const maxChunk = this.opts.maxChunk ?? WT_CHUNK_MAX, maxTotal = this.opts.maxTotal ?? WT_TOTAL_MAX;
    if (data.length === 0) throw new WtError(400, "an empty chunk");
    if (data.length > maxChunk) throw new WtError(413, `that chunk is over ${Math.round(maxChunk / 1024 / 1024)} MB`, true);
    let s = this.live.get(id);
    if (seq === 0) {
      if (s) throw new WtError(409, "this recording has started already");
      const t = this.now(), idle = this.opts.idleMs ?? WT_IDLE_MS;
      for (const [k, v] of this.live) if (t - v.last > idle) this.live.delete(k);
      if (this.live.size > 0) throw new WtError(409, "another recording is running or still being saved: wait a minute and try again");
      const { root, dir } = this.dirOf(docFile, id);
      this.ensureRoot(root);
      const maxAll = this.opts.maxAll ?? WT_ALL_MAX;
      if (this.sweep(root) >= maxAll) throw new WtError(413, `the recordings folder holds ${Math.round(maxAll / 1024 / 1024 / 1024)} GB already: delete some and start again`);
      try { mkdirSync(dir, { mode: 0o700 }); } catch (e) { throw new WtError((e as NodeJS.ErrnoException).code === "EEXIST" ? 409 : 500, "could not make the recording folder"); }
      s = { next: 0, bytes: 0, doc: docName, dir, started: t, last: t, chain: Promise.resolve(), failed: false };
      this.live.set(id, s);
    }
    if (!s) throw new WtError(404, "no such recording is running: start again");
    if (s.failed) throw new WtError(500, "the recording could not be written");
    if (seq !== s.next) throw new WtError(409, `expected chunk ${s.next}, got ${seq}`);
    if (this.now() - s.started > WT_MAX_MS + 60_000) throw new WtError(413, `a recording is limited to ${WT_MAX_MS / 60_000} minutes: stop and start a new one`, true);
    if (s.bytes + data.length > maxTotal) throw new WtError(413, `a recording is limited to ${Math.round(maxTotal / 1024 / 1024)} MB: stop and start a new one`, true);
    // Reserved before the first await, so two chunks arriving together cannot both take the same place.
    s.next++;
    s.bytes += data.length;
    s.last = this.now();
    const part = join(s.dir, "media.part");
    const write = async () => {
      const fh = await open(part, constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0), 0o600);
      try { await fh.write(data); } finally { await fh.close(); }
    };
    const run = s.chain.then(write);
    s.chain = run.catch(() => { (s as Session).failed = true; });
    try { await run; } catch { throw new WtError(500, "the recording could not be written"); }
    return { bytes: s.bytes };
  }

  /** Closes recording `id`: media named by its type, the log, and the signed manifest. Returns what was written. */
  async finish(docFile: string, id: string, done: WtDone, key: Buffer | null): Promise<{ dir: string; media: string; signed: boolean; manifest: Record<string, unknown> }> {
    if (!WT_ID.test(id)) throw new WtError(400, "invalid walkthrough id");
    const s = this.live.get(id);
    if (!s || s.next === 0) throw new WtError(404, "no such recording is running");
    await s.chain;
    if (s.failed) { this.live.delete(id); throw new WtError(500, "the recording could not be written"); }
    this.live.delete(id);
    const media = `media.${done.ext}`;
    renameSync(join(s.dir, "media.part"), join(s.dir, media));
    const events = join(s.dir, "events.jsonl");
    writeFileSync(events, done.events.map((e) => JSON.stringify(e)).join("\n") + (done.events.length ? "\n" : ""), { flag: "wx", mode: 0o600 });
    const manifest: Record<string, unknown> = { id, doc: s.doc, created: new Date().toISOString(), durationMs: done.durationMs, mime: done.mime, media, bytes: s.bytes, hasVideo: done.hasVideo, hasAudio: done.hasAudio, surface: done.surface, events: "events.jsonl", eventCount: done.events.length };
    if (key) manifest.sig = signWalkthrough(key, manifest as never);
    // After the signature, which does not cover it: the thread only names a saved session to resume, it widens nothing.
    if (done.thread && done.thread !== id) manifest.thread = done.thread;
    const tmp = join(s.dir, `manifest.json.${process.pid}.tmp`);
    const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try { writeFileSync(fd, `${JSON.stringify(manifest, null, 2)}\n`); } finally { closeSync(fd); }
    renameSync(tmp, join(s.dir, "manifest.json"));
    return { dir: s.dir, media, signed: !!key, manifest };
  }
}
