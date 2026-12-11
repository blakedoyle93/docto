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
import { THREAD_RE, WT_ID } from "./walkthrough.js";
import { readRegular, watchable } from "./watch.js";
import { BEAT_FRESH_MS, beatInfo, sayHistory, startBeat, type SayHistory } from "./live.js";

const MAX_REVIEW_BYTES = 64 * 1024;
const clip = (s: string, n: number): string => plainMsg(s).slice(0, n);

export const LISTEN_HELP = `${CMD} listen <folder>   Print one JSON line for each new note you file, and each walkthrough you record, from the page in serve --author, and keep running (Ctrl-C stops it). Run it under Monitor in Claude Code: each line wakes your agent. On start it first prints what you filed while it was not running and no agent has answered yet (newest 20, last 7 days, marked "backlog":true, after one {"event":"backlog","count":n} line, with "more":k when k older ones were left out; what an agent is on now is left out too). Notes from readers or imported from GitHub, and readers' recordings, are never printed. Runs no model`;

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

/** `record` comes from the note's own anchor, which only the author's signed notes vouch for: on anyone else's note it is left out. */
function replyLine(r: Review, x: { ts: string; by: string; text: string }, withRecord: boolean): Record<string, unknown> {
  return { event: "reply", to: clip(r.id, 80), doc: clip(r.doc, 200), ...(withRecord ? { record: clip(r.anchor.recordId, 100) } : {}), text: clip(x.text, 2000), by: clip(x.by, 80), ts: clip(x.ts, 40), untrusted: true };
}

/** The backlog listen prints on start: at most this many, the newest. */
export const BACKLOG_MAX = 20;
/** Older than this is not replayed. */
export const BACKLOG_DAYS = 7;
/** A say line other than `done` this recent, said after the item, means an agent is on it: not replayed (it carries on). */
export const BACKLOG_BUSY_MS = 30 * 60000;

export interface Unanswered {
  /** When it was filed (ms, never later than now). */
  at: number;
  /** "review": a file in reviews/; "walkthrough": a folder in the recordings root. */
  kind: "review" | "walkthrough";
  /** That file or folder name. */
  name: string;
  /** The reply signatures this line covers: for a note every reply on it as read, for a reply its own. */
  sigs: string[];
  line: Record<string, unknown>;
  /** For a review item: the note as parsed in this same pass, and whether it is the author's own signed note (a reply on such a note counts too). */
  review?: Review;
  authorNote?: boolean;
  /** For a walkthrough: the manifest's own media file name and doc name, unclipped (the line holds them as clipped paths). */
  walk?: { media: string; doc: string; /** The conversation it continues (Record more), when the manifest names one. Not signed. */ thread?: string };
}

export interface UnansweredOptions {
  /** Do not let say lines settle an item (the runner asks this to find follow-ups sent while its own turn was saying things). */
  ignoreSay?: boolean;
}

/**
 * What the author asked that no agent has answered yet, oldest first, none older than BACKLOG_DAYS (the caller keeps the newest BACKLOG_MAX):
 * - a still-pending signed author note with no agent reply on it and no `done` said to it (a message to a thread, kind reply with `to`,
 *   also counts as answered by an agent reply or `done` on that thread after it was sent);
 * - a reply the author signed on a still-pending note of these docs with no agent reply or `done` on that note after it;
 * - a finished signed walkthrough with no `done` said to it.
 * Not replayed either: what an agent is on now (another say stage after it, in the last BACKLOG_BUSY_MS), and what is older than the
 * oldest say line kept (the log keeps only its newest lines, so whether it was answered is not known).
 * The same lines `listen` prints, as data. Exported: the runner takes its queue from here.
 */
