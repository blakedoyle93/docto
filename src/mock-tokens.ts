// Design-token extractor for the mock skill: `node dist/mock-tokens.js <repo-or-folder> [--out tokens.json]`.
// Reads CSS custom properties, the written-out part of a tailwind theme and JSON token files under one folder and
// prints them as JSON, each with the file and line it came from (ready to cite as `repo:path#L12`).
// Deterministic: local files only, no network, no AI, nothing in the folder is run or imported. Same walls as
// cite-check: no `..`, no link followed, secret names never opened (deniedSegment), size caps, single-pass scans.
import { closeSync, constants, fstatSync, ftruncateSync, lstatSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { CMD } from "./brand.js";
import { deniedSegment, inSystemSecrets, pathProblem } from "./cite-shape.js";

/** Marks this command's own output, so a later run does not read it back as a token file. */
export const GENERATOR = `${CMD} mock-tokens`;

export const TOKEN_LIMITS = {
  /** Largest file opened. */
  fileBytes: 1024 * 1024,
  /** Bytes read in one run, all files together. */
  totalBytes: 16 * 1024 * 1024,
  /** Token files opened in one run. */
  files: 400,
  /** Folder entries looked at in one run. */
  entries: 20_000,
  /** Folders below the one given. */
  depth: 10,
  /** Tokens kept from one file, and from one run. */
  tokens: 5000,
  nameChars: 160,
  valueChars: 400,
  scopeChars: 120,
  /** Lines in the skipped list. */
  skipped: 200,
  /** Objects inside each other in a theme or a JSON file. */
  nesting: 12,
} as const;

export interface RawToken { name: string; value: string; scope: string; line: number }
export interface JsonToken { name: string; value: string; type?: string }
export type TokenKind = "color" | "font" | "space" | "radius" | "size" | "shadow" | "other";
export type TokenSource = "css" | "tailwind" | "json";
export interface Token { name: string; value: string; kind: TokenKind; source: TokenSource; file: string; line?: number; scope?: string; cite?: string }
export interface TokensOk {
  ok: true;
  generator: string;
  version: 1;
  /** The folder's own name, never its full path. */
  root: string;
  files: { path: string; source: TokenSource; tokens: number }[];
  tokens: Token[];
  skipped: { path: string; why: string }[];
  /** Values left out because they hold a long unbroken run of characters (a key or an inlined file, not a design value). */
  dropped: number;
  /** True when a cap stopped the run before every file was read. */
  truncated: boolean;
}
export type TokensResult = TokensOk | { ok: false; error: string };

const isSpace = (c: string): boolean => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";
const isDigit = (c: string): boolean => c >= "0" && c <= "9";
const isNameChar = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || isDigit(c) || c === "_" || c === "-" || c > "\u007f";

/** Collapse runs of white space, trim, clip. One pass. */
function tidy(s: string, max: number): string {
  let out = "";
  let gap = false;
  for (let i = 0; i < s.length && out.length < max; i++) {
    const c = s[i] as string;
    if (isSpace(c)) { gap = out.length > 0; continue; }
    if (gap) { out += " "; gap = false; if (out.length >= max) break; }
    out += c;
  }
  return out;
}

const customName = (s: string): boolean => {
  if (s.length < 3 || s.length > TOKEN_LIMITS.nameChars || s[0] !== "-" || s[1] !== "-") return false;
  for (let i = 2; i < s.length; i++) if (!isNameChar(s[i] as string)) return false;
  return true;
};

/**
 * Every custom property (`--name: value`) declared inside a block, with the selector (and at-rules) it sits in and its
 * line; plus the family of each @font-face. One pass over the text, no backtracking. Broken CSS gives fewer tokens,
 * never an error.
 */
export function cssTokens(input: string): RawToken[] { return cssScan(input).tokens; }
/** cssTokens, plus whether the token cap stopped it before the end of the text. */
export function cssScan(input: string): { tokens: RawToken[]; capped: boolean } {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const n = text.length;
  const out: RawToken[] = [];
  const PRE_MAX = 400;
  const LABELS = 6;
  /** Labels of the first few open blocks; deeper blocks are only counted. */
  const labels: string[] = [];
  let depth = 0;
  let pre = "";
  let preLine = 0;
  let colonSeen = false;
  let line = 1;
  let i = 0;
  const add = (c: string): void => {
    if (pre.length === 0) { if (isSpace(c)) return; preLine = line; }
    if (pre.length < PRE_MAX) pre += c;
  };
  const reset = (): void => { pre = ""; colonSeen = false; };
  /** At `/*`: move past the comment. */
  const comment = (): void => {
    i += 2;
    while (i < n && !(text[i] === "*" && text[i + 1] === "/")) { if (text[i] === "\n") line++; i++; }
    i = Math.min(n, i + 2);
  };
  /** At a quote: move past the string. False when it hits a line end first (a bad string). */
  const string = (keep: ((c: string) => void) | null): boolean => {
    const q = text[i] as string;
    keep?.(q);
    i++;
    while (i < n) {
      const c = text[i] as string;
      if (c === "\\") { keep?.(c); if (i + 1 < n) { if (text[i + 1] === "\n") line++; keep?.(text[i + 1] as string); } i += 2; continue; }
      if (c === "\n") return false;
      keep?.(c);
      i++;
      if (c === q) return true;
    }
    return true;
  };
  /** After the colon of a declaration worth keeping: read to the `;` or the block's `}`. Null when the value is broken. */
  const value = (): string | null => {
    let v = "";
    let nest = 0;
    const keep = (c: string): void => { if (v.length < TOKEN_LIMITS.valueChars * 4) v += c; };
    while (i < n) {
      const c = text[i] as string;
      if (c === "/" && text[i + 1] === "*") { comment(); continue; }
      if (c === "\"" || c === "'") { if (!string(keep)) return null; continue; }
      if (c === "\\") { keep(c); if (i + 1 < n) keep(text[i + 1] as string); i += 2; continue; }
      if (c === "(" || c === "[" || c === "{") nest++;
      else if (c === ")" || c === "]") { if (nest > 0) nest--; }
      else if (c === "}") { if (nest === 0) break; nest--; }
      else if (c === ";" && nest === 0) { i++; break; }
      if (c === "\n") line++;
      keep(c);
      i++;
    }
    return tidy(v, TOKEN_LIMITS.valueChars);
  };
  const scope = (): string => tidy(labels.join(" "), TOKEN_LIMITS.scopeChars);

  while (i < n && out.length < TOKEN_LIMITS.tokens) {
    const c = text[i] as string;
    if (c === "/" && text[i + 1] === "*") { comment(); continue; }
    if (c === "\"" || c === "'") { if (!string(add)) reset(); continue; }
    if (c === "\\") { add(c); if (i + 1 < n) add(text[i + 1] as string); i += 2; continue; }
    if (c === "\n") line++;
    if (c === "{") {
      if (depth < LABELS) labels.push(tidy(pre, TOKEN_LIMITS.scopeChars));
      depth++;
      reset();
      i++;
      continue;
    }
    if (c === "}") {
      if (depth > 0) { depth--; if (depth < labels.length) labels.pop(); }
      reset();
      i++;
      continue;
    }
    if (c === ";") { reset(); i++; continue; }
    if (c === ":" && !colonSeen && depth > 0) {
      colonSeen = true;
      const name = pre.trim();
      const face = name.toLowerCase() === "font-family" && depth <= LABELS && (labels[depth - 1] ?? "").toLowerCase().startsWith("@font-face");
      if (customName(name) || face) {
        const at = preLine;
        i++;
        const v = value();
        if (v !== null) out.push({ name: face ? "@font-face" : name, value: v, scope: scope(), line: at });
        reset();
        continue;
      }
    }
    add(c);
    i++;
  }
  return { tokens: out, capped: i < n };
}

/** Theme keys worth a mock's while, and what kind of token each holds. */
const THEME_KEYS: Record<string, TokenKind> = { colors: "color", fontFamily: "font", fontSize: "font", fontWeight: "font", lineHeight: "font", letterSpacing: "font", spacing: "space", borderRadius: "radius", boxShadow: "shadow", screens: "size" };

interface Lexeme { t: "str" | "id" | "num" | "p" | "x" | "end"; v: string; line: number }

/**
 * The colours, fonts, spacing, radius, shadows and screens a tailwind config writes out as literals under `theme` and
 * `theme.extend`. The file is read as text and never run: a value that is computed (a call, a spread, a template with
 * `${}`) is left out. One pass.
 */
export function tailwindTokens(text: string): RawToken[] { return tailwindScan(text).tokens; }
/** tailwindTokens, plus whether the token cap cut the theme short. */
export function tailwindScan(text: string): { tokens: RawToken[]; capped: boolean } {
  const n = text.length;
  const out: RawToken[] = [];
  let capped = false;
  let i = 0;
  let line = 1;
  const lex = (): Lexeme => {
    for (;;) {
      while (i < n && isSpace(text[i] as string)) { if (text[i] === "\n") line++; i++; }
      if (i >= n) return { t: "end", v: "", line };
      if (text[i] === "/" && text[i + 1] === "/") { while (i < n && text[i] !== "\n") i++; continue; }
      if (text[i] === "/" && text[i + 1] === "*") {
        i += 2;
        while (i < n && !(text[i] === "*" && text[i + 1] === "/")) { if (text[i] === "\n") line++; i++; }
        i = Math.min(n, i + 2);
        continue;
      }
      break;
    }
    const at = line;
    const c = text[i] as string;
    if (c === "\"" || c === "'" || c === "`") {
      let v = "";
      let computed = false;
      i++;
      while (i < n && text[i] !== c) {
        let ch = text[i] as string;
        if (ch === "\\" && i + 1 < n) { i++; ch = text[i] as string; }
        else if (c === "`" && ch === "$" && text[i + 1] === "{") computed = true;
        else if (ch === "\n" && c !== "`") break;
        if (ch === "\n") line++;
        if (v.length < TOKEN_LIMITS.valueChars) v += ch;
        i++;
      }
      if (i < n && text[i] === c) i++;
      return { t: computed ? "x" : "str", v, line: at };
    }
    if (isDigit(c)) {
      let v = "";
      while (i < n && (isDigit(text[i] as string) || text[i] === ".") && v.length < 40) v += text[i++];
      return { t: "num", v, line: at };
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || c === "$") {
      const from = i;
      while (i < n && (isNameChar(text[i] as string) && text[i] !== "-" || text[i] === "$")) i++;
      return { t: "id", v: i - from > 80 ? "" : text.slice(from, i), line: at };
    }
    i++;
    return { t: "{}[]():,".includes(c) ? "p" : "x", v: c, line: at };
  };
  let held: Lexeme | null = null;
  const next = (): Lexeme => { if (held) { const h = held; held = null; return h; } return lex(); };
  const peek = (): Lexeme => (held ??= lex());
  const opens = (l: Lexeme): boolean => l.t === "p" && (l.v === "{" || l.v === "[" || l.v === "(");
  const closes = (l: Lexeme): boolean => l.t === "p" && (l.v === "}" || l.v === "]" || l.v === ")");
  /** Move past the rest of one value: to just after its comma, or to (not past) the bracket that closes its parent. */
  const skipValue = (): void => {
    let nest = 0;
    for (;;) {
      const l = peek();
      if (l.t === "end") return;
      if (opens(l)) nest++;
      else if (closes(l)) { if (nest === 0) return; nest--; }
      else if (l.t === "p" && l.v === "," && nest === 0) { next(); return; }
      next();
    }
  };
  const ends = (l: Lexeme): boolean => l.t === "end" || (l.t === "p" && (l.v === "," || l.v === "}" || l.v === "]"));
  const emit = (path: string[], v: string, at: number, scope: string): void => {
    const parts = path[path.length - 1] === "DEFAULT" && path.length > 1 ? path.slice(0, -1) : path;
    if (out.length < TOKEN_LIMITS.tokens) out.push({ name: parts.join(".").slice(0, TOKEN_LIMITS.nameChars), value: tidy(v, TOKEN_LIMITS.valueChars), scope, line: at });
    else capped = true;
  };
  /** Just after `[`: the literal strings and numbers at the top of the list. Leaves the stream after the `]`. */
  const list = (): string[] => {
    const items: string[] = [];
    for (;;) {
      const l = peek();
      if (l.t === "end") return items;
      if (l.t === "p" && l.v === "]") { next(); return items; }
      if (closes(l)) return items;
      if (l.t === "str" || l.t === "num") {
        next();
        if (ends(peek())) { if (items.length < 20) items.push(l.v); if (peek().v === ",") next(); continue; }
      }
      skipValue();
    }
  };
  /** Just after `{`. `path` is empty at the theme itself. Leaves the stream after the matching `}`. */
  const object = (path: string[], scope: string, depth: number): void => {
    for (;;) {
      const k = next();
      if (k.t === "end") return;
      if (k.t === "p" && k.v === "}") return;
      if (k.t === "p" && k.v === ",") continue;
      if (closes(k)) { held = k; return; }
      const colon = peek();
      if (!(k.t === "str" || k.t === "id" || k.t === "num") || !(colon.t === "p" && colon.v === ":")) { if (opens(k)) held = k; skipValue(); continue; }
      next();
      const v = peek();
      const top = path.length === 0;
      if (top && k.v === "extend" && v.t === "p" && v.v === "{" && scope === "theme") { next(); object([], "theme.extend", depth + 1); continue; }
      if (top && !Object.hasOwn(THEME_KEYS, k.v)) { skipValue(); continue; }
      const here = [...path, k.v];
      if (v.t === "p" && v.v === "{" && depth < TOKEN_LIMITS.nesting) { next(); object(here, scope, depth + 1); continue; }
      if (v.t === "p" && v.v === "[") {
        next();
        const items = list();
        if (items.length) emit(here, here[0] === "fontSize" ? (items[0] as string) : items.join(", "), v.line, scope);
        if (peek().v === ",") next();
        continue;
      }
      if (!top && (v.t === "str" || v.t === "num")) {
        next();
        if (ends(peek())) { emit(here, v.v, v.line, scope); continue; }
      }
      skipValue();
    }
  };
  for (;;) {
    const l = next();
    if (l.t === "end") return { tokens: out, capped };
    if (l.t !== "id" && l.t !== "str") continue;
    if (l.v !== "theme") continue;
    const colon = peek();
    if (!(colon.t === "p" && colon.v === ":")) continue;
    next();
    const open = peek();
    if (!(open.t === "p" && open.v === "{")) continue;
    next();
    object([], "theme", 0);
    return { tokens: out, capped };
  }
}

const NAMED_COLORS_HAS = (v: string): boolean => v.length < 20 && NAMED_COLORS.has(v.toLowerCase());
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const COLOR_FN = ["rgb(", "rgba(", "hsl(", "hsla(", "oklch(", "oklab(", "lab(", "lch(", "hwb(", "color(", "color-mix("];
const isColor = (v: string): boolean => HEX.test(v) || COLOR_FN.some((f) => v.toLowerCase().startsWith(f)) || NAMED_COLORS_HAS(v);
const DIMENSION = /^-?(?:\d{1,12}(?:\.\d{1,12})?|\.\d{1,12})(?:px|rem|em|%|vh|vw|dvh|svh|pt|ms|s|ch|deg|fr)?$/;
const ALIAS = /^\{[\w.$-]{1,160}\}$/;

/** A character that can redraw a terminal, reorder text or hide: C0 and C1 controls, bidi marks, zero-width marks, line separators. */
export function oddChar(c: number): boolean {
  return c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
}
const hasOdd = (s: string): boolean => { for (let i = 0; i < s.length; i++) if (oddChar(s.charCodeAt(i))) return true; return false; };

const FUNCS = new Set(["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color", "color-mix", "var", "calc", "min", "max", "clamp", "minmax", "env", "cubic-bezier", "steps", "linear", "linear-gradient", "radial-gradient", "conic-gradient", "repeating-linear-gradient", "drop-shadow"]);
const NAMED_COLORS = new Set(["transparent", "currentcolor", "black", "white", "red", "green", "blue", "gray", "grey", "yellow", "orange", "purple", "pink", "brown", "cyan", "magenta", "navy", "teal", "silver", "gold", "maroon", "olive", "lime", "aqua", "fuchsia", "beige", "ivory", "coral", "salmon", "tan", "khaki", "indigo", "violet", "crimson"]);
const KEYWORDS = new Set([...NAMED_COLORS, "none", "auto", "inherit", "initial", "unset", "normal", "bold", "bolder", "lighter", "italic", "solid", "dashed", "dotted", "double", "inset", "ease", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end", "uppercase", "lowercase", "capitalize", "hidden", "visible", "infinite", "thin", "medium", "thick", "to", "at", "in", "from", "top", "right", "bottom", "left", "center", "srgb", "!important"]);
const NUMBER = /^[+-]?(?:\d{1,12}(?:\.\d{0,12})?|\.\d{1,12})(?:px|rem|em|ex|ch|vh|vw|vmin|vmax|dvh|svh|lvh|dvw|svw|lvw|cqw|cqh|pt|pc|in|cm|mm|ms|s|deg|rad|turn|fr|dpi|dppx|x|%)?$/i;
const FAMILY = /^[A-Za-z][A-Za-z-]{0,39}$/;
/** The start of a well-known key or token, at the start of a word. */
const KEY_START = ["sk_", "pk_", "rk_", "ghp_", "gho_", "ghs_", "ghu_", "github_pat_", "xox", "akia", "asia", "eyj", "aiza", "glpat", "bearer", "basic "];
const BANNED = ["<", ">", "\\", "@", "://", "javascript:", "{", "}", ";", "`", "$", "url(", "expression("];

/**
 * Does this read as a design value and nothing else: a colour, a number with or without a unit, a known CSS function
 * (var, calc, rgb, a gradient, an easing) with balanced brackets, a CSS keyword, or (when `font` is true) a list of
 * plain family names? Everything else is refused: a link, a `user:pass@host`, a known key prefix, a long unbroken run,
 * a control or bidi character, anything that could close a style block (`<`, `;`, `}`, a backslash, `url(`, `@import`).
 * A token file is copied into docs and prompts, so what is not plainly a design value is left out. One pass.
 */
export function designValue(value: string, font: boolean): boolean {
  if (value.length === 0 || value.length > TOKEN_LIMITS.valueChars || hasOdd(value) || longRun(value)) return false;
  const low = value.toLowerCase();
  if (BANNED.some((b) => low.includes(b))) return false;
  for (const k of KEY_START) {
    for (let at = low.indexOf(k); at >= 0; at = low.indexOf(k, at + 1)) {
      const before = at === 0 ? " " : (low[at - 1] as string);
      if (!((before >= "a" && before <= "z") || isDigit(before))) return false;
    }
  }
  const word = (w: string): boolean => w === "" || HEX.test(w) || NUMBER.test(w) || KEYWORDS.has(w.toLowerCase()) || (font && FAMILY.test(w));
  let depth = 0;
  let w = "";
  let words = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i] as string;
    if (c === "\"" || c === "'") {
      if (!font || depth > 0 || w !== "") return false;
      const end = value.indexOf(c, i + 1);
      if (end < 0 || end - i > 60) return false;
      for (let k = i + 1; k < end; k++) { const q = value[k] as string; if (!(isNameChar(q) && q <= "z") && q !== " ") return false; }
      i = end;
      continue;
    }
    if (c === "(") {
      if (depth === 0) { if (!FUNCS.has(w.toLowerCase())) return false; w = ""; }
      depth++;
      continue;
    }
    if (c === ")") { if (--depth < 0) return false; continue; }
    if (depth > 0) {
      if (!(isNameChar(c) && c <= "z") && !" .,%+*/#".includes(c)) return false;
      continue;
    }
    if (c === " " || c === "," || c === "/") { if (!word(w) || ++words > 40) return false; w = ""; continue; }
    if (!(isNameChar(c) && c <= "z") && !".%+#!".includes(c)) return false;
    w += c;
  }
  return depth === 0 && word(w);
}

/** What a value is for, from its value first (a colour is a colour) and then its name. */
export function tokenKind(name: string, value: string): TokenKind {
  if (isColor(value)) return "color";
  const low = name.toLowerCase();
  const has = (...w: string[]): boolean => w.some((x) => low.includes(x));
  if (has("shadow", "elevation")) return "shadow";
  if (has("font", "family", "typeface")) return "font";
  if (has("radius", "rounded")) return "radius";
  if (has("space", "spacing", "gap", "gutter", "padding", "margin", "inset")) return "space";
  if (has("z-", "zindex", "ease", "duration", "transition", "opacity")) return "other";
  if (has("height", "width", "size", "screen", "breakpoint")) return "size";
  return "other";
}

const CRED_WORDS = new Set(["token", "key", "apikey", "auth", "oauth", "authorization", "dsn", "secret", "password", "passwd", "pwd", "bearer", "credential", "credentials", "cookie", "session"]);
/** A key any of whose words (split at _ - . space and camelCase humps) names a login: accessToken, api_key, sentry-dsn, auth. `tokens` and `keyboard` are not. */
function credentialKey(k: string): boolean {
  if (k.length > 80) return false;
  let word = "";
  let prev = "";
  for (const c of `${k} `) {
    const upper = c >= "A" && c <= "Z";
    const letter = upper || (c >= "a" && c <= "z");
    if (!letter || (upper && prev >= "a" && prev <= "z")) {
      if (CRED_WORDS.has(word)) return true;
      word = "";
    }
    if (letter) word += c.toLowerCase();
    prev = c;
  }
  return false;
}
const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Tokens in a JSON file: W3C design tokens (`$value`, `$type`), style-dictionary (`value`, `type`) and plain nested
 * values that read as a design value (a colour, a length, a number, a font). `"invalid"` for text that is not JSON,
 * `"credentials"` for a file with a key such as access_token or client_secret anywhere in it: that is somebody's login,
 * not a palette, and nothing from it is returned.
 */
export function jsonTokens(text: string): JsonToken[] | "invalid" | "credentials" | "own" { const r = jsonScan(text); return typeof r === "string" ? r : r.tokens; }
/** jsonTokens, plus whether the token cap cut the file short. */
export function jsonScan(text: string): { tokens: JsonToken[]; capped: boolean } | "invalid" | "credentials" | "own" {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return "invalid"; }
  if (!plain(data)) return { tokens: [], capped: false };
  if (data["generator"] === GENERATOR) return "own";
  let capped = false;
  // Every key, however deep, before anything is kept. Own stack: depth is the file's to choose.
  const todo: unknown[] = [data];
  let seen = 0;
  while (todo.length) {
    const node = todo.pop();
    if (++seen > 200_000) return "invalid";
    if (Array.isArray(node)) { for (const x of node) if (typeof x === "object" && x !== null) todo.push(x); continue; }
    if (!plain(node)) continue;
    for (const k of Object.keys(node)) {
      if (credentialKey(k)) return "credentials";
      const v = node[k];
      if (typeof v === "object" && v !== null) todo.push(v);
    }
  }
  const out: JsonToken[] = [];
  const text1 = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : null);
  const designLike = (path: string[], v: string): boolean => v.length <= 200 && (isColor(v) || DIMENSION.test(v) || ALIAS.test(v) || v.startsWith("var(--") || path.some((p) => p.length < 60 && p.toLowerCase().includes("font")));
  const walk = (node: Record<string, unknown>, path: string[], depth: number): void => {
    for (const k of Object.keys(node)) {
      if (out.length >= TOKEN_LIMITS.tokens) { capped = true; return; }
      if (k.startsWith("$")) continue;
      const v = node[k];
      const here = [...path, k];
      const name = here.join(".").slice(0, TOKEN_LIMITS.nameChars);
      if (plain(v)) {
        const key = Object.hasOwn(v, "$value") ? "$value" : Object.hasOwn(v, "value") && !plain(v["value"]) ? "value" : Object.hasOwn(v, "value") && typeof v["type"] === "string" ? "value" : null;
        if (key) {
          const raw = v[key];
          const type = v[key === "$value" ? "$type" : "type"];
          const typed = typeof type === "string" && type.length <= 40 ? { type } : {};
          // A composite value (typography, shadow) is its parts, one token each.
          const parts: [string, unknown][] = plain(raw) ? Object.keys(raw).slice(0, 20).map((pk) => [`${name}.${pk}`.slice(0, TOKEN_LIMITS.nameChars), raw[pk]]) : [[name, raw]];
          for (const [pn, pv] of parts) {
            const val = text1(pv);
            if (val !== null && out.length < TOKEN_LIMITS.tokens) out.push({ name: pn, value: val.slice(0, TOKEN_LIMITS.valueChars), ...typed });
          }
        } else if (depth < TOKEN_LIMITS.nesting) walk(v, here, depth + 1);
        continue;
      }
      const val = text1(v);
      if (val !== null && (typeof v === "number" || designLike(here, val))) out.push({ name, value: val.slice(0, TOKEN_LIMITS.valueChars) });
    }
  };
  walk(data, [], 0);
  return { tokens: out, capped };
}

