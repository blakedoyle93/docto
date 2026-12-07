// Cited code shown in the page (opt-in). An evidence record whose src is a code citation (`repo:path#L10-L24`) can show
// those lines, collapsed, under its source line. THIS READS FILES FROM THE AUTHOR'S REPOS AND PUTS THE CODE INTO THE
// PAGE, which may be shared, so it is off unless the person turns it on: `excerpts: true` in the doc's front matter or
// `--excerpts` for `build`; `share` and `library` need `--excerpts` on the command line. It is build-time only and
// never reachable over MCP or from a served page. Every file goes through the confinement `cite-check` uses
// (readCited and repoResolver: deny list on every segment, real path inside the repo, no link, regular file opened
// without waiting or following, one link, size cap, no binary), and a line that looks like a secret refuses the whole excerpt.
import { citeDrift, citationWords, parseCitation, type Citation } from "./cite-shape.js";
import { mac, readCited, recorded, repoResolver, type RepoResolve } from "./cite.js";
import { dirname, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { today } from "./decisions.js";
import { CMD } from "./brand.js";
import { codeBlockHtml, escCode as escapeHtml } from "./code-block.js";
import { evidenceSource } from "./reader.js";
import { keyLike, credentialKey } from "./mock-tokens.js";
import type { Doc } from "./records.js";

/** The most lines one excerpt shows, and the most excerpts one page carries. */
export const EXCERPT_LINES_MAX = 60;
export const EXCERPTS_MAX = 40;

export type Excerpt =
  | { ok: true; repo: string; path: string; start: number; end: number; shown: number; code: string; lang: string; read: string; drift: { since: string | null } | null }
  /** `not-found`: the file or lines are not there, or the repo is not mapped. `not-shown`: refused on purpose (a secret, a link, a denied path). */
  | { ok: false; reason: "not-found" | "not-shown" };

export interface ExcerptReport {
  /** What went into the page. */
  embedded: { repo: string; path: string; lines: number }[];
  /** What did not, and the plain reason (repo-relative paths only). */
  skipped: { id: string; why: string }[];
  /** Citations past the cap. */
  over: number;
  /** Excerpts whose code held a path on this machine, replaced in a shared copy. */
  scrubbed?: string[];
}

const EXT: Record<string, string> = { ts: "ts", tsx: "tsx", mts: "ts", cts: "ts", js: "js", jsx: "jsx", mjs: "js", cjs: "js", json: "json", jsonc: "json", sql: "sql", py: "py", sh: "sh", bash: "bash", zsh: "sh", yml: "yaml", yaml: "yaml", css: "css", html: "html", htm: "html", xml: "xml", svg: "xml", diff: "diff", patch: "diff" };
/** The highlighter's language word for a file name, by its extension; "" (plain) for any other. */
export function langFromPath(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return Object.hasOwn(EXT, ext) ? (EXT[ext] as string) : "";
}

const alnum = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9");
const identChar = (c: string): boolean => alnum(c) || c === "_" || c === "-" || c === ".";
/** The word before position `at`, skipping spaces and one closing quote. */
function keyBefore(line: string, at: number): string {
  let e = at;
  while (e > 0 && (line[e - 1] === " " || line[e - 1] === "\t")) e--;
  if (e > 0 && (line[e - 1] === '"' || line[e - 1] === "'")) e--;
  let s = e;
  while (s > 0 && identChar(line[s - 1] as string)) s--;
  return line.slice(s, e);
}

/** Characters that hide inside a word: zero-width, soft hyphen, bidi marks. Taken out before a line is read for secrets. */
const INVISIBLE = new RegExp("[\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u2060-\\u206f\\ufeff]", "g");
/** Values a login-named key may hold that are a type or a plain word, not a login: `password: string`. */
const TYPE_WORDS = new Set(["string", "number", "boolean", "any", "unknown", "void", "never", "null", "undefined", "true", "false", "str", "int", "bytes", "none", "object", "required", "optional"]);
const tailLen = (line: string, from: number, ok: (c: string) => boolean): number => { let k = from; while (k < line.length && ok(line[k] as string)) k++; return k - from; };
const urlChar = (c: string): boolean => alnum(c) || c === "_" || c === "-";

/**
 * Does this line look like it holds a secret? A well-known key shape (sk_live, sk-, sk-ant-, ghp_, AKIA, AIza, SG., eyJ,
 * Bearer ...), a private key header, an address with a user and password in it (scheme://user:pass@host), a command that
 * gives one (curl -u user:pw), a long unbroken run of letters and digits, or a login-named key (password, api_key,
 * secret ...) set to anything that is not a type name, in code or in a comment. Zero-width characters are taken out
 * first. Refusing is the rule, not masking: one such line and the excerpt is not shown. It errs towards refusing: a long
 * hash in a comment refuses too. Linear in the line (a line over 4,000 characters is refused unread).
 */
export function secretLine(raw: string): boolean {
  if (raw.length > 4000) return true;
  const line = raw.replace(INVISIBLE, "");
  if (line.includes("-----BEGIN ") || keyLike(line)) return true;
  const low = line.toLowerCase();
  const b = low.indexOf("bearer ");
  if (b >= 0 && line.slice(b + 7).trimStart().split(" ")[0]!.length >= 6) return true;
  // scheme://user:pass@host
  for (let at = line.indexOf("://"); at >= 0; at = line.indexOf("://", at + 3)) {
    let e = at + 3, colon = false;
    while (e < line.length && !"/?# \t\"'`)".includes(line[e] as string)) { if (line[e] === ":") colon = true; if (line[e] === "@") break; e++; }
    if (line[e] === "@" && colon) return true;
  }
  // Key shapes with - or _ in their tail.
  for (let at = line.indexOf("AIza"); at >= 0; at = line.indexOf("AIza", at + 4)) if (tailLen(line, at + 4, urlChar) >= 10) return true;
  for (let at = line.indexOf("SG."); at >= 0; at = line.indexOf("SG.", at + 3)) { const a = tailLen(line, at + 3, urlChar); if (a >= 8 && line[at + 3 + a] === "." && tailLen(line, at + 4 + a, urlChar) >= 8) return true; }
  for (let at = low.indexOf("sk-"); at >= 0; at = low.indexOf("sk-", at + 3)) if ((at === 0 || !alnum(line[at - 1] as string)) && tailLen(line, at + 3, urlChar) >= 16) return true;
  // curl -u user:pw, --user user:pw
  for (const flag of [" -u ", " --user ", " --user="]) for (let at = low.indexOf(flag); at >= 0; at = low.indexOf(flag, at + flag.length)) {
    const w = line.slice(at + flag.length).trimStart().split(" ")[0] as string;
    if (w.indexOf(":") > 0 && w.indexOf(":") < w.length - 1) return true;
  }
  let run = 0, hasDigit = false, hasLetter = false;
  for (let i = 0; i <= line.length; i++) {
    const c = line[i] ?? " ";
    if (alnum(c) || c === "+" || c === "/") {
      run++;
      if (c >= "0" && c <= "9") hasDigit = true; else if (alnum(c)) hasLetter = true;
      if (run >= 32 && hasDigit && hasLetter) return true;
    } else { run = 0; hasDigit = false; hasLetter = false; }
  }
  // A login-named key set to something: `password: x`, `secret = "x"`, in a comment too. Every separator is looked at (the work is linear: the word before one stops at the previous separator).
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (c !== "=" && c !== ":") continue;
    if (c === ":" && (line[i + 1] === ":" || line[i + 1] === "/")) { i++; continue; }
    const key = keyBefore(line, i);
    if (key === "" || !credentialKey(key)) continue;
    let v = i + 1;
    while (v < line.length && (line[v] === " " || line[v] === "\t" || line[v] === "=")) v++;
    const q = line[v];
    if (q === '"' || q === "'" || q === "`") {
      const close = line.indexOf(q, v + 1);
      if ((close < 0 ? line.length : close) - v - 1 >= 1) return true;
    } else {
      let e = v;
      while (e < line.length && line[e] !== " " && line[e] !== ";" && line[e] !== ",") e++;
      const word = line.slice(v, e);
      if (word.length >= 3 && ![...word].some((x) => "([{.$<>*".includes(x)) && !TYPE_WORDS.has(word.toLowerCase())) return true;
    }
  }
  // Prose: "the password is hunter2".
  const ws = line.split(/[^A-Za-z0-9_-]+/).filter(Boolean);
  for (let k = 0; k + 1 < ws.length && ws.length < 400; k++) {
    if (!credentialKey(ws[k] as string)) continue;
    const next = (ws[k + 1] === "is" || ws[k + 1] === "was" ? ws[k + 2] : ws[k + 1]) as string | undefined;
    if (next !== undefined && next.length >= 6 && /\d/.test(next) && /[A-Za-z]/.test(next)) return true;
  }
  return false;
}

