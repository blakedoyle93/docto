import { markdownToHtml, markdownToHtmlParts } from "./markdown.js";
import { safeUrl } from "./url-policy.js";
import { citeDrift } from "./cite-shape.js";
import { REVIEW_LABELS, plainInline, recordTitle as title, type Doc, type DocRecord, type RecordType } from "./records.js";
import type { DocRefLoad } from "./cite-doc.js";
import { decisionModel, shortDate, type DecisionModel } from "./decisions.js";
import { capturedAge, checkedWords, refsAge, reviewDue, verifiedLine } from "./refresh.js";
import { TRAIL_CSS, TRAIL_SCRIPT, changedChip, decisionMetaHtml, decisionPartners, docMetaHtml, linkWords, supersededLineHtml, trailHtml, whyHtml } from "./decisions-view.js";
import { CHROME_CSS, CHROME_SCRIPT, menuHtml, shareHtml, guideLeft } from "./chrome-client.js";
import { fontCss } from "./fonts.js";
import { createHash } from "node:crypto";
import { ASK_CSS, askHtml, askScript } from "./ask-client.js";
import { AUTHOR_CSS, authorScript } from "./author-client.js";
import { WALK_CSS, walkScript } from "./walkthrough-client.js";
import { currentValues, TEXT_TYPES } from "./edit.js";
import { VISUAL_TYPES, foldPlan, viewTop, type PlanItem } from "./order.js";
export { VISUAL_TYPES };
import { LOGO_DARK_CSS, faviconLink, logoSvg } from "./logo.js";
import { STORE_JS } from "./store-client.js";
import { MOCK_CSS, MOCK_SCRIPT, frameScript, mockHtml } from "./mock-view.js";
import { drawDiagram } from "./diagram.js";
import { flowRecordHtml } from "./flow-view.js";
import { CHANGELOG_CSS, CHANGELOG_SCRIPT, changeChip, changelogHtml } from "./changelog-view.js";
import type { Changelog } from "./changelog.js";
import { TIMELINE_CSS, TIMELINE_SCRIPT, timelineRecordHtml } from "./timeline-view.js";
import { SCHEMA_CSS, SCHEMA_SCRIPT, schemaRecordHtml } from "./schema-view.js";
import { SEQ_CSS, SEQ_SCRIPT, sequenceRecordHtml } from "./sequence-view.js";
import { PLAYBACK_CSS, PLAYBACK_SCRIPT } from "./playback.js";
import { ELEMENTS_CSS, elAttrs, elementMap, tableAttrs } from "./elements.js";
import { CHART_CSS, CHART_SCRIPT, chartHtml } from "./chart-view.js";
import { buildGraph, filterGraph, type RecordGraph } from "./graph.js";
import { GRAPH_CSS, GRAPH_SCRIPT, relationsHtml, graphPanelHtml } from "./graph-view.js";
import { MD_TABLE_CSS, TABLE_JS } from "./md-table.js";
import { CODE_CSS, CODE_JS } from "./code-block.js";
import { excerptHtml, type Excerpt } from "./excerpt.js";
import { asReviewed } from "./figure.js";
import { FIGURE_CSS, FIGURE_JS, IMPACT_CSS, INTAKE_CSS, OPTIONS_CSS, figureHtml, impactHtml, optionsHtml, problemHtml } from "./intake-view.js";
import type { FigureLoad, Ref } from "./records.js";
import { approvalLine, docApprovalLine } from "./approval.js";
import { READ_JS, READER_CSS, READER_SCRIPT, isTeaserVisual, claimConfidence, confidenceIndex, type ConfidenceIndex, confidenceHtml, conflictStateHtml, conflictWord, contraPanelHtml, evidenceSourceLine, refName, signedCount, sourceName, unsignedIds, isTeased, readAttrs, teaserBodyId, teaserHtml } from "./reader.js";
import { NAV_CSS, NAV_JS, NAV_SCRIPT, navNoteHtml } from "./nav-client.js";
import { PRINT_SCRIPT, printCss } from "./print.js";
import { FORCED_CSS } from "./forced-colors.js";
import { KIT_CSS, kitMetaHtml, needsAttention, statusLineHtml } from "./po-kit-view.js";
import { A11Y_CSS, A11Y_SCRIPT, SKIP_HTML } from "./a11y.js";
import { guideData } from "./guide.js";
import { ROBOTS_META, descriptionMeta, ogMeta } from "./seo-meta.js";
import { GUIDE_ID, BODIES_ID, RAW_ID, VALS_ID, FIGS_ID, META_AUTHOR, META_BASE, META_UNDO, META_DOC, META_DOC_KEY, META_DOC_TITLE, STORAGE_PREFIX, SAVED_ID, TITLE_SUFFIX, WORDMARK, MARK_ID } from "./brand.js";

export { markdownToHtml };

/** What a screen reader hears before a callout: the tone in words, so colour is never the only cue. */
const NOTE_TONE_WORDS = { info: "Info", warn: "Caution", tip: "Tip" } as const;

/** The record icon's name: a drawing, image or table is commented on as a whole; a text record as itself. */
const WHOLE_WORDS: Partial<Record<RecordType, string>> = { flow: "flow", sequence: "sequence", timeline: "timeline", schema: "schema", chart: "chart", mock: "mock", diagram: "diagram", figure: "image", options: "table" };
function recCommentLabel(t: RecordType, source?: string): string {
  const w = WHOLE_WORDS[t];
  // A source is named for its source (scan, P26): a record with two sources had two "Comment on this evidence" buttons.
  if (t === "evidence" && source) return `Comment on ${source}`;
  return w ? `Comment on the whole ${w}` : `Comment on this ${t}`;
}
/** What a source's own controls call it: its source name, with a number when two sources under one record share that name ("Hacker News 2"). Empty when it names none. */
function ownSourceName(r: DocRecord, par: DocRecord | undefined, ctx: DrawCtx): string {
  if (r.type !== "evidence") return "";
  const name = sourceName(r);
  if (!name || !par) return name;
  const same = (ctx.byParent.get(par.id) ?? []).filter((x) => x.type === "evidence" && sourceName(x) === name);
  return same.length > 1 ? `${name} ${same.indexOf(r) + 1}` : name;
}

const TYPE_LABELS: Record<RecordType, string> = {
  note: "Note",
  problem: "Problem",
  impact: "Impact",
  claim: "Claim",
  evidence: "Evidence",
  decision: "Decision",
  options: "Options",
  figure: "Figure",
  conflict: "Conflict",
  risk: "Risk",
  term: "Term",
  goal: "Goal",
  action: "Action",
  assumption: "Assumption",
  requirement: "Requirement",
  diagram: "Diagram",
  flow: "Flow",
  sequence: "Sequence",
  timeline: "Timeline",
  schema: "Schema",
  chart: "Chart",
  mock: "Mock",
  summary: "Summary",
  answer: "Answer",
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A record is written open unless its author collapsed it: the detail level decides what is on the page, not whether
 * a reader has to click each title row. (It was: only depth=summary records open, so a doc of plain \`add\` commands,
 * all depth=detail, read as a list of closed rows at every level but All.)
 */
function isOpen(r: DocRecord): boolean {
  // A tile has no closed form.
  if (r.type === "impact") return true;
  return r.visibility !== "collapsed";
}

const TICKET_LABELS: Record<string, string> = { linear: "Linear", jira: "Jira", "github-issue": "GitHub issue" };

/** A ticket chip: provider, id, the status the author or the refresh pass set, and the day it was checked. A plain link; nothing is fetched. */
function ticketHtml(f: Ref, age?: RefsAge): string {
  const st = [f.status ?? "", age ? checkedWords(age) : ""].filter(Boolean).join(", ");
  return (
    `<a class="ref ref-ticket" data-sn="${escapeHtml(refName(f))}" href="${escapeHtml(safeUrl(f.href) ?? "#")}" target="_blank" rel="noopener noreferrer">` +
    `<span class="ref-k">${TICKET_LABELS[f.provider ?? ""] ?? "Ticket"}</span> <span class="tk-id">${escapeHtml(f.id ?? "")}</span>` +
    (st ? `<span class="tk-st${age?.stale ? " tk-old" : ""}">${escapeHtml(st.charAt(0).toUpperCase() + st.slice(1))}</span>` : "") +
    `</a>`
  );
}

type RefsAge = NonNullable<ReturnType<typeof refsAge>>;

/** A record's links. The refresh pass's day rides on each ticket chip; with no ticket it closes the row as one quiet "Checked 9 Dec". */
/** A record's links out. A doc ref is not one of them: it is drawn as a quoted block under the text (docRefsHtml). */
const linkRefs = (r: DocRecord): Ref[] => (r.refs ?? []).filter((f) => f.kind !== "doc");

