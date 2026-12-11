// The library: every doc under one folder, built with the same pass a single build runs, plus what a card and the
// search need to know about each. Also the library-level check and the per-doc share folder.
// Nothing here talks to a network, and nothing is written outside the folder the caller names.
import { NO_APPROVERS_NOTE, approversNote, hasApprovers, withoutApprovers } from "./approval.js";
import { createHash } from "node:crypto";
import { closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { planOut, writeOut } from "./out-file.js";
import { zipBytes, zipHasComment } from "./zip.js";
import { execFileSync } from "node:child_process";
import { basename, extname, join, posix, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { CMD, ENV_PREFIX, NAME } from "./brand.js";
import { decisionModel, decisionTitle, shortDate, today } from "./decisions.js";
import { asReviewed, imageChangedIds, loadFigures } from "./figure.js";
import { excerptsFor, scrubExcerpts, type ExcerptReport } from "./excerpt.js";
import { LIMITS, commandBudget } from "./limits.js";
import type { Passage } from "./library-search.js";
import { renderLibrary } from "./library-view.js";
import { isBuiltPage } from "./page-marker.js";
import { docPass, type DocPass } from "./pass.js";
import { LIBRARY_LINK } from "./render.js";
import { plainTableText } from "./md-table.js";
import { readChangelog } from "./changelog.js";
import { schemaText } from "./schema.js";
import { isPlaceholder, plainInline, type DecisionState, type Doc, type DocRecord, type DocStatus, type Verified } from "./records.js";
import { docIdOf, loadReviews, type Review } from "./reviews.js";
import { EXPORT_FORMAT } from "./reviews-cli.js";
import type { DocRefOptions } from "./cite-doc.js";

export const LIBRARY_MAX_DOCS = 2000;
/** Days without a change after which a doc still being researched or decided is listed under Needs attention. */
export const STALE_DAYS = 90;
/** Folder entries one scan looks at before it stops: a library is thousands of files, not a whole disk. */
export const WALK_MAX_ENTRIES = 200_000;
const WALK_MAX_DEPTH = 40;
const MARKDOWN = /\.(md|markdown)$/i;

const n = (x: number) => x.toLocaleString("en-US");
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

export interface FoundFile { abs: string; rel: string; size: number; mtimeMs: number }
export interface Skipped { rel: string; reason: string }
export interface Walk { files: FoundFile[]; skipped: Skipped[]; /** The scan stopped at WALK_MAX_ENTRIES. */ cut: boolean }

/**
 * Every markdown file under root, in name order. Not entered: node_modules, and any folder or file whose name starts
 * with a dot (.git, .docto). A link is never followed: one that leaves the folder is listed as skipped, one that stays
 * inside points at something the walk reads at its own path. A file over the doc size limit is listed, not read.
 */
export function walkMarkdown(root: string): Walk {
  const out: Walk = { files: [], skipped: [], cut: false };
  let rootReal: string;
  try { rootReal = realpathSync(root); } catch { return out; }
  let seen = 0;
  const visit = (relDir: string, depth: number): void => {
    let names: import("node:fs").Dirent[];
    try { names = readdirSync(join(rootReal, relDir), { withFileTypes: true }); } catch { return; }
    names.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const d of names) {
      if (out.cut) return;
      if (++seen > WALK_MAX_ENTRIES) { out.cut = true; return; }
      if (d.name.startsWith(".") || d.name === "node_modules") continue;
      // A name with a line break or another control character in it is never printed or linked as it is.
      if (/[\u0000-\u001f\u007f]/.test(d.name)) { out.skipped.push({ rel: `${relDir ? `${relDir}/` : ""}${d.name.replace(/[\u0000-\u001f\u007f]/g, "?")}`, reason: "a control character in its name: not read" }); continue; }
      const rel = relDir ? posix.join(relDir, d.name) : d.name;
      const abs = join(rootReal, rel);
      if (d.isSymbolicLink()) {
        let real: string;
        let isDir = false;
        try { real = realpathSync(abs); isDir = statSync(abs).isDirectory(); } catch { continue; }
        const inside = real === rootReal || real.startsWith(rootReal + sep);
        if (!inside && (isDir || MARKDOWN.test(d.name))) out.skipped.push({ rel, reason: "a link that leaves the folder: not followed" });
        continue;
      }
      if (d.isDirectory()) {
        if (depth < WALK_MAX_DEPTH) visit(rel, depth + 1);
        else out.skipped.push({ rel, reason: TOO_DEEP });
        continue;
      }
      if (!d.isFile() || !MARKDOWN.test(d.name)) continue;
      let st: import("node:fs").Stats;
      try { st = statSync(abs); } catch { continue; }
      if (st.size > LIMITS.docChars) { out.skipped.push({ rel, reason: `${n(st.size)} bytes, over the doc size limit of ${n(LIMITS.docChars)}: not read` }); continue; }
      out.files.push({ abs, rel, size: st.size, mtimeMs: st.mtimeMs });
    }
  };
  visit("", 0);
  return out;
}

const TOO_DEEP = `too deep: folders more than ${WALK_MAX_DEPTH} levels down are not read`;

const FRONT = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const RECORD_OPENER = /^ {0,3}:{3,}[a-z]+[[{]/m;

/** Is this markdown one of ours: frontmatter with a title or sections on the first line, and records or declared sections? */
export function looksLikeDoc(source: string): boolean {
  const m = FRONT.exec(source);
  if (!m) return false;
  const front = m[1] as string;
  const sections = /^sections[ \t]*:/m.test(front);
  if (!sections && !/^title[ \t]*:/m.test(front)) return false;
  return sections || RECORD_OPENER.test(source.slice(m[0].length));
}

export interface LibDecision {
  id: string;
  title: string;
  date?: string;
  by?: string;
  /** As the doc's own trail shows it: superseded once an approved decision replaces it. */
  state: DecisionState;
  /** Not approved yet: shown as "Pending review", as it is in the doc. */
  pending: boolean;
  /** Not approved and still a draft: shown as "Draft". */
  draft?: boolean;
}

export type UpdatedFrom = "updated" | "shared" | "created" | "decision" | "git" | "file";
export interface Attention { kind: "pending" | "conflicts" | "stale" | "review"; text: string }

/** What one file gave: everything but its place in the library (slug) and what depends on today's date. */
export interface DocFacts {
  docId: string;
  title: string;
  status?: DocStatus;
  created?: string;
  shared?: string;
  /**
   * The day the doc last changed, and where that day came from. The doc's own `updated:` date wins. Without one it is
   * the newest dated evidence: `shared:`, `created:`, the newest decision date, the last git commit of the file, and
   * the file's time when git shows a change not yet committed. The file's time alone is the last resort: a copy or a
   * fresh checkout makes every file look new.
   */
  updated?: string;
  updatedFrom?: UpdatedFrom;
  /** The day the file was last written, on this machine's clock. */
  fileDay?: string;
  /** The newest day the doc itself states, and which of its dates that is. */
  dated?: { day: string; from: UpdatedFrom };
  sections: number;
  records: number;
  pending: number;
  /** Open conflicts. */
  conflicts: number;
  /** Newest first, undated last. */
  decisions: LibDecision[];
  latest?: LibDecision;
  owner?: string;
  /** Frontmatter verified_by, verified_on, review_by (docto verify). */
  verified?: Verified;
  tags: string[];
  /** The first error when the doc did not parse; then there is no page. */
  error?: { line: number; message: string; count: number };
  passages: Passage[];
  // For the library check.
  ids: string[];
  decisionIds: string[];
  errors: { line: number; message: string }[];
  supersedes: { line: number; id: string; target: string }[];
  links: { line: number; target: string; id: string }[];
}

export interface LibEntry extends DocFacts {
  /** Path under the library folder, with forward slashes. */
  rel: string;
  /** The page is `<slug>.html`. */
  slug: string;
  attention: Attention[];
  /** The file has a change git has not seen committed: its own time is then its updated day. */
  dirty?: boolean;
}

export interface Library {
  entries: LibEntry[];
  skipped: Skipped[];
  /** More docs were found than the cap: only the first `entries.length` are here. */
  capped: boolean;
  /** The cap the build ran with. */
  maxDocs: number;
  /** Docs listed but not built because the whole build ran out of time. */
  unreached: number;
  /** Markdown files that are not docs. */
  other: number;
  /** Some page built in this run shows who approved a record (a name from --by, git user.name or $USER). */
  approvers?: boolean;
  /** The day the library was built, on this machine's clock: what "no change for N days" counts from. */
  built: string;
  staleDays: number;
}

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** Owner and tags from frontmatter. The parser has already accepted this YAML; anything odd here is just left out. */
function frontExtras(source: string): { owner?: string; tags: string[]; updated?: string } {
  const m = FRONT.exec(source);
  if (!m) return { tags: [] };
  let fm: unknown;
  try { fm = parseYaml(m[1] as string); } catch { return { tags: [] }; }
  if (!fm || typeof fm !== "object") return { tags: [] };
  const o = fm as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? oneLine(String(v)) : "");
  const owner = clip(text(o.owner) || text(o.by), 80);
  const raw = Array.isArray(o.tags) ? o.tags : typeof o.tags === "string" ? o.tags.split(",") : [];
  const tags: string[] = [];
  for (const t of raw) {
    const s = clip(text(t), 40);
    if (s && !tags.includes(s)) tags.push(s);
    if (tags.length >= 12) break;
  }
  // A real calendar day, written as YYYY-MM-DD: anything else is not a date and is not used.
  const u = o.updated instanceof Date && !Number.isNaN(o.updated.getTime()) ? o.updated.toISOString().slice(0, 10) : text(o.updated);
  const updated = /^\d{4}-\d{2}-\d{2}$/.test(u) && new Date(`${u}T00:00:00Z`).toISOString().slice(0, 10) === u ? u : "";
  return { ...(owner ? { owner } : {}), tags, ...(updated ? { updated } : {}) };
}

const DRAWN = new Set(["diagram", "flow", "sequence", "timeline", "schema", "chart", "mock", "figure"]);

/** A body as the words a reader sees, on one line: list and quote marks, heading marks and code fences dropped. */
function plainBody(md: string): string {
  return oneLine(plainTableText(md.split("\n").filter((l) => !/^\s*(?:```|~~~)/.test(l)).join("\n")).split("\n").map((l) => plainInline(l.replace(/^\s*(?:[#>]+\s*|[-*+]\s+|\d{1,9}[.)]\s+)+/, ""))).join(" "));
}

/** The words of one record that a search should find: its label and caption, what its type adds, and its text. */
function recordText(r: DocRecord): string {
  const parts: string[] = [];
  if (r.label) parts.push(r.label);
  if (r.caption) parts.push(r.caption);
  if (r.figure?.alt) parts.push(r.figure.alt);
  if (r.problem) parts.push(r.problem.quote, r.problem.from ?? "");
  if (r.impact) parts.push(r.impact.who, r.impact.unit, r.impact.source ?? "");
  if (r.options) for (const row of r.options.rows) parts.push(row.title, ...row.values);
  if (r.schema) parts.push(schemaText(r.schema), r.extra.migration ?? "");
  if (r.action?.owner) parts.push(r.action.owner);
  if (!DRAWN.has(r.type)) parts.push(plainBody(r.body));
  if (r.type === "evidence") parts.push(r.extra.src ?? r.extra.source ?? "");
  // Whole, however long: the one limit on what is searched is the doc's share of the index budget, which the page reports.
  return oneLine(parts.filter(Boolean).join(" "));
}

const enc = (id: string) => encodeURIComponent(id);
const unreviewed = (r: DocRecord): { review?: "pending" | "draft" } => (r.status === "approved" ? {} : { review: r.status });

/** What the search reads of a doc, most important first: a doc over its budget loses the end of this list. */
export function passagesOf(doc: Doc, extras: { owner?: string; tags: string[] }): Passage[] {
  const shown = doc.records.filter((r) => r.visibility !== "hidden" && !isPlaceholder(r));
  const out: Passage[] = [{ kind: 0, at: "", text: clip(oneLine(doc.title), 300) }];
  for (const r of shown) if (r.type === "decision") out.push({ kind: 1, at: `r=${enc(r.id)}`, text: `${recordText(r)}${r.decision?.by ? ` ${r.decision.state === "proposed" ? "Proposed" : "Decided"} by ${r.decision.by}` : ""}`, ...unreviewed(r) });
  for (const s of doc.sections) out.push({ kind: 3, at: `s=${enc(s.id)}`, text: clip(oneLine(s.title), 200) });
  if (extras.tags.length) out.push({ kind: 3, at: "", text: `Tags: ${extras.tags.join(", ")}` });
  if (extras.owner) out.push({ kind: 3, at: "", text: `Owner: ${extras.owner}` });
  for (const r of shown) if (r.type === "claim") out.push({ kind: 2, at: `r=${enc(r.id)}`, text: recordText(r), ...unreviewed(r) });
  for (const r of shown) if (r.type !== "claim" && r.type !== "decision") out.push({ kind: 3, at: `r=${enc(r.id)}`, text: recordText(r), ...unreviewed(r) });
  return out.filter((p) => p.text !== "");
}

const ATTR = (name: string) => new RegExp(`[\\s{]${name}=(?:"([^"]{0,200})"|([^\\s}"]{1,200}))`);
const ID_ATTR = ATTR("id");
const SUPERSEDES_ATTR = ATTR("supersedes");
/** `plan.md#r=d1`, `../a/plan.md#lens=eng&r=d1`, `plan.html#r=d1`: a place in another doc, written in text. */
const CROSS_LINK = /([A-Za-z0-9_./-]{1,200}\.(?:md|markdown|html))#(?:[a-z]{1,10}=[A-Za-z0-9_.:%-]{0,120}&){0,6}r=([A-Za-z0-9_.:%-]{1,120})/g;

/** A line with its inline code (a run of backticks to the next run of the same length) blanked. One pass over the runs: no pattern that can back up. */
function withoutInlineCode(line: string): string {
  if (!line.includes("`")) return line;
  const runs: { at: number; len: number }[] = [];
  for (let i = 0; i < line.length; i++) {
    if (line.charCodeAt(i) !== 96) continue;
    const at = i;
    while (line.charCodeAt(i + 1) === 96) i++;
    runs.push({ at, len: i - at + 1 });
  }
  let out = "";
  let done = 0;
  for (let k = 0; k < runs.length; k++) {
    const open = runs[k] as { at: number; len: number };
    let c = k + 1;
    while (c < runs.length && (runs[c] as { len: number }).len !== open.len) c++;
    if (c >= runs.length) continue;
    const close = runs[c] as { at: number; len: number };
    out += `${line.slice(done, open.at)} `;
    done = close.at + close.len;
    k = c;
  }
  return out + line.slice(done);
}

/** What the library check reads straight from the text: supersedes= as written (the parser drops one it cannot resolve) and links to other docs. */
function sourceFacts(source: string): Pick<DocFacts, "supersedes" | "links"> {
  const supersedes: DocFacts["supersedes"] = [];
  const links: DocFacts["links"] = [];
  const lines = source.split("\n");
  // A code fence is open from its ``` or ~~~ line to the next line of the same mark that is at least as long.
  let fence = "";
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] as string;
    if (raw.length > 4000) continue;
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(raw)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && /^ {0,3}[`~]+\s*$/.test(raw)) fence = "";
      continue;
    }
    if (mark) { fence = mark; continue; }
    // What is written as code is an example, and a web address is somewhere else: neither is a link into this library.
    const line = withoutInlineCode(raw).replace(/(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]{0,30}:\/\/[^\s<>)\]]*/g, " ");
    if (/^ {0,3}:{3,}decision[[{]/.test(line)) {
      const s = SUPERSEDES_ATTR.exec(line);
      const id = ID_ATTR.exec(line);
      if (s && id) supersedes.push({ line: i + 1, id: id[1] ?? (id[2] as string), target: s[1] ?? (s[2] as string) });
    }
    if (line.includes("#") && links.length < 500) {
      for (const m of line.matchAll(CROSS_LINK)) {
        let id = (m[2] as string).replace(/[.:]+$/, "");
        try { id = decodeURIComponent(id); } catch { /* kept as written */ }
        if (id) links.push({ line: i + 1, target: m[1] as string, id });
      }
    }
  }
  return { supersedes, links };
}

/** The facts of one file from its pass. */
export function factsOf(file: FoundFile, source: string, pass: DocPass): DocFacts {
  const { errors } = pass;
  // A figure whose image changed since it was approved counts as not reviewed, as on its page (figure.ts).
  const doc = asReviewed(pass.doc, imageChangedIds(pass.doc, file.abs));
  const ok = errors.length === 0;
  const extras = ok ? frontExtras(source) : { tags: [] };
  const model = decisionModel(doc);
  const decisions: LibDecision[] = model.newest.map((t) => ({
    id: t.r.id, title: decisionTitle(t.r), state: t.state, pending: t.r.status !== "approved", ...(t.r.status === "draft" ? { draft: true } : {}),
    ...(t.r.decision?.date ? { date: t.r.decision.date } : {}), ...(t.r.decision?.by ? { by: t.r.decision.by } : {}),
  }));
  const first = errors[0];
  const where = file.rel;
  const fileDay = today(new Date(file.mtimeMs));
  const shown = doc.records.filter((r) => r.visibility !== "hidden" && !isPlaceholder(r));
  let dated: { day: string; from: UpdatedFrom } | undefined;
  if (extras.updated) dated = { day: extras.updated, from: "updated" };
  else for (const c of [{ day: doc.shared, from: "shared" }, { day: doc.created, from: "created" }, { day: decisions.map((d) => d.date ?? "").sort().pop(), from: "decision" }] as { day?: string; from: UpdatedFrom }[]) if (c.day && (!dated || c.day > dated.day)) dated = { day: c.day, from: c.from };
  return {
    docId: basename(file.abs),
    title: ok ? doc.title : where,
    ...(doc.status ? { status: doc.status } : {}), ...(doc.created ? { created: doc.created } : {}), ...(doc.shared ? { shared: doc.shared } : {}),
    updated: fileDay, updatedFrom: "file", fileDay,
    ...(dated ? { dated } : {}),
    sections: doc.sections.length,
    // What a reader of the page can see: a hidden record is not in the page, so it is in no count and raises no flag.
    records: shown.length,
    pending: shown.filter((r) => r.status !== "approved").length,
    conflicts: shown.filter((r) => r.type === "conflict" && r.between && (r.conflict?.state ?? "open") === "open").length,
    decisions,
    ...(decisions[0] ? { latest: decisions[0] } : {}),
    ...(extras.owner ? { owner: extras.owner } : {}),
    ...(ok && doc.verified ? { verified: doc.verified } : {}),
    tags: extras.tags,
    ...(first ? { error: { line: first.line, message: first.message, count: errors.length } } : {}),
    passages: ok ? passagesOf(doc, extras) : [{ kind: 0, at: "", text: where }, { kind: 3, at: "", text: clip(oneLine(first?.message ?? ""), 400) }],
    ids: doc.records.map((r) => r.id),
    decisionIds: doc.records.filter((r) => r.type === "decision").map((r) => r.id),
    errors: errors.slice(0, 50).map((e) => ({ line: e.line, message: e.message })),
    ...sourceFacts(source),
  };
}

const DAY = 86_400_000;
const IN_FLIGHT: (DocStatus | undefined)[] = ["researching", "decided"];
const SETTLED: (DocStatus | undefined)[] = ["decided", "built", "shipped"];

/** Why a doc is under Needs attention on the day the library is built. */
export function attentionOf(f: DocFacts, now: Date, staleDays: number): Attention[] {
  if (f.error) return [];
  const out: Attention[] = [];
  if (SETTLED.includes(f.status) && f.pending > 0) out.push({ kind: "pending", text: `${plural(f.pending, "record")} to review in a ${f.status} doc` });
  if (f.conflicts > 0) out.push({ kind: "conflicts", text: plural(f.conflicts, "open conflict") });
  // Only a doc that says it is still being worked on can go stale: a shipped or archived doc is meant to sit still.
  const last = f.updated ?? f.shared ?? f.created;
  if (IN_FLIGHT.includes(f.status) && f.status && last) {
    // Whole days between two calendar dates, both as this machine's clock names them.
    const days = Math.round((Date.parse(`${today(now)}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY);
    if (days >= staleDays) out.push({ kind: "stale", text: `No change for ${n(days)} days, still ${f.status}` });
  }
  // Verified until a day that has passed: whatever its status, the person who stood by it said to read it again by then.
  if (f.verified && f.verified.until < today(now)) out.push({ kind: "review", text: `Review was due ${shortDate(f.verified.until, true)}${f.verified.by ? `, verified by ${f.verified.by}` : ""}` });
  return out;
}

/** Names no page gets bare: "index" is the library itself, the rest are device names on Windows whatever follows the dot. */
const RESERVED_SLUG = /^(?:index|con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
const slugBase = (rel: string): string =>
  rel.slice(0, rel.length - extname(rel).length).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "") || "doc";

/**
 * A flat page name for each doc path: letters, digits and dashes, made from the path alone, so a page keeps its name
 * (and every link to it keeps working) whatever else is added to or removed from the folder. When two paths spell the
 * same name ("a/plan.md" and "a-plan.md"), or the name is reserved, each such page carries six characters of a hash
 * of its own path. A page is renamed only on the day a second path first spells its name.
 */
export function slugsFor(rels: string[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const rel of rels) { const b = slugBase(rel); count.set(b, (count.get(b) ?? 0) + 1); }
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const rel of rels) {
    const base = slugBase(rel);
    let slug = base;
    if ((count.get(base) as number) > 1 || RESERVED_SLUG.test(base)) {
      const hash = createHash("sha256").update(rel).digest("hex");
      for (let len = 6; len <= hash.length; len += 2) { slug = `${base}-${hash.slice(0, len)}`; if (!used.has(slug)) break; }
    }
    used.add(slug);
    out.set(rel, slug);
  }
  return out;
}

export interface FoundDocs { docs: (FoundFile & { slug: string })[]; skipped: Skipped[]; capped: boolean; maxDocs: number; other: number }

/** What a file gave last time it was read, kept by a server between requests. */
export type LibCache = Map<string, { mtimeMs: number; size: number; isDoc: boolean; facts?: DocFacts }>;

/** Which files under root are docs, and the page name each gets. Reads each changed file once to tell. */
export function findDocs(root: string, opts: { maxDocs?: number; cache?: LibCache } = {}): FoundDocs {
  const max = opts.maxDocs ?? LIBRARY_MAX_DOCS;
  const walk = walkMarkdown(root);
  const out: FoundDocs = { docs: [], skipped: [...walk.skipped], capped: false, maxDocs: max, other: 0 };
  if (walk.cut) out.skipped.push({ rel: ".", reason: `the folder holds more than ${n(WALK_MAX_ENTRIES)} files and folders: the scan stopped there` });
  for (const f of walk.files) {
    const hit = opts.cache?.get(f.abs);
    let isDoc: boolean;
    if (hit && hit.mtimeMs === f.mtimeMs && hit.size === f.size) isDoc = hit.isDoc;
    else {
      let source: string;
      try { source = readFileSync(f.abs, "utf8"); } catch { out.skipped.push({ rel: f.rel, reason: "cannot be read" }); continue; }
      isDoc = looksLikeDoc(source);
      opts.cache?.set(f.abs, { mtimeMs: f.mtimeMs, size: f.size, isDoc });
    }
    if (!isDoc) { out.other++; continue; }
    if (out.docs.length >= max) { out.capped = true; break; }
    out.docs.push({ ...f, slug: "" });
  }
  const slugs = slugsFor(out.docs.map((d) => d.rel));
  for (const d of out.docs) d.slug = slugs.get(d.rel) as string;
  return out;
}

export interface CollectOpts {
  now: Date;
  /** --no-approvers: the pages are drawn without the names on approval stamps (the day stays). */
  noApprovers?: boolean | undefined;
  /** --excerpts: cited code goes into every page; called per doc with what went in. Off unless the caller sets it. */
  onExcerpts?: ((rel: string, r: ExcerptReport) => void) | undefined;
  staleDays?: number;
  maxDocs?: number;
  /** Called with each page as it is built: the caller writes or keeps it. The library itself holds no page. */
  onPage?: (entry: LibEntry, html: string) => void;
  cache?: LibCache;
  /** The docs to build, when the caller has already looked (findDocs). */
  found?: FoundDocs;
  /** Milliseconds the whole library may take. Default: thirty single-doc deadlines plus half a second a doc. */
  totalBudgetMs?: number;
  /** The clock the total is measured on (a test hands in its own). */
  clock?: () => number;
  /** The last commit day of each file under the folder, or null when there is no git (a test hands in its own). */
  git?: (root: string) => GitDays | null;
}

export interface GitDays {
  /** Path under the folder, with forward slashes, to the day of its last commit on this machine's clock. */
  days: Map<string, string>;
  /** Files with a change that is not committed, and files git does not track. */
  dirty: Set<string>;
}

const GIT_QUIET = ["-c", "core.fsmonitor=false", "-c", "core.quotepath=false"];
const GIT_SPECS = ["--", "*.md", "*.markdown"];

/**
 * What git knows about the markdown files under a folder: three local commands for the whole folder, never one a
 * file. Null when git is not installed, the folder is not in a repository, or git takes too long: then no day comes
 * from git. Nothing here reaches the network, and nothing is written (no index refresh lock).
 */
export function gitDays(root: string): GitDays | null {
  const run = (args: string[]): string | null => {
    try {
      return execFileSync("git", ["-C", root, ...GIT_QUIET, ...args], { encoding: "utf8", timeout: 15_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" } });
    } catch { return null; }
  };
  const prefix = run(["rev-parse", "--show-prefix"]);
  if (prefix === null) return null;
  const log = run(["log", "--relative", "--name-only", "-z", "--no-renames", "--format=%x01%cI", ...GIT_SPECS]);
  const status = run(["status", "--porcelain", "-z", "--untracked-files=all", ...GIT_SPECS]);
  if (log === null || status === null) return null;
  const days = new Map<string, string>();
  // Newest commit first: the first time a file is named is its last commit.
  for (const chunk of log.split("\u0001")) {
    const [iso, ...names] = chunk.split("\0");
    const at = Date.parse((iso ?? "").trim());
    if (!Number.isFinite(at)) continue;
    const day = today(new Date(at));
    for (const raw of names) { const name = raw.replace(/^\n+/, ""); if (name && !days.has(name)) days.set(name, day); }
  }
  const dirty = new Set<string>();
  const under = prefix.trim();
  for (const row of status.split("\0")) {
    // "XY path": a path is given from the top of the repository.
    const path = row.slice(3);
    if (row.length > 3 && path.startsWith(under)) dirty.add(path.slice(under.length));
  }
  return { days, dirty };
}

/** The day a doc last changed and where that came from (see DocFacts.updated). */
function updatedOf(f: DocFacts, gitDay: string | undefined, dirty: boolean): { updated?: string; updatedFrom?: UpdatedFrom; dirty?: boolean } {
  if (f.dated?.from === "updated") return { updated: f.dated.day, updatedFrom: "updated" };
  let best = f.dated;
  if (gitDay && (!best || gitDay > best.day)) best = { day: gitDay, from: "git" };
  if (dirty && f.fileDay && (!best || f.fileDay > best.day)) return { updated: f.fileDay, updatedFrom: "file", dirty: true };
  if (best) return { updated: best.day, updatedFrom: best.from };
  return { ...(f.fileDay ? { updated: f.fileDay, updatedFrom: "file" as const } : {}) };
}

/** doc: refs on a library page: they may reach any doc under the library root, and a doc the library holds is linked by its page. */
export function libraryDocRefs(root: string, docs: readonly { rel: string; slug: string }[]): DocRefOptions {
  const pages = new Map(docs.map((d) => [d.rel, d.slug]));
  let real = root;
  try { real = realpathSync.native(root); } catch { /* the doc's own folder stays the reach */ }
  return { root: real, href: (rel, id) => { const slug = pages.get(rel); return slug ? `${encodeURIComponent(slug)}.html#r=${encodeURIComponent(id)}` : undefined; } };
}

/** The time one library build may take in all: each doc also has its own deadline, and a folder of slow docs must still end. */
export const libraryBudget = (docs: number): number => commandBudget() * 30 + docs * 500;

/** A doc the build did not reach before its time ran out. Never kept: the next build tries it again. */
function unreached(f: FoundFile, ms: number): DocFacts {
  const message = `not built: the library took longer than ${n(Math.round(ms / 1000))} s and was stopped before this doc (time budget). Build a subfolder, or allow longer with ${ENV_PREFIX}_BUDGET_MS=<milliseconds>`;
  return {
    docId: basename(f.abs), title: f.rel, updated: today(new Date(f.mtimeMs)), updatedFrom: "file", fileDay: today(new Date(f.mtimeMs)), sections: 0, records: 0, pending: 0, conflicts: 0, decisions: [], tags: [],
    error: { line: 1, message, count: 1 }, passages: [{ kind: 0, at: "", text: f.rel }], ids: [], decisionIds: [], errors: [{ line: 1, message }], supersedes: [], links: [],
  };
}

/** One doc through the one pass (parse, check, draw) under the command's deadline, as a library page. */
export function passFile(abs: string, source: string, o: { noApprovers?: boolean | undefined; /** --excerpts: cited code goes into the page; called with what went in. Only the library build sets it, never --serve. */ excerpts?: ((r: ExcerptReport) => void) | undefined; /** The day the library is counted as of (its footer says so): the page's "Review was due" and stale refresh words agree with Needs attention. Render only, the lint is not run against it. */ today?: string; /** doc: refs may reach any doc under the library root, and their chips link to its page there (cite-doc.ts). */ docRefs?: DocRefOptions | undefined } = {}): DocPass {
  return docPass(o.noApprovers ? withoutApprovers(source) : source, abs, { ...(o.docRefs ? { docRefs: o.docRefs } : {}), assets: (d) => { const ex = o.excerpts ? excerptsFor(d, abs) : undefined; if (ex) { scrubExcerpts(ex, scrubLocalPaths); o.excerpts?.(ex.report); } return { figures: loadFigures(d, abs), docId: docIdOf(abs), library: true, ...(o.today ? { today: o.today } : {}), ...(ex ? { excerpts: ex.excerpts } : {}) }; } });
}

/**
 * The library of a folder. Each doc gets its own pass and its own deadline, exactly as `build` gives one doc; a doc
 * that does not parse is an entry with its error and never stops the rest.
 */
export function collectLibrary(root: string, opts: CollectOpts): Library {
  const staleDays = opts.staleDays ?? STALE_DAYS;
  const found = opts.found ?? findDocs(root, { ...(opts.maxDocs !== undefined ? { maxDocs: opts.maxDocs } : {}), ...(opts.cache ? { cache: opts.cache } : {}) });
  const entries: LibEntry[] = [];
  const skipped = [...found.skipped];
  const clock = opts.clock ?? Date.now;
  const allowed = opts.totalBudgetMs ?? libraryBudget(found.docs.length);
  const started = clock();
  let late = 0;
  let named = false;
  const git = found.docs.length ? (opts.git ?? gitDays)(root) : null;
  for (const f of found.docs) {
    const hit = opts.cache?.get(f.abs);
    let facts = hit && hit.mtimeMs === f.mtimeMs && hit.size === f.size ? hit.facts : undefined;
    let html: string | null = null;
    if (!facts && clock() - started > allowed) { facts = unreached(f, allowed); late++; }
    else if (!facts) {
      let source: string;
      try { source = readFileSync(f.abs, "utf8"); } catch { skipped.push({ rel: f.rel, reason: "cannot be read" }); continue; }
      const pass = passFile(f.abs, source, { noApprovers: opts.noApprovers, today: today(opts.now), docRefs: libraryDocRefs(root, found.docs), ...(opts.onExcerpts ? { excerpts: (r: ExcerptReport) => opts.onExcerpts?.(f.rel, r) } : {}) });
      if (!opts.noApprovers && pass.html !== null && hasApprovers(pass.doc)) named = true;
      facts = factsOf(f, source, pass);
      html = pass.html;
      opts.cache?.set(f.abs, { mtimeMs: f.mtimeMs, size: f.size, isDoc: true, facts });
    }
    const stamped = { ...facts, ...updatedOf(facts, git?.days.get(f.rel), git?.dirty.has(f.rel) ?? false) };
    const entry: LibEntry = { ...stamped, rel: f.rel, slug: f.slug, attention: attentionOf(stamped, opts.now, staleDays) };
    entries.push(entry);
    if (html !== null) opts.onPage?.(entry, html);
  }
  return { entries, skipped, capped: found.capped, maxDocs: found.maxDocs, unreached: late, other: found.other, built: today(opts.now), staleDays, ...(named ? { approvers: true } : {}) };
}

/**
 * Every way this library is less than the folder: one plain line each, none when it is whole. A build or a check
 * that must cover everything (--strict) fails on any of them.
 */
export function libraryGaps(lib: Library): string[] {
  const out: string[] = [];
  if (lib.capped) out.push(`stopped at ${plural(lib.entries.length, "doc")}: the folder holds more than the cap of ${n(lib.maxDocs)}`);
  const deep = lib.skipped.filter((s) => s.reason === TOO_DEEP).length;
  if (deep) out.push(`${plural(deep, "folder")} skipped (too deep): the docs under ${deep === 1 ? "it" : "them"} are not in this library`);
  if (lib.skipped.some((s) => s.rel === "." && s.reason.includes("the scan stopped"))) out.push(`the scan stopped after ${n(WALK_MAX_ENTRIES)} files and folders`);
  if (lib.unreached) out.push(`${plural(lib.unreached, "doc")} not built: the build ran out of time`);
  return out;
}

/**
 * Why these files must not be written into `out`, or null. A library build creates files or replaces pages it wrote
 * before; it never writes through a link and never over anyone else's file.
 */
export function outputRefusal(out: string, names: string[]): string | null {
  let st: import("node:fs").Stats | null = null;
  try { st = statSync(out); } catch { /* not there yet */ }
  if (st && !st.isDirectory()) return `Not writing: ${out} is not a folder`;
  if (!st) return null;
  const foreign: string[] = [];
  for (const name of names) {
    const p = join(out, name);
    let l: import("node:fs").Stats;
    try { l = lstatSync(p); } catch { continue; }
    if (l.isSymbolicLink()) return `Not writing: ${p} is a link. ${CMD} writes pages into real files only: remove the link or give another folder`;
    if (!l.isFile()) return `Not writing: ${p} is not a regular file`;
    if (l.size > 0 && !isBuiltPage(p)) foreign.push(name);
  }
  if (foreign.length === 0) return null;
  const list = `${foreign.slice(0, 5).join(", ")}${foreign.length > 5 ? ` and ${foreign.length - 5} more` : ""}`;
  return `Not writing: ${list} in ${out} ${foreign.length === 1 ? "is not a page" : "are not pages"} ${CMD} wrote. It only replaces its own pages: delete ${foreign.length === 1 ? "the file" : "them"} first, or give another folder with -o`;
}

const writeProblem = (path: string, e: unknown): string => {
  const code = (e as NodeJS.ErrnoException).code;
  const why = code === "EACCES" || code === "EPERM" ? "permission denied" : code === "EROFS" ? "read-only file system" : code === "ENOSPC" ? "the disk is full" : code === "ENOTDIR" || code === "EEXIST" ? "part of the path is a file, not a folder" : (e as Error).message;
  return `Cannot write ${path}: ${why}`;
};

export type WriteResult = { ok: true; lib: Library; written: string[]; /** Pages of docs that are gone, taken out of the folder. */ removed: string[] } | { ok: false; error: string };

/** A page a library build wrote: a built page that carries the link back to the library. Only such a file is ever removed. */
function isLibraryPage(path: string): boolean {
  let l: import("node:fs").Stats;
  try { l = lstatSync(path); } catch { return false; }
  if (!l.isFile() || l.nlink > 1 || !isBuiltPage(path)) return false;
  try { return readFileSync(path, "utf8").includes(LIBRARY_LINK); } catch { return false; }
}

/** Takes out of `out` the pages of docs that are no longer in the library. Files the library did not write are left. */
function removeStalePages(out: string, keep: Set<string>): string[] {
  const removed: string[] = [];
  let names: string[];
  try { names = readdirSync(out); } catch { return removed; }
  for (const name of names.sort()) {
    if (!/^[a-z0-9][a-z0-9-]{0,99}\.html$/.test(name) || keep.has(name)) continue;
    const p = join(out, name);
    if (!isLibraryPage(p)) continue;
    try { unlinkSync(p); removed.push(p); } catch { /* left where it is: the next build tries again */ }
  }
  return removed;
}

/** Build the library of `root` into `out`: one page per doc and index.html. All of the checks run before the first write. */
export function writeLibrary(root: string, out: string, opts: Omit<CollectOpts, "onPage" | "found" | "cache"> & { progress?: (done: number, of: number) => void }): WriteResult {
  const found = findDocs(root, opts.maxDocs !== undefined ? { maxDocs: opts.maxDocs } : {});
  const refused = outputRefusal(out, ["index.html", ...found.docs.map((d) => `${d.slug}.html`)]);
  if (refused) return { ok: false, error: refused };
  try { mkdirSync(out, { recursive: true }); } catch (e) { return { ok: false, error: writeProblem(out, e) }; }
  const written: string[] = [];
  let failed: string | null = null;
  let done = 0;
  const lib = collectLibrary(root, {
    ...opts, found,
    onPage: (entry, html) => {
      opts.progress?.(++done, found.docs.length);
      if (failed) return;
      const target = join(out, `${entry.slug}.html`);
      try { writeFileSync(target, html); written.push(target); } catch (e) { failed = writeProblem(target, e); }
    },
  });
  if (failed) return { ok: false, error: failed };
  const index = join(out, "index.html");
  try { writeFileSync(index, renderLibrary(lib)); written.push(index); } catch (e) { return { ok: false, error: writeProblem(index, e) }; }
  // A build that stopped at the cap does not know every doc: it removes nothing.
  const removed = found.capped ? [] : removeStalePages(out, new Set(["index.html", ...found.docs.map((d) => `${d.slug}.html`)]));
  return { ok: true, lib, written, removed };
}

/**
 * What is wrong across the docs of a library, beyond what each doc's own check says. Errors: a doc that does not
 * parse (each of its errors), with a plain explanation when the cause is a decision superseding one in another doc.
 * Warnings: two docs with one file name or one title, and a link to a record of another doc that is not there.
 */
export function libraryCheck(lib: Library): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const good = lib.entries.filter((e) => !e.error);
  for (const e of lib.entries) for (const x of e.errors) errors.push(`${e.rel}:${x.line}: ${x.message}`);
  for (const e of lib.entries) {
    for (const s of e.supersedes) {
      if (e.ids.includes(s.target)) continue;
      const homes = lib.entries.filter((o) => o !== e && o.decisionIds.includes(s.target));
      if (homes.length === 0) continue;
      const home = homes[0] as LibEntry;
      errors.push(`${e.rel}:${s.line}: ${s.id} supersedes "${s.target}", which is a decision in another doc (${homes.map((h) => h.rel).join(", ")}). A decision can only replace one in its own doc. Log the new decision where the old one lives (${CMD} log ${home.rel} --supersedes ${s.target} --text "..." --by NAME), or take supersedes= off and name the other doc in the text`);
    }
  }
  const groups = (key: (e: LibEntry) => string) => {
    const m = new Map<string, LibEntry[]>();
    for (const e of good) { const k = key(e); if (k) m.set(k, [...(m.get(k) ?? []), e]); }
    return [...m.values()].filter((g) => g.length > 1);
  };
  for (const g of groups((e) => e.docId.toLowerCase())) warnings.push(`${g.map((e) => e.rel).join(", ")}: ${g.length} docs share the file name ${g[0]!.docId}. A doc's id is its file name (comments exported from a built page are matched to a doc by it): give each doc its own name`);
  for (const g of groups((e) => oneLine(e.title).toLowerCase())) warnings.push(`${g.map((e) => e.rel).join(", ")}: ${g.length} docs share the title "${clip(oneLine(g[0]!.title), 80)}". Readers cannot tell them apart in the library: change one (${CMD} set-doc <file.md> title="...")`);
  const byRel = new Map(lib.entries.map((e) => [e.rel, e]));
  const bySlug = new Map(lib.entries.map((e) => [`${e.slug}.html`, e]));
  for (const e of good) {
    for (const l of e.links) {
      const target = /\.html$/i.test(l.target) ? bySlug.get(posix.basename(l.target)) : byRel.get(posix.normalize(posix.join(posix.dirname(e.rel), l.target)));
      if (!target) warnings.push(`${e.rel}:${l.line}: the link ${l.target}#r=${l.id} names a doc that is not in this library`);
      else if (!target.error && !target.ids.includes(l.id)) warnings.push(`${e.rel}:${l.line}: the link ${l.target}#r=${l.id} goes nowhere: ${target.rel} has no record "${l.id}"`);
    }
  }
  return { errors, warnings };
}

// ---- share: a folder holding one doc, for a static host or a shared drive -------------------------------------------

/**
 * Where a path on one person's machine starts: /Users/, /home/, /Volumes/, /mnt/<drive>/, /private/, /var/folders/,
 * /root/, $HOME/, ~/ and ~name/, a drive (C:\ or C:/), a network share (\\host\share) and the file:// forms of them.
 * Never inside a web address: a route such as https://example.com/home is left alone.
 */
const PATH_ROOT = String.raw`(?:file:\/\/)?(?:\/(?:Users|home|Volumes)\/|\/mnt\/[A-Za-z]\/|\/private\/|\/var\/folders\/|\/root\/|\$HOME\/|\$\{HOME\}\/|~(?:[A-Za-z][A-Za-z0-9._-]{0,31})?\/|[A-Za-z]:[\\/](?!\/)|\\\\[A-Za-z0-9._-]{1,63}\\)`;
const PATH_STOP = String.raw`\s"'\x60<>()[\]{}|,;`;
const LOCAL_PATH = new RegExp(String.raw`(?<![\w/.:~\\$-])${PATH_ROOT}[^${PATH_STOP}]{1,400}`, "g");
/** In a path written bare, what ends the run that may still be the same path: a closing mark, or the next address or path. */
const PATH_REST_END = new RegExp(String.raw`["'\x60<>()[\]{}|;]|\s(?=[A-Za-z][A-Za-z0-9+.-]*:\/\/|${PATH_ROOT})`);
/** The part of a path that names the machine or the person: nothing of it is kept. */
const PATH_HEAD = /^(?:file:\/\/)?(?:\/(?:Users|home|Volumes)\/[^\\/]*|\/mnt\/[A-Za-z]|\/private|\/var\/folders|\/root|\$HOME|\$\{HOME\}|~[A-Za-z0-9._-]*|[A-Za-z]:|\\\\[^\\]+\\[^\\]*)[\\/]?/;
const PATH_HOME_INSIDE = /^(?:Users|home|Documents and Settings)[\\/][^\\/]*[\\/]?/i;
const PATH_CLOSER: Record<string, string> = { '"': '"', "'": "'", "`": "`", "(": ")", "<": ">", "[": "]" };
const PATH_MAX = 400;
export const LOCAL_PATH_TOKEN = "[local-path]";

/**
 * The text with every local path replaced by a token and the file's own name; for each one its 1-based line, what
 * was found and what it became. A path may hold spaces: one written inside quotes, brackets or backticks runs to the
 * closing mark on its line; one written bare runs on through spaces for as long as a later word on the line still
 * holds a path separator, and a bare home folder takes a second capitalised word (/Users/Ada Lovelace).
 */
export function scrubLocalPaths(text: string): { text: string; lines: number[]; found: string[]; replaced: string[] } {
  const lines: number[] = [];
  const found: string[] = [];
  const replaced: string[] = [];
  const re = new RegExp(LOCAL_PATH.source, "g");
  let out = "";
  let line = 1;
  let done = 0;
  for (let hit = re.exec(text); hit; hit = re.exec(text)) {
    const at = hit.index;
    let end = at + hit[0].length;
    const nl = text.indexOf("\n", at);
    const stop = Math.min(nl < 0 ? text.length : nl, at + PATH_MAX);
    const closer = at > 0 ? PATH_CLOSER[text[at - 1] as string] : undefined;
    const close = closer ? text.indexOf(closer, end) : -1;
    let m: string;
    if (close >= 0 && close <= stop) {
      end = close;
      m = text.slice(at, end);
    } else {
      let rest = text.slice(end, stop);
      const cut = rest.search(PATH_REST_END);
      if (cut >= 0) rest = rest.slice(0, cut);
      const sep = Math.max(rest.lastIndexOf("/"), rest.lastIndexOf("\\"));
      if (sep >= 0) end += sep + (/^\S*/.exec(rest.slice(sep)) as RegExpExecArray)[0].length;
      else if (!hit[0].replace(PATH_HEAD, "")) end += /^ [A-Z][\w'-]*/.exec(rest)?.[0].length ?? 0;
      m = text.slice(at, end).replace(/[.:!?,]+$/, "");
      end = at + m.length;
    }
    for (let i = done; i < at; i++) if (text.charCodeAt(i) === 10) line++;
    const base = m.replace(PATH_HEAD, "").replace(PATH_HOME_INSIDE, "").split(/[\\/]/).filter(Boolean).pop() ?? "";
    const put = `${LOCAL_PATH_TOKEN}${base ? `/${base}` : ""}`;
    out += text.slice(done, at) + put;
    lines.push(line);
    found.push(m);
    replaced.push(put);
    done = end;
    re.lastIndex = end;
  }
  return { text: out + text.slice(done), lines, found, replaced };
}

/** Exactly what was replaced, for the author to check: "<path>" became "<token>". */
const pathSwap = (found: string, became: string): string => `"${clip(oneLine(found), 160)}" became "${clip(became, 160)}"`;

export const SHARE_FILES = ["index.html", "reviews-export.json", "README.txt"] as const;
const README_MARK = `This folder was written by ${CMD} share.`;

function readmeText(title: string, docId: string, summary: string, day: string, approvers = "", code = ""): string {
  return `${README_MARK}

Doc: ${oneLine(title)}
Source file: ${docId}
Shared: ${day}

What is here
  index.html           The doc, as one self-contained page. It loads nothing from the network.
  reviews-export.json  What readers have said so far, as a read-only copy: ${summary}.
  README.txt           This file.
${approvers ? `\nWho approved\n  ${approvers}\n` : ""}${code ? `\nSource code\n  ${code}\n` : ""}
What reviews-export.json holds, exactly
  Comments and asks that are open, approved or resolved, on records that are in index.html.
  Of an answer to an ask: only the parts the author approved.
  Left out ("dropped"): anything on a hidden record or on a record the doc no longer has, and anything discarded.
  Never included: email addresses (a name stays, without its address), pending or flagged answers,
  and the reason an answer failed.

To read it
  Open index.html in a browser. That is all: there is no server and nothing to install.

To put it where a team can read it
  Copy this folder as it is to any static host or shared folder: a shared drive, an internal web server,
  a static site made from a git repository. It needs no build step and no database.
  Who can read it is decided by where you put it. ${NAME} has no sign-in of its own.

What ${NAME} does not do
  Nothing is uploaded by ${NAME}. This folder was written to your disk and stays there until you copy it.
  A reader's new comments stay in their browser until they export them; send the export back to the author,
  who takes it in with: ${CMD} reviews import <file.md> <export.json>
`;
}

function scrubDeep(v: unknown, hit: (found: string, became: string) => void): unknown {
  if (typeof v === "string") {
    const s = scrubLocalPaths(v);
    s.found.forEach((f, i) => hit(f, s.replaced[i] as string));
    return s.text;
  }
  if (Array.isArray(v)) return v.map((x) => scrubDeep(x, hit));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubDeep(x, hit)]));
  return v;
}

