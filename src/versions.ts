// Checkpoints: while the author server runs, the doc is copied whenever it has been quiet for a while (or has been
// changing for a long while), into <doc dir>/.docto/versions/<doc name>/<UTC>-<sha8>.md with an index.json beside them.
// A person can then see which records changed since a checkpoint and put one record back. Nothing here reads or writes
// outside the doc's own folder: a versions folder that is a link elsewhere is refused. Undo keeps its own copies (undo.ts);
// this keeps the longer, coarser history, and a revert is written through writeWithUndo so Undo takes it back too.
import { lstatSync, mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { approvalLeak, says } from "./approval-leak.js";
import { APPROVED_BY, APPROVED_ON, type Approval } from "./approval.js";
import { IMAGE_HASH } from "./figure.js";
import { keepsApproval, previewChange, runOp, withoutRevivedApprovals } from "./edit.js";
import { attrBraces, attrTokens, dropAttrs } from "./attr-tokens.js";
import { parseDoc } from "./parse.js";
import { DRAWN_TYPES, plainText } from "./reader.js";
import { isPlaceholder, plainMsg, type DocRecord } from "./records.js";
import { atomic, docMode, ensureIgnore, listUndo, place, readBook, unsafe } from "./undo.js";
import { hashText, readRegular, watchDoc, type DocWatch } from "./watch.js";

export const VERSIONS_KEEP = 50;
export const VERSIONS_TOTAL_BYTES = 32 * 1024 * 1024;
export const VERSION_MAX_BYTES = 8 * 1024 * 1024;
export const ID_LIST_MAX = 200;
export const QUIET_MS = 90_000;
export const MAX_WAIT_MS = 10 * 60_000;
const DIFF_MAX = 20_000;
const ITEMS_MAX = 200;
const SUB = "versions";
/** A copy or temp file the index does not list is left this long: a second author server on the same doc may be between its write and its index. */
const STRAY_GRACE_MS = 60_000;
const SAME_AS_NEWEST = "the doc is the same as the newest saved version";

/** page: the author's own edit in the browser. outside: anything else (an agent, the terminal, an editor). */
export type Who = "page" | "outside";
export interface VersionEntry {
  /** <UTC>-<sha8>: also the file name without .md. A client names a version by this, and it is matched against the index only. */
  id: string;
  at: string;
  sha: string;
  who: Who;
  /** Record ids that were added, changed or removed since the checkpoint before this one (each list capped at 200). */
  added: string[];
  changed: string[];
  removed: string[];
  bytes: number;
}

const ID_SHAPE = /^\d{8}T\d{6}\.\d{3}Z-[0-9a-f]{8}$/;
export const isVersionId = (s: unknown): s is string => typeof s === "string" && s.length <= 40 && ID_SHAPE.test(s);
const idList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, ID_LIST_MAX) : []);

const indexPath = (file: string) => join(place(file, SUB).dir, "index.json");
const versionPath = (file: string, id: string) => join(place(file, SUB).dir, `${id}.md`);

/** The checkpoints there are, newest first. Anything in the index that is not the right shape is dropped. */
export function listVersions(file: string): VersionEntry[] {
  if (unsafe(file, SUB)) return [];
  try {
    const text = readBook(indexPath(file));
    if (text === null) return [];
    const raw = JSON.parse(text) as { versions?: unknown };
    if (!Array.isArray(raw.versions)) return [];
    const out: VersionEntry[] = [];
    for (const v of raw.versions as Partial<VersionEntry>[]) {
      if (typeof v !== "object" || v === null || !isVersionId(v.id) || typeof v.sha !== "string" || typeof v.at !== "string") continue;
      out.push({ id: v.id, at: v.at, sha: v.sha, who: v.who === "page" ? "page" : "outside", added: idList(v.added), changed: idList(v.changed), removed: idList(v.removed), bytes: typeof v.bytes === "number" ? v.bytes : 0 });
    }
    return out.slice(0, VERSIONS_KEEP);
  } catch {
    return [];
  }
}

/**
 * The text of one checkpoint, only if it is the id's file in the index, the hash the id itself carries (its last 8 characters) is the
 * start of the hash the index gives it, and the copy still hashes as the index says. Null otherwise. So an id names one text: an index
 * rewritten to point an id at another copy is refused.
 */
export function readVersion(file: string, id: string): string | null {
  if (!isVersionId(id) || unsafe(file, SUB)) return null;
  const entry = listVersions(file).find((v) => v.id === id);
  if (!entry || entry.sha.slice(0, 8) !== id.slice(id.lastIndexOf("-") + 1)) return null;
  const b = readRegular(versionPath(file, id), VERSION_MAX_BYTES);
  if (!b) return null;
  const text = b.toString("utf8");
  return hashText(text) === entry.sha ? text : null;
}

// ---- comparing two versions of a doc, record by record ----

export type ChangeState = "changed" | "added" | "removed" | "renamed";
export interface Change {
  id: string;
  /** renamed only: the id the record had at the checkpoint (id is the one it has now). */
  from?: string;
  state: ChangeState;
  type: string;
  title: string;
  revertable: boolean;
  /** Plain words, when it is not revertable. */
  why?: string;
  /** What the record was at the checkpoint against what it is now (previewChange). */
  diff: string;
  /** Review reports only: the record is not as the agent left it (a hand edit), so Undo shows a preview first. */
  handEdited?: true;
  /**
   * Reports only (versionsReport), text records only: the body as the words a reader sees (readerText), at the checkpoint and now,
   * one line per paragraph. The page draws its word-level diff from these. A drawn record has neither, nor does one whose text
   * is over the cap (DIFF_MAX): the page then shows the line diff.
   */
  before?: string;
  after?: string;
  /**
   * With before and after: the change is more than those words show (an attribute, a label, a fenced source, a link target, code,
   * a list or heading mark: anything beyondText finds). The page then folds the line diff out under the word diff, so nothing is kept unseen.
   */
  more?: true;
  /**
   * Review reports only: the record was approved at the review's base and reads exactly as it did then, apart from its status and stamp
   * (it was changed, then put back, and a put-back never brings an approval with it). The page says so in place of a status-line diff.
   */
  restored?: true;
  /**
   * sinceApproved only: the record was approved, what it says changed since, and it is pending now ("Changed since approved"). The diff, before and
   * after are against the text as it was last approved, read from the saved version `ver`. With no `ver` no copy of the approved text is kept:
   * there is no diff, before or after (never a made-up one), and nothing to put back.
   */
  since?: true;
  ver?: string;
  /**
   * With `ver`: the hash of the record's block as that version holds it approved, the "before" of the diff the page shows. The page sends it
   * back with Undo (planRestoreApproved), which refuses when the approved text it reads then is another one.
   */
  ah?: string;
  /**
   * sinceApproved only: what changed on the opening line that an approval covers (a source, a label, alt text...), each as a name and its
   * value before and after. The page shows these as words ("Source:" and a word diff), above the line diff. None when only the body changed.
   */
  attrs?: AttrChange[];
}
/** One content attribute that changed: a plain name for it ("Source"), and its value as written before and after ("" when it was not there). */
export interface AttrChange { name: string; before: string; after: string }
export type Compared = { ok: true; items: Change[]; blocks: { cur: Map<string, string>; old: Map<string, string> }; recs: { cur: Map<string, DocRecord>; old: Map<string, DocRecord> } } | { ok: false; error: string };

