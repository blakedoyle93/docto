// Pure ask-flow logic. The viewer embeds the compiled functions with Function.prototype.toString(),
// so every function here must be self-contained: no imports, no references to module-level values.

export interface Segment {
  text: string;
  block: unknown;
}
export interface Domain {
  text: string;
  starts: number[];
}
export interface Anchor {
  recordId: string;
  quote: string;
  prefix: string;
  suffix: string;
  scope: "term" | "passage" | "record";
  recordHash: string;
  /** Key of the element of the record the ask points at (a chart bar, a flow box). Absent on a text or whole-record ask. */
  element?: string;
}
export interface AskRequest {
  kind: string;
  anchor: Anchor;
  text: string;
  lens: string;
  reader: string;
  /** A comment that is a remark, not a request. Sent only when true. */
  fyi?: boolean;
}

export function collapseWs(s: string): string {
  return s.replace(/\s+/g, " ");
}

export function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** term: 1 to 3 words, passage: longer, record: no quote. */
export function scopeOf(quote: string): "term" | "passage" | "record" {
  const n = wordCount(quote);
  return n === 0 ? "record" : n <= 3 ? "term" : "passage";
}

export interface AskKind {
  id: string;
  label: string;
  /** Stub: saved as a queued review item, no handler yet. Offered in More. */
  stub: boolean;
  /** Offered in the pill itself. */
  pill?: boolean;
  /** Shortcut key while the pill is showing. */
  key?: string;
  /** Needs the reader's own words before saving (opens the text box). */
  text?: boolean;
  /** Pill label at term scope (1 to 3 words). */
  termLabel?: string;
  /** Kind to send instead when the selection is longer than a term. */
  longer?: string;
}

/**
 * The one list of ask kinds. The popup, shortcuts and labels are built from it.
 * Add a kind here and it appears; the server accepts any well-formed kind.
 */
export const ASK_KINDS: AskKind[] = [
  { id: "clarify", label: "Explain", stub: false, pill: true, key: "e", termLabel: "Explain term", longer: "simplify" },
  { id: "simplify", label: "Simplify", stub: false },
  { id: "visualise", label: "Diagram", stub: false, pill: true, key: "d" },
  { id: "evidence", label: "Evidence", stub: false, pill: true, key: "v" },
  { id: "comment", label: "Comment", stub: true, pill: true, key: "c", text: true },
  { id: "research", label: "Research further", stub: true },
  { id: "audit", label: "Check against the code", stub: true },
  { id: "design", label: "Sketch it", stub: true },
];

/** Kind to send for a picked id. A kind with `longer` switches to it past term scope. "ask" is free text. */
export function kindFor(slot: string, scope: string): string {
  if (slot === "ask") return "clarify";
  const k = ASK_KINDS.find((x) => x.id === slot);
  if (k && k.longer && scope !== "term") return k.longer;
  return slot;
}

/** Joins text segments, inserting a newline where the block changes, and records each segment start. */
export function buildDomain(segs: Segment[]): Domain {
  let text = "";
  const starts: number[] = [];
  let prev: unknown = null;
  for (const s of segs) {
    if (prev !== null && s.block !== prev) text += "\n";
    starts.push(text.length);
    text += s.text;
    prev = s.block;
  }
  return { text, starts };
}

/** Collapses whitespace runs to one space. map[i] is the original index of normalised char i. */
export function normalize(text: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let inWs = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (/\s/.test(ch)) {
      if (!inWs) {
        norm += " ";
        map.push(i);
        inWs = true;
      }
    } else {
      norm += ch;
      map.push(i);
      inWs = false;
    }
  }
  map.push(text.length);
  return { norm, map };
}

/** Quote, prefix and suffix for the selection text.slice(s, e). Quote is capped at 280 characters. */
export function captureAnchor(
  text: string,
  s: number,
  e: number,
): { quote: string; prefix: string; suffix: string } {
  while (s < e && /\s/.test(text.charAt(s))) s++;
  while (e > s && /\s/.test(text.charAt(e - 1))) e--;
  let quote = collapseWs(text.slice(s, e));
  let truncated = false;
  if (quote.length > 280) {
    quote = quote.slice(0, 280).trimEnd();
    truncated = true;
  }
  const prefix = collapseWs(text.slice(Math.max(0, s - 64), s)).slice(-32);
  const suffix = truncated ? "" : collapseWs(text.slice(e, e + 64)).slice(0, 32);
  return { quote, prefix, suffix };
}

