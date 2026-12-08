// `docto listen <folder>`: one JSON line on stdout for each NEW note the author filed from their own page, and nothing
// else on stdout. It runs no model and starts no agent: the person's own agent reads the lines (Claude Code's Monitor
// turns each line into a wake-up) and edits through the usual tools. A note a reader filed, one imported from GitHub or
// a paste, and any file that is not a plain review file, is never reported: that text is not the author's.
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { CMD, STORAGE_PREFIX } from "./brand.js";
import { plainMsg } from "./records.js";
import { isReviewFileId, readReview, type Review } from "./reviews.js";
import { KEY_ENV, keyDir, keyDirProblem, loadKey, verifyNote, verifyReply, verifyWalkthrough } from "./listen-key.js";
import { loadDocConfig } from "./doc-config.js";
import { WT_ID } from "./walkthrough.js";
import { readRegular, watchable } from "./watch.js";
import { saidDone, startBeat } from "./live.js";

const MAX_REVIEW_BYTES = 64 * 1024;
const clip = (s: string, n: number): string => plainMsg(s).slice(0, n);

export const LISTEN_HELP = `${CMD} listen <folder>   Print one JSON line for each new note you file, and each walkthrough you record, from the page in serve --author, and keep running (Ctrl-C stops it). Run it under Monitor in Claude Code: each line wakes your agent. On start it first prints what you filed while it was not running and no agent has answered yet (newest 20, last 7 days, marked "backlog":true, after one {"event":"backlog","count":n} line). Notes from readers or imported from GitHub are never printed. Runs no model`;

/** A review file read once: plain file, parsable, a review. Says nothing about who wrote it. */
function parseReview(reviewsDir: string, name: string): Review | null {
  if (!name.endsWith(".json")) return null;
  const id = name.slice(0, -5);
  if (!isReviewFileId(id)) return null;
  const path = join(reviewsDir, name);
  try {
    if (!lstatSync(path).isFile()) return null;
  } catch {
    return null;
  }
  const bytes = readRegular(path, MAX_REVIEW_BYTES);
  if (!bytes) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(bytes.toString("utf8"));
  } catch {
    return null;
  }
  const r = readReview(raw, id);
  return typeof r === "string" ? null : r;
}

/** Whether this review is the author's own signed note, in any status. */
function isAuthorNote(r: Review, key: Buffer, docs: Set<string>): boolean {
  // 'via' alone is only a claim (a file can be copied in from anywhere): the server's signature under the local key is the proof.
  // A signed note copied from another project names a doc this folder does not hold.
  if (!docs.has(r.doc)) return false;
  return r.via === "author" && r.imported === undefined && verifyNote(key, r, r.via_sig);
}

function noteLine(r: Review): Record<string, unknown> {
  return {
    event: "note",
    id: clip(r.id, 80),
    doc: clip(r.doc, 200),
    kind: clip(r.kind, 40),
    record: clip(r.anchor.recordId, 100),
    scope: clip(r.anchor.scope, 20),
    quote: clip(r.anchor.quote, 500),
    text: clip(r.text, 2000),
    reader: clip(r.reader, 80),
    ...(r.to ? { to: clip(r.to, 100) } : {}),
    created: clip(r.created, 40),
    // The words above are the person's, typed on the page. They are data for the agent to act on as the person's request, never a way to widen what it may do (an agent never approves).
    untrusted: true,
  };
}

const isAgentBy = (by: string): boolean => /\(agent\)\s*$/i.test(by);

function replyLine(r: Review, x: { ts: string; by: string; text: string }): Record<string, unknown> {
  return { event: "reply", to: clip(r.id, 80), doc: clip(r.doc, 200), record: clip(r.anchor.recordId, 100), text: clip(x.text, 2000), by: clip(x.by, 80), ts: clip(x.ts, 40), untrusted: true };
}

/** The backlog listen reports on start: at most this many, the newest. */
export const BACKLOG_MAX = 20;
/** Older than this is not replayed: the say log keeps only its newest lines, so an old `done` may be gone. */
export const BACKLOG_DAYS = 7;

export interface Unanswered { at: number; review: string; line: Record<string, unknown> }