const lineOf = (s: string) => (s.endsWith("\r") ? s.slice(0, -1) : s);
/** A record's block as the file holds it: opening fence to closing fence, line ends not counted. Null when the lines are not a fenced block. */
function blockOf(lines: string[], r: DocRecord): string[] | null {
  const b = lines.slice(r.line - 1, r.endLine).map(lineOf);
  if (b.length < 2 || !(b[0] as string).startsWith(":::") || (b[b.length - 1] as string).trim() !== ":::") return null;
  return b;
}
const isApproved = (r: DocRecord) => r.status === "approved" || r.extra?.[APPROVED_BY] !== undefined || r.extra?.[APPROVED_ON] !== undefined;
const isApprovedRec = (r: DocRecord | undefined): boolean => r !== undefined && isApproved(r);
function titleOf(r: DocRecord): string {
  const first = (r.label ?? r.body.split("\n").find((l) => l.trim() !== "") ?? r.id).trim();
  return plainMsg(first.length > 80 ? `${first.slice(0, 79)}…` : first) || r.id;
}
/** A diff as the page shows it: a figure's image-hash is bookkeeping (figure.ts) and never shown, then cut to DIFF_MAX. */
const NO_SHOW: ReadonlySet<string> = new Set([IMAGE_HASH]);
const cap = (s: string) => { const t = dropAttrs(s, NO_SHOW); return t.length > DIFF_MAX ? `${t.slice(0, DIFF_MAX)}\n…` : t; };

/** Records whose body is drawn or laid out, not read as prose: they keep the line diff. */
const NOT_PROSE: readonly string[] = [...DRAWN_TYPES, "options", "impact"];
/** One paragraph of a body: as written, and as the words a reader sees (plainText: marks, link targets and fenced code dropped; hidden characters become "?"). */
interface BodyBlock { raw: string; text: string }
/** A body cut into its paragraphs. Lines are scanned one by one (no pattern runs across the body). */
function bodyBlocks(body: string): BodyBlock[] {
  const out: BodyBlock[] = [];
  let block: string[] = [];
  let fence = false;
  const flush = () => {
    if (!block.length) return;
    const raw = block.join("\n");
    out.push({ raw, text: plainMsg(plainText(raw)) });
    block = [];
  };
  for (const rawLine of body.split("\n")) {
    const l = lineOf(rawLine);
    const t = l.trimStart();
    // A fence with blank lines in it stays one block, so plainText drops it whole.
    if (t.startsWith("```") || t.startsWith("~~~")) fence = !fence;
    if (!fence && l.trim() === "") flush();
    else block.push(l);
  }
  flush();
  return out;
}
/** A record's body as the words a reader sees, one line per paragraph. Not capped: the caller decides what an over-long text means. */
function readerText(r: DocRecord | undefined): string {
  if (!r) return "";
  return bodyBlocks(r.body).map((b) => b.text).filter((t) => t !== "").join("\n");
}
/** Runs of white space as one space, none at the ends. Character by character, no pattern. */
function squash(s: string): string {
  let out = "";
  let gap = false;
  for (const ch of s) {
    if (ch.trim() === "") { gap = out !== ""; continue; }
    if (gap) { out += " "; gap = false; }
    out += ch;
  }
  return out;
}
/** A paragraph whose reader text is all there is to it: no mark, link target, code or indent that the words do not show. */
const plainBlock = (b: BodyBlock): boolean => !b.raw.split("\n").some((l) => l.startsWith(" ") || l.startsWith("\t")) && squash(plainMsg(b.raw)) === b.text;
/** Everything a record is besides its body, where it sits in the file, and its status and stamp (those have their own wall and their own words on the page). */
function outsideBody(r: DocRecord): string {
  const o: Record<string, unknown> = { ...r, extra: { ...r.extra } };
  delete o.body; delete o.status; delete o.line; delete o.endLine;
  delete (o.extra as Record<string, string>)[APPROVED_BY];
  delete (o.extra as Record<string, string>)[APPROVED_ON];
  delete (o.extra as Record<string, string>)[IMAGE_HASH];
  return JSON.stringify(o);
}
/**
 * True when a change is more than the reader's before and after words show. It is not more only when everything besides the body is the same
 * (parsed, not as text) and every paragraph that is not on the other side as written is plain words. A new record has no other side: what it
 * states besides its body (says) counts, since its attributes are drawn on the page with it.
 */
function beyondText(o: DocRecord | undefined, n: DocRecord): boolean {
  const bo = o ? bodyBlocks(o.body) : [], bn = bodyBlocks(n.body);
  const rawO = new Set(bo.map((b) => b.raw)), rawN = new Set(bn.map((b) => b.raw));
  if (bo.some((b) => !rawN.has(b.raw) && !plainBlock(b)) || bn.some((b) => !rawO.has(b.raw) && !plainBlock(b))) return true;
  if (!o) return says({ ...n, body: "" }) !== says({ body: "" } as DocRecord);
  return outsideBody(o) !== outsideBody(n);
}
/**
 * The report's items with the reader's before and after text on each text record (a removed record has no place on the page, so none),
 * and `more` when the change is not all in those words. A text over the cap gets neither: the line diff is what the page shows then.
 */
function withText(c: Extract<Compared, { ok: true }>, items: Change[]): Change[] {
  return items.map((i) => {
    if (i.state === "removed" || NOT_PROSE.includes(i.type)) return i;
    const o = c.recs.old.get(i.from ?? i.id), n = c.recs.cur.get(i.id);
    if (!n) return i;
    const before = readerText(o), after = readerText(n);
    if (before.length > DIFF_MAX || after.length > DIFF_MAX) return i;
    // A renamed record is more by its name alone.
    return i.state === "renamed" || beyondText(o, n) ? { ...i, before, after, more: true } : { ...i, before, after };
  });
}
/** A record approved at the base that reads now exactly as it did then, apart from its status and stamp: the lines under the opening one as written, the rest as parsed. */
function isRestored(c: Extract<Compared, { ok: true }>, i: Change): boolean {
  if (i.state !== "changed") return false;
  const o = c.recs.old.get(i.id), n = c.recs.cur.get(i.id);
  const was = c.blocks.old.get(i.id), now = c.blocks.cur.get(i.id);
  if (!o || !n || was === undefined || now === undefined || !isApproved(o) || isApproved(n)) return false;
  const under = (b: string) => { const at = b.indexOf("\n"); return at < 0 ? "" : b.slice(at); };
  return under(was) === under(now) && o.body === n.body && outsideBody(o) === outsideBody(n);
}

