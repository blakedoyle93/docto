// The shape of a code citation in an evidence record's src: `repo:path#L10-L24`, or `path#L10` with no repo named.
// Pure text work, no files. Read by the parser's lint, the reader (to show it as words), `docto cite-check` and the
// MCP cite_check tool. Written with plain scans, never a backtracking pattern over user text.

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

/** Why a path inside a repo is not acceptable, or null. Used for the cited path and nothing else. */
export function pathProblem(path: string): string | null {
  if (path === "") return "the path is empty";
  if (path.length > 240) return "the path is over 240 characters";
  if (path.startsWith("/")) return "the path must be inside the repo, not absolute";
  for (const seg of path.split("/")) {
    if (seg === "") return "the path has an empty part";
    if (seg === "." || seg === "..") return "the path must stay inside the repo: no . or ..";
    if (![...seg].every(segChar)) return "the path has a character a source path does not (spaces, quotes, backslashes and colons are refused)";
    const low = seg.toLowerCase();
    if (low === ".git" || low.startsWith(".env")) return "the path names a git or environment file: not citable";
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
  if (s === "") return plain;
  const hash = s.lastIndexOf("#L");
  // Words with spaces are words, unless they start like a repo citation and end in a line number.
  if (/\s/.test(s) && !(s.indexOf(":") > 0 && isRepoName(s.slice(0, s.indexOf(":"))) && hash > s.indexOf(":") && isDigit(s[hash + 2] ?? ""))) return plain;
  let repo: string | undefined;
  let rest = s;
  const colon = s.indexOf(":");
  if (colon > 0) {
    const name = s.slice(0, colon);
    const after = s.slice(colon + 1);
    const scheme = name.toLowerCase();
    if (SCHEMES.has(scheme)) return plain;
    // name:path, where the part after it looks like a path (has a slash or a dot) and is not just a line number
    if (isRepoName(name) && after !== "" && !after.startsWith("//") && (after.includes("/") || after.includes(".")) && !allDigits(after.replace("-", ""))) {
      repo = name;
      rest = after;
    } else if (hash < 0) return plain;
  } else if (hash < 0) return plain;
  if (rest.includes("://")) return plain;
  // An absolute or home path is the local-path lint's to say, not this one's.
  if (/^(\/(?!\/)|~[/\\]|[A-Za-z]:[/\\]|\\\\)/.test(s)) return plain;
  if (s.length > CITE_MAX_CHARS) return { kind: "bad", why: `a citation is at most ${CITE_MAX_CHARS} characters` };
  const at = rest.lastIndexOf("#L");
  if (at < 0) return { kind: "bad", why: `a repo citation needs lines: ${repo}:path#L10-L24` };
  const path = rest.slice(0, at);
  const pp = pathProblem(path);
  if (pp) return { kind: "bad", why: pp };
  const r = lineRange(rest.slice(at + 2));
  if ("error" in r) return { kind: "bad", why: r.error };
  return { kind: "cite", cite: { ...(repo !== undefined ? { repo } : {}), path, start: r.start, end: r.end } };
}

/** The canonical src for a citation. */
export const citationText = (c: Citation): string => `${c.repo !== undefined ? `${c.repo}:` : ""}${c.path}#L${c.start}${c.end > c.start ? `-L${c.end}` : ""}`;

/** The citation as a reader would say it: `reap, src/holds/ttl.ts, lines 10 to 24`. */
export function citationWords(c: Citation): string {
  const lines = c.end > c.start ? `lines ${c.start} to ${c.end}` : `line ${c.start}`;
  return `${c.repo !== undefined ? `${c.repo}, ` : ""}${c.path}, ${lines}`;
}