const JSON_TYPES: Record<string, TokenKind> = { color: "color", fontfamily: "font", fontweight: "font", fontsize: "font", typography: "font", shadow: "shadow", boxshadow: "shadow", borderradius: "radius", spacing: "space" };

const SKIP_DIRS = new Set(["node_modules", "bower_components", "vendor", "dist", "build", "out", "coverage"]);
/** Folder names that say what is in them. */
const SECRET_DIRS = new Set(["secrets", "secret", "private", "certs", "keys"]);
const CSS_ENDS = [".css", ".pcss", ".scss", ".less"];
const TAILWIND = new Set(["js", "cjs", "mjs", "ts", "cts", "mts"].map((e) => `tailwind.config.${e}`));
const TOKEN_DIRS = new Set(["tokens", "design-tokens", "design-system", "style-dictionary"]);

function sourceOf(name: string, parent: string): TokenSource | null {
  const low = name.toLowerCase();
  if (TAILWIND.has(low)) return "tailwind";
  if (CSS_ENDS.some((e) => low.endsWith(e))) return "css";
  if (low.endsWith(".json") && (low.includes("token") || low === "theme.json" || TOKEN_DIRS.has(parent.toLowerCase()))) return "json";
  return null;
}

const inside = (child: string, parent: string): boolean => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);
const dotDot = (p: string): boolean => p.split(/[\\/]/).includes("..");

