// A small build-time syntax highlighter for fenced code. No dependency, no runtime script: it turns code into a flat
// list of tokens (a kind and the exact text), and code-block.ts writes them as static spans. Hand-written scanners:
// every step moves the position forward and nothing re-reads text, so time is linear in the size of the code. No
// regular expression is ever run over code. Not a parser: a regex literal, a nested template string or a heredoc is
// coloured as what the scanner can tell (text), which is a plain mistake in colour and never in the characters.

/** keyword, string, comment, number, function or key, type or name, punctuation, diff mark and hunk line. */
export type Kind = "kw" | "s" | "c" | "n" | "f" | "t" | "p" | "h" | "m";
export interface Tok { k: Kind | null; t: string }
export interface Tokens { toks: Tok[]; /** Diff only: the class of each line, by line index. */ lineClass?: (string | null)[] }

/** Past either limit a block is shown plain: not coloured, not numbered. */
export const HL_MAX_LINES = 2000;
export const HL_MAX_BYTES = 200 * 1024;

type Lang = "ts" | "js" | "json" | "sql" | "py" | "sh" | "yaml" | "css" | "html" | "diff" | "plain";
const ALIAS: Record<string, Lang> = {
  ts: "ts", typescript: "ts", tsx: "ts", mts: "ts", cts: "ts", js: "js", javascript: "js", jsx: "js", mjs: "js", cjs: "js",
  json: "json", jsonc: "json", json5: "json", sql: "sql", python: "py", py: "py", bash: "sh", sh: "sh", shell: "sh", zsh: "sh", console: "sh",
  yaml: "yaml", yml: "yaml", css: "css", html: "html", htm: "html", xml: "html", svg: "html", diff: "diff", patch: "diff",
  text: "plain", txt: "plain", plain: "plain", plaintext: "plain",
};
const LABEL: Record<string, string> = {
  ts: "TypeScript", typescript: "TypeScript", tsx: "TSX", mts: "TypeScript", cts: "TypeScript", js: "JavaScript", javascript: "JavaScript", jsx: "JSX", mjs: "JavaScript", cjs: "JavaScript",
  json: "JSON", jsonc: "JSON", json5: "JSON", sql: "SQL", python: "Python", py: "Python", bash: "Bash", sh: "Shell", shell: "Shell", zsh: "Shell", console: "Shell",
  yaml: "YAML", yml: "YAML", css: "CSS", html: "HTML", htm: "HTML", xml: "XML", svg: "SVG", diff: "Diff", patch: "Diff", text: "Text", txt: "Text", plain: "Text", plaintext: "Text",
};