const GENERIC_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Read the cited code of every shown evidence record of a doc. Reads files, writes nothing. The caller decides whether to
 * call it at all (that is the opt-in): this module has no switch of its own.
 */
export function loadExcerpts(doc: Doc, resolveRepo: (name: string | undefined) => RepoResolve, day: string): { excerpts: Map<string, Excerpt>; report: ExcerptReport } {
  const excerpts = new Map<string, Excerpt>();
  const report: ExcerptReport = { embedded: [], skipped: [], over: 0 };
  for (const r of doc.records) {
    if (r.type !== "evidence" || r.visibility === "hidden") continue;
    const p = parseCitation(evidenceSource(r));
    if (p.kind !== "cite") continue;
    if (excerpts.size >= EXCERPTS_MAX) { report.over++; continue; }
    const c: Citation = p.cite;
    const fail = (reason: "not-found" | "not-shown", why: string): void => { excerpts.set(r.id, { ok: false, reason }); report.skipped.push({ id: r.id, why }); };
    const where = resolveRepo(c.repo);
    if (!where.ok) { fail(where.status === "refused" ? "not-shown" : "not-found", where.why); continue; }
    const read = readCited(where.root, c);
    if (!read.ok) { fail(read.status === "missing" || read.status === "out-of-range" ? "not-found" : "not-shown", read.why); continue; }
    const all = read.excerpt.split("\n");
    if (all.some(secretLine)) { fail("not-shown", `${c.path} lines ${c.start} to ${c.end}: a line looks like a secret, so none of it is shown`); continue; }
    const shown = all.slice(0, EXCERPT_LINES_MAX);
    // Drift: the cited lines now against the checksum an earlier cite-check recorded (the same salt and keyed hash it used).
    const was = recorded(r.extra, c);
    let drift: { since: string | null } | null = null;
    if (was && was.mac !== mac(was.salt, read.excerpt)) drift = { since: GENERIC_DAY.test(was.on) ? was.on : null };
    else if (!was) drift = citeDrift(r);
    const repo = c.repo ?? "";
    excerpts.set(r.id, { ok: true, repo, path: c.path, start: c.start, end: c.end, shown: shown.length, code: shown.join("\n"), lang: langFromPath(c.path), read: day, drift });
    report.embedded.push({ repo, path: c.path, lines: shown.length });
  }
  return { excerpts, report };
}

