import { applyRedo, applyUndo, planRedo, planUndo, stampDoc, writeWithUndo, type RedoPlan } from "./undo.js";
import { DOC_NAME, WIN_RESERVED } from "./doc-types.js";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { basename, dirname, join, resolve as resolvePath } from "node:path";
import { exportCmd } from "./export-md.js";
import { shareDoc, shareZipFolder } from "./library.js";
import { parseDoc } from "./parse.js";
import { BODY_KEYS, TEXT_TYPES, previewChange, previewDiff, runOp, withoutRevivedApprovals } from "./edit.js";
import { TABLE_LIMITS, lines as mdLines, splitRow } from "./md-table.js";
import { approvalLeak } from "./approval-leak.js";
import { figuresOf, planApprove, planBase, safe, shownFigures } from "./approve-many.js";
import { dropAttrs } from "./attr-tokens.js";
/** Bookkeeping the author page never shows in a diff: a figure's image-hash (figure.ts). */
const NO_SHOW: ReadonlySet<string> = new Set([IMAGE_HASH]);
import { MAX_BATCH, guideStep, guidedDoc, guidedRenameNote, runBatch, type BatchOp } from "./guide.js";
import { AUDIENCES, isPlaceholder, recordTitle, type Audience, type FigureLoad } from "./records.js";
import { IMAGE_HASH, figureLoads, figuresDigest, imageChangedIds, loadFigureSet, loadFigures, reviewStatus, unshownIds, type FigureSet } from "./figure.js";
import { loadDocRefs } from "./cite-doc.js";
import { IMAGE_MAX_BYTES, checkImage, storeImage } from "./author-image.js";
import { reviewItemsFor } from "./lint.js";
import { recordHash, renderDoc, renderSection } from "./render.js";
import { MAX_IMPORT_BYTES, applyImport, planImport } from "./reviews-import.js";
import { MAX_ELEMENT_KEY, elementKeys, validElementKey } from "./elements.js";
import { changelogCache } from "./changelog.js";
import { AUTHOR_HEADER, CMD, DOC_HEADER, STORAGE_PREFIX } from "./brand.js";
import { hashText, watchDoc, type DocWatch } from "./watch.js";
import { blockHashes, changedIds, checkpointBase, listVersions, loadReview, planRestoreApproved, planRevert, saveReview, sinceApproved, startCheckpoints, versionsReport, type Checkpoints } from "./versions.js";
import { liveWatchDir, makeSay, newestSay, presenceAgeMs, readSays, realFolder, watchTicks, type SayLine } from "./live.js";
import { loadKey, signNote, signReply } from "./listen-key.js";
import { startRunner, type Runner } from "./runner.js";
import { WT_ID, WT_LOG_MAX_BYTES, WT_READER_MAX_MS, WalkthroughStore, WtError, cleanDone, readFrame, readReplies, readSpan, sweepOldMedia } from "./walkthrough.js";
import { loadDocConfig } from "./doc-config.js";
import { approver, gitUserName } from "./approval.js";
import { pinnedDay, today } from "./decisions.js";
import { envVar } from "./env.js";
import { MAX_REPLIES, REVIEW_STATUSES, SUGGEST_KINDS, docIdOf, dropHeld, isReviewFileId, loadReviews, loadReviewsCached, patchReview, reviewsDirOf, reviewsFolderSize, updateReview, type Review, type Suggestion } from "./reviews.js";

export { MAX_REPLIES, REVIEW_STATUSES, type Review };

export const BIND_HOST = "127.0.0.1";
export const MAX_BODY_BYTES = 16 * 1024;
/** POST /reviews: a comment with a suggestion carries the record's body twice (before and after, 8,000 chars each). */
const MAX_REVIEW_BODY_BYTES = 64 * 1024;
const ID_SHAPE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const THREAD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const SCOPES = ["term", "passage", "record"] as const;
const RECORD_ID_RE = /^[A-Za-z0-9_.:-]{1,100}$/;

/** Only the loopback names on the port we bound are accepted. Defeats DNS rebinding. */
export function isLocalHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  return host.toLowerCase() === `127.0.0.1:${port}` || host.toLowerCase() === `localhost:${port}`;
}

export function isValidReviewId(id: string): boolean {
  return isReviewFileId(id);
}

export function newReviewId(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "");
  return `ask-${stamp}-${randomBytes(3).toString("hex")}`;
}

/** A doc takes no new review past this many, or once its reviews folder holds this much. */
export const MAX_REVIEWS = 2000;
export const MAX_REVIEWS_BYTES = 50 * 1024 * 1024;

/** Names and replies are shown to other people: control and text-direction characters are taken out (a new line and a tab stay in a reply). */
// Also: soft hyphen, Arabic letter mark, Mongolian vowel separator, word joiner and invisible operators, interlinear
// annotation marks, and tag characters (U+E0000-E007F, which spell hidden text). Read per code point (u flag).
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/u;
/** Blank letters that draw nothing: a name made of them reads as empty. Taken out of names only. */
const FILLERS = /[\u115f\u1160\u2800\u3164\uffa0]/gu;
// Unpaired surrogates (half an emoji) are not text and break JSON consumers: taken out too.
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
/** Zero-width joiner stays only between two visible characters (an emoji sequence); every other unseen character goes. */
function unseen(v: string): string {
  const s = [...v.replace(LONE, "")];
  const hidden = /[\s\u200b-\u200f\u2028\u2029\ufeff]/u;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === "\u200d") {
      const before = s[i - 1], after = s[i + 1];
      if (before !== undefined && after !== undefined && !hidden.test(before) && !hidden.test(after) && !UNSEEN.test(before) && !UNSEEN.test(after)) out += c;
    } else if (!UNSEEN.test(c)) out += c;
  }
  return out;
}
export const plainName = (v: string) => unseen(v).replace(FILLERS, "").replace(/[\t\n\r]+/g, " ").trim();
export const plainText = (v: string) => unseen(v).trim();

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

function str(o: Record<string, unknown>, key: string, max: number, required: boolean): Checked<string> {
  const v = o[key];
  if (v === undefined && !required) return { ok: true, value: "" };
  if (typeof v !== "string") return { ok: false, error: `${key} must be a string` };
  if (v.length > max) return { ok: false, error: `${key} is longer than ${max} characters` };
  if (required && v.trim() === "") return { ok: false, error: `${key} is required` };
  return { ok: true, value: v };
}

export const SUGGEST_MAX = 8000;
const SUGGEST_KEYS = ["v", "kind", "base", "before", "after"];
const DELIM_CELL = /^:?-+:?$/;

/** Control, hidden and direction characters, unpaired surrogates: refused (never cleaned), so what is stored is what is applied. A line break is \n only. */
function hiddenIn(s: string): boolean {
  return UNSEEN.test(s) || s.replace(LONE, "") !== s;
}

/** A line that starts with :: once indents, quote marks, list markers and numbers are skipped (it could close or open a record block). Per line, no pattern over the text. */
function colonLineIn(s: string): boolean {
  for (const line of s.split("\n")) {
    let i = 0;
    while (i < line.length) {
      const c = line[i] as string;
      if (/\s/.test(c) || c === ">" || c === "-" || c === "*" || c === "+" || c === "." || c === ")" || (c >= "0" && c <= "9")) i++;
      else break;
    }
    if (line.startsWith("::", i)) return true;
  }
  return false;
}

/** A "<" that opens a tag, a closing tag, a comment or an instruction. */
function htmlIn(s: string): boolean {
  for (let i = s.indexOf("<"); i >= 0; i = s.indexOf("<", i + 1)) {
    const n = s[i + 1];
    if (n !== undefined && /[A-Za-z/!?]/.test(n)) return true;
  }
  return false;
}

/** Why `s` is not one pipe table (a header row, an alignment row, then rows; nothing else, no blank line, inside TABLE_LIMITS), or null. */
function tableProblem(s: string): string | null {
  const ls = mdLines(s.trim());
  if (ls.length < 2) return "a table needs a header row and an alignment row";
  if (ls.length - 2 > TABLE_LIMITS.rows) return `a table holds at most ${TABLE_LIMITS.rows} rows`;
  const head = splitRow(ls[0] as string);
  if (!(ls[0] as string).includes("|") || head.length < 1) return "the first line is not a table header row";
  if (head.length > TABLE_LIMITS.cols) return `a table holds at most ${TABLE_LIMITS.cols} columns`;
  const align = splitRow(ls[1] as string);
  if (!(ls[1] as string).includes("|") || align.length !== head.length || !align.every((c) => DELIM_CELL.test(c))) return "the second line is not the table's alignment row";
  for (const [i, l] of ls.entries()) {
    if (i < 2 && i !== 0) continue;
    const cells = i === 0 ? head : splitRow(l);
    if (i > 1 && (!l.includes("|") || l.trim() === "")) return "a table row is empty or has no |";
    if (cells.length > head.length) return "a table row has more cells than the header";
    if (cells.some((c) => c.length > TABLE_LIMITS.cell)) return `a table cell is over ${TABLE_LIMITS.cell} characters`;
  }
  return null;
}

/** Why a record cannot take a suggestion (only the text types can), or null. */
export function suggestionTypeProblem(rec: { type: string } | undefined): string | null {
  if (!rec) return "that record is not in this doc";
  return (TEXT_TYPES as readonly string[]).includes(rec.type) ? null : "a suggestion can only change a text record (note, claim, evidence, decision, risk, term, goal, action, assumption, requirement, answer)";
}

/**
 * A suggestion, checked on the parsed value. Line breaks are \n in what is kept. The one check for both writers: a reader's
 * comment (POST /reviews, an import) and the agent's answer (`reviews suggest`, the MCP suggest_comment tool). `anchorHash`
 * is the record hash the suggestion must be written against. It takes no `by`: who wrote it is set by the caller, never read from the value.
 */
export function checkSuggestion(v: unknown, anchorHash: string): Checked<Suggestion> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return { ok: false, error: "suggestion must be an object" };
  const o = v as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => !SUGGEST_KEYS.includes(k));
  if (extra !== undefined) return { ok: false, error: "suggestion has a field this version does not know" };
  if (o.v !== 1) return { ok: false, error: "suggestion.v must be 1" };
  if (o.kind !== "text" && o.kind !== "table") return { ok: false, error: "suggestion.kind must be text or table" };
  if (typeof o.base !== "string" || o.base === "" || o.base !== anchorHash) return { ok: false, error: "suggestion.base must be the anchor's recordHash" };
  const part = (k: "before" | "after"): Checked<string> => {
    const raw = o[k];
    if (typeof raw !== "string") return { ok: false, error: `suggestion.${k} must be a string` };
    if (raw.length > SUGGEST_MAX) return { ok: false, error: `suggestion.${k} is longer than ${SUGGEST_MAX} characters` };
    const t = raw.replace(/\r\n/g, "\n");
    if (hiddenIn(t)) return { ok: false, error: `suggestion.${k} must not hold control, hidden or direction characters` };
    return { ok: true, value: t };
  };
  const before = part("before");
  if (!before.ok) return before;
  const after = part("after");
  if (!after.ok) return after;
  if (after.value.trim() === "") return { ok: false, error: "suggestion.after is empty" };
  if (after.value.trim() === before.value.trim()) return { ok: false, error: "suggestion changes nothing" };
  if (after.value.includes("```") || after.value.includes("~~~")) return { ok: false, error: "suggestion.after must not contain code fences" };
  if (colonLineIn(after.value)) return { ok: false, error: "suggestion.after must not have a line starting with ::" };
  if (htmlIn(after.value)) return { ok: false, error: "suggestion.after must not contain HTML" };
  if (o.kind === "table") {
    const bad = tableProblem(before.value) ?? tableProblem(after.value);
    if (bad) return { ok: false, error: `suggestion: ${bad}` };
  }
  return { ok: true, value: { v: 1, kind: o.kind, base: o.base, before: before.value, after: after.value } };
}