/** A long unbroken run of key-like characters: a secret or an inlined file, never a design value. */
function longRun(v: string): boolean {
  let run = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i] as string;
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || isDigit(c) || c === "+" || c === "/" || c === "_" || c === "=" || c === "-") { if (++run >= 40) return true; }
    else run = 0;
  }
  return false;
}

/** The real folder to read, or why not. Same refusals as a repo named by hand for cite-check. */
function safeRoot(arg: string, cwd: string): { ok: true; root: string } | { ok: false; error: string } {
  const no = (error: string): { ok: false; error: string } => ({ ok: false, error });
  if (arg === "" || arg.includes("\u0000")) return no("give a folder to read");
  if (arg.length > 1000) return no("the folder path is too long");
  if (dotDot(arg)) return no("the folder path must not hold ..: give the folder itself");
  let root: string;
  try {
    root = realpathSync(isAbsolute(arg) ? arg : resolve(cwd, arg));
    if (!statSync(root).isDirectory()) return no("that is a file, not a folder");
  } catch { return no("that folder does not exist or cannot be read"); }
  let home: string | undefined;
  try { home = realpathSync(homedir()); } catch { home = undefined; }
  if (dirname(root) === root) return no("that is the whole disk: give the product's folder");
  if (home !== undefined && inside(home, root)) return no("that is the home folder or a folder above it: give the product's folder");
  const above = home !== undefined && inside(root, home) ? relative(home, root).split(sep) : root.split(sep);
  if (inSystemSecrets(root) || above.some(deniedSegment)) return no("that folder holds secrets or internals, or sits inside one that does: not read");
  return { ok: true, root };
}