/** One paragraph of quoted words per blank-line block, as plain text: marks dropped, nothing from the other doc is a link or markup here. */
function quoteHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((p) => p.split("\n").map((l) => escapeHtml(plainInline(l.replace(/^[ \t]{0,3}#{1,6}[ \t]+/, "")).trimEnd())).filter((l) => l.trim() !== "").join("<br>"))
    .filter(Boolean)
    .map((p) => `<p>${p}</p>`)
    .join("");
}

/**
 * The records other docs lend this one (refs="doc:other.md#id"): each as a quoted block with a chip naming the doc it
 * is from. Read at build (cite-doc.ts); a source that changed since a person's cite-check says "Changed in source",
 * and a ref that names nothing readable is one quiet warning line.
 */
function docRefsHtml(r: DocRecord, ctx: Pick<DrawCtx, "docRefs">): string {
  const list = ctx.docRefs?.get(r.id);
  if (!list?.length) return "";
  return list
    .map((l) => {
      const ref = escapeHtml(l.target);
      if (l.status === "missing") return `<p class="xq xq-missing" data-xq="${ref}"><b>Linked record not shown</b> <span class="xq-why">${escapeHtml(l.target)}</span></p>`;
      const name = escapeHtml(l.docTitle || l.path);
      const doc = l.href ? `<a class="xq-doc" href="${escapeHtml(l.href)}">${name}</a>` : `<span class="xq-doc">${name}</span>`;
      const drift = l.status === "drifted" ? `<span class="xq-flag">Changed in source${l.on ? ` since ${escapeHtml(shortDate(l.on))}` : ""}</span>` : "";
      const review = l.review && l.review !== "approved" ? `<span class="xq-rev">${REVIEW_LABELS[l.review]}</span>` : "";
      const kind = `<span class="xq-kind">${l.type ? TYPE_LABELS[l.type] : "Record"}${l.shown ? "" : `: ${escapeHtml(l.title ?? l.id)}`}</span>`;
      return `<figure class="xq${l.status === "drifted" ? " xq-drift" : ""}" data-xq="${ref}">${l.shown ? `<blockquote class="xq-text">${quoteHtml(l.shown)}</blockquote>` : ""}<figcaption class="xq-head"><span class="xq-from">From</span> ${doc}${kind}${review}${drift}</figcaption></figure>`;
    })
    .join("");
}

/** A link ref in words (P6): the kind in graphite, then what it is ("GitHub acme/app#12", "Slack thread", "CHK-431", "Figma"). */
function refWords(f: Ref): string {
  if (f.kind === "github" && !/^https:\/\//i.test(f.target)) return `<span class="ref-k">GitHub</span> <span class="ref-t">${escapeHtml(f.target)}</span>`;
  const w = linkWords(f.href);
  const k = ["GitHub", "Slack", "Notion", "Linear"].find((x) => w.startsWith(`${x} `));
  return k ? `<span class="ref-k">${k}</span> <span class="ref-t">${escapeHtml(w.slice(k.length + 1))}</span>` : `<span class="ref-t">${escapeHtml(w)}</span>`;
}

/** A record's links, in a .refs row; bare gives the items alone, for a source line that holds them without a fold. */
function refsHtml(r: DocRecord, ctx: Pick<DrawCtx, "doc" | "today">, bare = false): string {
  const age = refsAge(r, ctx.doc, ctx.today);
  const refs = linkRefs(r);
  if (!refs.length && !age) return "";
  const tickets = refs.some((f) => f.kind === "ticket");
  const words = age ? checkedWords(age) : "";
  return (
    (bare ? "" : `<span class="refs">`) +
    refs
      .map(
        (f) =>
          f.kind === "ticket" ? ticketHtml(f, age) :
          `<a class="ref ref-${f.kind}" data-sn="${escapeHtml(refName(f))}" href="${escapeHtml(safeUrl(f.href) ?? "#")}" target="_blank" rel="noopener noreferrer">${refWords(f)}</a>`,
      )
      .join("") +
    (age && !tickets ? `<span class="refs-ck${age.stale ? " tk-old" : ""}">${escapeHtml(words.charAt(0).toUpperCase() + words.slice(1))}</span>` : "") +
    (bare ? "" : `</span>`)
  );
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** What a record needs to know about the rest of the page. */
interface Near { prev: Map<DocRecord, DocRecord>; next: Map<DocRecord, DocRecord>; conflicts: Map<string, DocRecord[]>; byId: Map<string, DocRecord> }
const nearMemo = new WeakMap<object, Near>();
/**
 * Each listed record's neighbours in its section (nested and hidden records are not between two), the conflicts of each
 * section and the records by id: read from the doc once per draw. Asked for by every top-level record, so working it out
 * there read the whole list once per record (tests/limits-review.test.ts: time in proportion to size).
 */
function nearOf(ctx: { doc: Doc; childIds: Set<string> }): Near {
  let m = nearMemo.get(ctx);
  if (m) return m;
  m = { prev: new Map(), next: new Map(), conflicts: new Map(), byId: new Map() };
  const last = new Map<string, DocRecord>();
  for (const x of ctx.doc.records) {
    if (!m.byId.has(x.id)) m.byId.set(x.id, x);
    if (x.type === "conflict") { const l = m.conflicts.get(x.section); if (l) l.push(x); else m.conflicts.set(x.section, [x]); }
    if (x.visibility === "hidden" || ctx.childIds.has(x.id)) continue;
    const p = last.get(x.section);
    if (p) { m.prev.set(x, p); m.next.set(p, x); }
    last.set(x.section, x);
  }
  nearMemo.set(ctx, m);
  return m;
}

interface DrawCtx { /** Listing group of each top-level record (order.ts): 0 is pinned. */ groups: Map<string, number>; doc: Doc; graph: RecordGraph; confidence: ConfidenceIndex; byParent: Map<string, DocRecord[]>; /** Ids of records drawn nested inside another. */ childIds: Set<string>; ids: Set<string>; decisions: DecisionModel; /** Sections that draw a visual. */ visSecs: Set<string>; /** Summary records drawn above the sections. */ lede: Set<string>; figures?: Map<string, FigureLoad> | undefined; /** The records other docs lend this one, by holding record id (cite-doc.ts). */ docRefs?: Map<string, DocRefLoad[]> | undefined; changes?: Changelog | undefined; /** Cited code to show under an evidence record (excerpt.ts), by record id. Only a build the person opted in gives this. */ excerpts?: Map<string, Excerpt> | undefined; figureRefs?: boolean | undefined; simple?: boolean | undefined; /** The author page: the approval line stays in the record's footer (the author's menu reads it). */ author?: boolean | undefined; /** Today as YYYY-MM-DD, from the caller's clock: without it nothing is called stale. */ today?: string | undefined }

/** What the page needs from the disk, read by the caller: this module never touches a file. */
/** What a record's content hashes to: written on the page as data-hash and kept in a comment's anchor, so a comment can be told from one written on an earlier version of the record. */
export function recordHash(r: DocRecord): string {
  return createHash("sha1").update(r.body).update("\0").update(r.mermaid ?? "").update("\0").update(r.caption ?? "").update("\0").update(JSON.stringify(r.chart ?? null)).update(JSON.stringify(r.mock ?? null)).update(r.flowSource ?? "").update(r.sequenceSource ?? "").update(r.timelineSource ?? "").digest("hex").slice(0, 8);
}

/**
 * The key a page files its own unsent comments and drafts under in the browser's storage: the doc id plus a hash of the
 * id and the title. Two built files with the same file name (every "index.html" source called doc.md) share one
 * file:// storage; the title in the key keeps their comments apart.
 */
export function docKeyOf(docId: string, title: string): string {
  return `${docId}:${createHash("sha1").update(docId).update("\0").update(title).digest("hex").slice(0, 10)}`;
}

export interface RenderAssets {
  figures?: Map<string, FigureLoad>;
  /** The records other docs lend this one (refs="doc:other.md#id"), read by the caller (cite-doc.ts loadDocRefs), by the id of the record that holds the ref. Without it a doc ref draws nothing. */
  docRefs?: Map<string, DocRefLoad[]>;
  /** Cited code to show under evidence records, by record id (excerpt.ts). Set only by a build the person opted in; no served page and no MCP tool sets it. */
  excerpts?: Map<string, Excerpt>;
  /** Name each image but leave its bytes out: the page holds them once, elsewhere. */
  figureRefs?: boolean;
  /** The doc id (reviews.ts docIdOf), written into the page so its comments are filed under the right doc. */
  docId?: string;
  /** The page is a file written by `build`, with no server behind it: its policy allows no connection at all. */
  standalone?: boolean;
  /** The comments saved beside the doc (what the served page's GET /reviews gives), embedded read-only in a built page so a copy opened from disk shows them. */
  saved?: unknown[];
  /** The calm reader view: no pending chips or confidence rings, no hover popovers, no Ask-with-AI, no record graph, contradictions panel or "Why we chose this" view. Author mode and a bare renderDoc keep the full view. */
  simple?: boolean;
  /** The page is one of a library (`library`): its header links back to the library's index.html. Never set by a single-doc build. */
  library?: boolean;
  /** The page is the author's: set by renderDoc. The approval stamp keeps its node in each record's footer (hidden by CSS) because the author's menu reads it. */
  author?: boolean;
  /** The doc's git change log (changelog.ts): a chip on each record it says changed, and a panel of commits. Read by the caller; nothing here touches git. */
  changes?: Changelog;
  /** Today as YYYY-MM-DD, read by the caller (DOCTO_NOW or the clock): a refs-checked day older than the doc's refs-stale-days says how old it is. Without it nothing is called stale. */
  today?: string;
}

/** The records a conflict sets against each other, as one line under its finding (P2, P4): Between "A" and "B", each a link to its record. A side the page does not draw is named, not linked; a hidden one is not named at all. */
function conflictHtml(r: DocRecord, ctx: DrawCtx): string {
  const q = (inner: string) => `\u201c${inner}\u201d`;
  const side = (id: string) => {
    const t = ctx.doc.records.find((x) => x.id === id);
    // A hidden record is absent from the output: no id, no title, whatever the parser let through.
    if (!t || t.visibility === "hidden") return `<span class="cf-side cf-out"><span class="cf-note">a record not shown here</span></span>`;
    if (!ctx.ids.has(id)) return `<span class="cf-side cf-out" data-type="${t.type}">${q(`<span class="cf-t">${escapeHtml(title(t))}</span>`)}<span class="cf-note">, not shown here</span></span>`;
    return `<span class="cf-side" data-type="${t.type}">${q(`<a class="cf-t" href="#rec-${escapeHtml(id)}" data-jump="${escapeHtml(id)}">${escapeHtml(title(t))}</a>`)}</span>`;
  };
  const [a, b] = r.between as [string, string];
  return `<p class="conflict">Between ${side(a)} and ${side(b)}</p>`;
}

/** Text records that can be a section's lead at Summary (PARA_T in the page script), nested evidence aside. */
const LEAD_TYPES: readonly RecordType[] = ["claim", "goal", "term", "answer", "summary"];
const STATUS_LABELS = REVIEW_LABELS;
/**
 * A diagram record, drawn at build time (diagram.ts): a flowchart as a flow, a sequenceDiagram as a sequence. The page
 * loads no Mermaid, so a source neither covers is shown as source with a note saying so.
 */
function diagramHtml(r: DocRecord): string {
  const cap = r.caption ?? "";
  const d = drawDiagram(r.mermaid ?? "");
  // The figure keeps the diagram class: the ask script reads a diagram's caption through it.
  if (d.kind === "flow") return flowRecordHtml(d.flow, cap, r.id).replace('<figure class="flowrec">', '<figure class="flowrec diagram">');
  if (d.kind === "sequence") return sequenceRecordHtml(d.seq, cap, r.id).replace('<figure class="seqrec"', '<figure class="seqrec diagram"');
  return (
    `<figure class="diagram failed"><p class="diagram-err">This diagram needs Mermaid, which this page does not load. Its source is shown instead.</p>` +
    `<pre class="diagram-src"><code>${escapeHtml(r.mermaid ?? "")}</code></pre><figcaption>${escapeHtml(cap)}</figcaption></figure>`
  );
}

/** `par` is the record this one is nested under (evidence under what it supports); `sec` the section it is drawn in. */
/** "Code changed since <day>": the last `docto cite-check` found the cited lines different. Words only: no checksum, no path. Shown in every build, a reader needs it most. */
function driftChip(r: DocRecord): string {
  const d = citeDrift(r);
  return d ? `<span class="status status-drift"><span>Code changed ${d.since ? `<span class="nb">since ${d.since}</span>` : "since the last check"}</span></span>` : "";
}

/** A note's markdown headings sit under the section's h2: # and ## become h3, deeper ones h4 to h6, so a note never adds an h1 or skips a level. The tags come from our own markdown step (no attributes, text escaped), so no text can write one. */
function demoteHeadings(html: string): string {
  return html.replace(/<(\/?)h([1-6])>/g, (_m, close: string, n: string) => `<${close}h${Math.min(6, Math.max(3, Number(n) + 1))}>`);
}

/** The types whose label changes what a reader does with the block. Every other type is told by its place and shape. */
// Action, assumption and requirement say their type in their one meta line under the sentence (po-kit-view.ts kitMetaHtml), not in a label row above it (P2, P6).
const LABELLED: readonly RecordType[] = ["decision", "risk", "term", "conflict"];

/** The visible type label of a record, or "": only on a decision, risk, term or conflict, and never when the section's own title already says it. A proposed decision always says Proposed (that is a state, not a type). */
function typeLabel(r: DocRecord, proposed: boolean, secTitle: string): string {
  if (proposed) return "Proposed";
  if (!LABELLED.includes(r.type)) return "";
  const word = TYPE_LABELS[r.type];
  return secTitle.toLowerCase().includes(word.toLowerCase()) ? "" : word;
}

const minorityMemo = new WeakMap<object, boolean>();
/** The amber underline on a draft claim stands out only while most of the doc is settled: with half or more pending it marks everything and says nothing. */
function pendingIsMinority(doc: Doc): boolean {
  let v = minorityMemo.get(doc);
  if (v === undefined) {
    const live = doc.records.filter((x) => x.visibility !== "hidden");
    v = live.filter((x) => x.status === "pending").length * 2 < live.length;
    minorityMemo.set(doc, v);
  }
  return v;
}

function renderRecord(r: DocRecord, children: DocRecord[], ctx: DrawCtx, par?: DocRecord, sec: string = r.section): string {
  const { byParent, graph } = ctx;
  // The one summary at the top of the page is the doc's lede: it is never folded.
  const teased = isTeased(r, ctx.visSecs.has(sec)) && !ctx.lede.has(r.id);
  let body = "";
  // The parts of a drawn record a comment can point at. The same keys are worked out by the server when it checks one.
  const els = elementMap(r);
  const used = new Set<string>();
  // HTML parts: a key goes on the first element that has it (two chart rows can share a label).
  const elAttr = (key: string) => { if (used.has(key)) return ""; used.add(key); return elAttrs(els.get(key)); };
  // A text body: the rows and cells of its markdown tables are parts too (the markers the converter leaves are filled in, or dropped).
  const bodyHtml = () => tableAttrs(markdownToHtmlParts(r.body), els);
  if (r.type === "diagram") {
    body = diagramHtml(r);
  } else if (r.type === "flow" && r.flow) {
    body = flowRecordHtml(r.flow, r.caption ?? "", r.id, els);
  } else if (r.type === "sequence" && r.sequence) {
    body = sequenceRecordHtml(r.sequence, r.caption ?? "", r.id, els);
  } else if (r.type === "timeline" && r.timeline) {
    body = timelineRecordHtml(r.timeline, r.caption ?? "", r.depth, r.id, elAttr, ctx.today);
  } else if (r.type === "schema" && r.schema) {
    body = schemaRecordHtml(r.schema, { id: r.id, caption: r.caption ?? "", elements: els, ...(r.extra.migration ? { migration: r.extra.migration } : {}), ...(ctx.doc.repoUrls ? { urls: ctx.doc.repoUrls } : {}) });
  } else if (r.type === "chart" && r.chart) {
    body = chartHtml(r, elAttr, (id) => {
      const s = ctx.doc.records.find((x) => x.id === id && x.visibility !== "hidden");
      return s ? title(s) : undefined;
    });
  } else if (r.type === "mock" && r.mock) {
    body = mockHtml(r, els);
  } else if (r.type === "figure" && r.figure) {
    body = figureHtml(r, ctx.figures?.get(r.id), !!ctx.figureRefs, (key) => elAttrs(els.get(key), { tab: false }), capturedAge(r.figure, ctx.doc, ctx.today));
  } else if (r.type === "options" && r.options) {
    body = optionsHtml(r, (id) => {
      const t = ctx.decisions.items.find((x) => x.r.id === id);
      return t ? { state: t.state, shown: ctx.ids.has(id) } : undefined;
    }, elAttr);
  } else if (r.type === "impact" && r.impact) {
    body = impactHtml(r, elAttr, ctx.confidence.open.some((x) => x.between?.includes(r.id)));
  } else if (r.type === "problem" && r.problem) {
    body = problemHtml(r);
  } else if (r.type === "conflict" && r.between) {
    // The finding first, then the two sides in one line, then the author's resolution note (P2, P4). The state word is on the label.
    body = `<div class="body">${bodyHtml()}</div>${conflictHtml(r, ctx)}${conflictStateHtml(r)}`;
  } else if (r.type === "note") {
    body = `<div class="body">${demoteHeadings(bodyHtml())}</div>`;
  } else if (r.type === "decision") {
    // The statement first, then one meta line under it (P2, P4).
    body = `<div class="body">${bodyHtml()}</div>${decisionMetaHtml(ctx.decisions, r)}`;
  } else if (r.type === "action" || r.type === "assumption" || r.type === "requirement") {
    // The sentence first, then one 14px line: state shape, type, state, owner, due (P2, P4).
    body = `<div class="body">${bodyHtml()}</div>${kitMetaHtml(r, ctx.doc.sections.find((x) => x.id === sec)?.title ?? "")}`;
  } else {
    body = teased ? `${teaserHtml(r)}<div class="body" id="${escapeHtml(teaserBodyId(r.id))}">${bodyHtml()}</div>` : `<div class="body">${bodyHtml()}</div>`;
    // Nested evidence: a tall card is capped at Summary and Detail, and this opens it.
    // The same button for a section's lead, which Summary cuts to a few lines. It shows only where text is cut.
    // A source's own opener is named for its source (data-of; reader.ts capSync keeps the name in step with Show all and Show less), so a claim and its
    // source no longer carry two controls both called "Show all".
    const of = par ? ownSourceName(r, par, ctx) : "";
    if (par || LEAD_TYPES.includes(r.type)) body += `<button type="button" class="ev-more" aria-expanded="false"${of ? ` data-of="${escapeHtml(of)}" aria-label="Show all of ${escapeHtml(of)}"` : ""} hidden>Show all</button>`;
    // Where the evidence comes from: outside the capped text, so it is never cut off or folded away.
    if (r.type === "evidence") body += evidenceSourceLine(r, ctx.doc.repoUrls) + (ctx.excerpts?.has(r.id) ? excerptHtml(ctx.excerpts.get(r.id) as Excerpt) : "");
  }
  // The ring says something only when it is low (1 or 2 of 5) or the claim is disputed: a row of 4s and 5s is noise.
  const cc = r.type === "claim" && !ctx.simple ? claimConfidence(ctx.doc, r, undefined, ctx.confidence) : undefined;
  const conf = cc && (cc.disputed > 0 || (cc.level >= 1 && cc.level <= 2)) ? confidenceHtml(cc) : "";
  // A claim's ring and its Changed link sit on its source line, in words (P3, P2): "checkout config · Confidence 2 of 5 · Changed 5 Dec".
  const chg = changedChip(ctx.decisions, r.id);
  const lineTail = r.type === "claim" ? `${conf ? `<span class="conf-w">${conf}<span aria-hidden="true">Confidence ${cc!.level} of 5</span></span>` : ""}${chg}` : "";
  // Author toolbar: the confidence the author wrote, if any.
  const cf = r.type === "claim" ? r.confidence : r.impact?.confidence;
  const dstate = r.type === "decision" ? ctx.decisions.items.find((t) => t.r === r)?.state : undefined;
  const kids = children.map((c) => renderRecord(c, byParent.get(c.id) ?? [], ctx, r, sec));
  // Evidence is tucked behind one quiet chip under its claim, and folds out in place. The author's chip holds evidence nobody approved yet too
  // (it wears its own pending rule when opened); a reader's holds only the approved. Evidence an open conflict names is never tucked:
  // it is its own group, in amber, on the author's page.
  const inConflict = (id: string) => ctx.confidence.open.some((x) => x.between?.includes(id));
  // Pick 4: the reader's chip holds the same sources as the author's. The reader, who most needs to check a claim, no longer sees less.
  const settled = (c: DocRecord) => !inConflict(c.id);
  const okKids = kids.filter((_, i) => settled(children[i]!));
  const waitKids = kids.filter((_, i) => !settled(children[i]!));
  // A record's own links (ticket, GitHub, Slack) are sources too: they sit in the group, not in a rail beside the claim. Evidence nested under a claim keeps its links under its own text.
  const inline = !!par || r.type === "evidence";
  const nRefs = inline ? 0 : linkRefs(r).length;
  const nSrc = okKids.length + nRefs;
  // The chip names its first source ("ttl.ts L10 to 24", "Slack, 3 Dec") and counts the rest ("+2"); with nothing named it counts.
  const names = [...children.filter(settled).map(sourceName), ...(inline ? [] : linkRefs(r).map(refName))];
  const first = names.find((n) => n) ?? "";
  const chipText = first ? `${first}${nSrc > 1 ? ` +${nSrc - 1}` : ""}` : `${nSrc} ${nSrc === 1 ? "source" : "sources"}`;
  const evId = `ev-${escapeHtml(r.id)}`;
  // The oldest stale refresh among what the chip folds away: the folded chip says it too, so nobody has to open it to see.
  const oldest = [...(inline ? [] : [r]), ...children.filter(settled)].map((c) => refsAge(c, ctx.doc, ctx.today)).filter((a): a is RefsAge => !!a?.stale).sort((a, b) => b.days - a.days)[0];
  const staleWords = oldest ? `, checked ${oldest.days} days ago` : "";
  // A record whose only sources are one or two links folds nothing: they print on its source line, opening the page itself (P4).
  const bare = !inline && !children.length && nRefs > 0 && nRefs <= 2;
  const nested = () =>
    (bare
      ? `<div class="src-line">${refsHtml(r, ctx, true)}${lineTail}</div>`
      : nSrc
      ? `<div class="src-wrap"><button type="button" class="ev-chip" aria-expanded="false" aria-controls="${evId}"${staleWords ? ` data-stale="${escapeHtml(staleWords)}"` : ""} hidden><span class="ev-lbl">${escapeHtml(chipText)}${children.some((c) => settled(c) && citeDrift(c)) ? ", code changed" : ""}${staleWords}</span></button>${lineTail ? `<span class="src-line src-tail">${lineTail}</span>` : ""}` +
        `<div class="evidence" id="${evId}" role="group" aria-label="Sources for this claim">${okKids.join("")}${inline ? "" : refsHtml(r, ctx)}</div></div>`
      : noSource
        ? `<div class="src-line"><span class="nosrc">No source</span>${lineTail}</div>`
        : lineTail
          ? `<div class="src-line">${lineTail}</div>`
          : "") +
    // What is left out of the chip: for the author only evidence a conflict names, drawn open. A reader sees neither it nor unapproved evidence, only the claim's own pending mark.
    (waitKids.length && ctx.author
      ? `<div class="ev-pending" role="group" aria-label="Evidence in conflict">${waitKids.join("")}</div>`
      : "");
  // Review state is information for every reader: a record nobody has approved says so, in every view. Evidence under a claim says it once, in its group's heading ("1 pending", "1 in conflict"), not again on each item.
  // On the author's page a pending record says so to a screen reader only (no rule, no row: cb938ab, U2b); the Menu's "N of M approved" row lists them.
  // The lede sits under no section heading, so it has no "N pending" to lean on: it keeps its visible row.
  const isLede = ctx.lede.has(r.id);
  // Readers get that and nothing more: no count, no question. The author's page asks nothing either: "N of M approved" lives in the Menu (chrome-client.ts), and the word "Needs your review" is not shown there.
  const NOT_REVIEWED = "Not approved yet";
  // Review state is the author's: a reader of the shared page sees no "Not reviewed yet" word, tooltip or rail (U2b).
  const pendMark = r.status === "pending" && ctx.author ? `<span class="status status-pending vh">${NOT_REVIEWED}</span>` : "";
  const status =
    (r.status === "approved" || par || r.status === "pending" ? "" : `<span class="status status-${r.status}">${STATUS_LABELS[r.status]}</span>`) +
    // Nested evidence a conflict names says so, once, on itself: the group under the claim has no heading to say it.
    (par && ctx.confidence.open.some((x) => x.between?.includes(r.id)) ? `<span class="status status-inconf">In conflict</span>` : "") +
    // An approved claim whose only support is not approved yet is not settled: it keeps a mark of its own.
    (ctx.author && !par && r.status === "approved" && !okKids.length && waitKids.length && r.type === "claim" ? `<span class="status status-pending">Evidence not approved yet</span>` : "");
  const hash = recordHash(r);
  // Who approved it and when, where the record says (written by set status=approved).
  const appr = approvalLine(r);
  const secTitle = ctx.doc.sections.find((x) => x.id === sec)?.title ?? sec;
  const label0 = typeLabel(r, dstate === "proposed", secTitle);
  // A conflict always says where it stands: "Conflict, open", or "Open" alone where the section title already says Conflict (P3).
  const label = r.type === "conflict" ? (label0 ? `${label0}, ${conflictWord(r).toLowerCase()}` : conflictWord(r)) : label0;
  const noSource = r.type === "claim" && children.length === 0 && !r.refs?.length;
  // A top-level record's code-changed note is a margin note (in the rail); a nested one keeps its place in its own row.
  const drift = driftChip(r);
  const marks0 = `${status}${r.type === "figure" ? imageChip(ctx.figures?.get(r.id)) : ""}${par ? drift : ""}${r.type === "claim" || dstate === "superseded" ? "" : chg}${changeChip(ctx.changes, r.id)}`;
  const marks = marks0;
  // A drawn record's title row says its caption, as the figcaption under it is kept for a screen reader only (said once); flow and sequence too (R5-3).
  const autoTitle = !(r.label || r.type === "diagram" || r.type === "chart" || r.type === "schema" || r.type === "mock" || ((r.type === "options" || r.type === "figure" || r.type === "flow" || r.type === "sequence") && r.caption));
  // A record with nothing to say above its text: its summary row is there for the keyboard and nothing else (see .rec.q).
  const quiet = !label && !marks0 && !(conf && r.type !== "claim") && autoTitle && dstate !== "superseded";
  const head =
    `<details class="rec record type-${r.type}${quiet ? " q" : ""}" id="rec-${escapeHtml(r.id)}" data-record-id="${escapeHtml(r.id)}" data-type="${r.type}"${r.tone ? ` data-tone="${r.tone}"` : ""} data-depth="${r.depth}" data-status="${r.status}"${r.type === "conflict" ? ` data-cstate="${r.conflict?.state ?? "open"}"` : ""} data-audience="${r.audience.join(",")}"${isTeaserVisual(r) ? ' data-vis="1"' : ""}${teased ? ' data-tz="1"' : ""}${par ? ` data-par="${escapeHtml(par.id)}"` : ""}${readAttrs(r, title(r), teased)}${cf !== undefined ? ` data-cf="${cf}"` : ""} data-mv="${par ? 1 : (ctx.groups.get(r.id) ?? 1)}" data-hash="${hash}"${r.type === "evidence" && sourceName(r) ? ` data-sn="${escapeHtml(sourceName(r))}"` : ""}${r.type === "claim" && r.status === "pending" && pendingIsMinority(ctx.doc) ? ' data-draft="1"' : ""}${dstate ? ` data-dstate="${dstate}"` : ""}${r.type === "decision" && r.decision?.date ? ` data-ddate="${escapeHtml(r.decision.date)}"` : ""}${isOpen(r) && dstate !== "superseded" ? " open" : ""}>` +
    `<summary${r.type === "impact" ? ' tabindex="-1"' : ""}${r.status === "pending" && ctx.author ? ` title="${NOT_REVIEWED}"` : ""}>${label ? "" : `<span class="vh">${r.type === "note" && r.tone ? NOTE_TONE_WORDS[r.tone] : TYPE_LABELS[r.type]}: </span>`}${pendMark}${label || marks ? `<span class="slug">${label ? `<span class="chip chip-${r.type}${dstate === "proposed" ? " chip-proposed" : ""}">${label}</span>` : ""}${marks}</span>` : ""}` +
    `<span class="rid"${appr && !ctx.simple ? ` title="${escapeHtml(appr)}"` : ""}>${escapeHtml(r.id)}</span>${r.type === "claim" ? "" : conf}` +
    `<span class="rtitle${autoTitle ? " auto" : ""}">${escapeHtml(title(r))}</span>${dstate === "superseded" ? supersededLineHtml(ctx.decisions, r) : ""}</summary>` +
    `<div class="rbody">${body}${docRefsHtml(r, ctx)}${inline ? refsHtml(r, ctx) : ""}`;
  // The footer: Ask (not in the calm view). No approval stamp on the record (P25, LEDGER R2-E): the header says who approved once
  // (docApprovalLine). The author page keeps the stamp's node, hidden, for the one quiet line in the record's "..." menu; a reader finds it on the id's hover title.
  const foot =
    `<div class="rec-foot">${appr && ctx.author ? `<span class="appr" hidden>${escapeHtml(appr)}</span>` : ""}` +
    `${ctx.simple ? "" : `<button class="ask-rec" type="button" aria-label="${escapeHtml(recCommentLabel(r.type, ownSourceName(r, par, ctx)))}" title="Comment on this"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z"/></svg></button>`}</div>`;
  // The footer stays before the sources, where it always was: scripts that look for a record's own footer or button find it first.
  // The margin notes of the record: connections, sources, pending evidence and (added by the page script) comments. One block, so the rail can stack them beside the record.
  // The rail is one quiet row (relations, code changed) and comments. Sources and pending evidence sit under the text; a nested record draws no rail.
  let rail = "";
  if (!par) {
    // A chart drawn right beside this record already shows where it draws from: no row for it.
    // Neighbours as the page lists them: nested records (evidence under a claim) and hidden ones are not between the two.
    const near = nearOf(ctx);
    const skip = new Set(([near.prev.get(r), near.next.get(r)] as (DocRecord | undefined)[]).flatMap((x) => (x && x.type === "chart" ? [x.id] : [])));
    // A decision's meta line already says what it replaces and what replaced it: a partner in the same section gets no rail note too (P6).
    if (r.type === "decision") for (const x of decisionPartners(ctx.decisions, r)) if (x.section === r.section) skip.add(x.id);
    // A conflict and its two sides in one section: the record's own Between line says it, no rail note on any of the three (P3). Across sections the notes stay.
    if (r.type === "conflict") for (const id of r.between ?? []) { if (near.byId.get(id)?.section === r.section) skip.add(id); }
    for (const x of near.conflicts.get(r.section) ?? []) if (x.between?.includes(r.id)) skip.add(x.id);
    const d = citeDrift(r);
    const rel = relationsHtml(ctx.simple ? { nodes: [], edges: [] } : graph, r.id, skip, d ? `Code changed ${d.since ? `since ${d.since}` : "since the last check"}` : undefined);
    if (rel) rail = `<div class="rail">${rel}</div>`;
  }
  return `${head}${foot}${nested()}${rail}</div></details>`;
}

/** Records in order, with each run of consecutive impact records wrapped as one row of tiles. */
function tileRows(records: DocRecord[], render: (r: DocRecord) => string): string {
  const out: string[] = [];
  let row: string[] = [];
  const flush = () => {
    if (row.length) out.push(`<div class="tiles" role="group" aria-label="Impact">${row.join("")}</div>`);
    row = [];
  };
  for (const r of records) {
    if (r.type === "impact") row.push(render(r));
    else { flush(); out.push(render(r)); }
  }
  flush();
  return out.join("");
}

/** The page's records, drawn once: what <main> holds. Hidden records are absent from the output. */
export function renderBody(doc: Doc, assets?: RenderAssets): string {
  return drawPage(doc, assets);
}

/** True for a figure record whose image the page does not draw (no load, or a refused one). */
const notShown = (doc: Doc, figures: Map<string, FigureLoad> | undefined, id: string): boolean => {
  const r = doc.records.find((x) => x.id === id);
  return r?.type === "figure" && !figures?.get(id)?.ok;
};

/** An approved figure whose image is not the one a person approved (figure.ts IMAGE_HASH) is drawn as not reviewed: pending on the page, and in the doc's approval line. The file is not touched. */
function imageChangedView(doc: Doc, figures: Map<string, FigureLoad> | undefined): Doc {
  return figures ? asReviewed(doc, new Set([...figures].filter(([, l]) => l.imageChanged !== undefined).map(([id]) => id))) : doc;
}

/** "Image changed since approved 9 Dec" on such a figure, for every reader: the bytes under its name are not the ones approved. */
function imageChip(load: FigureLoad | undefined): string {
  const on = load?.imageChanged;
  if (on === undefined) return "";
  return `<span class="status status-drift"><span>Image changed since ${on ? `approved <span class="nb">${escapeHtml(shortDate(on))}</span>` : "it was approved"}</span></span>`;
}

/** @deprecated Pre-one-view name: the lens is ignored, the page is drawn once. Kept for the tests until S7 (they call `renderLens(doc, "po", assets)`). */
export function renderLens(doc: Doc, _lens: string, assets?: RenderAssets): string {
  return drawPage(doc, assets);
}

/** One section as the page draws it: what the guided preview shows. Empty when the page has nothing there. */
export function renderSection(doc: Doc, section: string, assets?: RenderAssets): string {
  return drawPage(doc, assets, section);
}

/**
 * The row of a closed fold: "Details · 3 more" (": risks" when every record inside is one kind), and "· 1 to review" when the run holds one (a run with a pending record
 * is drawn open). "More", not "notes": note is a record type, and the Menu's "Write a note" means that one (R3-E F15).
 */
export function foldRowLabel(n: number, pending: number, kinds: readonly RecordType[] = [], first?: string): string {
  // R5-4: a fold of one record is named by that record's opening words ("Details · A cached call costs..."), clamped to one line in CSS (.fold-l).
  if (n === 1 && !pending && first) return `Details · ${first}`;
  // R4-13: one kind inside, so the row names it ("Details · 1 more: evidence"); a mixed run keeps the plain row.
  const one = kinds.length && kinds.every((k) => k === kinds[0]) ? kinds[0]! : undefined;
  const word = one ? TYPE_LABELS[one].toLowerCase() : "";
  const kind = one ? `: ${n > 1 && !/(evidence|options|s)$/.test(word) ? `${word}s` : word}` : "";
  return `Details · ${n} more${kind}${pending ? ` · ${pending} to review` : ""}`;
}

/** A run of folded records behind one closed row. */
function foldHtml(item: Extract<PlanItem, { kind: "fold" }>, render: (r: DocRecord) => string, plain = false): string {
  // A pending record is never behind a closed row (the plan keeps them out of a fold); this guards a caller that did not.
  const open = item.pending > 0 || item.shown.some((s) => s.r.status !== "approved");
  return `<details class="fold"${open ? " open" : ""}><summary><span class="fold-l">${escapeHtml(foldRowLabel(item.shown.length, item.pending, item.shown.map((s) => s.r.type), item.shown[0] && !plain ? title(item.shown[0].r) : undefined))}</span></summary><div class="fold-body">${item.shown.map((s) => render(s.r)).join("")}</div></details>`;
}

/**
 * The one draw. The lede above the sections, the record graph, then each section: its drawings first, then the rest in
 * file order, where a run of records the author folds (order.ts foldPlan) is one closed `<details class="fold">`.
 * With `only`, draw that one section and nothing around it (the guided preview).
 */
function drawPage(doc: Doc, assets?: RenderAssets, only?: string): string {
  doc = imageChangedView(doc, assets?.figures);
  const { ids, byParent, top, lede, rest } = viewTop(doc);
  const all = buildGraph(doc);
  const graph: RecordGraph = { nodes: all.nodes.filter((n) => ids.has(n.id)), edges: all.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
  const visSecs = new Set(top.filter(isTeaserVisual).map((r) => r.section));
  // Where the page pins a record or groups it, for the author's Move buttons (order.ts).
  const groups = new Map<string, number>();
  for (const id of lede) groups.set(id, 0);
  const ctx: DrawCtx = { doc, graph, confidence: confidenceIndex(doc), byParent, childIds: new Set([...byParent.values()].flat().map((x) => x.id)), ids, decisions: decisionModel(doc), visSecs, lede, groups, figures: assets?.figures, docRefs: assets?.docRefs, excerpts: assets?.excerpts, changes: assets?.changes, figureRefs: assets?.figureRefs, simple: assets?.simple, author: assets?.author, today: assets?.today };
  const render = (r: DocRecord) => renderRecord(r, byParent.get(r.id) ?? [], ctx);

  const summaries = top.filter((r) => lede.has(r.id));

  const parts: string[] = [];
  const ledes = only === undefined ? summaries : summaries.filter((r) => r.section === only);
  if (ledes.length) parts.push(`<section class="view-lede" aria-label="Summary">${ledes.map(render).join("")}</section>`);

  const panel = only === undefined && !assets?.simple ? graphPanelHtml(graph) : "";
  if (panel) parts.push(panel);

  const known = new Set(doc.sections.map((s) => s.id));
  const sections = [...doc.sections];
  for (const r of rest) if (!known.has(r.section)) { known.add(r.section); sections.push({ id: r.section, title: r.section }); }
  for (const s of sections) {
    const inSec = rest.filter((r) => r.section === s.id);
    if (!inSec.length || (only !== undefined && s.id !== only)) continue;
    // The lead first, a section's own summary under its heading, drawings next, then the rest; a run the author folds is one row: see order.ts.
    const plan = foldPlan(inSec, byParent, (r) => r.status !== "approved" || ctx.confidence.open.some((x) => x.between?.includes(r.id)));
    for (const it of plan.items) for (const x of it.kind === "rec" ? [it.shown] : it.shown) groups.set(x.r.id, x.group);
    let drawn = "";
    let run: DocRecord[] = [];
    const flush = () => { if (run.length) drawn += tileRows(run, render); run = []; };
    let prev: DocRecord | undefined;
    for (const it of plan.items) {
      if (it.kind === "rec") { run.push(it.shown.r); prev = it.shown.r; continue; }
      // A fold right under a chart that holds only that chart's source keeps the plain row: the chart's caption already
      // says the source's opening words, 300px up (R6-2, P25).
      const src = prev?.type === "chart" && it.shown.length === 1 && prev.chart?.source === it.shown[0]!.r.id;
      flush(); drawn += foldHtml(it, render, src); prev = undefined;
    }
    flush();
    // Says what it means and goes to the (first) conflict record, which says how far the disagreement is settled.
    const confs = inSec.filter((r) => r.type === "conflict"), nConf = confs.length, cid = escapeHtml(confs[0]?.id ?? "");
    const conf = nConf ? `<a class="sec-conf" href="#rec-${cid}" data-jump="${cid}" title="Two records here say different things. Go to the conflict record: it says how far that is settled.">${nConf} conflict${nConf === 1 ? "" : "s"}</a>` : "";
    parts.push(
      `<section class="doc-section" data-section="${escapeHtml(s.id)}"><div class="sec-head"><h2>${escapeHtml(s.title)}</h2>${conf}</div><p class="sec-empty" hidden></p>${drawn}${inSec.some((r) => r.type === "decision") ? `<button type="button" class="dec-stub" aria-expanded="false" hidden>Decisions</button>` : ""}</section>`,
    );
  }
  if (only !== undefined) return parts.join("\n");
  if (!parts.length) parts.push(`<p class="empty">Nothing to show yet.</p>`);
  return parts.join("\n");
}

// Design: DESIGN.md and docs/design/options/a2.html (marked-up proof with type tabs).
/** The light palette: ALL colour lives in this block and DARK_PALETTE (swap a palette by editing these two; fonts and type scale are in :root below). Direction D6 "Hybrid" plus a brand layer. Two MEANING colours: pink (--wash, --accent) means decided or proposed; amber (--w-amber, --hatch, --warn) means draft, in conflict or flagged. One BRAND layer, chrome and identity only, taken from the logo: --brand (navy; links, record labels, active states, outlines, base bars), --brand-pink (thin rules, underlines, focus ring, handles) and --brand-tint (selection, hovers). The record colours (--k-*), --blue and --bar are aliases of --brand. --red is for errors and deletion only. Also what paper gets, whatever the screen is set to (print.ts). */
export const LIGHT_PALETTE = `color-scheme:light;
--paper:#FBFBFA;--surface:#FFFFFF;--ink:#141A38;--graphite:#565A72;--hair:#141A382B;--hair-soft:#141A3814;
--brand:#1D2B53;--brand-pink:#D83F8B;--brand-tint:#1D2B5316;
--accent:#B0245F;--wash:#FF77A866;--warn:#8A5200;--warn-tint:#8A520020;--w-amber:#FFC2478C;--hatch:#DE9300;
--bar:var(--brand);--red:#B3261E;--shadow:0 10px 28px -8px #141A3866;
--blue:var(--brand);--blue-tint:var(--brand-tint);--amber:var(--warn);--amber-soft:var(--warn-tint);
--k-summary:var(--brand);--k-claim:var(--brand);--k-evidence:var(--brand);--k-term:var(--brand);
--k-goal:var(--brand);--k-decision:var(--brand);--k-answer:var(--brand);
--k-action:var(--brand);--k-assumption:var(--brand);--k-requirement:var(--brand);
--k-risk:var(--brand);--k-conflict:var(--warn);--k-diagram:var(--brand)`;

/** The dark palette: the logo's night. Deep navy paper, warm off-white ink, pale navy brand, pink accent. The system setting unless the reader chose light, or the reader's own choice. The library page uses the same one. */
export const DARK_PALETTE = `color-scheme:dark;
--paper:#111835;--surface:#1A2248;--ink:#F2EEE6;--graphite:#AEB3CE;--hair:#F2EEE633;--hair-soft:#F2EEE61A;
--brand:#A9B9F0;--brand-pink:#FF8DB6;--brand-tint:#A9B9F02E;
--accent:#FF8DB6;--wash:#FF77A859;--warn:#FFB547;--warn-tint:#FFB54724;--w-amber:#FFC24759;--hatch:#FFC247;
--bar:var(--brand);--red:#FF8A80;--shadow:0 10px 28px -8px #04081Acc;
--blue:var(--brand);--blue-tint:var(--brand-tint);--amber:var(--warn);--amber-soft:var(--warn-tint);
--k-summary:var(--brand);--k-claim:var(--brand);--k-evidence:var(--brand);--k-term:var(--brand);
--k-goal:var(--brand);--k-decision:var(--brand);--k-answer:var(--brand);
--k-action:var(--brand);--k-assumption:var(--brand);--k-requirement:var(--brand);
--k-risk:var(--brand);--k-conflict:var(--warn);--k-diagram:var(--brand)`;

/**
 * The theme, the same on a doc page, a built page, the library and the start page. It follows the system (prefers-color-scheme) until the reader
 * picks with the Dark/Light button; the pick is kept in localStorage under one key and wins from then on. Print stays light (print.ts).
 */
export const THEME_KEY = `${STORAGE_PREFIX}-theme`;
/** The outline rail's hide (F8): "off" while the reader keeps it folded away. Only the hide is kept; showing it again removes the key. */
export const RAIL_KEY = `${STORAGE_PREFIX}-rail`;
/** The two palettes. With no data-theme on the root (script off, or before the head script ran) the system setting picks. */
export const THEME_CSS = `:root,[data-theme="light"]{${LIGHT_PALETTE}}
[data-theme="dark"]{${DARK_PALETTE}}
@media (prefers-color-scheme:dark){:root:not([data-theme]){${DARK_PALETTE}}}
`;
/**
 * Runs in the head, before the first paint, so the page never flashes the other theme: the reader's stored pick, else the system's. A classic inline
 * script; the page's policy names it by hash like every other script (contentPolicy).
 */
export const THEME_HEAD_SCRIPT = `(function(){var r=document.documentElement,t=null;try{t=localStorage.getItem("${THEME_KEY}");}catch(e){}if(t!=="dark"&&t!=="light"){t="light";try{if(matchMedia("(prefers-color-scheme: dark)").matches)t="dark";}catch(e){}}r.setAttribute("data-theme",t);})();`;
export const THEME_HEAD = `<script>${THEME_HEAD_SCRIPT}</script>`;
/**
 * For a page script that has `root` (the html element) in scope: isDark() is the theme in effect (the pick, else the system's), themeToggle() is the
 * reader's pick (stored where storage is allowed, and kept for this page where it is not), themeFollow(fn) redraws when the system changes and the
 * reader has not picked.
 */
export const THEME_JS = `
const themeMq=typeof matchMedia==="function"?matchMedia("(prefers-color-scheme: dark)"):null;
let themeChose=false;
function themePick(){try{const t=localStorage.getItem("${THEME_KEY}");return t==="dark"||t==="light"?t:null;}catch(e){return null;}}
function isDark(){const t=root.dataset.theme;return t==="dark"||(t!=="light"&&!!themeMq&&themeMq.matches);}
function themeToggle(){const t=isDark()?"light":"dark";themeChose=true;root.dataset.theme=t;try{localStorage.setItem("${THEME_KEY}",t);}catch(e){}}
function themeFollow(fn){
  if(!themeMq||typeof themeMq.addEventListener!=="function")return;
  themeMq.addEventListener("change",()=>{if(themeChose||themePick()!==null)return;root.dataset.theme=themeMq.matches?"dark":"light";fn();});
}
`;

/** Direction D6 marks, last of the page's own rules. Pink rule: decided or proposed (a thin rule beside the decision text; its "Made" or "Proposed" dot is the key). Amber underline: a draft claim or a pending comment mark. Rules, not boxes: no rule over a section (one short brand-pink tick over its heading), hairline over evidence, sources in the margin on a wide screen. */
export const D6_CSS = `
a:not(.btn){text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)}
.ref{text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)}
/* The rule hangs in the gutter and the statement keeps the one text edge, as the title and meta line do (R6-5; the 12px indent came with the 2026-12-08 walkthrough fixes, not a ruling). */
.rec[data-type="decision"]:not([data-dstate="rejected"]):not([data-dstate="superseded"])>.rbody>.body>p:first-child{margin-left:-15px;padding-left:12px;border-left:3px solid var(--accent)}
html[data-author] .rec[data-status="pending"][data-type="claim"][data-draft]>.rbody>.body>p:first-child{text-decoration:underline;text-decoration-color:var(--w-amber);text-decoration-thickness:.3em;text-underline-offset:-.08em;text-decoration-skip-ink:none}
mark{text-decoration:underline solid var(--w-amber) .3em;text-underline-offset:-.08em;text-decoration-skip-ink:none}
mark.inked{text-decoration:underline solid var(--hair) 1px;text-underline-offset:.22em}
`;

/** Inline code: a monospace face a little under the text size, upright. (It was the text face in italic.) */
export const CODE_CSS_RULE = `code{font:500 .88em/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-style:normal;padding:.08em .3em;border-radius:3px;background:color-mix(in oklch,var(--ink) 7%,var(--paper));overflow-wrap:anywhere}`;

const CSS = `
/* Type scale 12/14/17/22/32/40 (DESIGN.md), spacing 4/8/12/16/24/32/48, radius 4. One face (Newsreader) for text and labels (direction D6). */
:root{--t1:12px;--t2:14px;--t3:17px;--t4:22px;--t5:32px;--t6:40px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px;
--serif:"Newsreader","Iowan Old Style",Georgia,serif;--sans:var(--serif);
--r:4px;--round:999px;--ease:cubic-bezier(.16,1,.3,1);--pad:20px;--measure:58ch;
/* The page grid: text, a gap, a rail, centred as one block. Under 1100px it is the text alone. --edge is the margin either side of that block (never under --pad): the bar, title, meta line, sections and figures all start on it, so there is one left edge. */
--gap:40px;--lead:0px;--rail:clamp(220px,22vw,280px);--wide:calc(var(--measure) + var(--gap) + var(--rail));--comp:var(--measure);--edge:max(var(--pad),calc((100% - var(--comp))/2))}
/* From 1100px the contents bar is the page's left column (--lead: folded 64px, none when the doc has one section; open 232px from 1280px, and under 1280px it opens over the page instead so the margin is never crushed). The body keeps that column as padding, so every % and --edge below is worked out on what is left. The text measure is fixed; the rail (comment column, and the drawings that take the spare margin) is sized on what is left, so folding the bar hands its width to them. */
@media (min-width:1100px){:root{--comp:var(--wide);--rail:clamp(220px,calc((100vw - 64px)*.27),380px)}
:root:has(nav.outline:not([hidden])){--lead:64px}
body{padding-left:var(--lead)}}
@media (min-width:1280px){:root:has(nav.outline:not([hidden]):not([data-off])){--lead:232px;--rail:clamp(220px,calc((100vw - 232px)*.27),380px)}}
@media print{:root{--lead:0px!important}body{padding-left:0!important}}
${THEME_CSS}*,*::before,*::after{box-sizing:border-box}
html{scrollbar-color:var(--graphite) var(--paper);-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 var(--t3)/1.6 var(--serif);font-variant-numeric:oldstyle-nums;overflow-wrap:anywhere}
::selection{background:var(--blue-tint);color:var(--ink)}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
h1,h2,p,figure{margin:0;padding:0}
fieldset{border:0;margin:0;padding:0;min-width:0}
ul,ol{list-style:none;margin:0;padding:0}
a{color:var(--blue);text-underline-offset:.2em;text-decoration-thickness:1px}
button,input{font:inherit;color:inherit}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

/* Viewer bar: one quiet 56px row on the page's left edge (the bar and the page share the board and the padding), no rule until the page has moved under it. */
.bar{position:sticky;top:0;z-index:5;background:var(--paper);border-bottom:0}
.bar.stuck{box-shadow:0 1px 0 var(--hair)}
.bar-in{height:56px;margin:0;padding:0 var(--edge);display:flex;align-items:center;gap:var(--s4)}
/* From 1100px the logo sits on the page's left edge (the contents bar's inset), not on the text column; the bar reaches over the contents column. */
@media (min-width:1100px){.bar{margin-left:calc(-1*var(--lead))}.bar-in{padding-left:var(--pad);padding-right:var(--pad)}}
@media print{.bar{margin-left:0!important}}
.brand{display:flex;align-items:center;gap:var(--s2);flex:none;margin-right:auto}
/* The crumb: the title and the section being read, in the bar once the h1 has left the screen. It is also the contents control (pick 10): a press opens the
   numbered section list, as a sheet under the bar on a phone, a popover under the crumb on a laptop, and the column's own list from 1100. Under 700 it names the section only. */
.crumb{display:block;flex:1 1 0;min-width:0;min-height:44px;margin:0;padding:0;border:0;border-radius:0;background:none;text-align:left;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite);font:500 var(--t2)/44px var(--serif);opacity:0;visibility:hidden;transition:opacity 120ms var(--ease),visibility 0s linear 120ms}
/* The bar is stuck at the top, inside the page's scroll-padding: without this, focusing anything in it (the crumb, the comments count) scrolls the page up by the bar's height. */
.bar,.bar *{scroll-margin-top:calc(-1 * (var(--bar-h,72px) + 8px))}
.crumb[data-on]{opacity:1;visibility:visible;transition:opacity 120ms var(--ease)}
.crumb b{color:var(--ink);font-weight:600}
.crumb:hover,.crumb[aria-expanded="true"]{color:var(--ink)}
@media (max-width:699px){.crumb .cr-t{display:none}.crumb{color:var(--ink)}}
.mark{display:block;width:24px;height:24px;flex:none}.mark svg{display:block;width:100%;height:100%}
.wm{font-family:"Darumadrop One",var(--serif);font-size:26px;font-weight:400;line-height:1;letter-spacing:0;color:var(--brand)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer;text-decoration:none;transition:background-color .15s,color .15s}
.btn:hover{background:var(--brand);color:var(--paper)}
.tools{display:flex;gap:8px;align-items:center;flex:none}
.jump{position:relative}
.jump-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:6;width:min(300px,calc(100vw - 2*var(--pad)));background:var(--paper);box-shadow:var(--shadow);border-radius:var(--r);padding:6px 0;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain}
.jump.nosec{display:none}
.jump a{display:flex;align-items:center;min-height:44px;padding:4px 14px;font:500 var(--t2)/1.3 var(--sans);color:var(--ink);text-decoration:none}
.jump a:hover{background:var(--blue-tint)}
@media (max-width:699px){
.bar-in{gap:var(--s2)}
.brand .wm{display:none}
.doc-section{scroll-margin-top:calc(var(--bar-h,56px) + var(--s4))}
}
/* The smallest phones: the page gets 16px of margin. */
@media (max-width:359px){
:root{--pad:16px}
}
/* The title, once, in the page: the bar does not repeat it. */
.doc-head{margin:0;padding:var(--s6) var(--edge) 0}
.doc-head h1{max-width:18em;font:500 var(--t6)/1.1 var(--serif);letter-spacing:-.015em;text-wrap:balance;overflow-wrap:anywhere}
@media (max-width:699px){.doc-head{padding-top:var(--s5)}.doc-head h1{font-size:var(--t5);line-height:1.15}}

main{margin:0;padding:0 var(--edge) 96px}

/* Sections: no rule and no decoration. A small ordinal in the left margin at 1440 and up (graphite, ink on the current one), nothing at narrower widths. Pink is for decided or proposed only. */
body{counter-reset:sec}
.doc-section,.trail-sec{counter-increment:sec}
.doc-section{border-top:0;padding:0;margin-top:var(--s7);scroll-margin-top:calc(var(--bar-h,56px) + var(--s4))}
.doc-section:first-of-type{margin-top:var(--s6)}
.sec-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-bottom:var(--s4)}
.sec-head>h2{position:relative;margin:0;font:500 var(--t5)/1.15 var(--serif);letter-spacing:-.01em;text-wrap:balance}
@media (min-width:1440px){.sec-head>h2::before{content:counter(sec);position:absolute;right:calc(100% + var(--s4));top:calc(.5em + 8px);font:500 var(--t2)/1 var(--serif);font-variant-numeric:lining-nums tabular-nums;letter-spacing:0;white-space:nowrap;color:var(--graphite)}
.why-sec>.sec-head>h2::before{content:none}}
@media print{.sec-head>h2::before{content:none!important}}
.sec-empty{margin:8px 0 0;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.rec[hidden]{display:none}
.view-lede{padding-bottom:0;margin-top:var(--s6)}
/* A fold: the run of records the author put behind one row, right under the drawing it explains. A plain row, a chevron, 44px to hit; no hint text. Open, the records keep the section's own rhythm. */
.fold{margin:0 0 var(--s5)}
.fold>summary{display:flex;align-items:center;gap:var(--s1);min-height:44px;color:var(--graphite);font:400 var(--t2)/1.4 var(--sans);cursor:pointer;list-style:none}
.fold>summary::-webkit-details-marker{display:none}
/* A one-record fold's label is that record's opening words (R5-4): one line, cut at the text column. The column is 58ch of the body's 17px at
   weight 400 (main resolves --comp there), so the row itself is set that way for its max-width to be the same 58ch, and only the words take the
   row's 14px 500 (R6-2: 17/14 of 58ch at 14px 500 ran about 22px past the prose; Newsreader's ch grows with weight and optical size). */
.fold>summary{max-width:var(--measure);font-size:var(--t3);font-weight:400}
/* One fold-row text style (R6-6): 14px graphite, regular, as the source chip and a chart's Data table. */
.fold-l{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:var(--t2);font-weight:400}
/* The chevron is the page's one disclosure glyph, drawn in reader.ts. */
.fold>summary:hover{color:var(--ink)}
.fold-body{padding-top:var(--s2)}
.fold-body>.rec:last-child{margin-bottom:0}

/* Record: slug row (tab, id), title; body beneath */
.rec{position:relative;padding:0}
/* A record that scrolls to the top (a jump, a link, a pending count) clears the sticky bar and its hung pending rule: the bar height as margin, on top of the page's scroll-padding. */
.rec{scroll-margin-top:var(--bar-h,56px)}
.doc-section>.rec,.doc-section>.tiles,.view-lede>.rec,.fold-body>.rec{margin-bottom:var(--s5)}
.rec>summary{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);padding:0 36px 0 0;cursor:pointer;list-style:none}
.rec:not([open])>summary{min-height:44px}
.rec[open]>summary{margin-bottom:var(--s1)}
/* A quiet record has no label, no status and no ring: its summary row is kept for the keyboard (Tab, Enter, a jump) and takes no room until it has focus.
   A summary a jump focused (.jd, kept until it blurs) stays flat after its arrival box has gone, so the page does not shift under the reader. */
.rec.q[open]>summary{position:static;height:0;min-height:0;margin:0;padding:0;overflow:visible}
.rec.q[open]>summary>:where(:not(.rid):not(.vh)){display:none}
.rec.q[open]>summary::after{display:none}
.rec.q[open]>summary:focus-visible:not(.jf):not(.jd)::after{display:block}
.rec.q[open]>summary:focus-visible:not(.jf):not(.jd){height:auto;min-height:32px;margin-bottom:var(--s1);padding:0 36px 0 0;display:flex;align-items:center}
.rec.q[open]>summary:focus-visible:not(.jf):not(.jd)>.rtitle{display:block}
.rec>summary::-webkit-details-marker{display:none}
/* R4-11: the label row is the record's toggle. Its one cue is the shared disclosure chevron (reader.ts): right when shut, down when open; never a bare plus or minus glyph.
   It ends the label line ("Risk" then the chevron); a row with no visible label puts it after the title's last word. An open labelled row is a 44px target without moving the text: 20px of padding reaches up into the gap above (records sit 24px apart), and the row's 4px gap below is padding too.
   From 1000px on a hover device it shows only on hover or focus (P7). */
.rec>summary::after,.rec:not([data-dstate="superseded"])>summary:not(:has(>.slug))>.rtitle::after{content:"";flex:none;display:inline-block;box-sizing:border-box;width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;color:var(--graphite);transform:rotate(-45deg);transition:transform 120ms var(--ease)}
.rec>summary::after{order:2;margin:0 2px}
.rec>summary:not(:has(>.slug))::after{content:none}
.rec:not([data-dstate="superseded"])>summary:not(:has(>.slug))>.rtitle::after{margin:0 2px 0 var(--s2);vertical-align:.2em}
.rec[open]>summary::after,.rec[open]>summary:not(:has(>.slug))>.rtitle::after{transform:rotate(45deg)}
.rec:not(.q):not([data-dstate="superseded"])[open]>summary{padding-top:20px;padding-bottom:var(--s1);margin-top:-20px;margin-bottom:0}
@media (prefers-reduced-motion:reduce){.rec>summary::after,.rec>summary>.rtitle::after{transition:none}}
@media print{.rec>summary>.rtitle::after{display:none}}
.gd-prev-body .rec>summary>.rtitle::after,.tiles>.rec>summary>.rtitle::after{display:none}
.slug{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);font:600 var(--t2)/1.4 var(--sans);letter-spacing:0;color:var(--graphite);min-width:0}
.chip{display:inline-flex;align-items:center;gap:6px;min-width:0;padding:0;background:none;color:var(--brand);font:600 var(--t2)/1.4 var(--sans);letter-spacing:0;text-transform:none;white-space:nowrap}
/* R5-6: the 14px 600 word is the label, with no bullet: a dot on the trail, the timeline and the header stage is a state mark (filled holds now, hollow not yet), never a plain bullet. */
[data-type="summary"]{--k:var(--k-summary)}[data-type="claim"]{--k:var(--k-claim)}[data-type="evidence"]{--k:var(--k-evidence)}
[data-type="goal"]{--k:var(--k-goal)}[data-type="action"]{--k:var(--k-action)}[data-type="assumption"]{--k:var(--k-assumption)}[data-type="requirement"]{--k:var(--k-requirement)}[data-type="decision"]{--k:var(--k-decision)}[data-type="risk"]{--k:var(--k-risk)}
[data-type="term"]{--k:var(--k-term)}[data-type="diagram"]{--k:var(--k-diagram)}[data-type="chart"]{--k:var(--k-diagram)}[data-type="flow"]{--k:var(--k-diagram)}[data-type="sequence"]{--k:var(--k-diagram)}[data-type="timeline"]{--k:var(--k-diagram)}[data-type="mock"]{--k:var(--k-diagram)}[data-type="schema"]{--k:var(--k-diagram)}[data-type="answer"]{--k:var(--k-answer)}[data-type="conflict"]{--k:var(--k-conflict)}[data-type="problem"]{--k:var(--ink)}[data-type="impact"]{--k:var(--k-claim)}[data-type="options"]{--k:var(--k-decision)}[data-type="figure"]{--k:var(--k-evidence)}
.rid{position:absolute;right:0;top:0;display:none;font:500 var(--t1)/1.4 var(--sans);color:var(--graphite);overflow-wrap:anywhere}
@media (hover:hover){.rec:hover>summary .rid,.rec:focus-within>summary .rid{display:block}}
/* The source line under a claim: the chip, then its confidence and Changed link in words, one 14px graphite line, a dot between items (P2, P3).
   The chip, the rest of its line and its group share one wrapper: reader.ts and ask-client.ts find the group from the chip's parent.
   A dot that would start a wrapped row is clipped (overflow-clip-margin keeps focus rings). The chip carries the dot before the tail on its own end;
   under 700px the tail takes its own row, without that dot. */
.src-line{display:flex;flex-wrap:wrap;align-items:center;gap:0 18px;min-height:44px;margin:calc(var(--s2) * -1) 0 calc(var(--s3) * -1);overflow:clip;overflow-clip-margin:4px;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans)}
.src-wrap{display:flex;flex-wrap:wrap;align-items:center}
/* Under a quote from another doc the line steps down, so it reads as the record's own and not the quote's (A5.3). */
.rbody>.xq~.src-line,.rbody>.xq~.src-wrap{margin-top:var(--s2)}
.src-wrap>.evidence{flex:0 0 100%;min-width:0}
.src-wrap>.ev-chip{margin:calc(var(--s2) * -1) 0 calc(var(--s3) * -1)}
.src-wrap>.ev-chip:has(+.src-tail)::after{content:"\\00b7" / "";margin-left:2px}
.src-wrap>.src-tail{margin-left:8px}
.src-wrap>.ev-chip[hidden]+.src-tail{margin-left:0}
@media (max-width:699px){
.src-wrap>.src-tail{flex:0 0 100%;margin-left:0}
.src-wrap>.ev-chip:has(+.src-tail)::after{content:none}
}
.src-line>*{position:relative}
.src-line>*+*::before{content:"\\00b7" / "";position:absolute;left:-12px;color:var(--graphite)}
.conf-w{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.src-line .conf{width:16px;height:16px;margin:0;order:0}
.src-line .conf svg{width:16px;height:16px}
.src-line .conf-n{display:none}
.src-line .conf-l{order:0;font:inherit;letter-spacing:0;text-transform:none}
.src-line .conf-l::before{content:"\\00b7" / "";margin-right:6px}
.nosrc{white-space:nowrap}
.rec>summary .status{display:inline-flex}
.status{display:inline-flex;align-items:center;gap:6px;font:600 var(--t2)/1.4 var(--sans);letter-spacing:0;color:var(--warn);white-space:nowrap}
.status::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
.status-flagged,.status-error,.status-rejected{color:var(--red)}
.status-approved{color:var(--ink)}
.status-drift{white-space:normal;overflow-wrap:anywhere}
.status-drift{align-items:flex-start}
.status-drift::before{margin-top:.5em}
.status-drift .nb{white-space:nowrap}
.rtitle{flex:1 1 100%;order:3;font-weight:600;line-height:1.35;min-width:0}
.rec:not([open])>summary .rtitle{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.rbody{padding:0;max-width:var(--measure)}
.rec[data-type="flow"]>.rbody,.rec[data-type="sequence"]>.rbody,.rec[data-type="timeline"]>.rbody,.rec[data-type="mock"]>.rbody,.rec[data-type="schema"]>.rbody,.rec[data-type="chart"]>.rbody,.rec[data-type="diagram"]>.rbody,.rec[data-type="figure"]>.rbody,.rec[data-type="options"]>.rbody,.rec[data-type="impact"]>.rbody{max-width:var(--comp)}
.rbody>.body>:first-child{margin-top:0}
.rbody p{margin:var(--s3) 0 0}
.rbody>.body>p:first-child{margin-top:0}
.rec[data-type="summary"] .rbody>.body{font-size:var(--t4);line-height:1.4}
.doc-section>.rec[data-type="summary"]>.rbody>.body{font-size:var(--t3);line-height:1.5}
/* Markdown lists in any record body keep their markers (the global reset strips them). */
.rbody>.body :is(ul,ol){margin:var(--s3) 0 0;padding-left:1.4em}
.rbody>.body ul{list-style:disc}
.rbody>.body ol{list-style:decimal}
.rbody>.body li{margin-top:var(--s1)}
/* A note is plain writing: the same body text as a claim, on the same edge, with no chip, ring, label or underline. Lists, quotes, tables and small headings are plain markdown. A callout (tone) is the same text behind a quiet hanging rule; amber is for warn only. */
.rec[data-type="note"] .body :is(ul,ol){margin:var(--s3) 0 0;padding-left:1.4em}
.rec[data-type="note"] .body ul{list-style:disc}
.rec[data-type="note"] .body ol{list-style:decimal}
.rec[data-type="note"] .body li{margin-top:var(--s1)}
.rec[data-type="note"] .body blockquote{margin:var(--s3) 0 0;padding-left:var(--s3);border-left:2px solid var(--hair);font-style:italic}
.rec[data-type="note"] .body :is(h3,h4,h5,h6){margin:var(--s4) 0 0;font:600 var(--t3)/1.35 var(--serif)}
.rec[data-type="note"] .body h3{font-size:var(--t4);line-height:1.25}
.rec[data-type="note"] .body :is(th,td){padding:var(--s1) var(--s3) var(--s1) 0;border-bottom:1px solid var(--hair);text-align:left;vertical-align:top}
.rec[data-type="note"] .body th{font-weight:600}
.rec[data-type="note"] .body table{margin-top:var(--s3);max-width:100%}
.rec[data-type="note"] .body pre{margin:var(--s3) 0 0;overflow-x:auto}
.rec[data-type="note"][data-tone]>.rbody>.body{margin-left:-14px;padding:var(--s2) var(--s3) var(--s2) 12px;border-left:2px solid var(--graphite);background:color-mix(in oklch,var(--ink) 8%,var(--paper))}
.rec[data-type="note"][data-tone="tip"]>.rbody>.body{border-left-color:var(--brand)}
.rec[data-type="note"][data-tone="warn"]>.rbody>.body{border-left-width:4px;border-left-color:var(--warn);padding-left:10px}
.rec[data-type="note"][data-tone="warn"]>.rbody>.body::before{content:"Caution" / "";display:block;font:700 var(--t1)/1.4 var(--sans)}
.rec[data-type="note"][data-tone]>.rbody>.body>:last-child{margin-bottom:0}
.rec[open]>summary .rtitle.auto{display:none}
.rbody>.rec-foot{margin-top:0}
/* A record quoted from another doc: the words first, in the page's own text face behind one hairline, then one quiet line saying where they are from. */
.xq{margin:var(--s3) 0 0;padding:0 0 0 14px;border-left:2px solid var(--hair);display:flex;flex-direction:column;gap:6px;min-width:0}
.xq-text{margin:0;color:var(--ink);overflow-wrap:anywhere}
.xq-text p{margin:0}.xq-text p+p{margin-top:var(--s2)}
.xq-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px var(--s2);color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
.xq-doc{color:var(--ink);font-weight:600}
a.xq-doc{text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:3px}
a.xq-doc:hover{text-decoration-color:currentColor}
.xq-flag,.xq-rev{color:var(--warn)}
.xq-drift{border-left-color:var(--warn)}
p.xq-missing{display:block;border-left-style:dashed;color:var(--graphite);font:500 var(--t1)/1.4 var(--sans)}
p.xq-missing b{color:var(--ink);font-weight:600}
.xq-why{overflow-wrap:anywhere}
.refs{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);margin-top:var(--s2)}
/* A link ref is words, not a pill: the kind in graphite, what it is in ink, one underline, a 44px target from ::after.
   A ticket's status follows a dot, outside the underline (inline-block stops it). No uppercase, no 999px radius (P2, P3, P6). */
a.ref{position:relative;display:inline;min-height:0;padding:0;border:0;border-radius:0;color:var(--ink);font:500 var(--t2)/1.55 var(--sans);text-decoration:underline;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent);text-underline-offset:.2em;overflow-wrap:anywhere}
a.ref::after{content:"";position:absolute;inset:-11px 0}
a.ref:hover{text-decoration-color:var(--ink)}
.ref-k{color:var(--graphite)}
.tk-id{font-variant-numeric:lining-nums}
.tk-st{display:inline-block;color:var(--graphite)}
.tk-st::before{content:"\\00b7" / "";margin:0 6px}
.refs-ck{color:var(--graphite);font:500 var(--t2)/1.55 var(--sans)}
.tk-old,.refs-ck.tk-old{color:var(--warn)}
.sec-conf{display:inline-flex;align-items:center;min-height:24px;padding:2px 10px;border:1px solid var(--k-conflict);border-radius:var(--round);color:var(--k-conflict);font:600 var(--t2)/1.2 var(--sans);letter-spacing:0;text-transform:none;white-space:nowrap;margin-right:auto;text-decoration:none}.sec-conf:hover{text-decoration:underline}
/* Every drop-down draws its own arrow, inset from the edge (the browser's sat against the border). */
:root select:not([multiple]){appearance:none;padding-right:34px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 19px) 50%,calc(100% - 14px) 50%;background-size:5px 5px;background-repeat:no-repeat}
/* The two sides: one 14px graphite line under the finding, each side a link. No boxes, no "vs" (P2). */
.conflict{margin:6px 0 0;max-width:var(--measure);color:var(--graphite);font:500 var(--t2)/1.5 var(--serif);overflow-wrap:anywhere}
/* Inline so a long side wraps with the line; the 12px block padding keeps a 44px hit area without moving the line (a11y.ts draws .cf-t as a block for the old boxes). */
.conflict .cf-t{display:inline;padding:12px 0;color:inherit}
a.cf-t{text-decoration:underline;text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent);text-underline-offset:.2em}
a.cf-t:hover{color:var(--ink);text-decoration-color:var(--ink)}
/* An open conflict's finding hangs a 2px amber rule in the gutter, the text stays on the edge; settled ones draw none (P3). Under 700px there is no gutter: the rule sits on the edge. */
.rec[data-type="conflict"][data-cstate="open"]>.rbody>.body{padding-left:12px;box-shadow:inset 2px 0 0 var(--k-conflict)}
@media (min-width:700px){.rec[data-type="conflict"][data-cstate="open"]>.rbody>.body{margin-left:-14px;padding-left:14px}}

/* Marks and margin queries (hooks for the ask flow): pencil until approved, then ink */
mark{background:none;color:inherit;text-decoration:underline solid var(--blue) 2px;text-underline-offset:.22em}
mark.inked{text-decoration-thickness:1px;text-decoration-color:var(--ink)}
.key{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:20px;padding:0 6px;border:1.5px solid var(--blue);border-radius:var(--round);color:var(--blue);font:700 var(--t1)/1 var(--sans);text-decoration:none;position:relative;vertical-align:.12em;margin-left:4px}
.key::after{content:"";position:absolute;inset:-12px -8px}
.sel{background:var(--blue-tint)}
.query{border-top:1px dashed var(--graphite);padding-top:10px;font-size:var(--t2);line-height:1.45;max-width:46ch}
.query[data-state="approved"]{border-top:1px solid var(--ink)}
.query[data-state="approved"] .key{border-color:var(--ink);color:var(--ink)}
.query[data-state="flagged"],.query[data-state="error"]{border-top-color:var(--red)}
.query[data-state="reading"]{border-top-color:transparent;background:repeating-linear-gradient(90deg,var(--graphite) 0 6px,transparent 6px 12px) 0 0/200% 1px no-repeat;animation:rule 1.2s linear infinite}
@keyframes rule{to{background-position:-24px 0}}

/* Diagrams */
.chart{margin:0}
.ch-src{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ch-src a{color:inherit;text-decoration-color:var(--hair);text-underline-offset:.2em}
.ch-src a:hover{color:var(--ink);text-decoration-color:var(--ink)}
/* One caption per figure: the record's title row above already says it, so under the chart only the source line is drawn (the caption stays in the page for the ask script, but is not shown or read twice). */
.chart figcaption .fc-t{display:none}
.chart figcaption:not(:has(.ch-src)){display:none}
.ch-rows{display:grid;gap:10px}
.ch-row{display:grid;grid-template-columns:minmax(0,9.5em) minmax(0,1fr) 7.5em;align-items:center;gap:4px 12px;font:500 var(--t2)/1.3 var(--sans)}
.ch-track{position:relative;height:14px;background:var(--hair);display:block}
.ch-bar{position:absolute;left:0;top:0;bottom:0;background:var(--k-diagram);min-width:2px}
.ch-dot{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:var(--k-diagram)}
.ch-val{font-weight:700;white-space:nowrap;text-align:right}
.chart-svg{width:100%;max-width:640px;height:auto;display:block}
.ch-axis{stroke:var(--hair);stroke-width:1}
.ch-line{fill:none;stroke:var(--k-diagram);stroke-width:2}
.ch-pt{fill:var(--paper);stroke:var(--k-diagram);stroke-width:2}
.ch-legend{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:2px;font:500 var(--t2)/1.4 var(--sans)}
@media (max-width:699px){.ch-row{grid-template-columns:minmax(0,1fr) 7.5em}.ch-label{grid-column:1/-1}.ch-track{grid-column:1}}
.diagram{margin:0}
.rec[data-type="diagram"]>.rbody{max-width:none}
.diagram-src{white-space:pre-wrap;background:transparent;border:1px solid var(--hair);padding:.6rem;border-radius:var(--r);font:500 var(--t2)/1.4 var(--sans);max-width:var(--measure)}
.diagram-err{color:var(--red);font:500 var(--t2)/1.4 var(--sans);margin:.4rem 0}
figcaption{color:var(--graphite);font:500 var(--t2)/1.45 var(--sans);margin-top:12px;max-width:var(--measure)}
pre{overflow-x:auto;max-width:100%}
.md-raw{white-space:pre-wrap}
${CODE_CSS_RULE}
pre code{font:400 var(--t2)/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-style:normal}
table{display:block;overflow-x:auto;border-collapse:collapse;font:500 var(--t2)/1.4 var(--sans)}
th,td{border:1px solid var(--hair);padding:.3rem .5rem;text-align:left}
.empty{color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}

@media (min-width:1000px){
:root{--pad:40px}
}
@media (min-width:1000px) and (hover:hover){.rec:not(:hover):not(:focus-within)>summary::after,.rec:not(:hover):not(:focus-within)>summary>.rtitle::after{visibility:hidden}}
/* The id is a hover hint in the corner of the record, never a column that moves the text. */
.rec>summary>.rid{background:var(--paper)}
/* The author handle (44px, in the same corner) never sits on the id: it steps in by its width. */
html[data-author] .rec>summary>.rid{right:44px}
/* The rail: from 1100px a record is text on the measure and, beside it, its margin notes (sources, pending evidence, comments, connections, a code-changed note): one .rail block, top aligned to the record. Drawn records (a chart, a flow, a table of options, a stat row) are WIDE: text, gap and rail across, one left edge, and their notes sit under them. Under 1100px the notes follow their record at 14px. */
.rail{margin:var(--s2) 0 0;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.rail>.query{margin:0 0 var(--s3);max-width:none}
.tiles[hidden]+.tiles-rail{display:none}
@media (min-width:1100px){
main :is(.doc-section,.fold-body)>.rec:not([data-type="flow"]):not([data-type="sequence"]):not([data-type="timeline"]):not([data-type="mock"]):not([data-type="schema"]):not([data-type="chart"]):not([data-type="diagram"]):not([data-type="problem"]):not([data-type="options"]):not([data-type="figure"])>.rbody,main .view-lede>.rec>.rbody{display:grid;grid-template-columns:minmax(0,var(--measure)) var(--gap) minmax(0,1fr);column-gap:0;row-gap:0;max-width:none;align-content:start}
.rec>.rbody>*{grid-column:1}
.rec>.rbody>.rail{grid-column:3;grid-row:1/span 1;align-self:start;margin:0}
/* Comment cards are taller than one row: spread them over the rows below, so they do not open a gap under the text. */
.rec>.rbody>.rail:has(>.query){grid-row:1/span 30}
/* Every comment sits in the margin column: under a wide record (and under a row of stat tiles) it keeps to the right, as beside text. */
.rail>.query,.tiles-rail{width:min(100%,var(--rail));margin-left:auto}
.rail>.rel{height:27px;min-height:0;position:relative;max-width:880px}
.rail>.rel .rel-more>summary{min-height:27px}
.rail>.rel.rel-2{height:auto}
.rail>.rel-2>.rel-r{height:27px;min-height:0}
.rel-more{display:block;position:static}
.rel-more>.rel-list{display:none}
.rel-more[open]>.rel-list{display:block;position:absolute;top:100%;right:0;left:auto;width:var(--rail);max-height:min(360px,60vh);margin:0;z-index:4;background:var(--surface);box-shadow:var(--shadow);border-radius:var(--r);padding:var(--s2) var(--s3)}
.rel-more>summary{position:relative}
}
/* No dashed "not reviewed" rule on either page: review state is the author's Menu row (cb938ab, U2b). */
/* Cut-off cue: a box that scrolls on its own fades out where more lies beyond its edge, and the fade is gone at the end. A CSS scroll-driven mask (Chromium 115+, Safari 26+): the fade length --fb / --fr runs to 0 over the last 36px of scrolling. Where unsupported (or not scrollable) there is no mask and nothing changes. Print is never masked. */
@property --fb{syntax:"<length>";inherits:false;initial-value:0px}
@property --fr{syntax:"<length>";inherits:false;initial-value:0px}
@keyframes fade-b{from{--fb:36px}to{--fb:0px}}
@keyframes fade-r{from{--fr:36px}to{--fr:0px}}
@supports (animation-timeline:scroll()){
.doc-section>.rec[data-type="mock"],.outline ol{-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - var(--fb)),transparent);mask-image:linear-gradient(to bottom,#000 calc(100% - var(--fb)),transparent);animation:fade-b linear both;animation-timeline:scroll(self block);animation-range:calc(100% - 36px) 100%}
.opts-wrap{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - var(--fr)),transparent);mask-image:linear-gradient(to right,#000 calc(100% - var(--fr)),transparent);animation:fade-r linear both;animation-timeline:scroll(self inline);animation-range:calc(100% - 36px) 100%}
}
@media print{.doc-section>.rec[data-type="mock"],.outline ol,.cb-scroll,.opts-wrap{-webkit-mask-image:none!important;mask-image:none!important;animation:none!important}}
/* The outline: the sections, in the left column from 1100px, the current one in ink with a rule. Under 1100px the crumb in the bar opens the same list (data-pop), and the Menu's Jump to stays. In a short window the list (under its 44px toggle) fits under the bar and scrolls inside itself. */
.outline{display:none}
.outline a{display:grid;grid-template-columns:1.6em minmax(0,1fr);align-items:baseline;padding:var(--s2) 0 var(--s2) var(--s3);margin-left:-2px;border-left:2px solid transparent;color:var(--graphite);text-decoration:none}
.outline a::before{counter-increment:ol;content:counter(ol);font-variant-numeric:lining-nums tabular-nums}
.outline a:hover{color:var(--ink)}
.outline a[aria-current]{border-left-color:var(--ink);color:var(--ink);font-weight:600}
@media (max-width:1099px){
.outline[data-pop]:not([hidden]){display:block;position:fixed;z-index:6;top:var(--bar-h,56px);left:0;right:0}
.outline[data-pop] .ol-tog{display:none}
.outline[data-pop] ol{box-sizing:border-box;margin:0;padding:var(--s2) var(--edge) var(--s3);list-style:none;max-height:min(70dvh,calc(100dvh - var(--bar-h,56px) - 24px));overflow-y:auto;overscroll-behavior:contain;counter-reset:ol;background:var(--paper);box-shadow:var(--shadow);font:500 var(--t2)/1.35 var(--serif)}
.outline[data-pop] a{min-height:44px;box-sizing:border-box;align-content:center}
}
@media (min-width:700px) and (max-width:1099px){
.outline[data-pop]:not([hidden]){left:var(--pop-x,var(--edge));right:auto;top:calc(var(--bar-h,56px) - 4px)}
.outline[data-pop] ol{width:288px;padding:var(--s2);border-radius:var(--r)}
}
@media (min-width:1100px){
/* The contents column: it starts right under the bar (the bar's own place in the flow, so no offset from the title) and stays while the page scrolls. The toggle is always drawn, in the same spot open or folded: a small panel mark, its left pane filled while the list is open. */
.outline:not([hidden]){display:block;position:sticky;top:calc(var(--bar-h,56px) + var(--s1));height:0;z-index:1;box-sizing:border-box;width:var(--lead);margin-left:calc(-1*var(--lead));padding:0 0 0 var(--pad)}
.outline ol{position:relative;box-sizing:border-box;width:calc(var(--lead) - var(--pad) - var(--s4));padding-left:2px;max-height:calc(100dvh - var(--bar-h,56px) - var(--s1) - 44px - var(--s4));overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;counter-reset:ol;font:500 var(--t2)/1.35 var(--serif)}
.outline[data-off] ol{display:none}
@media (max-width:1279px){.outline ol{width:216px;margin-left:-8px;padding:var(--s2) var(--s2) var(--s2) var(--s2);background:var(--paper);box-shadow:var(--shadow);border-radius:var(--r)}}
.ol-tog{position:relative;display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0 0 0 -12px;padding:0;border:0;border-radius:var(--r);background:none;color:var(--ink);cursor:pointer}
.ol-tog::before{content:"";width:20px;height:15px;box-sizing:border-box;border:1.5px solid currentColor;border-radius:3px;background:linear-gradient(90deg,currentColor 0 6px,transparent 6px)}
.ol-tog[aria-expanded="false"]::before{background:linear-gradient(90deg,transparent 4px,currentColor 4px 5.5px,transparent 5.5px)}
.ol-tog:hover{background:var(--brand-tint)}
.doc-section[data-cur]>.sec-head>h2::before,.trail-sec[data-cur]>.sec-head>h2::before{color:var(--ink)}
}
@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation:none!important;transition:none!important}
html{scroll-behavior:auto}
}
`;

/** The calm view: what only an author needs is not drawn. */
export const SIMPLE_CSS = `
body[data-simple] .rid{display:none!important}
body[data-simple] #ask-pop .more-btn,body[data-simple] [data-slot="more"]{display:none}
`;

/** Small DOM helpers of the page script. Writes are skipped when nothing changes, so a filter click touches only what it moves. Plain JS, no DOM. */
export const DOM_JS = `
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function setHid(el,v){if(el.hidden!==v)el.hidden=v;}
function setAttr(el,k,v){if(v===null){if(el.hasAttribute(k))el.removeAttribute(k);}else if(el.getAttribute(k)!==v)el.setAttribute(k,v);}
function setText(el,t){if(el.textContent!==t)el.textContent=t;}
`;

/** The page's small state: the address is rewritten after a change, and a click on a section heading reveals its tools. Needs main in scope. */
export const PAGE_STATE_JS = `
document.addEventListener("click",(e)=>{
  const hh=e.target.closest(".sec-head > h2");
  if(hh){const sh=hh.parentElement;if(sh.hasAttribute("data-reveal"))sh.removeAttribute("data-reveal");else sh.setAttribute("data-reveal","");}
});
`;


export const JUMP_JS = `function jumpState(jump,count){jump.classList.toggle("nosec",!count);jump.open=false;}
// Where the menu goes: hung from the button's right edge, moved sideways to stay inside the viewport (the header
// wraps between 700 and 860 wide and the button is then at the left), and no taller than the space under the button.
// a is the button's box, pw the menu's width; left is measured from the button's left edge.
// When less than 120px is left under the button the menu is still 120 tall if the viewport has that much, moved up
// by "shift" so it ends at the bottom edge; in a viewport shorter than that it takes what there is.
function jumpPlace(a,pw,vw,vh){
  const pad=8,w=Math.max(0,Math.min(pw,vw-2*pad));
  let x=a.right-w;
  if(x+w>vw-pad)x=vw-pad-w;
  if(x<pad)x=pad;
  const under=vh-(a.bottom+6)-pad,min=Math.max(0,Math.min(120,vh-2*pad));
  const h=Math.max(under,min);
  return {left:x-a.left,width:w,maxHeight:h,shift:Math.max(0,h-under)};
}
// Places the menu whenever it opens and whenever what it is measured against moves: a resize, a scroll, a pinch zoom
// (the visual viewport, where there is one, is the part of the page the reader can see). Escape closes it.
function jumpWire(jump){
  const pop=jump.querySelector(".jump-pop");
  function fit(){
    if(!jump.open||!pop)return;
    pop.style.width="";
    const vv=typeof visualViewport==="object"&&visualViewport?visualViewport:null;
    const r=jump.getBoundingClientRect(),ox=vv?vv.offsetLeft:0,oy=vv?vv.offsetTop:0;
    const p=jumpPlace({left:r.left-ox,right:r.right-ox,bottom:r.bottom-oy},pop.offsetWidth,vv?vv.width:document.documentElement.clientWidth,vv?vv.height:innerHeight);
    pop.style.right="auto";pop.style.left=p.left+"px";pop.style.width=p.width+"px";pop.style.maxHeight=p.maxHeight+"px";
    pop.style.top="calc(100% + "+(6-p.shift)+"px)";
  }
  jump.addEventListener("toggle",fit);
  addEventListener("resize",fit);
  addEventListener("scroll",fit,{passive:true});
  if(typeof visualViewport==="object"&&visualViewport){visualViewport.addEventListener("resize",fit);visualViewport.addEventListener("scroll",fit);}
  jump.addEventListener("keydown",(e)=>{
    if(e.key!=="Escape"||!jump.open)return;
    e.stopPropagation();jump.open=false;
    const s=jump.querySelector("summary");if(s)s.focus();
  });
  return fit;
}`;
/** The page's one wiring pass, run once at load: everything the script adds to the drawn page. Exported so tests run this exact text. */
export const WIRE_JS = `
function wirePage(){
  fillFigs();
  main.querySelectorAll(".doc-section").forEach(secSync);
  pendSync();
  readSync();
  buildJump();
  wireMocks();
  wireFlows(main);
  wireSequences(main);
  wirePlayback(main);
  graphDepth();
  if(typeof authorWire==="function")authorWire();
  trailSync();
  hide();
  applyAsks();
}
`;
/**
 * The outline in the left margin (1440 and up) and the crumb in the bar: both follow the section being read. The outline is the
 * Jump to list again, drawn beside the page; the crumb is "Title, Section" and shows once the h1 has left the screen.
 * One scroll listener, one frame at a time. Needs main, root and the jump list in scope.
 */
export const OUTLINE_JS = `
const outline=document.querySelector("nav.outline"),outlineList=document.getElementById("outline-list"),crumb=document.querySelector(".bar .crumb");
let spyCur=null,spyQueued=false;
// After a #r= jump the rail and the crumb name the record's own section (F2): a record landed in the middle of the screen may sit near the top of its
// section, where the line the spy reads still falls in the section before. The hold lasts until the reader scrolls: the jump's own scroll is let
// through until it has been quiet for 250ms; after that any scroll, wheel, touch or scroll key gives the mark back to the spy.
let spyHold=null,spyHoldArmed=false,spyHoldT=0;
function spyHoldOn(sec){
  spyHold=sec||null;spyHoldArmed=false;clearTimeout(spyHoldT);
  if(spyHold)spyHoldT=setTimeout(()=>{spyHoldArmed=true;},250);
  spyCur=null;spyRun();
}
function spyHoldOff(){if(!spyHold)return;spyHold=null;clearTimeout(spyHoldT);spyQueue();}
function spyHoldScroll(){
  if(!spyHold)return;
  if(spyHoldArmed){spyHoldOff();return;}
  clearTimeout(spyHoldT);spyHoldT=setTimeout(()=>{spyHoldArmed=true;},250);
}
addEventListener("wheel",spyHoldOff,{passive:true});addEventListener("touchmove",spyHoldOff,{passive:true});
addEventListener("keydown",(e)=>{if(/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key))spyHoldOff();});
function outlineBuild(){
  if(!outline||!outlineList)return;
  outlineList.replaceChildren();
  jumpList.querySelectorAll("a").forEach(a=>{const li=document.createElement("li"),b=document.createElement("a");b.href=a.getAttribute("href");b.textContent=a.textContent;li.appendChild(b);outlineList.appendChild(li);});
  outline.hidden=!outlineList.children.length;
  if(typeof crumbSync==="function")crumbSync();
  spyCur=null;spyRun();
}
if(outlineList)outlineList.addEventListener("click",(e)=>{
  const a=e.target.closest("a");if(!a)return;
  e.preventDefault();
  // A choice from the sheet closes it; the jump then moves focus to the heading.
  if(popOn())setPop(false);
  if(typeof setWhy==="function"&&whyOn())setWhy(false);
  const el=document.getElementById(a.getAttribute("href").slice(1));
  if(!el)return;
  if(el.id==="trail"){trailGo("trail");return;}
  const id=el.getAttribute("data-section");
  if(navSection(id))navTarget("s",id);
});
// One quiet control folds the section list away. The hide is kept like the theme pick (F8): the author's page reloads on every change to the doc, and
// a rail they hid came back each time. Only the hide is stored; showing the rail again removes the key, so under 1280px it still starts folded.
const outlineTog=document.getElementById("outline-tog");
function railKept(){try{return localStorage.getItem("${RAIL_KEY}")==="off";}catch(e){return false;}}
if(outlineTog&&outline)outlineTog.addEventListener("click",()=>{
  const off=!outline.hasAttribute("data-off");
  outline.toggleAttribute("data-off",off);
  outlineTog.setAttribute("aria-expanded",off?"false":"true");
  try{if(off)localStorage.setItem("${RAIL_KEY}","off");else localStorage.removeItem("${RAIL_KEY}");}catch(e){}
  crumbSync();
});
// The crumb is the contents control. From 1100 it opens the column's list (folded under 1280); below, the same list as a sheet or popover (data-pop).
function wideOutline(){return matchMedia("(min-width: 1100px)").matches;}
function popOn(){return !!outline&&outline.hasAttribute("data-pop");}
function railShown(){return wideOutline()&&!!outline&&!outline.hidden&&!outline.hasAttribute("data-off");}
function crumbSync(){
  if(crumb)crumb.setAttribute("aria-expanded",String(wideOutline()?railShown():popOn()));
  // The Menu's Jump to is the rail's list again: hidden while the rail is on screen (F6, P26), back under 1100px or with the rail folded.
  if(typeof jump==="object"&&jump)jump.classList.toggle("railed",railShown());
}
function outlineFocusCur(){
  if(!outlineList)return;
  const a=outlineList.querySelector("a[aria-current]")||outlineList.querySelector("a");
  if(!a)return;
  a.focus({preventScroll:true});
  // Bring the row into the list's own view only: scrollIntoView would move the page too, and the spy with it.
  const box=outlineList,top=a.offsetTop-box.offsetTop;
  if(top<box.scrollTop||top+a.offsetHeight>box.scrollTop+box.clientHeight)box.scrollTop=Math.max(0,top-box.clientHeight/2);
}
function setPop(on,refocus){
  if(!outline||!crumb)return;
  outline.toggleAttribute("data-pop",on);
  if(on){outline.style.setProperty("--pop-x",Math.max(8,crumb.getBoundingClientRect().left-12)+"px");outlineFocusCur();}
  else if(refocus)crumb.focus();
  crumbSync();
}
if(crumb&&outline)crumb.addEventListener("click",()=>{
  if(outline.hidden)return;
  if(wideOutline()){if(outline.hasAttribute("data-off")&&outlineTog)outlineTog.click();outlineFocusCur();return;}
  setPop(!popOn());
});
if(outline)outline.addEventListener("keydown",(e)=>{
  if(!popOn())return;
  if(e.key==="Escape"){e.preventDefault();setPop(false,true);return;}
  if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;
  const as=[...outlineList.querySelectorAll("a")],i=as.indexOf(document.activeElement);
  const n=as[Math.max(0,Math.min(as.length-1,i+(e.key==="ArrowDown"?1:-1)))];
  if(n){e.preventDefault();n.focus();}
});
document.addEventListener("pointerdown",(e)=>{if(popOn()&&!outline.contains(e.target)&&!crumb.contains(e.target))setPop(false);});
addEventListener("resize",()=>{if(popOn()&&wideOutline())setPop(false);crumbSync();});
// Under 1280px there is no room for the column beside the text: it starts folded and opens over the page. A kept hide folds it at every width.
if(outlineTog&&outline&&(railKept()||matchMedia("(max-width: 1279px)").matches)){outline.setAttribute("data-off","");outlineTog.setAttribute("aria-expanded","false");}
crumbSync();
function spyRun(){
  spyQueued=false;
  const bar=parseFloat(getComputedStyle(root).getPropertyValue("--bar-h"))||56;
  const h1=document.querySelector("h1");
  const secs=[...document.querySelectorAll("main .doc-section:not([hidden]),#trail:not(.trail-bare)")].filter(s=>s.getBoundingClientRect().height>0);
  const limit=bar+innerHeight*.15;
  let cur=null;
  for(const s of secs){if(s.getBoundingClientRect().top<=limit)cur=s;}
  if(secs.length&&scrollY+innerHeight>=document.documentElement.scrollHeight-2)cur=secs[secs.length-1];
  if(spyHold&&secs.includes(spyHold))cur=spyHold;
  const id=cur?cur.id:null;
  if(id!==spyCur){
    spyCur=id;
    // The rail and the Menu's Jump to mark the same row (F6).
    for(const list of [outlineList,jumpList])if(list)list.querySelectorAll("a").forEach(a=>{if(cur&&a.getAttribute("href")==="#"+id)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current");});
    // Sections only: the comments list marks its open card with data-cur too, and that mark is not this spy's to clear.
    document.querySelectorAll("[data-cur]").forEach(e=>{if(!e.closest("#asks-list"))e.removeAttribute("data-cur");});
    if(cur)cur.setAttribute("data-cur","");
  }
  if(crumb){
    const gone=!!h1&&h1.getBoundingClientRect().bottom<bar;
    const name=cur?(cur.querySelector("h2")||{textContent:""}).textContent:"";
    const title=h1?h1.textContent:"";
    const key=title+"|"+name;
    if(crumb.getAttribute("data-k")!==key){
      crumb.setAttribute("data-k",key);
      const b=document.createElement("b");b.textContent=title;
      // Under 700 only the section shows: the title and its dot sit in .cr-t.
      if(name){const t=document.createElement("span");t.className="cr-t";t.append(b," \\u00b7 ");crumb.replaceChildren(t,name);}
      else crumb.replaceChildren(b);
    }
    if(gone!==crumb.hasAttribute("data-on")){if(gone)crumb.setAttribute("data-on","");else crumb.removeAttribute("data-on");}
    // Back at the title the crumb goes, and the list it opened goes with it.
    if(!gone&&popOn())setPop(false);
  }
}
function spyQueue(){if(spyQueued)return;spyQueued=true;requestAnimationFrame(spyRun);}
addEventListener("scroll",()=>{spyHoldScroll();spyQueue();},{passive:true});addEventListener("resize",spyQueue);
`;
const SCRIPT = `
const main=document.getElementById("doc");
const root=document.documentElement;
// The theme follows the system until the reader picks with the Dark/Light button; the pick is stored.
${THEME_JS}
const jump=document.getElementById("jump");

const jumpList=document.getElementById("jump-list");
${JUMP_JS}
${TABLE_JS}
${CODE_JS}
let jumpSig=null;
function buildJump(){
  // The list is rebuilt only when what it would say has changed: a depth click that hides no section leaves it alone.
  const secs=[...main.querySelectorAll(".doc-section")];
  const sig=secs.map((s,i)=>(s.hidden?"-":"+")+i+":"+s.querySelector("h2").textContent).join("\\n")+"|"+(document.querySelector("#trail h2")?1:0);
  if(sig===jumpSig&&jumpList.children.length&&secs.every((s,i)=>s.id==="sec-"+i))return;
  jumpSig=sig;
  jumpList.replaceChildren();
  secs.forEach((s,i)=>{
    if(s.id!=="sec-"+i)s.id="sec-"+i;if(s.hidden)return;
    const li=document.createElement("li"),a=document.createElement("a");
    a.href="#sec-"+i;a.textContent=s.querySelector("h2").textContent;
    li.appendChild(a);jumpList.appendChild(li);
  });
  // The author's bare trail (no dated decision after the doc) holds only "Log a decision": it has no heading and no outline entry.
  const tr=document.getElementById("trail"),trh=tr&&tr.querySelector("h2");
  if(trh){const li=document.createElement("li"),a=document.createElement("a");a.href="#trail";a.textContent=trh.textContent;li.appendChild(a);jumpList.appendChild(li);}
  // With no sections the list is empty, but the menu still holds the theme button at 390, so only the list goes.
  jumpState(jump,jumpList.children.length);
  outlineBuild();
  // The comment counts beside section names are drawn by the ask script, which owns them.
  if(typeof secDecorate==="function")secDecorate();
}
${OUTLINE_JS}
jumpWire(jump);
jumpList.addEventListener("click",(e)=>{
  const a=e.target.closest("a");if(!a)return;
  e.preventDefault();
  if(typeof setWhy==="function"&&whyOn())setWhy(false);
  jump.open=false;
  // The trail sits outside the lens; a section is named in the address by its own id, so the link still works after an edit moves it.
  const el=document.getElementById(a.getAttribute("href").slice(1));
  if(!el)return;
  if(el.id==="trail"){trailGo("trail");return;}
  const id=el.getAttribute("data-section");
  if(navSection(id))navTarget("s",id);
});
${STORE_JS}${DOM_JS}${READ_JS}
${PAGE_STATE_JS}
${FIGURE_JS}${WIRE_JS}${NAV_JS}
const themeBtns=document.querySelectorAll(".theme-btn");
function syncTheme(){themeBtns.forEach(b=>{b.textContent=isDark()?"Light":"Dark";});}
themeBtns.forEach(b=>b.addEventListener("click",()=>{themeToggle();syncTheme();mockTheme();}));
themeFollow(()=>{syncTheme();mockTheme();});
/*ASK*//*AUTHOR*/
syncTheme();
// Whatever an address does to the page, the rest of the script runs: the comments are read, the page is usable.
try{navApply(true);}catch(e){}
probe();
`;

const TEXT_FREE: readonly RecordType[] = ["chart", "diagram", "flow", "sequence", "timeline", "schema", "mock"];

/**
 * Every page but the author's (which has its own bodies block): recordId to the body as written, for each visible text record
 * a reader can suggest a change to. `<` is written as \u003c, so no body can close the script tag. Bodies over the suggestion limit are left out.
 */
function rawJson(doc: Doc): string {
  const out: Record<string, string> = {};
  for (const r of doc.records) {
    if (r.visibility === "hidden" || !(TEXT_TYPES as readonly string[]).includes(r.type)) continue;
    const b = r.body.replace(/\r\n?/g, "\n").trim();
    if (b && b.length <= 8000) out[r.id] = b;
  }
  return `<script type="application/json" id="${RAW_ID}">${JSON.stringify(out).replace(/</g, "\\u003c")}</script>\n`;
}

/** Author mode only: each editable record's body as written, for the toolbar's text editor. Hidden records stay out of the page. */
function bodiesJson(doc: Doc): string {
  const out: Record<string, string> = {};
  for (const r of doc.records) if (r.visibility !== "hidden" && !TEXT_FREE.includes(r.type)) out[r.id] = r.body;
  const vals: Record<string, Record<string, string>> = {};
  for (const r of doc.records) if (r.visibility !== "hidden") vals[r.id] = currentValues(r);
  const block = (id: string, data: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>\n`;
  // The guided steps: what the doc has, and (only when the author's own AI is switched on) roughly what a draft would send.
  return block(BODIES_ID, out) + block(VALS_ID, vals) + block(GUIDE_ID, guideData(doc));
}

/**
 * The page's Content-Security-Policy. Script: only the inline scripts the build wrote, each named by its sha256, so
 * nothing a doc's text could add is ever run and no script is fetched. Connections: none for a built file; the page's
 * own server for a served one (reviews, ask and author routes). Images: only the data: URIs the build embeds.
 */
export function contentPolicy(scripts: string[], standalone: boolean): string {
  const hashes = scripts.map((s) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`);
  return [
    // Anything not named below is refused. The kinds the page never uses are named anyway.
    "default-src 'none'",
    `script-src ${hashes.join(" ")}`,
    `connect-src ${standalone ? "'none'" : "'self'"}`,
    "img-src data:",
    "style-src 'self' 'unsafe-inline'",
    // The embedded woff2 faces.
    "font-src data:",
    // A mock is an <iframe srcdoc>: it loads no address, so no frame address is allowed.
    "frame-src 'none'",
    "media-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/**
 * The page script for a file written by `build`. The script talks to its server (reviews, ask) only when the page
 * came over http; a built page has no server even when a static web host serves it, and its policy allows no
 * connection. So the built page's script is told the answer: it is always in file mode, and never tries.
 */
function fileOnly(script: string): string {
  return script.split('location.protocol==="http:"').join("false").split('location.protocol!=="http:"').join("true");
}

/**
 * The page script without what only a person reading the source needs: whole-line comments and leading indentation.
 * Line breaks stay, so no two statements are ever joined, and nothing inside a line is touched. (The script holds no
 * template literal, so a line is never the inside of a string.) About a fifth of the script's bytes.
 */
/** The page's stylesheet without its comments: they are notes for whoever edits the source, not bytes for every reader (about 10 KB). */
export const tidyCss = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n{2,}/g, "\n");

export function tidyScript(js: string): string {
  if (js.includes("`")) return js;
  return js.split("\n").map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("//")).join("\n");
}

/** The way back to the library, in a library build only. The address is fixed by the build, never taken from a doc. */
/** Also how a library build knows a page as its own. */
export const LIBRARY_LINK = `<a class="lib-back" href="index.html">Library</a>`;
const LIBRARY_LINK_CSS = `.lib-back{display:inline-flex;align-items:center;min-height:44px;margin-left:6px;padding:0 4px;font:700 var(--t2)/1 var(--sans);color:var(--blue)}
@media print{.lib-back{display:none}}
`;

export function renderDoc(doc: Doc, author?: { token: string; base: string; undo?: string }, assets?: RenderAssets): string {
  const simple = !!assets?.simple && !author;
  const share = shareHtml();
  if (assets && assets.simple && author) assets = { ...assets, simple: false };
  if (author) assets = { ...assets, author: true };
  doc = imageChangedView(doc, assets?.figures);
  const model = decisionModel(doc);
  const trail = trailHtml(doc, model, !!author);
  // "Approved by NAME, DAY", said once: folded into the status slot's all-clear (R4-1, P25).
  const approvedLine = needsAttention(doc) ? "" : docApprovalLine(doc, (d) => shortDate(d, true));
  const script = tidyScript((assets?.standalone ? fileOnly : (x: string) => x)(SCRIPT.replace("/*ASK*//*AUTHOR*/", () => askScript() + READER_SCRIPT + MOCK_SCRIPT + GRAPH_SCRIPT + SEQ_SCRIPT + PLAYBACK_SCRIPT + CHART_SCRIPT + TIMELINE_SCRIPT + SCHEMA_SCRIPT + TRAIL_SCRIPT + (assets?.changes?.commits.length ? CHANGELOG_SCRIPT : "") + NAV_SCRIPT + PRINT_SCRIPT + A11Y_SCRIPT + walkScript() + (author ? authorScript() : "") + CHROME_SCRIPT)));
  // Each mock frame runs one small script of its own, inside a sandboxed srcdoc frame that inherits this page's policy.
  const frames = [...new Set(doc.records.filter((r) => r.mock && r.visibility !== "hidden").map((r) => frameScript(r.mock!)))];
  return `<!doctype html>
<html lang="en"${author ? " data-author" : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${contentPolicy([THEME_HEAD_SCRIPT, script, ...frames], !!assets?.standalone)}">
${THEME_HEAD}
<title>${escapeHtml(doc.title)}${TITLE_SUFFIX}</title>
${assets?.standalone ? ROBOTS_META + "\n" : ""}${descriptionMeta(doc) ? descriptionMeta(doc) + "\n" : ""}${ogMeta(doc) ? ogMeta(doc) + "\n" : ""}${faviconLink()}${assets?.docId ? `\n<meta name="${META_DOC}" content="${escapeHtml(assets.docId)}">\n<meta name="${META_DOC_KEY}" content="${escapeHtml(docKeyOf(assets.docId, doc.title))}">\n<meta name="${META_DOC_TITLE}" content="${escapeHtml(doc.title)}">` : ""}
<style>
${fontCss()}
${tidyCss(`${CSS}${KIT_CSS}${MD_TABLE_CSS}${CODE_CSS}${INTAKE_CSS}${IMPACT_CSS}${OPTIONS_CSS}${FIGURE_CSS}${LOGO_DARK_CSS}${READER_CSS}${ASK_CSS}${CHART_CSS}${ELEMENTS_CSS}${MOCK_CSS}${GRAPH_CSS}${SEQ_CSS}${PLAYBACK_CSS}${TIMELINE_CSS}${SCHEMA_CSS}${TRAIL_CSS}${assets?.changes?.commits.length ? CHANGELOG_CSS : ""}${NAV_CSS}${D6_CSS}${CHROME_CSS}${simple ? SIMPLE_CSS : ""}${WALK_CSS}${author ? AUTHOR_CSS : ""}${assets?.library ? LIBRARY_LINK_CSS : ""}${A11Y_CSS}${FORCED_CSS}${printCss(LIGHT_PALETTE)}`)}</style>${author ? `\n<meta name="${META_AUTHOR}" content="${author.token}"><meta name="${META_BASE}" content="${author.base}">${author.undo !== undefined ? `<meta name="${META_UNDO}" content="${escapeHtml(author.undo)}">` : ""}` : ""}
</head>
<body${simple ? " data-simple" : ""}>
${SKIP_HTML}
<header class="bar"><div class="bar-in"><span class="brand"><span class="mark" aria-hidden="true">${logoSvg(undefined, MARK_ID)}</span><span class="wm">${WORDMARK}</span>${assets?.library ? LIBRARY_LINK : ""}</span>` +
    `<button type="button" class="crumb" aria-expanded="false" aria-controls="outline-list"></button>` +
    // The bar keeps the wordmark. The one Menu is the floating logo at the foot of the page (below).
    `<div class="tools"></div></div></header>
<nav class="outline" aria-label="On this page" hidden><button type="button" class="ol-tog" id="outline-tog" aria-expanded="true" aria-controls="outline-list" aria-label="Section list"></button><ol id="outline-list"></ol></nav>
<div class="doc-head"><h1>${escapeHtml(doc.title)}</h1></div>
${docMetaHtml(doc, model, "", "", statusLineHtml(doc, approvedLine, doc.verified ? { text: verifiedLine(doc.verified, assets?.today), due: reviewDue(doc.verified, assets?.today) } : undefined))}
<main id="doc"${trail ? ' class="has-trail"' : ""}>
${renderBody(doc, assets)}
</main>
${trail}${simple ? "" : whyHtml(doc, model, markdownToHtml, !!author) + contraPanelHtml(doc)}${changelogHtml(assets?.changes, (id) => doc.records.some((r) => r.id === id && r.visibility !== "hidden"))}
${askHtml(!!author)}
${navNoteHtml()}
${menuHtml({
    share,
    author: !!author,
    // A figure whose image is not on the page cannot be approved (edit.ts): the Menu does not offer it.
    unsigned: author ? unsignedIds(doc).filter((id) => !notShown(doc, assets?.figures, id)) : [],
    signed: author ? signedCount(doc) : 0,
    guide: author ? guideLeft(guideData(doc)) : false,
  })}
${assets?.standalone && assets.saved?.length ? `<script type="application/json" id="${SAVED_ID}">${JSON.stringify({ reviews: assets.saved }).replace(/</g, "\\u003c")}</script>\n` : ""}${author ? bodiesJson(doc) : rawJson(doc)}<script type="module">${script}</script>
</body>
</html>
`;
}