/** A reader's name, by the rule a review's `reader` follows: a string of at most 64 characters, not blank once hidden characters are out. Returned plain. */
export function checkReaderName(v: unknown): Checked<string> {
  const r = str({ reader: v }, "reader", 64, true);
  if (!r.ok) return r;
  const name = plainName(r.value);
  return name ? { ok: true, value: name } : { ok: false, error: "reader is required" };
}

/** Validates a request body and returns only the known fields. */
export function validateRequest(
  body: unknown,
  knownRecordIds?: ReadonlySet<string>,
  /** record id -> the element keys that record really has. With it, an anchor.element that names no element is refused. */
  knownElements?: ReadonlyMap<string, ReadonlySet<string>>,
): Checked<Pick<Review, "kind" | "anchor" | "text" | "lens" | "reader" | "fyi" | "to" | "suggestion">> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const o = body as Record<string, unknown>;
  // Kinds are a registry: an unknown id is saved, not rejected. Only the shape is checked.
  if (typeof o.kind !== "string" || !ID_SHAPE.test(o.kind)) {
    return { ok: false, error: "kind must be a short id (a-z, 0-9, dash)" };
  }
  // The one view has no lens. An older page may still send one: it is kept when it has the shape of an id.
  if (o.lens !== undefined && (typeof o.lens !== "string" || !ID_SHAPE.test(o.lens))) {
    return { ok: false, error: "lens must be a short id (a-z, 0-9, dash)" };
  }
  const reader = checkReaderName(o.reader);
  if (!reader.ok) return reader;
  const text = str(o, "text", 2000, false);
  if (!text.ok) return text;
  if (o.fyi !== undefined && typeof o.fyi !== "boolean") return { ok: false, error: "fyi must be true or false" };
  if (o.fyi === true && o.kind !== "comment") return { ok: false, error: "fyi is only for comments" };
  // The thread a reply answers (a note id or a walkthrough id). Only a reply carries one.
  if (o.to !== undefined && (typeof o.to !== "string" || !THREAD_ID.test(o.to) || o.kind !== "reply")) return { ok: false, error: "to must be a thread id, and only on a reply" };
  const a = o.anchor;
  if (typeof a !== "object" || a === null || Array.isArray(a)) return { ok: false, error: "anchor must be an object" };
  const ao = a as Record<string, unknown>;
  if (typeof ao.recordId !== "string" || !RECORD_ID_RE.test(ao.recordId)) {
    return { ok: false, error: "anchor.recordId is not a valid record id" };
  }
  if (knownRecordIds && !knownRecordIds.has(ao.recordId)) {
    return { ok: false, error: "anchor.recordId is not in this doc" };
  }
  const quote = str(ao, "quote", 280, false);
  if (!quote.ok) return { ok: false, error: `anchor.${quote.error}` };
  const prefix = str(ao, "prefix", 64, false);
  if (!prefix.ok) return { ok: false, error: `anchor.${prefix.error}` };
  const suffix = str(ao, "suffix", 64, false);
  if (!suffix.ok) return { ok: false, error: `anchor.${suffix.error}` };
  const recordHash = str(ao, "recordHash", 64, false);
  if (!recordHash.ok) return { ok: false, error: `anchor.${recordHash.error}` };
  const scope = ao.scope === undefined ? (quote.value ? "passage" : "record") : ao.scope;
  if (typeof scope !== "string" || !(SCOPES as readonly string[]).includes(scope)) {
    return { ok: false, error: `anchor.scope must be one of ${SCOPES.join(", ")}` };
  }
  // Optional element anchor. The key is checked for shape first (short, visible, no markup), then against the record's
  // real elements: a key is never stored unless the doc has that element right now.
  let element: string | undefined;
  if (ao.element !== undefined && ao.element !== "") {
    if (typeof ao.element !== "string") return { ok: false, error: "anchor.element must be a string" };
    if (ao.element.length > MAX_ELEMENT_KEY) return { ok: false, error: `anchor.element is longer than ${MAX_ELEMENT_KEY} characters` };
    if (!validElementKey(ao.element)) return { ok: false, error: "anchor.element must not hold control or direction characters, or spaces at either end" };
    if (knownElements && !knownElements.get(ao.recordId)?.has(ao.element)) return { ok: false, error: "anchor.element is not an element of that record" };
    element = ao.element;
  }
  let suggestion: Suggestion | undefined;
  if (o.suggestion !== undefined) {
    // A reader writes a suggestion with a comment only: on an ask it is the agent's answer, added by `reviews suggest`.
    if (o.kind !== "comment") return { ok: false, error: "suggestion is only for comments" };
    const g = checkSuggestion(o.suggestion, recordHash.value);
    if (!g.ok) return g;
    suggestion = g.value;
  }
  return {
    ok: true,
    value: {
      kind: o.kind,
      ...(suggestion ? { suggestion } : {}),
      ...(typeof o.lens === "string" ? { lens: o.lens } : {}),
      reader: reader.value,
      text: text.value,
      ...(o.fyi === true ? { fyi: true } : {}),
      ...(typeof o.to === "string" ? { to: o.to } : {}),
      anchor: {
        recordId: ao.recordId,
        quote: quote.value,
        prefix: prefix.value,
        suffix: suffix.value,
        scope,
        recordHash: recordHash.value,
        ...(element !== undefined ? { element } : {}),
      },
    },
  };
}

export function validatePatch(
  body: unknown,
): Checked<{ status?: string; fyi?: boolean; outdated?: boolean; reply?: { by: string; text: string }; resolvedBy?: string }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const o = body as Record<string, unknown>;
  const out: { status?: string; fyi?: boolean; outdated?: boolean; reply?: { by: string; text: string }; resolvedBy?: string } = {};
  if (o.status !== undefined) {
    if (typeof o.status !== "string" || !(REVIEW_STATUSES as readonly string[]).includes(o.status)) {
      return { ok: false, error: `status must be one of ${REVIEW_STATUSES.join(", ")}` };
    }
    out.status = o.status;
  }
  if (o.fyi !== undefined) {
    if (typeof o.fyi !== "boolean") return { ok: false, error: "fyi must be true or false" };
    out.fyi = o.fyi;
  }
  if (o.outdated !== undefined) {
    if (typeof o.outdated !== "boolean") return { ok: false, error: "outdated must be a boolean" };
    out.outdated = o.outdated;
  }
  if (o.reply !== undefined) {
    const text = str(o, "reply", 2000, true);
    if (!text.ok) return text;
    const by = str(o, "by", 64, false);
    if (!by.ok) return by;
    if (!plainText(text.value)) return { ok: false, error: "reply is required" };
    out.reply = { by: plainName(by.value) || "author", text: plainText(text.value) };
  }
  // A resolve from the page names who resolved (the name the person gave the page), so the thread folds to "Resolved by NAME, DAY".
  if (out.status === "resolved" && o.by !== undefined) {
    const by = str(o, "by", 64, false);
    if (!by.ok) return by;
    const name = plainName(by.value);
    if (name) out.resolvedBy = name;
  }
  if (out.status === undefined && out.fyi === undefined && out.outdated === undefined && out.reply === undefined) {
    return { ok: false, error: "nothing to update" };
  }
  return { ok: true, value: out };
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Answer with `connection: close`, then tear the socket down: the rest of the request body is not wanted. */
    readonly closeAfter = false,
  ) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8", closeAfter = false): void {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...(closeAfter ? { connection: "close" } : {}),
  });
  res.end(payload);
}

function readBody(req: IncomingMessage, maxBytes = MAX_BODY_BYTES, tooBig = ""): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const type = (req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
    if (type !== "application/json") {
      reject(new HttpError(415, "content-type must be application/json"));
      return;
    }
    const declared = Number(req.headers["content-length"] ?? 0);
    if (declared > maxBytes) {
      reject(new HttpError(413, tooBig || `that is too much to send at once (over ${maxBytes / 1024} KB): shorten the text, or apply it in smaller parts`));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on("data", (c: Buffer) => {
      if (done) return;
      size += c.length;
      if (size > maxBytes) {
        done = true;
        reject(new HttpError(413, tooBig || `that is too much to send at once (over ${maxBytes / 1024} KB): shorten the text, or apply it in smaller parts`));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new HttpError(400, "body is not valid JSON"));
      }
    });
    req.on("error", (e) => {
      if (!done) {
        done = true;
        reject(e);
      }
    });
  });
}

/** A client that stops sending for this long is cut off. */
const BODY_IDLE_MS = 15_000;

function readRawBody(req: IncomingMessage, maxBytes: number, tooBig: string, idleMs = BODY_IDLE_MS): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const type = (req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
    if (type !== "application/octet-stream") { reject(new HttpError(415, "content-type must be application/octet-stream")); return; }
    if (Number(req.headers["content-length"] ?? 0) > maxBytes) { reject(new HttpError(413, tooBig, true)); return; }
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    // The socket going quiet mid-body (a slow or stalled sender) ends the wait; the answer closes the connection.
    req.setTimeout(idleMs, () => { if (!done) { done = true; reject(new HttpError(408, "the upload took too long to arrive, nothing was saved", true)); } });
    req.on("data", (c: Buffer) => {
      if (done) return;
      size += c.length;
      if (size > maxBytes) { done = true; reject(new HttpError(413, tooBig, true)); return; }
      chunks.push(c);
    });
    req.on("end", () => { if (!done) { done = true; req.setTimeout(0); resolve(Buffer.concat(chunks)); } });
    req.on("error", (e) => { if (!done) { done = true; reject(e); } });
  });
}

async function atomicWriteJson(path: string, value: unknown): Promise<void> {
  const tmp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  await rename(tmp, path);
}

export interface ServeOptions {
  file: string;
  /** Allow the viewer to edit the doc file (POST /author/edit). Off by default. */
  author?: boolean;
  /** With author: start the agent runner once the server is listening, through the same function POST /author/agent start uses (docto start). A refusal is logged and the server keeps serving with the runner off. */
  runner?: boolean;
  /** Where a note for the person running the server is written. Defaults to stderr. */
  log?: (line: string) => void;
  /** Test seam for the caps: see MAX_REVIEWS, MAX_REVIEWS_BYTES. */
  limits?: { maxReviews?: number; maxBytes?: number; bodyIdleMs?: number; walkthroughChunk?: number; walkthroughBytes?: number; /** Checkpoints (versions.ts): quiet time before one is kept, and the longest a changing doc waits. */ quietMs?: number; maxWaitMs?: number; /** How long the checkpoint watcher waits after a write before reading. */ checkpointDebounceMs?: number };
}