/** Which records differ between a checkpoint and the doc now. Compared by the bytes of each record's block (not recordHash, which ignores status and attributes). */
export function compareDocs(file: string, old: string, cur: string): Compared {
  const po = parseDoc(old, file), pc = parseDoc(cur, file);
  if (po.errors.length || pc.errors.length) return { ok: false, error: "the doc or the saved version has errors, so records cannot be compared" };
  const lo = old.split("\n"), lc = cur.split("\n");
  const bo = new Map<string, string>(), bc = new Map<string, string>();
  const ro = new Map<string, DocRecord>(), rc = new Map<string, DocRecord>();
  for (const [recs, lines, blocks, byId] of [[po.doc.records, lo, bo, ro], [pc.doc.records, lc, bc, rc]] as const) {
    for (const r of recs) {
      const b = blockOf(lines, r);
      if (!b) return { ok: false, error: "a record could not be read as a block, so records cannot be compared" };
      blocks.set(r.id, b.join("\n"));
      byId.set(r.id, r);
    }
  }
  const items: Change[] = [];
  const removed: DocRecord[] = [];
  for (const [id, r] of ro) if (!rc.has(id)) removed.push(r);
  const added: DocRecord[] = [];
  for (const [id, r] of rc) if (!ro.has(id)) added.push(r);
  // A record that lost one id and another gained one, saying the same: a rename.
  const renamed = new Map<string, DocRecord>();
  for (const a of added) {
    const m = removed.find((r) => !renamed.has(r.id) && r.type === a.type && says(r) === says(a));
    if (m) renamed.set(m.id, a);
  }
  // A record gone under one id and a new one of the same type under another may be one record renamed and edited: not safe to delete the new one.
  const lostOf = (type: string) => removed.find((r) => !renamed.has(r.id) && r.type === type);
  const renamedTo = new Set([...renamed.values()].map((r) => r.id));
  for (const [id, r] of rc) {
    const was = bo.get(id);
    const now = bc.get(id) as string;
    if (was === undefined) {
      if (renamedTo.has(id)) {
        const from = [...renamed].find(([, a]) => a.id === id)?.[0] as string;
        items.push({ id, from, state: "renamed", type: r.type, title: titleOf(r), revertable: false, why: `It used to be called ${plainMsg(from)}. Putting a name back is not done here: use Undo, or rename it back.`, diff: cap(previewChange(bo.get(from) as string, now)) });
      } else if (isApproved(r)) {
        items.push({ id, state: "added", type: r.type, title: titleOf(r), revertable: false, why: "It was added and has since been approved. Removing it would drop the approval: delete it yourself if you mean to.", diff: cap(previewChange("", now)) });
      } else if (lostOf(r.type)) {
        items.push({ id, state: "added", type: r.type, title: titleOf(r), revertable: false, why: `It may be ${plainMsg((lostOf(r.type) as DocRecord).id)} renamed and edited, so taking it out could lose the text. Use Undo, or delete it yourself if you mean to.`, diff: cap(previewChange("", now)) });
      } else {
        items.push({ id, state: "added", type: r.type, title: titleOf(r), revertable: true, diff: cap(previewChange("", now)) });
      }
    } else if (was !== now) {
      items.push(isApproved(r)
        ? { id, state: "changed", type: r.type, title: titleOf(r), revertable: false, why: "It is approved now. Putting the old text back would drop the approval: edit it yourself if you mean to.", diff: cap(previewChange(was, now)) }
        : { id, state: "changed", type: r.type, title: titleOf(r), revertable: true, diff: cap(previewChange(was, now)) });
    }
  }
  for (const r of removed) {
    if (renamed.has(r.id)) continue;
    items.push({ id: r.id, state: "removed", type: r.type, title: titleOf(r), revertable: false, why: "It was deleted. Use Undo to bring it back: putting a deleted record back is not done here.", diff: cap(previewChange(bo.get(r.id) as string, "")) });
  }
  return { ok: true, items, blocks: { cur: bc, old: bo }, recs: { cur: rc, old: ro } };
}

function summarize(file: string, old: string | null, cur: string): { added: string[]; changed: string[]; removed: string[] } {
  const none = { added: [], changed: [], removed: [] };
  if (old === null) return none;
  const c = compareDocs(file, old, cur);
  if (!c.ok) return none;
  const ids = (f: (i: Change) => boolean) => c.items.filter(f).map((i) => i.id).slice(0, ID_LIST_MAX);
  return { added: ids((i) => i.state === "added" || i.state === "renamed"), changed: ids((i) => i.state === "changed"), removed: [...ids((i) => i.state === "removed"), ...c.items.filter((i) => i.state === "renamed").map((i) => i.from as string)].slice(0, ID_LIST_MAX) };
}

// ---- taking a checkpoint ----

export interface TakeOpts { now?: Date; keep?: number; maxTotal?: number; maxEach?: number }
export type Taken = { ok: true; entry: VersionEntry } | { ok: false; reason: string };
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, ".$1Z");

/**
 * Keep `text` (the doc as it reads now) as the newest checkpoint. Nothing is kept when it equals the newest one, when it
 * is over the size of one copy, or when the folder cannot be used. The same text kept before moves up to newest instead
 * of being stored twice. Oldest go first when there are more than `keep` or the total is over the cap. Never throws.
 */
