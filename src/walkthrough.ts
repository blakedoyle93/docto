// A recorded walkthrough, as `serve --author` keeps it: the page uploads the media in chunks and, at the end, the pointer
// log. Everything lands in walkthroughs/<id>/ next to the doc: media.<ext>, events.jsonl and a manifest.json signed with
// the local listen key, which is what `docto listen` reports. This store only writes bytes: it runs no model. With the runner on
// (`docto start`), runner.ts transcribes the recording itself (transcribe.ts); otherwise the agent does it from the files (see the docto skill).
import { closeSync, constants, lstatSync, mkdirSync, openSync, readdirSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { loadDocConfig } from "./doc-config.js";
import { CMD } from "./brand.js";
import { readRegular } from "./watch.js";
import { plainMsg } from "./records.js";
import { signWalkthrough } from "./listen-key.js";
import { parseVtt } from "./transcribe.js";
import { MAX_ELEMENT_KEY, validElementKey } from "./elements.js";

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
/** A reader's recording (no author token) stops here; the author's keeps WT_MAX_MS. The reader route (P4) enforces it too. */
export const WT_READER_MAX_MS = 20 * 60 * 1000;
export const WT_MAX_EVENTS = 100_000;
/** Where a reader's page (no author token) sends its recording. The route itself is Reader Record P4. */
export const WT_READER_UPLOAD = "/reader/walkthrough/";
/**
 * A recording a static page saves for `docto record import` (Reader Record P4): this magic line, one JSON header line
 * ({v:1, id, doc, title, reader, mime, surface, hasAudio, durationMs, log, mediaBytes}), then the raw media bytes. A header line
 * plus raw media needs no base64 (+33%), no zip or CRC code in the page, and the import can copy the media straight across.
 */
export const REC_MAGIC = `${CMD.toUpperCase()}-REC 1\n`;
export const REC_EXT = `.${CMD}-rec`;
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
/** Log v2 (docs/research/2026-12-11-reader-record-log-v2.md): a record's hash as the page writes it (data-hash). */
const HASH = /^[0-9a-f]{8,64}$/;
export const WT_LOG_HASHES_MAX = 2000;
export const WT_LOG_VIEW_MAX = 40;

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);

