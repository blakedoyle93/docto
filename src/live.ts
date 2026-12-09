// Live agent status, server half. Two small files under <doc folder>/.docto/live/ (self-ignored like undo):
//   listen.json     {at}  written every ~5 s by `docto listen`: the page reads its age to know an agent is there.
//   <doc-stem>.jsonl      one line per `docto say` / MCP `say`: {at, to, stage, text}. Display text only: never a link, never an action.
// Nothing here reads or writes outside the doc's own folder, a link in the way is refused, and what is read back is
// checked again (a forged line is still shown only as text, from the fixed stage list).
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, renameSync, rmSync, watch, writeFileSync, writeSync, type FSWatcher } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { UNDO_HOME } from "./undo.js";
import { plainMsg } from "./records.js";
import { readRegular } from "./watch.js";

export const LIVE_STAGES = ["heard", "transcribing", "reading", "editing", "asking", "done"] as const;
export type LiveStage = (typeof LIVE_STAGES)[number];
export const SAY_TO_MAX = 80;
export const SAY_TEXT_MAX = 280;
/** What the runner says to a recording it was stopped on. Not a `done`: the next Start picks the recording up again. */
export const STOPPED_TEXT = "Stopped, picks up on next Start";
/** An `asking` line carries a whole question, so it gets more room. */
export const SAY_ASK_MAX = 600;
const sayMax = (stage: LiveStage): number => (stage === "asking" ? SAY_ASK_MAX : SAY_TEXT_MAX);
/** Lines kept in a doc's jsonl: the newest. */
export const LIVE_KEEP = 200;
/** Lines are appended until the file holds this many, then cut back to LIVE_KEEP: the read-and-replace (which can lose a line written at the same moment) runs once per 50 says, not on every one. */
const LIVE_TRIM_AT = LIVE_KEEP + 50;
/** How often listen writes its heartbeat. */
export const BEAT_MS = 5000;
const LIVE_READ_MAX = 512 * 1024;
const TO_SHAPE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/** failed: set by the runner on its own error reply lines (a plain flag, so the page does not guess from the words). */
export interface SayLine { at: string; to: string; stage: LiveStage; text: string; failed?: true }

const isStage = (s: unknown): s is LiveStage => typeof s === "string" && (LIVE_STAGES as readonly string[]).includes(s);

const BREAKS = new Set(["\r", "\n", "\t", String.fromCharCode(0x2028), String.fromCharCode(0x2029)]);

/** Display text: control and bidi characters become "?", line breaks become spaces, a word that starts like an absolute path is not kept, and the result is capped by characters. */
export function cleanSay(s: string, max: number): string {
  const flat = plainMsg(Array.from(s, (ch) => (BREAKS.has(ch) ? " " : ch)).join(""));
  const words: string[] = [];
  for (const w of flat.split(" ")) {
    if (w === "") continue;
    words.push(w.length > 1 && (w.startsWith("/") || w.startsWith("~/") || /^[A-Za-z]:[\\/]/.test(w.slice(0, 3))) ? "[path]" : w);
  }
  return Array.from(words.join(" ")).slice(0, max).join("").trim();
}

/** A line to store, or why not. Nothing about the caller's folder appears in the reason. */
export function makeSay(input: { to: unknown; stage: unknown; text?: unknown; failed?: boolean }, now: Date = new Date()): { ok: true; line: SayLine } | { ok: false; error: string } {
  if (!isStage(input.stage)) return { ok: false, error: `stage must be one of ${LIVE_STAGES.join(", ")}` };
  if (typeof input.to !== "string" || !TO_SHAPE.test(input.to)) return { ok: false, error: `to must be a note or walkthrough id: letters, digits, . _ -, at most ${SAY_TO_MAX} characters` };
  if (input.text !== undefined && typeof input.text !== "string") return { ok: false, error: "text must be a string" };
  const text = cleanSay(input.text ?? "", sayMax(input.stage));
  if (input.stage === "asking" && text === "") return { ok: false, error: "asking needs text: the question" };
  return { ok: true, line: { at: now.toISOString(), to: input.to, stage: input.stage, text, ...(input.failed === true ? { failed: true as const } : {}) } };
}