/** Is the file there one `share` wrote? Only such a file is ever replaced. */
function ownShareFile(path: string, name: (typeof SHARE_FILES)[number]): boolean {
  if (name === "index.html") return isBuiltPage(path);
  let text: string;
  try { if (statSync(path).size > 64 * 1024 * 1024) return false; text = readFileSync(path, "utf8"); } catch { return false; }
  if (name === "README.txt") return text.startsWith(README_MARK);
  try { return (JSON.parse(text) as { format?: unknown }).format === EXPORT_FORMAT; } catch { return false; }
}

/** Why `share` must not write into `out`, or null: it makes a new folder, fills an empty one, or refreshes one it made. */
export function shareRefusal(out: string): string | null {
  let st: import("node:fs").Stats | null = null;
  try { st = statSync(out); } catch { /* not there yet */ }
  if (!st) return null;
  if (!st.isDirectory()) return `Not sharing: ${out} is not a folder`;
  let names: string[];
  try { names = readdirSync(out); } catch (e) { return `Not sharing: ${out} cannot be read (${(e as Error).message})`; }
  if (names.length === 0) return null;
  const made = names.includes("README.txt") && !lstatSync(join(out, "README.txt")).isSymbolicLink() && ownShareFile(join(out, "README.txt"), "README.txt");
  if (!made) return `Not sharing: ${out} is not empty and is not a folder ${CMD} share made. Give -o a new folder, or an empty one`;
  for (const name of SHARE_FILES) {
    const p = join(out, name);
    let l: import("node:fs").Stats;
    try { l = lstatSync(p); } catch { continue; }
    if (l.isSymbolicLink() || !l.isFile()) return `Not sharing: ${p} is not a regular file`;
    if (l.size > 0 && !ownShareFile(p, name)) return `Not sharing: ${p} is not a file ${CMD} share wrote, and it only replaces its own. Delete it first, or give -o another folder`;
  }
  return null;
}