export function takeVersion(file: string, text: string, who: Who, o: TakeOpts = {}): Taken {
  try {
    const bytes = Buffer.byteLength(text, "utf8");
    if (bytes > (o.maxEach ?? VERSION_MAX_BYTES)) return { ok: false, reason: "the doc is over the size one saved version may be" };
    const bad = unsafe(file, SUB);
    if (bad) return { ok: false, reason: bad };
    const sha = hashText(text);
    let list = listVersions(file);
    if (list[0]?.sha === sha) return { ok: false, reason: SAME_AS_NEWEST };
    const p = place(file, SUB);
    mkdirSync(p.dir, { recursive: true });
    ensureIgnore(p);
    let prev: string | null = null;
    const newest = list[0];
    if (newest) prev = readVersion(file, newest.id);
    // The same text again: the older copy goes (once the index is written), the new one is the newest.
    const dups = list.filter((v) => v.sha === sha);
    list = list.filter((v) => v.sha !== sha);
    const id = `${stamp(o.now ?? new Date())}-${sha.slice(0, 8)}`;
    const entry: VersionEntry = { id, at: (o.now ?? new Date()).toISOString(), sha, who, ...summarize(file, prev, text), bytes };
    atomic(versionPath(file, id), text, docMode(file));
    let next = [entry, ...list];
    const keep = o.keep ?? VERSIONS_KEEP, maxTotal = o.maxTotal ?? VERSIONS_TOTAL_BYTES;
    const total = () => next.reduce((n, v) => n + v.bytes, 0);
    while (next.length > 1 && (next.length > keep || total() > maxTotal)) next = next.slice(0, -1);
    try {
      atomic(indexPath(file), `${JSON.stringify({ versions: next }, null, 2)}\n`);
    } catch (e) {
      rmSync(versionPath(file, id), { force: true });
      throw e;
    }
    // The index is the truth: the copies this call dropped (duplicates, ones past the cap) go now. Any other copy it does not list, and any
    // temp file, goes once it is a minute old: a second author server on the same doc may have just written it and not indexed it yet.
    try {
      const listed = new Set(next.map((v) => `${v.id}.md`));
      const dropped = new Set([...dups, ...list.filter((v) => !next.includes(v))].map((v) => `${v.id}.md`));
      const now = Date.now();
      for (const name of readdirSync(p.dir)) {
        const stray = name.endsWith(".tmp") || (name.endsWith(".md") && ID_SHAPE.test(name.slice(0, -3)) && !listed.has(name));
        if (!stray) continue;
        let old = false;
        try { old = now - lstatSync(join(p.dir, name)).mtimeMs > STRAY_GRACE_MS; } catch { continue; }
        if (dropped.has(name) || old) rmSync(join(p.dir, name), { force: true });
      }
    } catch {
      for (const dup of dups) rmSync(versionPath(file, dup.id), { force: true });
    }
    return { ok: true, entry };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}

export interface Checkpoints {
  /** Keep the doc as it reads now (a named moment). Same rules as the timer. */
  checkpoint(who?: Who): Taken | null;
  /** Who made the changes waiting for the next checkpoint (null when none are). */
  pendingWho(): Who | null;
  close(): void;
}
export interface CheckpointOpts { quietMs?: number; maxWaitMs?: number; debounceMs?: number; /** Called after each checkpoint was kept. */ onVersion?: (e: VersionEntry) => void; /** Where to say checkpoints are off (default stderr). */ log?: (m: string) => void }

/** Who made the change that left the doc reading `text`: the page when the newest undo copy is a browser edit that ended on exactly this text. */
function whoWrote(file: string, hash: string): Who {
  const top = listUndo(file)[0];
  return top && top.after === hash && !top.agent && top.what.endsWith("(in the browser)") ? "page" : "outside";
}

/**
 * Checkpoints for one doc, on a watcher of its own (the server's watcher exists only while a page listens). A first
 * checkpoint is taken at start if there is none. After a change, one is taken once the doc has been quiet for quietMs,
 * or maxWaitMs after the first change if it never goes quiet. Timers are unref'd. Null when the doc cannot be watched.
 */
export function startCheckpoints(file: string, o: CheckpointOpts = {}): Checkpoints | null {
  const quietMs = o.quietMs ?? QUIET_MS, maxWaitMs = o.maxWaitMs ?? MAX_WAIT_MS;
  let closed = false;
  let timer: NodeJS.Timeout | null = null;
  let first = 0;
  let pending: Who | null = null;
  let w: DocWatch | null = null;
  let restarts = 0;
  let told = false;
  const off = (why: string) => { if (told) return; told = true; (o.log ?? ((m: string) => process.stderr.write(`${m}\n`)))(`checkpoints are off for ${plainMsg(basename(file))}: ${why}`); };
  const snap = (who?: Who): Taken | null => {
    let real: string;
    try { real = realpathSync.native(file); } catch { return null; }
    const b = readRegular(real, VERSION_MAX_BYTES);
    if (!b) return null;
    const text = b.toString("utf8");
    const r = takeVersion(file, text, who ?? pending ?? "outside");
    if (r.ok) o.onVersion?.(r.entry);
    // A checkpoint that failed (too big, index write error) leaves the changes waiting, so who made them is still known.
    if (r.ok || r.reason === SAME_AS_NEWEST) { pending = null; first = 0; }
    return r;
  };
  const fire = () => { timer = null; if (!closed) snap(); };
  const begin = () => {
    w = watchDoc(file, (hash) => {
      const who = whoWrote(file, hash);
      pending = pending === null ? who : pending === "page" && who === "page" ? "page" : "outside";
      const now = Date.now();
      if (!first) first = now;
      if (timer) clearTimeout(timer);
      timer = setTimeout(fire, Math.max(0, Math.min(quietMs, first + maxWaitMs - now)));
      timer.unref();
    }, { ...(o.debounceMs !== undefined ? { debounceMs: o.debounceMs } : {}), onError: () => { w = null; retry(); } });
  };
  // Try again a few times, a second apart. A watcher that began well starts the count over; one that did not is tried again.
  const retry = () => {
    if (closed) return;
    if (restarts >= 5) return off("the doc could not be watched again");
    restarts++;
    const t = setTimeout(() => {
      if (closed) return;
      begin();
      if (!w) return retry();
      restarts = 0;
      // The new watcher starts from the text as it reads now: an edit made in the gap would otherwise never be kept.
      try {
        const b = readRegular(realpathSync.native(file), VERSION_MAX_BYTES);
        if (b && listVersions(file)[0]?.sha !== hashText(b.toString("utf8"))) snap();
      } catch { /* the next edit is seen by the watcher */ }
    }, 1000);
    t.unref();
  };
  begin();
  if (!w) { off("the doc cannot be watched"); return null; }
  if (!listVersions(file).length) snap("outside");
  return {
    checkpoint: (who) => (closed ? null : snap(who)),
    pendingWho: () => pending,
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      w?.close();
    },
  };
}

// ---- what changed since, and reverting one record ----

export interface VersionsReport { ref: { id: string; at: string; who: Who } | null; items: Change[]; note?: string; /** True when the report is against a named review base (see checkpointBase), not the newest differing checkpoint. */ review?: true }

/**
 * Keep the doc as it reads now and name that version: the exact base a review's Undo puts records back to (taken at the start of an
 * agent turn). The version already newest counts when the doc has not moved since. Null when no version could be named. Never throws.
 */