/** The live folder is a real folder in the doc's own folder, never a link. */
function liveDirChecked(docDir: string, make: boolean): string | null {
  const home = join(docDir, UNDO_HOME);
  const dir = join(home, "live");
  for (const d of [home, dir]) {
    let st;
    try { st = lstatSync(d); } catch {
      if (!make) return null;
      try { mkdirSync(d); } catch { return null; }
      continue;
    }
    if (st.isSymbolicLink() || !st.isDirectory()) return null;
  }
  if (make) {
    try { writeFileSync(join(home, ".gitignore"), "*\n", { flag: "wx" }); } catch { /* there already, or a link: left as it is */ }
  }
  return dir;
}

function atomic(target: string, text: string): void {
  const tmp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, text, { flag: "wx", mode: 0o600 });
    renameSync(tmp, target);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

/** `<readable stem>-<6 hex of the lowercased file name>.jsonl`: `a b.md` and `a_b.md`, or `x.md` and `x.markdown`, no longer share a file; lowercased so the same doc named with other capitals (APFS) still lands on one. */
export const sayName = (docFile: string): string => {
  const base = basename(docFile);
  const stem = base.replace(/\.(md|markdown|mdx)$/i, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100) || "doc";
  return `${stem}-${createHash("sha1").update(base.toLowerCase()).digest("hex").slice(0, 6)}.jsonl`;
};
/** Where a doc's lines live: beside the doc. */
export const sayFile = (docFile: string, make = false): string | null => {
  const dir = liveDirChecked(dirname(docFile), make);
  return dir ? join(dir, sayName(docFile)) : null;
};

/** Append one line, keeping the newest LIVE_KEEP. Throws a plain Error (no path) when the folder cannot be used. */
export function appendSay(docFile: string, line: SayLine): void {
  const file = sayFile(docFile, true);
  if (!file) throw new Error("the live folder cannot be used (a link or a file is in its place)");
  const mine = `${JSON.stringify(line)}\n`;
  const old = readRegular(file, LIVE_READ_MAX);
  let st: ReturnType<typeof lstatSync> | null = null;
  try { st = lstatSync(file); } catch { st = null; }
  if (st && !old) {
    // A plain file grown past the read cap (a foreign or broken write): start it over with this line rather than refuse every say from now on.
    if (st.isFile() && st.nlink === 1 && st.size > LIVE_READ_MAX) { atomic(file, mine); return; }
    throw new Error("the live file is not a plain file it can use");
  }
  const lines = old ? old.toString("utf8").split("\n").filter((l) => l !== "") : [];
  if (lines.length < LIVE_TRIM_AT - 1) {
    // O_NOFOLLOW + O_APPEND: never through a link, and two writers add to the end rather than over each other.
    const fd = openSync(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      const st = fstatSync(fd);
      if (!st.isFile() || st.nlink !== 1) throw new Error("the live file is not a plain file it can use");
      writeSync(fd, mine);
    } finally { closeSync(fd); }
    return;
  }
  atomic(file, `${[...lines.slice(lines.length - (LIVE_KEEP - 1)), mine.trimEnd()].join("\n")}\n`);
}

/** One stored line read back as untrusted: stage from the list, `to` of the id shape, text cleaned and capped. Null for a line that does not hold up (too long, half-written, foreign). */
function checkedSay(l: string): SayLine | null {
  if (l === "" || l.length > 4000) return null;
  try {
    const o = JSON.parse(l) as Record<string, unknown>;
    if (typeof o !== "object" || o === null || !isStage(o.stage) || typeof o.to !== "string" || !TO_SHAPE.test(o.to) || typeof o.at !== "string") return null;
    return { at: cleanSay(o.at, 40), to: o.to, stage: o.stage, text: cleanSay(typeof o.text === "string" ? o.text : "", sayMax(o.stage)), ...(o.failed === true ? { failed: true as const } : {}) };
  } catch { return null; }
}

/** The newest line that holds up, or null. */
export function newestSay(docFile: string): SayLine | null {
  const file = sayFile(docFile);
  if (!file) return null;
  const b = readRegular(file, LIVE_READ_MAX);
  if (!b) return null;
  const lines = b.toString("utf8").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const s = checkedSay(lines[i] as string);
    if (s) return s;
  }
  return null;
}