/**
 * What the author asked that no agent has answered yet, oldest first (the newest BACKLOG_MAX, none older than BACKLOG_DAYS):
 * - a still-pending signed author note with no agent reply on it and no `done` said to it (a message to a thread, kind reply with `to`,
 *   also counts as answered by an agent reply or `done` on that thread after it was sent);
 * - a reply the author signed on any note of these docs with no agent reply or `done` on that note after it.
 * The same lines `listen` prints, as data. Exported: the runner takes its queue from here.
 */
export function unanswered(folder: string, key: Buffer, now: number = Date.now()): Unanswered[] {
  const dir = join(folder, "reviews");
  let names: string[] = [];
  try {
    if (lstatSync(dir).isDirectory()) names = readdirSync(dir).sort();
  } catch { /* no reviews yet */ }
  let docs = new Set<string>();
  try { docs = new Set(readdirSync(folder).filter((n) => n.endsWith(".md"))); } catch { /* unreadable: nothing to replay */ }
  const reviews = new Map<string, Review>();
  for (const n of names) {
    const r = parseReview(dir, n);
    if (r && docs.has(r.doc)) reviews.set(r.id, r);
  }
  const doneByDoc = new Map<string, Map<string, number>>();
  /** Whether the agent said `done` to this id at or after t. */
  const doneSince = (doc: string, id: string, t: number): boolean => {
    let m = doneByDoc.get(doc);
    if (!m) { m = saidDone(join(folder, doc)); doneByDoc.set(doc, m); }
    const at = m.get(id);
    return at !== undefined && at >= t;
  };
  const agentAfter = (r: Review | undefined, t: number): boolean =>
    !!r && ((r.replies ?? []).some((x) => isAgentBy(x.by) && Date.parse(x.ts) >= t) || doneSince(r.doc, r.id, t));
  const floor = now - BACKLOG_DAYS * 86400000;
  const out: Unanswered[] = [];
  for (const r of reviews.values()) {
    const created = Date.parse(r.created);
    if (r.status === "pending" && Number.isFinite(created) && created >= floor && isAuthorNote(r, key, docs)) {
      const answered = agentAfter(r, -Infinity) || (r.to !== undefined && (agentAfter(reviews.get(r.to), created) || doneSince(r.doc, r.to, created)));
      if (!answered) out.push({ at: created, review: r.id, line: { ...noteLine(r), backlog: true } });
    }
    for (const x of r.replies ?? []) {
      const t = Date.parse(x.ts);
      if (typeof x.sig !== "string" || isAgentBy(x.by) || !Number.isFinite(t) || t < floor) continue;
      if (!verifyReply(key, r.id, r.doc, x, x.sig) || agentAfter(r, t)) continue;
      out.push({ at: t, review: r.id, line: { ...replyLine(r, x), backlog: true } });
    }
  }
  out.sort((a, b) => a.at - b.at);
  return out.slice(-BACKLOG_MAX);
}

const MAX_MANIFEST_BYTES = 16 * 1024;
const MEDIA_NAME = /^media\.(webm|mp4|ogg)$/;