export function checkpointBase(file: string, cp: Checkpoints): string | null {
  try {
    const t = cp.checkpoint("outside");
    if (t && t.ok) return t.entry.id;
    const newest = listVersions(file)[0];
    if (!newest) return null;
    const b = readRegular(realpathSync.native(file), VERSION_MAX_BYTES);
    return b && hashText(b.toString("utf8")) === newest.sha ? newest.id : null;
  } catch {
    return null;
  }
}

/** The ids of the records that differ between version `baseId` and `current` (a renamed record gives both ids). Empty when the version cannot be read. */
export function changedIds(file: string, baseId: string, current: string): string[] {
  const text = readVersion(file, baseId);
  if (text === null) return [];
  const c = compareDocs(file, text, current);
  if (!c.ok) return [];
  return c.items.flatMap((i) => (i.from ? [i.id, i.from] : [i.id])).slice(0, ID_LIST_MAX * 2);
}

const reviewPath = (file: string) => join(place(file, SUB).dir, "review.json");
/**
 * The review in progress, kept beside the versions so the marks survive a restart. Shape of review.json:
 * { base: versionId, ids: [recordId], hashes: { recordId: sha1 of the record's block as the agent's last turn left it }, hand: [recordId sticky hand-edited] }.
 */
export interface SavedReview { base: string; ids: string[]; hashes: Record<string, string>; hand: string[] }
/** Each record's block text hashed, by id. Null when the doc does not read cleanly. */
export function blockHashes(file: string, text: string): Map<string, string> | null {
  try {
    const p = parseDoc(text, file);
    if (p.errors.length) return null;
    const lines = text.split("\n");
    const out = new Map<string, string>();
    for (const r of p.doc.records) {
      const b = blockOf(lines, r);
      if (!b) return null;
      out.set(r.id, hashText(b.join("\n")));
    }
    return out;
  } catch { return null; }
}
/** Null clears it. Never throws. */
export function saveReview(file: string, r: SavedReview | null): void {
  try {
    if (unsafe(file, SUB)) return;
    if (r === null) { rmSync(reviewPath(file), { force: true }); return; }
    const p = place(file, SUB);
    mkdirSync(p.dir, { recursive: true });
    ensureIgnore(p);
    atomic(reviewPath(file), `${JSON.stringify(r)}\n`);
  } catch { /* the review stays in memory */ }
}
export function loadReview(file: string): SavedReview | null {
  try {
    if (unsafe(file, SUB)) return null;
    const text = readBook(reviewPath(file));
    if (text === null) return null;
    const o = JSON.parse(text) as { base?: unknown; ids?: unknown; hashes?: unknown; hand?: unknown };
    if (!isVersionId(o.base) || !listVersions(file).some((v) => v.id === o.base)) return null;
    const hashes: Record<string, string> = {};
    if (typeof o.hashes === "object" && o.hashes !== null && !Array.isArray(o.hashes)) {
      for (const [k, v] of Object.entries(o.hashes as Record<string, unknown>).slice(0, ID_LIST_MAX)) {
        if (k.length <= 80 && typeof v === "string" && /^[0-9a-f]{40}$/.test(v)) hashes[k] = v;
      }
    }
    return { base: o.base, ids: idList(o.ids), hashes, hand: idList(o.hand) };
  } catch { return null; }
}

/** What versionsReport needs to tell a hand edit from the agent's own text: the stored block hashes, the sticky ids, and whether a turn is running. */
export interface ReviewMarks { hashes: ReadonlyMap<string, string>; hand: ReadonlySet<string>; busy: boolean }

/**
 * The newest checkpoint that is not the doc as it reads now, and what differs from it. Reads only.
 * baseId: a review's base (checkpointBase). Then the report is against exactly that version, and a record that is approved now is not listed
 * (a person decided it): what is left is what still waits for a Keep or an Undo. Falls back to the newest-checkpoint report when the base is gone.
 * opts.text false: only which records differ is wanted (is anything waiting), so the reader text, more and restored are not worked out.
 */
export function versionsReport(file: string, current: string, pendingWho: Who | null = null, baseId: string | null = null, onlyIds: ReadonlySet<string> | null = null, marks: ReviewMarks | null = null, opts: { text?: boolean } = {}): VersionsReport {
  const cur = hashText(current);
  const list = listVersions(file);
  const worded = (c: Extract<Compared, { ok: true }>, items: Change[]): Change[] => (opts.text === false ? items : withText(c, items));
  if (baseId !== null) {
    const base = list.find((v) => v.id === baseId);
    const text = base ? readVersion(file, base.id) : null;
    if (base && text !== null) {
      const c = compareDocs(file, text, current);
      const r = { id: base.id, at: base.at, who: "outside" as Who };
      if (!c.ok) return { ref: r, items: [], note: c.error, review: true };
      // onlyIds: the records the agent's turns wrote. Another pending record (changed by hand, the CLI, a pull) is not part of the review.
      const items = c.items.filter((i) => (onlyIds === null || onlyIds.has(i.id)) && (i.state === "removed" || !isApprovedRec(c.recs.cur.get(i.id)))).slice(0, ITEMS_MAX).map((i): Change => {
        if (!marks || i.state === "removed") return i;
        const now = c.blocks.cur.get(i.id);
        const was = marks.hashes.get(i.id);
        // A hand edit: sticky, or the text no longer is what the agent left; with no hash yet, a turn still running may be mid-write.
        const hand = marks.hand.has(i.id) || (was !== undefined ? now === undefined || hashText(now) !== was : marks.busy);
        return hand ? { ...i, handEdited: true } : i;
      });
      return { ref: r, items: worded(c, items).map((i): Change => (opts.text !== false && isRestored(c, i) ? { ...i, restored: true } : i)), review: true };
    }
  }
  // The newest differing checkpoint that reads back (one unreadable copy does not hide the rest).
  for (const [i, ref] of list.entries()) {
    if (ref.sha === cur) continue;
    // The edits since it are the steps into every checkpoint after it, plus what waits for the next one: "page" only when all were.
    // pendingWho is null until the checkpoint watcher has seen the write (it is debounced): a report asked for right after the
    // page's own write reads who wrote these bytes from the undo log instead of calling it someone else's.
    const steps: Who[] = [...list.slice(0, i).map((v) => v.who), ...(list[0]?.sha === cur ? [] : [pendingWho ?? whoWrote(file, cur)])];
    const who: Who = steps.length && steps.every((x) => x === "page") ? "page" : "outside";
    const text = readVersion(file, ref.id);
    if (text === null) continue;
    const c = compareDocs(file, text, current);
    const r = { id: ref.id, at: ref.at, who };
    return c.ok ? { ref: r, items: worded(c, c.items.slice(0, ITEMS_MAX)) } : { ref: r, items: [], note: c.error };
  }
  return { ref: null, items: [] };
}

