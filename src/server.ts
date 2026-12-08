import { applyRedo, applyUndo, planRedo, planUndo, stampDoc, writeWithUndo, type RedoPlan } from "./undo.js";
import { DOC_NAME, WIN_RESERVED } from "./doc-types.js";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync, writeFileSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { dirname, join } from "node:path";
import { parseDoc } from "./parse.js";
import { BODY_KEYS, previewChange, previewDiff, runOp, withoutRevivedApprovals } from "./edit.js";
import { planInstruct } from "./instruct.js";
import { approvalLeak } from "./approval-leak.js";
import { MAX_BATCH, MAX_NOTES_CHARS, draftGuard, draftInstruction, draftOutcome, guideStep, guidedDoc, guidedRenameNote, runBatch, type BatchOp } from "./guide.js";
import { AUDIENCES, type Audience } from "./records.js";
import type { Runner } from "./claude-cli.js";
import { loadFigures } from "./figure.js";
import { IMAGE_MAX_BYTES, checkImage, storeImage } from "./author-image.js";
import { reviewItemsFor } from "./lint.js";
import { renderDoc, renderSection } from "./render.js";
import { DEFAULT_MODEL, estimateUsd, runAsk, type Answerer, type Reply, type Usage } from "./answer.js";
import { answererFromEnv } from "./anthropic.js";
import { envVar } from "./env.js";
import { MAX_IMPORT_BYTES, applyImport, planImport } from "./reviews-import.js";
import { MAX_ELEMENT_KEY, elementKeys, validElementKey } from "./elements.js";
import { changelogCache } from "./changelog.js";
import { AUTHOR_HEADER, CMD, DOC_HEADER } from "./brand.js";
import { approver, gitUserName } from "./approval.js";
import { today } from "./decisions.js";
import { MAX_REPLIES, REVIEW_STATUSES, docIdOf, isReviewFileId, loadReviews, loadReviewsCached, patchReview, reviewsDirOf, reviewsFolderSize, updateReview, writeReview, type Review } from "./reviews.js";

export { MAX_REPLIES, REVIEW_STATUSES, type Review };

export const BIND_HOST = "127.0.0.1";
export const MAX_BODY_BYTES = 16 * 1024;
const ID_SHAPE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const SCOPES = ["term", "passage", "record"] as const;
/** Kinds that get one model call. Any other kind sent to /ask is saved like /reviews, no call. */
export const INSTANT_KINDS = ["clarify", "simplify", "visualise", "evidence"] as const;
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
/** Questions one client may send to /ask in a minute. */
export const ASK_PER_MINUTE = 30;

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

