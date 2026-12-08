import { markdownToHtml } from "./markdown.js";
import { safeUrl } from "./url-policy.js";
import { citeDrift } from "./cite-shape.js";
import { AUDIENCES, REVIEW_LABELS, recordTitle as title, type Audience, type Doc, type DocRecord, type RecordType } from "./records.js";
import { decisionModel, shortDate, type DecisionModel } from "./decisions.js";
import { TRAIL_CSS, TRAIL_SCRIPT, changedChip, decisionMetaHtml, docMetaHtml, trailHtml, whyButtonHtml, whyHtml } from "./decisions-view.js";
import { CHROME_CSS, CHROME_SCRIPT, menuHtml, menuViewHtml, shareHtml } from "./chrome-client.js";
import { fontCss } from "./fonts.js";
import { createHash } from "node:crypto";
import { ASK_CSS, askHtml, askScript } from "./ask-client.js";
import { AUTHOR_CSS, authorScript } from "./author-client.js";
import { currentValues } from "./edit.js";
import { VISUAL_TYPES, lensTop, recordsForLens, sectionOrder } from "./order.js";
export { VISUAL_TYPES, recordsForLens };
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
import { ELEMENTS_CSS, elAttrs, elementMap } from "./elements.js";
import { CHART_CSS, CHART_SCRIPT, chartHtml } from "./chart-view.js";
import { buildGraph, filterGraph, type RecordGraph } from "./graph.js";
import { GRAPH_CSS, GRAPH_SCRIPT, connectionsHtml, graphPanelHtml } from "./graph-view.js";
import { MD_TABLE_CSS, TABLE_JS } from "./md-table.js";
import { CODE_CSS, CODE_JS } from "./code-block.js";
import { excerptHtml, type Excerpt } from "./excerpt.js";
import { FIGURE_CSS, FIGURE_JS, IMPACT_CSS, INTAKE_CSS, OPTIONS_CSS, figureHtml, impactHtml, optionsHtml, problemHtml } from "./intake-view.js";
import type { FigureLoad, Ref } from "./records.js";
import { approvalLine, docApprovalLine } from "./approval.js";
import { READ_JS, READER_CSS, READER_SCRIPT, isTeaserVisual, claimConfidence, confidenceIndex, type ConfidenceIndex, confidenceHtml, conflictStateHtml, contraButtonHtml, contraPanelHtml, evidenceSourceLine, reviewCounts, reviewStateHtml, isTeased, readAttrs, teaserBodyId, teaserHtml } from "./reader.js";
import { NAV_CSS, NAV_JS, NAV_SCRIPT, navNoteHtml } from "./nav-client.js";
import { PRINT_SCRIPT, printCss } from "./print.js";
import { FORCED_CSS } from "./forced-colors.js";
import { KIT_CSS, kitMetaHtml, needsAttention, statusLineHtml } from "./po-kit-view.js";
import { A11Y_CSS, A11Y_SCRIPT, SKIP_HTML } from "./a11y.js";
import { guideData } from "./guide.js";
import { ROBOTS_META, descriptionMeta } from "./seo-meta.js";
import { estimateTokens } from "./instruct.js";
import { GUIDE_ID, BODIES_ID, VALS_ID, FIGS_ID, META_AUTHOR, META_BASE, META_UNDO, META_DOC, META_DOC_KEY, META_DOC_TITLE, STORAGE_PREFIX, SAVED_ID, TITLE_SUFFIX, WORDMARK } from "./brand.js";

export { markdownToHtml };

export const LENS_LABELS: Record<Audience, string> = { po: "PO", eng: "Engineer", vis: "Visual" };
/** What each lens is for, in one line: the lens buttons' tooltips, and the line under the doc's meta. */
const LENS_HELP: Record<Audience, string> = { po: "PO: what went wrong, how big it is, what we decided", eng: "Engineer: how it is built, with the code and data", vis: "Visual: the charts, flows and screens first" };
const LENS_LINE = `<p class="lens-help" id="lens-help"><span>Pick a view at the top. ${AUDIENCES.map((l) => LENS_HELP[l]).join(". ")}.</span></p>`;
/** The value of `--lens`: exactly po, eng or vis, else null. */
export function lensFlag(v: string | undefined): Audience | null { return v !== undefined && (AUDIENCES as readonly string[]).includes(v) ? (v as Audience) : null; }
const LENS_SHORT: Record<Audience, string> = { po: "PO", eng: "Eng", vis: "Vis" };

/** What a screen reader hears before a callout: the tone in words, so colour is never the only cue. */
const NOTE_TONE_WORDS = { info: "Info", warn: "Caution", tip: "Tip" } as const;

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

/** Pull register: which lenses carry the record. Filled box is in, open box is out. */
function pulls(r: DocRecord): string {
  const inList = AUDIENCES.filter((l) => r.audience.includes(l));
  const label = `Shown in the ${inList.map((l) => LENS_LABELS[l]).join(", ")} ${inList.length === 1 ? "pull" : "pulls"}`;
  const marks = AUDIENCES.map(
    (l) => `<span${r.audience.includes(l) ? ' class="in"' : ""} aria-hidden="true">${LENS_SHORT[l]}</span>`,
  ).join("");
  return `<span class="pulls" role="img" aria-label="${escapeHtml(label)}">${marks}</span>`;
}

const REF_LABELS: Record<string, string> = { github: "GitHub", notion: "Notion", slack: "Slack", ticket: "Ticket" };
const TICKET_LABELS: Record<string, string> = { linear: "Linear", jira: "Jira", "github-issue": "GitHub issue" };

/** A ticket chip: provider, id, and the status the author set. A plain link; nothing is fetched. */
function ticketHtml(f: Ref): string {
  return (
    `<a class="ref ref-ticket" href="${escapeHtml(safeUrl(f.href) ?? "#")}" target="_blank" rel="noopener noreferrer">` +
    `<span class="ref-k">${TICKET_LABELS[f.provider ?? ""] ?? "Ticket"}</span><span class="tk-id">${escapeHtml(f.id ?? "")}</span>` +
    (f.status ? `<span class="tk-st">${escapeHtml(f.status)}</span>` : "") +
    `</a>`
  );
}

function refsHtml(r: DocRecord): string {
  if (!r.refs?.length) return "";
  return (
    `<span class="refs">` +
    r.refs
      .map(
        (f) =>
          f.kind === "ticket" ? ticketHtml(f) :
          `<a class="ref ref-${f.kind}" href="${escapeHtml(safeUrl(f.href) ?? "#")}" target="_blank" rel="noopener noreferrer">` +
          `<span class="ref-k">${REF_LABELS[f.kind]}</span> ${escapeHtml(f.target.replace(/^https:\/\/(www\.)?/, "").slice(0, 48))}</a>`,
      )
      .join("") +
    `</span>`
  );
}

function fmtNum(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** What a record needs to know about the rest of the lens. */
interface LensCtx { /** The lenses already written, first lens first: the records each holds in full. A record that comes out the same here is written as a reference to the first of them that has it. */ base?: LensBase[] | undefined; /** Filled as records are drawn: the ones this lens writes in full, id to compare key. */ drawn: Map<string, string>; /** Listing group of each top-level record (order.ts): 0 is pinned. */ groups: Map<string, number>; doc: Doc; lens: Audience; graph: RecordGraph; confidence: ConfidenceIndex; byParent: Map<string, DocRecord[]>; ids: Set<string>; decisions: DecisionModel; /** Sections that draw a visual in this lens. */ visSecs: Set<string>; /** Summary records drawn above the sections. */ lede: Set<string>; figures?: Map<string, FigureLoad> | undefined; changes?: Changelog | undefined; /** Cited code to show under an evidence record (excerpt.ts), by record id. Only a build the person opted in gives this. */ excerpts?: Map<string, Excerpt> | undefined; figureRefs?: boolean | undefined; simple?: boolean | undefined; /** The author page: the approval line stays in the record's footer (the author's menu reads it). */ author?: boolean | undefined }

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
  /** Cited code to show under evidence records, by record id (excerpt.ts). Set only by a build the person opted in; no served page and no MCP tool sets it. */
  excerpts?: Map<string, Excerpt>;
  /** Name each image but leave its bytes out: the page holds them once, elsewhere. */
  figureRefs?: boolean;
  /** The doc id (reviews.ts docIdOf), written into the page so its comments are filed under the right doc. */
  docId?: string;
  /** The page is a file written by `build`, with no server behind it: its policy allows no connection at all. */
  standalone?: boolean;
  /** The lens the page opens in when the address names none (`--lens`): carried as data-default-lens on <main>. A saved level and an address still win. */
  defaultLens?: Audience;
  /** The comments saved beside the doc (what the served page's GET /reviews gives), embedded read-only in a built page so a copy opened from disk shows them. */
  saved?: unknown[];
  /** The calm reader view: no pending chips or confidence rings, no hover popovers, no Ask-with-AI, no record graph, contradictions panel or "Why we chose this" view; lens and depth are one quiet control. Author mode and a bare renderDoc keep the full view. */
  simple?: boolean;
  /** The page is one of a library (`library`): its header links back to the library's index.html. Never set by a single-doc build. */
  library?: boolean;
  /** The detail level for the whole document is chosen in the header (the author's View control), so the lens does not draw its own row. Set by renderDoc for the author page. */
  headerDepth?: boolean;
  /** The page is the author's: set by renderDoc. The approval stamp keeps its node in each record's footer (hidden by CSS) because the author's menu reads it. */
  author?: boolean;
  /** The doc's git change log (changelog.ts): a chip on each record it says changed, and a panel of commits. Read by the caller; nothing here touches git. */
  changes?: Changelog;
}