/** One regular file below the root, as text. Never follows a link, never opens a pipe or a device, never reads past the cap. */
function readSafe(root: string, real: string): { ok: true; text: string; bytes: number } | { ok: false; why: string } {
  let fd: number | undefined;
  try {
    if (realpathSync(real) !== real || !inside(real, root)) return { ok: false, why: "link" };
    const before = lstatSync(real);
    if (!before.isFile()) return { ok: false, why: "not a regular file" };
    // A second name for the file may be outside the folder: the file could be anything.
    if (before.nlink > 1) return { ok: false, why: "hard link" };
    if (before.size > TOKEN_LIMITS.fileBytes) return { ok: false, why: "too big" };
    fd = openSync(real, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
    const st = fstatSync(fd);
    if (!st.isFile() || st.dev !== before.dev || st.ino !== before.ino || st.nlink > 1) return { ok: false, why: "changed while it was read" };
    if (st.size > TOKEN_LIMITS.fileBytes) return { ok: false, why: "too big" };
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) { const k = readSync(fd, buf, got, st.size - got, got); if (k <= 0) break; got += k; }
    if (buf.subarray(0, got).includes(0)) return { ok: false, why: "not text" };
    return { ok: true, text: buf.subarray(0, got).toString("utf8"), bytes: got };
  } catch {
    return { ok: false, why: "could not be read" };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Read every token file under one folder. Sorted walk, so the same folder gives the same answer. */
export function extractTokens(arg: string, opts: { cwd?: string; maxFiles?: number } = {}): TokensResult {
  const r = safeRoot(arg, opts.cwd ?? process.cwd());
  if (!r.ok) return r;
  const root = r.root;
  const maxFiles = Math.min(opts.maxFiles ?? TOKEN_LIMITS.files, TOKEN_LIMITS.files);
  const res: TokensOk = { ok: true, generator: GENERATOR, version: 1, root: basename(root), files: [], tokens: [], skipped: [], dropped: 0, truncated: false };
  const skip = (path: string, why: string): void => { if (res.skipped.length < TOKEN_LIMITS.skipped) res.skipped.push({ path, why }); };
  let entries = 0;
  let bytes = 0;
  // Own stack, pushed in reverse so folders come out in name order. Each item: real folder, its path inside the root, its depth.
  const todo: [string, string, number][] = [[root, "", 0]];
  while (todo.length && !res.truncated) {
    const [dir, rel, depth] = todo.pop() as [string, string, number];
    let list: { name: string; link: boolean; dir: boolean; file: boolean }[];
    try { list = readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, link: e.isSymbolicLink(), dir: e.isDirectory(), file: e.isFile() })); } catch { skip(rel || ".", "could not be read"); continue; }
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const dirs: [string, string, number][] = [];
    for (const e of list) {
      if (++entries > TOKEN_LIMITS.entries) { res.truncated = true; break; }
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (hasOdd(e.name) || e.name.includes("<") || e.name.includes(">")) { skip(clean(path), "odd name"); continue; }
      if (e.link) { skip(path, "link"); continue; }
      if (e.dir) {
        if (deniedSegment(e.name) || SECRET_DIRS.has(e.name.toLowerCase()) || inSystemSecrets(dir + sep + e.name)) skip(path, "secret name");
        else if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
        else if (depth >= TOKEN_LIMITS.depth) skip(path, "too deep");
        else dirs.push([dir + sep + e.name, path, depth + 1]);
        continue;
      }
      if (!e.file) continue;
      const source = sourceOf(e.name, basename(dir));
      if (!source) continue;
      if (deniedSegment(e.name)) { skip(path, "secret name"); continue; }
      if (res.files.length >= maxFiles || bytes >= TOKEN_LIMITS.totalBytes || res.tokens.length >= TOKEN_LIMITS.tokens) { res.truncated = true; break; }
      const got = readSafe(root, dir + sep + e.name);
      if (!got.ok) { skip(path, got.why); continue; }
      bytes += got.bytes;
      const citable = pathProblem(path) === null;
      let scan: { tokens: { name: string; value: string; scope?: string; line?: number; type?: string }[]; capped: boolean };
      if (source === "css") scan = cssScan(got.text);
      else if (source === "tailwind") scan = tailwindScan(got.text);
      else {
        const j = jsonScan(got.text);
        if (typeof j === "string") { skip(path, j === "credentials" ? "looks like credentials" : j === "own" ? "written by this command" : "not valid JSON"); continue; }
        scan = j;
      }
      const found = scan.tokens;
      if (scan.capped) res.truncated = true;
      let kept = 0;
      for (const t of found) {
        if (res.tokens.length >= TOKEN_LIMITS.tokens) { res.truncated = true; break; }
        const root0 = t.name.split(".")[0] as string;
        const typed = t.type !== undefined ? JSON_TYPES[t.type.toLowerCase()] : undefined;
        // The kind comes from the value where the value says (a colour is a colour); a key that says "colors" over a value that is not one says nothing.
        const byKey: TokenKind = source === "tailwind" ? (THEME_KEYS[root0] ?? "other") : t.name === "@font-face" ? "font" : (typed ?? tokenKind(t.name, t.value));
        const kind: TokenKind = isColor(t.value) ? "color" : byKey === "color" ? "other" : byKey;
        if (!designValue(t.value, kind === "font") || longRun(t.name) || hasOdd(t.name) || t.name.includes("<") || t.name.includes(">")) { res.dropped++; continue; }
        const scope = t.scope ? clean(t.scope).replace(/[<>]/g, "?") : "";
        res.tokens.push({ name: t.name, value: t.value, kind, source, file: path, ...(t.line !== undefined ? { line: t.line } : {}), ...(scope ? { scope } : {}), ...(citable ? { cite: t.line !== undefined ? `${path}#L${t.line}` : path } : {}) });
        kept++;
      }
      res.files.push({ path, source, tokens: kept });
    }
    for (let k = dirs.length - 1; k >= 0; k--) todo.push(dirs[k] as [string, string, number]);
  }
  return res;
}

