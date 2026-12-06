import type { Doc } from "./records.js";
import { supersedersOf } from "./decisions.js";
import { elementKeys, legacyElementKeys } from "./elements.js";
import { CMD } from "./brand.js";
import { refusedLinks } from "./markdown.js";
import { drawDiagram } from "./diagram.js";
import { ASK_KINDS } from "./ask-core.js";
import { loadJobs, loadReviews, type ReviewSet } from "./reviews.js";

export interface LintWarning {
  line: number;
  rule: "link-refused" | "diagram-needs-mermaid" | "claim-no-evidence" | "ref-not-link" | "chart-no-source" | "flow-too-big" | "sequence-idle-participant" | "timeline-duplicate-date" | "decision-no-date" | "decision-no-source" | "decision-superseded-twice" | "frontmatter-bad-value" | "problem-more-than-one" | "impact-no-source" | "figure-no-alt" | "figure-file" | "markdown-image-blocked" | "proposal-stale" | "confidence-ignored" | "comment-orphaned-anchor";
  message: string;
}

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

/** Author lint: advisory warnings, never parse errors. */
export const FLOW_SOFT_NODES = 12;

/** Records whose body is a fenced source or a structured card, not markdown. */
const FENCED: readonly string[] = ["chart", "diagram", "flow", "sequence", "timeline", "mock", "problem", "options", "figure"];

export function lintDoc(doc: Doc): LintWarning[] {
  const out: LintWarning[] = (doc.warnings ?? []).map((w) => ({ line: w.line, rule: "frontmatter-bad-value" as const, message: w.message }));
  const supported = new Set(doc.records.filter((r) => r.type === "evidence" && r.for).map((r) => r.for));
  for (const r of doc.records) {
    // The page shows such a link as plain text (url-policy.ts): say so here, where the author can fix it.
    if (r.body && /[\]<]/.test(r.body) && !FENCED.includes(r.type)) {
      for (const u of refusedLinks(r.body)) out.push({ line: r.line, rule: "link-refused", message: `${r.id}: the link to "${u.replace(/[\u0000-\u001f\u007f-\u009f]/g, "?").slice(0, 60)}" is shown as plain text: a link may be http, https, mailto or #record-id` });
    }
    if (r.type === "diagram" && r.mermaid) {
      const d = drawDiagram(r.mermaid);
      if (d.kind === "source") out.push({ line: r.line, rule: "diagram-needs-mermaid", message: `${r.id}: this diagram needs Mermaid, which the page does not load, so readers see its source (${d.why}). Write it as a flowchart or a sequenceDiagram the page can draw, or as a flow or sequence record` });
    }
    if (r.type === "claim" && !supported.has(r.id) && !r.refs?.length) {
      out.push({ line: r.line, rule: "claim-no-evidence", message: `${r.id}: claim has no evidence record and no refs` });
    }
    if (r.type === "decision" && r.decision?.state !== "proposed") {
      if (!r.decision?.date) out.push({ line: r.line, rule: "decision-no-date", message: `${r.id}: decision has no date, add date=YYYY-MM-DD so it lands on the trail` });
      if (!r.decision?.source) out.push({ line: r.line, rule: "decision-no-source", message: `${r.id}: decision has no source, add source=slack|ticket|notion|verbal|meeting|email (and url= when there is a link)` });
    }
    if (r.type !== "claim" && r.type !== "impact" && r.extra.confidence !== undefined) {
      out.push({ line: r.line, rule: "confidence-ignored", message: `${r.id}: confidence= does nothing on a ${r.type}, it belongs to a claim or an impact` });
    }
    if (r.type === "impact" && r.impact && !r.impact.source && !r.refs?.length) {
      out.push({ line: r.line, rule: "impact-no-source", message: `${r.id}: impact has no source, say where the number comes from (source="...")` });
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
    if (typeof el !== "string" || !el || r.status === "resolved" || r.status === "discarded") continue;
    const rec = clean(r.anchor.recordId, 100);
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
    if (r.status === "resolved" || r.status === "discarded" || (r.replies && r.replies.length > 0)) continue;
    if (r.kind === "comment") items.push({ kind: "comment", id: r.id, recordId: r.anchor.recordId, text: r.text });
    // A question nobody has answered: no answerer was set up, or it failed, or the kind has none. It waits for the author.
    else if (r.status === "pending" && !r.reply) items.push({ kind: "ask", id: r.id, recordId: r.anchor.recordId, text: r.text || `${r.kind === "simplify" ? "Explain" : (ASK_KINDS.find((k) => k.id === r.kind)?.label ?? r.kind)}${r.anchor.quote ? `: "${r.anchor.quote}"` : ""}`, ...(r.answerError ? { answerError: r.answerError } : {}) });
  }
  return items;
}