/** Two-sided card: the records a conflict sets against each other. A side outside this lens is named, not linked. */
function conflictHtml(r: DocRecord, ctx: LensCtx): string {
  const side = (id: string) => {
    const t = ctx.doc.records.find((x) => x.id === id);
    // A hidden record is absent from the output: no id, no title, whatever the parser let through.
    if (!t || t.visibility === "hidden") return `<div class="cf-side cf-out"><span class="cf-note">Not shown</span></div>`;
    const head = `<span class="cf-k">${TYPE_LABELS[t.type]} <span class="cf-id">${escapeHtml(t.id)}</span></span>`;
    if (!ctx.ids.has(id)) return `<div class="cf-side cf-out" data-type="${t.type}">${head}<span class="cf-t">${escapeHtml(title(t))}</span><span class="cf-note">Not in this lens</span></div>`;
    return `<div class="cf-side" data-type="${t.type}">${head}<a class="cf-t" href="#rec-${escapeHtml(id)}" data-jump="${escapeHtml(id)}">${escapeHtml(title(t))}</a></div>`;
  };
  const [a, b] = r.between as [string, string];
  return `<div class="conflict">${side(a)}<span class="cf-vs" aria-label="versus">vs</span>${side(b)}</div>`;
}

// Review state is shown to every reader: a record that is not approved carries a dashed badge and a hollow, dashed type tab (see .status in CSS).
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

/** A record another lens draws exactly as the first lens does: the page keeps one copy and this names it (showLens in the page script puts it back). */
/** The records one lens holds in full in the page, by id, as the key two lenses are compared by. */
export interface LensBase { lens: Audience; keys: Map<string, string> }

/** `from` is the lens whose copy is meant. `mv` is the one thing a lens may still say differently about a shared record: where its listing puts it (the author's Move buttons read it). */
export const sameRef = (id: string, mv: number, from: Audience = AUDIENCES[0]!): string => `<i hidden data-same="${escapeHtml(id)}" data-from="${from}" data-mv="${mv}"></i>`;

/** What one record comes out as: `full` is its HTML; `thin` is the same with every record the first lens already holds written as a reference; `key` is `full` without the listing group, which is what two lenses are compared by. */
interface Drawn { full: string; thin: string; key: string }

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
const LABELLED: readonly RecordType[] = ["decision", "risk", "term", "conflict", "action", "assumption", "requirement"];

/** The visible type label of a record, or "": only on a decision, risk, term or conflict, and never when the section's own title already says it. A proposed decision always says Proposed (that is a state, not a type). */
function typeLabel(r: DocRecord, proposed: boolean, secTitle: string): string {
  if (proposed) return "Proposed";
  if (!LABELLED.includes(r.type)) return "";
  const word = TYPE_LABELS[r.type];
  return secTitle.toLowerCase().includes(word.toLowerCase()) ? "" : word;
}

function renderRecord(r: DocRecord, children: DocRecord[], ctx: LensCtx, par?: DocRecord, sec: string = r.section): Drawn {
  const { byParent, graph, lens } = ctx;
  // The one summary at the top of a lens is the doc's lede: it is never folded.
  const teased = isTeased(r, ctx.visSecs.has(sec)) && !ctx.lede.has(r.id);
  let body = "";
  // The parts of a drawn record a comment can point at. The same keys are worked out by the server when it checks one.
  const els = elementMap(r);
  const used = new Set<string>();
  // HTML parts: a key goes on the first element that has it (two chart rows can share a label).
  const elAttr = (key: string) => { if (used.has(key)) return ""; used.add(key); return elAttrs(els.get(key)); };
  if (r.type === "diagram") {
    body = diagramHtml(r);
  } else if (r.type === "flow" && r.flow) {
    body = flowRecordHtml(r.flow, r.caption ?? "", r.id, els);
  } else if (r.type === "sequence" && r.sequence) {
    body = sequenceRecordHtml(r.sequence, r.caption ?? "", r.id, els);
  } else if (r.type === "timeline" && r.timeline) {
    body = timelineRecordHtml(r.timeline, r.caption ?? "", r.depth, r.id, elAttr);
  } else if (r.type === "schema" && r.schema) {
    body = schemaRecordHtml(r.schema, { id: r.id, caption: r.caption ?? "", ...(r.extra.migration ? { migration: r.extra.migration } : {}), ...(ctx.doc.repoUrls ? { urls: ctx.doc.repoUrls } : {}) });
  } else if (r.type === "chart" && r.chart) {
    body = chartHtml(r, elAttr);
  } else if (r.type === "mock" && r.mock) {
    body = mockHtml(r, lens);
  } else if (r.type === "figure" && r.figure) {
    body = figureHtml(r, ctx.figures?.get(r.id), !!ctx.figureRefs, (key) => elAttrs(els.get(key), { tab: false }));
  } else if (r.type === "options" && r.options) {
    body = optionsHtml(r, (id) => {
      const t = ctx.decisions.items.find((x) => x.r.id === id);
      return t ? { state: t.state, shown: ctx.ids.has(id) } : undefined;
    }, elAttr);
  } else if (r.type === "impact" && r.impact) {
    body = impactHtml(r, elAttr);
  } else if (r.type === "problem" && r.problem) {
    body = problemHtml(r);
  } else if (r.type === "conflict" && r.between) {
    body = `${conflictHtml(r, ctx)}${conflictStateHtml(r)}<div class="body">${markdownToHtml(r.body)}</div>`;
  } else if (r.type === "note") {
    body = `<div class="body">${demoteHeadings(markdownToHtml(r.body))}</div>`;
  } else if (r.type === "decision") {
    body = `${decisionMetaHtml(ctx.decisions, r)}<div class="body">${markdownToHtml(r.body)}</div>`;
  } else if (r.type === "action" || r.type === "assumption" || r.type === "requirement") {
    body = `${kitMetaHtml(r)}<div class="body">${markdownToHtml(r.body)}</div>`;
  } else {
    body = teased ? `${teaserHtml(r)}<div class="body" id="${escapeHtml(teaserBodyId(r.id))}">${markdownToHtml(r.body)}</div>` : `<div class="body">${markdownToHtml(r.body)}</div>`;
    // Nested evidence: a tall card is capped at Summary and Detail, and this opens it.
    // The same button for a section's lead, which Summary cuts to a few lines. It shows only where text is cut.
    if (par || LEAD_TYPES.includes(r.type)) body += `<button type="button" class="ev-more" aria-expanded="false" hidden>Show all</button>`;
    // Where the evidence comes from: outside the capped text, so it is never cut off or folded away.
    if (r.type === "evidence") body += evidenceSourceLine(r, ctx.doc.repoUrls) + (ctx.excerpts?.has(r.id) ? excerptHtml(ctx.excerpts.get(r.id) as Excerpt) : "");
  }
  // The ring says something only when it is low (1 or 2 of 5) or the claim is disputed: a row of 4s and 5s is noise.
  const cc = r.type === "claim" && !ctx.simple ? claimConfidence(ctx.doc, r, lens, ctx.confidence) : undefined;
  const conf = cc && (cc.disputed > 0 || (cc.level >= 1 && cc.level <= 2)) ? confidenceHtml(cc) : "";
  // Author toolbar: the confidence the author wrote, if any.
  const cf = r.type === "claim" ? r.confidence : r.impact?.confidence;
  const dstate = r.type === "decision" ? ctx.decisions.items.find((t) => t.r === r)?.state : undefined;
  const kids = children.map((c) => renderRecord(c, byParent.get(c.id) ?? [], ctx, r, sec));
  // Evidence the reader can lean on is tucked behind one quiet chip. Evidence nobody approved, or that an open conflict names, is never tucked: it is its own group, in amber, always on the page.
  const inConflict = (id: string) => ctx.confidence.open.some((x) => x.between?.includes(id));
  const settled = (c: DocRecord) => c.status === "approved" && !inConflict(c.id);
  const okKids = kids.filter((_, i) => settled(children[i]!));
  const waitKids = kids.filter((_, i) => !settled(children[i]!));
  const nPend = children.filter((c) => c.status !== "approved").length;
  const nConf = children.filter((c) => c.status === "approved" && inConflict(c.id)).length;
  // A record's own links (ticket, GitHub, Slack) are sources too: they sit in the group, not in a rail beside the claim. Evidence nested under a claim keeps its links under its own text.
  const inline = !!par || r.type === "evidence";
  const nRefs = inline ? 0 : (r.refs?.length ?? 0);
  const nSrc = okKids.length + nRefs;
  const evId = `ev-${escapeHtml(r.id)}`;
  const nested = (pick: (d: Drawn) => string) =>
    (nSrc
      ? `<button type="button" class="ev-chip" aria-expanded="false" aria-controls="${evId}" hidden><span class="ev-lbl">${nSrc} ${nSrc === 1 ? "source" : "sources"}${children.some((c) => settled(c) && citeDrift(c)) ? ", code changed" : ""}</span></button>` +
        `<div class="evidence" id="${evId}" role="group" aria-label="Sources for this claim">${okKids.map(pick).join("")}${inline ? "" : refsHtml(r)}</div>`
      : "") +
    (waitKids.length
      ? `<div class="ev-pending" role="group" aria-label="Pending evidence"><p class="ev-pend-h">${[nPend ? `${nPend} pending` : "", nConf ? `${nConf} in conflict` : ""].filter(Boolean).join(", ")}</p>${waitKids.map(pick).join("")}</div>`
      : "");
  // Review state is information for every reader: a record nobody has approved says so, in every view and lens. Evidence under a claim says it once, in its group's heading ("1 pending", "1 in conflict"), not again on each item.
  // A pending record says so to a screen reader and to the eye through its dashed amber rule (see .rec[data-status="pending"]) and its section's "N pending"; the row of words is not drawn again on every record.
  // The lede sits under no section heading, so it has no "N pending" to lean on: it keeps its visible row.
  const isLede = ctx.lede.has(r.id);
  const pendMark = r.status === "pending" && !par && !isLede ? `<span class="status status-pending vh">${STATUS_LABELS.pending}</span>` : "";
  const status =
    (r.status === "approved" || par || (r.status === "pending" && !isLede) ? "" : `<span class="status status-${r.status}">${STATUS_LABELS[r.status]}</span>`) +
    // An approved claim whose only support is not approved yet is not settled: it keeps a mark of its own.
    (!par && r.status === "approved" && !okKids.length && waitKids.length && r.type === "claim" ? `<span class="status status-pending">Evidence pending</span>` : "");
  const hash = recordHash(r);
  // Who approved it and when, where the record says (written by set status=approved).
  const appr = approvalLine(r);
  const secTitle = ctx.doc.sections.find((x) => x.id === sec)?.title ?? sec;
  const label = typeLabel(r, dstate === "proposed", secTitle);
  // Written in every lens (so a record that reads the same is still stored once) and shown in the Engineer lens only, by CSS.
  const noSource = r.type === "claim" && children.length === 0 && !r.refs?.length;
  // A top-level record's code-changed note is a margin note (in the rail); a nested one keeps its place in its own row.
  const drift = driftChip(r);
  const marks0 = `${status}${par ? drift : ""}${changedChip(ctx.decisions, r.id)}${changeChip(ctx.changes, r.id)}`;
  const marks = `${marks0}${noSource ? `<span class="nosrc">No source</span>` : ""}`;
  const autoTitle = !(r.label || r.type === "diagram" || r.type === "chart" || r.type === "schema" || r.type === "mock" || ((r.type === "options" || r.type === "figure") && r.caption));
  // A record with nothing to say above its text: its summary row is there for the keyboard and nothing else (see .rec.q).
  const quiet = !label && !marks0 && !conf && autoTitle;
  const head =
    `<details class="rec record type-${r.type}${quiet ? " q" : ""}" id="rec-${escapeHtml(r.id)}" data-record-id="${escapeHtml(r.id)}" data-type="${r.type}"${r.tone ? ` data-tone="${r.tone}"` : ""} data-depth="${r.depth}" data-status="${r.status}" data-audience="${r.audience.join(",")}"${isTeaserVisual(r) ? ' data-vis="1"' : ""}${teased ? ' data-tz="1"' : ""}${par ? ` data-par="${escapeHtml(par.id)}"` : ""}${readAttrs(r, title(r), teased)}${cf !== undefined ? ` data-cf="${cf}"` : ""} data-mv="${MV}" data-hash="${hash}"${dstate ? ` data-dstate="${dstate}"` : ""}${r.type === "decision" && r.decision?.date ? ` data-ddate="${escapeHtml(r.decision.date)}"` : ""}${isOpen(r) ? " open" : ""}>` +
    `<summary${r.type === "impact" ? ' tabindex="-1"' : ""}>${label ? "" : `<span class="vh">${r.type === "note" && r.tone ? NOTE_TONE_WORDS[r.tone] : TYPE_LABELS[r.type]}: </span>`}${pendMark}${label || marks ? `<span class="slug">${label ? `<span class="chip chip-${r.type}${dstate === "proposed" ? " chip-proposed" : ""}">${label}</span>` : ""}${marks}</span>` : ""}` +
    `<span class="rid"${appr && !ctx.simple ? ` title="${escapeHtml(appr)}"` : ""}>${escapeHtml(r.id)}</span>${conf}` +
    `<span class="rtitle${autoTitle ? " auto" : ""}">${escapeHtml(title(r))}</span>${ctx.simple ? "" : pulls(r)}</summary>` +
    `<div class="rbody">${body}${inline ? refsHtml(r) : ""}`;
  // The footer: Ask (not in the calm view), and who approved it. The author page keeps the stamp's node, hidden: the author's menu reads it. A reader sees it in a closed disclosure, Engineer lens only (by CSS: the markup is the same in every lens).
  const foot =
    `<div class="rec-foot">${appr && ctx.author ? `<span class="appr">${escapeHtml(appr)}</span>` : ""}` +
    `${appr && !ctx.author && !par ? `<details class="appr-d"><summary>Approval</summary><p class="appr">${escapeHtml(appr)}</p></details>` : ""}` +
    `${ctx.simple ? "" : `<button class="ask-rec" type="button" aria-label="Ask about ${escapeHtml(`${r.type} ${r.id}`)}">Ask</button>`}</div>`;
  const mv = par ? 1 : (ctx.groups.get(r.id) ?? 1);
  const put = (h: string) => h.replace(MV, String(mv));
  // The footer stays before the sources, where it always was: scripts that look for a record's own footer or button find it first.
  // The margin notes of the record: connections, sources, pending evidence and (added by the page script) comments. One block, so the rail can stack them beside the record.
  const conns = ctx.simple ? "" : connectionsHtml(graph, r.id);
  const railNote = par || !drift ? "" : `<p class="rail-note">${drift}</p>`;
  const rail = (inner: string) => (railNote || conns || inner ? `<div class="rail">${railNote}${conns}${inner}</div>` : "");
  const key = `${head}${foot}${rail(nested((d) => d.key))}</div></details>`;
  const full = `${put(head)}${foot}${rail(nested((d) => d.full))}</div></details>`;
  // The same bytes as in a lens already written, listing group aside: one copy in the page is enough.
  const held = ctx.base?.find((b) => b.keys.get(r.id) === key);
  if (held) return { full, key, thin: sameRef(r.id, mv, held.lens) };
  ctx.drawn.set(r.id, key);
  return { full, key, thin: ctx.base ? `${put(head)}${foot}${rail(nested((d) => d.thin))}</div></details>` : full };
}