/** One log line, cut to the shape the page writes: unknown kinds and fields are dropped, text is plain and short. */
export function cleanEvent(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  const t = num(e.t, 0, WT_MAX_MS + 60_000);
  if (t === null || typeof e.kind !== "string") return null;
  const rid = typeof e.recordId === "string" && RECORD_ID.test(e.recordId) ? { recordId: e.recordId } : {};
  // v2: the element under the pointer, only with the record it belongs to (the review anchor's rule).
  const el = rid.recordId && typeof e.el === "string" && e.el.length <= MAX_ELEMENT_KEY && validElementKey(e.el) ? { el: e.el } : {};
  switch (e.kind) {
    case "start": {
      const v = (e.viewport ?? {}) as Record<string, unknown>;
      const w = num(v.w, 0, 100_000), h = num(v.h, 0, 100_000);
      const dpr = typeof v.dpr === "number" && v.dpr > 0 && v.dpr <= 16 ? Math.round(v.dpr * 100) / 100 : null;
      const v2: Record<string, unknown> = {};
      if (e.v === 2) {
        v2.v = 2;
        if (e.role === "reader" || e.role === "author") v2.role = e.role;
        if (typeof e.hashes === "object" && e.hashes !== null && !Array.isArray(e.hashes)) {
          // No prototype: a record id may be "__proto__", and it stays an ordinary key.
          const out: Record<string, string> = Object.create(null);
          let n = 0;
          for (const [k, hv] of Object.entries(e.hashes as Record<string, unknown>)) {
            if (n >= WT_LOG_HASHES_MAX) break;
            if (RECORD_ID.test(k) && typeof hv === "string" && HASH.test(hv)) { out[k] = hv; n++; }
          }
          v2.hashes = out;
        }
      }
      return { t, kind: "start", ...v2, ...(w !== null && h !== null ? { viewport: { w, h, ...(dpr !== null ? { dpr } : {}) } } : {}), ...(typeof e.lens === "string" && LENS.test(e.lens) ? { lens: e.lens } : {}) };
    }
    case "move": {
      const x = num(e.x, -100_000, 100_000), y = num(e.y, -100_000, 100_000);
      return x === null || y === null ? null : { t, kind: "move", x, y, ...rid, ...el };
    }
    case "select": {
      if (typeof e.quote !== "string") return null;
      const quote = plainMsg(e.quote).slice(0, 500);
      return quote.trim() ? { t, kind: "select", ...rid, ...el, quote } : null;
    }
    case "view": {
      if (!Array.isArray(e.ids)) return null;
      const ids: string[] = [];
      for (const i of e.ids) {
        if (ids.length >= WT_LOG_VIEW_MAX) break;
        if (typeof i === "string" && RECORD_ID.test(i) && !ids.includes(i)) ids.push(i);
      }
      return { t, kind: "view", ids };
    }
    case "open":
    case "close":
      return rid.recordId ? { t, kind: e.kind, ...rid } : null;
    case "click":
      return { t, kind: "click", ...rid, ...el };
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
  // One start event: a log of repeated starts (each carrying hashes, and a role once written) could pass WT_MAX_EVENTS and still outgrow EVENTS_MAX.
  let started = false;
  for (const r of o.log) {
    const c = cleanEvent(r);
    if (!c) continue;
    if (c.kind === "start") { if (started) continue; started = true; }
    events.push(c);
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

/** Who made a recording that is not the author's: a reader, by name (the review rule's name, already checked). */
export interface WtReader { reader: string }

/**
 * Writes events.jsonl and manifest.json into a recording folder whose media is already in place. The one writer for both the
 * routes and `docto record import`. A reader's recording is marked role "reader" with the reader's name, both under the signature
 * (listen-key v3), and its start event says reader whatever was sent.
 */
export function writeRecording(dir: string, r: { id: string; doc: string; done: WtDone; bytes: number; media: string; key: Buffer | null; who?: WtReader; created?: string }): Record<string, unknown> {
  const evs = r.who ? r.done.events.map((e) => (e.kind === "start" ? { ...e, role: "reader" } : e)) : r.done.events;
  writeFileSync(join(dir, "events.jsonl"), evs.map((e) => JSON.stringify(e)).join("\n") + (evs.length ? "\n" : ""), { flag: "wx", mode: 0o600 });
  const d = r.done;
  const manifest: Record<string, unknown> = { id: r.id, doc: r.doc, created: r.created ?? new Date().toISOString(), durationMs: d.durationMs, mime: d.mime, media: r.media, bytes: r.bytes, hasVideo: d.hasVideo, hasAudio: d.hasAudio, surface: d.surface, events: "events.jsonl", eventCount: evs.length };
  // A reader's role and name are under the signature (v3): a manifest with them stripped no longer verifies, so it never passes as the author's.
  if (r.who) { manifest.role = "reader"; manifest.reader = r.who.reader; }
  if (r.key) manifest.sig = signWalkthrough(r.key, manifest as never);
  // After the signature, which does not cover it: the thread only names a saved session to resume, it widens nothing.
  if (!r.who && d.thread && d.thread !== r.id) manifest.thread = d.thread;
  const tmp = join(dir, `manifest.json.${process.pid}.tmp`);
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try { writeFileSync(fd, `${JSON.stringify(manifest, null, 2)}\n`); } finally { closeSync(fd); }
  renameSync(tmp, join(dir, "manifest.json"));
  return manifest;
}

interface Session { next: number; bytes: number; doc: string; dir: string; started: number; last: number; chain: Promise<void>; failed: boolean }

/** Which recordings are under way, and the files they write. One at a time. */
export class WalkthroughStore {
  private live = new Map<string, Session>();
  /** maxMs: the longest a recording may run (WT_MAX_MS, or WT_READER_MAX_MS for the reader route's store). */
  constructor(private opts: { maxChunk?: number; maxTotal?: number; maxAll?: number; maxMs?: number; idleMs?: number; now?: () => number; log?: (line: string) => void } = {}) {}
  /** The longest this store's recordings may run. */
  get maxMs(): number { return this.opts.maxMs ?? WT_MAX_MS; }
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
    if (this.now() - s.started > this.maxMs + 60_000) throw new WtError(413, `a recording is limited to ${this.maxMs / 60_000} minutes: stop and start a new one`, true);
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

  /** Ends recording `id` without keeping it: its place is freed and its folder removed. For a recording refused at the end (over the limit, no name). */
  async abort(id: string): Promise<void> {
    const s = this.live.get(id);
    if (!s) return;
    this.live.delete(id);
    await s.chain.catch(() => undefined);
    rmSync(s.dir, { recursive: true, force: true });
  }

  /** Closes recording `id`: media named by its type, the log, and the signed manifest. Returns what was written. who: a reader's recording (the reader route). */
  async finish(docFile: string, id: string, done: WtDone, key: Buffer | null, who?: WtReader): Promise<{ dir: string; media: string; signed: boolean; manifest: Record<string, unknown> }> {
    if (!WT_ID.test(id)) throw new WtError(400, "invalid walkthrough id");
    const s = this.live.get(id);
    if (!s || s.next === 0) throw new WtError(404, "no such recording is running");
    await s.chain;
    if (s.failed) { this.live.delete(id); throw new WtError(500, "the recording could not be written"); }
    this.live.delete(id);
    const media = `media.${done.ext}`;
    renameSync(join(s.dir, "media.part"), join(s.dir, media));
    const manifest = writeRecording(s.dir, { id, doc: s.doc, done, bytes: s.bytes, media, key, ...(who ? { who } : {}) });
    return { dir: s.dir, media, signed: !!key, manifest };
  }
}

// ---- Pick 5: what was said and seen at a moment of a finished recording, for the author's page (a reply line that starts with m:ss folds it out).
// Read only. The page names a recording id and whole seconds, never a file: every name below is made here.

/** The longest span one fold covers, in seconds. */
export const SPAN_MAX_S = 30;
/** At most this many cues come back for one span, each cut to SPAN_TEXT_MAX characters. */
export const SPAN_CUES_MAX = 40;
export const SPAN_TEXT_MAX = 600;
/** A frame further than this from the moment asked for is not "the frame at that time". */
export const FRAME_NEAR_S = 30;
export const FRAME_MAX_BYTES = 4 * 1024 * 1024;
const SPAN_VTT_MAX = 2 * 1024 * 1024;
const FRAME_FILE = /^f-(\d{1,6})\.jpg$/;
const FRAMES_LIST_MAX = 500;

/** Same folder as when it was first looked at: a real folder with that inode, not a link swapped in since. */
const sameDir = (p: string, st: { ino: number; dev: number }): boolean => { try { const a = lstatSync(p); return a.isDirectory() && a.ino === st.ino && a.dev === st.dev; } catch { return false; } };

interface WtFound { dir: string; frames: string | null; durationMs: number | null; hasVideo: boolean }

/**
 * Finished recording `id` of doc `doc` under `root`: root, the recording and its frames folder are real folders (never links, checked again by inode
 * after resolving), and its manifest names this doc. Null otherwise: a page never reads another doc's recording, nor one with no manifest.
 */
function wtFolder(root: string, id: string, doc: string): WtFound | null {
  if (!WT_ID.test(id)) return null;
  try {
    const rst = lstatSync(root);
    if (!rst.isDirectory()) return null;
    const dir = join(root, id);
    const dst = lstatSync(dir);
    if (!dst.isDirectory()) return null;
    const rootReal = realpathSync.native(root), dirReal = realpathSync.native(dir);
    if (dirReal !== join(rootReal, id) || !sameDir(rootReal, rst) || !sameDir(dirReal, dst)) return null;
    const mb = readRegular(join(dirReal, "manifest.json"), 16 * 1024);
    if (!mb) return null;
    const m: unknown = JSON.parse(mb.toString("utf8"));
    if (typeof m !== "object" || m === null) return null;
    const o = m as Record<string, unknown>;
    if (o.doc !== doc) return null;
    const d = o.durationMs;
    const durationMs = typeof d === "number" && Number.isFinite(d) && d >= 0 ? Math.round(d) : null;
    let frames: string | null = null;
    try {
      const f = join(dirReal, "frames");
      const fst = lstatSync(f);
      // A link at frames/, or one that resolves outside the recording, is not ours to read.
      if (fst.isDirectory() && realpathSync.native(f) === f && sameDir(f, fst)) frames = f;
    } catch { /* no frames */ }
    return { dir: dirReal, frames, durationMs, hasVideo: o.hasVideo !== false };
  } catch { return null; }
}

/** The seconds of the frames saved in a frames folder (f-<sec>.jpg, as the runner names them), ascending. A folder of more than FRAMES_LIST_MAX names has no frames. */
function frameSecs(frames: string | null): number[] {
  if (!frames) return [];
  let names: string[];
  try { names = readdirSync(frames); } catch { return []; }
  // The runner writes at most a few dozen: a crowded folder is not one it wrote, and a subset of it could skip the nearest frame.
  if (names.length > FRAMES_LIST_MAX) return [];
  const out: number[] = [];
  for (const n of names) {
    const m = FRAME_FILE.exec(n);
    // Only the name the runner writes: f-7.jpg, never f-007.jpg.
    if (!m || String(Number(m[1])) !== m[1]) continue;
    try { const st = lstatSync(join(frames, n)); if (st.isFile() && st.size > 0 && st.size <= FRAME_MAX_BYTES) out.push(Number(m[1])); } catch { /* gone */ }
  }
  return out.sort((a, b) => a - b);
}

const nearest = (secs: number[], at: number): number | null => {
  let best: number | null = null;
  for (const s of secs) if (Math.abs(s - at) <= FRAME_NEAR_S && (best === null || Math.abs(s - at) < Math.abs(best - at))) best = s;
  return best;
};

export interface WtSpan {
  from: number; to: number;
  /** The recording's length, when its manifest says. */
  durationMs: number | null;
  /** False for a voice-only recording: it has no frames to show. */
  hasVideo: boolean;
  /** `from` is after the end of the recording: no words, no frame. */
  past: boolean;
  /** Whether a transcript is saved at all (it is removed with old media). */
  transcript: boolean;
  /** The cues that start in [from, to), or the one being said at `from` when none starts there. at: whole seconds. */
  words: { at: number; text: string }[];
  /** The second of the saved frame nearest `from` (within FRAME_NEAR_S), or null. */
  frame: number | null;
}

/**
 * What was said from `from` to `to` (whole seconds; at most SPAN_MAX_S, `to` is pulled in) in finished recording `id`, and which saved frame is
 * nearest `from`. Null when there is no such finished recording. Text is plain (hidden characters replaced) and capped.
 */
export function readSpan(root: string, id: string, doc: string, from: number, to: number): WtSpan | null {
  const f = wtFolder(root, id, doc);
  if (!f || !Number.isInteger(from) || !Number.isInteger(to) || from < 0) return null;
  const durationMs = f.durationMs;
  const end = Math.min(Math.max(to, from + 1), from + SPAN_MAX_S);
  const base = { from, to: end, durationMs, hasVideo: f.hasVideo };
  if (durationMs !== null && from * 1000 > durationMs) return { ...base, past: true, transcript: false, words: [], frame: null };
  const vb = readRegular(join(f.dir, "transcript.vtt"), SPAN_VTT_MAX);
  const words: { at: number; text: string }[] = [];
  if (vb) {
    const segs = parseVtt(vb.toString("utf8"));
    const a = from * 1000, b = end * 1000;
    // The cue being said at `from` comes first (stamps are rounded down, so it often starts a moment before), then every cue that starts in the span.
    const picked = [...segs.filter((s) => s.startMs < a && s.endMs > a).slice(-1), ...segs.filter((s) => s.startMs >= a && s.startMs < b)];
    for (const s of picked.slice(0, SPAN_CUES_MAX)) {
      const text = Array.from(plainMsg(s.text)).slice(0, SPAN_TEXT_MAX).join("").trim();
      if (text) words.push({ at: Math.floor(s.startMs / 1000), text });
    }
  }
  return { ...base, past: false, transcript: vb !== null, words, frame: nearest(frameSecs(f.frames), from) };
}

/** The saved frame nearest second `at` of recording `id` (within FRAME_NEAR_S): its second and its bytes, a JPEG. Null when there is none. */
export function readFrame(root: string, id: string, doc: string, at: number): { sec: number; bytes: Buffer } | null {
  const f = wtFolder(root, id, doc);
  if (!f || !f.frames || !Number.isInteger(at) || at < 0) return null;
  const sec = nearest(frameSecs(f.frames), at);
  if (sec === null) return null;
  // readRegular: O_NOFOLLOW, a regular file with one name, under the cap.
  const bytes = readRegular(join(f.frames, `f-${sec}.jpg`), FRAME_MAX_BYTES);
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  return { sec, bytes };
}