/** Finds the quote in the domain text. Among repeats the one whose neighbours match prefix and suffix wins. */
export function locateQuote(
  text: string,
  quote: string,
  prefix: string,
  suffix: string,
): { start: number; end: number } | null {
  const q = collapseWs(quote).trim();
  if (!q) return null;
  const { norm, map } = normalize(text);
  let best = -1;
  let bestScore = -1;
  let from = 0;
  for (;;) {
    const i = norm.indexOf(q, from);
    if (i < 0) break;
    let score = 0;
    if (prefix && norm.slice(0, i).endsWith(prefix)) score++;
    if (suffix && norm.slice(i + q.length).startsWith(suffix)) score++;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
    from = i + 1;
  }
  if (best < 0) return null;
  return { start: map[best] as number, end: (map[best + q.length - 1] as number) + 1 };
}

/** A selection that runs past its record is clamped to the record's own text. */
export function clampOffsets(s: number, e: number, len: number): { s: number; e: number } {
  const cs = Math.min(Math.max(s, 0), len);
  const ce = Math.min(Math.max(e, cs), len);
  return { s: cs, e: ce };
}

/** Outdated when the quote is gone or the record's source hash changed since the ask. */
export function isOutdated(text: string, anchor: Anchor, currentHash: string): boolean {
  if (anchor.quote && locateQuote(text, anchor.quote, anchor.prefix, anchor.suffix) === null) return true;
  return Boolean(anchor.recordHash && currentHash && anchor.recordHash !== currentHash);
}

export function buildRequest(p: {
  slot: string;
  recordId: string;
  recordHash: string;
  quote: string;
  prefix: string;
  suffix: string;
  text: string;
  lens: string;
  reader: string;
  element?: string;
  fyi?: boolean;
}): AskRequest {
  const scope = scopeOf(p.quote);
  const anchor: Anchor = { recordId: p.recordId, quote: p.quote, prefix: p.prefix, suffix: p.suffix, scope, recordHash: p.recordHash };
  if (p.element) anchor.element = p.element;
  return {
    kind: kindFor(p.slot, scope),
    anchor,
    text: p.text,
    lens: p.lens,
    reader: p.reader,
    ...(p.fyi === true ? { fyi: true } : {}),
  };
}

/**
 * When a comment was written, for the card: "Dec 6, 14:02" in the reader's own time zone (the year is added when it is
 * not this year) and how long ago. null when there is no usable date. A time ahead of the reader's clock reads "just now".
 */
export function fmtWhen(iso: string, now: number): { abs: string; rel: string } | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  const two = (n: number) => (n < 10 ? "0" : "") + n;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : " " + d.getFullYear();
  const abs = month + " " + d.getDate() + year + ", " + two(d.getHours()) + ":" + two(d.getMinutes());
  const s = Math.max(0, Math.floor((now - t) / 1000));
  const n = (v: number, one: string) => v + " " + one + (v === 1 ? "" : "s") + " ago";
  const days = Math.floor(s / 86400);
  const rel = s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min ago" : s < 86400 ? Math.floor(s / 3600) + " h ago" : days < 30 ? n(days, "day") : days < 365 ? n(Math.floor(days / 30), "month") : n(Math.floor(days / 365), "year");
  return { abs, rel };
}

/**
 * Where the Ask popup goes for an anchor rectangle (the selected text, the Ask button, a part of a drawing), so that it
 * never covers the anchor: on the preferred side when it fits between the header (minTop) and the foot of the window,
 * else on the other side, else on the roomier side, kept on screen. Left is centred on the anchor and clamped to the edges.
 */
export function placePop(
  a: { left: number; top: number; right: number; bottom: number },
  pw: number,
  ph: number,
  vw: number,
  vh: number,
  minTop: number,
  prefer: "above" | "below",
): { left: number; top: number; side: "above" | "below" } {
  const m = 8;
  const fitsAbove = a.top - m - ph >= minTop;
  const fitsBelow = a.bottom + m + ph <= vh;
  const other = prefer === "above" ? "below" : "above";
  const fits = (side: string) => (side === "above" ? fitsAbove : fitsBelow);
  const side = fits(prefer) ? prefer : fits(other) ? other : a.top - minTop >= vh - a.bottom ? "above" : "below";
  const want = side === "above" ? a.top - m - ph : a.bottom + m;
  const top = Math.max(minTop, Math.min(want, vh - ph));
  const left = Math.max(m, Math.min((a.left + a.right) / 2 - pw / 2, vw - pw - m));
  return { left, top, side };
}

export const CORE_FUNCTIONS = [
  collapseWs,
  wordCount,
  scopeOf,
  kindFor,
  buildDomain,
  normalize,
  captureAnchor,
  locateQuote,
  clampOffsets,
  isOutdated,
  buildRequest,
  fmtWhen,
  placePop,
];

/** Plain JS source of the core functions, for embedding in the viewer. */
export function coreSource(): string {
  return `const ASK_KINDS=${JSON.stringify(ASK_KINDS)};\n${CORE_FUNCTIONS.map((f) => f.toString()).join("\n")}`;
}
