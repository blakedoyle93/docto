// Reader view (slice 3a): what makes a doc a five-minute read. Build-time HTML, a little page script, no model, no network.
// Visual-first teaser: long text in a section that has a visual folds to one line behind it at Summary and Detail.
import { withoutFences } from "./fences.js";
import { plainInline, recordTitle, type Audience, type ConflictState, type Doc, type DocRecord, type RecordType } from "./records.js";
import { URL_MAX, safeUrl } from "./url-policy.js";
import { plainTableText } from "./md-table.js";
import { citationWords, fillUrl, parseCitation } from "./cite-shape.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Body text longer than this (in characters) is long enough to fold. */
export const TEASER_MIN = 220;
/** Text records that fold. A decision, risk, conflict or problem is never folded: a reader must not miss one. */
export const TEASER_TYPES: readonly RecordType[] = ["claim", "evidence", "summary"];
/** What counts as a visual for the teaser: a section needs one of these on screen before its text folds behind it. */
export const TEASER_VISUALS: readonly RecordType[] = ["chart", "diagram", "flow", "sequence", "timeline", "schema", "mock", "figure", "impact", "options"];

/** Markdown as the words a reader sees: fenced code dropped, links and images reduced to their text, marks removed. Not HTML: escape it. */
export function plainText(md: string): string {
  // Block marks at the start of a line (heading, quote, list item), then the inline marks as plainInline reads them.
  return plainInline(plainTableText(withoutFences(md)).replace(/^[ \t]*(?:[#>]+|[-*+]|\d+[.)])[ \t]+/gm, ""))
    .replace(/\s+/g, " ")
    .trim();
}

/** The first n characters, never half of a surrogate pair (an emoji or a rare CJK character is one character here). */
export function clip(s: string, n: number): string {
  return [...s].slice(0, n).join("");
}

/** True when a record counts as a visual its section's text can fold behind. One the author collapsed is not on show, so it does not count. */
export function isTeaserVisual(r: DocRecord): boolean {
  return TEASER_VISUALS.includes(r.type) && r.visibility !== "collapsed";
}

/** Words in a record body as read. */
export function wordCount(md: string): number {
  const t = plainText(md);
  return t ? t.split(" ").length : 0;
}

/** Drawn records: a reader looks at one for about 15 seconds, whatever its caption says. */
export const DRAWN_TYPES: readonly RecordType[] = ["figure", "chart", "diagram", "flow", "sequence", "timeline", "schema", "mock"];
export const LOOK_SECONDS = 15;
export const WORDS_PER_MINUTE = 200;
/** At Summary a section's lead is cut to this many lines (with "Show all"), and the read line counts it as at most LEAD_WORDS words. */
export const LEAD_LINES = 5;
export const LEAD_WORDS = 55;

const words = (s: string | undefined) => (s ? s.split(/\s+/).filter(Boolean).length : 0);

/** Words a reader meets when the record is open. Cards count the text on the card; drawn records count their caption. */
export function recordWords(r: DocRecord): number {
  if (r.problem) return words(r.problem.quote) + r.problem.questions.reduce((n, q) => n + words(q.text), 0);
  if (r.impact) return 2 + words(r.impact.who) + words(r.impact.unit) + words(r.impact.source) + words(r.body);
  if (r.options) return words(r.caption) + words(r.options.criteria.join(" ")) + r.options.rows.reduce((n, row) => n + words(row.title) + words(row.values.join(" ")), 0);
  if (r.figure) return words(r.caption) + r.figure.hotspots.reduce((n, x) => n + words(x.label), 0);
  if (DRAWN_TYPES.includes(r.type)) return words(r.caption);
  return words(r.label) + wordCount(r.body);
}

/** Attributes the read line counts from: words when open, words of the title row when closed, words of the teaser line. */
export function readAttrs(r: DocRecord, title: string, teased: boolean): string {
  return ` data-w="${recordWords(r)}" data-tw="${words(title)}"${teased ? ` data-zw="${words(clip(plainText(r.body), 200))}"` : ""}`;
}

/**
 * True when the record's text folds behind a visual. `visualInSection`: the section it is drawn in has a visual in this lens.
 * The length is that of the words a reader sees (plainText), not of the markdown: a long link target or a code block does not make text long.
 */
export function isTeased(r: DocRecord, visualInSection: boolean): boolean {
  return visualInSection && TEASER_TYPES.includes(r.type) && [...plainText(r.body)].length > TEASER_MIN;
}

/** Id of a teased record's body, so the button can name what it opens. One lens is in the page at a time. */
export const teaserBodyId = (id: string) => `tzb-${id}`;
const teaserLineId = (id: string) => `tzt-${id}`;

/** The one-line teaser: the start of the text and a button that says how much is folded. Hidden until the page script turns it on. */
export function teaserHtml(r: DocRecord): string {
  const n = wordCount(r.body);
  const line = clip(plainText(r.body), 200);
  // The button's name is short ("Show 63 words"); the start of the text is its description, not read out as one long name.
  return (
    `<p class="tz"><button type="button" class="tz-btn" aria-expanded="false" aria-controls="${esc(teaserBodyId(r.id))}" data-n="${n}" aria-label="Show ${n} words" aria-describedby="${esc(teaserLineId(r.id))}">` +
    `<span class="tz-t" id="${esc(teaserLineId(r.id))}">${esc(line)}</span><span class="tz-n">Show ${n} words</span></button></p>`
  );
}

/** Where an evidence record says it comes from: src=, else source=. */
export function evidenceSource(r: DocRecord): string {
  return r.extra.src || r.extra.source || "";
}

/** A repo path, with or without a line or a line range: src/inventory/lock.ts:88-104, lock.ts:12, docs/PLAN.md. */
const REPO_PATH = /^(?:[\w.@~+-]+\/)+[\w.@~+-]+(?::\d+(?:-\d+)?)?$|^[\w.@~+-]+\.[A-Za-z]\w{0,7}(?::\d+(?:-\d+)?)?$/;

/**
 * The source line under an evidence record. An https link the central URL policy allows (safeUrl) is a
 * link that opens in a new tab; a repo path is code text; anything else is the author's words as plain text.
 * Nothing else is ever linked: another scheme, a link with a password in it or markup is shown as written.
 */
/** The longest src= that is still a link: the URL policy's own limit. Past it the source is shown as text. */
export const EVIDENCE_URL_MAX = URL_MAX;
/** A source that is a file on the author's own machine: an absolute path, ~/, a Windows drive or a file: link. Nobody else can open it. */
export const localPathSrc = (src: string): boolean => /^(\/(?!\/)|~[\/\\]|[A-Za-z]:[\/\\]|\\\\|file:)/i.test(src.trim());

export function evidenceSourceHtml(src: string, urls?: Record<string, string>): string {
  const key = "";
  // The central URL policy (url-policy.ts) decides, and evidence links only https: anything it refuses is shown as text.
  const href = /^https:\/\//i.test(src) ? safeUrl(src) : null;
  if (href) {
    const u = new URL(href);
    // Host and path; a query or fragment is left out of the text and the ellipsis says something was.
    const text = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
    return `<p class="ev-src">${key}<a class="ev-src-l" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text.length > 60 ? `${text.slice(0, 59)}\u2026` : u.search || u.hash ? `${text}\u2026` : text)}</a></p>`;
  }
  // A path on the author's machine is shown, as written, and flagged: the reader cannot open it.
  if (localPathSrc(src)) return `<p class="ev-src ev-src-local">${key}<span class="ev-src-t">${esc(src)}</span><span class="ev-src-flag">Local path, not openable</span></p>`;
  // A code citation (repo:path#L10-L24) is shown as words: the repo, the path, the lines.
  const cite = parseCitation(src);
  if (cite.kind === "cite") {
    const words = `<code class="ev-src-p">${esc(citationWords(cite.cite))}</code>`;
    // A repo that carries a link template (frontmatter repos: name: { path, url }) turns the citation into a link; the filled address meets the URL policy like any other.
    const tmpl = cite.cite.repo !== undefined && urls && Object.hasOwn(urls, cite.cite.repo) ? urls[cite.cite.repo] : undefined;
    const link = tmpl !== undefined ? safeUrl(fillUrl(tmpl, cite.cite)) : null;
    if (link && link.startsWith("https://")) return `<p class="ev-src">${key}<a class="ev-src-l" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${words}</a></p>`;
    return `<p class="ev-src">${key}${words}</p>`;
  }
  if (REPO_PATH.test(src)) return `<p class="ev-src">${key}<code class="ev-src-p">${esc(src)}</code></p>`;
  return `<p class="ev-src">${key}<span class="ev-src-t">${esc(src)}</span></p>`;
}

/** The line for one evidence record: its source, or a plain statement that it gives none (refs count as a source and are drawn as links beside it). */
export function evidenceSourceLine(r: DocRecord, urls?: Record<string, string>): string {
  const src = evidenceSource(r);
  if (src) return evidenceSourceHtml(src, urls);
  return r.refs?.length ? "" : `<p class="ev-src ev-src-none">No source given</p>`;
}

/**
 * The one rule for what the ring and the Contradictions list count: a record that is approved and not hidden
 * (and a conflict that was approved until an edit reworded it, until someone approves or resolves it).
 * A pending or draft record is the author's work in progress; it must not move a ring or raise a contradiction until it is approved.
 */
export function counted(r: DocRecord): boolean {
  if (r.visibility === "hidden") return false;
  // A conflict whose approval an edit took back (was=approved, written by the edit) still counts: rewording a dispute must not raise a ring.
  return r.status === "approved" || (r.type === "conflict" && r.status === "pending" && r.extra?.was === "approved");
}

export interface Confidence {
  /** What the ring draws, 0 (nothing behind the claim) to 5: the author's number when there is one, else `derived`. */
  level: number;
  /** What the records support, by the rule below, counting only what `lens` shows. */
  derived: number;
  /** Approved evidence records for the claim that this lens shows (every lens when none is given). */
  evidence: number;
  /** Evidence for the claim, in this lens, that is not approved yet: shown in the tooltip, worth nothing. */
  pending: number;
  /** Of the approved, those saying where they come from. */
  sourced: number;
  /** Open conflicts, shown in this lens, that name the claim or one of its evidence records. */
  disputed: number;
  /** The author set the level with confidence=. */
  override: boolean;
  /** Approved evidence for the claim that only another lens shows. Counted for nothing here, and said: "+N hidden in this lens". */
  elsewhere: number;
  /** The author's number is above what the evidence on the page supports. Drawn dashed, and check warns. */
  unsupported: boolean;
  /** The lens (the doc, with no lens) has at least one evidence record a reader can meet. Without any, no ring is drawn: thirty empty rings say nothing. */
  docHasEvidence: boolean;
  /** The lens the count was made for. */
  lens?: Audience;
}

/**
 * How sure a reader can be of a claim, from the records alone (no model). The rule, in order:
 * 1. Only what the reader can reach counts: evidence in the lens being drawn. Approved evidence that only another
 *    lens shows is worth nothing here and is reported as `elsewhere` ("+N hidden in this lens"), so the ring never
 *    implies support the reader cannot open. The "N evidence" chip beside it counts the same records, approved or not.
 * 2. Only approved records count (see counted): evidence and conflicts that are pending or draft are left out.
 *    No approved evidence for the claim: 0, an empty ring labelled "No evidence yet".
 * 3. Evidence is sourced when it says where it comes from (src=, source= or refs=).
 *    No sourced evidence: 1. Otherwise 2 plus the number sourced, at most 5.
 * 4. Each open conflict record, shown in the lens, that names the claim or one of its evidence takes 1 off, never below 1.
 *    A conflict marked explained or resolved no longer counts against the claim.
 * 5. An author's `confidence=1..5` is what the ring shows, but it does not hide the rule: when it is above what the
 *    evidence supports the ring is dashed and reads "Author-set 5 (no evidence on the page)".
 * Records with visibility=hidden are left out throughout: the ring must not leak that they exist.
 * Without a lens (check, the graph command) every lens counts.
 */
/** A doc's evidence by claim and its open conflicts, read once for a whole page instead of once per claim. */
export interface ConfidenceIndex { evidence: Map<string, DocRecord[]>; open: DocRecord[]; /** Lenses that show at least one evidence record. */ lenses: Set<Audience>; /** The doc has an evidence record a reader can meet. */ any: boolean }

export function confidenceIndex(doc: Doc): ConfidenceIndex {
  const evidence = new Map<string, DocRecord[]>();
  const open: DocRecord[] = [];
  const lenses = new Set<Audience>();
  let any = false;
  for (const r of doc.records) {
    if (r.type === "evidence" && r.visibility !== "hidden") { any = true; for (const l of r.audience) lenses.add(l); }
    if (r.type === "evidence" && r.for !== undefined && r.visibility !== "hidden") (evidence.get(r.for) ?? evidence.set(r.for, []).get(r.for)!).push(r);
    else if (r.type === "conflict" && counted(r) && (r.conflict?.state ?? "open") === "open") open.push(r);
  }
  return { evidence, open, lenses, any };
}

export function claimConfidence(doc: Doc, claim: DocRecord, lens?: Audience, index: ConfidenceIndex = confidenceIndex(doc)): Confidence {
  const all = index.evidence.get(claim.id) ?? [];
  const forClaim = lens ? all.filter((r) => r.audience.includes(lens)) : all;
  const ev = forClaim.filter(counted);
  const sourced = ev.filter((r) => !!evidenceSource(r) || !!r.refs?.length).length;
  const ids = new Set([claim.id, ...ev.map((r) => r.id)]);
  // A dispute the lens does not show takes nothing off here: the reader could not open what lowered the ring.
  const disputed = index.open.filter((r) => (!lens || r.audience.includes(lens)) && r.between?.some((id) => ids.has(id))).length;
  const derived = ev.length ? Math.max(1, (sourced ? Math.min(5, 2 + sourced) : 1) - disputed) : 0;
  const override = claim.confidence !== undefined;
  return {
    level: override ? (claim.confidence as number) : derived, derived, evidence: ev.length, pending: forClaim.length - ev.length, sourced, disputed, override,
    elsewhere: all.filter(counted).length - ev.length,
    unsupported: override && (claim.confidence as number) > derived,
    docHasEvidence: lens ? index.lenses.has(lens) : index.any,
    ...(lens ? { lens } : {}),
  };
}

/**
 * What check and graph --json say about a claim: the ring of every lens that shows the claim, since those are the
 * rings a reader meets, beside the doc-wide count. `unsupportedIn` lists the lenses where the author's number is
 * above what that lens shows.
 */
export function claimConfidenceByLens(doc: Doc, claim: DocRecord): { doc: Confidence; lenses: Partial<Record<Audience, Confidence>>; unsupportedIn: Audience[] } {
  const lenses: Partial<Record<Audience, Confidence>> = {};
  const index = confidenceIndex(doc);
  for (const l of claim.audience) lenses[l] = claimConfidence(doc, claim, l, index);
  return { doc: claimConfidence(doc, claim, undefined, index), lenses, unsupportedIn: claim.audience.filter((l) => lenses[l]?.unsupported) };
}

/** The facts behind a ring, as words: what was counted and where. */
function confidenceFacts(c: Confidence, none: string): string {
  const where = c.lens ? "in this lens" : "in the doc";
  return [
    c.evidence ? `${c.evidence} approved evidence ${where} (${c.sourced ? `${c.sourced} ${c.sourced === 1 ? "names" : "name"} a source` : "none names a source"})` : none,
    ...(c.disputed ? [`${c.disputed} disputed`] : []),
    ...(c.pending ? [`${c.pending} ${c.pending === 1 ? "needs" : "need"} your review`] : []),
    ...(c.elsewhere ? [`+${c.elsewhere} hidden in this lens`] : []),
  ].join(", ");
}

/**
 * The ring's tooltip and screen-reader text: "Confidence 4 of 5: 3 approved evidence in this lens (2 name a source), 1 disputed".
 * An author's number above what the page supports reads "Author-set 5 (no evidence on the page)".
 */
export function confidenceLabel(c: Confidence): string {
  if (c.unsupported) {
    if (!c.evidence) return `Author-set ${c.level} (${!c.pending && !c.elsewhere ? "no evidence on the page" : confidenceFacts(c, "no approved evidence on the page")})`;
    return `Author-set ${c.level} (the evidence on the page supports ${c.derived}: ${confidenceFacts(c, "")})`;
  }
  const facts = confidenceFacts(c, c.lens ? "no approved evidence in this lens" : "no approved evidence yet");
  return `Confidence ${c.level} of 5: ${c.override ? `set by the author (${facts})` : facts}`;
}

/** The words beside a ring that cannot speak for itself: an empty one, and an author's number the page does not back. A tooltip is no use on a phone. */
export function confidenceNote(c: Confidence): string {
  if (c.unsupported) return "Author-set";
  if (c.level > 0) return "";
  if (c.pending) return "Evidence needs your review";
  return c.lens ? "No evidence yet in this lens" : "No evidence yet";
}

/**
 * A small ring with the number in it: level fifths of the circle drawn, empty at 0, dashed with no arc when the author's
 * number is unsupported. Nothing at all for a claim in a doc that has no evidence records (and no author's number).
 */
export function confidenceHtml(c: Confidence): string {
  // No ring where the lens shows no evidence at all, unless this claim's evidence sits in another lens: that is worth saying.
  if (!c.override && !c.docHasEvidence && !c.elsewhere) return "";
  const label = esc(confidenceLabel(c));
  const note = confidenceNote(c);
  return (
    `<span class="conf${c.disputed ? " conf-disputed" : ""}${c.unsupported ? " conf-set" : ""}" role="img" aria-label="${label}" title="${label}" data-level="${c.level}">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ring-t" cx="12" cy="12" r="9"/>` +
    (c.level && !c.unsupported ? `<circle class="ring-v" cx="12" cy="12" r="9" pathLength="100" stroke-dasharray="${c.level * 20} 100" transform="rotate(-90 12 12)"/>` : "") +
    `</svg><span class="conf-n" aria-hidden="true">${c.level}</span></span>` +
    (note ? `<span class="conf-l" aria-hidden="true">${note}</span>` : "")
  );
}

/** Records a reader can meet (not hidden), and how many of them nobody has approved yet. */
export function reviewCounts(doc: Doc): { total: number; pending: number } {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  return { total: live.length, pending: live.filter((r) => r.status !== "approved").length };
}

/**
 * The one review readout: "Review 3" in the top bar, in every mode. It carries the records that need review (not
 * approved, not hidden) in doc order; a click goes to the next one and wraps. Empty when every record is approved.
 */
export function reviewButtonHtml(doc: Doc): string {
  const ids = doc.records.filter((r) => r.visibility !== "hidden" && r.status !== "approved").map((r) => r.id);
  if (!ids.length) return "";
  const n = ids.length;
  return `<button type="button" class="review-btn" id="review-btn" data-ids="${esc(ids.join(" "))}" aria-label="Review: ${n} ${n === 1 ? "record needs" : "records need"} your review. Go to the next one"><span class="rv-w">Review</span> <span class="rv-n">${n}</span></button>`;
}

const CONFLICT_LABELS: Record<ConflictState, string> = { open: "Open", explained: "Explained", resolved: "Resolved" };
const typeLabel = (t: RecordType) => t[0]!.toUpperCase() + t.slice(1);

/** Where a conflict stands, as a chip, with the author's note beside it. */
export function conflictStateHtml(r: DocRecord): string {
  const c = r.conflict ?? { state: "open" as const };
  return `<p class="cx-foot"><span class="cx-chip cx-${c.state}">${CONFLICT_LABELS[c.state]}</span>${c.note ? `<span class="cx-note">${esc(c.note)}</span>` : ""}</p>`;
}

/**
 * The records the Contradictions panel lists: every approved conflict record that is not hidden (see counted).
 * The record graph has no "contradicts" edge between evidence and a claim (see EDGE_KINDS in graph.ts), so a conflict record is the only way to say two records disagree.
 */
export function contradictions(doc: Doc): DocRecord[] {
  return doc.records.filter((r) => r.type === "conflict" && counted(r) && r.between);
}

/**
 * Header button. Empty when nothing in the doc disagrees. The number is the open ones: "Contradictions (2)" means two still to settle.
 * With none open the panel is still worth a look, and the button says why it is quiet: "Contradictions (1 settled)".
 */
export function contraButtonHtml(doc: Doc): string {
  const list = contradictions(doc);
  if (!list.length) return "";
  const open = list.filter((r) => (r.conflict?.state ?? "open") === "open").length;
  return `<button class="contra-btn" id="contra-btn" type="button" aria-expanded="false" aria-controls="contra">Contradictions (${open || `${list.length} settled`})</button>`;
}

/** The panel: one two-sided row per conflict, the same in every lens. A row shows both records. */
export function contraPanelHtml(doc: Doc): string {
  const list = contradictions(doc);
  if (!list.length) return "";
  const byId = new Map(doc.records.map((r) => [r.id, r]));
  const side = (id: string) => {
    const t = byId.get(id);
    // The parser refuses a hidden side; this is the second lock.
    if (!t || t.visibility === "hidden") return `<span class="cx-side"><span class="cx-t">Not shown</span></span>`;
    return `<span class="cx-side" data-type="${t.type}"><span class="cf-k">${typeLabel(t.type)}</span><span class="cx-t">${esc(recordTitle(t))}</span></span>`;
  };
  const rows = list.map((r) => {
    const [a, b] = (r.between as [string, string]).map((id) => (byId.get(id) && byId.get(id)?.visibility !== "hidden" ? id : "")) as [string, string];
    return (
      `<li class="cx" data-state="${r.conflict?.state ?? "open"}">` +
      `<button type="button" class="cx-go" data-a="${esc(a)}" data-b="${esc(b)}" title="Show both records">${side(a)}<span class="cx-vs" aria-label="versus">vs</span>${side(b)}</button>` +
      `<p class="cx-text">${esc(recordTitle(r))}</p>${conflictStateHtml(r)}</li>`
    );
  });
  const open = list.filter((r) => (r.conflict?.state ?? "open") === "open").length;
  return (
    `<aside class="contra" id="contra" aria-labelledby="contra-h" tabindex="-1" hidden>` +
    `<div class="cx-head"><h2 id="contra-h">Contradictions</h2><span class="cx-count">${open} open of ${list.length}</span>` +
    `<button type="button" class="cx-close" id="contra-close" aria-label="Close contradictions">Close</button></div>` +
    `<p class="cx-lede">Records in this doc that disagree. Select a row to see both sides.</p>` +
    `<ol class="cx-list">${rows.join("")}</ol></aside>`
  );
}

export const READER_CSS = `
.contra-btn{display:inline-flex;align-items:center;min-height:44px;margin-left:auto;padding:0 14px;border:1px solid var(--k-conflict);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer;white-space:nowrap}
.contra-btn:hover,.contra-btn[aria-expanded="true"]{background:var(--k-conflict);color:var(--paper)}
.contra-btn+.why-btn{margin-left:0}
.contra{position:fixed;z-index:7;top:76px;right:max(var(--pad),calc((100vw - 1180px)/2));width:min(420px,calc(100vw - 2*var(--pad)));max-height:calc(100dvh - 96px);overflow-y:auto;padding:14px 16px 16px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);box-shadow:var(--shadow)}
.cx-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}
.cx-head h2{font:600 var(--t4)/1.2 var(--serif)}
.cx-count{color:var(--graphite);font:500 var(--t2)/1.3 var(--sans);font-variant-numeric:lining-nums}
.cx-close{min-height:44px;min-width:44px;margin:-8px -8px -8px auto;padding:0 8px;border:0;background:none;color:var(--blue);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer;text-decoration:underline;text-underline-offset:.2em}
.cx-lede{margin:4px 0 0;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans)}
.cx-list{display:grid;gap:14px;margin-top:12px}
.cx{min-width:0}
.cx-go{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);width:100%;padding:0;border:1px solid var(--hair);border-radius:var(--r);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}
.cx-go:hover{border-color:var(--ink)}
.cx-side{display:flex;flex-direction:column;gap:4px;min-width:0;padding:9px 10px;border-top:3px solid var(--k,var(--graphite))}
.cx-t{font:600 var(--t2)/1.35 var(--serif);font-size:15px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.cx-vs{display:flex;align-items:center;padding:0 8px;border-left:1px solid var(--hair);border-right:1px solid var(--hair);color:var(--k-conflict);font:700 var(--t1)/1 var(--sans);letter-spacing:.08em;text-transform:uppercase}
.cx-text{margin:8px 0 0;font:500 var(--t2)/1.45 var(--sans)}
.cx-foot,.rbody .cx-foot{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:6px 0 0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rbody .cx-foot{margin:0 0 10px}
.cx-chip{display:inline-flex;align-items:center;min-height:22px;padding:2px 8px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:700 11px/1.2 var(--sans);letter-spacing:.08em;text-transform:uppercase;white-space:nowrap}
.cx-open{border-color:var(--k-conflict);color:var(--k-conflict)}
.cx-explained{border-color:var(--ink);color:var(--ink)}
.cx-resolved{border-color:var(--k-evidence);color:var(--k-evidence)}
.cx-note{min-width:0}
@media (max-width:699px){
.contra-btn{margin-left:0}
.contra{top:auto;left:0;right:0;bottom:0;width:auto;max-height:78dvh;border-width:1px 0 0;border-radius:0;padding-bottom:24px}
}
@media print{.contra,.contra-btn,.ev-more,.ev-chip,.sec-more[aria-expanded="true"]{display:none!important}.evidence>.rec>.rbody>.body{max-height:none!important}
.evidence[data-chip]{display:block!important}
.sec-more:not([hidden]){display:block;min-height:0;padding:0;border:0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans);letter-spacing:0;text-transform:none}
.sec-more::before,.sec-more::after{content:none}}
/* Review N: the one pending readout, in the top bar. The same dashed amber as the rule on each record it goes to. */
.review-btn{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 var(--s3);border:1px dashed var(--warn);border-radius:var(--r);background:none;color:var(--warn);font:600 var(--t2)/1 var(--serif);letter-spacing:0;font-variant-numeric:lining-nums;white-space:nowrap;cursor:pointer}
.review-btn:hover{border-style:solid}
/* Under 1000px the count stands alone in its dashed box: the word is still in the button's name. */
@media (max-width:999px){.review-btn{min-width:44px;justify-content:center;padding:0 10px}.review-btn .rv-w{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}}
@media print{.review-btn{display:none}}
.conf{position:relative;display:inline-flex;flex:none;width:28px;height:28px;color:var(--ink);order:1;margin-left:auto}
.conf svg{width:28px;height:28px}
.conf .ring-v{stroke:var(--k-claim)}
.conf-disputed .ring-v{stroke:var(--k-conflict)}
.conf-n{position:absolute;inset:0;display:grid;place-items:center;font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums}
.conf[data-level="0"] .conf-n{color:var(--graphite)}
.conf-set .ring-t{stroke:var(--ink);stroke-width:1.5;stroke-dasharray:3 2.6}
.conf-l{order:1;color:var(--graphite);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.conf-set+.conf-l{color:var(--ink)}
@media (min-width:1000px){.rec>summary>.conf{grid-column:3;grid-row:1;justify-self:start;margin:1px 0 0}.rec>summary>.conf~.pulls{padding-left:44px}
.rec>summary>.conf-l{grid-column:3;grid-row:1;justify-self:start;margin:9px 0 0 38px}.rec>summary>.conf-l~.pulls{padding-top:34px;padding-left:0}}
@media print{.conf{print-color-adjust:exact}}
.ev-src{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:var(--s2) 0 0;max-width:62ch;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans)}
.ev-src-k{flex:none;color:var(--graphite);font:700 var(--t1)/1.45 var(--sans);letter-spacing:.08em;text-transform:uppercase}
.ev-src-l{color:var(--blue);min-width:0;overflow-wrap:anywhere}
.ev-src-p{min-width:0;font:500 13px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-style:normal}
.ev-src-t{min-width:0;overflow-wrap:anywhere}
.ev-src-flag{padding:1px 6px;border:1px dashed var(--amber);border-radius:3px;color:var(--ink);font:700 var(--t1)/1.5 var(--sans);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.ev-src-none{color:var(--graphite);font-style:italic}
.tz{display:none}
.rec[data-tzc]>.rbody>.tz{display:block;margin:0}
.rec[data-tzc="1"]>.rbody>.body{display:none}
.tz-btn{display:flex;align-items:baseline;gap:6px 14px;width:100%;min-height:44px;padding:8px 0;border:0;border-bottom:1px dashed var(--hair);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}
.tz-t{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite)}
.tz-n{flex:none;color:var(--blue);font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em;white-space:nowrap}
.tz-btn:hover .tz-n{text-decoration:underline;text-underline-offset:.2em}
.tz-btn[aria-expanded="true"]{min-height:32px;padding:2px 0;border-bottom:0;justify-content:flex-end}
.tz-btn[aria-expanded="true"] .tz-t{display:none}
.rec[data-tzc="0"]>.rbody>.body{margin-top:0}
.sec-more{position:relative;display:inline-flex;width:fit-content;justify-self:start;align-self:flex-start;align-items:center;gap:7px;min-height:30px;padding:4px 12px 4px 10px;border:1px solid var(--k-evidence);border-radius:var(--round);background:none;color:var(--k-evidence);font:700 var(--t1)/1.2 var(--sans);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;cursor:pointer}
.sec-more::before{content:"+";font-size:var(--t2);line-height:1}
.sec-more[aria-expanded="true"]::before{content:"\\2212"}
.sec-more::after{content:"";position:absolute;inset:-7px 0}
/* The source chip: a quiet line of text after the claim. Its box is 44px tall for the thumb; the empty part overlaps the gap, not the text. */
.ev-chip{display:flex;align-items:center;gap:var(--s1);width:fit-content;min-height:44px;margin:calc(var(--s2) * -1) 0 calc(var(--s3) * -1);padding:0;border:0;border-radius:0;background:none;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans);white-space:nowrap;cursor:pointer}
.ev-chip>.ev-lbl{text-decoration:underline;text-decoration-color:currentColor;text-underline-offset:.25em}
.ev-chip::before{content:"\\25B8";display:inline-block;font-size:.8em;color:currentColor;transition:transform 120ms var(--ease)}
.ev-chip[aria-expanded="true"]::before{transform:rotate(90deg)}
.ev-chip:hover{color:var(--ink)}
@media (prefers-reduced-motion:reduce){.ev-chip::before{transition:none}}
/* What backs a claim: secondary type, one hairline hanging in the gutter so the text keeps the edge. Pending or conflicting evidence is the same shape in amber and is never tucked. */
.evidence,.ev-pending{margin:var(--s1) 0 var(--s4) -14px;padding-left:12px;border-left:2px solid var(--hair);font-size:var(--t2);line-height:1.55;color:var(--graphite);max-width:62ch}
.ev-pending{border-left:2px dashed var(--warn)}
.ev-pend-h{margin:0 0 var(--s2);color:var(--warn);font:700 var(--t1)/1.4 var(--sans);letter-spacing:.06em;text-transform:uppercase}
.evidence>.rec,.ev-pending>.rec{margin:0 0 var(--s3);padding:0}
.evidence>.rec:last-child,.ev-pending>.rec:last-child{margin-bottom:0}
.evidence .rbody,.ev-pending .rbody{max-width:none}
.evidence .rbody p,.ev-pending .rbody p{margin-top:var(--s2)}
.evidence .rbody>.body>p:first-child,.ev-pending .rbody>.body>p:first-child{margin-top:0}
.evidence .refs,.ev-pending .refs{margin-top:var(--s2)}
.evidence[data-chip="1"]{display:none}
.rbody>.evidence:not([data-chip]),.rbody>.ev-pending{margin-top:var(--s2)}
.dec-stub{display:flex;align-items:center;width:fit-content;min-height:44px;margin-top:4px;padding:0;border:0;border-bottom:1px dashed var(--k-decision);background:none;color:var(--ink);font:700 var(--t2)/1.3 var(--sans);letter-spacing:.03em;text-align:left;cursor:pointer}
.dec-stub:hover{border-bottom-style:solid}
@media print{.dec-stub[aria-expanded="true"]{display:none!important}}
.sec-more:hover{border-color:var(--ink);background:color-mix(in oklch,var(--ink) 6%,var(--paper))}
.doc-section[data-level="summary"] .evidence>.rec[open]:not([data-uncap])>.rbody>.body,.doc-section[data-level="detail"] .evidence>.rec[open]:not([data-uncap])>.rbody>.body{max-height:7.5em;overflow:hidden}
.doc-section[data-level="summary"]>.rec[data-lead="1"]:not([data-uncap]):not([data-tzc="1"])>.rbody>.body{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${LEAD_LINES};overflow:hidden}
@media print{.doc-section>.rec[data-lead]>.rbody>.body{display:block!important;-webkit-line-clamp:none!important;overflow:visible!important}}
.ev-more{min-height:44px;padding:0;border:0;background:none;color:var(--blue);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;text-decoration:underline;text-underline-offset:.2em;cursor:pointer}
/* The pull line is not drawn: it is a live region for a screen reader ("Showing the PO pull") and the lens control's title. */
.rl-short{display:none}
@media (max-width:699px){.rl-long{display:none}.rl-short{display:inline}}
@media print{.tz{display:none!important}.rec[data-tzc="1"]>.rbody>.body{display:block}}
`;

/**
 * What a section shows at a level, shared by the page script and the tests. Plain JS, no DOM; needs DEPTH_JS before it.
 * recs: {id, depth, type, vis, tz, par, evOpen} in page order (par: id of the record this one is nested under, or "";
 * evOpen: the reader opened this record's evidence count). moreOpen: the reader opened the section's "N more" count.
 * decOpen: the reader opened the section's "N decisions" line (stub on a result: the decision waits behind that line).
 * only: the "Show only approved" filter is on (pend on a rec: it is not approved).
 * lead on a result: the section's lead at Summary, shown once and cut to a few lines.
 * Each result: hidden, teased, more (waits behind the section count), chip (shows an evidence count), behind (evidence behind that count).
 */
export const READ_JS = `
const PARA_T={claim:1,goal:1,term:1,answer:1,summary:1,evidence:1};
function secPlan(recs,sw,level,moreOpen,only,decOpen){
  // only: the reader asked for approved records alone, so one that is not approved (r.pend) is off the page, and so is what hangs under it.
  const out=recs.map(r=>({hidden:recHidden(sw,r.depth,level)||(!!only&&!!r.pend),teased:false,more:false,chip:false,behind:false,pend:!!only&&!!r.pend}));
  const ix={};recs.forEach((r,i)=>{ix[r.id]=i;});
  const par=(i)=>recs[i].par&&own(ix,recs[i].par)?ix[recs[i].par]:-1;
  // Summary: each section shows its lead in full, once. The other text records wait behind one "N more" count at the
  // foot of the section. A decision, risk, conflict, problem or drawing never goes behind it.
  if(level==="summary"){
    let lead=false;
    recs.forEach((r,i)=>{
      if(par(i)>=0||out[i].hidden||!own(PARA_T,r.type))return;
      if(!lead){lead=true;out[i].lead=true;return;}
      out[i].more=true;out[i].hidden=!moreOpen;
    });
  }
  // Settled evidence (r.ing: it sits in the record's sources group) is a count on the record it supports, at every level.
  // Opening the count shows all of it, whatever its depth. Evidence that is pending or in conflict (r.pg: its own group) is never tucked: it stays on the page with its parent, whatever the depth says. Only the reader's own "approved only" takes it away.
  recs.forEach((r,i)=>{
    const p=par(i);
    if(p<0||out[p].hidden)return;
    // r.ing is set by the page from where the record sits; a plain record list without it reads as: evidence nobody is waiting on.
    if((r.ing!==undefined?r.ing:r.type==="evidence"&&!r.pend)&&!out[i].pend){
      out[p].chip=true;
      out[i].behind=!recs[p].evOpen;
      out[i].hidden=out[i].behind;
    }else if(r.pg&&!only){out[i].hidden=false;}
  });
  // A section never loses every decision to the depth switch. When the level hides all of them they wait behind one
  // line, "N decisions, latest <date>. Show" (stub), and decOpen (the reader opened it) puts them back.
  const decs=[];recs.forEach((r,i)=>{if(r.type==="decision"&&par(i)<0&&!out[i].pend)decs.push(i);});
  if(decs.length&&decs.every(i=>out[i].hidden))decs.forEach(i=>{out[i].stub=true;out[i].hidden=!decOpen;});
  const gone=(i)=>out[i].hidden||(par(i)>=0&&gone(par(i)));
  // Text folds only behind a visual that is on screen at this level.
  const vis=recs.some((r,i)=>r.vis&&!gone(i));
  if(level!=="all"&&vis)recs.forEach((r,i)=>{out[i].teased=!!r.tz;});
  return out;
}
// The read line. items: {shown, open, teased, lead, type, w, tw, zw}. A block is a record on screen, open or as its title row.
// Minutes: words at ${WORDS_PER_MINUTE} a minute plus ${LOOK_SECONDS} seconds for each open drawing, rounded up.
const DRAWN_T=${JSON.stringify(Object.fromEntries(DRAWN_TYPES.map((t) => [t, 1])))};
function readCount(items){
  let shown=0,words=0,visuals=0;
  for(const r of items){
    if(!r.shown)continue;
    shown++;
    if(!r.open){words+=r.tw||0;continue;}
    if(own(DRAWN_T,r.type))visuals++;
    // A section lead cut to a few lines at Summary is read as far as the cut.
    words+=r.teased?(r.zw||0):r.lead?Math.min(r.w||0,${LEAD_WORDS}):(r.w||0);
  }
  const secs=words/${WORDS_PER_MINUTE}*60+visuals*${LOOK_SECONDS};
  return {shown:shown,total:items.length,words:words,visuals:visuals,minutes:shown?Math.max(1,Math.ceil(secs/60)):0};
}
function readLine(c,short){
  return short?c.shown+" of "+c.total+" blocks, ~"+c.minutes+" min":"Showing "+c.shown+" of "+c.total+" blocks, about "+c.minutes+" min";
}
`;

/** Page script. Uses main, levelOf and raised from DEPTH_STATE_JS and the functions of DEPTH_JS and READ_JS. */
export const READER_SCRIPT = `
// "Show only approved": kept on main for this visit. Nothing on the page turns it on any more (Review N replaced its button); the hooks stay for the depth and graph code.
function approvedOnly(){return main.getAttribute("data-approved-only")==="1";}
// The lede sits above the sections: it follows the same rule.
function pendSync(){const on=approvedOnly();main.querySelectorAll(".lens-summary > .rec").forEach(r=>{setHid(r,on&&r.getAttribute("data-status")!=="approved");});}
function setApprovedOnly(on){
  if(on)main.setAttribute("data-approved-only","1");else main.removeAttribute("data-approved-only");
  main.querySelectorAll(".doc-section").forEach(applyDepth);
  pendSync();
  syncDoc();buildJump();graphDepth();readSync();
}
// Review N: each click goes to the next record that needs review, in doc order, and wraps. After an edit the list
// can shrink: the record that was next keeps its place.
let rvLast=null,rvPos=0;
document.addEventListener("click",(e)=>{
  const b=e.target&&e.target.closest?e.target.closest("#review-btn"):null;if(!b)return;
  const ids=(b.getAttribute("data-ids")||"").split(" ").filter(Boolean);if(!ids.length)return;
  const at=ids.indexOf(rvLast);let i=at>=0?at+1:rvPos;if(i>=ids.length)i=0;
  rvPos=i;rvLast=ids[i];flashRecord(rvLast);
});
// The sources group opens when the reader opened it by hand, and by default at All; data-evo="0" is the reader closing it again at All.
function recInfo(el,lv){
  const a=(k)=>el.getAttribute(k);
  const up=el.parentElement,ev=a("data-evo");
  return {id:a("data-record-id"),depth:a("data-depth"),type:a("data-type"),vis:a("data-vis")==="1",tz:a("data-tz")==="1",par:a("data-par")||"",evOpen:ev==="1"||(ev===null&&lv==="all"),pend:a("data-status")!=="approved",ing:!!up&&up.classList.contains("evidence"),pg:!!up&&up.classList.contains("ev-pending")};
}
function ownBtn(el,sel){const b=el.querySelector(sel);return b&&b.closest(".rec")===el?b:null;}
// What the reader opened by hand is kept on the element only: a lens change or a reload starts folded again.
function teaserSet(el,on){
  const b=ownBtn(el,".tz-btn");if(!b)return;
  if(!on){setAttr(el,"data-tzc",null);return;}
  const open=el.getAttribute("data-tzo")==="1";
  setAttr(el,"data-tzc",open?"0":"1");
  setAttr(b,"aria-expanded",String(open));
  const label=open?"Hide text":"Show "+b.getAttribute("data-n")+" words";
  setAttr(b,"aria-label",label);
  const n=b.querySelector(".tz-n");if(n)setText(n,label);
}
function readerDepth(sec,lv,sw){
  const els=[...sec.querySelectorAll(".rec")];
  const moreOpen=sec.getAttribute("data-more")==="1";
  const only=approvedOnly();
  // "All" means all: on the way into All every record opens, title-row ones too; on the way out those close again.
  // Done only when the level changes, so a record the reader closes by hand at All stays closed.
  const was=sec.getAttribute("data-level");
  // The sources groups open by default at All (and close again on the way out): the choice made by hand at one level is not carried to the other.
  if(was&&(was==="all")!==(lv==="all"))els.forEach(el=>{if(el.hasAttribute("data-evo"))el.removeAttribute("data-evo");});
  if(lv==="all"&&was!=="all")els.forEach(el=>{if(!el.open){el.open=true;el.setAttribute("data-allo","1");}});
  if(lv!=="all"&&was==="all")els.forEach(el=>{if(el.getAttribute("data-allo")==="1"){el.open=false;el.removeAttribute("data-allo");}});
  const decOpen=sec.getAttribute("data-deco")==="1";
  const info=els.map(el=>recInfo(el,lv));
  const plan=secPlan(info,sw,lv,moreOpen,only,decOpen);
  const stub=kid(sec,"dec-stub");
  if(stub){
    const ds=els.filter((el,i)=>plan[i].stub),n=ds.length;
    setHid(stub,!n);setAttr(stub,"aria-expanded",String(decOpen));
    const latest=ds.map(el=>el.getAttribute("data-ddate")||"").sort().pop()||"";
    setText(stub,decOpen?"Hide "+(n===1?"the decision":"the "+n+" decisions"):n+(n===1?" decision":" decisions")+", "+(latest?"latest "+dayText(latest):"none dated")+". Show");
  }
  setAttr(sec,"data-level",lv);
  const nMore=plan.filter(p=>p.more).length,mb=kid(sec,"sec-more");
  if(mb){setHid(mb,!nMore);setAttr(mb,"aria-expanded",String(moreOpen));setText(mb,nMore+" more "+(nMore===1?"record":"records"));}
  els.forEach((el,i)=>{
    const p=plan[i];
    setHid(el,p.hidden);
    // Behind a count, one click away: the "N hidden" note does not count these.
    setAttr(el,"data-evh",p.behind||(p.more&&p.hidden)||(p.stub&&p.hidden)?(p.behind?"ev":p.stub?"dec":"more"):null);
    const chip=ownBtn(el,".ev-chip");
    if(chip){
      const open=info[i].evOpen;
      const box=kid(chip.parentElement,"evidence");
      // The count is of what the chip opens: the settled evidence (with the approved-only filter on, the approved ones) and the record's own links.
      let n=0;
      if(box){n=[...box.children].filter(c=>c.classList.contains("rec")&&!(only&&c.getAttribute("data-status")!=="approved")).length+box.querySelectorAll(".refs .ref").length;setText(kid(chip,"ev-lbl")||chip,n+(n===1?" source":" sources")+(box.querySelector(".status-drift")?", code changed":""));}
      setHid(chip,!box||n===0);setAttr(chip,"aria-expanded",String(open));
      if(box)setAttr(box,"data-chip",open?"0":"1");
    }
    teaserSet(el,p.teased);
    setAttr(el,"data-lead",p.lead&&!p.hidden?"1":null);
  });
  // A pending group whose records the filter took away has nothing to say.
  sec.querySelectorAll(".ev-pending").forEach(g=>{setHid(g,[...g.children].filter(c=>c.classList.contains("rec")).every(c=>c.hidden));});
  capLater();
}
// A tall evidence card is capped by the stylesheet at Summary and Detail. The "Show all" button appears only where text is cut.
const MONTHS_S=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
// "2026-12-05" as "5 Dec 2026", the way the trail writes a date.
function dayText(iso){const m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(iso);return m?Number(m[3])+" "+MONTHS_S[Number(m[2])-1]+" "+m[1]:iso;}
function kid(el,cls){return el?[...el.children].find(c=>c.classList.contains(cls))||null:null;}
// Every measurement is read before anything is written, so the page is laid out once however many cards there are.
function capSync(root){
  const cut=[...root.querySelectorAll(".ev-more")].map(b=>{
    const el=b.closest(".rec"),body=kid(kid(el,"rbody"),"body");
    return {b:b,open:el.getAttribute("data-uncap")==="1",over:!!body&&(body.scrollHeight||0)>(body.clientHeight||0)+2};
  });
  for(const c of cut){
    setHid(c.b,!c.open&&!c.over);
    setAttr(c.b,"aria-expanded",String(c.open));setText(c.b,c.open?"Show less":"Show all");
  }
}
// One pass a frame for the whole page, however many sections asked. With no frame clock (tests) it runs at once.
const frame=(fn)=>{if(typeof requestAnimationFrame==="function")requestAnimationFrame(fn);else fn();};
let capQ=false;
function capLater(){if(capQ)return;capQ=true;frame(()=>{capQ=false;capSync(main);});}
if(typeof addEventListener==="function")addEventListener("resize",capLater);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(capLater);
main.addEventListener("click",(e)=>{
  const m=e.target.closest(".ev-more");
  if(m){const el=m.closest(".rec");if(el.getAttribute("data-uncap")==="1")el.removeAttribute("data-uncap");else el.setAttribute("data-uncap","1");capSync(el);readSync();return;}
  const ds=e.target.closest(".dec-stub");
  if(ds){const sec=ds.closest(".doc-section");if(sec.getAttribute("data-deco")==="1")sec.removeAttribute("data-deco");else sec.setAttribute("data-deco","1");applyDepth(sec);syncDoc();buildJump();graphDepth();readSync();return;}
  const sm=e.target.closest(".sec-more");
  if(sm){const sec=sm.closest(".doc-section");if(sec.getAttribute("data-more")==="1")sec.removeAttribute("data-more");else sec.setAttribute("data-more","1");applyDepth(sec);graphDepth();readSync();return;}
  const c=e.target.closest(".ev-chip");if(!c)return;
  const el=c.closest(".rec"),sec=el.closest(".doc-section");
  el.setAttribute("data-evo",c.getAttribute("aria-expanded")==="true"?"0":"1");
  if(sec){applyDepth(sec);graphDepth();readSync();}
});
// Reveal-on-jump. A link to a record the depth switch hides raises that section's level for this visit (in raised, never saved);
// a record only another lens carries switches the lens. Returns the record, or null when no lens shows it.
function lensWith(id){
  const q='[data-record-id="'+CSS.escape(String(id))+'"]';
  for(const l of LENSES){const t=document.getElementById("lens-"+l);if(t&&t.content&&t.content.querySelector(q))return l;}
  return null;
}
function revealRecord(id,sameLens){
  let rec=findRec(id);
  if(!rec){
    const l=sameLens?null:lensWith(id);
    if(!l)return null;
    // The lens changes here; the jump that asked for the record writes the address, lens and record in one history
    // entry, so Back returns to the lens and the place the reader came from.
    applyLens(l);
    say("Switched to the "+LABELS[l]+" pull to show this record");
    rec=findRec(id);if(!rec)return null;
  }
  // "Show only approved" took the record (or the one it hangs under) off the page: the filter gives way to the jump.
  if(approvedOnly()){
    let pend=false;
    for(let r=rec;r;r=r.parentElement?r.parentElement.closest(".rec"):null)if(r.getAttribute("data-status")!=="approved")pend=true;
    if(pend){setApprovedOnly(false);say("Showing pending records too, to show this one");rec=findRec(id);if(!rec)return null;}
  }
  const sec=rec.closest(".doc-section");
  let moved=false;
  // Behind a count ("N more" for the section, "N evidence" on a record): open that count, outermost first.
  const openBehind=()=>{
    const chain=[];for(let r=rec;r;r=r.parentElement?r.parentElement.closest(".rec"):null)chain.unshift(r);
    for(const r of chain){
      const how=r.getAttribute("data-evh");if(!how)continue;
      const up=r.parentElement?r.parentElement.closest(".rec"):null;
      if(how==="more")sec.setAttribute("data-more","1");else if(how==="dec")sec.setAttribute("data-deco","1");else if(up)up.setAttribute("data-evo","1");
      applyDepth(sec);moved=true;
    }
  };
  if(sec)openBehind();
  if(sec&&rec.closest("[hidden]")){
    let need=0;
    for(let r=rec;r;r=r.parentElement?r.parentElement.closest(".rec"):null){const d=r.getAttribute("data-depth");if(own(RANK,d)&&RANK[d]>need)need=RANK[d];}
    if(need>MAXR[levelOf(sec)]){
      raised[sec.getAttribute("data-section")]=["summary","detail","all"][need];
      applyDepth(sec);syncDoc();buildJump();moved=true;
      // The raised level may tuck this record's evidence behind its chip: open that too.
      openBehind();
    }
  }
  if(moved)graphDepth();
  if(rec.hasAttribute("data-tzc")){rec.setAttribute("data-tzo","1");teaserSet(rec,true);}
  // The reader asked for this record: its text is not cut to a few lines either.
  if(ownBtn(rec,".ev-more")){rec.setAttribute("data-uncap","1");capLater();}
  readSync();
  return rec;
}
function flashOnly(rec){
  rec.classList.remove("flash");void rec.offsetWidth;rec.classList.add("flash");
  setTimeout(()=>rec.classList.remove("flash"),1800);
}
/* Contradictions panel */
const contra=document.getElementById("contra"),contraBtn=document.getElementById("contra-btn");
function setContra(on,refocus){
  if(!contra||!contraBtn)return;
  contra.hidden=!on;contraBtn.setAttribute("aria-expanded",String(on));
  if(on)contra.focus({preventScroll:true});else if(refocus)contraBtn.focus();
}
// Both sides of a row: the first is scrolled to, both flash. The second stays where it is if only another lens has it.
function showPair(a,b){
  let first=a?revealRecord(a):null,second=null;
  if(first)second=b?revealRecord(b,true):null;else first=b?revealRecord(b):null;
  if(!first){if(typeof navTell==="function")navTell("That record is not in this doc");else say("Not in this lens");return;}
  // Revealing the second may have redrawn the section: the first is looked up again.
  first=findRec(first.getAttribute("data-record-id"))||first;
  for(const rec of [first,second]){
    if(!rec)continue;
    let p=rec.parentElement?rec.parentElement.closest("details"):null;
    while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
    rec.open=true;flashOnly(rec);
  }
  first.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  const s=first.querySelector("summary");if(s)s.focus({preventScroll:true});
  if(typeof navTarget==="function")navTarget("r",first.getAttribute("data-record-id"));
  if(!second)say("The other side is not in this pull");
}
if(contra&&contraBtn){
  contraBtn.addEventListener("click",()=>setContra(contra.hidden));
  contra.addEventListener("click",(e)=>{
    if(e.target.closest(".cx-close")){setContra(false,true);return;}
    const g=e.target.closest(".cx-go");if(!g)return;
    setContra(false);
    if(typeof whyOn==="function"&&whyOn())setWhy(false);
    showPair(g.getAttribute("data-a"),g.getAttribute("data-b"));
  });
  document.addEventListener("keydown",(e)=>{if(e.key==="Escape"&&!contra.hidden)setContra(false,true);});
}
// On screen: not hidden, and not inside a record or panel the reader has closed (its text is not there to read).
function onScreen(el,seen){
  if(el.hidden)return false;
  const p=el.parentElement;
  if(!p||p===main||el===main)return true;
  if(seen.has(p))return seen.get(p);
  const ok=!(p.matches("details")&&!p.open)&&onScreen(p,seen);
  seen.set(p,ok);return ok;
}
function readItems(){
  const seen=new Map();
  return [...main.querySelectorAll(".rec")].map(el=>({shown:onScreen(el,seen),open:!!el.open,teased:el.getAttribute("data-tzc")==="1",lead:el.getAttribute("data-lead")==="1"&&el.getAttribute("data-uncap")!=="1",type:el.getAttribute("data-type"),
    w:Number(el.getAttribute("data-w"))||0,tw:Number(el.getAttribute("data-tw"))||0,zw:Number(el.getAttribute("data-zw"))||0}));
}
const readEl=document.getElementById("readline");
// The line is announced only once the reader has done something: the first fill at load is not news.
if(readEl){
  const live=()=>{readEl.setAttribute("aria-live","polite");};
  document.addEventListener("pointerdown",live);document.addEventListener("keydown",live);
}
// Many things change the count in one turn (a depth click redraws every section, a lens opens dozens of records):
// they all ask, and the line is worked out once, on the next frame.
let readQ=false;
function readSync(){if(readQ)return;readQ=true;frame(()=>{readQ=false;readNow();});}
function readNow(){
  if(!readEl)return;
  const c=readCount(readItems());
  const span=(cls,short)=>{const s=document.createElement("span");s.className=cls;s.textContent=readLine(c,short);return s;};
  // Both lengths are in the page and the stylesheet picks one, so the line never wraps at 390.
  readEl.replaceChildren(span("rl-long",false),span("rl-short",true));
  // The line is not drawn in the page: the lens control says it as its title (the pull and how much of the doc it shows).
  const lensEl=document.querySelector(".bar .lens");
  const lensName=document.getElementById("slug-lens");
  if(lensEl&&lensName)lensEl.setAttribute("title",lensName.textContent+", "+readLine(c,false).replace(/^S/,"s"));
  // Reading time for what this lens and level show, the last-but-one item of the meta line (it stays hidden without script).
  const minEl=document.getElementById("meta-min");
  if(minEl){const t=c.minutes+" min";if(minEl.textContent!==t)minEl.textContent=t;if(minEl.hidden)minEl.hidden=false;}
}
main.addEventListener("click",(e)=>{
  const b=e.target.closest(".tz-btn");if(!b)return;
  const el=b.closest(".rec");
  // Asking for the folded text is asking for all of it: a section lead is not cut to five lines once its teaser is open.
  if(el.getAttribute("data-tzo")==="1"){el.removeAttribute("data-tzo");el.removeAttribute("data-uncap");}else{el.setAttribute("data-tzo","1");el.setAttribute("data-uncap","1");}
  teaserSet(el,true);capLater();readSync();
});
// A reader who opens a closed record by its title row asked for the text: no teaser inside it, one click is enough.
main.addEventListener("click",(e)=>{
  const s=e.target.closest("summary");if(!s)return;
  const el=s.parentElement;
  if(!el||!el.classList.contains("rec")||el.open||el.getAttribute("data-tzc")!=="1")return;
  el.setAttribute("data-tzo","1");teaserSet(el,true);
});
// Opening or closing a record changes what is on screen. toggle does not bubble, so it is caught on the way down.
// Only records matter: the graph panel, Connections and list views toggle too and change nothing the line counts.
main.addEventListener("toggle",(e)=>{
  const t=e.target;if(!t||!t.classList||!t.classList.contains("rec"))return;
  readSync();capLater();
},true);
`;
