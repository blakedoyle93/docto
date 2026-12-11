import { danglingRefs } from "./graph.js";
import { capturedAge, refsAge, reviewDue, staleDaysOf } from "./refresh.js";
import { isPlaceholder, SOURCE_KINDS, type Doc, type DocRecord } from "./records.js";
import type { DocRefLoad } from "./cite-doc.js";
import { supersedersOf } from "./decisions.js";
import { elementKeys, legacyElementKeys } from "./elements.js";
import { CMD } from "./brand.js";
import { citeDrift, parseCitation } from "./cite-shape.js";
import { srcTooLong } from "./src-limit.js";
import { claimConfidence, confidenceIndex, evidenceSource, localPathSrc } from "./reader.js";
import { refusedLinks, tableProblems } from "./markdown.js";
import { drawDiagram } from "./diagram.js";
import { ASK_KINDS } from "./ask-core.js";
import { schemaFindings } from "./schema.js";
import { isAgentReply, loadJobs, loadReviews, type ReviewSet } from "./reviews.js";
import { filed, stillToDo } from "./actions.js";

export interface LintWarning {
  line: number;
  rule: "src-too-long" | "comment-orphaned-record" | "link-dead" | "link-refused" | "diagram-needs-mermaid" | "claim-no-evidence" | "ref-not-link" | "chart-no-source" | "flow-too-big" | "sequence-idle-participant" | "timeline-duplicate-date" | "schema-fk-unknown" | "schema-column-duplicate" | "schema-fk-removed" | "decision-no-date" | "decision-no-source" | "decision-superseded-twice" | "frontmatter-bad-value" | "attribute-bad-value" | "problem-more-than-one" | "impact-no-source" | "figure-no-alt" | "figure-file" | "orphan-asset" | "markdown-image-blocked" | "table-over-limit" | "proposal-stale" | "confidence-ignored" | "comment-orphaned-anchor" | "pending-in-finished-doc" | "confidence-unsupported" | "local-path-in-src" | "answer-no-cites" | "template-placeholder" | "notes-no-evidence" | "cite-bad-shape" | "cite-drifted" | "cite-unmapped-repo" | "local-path-in-repos" | "action-no-owner" | "action-overdue" | "action-no-ticket" | "assumption-no-evidence" | "requirement-no-priority" | "refs-stale" | "review-overdue" | "figure-stale" | "doc-ref-drift" | "doc-ref-missing" | "figure-image-changed";
  message: string;
  /** A nudge, not a fault: printed like any warning, never fails check --strict (action-no-ticket). */
  advisory?: true;
}

/** Warnings that fail check --strict: all but the advisory ones. */
export const strictWarnings = <T extends { advisory?: true }>(ws: T[]): T[] => ws.filter((w) => !w.advisory);

export interface InboxItem {
  kind: "job" | "comment" | "ask";
  id: string;
  recordId: string;
  text: string;
  /** On an ask whose answer was tried and failed: the short code. */
  answerError?: string;
}

const BARE_GH = /(?:^|[\s(])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:#\d+|@[0-9a-f]{7,40}))(?![\w/])/;
const BARE_URL = /(?:^|[\s(])(https?:\/\/(?:[\w-]+\.)*(?:github\.com|notion\.so|notion\.site|slack\.com)\S*)/;

/** Strip code, markdown links and angle-bracket autolinks so only bare text is left. */
function bareText(body: string): string {
  return body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\[[^[\]]{0,500}\]\([^)]{0,2000}\)/g, " ")
    .replace(/<https?:[^<>\s]{0,2000}>/g, " ");
}

/** Review state of every record in the file, hidden ones included: this is the author's count. */
export function reviewTally(doc: Doc): { total: number; approved: number; /** Not approved: pending or draft. */ pending: number; draft: number; /** Of the pending, those with visibility=hidden: the viewer's header does not count them. */ hidden: number } {
  const approved = doc.records.filter((r) => r.status === "approved").length;
  return { total: doc.records.length, approved, pending: doc.records.length - approved, draft: doc.records.filter((r) => r.status === "draft").length, hidden: doc.records.filter((r) => r.status !== "approved" && r.visibility === "hidden").length };
}

/** Author lint: advisory warnings, never parse errors. */
export const FLOW_SOFT_NODES = 12;

