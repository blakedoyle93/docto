// doc: refs. A record may name a record in another doc (refs="doc:plans/holds.md#d-renew"); the page shows that
// record's text as a quoted block, the way a code citation shows its lines. This is the only place a doc reads another
// doc. The path and the bytes are untrusted: a file is read only when it really sits inside the root (the doc's own
// folder, or a library root the caller names), is reached without any link, is one regular file with one name, is not
// on the deny list anywhere along its path, and is under the doc size limit. Nothing here throws on a bad ref and no
// reason it gives holds an absolute path.
//
// Drift works like cite-check: a person's `docto cite-check` records a checksum of the quoted record (doc-hash) and the
// day (doc-on) on the record that holds the ref. A later read says whether the source still hashes the same. No tool an
// agent calls writes either attribute.
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse as parsePath, relative, resolve, sep } from "node:path";
import { CMD } from "./brand.js";
import { mac, newSalt } from "./cite.js";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";
import { isDate } from "./decisions.js";
import { LIMITS } from "./limits.js";
import type { LintWarning } from "./lint.js";
import { parseDoc } from "./parse.js";
import { recordTitle, type Doc, type DocRecord, type RecordType, type Status } from "./records.js";

/** The attributes the check writes on a record that holds a doc ref. Only `docto cite-check` sets them. */
export const DOC_HASH = "doc-hash";
export const DOC_ON = "doc-on";
/** Most doc refs read for one doc, most distinct files opened for them, and the longest quote the page shows. */
export const DOC_REFS_MAX = 40;
export const DOC_REF_FILES_MAX = 12;
export const DOC_QUOTE_MAX = 4000;

export type DocRefStatus = "ok" | "unstamped" | "drifted" | "missing";

export interface DocRefLoad {
  /** The ref as written after `doc:`. */
  target: string;
  path: string;
  id: string;
  /** ok: same as when a person last checked. unstamped: readable, never checked. drifted: changed since the check. missing: no file, no such record, or not readable (why). */
  status: DocRefStatus;
  /** Missing only: a short reason, with no absolute path in it. */
  why?: string;
  /** The other doc's title, and the record's own title and type. */
  docTitle?: string;
  title?: string;
  type?: RecordType;
  /** The record's body as written: what the checksum covers. */
  text?: string;
  /** What the page quotes: plain words for a text record, nothing for a drawn one (a chart, a flow, a figure). */
  shown?: string;
  /** The source record's own review state: a quote of an unreviewed record says so. */
  review?: Status;
  /** The day of the stamp on the holding record, when it reads as a day. */
  on?: string;
  /** Checksum of the record as it is now, keyed with the stamp's salt (or `salt`, a new one, for a first check). */
  hash?: string;
  salt?: string;
  /** Where the other doc's page is, when the build knows (a relative link the caller made). */
  href?: string;
}

export interface DocRefOptions {
  /** The folder a ref may reach into: a library root above the doc. Default, and whenever it does not hold the doc: the doc's own folder. */
  root?: string;
  /** The link to a doc's page for this build, from its path under the root (forward slashes) and the record id. Without it the chip is not a link. */
  href?: (rel: string, id: string) => string | undefined;
}

/** Record types whose body is words a reader can be shown as a quote. The rest are drawn from a fenced source. */
const QUOTABLE: readonly RecordType[] = ["note", "claim", "evidence", "decision", "risk", "term", "goal", "action", "assumption", "requirement", "summary", "answer", "conflict"];

const FOLD = process.platform === "darwin" || process.platform === "win32";
const fold = (p: string): string => (FOLD ? p.toLowerCase() : p);
const inside = (child: string, parent: string): boolean => { const [c, p] = [fold(child), fold(parent)]; return c === p || c.startsWith(p.endsWith(sep) ? p : p + sep); };
const real = (p: string): string | undefined => { try { return realpathSync.native(p); } catch { return undefined; } };
const refSha = (target: string): string => createHash("sha1").update(target).digest("hex").slice(0, 8);
const HEX = /^[0-9a-f]+$/;

/** Why nothing is read under this root, or null. The home folder, anything above it and the root of the disk are never a root; nor is a folder with a secret folder anywhere above it. */
function rootProblem(root: string): string | null {
  if (root === parsePath(root).root) return "the doc sits at the root of the disk";
  const home = real(homedir());
  if (home !== undefined && inside(home, root)) return "the doc sits in the home folder or above it: put docs in a folder of their own";
  if (inSystemSecrets(root) || root.split(sep).some(deniedSegment)) return "the doc sits inside a folder that holds secrets or internals";
  return null;
}