/** Builds the server without listening. Tests listen on port 0. */
export function createLdocServer(opts: ServeOptions): Server {
  // The doc this server serves. It changes once, when the author starts a new doc from the page (POST /author/new).
  const cur = { file: opts.file };
  const reviewsDir = () => reviewsDirOf(cur.file);
  const docName = () => docIdOf(cur.file);
  /** A page names the doc it shows. After New doc switched what is served, a page still open on the old doc is told so: its comments are not read into, or filed under, the wrong doc. */
  const checkDoc = (req: IncomingMessage): void => {
    const h = req.headers[DOC_HEADER];
    if (typeof h !== "string" || !h) return;
    let named = h;
    try {
      named = decodeURIComponent(h);
    } catch {
      /* compared as sent */
    }
    if (named !== docName()) throw new HttpError(409, `this page shows ${named.replace(/[^\x20-\x7e]/g, "?").slice(0, 80)}, the server now serves ${docName()}: reload the page`);
  };
  const log = opts.log ?? ((line: string) => void process.stderr.write(`${line}\n`));
  const maxReviews = opts.limits?.maxReviews ?? MAX_REVIEWS;
  const maxBytes = opts.limits?.maxBytes ?? MAX_REVIEWS_BYTES;

  /** Refuses a new review when this doc already has too many, or the folder is too big: a page left open in a loop cannot fill the disk. */
  function checkRoom(): void {
    if (loadReviewsCached(cur.file).mine.length >= maxReviews) throw new HttpError(507, `this doc already has ${maxReviews} reviews; resolve and clear some out of reviews/ before adding more`);
    if (reviewsFolderSize(cur.file).bytes >= maxBytes) throw new HttpError(507, "the reviews folder is full; clear some out before adding more");
  }

  const authorToken = opts.author ? randomBytes(16).toString("hex") : null;
  let editChain: Promise<unknown> = Promise.resolve();
  /**
   * The author page's base: the file's hash and, for a doc with figures, the images the page shows (figure.ts figuresDigest), so an Approve
   * made on a page drawn with other bytes is refused before anything is stamped. `loads`: the figures the page was drawn with, when there is
   * one. A doc with no figure keeps the plain file hash (the watcher's).
   */
  const sha = (source: string, figures?: FigureSet): string => {
    const figs = figures ? figuresDigest(figures) : shownFigures(source, cur.file);
    return figs ? hashText(`${source}\0${figs}`) : hashText(source);
  };

  /** One edit at a time, so two clicks cannot interleave a read-modify-write. */
  function checkAuthorToken(req: IncomingMessage): void {
    const a = Buffer.from(String(req.headers[AUTHOR_HEADER] ?? ""));
    const b = Buffer.from(authorToken as string);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, "missing or wrong author token");
  }

  /**
   * Guided authoring: a whole step's edits as one. Every call names the version of the file it was planned against
   * (a preview too), the edits run in memory one on the other, and the file is written once, with one undo copy.
   * `preview` asks for that section as the doc would then draw it.
   */
  async function authorBatch(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { ops?: unknown; dry?: unknown; base?: unknown; preview?: unknown; lens?: unknown; step?: unknown };
    if (typeof body !== "object" || body === null || !Array.isArray(body.ops)) throw new HttpError(400, "body needs ops (a list)");
    if (body.ops.length > MAX_BATCH) throw new HttpError(400, `at most ${MAX_BATCH} edits at once`);
    if (typeof body.base !== "string") throw new HttpError(400, "a batch needs base (the hash of the file these edits were planned against)");
    const ops: BatchOp[] = [];
    for (const o of body.ops as unknown[]) {
      const one = o as { op?: unknown; args?: unknown } | null;
      if (!one || typeof one !== "object" || typeof one.op !== "string") throw new HttpError(400, "every edit needs an op");
      // A batch is a step's answers: it adds and sets. Deleting a record and changing the doc itself have their own, single, previewed routes.
      if (one.op === "duplicate") throw new HttpError(400, "a batch does not take duplicate: use the record's own menu");
      if (one.op === "delete" || one.op === "set-doc") throw new HttpError(400, `a batch does not take ${one.op}: use the record's own Delete, or the doc settings`);
      // The page's guided steps never keep an approval (only a person's own Set or Edit does, through /author/edit).
      if (one.args && typeof one.args === "object" && ("keep-status" in one.args || "keepStatus" in one.args)) throw new HttpError(400, "a batch cannot keep an approval: editing approved text returns it to pending");
      const oid = (one.args as { id?: unknown } | null)?.id;
      if (typeof oid === "string" && oid.length > 80) throw new HttpError(400, "an id is over 80 characters");
      ops.push({ op: one.op, args: (typeof one.args === "object" && one.args !== null ? one.args : {}) as Record<string, unknown> });
    }
    const lens: Audience = (AUDIENCES as readonly string[]).includes(body.lens as string) ? (body.lens as Audience) : (AUDIENCES[0] as Audience);
    const step = guideStep(body.step);
    const run = async () => {
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      if (body.base !== sha(source)) return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      const res = runBatch(source, cur.file, ops, { attached: (id) => reviewItemsFor(cur.file, id) });
      if (!res.ok) return { status: 422, body: { ok: false, errors: res.errors, at: res.at } };
      const leak = approvalLeak(source, res.source, cur.file);
      if (leak) return { status: 422, body: { ok: false, errors: [leak], at: 0 } };
      const changed = res.source !== source;
      const diff = changed ? dropAttrs(previewChange(source, res.source), NO_SHOW) + (res.notes.length ? `\n${res.notes.join("\n")}` : "") : "";
      if (body.dry === true) {
        let html: string | undefined;
        if (typeof body.preview === "string") {
          const { doc, errors } = parseDoc(res.source, cur.file);
          html = errors.length ? "" : renderSection(doc, body.preview, { figures: loadFigures(doc, cur.file), docRefs: loadDocRefs(doc, cur.file), docId: docName() });
        }
        return { status: 200, body: { ok: true, ids: res.ids, diff, written: false, base: sha(source), ...(html !== undefined ? { html } : {}) } };
      }
      if (!changed) return { status: 422, body: { ok: false, errors: ["nothing to apply: these edits change nothing"] } };
      const what = `${step ? `guided step ${step.name}: ` : ""}${ops.length} edit${ops.length === 1 ? "" : "s"} (in the browser)`;
      const kept = writeWithUndo(cur.file, source, res.source, what, stamp ? { expect: stamp } : {});
      return { status: 200, body: { ok: true, ids: res.ids, diff, written: true, base: sha(res.source), undo: kept.ok } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /** A file name for a new doc: one name, no folder, no leading dot, ending .md. It is made next to the doc being served. */
  const NEW_NAME = DOC_NAME;
  /** Names Windows keeps for devices, whatever follows the first dot: a doc called CON.md cannot be opened there. */
  const NEW_TITLE_MAX = 200;
  const NEW_PER_MINUTE = 10;
  const newTimes: number[] = [];

  /**
   * New doc from the page: a guided skeleton next to the doc this server shows, never over a file that exists. The
   * server then serves the new doc, so the page it answers with is the interview on it. A page still open on the old
   * doc holds the old file's hash: its edits are refused as stale.
   */
  async function authorNew(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { title?: unknown; name?: unknown; base?: unknown };
    if (typeof body !== "object" || body === null || typeof body.title !== "string" || typeof body.name !== "string") throw new HttpError(400, "body needs title and name");
    if (typeof body.base !== "string") throw new HttpError(400, "new needs base (the hash of the file the page shows)");
    if (!NEW_NAME.test(body.name)) throw new HttpError(400, "name must be a file name ending .md: letters, digits, dot, dash and underscore, no folder");
    if (WIN_RESERVED.test(body.name)) throw new HttpError(400, `${body.name.split(".")[0]} is a reserved name on Windows: pick another file name`);
    if (body.title.length > NEW_TITLE_MAX) throw new HttpError(400, `the title is ${body.title.length} characters, the limit is ${NEW_TITLE_MAX}: shorten it`);
    const title = body.title;
    const name = body.name;
    const run = async () => {
      const source = await readFile(cur.file, "utf8");
      if (body.base !== sha(source)) return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      const made = guidedDoc({ title });
      if (!made.ok) return { status: 422, body: { ok: false, errors: made.errors } };
      const t = Date.now();
      while (newTimes.length && t - (newTimes[0] as number) > 60_000) newTimes.shift();
      if (newTimes.length >= NEW_PER_MINUTE) return { status: 429, body: { ok: false, errors: [`${NEW_PER_MINUTE} new docs in a minute is the limit: wait a minute, then try again`] } };
      const target = join(dirname(cur.file), name);
      try {
        writeFileSync(target, made.source, { flag: "wx" });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") return { status: 409, body: { ok: false, errors: [`${name} already exists next to this doc, not overwriting. Pick another name`] } };
        return { status: 500, body: { ok: false, errors: [`could not write ${name}`] } };
      }
      newTimes.push(t);
      cur.file = target;
      stopWatch();
      endStreams();
      startVersions();
      log(`Now serving ${target} (New doc in the browser). A page still open on the doc served before is refused; start the server on that file to go back to it.`);
      return { status: 201, body: { ok: true, name, url: "/?guide=1" } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /**
   * One of the Share row's downloads, made by the commands' own code: "page" and "zip" are `docto share` (the copy with this
   * machine's paths taken out; the zip is `share --zip`, the page its index.html), "markdown" is `docto export --md`.
   * Built in memory or in a temp folder that is removed: nothing is written into the doc's folder, and the doc is only read.
   */
  function shareDownload(kind: "page" | "markdown" | "zip"): { type: string; name: string; bytes: Buffer } {
    const file = resolvePath(cur.file);
    // Plain characters only (library.ts shareZipFolder), so the name is safe inside the header's quotes.
    const stem = shareZipFolder(file);
    const what = kind === "page" ? "a page" : kind === "markdown" ? "Markdown" : "a zip";
    // The cause in one line for the page, with the doc's own name where its path was; the full text goes to the log.
    const refuse = (why: string): never => {
      log(`download ${kind}: ${why}`);
      const line = (why.split("\n").find((l) => l.trim() !== "") ?? "").split(file).join(basename(file)).split(`${dirname(file)}/`).join("");
      throw new HttpError(422, plainText(`${basename(file)} could not be made into ${what}: ${line.replace(/[\t\r]+/g, " ").slice(0, 300) || `run ${CMD} check on it`}`));
    };
    if (kind === "markdown") {
      let text = "";
      const said: string[] = [];
      const code = exportCmd([file, "--md"], { out: (s) => { text += s; }, err: (s) => { said.push(s); } });
      if (code !== 0) return refuse(said.join(""));
      return { type: "text/markdown; charset=utf-8", name: `${stem}.md`, bytes: Buffer.from(text, "utf8") };
    }
    const tmp = mkdtempSync(join(tmpdir(), `${STORAGE_PREFIX}-share-`));
    try {
      const target = kind === "zip" ? join(tmp, `${stem}.zip`) : join(tmp, "share");
      const res = shareDoc(file, target, kind === "zip" ? { zip: true } : {});
      if (!res.ok) return refuse(res.error.split(tmp).join("a temp folder"));
      for (const w of res.warnings) log(w);
      return kind === "zip"
        ? { type: "application/zip", name: `${stem}.zip`, bytes: readFileSync(target) }
        : { type: "text/html; charset=utf-8", name: `${stem}.html`, bytes: readFileSync(join(target, "index.html")) };
    } finally {
      try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the OS clears its temp folder */ }
    }
  }

  /** What the author's page is told: its token, the hash of the file it shows, and what the last change was if it can be undone. */
  function authorPage(source: string, figures?: FigureSet): { token: string; base: string; undo?: string } {
    const plan = planUndo(cur.file, source);
    return { token: authorToken as string, base: sha(source, figures), ...(plan.ok ? { undo: plan.what } : {}) };
  }

  /** Today for the page's stale cues: the DOCTO_NOW pin when it reads, else the clock. An unreadable pin calls nothing stale, it never guesses. */
  const pageDay = (): { today?: string } => { const d = pinnedDay(envVar("NOW")); return "day" in d ? { today: d.day } : {}; };

  /** The git change log of the served doc: git runs only when a new commit has touched the file (changelogCache), and a cut-off read is never kept. */
  const gitChanges = changelogCache();

  /** The author's page as it stands now, with the hash of the file it was drawn from (one read, so the two agree). */
  async function authorHtml(): Promise<{ html: string; base: string }> {
    const source = await readFile(cur.file, "utf8");
    const { doc, errors } = parseDoc(source, cur.file);
    if (errors.length) { log(`the doc has errors: ${errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join("; ")}`); throw new HttpError(500, `the doc has errors and cannot be drawn: run ${CMD} check on it`); }
    const set = loadFigureSet(doc, cur.file);
    return { html: renderDoc(doc, authorPage(source, set), { figures: figureLoads(set), docRefs: loadDocRefs(doc, cur.file), docId: docName(), ...pageDay() }), base: sha(source, set) };
  }

  async function authorEdit(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { op?: unknown; args?: unknown; dry?: unknown; base?: unknown; includeTemplates?: unknown };
    if (typeof body !== "object" || body === null || typeof body.op !== "string") throw new HttpError(400, "body needs an op");
    // An edit that removes or rewrites text must say which version of the file it was planned against.
    const a = (typeof body.args === "object" && body.args !== null ? body.args : {}) as Record<string, unknown>;
    const destructive = body.op === "undo" || body.op === "redo" || body.op === "revert" || body.op === "delete" || body.op === "move-section" || body.op === "rename-section" || body.op === "delete-section" || (body.op === "set" && typeof a.key === "string" && BODY_KEYS.includes(a.key));
    // So must every write: only a preview of a change that removes nothing may come without one.
    if ((destructive || body.dry !== true) && typeof body.base !== "string") throw new HttpError(400, `${body.op} needs base (the hash of the file this change was planned against)`);
    const run = async () => {
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      // The images are read once per request: the base checked here and an approve's stamp come from the same bytes.
      const figures = figuresOf(source, cur.file);
      if (typeof body.base === "string" && body.base !== sha(source, figures)) {
        return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      }
      if (body.op === "undo" || body.op === "redo") {
        // The kept copy goes back only onto the file it was kept ahead of: the page's base and the copy's own record must both match.
        const undoing = body.op === "undo";
        const plan = undoing ? planUndo(cur.file, source) : planRedo(cur.file, source);
        if (!plan.ok) return { status: 422, body: { ok: false, errors: plan.errors.map((e) => e.split(cur.file).join("this doc").split(dirname(cur.file)).join(".")) } };
        // Whatever comes back, no record is approved by it: an approval that a later write dropped does not return, it comes back pending.
        const safe = withoutRevivedApprovals(source, plan.source, cur.file);
        if (!safe.ok) return { status: 422, body: { ok: false, errors: safe.errors } };
        plan.source = safe.source;
        const diff = `${dropAttrs(previewChange(source, plan.source), NO_SHOW)}\n${undoing ? "Undo" : "Redo"}: ${plan.what}${safe.notes.length ? `\n${safe.notes.join("\n")}` : ""}`;
        if (body.dry === true) return { status: 200, body: { ok: true, id: "", diff, what: plan.what, written: false, base: sha(source) } };
        if (undoing) applyUndo(cur.file, plan as Extract<typeof plan, { files: unknown }>, { redo: true, ...(stamp ? { expect: stamp } : {}) });
        else applyRedo(cur.file, source, plan as Extract<RedoPlan, { ok: true }>, stamp ? { expect: stamp } : {});
        return { status: 200, body: { ok: true, id: "", diff, what: plan.what, written: true, base: sha(plan.source) } };
      }
      if (body.op === "revert" && a.approved === true) {
        // Undo on a record changed since approved (pick 2): this one record's text back as the named version held it approved, and approved again by
        // the person running the server, today (a new stamp: the page cannot say who or when, and the saved version's old stamp is never reused).
        // The page showed its diff against that version: base (checked above) binds the write to the file that diff was read from, and ah (the
        // hash of the approved block the diff was made from) binds it to the text that goes back.
        const plan = planRestoreApproved(cur.file, source, a.version, a.id, a.ah, { by: approver(undefined, process.env, () => gitUserName(dirname(cur.file))), on: today() }, { attached: (id) => reviewItemsFor(cur.file, id) });
        if (!plan.ok) return { status: plan.status, body: { ok: false, errors: plan.errors } };
        if (body.dry === true) return { status: 200, body: { ok: true, id: a.id, diff: plan.diff, written: false, base: sha(source) } };
        const kept = writeWithUndo(cur.file, source, plan.source, `${plan.what} (in the browser)`, stamp ? { expect: stamp } : {});
        return { status: 200, body: { ok: true, id: a.id, diff: plan.diff, written: true, base: sha(plan.source), undo: kept.ok } };
      }
      if (body.op === "revert") {
        // One record back as a saved version had it (or a record added since taken out). The version is named by an id that must be in the index.
        const plan = planRevert(cur.file, source, a.version, a.id, { attached: (id) => reviewItemsFor(cur.file, id) });
        if (!plan.ok) return { status: plan.status, body: { ok: false, errors: plan.errors } };
        if (body.dry === true) return { status: 200, body: { ok: true, id: a.id, diff: plan.diff, written: false, base: sha(source) } };
        const kept = writeWithUndo(cur.file, source, plan.source, `${plan.what} (in the browser)`, stamp ? { expect: stamp } : {});
        return { status: 200, body: { ok: true, id: a.id, diff: plan.diff, written: true, base: sha(plan.source), undo: kept.ok } };
      }
      // Who approves is the person running the server, and the day is the server's: the page cannot say either.
      const approval = body.op === "set" && a.key === "status" && a.value === "approved" ? { approval: { by: approver(undefined, process.env, () => gitUserName(dirname(cur.file))), on: today() }, ...(body.includeTemplates === true ? { includeTemplates: true } : {}) } : {};
      // An approve stamps a figure's bytes from the loads the base was just checked against: the image the page was drawn with.
      const res = runOp(source, cur.file, body.op as string, body.args, { attached: (id) => reviewItemsFor(cur.file, id), ...approval, ...("approval" in approval ? { figures } : {}) });
      if (!res.ok) return { status: 422, body: { ok: false, errors: res.errors } };
      // Whatever the op did, only the person's own set of the one record it names may approve, stamp or keep an approval.
      const leak = approvalLeak(source, res.source, cur.file, body.op === "set" && typeof a.id === "string" ? a.id : undefined);
      if (leak) return { status: 422, body: { ok: false, errors: [leak] } };
      if (body.op === "rename-section" && typeof a.id === "string" && typeof a.to === "string") {
        const note = guidedRenameNote(parseDoc(source, cur.file).doc, a.id, a.to);
        if (note) res.notes = [...(res.notes ?? []), note];
      }
      // What the edit did beyond what was asked (an approval taken back) is said under the diff, before anything is written.
      // A figure's image-hash is bookkeeping (figure.ts): the page never shows it.
      const diff = dropAttrs((body.op === "rename-section" || body.op === "delete-section" ? previewDiff : previewChange)(source, res.source), NO_SHOW) + (res.notes?.length ? `\n${res.notes.join("\n")}` : "");
      if (body.dry === true) return { status: 200, body: { ok: true, id: res.id, diff, written: false, base: sha(source, figures) } };
      // The doc is written through its real path with its own permissions, then what it was is kept for undo.
      const kept = writeWithUndo(cur.file, source, res.source, `${(body.op as string).replace(/-visible$/, "").replace(/-/g, " ")} ${res.id} (in the browser)`, stamp ? { expect: stamp } : {});
      return { status: 200, body: { ok: true, id: res.id, diff, written: true, base: sha(res.source), undo: kept.ok } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /**
   * "Sign off all" from the author's Menu: one person's click approves the records the list showed, no others.
   * The page sends the ids it showed and, to apply, the plan base the server gave it for exactly that list (dry: true gives it).
   * The server re-plans from the file's bytes (approve-many.ts), refuses when the base no longer matches (the file, the ids or
   * the approver changed), and stamps who and when itself. Template placeholders are never included (no includeTemplates here).
   */
  const SIGNOFF_MAX = 5000;
  async function authorSignoff(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { ids?: unknown; base?: unknown; dry?: unknown; page?: unknown };
    if (typeof body !== "object" || body === null || !Array.isArray(body.ids)) throw new HttpError(400, "body needs ids (a list)");
    if (body.ids.length > SIGNOFF_MAX) throw new HttpError(400, `at most ${SIGNOFF_MAX} records at once`);
    if (!body.ids.every((x) => typeof x === "string" && x.length > 0 && x.length <= 2000)) throw new HttpError(400, "ids must be record ids");
    const asked = [...new Set(body.ids as string[])];
    const dry = body.dry === true;
    if (!dry && typeof body.base !== "string") throw new HttpError(400, "sign off needs base (the plan base the list was shown with)");
    const run = async () => {
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      // The images are read once per request: the page and plan bases checked here and the stamps written come from the same bytes.
      const figures = figuresOf(source, cur.file);
      // page: the hash of the file the person was looking at. A file that moved since is refused, so nothing the page did not show is signed off.
      if (typeof body.page === "string" && body.page !== sha(source, figures)) return { status: 409, body: { ok: false, errors: ["the file changed since this page was drawn, check it again"] } };
      // Who approves is the person running the server, and the day is the server's: the page cannot say either.
      const by = approver(undefined, process.env, () => gitUserName(dirname(cur.file)));
      const approval = { by, on: today() };
      // Only what is still waiting for a yes, is not hidden and is not template text: the list shows nothing else, and apply signs off nothing else.
      const { doc, errors } = parseDoc(source, cur.file);
      if (errors.length) return { status: 422, body: { ok: false, errors: ["the doc has errors: run check on it"] } };
      // An approved figure whose image changed since (figure.ts) is waiting again: the page lists it, so the sign-off takes it.
      // A figure whose image is not on the page cannot be approved (edit.ts): it is not in the list, so it holds up nothing else.
      const changed = imageChangedIds(doc, cur.file, figures);
      const off = unshownIds(doc, figures);
      const open = new Set(doc.records.filter((r) => r.visibility !== "hidden" && reviewStatus(r, changed) === "pending" && !isPlaceholder(r) && !off.has(r.id)).map((r) => r.id));
      if (dry) {
        const ids = asked.filter((id) => open.has(id));
        if (!ids.length) return { status: 200, body: { ok: true, lines: [], base: planBase(source, [], by, cur.file, figures) } };
        // The list only: the full plan (one setAttr per record) runs on apply. Running it here took ~7s for 92 records.
        const byId = new Map(doc.records.map((r) => [r.id, r]));
        const lines = ids.map((id) => { const r = byId.get(id)!; return { id, type: r.type, title: safe(recordTitle(r)) }; });
        return { status: 200, body: { ok: true, lines, base: planBase(source, ids, by, cur.file, figures) } };
      }
      if (!asked.length) return { status: 422, body: { ok: false, errors: ["nothing to sign off"] } };
      // planBase is plain sha1, so a token holder could compute one for any id: the open set is checked again here, not trusted from the dry run.
      if (!asked.every((id) => open.has(id))) return { status: 409, body: { ok: false, errors: ["the list is not what is waiting any more, open it again"] } };
      if (body.base !== planBase(source, asked, by, cur.file, figures)) return { status: 409, body: { ok: false, errors: ["the file changed since this list was shown, open it again"] } };
      // The stamps are for the bytes the plan base above hashed: the images the list was shown with.
      const plan = planApprove(source, cur.file, { ids: asked, approval, figures });
      if (!plan.ok) return { status: 422, body: { ok: false, errors: plan.errors.slice(0, 5) } };
      if (plan.approve.length !== asked.length || plan.already.length) return { status: 409, body: { ok: false, errors: ["the list is not what is waiting any more, open it again"] } };
      const leak = approvalLeak(source, plan.source, cur.file, asked);
      if (leak) return { status: 422, body: { ok: false, errors: [leak] } };
      const kept = writeWithUndo(cur.file, source, plan.source, `sign off ${asked.length} record${asked.length === 1 ? "" : "s"} (in the browser)`, stamp ? { expect: stamp } : {});
      return { status: 200, body: { ok: true, count: asked.length, base: sha(plan.source), undo: kept.ok } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /**
   * Import comments a colleague sent back (the same check as `reviews import`). `dry` answers with what would be
   * imported and writes nothing. Whatever the file says, every comment comes in open: no status, reply or approval.
   */
  /**
   * An image pasted or dropped on the page: the bytes arrive raw (application/octet-stream), what to do with them in the query.
   * The file name the client had is never sent and never read. One figure record (pending), one undo step.
   */
  async function authorImage(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const q = new URL(req.url ?? "/", "http://local").searchParams;
    const field = (k: string, max: number) => { const v = q.get(k) ?? ""; if (v.length > max) throw new HttpError(400, `${k} is over ${max} characters`); return v; };
    const base = field("base", 64), section = field("section", 200), after = field("after", 200), alt = field("alt", 400), caption = field("caption", 400);
    if (!base) throw new HttpError(400, "image needs base (the hash of the file this change was planned against)");
    if (!section) throw new HttpError(400, "image needs a section");
    if (!alt.trim()) throw new HttpError(400, "say what the image shows (alt text is required)");
    const data = await readRawBody(req, IMAGE_MAX_BYTES, `that is over ${IMAGE_MAX_BYTES / 1024 / 1024} MB, the limit for one image`, opts.limits?.bodyIdleMs ?? BODY_IDLE_MS);
    const checked = checkImage(data);
    if (!checked.ok) return { status: 422, body: { ok: false, errors: [checked.error] } };
    const run = async () => {
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      if (base !== sha(source)) return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      let stored: ReturnType<typeof storeImage>;
      try { stored = storeImage(cur.file, data, checked.kind); } catch (e) { return { status: 422, body: { ok: false, errors: [e instanceof Error ? e.message : "the image could not be saved"] } }; }
      const res = runOp(source, cur.file, "add-figure", { section, src: stored.src, alt, ...(caption ? { caption } : {}), ...(after ? { after } : {}) }, {});
      const leak = res.ok ? approvalLeak(source, res.source, cur.file) : null;
      if (!res.ok || leak) { stored.rollback(); return { status: 422, body: { ok: false, errors: res.ok ? [leak as string] : res.errors } }; }
      try {
        const kept = writeWithUndo(cur.file, source, res.source, `add figure ${res.id} (in the browser)`, stamp ? { expect: stamp } : {});
        return { status: 200, body: { ok: true, id: res.id, src: stored.src, written: true, base: sha(res.source), undo: kept.ok, notes: stored.notes } };
      } catch {
        stored.rollback();
        return { status: 500, body: { ok: false, errors: ["the doc could not be written, nothing was added"] } };
      }
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /**
   * A recorded walkthrough, in two calls: chunks of media (raw bytes, in order, capped) while it records, then one call
   * with the pointer log when it stops. It writes only walkthroughs/<id>/ beside the doc and touches no record.
   */
  const walkthroughs = new WalkthroughStore({ log,...(opts.limits?.walkthroughChunk ? { maxChunk: opts.limits.walkthroughChunk } : {}), ...(opts.limits?.walkthroughBytes ? { maxTotal: opts.limits.walkthroughBytes } : {}) });
  /** A reader's recording from a tab on this computer (no author token): one at a time, 20 minutes at most, kept apart from the author's. */
  const readerWalkthroughs = new WalkthroughStore({ log, maxMs: WT_READER_MAX_MS, ...(opts.limits?.walkthroughChunk ? { maxChunk: opts.limits.walkthroughChunk } : {}), ...(opts.limits?.walkthroughBytes ? { maxTotal: opts.limits.walkthroughBytes } : {}) });
  /** The say history, plus the kept reply of each recent walkthrough whose `done` lines the say log has dropped. */
  function historyOf(docFile: string): SayLine[] {
    const says = readSays(docFile, 100);
    const have = new Set(says.filter((s) => s.stage === "done").map((s) => s.to));
    const extra: SayLine[] = [];
    try {
      for (const r of readReplies(loadDocConfig(dirname(docFile)).root)) {
        if (have.has(r.id)) continue;
        for (const l of r.lines) {
          const m = makeSay({ to: r.id, stage: "done", text: l }, new Date(r.at));
          if (m.ok && m.line.text) extra.push(m.line);
        }
      }
    } catch { /* the say log alone */ }
    return extra.length ? [...extra, ...says].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : says;
  }
  async function authorWalkthrough(req: IncomingMessage, id: string, what: "chunk" | "done"): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    try {
      if (what === "chunk") {
        const q = new URL(req.url ?? "/", "http://local").searchParams;
        const seq = /^\d{1,9}$/.test(q.get("seq") ?? "") ? Number(q.get("seq")) : -1;
        const data = await readRawBody(req, opts.limits?.walkthroughChunk ?? 8 * 1024 * 1024, "that chunk is over the 8 MB limit", opts.limits?.bodyIdleMs ?? BODY_IDLE_MS);
        const got = await walkthroughs.chunk(cur.file, docName(), id, seq, data);
        return { status: 200, body: { ok: true, seq, bytes: got.bytes } };
      }
      const checked = cleanDone(await readBody(req, WT_LOG_MAX_BYTES, `that log is over ${WT_LOG_MAX_BYTES / 1024 / 1024} MB`));
      if (!checked.ok) return { status: 400, body: { ok: false, errors: [checked.error] } };
      const key = loadKey(true);
      if (!key) log(`the listen key in ~/.${STORAGE_PREFIX} is missing or not safe (mode 0600, yours): this walkthrough is saved but ${CMD} listen will not report it`);
      const out = await walkthroughs.finish(cur.file, id, checked.value, key);
      return { status: 200, body: { ok: true, id, dir: `${basename(dirname(out.dir))}/${id}`, media: out.media, signed: out.signed } };
    } catch (e) {
      if (e instanceof WtError) throw new HttpError(e.status, e.message, e.closeAfter);
      throw e;
    }
  }

  /**
   * Reader Record P4: a reader's recording, posted by a page with no author token. The same chunks, caps and files as the author's, with
   * the manifest marked role "reader" and the reader's name (required at the end). Signed with the local listen key so the runner picks
   * it up; nothing is processed here. A recording refused at the end (no name, over 20 minutes) is dropped, and its place freed.
   */
  async function readerWalkthrough(req: IncomingMessage, id: string, what: "chunk" | "done"): Promise<{ status: number; body: unknown }> {
    try {
      if (what === "chunk") {
        const q = new URL(req.url ?? "/", "http://local").searchParams;
        const seq = /^\d{1,9}$/.test(q.get("seq") ?? "") ? Number(q.get("seq")) : -1;
        const data = await readRawBody(req, opts.limits?.walkthroughChunk ?? 8 * 1024 * 1024, "that chunk is over the 8 MB limit", opts.limits?.bodyIdleMs ?? BODY_IDLE_MS);
        const got = await readerWalkthroughs.chunk(cur.file, docName(), id, seq, data);
        return { status: 200, body: { ok: true, seq, bytes: got.bytes } };
      }
      let raw: unknown;
      try { raw = await readBody(req, WT_LOG_MAX_BYTES, `that log is over ${WT_LOG_MAX_BYTES / 1024 / 1024} MB`); } catch (e) { await readerWalkthroughs.abort(id); throw e; }
      const name = checkReaderName(typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>).reader : undefined);
      const checked = cleanDone(raw);
      if (!name.ok || !checked.ok) { await readerWalkthroughs.abort(id); return { status: 400, body: { ok: false, errors: [!name.ok ? name.error : !checked.ok ? checked.error : ""] } }; }
      if (checked.value.durationMs > WT_READER_MAX_MS + 60_000) {
        await readerWalkthroughs.abort(id);
        return { status: 413, body: { ok: false, error: `a reader's recording is limited to ${WT_READER_MAX_MS / 60_000} minutes` } };
      }
      const key = loadKey(true);
      if (!key) log(`the listen key in ~/.${STORAGE_PREFIX} is missing or not safe (mode 0600, yours): this reader's walkthrough is saved but ${CMD} listen will not report it`);
      const out = await readerWalkthroughs.finish(cur.file, id, checked.value, key, { reader: name.value });
      return { status: 200, body: { ok: true, id, dir: `${basename(dirname(out.dir))}/${id}`, media: out.media, signed: out.signed } };
    } catch (e) {
      if (e instanceof WtError) throw new HttpError(e.status, e.message, e.closeAfter);
      throw e;
    }
  }

  async function authorImport(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req, MAX_IMPORT_BYTES, `that file is over ${MAX_IMPORT_BYTES / 1024 / 1024} MB: import it from a terminal with ${CMD} reviews import <doc.md> <file.json>`)) as { export?: unknown; dry?: unknown; force?: unknown };
    if (typeof body !== "object" || body === null || typeof body.export !== "object" || body.export === null) throw new HttpError(400, "body needs export (the comments file)");
    const run = async () => {
      const doc = await loadDoc();
      const plan = planImport(doc, cur.file, body.export, { force: body.force === true, from: "this file", commentsOnly: true });
      if (!plan.ok) return { status: 422, body: { ok: false, errors: plan.errors.slice(0, 20), ...(plan.force ? { force: true } : {}) } };
      const authors = [...new Set(plan.fresh.map((r) => r.reader))];
      const common = { ok: true, duplicates: plan.dup, stale: plan.stale, total: plan.total, skipped: plan.skipped };
      // The room check runs for a preview too, so Apply cannot be refused after "N new".
      if (loadReviewsCached(cur.file).mine.length + plan.fresh.length > maxReviews) return { status: 507, body: { ok: false, errors: [`this doc would pass ${maxReviews} reviews; resolve and clear some out of reviews/ before importing more`] } };
      if (reviewsFolderSize(cur.file).bytes >= maxBytes) return { status: 507, body: { ok: false, errors: ["the reviews folder is full; clear some out before adding more"] } };
      if (body.dry === true) {
        const items = plan.fresh.map((r) => ({ kind: r.kind, recordId: r.anchor.recordId, element: r.anchor.element ?? "", reader: r.reader, created: r.created, text: r.text, quote: r.anchor.quote }));
        return { status: 200, body: { ...common, count: plan.fresh.length, authors, items } };
      }
      const done = applyImport(cur.file, plan);
      if (done.error) return { status: 500, body: { ok: false, imported: done.written, total: plan.fresh.length, errors: [`${done.written} of ${plan.fresh.length} imported (${done.error}); import the file again for the rest`] } };
      return { status: 200, body: { ...common, imported: done.written, authors } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  async function loadDoc() {
    const source = await readFile(cur.file, "utf8");
    const { doc, errors } = parseDoc(source, cur.file);
    if (errors.length) { log(`the doc has errors: ${errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join("; ")}`); throw new HttpError(500, `the doc has errors and cannot be drawn: run ${CMD} check on it`); }
    return doc;
  }

  /**
   * What GET /reviews gives the page: this doc's reviews and no other doc's. A comment on a record that has since been
   * hidden keeps its thread, but not the words it quoted from the record nor the name of the part it pointed at: those
   * are the hidden record's content. If the doc cannot be read, every anchor is treated that way.
   * Reviews with no doc field in a folder of several docs go to the author only, marked unassigned.
   */
  async function reviewsForPage(): Promise<{ reviews: Review[]; others: number; unassigned: number; unreadable: number }> {
    const set = loadReviewsCached(cur.file);
    let shown: Set<string> | null = null;
    try {
      shown = new Set((await loadDoc()).records.filter((r) => r.visibility !== "hidden").map((r) => r.id));
    } catch {
      shown = null;
    }
    const all = authorToken ? [...set.mine, ...set.unassigned.map((r) => ({ ...r, unassigned: true }))] : set.mine;
    const reviews = all.map((one) => {
      // Why an answer failed is the author's business.
      // A reader is never told which notes are the author's own, nor shown the signature that proves it.
      const { answerError: _a, via: _v, via_sig: _s, ...rest } = one;
      // A reply's signature is the author's proof for `docto listen`: a reader gets {ts, by, text} only.
      const r: Review = authorToken ? one : { ...rest, ...(rest.replies ? { replies: rest.replies.map(({ ts, by, text }) => ({ ts, by, text })) } : {}) };
      if (shown?.has(r.anchor.recordId)) return r;
      const { element: _element, ...anchor } = r.anchor;
      // A hidden record's words are not shown: its suggestion carries them.
      const { suggestion: _suggestion, ...bare } = r;
      return { ...bare, anchor: { ...anchor, quote: "", prefix: "", suffix: "" } };
    });
    return { reviews, others: [...set.others.values()].reduce((a, b) => a + b, 0), unassigned: set.unassigned.length, unreadable: set.unreadable.length };
  }

  // Live feedback (author mode only): while a page listens on /events, the doc's folder is watched and each real change
  // is pushed as "changed" with the new hash. No page listening, no watcher. Reader mode never gets here.
  const MAX_STREAMS = 8;
  const streams = new Set<ServerResponse>();
  let watched: { file: string; w: DocWatch; live: { close(): void }[] } | null = null;
  let checkpoints: Checkpoints | null = null;
  let runner: Runner | null = null;
  /**
   * The version the doc was at when the agent's first turn of the current review began (the checkpoint the runner asks for). While it is held,
   * /author/versions reports against exactly it, so Undo on a record puts it back to before the review, whatever checkpoints came since.
   * Held in memory: after a restart the report falls back to the newest differing checkpoint. Cleared once nothing waits for a decision.
   */
  let reviewBase: string | null = null;
  /** The records the agent's turns wrote since the review began (the union of what each turn changed from its own start version). Only these are reviewed. */
  const reviewIds = new Set<string>();
  /** The version taken at the start of the latest turn. */
  let turnBase: string | null = null;
  /** Each reviewed record's block hash as the agent's last turn left it, and the ids found hand-edited (sticky until the review drops). */
  const reviewHash = new Map<string, string>();
  const reviewHand = new Set<string>();
  const keepReview = (): void => {
    const ids = [...reviewIds].slice(0, 200);
    const hashes: Record<string, string> = {};
    for (const id of ids) { const h = reviewHash.get(id); if (h) hashes[id] = h; }
    saveReview(cur.file, reviewBase ? { base: reviewBase, ids, hashes, hand: ids.filter((id) => reviewHand.has(id)) } : null);
  };
  const resetReview = (base: string | null): void => { reviewBase = base; reviewIds.clear(); reviewHash.clear(); reviewHand.clear(); keepReview(); };
  const dropReview = (): void => resetReview(null);
  {
    // A server started again picks up the review it had (the marks survive a restart).
    const saved = loadReview(cur.file);
    if (saved) {
      reviewBase = saved.base;
      for (const id of saved.ids) reviewIds.add(id);
      for (const [id, h] of Object.entries(saved.hashes)) reviewHash.set(id, h);
      for (const id of saved.hand) reviewHand.add(id);
    }
  }
  /** Anything still waiting for a Keep or an Undo against the held base, a removed record included. */
  const reviewWaits = (src: string): boolean => {
    if (!reviewBase) return false;
    try {
      // Only whether anything waits is asked: the reader text of each record is not built.
      const r = versionsReport(cur.file, src, null, reviewBase, reviewIds, null, { text: false });
      return r.review === true && r.items.length > 0;
    } catch { return true; }
  };
  const onTurn = (e: { phase: "start" | "end" }): void => {
    if (e.phase === "start") {
      // Every turn gets its own start version, so what it wrote can be told apart from what was changed by hand.
      turnBase = checkpoints ? checkpointBase(cur.file, checkpoints) : null;
      // A reviewed record that no longer reads as the agent left it was edited by hand: it stays marked, so this turn cannot launder it.
      if (reviewBase) {
        try {
          const now = blockHashes(cur.file, readFileSync(cur.file, "utf8"));
          if (now) for (const id of reviewIds) { const was = reviewHash.get(id); if (was !== undefined && now.get(id) !== was) reviewHand.add(id); }
          keepReview();
        } catch { /* the report still compares each record to its hash */ }
      }
      if (!reviewBase && turnBase) resetReview(turnBase);
      return;
    }
    const base = turnBase;
    // Read in line, not after an await: the runner clears busy as this returns, and a report in between would see no reviewed ids.
    let src: string;
    try { src = readFileSync(cur.file, "utf8"); } catch { return; }
    if (reviewBase && base) {
      const changed = changedIds(cur.file, base, src);
      const now = blockHashes(cur.file, src);
      for (const id of changed) {
        reviewIds.add(id);
        const h = now?.get(id);
        if (h) reviewHash.set(id, h); else reviewHash.delete(id);
      }
    }
    // A turn that changed nothing leaves no review behind; when another turn is already running, its start version is the base.
    if (!reviewWaits(src)) {
      if (runner?.state().busy && turnBase) resetReview(turnBase); else dropReview();
    } else keepReview();
  };
  /** The one place the runner is started: POST /author/agent start and the `runner` option both come here. */
  const startAgent = (): { ok: true } | { ok: false; error: string } => {
    if (runner) return { ok: true };
    // An absolute folder: `docto start` in the doc's own folder serves "d.md", and a relative "." cannot be written as a Read rule.
    const started = startRunner(resolvePath(dirname(cur.file)), { log, onTurn });
    if (!started.ok) return { ok: false, error: started.error };
    runner = started.runner;
    return { ok: true };
  };
  /**
   * Accept or decline a suggested change on a comment or an ask, a reader's or the agent's (author only). Accept lands the text as a pending change in place and
   * joins the review (marks, Keep, Undo); it never approves and never keeps an approval. Decline settles the comment and
   * writes no file. Both run in the edit chain, so a second click sees what the first did.
   */
  async function authorSuggest(req: IncomingMessage, action: "accept" | "decline"): Promise<{ status: number; body: unknown }> {
    const body = (await readBody(req)) as { id?: unknown; base?: unknown; after?: unknown };
    if (typeof body !== "object" || body === null || Array.isArray(body) || typeof body.id !== "string" || !isReviewFileId(body.id)) throw new HttpError(400, "body needs id (a review id)");
    if (action === "accept" && (typeof body.base !== "string" || typeof body.after !== "string")) throw new HttpError(400, "accept needs base (the hash of the file the page shows) and after (the suggested text the card shows)");
    const rid = body.id;
    const pageBase = body.base;
    const run = async (): Promise<{ status: number; body: unknown }> => {
      const found = loadReviews(cur.file).mine.find((r) => r.id === rid);
      if (!found) return { status: 404, body: { ok: false, errors: ["no such comment"] } };
      const sg = found.suggestion;
      if (!SUGGEST_KINDS.includes(found.kind) || !sg) return { status: 422, body: { ok: false, errors: ["that comment carries no suggestion"] } };
      if (found.status !== "pending") return { status: 409, body: { ok: false, errors: ["that suggestion is already settled"] } };
      // The agent may have replaced its suggestion since the page drew it: only the text the author saw is accepted.
      if (action === "accept" && body.after !== sg.after) return { status: 409, body: { ok: false, errors: ["The suggestion changed since the page showed it. Read it again."] } };
      const settle = (patch: Parameters<typeof patchReview>[1]): Review | null => {
        try {
          const u = updateReview(cur.file, rid, (c) => patchReview(c, patch), "author");
          return u.ok ? u.review : null;
        } catch {
          return null;
        }
      };
      if (action === "decline") {
        const review = settle({ status: "resolved" });
        return review ? { status: 200, body: { ok: true, review } } : { status: 503, body: { ok: false, errors: ["the comment could not be updated, try again"] } };
      }
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      const parsed = parseDoc(source, cur.file);
      if (parsed.errors.length) return { status: 422, body: { ok: false, errors: [`the doc has errors and cannot be changed: run ${CMD} check on it`] } };
      const rec = parsed.doc.records.find((r) => r.id === found.anchor.recordId);
      // The record is not what the suggestion was written against: nothing is written. Decline is all that is left.
      const stale = { status: 409, body: { ok: false, stale: true, errors: ["The text changed since this was suggested."] } };
      if (!rec || recordHash(rec) !== sg.base) return stale;
      if (pageBase !== sha(source)) return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      const typeBad = suggestionTypeProblem(rec);
      if (typeBad) return { status: 422, body: { ok: false, errors: [typeBad] } };
      const nl = (s: string) => s.replace(/\r\n/g, "\n");
      const bodyText = nl(rec.body);
      let value: string;
      if (sg.kind === "text") {
        if (bodyText.trim() !== sg.before.trim()) return stale;
        value = sg.after;
      } else {
        // The table's own lines, found in the body as the suggestion saw them; the rest of the body stays as it is.
        const bl = bodyText.split("\n");
        const was = mdLines(sg.before.trim()).map((l) => l.trimEnd());
        // Lines inside a code fence are code, not the table: a match that touches one does not count.
        const fenced: boolean[] = [];
        let open = false;
        for (const l of bl) {
          const t = l.trimStart();
          const edge = t.startsWith("```") || t.startsWith("~~~");
          fenced.push(open || edge);
          if (edge) open = !open;
        }
        const hits: number[] = [];
        for (let i = 0; i + was.length <= bl.length; i++) {
          if (fenced.slice(i, i + was.length).some(Boolean)) continue;
          let same = true;
          for (let k = 0; k < was.length && same; k++) same = (bl[i + k] as string).trimEnd() === was[k];
          if (same) hits.push(i);
        }
        if (hits.length === 0) return stale;
        if (hits.length > 1) return { status: 422, body: { ok: false, errors: ["that table appears more than once in this record: edit it by hand"] } };
        const at = hits[0] as number;
        value = [...bl.slice(0, at), ...mdLines(sg.after.trim()), ...bl.slice(at + was.length)].join("\n");
      }
      // The same op a person's own text edit runs (raw: the text is taken as written). No keep-status and no approval: an approved record goes back to pending.
      const res = runOp(source, cur.file, "set", { id: rec.id, key: "text", value, raw: "1" }, { attached: (id) => reviewItemsFor(cur.file, id) });
      if (!res.ok) return { status: 422, body: { ok: false, errors: res.errors } };
      if (res.source === source) return { status: 422, body: { ok: false, errors: ["nothing to apply: the text already reads that way"] } };
      const leak = approvalLeak(source, res.source, cur.file);
      if (leak) return { status: 422, body: { ok: false, errors: [leak] } };
      const diff = dropAttrs(previewChange(source, res.source), NO_SHOW) + (res.notes?.length ? `\n${res.notes.join("\n")}` : "");
      // The version this review's Undo goes back to: the one held, else the doc as it reads before this write.
      const base = reviewBase ?? (checkpoints ? checkpointBase(cur.file, checkpoints) : null);
      const kept = writeWithUndo(cur.file, source, res.source, "accept suggestion (in the browser)", stamp ? { expect: stamp } : {});
      // Joins the review as an agent turn does; the hash is the block as written, so it is not read as hand-edited.
      let marked = false;
      if (base) {
        if (!reviewBase) resetReview(base);
        reviewIds.add(rec.id);
        const h = blockHashes(cur.file, res.source)?.get(rec.id);
        if (h) reviewHash.set(rec.id, h); else reviewHash.delete(rec.id);
        keepReview();
        marked = true;
      }
      // Only now that the text is written: the comment is settled.
      const review = settle({ status: "resolved", reply: { by: "author", text: "Applied" } });
      return { status: 200, body: { ok: true, id: rec.id, diff, written: true, base: sha(res.source), undo: kept.ok, marked, resolved: review !== null, ...(review ? { review } : {}) } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }
  const stopWatch = () => { watched?.w.close(); for (const l of watched?.live ?? []) l.close(); watched = null; };
  const sendAll = (event: string, data: string) => { for (const r of streams) r.write(`event: ${event}\ndata: ${data}\n\n`); };
  /** Agent status (`.docto/live/<doc>.jsonl`) and the reviews folder, watched while a page listens. A new newest line is pushed as `agent`; any change to a review file as a bare `reviews` tick. */
  function watchLive(file: string): { close(): void }[] {
    const lw = liveWatchDir(file);
    let last = JSON.stringify(newestSay(file));
    const a = watchTicks(lw.dir, lw.safe, (n) => n.toLowerCase() === lw.name.toLowerCase(), () => {
      const now = newestSay(file);
      const s = JSON.stringify(now);
      if (now === null || s === last) return;
      last = s;
      sendAll("agent", s);
    });
    const rdir = reviewsDirOf(file);
    const r = watchTicks(rdir, () => realFolder(rdir), (n) => n.endsWith(".json"), () => sendAll("reviews", "{}"));
    return [a, r];
  }
  /** Ends every open stream, so each page reconnects (and gets a watcher on the doc now served). */
  const endStreams = () => { for (const r of streams) r.end(); streams.clear(); };
  // Checkpoints (versions.ts), author mode only: a watcher of its own that runs whether or not a page listens. It is started
  // again on the doc now served after New doc, and closed with the server.
  const startVersions = () => {
    checkpoints?.close();
    checkpoints = null;
    if (!authorToken) return;
    try {
      checkpoints = startCheckpoints(cur.file, { ...(opts.limits?.quietMs !== undefined ? { quietMs: opts.limits.quietMs } : {}), ...(opts.limits?.maxWaitMs !== undefined ? { maxWaitMs: opts.limits.maxWaitMs } : {}), ...(opts.limits?.checkpointDebounceMs !== undefined ? { debounceMs: opts.limits.checkpointDebounceMs } : {}), onVersion: (e) => sendAll("versions", JSON.stringify({ id: e.id })), log });
    } catch (e) {
      log(`checkpoints are off: ${(e as Error).message}`);
    }
  };
  startVersions();
  const beat = setInterval(() => { for (const r of streams) r.write(": keep\n\n"); }, 25_000);
  beat.unref();
  function openEvents(req: IncomingMessage, res: ServerResponse): void {
    // The same checks as every author route: host, origin, then the token header (the page uses fetch, so it can send one).
    checkAuthorToken(req);
    if (streams.size >= MAX_STREAMS) throw new HttpError(429, "too many open streams");
    if (watched && watched.file !== cur.file) stopWatch();
    if (!watched) {
      const file = cur.file;
      // The page compares this with its base, which carries the figures' bytes (sha above): send the same value.
      const pageHash = (hash: string): string => { try { const t = readFileSync(file, "utf8"); return hashText(t) === hash ? sha(t) : hash; } catch { return hash; } };
      const w = watchDoc(file, (hash) => { const h = pageHash(hash); for (const r of streams) r.write(`event: changed\ndata: ${JSON.stringify({ hash: h })}\n\n`); }, { onError: () => { if (watched?.file === file) stopWatch(); endStreams(); } });
      if (!w) throw new HttpError(503, "this doc's folder cannot be watched");
      watched = { file, w, live: watchLive(file) };
    }
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", connection: "keep-alive" });
    res.write("retry: 3000\n\n");
    streams.add(res);
    res.on("close", () => { streams.delete(res); if (streams.size === 0) stopWatch(); });
  }

  async function handle(req: IncomingMessage, res: ServerResponse, port: number): Promise<void> {
    if (!isLocalHost(req.headers.host, port)) throw new HttpError(403, "forbidden host");
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== `http://${req.headers.host}`) throw new HttpError(403, "forbidden origin");

    const path = new URL(req.url ?? "/", "http://local").pathname;
    const method = req.method ?? "GET";

    if (path === "/" || path === "/index.html") {
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      const doc = await loadDoc();
      const changes = gitChanges(cur.file);
      const set = loadFigureSet(doc, cur.file);
      const assets = { figures: figureLoads(set), docRefs: loadDocRefs(doc, cur.file), docId: docName(), ...(changes ? { changes } : {}), ...pageDay() };
      const html = authorToken ? renderDoc(doc, authorPage(await readFile(cur.file, "utf8"), set), assets) : renderDoc(doc, undefined, { ...assets, simple: true });
      send(res, 200, html, "text/html; charset=utf-8");
      return;
    }

    if (path === "/events") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      openEvents(req, res);
      return;
    }

    // The Menu's Share downloads, on the author's page and the live reader's: read only, a plain link can ask (no token; the page itself is served the same way).
    const dl = /^\/download\/(page|markdown|zip)$/.exec(path);
    if (dl) {
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      const out = shareDownload(dl[1] as "page" | "markdown" | "zip");
      res.writeHead(200, { "content-type": out.type, "content-length": String(out.bytes.length), "content-disposition": `attachment; filename="${out.name}"`, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "same-origin" });
      res.end(out.bytes);
      return;
    }

    // Presence and the newest agent line, for the author's page only (a reader's page never asks, and has no token).
    if (path === "/author/live") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      const withHistory = new URL(req.url ?? "/", "http://local").searchParams.get("history") === "1";
      send(res, 200, { ok: true, listenAgeMs: presenceAgeMs(dirname(cur.file)), agent: newestSay(cur.file), runner: { running: runner !== null, busy: runner?.state().busy ?? null }, ...(withHistory ? { history: historyOf(cur.file) } : {}) });
      return;
    }

    // Start or stop the agent runner (answers the author's notes with their own Claude Code). Only the author page can ask.
    if (path === "/author/agent") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      const body = (await readBody(req)) as { action?: unknown; id?: unknown };
      // Try a recording again (it failed, or the runner has already tried it): started first when the agent is off.
      if (body.action === "retry") {
        if (typeof body.id !== "string" || !WT_ID.test(body.id)) throw new HttpError(400, "retry needs a recording id");
        if (!runner) {
          const s = startAgent();
          if (!s.ok) { send(res, 422, { ok: false, error: s.error }); return; }
        }
        const queued = (runner as Runner | null)?.retry(body.id) === true;
        if (!queued) { send(res, 404, { ok: false, error: "That recording is not there to answer again." }); return; }
        send(res, 200, { ok: true, runner: { running: true, busy: (runner as Runner | null)?.state().busy ?? null } });
        return;
      }
      if (body.action === "stop") {
        runner?.stop();
        runner = null;
        send(res, 200, { ok: true, runner: { running: false, busy: null } });
        return;
      }
      if (body.action !== "start") throw new HttpError(400, "action must be start or stop");
      if (runner) {
        send(res, 200, { ok: true, runner: { running: true, busy: runner.state().busy } });
        return;
      }
      const started = startAgent();
      if (!started.ok) {
        send(res, 422, { ok: false, error: started.error });
        return;
      }
      send(res, 200, { ok: true, runner: { running: true, busy: (runner as Runner | null)?.state().busy ?? null } });
      return;
    }

    if (path === "/author/edit") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorEdit(req);
      send(res, out.status, out.body);
      return;
    }

    if (path === "/author/signoff") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorSignoff(req);
      send(res, out.status, out.body);
      return;
    }

    // What changed since the newest saved version that is not the doc as it reads now, and the records changed since they were approved.
    // Not read only: it never writes the doc, but sinceApproved keeps its note of which records were seen approved in approved.json beside
    // the saved versions (.docto/versions/<doc>/), and may let the review base go (dropReview).
    if (path === "/author/versions") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      const source = await readFile(cur.file, "utf8");
      // The checkpoint rows too (when and which records), so the conversation list can say what each talk changed.
      const versions = listVersions(cur.file).map(({ at, added, changed, removed }) => ({ at, added, changed, removed }));
      const who = checkpoints?.pendingWho() ?? null;
      // While a turn runs every change since the base shows (each lands in place as it is written); after it, only the records the agent wrote.
      const busy = !!runner?.state().busy;
      let report = versionsReport(cur.file, source, who, reviewBase, busy ? null : reviewIds, { hashes: reviewHash, hand: reviewHand, busy });
      // Nothing left to decide on the review's base (and no turn running): the base is let go, and the report is the usual one.
      if (reviewBase && !busy && !(report.review === true && report.items.length > 0)) {
        dropReview();
        report = versionsReport(cur.file, source, who, null);
      }
      // Changed since approved (pick 2): read from the same bytes as the report, so Keep's base covers both. sinceMore: saved versions are still being read, ask again.
      const since = sinceApproved(cur.file, source);
      send(res, 200, { ok: true, base: sha(source), ...report, versions, since: since.items, ...(since.more ? { sinceMore: true } : {}) });
      return;
    }

    if (path === "/author/page") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      // After a change the page asks for itself again and swaps in what differs, instead of reloading.
      const out = await authorHtml();
      send(res, 200, { ok: true, ...out });
      return;
    }

    if (path === "/author/batch" || path === "/author/new") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = path === "/author/new" ? await authorNew(req) : await authorBatch(req);
      send(res, out.status, out.body);
      return;
    }

    if (path === "/author/image") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorImage(req);
      send(res, out.status, out.body);
      return;
    }

    // Pick 5: what was said and seen at a moment of a finished recording, for a reply line that starts with m:ss. Read only, author only.
    // The page names the recording and whole seconds; it never names a file. span: JSON (cue text, the nearest frame's second). frame: that JPEG.
    const look = /^\/author\/walkthrough\/([^/]+)\/(span|frame)$/.exec(path);
    if (look) {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      const id = look[1] as string;
      if (!WT_ID.test(id)) throw new HttpError(400, "invalid walkthrough id");
      const q = new URL(req.url ?? "/", "http://local").searchParams;
      const sec = (k: string): number => (/^\d{1,6}$/.test(q.get(k) ?? "") ? Number(q.get(k)) : -1);
      let root: string;
      try { root = loadDocConfig(dirname(cur.file)).root; } catch { throw new HttpError(404, "no such recording is saved"); }
      if (look[2] === "span") {
        const from = sec("from"), to = sec("to");
        if (from < 0 || to < 0) throw new HttpError(400, "from and to must be whole seconds");
        const span = readSpan(root, id, docName(), from, to);
        if (!span) throw new HttpError(404, "no such recording is saved");
        send(res, 200, { ok: true, ...span });
        return;
      }
      const at = sec("at");
      if (at < 0) throw new HttpError(400, "at must be whole seconds");
      const frame = readFrame(root, id, docName(), at);
      if (!frame) throw new HttpError(404, "no frame is saved near that time");
      res.writeHead(200, { "content-type": "image/jpeg", "content-length": String(frame.bytes.length), "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "same-origin" });
      res.end(frame.bytes);
      return;
    }

    const wt = /^\/author\/walkthrough\/([^/]+)\/(chunk|done)$/.exec(path);
    if (wt) {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const id = wt[1] as string;
      checkAuthorToken(req);
      checkDoc(req);
      if (!WT_ID.test(id)) throw new HttpError(400, "invalid walkthrough id");
      const out = await authorWalkthrough(req, id, wt[2] as "chunk" | "done");
      send(res, out.status, out.body);
      return;
    }

    // A reader's recording from a tab on this computer: no author token (the loopback Host and Origin checks above still hold).
    const rwt = /^\/reader\/walkthrough\/([^/]+)\/(chunk|done)$/.exec(path);
    if (rwt) {
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkDoc(req);
      const id = rwt[1] as string;
      if (!WT_ID.test(id)) throw new HttpError(400, "invalid walkthrough id");
      const out = await readerWalkthrough(req, id, rwt[2] as "chunk" | "done");
      send(res, out.status, out.body);
      return;
    }

    const suggest = /^\/author\/suggest\/(accept|decline)$/.exec(path);
    if (suggest) {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      const out = await authorSuggest(req, suggest[1] as "accept" | "decline");
      send(res, out.status, out.body);
      return;
    }

    // Reader Record P5: the comments placed from a reader's recording and held until the author keeps or drops each. Author only, and never
    // in GET /reviews (that is served to readers on an author server too). Keep takes off `held` (it stays pending, fyi and from kept); Drop removes the file.
    if (path === "/author/held") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "GET") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      send(res, 200, { ok: true, held: loadReviews(cur.file).held });
      return;
    }
    const held = /^\/author\/held\/([^/]+)$/.exec(path);
    if (held) {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkAuthorToken(req);
      checkDoc(req);
      const id = held[1] as string;
      if (!isReviewFileId(id)) throw new HttpError(400, "invalid review id");
      const action = ((await readBody(req)) as { action?: unknown } | null)?.action;
      if (action !== "keep" && action !== "drop") throw new HttpError(400, "action must be keep or drop");
      let out: { ok: true; review?: Review } | { ok: false; error: string; missing?: true };
      try {
        if (action === "drop") out = dropHeld(cur.file, id);
        else {
          // Kept, it counts against the page's room like any comment.
          checkRoom();
          out = updateReview(cur.file, id, (c) => { const r = { ...c }; delete r.held; return { ok: true, review: r }; }, "author", undefined, { held: true });
        }
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(503, (e as Error).message);
      }
      if (!out.ok) throw new HttpError(out.missing ? 404 : 409, out.error);
      send(res, 200, { ok: true, ...(out.review ? { review: out.review } : {}) });
      return;
    }

    if (path === "/author/import") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorImport(req);
      send(res, out.status, out.body);
      return;
    }

    if (path === "/reviews") {
      checkDoc(req);
      if (method === "GET") {
        send(res, 200, await reviewsForPage());
        return;
      }
      if (method === "POST") {
        const doc = await loadDoc();
        const body = await readBody(req, MAX_REVIEW_BODY_BYTES);
        const checked = validateRequest(body, new Set(doc.records.map((r) => r.id)), elementKeys(doc));
        if (!checked.ok) throw new HttpError(400, checked.error);
        if (checked.value.suggestion) {
          const typeBad = suggestionTypeProblem(doc.records.find((r) => r.id === checked.value.anchor.recordId));
          if (typeBad) throw new HttpError(400, typeBad);
        }
        // A comment the page kept while the server was away comes with the id it had there. If that one is already
        // saved (it arrived, the answer was lost), it is returned as it is and nothing is written.
        const given = (body as { clientId?: unknown } | null)?.clientId;
        const clientId = typeof given === "string" && /^[a-z0-9-]{1,64}$/.test(given) ? given : undefined;
        if (clientId) {
          const have = loadReviews(cur.file).mine.find((r) => r.clientId === clientId);
          if (have) {
            send(res, 200, have);
            return;
          }
        }
        checkRoom();
        // A note filed with the author token is the author's own, said from their page: `docto listen` reports those and
        // no others. A wrong token is refused; no token (a reader, an import, a script) is simply not marked.
        let via = false;
        if (authorToken && req.headers[AUTHOR_HEADER] !== undefined) {
          checkAuthorToken(req);
          via = true;
        }
        const id = newReviewId();
        const review: Review = {
          id,
          doc: docName(),
          created: new Date().toISOString(),
          ...checked.value,
          status: "pending",
          ...(clientId ? { clientId } : {}),
        };
        // Signed with the key in ~/.docto, so a file that only claims to be the author's is not reported by docto listen.
        if (via) {
          const key = loadKey(true);
          if (key) Object.assign(review, { via: "author", via_sig: signNote(key, review) });
          else log(`the listen key in ~/.${STORAGE_PREFIX} is missing or not safe (mode 0600, yours): this note is saved but ${CMD} listen will not report it`);
        }
        await mkdir(reviewsDir(), { recursive: true });
        const target = join(reviewsDir(), `${id}.json`);
        if (existsSync(target)) throw new HttpError(409, "id collision, try again");
        await atomicWriteJson(target, review);
        send(res, 201, review);
        return;
      }
      throw new HttpError(405, "method not allowed");
    }

    const m = /^\/reviews\/([^/]+)$/.exec(path);
    if (m) {
      const id = m[1] as string;
      if (method !== "PATCH") throw new HttpError(405, "method not allowed");
      checkDoc(req);
      if (!isReviewFileId(id)) throw new HttpError(400, "invalid review id");
      const patch = validatePatch(await readBody(req));
      if (!patch.ok) throw new HttpError(400, patch.error);
      // Anyone may say a comment needs action; only the author's token may mark one FYI (a remark leaves the open count).
      if (patch.value.fyi === true) {
        if (!authorToken) throw new HttpError(403, "only the author can mark a comment FYI");
        checkAuthorToken(req);
      }
      // Only this doc's reviews can be changed from its page; an unassigned one only by the author.
      // A reply from the author's own page (author token on the PATCH) is signed, so `docto listen` reports it to the agent.
      let viaAuthor = false;
      if (patch.value.reply && authorToken && req.headers[AUTHOR_HEADER] !== undefined) {
        checkAuthorToken(req);
        viaAuthor = true;
      }
      const signKey = viaAuthor ? loadKey(true) : null;
      let next: ReturnType<typeof updateReview>;
      try {
        next = updateReview(cur.file, id, (current) => {
          const out = patchReview(current, patch.value);
          if (out.ok && signKey && out.review.replies?.length) {
            const last = out.review.replies[out.review.replies.length - 1] as { ts: string; by: string; text: string; sig?: string };
            last.sig = signReply(signKey, id, out.review.doc, last);
          }
          return out;
        }, authorToken ? "author" : "reader");
      } catch (e) {
        throw new HttpError(503, (e as Error).message);
      }
      if (!next.ok) throw new HttpError(next.missing ? 404 : 409, next.error);
      send(res, 200, next.review);
      return;
    }

    throw new HttpError(404, "not found");
  }

  const server = createServer((req, res) => {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    handle(req, res, port).catch((e: unknown) => {
      if (res.headersSent) { res.end(); return; }
      if (e instanceof HttpError) {
        send(res, e.status, { error: e.message }, undefined, e.closeAfter);
        // The answer is out; do not keep reading what the client is still sending.
        if (e.closeAfter) res.once("finish", () => req.destroy());
      } else {
        send(res, 500, { error: "internal error" });
      }
    });
  });
  if (opts.runner && authorToken) {
    server.once("listening", () => {
      const r = startAgent();
      if (!r.ok) log(`Agent is off: ${r.error} The page still works; Start in the conversation sheet tries again.`);
    });
  }
  const closeServer = server.close.bind(server);
  server.close = ((cb?: (err?: Error) => void) => {
    clearInterval(beat);
    runner?.stop();
    runner = null;
    stopWatch();
    checkpoints?.close();
    checkpoints = null;
    endStreams();
    return closeServer(cb);
  }) as typeof server.close;
  return server;
}

export function startServer(opts: ServeOptions & { port: number }): Promise<Server> {
  const server = createLdocServer(opts);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, BIND_HOST, () => {
      // Serve start: media older than keepRecordingsDays goes; transcripts, logs and manifests stay.
      const log = opts.log ?? ((line: string) => void process.stderr.write(`${line}\n`));
      try {
        const c = loadDocConfig(dirname(opts.file), log);
        sweepOldMedia(c.root, c.keepDays, Date.now(), log);
      } catch { /* a sweep that cannot run never stops the server */ }
      resolve(server);
    });
  });
}