function clean(s: string): string { return [...s.slice(0, 300)].map((ch) => (oddChar(ch.charCodeAt(0)) ? "?" : ch)).join(""); }

/** Where --out may go: a .json file that is not a link, not a secret name, in a folder that exists and is not the folder being read. */
function safeOut(arg: string, cwd: string, readRoot: string): { ok: true; path: string; fresh: boolean } | { ok: false; error: string } {
  const no = (error: string): { ok: false; error: string } => ({ ok: false, error });
  if (arg === "" || arg.includes("\u0000") || dotDot(arg)) return no("--out must be a file path with no ..");
  const abs = isAbsolute(arg) ? arg : resolve(cwd, arg);
  const name = basename(abs);
  if (!name.toLowerCase().endsWith(".json")) return no("--out must end in .json");
  if (deniedSegment(name)) return no("--out names a secret or credentials file: not written");
  let parent: string;
  try { parent = realpathSync(dirname(abs)); } catch { return no("--out is in a folder that does not exist"); }
  if (inSystemSecrets(parent) || parent.split(sep).some(deniedSegment)) return no("--out is in a folder that holds secrets or internals: not written");
  if (inside(parent, readRoot)) return no("--out is inside the folder being read: write it beside the doc instead (nothing is ever written into the folder that is read)");
  const path = parent + sep + name;
  let st: ReturnType<typeof lstatSync> | undefined;
  try { st = lstatSync(path); } catch { return { ok: true, path, fresh: true }; }
  if (!st.isFile()) return no("--out is a link or a folder: not written");
  if (st.nlink > 1) return no("--out has a second name (a hard link): not written");
  // Only this command's own earlier output is replaced: any other file there is somebody's.
  const own = st.size <= 64 * 1024 * 1024 && (() => { try { const j: unknown = JSON.parse(readFileSync(path, "utf8")); return plain(j) && j["generator"] === GENERATOR; } catch { return false; } })();
  if (!own) return no("--out is a file that was not written by this command: not overwritten. Give another name, or remove it yourself");
  return { ok: true, path, fresh: false };
}