/** The fence's language word, kept only if it is a plain short word (it is written into the page). */
export function cleanLang(raw: string | null | undefined): string {
  const w = (raw ?? "").trim().toLowerCase();
  if (w.length === 0 || w.length > 20) return "";
  for (const c of w) if (!((c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c === "+" || c === "-" || c === "#" || c === "." || c === "_")) return "";
  return w;
}
/** A language the scanner knows, or "plain". */
export const langOf = (word: string): Lang => (Object.hasOwn(ALIAS, word) ? (ALIAS[word] as Lang) : "plain");
/** What the block's header says: the known name, else the word as written, else "Code". */
export const langLabel = (word: string): string => (Object.hasOwn(LABEL, word) ? (LABEL[word] as string) : word ? word.toUpperCase() : "Code");

const words = (s: string): Set<string> => new Set(s.split(" "));
interface Cfg {
  kw: Set<string>;
  line?: string[];
  block?: [string, string];
  quotes?: string;
  tick?: boolean;
  triple?: boolean;
  ci?: boolean;
  dollar?: boolean;
  dash?: boolean;
  call?: boolean;
  caps?: boolean;
  keys?: boolean;
  defs?: Record<string, Kind>;
  var?: boolean;
  deco?: boolean;
  /** `#` starts a comment only after a space or at the start of a line. */
  hashSpace?: boolean;
  percent?: boolean;
}
const JS_KW = words("break case catch class const continue debugger default delete do else enum export extends false finally for from function if implements import in instanceof interface let new null of package private protected public readonly return static super switch this throw true try type typeof undefined var void while with yield async await as is keyof satisfies declare namespace abstract override get set undefined NaN Infinity");
const CFG: Record<Exclude<Lang, "diff" | "html" | "plain">, Cfg> = {
  ts: { kw: JS_KW, line: ["//"], block: ["/*", "*/"], quotes: "'\"", tick: true, dollar: true, call: true, caps: true, defs: { function: "f", class: "t", interface: "t", type: "t", enum: "t", namespace: "t" } },
  js: { kw: JS_KW, line: ["//"], block: ["/*", "*/"], quotes: "'\"", tick: true, dollar: true, call: true, caps: true, defs: { function: "f", class: "t" } },
  json: { kw: words("true false null"), quotes: '"', keys: true },
  sql: { kw: words("select from where and or not in is null as join left right inner outer full cross on group by order having limit offset insert into values update set delete create table index view drop alter add column primary key foreign references unique default constraint distinct union all case when then else end exists between like ilike asc desc with returning begin commit rollback true false cascade check"), line: ["--"], block: ["/*", "*/"], quotes: "'\"", ci: true, call: true },
  py: { kw: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None self match case"), line: ["#"], quotes: "'\"", triple: true, caps: true, deco: true, call: true, defs: { def: "f", class: "t" } },
  sh: { kw: words("if then else elif fi for while until do done case esac in function return export local readonly set unset exit break continue source alias trap shift eval exec select time"), line: ["#"], quotes: "'\"", tick: true, var: true, hashSpace: true, dash: true },
  yaml: { kw: words("true false null yes no on off"), line: ["#"], quotes: "'\"", dash: true, keys: true, hashSpace: true },
  css: { kw: words("important inherit initial unset none auto"), block: ["/*", "*/"], quotes: "'\"", dash: true, call: true, percent: true },
};

const isDigit = (c: string): boolean => c >= "0" && c <= "9";
const isAlpha = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || c > "\u007f";
const isWs = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r";

/** A growing list of tokens that joins neighbours of the same kind (so a run of punctuation is one span). */
class Out {
  toks: Tok[] = [];
  push(k: Kind | null, t: string): void {
    if (t === "") return;
    const last = this.toks[this.toks.length - 1];
    if (last && last.k === k) last.t += t;
    else this.toks.push({ k, t });
  }
}

function scanGeneric(code: string, cfg: Cfg): Tokens {
  const out = new Out();
  const n = code.length;
  let i = 0;
  let depth = 0;
  let brace = -1;
  let nl = -1;
  let def: Kind | null = null;
  const quotes = cfg.quotes ?? "";
  while (i < n) {
    const c = code[i] as string;
    if (isWs(c)) {
      let j = i + 1;
      while (j < n && isWs(code[j] as string)) j++;
      out.push(null, code.slice(i, j));
      i = j;
      continue;
    }
    let did = false;
    // Comments.
    for (const s of cfg.line ?? []) {
      if (c === s[0] && code.startsWith(s, i) && (!cfg.hashSpace || i === 0 || isWs(code[i - 1] as string))) {
        let j = code.indexOf("\n", i);
        if (j < 0) j = n;
        out.push("c", code.slice(i, j));
        i = j;
        did = true;
        break;
      }
    }
    if (did) { def = null; continue; }
    if (cfg.block && c === cfg.block[0][0] && code.startsWith(cfg.block[0], i)) {
      let j = code.indexOf(cfg.block[1], i + cfg.block[0].length);
      j = j < 0 ? n : j + cfg.block[1].length;
      out.push("c", code.slice(i, j));
      i = j;
      def = null;
      continue;
    }
    // Strings.
    if (quotes.includes(c) || (cfg.tick && c === "`")) {
      let j: number;
      if (cfg.triple && code.startsWith(c.repeat(3), i)) {
        j = code.indexOf(c.repeat(3), i + 3);
        j = j < 0 ? n : j + 3;
      } else {
        j = i + 1;
        const multi = c === "`";
        while (j < n && code[j] !== c && (multi || code[j] !== "\n")) j += code[j] === "\\" ? 2 : 1;
        j = Math.min(n, code[j] === c ? j + 1 : j);
      }
      let kind: Kind = "s";
      if (cfg.keys) {
        let k = j;
        while (k < n && (code[k] === " " || code[k] === "\t")) k++;
        if (code[k] === ":") kind = "f";
      }
      out.push(kind, code.slice(i, j));
      i = j;
      def = null;
      continue;
    }
    // Numbers (a digit, or a dot and a digit).
    if (isDigit(c) || (c === "." && isDigit(code[i + 1] ?? "") && !isAlpha(code[i - 1] ?? " "))) {
      let j = i + 1;
      while (j < n) {
        const d = code[j] as string;
        if (isAlpha(d) || isDigit(d) || d === "." || (cfg.percent && d === "%")) j++;
        else break;
      }
      out.push("n", code.slice(i, j));
      i = j;
      def = null;
      continue;
    }
    // CSS: #hex colours and ids, .classes, @rules.
    if (cfg.percent) {
      if ((c === "#" || c === ".") && isAlpha(code[i + 1] ?? " ")) {
        let j = i + 1;
        while (j < n && (isAlpha(code[j] as string) || isDigit(code[j] as string) || code[j] === "-")) j++;
        out.push(c === "#" && depth > 0 ? "n" : "t", code.slice(i, j));
        i = j;
        continue;
      }
      if (c === "@" && isAlpha(code[i + 1] ?? " ")) {
        let j = i + 1;
        while (j < n && (isAlpha(code[j] as string) || code[j] === "-")) j++;
        out.push("kw", code.slice(i, j));
        i = j;
        continue;
      }
    }
    // Shell variables ($NAME, ${NAME}) and python decorators (@name.attr).
    if (cfg.var && c === "$" && (isAlpha(code[i + 1] ?? " ") || code[i + 1] === "{")) {
      let j = i + 1;
      if (code[j] === "{") {
        // The next } and the next line break, each searched for once and kept: a run of ${ with no } is not rescanned.
        if (brace < j) brace = code.indexOf("}", j) < 0 ? n + 1 : code.indexOf("}", j);
        if (nl < j) nl = code.indexOf("\n", j) < 0 ? n + 1 : code.indexOf("\n", j);
        j = brace < nl && brace < n ? brace + 1 : j + 1;
      }
      else while (j < n && (isAlpha(code[j] as string) || isDigit(code[j] as string))) j++;
      out.push("t", code.slice(i, j));
      i = j;
      continue;
    }
    if (cfg.deco && c === "@" && isAlpha(code[i + 1] ?? " ")) {
      let j = i + 1;
      while (j < n && (isAlpha(code[j] as string) || isDigit(code[j] as string) || code[j] === ".")) j++;
      out.push("f", code.slice(i, j));
      i = j;
      continue;
    }
    // Words.
    if (isAlpha(c) || (cfg.dollar && c === "$") || (cfg.dash && c === "-" && (isAlpha(code[i + 1] ?? " ") || code[i + 1] === "-"))) {
      let j = i + 1;
      while (j < n) {
        const d = code[j] as string;
        if (isAlpha(d) || isDigit(d) || (cfg.dollar && d === "$") || (cfg.dash && d === "-")) j++;
        else break;
      }
      const w = code.slice(i, j);
      const key = cfg.ci ? w.toLowerCase() : w;
      let kind: Kind | null = null;
      let k = j;
      while (k < n && (code[k] === " " || code[k] === "\t")) k++;
      if (def && !cfg.kw.has(key)) kind = def;
      else if (cfg.kw.has(key)) kind = "kw";
      else if (cfg.keys && cfg.dash && code[j] === ":" && (j + 1 >= n || isWs(code[j + 1] as string)) && (cfg.hashSpace ? true : depth > 0)) kind = "f";
      else if (cfg.percent && code[k] === ":" && depth > 0) kind = "f";
      else if (cfg.call && code[k] === "(") kind = "f";
      else if (cfg.caps && w.length > 1 && w[0] !== undefined && w[0] >= "A" && w[0] <= "Z") kind = "t";
      out.push(kind, w);
      def = cfg.defs !== undefined && kind === "kw" && Object.hasOwn(cfg.defs, key) ? (cfg.defs[key] as Kind) : null;
      i = j;
      continue;
    }
    // Everything else is punctuation, one run at a time.
    if (c === "{") depth++;
    else if (c === "}" && depth > 0) depth--;
    out.push("p", c);
    def = null;
    i++;
  }
  return { toks: out.toks };
}

/** HTML: tags, attribute names, quoted values, comments. The text between tags is plain. */
function scanHtml(code: string): Tokens {
  const out = new Out();
  const n = code.length;
  let i = 0;
  while (i < n) {
    const c = code[i] as string;
    if (c !== "<") {
      let j = code.indexOf("<", i + 1);
      if (j < 0) j = n;
      out.push(null, code.slice(i, j));
      i = j;
      continue;
    }
    if (code.startsWith("<!--", i)) {
      let j = code.indexOf("-->", i + 4);
      j = j < 0 ? n : j + 3;
      out.push("c", code.slice(i, j));
      i = j;
      continue;
    }
    const next = code[i + 1] ?? "";
    if (!(isAlpha(next) || next === "/" || next === "!" || next === "?")) { out.push(null, c); i++; continue; }
    // A tag: `<`, `</`, `<!`, then the name, then attributes until `>`.
    let j = i + 1;
    if (next === "/" || next === "!" || next === "?") j++;
    out.push("p", code.slice(i, j));
    let k = j;
    while (k < n && (isAlpha(code[k] as string) || isDigit(code[k] as string) || code[k] === "-" || code[k] === ":" || code[k] === ".")) k++;
    out.push(next === "!" ? "kw" : "t", code.slice(j, k));
    i = k;
    while (i < n && code[i] !== ">") {
      const d = code[i] as string;
      if (isWs(d)) { let e = i + 1; while (e < n && isWs(code[e] as string)) e++; out.push(null, code.slice(i, e)); i = e; }
      else if (d === '"' || d === "'") {
        let e = code.indexOf(d, i + 1);
        e = e < 0 ? n : e + 1;
        out.push("s", code.slice(i, e));
        i = e;
      } else if (d === "=" || d === "/") { out.push("p", d); i++; }
      else {
        let e = i + 1;
        while (e < n && !isWs(code[e] as string) && !"=/>\"'".includes(code[e] as string)) e++;
        out.push("f", code.slice(i, e));
        i = e;
      }
    }
    if (i < n) { out.push("p", ">"); i++; }
  }
  return { toks: out.toks };
}

/** A unified diff: each line is classed by its first characters, and its first character is a bold mark of its own (a reader never has to tell colours apart). */
function scanDiff(code: string): Tokens {
  const out = new Out();
  const lineClass: (string | null)[] = [];
  let i = 0;
  const n = code.length;
  // `--- ` and `+++ ` are a file header only as a pair, the minus line first; a removed line whose text starts with `-- ` is a removed line.
  let afterMinus = false;
  while (i <= n) {
    let j = code.indexOf("\n", i);
    const last = j < 0;
    if (last) j = n;
    const line = code.slice(i, j);
    let cls: string | null = null;
    let kind: Kind | null = null;
    let header = false;
    if (line.startsWith("diff ") || line.startsWith("index ") || line.startsWith("@@")) header = true;
    else if (line.startsWith("+++ ") && afterMinus) header = true;
    else if (line.startsWith("--- ") && code.startsWith("+++ ", j + 1)) {
      // Only when a hunk follows the pair: `--- x` then `+++ y` could be a removed and an added line.
      const k = code.indexOf("\n", j + 1);
      header = k >= 0 && code.startsWith("@@", k + 1);
    }
    afterMinus = header && line.startsWith("--- ");
    if (header) kind = "h";
    else if (line[0] === "+") cls = "ins";
    else if (line[0] === "-") cls = "del";
    lineClass.push(cls);
    if (cls) { out.push("m", line.slice(0, 1)); out.toks.push({ k: null, t: line.slice(1) }); }
    else out.toks.push({ k: kind, t: line });
    if (!last) out.toks.push({ k: null, t: "\n" });
    if (last) break;
    i = j + 1;
  }
  return { toks: out.toks, lineClass };
}

/** The tokens of some code, or null for plain text and a language not known. The text of the tokens, joined, is the code. */
export function tokenize(word: string, code: string): Tokens | null {
  if (code.length > HL_MAX_BYTES) return null;
  const lang = langOf(word);
  if (lang === "plain") return null;
  if (lang === "diff") return scanDiff(code);
  if (lang === "html") return scanHtml(code);
  return scanGeneric(code, CFG[lang]);
}