/** Stands for the listing group while a record is compared across lenses. Control characters never reach the page from a doc (escapeHtml output and attribute values hold none), so it cannot collide. */
const MV = "\u0000mv\u0000";

function levelButtons(): string {
  return (["summary", "detail", "all"] as const)
    .map((l) => `<button type="button" data-level="${l}" aria-pressed="${l === DEFAULT_LEVEL}">${l === "all" ? "All" : l[0]!.toUpperCase() + l.slice(1)}</button>`)
    .join("");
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

/** HTML for one lens. Excluded and hidden records are absent from the output. */
export function renderLens(doc: Doc, lens: Audience, assets?: RenderAssets): string {
  return drawLens(doc, lens, assets).html;
}

/** One section of one lens, as the page draws it: what the guided preview shows. Empty when the lens has nothing there. */
export function renderSection(doc: Doc, lens: Audience, section: string, assets?: RenderAssets): string {
  return drawLens(doc, lens, assets, undefined, section).html;
}

/**
 * One lens, drawn. With `base` (the lenses already written, each with the records it holds in full: an earlier call's
 * `drawn`) every record that comes out byte for byte as one of them has it is written as a reference (sameRef)
 * instead of again: `html` is then the lens's own markup around those references, and the page script rebuilds the
 * lens from both. `drawn` is what this lens itself writes in full.
 */
export function drawLens(doc: Doc, lens: Audience, assets?: RenderAssets, base?: LensBase[], /** Draw this one section and nothing around it (the guided preview). */ only?: string): { html: string; drawn: Map<string, string> } {
  const { visible, ids, byParent, top, lede, rest } = lensTop(doc, lens);
  const shown = new Set(visible);
  const graph = filterGraph(buildGraph(doc), { lens });
  const visSecs = new Set(top.filter(isTeaserVisual).map((r) => r.section));
  // Where the page pins a record or groups it, for the author's Move buttons (order.ts).
  const groups = new Map<string, number>();
  for (const id of lede) groups.set(id, 0);
  const ctx: LensCtx = { doc, lens, graph, confidence: confidenceIndex(doc), byParent, ids, decisions: decisionModel(doc), visSecs, lede, groups, figures: assets?.figures, excerpts: assets?.excerpts, changes: assets?.changes, figureRefs: assets?.figureRefs, base, drawn: new Map(), simple: assets?.simple, author: assets?.author };
  const render = (r: DocRecord) => renderRecord(r, byParent.get(r.id) ?? [], ctx).thin;

  const summaries = top.filter((r) => lede.has(r.id));

  const parts: string[] = [];
  const ledes = only === undefined ? summaries : summaries.filter((r) => r.section === only);
  if (ledes.length) parts.push(`<section class="lens-summary" aria-label="Summary">${ledes.map(render).join("")}</section>`);

  const panel = only === undefined && !assets?.simple ? graphPanelHtml(graph, lens) : "";
  if (panel) parts.push(panel);

  const known = new Set(doc.sections.map((s) => s.id));
  const sections = [...doc.sections];
  for (const r of rest) if (!known.has(r.section)) { known.add(r.section); sections.push({ id: r.section, title: r.section }); }
  let anySwitch = false;
  for (const s of sections) {
    const inSec = rest.filter((r) => r.section === s.id);
    if (!inSec.length || (only !== undefined && s.id !== only)) continue;
    // The lead first, a section's own summary under its heading, drawings first in the Visual lens: see order.ts.
    const listed = sectionOrder(inSec, lens);
    for (const x of listed) groups.set(x.r.id, x.group);
    const ordered = listed.map((x) => x.r);
    const depths = new Set(doc.records.filter((r) => r.section === s.id && shown.has(r)).map((r) => r.depth));
    if (depths.size > 1) anySwitch = true;
    const sw = depths.size > 1 ? `<div class="depth" role="group" aria-label="Detail level for ${escapeHtml(s.title)}">${levelButtons()}<span class="depth-note" aria-live="polite"></span></div>` : "";
    // Says what it means and goes to the (first) conflict record, which says how far the disagreement is settled.
    const confs = inSec.filter((r) => r.type === "conflict"), nConf = confs.length, cid = escapeHtml(confs[0]?.id ?? "");
    const conf = nConf ? `<a class="sec-conf" href="#rec-${cid}" data-jump="${cid}" title="Two records here say different things. Go to the conflict record: it says how far that is settled.">${nConf} conflict${nConf === 1 ? "" : "s"}</a>` : "";
    // One count of what is waiting for approval in this section, in place of a row on every record (each pending record keeps its dashed amber rule).
    const nLede = summaries.filter((r) => r.section === s.id && r.status === "pending").length;
    const nPendSec = inSec.filter((r) => r.status === "pending").length + nLede;
    const pendSec = nPendSec ? `<span class="sec-pend"${nLede ? ` data-lede="${nLede}"` : ""}>${nPendSec} pending</span>` : "";
    parts.push(
      `<section class="doc-section" data-section="${escapeHtml(s.id)}"><div class="sec-head"><h2>${escapeHtml(s.title)}</h2>${pendSec}${conf}${sw}</div><p class="sec-empty" hidden></p>${tileRows(ordered, render)}${inSec.some((r) => r.type === "decision") ? `<button type="button" class="dec-stub" aria-expanded="false" hidden>Decisions</button>` : ""}<button type="button" class="sec-more" aria-expanded="false" hidden>More in this section</button></section>`,
    );
  }
  if (only !== undefined) return { html: parts.join("\n"), drawn: ctx.drawn };
  if (anySwitch && !assets?.simple && !assets?.headerDepth) parts.unshift(`<div class="doc-depth" role="group" aria-label="Detail level for the whole document"><span class="dd-l">Show</span><span class="dd-b">${levelButtons()}</span></div>`);
  if (!parts.length) parts.push(`<p class="empty">Nothing in this lens.</p>`);
  return { html: parts.join("\n"), drawn: ctx.drawn };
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

/** Direction D6 marks, last of the page's own rules. Pink rule: decided or proposed (a thin rule beside the decision text; its "Made" or "Proposed" dot is the key). Amber underline: a draft claim or a pending comment mark. Rules, not boxes: no rule over a section (one short brand-pink tick over its heading), hairline over evidence, sources in the margin on a wide screen. */
export const D6_CSS = `
a:not(.btn){text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)}
.ref{text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)}
.rec[data-type="decision"]:not([data-dstate="rejected"]):not([data-dstate="superseded"])>.rbody>.body>p:first-child{padding-left:12px;box-shadow:inset 3px 0 0 var(--accent)}
.rec[data-status="pending"][data-type="claim"]>.rbody>.body>p:first-child{text-decoration:underline;text-decoration-color:var(--w-amber);text-decoration-thickness:.3em;text-underline-offset:-.08em;text-decoration-skip-ink:none}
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
--gap:40px;--rail:clamp(220px,22vw,280px);--wide:calc(var(--measure) + var(--gap) + var(--rail));--comp:var(--measure);--edge:max(var(--pad),calc((100% - var(--comp))/2))}
@media (min-width:1100px){:root{--comp:var(--wide)}}
:root,[data-theme="light"]{${LIGHT_PALETTE}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${DARK_PALETTE}}}
[data-theme="dark"]{${DARK_PALETTE}}
*,*::before,*::after{box-sizing:border-box}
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
.brand{display:flex;align-items:center;gap:var(--s2);flex:none;margin-right:auto}
/* The crumb: the title and the section being read, in the bar once the h1 has left the screen. A duplicate for the eye, so a screen reader does not hear it. */
.crumb{display:none;flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite);font:500 var(--t2)/1.2 var(--serif);opacity:0;visibility:hidden;transition:opacity 120ms var(--ease),visibility 0s linear 120ms}
.crumb[data-on]{opacity:1;visibility:visible;transition:opacity 120ms var(--ease)}
.crumb b{color:var(--ink);font-weight:600}
@media (min-width:700px){.crumb{display:block}}
.mark{display:block;width:24px;height:24px;flex:none}.mark svg{display:block;width:100%;height:100%}
.wm{font:600 var(--t3)/1 var(--serif);letter-spacing:-.01em;color:var(--brand)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 16px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer;text-decoration:none;transition:background-color .15s,color .15s}
.btn:hover{background:var(--brand);color:var(--paper)}
/* The lens: a segmented control. A quiet tint track, the selected segment is the page colour with a hairline ring and heavier type (not colour alone). 32px to look at, 44px to hit. */
.lens{display:flex;align-items:center;flex:none}
.lens legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;float:none}
.lens .opts{display:flex;padding:2px;border:0;border-radius:var(--r);background:var(--brand-tint)}
.lens label{position:relative;display:flex;align-items:center;justify-content:center;min-width:72px;height:32px;padding:0 var(--s3);border-radius:2px;color:var(--graphite);font:500 var(--t2)/1 var(--serif);letter-spacing:0;cursor:pointer;white-space:nowrap}
.lens label::before{content:"";position:absolute;inset:-6px -1px}
.lens label:hover{color:var(--ink)}
.lens input{position:absolute;opacity:0;pointer-events:none}
.lens input:checked+label{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 0 0 1px var(--ink)}
.lens input:focus-visible+label{outline:2px solid var(--brand-pink);outline-offset:2px}
.l-s{display:none}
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
/* The smallest phones: the lens says PO, Eng, Vis (the full name is still read), the page gets 16px of margin. */
@media (max-width:359px){
:root{--pad:16px}
.l-f{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.l-s{display:inline}
.lens label{min-width:56px;padding:0 var(--s2)}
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
@media (min-width:1440px){.sec-head>h2::before{content:counter(sec);position:absolute;right:calc(100% + var(--s4));top:calc(.5em + 8px);font:500 var(--t2)/1 var(--serif);font-variant-numeric:lining-nums tabular-nums;letter-spacing:0;color:var(--graphite)}
.why-sec>.sec-head>h2::before{content:none}}
@media print{.sec-head>h2::before{content:none!important}}
/* The detail level, in the lens control's look: a quiet tint track, the selected segment is the page colour with a hairline ring and heavier type (not colour alone). 32px to look at, 44px to hit. */
.depth,.doc-depth .dd-b{display:inline-flex;align-items:center;gap:0;padding:2px;border-radius:var(--r);background:var(--brand-tint)}
.depth button,.doc-depth button{position:relative;min-height:32px;min-width:56px;padding:0 var(--s3);border:0;border-radius:2px;background:transparent;color:var(--graphite);font:500 var(--t2)/1 var(--serif);letter-spacing:0;cursor:pointer;white-space:nowrap}
.depth button::before,.doc-depth button::before{content:"";position:absolute;inset:-6px -1px}
.depth button:hover,.doc-depth button:hover{color:var(--ink)}
.depth button[aria-pressed="true"],.doc-depth button[aria-pressed="true"]{background:var(--surface);color:var(--ink);font-weight:600;box-shadow:0 0 0 1px var(--ink)}
.doc-depth{display:flex;align-items:center;flex-wrap:wrap;gap:0 var(--s3);padding:var(--s1) 0 0}
.doc-depth .dd-l{color:var(--graphite);font:500 var(--t2)/32px var(--serif)}
.sec-empty{margin:8px 0 0;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.depth-note{margin-left:12px;color:var(--graphite);font:500 var(--t2)/1 var(--sans)}
.rec[hidden]{display:none}
.lens-summary{padding-bottom:0;margin-top:var(--s6)}

/* Record: slug row (tab, id), title, pull register; body beneath */
.rec{position:relative;padding:0}
/* A record that scrolls to the top (a jump, a link, a pending count) clears the sticky bar and its hung pending rule: the bar height as margin, on top of the page's scroll-padding. */
.rec{scroll-margin-top:var(--bar-h,56px)}
.doc-section>.rec,.doc-section>.tiles,.lens-summary>.rec{margin-bottom:var(--s5)}
.rec>summary{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);padding:0 36px 0 0;cursor:pointer;list-style:none}
.rec:not([open])>summary{min-height:44px}
.rec[open]>summary{margin-bottom:var(--s1)}
/* A quiet record has no label, no status and no ring: its summary row is kept for the keyboard (Tab, Enter, a jump) and takes no room until it has focus. */
.rec.q[open]>summary{position:static;height:0;min-height:0;margin:0;padding:0;overflow:visible}
.rec.q[open]>summary>:where(:not(.rid):not(.pulls):not(.au-handle):not(.vh)){display:none}
.rec.q[open]>summary::after{display:none}
.rec.q[open]>summary:focus-visible::after{display:block}
.rec.q[open]>summary:focus-visible{height:auto;min-height:32px;margin-bottom:var(--s1);padding:0 36px 0 0;display:flex;align-items:center}
.rec.q[open]>summary:focus-visible>.rtitle{display:block}
.rec>summary::-webkit-details-marker{display:none}
.rec>summary::after{content:"+";position:absolute;right:0;top:50%;transform:translateY(-50%);width:44px;text-align:center;color:var(--graphite);font:700 var(--t3)/1 var(--sans)}
.rec[open]>summary::after{content:"\\2212"}
.slug{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);font:600 var(--t2)/1.4 var(--sans);letter-spacing:0;color:var(--graphite);min-width:0}
.chip{display:inline-flex;align-items:center;gap:6px;min-width:0;padding:0;background:none;color:var(--brand);font:600 var(--t2)/1.4 var(--sans);letter-spacing:0;text-transform:none;white-space:nowrap}
.chip::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:var(--k)}
[data-type="summary"]{--k:var(--k-summary)}[data-type="claim"]{--k:var(--k-claim)}[data-type="evidence"]{--k:var(--k-evidence)}
[data-type="goal"]{--k:var(--k-goal)}[data-type="action"]{--k:var(--k-action)}[data-type="assumption"]{--k:var(--k-assumption)}[data-type="requirement"]{--k:var(--k-requirement)}[data-type="decision"]{--k:var(--k-decision)}[data-type="risk"]{--k:var(--k-risk)}
[data-type="term"]{--k:var(--k-term)}[data-type="diagram"]{--k:var(--k-diagram)}[data-type="chart"]{--k:var(--k-diagram)}[data-type="flow"]{--k:var(--k-diagram)}[data-type="sequence"]{--k:var(--k-diagram)}[data-type="timeline"]{--k:var(--k-diagram)}[data-type="mock"]{--k:var(--k-diagram)}[data-type="schema"]{--k:var(--k-diagram)}[data-type="answer"]{--k:var(--k-answer)}[data-type="conflict"]{--k:var(--k-conflict)}[data-type="problem"]{--k:var(--ink)}[data-type="impact"]{--k:var(--k-claim)}[data-type="options"]{--k:var(--k-decision)}[data-type="figure"]{--k:var(--k-evidence)}
.rid{position:absolute;right:0;top:0;display:none;font:500 var(--t1)/1.4 var(--sans);color:var(--graphite);overflow-wrap:anywhere}
@media (hover:hover){.rec:hover>summary .rid,.rec:focus-within>summary .rid{display:block}}
.appr{align-self:center;margin-right:auto;padding-right:12px;font:500 var(--t2)/1.55 var(--sans);color:var(--graphite);overflow-wrap:anywhere;min-width:0}
.appr-d{margin:0}.appr-d>summary{display:flex;align-items:center;min-height:44px;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans);cursor:pointer;list-style:none;text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:.25em}
.appr-d>summary::-webkit-details-marker{display:none}
.appr-d>.appr{margin:0 0 var(--s2);padding:0}
.nosrc,.appr-d{display:none}
main[data-lens="eng"] .nosrc{display:inline}main[data-lens="eng"] .appr-d{display:block}
.nosrc{font:500 var(--t1)/1.4 var(--sans);color:var(--graphite)}
/* A quiet claim that has no source says so in the Engineer lens: its row is then drawn. */
main[data-lens="eng"] .rec.q[open]>summary:has(.nosrc){position:relative;height:auto;min-height:0;margin:0 0 var(--s1);overflow:visible}
main[data-lens="eng"] .rec.q[open]>summary:has(.nosrc)>.slug{display:flex}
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
.pulls{order:2;margin-left:auto;display:flex;opacity:0;transition:opacity 120ms var(--ease);gap:12px;font:500 var(--t1)/1.2 var(--sans);letter-spacing:.02em;color:var(--graphite)}
@media (hover:none){.pulls{display:none}}
.pulls span{display:inline-flex;align-items:center;gap:4px}
.pulls span::before{content:"";width:7px;height:7px;border:1px solid var(--graphite)}
.pulls .in{color:var(--ink)}
.pulls .in::before{background:var(--ink);border-color:var(--ink)}
.rec:hover>summary .pulls,.rec:focus-within>summary .pulls{opacity:1}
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
.rec[data-type="note"][data-tone="warn"]>.rbody>.body::before{content:"Caution" / "";display:block;font:700 var(--t1)/1.4 var(--sans);letter-spacing:.06em;text-transform:uppercase}
.rec[data-type="note"][data-tone]>.rbody>.body>:last-child{margin-bottom:0}
.rec[open]>summary .rtitle.auto{display:none}
.rbody>.rec-foot{margin-top:0}
.refs{display:flex;flex-wrap:wrap;gap:var(--s1) var(--s3);margin-top:var(--s2)}
.ref{font:500 var(--t2)/1.55 var(--sans);color:var(--blue);text-decoration:underline;text-underline-offset:.2em}
.ref-k{color:var(--graphite);text-transform:uppercase;letter-spacing:.06em;font-size:.85em}
.refs{align-items:center}
.ref-ticket{display:inline-flex;align-items:center;flex-wrap:wrap;gap:2px 8px;min-height:28px;padding:3px 11px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--ink);text-decoration:none;max-width:100%}
.ref-ticket:hover{border-color:var(--ink)}
.ref-ticket .ref-k{font-weight:700}
.tk-id{font-weight:700;font-variant-numeric:lining-nums;overflow-wrap:anywhere}
.tk-st{padding-left:8px;border-left:1px solid var(--graphite);color:var(--graphite);overflow-wrap:anywhere}
.sec-conf{display:inline-flex;align-items:center;min-height:24px;padding:2px 10px;border:1px solid var(--k-conflict);border-radius:var(--round);color:var(--k-conflict);font:600 var(--t2)/1.2 var(--sans);letter-spacing:0;text-transform:none;white-space:nowrap;margin-right:auto;text-decoration:none}.sec-conf:hover{text-decoration:underline}
/* Every drop-down draws its own arrow, inset from the edge (the browser's sat against the border). */
:root select:not([multiple]){appearance:none;padding-right:34px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 19px) 50%,calc(100% - 14px) 50%;background-size:5px 5px;background-repeat:no-repeat}
.lens-help{margin:calc(-1*var(--s4)) 0 0;padding:0 calc(var(--edge) + var(--comp) - var(--measure)) var(--s4) var(--edge);max-width:none}.lens-help>span{display:block;color:var(--graphite);font:500 var(--t1)/1.45 var(--serif)}
.conflict{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:stretch;gap:0;margin:0 0 10px;border:1px solid var(--hair);border-radius:var(--r)}
.cf-side{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border-top:3px solid var(--k);min-width:0}
.cf-k{font:600 var(--t2)/1.2 var(--sans);letter-spacing:0;text-transform:none;color:var(--graphite)}
.cf-id{font-weight:500;text-transform:none;letter-spacing:0}
.cf-t{font-weight:600;line-height:1.35;color:var(--ink);text-decoration-color:var(--hair)}
a.cf-t:hover{text-decoration-color:var(--ink)}
.cf-note{font:500 var(--t1)/1.3 var(--sans);color:var(--graphite)}
.cf-vs{display:flex;align-items:center;padding:0 10px;border-left:1px solid var(--hair);border-right:1px solid var(--hair);color:var(--k-conflict);font:700 var(--t1)/1 var(--sans);letter-spacing:.08em;text-transform:uppercase}
@media (max-width:699px){.conflict{grid-template-columns:minmax(0,1fr)}.cf-vs{justify-content:center;padding:4px 0;border:0;border-top:1px solid var(--hair);border-bottom:1px solid var(--hair)}}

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
.ch-src{display:block}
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
.rec>summary::after{display:none}
}
/* The register and the id are a hover hint in the corner of the record, never a column that moves the text. */
.rec>summary>.pulls{position:absolute;right:0;top:var(--s5);margin:0;padding:0;background:var(--paper)}
.rec>summary>.rid{background:var(--paper)}
/* The author handle (44px, in the same corner) never sits on the id or the pulls: they step in by its width. */
html[data-author] .rec>summary>.rid,html[data-author] .rec>summary>.pulls{right:44px}
/* The rail: from 1100px a record is text on the measure and, beside it, its margin notes (sources, pending evidence, comments, connections, a code-changed note): one .rail block, top aligned to the record. Drawn records (a chart, a flow, a table of options, a stat row) are WIDE: text, gap and rail across, one left edge, and their notes sit under them. Under 1100px the notes follow their record at 14px. */
.rail{margin:var(--s2) 0 0;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.rail>.evidence,.rail>.ev-pending{margin:0 0 var(--s3);max-width:none}
.rail>.ev-chip{margin:0 0 var(--s2)}
.rail>.query{margin:0 0 var(--s3);max-width:none}
.tiles[hidden]+.tiles-rail{display:none}
.rail-note{margin:0 0 var(--s2)}
.rail .conns{margin-top:0}
@media (min-width:1100px){
main .doc-section>.rec:not([data-type="flow"]):not([data-type="sequence"]):not([data-type="timeline"]):not([data-type="mock"]):not([data-type="schema"]):not([data-type="chart"]):not([data-type="diagram"]):not([data-type="problem"]):not([data-type="options"]):not([data-type="figure"])>.rbody,main .lens-summary>.rec>.rbody{display:grid;grid-template-columns:minmax(0,var(--measure)) var(--gap) minmax(0,1fr);column-gap:0;row-gap:0;max-width:none;align-content:start}
.rec>.rbody>*{grid-column:1}
.rec>.rbody>.rail{grid-column:3;grid-row:1/span 30;align-self:start;margin:0}
/* Every comment sits in the margin column: under a wide record (and under a row of stat tiles) it keeps to the right, as beside text. */
.rail>.query,.tiles-rail{width:min(100%,var(--rail));margin-left:auto}
.rec>.rbody>.rail>.conns>summary{min-height:28px;font-size:var(--t1)}
.rec>.rbody>.rail>.conns li{font-size:var(--t1);line-height:1.35;padding:2px 0}
}
/* The approval wall: every pending record carries a dashed amber rule hanging in the gutter, in every lens, depth, the calm view, print and with script off. The section counts them once ("N pending"); the record says it to a screen reader. */
.doc-section>.rec[data-status="pending"],.lens-summary>.rec[data-status="pending"],.tiles>.rec[data-status="pending"]{margin-left:-14px;padding-left:12px;border-left:2px dashed var(--warn)}
.sec-pend{margin-right:auto;color:var(--warn);font:600 var(--t2)/1.4 var(--serif);font-variant-numeric:lining-nums;white-space:nowrap}
.sec-pend::before{content:"";display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:50%;background:currentColor;vertical-align:.12em}
/* The section's own Summary, Detail, All: quiet until the heading is hovered or has focus, or this section's level is not the document's. Still in the tab order. A tap on the heading shows it (no hover on touch). */
.sec-head>.depth{opacity:0;transition:opacity 120ms var(--ease)}
.sec-head:focus-within>.depth,.sec-head[data-reveal]>.depth,.doc-section[data-diff]>.sec-head>.depth{opacity:1}
@media (hover:hover){.sec-head:hover>.depth{opacity:1}}
.sec-head>.depth-note{margin-left:0}
/* The outline: the sections, in the left margin from 1440px, the current one in ink with a rule. Under 1440px the crumb in the bar and the Menu's Jump to do the same job. */
.outline{display:none}
@media (min-width:1440px){
.outline:not([hidden]){display:block;position:sticky;top:calc(var(--bar-h,56px) + var(--s6));height:0;z-index:1;padding:0 0 0 var(--edge)}
.outline ol{position:relative;left:-232px;width:192px;max-height:calc(100dvh - var(--bar-h,56px) - var(--s7) - var(--s6));overflow-y:auto;overscroll-behavior:contain;counter-reset:ol;font:500 var(--t2)/1.35 var(--serif)}
.outline a{display:grid;grid-template-columns:1.6em minmax(0,1fr);align-items:baseline;padding:var(--s2) 0 var(--s2) var(--s3);margin-left:-2px;border-left:2px solid transparent;color:var(--graphite);text-decoration:none}
.outline a::before{counter-increment:ol;content:counter(ol);font-variant-numeric:lining-nums tabular-nums}
.outline a:hover{color:var(--ink)}
.outline a[aria-current]{border-left-color:var(--ink);color:var(--ink);font-weight:600}
.doc-section[data-cur]>.sec-head>h2::before,.trail-sec[data-cur]>.sec-head>h2::before{color:var(--ink)}
}
@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation:none!important;transition:none!important}
html{scroll-behavior:auto}
}
`;

/** The calm view: the detail level (in the Menu) and what only an author needs is not drawn. */
export const SIMPLE_CSS = `
body[data-simple] main .depth,body[data-simple] main .doc-depth,body[data-simple] .depth-note{display:none}
body[data-simple] .rid,body[data-simple] .pulls{display:none!important}
body[data-simple] #ask-pop .more-btn,body[data-simple] [data-slot="more"]{display:none}
`;

/** The level a doc opens at when the reader has chosen none: everything but the appendix, long text folded behind its drawing. Summary and All are one click away. */
export const DEFAULT_LEVEL = "detail";

/** Depth switch logic, shared by the page script and the tests. Plain JS, no DOM. */
export const DEPTH_JS = `
const DEFAULT_LEVEL="${DEFAULT_LEVEL}";
const RANK={summary:0,detail:1,appendix:2},MAXR={summary:0,detail:1,all:2};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const validLevel=(v)=>typeof v==="string"&&own(MAXR,v);
function parseLevels(raw){
  let o;try{o=JSON.parse(raw||"{}");}catch(e){return {};}
  return o&&typeof o==="object"&&!Array.isArray(o)?o:{};
}
function depthDefault(levels,stored,ids){
  if(validLevel(stored))return stored;
  if(own(levels,"*")&&validLevel(levels["*"])&&ids.indexOf("*")<0)return levels["*"];
  return null;
}
function depthLevel(levels,dflt,id){
  if(own(levels,id)&&validLevel(levels[id]))return levels[id];
  return validLevel(dflt)?dflt:DEFAULT_LEVEL;
}
function recHidden(hasSwitch,depth,level){return hasSwitch&&own(RANK,depth)&&RANK[depth]>MAXR[level];}
// Writes that are skipped when nothing changes: a depth or filter click then touches only what it moves, however long the doc is.
function setHid(el,v){if(el.hidden!==v)el.hidden=v;}
function setAttr(el,k,v){if(v===null){if(el.hasAttribute(k))el.removeAttribute(k);}else if(el.getAttribute(k)!==v)el.setAttribute(k,v);}
function setText(el,t){if(el.textContent!==t)el.textContent=t;}
`;

/**
 * The reader's depth choices in the page: what is stored, what a jump raised for this visit, the depth clicks and the lens swap.
 * Needs STORE_JS and DEPTH_JS before it, and main, applyDepth, syncDoc, buildJump, graphDepth and readSync in scope.
 */
export const DEPTH_STATE_JS = `
// Kept under the doc's own key, the one its comments are filed under (the page's meta): two docs with one title do
// not share a level. A page with no key (the renderer used alone) keeps it under the title, as every page once did.
const DKEY_TITLE="${STORAGE_PREFIX}-depth:"+document.title.replace(/${TITLE_SUFFIX}$/,"");
const DKEY_META=document.querySelector('meta[name="${META_DOC_KEY}"]');
const DKEY=DKEY_META&&DKEY_META.getAttribute("content")?"${STORAGE_PREFIX}-depth:"+DKEY_META.getAttribute("content"):DKEY_TITLE,DKEY_ALL=DKEY+"|all";
// Once: a level an earlier build kept under the title moves to the doc's key, and the title's key is removed.
if(DKEY!==DKEY_TITLE){try{for(const s of ["","|all"]){const v=localStorage.getItem(DKEY_TITLE+s);if(v===null)continue;if(localStorage.getItem(DKEY+s)===null)localStorage.setItem(DKEY+s,v);localStorage.removeItem(DKEY_TITLE+s);}}catch(e){}}
const levels=parseLevels(lsGet(DKEY));
let docLevel=null;
docLevel=lsGet(DKEY_ALL);
docLevel=depthDefault(levels,docLevel,[...document.querySelectorAll("template")].flatMap(t=>[...t.content.querySelectorAll(".doc-section")].map(s=>s.dataset.section)));
// A jump to a record the depth hides raises its section for this visit. That lives here, apart from levels:
// saveLevels never writes it, and any depth click or lens change drops it.
const raised={};
function dropRaised(){const n=Object.keys(raised).length;for(const k of Object.keys(raised))delete raised[k];return n>0;}
function levelOf(sec){const id=sec.dataset.section;return own(raised,id)&&validLevel(raised[id])?raised[id]:depthLevel(levels,docLevel,id);}
function saveLevels(){try{localStorage.setItem(DKEY,JSON.stringify(levels));if(docLevel)localStorage.setItem(DKEY_ALL,docLevel);else localStorage.removeItem(DKEY_ALL);}catch(e){}}
// The one level the whole doc is at, for the address: null when sections differ (an address carries one level).
// A section a jump raised for this visit counts. When every section is then at one level, that is the level (the
// switch shows it pressed, and the address says the same). When they differ, the address keeps the reader's own level:
// with the record it names, opening it again raises the same section and gives the same page.
function navDepth(){
  if(Object.keys(levels).some(k=>validLevel(levels[k])))return null;
  const base=validLevel(docLevel)?docLevel:DEFAULT_LEVEL;
  if(!Object.keys(raised).length)return base;
  const set=new Set();
  main.querySelectorAll(".doc-section").forEach(s=>{if(s.querySelector(".depth"))set.add(levelOf(s));});
  return set.size===1?[...set][0]:base;
}
// A level that came with the address: used for this visit, stored only once the reader picks one.
function depthFromLink(lv){if(!validLevel(lv))return;dropRaised();for(const k of Object.keys(levels))delete levels[k];docLevel=lv;}
function depthRefresh(){main.querySelectorAll(".doc-section").forEach(applyDepth);syncDoc();buildJump();graphDepth();readSync();}
function navSync(){if(typeof navWrite==="function"){if(typeof navTrim==="function")navTrim();navWrite(false);}}
// The first lens is written once, in main. Its template arrives empty and is filled here, from main as it was written,
// before anything on the page changes: that copy is what the first lens is redrawn from, and what the other lenses
// take the records they share with it from (a template names such a record instead of repeating it).
const LENS0=main.getAttribute("data-lens")||LENSES[0];
const lensBase=document.getElementById("lens-"+LENS0);
let lensFresh=false;const heldIx={};
if(lensBase&&lensBase.content&&!lensBase.content.firstChild){
  for(const n of [...main.childNodes]){if(n.nodeType===1&&n.id==="${FIGS_ID}")continue;lensBase.content.appendChild(n.cloneNode(true));}
  lensFresh=true;
}
// The copy of a record that lens "from" holds in full.
function heldRec(from,id){
  if(!LENSES.includes(from))return null;
  if(!own(heldIx,from)){
    const ix=new Map(),t=document.getElementById("lens-"+from);
    if(t&&t.content)t.content.querySelectorAll("[data-record-id]").forEach(r=>{ix.set(r.getAttribute("data-record-id"),r);});
    heldIx[from]=ix;
  }
  return heldIx[from].get(id)||null;
}
// A lens as its template draws it, with the records it shares named by reference put back: what showLens puts in main.
function lensFragment(lens){
  const t=document.getElementById("lens-"+lens);
  const f=t.content.cloneNode(true);
  // A copy taken from a later lens may itself name records an earlier one holds: go round until none is left
  // (a record nests two deep at most; the count is a stop, not a limit anyone meets).
  for(let round=0;round<6;round++){
    const refs=[...f.querySelectorAll("[data-same]")];
    if(!refs.length)break;
    refs.forEach(p=>{
      const r=heldRec(p.getAttribute("data-from"),p.getAttribute("data-same"));
      if(!r){p.remove();return;}
      const c=r.cloneNode(true);
      c.setAttribute("data-mv",p.getAttribute("data-mv")||"1");
      p.replaceWith(c);
    });
  }
  return f;
}
function showLens(lens){
  dropRaised();
  // At load main already holds the first lens, untouched: nothing to redraw.
  if(lensFresh&&lens===LENS0){lensFresh=false;return;}
  lensFresh=false;
  main.replaceChildren(lensFragment(lens));
}
document.addEventListener("click",(e)=>{
  const hh=e.target.closest(".sec-head > h2");
  if(hh){const sh=hh.parentElement;if(sh.hasAttribute("data-reveal"))sh.removeAttribute("data-reveal");else sh.setAttribute("data-reveal","");}
  const d=e.target.closest(".doc-depth button");
  if(d){
    dropRaised();for(const k of Object.keys(levels))delete levels[k];docLevel=d.dataset.level;saveLevels();
    main.querySelectorAll(".doc-section").forEach(applyDepth);syncDoc();buildJump();graphDepth();readSync();navSync();return;
  }
  const b=e.target.closest(".depth button");if(!b||!main.contains(b))return;
  const sec=b.closest(".doc-section");
  const had=dropRaised();
  levels[sec.dataset.section]=b.dataset.level;saveLevels();
  if(had)main.querySelectorAll(".doc-section").forEach(applyDepth);else applyDepth(sec);
  syncDoc();buildJump();graphDepth();readSync();navSync();
});
`;

/** What a depth level does to one section, and the whole-doc switch's pressed state. Needs DEPTH_STATE_JS and the reader script's readerDepth; shared by the page and the tests. */
export const APPLY_DEPTH_JS = `
function syncDoc(){
  const set=new Set();
  main.querySelectorAll(".doc-section").forEach(s=>{if(s.querySelector(".depth"))set.add(levelOf(s));});
  const one=set.size===1?[...set][0]:null;
  document.querySelectorAll(".doc-depth button").forEach(b=>{setAttr(b,"aria-pressed",String(b.dataset.level===one));});
}
function applyDepth(sec){
  const lv=levelOf(sec);
  const sw=!!sec.querySelector(".depth");
  // readerDepth works out what the level hides (secPlan) and writes only the records whose state changes.
  readerDepth(sec,lv,sw);
  // Evidence folded behind its "N evidence" chip is one click away, so it is not counted as hidden.
  // Nor is a record the reader's own "Show only approved" took out: the note is about the detail level.
  const only=main.getAttribute("data-approved-only")==="1";
  const hid=[...sec.querySelectorAll(".rec")].filter(r=>r.hidden&&!r.hasAttribute("data-evh")&&!(only&&r.dataset.status!=="approved")).length;
  sec.querySelectorAll(".depth button").forEach(b=>{setAttr(b,"aria-pressed",String(b.dataset.level===lv));});
  // The section's own switch is quiet until its level is not the document's (or the heading is hovered, focused or tapped).
  if(sw){const dl=validLevel(docLevel)?docLevel:DEFAULT_LEVEL;setAttr(sec,"data-diff",lv!==dl?"":null);}
  const n=sec.querySelector(".depth-note");if(n)setText(n,hid?hid+" hidden":"");
  sec.querySelectorAll(".tiles").forEach(t=>{setHid(t,[...t.children].every(r=>r.hidden));});
  // A section whose decisions are all folded behind the "N decisions" line still shows that line: decisions never vanish with the depth.
  const stub=[...sec.children].find(c=>c.classList.contains("dec-stub"));
  // With the filter on, a section that holds nothing approved says so instead of going blank or missing.
  const tops=[...sec.querySelectorAll(":scope > .rec, :scope > .tiles > .rec")];
  const pend=tops.filter(r=>r.dataset.status!=="approved").length;
  // The section's one count of what is waiting for approval follows what is drawn at this level.
  const pc=sec.querySelector(".sec-pend");
  if(pc){const np=tops.filter(r=>r.dataset.status==="pending"&&!r.hidden).length;const nl=+pc.getAttribute("data-lede")||0;setText(pc,(np+nl)+" pending");setHid(pc,!(np+nl));}
  const none=only&&tops.length>0&&pend===tops.length;
  const empty=[...sec.children].find(c=>c.classList.contains("sec-empty"));
  if(empty){setHid(empty,!none);setText(empty,none?"Nothing approved in this section yet ("+pend+" pending review).":"");}
  setHid(sec,!none&&sw&&tops.every(r=>r.hidden)&&!(stub&&!stub.hidden));
}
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
/** The page's lens switch: everything that must be redone when the lens changes. Exported so tests run this exact text. */
export const APPLY_LENS_JS = `let announced=null;
function applyLens(to){
  // The lens asked for (a jump, the lens control, Back) or, with none, the one in the address.
  const lens=typeof to==="string"&&LENSES.includes(to)?to:lensFromHash();
  // The lens swap replaces every drawing: end the walks playing on the old ones, and let go of the part the comment dot was on.
  if(typeof playbackReset==="function")playbackReset();
  if(typeof elHide==="function")elHide();
  showLens(lens);fillFigs();
  document.querySelectorAll(".lens input").forEach(i=>{i.checked=i.value===lens;});
  main.dataset.lens=lens;
  document.getElementById("slug-lens").textContent=LABELS[lens]+" pull";
  // Said once the reader has acted (the read line goes live then too), never for the first draw or a lens left as it was.
  const rl=document.getElementById("readline");
  if(rl&&rl.getAttribute("aria-live")==="polite"&&typeof say==="function"&&announced!==lens)say("Showing the "+LABELS[lens]+" pull");
  announced=lens;
  main.querySelectorAll(".doc-section").forEach(applyDepth);
  pendSync();
  readSync();
  syncDoc();
  buildJump();
  if(matchMedia("(min-width:1280px)").matches)main.querySelectorAll(".conns").forEach(d=>{d.open=true;});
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
function outlineBuild(){
  if(!outline||!outlineList)return;
  outlineList.replaceChildren();
  jumpList.querySelectorAll("a").forEach(a=>{const li=document.createElement("li"),b=document.createElement("a");b.href=a.getAttribute("href");b.textContent=a.textContent;li.appendChild(b);outlineList.appendChild(li);});
  outline.hidden=!outlineList.children.length;
  spyCur=null;spyRun();
}
if(outlineList)outlineList.addEventListener("click",(e)=>{
  const a=e.target.closest("a");if(!a)return;
  e.preventDefault();
  if(typeof setWhy==="function"&&whyOn())setWhy(false);
  const el=document.getElementById(a.getAttribute("href").slice(1));
  if(!el)return;
  if(el.id==="trail"){trailGo("trail");return;}
  const id=el.getAttribute("data-section");
  if(navSection(id))navTarget("s",id);
});
function spyRun(){
  spyQueued=false;
  const bar=parseFloat(getComputedStyle(root).getPropertyValue("--bar-h"))||56;
  const h1=document.querySelector("h1");
  const secs=[...document.querySelectorAll("main .doc-section:not([hidden]),#trail")].filter(s=>s.getBoundingClientRect().height>0);
  const limit=bar+innerHeight*.15;
  let cur=null;
  for(const s of secs){if(s.getBoundingClientRect().top<=limit)cur=s;}
  if(secs.length&&scrollY+innerHeight>=document.documentElement.scrollHeight-2)cur=secs[secs.length-1];
  const id=cur?cur.id:null;
  if(id!==spyCur){
    spyCur=id;
    if(outlineList)outlineList.querySelectorAll("a").forEach(a=>{if(cur&&a.getAttribute("href")==="#"+id)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current");});
    document.querySelectorAll("[data-cur]").forEach(e=>e.removeAttribute("data-cur"));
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
      crumb.replaceChildren(b);
      if(name)crumb.append(" \\u00b7 "+name);
    }
    if(gone!==crumb.hasAttribute("data-on")){if(gone)crumb.setAttribute("data-on","");else crumb.removeAttribute("data-on");}
  }
}
function spyQueue(){if(spyQueued)return;spyQueued=true;requestAnimationFrame(spyRun);}
addEventListener("scroll",spyQueue,{passive:true});addEventListener("resize",spyQueue);
`;
const SCRIPT = `
const LENSES=${JSON.stringify(AUDIENCES)};
const LABELS=${JSON.stringify(LENS_LABELS)};
const main=document.getElementById("doc");
const root=document.documentElement;
function lensFromHash(){const m=/lens=(\\w+)/.exec(location.hash);return m&&LENSES.includes(m[1])?m[1]:LENSES[0];}
const dark=matchMedia("(prefers-color-scheme: dark)");
function isDark(){return root.dataset.theme?root.dataset.theme==="dark":dark.matches;}
const jump=document.getElementById("jump");

const jumpList=document.getElementById("jump-list");
${JUMP_JS}
${TABLE_JS}
${CODE_JS}
let jumpSig=null;
function buildJump(){
  // The list is rebuilt only when what it would say has changed: a depth click that hides no section leaves it alone.
  const secs=[...main.querySelectorAll(".doc-section")];
  const sig=secs.map((s,i)=>(s.hidden?"-":"+")+i+":"+s.querySelector("h2").textContent).join("\\n")+"|"+(document.getElementById("trail")?1:0);
  if(sig===jumpSig&&jumpList.children.length&&secs.every((s,i)=>s.id==="sec-"+i))return;
  jumpSig=sig;
  jumpList.replaceChildren();
  secs.forEach((s,i)=>{
    if(s.id!=="sec-"+i)s.id="sec-"+i;if(s.hidden)return;
    const li=document.createElement("li"),a=document.createElement("a");
    a.href="#sec-"+i;a.textContent=s.querySelector("h2").textContent;
    li.appendChild(a);jumpList.appendChild(li);
  });
  const tr=document.getElementById("trail");
  if(tr){const li=document.createElement("li"),a=document.createElement("a");a.href="#trail";a.textContent=tr.querySelector("h2").textContent;li.appendChild(a);jumpList.appendChild(li);}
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
${STORE_JS}${DEPTH_JS}${READ_JS}
${DEPTH_STATE_JS}
${APPLY_DEPTH_JS}${FIGURE_JS}${APPLY_LENS_JS}${NAV_JS}document.querySelectorAll(".lens input").forEach(i=>i.addEventListener("change",()=>{if(i.checked)navLens(i.value);}));
const themeBtns=document.querySelectorAll(".theme-btn");
function syncTheme(){themeBtns.forEach(b=>{b.textContent=isDark()?"Light":"Dark";});}
themeBtns.forEach(b=>b.addEventListener("click",()=>{root.dataset.theme=isDark()?"light":"dark";syncTheme();mockTheme();}));
dark.addEventListener("change",()=>{syncTheme();mockTheme();});
/*ASK*//*AUTHOR*/
syncTheme();
// Whatever an address does to the page, the rest of the script runs: the comments are read, the page is usable.
try{navApply(true);}catch(e){}
probe();
`;

/** Images of figures the first lens does not draw, kept once in a hidden store so the other lenses can show them. */
function figureStore(doc: Doc, first: Audience, assets?: RenderAssets): string {
  if (!assets?.figures) return "";
  const drawn = new Set(recordsForLens(doc, first).map((r) => r.id));
  const rest = doc.records.filter((r) => r.type === "figure" && r.visibility !== "hidden" && !drawn.has(r.id) && assets.figures?.get(r.id)?.ok);
  if (!rest.length) return "";
  return `<div id="${FIGS_ID}" hidden>${rest.map((r) => { const l = assets.figures?.get(r.id); return l?.ok ? `<span data-fig="${escapeHtml(r.id)}"><img src="${l.dataUri}" alt=""></span>` : ""; }).join("")}</div>`;
}

const TEXT_FREE: readonly RecordType[] = ["chart", "diagram", "flow", "sequence", "timeline", "schema", "mock"];

/** Author mode only: each editable record's body as written, for the toolbar's text editor. Hidden records stay out of the page. */
function bodiesJson(doc: Doc, instruct = false): string {
  const out: Record<string, string> = {};
  for (const r of doc.records) if (r.visibility !== "hidden" && !TEXT_FREE.includes(r.type)) out[r.id] = r.body;
  const vals: Record<string, Record<string, string>> = {};
  for (const r of doc.records) if (r.visibility !== "hidden") vals[r.id] = currentValues(r);
  const block = (id: string, data: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>\n`;
  // The guided steps: what the doc has, and (only when the author's own AI is switched on) roughly what a draft would send.
  return block(BODIES_ID, out) + block(VALS_ID, vals) + block(GUIDE_ID, guideData(doc, instruct ? estimateTokens(doc, 800) : 0));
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
const LIBRARY_LINK_CSS = `.lib-back{display:inline-flex;align-items:center;min-height:44px;margin-left:6px;padding:0 4px;font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;color:var(--blue)}
@media print{.lib-back{display:none}}
`;

export function renderDoc(doc: Doc, author?: { token: string; base: string; instruct?: boolean; undo?: string }, assets?: RenderAssets): string {
  const first = AUDIENCES[0]!;
  // Each lens name has a short form (PO, Eng, Vis) for a 320px screen; the full name is still what a screen reader hears.
  const radios = AUDIENCES.map(
    (l) =>
      `<input type="radio" name="lens" id="lens-in-${l}" value="${l}"${l === first ? " checked" : ""}><label for="lens-in-${l}" title="${LENS_HELP[l]}"><span class="l-f">${LENS_LABELS[l]}</span><span class="l-s" aria-hidden="true">${LENS_LABELS[l].length > 3 ? LENS_LABELS[l].slice(0, 3) : LENS_LABELS[l]}</span></label>`,
  ).join("");
  const simple = !!assets?.simple && !author;
  const share = shareHtml(AUDIENCES.map((l) => ({ lens: l, label: `${LENS_LABELS[l]} view`, depth: l === "po" ? "summary" : "detail" })));
  const hasDepths = new Set(doc.records.filter((r) => r.visibility !== "hidden").map((r) => r.depth)).size > 1;
  if (assets && assets.simple && author) assets = { ...assets, simple: false };
  if (author) assets = { ...assets, headerDepth: true, author: true };
  const model = decisionModel(doc);
  const trail = trailHtml(doc, model, !!author);
  // The first lens is in the page once, in <main>: its template is empty and the page script fills it from <main>
  // before anything changes. Each other lens is written as its own markup around references to the records it shares
  // with the first (it was: every lens in full, the first one twice, so a record was in the page four times).
  const held: LensBase[] = [{ lens: first, keys: drawLens(doc, first, { ...assets, figureRefs: true }).drawn }];
  const templates = AUDIENCES.map((l) => {
    if (l === first) return `<template id="lens-${l}"></template>`;
    const d = drawLens(doc, l, { ...assets, figureRefs: true }, held);
    held.push({ lens: l, keys: d.drawn });
    return `<template id="lens-${l}">${d.html}</template>`;
  }).join("\n");
  const script = tidyScript((assets?.standalone ? fileOnly : (x: string) => x)(SCRIPT.replace("/*ASK*//*AUTHOR*/", () => askScript() + READER_SCRIPT + MOCK_SCRIPT + GRAPH_SCRIPT + SEQ_SCRIPT + PLAYBACK_SCRIPT + CHART_SCRIPT + TIMELINE_SCRIPT + SCHEMA_SCRIPT + TRAIL_SCRIPT + (assets?.changes?.commits.length ? CHANGELOG_SCRIPT : "") + NAV_SCRIPT + PRINT_SCRIPT + A11Y_SCRIPT + (author ? authorScript(author.instruct) : "") + CHROME_SCRIPT)));
  // Each mock frame runs one small script of its own, inside a sandboxed srcdoc frame that inherits this page's policy.
  const frames = [...new Set(doc.records.filter((r) => r.mock && r.visibility !== "hidden").map((r) => frameScript(r.mock!)))];
  return `<!doctype html>
<html lang="en"${author ? " data-author" : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${contentPolicy([script, ...frames], !!assets?.standalone)}">
<title>${escapeHtml(doc.title)}${TITLE_SUFFIX}</title>
${assets?.standalone ? ROBOTS_META + "\n" : ""}${descriptionMeta(doc) ? descriptionMeta(doc) + "\n" : ""}${faviconLink()}${assets?.docId ? `\n<meta name="${META_DOC}" content="${escapeHtml(assets.docId)}">\n<meta name="${META_DOC_KEY}" content="${escapeHtml(docKeyOf(assets.docId, doc.title))}">\n<meta name="${META_DOC_TITLE}" content="${escapeHtml(doc.title)}">` : ""}
<style>
${fontCss()}
${tidyCss(`${CSS}${KIT_CSS}${MD_TABLE_CSS}${CODE_CSS}${INTAKE_CSS}${IMPACT_CSS}${OPTIONS_CSS}${FIGURE_CSS}${LOGO_DARK_CSS}${READER_CSS}${ASK_CSS}${CHART_CSS}${ELEMENTS_CSS}${MOCK_CSS}${GRAPH_CSS}${SEQ_CSS}${PLAYBACK_CSS}${TIMELINE_CSS}${SCHEMA_CSS}${TRAIL_CSS}${assets?.changes?.commits.length ? CHANGELOG_CSS : ""}${NAV_CSS}${D6_CSS}${CHROME_CSS}${simple ? SIMPLE_CSS : ""}${author ? AUTHOR_CSS : ""}${assets?.library ? LIBRARY_LINK_CSS : ""}${A11Y_CSS}${FORCED_CSS}${printCss(LIGHT_PALETTE)}`)}</style>${author ? `\n<meta name="${META_AUTHOR}" content="${author.token}"><meta name="${META_BASE}" content="${author.base}">${author.undo !== undefined ? `<meta name="${META_UNDO}" content="${escapeHtml(author.undo)}">` : ""}` : ""}
</head>
<body${simple ? " data-simple" : ""}>
${SKIP_HTML}
<header class="bar"><div class="bar-in"><span class="brand"><span class="mark" aria-hidden="true">${logoSvg()}</span><span class="wm">${WORDMARK}</span>${assets?.library ? LIBRARY_LINK : ""}</span>` +
    `<span class="crumb" aria-hidden="true"></span>` +
    `<fieldset class="lens"><legend>Pull for</legend><div class="opts">${radios}</div></fieldset>` +
    // One Menu in every mode. The author's bar keeps its one solid button, Add record, beside it.
    `<div class="tools">${author ? `<span class="bar-br" aria-hidden="true"></span><button type="button" class="btn btn-primary" id="top-add" aria-expanded="false" aria-controls="au-bar">Add record</button>` : ""}` +
    menuHtml({
      view: (simple || author) && hasDepths ? menuViewHtml(levelButtons()) : "",
      share,
      contra: simple ? "" : contraButtonHtml(doc),
      why: simple ? "" : whyButtonHtml(model),
      author: !!author,
      pending: reviewCounts(doc).pending,
    }) +
    `</div></div></header>
<div class="doc-head"><h1>${escapeHtml(doc.title)}</h1></div>
${statusLineHtml(doc, reviewCounts(doc).pending > 0)}${docMetaHtml(doc, model, reviewStateHtml(doc, simple), author || needsAttention(doc) ? "" : docApprovalLine(doc, (d) => shortDate(d, true)))}${LENS_LINE}<p class="slugline vh" id="slugline"><span id="slug-lens"></span><span class="rl" id="readline" aria-live="off"></span></p>
<nav class="outline" aria-label="On this page" hidden><ol id="outline-list"></ol></nav>
<main id="doc" data-lens="${first}"${assets?.defaultLens && lensFlag(assets.defaultLens) ? ` data-default-lens="${assets.defaultLens}"` : ""}${trail ? ' class="has-trail"' : ""}>
${renderLens(doc, first, assets)}${figureStore(doc, first, assets)}
</main>
${trail}${simple ? "" : whyHtml(doc, model, markdownToHtml, !!author) + contraPanelHtml(doc)}${changelogHtml(assets?.changes, (id) => doc.records.some((r) => r.id === id && r.visibility !== "hidden"))}
${templates}
${askHtml(simple)}
${navNoteHtml()}
${assets?.standalone && assets.saved?.length ? `<script type="application/json" id="${SAVED_ID}">${JSON.stringify({ reviews: assets.saved }).replace(/</g, "\\u003c")}</script>\n` : ""}${author ? bodiesJson(doc, !!author.instruct) : ""}<script type="module">${script}</script>
</body>
</html>
`;
}