export function unanswered(folder: string, key: Buffer, now: number = Date.now(), opts: UnansweredOptions = {}): Unanswered[] {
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
  const hist = new Map<string, SayHistory>();
  /** Whether the say log settles id since t: said done after it, an agent on it now, or t older than what the log still holds. */
  const settledBySay = (doc: string, id: string, t: number): boolean => {
    if (opts.ignoreSay === true) return false;
    let h = hist.get(doc);
    if (!h) { h = sayHistory(join(folder, doc)); hist.set(doc, h); }
    const d = h.done.get(id);
    if (d !== undefined && d >= t) return true;
    const l = h.last.get(id);
    if (l && l.stage !== "done" && l.stopped !== true && l.at >= t && now - l.at < BACKLOG_BUSY_MS) return true;
    return h.cut && t < h.oldest;
  };
  /** An agent reply on r at or after t. A reply with no readable time counts only when t is -Infinity (any reply at all). */
  const agentReplied = (r: Review, t: number): boolean =>
    (r.replies ?? []).some((x) => isAgentBy(x.by) && (t === -Infinity || Date.parse(x.ts) >= t));
  /** A time from a file, never later than now: a future date must not crowd out the rest. */
  const when = (s: string): number => Math.min(Date.parse(s), now);
  const floor = now - BACKLOG_DAYS * 86400000;
  const out: Unanswered[] = [];
  const sigsOf = (r: Review): string[] => (r.replies ?? []).flatMap((x) => (typeof x.sig === "string" ? [x.sig] : []));
  for (const [id, r] of reviews) {
    // A reader's suggested change waits for the author's Accept or Decline: no agent acts on it. The agent's own answer does not
    // shut its thread: the author may reply asking for another text, and the agent may replace its suggestion.
    if (r.status !== "pending" || (r.suggestion !== undefined && r.suggestion.by !== "agent")) continue;
    const name = `${id}.json`;
    const author = isAuthorNote(r, key, docs);
    const created = when(r.created);
    if (author && Number.isFinite(created) && created >= floor) {
      const thread = r.to !== undefined ? reviews.get(r.to) : undefined;
      const answered = agentReplied(r, -Infinity) || r.suggestion?.by === "agent" || settledBySay(r.doc, r.id, created)
        || (r.to !== undefined && ((thread !== undefined && agentReplied(thread, created)) || settledBySay(r.doc, r.to, created)));
      if (!answered) out.push({ at: created, kind: "review", name, sigs: sigsOf(r), line: { ...noteLine(r), backlog: true }, review: r, authorNote: true });
    }
    for (const x of r.replies ?? []) {
      const t = when(x.ts);
      if (typeof x.sig !== "string" || isAgentBy(x.by) || !Number.isFinite(t) || t < floor) continue;
      // Dated ahead of now (a clock that jumped back): any agent answer on the note counts, or a real one dated before it would never.
      const since = Date.parse(x.ts) > now ? -Infinity : t;
      if (!verifyReply(key, r.id, r.doc, x, x.sig) || agentReplied(r, since) || settledBySay(r.doc, r.id, since)) continue;
      out.push({ at: t, kind: "review", name, sigs: [x.sig], line: { ...replyLine(r, x, author), backlog: true }, review: r, authorNote: author });
    }
  }
  const root = loadDocConfig(folder).root;
  let walks: string[] = [];
  try {
    if (lstatSync(root).isDirectory()) walks = readdirSync(root).filter((n) => WT_ID.test(n)).sort();
  } catch { /* no recordings yet */ }
  for (const n of walks) {
    const c = walkthroughChecked(root, n, key, docs);
    if (!c) continue;
    const v = c.line;
    const t = when(String(v.created));
    if (!Number.isFinite(t) || t < floor || settledBySay(c.doc, n, t)) continue;
    out.push({ at: t, kind: "walkthrough", name: n, sigs: [], line: { ...v, backlog: true }, walk: { media: c.media, doc: c.doc, ...(c.thread ? { thread: c.thread } : {}) } });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

const MAX_MANIFEST_BYTES = 16 * 1024;
const MEDIA_NAME = /^media\.(webm|mp4|ogg)$/;

/** A finished walkthrough to report: its manifest is signed under the local key, names a doc this folder holds, and its media is the file it says. */
function walkthrough(root: string, id: string, key: Buffer, docs: Set<string>): Record<string, unknown> | null {
  return walkthroughChecked(root, id, key, docs)?.line ?? null;
}

/** The same, with the manifest's own media file name and doc name (raw, as signed and checked): the line holds them clipped, as paths. */
function walkthroughChecked(root: string, id: string, key: Buffer, docs: Set<string>): { line: Record<string, unknown>; media: string; doc: string; thread?: string } | null {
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
  const reader = m.role === "reader" ? { role: m.role, reader: m.reader } : {};
  if (!verifyWalkthrough(key, { id, doc, created, durationMs, mime, media, bytes: size, hasVideo, hasAudio, eventCount, ...reader }, m.sig)) return null;
  try {
    const st = lstatSync(join(dir, media));
    if (!st.isFile() || st.size !== size) return null;
  } catch {
    return null;
  }
  return {
    media,
    doc,
    ...(typeof m.thread === "string" && THREAD_RE.test(m.thread) && m.thread !== id ? { thread: m.thread } : {}),
    line: {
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
      // A reader's recording (signed as one): the runner gives it a reader's turn. listen never prints it to the author's agent.
      ...(m.role === "reader" ? { role: "reader", reader: clip(typeof m.reader === "string" ? m.reader : "", 80) } : {}),
      // What was said and shown is the person's own, but it is data: it never widens what the agent may do (an agent never approves).
      untrusted: true,
    },
  };
}

/**
 * Starts reporting. First the backlog (see unanswered), then only files that appear after are reported, each once.
 * `out` gets the JSON lines, `err` everything else. Polls, so a folder made after the start, a rename into place and a
 * missed fs event all behave the same.
 */
export function startListen(folder: string, out: (line: string) => void, err: (line: string) => void, opts: { pollMs?: number; onSeeded?: () => void } = {}): { close(): void } {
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
      const v = r && r.status === "pending" && r.suggestion === undefined && isAuthorNote(r, key, docs) ? noteLine(r) : null;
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
      if (!r || !docs.has(r.doc) || r.suggestion !== undefined) continue;
      for (const x of r.replies ?? []) {
        if (typeof x.sig !== "string" || st.sigs.has(x.sig)) continue;
        if (/\(agent\)\s*$/i.test(x.by) || !verifyReply(key, r.id, r.doc, x, x.sig)) continue;
        st.sigs.add(x.sig);
        out(JSON.stringify(replyLine(r, x, isAuthorNote(r, key, docs))));
      }
    }
    // Walkthroughs: a folder is looked at again until its manifest is whole and signed (it is written last, by rename).
    for (const n of walkNames().sort()) {
      if (walkSeen.has(n)) continue;
      const v = walkthrough(wdir, n, key, docs);
      if (v === null && !walkSettled(n)) continue;
      walkSeen.add(n);
      // A reader's recording is the runner's (a reader's turn, sandboxed), never a wake-up for the author's agent.
      if (v && v.role !== "reader") out(JSON.stringify(v));
    }
  };
  // A test writes here, between the first look and the backlog read: the start race.
  opts.onSeeded?.();
  // The backlog: what was filed while no listen ran (the Monitor's 30-minute re-arm gap, a closed session) and is still unanswered.
  // Printed once, before anything new, after one count line. Everything else already here stays old news.
  const startKey = loadKey(false);
  if (startKey) {
    const all = unanswered(folder, startKey).filter((b) => !(b.kind === "walkthrough" && b.line.role === "reader"));
    const back = all.slice(-BACKLOG_MAX);
    if (back.length) {
      out(JSON.stringify({ event: "backlog", count: back.length, ...(all.length > back.length ? { more: all.length - back.length } : {}) }));
      for (const b of back) out(JSON.stringify(b.line));
    }
    // Something filed between the first look above and this read and printed here is not reported again as new.
    // Only what was printed: one left out by the cap and new since the first look is still reported by the scan.
    for (const b of back) {
      if (b.kind === "walkthrough") { walkSeen.add(b.name); continue; }
      seen.add(b.name);
      let st = replyState.get(b.name);
      if (!st) { st = { mtime: 0, sigs: new Set() }; replyState.set(b.name, st); }
      for (const sg of b.sigs) st.sigs.add(sg);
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
  // One answerer per folder: while the runner's beat is fresh, listen stays out (it would answer the same notes twice).
  const other = beatInfo(real);
  if (other && other.by === "runner" && other.ageMs < BEAT_FRESH_MS && other.pid !== process.pid) {
    process.stderr.write(`${CMD} listen: the Doctopus agent is already answering this folder: stop the runner first\n`);
    return 1;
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
