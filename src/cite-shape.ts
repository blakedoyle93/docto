// The shape of a code citation in an evidence record's src: `repo:path#L10-L24`, or `path#L10` with no repo named.
// Pure text work, no files. Read by the parser's lint, the reader (to show it as words), `docto cite-check` and the
// MCP cite_check tool. Written with plain scans, never a backtracking pattern over user text.
import { safeUrl } from "./url-policy.js";

/** Longest src read as a citation: past it the shape is refused, not scanned. */
export const CITE_MAX_CHARS = 300;
/** Most lines one citation may cover: a citation points at a passage, not a file. */
export const CITE_MAX_LINES = 2000;
/** Longest repo name, and the name characters. */
export const REPO_NAME_MAX = 40;

export interface Citation {
  /** The repo name before the first colon, or undefined for `path#L10`. */
  repo?: string;
  /** Path inside the repo, forward slashes, no `..`. */
  path: string;
  start: number;
  end: number;
}

export type Parsed = { kind: "plain" } | { kind: "bad"; why: string } | { kind: "cite"; cite: Citation };

const SCHEMES = new Set(["http", "https", "mailto", "file", "javascript", "data", "ftp", "vbscript", "blob", "tel"]);
const isDigit = (c: string): boolean => c >= "0" && c <= "9";
const allDigits = (s: string): boolean => s.length > 0 && [...s].every(isDigit);
const nameChar = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || isDigit(c) || c === "_" || c === "-";
export const isRepoName = (s: string): boolean => s.length > 0 && s.length <= REPO_NAME_MAX && s !== "__proto__" && [...s].every(nameChar);
// Characters a path segment may hold: letters, digits and the punctuation real source trees use (including (group) and [id] folders).
const SEG_PUNCT = "_.@+~-()[]$,";
const segChar = (c: string): boolean => nameChar(c) || SEG_PUNCT.includes(c);

const DENY_EXACT = new Set([".git", ".gitconfig", ".git-credentials", ".ssh", ".aws", ".gnupg", ".netrc", ".npmrc", ".pypirc", ".docker", ".kube", ".config", ".terraform.d", ".htpasswd", ".vault-token", ".pgpass", ".azure", ".s3cfg", ".boto", ".claude.json", "sudoers", ".bash_history", ".zsh_history", "known_hosts", "authorized_keys", "kubeconfig", "application_default_credentials.json", "secrets.yml", "secrets.yaml", "secrets.json", "shadow", "passwd"]);
const DENY_END = [".pem", ".key", ".p12", ".pfx", ".keystore", ".jks", ".kdbx", ".ovpn"];
const SSH_KEYS = new Set(["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", "id_ecdsa_sk", "id_ed25519_sk"]);
/** System folders that hold host secrets: a repo mapped at or below one, or a cited file in one, is refused. */
const SYSTEM_SECRETS = ["/etc/ssh", "/etc/ssl/private", "/etc/sudoers.d", "/etc/shadow", "/etc/master.passwd", "/private/etc/ssh", "/private/etc/ssl/private", "/private/etc/sudoers.d", "/private/etc/master.passwd", "/root", "/var/root"];
export const inSystemSecrets = (real: string): boolean => SYSTEM_SECRETS.some((p) => real === p || real.startsWith(`${p}/`));

/** A file or folder name nobody should be able to cite or hash: keys, tokens, credentials, source-control internals, shell history. */
export function deniedSegment(seg: string): boolean {
  const low = seg.toLowerCase();
  const bare = low.endsWith(".pub") ? low.slice(0, -4) : low;
  return DENY_EXACT.has(low) || low.startsWith(".env") || low.startsWith("credentials") || low.startsWith(".credentials") || low.startsWith("ssh_host_") || SSH_KEYS.has(bare) || DENY_END.some((x) => low.endsWith(x));
}

/** Why a path inside a repo is not acceptable, or null. Used for the cited path and nothing else. */
export function pathProblem(path: string): string | null {
  if (path === "") return "the path is empty";
  if (path.length > 240) return "the path is over 240 characters";
  if (path.startsWith("/")) return "the path must be inside the repo, not absolute";
  for (const seg of path.split("/")) {
    if (seg === "") return "the path has an empty part";
    if (seg === "." || seg === "..") return "the path must stay inside the repo: no . or ..";
    if (![...seg].every(segChar)) return "the path has a character a source path does not (spaces, quotes, backslashes and colons are refused)";
    if (deniedSegment(seg)) return "the path names a secret, key or credentials file: not citable";
  }
  return null;
}

/** `10` or `10-L24` or `10-24`: the part after `#L`. Null when it is not that shape. */
function lineRange(tail: string): { start: number; end: number } | { error: string } {
  const dash = tail.indexOf("-");
  const a = dash < 0 ? tail : tail.slice(0, dash);
  let b = dash < 0 ? a : tail.slice(dash + 1);
  if (dash >= 0 && b.startsWith("L")) b = b.slice(1);
  if (!allDigits(a) || !allDigits(b)) return { error: "the line part must be #L10 or #L10-L24" };
  if (a.length > 7 || b.length > 7) return { error: "a line number is over seven digits" };
  const start = Number(a);
  const end = Number(b);
  if (start < 1) return { error: "lines count from 1" };
  if (end < start) return { error: "the range ends before it starts" };
  if (end - start + 1 > CITE_MAX_LINES) return { error: `the range covers more than ${CITE_MAX_LINES} lines: cite the passage, not the file` };
  return { start, end };
}