/** Validates a request body and returns only the known fields. */
export function validateRequest(
  body: unknown,
  knownRecordIds?: ReadonlySet<string>,
  /** record id -> the element keys that record really has. With it, an anchor.element that names no element is refused. */
  knownElements?: ReadonlyMap<string, ReadonlySet<string>>,
): Checked<Pick<Review, "kind" | "anchor" | "text" | "lens" | "reader" | "fyi">> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const o = body as Record<string, unknown>;
  // Kinds and lenses are registries: unknown ids are saved, not rejected. Only the shape is checked.
  if (typeof o.kind !== "string" || !ID_SHAPE.test(o.kind)) {
    return { ok: false, error: "kind must be a short id (a-z, 0-9, dash)" };
  }
  if (typeof o.lens !== "string" || !ID_SHAPE.test(o.lens)) {
    return { ok: false, error: "lens must be a short id (a-z, 0-9, dash)" };
  }
  const reader = str(o, "reader", 64, true);
  if (!reader.ok) return reader;
  if (!plainName(reader.value)) return { ok: false, error: "reader is required" };
  const text = str(o, "text", 2000, false);
  if (!text.ok) return text;
  if (o.fyi !== undefined && typeof o.fyi !== "boolean") return { ok: false, error: "fyi must be true or false" };
  if (o.fyi === true && o.kind !== "comment") return { ok: false, error: "fyi is only for comments" };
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
  return {
    ok: true,
    value: {
      kind: o.kind,
      lens: o.lens,
      reader: plainName(reader.value),
      text: text.value,
      ...(o.fyi === true ? { fyi: true } : {}),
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
): Checked<{ status?: string; fyi?: boolean; outdated?: boolean; reply?: { by: string; text: string } }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "body must be a JSON object" };
  }
  const o = body as Record<string, unknown>;
  const out: { status?: string; fyi?: boolean; outdated?: boolean; reply?: { by: string; text: string } } = {};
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
    req.setTimeout(idleMs, () => { if (!done) { done = true; reject(new HttpError(408, "the image took too long to arrive, nothing was saved", true)); } });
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
  /** Model access. Omit to read ANTHROPIC_API_KEY; null means no key: /ask saves the question as an open ask and answers nothing. */
  answerer?: Answerer | null;
  /** Defaults to DOCTO_MODEL, then Sonnet. */
  model?: string;
  /** Allow the viewer to edit the doc file (POST /author/edit). Off by default. */
  author?: boolean;
  /** With author: let the viewer turn a typed instruction into a reviewable edit via `claude -p` (POST /author/instruct). Off by default. */
  instruct?: boolean;
  /** Test seam for the claude binary. */
  instructRunner?: Runner;
  /** Where a failed answer is written. Defaults to stderr. */
  log?: (line: string) => void;
  /** Test seam for the caps: see MAX_REVIEWS, MAX_REVIEWS_BYTES, ASK_PER_MINUTE. */
  limits?: { maxReviews?: number; maxBytes?: number; askPerMinute?: number; bodyIdleMs?: number };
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
  const answerer = opts.answerer === undefined ? answererFromEnv() : opts.answerer;
  const model = opts.model ?? (envVar("MODEL")?.trim() || DEFAULT_MODEL);

  /** One JSON line per model call. A logging failure must not lose an answer already paid for. */
  async function logCost(reviewId: string, usage: Usage, attempt: number, used: string): Promise<void> {
    try {
      await mkdir(reviewsDir(), { recursive: true });
      const line = { ts: new Date().toISOString(), review: reviewId, attempt, model: used, ...usage, usd: estimateUsd(usage, used) };
      await appendFile(join(reviewsDir(), "cost.jsonl"), `${JSON.stringify(line)}\n`);
    } catch {
      // Dropped on purpose.
    }
  }

  /** A not-covered ask becomes a queued research job stub, handled later and async. */
  async function queueJob(review: Review): Promise<string> {
    const jobsDir = join(reviewsDir(), "jobs");
    await mkdir(jobsDir, { recursive: true });
    const id = `job-${review.id.slice(4)}`;
    const job = {
      id,
      kind: "research",
      status: "queued",
      review: review.id,
      doc: docName(),
      created: review.created,
      question: { text: review.text, quote: review.anchor.quote, recordId: review.anchor.recordId, asked: review.kind },
      missing: review.reply?.note ?? "",
    };
    await atomicWriteJson(join(jobsDir, `${id}.json`), job);
    return id;
  }

  const log = opts.log ?? ((line: string) => void process.stderr.write(`${line}\n`));
  const maxReviews = opts.limits?.maxReviews ?? MAX_REVIEWS;
  const maxBytes = opts.limits?.maxBytes ?? MAX_REVIEWS_BYTES;
  const askPerMinute = opts.limits?.askPerMinute ?? ASK_PER_MINUTE;

  /** Refuses a new review when this doc already has too many, or the folder is too big: a page left open in a loop cannot fill the disk. */
  function checkRoom(): void {
    if (loadReviewsCached(cur.file).mine.length >= maxReviews) throw new HttpError(507, `this doc already has ${maxReviews} reviews; resolve and clear some out of reviews/ before adding more`);
    if (reviewsFolderSize(cur.file).bytes >= maxBytes) throw new HttpError(507, "the reviews folder is full; clear some out before adding more");
  }

  /** When each client last asked: at most askPerMinute questions in any minute. */
  const asked = new Map<string, number[]>();
  function checkRate(req: IncomingMessage): void {
    const who = req.socket.remoteAddress ?? "?";
    const now = Date.now();
    const recent = (asked.get(who) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= askPerMinute) {
      asked.set(who, recent);
      throw new HttpError(429, `too many questions: ${askPerMinute} a minute at most, wait a moment`);
    }
    recent.push(now);
    asked.set(who, recent);
    if (asked.size > 1000) for (const [k, v] of asked) if (v.every((t) => now - t >= 60_000)) asked.delete(k);
  }

  /** A short code for why an answer did not arrive. The detail goes to the log, never into the review or to a reader. */
  function failCode(e: unknown, stage: "answer" | "job" | "save"): string {
    if (stage === "job") return "job-not-queued";
    if (stage === "save") return "not-saved";
    const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
    const status = (e as { status?: unknown } | null)?.status;
    if (/timed? ?out|ETIMEDOUT|abort/i.test(m)) return "timeout";
    if (typeof status === "number" && status >= 400 && status < 600) return `provider-${status}`;
    return "failed";
  }

  const authorToken = opts.author ? randomBytes(16).toString("hex") : null;
  let editChain: Promise<unknown> = Promise.resolve();
  const sha = (t: string) => createHash("sha1").update(t).digest("hex");

  /** One edit at a time, so two clicks cannot interleave a read-modify-write. */
  function checkAuthorToken(req: IncomingMessage): void {
    const a = Buffer.from(String(req.headers[AUTHOR_HEADER] ?? ""));
    const b = Buffer.from(authorToken as string);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, "missing or wrong author token");
  }

  const instructOn = Boolean(opts.author && opts.instruct);
  let instructBusy = false;

  /** One model call at a time; returns ops and a dry-run diff, never writes. */
  async function authorInstruct(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { text?: unknown; base?: unknown };
    if (typeof body !== "object" || body === null || typeof body.text !== "string") throw new HttpError(400, "body needs text");
    if (instructBusy) return { status: 429, body: { ok: false, errors: ["another instruction is still running, wait for it"] } };
    instructBusy = true;
    try {
      const source = await readFile(cur.file, "utf8");
      if (typeof body.base === "string" && body.base !== sha(source)) {
        return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      }
      const r = await planInstruct(body.text, source, cur.file, envVar("CLAUDE_BIN")?.trim() || "claude", opts.instructRunner);
      if (!r.ok) return { status: r.status, body: { ok: false, errors: r.errors } };
      return { status: 200, body: { ok: true, ops: r.ops, diff: r.diff, notes: r.notes, base: sha(source) } };
    } finally {
      instructBusy = false;
    }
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
      const diff = changed ? previewChange(source, res.source) + (res.notes.length ? `\n${res.notes.join("\n")}` : "") : "";
      if (body.dry === true) {
        let html: string | undefined;
        if (typeof body.preview === "string") {
          const { doc, errors } = parseDoc(res.source, cur.file);
          html = errors.length ? "" : renderSection(doc, lens, body.preview, { figures: loadFigures(doc, cur.file), docId: docName() });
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

  /**
   * Guided authoring, opt-in (--instruct): the author's own claude drafts one step from the author's notes. It returns
   * ops and their diff and writes nothing; the page applies them through /author/batch if the author says so.
   */
  async function authorDraft(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { step?: unknown; notes?: unknown; base?: unknown };
    if (typeof body !== "object" || body === null) throw new HttpError(400, "body must be a JSON object");
    const step = guideStep(body.step);
    if (!step) throw new HttpError(400, "step is not one of the guided steps");
    if (typeof body.base !== "string") throw new HttpError(400, "a draft needs base (the hash of the file it is planned against)");
    const notes = typeof body.notes === "string" ? body.notes : "";
    if (notes.length > MAX_NOTES_CHARS) throw new HttpError(400, `notes are over ${MAX_NOTES_CHARS} characters`);
    if (instructBusy) return { status: 429, body: { ok: false, errors: ["another instruction is still running, wait for it"] } };
    instructBusy = true;
    try {
      const source = await readFile(cur.file, "utf8");
      if (body.base !== sha(source)) return { status: 409, body: { ok: false, errors: ["the file changed since you loaded it, reload the page"] } };
      const { doc, errors } = parseDoc(source, cur.file);
      if (errors.length) return { status: 422, body: { ok: false, errors: ["the doc has parse errors, fix them first"] } };
      const r = await planInstruct(draftInstruction(step, notes, doc), source, cur.file, envVar("CLAUDE_BIN")?.trim() || "claude", opts.instructRunner, { chars: MAX_NOTES_CHARS + 2000, ops: step.slots.length + 1, check: (ops) => draftGuard(step, doc, ops) });
      if (!r.ok) return { status: r.status, body: { ok: false, errors: r.errors } };
      // The rule again, on what the ops would leave: the old doc plus this step's new pending answers, nothing else.
      const tried = runBatch(source, cur.file, r.ops, { attached: (id) => reviewItemsFor(cur.file, id) });
      const after = tried.ok ? parseDoc(tried.source, cur.file) : null;
      const wrong = !tried.ok || !after || after.errors.length ? "the draft would not apply" : draftOutcome(step, doc, after.doc);
      if (wrong) return { status: 422, body: { ok: false, errors: [`The model's reply was not taken: ${wrong}`] } };
      return { status: 200, body: { ok: true, ops: r.ops, diff: r.diff, notes: r.notes, base: sha(source) } };
    } finally {
      instructBusy = false;
    }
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
      log(`Now serving ${target} (New doc in the browser). A page still open on the doc served before is refused; start the server on that file to go back to it.`);
      return { status: 201, body: { ok: true, name, url: "/?guide=1" } };
    };
    const next = editChain.then(run, run);
    editChain = next.catch(() => undefined);
    return next;
  }

  /** What the author's page is told: its token, the hash of the file it shows, and what the last change was if it can be undone. */
  function authorPage(source: string): { token: string; base: string; instruct: boolean; undo?: string } {
    const plan = planUndo(cur.file, source);
    return { token: authorToken as string, instruct: instructOn, base: sha(source), ...(plan.ok ? { undo: plan.what } : {}) };
  }

  /** The git change log of the served doc: git runs only when a new commit has touched the file (changelogCache), and a cut-off read is never kept. */
  const gitChanges = changelogCache();

  /** The author's page as it stands now, with the hash of the file it was drawn from (one read, so the two agree). */
  async function authorHtml(): Promise<{ html: string; base: string }> {
    const source = await readFile(cur.file, "utf8");
    const { doc, errors } = parseDoc(source, cur.file);
    if (errors.length) { log(`the doc has errors: ${errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join("; ")}`); throw new HttpError(500, `the doc has errors and cannot be drawn: run ${CMD} check on it`); }
    return { html: renderDoc(doc, authorPage(source), { figures: loadFigures(doc, cur.file), docId: docName() }), base: sha(source) };
  }

  async function authorEdit(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    checkAuthorToken(req);
    const body = (await readBody(req)) as { op?: unknown; args?: unknown; dry?: unknown; base?: unknown; includeTemplates?: unknown; instruct?: unknown };
    if (typeof body !== "object" || body === null || typeof body.op !== "string") throw new HttpError(400, "body needs an op");
    // An edit that removes or rewrites text must say which version of the file it was planned against.
    const a = (typeof body.args === "object" && body.args !== null ? body.args : {}) as Record<string, unknown>;
    const destructive = body.op === "undo" || body.op === "redo" || body.op === "delete" || body.op === "move-section" || body.op === "rename-section" || body.op === "delete-section" || (body.op === "set" && typeof a.key === "string" && BODY_KEYS.includes(a.key));
    // So must every write: only a preview of a change that removes nothing may come without one.
    if ((destructive || body.dry !== true) && typeof body.base !== "string") throw new HttpError(400, `${body.op} needs base (the hash of the file this change was planned against)`);
    const run = async () => {
      const stamp = stampDoc(cur.file) ?? undefined;
      const source = await readFile(cur.file, "utf8");
      if (typeof body.base === "string" && body.base !== sha(source)) {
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
        const diff = `${previewChange(source, plan.source)}\n${undoing ? "Undo" : "Redo"}: ${plan.what}${safe.notes.length ? `\n${safe.notes.join("\n")}` : ""}`;
        if (body.dry === true) return { status: 200, body: { ok: true, id: "", diff, what: plan.what, written: false, base: sha(source) } };
        if (undoing) applyUndo(cur.file, plan as Extract<typeof plan, { files: unknown }>, { redo: true, ...(stamp ? { expect: stamp } : {}) });
        else applyRedo(cur.file, source, plan as Extract<RedoPlan, { ok: true }>, stamp ? { expect: stamp } : {});
        return { status: 200, body: { ok: true, id: "", diff, what: plan.what, written: true, base: sha(plan.source) } };
      }
      // Who approves is the person running the server, and the day is the server's: the page cannot say either.
      // An instruct replay (the page says so, and the plan was already refused for any of this) can never approve or keep an approval: no stamp is built for it at all.
      const fromInstruct = body.instruct === true;
      if (fromInstruct && body.op === "set" && (a["keep-status"] !== undefined || a.keepStatus !== undefined)) return { status: 422, body: { ok: false, errors: ["an instruction cannot keep an approval: editing approved text returns it to pending"] } };
      const approval = !fromInstruct && body.op === "set" && a.key === "status" && a.value === "approved" ? { approval: { by: approver(undefined, process.env, () => gitUserName(dirname(cur.file))), on: today() }, ...(body.includeTemplates === true ? { includeTemplates: true } : {}) } : {};
      const res = runOp(source, cur.file, body.op as string, body.args, { attached: (id) => reviewItemsFor(cur.file, id), ...approval });
      if (!res.ok) return { status: 422, body: { ok: false, errors: res.errors } };
      // Whatever the op did, only the person's own set of the one record it names (never an instruct replay) may approve, stamp or keep an approval.
      const leak = approvalLeak(source, res.source, cur.file, !fromInstruct && body.op === "set" && typeof a.id === "string" ? a.id : undefined);
      if (leak) return { status: 422, body: { ok: false, errors: [leak] } };
      if (body.op === "rename-section" && typeof a.id === "string" && typeof a.to === "string") {
        const note = guidedRenameNote(parseDoc(source, cur.file).doc, a.id, a.to);
        if (note) res.notes = [...(res.notes ?? []), note];
      }
      // What the edit did beyond what was asked (an approval taken back) is said under the diff, before anything is written.
      const diff = (body.op === "rename-section" || body.op === "delete-section" ? previewDiff : previewChange)(source, res.source) + (res.notes?.length ? `\n${res.notes.join("\n")}` : "");
      if (body.dry === true) return { status: 200, body: { ok: true, id: res.id, diff, written: false, base: sha(source) } };
      // The doc is written through its real path with its own permissions, then what it was is kept for undo.
      const kept = writeWithUndo(cur.file, source, res.source, `${(body.op as string).replace(/-visible$/, "").replace(/-/g, " ")} ${res.id} (in the browser)`, stamp ? { expect: stamp } : {});
      return { status: 200, body: { ok: true, id: res.id, diff, written: true, base: sha(res.source), undo: kept.ok } };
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
  async function reviewsForPage(): Promise<{ reviews: Review[]; answerer: boolean; others: number; unassigned: number; unreadable: number }> {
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
      const { answerError: _a, ...rest } = one;
      const r: Review = authorToken ? one : rest;
      if (shown?.has(r.anchor.recordId)) return r;
      const { element: _element, ...anchor } = r.anchor;
      return { ...r, anchor: { ...anchor, quote: "", prefix: "", suffix: "" } };
    });
    return { reviews, answerer: Boolean(answerer), others: [...set.others.values()].reduce((a, b) => a + b, 0), unassigned: set.unassigned.length, unreadable: set.unreadable.length };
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
      const assets = { figures: loadFigures(doc, cur.file), docId: docName(), ...(changes ? { changes } : {}) };
      const html = authorToken ? renderDoc(doc, authorPage(await readFile(cur.file, "utf8")), assets) : renderDoc(doc, undefined, { ...assets, simple: true });
      send(res, 200, html, "text/html; charset=utf-8");
      return;
    }

    if (path === "/author/edit") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorEdit(req);
      send(res, out.status, out.body);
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

    if (path === "/author/import") {
      if (!authorToken) throw new HttpError(404, "author mode is off, start with --author");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorImport(req);
      send(res, out.status, out.body);
      return;
    }

    if (path === "/author/draft") {
      if (!instructOn) throw new HttpError(404, "AI drafting is off, start with --author --instruct");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorDraft(req);
      send(res, out.status, out.body);
      return;
    }

    if (path === "/author/instruct") {
      if (!instructOn) throw new HttpError(404, "instruct is off, start with --author --instruct");
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      const out = await authorInstruct(req);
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
        const body = await readBody(req);
        const checked = validateRequest(body, new Set(doc.records.map((r) => r.id)), elementKeys(doc));
        if (!checked.ok) throw new HttpError(400, checked.error);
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
        const id = newReviewId();
        const review: Review = {
          id,
          doc: docName(),
          created: new Date().toISOString(),
          ...checked.value,
          status: "pending",
          ...(clientId ? { clientId } : {}),
        };
        await mkdir(reviewsDir(), { recursive: true });
        const target = join(reviewsDir(), `${id}.json`);
        if (existsSync(target)) throw new HttpError(409, "id collision, try again");
        await atomicWriteJson(target, review);
        send(res, 201, review);
        return;
      }
      throw new HttpError(405, "method not allowed");
    }

    if (path === "/ask") {
      if (method !== "POST") throw new HttpError(405, "method not allowed");
      checkDoc(req);
      const doc = await loadDoc();
      const checked = validateRequest(await readBody(req), new Set(doc.records.map((r) => r.id)), elementKeys(doc));
      if (!checked.ok) throw new HttpError(400, checked.error);
      checkRate(req);
      checkRoom();
      const instant = (INSTANT_KINDS as readonly string[]).includes(checked.value.kind);
      const id = newReviewId();
      let review: Review = { id, doc: docName(), created: new Date().toISOString(), ...checked.value, status: "pending" };
      if (existsSync(join(reviewsDir(), `${id}.json`))) throw new HttpError(409, "id collision, try again");
      // The question is saved before anything else, as an open ask: a missing or failing answerer never loses it.
      writeReview(cur.file, review);
      // What became of the answer. Told to the page, not written to the file.
      let answer: "answered" | "none" | "failed" | "saved" = instant ? "none" : "saved";
      if (instant && answerer) {
        let stage: "answer" | "job" | "save" = "answer";
        try {
          const reply = await runAsk(
            { answerer, doc, model, onUsage: (usage, attempt, used) => logCost(id, usage, attempt, used) },
            { kind: review.kind, lens: review.lens, text: review.text, anchor: review.anchor },
          );
          stage = "job";
          if (reply.outcome === "not_covered") reply.job = await queueJob({ ...review, reply });
          stage = "save";
          // The answer took a while: the ask may have been replied to or resolved meanwhile. It is read again from
          // disk and the answer added to what is there now, so that change is kept.
          const done = updateReview(cur.file, id, (current) => ({ ok: true, review: { ...current, reply } }));
          if (!done.ok) throw new Error(done.error);
          review = done.review;
          answer = "answered";
        } catch (e) {
          // Provider detail stays in the log. The ask is already on disk for the author, with a short code for why.
          answer = "failed";
          const code = failCode(e, stage);
          log(`ask ${id}: the answer did not arrive (${code}): ${(e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 300)}`);
          try {
            const marked = updateReview(cur.file, id, (current) => ({ ok: true, review: { ...current, answerError: code } }));
            if (marked.ok) review = marked.review;
          } catch (e2) {
            log(`ask ${id}: could not record the failure: ${(e2 as Error).message}`);
          }
        }
      }
      // What the reader gets back is what is on disk, less the failure code.
      const { answerError: _code, ...shown } = review;
      send(res, 201, { ...(authorToken ? review : shown), answer });
      return;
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
      let next: ReturnType<typeof updateReview>;
      try {
        next = updateReview(cur.file, id, (current) => patchReview(current, patch.value), authorToken ? "author" : "reader");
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
      if (e instanceof HttpError) {
        send(res, e.status, { error: e.message }, undefined, e.closeAfter);
        // The answer is out; do not keep reading what the client is still sending.
        if (e.closeAfter) res.once("finish", () => req.destroy());
      } else {
        send(res, 500, { error: "internal error" });
      }
    });
  });
  return server;
}

export function startServer(opts: ServeOptions & { port: number }): Promise<Server> {
  const server = createLdocServer(opts);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, BIND_HOST, () => resolve(server));
  });
}