/** The block under an evidence record's source line: collapsed, path and lines in its summary, the day read and a drift note under the code. */
export function excerptHtml(ex: Excerpt): string {
  if (!ex.ok) return `<p class="xc-none">${ex.reason === "not-found" ? "Code not found" : "Code not shown"}</p>`;
  const c: Citation = { ...(ex.repo ? { repo: ex.repo } : {}), path: ex.path, start: ex.start, end: ex.end };
  const cut = ex.end - ex.start + 1 > ex.shown;
  const block = codeBlockHtml({ lang: ex.lang, code: ex.code, numbers: true, start: ex.start, title: ex.path });
  const lines = cut ? `Lines ${ex.start} to ${ex.start + ex.shown - 1} of the ${ex.end - ex.start + 1} cited` : ex.end > ex.start ? `Lines ${ex.start} to ${ex.end}` : `Line ${ex.start}`;
  const drift = ex.drift ? `<p class="xc-meta xc-drift">Code changed ${ex.drift.since ? `since ${escapeHtml(ex.drift.since)}, when this claim was last checked` : "since this claim was last checked"}. Read the lines again before relying on them.</p>` : "";
  return (
    `<details class="xc"><summary><span>Cited code</span><span class="xc-where">${escapeHtml(citationWords(c))}</span></summary>` +
    `${block}<p class="xc-meta">${lines}. Read on ${escapeHtml(ex.read)}: this is the code as it was then, not a live view.</p>${drift}</details>`
  );
}

