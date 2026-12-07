// Code citations checked against the code: `docto cite-check` and the MCP cite_check tool. Local files only, no network,
// no AI. A citation names a repo (from the doc's frontmatter `repos`, or --repos), a path inside it and a line range; the
// check proves the file is there, the range is in it, and hashes the cited lines. The first check records the hash and the
// day on the evidence record (cite_hash, cite_on), and every check records the outcome (cite_state=ok|drifted) for the viewer; a later check says which excerpts no longer hash the same (drift).
import { createHash, createHmac, randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { citationText, deniedSegment, inSystemSecrets, parseCitation, type Citation } from "./cite-shape.js";
import { evidenceSource } from "./reader.js";
import type { Doc } from "./records.js";

/** Largest file read for a citation, and how many citations one run checks. */
export const CITE_FILE_MAX = 2 * 1024 * 1024;
export const CITES_MAX = 500;
/** The attributes the check writes on an evidence record. Only this module sets them: set and the MCP tools refuse them. */
export const CITE_HASH = "cite_hash";
export const CITE_ON = "cite_on";
export { CITE_STATE } from "./cite-shape.js";

export type CiteStatus = "ok" | "recorded" | "unrecorded" | "drifted" | "missing" | "out-of-range" | "refused" | "unmapped" | "unresolved" | "bad" | "old-format";

export interface CiteResult {
  id: string;
  line: number;
  src: string;
  status: CiteStatus;
  /** The parsed citation, when the src had the shape. */
  cite?: Citation;
  /** Checksum of the cited lines as the file is now (keyed with the record's salt, or a new one for a first check). */
  hash?: string;
  /** The salt a first check would store with the hash. */
  salt?: string;
  /** What an earlier check recorded. */
  was?: { hash: string; on: string };
  detail: string;
}

/** Problems that fail the run without --strict. Drift and a repo nobody mapped fail only with --strict. */
export const HARD: readonly CiteStatus[] = ["missing", "out-of-range", "refused", "bad"];
export const SOFT: readonly CiteStatus[] = ["drifted", "unmapped", "unresolved", "old-format"];

export type RepoResolve = { ok: true; root: string } | { ok: false; status: "unmapped" | "unresolved" | "refused"; why: string };

export interface ResolverOptions {
  /** The doc's frontmatter repos map. */
  map: Record<string, string> | undefined;
  /** Folder the doc is in: a relative path in the map starts here. */
  baseDir: string;
  /** Names the person gave on the command line: they win over the map and may point anywhere. */
  given?: Record<string, string>;
  /** When set, a repo the MAP names must have a real path inside one of these folders (the MCP server's wall; the command's doc folder). */
  confine?: string[];
  /** What to tell a person whose map entry is outside `confine`. Without it every refusal reads the same and says nothing about the machine. */
  help?: (name: string) => string;
}

function homeReal(): string | undefined { try { return realpathSync(homedir()); } catch { return undefined; } }
const QUIET = "repo is not available here";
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
    const fromGiven = has(o.given, key);
    const raw = fromGiven ? (o.given as Record<string, string>)[key] : has(o.map, key) ? (o.map as Record<string, string>)[key] : undefined;
    const quiet = !o.help;
    const refuse = (why: string): RepoResolve => ({ ok: false, status: "refused", why: quiet ? QUIET : why });
    let out: RepoResolve;
    if (raw === undefined) out = { ok: false, status: "unmapped", why: `repo "${key}" is not mapped: add it to repos: in the frontmatter${quiet ? "" : ` or pass --repos ${key}=<path>`}` };
    else {
      try {
        const root = realpathSync(isAbsolute(raw) ? raw : resolve(o.baseDir, raw));
        if (!statSync(root).isDirectory()) out = refuse(`repo "${key}" maps to something that is not a folder`);
        else if (root === parse(root).root || ((h) => h !== undefined && inside(h, root))(homeReal())) out = refuse(`repo "${key}" maps to the home folder, one of its parents or the root of the disk: name the repo's own folder`);
        else if (deniedSegment(basename(root))) out = refuse(`repo "${key}" maps to a folder that holds secrets or internals: not read`);
        else {
          const within = !fromGiven && confine ? confine.find((c) => inside(root, c)) : undefined;
          if (!fromGiven && confine && within === undefined) out = refuse(o.help ? o.help(key) : QUIET);
          else {
            // A secret folder ABOVE the repo counts: below the folder the doc or server is rooted in, or below the home folder for a path given by hand.
            const home = homeReal();
            const base = within ?? (home !== undefined && inside(root, home) ? home : undefined);
            // A path given by hand that is neither below the home folder nor in a folder the doc roots: every folder above it counts.
            const above = base === undefined ? root.split(sep) : relative(base, root).split(sep);
            if (inSystemSecrets(root) || above.some(deniedSegment)) out = refuse(`repo "${key}" is inside a folder that holds secrets or internals: not read`);
            else out = { ok: true, root };
          }
        }
      } catch {
        out = refuse(`repo "${key}" maps to a folder that does not exist`);
      }
    }
    cache.set(key, out);
    return out;
  };
}