/** The newest `n` lines that hold up (at most LIVE_KEEP exist), oldest first. */
export function readSays(docFile: string, n = 100): SayLine[] {
  const file = sayFile(docFile);
  if (!file) return [];
  const b = readRegular(file, LIVE_READ_MAX);
  if (!b) return [];
  const lines = b.toString("utf8").split("\n");
  const out: SayLine[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < n; i--) {
    const s = checkedSay(lines[i] as string);
    if (s) out.push(s);
  }
  return out.reverse();
}

/** Ids of a thread the page starts itself. */
export const THREAD_PREFIX = "c-";

/** `c-<YYYYMMDDHHmmss>-<6 hex>`: fits TO_SHAPE and the server's thread id shape. */
export function newThreadId(now: Date = new Date()): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, "");
  return `${THREAD_PREFIX}${stamp}-${randomBytes(3).toString("hex")}`;
}

/** What the kept say lines tell about each id. Read as untrusted, like newestSay. */
export interface SayHistory {
  /** When the agent last said `done` to each id (ms). */
  done: Map<string, number>;
  /** The newest line for each id: when (ms) and which stage. */
  last: Map<string, { at: number; stage: LiveStage; /** The runner's "Stopped" marker: the work is not being done now, so it is not "busy". */ stopped?: boolean }>;
  /** When the oldest kept line was said (ms), or +Infinity when there is none. */
  oldest: number;
  /** Whether older lines may have been cut (the file holds LIVE_KEEP or more): before `oldest` nothing is known. */
  cut: boolean;
}

/** The kept say lines of a doc, by id. Only the newest LIVE_KEEP survive a trim, so `cut` and `oldest` say how far back this sees. */
export function sayHistory(docFile: string): SayHistory {
  const h: SayHistory = { done: new Map(), last: new Map(), oldest: Infinity, cut: false };
  const file = sayFile(docFile);
  if (!file) return h;
  const b = readRegular(file, LIVE_READ_MAX);
  if (!b) return h;
  const lines = b.toString("utf8").split("\n").filter((l) => l !== "");
  h.cut = lines.length >= LIVE_KEEP;
  for (const l of lines) {
    if (l.length > 4000) continue;
    try {
      const o = JSON.parse(l) as Record<string, unknown>;
      if (typeof o !== "object" || o === null || !isStage(o.stage) || typeof o.to !== "string" || !TO_SHAPE.test(o.to) || typeof o.at !== "string") continue;
      const at = Date.parse(o.at);
      if (!Number.isFinite(at)) continue;
      if (at < h.oldest) h.oldest = at;
      if (o.stage === "done" && at > (h.done.get(o.to) ?? -Infinity)) h.done.set(o.to, at);
      const prev = h.last.get(o.to);
      if (!prev || at >= prev.at) h.last.set(o.to, { at, stage: o.stage, stopped: typeof o.text === "string" && cleanSay(o.text, SAY_TEXT_MAX) === STOPPED_TEXT });
    } catch { /* a half-written or foreign line */ }
  }
  return h;
}

// ---- presence ----

const listenFile = (docDir: string, make: boolean): string | null => {
  const dir = liveDirChecked(docDir, make);
  return dir ? join(dir, "listen.json") : null;
};

/** One heartbeat: {at} in epoch milliseconds, written whole by rename. Never throws. */
export function writeBeat(docDir: string, now: number = Date.now(), by?: "runner"): boolean {
  try {
    const f = listenFile(docDir, true);
    if (!f) return false;
    atomic(f, `${JSON.stringify({ at: now, pid: process.pid, ...(by ? { by } : {}) })}\n`);
    return true;
  } catch { return false; }
}

/** How long ago listen last wrote, in ms, or null when it never did (or the file is not one it can believe: not plain, no time, a time in the future). */
export function presenceAgeMs(docDir: string, now: number = Date.now()): number | null {
  const f = listenFile(docDir, false);
  if (!f) return null;
  const b = readRegular(f, 1024);
  if (!b) return null;
  try {
    const at = (JSON.parse(b.toString("utf8")) as { at?: unknown }).at;
    if (typeof at !== "number" || !Number.isFinite(at)) return null;
    if (at > now + 60_000) return null;
    return Math.max(0, Math.round(now - at));
  } catch { return null; }
}