/** What a build says about the code it put in the page: the plain lines for stdout and for stderr. Nothing when nothing was embedded or refused. */
export function excerptLines(report: ExcerptReport, label = ""): { say: string[]; warn: string[] } {
  const say: string[] = [];
  const warn: string[] = [];
  const tidy = (s: string): string => [...s].map((ch) => { const c = ch.charCodeAt(0); return c < 32 || (c >= 127 && c <= 159) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) ? "?" : ch; }).join("");
  const at = label ? ` in ${tidy(label)}` : "";
  if (report.embedded.length) {
    const by = new Map<string, number>();
    for (const e of report.embedded) by.set(`${e.repo || "(unnamed repo)"}: ${e.path}`, (by.get(`${e.repo || "(unnamed repo)"}: ${e.path}`) ?? 0) + e.lines);
    const repos = new Set(report.embedded.map((e) => e.repo || "(unnamed repo)"));
    const files = [...by.entries()];
    say.push(`Code excerpts${at}: ${report.embedded.length} from ${repos.size} repo${repos.size === 1 ? "" : "s"} (${[...repos].map(tidy).join(", ")}), ${files.length} file${files.length === 1 ? "" : "s"}:`);
    for (const [k, n] of files.slice(0, 20)) say.push(`  ${tidy(k)} (${n} line${n === 1 ? "" : "s"})`);
    if (files.length > 20) say.push(`  and ${files.length - 20} more files`);
    warn.push(`WARNING: this page now contains source code from your repos. Anyone who gets the page can read it. Do not share it if that code is private.`);
  }
  for (const s of report.skipped) warn.push(`warning: excerpt for ${tidy(s.id).slice(0, 60)} not embedded${at}: ${tidy(s.why).slice(0, 200)}`);
  for (const id of report.scrubbed ?? []) warn.push(`warning: excerpt for ${tidy(id).slice(0, 60)}${at}: local path replaced in the shared copy of this code (the source file is not changed)`);
  if (report.over) warn.push(`warning: ${report.over} more cited excerpt${report.over === 1 ? "" : "s"} not embedded${at} (at most ${EXCERPTS_MAX} a page)`);
  return { say, warn };
}

/** The excerpts of a doc in a file: repos come from the doc's `repos:` map inside the doc's folder, or from `--repos name=path` (the person's own word, as for cite-check). */
export function excerptsFor(doc: Doc, file: string, given?: Record<string, string>, day: string = today()): { excerpts: Map<string, Excerpt>; report: ExcerptReport } {
  let tree: string;
  try { tree = realpathSync(dirname(resolve(file))); } catch { tree = dirname(resolve(file)); }
  return loadExcerpts(doc, repoResolver({ map: doc.repos, baseDir: tree, ...(given ? { given } : {}), confine: [tree], help: (n) => `repo "${n}" is outside this doc's folder: pass --repos ${n}=<path> to say you mean it` }), day);
}

/** `--repos name=path ...` after the flag at args[i]: fills `given`, returns the index of the last word taken, or an error line. */
export function takeRepos(args: string[], i: number, given: Record<string, string>): number | string {
  let took = 0;
  while (i + 1 < args.length && !(args[i + 1] as string).startsWith("-") && (args[i + 1] as string).includes("=") && Object.keys(given).length < 40) {
    const kv = args[++i] as string;
    const eq = kv.indexOf("=");
    const name = kv.slice(0, eq);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(name) || name === "__proto__" || eq === kv.length - 1) return `--repos takes name=path (a name of letters, digits, - and _): got "${[...kv].filter((ch) => ch >= " " && ch !== "\u007f").join("").slice(0, 60)}"`;
    given[name] = kv.slice(eq + 1);
    took++;
  }
  return took ? i : `--repos needs name=path (usage: ${CMD} build <doc> --excerpts --repos name=path)`;
}

/** A shared copy takes machine paths out of the excerpt code with the scrubber the doc source goes through (library.ts scrubLocalPaths, passed in). */
export function scrubExcerpts(run: { excerpts: Map<string, Excerpt>; report: ExcerptReport }, scrub: (t: string) => { text: string; lines: number[] }): void {
  for (const [id, x] of run.excerpts) {
    if (!x.ok) continue;
    const r = scrub(x.code);
    if (r.lines.length === 0) continue;
    run.excerpts.set(id, { ...x, code: r.text });
    (run.report.scrubbed ??= []).push(id);
  }
}