export type RevertPlan = { ok: true; source: string; notes: string[]; what: string; diff: string } | { ok: false; status: 400 | 422; errors: string[] };
const no = (status: 400 | 422, msg: string): RevertPlan => ({ ok: false, status, errors: [msg] });

/**
 * Put one record back as the checkpoint had it (changed), or take out a record added since (added). A record that was
 * deleted or renamed, or is approved now, is refused. The result is checked like an undo: no approval comes back.
 * `attached` lists review items on a record, which stop a delete as they do everywhere.
 */
export function planRevert(file: string, current: string, versionId: unknown, recordId: unknown, ctx: { attached?: (id: string) => string[] } = {}): RevertPlan {
  if (!isVersionId(versionId)) return no(400, "revert needs the version it came from");
  if (typeof recordId !== "string" || !recordId || recordId.length > 80) return no(400, "revert needs the record's id");
  // Only an id in the index names a version; the text is read back and must still hash as kept.
  if (!listVersions(file).some((v) => v.id === versionId)) return no(400, "that saved version is not kept any more");
  const old = readVersion(file, versionId);
  if (old === null) return no(422, "that saved version can no longer be read");
  const c = compareDocs(file, old, current);
  if (!c.ok) return no(422, c.error);
  const item = c.items.find((i) => i.id === recordId);
  if (!item) return no(422, "that record is the same as it was then: nothing to put back");
  if (!item.revertable) return no(422, item.why ?? "this cannot be put back");
  let restored: string;
  if (item.state === "changed") {
    const rec = c.recs.cur.get(recordId) as DocRecord;
    const block = (c.blocks.old.get(recordId) as string).split("\n");
    const lines = current.split("\n");
    const cr = (lines[rec.line - 1] as string).endsWith("\r");
    const endCr = (lines[rec.endLine - 1] as string).endsWith("\r");
    const put = block.map((l, i) => (i === block.length - 1 ? (endCr ? `${l}\r` : l) : cr ? `${l}\r` : l));
    restored = [...lines.slice(0, rec.line - 1), ...put, ...lines.slice(rec.endLine)].join("\n");
  } else {
    const res = runOp(current, file, "delete", { id: recordId }, ctx.attached ? { attached: ctx.attached } : {});
    if (!res.ok) return { ok: false, status: 422, errors: res.errors };
    restored = res.source;
  }
  const check = parseDoc(restored, file);
  if (check.errors.length) return no(422, "putting it back would break the doc, nothing written");
  const safe = withoutRevivedApprovals(current, restored, file);
  if (!safe.ok) return { ok: false, status: 422, errors: safe.errors };
  const leak = approvalLeak(current, safe.source, file);
  if (leak) return no(422, leak);
  const notes = [...safe.notes];
  return { ok: true, source: safe.source, notes, what: `revert ${recordId}`, diff: `${dropAttrs(previewChange(current, safe.source), NO_SHOW)}${notes.length ? `\n${notes.join("\n")}` : ""}` };
}

// ---- changed since approved (pick 2): a record that was approved, says something else now, and is pending ----

/** A record as one saved version held it approved: parsed, and its block as written. */
interface ApprovedAt { rec: DocRecord; block: string }
/**
 * One saved version, as this needs it: the records it holds approved (parsed, and as written), and for every record it holds whether it is
 * approved there and the hash of what it says there (approvedSays). The second is what tells a record that was deleted, or whose approval was
 * taken back with its text as it was, from one that only changed.
 */
interface VersionRecs { approved: Map<string, ApprovedAt>; all: Map<string, { approved: boolean; sig: string }> }
/** Each saved version read once, by file and version id. A version's text never changes under its id (the id carries its hash, readVersion checks it), so a parse is kept. Null: it could not be read. */
const approvedCache = new Map<string, VersionRecs | null>();
const APPROVED_CACHE_MAX = 4 * VERSIONS_KEEP;
const cacheKey = (file: string, id: string) => `${file}\n${id}`;
/**
 * fresh: read and hash-check the copy again (a write is about to be planned from it). Null when the version cannot be read, does not parse, or
 * holds a record that cannot be read as a block: nothing is then known about any record in it.
 */
function recsIn(file: string, id: string, fresh = false): VersionRecs | null {
  const key = cacheKey(file, id);
  if (!fresh && approvedCache.has(key)) return approvedCache.get(key) ?? null;
  let out: VersionRecs | null = null;
  try {
    const text = readVersion(file, id);
    const p = text === null ? null : parseDoc(text, file);
    if (text !== null && p && !p.errors.length) {
      const lines = text.split("\n");
      out = { approved: new Map(), all: new Map() };
      for (const r of p.doc.records) {
        const b = blockOf(lines, r);
        if (!b) { out = null; break; }
        const block = b.join("\n");
        const approved = r.status === "approved";
        out.all.set(r.id, { approved, sig: hashText(approvedSays(r, block)) });
        if (approved) out.approved.set(r.id, { rec: r, block });
      }
    }
  } catch { out = null; }
  // A copy that cannot be read is kept as such, so it is not read again on every report (a fresh read still tries).
  if (approvedCache.size >= APPROVED_CACHE_MAX) approvedCache.clear();
  approvedCache.set(key, out);
  return out;
}
/** No saved version holds the record approved. */
const COPY_NONE = -1;
/** One does, but it may not be used (see approvedCopyAt): as if no copy were kept. */
const COPY_VOID = -2;
/**
 * Where the approved text of record `id` is kept: the index in `maps` (saved versions, newest first) of the newest version that holds it
 * approved. That copy is used only when every newer saved version can be read, still holds the record (it was not deleted in between: a
 * record written again under an old id is not the one that was approved), and none of them holds it unapproved saying exactly what was
 * approved (the approval was then taken back on purpose, not lost to an edit, and putting the text back must not bring it back).
 * Otherwise COPY_VOID: no diff is made from that copy and nothing is put back from it.
 */
function approvedCopyAt(maps: readonly (VersionRecs | null)[], id: string): number {
  let at = COPY_NONE;
  for (let i = 0; i < maps.length && at < 0; i++) if (maps[i]?.approved.has(id)) at = i;
  if (at < 0) return COPY_NONE;
  const sig = ((maps[at] as VersionRecs).all.get(id) as { sig: string }).sig;
  for (let i = 0; i < at; i++) {
    const held = maps[i]?.all.get(id);
    if (!held || held.sig === sig) return COPY_VOID;
  }
  return at;
}
/**
 * The attributes on a record's opening line that an approval covers, by the rule `docto set` voids one with (edit.ts keepsApproval): every
 * one that carries content (an evidence's src, a figure's alt...), not status, its stamp, placement or filing. As written, quotes taken off.
 */