/** Who wrote the beat and how long ago: pid and `by` ("runner" when the runner wrote it, else listen). Null when there is none to believe. */
export function beatInfo(docDir: string, now: number = Date.now()): { ageMs: number; pid: number | null; by: "runner" | "listen" } | null {
  const age = presenceAgeMs(docDir, now);
  if (age === null) return null;
  const f = listenFile(docDir, false);
  const b = f ? readRegular(f, 1024) : null;
  if (!b) return null;
  try {
    const o = JSON.parse(b.toString("utf8")) as { pid?: unknown; by?: unknown };
    return { ageMs: age, pid: typeof o.pid === "number" ? o.pid : null, by: o.by === "runner" ? "runner" : "listen" };
  } catch { return null; }
}

/** A beat this recent means someone is answering. */
export const BEAT_FRESH_MS = 15_000;

/** The heartbeat: now, then every BEAT_MS. `by` tags the runner's. close() stops it and takes the file away. */
export function startBeat(docDir: string, every: number = BEAT_MS, by?: "runner"): { close(): void } {
  writeBeat(docDir, Date.now(), by);
  const t = setInterval(() => void writeBeat(docDir, Date.now(), by), every);
  return {
    close() {
      clearInterval(t);
      // Only our own beat is taken away: a second listen on the same folder keeps the page's presence.
      try {
        const f = listenFile(docDir, false);
        const b = f ? readRegular(f, 1024) : null;
        if (f && b && (JSON.parse(b.toString("utf8")) as { pid?: unknown }).pid === process.pid) rmSync(f, { force: true });
      } catch { /* gone already, or not ours */ }
    },
  };
}

// ---- watching ----

/**
 * Calls `onTick()` (debounced) when a file whose name passes `match` changes in `dir`. The folder may not exist yet, or
 * may be replaced: it is looked for again every second until it can be watched. A link in place of the folder is not watched.
 */
export function watchTicks(dir: string, safe: () => boolean, match: (name: string) => boolean, onTick: () => void, debounceMs = 120): { close(): void } {
  let w: FSWatcher | null = null;
  let timer: NodeJS.Timeout | null = null;
  let retry: NodeJS.Timeout | null = null;
  let closed = false;
  const later = () => {
    if (!closed && !retry) { retry = setInterval(() => attach(true), 1000); retry.unref(); }
  };
  const drop = () => {
    if (w) { try { w.close(); } catch { /* closed */ } w = null; }
    later();
  };
  function attach(late = false): void {
    if (closed || w) return;
    try {
      if (!safe()) return later();
      const ino = lstatSync(dir).ino;
      w = watch(dir, { persistent: false }, (_ev, name) => {
        if (closed) return;
        let same = false;
        try { same = safe() && lstatSync(dir).ino === ino; } catch { same = false; }
        if (!same) return drop();
        if (name !== null && name !== undefined && !match(String(name))) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { timer = null; if (!closed) onTick(); }, debounceMs);
      });
      w.on("error", drop);
      if (retry) { clearInterval(retry); retry = null; }
      // The folder appeared after the page started listening: whatever was written before the watch began is looked at once.
      if (late) timer = setTimeout(() => { timer = null; if (!closed) onTick(); }, debounceMs);
    } catch {
      w = null;
      later();
    }
  }
  attach();
  return {
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      if (retry) clearInterval(retry);
      if (w) { try { w.close(); } catch { /* closed */ } w = null; }
    },
  };
}

/** True when `dir` is a real folder, not a link. */
export const realFolder = (dir: string): boolean => { try { const st = lstatSync(dir); return st.isDirectory() && !st.isSymbolicLink(); } catch { return false; } };

/** The live folder of a doc, for watching: only while it exists as real folders. */
export const liveWatchDir = (docFile: string): { dir: string; safe: () => boolean; name: string } => {
  const home = join(dirname(docFile), UNDO_HOME);
  const dir = join(home, "live");
  return { dir, safe: () => realFolder(home) && realFolder(dir), name: sayName(docFile) };
};
