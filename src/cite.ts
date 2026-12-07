// Code citations checked against the code: `docto cite-check` and the MCP cite_check tool. Local files only, no network,
// no AI. A citation names a repo (from the doc's frontmatter `repos`, or --repos), a path inside it and a line range; the
// check proves the file is there, the range is in it, and hashes the cited lines. The first check records the hash and the
// day on the evidence record (cite_hash, cite_on); a later check says which excerpts no longer hash the same (drift).
import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve, sep } from "node:path";
import { citationText, parseCitation, type Citation } from "./cite-shape.js";
import { evidenceSource } from "./reader.js";
import type { Doc } from "./records.js";

/** Largest file read for a citation, and how many citations one run checks. */
export const CITE_FILE_MAX = 2 * 1024 * 1024;
export const CITES_MAX = 500;
/** The attributes the check writes on an evidence record. Only this module sets them: set and the MCP tools refuse them. */
export const CITE_HASH = "cite_hash";
export const CITE_ON = "cite_on";

export type CiteStatus = "ok" | "recorded" | "unrecorded" | "drifted" | "missing" | "out-of-range" | "refused" | "unmapped" | "unresolved" | "bad";

export interface CiteResult {
  id: string;
  line: number;
  src: string;
  status: CiteStatus;
  /** The parsed citation, when the src had the shape. */
  cite?: Citation;
  /** Hash of the cited lines as the file is now. */
  hash?: string;
  /** What an earlier check recorded. */
  was?: { hash: string; on: string };
  detail: string;
}

/** Problems that fail the run without --strict. Drift and a repo nobody mapped fail only with --strict. */
export const HARD: readonly CiteStatus[] = ["missing", "out-of-range", "refused", "bad"];
export const SOFT: readonly CiteStatus[] = ["drifted", "unmapped", "unresolved"];

export type RepoResolve = { ok: true; root: string } | { ok: false; status: "unmapped" | "unresolved" | "refused"; why: string };

export interface ResolverOptions {
  /** The doc's frontmatter repos map. */
  map: Record<string, string> | undefined;
  /** Folder the doc is in: a relative path in the map starts here. */
  baseDir: string;
  /** Names the person gave on the command line: they win over the map and may point anywhere. */
  given?: Record<string, string>;
  /** When set, a repo's real path must be one of these folders or inside one (the MCP server's wall). */
  confine?: string[];
}

const has = (o: object | undefined, k: string): boolean => o !== undefined && Object.hasOwn(o, k);
const inside = (child: string, parent: string): boolean => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

/** Turn a repo name (or none) into the real folder its files are read from. */
export function repoResolver(o: ResolverOptions): (name: string | undefined) => RepoResolve {
  const cache = new Map<string, RepoResolve>();
  const confine = o.confine?.flatMap((c) => { try { return [realpathSync(c)]; } catch { return []; } });
  const names = new Set([...Object.keys(o.map ?? {}), ...Object.keys(o.given ?? {})]);
  return (name) => {
    let key = name;
    if (key === undefined) {
      if (names.size !== 1) return { ok: false, status: "unresolved", why: names.size === 0 ? "the citation names no repo and the doc maps none: write repo:path#L10 and add repos: to the frontmatter" : "the citation names no repo and the doc maps more than one: write repo:path#L10" };
      key = [...names][0] as string;
    }
    const hit = cache.get(key);
    if (hit) return hit;
    const raw = has(o.given, key) ? (o.given as Record<string, string>)[key] : has(o.map, key) ? (o.map as Record<string, string>)[key] : undefined;
    let out: RepoResolve;
    if (raw === undefined) out = { ok: false, status: "unmapped", why: `repo "${key}" is not mapped: add it to repos: in the frontmatter${o.confine ? "" : " or pass --repos " + key + "=<path>"}` };
    else {
      try {
        const root = realpathSync(isAbsolute(raw) ? raw : resolve(o.baseDir, raw));
        if (!statSync(root).isDirectory()) out = { ok: false, status: "refused", why: `repo "${key}" maps to something that is not a folder` };
        else if (confine && !confine.some((c) => inside(root, c))) out = { ok: false, status: "refused", why: `repo "${key}" maps outside the folder this server serves and the allowed repo roots (start the server with --repo-root <folder> to allow one)` };
        else out = { ok: true, root };
      } catch {
        out = { ok: false, status: "unmapped", why: `repo "${key}" maps to a folder that does not exist` };
      }
    }
    cache.set(key, out);
    return out;
  };
}