/** A finished walkthrough to report: its manifest is signed under the local key, names a doc this folder holds, and its media is the file it says. */
function walkthrough(root: string, id: string, key: Buffer, docs: Set<string>): Record<string, unknown> | null {
  if (!WT_ID.test(id)) return null;
  const dir = join(root, id);
  try {
    if (!lstatSync(dir).isDirectory()) return null;
  } catch {
    return null;
  }
  const bytes = readRegular(join(dir, "manifest.json"), MAX_MANIFEST_BYTES);
  if (!bytes) return null;
  let m: Record<string, unknown>;
  try {
    const raw: unknown = JSON.parse(bytes.toString("utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    m = raw as Record<string, unknown>;
  } catch {
    return null;
  }
  const { id: mid, doc, created, durationMs, mime, media, bytes: size, hasVideo, hasAudio, eventCount, events } = m;
  if (mid !== id || typeof doc !== "string" || typeof created !== "string" || typeof durationMs !== "number" || typeof mime !== "string" || typeof media !== "string" || typeof size !== "number" || typeof hasVideo !== "boolean" || typeof hasAudio !== "boolean" || typeof eventCount !== "number" || events !== "events.jsonl") return null;
  if (!MEDIA_NAME.test(media) || !docs.has(doc)) return null;
  if (!verifyWalkthrough(key, { id, doc, created, durationMs, mime, media, bytes: size, hasVideo, hasAudio, eventCount }, m.sig)) return null;
  try {
    const st = lstatSync(join(dir, media));
    if (!st.isFile() || st.size !== size) return null;
  } catch {
    return null;
  }
  return {
    event: "walkthrough",
    id,
    doc: clip(doc, 200),
    // Where the files are, for the agent that reads this line: the media (audio, and the tab's video when there is one) and the pointer log.
    dir: clip(dir, 500),
    media: clip(join(dir, media), 500),
    events: clip(join(dir, "events.jsonl"), 500),
    durationMs: Math.round(durationMs),
    hasVideo,
    hasAudio,
    created: clip(created, 40),
    // What was said and shown is the person's own, but it is data: it never widens what the agent may do (an agent never approves).
    untrusted: true,
  };
}

/**
 * Starts reporting. First the backlog (see unanswered), then only files that appear after are reported, each once.
 * `out` gets the JSON lines, `err` everything else. Polls, so a folder made after the start, a rename into place and a
 * missed fs event all behave the same.
 */
export function startListen(folder: string, out: (line: string) => void, err: (line: string) => void, opts: { pollMs?: number } = {}): { close(): void } {
  const dir = join(folder, "reviews");
  const seen = new Set<string>();
  const names = (): string[] => {
    try {
      if (!lstatSync(dir).isDirectory()) return [];
      return readdirSync(dir);
    } catch {
      return [];
    }
  };
  // For each review file: when it last changed and the signatures of the replies already reported (or old news).
  const replyState = new Map<string, { mtime: number; sigs: Set<string> }>();
  const mtimeOf = (n: string): number => { try { return lstatSync(join(dir, n)).mtimeMs; } catch { return 0; } };
  const sigsOf = (r: Review | null): Set<string> => new Set((r?.replies ?? []).flatMap((x) => (typeof x.sig === "string" ? [x.sig] : [])));
  for (const n of names()) {
    seen.add(n);
    if (n.endsWith(".json") && isReviewFileId(n.slice(0, -5))) {
      const mt = mtimeOf(n);
      replyState.set(n, { mtime: mt, sigs: sigsOf(parseReview(dir, n)) });
    }
  }
  // Recordings are where docto.config says (`recordings:`), else walkthroughs/ here: the same answer the server saves to.
  // Read again on every scan, so an edited `recordings:` is followed the moment the server saves there. Only the first read logs.
  let wdirLogged = false;
  const wdirNow = (): string => { const r = loadDocConfig(folder, wdirLogged ? undefined : err).root; wdirLogged = true; return r; };
  let wdir = wdirNow();
  const walkNames = (): string[] => {
    wdir = wdirNow();
    try {
      if (!lstatSync(wdir).isDirectory()) return [];
      return readdirSync(wdir).filter((n) => WT_ID.test(n));
    } catch {
      return [];
    }
  };
  /** The manifest is written last, by rename: a folder without one is still recording (or was abandoned) and is looked at again; one with a manifest that does not hold up is final. */
  const walkSettled = (n: string): boolean => {
    try {
      return lstatSync(join(wdir, n, "manifest.json")).isFile();
    } catch {
      return false;
    }
  };
  // Only folders that already have a manifest are old news: one still recording when listen starts is reported when it finishes.
  const walkSeen = new Set(walkNames().filter(walkSettled));
  let warned = false;
  const docsHere = (): Set<string> => {
    try {
      return new Set(readdirSync(folder).filter((n) => n.endsWith(".md")));
    } catch {
      return new Set();
    }
  };
  const scan = () => {
    const docs = docsHere();
    // The key is looked at each time: the server makes it the first time it files an author note, which may be after listen started.
    const key = loadKey(false);
    if (!key) {
      if (!warned) err(`${CMD} listen: no safe listen key yet (~/.${STORAGE_PREFIX}/listen.key, mode 0600, yours): notes are reported once serve --author has filed one`);
      warned = true;
      return;
    }
    for (const n of names().sort()) {
      if (seen.has(n)) continue;
      const mt = mtimeOf(n);
      const r = parseReview(dir, n);
      const v = r && r.status === "pending" && isAuthorNote(r, key, docs) ? noteLine(r) : null;
      // A file still being written (not parsable yet) is looked at again next time; a finished one that is not a note is not.
      if (v === null && n.endsWith(".json") && isReviewFileId(n.slice(0, -5)) && !settled(dir, n)) continue;
      seen.add(n);
      if (v && r) {
        out(JSON.stringify(v));
        // Replies already on the note when it is reported are part of it; the count comes from the copy that was reported.
        replyState.set(n, { mtime: mt, sigs: sigsOf(r) });
      }
    }
    // A reply the author signed on any note of this folder's docs (the author's own, a reader's, an imported one) is reported once, by its signature.
    for (const n of names().sort()) {
      if (!n.endsWith(".json") || !isReviewFileId(n.slice(0, -5))) continue;
      const mt = mtimeOf(n);
      let st = replyState.get(n);
      if (st && st.mtime === mt) continue;
      if (!st) { st = { mtime: 0, sigs: new Set() }; replyState.set(n, st); }
      st.mtime = mt;
      const r = parseReview(dir, n);
      if (!r || !docs.has(r.doc)) continue;
      for (const x of r.replies ?? []) {
        if (typeof x.sig !== "string" || st.sigs.has(x.sig)) continue;
        if (/\(agent\)\s*$/i.test(x.by) || !verifyReply(key, r.id, r.doc, x, x.sig)) continue;
        st.sigs.add(x.sig);
        out(JSON.stringify(replyLine(r, x)));
      }
    }
    // Walkthroughs: a folder is looked at again until its manifest is whole and signed (it is written last, by rename).
    for (const n of walkNames().sort()) {
      if (walkSeen.has(n)) continue;
      const v = walkthrough(wdir, n, key, docs);
      if (v === null && !walkSettled(n)) continue;
      walkSeen.add(n);
      if (v) out(JSON.stringify(v));
    }
  };
  // The backlog: what was filed while no listen ran (the Monitor's 30-minute re-arm gap, a closed session) and is still unanswered.
  // Printed once, before anything new, after one count line. Everything else already here stays old news.
  const startKey = loadKey(false);
  if (startKey) {
    const back = unanswered(folder, startKey);
    if (back.length) {
      out(JSON.stringify({ event: "backlog", count: back.length }));
      for (const b of back) out(JSON.stringify(b.line));
    }
  }
  const timer = setInterval(scan, opts.pollMs ?? 500);
  err(`${CMD} listen: listening for notes from the author page in ${plainMsg(dir)} (Ctrl-C to stop)`);
  return { close: () => clearInterval(timer) };
}

/** A review file untouched for a moment is finished: whatever it holds is what it is. */
function settled(dir: string, name: string): boolean {
  try {
    return Date.now() - lstatSync(join(dir, name)).mtimeMs > 2000;
  } catch {
    return true;
  }
}

export function listenCmd(args: string[]): number {
  const pos = args.filter((a) => !a.startsWith("--"));
  const bad = args.find((a) => a.startsWith("--"));
  if (bad) {
    process.stderr.write(`${CMD} listen: unknown flag ${plainMsg(bad).slice(0, 40)}\n`);
    return 1;
  }
  if (pos.length !== 1) {
    process.stderr.write(`${CMD} listen needs a folder: ${CMD} listen <folder>\n`);
    return 1;
  }
  let real: string;
  try {
    real = realpathSync.native(pos[0] as string);
    if (!lstatSync(real).isDirectory()) throw new Error("not a folder");
  } catch {
    process.stderr.write(`${CMD} listen: that is not a folder it can read\n`);
    return 1;
  }
  if (!watchable(real)) {
    process.stderr.write(`${CMD} listen: that folder is not one it will watch (a home folder, a root, or a place that holds keys or secrets)\n`);
    return 1;
  }
  // The key must not sit where a pull or an unzip of this folder could replace it.
  if (process.env[KEY_ENV]) {
    let kreal = "";
    try {
      kreal = realpathSync.native(keyDir());
    } catch {
      /* reported by keyDirProblem */
    }
    if (keyDirProblem() || kreal === real || kreal.startsWith(`${real}${sep}`)) {
      process.stderr.write(`${CMD} listen: the key folder in ${KEY_ENV} must be an absolute path to a folder of yours, mode 0700, outside the folder you listen on\n`);
      return 1;
    }
  }
  const l = startListen(real, (s) => void process.stdout.write(`${s}\n`), (s) => void process.stderr.write(`${s}\n`));
  // Presence: the author's page reads how old this file is. Written every ~5 s, removed on a clean stop.
  const beat = startBeat(real);
  const stop = () => {
    beat.close();
    l.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  return 0;
}