const STAMP_KEYS = new Set(["id", "status", APPROVED_BY, APPROVED_ON, IMAGE_HASH, "was"]);
function contentAttrs(r: DocRecord, block: string): [string, string][] {
  const first = block.split("\n", 1)[0] as string;
  const br = attrBraces(first);
  const attrs: [string, string][] = [];
  if (br) {
    const inner = first.slice(br.open + 1, br.close);
    for (const t of attrTokens(inner)) {
      if (STAMP_KEYS.has(t.key) || keepsApproval(r.type, t.key)) continue;
      const raw = inner.slice(t.start, t.end);
      const eq = raw.indexOf("=");
      let v = eq < 0 ? "" : raw.slice(eq + 1).trim();
      if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0]) v = v.slice(1, -1);
      attrs.push([t.key, v]);
    }
  }
  attrs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return attrs;
}
/** What an approval covers: says() plus the label and the content attributes of the opening line (contentAttrs). */
function approvedSays(r: DocRecord, block: string): string {
  return JSON.stringify([says(r), r.label ?? "", contentAttrs(r, block)]);
}
/** Plain names for the attributes a reader knows by another word; any other is its key with a capital. */
const ATTR_NAMES: Record<string, string> = { src: "Source", alt: "Alt text", caption: "Caption", for: "Supports", cites: "Relies on" };
const ATTR_VALUE_MAX = 2_000;
const ATTRS_MAX = 12;
/**
 * The content attributes (and the label) that differ between a record as approved and as it is now, for the page to show as words. A value
 * is as written, with hidden characters made visible (plainMsg). One that is over the cap is left to the line diff, which is always under these.
 */
function attrChanges(was: ApprovedAt, now: DocRecord, nowBlock: string): AttrChange[] {
  const out: AttrChange[] = [];
  const add = (name: string, before: string, after: string) => {
    if (before === after || out.length >= ATTRS_MAX || before.length > ATTR_VALUE_MAX || after.length > ATTR_VALUE_MAX) return;
    out.push({ name: plainMsg(name), before: plainMsg(before), after: plainMsg(after) });
  };
  add("Label", was.rec.label ?? "", now.label ?? "");
  // A key written twice: the last one is the one the reader takes.
  const o = new Map(contentAttrs(was.rec, was.block)), n = new Map(contentAttrs(now, nowBlock));
  for (const key of [...new Set([...o.keys(), ...n.keys()])].sort()) {
    if (key === "") continue;
    const name = ATTR_NAMES[key] ?? `${key.slice(0, 1).toUpperCase()}${key.slice(1, 40).split("_").join(" ").split("-").join(" ")}`;
    add(name, o.get(key) ?? "", n.get(key) ?? "");
  }
  return out;
}
/** Waiting for a sign-off: what the Menu's list and /author/signoff count as open (pending, not hidden, not template text). */
const waiting = (r: DocRecord): boolean => r.visibility !== "hidden" && r.status === "pending" && !isPlaceholder(r);

const sincePath = (file: string) => join(place(file, SUB).dir, "approved.json");
/**
 * approved.json: { ids: { recordId: sha1 of what the record said when it was last seen approved } }, for the records found changed since approved.
 * It outlives the saved version the approved text was read from, so such a record keeps its tag (with no diff) once that copy is gone.
 */
function loadSince(file: string): Record<string, string> {
  try {
    const text = readBook(sincePath(file));
    if (text === null) return {};
    const o = JSON.parse(text) as { ids?: unknown };
    const out: Record<string, string> = {};
    if (typeof o.ids !== "object" || o.ids === null || Array.isArray(o.ids)) return out;
    for (const [k, v] of Object.entries(o.ids as Record<string, unknown>).slice(0, ITEMS_MAX)) {
      if (k.length <= 80 && typeof v === "string" && /^[0-9a-f]{40}$/.test(v)) out[k] = v;
    }
    return out;
  } catch { return {}; }
}
function saveSince(file: string, ids: Record<string, string>): void {
  try {
    if (!Object.keys(ids).length) { rmSync(sincePath(file), { force: true }); return; }
    const p = place(file, SUB);
    mkdirSync(p.dir, { recursive: true });
    ensureIgnore(p);
    atomic(sincePath(file), `${JSON.stringify({ ids })}\n`);
  } catch { /* the tag is worked out again from the versions next time */ }
}

export const SINCE_BUDGET_MS = 400;
const NO_COPY = "The text as it was approved is not kept any more, so there is no before and after to show.";
/** more: not every saved version was read within the time allowed (each is parsed once, then kept): ask again for the rest. */
export interface SinceReport { items: Change[]; more: boolean }

/**
 * The records that were approved and are pending now because what they say changed (says: text, the fields a type states, sources; not where a
 * record is placed or filed), whoever changed them and whenever. Each is compared with the newest saved version that holds it approved, when that
 * copy may be used (approvedCopyAt: the record is in every newer saved version, and in none of them unapproved with the approved text); when it
 * may not, it is as if no copy were kept (no diff, nothing to put back).
 * A record that was never approved in any saved version is not listed, nor one that reads as it was approved.
 * Writes only approved.json beside the versions (see loadSince). Never throws.
 */
