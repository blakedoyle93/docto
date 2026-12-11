// Reader view (slice 3a): what makes a doc a five-minute read. Build-time HTML, a little page script, no model, no network.
// Visual-first teaser: long text in a section that has a visual folds to one line behind it at Summary and Detail.
import { withoutFences } from "./fences.js";
import { isPlaceholder, linkName, plainInline, recordTitle, type Audience, type ConflictState, type Doc, type DocRecord, type RecordType } from "./records.js";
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
/** The read line counts a section's lead as at most LEAD_WORDS words. */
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
 * True when the record's text folds behind a visual. `visualInSection`: the section it is drawn in has a visual.
 * The length is that of the words a reader sees (plainText), not of the markdown: a long link target or a code block does not make text long.
 */
export function isTeased(r: DocRecord, visualInSection: boolean): boolean {
  return visualInSection && TEASER_TYPES.includes(r.type) && [...plainText(r.body)].length > TEASER_MIN;
}

/** Id of a teased record's body, so the button can name what it opens. */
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

/** Hosts a reader knows by name: the chip says "Slack", not "acme.slack.com". */
const HOST_NAMES: [RegExp, string][] = [
  [/(^|\.)slack\.com$/, "Slack"], [/(^|\.)notion\.(so|site|com)$/, "Notion"], [/(^|\.)github\.com$/, "GitHub"], [/(^|\.)linear\.app$/, "Linear"],
  [/(^|\.)atlassian\.net$/, "Jira"], [/(^|\.)figma\.com$/, "Figma"], [/(^|\.)docs\.google\.com$/, "Google Docs"], [/(^|\.)loom\.com$/, "Loom"],
  [/^news\.ycombinator\.com$/, "Hacker News"], [/(^|\.)mobbin\.com$/, "Mobbin"], [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube"],
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "3 Dec" from 2026-12-03; nothing for anything that is not a real day. */
function shortDay(s: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return "";
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? "" : `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
}
/** The last segment of a path, by index scans (no regex on the author's text). */
function baseName(p: string): string {
  let end = p.length;
  while (end > 0 && (p[end - 1] === "/" || p[end - 1] === "\\")) end--;
  const at = Math.max(p.lastIndexOf("/", end - 1), p.lastIndexOf("\\", end - 1));
  return p.slice(at + 1, end) || p;
}
/** "lock.ts:88-104" splits into the path and its lines; anything else is all path. */
function pathLines(src: string): { path: string; a?: number; b?: number } {
  const c = src.lastIndexOf(":");
  if (c <= 0) return { path: src };
  const tail = src.slice(c + 1), dash = tail.indexOf("-");
  const a = dash < 0 ? tail : tail.slice(0, dash), b = dash < 0 ? a : tail.slice(dash + 1);
  const num = (t: string) => t.length > 0 && t.length < 9 && [...t].every((ch) => ch >= "0" && ch <= "9");
  return num(a) && num(b) ? { path: src.slice(0, c), a: Number(a), b: Number(b) } : { path: src };
}
/** A file name for a chip: as is when short, else without its extension, cut at a word. */
function fileWords(name: string): string {
  if ([...name].length <= 28) return name;
  const dot = name.lastIndexOf(".");
  return clipWords(dot > 0 ? name.slice(0, dot) : name, 28);
}
const lineWords = (a: number, b: number): string => (b > a ? `L${a} to ${b}` : `L${a}`);
/** At most n characters, cut at a word where one is close, with an ellipsis. Counts characters, never half a surrogate pair. */
function clipWords(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if ([...t].length <= n) return t;
  const cut = clip(t, n - 1), sp = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("-"), cut.lastIndexOf("_"));
  return `${sp > cut.length / 2 ? cut.slice(0, sp) : cut}\u2026`;
}
/** A record link's short name: the provider, and a ticket's own id. */
export function refName(f: { kind: string; provider?: string; id?: string; target: string; href?: string }): string {
  if (f.kind === "link") return linkName(f.href ?? f.target);
  if (f.kind === "ticket") return `${({ linear: "Linear", jira: "Jira", "github-issue": "GitHub" } as Record<string, string>)[f.provider ?? ""] ?? "Ticket"}${f.id ? ` ${clipWords(f.id, 16)}` : ""}`;
  // A record in another doc is named by that doc's file, without the folder or the .md.
  if (f.kind === "doc") return clipWords((f.target.slice(0, Math.max(f.target.indexOf("#"), 0)).split("/").pop() ?? "").replace(/\.(md|markdown)$/i, "") || "Doc", 24);
  return ({ github: "GitHub", notion: "Notion", slack: "Slack" } as Record<string, string>)[f.kind] ?? "Link";
}
/**
 * What a sources chip calls one source, in a few words: "ttl.ts L10 to 24", "Slack, 3 Dec", "Linear ENG-412", "Paywell SCA timing guide".
 * Empty for evidence that names no source (the chip then counts instead). Plain text only: the caller escapes it.
 */
export function sourceName(r: DocRecord): string {
  const src = evidenceSource(r).trim();
  const day = shortDay(r.extra.date);
  if (src) {
    if (/^https:\/\//i.test(src)) {
      let host = "";
      try { host = new URL(src).hostname.replace(/^www\./, "").toLowerCase(); } catch { /* shown as text below */ }
      if (host) {
        const known = HOST_NAMES.find(([re]) => re.test(host))?.[1];
        return `${known ?? clipWords(host, 28)}${day ? `, ${day}` : ""}`;
      }
    }
    const cite = parseCitation(src);
    if (cite.kind === "cite") return `${fileWords(baseName(cite.cite.path))} ${lineWords(cite.cite.start, cite.cite.end)}`;
    if (REPO_PATH.test(src) || localPathSrc(src)) {
      const pl = pathLines(src);
      return `${fileWords(baseName(pl.path))}${pl.a !== undefined ? ` ${lineWords(pl.a, pl.b ?? pl.a)}` : ""}`;
    }
    return `${clipWords(src, 32)}${day ? `, ${day}` : ""}`;
  }
  return r.refs?.length ? refName(r.refs[0]!) : "";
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
  /** What the records support, by the rule below, counting the doc's evidence. */
  derived: number;
  /** Approved evidence records for the claim. */
  evidence: number;
  /** Evidence for the claim that is not approved yet: shown in the tooltip, worth nothing. */
  pending: number;
  /** Of the approved, those saying where they come from. */
  sourced: number;
  /** Open conflicts that name the claim or one of its evidence records. */
  disputed: number;
  /** The author set the level with confidence=. */
  override: boolean;
  /** Legacy (per-lens draw only): approved evidence only another lens shows. Always 0 with no lens. */
  elsewhere: number;
  /** The author's number is above what the evidence on the page supports. Drawn dashed, and check warns. */
  unsupported: boolean;
  /** The doc has at least one evidence record a reader can meet. Without any, no ring is drawn: thirty empty rings say nothing. */
  docHasEvidence: boolean;
  /** Legacy: the lens the count was made for. Unset in one view. */
  lens?: Audience;
}

/**
 * How sure a reader can be of a claim, from the records alone (no model). The rule, in order:
 * 1. The doc's evidence counts, whoever it was written for (one view: audience does not hide a record). Hidden records
 *    (visibility=hidden) do not. The "N evidence" chip beside the ring counts the same records, approved or not.
 * 2. Only approved records count (see counted): evidence and conflicts that are pending or draft are left out.
 *    No approved evidence for the claim: 0, an empty ring labelled "No evidence yet".
 * 3. Evidence is sourced when it says where it comes from (src=, source= or refs=).
 *    No sourced evidence: 1. Otherwise 2 plus the number sourced, at most 5.
 * 4. Each open conflict record that names the claim or one of its evidence takes 1 off, never below 1.
 *    A conflict marked explained or resolved no longer counts against the claim.
 * 5. An author's `confidence=1..5` is what the ring shows, but it does not hide the rule: when it is above what the
 *    evidence supports the ring is dashed and reads "Author-set 5 (no evidence on the page)".
 * Records with visibility=hidden are left out throughout: the ring must not leak that they exist.
 * `lens` is a legacy argument the one-view page no longer passes; check and the graph command never did.
 */
/** A doc's evidence by claim and its open conflicts, read once for a whole page instead of once per claim. */
export interface ConfidenceIndex { evidence: Map<string, DocRecord[]>; open: DocRecord[]; /** Legacy: lenses that show at least one evidence record. */ lenses: Set<Audience>; /** The doc has an evidence record a reader can meet. */ any: boolean }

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

/** The facts behind a ring, as words: what was counted and where. */
function confidenceFacts(c: Confidence, none: string): string {
  const where = c.lens ? "in this lens" : "in the doc";
  return [
    c.evidence ? `${c.evidence} approved evidence ${where} (${c.sourced ? `${c.sourced} ${c.sourced === 1 ? "names" : "name"} a source` : "none names a source"})` : none,
    ...(c.disputed ? [`${c.disputed} disputed`] : []),
    ...(c.pending ? [`${c.pending} not approved yet`] : []),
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
  if (c.pending) return "Evidence not approved yet";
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

/** Records a reader can meet (not hidden), and how many of them are waiting for a yes: pending only, a draft is not asking yet. */
export function reviewCounts(doc: Doc): { total: number; pending: number; unapproved: number } {
  const live = doc.records.filter((r) => r.visibility !== "hidden");
  // pending: what the readout counts. unapproved: pending and draft, what "Decided" waits on.
  return { total: live.length, pending: live.filter((r) => r.status === "pending").length, unapproved: live.filter((r) => r.status !== "approved").length };
}

/**
 * The records the author's Menu lists as "not signed off", in doc order: pending, not hidden, and not template text nobody has
 * written yet (a placeholder is never signed off in bulk). A draft is not asking yet. The page only offers these ids; the server
 * re-plans from the file before it approves any (server.ts /author/signoff).
 */
export function unsignedIds(doc: Doc): string[] {
  return doc.records.filter((r) => r.visibility !== "hidden" && r.status === "pending" && !isPlaceholder(r)).map((r) => r.id);
}
/** How many records a reader can see are approved: with unsignedIds, the Menu's quiet fraction ("12 of 102 approved"). */
export function signedCount(doc: Doc): number {
  return doc.records.filter((r) => r.visibility !== "hidden" && r.status === "approved").length;
}

const CONFLICT_LABELS: Record<ConflictState, string> = { open: "Open", explained: "Explained", resolved: "Resolved" };
const typeLabel = (t: RecordType) => t[0]!.toUpperCase() + t.slice(1);

/** Where a conflict stands, in one word: Open, Explained, Resolved. On the record it rides on the type label ("Conflict, open"). */
export const conflictWord = (r: DocRecord) => CONFLICT_LABELS[r.conflict?.state ?? "open"];

/** The author's resolution note under a conflict record, when there is one. The state word is on the record's label, not here. */
export function conflictStateHtml(r: DocRecord): string {
  const c = r.conflict ?? { state: "open" as const };
  return c.note ? `<p class="cx-foot"><span class="cx-note">${esc(c.note)}</span></p>` : "";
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

/** The panel: one two-sided row per conflict, A row shows both records. */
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
.contra-btn{display:inline-flex;align-items:center;min-height:44px;margin-left:auto;padding:0 14px;border:1px solid var(--k-conflict);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer;white-space:nowrap}
.contra-btn:hover,.contra-btn[aria-expanded="true"]{background:var(--k-conflict);color:var(--paper)}
.contra-btn+.why-btn{margin-left:0}
.contra{position:fixed;z-index:7;top:76px;right:max(var(--pad),calc((100vw - 1180px)/2));width:min(420px,calc(100vw - 2*var(--pad)));max-height:calc(100dvh - 96px);overflow-y:auto;padding:14px 16px 16px;border:1px solid var(--ink);border-radius:var(--r);background:var(--paper);box-shadow:var(--shadow)}
.cx-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}
.cx-head h2{font:600 var(--t4)/1.2 var(--serif)}
.cx-count{color:var(--graphite);font:500 var(--t2)/1.3 var(--sans);font-variant-numeric:lining-nums}
.cx-close{min-height:44px;min-width:44px;margin:-8px -8px -8px auto;padding:0 8px;border:0;background:none;color:var(--blue);font:700 var(--t2)/1 var(--sans);cursor:pointer;text-decoration:underline;text-underline-offset:.2em}
.cx-lede{margin:4px 0 0;color:var(--graphite);font:500 var(--t2)/1.45 var(--sans)}
.cx-list{display:grid;gap:14px;margin-top:12px}
.cx{min-width:0}
.cx-go{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);width:100%;padding:0;border:1px solid var(--hair);border-radius:var(--r);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}
.cx-go:hover{border-color:var(--ink)}
.cx-side{display:flex;flex-direction:column;gap:4px;min-width:0;padding:9px 10px;border-top:3px solid var(--k,var(--graphite))}
.cx-t{font:600 var(--t2)/1.35 var(--serif);font-size:15px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.cx-vs{display:flex;align-items:center;padding:0 8px;border-left:1px solid var(--hair);border-right:1px solid var(--hair);color:var(--k-conflict);font:600 var(--t2)/1 var(--sans)}
.cx-text{margin:8px 0 0;font:500 var(--t2)/1.45 var(--sans)}
.cx-foot,.rbody .cx-foot{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:6px 0 0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rbody .cx-foot{margin:var(--s2) 0 0;font-family:var(--serif)}
.cx-chip{display:inline-flex;align-items:center;min-height:22px;padding:2px 8px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:600 var(--t2)/1.2 var(--sans);white-space:nowrap}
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
.sec-more:not([hidden]){display:block;min-height:0;padding:0;border:0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.sec-more::before,.sec-more::after{content:none}}
.conf{position:relative;display:inline-flex;flex:none;width:28px;height:28px;color:var(--ink);order:1;margin-left:auto}
.conf svg{width:28px;height:28px}
.conf .ring-v{stroke:var(--k-claim)}
.conf-disputed .ring-v{stroke:var(--k-conflict)}
.conf-n{position:absolute;inset:0;display:grid;place-items:center;font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums}
.conf[data-level="0"] .conf-n{color:var(--graphite)}
.conf-set .ring-t{stroke:var(--ink);stroke-width:1.5;stroke-dasharray:3 2.6}
.conf-l{order:1;color:var(--graphite);font:600 var(--t2)/1.2 var(--sans);white-space:nowrap}
.conf-set+.conf-l{color:var(--ink)}
@media (min-width:1000px){.rec>summary>.conf{grid-column:3;grid-row:1;justify-self:start;margin:1px 0 0}
.rec>summary>.conf-l{grid-column:3;grid-row:1;justify-self:start;margin:9px 0 0 38px}}
@media print{.conf{print-color-adjust:exact}}
.ev-src{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:var(--s2) 0 0;max-width:62ch;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans)}
.ev-src-k{flex:none;color:var(--graphite);font:600 var(--t2)/1.45 var(--sans)}
.ev-src-l{color:var(--blue);min-width:0;overflow-wrap:anywhere}
.ev-src-p{min-width:0;font:500 13px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-style:normal}
.ev-src-t{min-width:0;overflow-wrap:anywhere}
.ev-src-flag{padding:1px 6px;border:1px dashed var(--amber);border-radius:3px;color:var(--ink);font:600 var(--t2)/1.5 var(--sans);white-space:nowrap}
.ev-src-none{color:var(--graphite);font-style:italic}
.tz{display:none}
.rec[data-tzc]>.rbody>.tz{display:block;margin:0}
.rec[data-tzc="1"]>.rbody>.body{display:none}
.tz-btn{display:flex;align-items:baseline;gap:6px 14px;width:100%;min-height:44px;padding:8px 0;border:0;border-bottom:1px dashed var(--hair);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}
.tz-t{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite)}
.tz-n{flex:none;color:var(--blue);font:700 var(--t2)/1.3 var(--sans);white-space:nowrap}
.tz-btn:hover .tz-n{text-decoration:underline;text-underline-offset:.2em}
.tz-btn[aria-expanded="true"]{min-height:32px;padding:2px 0;border-bottom:0;justify-content:flex-end}
.tz-btn[aria-expanded="true"] .tz-t{display:none}
.rec[data-tzc="0"]>.rbody>.body{margin-top:0}
.sec-more{position:relative;display:inline-flex;width:fit-content;justify-self:start;align-self:flex-start;align-items:center;gap:7px;min-height:30px;padding:4px 12px 4px 10px;border:1px solid var(--k-evidence);border-radius:var(--round);background:none;color:var(--k-evidence);font:600 var(--t2)/1.2 var(--sans);white-space:nowrap;cursor:pointer}
.sec-more::before{content:"+";font-size:var(--t2);line-height:1}
.sec-more[aria-expanded="true"]::before{content:"\\2212"}
.sec-more::after{content:"";position:absolute;inset:-7px 0}
/* The source chip: a quiet line of text after the claim. Its box is 44px tall for the thumb; the empty part overlaps the gap, not the text. */
.ev-chip{display:flex;align-items:center;gap:var(--s1);width:fit-content;min-height:44px;margin:calc(var(--s2) * -1) 0 calc(var(--s3) * -1);padding:0;border:0;border-radius:0;background:none;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans);white-space:nowrap;cursor:pointer}
.ev-chip>.ev-lbl{text-decoration:underline;text-decoration-color:currentColor;text-underline-offset:.25em}
/* A reader on a phone: main stops 44px short on the right for the floating mark (render.ts). A drawn record's frame takes that gutter back, so it is as wide as on the author's page (r3-polish 5); its text and notes keep the inset. A stacked mock does not scroll on its own, so the side panel's fade mask (render.ts), which would clip it to the record's box, is off. */
@media (max-width:699px){html:not([data-author]) .rec>.rbody>figure{margin-right:-44px}html:not([data-author]) .doc-section>.rec[data-type="mock"]{-webkit-mask-image:none;mask-image:none}}
/* One disclosure glyph (P4): a small graphite chevron drawn with two borders, right when shut and down when open, on every fold row (source chips, folds, a chart's data table, a drawn record's or mock's Steps · N). */
:is(.ev-chip,.fold>summary,.rec .ch-data>summary,.pb-fold>summary)::before{content:"";flex:none;display:inline-block;box-sizing:border-box;width:7px;height:7px;margin:0 var(--s1) 0 2px;border:solid currentColor;border-width:0 1.5px 1.5px 0;color:var(--graphite);transform:rotate(-45deg);transition:transform 120ms var(--ease)}
:is(.ev-chip[aria-expanded="true"],.fold[open]>summary,.rec .ch-data[open]>summary,.pb-fold[open]>summary)::before{transform:rotate(45deg)}
.rec .ch-data>summary{display:flex;align-items:center;gap:var(--s1);list-style:none}
.rec .ch-data>summary::-webkit-details-marker{display:none}
.ev-chip:hover{color:var(--ink)}
@media (prefers-reduced-motion:reduce){:is(.ev-chip,.fold>summary,.rec .ch-data>summary,.pb-fold>summary)::before{transition:none}}
/* What backs a claim: secondary type, one hairline hanging in the gutter so the text keeps the edge. Evidence a conflict names is the same shape in amber and is never tucked. */
.evidence,.ev-pending{margin:var(--s1) 0 var(--s4) -14px;padding-left:12px;border-left:2px solid var(--hair);font-size:var(--t2);line-height:1.55;color:var(--graphite);max-width:62ch}
.ev-pending{border-left:2px dashed var(--warn)}
.evidence>.rec,.ev-pending>.rec{margin:0 0 var(--s3);padding:0}
.evidence>.rec:last-child,.ev-pending>.rec:last-child{margin-bottom:0}
.evidence .rbody,.ev-pending .rbody{max-width:none}
.evidence .rbody p,.ev-pending .rbody p{margin-top:var(--s2)}
.evidence .rbody>.body>p:first-child,.ev-pending .rbody>.body>p:first-child{margin-top:0}
.evidence .refs,.ev-pending .refs{margin-top:var(--s2)}
.evidence[data-chip="1"]{display:none}
.rbody>.evidence:not([data-chip]),.rbody>.ev-pending{margin-top:var(--s2)}
.dec-stub{display:flex;align-items:center;width:fit-content;min-height:44px;margin-top:4px;padding:0;border:0;border-bottom:1px dashed var(--k-decision);background:none;color:var(--ink);font:700 var(--t2)/1.3 var(--sans);text-align:left;cursor:pointer}
.dec-stub:hover{border-bottom-style:solid}
@media print{.dec-stub[aria-expanded="true"]{display:none!important}}
.sec-more:hover{border-color:var(--ink);background:color-mix(in oklch,var(--ink) 6%,var(--paper))}
@media print{.doc-section>.rec[data-lead]>.rbody>.body{display:block!important;-webkit-line-clamp:none!important;overflow:visible!important}}
/* Show all / Show less sits at the end of the words it opens or closes, on the text's left edge, as wide as its words. */
.ev-more{display:block;justify-self:start;width:fit-content;text-align:left;min-height:44px;padding:0;border:0;background:none;color:var(--blue);font:700 var(--t2)/1 var(--sans);text-decoration:underline;text-underline-offset:.2em;cursor:pointer}
/* The read line is not drawn: it is a live region for a screen reader. */
.rl-short{display:none}
@media (max-width:699px){.rl-long{display:none}.rl-short{display:inline}}
@media print{.tz{display:none!important}.rec[data-tzc="1"]>.rbody>.body{display:block}}
`;

/**
 * The read line's arithmetic, shared by the page script and the tests. Plain JS, no DOM; needs DOM_JS before it.
 */
export const READ_JS = `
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

/** Page script. Uses main, the functions of DOM_JS and READ_JS, and buildJump, graphDepth in scope. */
export const READER_SCRIPT = `
// "Show only approved": kept on main for this visit. Nothing on the page turns it on any more (Review N replaced its button); the hooks stay for the graph code.
function approvedOnly(){return main.getAttribute("data-approved-only")==="1";}
// The lede sits above the sections: it follows the same rule.
function pendSync(){const on=approvedOnly();main.querySelectorAll(".view-lede > .rec").forEach(r=>{setHid(r,on&&r.getAttribute("data-status")!=="approved");});}
function setApprovedOnly(on){
  if(on)main.setAttribute("data-approved-only","1");else main.removeAttribute("data-approved-only");
  main.querySelectorAll(".doc-section").forEach(secSync);
  pendSync();
  buildJump();graphDepth();readSync();
}
// The sources group opens when the reader opened it by hand, and by default at All; data-evo="0" is the reader closing it again at All.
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
// A record's sources chip: the count of what it opens, and whether the group under it is open. Closed unless the reader (or a jump) opened it: data-evo="1".
function evSync(el){
  const chip=ownBtn(el,".ev-chip");if(!chip)return;
  const only=approvedOnly(),open=el.getAttribute("data-evo")==="1";
  const box=kid(chip.parentElement,"evidence");
  // The count is of what the chip opens: the settled evidence (with the approved-only filter on, the approved ones) and the record's own links.
  let n=0;
  // The label names the first source it opens and counts the rest ("ttl.ts L10 to 24 +2"); with nothing named it counts ("3 sources").
  if(box){const items=[...box.children].filter(c=>c.classList.contains("rec")&&!(only&&c.getAttribute("data-status")!=="approved")).concat([...box.querySelectorAll(".refs .ref")]);n=items.length;const first=(items.find(c=>c.getAttribute("data-sn"))||{getAttribute:()=>""}).getAttribute("data-sn");setText(kid(chip,"ev-lbl")||chip,(first?first+(n>1?" +"+(n-1):""):n+(n===1?" source":" sources"))+(box.querySelector(".status-drift")?", code changed":"")+(chip.getAttribute("data-stale")||""));}
  setHid(chip,!box||n===0);setAttr(chip,"aria-expanded",String(open));
  if(box)setAttr(box,"data-chip",open?"0":"1");
}
// What the page shows of one section: the "Show only approved" filter (a record not approved leaves the page, and what hangs under it),
// the sources chips, the folded text behind a drawing, and the empty states. Records inside a fold count like any other:
// a fold, a row of tiles or a section whose records are all gone goes with them. Run at load and after the filter changes.
function secSync(sec){
  const only=approvedOnly();
  sec.querySelectorAll(".rec").forEach(el=>{
    setHid(el,only&&el.getAttribute("data-status")!=="approved");
    evSync(el);
    teaserSet(el,el.getAttribute("data-tz")==="1");
  });
  // A pending group whose records the filter took away has nothing to say.
  sec.querySelectorAll(".ev-pending").forEach(g=>{setHid(g,[...g.children].filter(c=>c.classList.contains("rec")).every(c=>c.hidden));});
  sec.querySelectorAll(".tiles").forEach(t=>{setHid(t,[...t.children].every(r=>r.hidden));});
  sec.querySelectorAll(".fold").forEach(f=>{setHid(f,[...f.querySelectorAll(":scope > .fold-body > .rec")].every(r=>r.hidden));});
  // With the filter on, a section that holds nothing approved says so instead of going blank or missing.
  const tops=[...sec.querySelectorAll(":scope > .rec, :scope > .tiles > .rec, :scope > .fold > .fold-body > .rec")];
  const pend=tops.filter(r=>r.dataset.status!=="approved").length;
  const none=only&&tops.length>0&&pend===tops.length;
  const empty=kid(sec,"sec-empty");
  if(empty){setHid(empty,!none);setText(empty,none?"Nothing approved in this section yet ("+pend+(pend===1?" needs":" need")+" your review).":"");}
  setHid(sec,!none&&tops.length>0&&tops.every(r=>r.hidden));
  capLater();
}
// A tall evidence card is capped by the stylesheet. The "Show all" button appears only where text is cut.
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
  const c=e.target.closest(".ev-chip");if(!c)return;
  const el=c.closest(".rec");
  el.setAttribute("data-evo",c.getAttribute("aria-expanded")==="true"?"0":"1");
  evSync(el);graphDepth();readSync();
});
// Reveal-on-jump. A link to a record opens what holds it: every fold above it, and the sources chip of the record it is evidence for.
// "Show only approved" gives way when it took the record off the page. Returns the record, or null when the doc has no such record.
// (The second argument is the old same-lens flag; it is ignored.)
function revealRecord(id){
  let rec=findRec(id);
  if(!rec)return null;
  // "Show only approved" took the record (or the one it hangs under) off the page: the filter gives way to the jump.
  if(approvedOnly()){
    let pend=false;
    for(let r=rec;r;r=r.parentElement?r.parentElement.closest(".rec"):null)if(r.getAttribute("data-status")!=="approved")pend=true;
    if(pend){setApprovedOnly(false);say("Showing pending records too, to show this one");rec=findRec(id);if(!rec)return null;}
  }
  let moved=false;
  for(let p=rec.parentElement;p;p=p.parentElement){
    if(p.tagName==="DETAILS"&&p.classList.contains("fold")&&!p.open){p.open=true;moved=true;}
    if(p.classList.contains("evidence")){
      const owner=p.parentElement?p.parentElement.closest(".rec"):null;
      if(owner&&owner.getAttribute("data-evo")!=="1"){owner.setAttribute("data-evo","1");evSync(owner);moved=true;}
    }
  }
  if(moved)graphDepth();
  if(rec.hasAttribute("data-tzc")){rec.setAttribute("data-tzo","1");teaserSet(rec,true);}
  // The reader asked for this record: its text is not cut to a few lines either.
  // Only text that is cut: a short record never gets a "Show less" for words it never hid.
  if(ownBtn(rec,".ev-more")){const bd=kid(kid(rec,"rbody"),"body");if(bd&&(bd.scrollHeight||0)>(bd.clientHeight||0)+2){rec.setAttribute("data-uncap","1");capLater();}}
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
  if(!first){if(typeof navTell==="function")navTell("That record is not in this doc");else say("That record is not in this doc");return;}
  // Revealing the second may have redrawn the section: the first is looked up again.
  first=findRec(first.getAttribute("data-record-id"))||first;
  for(const rec of [first,second]){
    if(!rec)continue;
    let p=rec.parentElement?rec.parentElement.closest("details"):null;
    while(p){p.open=true;p=p.parentElement?p.parentElement.closest("details"):null;}
    rec.open=true;flashOnly(rec);
  }
  first.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:"center"});
  const s=first.querySelector("summary");if(s){s.classList.add("jf");s.addEventListener("blur",()=>s.classList.remove("jf"),{once:true});s.focus({preventScroll:true});}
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
  // A sources box behind its closed chip (data-chip="1", hidden by CSS) is not on screen either.
  const ok=!(p.matches("details")&&!p.open)&&p.getAttribute("data-chip")!=="1"&&onScreen(p,seen);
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
  // "Showing N of N blocks" is the author's: a reader gets the reading time in the meta line and nothing else.
  if(document.documentElement.hasAttribute("data-author"))readEl.replaceChildren(span("rl-long",false),span("rl-short",true));
  // Reading time for what is open on the page, the last-but-one item of the meta line (it stays hidden without script).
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
// Only records and folds matter: the graph panel, Connections and list views toggle too and change nothing the line counts.
main.addEventListener("toggle",(e)=>{
  const t=e.target;if(!t||!t.classList||!(t.classList.contains("rec")||t.classList.contains("fold")))return;
  readSync();capLater();
},true);
`;