/**
 * Read a src. `plain` is everything that is not a code citation (a link, words, a path with `:12` or no line): those
 * keep working as they always did. `cite` is `[repo:]path#L<a>[-L<b>]`. `bad` is something that is clearly meant to be a
 * citation (a `#L` with digits, or `name:path`) but is the wrong shape.
 */
export function parseCitation(src: string): Parsed {
  const s = src.trim();
  const plain: Parsed = { kind: "plain" };
  // Not a citation unless it says lines: `#L` and a digit. Everything else (docs/guide.md#Limits, Notion:Roadmap.md, a link) is the author's own source text.
  const hashAt = lastLineMark(s);
  if (hashAt < 0) return plain;
  const colon = s.indexOf(":");
  if (colon > 0 && SCHEMES.has(s.slice(0, colon).toLowerCase())) return plain;
  if (s.includes("://")) return plain;
  // An absolute or home path is the local-path lint's to say, not this one's.
  if (/^(\/(?!\/)|~[/\\]|[A-Za-z]:[/\\]|\\\\)/.test(s)) return plain;
  const named = colon > 0 && colon < hashAt && isRepoName(s.slice(0, colon)) && !s.startsWith("//", colon + 1);
  // Words with spaces are words, unless they start like a repo citation.
  if (/\s/.test(s) && !named) return plain;
  const repo = named ? s.slice(0, colon) : undefined;
  const rest = named ? s.slice(colon + 1) : s;
  if (s.length > CITE_MAX_CHARS) return { kind: "bad", why: `a citation is at most ${CITE_MAX_CHARS} characters` };
  const at = lastLineMark(rest);
  const path = rest.slice(0, at);
  // A web address without its scheme (github.com/o/r/blob/main/a.ts#L10) is a link, not a repo path.
  if (repo === undefined && path.split("/")[0]?.includes(".") && /\/(blob|tree|blame|raw)\//.test(path)) return plain;
  const pp = pathProblem(path);
  if (pp) return { kind: "bad", why: pp };
  const r = lineRange(rest.slice(at + 2));
  if ("error" in r) return { kind: "bad", why: r.error };
  return { kind: "cite", cite: { ...(repo !== undefined ? { repo } : {}), path, start: r.start, end: r.end } };
}

/** Index of the last `#L` that is followed by a digit, or -1. */
function lastLineMark(s: string): number {
  for (let i = s.length - 3; i >= 0; i--) if (s[i] === "#" && s[i + 1] === "L" && isDigit(s[i + 2] as string)) return i;
  return -1;
}

/** The canonical src for a citation. */
export const citationText = (c: Citation): string => `${c.repo !== undefined ? `${c.repo}:` : ""}${c.path}#L${c.start}${c.end > c.start ? `-L${c.end}` : ""}`;

/** The citation as a reader would say it: `reap, src/holds/ttl.ts, lines 10 to 24`. */
export function citationWords(c: Citation): string {
  const lines = c.end > c.start ? `lines ${c.start} to ${c.end}` : `line ${c.start}`;
  return `${c.repo !== undefined ? `${c.repo}, ` : ""}${c.path}, ${lines}`;
}

/** The outcome `docto cite-check` last recorded on an evidence record: only a word, never the checksum or the path. */
export const CITE_STATE = "cite_state";
/** What the viewer says about a record: null (nothing to say) unless the last check found the cited code changed. `since` is the day the baseline was taken, when it reads as a day. */
export function citeDrift(r: { type: string; extra?: Record<string, string> }): { since: string | null } | null {
  if ((r.type !== "evidence" && r.type !== "schema") || r.extra?.[CITE_STATE] !== "drifted") return null;
  const on = r.extra?.cite_on;
  const real = typeof on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(on) && !Number.isNaN(Date.parse(`${on}T00:00:00Z`)) && new Date(`${on}T00:00:00Z`).toISOString().slice(0, 10) === on;
  return { since: real ? on : null };
}

/** Longest link template a repo may carry. */
export const URL_TEMPLATE_MAX = 300;
/** The only placeholders a template may hold. */
const PLACEHOLDERS = ["{path}", "{start}", "{end}"];

/**
 * A link template for a repo's citations (`https://host/o/r/blob/main/{path}#L{start}-L{end}`), or null. https only, one
 * line, {path} required, no other braces. It is proved by filling it in with a sample and running the result through the
 * URL policy, so what is accepted here is a link the page may write.
 */
export function repoUrlTemplate(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > URL_TEMPLATE_MAX || !raw.startsWith("https://")) return null;
  let rest = raw;
  for (const p of PLACEHOLDERS) rest = rest.split(p).join("");
  if (rest.includes("{") || rest.includes("}") || !raw.includes("{path}") || /["'<>`]/.test(raw)) return null;
  const probe = fillUrl(raw, { path: "a/b.ts", start: 1, end: 2 });
  return safeUrl(probe) !== null && probe.startsWith("https://") ? raw : null;
}

/** The template filled in for a citation: each path segment percent-encoded, the line numbers as digits. */
export function fillUrl(template: string, c: { path: string; start: number; end: number }): string {
  return template.split("{path}").join(c.path.split("/").map(encodeURIComponent).join("/")).split("{start}").join(String(c.start)).split("{end}").join(String(c.end));
}