export function sinceApproved(file: string, current: string, o: { budgetMs?: number } = {}): SinceReport {
  const none: SinceReport = { items: [], more: false };
  try {
    if (unsafe(file, SUB)) return none;
    const p = parseDoc(current, file);
    if (p.errors.length) return none;
    const cands = p.doc.records.filter(waiting);
    const known = loadSince(file);
    if (!cands.length) { if (Object.keys(known).length) saveSince(file, {}); return none; }
    const until = Date.now() + (o.budgetMs ?? SINCE_BUDGET_MS);
    const maps: (VersionRecs | null)[] = [];
    let more = false;
    const vers = listVersions(file);
    for (const v of vers) {
      // Always one more version than last time, so asking again ends.
      if (!approvedCache.has(cacheKey(file, v.id)) && maps.length && Date.now() > until) { more = true; break; }
      maps.push(recsIn(file, v.id));
    }
    const lines = current.split("\n");
    const cur = new Map<string, DocRecord>(), old = new Map<string, DocRecord>(), bc = new Map<string, string>(), bo = new Map<string, string>();
    const diffed: Change[] = [], bare: Change[] = [];
    const attrsOf = new Map<string, AttrChange[]>();
    const next: Record<string, string> = {};
    for (const r of cands) {
      if (diffed.length + bare.length >= ITEMS_MAX) break;
      // The versions are read newest first, so every version newer than the copy found is among those read.
      const at = approvedCopyAt(maps, r.id);
      const b = blockOf(lines, r);
      if (!b) continue;
      const block = b.join("\n");
      const sig = hashText(approvedSays(r, block));
      if (at >= 0) {
        const a = (maps[at] as VersionRecs).approved.get(r.id) as ApprovedAt;
        if (a.rec.type !== r.type || approvedSays(a.rec, a.block) === approvedSays(r, block)) continue;
        const ver = (vers[at] as VersionEntry).id;
        cur.set(r.id, r); old.set(r.id, a.rec); bc.set(r.id, block); bo.set(r.id, a.block);
        const attrs = attrChanges(a, r, block);
        if (attrs.length) attrsOf.set(r.id, attrs);
        // ah: the approved block this diff was made from. Undo sends it back, and is refused when the approved text read then is another.
        diffed.push({ id: r.id, state: "changed", type: r.type, title: titleOf(r), revertable: true, diff: cap(previewChange(a.block, block)), since: true, ver, ah: hashText(a.block) });
        next[r.id] = hashText(approvedSays(a.rec, a.block));
        continue;
      }
      // The rest of the versions are not read yet: nothing is said about this record until they are.
      if (at === COPY_NONE && more) { if (known[r.id] !== undefined) next[r.id] = known[r.id] as string; continue; }
      // No saved version holds it approved any more, or the one that does may not be used (the record was deleted in between, or its approval
      // was taken back on purpose: approvedCopyAt). It was seen approved saying something else (approved.json), or the edit that took a
      // conflict's approval back left its mark (was=approved): the tag, and no diff. Otherwise it is not listed at all.
      const seen = known[r.id];
      if ((seen !== undefined && seen !== sig) || (seen === undefined && r.extra?.was === "approved")) {
        bare.push({ id: r.id, state: "changed", type: r.type, title: titleOf(r), revertable: false, why: NO_COPY, diff: "", since: true });
        if (seen !== undefined) next[r.id] = seen;
      }
    }
    if (!more && JSON.stringify(next) !== JSON.stringify(known)) saveSince(file, next);
    const texted = withText({ ok: true, items: [], blocks: { cur: bc, old: bo }, recs: { cur, old } }, diffed).map((i) => { const attrs = attrsOf.get(i.id); return attrs ? { ...i, attrs } : i; });
    return { items: [...texted, ...bare], more };
  } catch {
    return none;
  }
}

/**
 * Undo on a record changed since approved: its text goes back as saved version `versionId` held it approved, and it is approved again. This is
 * a new approval, by the person pressing Undo now: the stamp is always `approval` (the name and the day the server gives, as for Approve),
 * never the approved_by / approved_on the saved version carried, so nobody is named as approving who did not press, on a day they did not.
 * Only from a person's own action on this one record, which the page showed with its diff against that same version. So:
 * - `approvedHash` (the item's `ah`, sent back by the page) must be the hash of the approved block as it is read now, fresh from the copy:
 *   what is put back is the "before" the page showed, or nothing;
 * - the version must be the copy sinceApproved would use (approvedCopyAt): the newest that holds the record approved, with the record in every
 *   newer saved version and in none of them unapproved with that same text;
 * - the record must be waiting for a sign-off now, and say something else than was approved.
 * The text goes back through planRevert (which brings no approval and no stamp with it), then the record is approved by the same set a person's
 * Approve runs. No other record may come out approved, stamped or rewritten under an approval, and this one must say exactly what was approved.
 */
export function planRestoreApproved(file: string, current: string, versionId: unknown, recordId: unknown, approvedHash: unknown, approval: Approval, ctx: { attached?: (id: string) => string[] } = {}): RevertPlan {
  if (!isVersionId(versionId)) return no(400, "putting it back needs the version it came from");
  if (typeof recordId !== "string" || !recordId || recordId.length > 80) return no(400, "putting it back needs the record's id");
  if (typeof approvedHash !== "string" || approvedHash.length !== 40) return no(400, "putting it back needs the approved text the page showed");
  const list = listVersions(file);
  const at = list.findIndex((v) => v.id === versionId);
  if (at < 0) return no(400, "that saved version is not kept any more");
  // The named copy is read again from the file (and its hash checked); the newer ones may come from the parse kept of them.
  const maps = list.slice(0, at + 1).map((v, i) => recsIn(file, v.id, i === at));
  const a = maps[at]?.approved.get(recordId);
  if (!a) return no(422, "that record was not approved in that saved version");
  const use = approvedCopyAt(maps, recordId);
  if (use >= 0 && use !== at) return no(422, "a newer approved text of this record is kept: check it again");
  if (use !== at) return no(422, "the text as it was approved cannot be put back with its approval: the record was deleted or its approval was taken back since. Check it again");
  if (hashText(a.block) !== approvedHash) return no(422, "the approved text is not the one the page showed: check it again");
  const pc = parseDoc(current, file);
  if (pc.errors.length) return no(422, "the doc has errors, so nothing can be put back");
  const rec = pc.doc.records.find((r) => r.id === recordId);
  if (!rec) return no(422, "that record is not in the doc any more");
  if (!waiting(rec) || rec.type !== a.rec.type) return no(422, "that record is not waiting for a sign-off any more");
  const recBlock = blockOf(current.split("\n"), rec);
  if (!recBlock) return no(422, "that record cannot be read as written, so nothing can be put back");
  if (approvedSays(rec, recBlock.join("\n")) === approvedSays(a.rec, a.block)) return no(422, "that record reads as it was approved: nothing to put back");
  const back = planRevert(file, current, versionId, recordId, ctx);
  if (!back.ok) return back;
  // A fresh stamp, always: who pressed Undo and today (see above). The saved version's own stamp is not read.
  const res = runOp(back.source, file, "set", { id: recordId, key: "status", value: "approved" }, { approval, ...(ctx.attached ? { attached: ctx.attached } : {}) });
  if (!res.ok) return { ok: false, status: 422, errors: res.errors };
  const leak = approvalLeak(current, res.source, file, recordId);
  if (leak) return no(422, leak);
  const after = parseDoc(res.source, file);
  const now = after.errors.length ? undefined : after.doc.records.find((r) => r.id === recordId);
  const nowBlock = now ? blockOf(res.source.split("\n"), now) : null;
  if (!now || !nowBlock || now.status !== "approved" || approvedSays(now, nowBlock.join("\n")) !== approvedSays(a.rec, a.block)) return no(422, "the record would not read as it was approved, nothing written");
  // The day on it is the one given now, not one that came back with the old text.
  if (now.extra?.[APPROVED_ON] !== approval.on) return no(422, "the record would not carry today's approval, nothing written");
  return { ok: true, source: res.source, notes: res.notes ?? [], what: `put back ${recordId} as approved`, diff: `${dropAttrs(previewChange(current, res.source), NO_SHOW)}${res.notes?.length ? `\n${res.notes.join("\n")}` : ""}` };
}