const sha256 = (t: string): string => createHash("sha256").update(t).digest("hex").slice(0, 16);
const shaCite = (c: Citation): string => createHash("sha1").update(citationText(c)).digest("hex").slice(0, 8);

/** The cited lines of one file under a repo root, hashed. Never follows a link out of the root. */
export function readCited(root: string, c: Citation): { ok: true; hash: string; lines: number } | { ok: false; status: CiteStatus; why: string } {
  const abs = join(root, ...c.path.split("/"));
  let real: string;
  try { real = realpathSync(abs); } catch { return { ok: false, status: "missing", why: `${c.path} is not in the repo` }; }
  if (!inside(real, root) || real === root) return { ok: false, status: "refused", why: `${c.path} leads outside the repo (a link): not read` };
  let fd: number | undefined;
  let text: string;
  try {
    fd = openSync(real, "r");
    const st = fstatSync(fd);
    if (!st.isFile()) return { ok: false, status: "refused", why: `${c.path} is not a regular file` };
    if (st.size > CITE_FILE_MAX) return { ok: false, status: "refused", why: `${c.path} is over ${CITE_FILE_MAX / 1024 / 1024} MB: not read` };
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) { const n = readSync(fd, buf, got, st.size - got, got); if (n <= 0) break; got += n; }
    if (buf.subarray(0, Math.min(got, 8000)).includes(0)) return { ok: false, status: "refused", why: `${c.path} is not a text file` };
    text = buf.subarray(0, got).toString("utf8");
  } catch (e) {
    return { ok: false, status: "refused", why: `${c.path} could not be read: ${(e as Error).message.slice(0, 80)}` };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (c.end > lines.length) return { ok: false, status: "out-of-range", why: `${c.path} has ${lines.length} line${lines.length === 1 ? "" : "s"}, the citation goes to ${c.end}` };
  // Trailing spaces and CRLF are not a change in what the code says.
  const excerpt = lines.slice(c.start - 1, c.end).map((l) => l.trimEnd()).join("\n");
  return { ok: true, hash: sha256(excerpt), lines: lines.length };
}

/** What an earlier check recorded on the record, if it is well formed and for this very citation. */
export function recorded(extra: Record<string, string> | undefined, c: Citation): { hash: string; on: string } | null {
  const v = extra?.[CITE_HASH];
  const on = extra?.[CITE_ON];
  if (typeof v !== "string" || typeof on !== "string" || v.length !== 25 || v[16] !== "-" || !/^[0-9a-f]{16}$/.test(v.slice(0, 16)) || !/^[0-9a-f]{8}$/.test(v.slice(17))) return null;
  if (v.slice(17) !== shaCite(c)) return null;
  return { hash: v.slice(0, 16), on };
}

/** The value to write as cite_hash: the excerpt hash, then which citation it was taken for (so a changed src starts again). */
export const baselineValue = (hash: string, c: Citation): string => `${hash}-${shaCite(c)}`;

/** Check every cited evidence record of a doc. Reads files, never writes. */
export function checkCites(doc: Doc, resolveRepo: (name: string | undefined) => RepoResolve): { results: CiteResult[]; skipped: number } {
  const results: CiteResult[] = [];
  let skipped = 0;
  for (const r of doc.records) {
    if (r.type !== "evidence") continue;
    const src = evidenceSource(r);
    const p = parseCitation(src);
    if (p.kind === "plain") continue;
    if (results.length >= CITES_MAX) { skipped++; continue; }
    const shown = src.length > 120 ? `${src.slice(0, 119)}…` : src;
    const base = { id: r.id, line: r.line, src: shown };
    if (p.kind === "bad") { results.push({ ...base, status: "bad", detail: p.why }); continue; }
    const b2 = { ...base, cite: p.cite };
    const where = resolveRepo(p.cite.repo);
    if (!where.ok) { results.push({ ...b2, status: where.status, detail: where.why }); continue; }
    const read = readCited(where.root, p.cite);
    if (!read.ok) { results.push({ ...b2, status: read.status, detail: read.why }); continue; }
    const was = recorded(r.extra, p.cite);
    if (!was) results.push({ ...b2, status: "unrecorded", hash: read.hash, detail: "no earlier check recorded this excerpt" });
    else if (was.hash === read.hash) results.push({ ...b2, status: "ok", hash: read.hash, was, detail: `same as when recorded on ${was.on}` });
    else results.push({ ...b2, status: "drifted", hash: read.hash, was, detail: `the cited lines changed since ${was.on} (was ${was.hash}, now ${read.hash}): read the code again and re-check the claim` });
  }
  return { results, skipped };
}