export interface ShareCounts { comments: number; asks: number; dropped: number }
export type ShareResult = { ok: true; written: string[]; warnings: string[]; /** The page shows who approved records. */ approvers: boolean; title: string; reviews: number; counts: ShareCounts; /** "2 comments, 1 ask (answers approved only), 0 dropped". */ summary: string; /** What went into the page when --excerpts was given. */ excerpts?: ExcerptReport } | { ok: false; error: string };

const EMAIL = /<?[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}>?/g;
/** A name as the shared copy carries it: what the person wrote, without any email address. */
const nameOnly = (v: unknown): string => (typeof v === "string" ? oneLine(v.replace(EMAIL, " ")) : "") || "(name withheld)";

/**
 * The reviews a shared copy may carry: what a reader of the shared page could already see, and nothing else.
 * Kept: open, approved and resolved comments and asks on a record that is in the built page. Of an ask's answer only
 * the records the author approved. Left out (and counted as dropped): a review on a hidden record or on one the doc
 * no longer has (its quote is that record's text), and a discarded one. Never exported: an email address (the name
 * stays), why an answer failed, pending or flagged answers, and the ids a browser or an import gave a review.
 */
export function shareableReviews(doc: Doc, reviews: Review[]): { reviews: Record<string, unknown>[]; counts: ShareCounts } {
  const shown = new Set(doc.records.filter((r) => r.visibility !== "hidden").map((r) => r.id));
  const out: Record<string, unknown>[] = [];
  const counts: ShareCounts = { comments: 0, asks: 0, dropped: 0 };
  for (const r of reviews) {
    if (r.kind === "reply") continue;
    if (!shown.has(r.anchor.recordId) || r.status === "discarded") { counts.dropped++; continue; }
    const approved = (r.reply?.records ?? []).filter((x) => x.status === "approved").map((x) => ({ type: x.type, body: x.body, cites: x.cites.filter((id) => shown.has(id)), status: x.status, ...(x.source !== undefined ? { source: x.source } : {}) }));
    out.push({
      id: r.id, doc: r.doc, created: r.created,  reader: nameOnly(r.reader), lens: r.lens, kind: r.kind, text: r.text, status: r.status,
      ...(r.outdated ? { outdated: true } : {}),
      ...(r.replies?.length ? { replies: r.replies.map((x) => ({ ts: x.ts, by: nameOnly(x.by), text: x.text })) } : {}),
      ...(approved.length ? { reply: { outcome: "answered", records: approved } } : {}),
      anchor: { recordId: r.anchor.recordId, quote: r.anchor.quote, prefix: r.anchor.prefix, suffix: r.anchor.suffix, scope: r.anchor.scope, recordHash: r.anchor.recordHash, ...(r.anchor.element !== undefined ? { element: r.anchor.element } : {}) },
    });
    if (r.kind === "comment") counts.comments++; else counts.asks++;
  }
  return { reviews: out, counts };
}