/** Records whose body is a fenced source or a structured card, not markdown. */
const FENCED: readonly string[] = ["chart", "diagram", "flow", "sequence", "timeline", "schema", "mock", "problem", "options", "figure"];

export function lintDoc(doc: Doc, /** Today as YYYY-MM-DD. Passed in by the command, never read here: without it no action is called overdue. */ today?: string, /** The doc: refs as read (cite-doc.ts loadDocRefs). A ref that cannot be shown is not evidence. Without it every ref counts. */ docRefs?: Map<string, DocRefLoad[]>): LintWarning[] {
  // What a record rests on: its refs, less any doc: ref that names nothing a reader can be shown.
  const hasRefs = (r: DocRecord): boolean => (r.refs ?? []).some((f) => f.kind !== "doc" || !docRefs || !(docRefs.get(r.id) ?? []).some((l) => l.target === f.target && l.status === "missing"));
  const out: LintWarning[] = (doc.warnings ?? []).map((w) => ({ line: w.line, rule: w.rule ?? ("frontmatter-bad-value" as const), message: w.message }));
  const ci = confidenceIndex(doc);
  // What the shared scan (graph.targets) finds pointing at no record. The parser already refuses every kind but a
  // link written in text, so in a doc that parses this is the dead [text](#id).
  for (const d of danglingRefs(doc)) {
    if (d.kind !== "ref") continue;
    out.push({ line: d.line, rule: "link-dead", message: `${d.from}: the link to #${d.to.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "").slice(0, 80)} goes nowhere: no record has that id` });
  }
  for (const [name, path] of Object.entries(doc.repos ?? {})) {
    if (localPathSrc(path)) out.push({ line: 1, rule: "local-path-in-repos", message: `repos: ${name} is a path on one machine (${path.length > 40 ? `${path.slice(0, 39)}\u2026` : path}): anyone else, and any agent server, cannot find it. Use a path relative to the doc (../${name}), and pass --repos ${name}=<path> where it differs` });
  }
  const supported = new Set(doc.records.filter((r) => r.type === "evidence" && r.for).map((r) => r.for));
  const bare = doc.records.filter((r) => r.type === "claim" && r.extra?.notes !== undefined && !supported.has(r.id) && !hasRefs(r));
  if (bare.length) out.push({ line: (bare[0] as { line: number }).line, rule: "notes-no-evidence", message: `${bare.length} claim${bare.length === 1 ? "" : "s"} came from pasted notes and ${bare.length === 1 ? "has" : "have"} no evidence yet (first: ${(bare[0] as { id: string }).id}): add evidence or a src to each before approving` });
  // An imported paragraph that became a note was a guess: it warns until a person has read and approved it.
  const guessed = doc.records.filter((r) => r.type === "note" && r.extra?.notes !== undefined && r.status !== "approved");
  if (guessed.length) out.push({ line: (guessed[0] as { line: number }).line, rule: "notes-no-evidence", message: `${guessed.length} imported paragraph${guessed.length === 1 ? "" : "s"} became note${guessed.length === 1 ? "" : "s"} by a guess (first: ${(guessed[0] as { id: string }).id}): read ${guessed.length === 1 ? "it" : "each"}; one that states a fact should be a claim with evidence (delete the note, add the claim). Approving a note after reading it ends this warning` });
  // Foreign keys, duplicate columns and removed columns still pointed at: read across every schema record of the doc.
  for (const f of schemaFindings(doc.records.flatMap((r) => (r.schema && r.visibility !== "hidden" ? [{ id: r.id, line: r.line, schema: r.schema }] : [])))) out.push(f);
  for (const r of doc.records) {
    // The page shows such a link as plain text (url-policy.ts): say so here, where the author can fix it.
    if (r.body && /[\]<]/.test(r.body) && !FENCED.includes(r.type)) {
      for (const u of refusedLinks(r.body)) out.push({ line: r.line, rule: "link-refused", message: `${r.id}: the link to "${u.replace(/[\u0000-\u001f\u007f-\u009f]/g, "?").slice(0, 60)}" is shown as plain text: a link may be http, https, mailto or #record-id` });
    }
    // A pipe table over a limit is shown as plain text (md-table.ts): say which limit, where the author can fix it.
    if (r.body && r.body.includes("|") && !FENCED.includes(r.type)) {
      for (const why of tableProblems(r.body)) out.push({ line: r.line, rule: "table-over-limit", message: `${r.id}: a table is shown as plain text: ${why}` });
    }
    if (r.type === "diagram" && r.mermaid) {
      const d = drawDiagram(r.mermaid);
      if (d.kind === "source") out.push({ line: r.line, rule: "diagram-needs-mermaid", message: `${r.id}: this diagram needs Mermaid, which the page does not load, so readers see its source (${d.why}). Write it as a flowchart or a sequenceDiagram the page can draw, or as a flow or sequence record` });
    }
    if (isPlaceholder(r)) out.push({ line: r.line, rule: "template-placeholder", message: `${r.id}: template text, not yet written: replace it, or delete the record, before sharing` });
    if (r.type === "claim" && !supported.has(r.id) && !hasRefs(r) && r.extra?.notes === undefined) {
      out.push({ line: r.line, rule: "claim-no-evidence", message: `${r.id}: claim has no evidence record and no refs` });
    }
    // The PO kit. A done action needs no owner; an overdue one is open, with a due day before today.
    if (r.action && r.action.state !== "done" && !r.action.owner) out.push({ line: r.line, rule: "action-no-owner", message: `${r.id}: action has no owner, add owner="Name" so someone is on the hook` });
    if (r.action?.state === "open" && r.action.due && today !== undefined && r.action.due < today) out.push({ line: r.line, rule: "action-overdue", message: `${r.id}: action was due ${r.action.due} and is still open: do it, move the due day, or set state=done` });
    // Still to do and in no tracker. Advisory: filing is the agent's job (docto actions --unfiled), so --strict never fails on it.
    if ((r.action || r.requirement) && stillToDo(r) && !filed(r) && !isPlaceholder(r)) out.push({ line: r.line, rule: "action-no-ticket", advisory: true, message: `${r.id}: ${r.type} is in no tracker yet: ask the agent to file tickets (${CMD} actions --unfiled), it creates each issue and sets refs="ticket:..." here. Advisory: check --strict does not fail on it` });
    if (r.assumption?.state === "holds" && !supported.has(r.id) && !hasRefs(r)) out.push({ line: r.line, rule: "assumption-no-evidence", message: `${r.id}: assumption says it holds but no evidence points at it: add evidence with for=${r.id}, or set state=unchecked` });
    if (r.requirement && !r.requirement.priority) out.push({ line: r.line, rule: "requirement-no-priority", message: `${r.id}: requirement has no priority, add priority=must|should|could` });
    if (r.type === "decision" && r.decision?.state !== "proposed") {
      if (!r.decision?.date) out.push({ line: r.line, rule: "decision-no-date", message: `${r.id}: decision has no date, add date=YYYY-MM-DD so it lands on the trail` });
      if (!r.decision?.source) out.push({ line: r.line, rule: "decision-no-source", message: `${r.id}: decision has no source, add source=${SOURCE_KINDS.join("|")} (and url= when there is a link)` });
    }
    if (r.type === "evidence") {
      const src = evidenceSource(r);
      if (srcTooLong(src)) out.push({ line: r.line, rule: "src-too-long", message: `${r.id}: src is ${src.length} characters: a source is a link, a path in the repo or a few words. Put the rest in the evidence text` });
      if (src && localPathSrc(src)) out.push({ line: r.line, rule: "local-path-in-src", message: `${r.id}: src is a path on one machine (${src.length > 60 ? `${src.slice(0, 59)}\u2026` : src}); readers see it flagged and cannot open it. Use a path inside the repo (src/file.ts:12), an https link, or say what it is in words` });
    }
    if (r.type === "evidence" && evidenceSource(r) && !localPathSrc(evidenceSource(r))) {
      const p = parseCitation(evidenceSource(r));
      if (p.kind === "bad") out.push({ line: r.line, rule: "cite-bad-shape", message: `${r.id}: src looks like a code citation but is not one (${p.why}). Write repo:path#L10-L24, or path#L10 when the doc maps one repo` });
      else if (p.kind === "cite" && p.cite.repo !== undefined && !Object.hasOwn(doc.repos ?? {}, p.cite.repo)) out.push({ line: r.line, rule: "cite-unmapped-repo", message: `${r.id}: the citation names repo "${p.cite.repo}", which the doc does not map: add repos: { ${p.cite.repo}: <path> } to the frontmatter so ${CMD} cite-check can find the code` });
    }
    const age = refsAge(r, doc, today);
    if (age?.stale) out.push({ line: r.line, rule: "refs-stale", message: `${r.id}: its links were last checked ${age.day}, ${age.days} days ago (the doc calls a check stale after ${staleDaysOf(doc)}): ask the agent for a refresh pass, it re-reads each ticket, PR and cited line and sets refs-checked` });
    const still = capturedAge(r.figure, doc, today);
    if (still?.stale) out.push({ line: r.line, rule: "figure-stale", message: `${r.id}: the still was captured ${still.day}, ${still.days} days ago (the doc calls a check stale after ${staleDaysOf(doc)}): ask the agent for a refresh pass, it captures the frame again through its own connector and sets captured` });
    if (citeDrift(r)) out.push({ line: r.line, rule: "cite-drifted", message: `${r.id}: the code it cites changed since the last ${CMD} cite-check; read the code again and re-check what this evidence says` });
    if (r.type === "claim" && r.confidence !== undefined) {
      // One view: the ring counts the doc's approved evidence, so an override above it is unsupported.
      const c = claimConfidence(doc, r, undefined, ci);
      if (c.unsupported) {
        out.push({ line: r.line, rule: "confidence-unsupported", message: `${r.id}: confidence=${r.confidence} is set by hand, but ${c.evidence ? `its approved evidence supports ${c.derived}` : `it has no approved evidence${c.pending ? ` (${c.pending} pending review)` : ""}`}; the viewer shows "Author-set ${r.confidence}" with a dashed ring. Add or approve evidence, or take the override off (confidence=)` });
      }
    }
    if (r.type !== "claim" && r.type !== "impact" && r.extra.confidence !== undefined) {
      out.push({ line: r.line, rule: "confidence-ignored", message: `${r.id}: confidence= does nothing on a ${r.type}, it belongs to a claim or an impact` });
    }
    if (r.type === "impact" && r.impact && !r.impact.source && !r.refs?.length) {
      out.push({ line: r.line, rule: "impact-no-source", message: `${r.id}: impact has no source, say where the number comes from (source="...")` });
    }
    if (r.type === "answer" && !r.cites?.length) {
      out.push({ line: r.line, rule: "answer-no-cites", message: `${r.id}: an answer with no cites reads as settled and says what it rests on nowhere; write cites="record-id ..." on its block` });
    }
    if (r.type === "figure" && r.figure && !r.figure.alt) {
      out.push({ line: r.line, rule: "figure-no-alt", message: `${r.id}: figure has no alt text, say what the image shows (alt="...")` });
    }
    if (r.type === "chart" && !r.chart?.source && r.status !== "approved") {
      out.push({ line: r.line, rule: "chart-no-source", message: `${r.id}: chart has no source= and is not approved, cite where the numbers come from` });
    }
    if (r.flow) {
      if (r.flow.nodes.length > FLOW_SOFT_NODES && r.depth === "summary") {
        out.push({ line: r.line, rule: "flow-too-big", message: `${r.id}: flow has ${r.flow.nodes.length} nodes at depth=summary, draw a short overview for the summary and move this one to depth=detail` });
      }
    }
    if (r.sequence) {
      const active = new Set(r.sequence.steps.flatMap((s) => (s.kind === "msg" ? [s.from, s.to] : [])));
      for (const p of r.sequence.participants) {
        if (!active.has(p)) out.push({ line: r.line, rule: "sequence-idle-participant", message: `${r.id}: participant ${p} never sends or receives a message, add a message or remove it` });
      }
    }
    if (r.type === "schema" && r.extra.migration && localPathSrc(r.extra.migration)) {
      const m = r.extra.migration;
      out.push({ line: r.line, rule: "local-path-in-src", message: `${r.id}: migration is a path on one machine (${m.length > 60 ? `${m.slice(0, 59)}\u2026` : m}); readers see it flagged and cannot open it. Use a path inside the repo (repo:db/m.sql#L1-L9), an https link, or say what it is in words` });
    }
    if (r.type === "schema" && r.extra.migration && !localPathSrc(r.extra.migration)) {
      const p = parseCitation(r.extra.migration);
      if (p.kind === "bad") out.push({ line: r.line, rule: "cite-bad-shape", message: `${r.id}: migration looks like a code citation but is not one (${p.why}). Write repo:path#L10-L24, or path#L10 when the doc maps one repo` });
      else if (p.kind === "cite" && p.cite.repo !== undefined && !Object.hasOwn(doc.repos ?? {}, p.cite.repo)) out.push({ line: r.line, rule: "cite-unmapped-repo", message: `${r.id}: the migration names repo "${p.cite.repo}", which the doc does not map: add repos: { ${p.cite.repo}: <path> } to the frontmatter so ${CMD} cite-check can find the code` });
    }
    if (r.timeline) {
      const seen = new Set<string>();
      for (const row of r.timeline.rows) {
        if (seen.has(row.date)) out.push({ line: r.line, rule: "timeline-duplicate-date", message: `${r.id}: more than one row dated ${row.date}, use a distinct date or merge the rows` });
        seen.add(row.date);
      }
    }
    if (!r.problem && !r.impact && !r.options && !r.figure && /!\[[^[\]]{0,500}\]\([^)]{1,2000}\)/.test(r.body.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, ""))) {
      out.push({ line: r.line, rule: "markdown-image-blocked", message: `${r.id}: a markdown image is not loaded by the page and shows as a link; add the picture with ${CMD} add figure` });
    }
    const text = bareText(r.body);
    const m = BARE_GH.exec(text) ?? BARE_URL.exec(text);
    if (m) {
      out.push({
        line: r.line,
        rule: "ref-not-link",
        message: `${r.id}: "${m[1]}" is plain text, move it to refs="..." or make it a markdown link`,
      });
    }
  }
  if (doc.shared) {
    for (const r of doc.records) {
      const d = r.decision;
      if (r.type === "decision" && d?.state === "proposed" && d.date && d.date < doc.shared) {
        out.push({ line: r.line, rule: "proposal-stale", message: `${r.id}: still proposed, and dated ${d.date}, before the doc was shared (${doc.shared}): make it, reject it or re-date it` });
      }
    }
  }
  if (doc.verified && reviewDue(doc.verified, today)) out.push({ line: 1, rule: "review-overdue", message: `the doc was verified${doc.verified.by ? ` by ${doc.verified.by}` : ""} on ${doc.verified.on} until ${doc.verified.until}, which has passed: read it again, then ${CMD} verify <file> (a person's command), or take the stamp off with --clear` });
  // A doc that says it is decided, built or shipped while records in it are still unreviewed is claiming more than it has.
  const rv = reviewTally(doc);
  if (rv.pending && (doc.status === "decided" || doc.status === "built" || doc.status === "shipped")) {
    out.push({ line: 1, rule: "pending-in-finished-doc", message: `the doc is marked ${doc.status} and ${rv.pending} of ${rv.total} records are still pending review: approve them (${CMD} approve <file> --all-pending: it previews first) or set the doc back (${CMD} set-doc <file> status=researching)` });
  }
  const problems = doc.records.filter((r) => r.type === "problem");
  for (const p of problems.slice(1)) {
    out.push({ line: p.line, rule: "problem-more-than-one", message: `${p.id}: a doc starts from one problem and ${problems[0]!.id} is already it; fold this one in, or give it its own doc` });
  }
  for (const [target, by] of supersedersOf(doc)) {
    if (by.length < 2) continue;
    const last = by[by.length - 1]!;
    out.push({ line: last.line, rule: "decision-superseded-twice", message: `${by.map((r) => r.id).join(" and ")} both supersede ${target}; the later-dated one wins in the view, chain them (the newer supersedes the older) to say which stands` });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** Every comment and research job in reviews/ anchored to one record of this doc, whatever its status: what a delete would orphan. */
export function reviewItemsFor(file: string, recordId: string): string[] {
  const set = loadReviews(file);
  const out: string[] = [];
  for (const r of set.mine) if (r.kind === "comment" && r.anchor.recordId === recordId) out.push(`comment ${r.id.slice(0, 60)} (${r.status === "pending" || !r.status ? "open" : r.status.slice(0, 20)})`);
  for (const j of loadJobs(file, set)) if (j.recordId === recordId) out.push(`research job ${j.id.slice(0, 60)} (${j.status.slice(0, 20)})`);
  return out;
}

/**
 * Comments in reviews/ anchored to an element the doc no longer has: the chart row was renamed, the flow box removed,
 * or the whole record deleted. The thread is still listed in the viewer; this tells the author to re-anchor or resolve it.
 * Resolved and discarded threads are left alone, and so is every review that belongs to another doc.
 * Text from the review file is cut short and stripped of control characters.
 */
export function orphanedAnchors(file: string, doc: Doc, set: ReviewSet = loadReviews(file)): LintWarning[] {
  const keys = elementKeys(doc);
  const legacy = legacyElementKeys(doc);
  const hidden = new Set(doc.records.filter((r) => r.visibility === "hidden").map((r) => r.id));
  const lines = new Map(doc.records.map((r) => [r.id, r.line]));
  const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").slice(0, max);
  const out: LintWarning[] = [];
  for (const r of set.mine) {
    const el = r.anchor.element;
    if (r.status === "resolved" || r.status === "discarded") continue;
    const rec = clean(r.anchor.recordId, 100);
    if (typeof el !== "string" || !el) {
      // A comment or question on a record the doc no longer has (deleted, or renamed by hand): nobody sees it on the page.
      if (!lines.has(r.anchor.recordId)) out.push({ line: 1, rule: "comment-orphaned-record", message: `${r.kind === "comment" ? "comment" : "question"} ${clean(r.id, 60)} is on record "${rec}", which this doc no longer has; resolve it (${CMD} reviews resolve), or if the record was renamed give it the id back: ${CMD} rename-id ${file} <new-id> ${rec}` });
      continue;
    }
    // A hidden record is not drawn, so nothing on it can be said to be gone: the comment comes back with the record.
    if (keys.get(rec)?.has(el) || hidden.has(rec)) continue;
    if (legacy.get(rec)?.has(el)) {
      out.push({ line: lines.get(rec) ?? 1, rule: "comment-orphaned-anchor", message: `${rec}: comment ${clean(r.id, 60)} is anchored by position ("${clean(el, 60)}"), which moves when the drawing is edited; comment on the element again and resolve this one` });
      continue;
    }
    out.push({ line: lines.get(rec) ?? 1, rule: "comment-orphaned-anchor", message: `${rec || "(no record)"}: comment ${clean(r.id, 60)} points at "${clean(el, 60)}", which no longer exists; resolve the comment or re-anchor it` });
  }
  return out;
}

/** Open author work for this doc from the reviews dir next to it: queued research jobs, unanswered comments, unanswered questions. */
export function readInbox(file: string, set: ReviewSet = loadReviews(file)): InboxItem[] {
  const items: InboxItem[] = [];
  for (const j of loadJobs(file, set)) if (j.status === "queued") items.push({ kind: "job", id: j.id, recordId: j.recordId, text: j.text });
  for (const r of set.mine) {
    // A reply typed in the agent thread is talk back, not a note awaiting the author.
    if (r.kind === "reply") continue;
    // A person's reply answers it; an agent's reply (signed "<name> (agent)") does not take it off the author's list.
    if (r.fyi === true || r.status === "resolved" || r.status === "discarded" || (r.replies ?? []).some((x) => !isAgentReply(x.by))) continue;
    if (r.kind === "comment") items.push({ kind: "comment", id: r.id, recordId: r.anchor.recordId, text: r.text });
    // A question nobody has answered: no answerer was set up, or it failed, or the kind has none. It waits for the author.
    else if (r.status === "pending" && !r.reply) items.push({ kind: "ask", id: r.id, recordId: r.anchor.recordId, text: r.text || `${r.kind === "simplify" ? "Explain" : (ASK_KINDS.find((k) => k.id === r.kind)?.label ?? r.kind)}${r.anchor.quote ? `: "${r.anchor.quote}"` : ""}`, ...(r.answerError ? { answerError: r.answerError } : {}) });
  }
  return items;
}