export function mockTokensCmd(args: string[], out: (s: string) => void = (s) => process.stdout.write(s), err: (s: string) => void = (s) => process.stderr.write(s), cwd: string = process.cwd()): number {
  const usage = "usage: node dist/mock-tokens.js <repo-or-folder> [--out tokens.json]\n  Prints the design tokens found under a folder as JSON: CSS custom properties, a tailwind theme's written-out\n  colours, fonts, spacing, radius, shadows and screens, and JSON token files. Read-only, local, runs nothing.\n";
  let folder: string | undefined;
  let outArg: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--help" || a === "-h") { out(usage); return 0; }
    if (a === "--out") {
      const v = args[++i];
      if (v === undefined || v.startsWith("--")) { err(`--out needs a file\n${usage}`); return 1; }
      outArg = v;
    } else if (a.startsWith("--")) { err(`unknown flag ${clean(a).slice(0, 40)}\n${usage}`); return 1; }
    else if (folder === undefined) folder = a;
    else { err(`one folder at a time\n${usage}`); return 1; }
  }
  if (folder === undefined) { err(usage); return 1; }
  const res = extractTokens(folder, { cwd });
  if (!res.ok) { err(`Cannot read ${clean(folder)}: ${res.error}\n`); return 1; }
  // Belt and braces: nothing odd is kept above, and anything that still got here is written as an escape, never raw.
  const json = `${[...JSON.stringify(res, null, 2)].map((ch) => (ch !== "\n" && oddChar(ch.charCodeAt(0)) ? `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}` : ch)).join("")}\n`;
  if (outArg !== undefined) {
    const safe = safeRoot(folder, cwd);
    const where = safeOut(outArg, cwd, safe.ok ? safe.root : "");
    if (!where.ok) { err(`${where.error}\n`); return 1; }
    let fd: number | undefined;
    try {
      // A new file is made only if nothing is there (not even a dangling link); an old one is opened without making or following anything, checked, then emptied.
      fd = openSync(where.path, constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0) | (where.fresh ? constants.O_CREAT | constants.O_EXCL : 0), 0o644);
      const st = fstatSync(fd);
      if (!st.isFile() || st.nlink > 1) throw new Error("not a plain file");
      if (!where.fresh) ftruncateSync(fd, 0);
      writeSync(fd, json, 0);
    } catch { err(`could not write ${clean(outArg)}\n`); return 1; }
    finally { if (fd !== undefined) closeSync(fd); }
  } else out(json);
  const n = res.tokens.length;
  const f = res.files.length;
  err(`${n} token${n === 1 ? "" : "s"} from ${f} file${f === 1 ? "" : "s"}${res.skipped.length ? `, ${res.skipped.length} skipped` : ""}${res.dropped ? `, ${res.dropped} value${res.dropped === 1 ? "" : "s"} left out (not a design value)` : ""}${res.truncated ? ", stopped at a limit: not everything was read" : ""}\n`);
  return 0;
}

// Run as a file (`node dist/mock-tokens.js ...`). Not wired into the docto command yet: see docs/PLAN.md.
const self = (() => { try { return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (self) process.exitCode = mockTokensCmd(process.argv.slice(2));