const shaCite = (c: Citation): string => createHash("sha1").update(citationText(c)).digest("hex").slice(0, 8);
/** Checksum of the cited lines for drift detection. The salt sits beside it, so it is not a secret: a short line can be guessed from it. What keeps secrets out is the deny list, not this value. */
export const mac = (salt: string, excerpt: string): string => createHmac("sha256", salt).update(excerpt).digest("hex").slice(0, 16);
export const newSalt = (): string => randomBytes(4).toString("hex");

const GENERIC = "not found, not readable, or the lines are out of range";

/** The cited lines of one file under a repo root. Never follows a link out of the root, never opens anything but a regular file. */
export function readCited(root: string, c: Citation, quiet = false): { ok: true; excerpt: string; lines: number } | { ok: false; status: CiteStatus; why: string } {
  const no = (status: CiteStatus, why: string): { ok: false; status: CiteStatus; why: string } => (quiet ? { ok: false, status: "refused", why: GENERIC } : { ok: false, status, why });
  const abs = join(root, ...c.path.split("/"));
  let real: string;
  try { real = realpathSync(abs); } catch { return no("missing", `${c.path} is not in the repo`); }
  if (!inside(real, root) || real === root) return no("refused", `${c.path} leads outside the repo (a link): not read`);
  // Every part of where the file really is, after links: a link to a key file is still a key file.
  if (inSystemSecrets(real) || relative(root, real).split(sep).some(deniedSegment)) return no("refused", `${c.path} is a secret, key or credentials file: not read`);
  let fd: number | undefined;
  let text: string;
  try {
    // Look before opening: opening a pipe or a device can wait forever. Then open without waiting or following, and make sure it is the same file.
    const before = statSync(real);
    if (!before.isFile()) return no("refused", `${c.path} is not a regular file`);
    fd = openSync(real, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile() || st.dev !== before.dev || st.ino !== before.ino) return no("refused", `${c.path} changed while it was read`);
    // A second name for the same file (a hard link) could point a harmless-looking path at a key file: refused.
    if (st.nlink !== 1) return no("refused", `${c.path} has more than one link: not read`);
    if (st.size > CITE_FILE_MAX) return no("refused", `${c.path} is over ${CITE_FILE_MAX / 1024 / 1024} MB: not read`);
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) { const n = readSync(fd, buf, got, st.size - got, got); if (n <= 0) break; got += n; }
    if (buf.subarray(0, Math.min(got, 8000)).includes(0)) return no("refused", `${c.path} is not a text file`);
    text = buf.subarray(0, got).toString("utf8");
  } catch {
    return no("refused", `${c.path} could not be read`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (c.end > lines.length) return no("out-of-range", "out of range");
  // Trailing spaces and CRLF are not a change in what the code says.
  return { ok: true, excerpt: lines.slice(c.start - 1, c.end).map((l) => l.trimEnd()).join("\n"), lines: lines.length };
}

/** What an earlier check recorded on the record, if it is well formed and for this very citation: salt-mac-citation, hex. */
export function recorded(extra: Record<string, string> | undefined, c: Citation): { salt: string; mac: string; on: string } | null {
  const v = extra?.[CITE_HASH];
  const on = extra?.[CITE_ON];
  if (typeof v !== "string" || typeof on !== "string" || v.length !== 34 || v[8] !== "-" || v[25] !== "-") return null;
  const [salt, m, src] = [v.slice(0, 8), v.slice(9, 25), v.slice(26)];
  if (![salt, m, src].every((x) => /^[0-9a-f]+$/.test(x))) return null;
  if (src !== shaCite(c)) return null;
  return { salt, mac: m, on };
}

/** The value to write as cite_hash: salt, checksum of the excerpt, which citation it was taken for (so a changed src starts again). */
export const baselineValue = (salt: string, hash: string, c: Citation): string => `${salt}-${hash}-${shaCite(c)}`;

/** Check every cited evidence record of a doc. Reads files, never writes. `quiet` (the MCP server) keeps every file refusal to one sentence. */
export function checkCites(doc: Doc, resolveRepo: (name: string | undefined) => RepoResolve, opts: { quiet?: boolean } = {}): { results: CiteResult[]; skipped: number } {
  const results: CiteResult[] = [];
  let skipped = 0;
  for (const r of doc.records) {
    // A schema's migration is cited like an evidence src, and checked the same way.
    if (r.type !== "evidence" && !(r.type === "schema" && r.extra.migration)) continue;
    const src = r.type === "schema" ? (r.extra.migration as string) : evidenceSource(r);
    const p = parseCitation(src);
    if (p.kind === "plain") continue;
    if (results.length >= CITES_MAX) { skipped++; continue; }
    const shown = src.length > 120 ? `${src.slice(0, 119)}\u2026` : src;
    const base = { id: r.id, line: r.line, src: shown };
    if (p.kind === "bad") { results.push({ ...base, status: "bad", detail: p.why }); continue; }
    const b2 = { ...base, cite: p.cite };
    const where = resolveRepo(p.cite.repo);
    if (!where.ok) { results.push({ ...b2, status: where.status, detail: where.why }); continue; }
    const read = readCited(where.root, p.cite, opts.quiet);
    if (!read.ok) { results.push({ ...b2, status: read.status, detail: read.why }); continue; }
    const was = recorded(r.extra, p.cite);
    // A baseline that is there, is not this version's, and is not simply for another citation: never replaced behind the person's back.
    const have = r.extra?.[CITE_HASH];
    const otherCite = typeof have === "string" && have.length === 34 && have[8] === "-" && have[25] === "-" && have.slice(26) !== shaCite(p.cite);
    if (!was && have !== undefined && !otherCite) {
      results.push({ ...b2, status: "old-format", detail: "the recorded baseline is in an old or unreadable format: re-read the code, then delete cite_hash and cite_on on this record and run the check again to accept the lines as they are" });
      continue;
    }
    if (!was) {
      const salt = newSalt();
      results.push({ ...b2, status: "unrecorded", hash: mac(salt, read.excerpt), salt, detail: "no earlier check recorded this excerpt" });
      continue;
    }
    const now = mac(was.salt, read.excerpt);
    if (was.mac === now) results.push({ ...b2, status: "ok", hash: now, was: { hash: was.mac, on: was.on }, detail: opts.quiet ? "unchanged since the last check" : `same as when recorded on ${was.on}` });
    else results.push({ ...b2, status: "drifted", hash: now, was: { hash: was.mac, on: was.on }, detail: opts.quiet ? "the cited lines changed since the last check: read the code again and re-check the claim" : `the cited lines changed since ${was.on} (was ${was.mac}, now ${now}): read the code again and re-check the claim` });
  }
  return { results, skipped };
}