/** The comments a shared page carries read-only (the same set `build` embeds: comments, not asks), with local paths taken out like the export file. */
function embeddedComments(doc: Doc, file: string): unknown[] {
  const comments = loadReviews(file).mine.filter((r) => r.kind === "comment");
  return shareableReviews(doc, comments).reviews.map((r) => scrubDeep(r, () => {}));
}

export const shareSummary = (c: ShareCounts): string => `${plural(c.comments, "comment")}, ${plural(c.asks, "ask")} (answers approved only), ${n(c.dropped)} dropped`;

/**
 * A static copy of one doc in a folder: the page, its reviews as a read-only export, and a readme. Paths on the
 * author's machine are taken out of the copy (never out of the source) and each one is a warning. Nothing is written
 * unless the doc parses and the folder is free or ours.
 */
export function shareDoc(file: string, out: string, opts: { now?: Date; /** --zip: `out` is one .zip file holding the same three files in a folder named after the doc, not a folder. */ zip?: boolean; /** --no-approvers: leave the names on approval stamps out of the copy. */ noApprovers?: boolean; /** --excerpts: cited code goes into the copy (never from the doc's own front matter), --repos name=path as for build. */ excerpts?: { given?: Record<string, string> }; /** --changelog: the git change log goes into the copy. */ changelog?: boolean } = {}): ShareResult {
  let source: string;
  try { source = readFileSync(file, "utf8"); } catch (e) { return { ok: false, error: `Cannot read ${file}: ${(e as Error).message}` }; }
  const scrubbed = scrubLocalPaths(source);
  const docId = docIdOf(file);
  let excerptRun: ReturnType<typeof excerptsFor> | undefined;
  const draw = (text: string) => { excerptRun = undefined; return docPass(opts.noApprovers ? withoutApprovers(text) : text, file, { assets: (d) => ({ figures: loadFigures(d, file), docId, saved: embeddedComments(d, file), ...(opts.changelog ? { changes: readChangelog(file) } : {}), ...(opts.excerpts ? { excerpts: (() => { excerptRun = excerptsFor(d, file, opts.excerpts?.given); scrubExcerpts(excerptRun, scrubLocalPaths); return excerptRun.excerpts; })() } : {}) }) }); };
  let pass = draw(scrubbed.text);
  if (pass.errors.length > 0 && scrubbed.lines.length > 0) {
    // Either the doc is broken anyway (say so with its own errors), or taking a path out broke it (then nothing is shared).
    const plain = draw(source);
    if (plain.errors.length === 0) return { ok: false, error: `Not sharing: ${file} holds paths on this machine (line ${scrubbed.lines.join(", ")}) that could not be taken out without breaking the doc. Replace them with a path inside the repo, a link, or words, then share again` };
    pass = plain;
  }
  if (pass.errors.length > 0 || pass.html === null) return { ok: false, error: `${pass.errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join("\n")}\n${plural(pass.errors.length, "error")}, nothing shared` };
  const refused = opts.zip ? null : shareRefusal(out);
  if (refused) return { ok: false, error: refused };
  const warnings = scrubbed.lines.map((line, i) => `${file}:${line}: warning: local path replaced in the shared copy: ${pathSwap(scrubbed.found[i] as string, scrubbed.replaced[i] as string)}`);
  for (const w of pass.warnings) if (w.rule === "local-path-in-src") warnings.push(`${file}:${w.line}: warning: ${w.message}`);
  if (pass.doc.excerpts === true && !opts.excerpts) warnings.push(`${file}: hint: this doc says excerpts: true, so it expects its cited code in the page; no code was put in this copy. Pass --excerpts to share it with the code`);
  const picked = shareableReviews(pass.doc, loadReviews(file).mine);
  const reviews = picked.reviews.map((r) => scrubDeep(r, (f, b) => warnings.push(`review ${String(r.id)}: warning: local path replaced in the shared copy of this comment: ${pathSwap(f, b)}`)));
  const summary = shareSummary(picked.counts);
  const now = opts.now ?? new Date();
  const files: Record<(typeof SHARE_FILES)[number], string> = {
    "index.html": pass.html,
    "reviews-export.json": `${JSON.stringify({ format: EXPORT_FORMAT, version: 1, doc: docId, title: pass.doc.title, exported: now.toISOString(), shared: true, reviews }, null, 2)}\n`,
    "README.txt": readmeText(pass.doc.title, docId, summary, today(now), opts.noApprovers ? NO_APPROVERS_NOTE : hasApprovers(pass.doc) ? `${approversNote("the shared page")} Share again with --no-approvers to leave the names out.` : "", excerptRun?.report.embedded.length ? "This page contains source code from the author's repos (cited excerpts). Share it only with people who may read that code." : ""),
  };
  const done = (written: string[]): ShareResult => ({ ok: true, written, warnings: [...new Set(warnings)], approvers: !opts.noApprovers && hasApprovers(pass.doc), title: pass.doc.title, reviews: reviews.length, counts: picked.counts, summary, ...(excerptRun ? { excerpts: excerptRun.report } : {}) });
  if (opts.zip) {
    // One file, written whole or not at all (out-file.ts): only a new name, or a zip this command wrote before.
    const plan = planOut(out, { flag: "-o", ext: [".zip"], mkdir: true, own: ownShareZip, notOwn: `Not sharing: ${out} is not a zip ${CMD} share wrote, and it only replaces its own. Delete it first, or give -o another name` });
    if (!plan.ok) return { ok: false, error: plan.error.startsWith("Not sharing") ? plan.error : `Not sharing: ${plan.error}` };
    const top = shareZipFolder(file);
    let bytes: Buffer;
    try { bytes = zipBytes(SHARE_FILES.map((name) => ({ name: `${top}/${name}`, data: Buffer.from(files[name], "utf8") })), { now, comment: SHARE_ZIP_MARK }); } catch (e) { return { ok: false, error: `Not sharing: the zip could not be made (${(e as Error).message})` }; }
    const why = writeOut(plan, bytes);
    return why ? { ok: false, error: `Not sharing: ${out}: ${why}` } : done([out]);
  }
  try { mkdirSync(out, { recursive: true }); } catch (e) { return { ok: false, error: writeProblem(out, e) }; }
  const written: string[] = [];
  for (const name of SHARE_FILES) {
    const target = join(out, name);
    try { writeFileSync(target, files[name]); written.push(target); } catch (e) { return { ok: false, error: writeProblem(target, e) }; }
  }
  return done(written);
}

/** The archive comment at the end of a zip `share --zip` wrote: how a later run knows the file is its own. */
export const SHARE_ZIP_MARK = `Written by ${CMD} share.`;
/** The folder inside the zip: the doc's file name without its ending, in characters every unzip takes. */
export function shareZipFolder(file: string): string {
  let out = "";
  for (const ch of basename(file, extname(file))) out += /[A-Za-z0-9._-]/.test(ch) ? ch : "-";
  out = out.slice(0, 80);
  while (out.startsWith(".") || out.startsWith("-")) out = out.slice(1);
  return out && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(out) ? out : "doc";
}
function ownShareZip(path: string, size: number): boolean {
  const want = 22 + Buffer.byteLength(SHARE_ZIP_MARK);
  if (size < want) return false;
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
    const buf = Buffer.alloc(want);
    return readSync(fd, buf, 0, want, size - want) === want && zipHasComment(buf, SHARE_ZIP_MARK);
  } catch { return false; } finally { if (fd !== undefined) closeSync(fd); }
}

/** Does this path exist as a folder? */
export const isFolder = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