type FileRead = { ok: true; doc: Doc } | { ok: false; why: string };

/** One other doc, read and parsed. `name` is the path as written: the only name a reason uses. */
function readOther(abs: string, name: string, root: string, self: string | undefined): FileRead {
  const no = (why: string): FileRead => ({ ok: false, why });
  const at = real(abs);
  if (at === undefined) return no(`${name} was not found`);
  if (!inside(at, root) || fold(at) === fold(root)) return no(`${name} is outside the folder doc refs are read from`);
  // The file must be exactly where the path says: a link anywhere along it, even one that stays inside, is not followed.
  if (fold(at) !== fold(abs)) return no(`${name} is reached through a link: not read`);
  if (self !== undefined && fold(at) === fold(self)) return no(`${name} is this doc: link a record of the same doc with [text](#id)`);
  if (inSystemSecrets(at) || relative(root, at).split(sep).some((s) => s.startsWith(".") || deniedSegment(s))) return no(`${name} is in a hidden folder or names a secret: not read`);
  let fd: number | undefined;
  let text: string;
  try {
    // Look before opening (a pipe or a device can wait forever on open), then open without waiting or following and make sure it is the same file.
    const before = statSync(at);
    if (!before.isFile()) return no(`${name} is not a regular file`);
    fd = openSync(at, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile() || st.dev !== before.dev || st.ino !== before.ino) return no(`${name} changed while it was read`);
    if (st.nlink !== 1) return no(`${name} has more than one link: not read`);
    if (st.size > LIMITS.docChars) return no(`${name} is over the doc size limit: not read`);
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) { const n = readSync(fd, buf, got, st.size - got, got); if (n <= 0) break; got += n; }
    if (buf.subarray(0, Math.min(got, 8000)).includes(0)) return no(`${name} is not a text file`);
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, got)); } catch { return no(`${name} is not a text file`); }
  } catch {
    return no(`${name} could not be read`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  let parsed: ReturnType<typeof parseDoc>;
  try { parsed = parseDoc(text, name); } catch { return no(`${name} could not be read as a doc`); }
  if (parsed.errors.length) return no(`${name} has errors: fix that doc first`);
  return { ok: true, doc: parsed.doc };
}

/** What the checksum covers: the record's type, its label and its body. Trailing spaces and CRLF are not a change in what it says. */
const hashText = (r: DocRecord): string => [r.type, r.label ?? "", ...r.body.split("\n").map((l) => l.trimEnd())].join("\n").trimEnd();

/** The stamps a record carries, by which ref each was taken for: `salt-mac-ref`, comma separated. Anything else in the value is ignored. */
function stamps(extra: Record<string, string> | undefined): Map<string, { salt: string; mac: string; raw: string }> {
  const out = new Map<string, { salt: string; mac: string; raw: string }>();
  const v = extra?.[DOC_HASH];
  if (typeof v !== "string" || v.length > 400) return out;
  for (const e of v.split(",")) {
    if (e.length !== 34 || e[8] !== "-" || e[25] !== "-") continue;
    const [salt, m, ref] = [e.slice(0, 8), e.slice(9, 25), e.slice(26)];
    if ([salt, m, ref].every((x) => HEX.test(x))) out.set(ref, { salt, mac: m, raw: e });
  }
  return out;
}

/** Every doc ref of the doc, read once, by the id of the record that holds it. Empty (and no file touched) when the doc has none. */
export function loadDocRefs(doc: Doc, docFile: string, opts: DocRefOptions = {}): Map<string, DocRefLoad[]> {
  const out = new Map<string, DocRefLoad[]>();
  const holders = doc.records.filter((r) => r.refs?.some((f) => f.kind === "doc"));
  if (holders.length === 0) return out;
  const self = real(resolve(docFile));
  const dir = real(dirname(resolve(docFile)));
  const given = opts.root !== undefined ? real(opts.root) : undefined;
  const root = dir !== undefined && given !== undefined && inside(dir, given) ? given : dir;
  const blocked = root === undefined || dir === undefined ? "the doc's folder cannot be read" : rootProblem(root);
  const files = new Map<string, FileRead>();
  let count = 0;
  for (const r of holders) {
    const had = stamps(r.extra);
    const on = r.extra?.[DOC_ON];
    const list: DocRefLoad[] = [];
    for (const f of r.refs ?? []) {
      if (f.kind !== "doc" || f.path === undefined || f.id === undefined) continue;
      const base = { target: f.target, path: f.path, id: f.id };
      const missing = (why: string) => list.push({ ...base, status: "missing", why });
      if (blocked !== null || root === undefined || dir === undefined) { missing(blocked ?? "the doc's folder cannot be read"); continue; }
      if (++count > DOC_REFS_MAX) { missing(`a doc reads at most ${DOC_REFS_MAX} doc refs`); continue; }
      const abs = join(dir, ...f.path.split("/"));
      const key = fold(abs);
      let file = files.get(key);
      if (!file) {
        file = files.size >= DOC_REF_FILES_MAX ? { ok: false, why: `a doc reads at most ${DOC_REF_FILES_MAX} other docs` } : readOther(abs, f.path, root, self);
        if (files.size < DOC_REF_FILES_MAX) files.set(key, file);
      }
      if (!file.ok) { missing(file.why); continue; }
      const rec = file.doc.records.find((x) => x.id === f.id);
      // A hidden record is not on its own page, so it is not on this one either.
      if (!rec || rec.visibility === "hidden") { missing(`${f.path} has no record "${f.id}" a reader can see`); continue; }
      const stamp = had.get(refSha(f.target));
      const salt = stamp?.salt ?? newSalt();
      const now = mac(salt, hashText(rec));
      const words = rec.type === "problem" ? (rec.problem?.quote ?? "") : QUOTABLE.includes(rec.type) ? rec.body : "";
      const rel = relative(root, abs).split(sep).join("/");
      const href = opts.href?.(rel, f.id);
      list.push({
        ...base,
        status: !stamp ? "unstamped" : stamp.mac === now ? "ok" : "drifted",
        docTitle: file.doc.title,
        title: recordTitle(rec),
        type: rec.type,
        text: rec.body,
        ...(words.trim() ? { shown: words.length > DOC_QUOTE_MAX ? `${words.slice(0, DOC_QUOTE_MAX - 1)}…` : words } : {}),
        review: rec.status,
        ...(stamp && typeof on === "string" && isDate(on) ? { on } : {}),
        hash: now,
        ...(stamp ? {} : { salt }),
        ...(href ? { href } : {}),
      });
    }
    if (list.length) out.set(r.id, list);
  }
  return out;
}

/** check: a quoted record that changed since it was stamped, and a ref that names nothing readable. */
export function lintDocRefs(doc: Doc, loads: Map<string, DocRefLoad[]>): LintWarning[] {
  const out: LintWarning[] = [];
  for (const r of doc.records) {
    for (const l of loads.get(r.id) ?? []) {
      if (l.status === "missing") out.push({ line: r.line, rule: "doc-ref-missing", message: `${r.id}: doc:${l.target} cannot be shown (${l.why ?? "not found"}): fix the path or the id, or take the ref off` });
      else if (l.status === "drifted") out.push({ line: r.line, rule: "doc-ref-drift", message: `${r.id}: the record it quotes (${l.target}) changed${l.on ? ` since ${l.on}` : " since it was checked"}: read it again and re-check what this record says. To accept the new text, delete this record's ${DOC_HASH} and ${DOC_ON} and run ${CMD} cite-check` });
    }
  }
  return out;
}

/** What a first check would write, per record: its stamps for the refs it still holds plus one for each ref never checked. Nothing for a record with no unchecked ref; a drifted or missing ref keeps the stamp it has. */
export function docStampEdits(doc: Doc, loads: Map<string, DocRefLoad[]>): { id: string; hash: string; refs: string[] }[] {
  const out: { id: string; hash: string; refs: string[] }[] = [];
  for (const r of doc.records) {
    const list = loads.get(r.id) ?? [];
    const fresh = list.filter((l) => l.status === "unstamped" && l.hash !== undefined && l.salt !== undefined);
    if (fresh.length === 0) continue;
    const had = stamps(r.extra);
    const kept = list.flatMap((l) => { const s = had.get(refSha(l.target)); return s && !fresh.includes(l) ? [s.raw] : []; });
    out.push({ id: r.id, hash: [...kept, ...fresh.map((l) => `${l.salt}-${l.hash}-${refSha(l.target)}`)].join(","), refs: fresh.map((l) => l.target) });
  }
  return out;
}
