// `docto export <doc.md> --md`: the doc as plain Markdown with no ::: directives, to paste into Notion or Confluence.
// Sections are ## headings, text records are paragraphs, evidence is a quote with its source, options are a GFM
// table, decisions carry who and when, and a drawing is its list of steps. Read-only on the doc. What a reader of the
// built page cannot see (a hidden record, an approval stamp, a comment) is not in the export.
import { readFileSync } from "node:fs";
import { CMD, NAME } from "./brand.js";
import { citationWords, fillUrl, parseCitation } from "./cite-shape.js";
import { decisionModel } from "./decisions.js";
import { drawDiagram } from "./diagram.js";
import type { Flow } from "./flow.js";
import { asReviewed, imageChangedIds } from "./figure.js";
import { looksLikeDoc, scrubLocalPaths } from "./library.js";
import { LIMITS } from "./limits.js";
import { screenLabel } from "./mock.js";
import { planOut, readRegular, writeOut } from "./out-file.js";
import { parseDoc } from "./parse.js";
import { evidenceSource, localPathSrc, refName } from "./reader.js";
import { formatError, isHiddenChar, plainMsg, recordTitle, type Doc, type DocRecord, type Ref } from "./records.js";
import { colWords } from "./schema.js";
import type { Sequence } from "./sequence.js";
import { safeUrl } from "./url-policy.js";

export const FLAVORS = ["notion"] as const;
export type Flavor = (typeof FLAVORS)[number];
export interface ExportOpts {
  /** --mark-pending: say "(not reviewed)" on a pending record and "(draft)" on a draft. Off: the text reads as the page does for a reader. */
  markPending?: boolean;
  /** --flavor notion: Notion-flavoured Markdown (v2): a risk or a note with a tone is a <callout>, a record the page folds (visibility=collapsed) a <toggle>. Unset: plain Markdown, unchanged. */
  flavor?: Flavor;
}

/** Notion callout look per record: a risk, and a note by its tone. A note with no tone is body text, as on the page. */
const CALLOUT: Record<string, { icon: string; color: string }> = {
  risk: { icon: "\u26a0\ufe0f", color: "red_bg" }, info: { icon: "\u2139\ufe0f", color: "blue_bg" }, warn: { icon: "\u26a0\ufe0f", color: "yellow_bg" }, tip: { icon: "\ud83d\udca1", color: "green_bg" },
};

/**
 * A record body as Notion-flavoured Markdown reads it: every `<` that could open a tag (a letter, `/`, `!` or `?` after it)
 * is escaped outside code, so a body can never open or close a <callout> or <toggle>, or make any other Notion block.
 * Code is only what CommonMark itself reads as code, found exactly or not at all (by scanning, no pattern):
 * - a fence counts only at column 0 (``` or ~~~, three or more, no backtick in a backtick fence's info string). A record
 *   body sits at the top level of the wrapper, so such a fence is never inside a quote or a list item, and it ends only at
 *   a closing fence (0 to 3 spaces, the same mark, at least as long, nothing after). A body that ends inside one gets
 *   its closing fence here, so nothing after the body (the wrapper's closing tag) is swallowed.
 * - a fence indented 1 to 3 spaces could belong to the top level or to a list item, which decides where it ends: it is
 *   written as text (its first mark escaped), so no line after it depends on a guess. A fence in a quote, a list item or
 *   indented 4+ spaces always ends at a column-0 line, so it is text here and its `<` escaped (safe, at worst a visible `\`).
 * - an inline code span counts only when no line of the body leaves a backtick run unclosed (so no span runs across lines)
 *   and its own line has no `[`, `]` or `|` (a link destination or a table cell is read before a span).
 */
export function notionSafe(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  type Kind = { k: "text"; line: string } | { k: "code"; line: string };
  const parts: Kind[] = [];
  let fence = "";
  for (const raw of lines) {
    if (fence) {
      parts.push({ k: "code", line: raw });
      if (closesFence(raw, fence)) fence = "";
      continue;
    }
    const open = fenceAt(raw);
    if (open) {
      fence = open;
      parts.push({ k: "code", line: open + escapeTags(raw.slice(open.length)) });
      continue;
    }
    let sp = 0;
    while (raw[sp] === " " && sp < 4) sp++;
    // An indented fence is written as text: a backslash before its first mark.
    parts.push({ k: "text", line: sp >= 1 && sp <= 3 && fenceAt(raw.slice(sp)) ? `${raw.slice(0, sp)}\\${raw.slice(sp)}` : raw });
  }
  const spansOk = parts.every((p) => p.k === "code" || codeSpans(p.line).closed);
  const out = parts.map((p) => {
    if (p.k === "code") return p.line;
    const spans = spansOk && !/[[\]|]/.test(p.line) ? codeSpans(p.line).spans : [];
    return escapeTags(p.line, spans);
  });
  if (fence) out.push(fence);
  return out.join("\n");
}

/** A fence opening at column 0: its marks (``` or ~~~, 3 or more), else "". A backtick fence's info string has no backtick. */
function fenceAt(line: string): string {
  const c = line[0];
  if (c !== "`" && c !== "~") return "";
  let n = 0;
  while (line[n] === c) n++;
  if (n < 3 || (c === "`" && line.slice(n).includes("`"))) return "";
  return line.slice(0, n);
}
/** The line closes `fence`: 0 to 3 spaces, at least as many of the same mark, then only spaces or tabs. */
function closesFence(line: string, fence: string): boolean {
  let i = 0;
  while (line[i] === " ") i++;
  if (i > 3) return false;
  let n = 0;
  while (line[i + n] === fence[0]) n++;
  if (n < fence.length) return false;
  for (const ch of line.slice(i + n)) if (ch !== " " && ch !== "\t") return false;
  return true;
}
/** The code spans of one line as [start, end) ranges, and whether every backtick run on it found its closing run. */
function codeSpans(line: string): { spans: [number, number][]; closed: boolean } {
  const spans: [number, number][] = [];
  let closed = true;
  const runAt = (i: number) => { let n = 0; while (line[i + n] === "`") n++; return n; };
  for (let i = 0; i < line.length; ) {
    if (line[i] === "\\") { i += 2; continue; }
    if (line[i] !== "`") { i++; continue; }
    const n = runAt(i);
    let j = i + n;
    let end = -1;
    while (j < line.length) {
      if (line[j] !== "`") { j++; continue; }
      const m = runAt(j);
      if (m === n) { end = j + m; break; }
      j += m;
    }
    if (end < 0) { closed = false; i += n; continue; }
    spans.push([i, end]);
    i = end;
  }
  return { spans, closed };
}
/** Every `<` that could open a tag gets a backslash, except inside `spans` and after a backslash. */
function escapeTags(line: string, spans: [number, number][] = []): string {
  let out = "";
  let s = 0;
  for (let i = 0; i < line.length; ) {
    const sp = spans[s];
    if (sp && i === sp[0]) { out += line.slice(sp[0], sp[1]); i = sp[1]; s++; continue; }
    const ch = line[i] as string;
    if (ch === "\\") { out += line.slice(i, i + 2); i += 2; continue; }
    out += ch === "<" && /[A-Za-z/!?]/.test(line[i + 1] ?? "") ? "\\<" : ch;
    i++;
  }
  return out;
}

/**
 * One record wrapped for Notion (v2): a callout, a toggle around it, or both (the toggle outside). A tag's title is the
 * text right after it, its children follow a blank line, not indented. A toggle is only a record the page folds
 * (visibility=collapsed): the detail level no longer folds anything on the page, so it folds nothing here.
 */
function notionWrap(r: DocRecord, md: string, title: string): string {
  const look = r.type === "risk" ? CALLOUT.risk : r.type === "note" && r.tone ? CALLOUT[r.tone] : undefined;
  let out = md;
  if (look) out = `<callout icon="${look.icon}" color="${look.color}">\n${titled(out)}\n</callout>`;
  if (r.visibility === "collapsed") {
    const head = lit(title) || TYPE_WORD[r.type] || "Detail";
    let rest = out;
    // The toggle's title already says the record's first line: it is not said twice.
    if (!look && (rest === head || rest.startsWith(`${head}\n`))) rest = rest.slice(head.length).replace(/^\n+/, "");
    out = rest ? `<toggle>\n${head}\n\n${rest}\n</toggle>` : `<toggle>\n${head}\n</toggle>`;
  }
  return out;
}
/** Content as a callout holds it: the first line its title, a blank line, the rest its children. A first line that opens a code fence is a child, under an empty title. */
function titled(md: string): string {
  if (md.startsWith("```") || md.startsWith("~~~")) return `<p />\n\n${md}`;
  const nl = md.indexOf("\n");
  if (nl < 0) return md;
  return `${md.slice(0, nl)}\n\n${md.slice(nl + 1).replace(/^\n+/, "")}`;
}

/** Text as it may be written out: nothing invisible, no control or direction character. Newlines and tabs stay. */
function visible(s: string): string {
  let out = "";
  for (const ch of s) { const c = ch.codePointAt(0) as number; if (c === 10 || c === 9 || !isHiddenChar(c)) out += ch; }
  return out;
}
const one = (s: string) => s.split(/[ \t\r\n]+/).filter(Boolean).join(" ");
const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
/** Plain words (an attribute, a caption, a customer's quote) as Markdown that reads back as the same words. */
function lit(s: string): string {
  const t = one(s);
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const ch = t[i] as string;
    if (ch === "\\" || ch === "`" || ch === "*" || ch === "[" || ch === "]" || ch === "<" || ch === "|") out += `\\${ch}`;
    else if (ch === "_" && !(isWord(t[i - 1]) && isWord(t[i + 1]))) out += "\\_";
    else out += ch;
  }
  // A line that would start a heading, a list, a quote or a directive is words here.
  return /^(#{1,6}(\s|$)|[-+>]|\d{1,9}[.)]|:{2,}|={3,}|~{3,})/.test(out) ? `\\${out}` : out;
}
const cell = (s: string) => lit(s) || " ";
const link = (text: string, href: string) => `[${lit(text)}](${href.replace(/[()\s]/g, (c) => encodeURIComponent(c))})`;

/** Where the text of a line starts, past indents, quote marks and list marks (any Unicode space counts). By scanning, no pattern. */
function coreAt(line: string): number {
  let i = 0;
  for (;;) {
    while (i < line.length && (/\s/u.test(line[i] as string) || line[i] === String.fromCharCode(0xfeff))) i++;
    const ch = line[i];
    if (ch === ">") { i++; continue; }
    if ((ch === "-" || ch === "*" || ch === "+") && (line[i + 1] === " " || line[i + 1] === "\t")) { i += 2; continue; }
    let j = i;
    while (j < line.length && j - i < 9 && (line[j] as string) >= "0" && (line[j] as string) <= "9") j++;
    if (j > i && (line[j] === "." || line[j] === ")") && (line[j + 1] === " " || line[j + 1] === "\t")) { i = j + 2; continue; }
    return i;
  }
}

const LINE_END = new RegExp("[\\n\\u2028\\u2029]");
/** A record's own Markdown, with any line that would read as a directive (:: or ::: at its start, outside code) made plain text. */
export function withoutDirectives(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split(LINE_END);
  let fence = "";
  return lines.map((line) => {
    const at = coreAt(line);
    const rest = line.slice(at);
    if (fence) {
      if (rest.startsWith(fence) && rest.slice(fence.length).trim().split(fence[0] as string).join("") === "") fence = "";
      return line;
    }
    if (rest.startsWith("```") || rest.startsWith("~~~")) {
      let n = 3;
      while (rest[n] === rest[0]) n++;
      fence = rest.slice(0, n);
      return line;
    }
    return rest.startsWith("::") ? `${line.slice(0, at)}\\${rest}` : line;
  }).join("\n");
}

const body = (r: DocRecord) => withoutDirectives(r.body).trim();
const quote = (md: string) => md.split("\n").map((l) => (l === "" ? ">" : `> ${l}`)).join("\n");
/** Does this Markdown open with a block (a heading, list, quote, table or code) that a lead cannot sit in front of? */
const opensBlock = (md: string) => /^( {4}|\t|#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|\||```|~~~)/.test(md);
const lead = (words: string, md: string) => (!words ? md : !md ? words : opensBlock(md) ? `${words}\n\n${md}` : `${words} ${md}`);

const TYPE_WORD: Partial<Record<DocRecord["type"], string>> = { risk: "Risk", term: "Term", goal: "Goal", action: "Action", assumption: "Assumption", requirement: "Requirement", conflict: "Conflict", answer: "Answer", decision: "Decision" };

function refLinks(refs: readonly Ref[] | undefined): string {
  if (!refs?.length) return "";
  return `Links: ${refs.map((f) => {
    const name = `${refName(f)}${f.kind === "github" && !/^https?:/i.test(f.target) ? ` ${f.target}` : ""}${f.status ? ` (${one(f.status)})` : ""}`;
    const href = safeUrl(f.href);
    return href && href[0] !== "#" ? link(name, href) : lit(name);
  }).join(", ")}`;
}

/** An evidence record's source as Markdown: a link the URL policy allows, a code citation as words (a link when its repo has a template), else the author's words. */
function sourceMd(r: DocRecord, doc: Doc): string {
  const src = evidenceSource(r).trim();
  if (!src) return "";
  const href = /^https:\/\//i.test(src) ? safeUrl(src) : null;
  if (href) {
    const u = new URL(href);
    return link(`${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`.slice(0, 80), href);
  }
  if (localPathSrc(src)) return lit(src);
  const cite = parseCitation(src);
  if (cite.kind === "cite") {
    const words = citationWords(cite.cite);
    const tmpl = cite.cite.repo !== undefined && doc.repoUrls && Object.hasOwn(doc.repoUrls, cite.cite.repo) ? doc.repoUrls[cite.cite.repo] : undefined;
    const to = tmpl !== undefined ? safeUrl(fillUrl(tmpl, cite.cite)) : null;
    return to && to.startsWith("https://") ? link(words, to) : lit(words);
  }
  return lit(src);
}

function flowSteps(f: Flow): string[] {
  const name = new Map(f.nodes.map((n) => [n.id, one(n.label) || n.id]));
  const say = (id: string) => lit(name.get(id) ?? id);
  if (!f.edges.length) return f.nodes.map((n) => `- ${say(n.id)}`);
  return f.edges.map((e, i) => `${i + 1}. ${say(e.from)} \u2192 ${say(e.to)}${e.label ? `: ${lit(e.label)}` : ""}`);
}
function sequenceSteps(s: Sequence): string[] {
  const say = (id: string) => lit(s.labels?.[id] ?? id);
  return s.steps.map((x, i) => (x.kind === "msg" ? `${i + 1}. ${say(x.from)} \u2192 ${say(x.to)}: ${lit(x.label)}` : `${i + 1}. Note (${x.over.map(say).join(", ")}): ${lit(x.text)}`));
}
const num = (v: number | undefined) => (v === undefined ? " " : v.toLocaleString("en-US", { maximumFractionDigits: 6 }));
const table = (head: string[], rows: string[][]) => [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
/** A code fence longer than any run of backticks inside it. */
function fenced(lang: string, text: string): string {
  let longest = 0, run = 0;
  for (const ch of text) { run = ch === "`" ? run + 1 : 0; if (run > longest) longest = run; }
  const f = "`".repeat(Math.max(3, longest + 1));
  return `${f}${lang}\n${text.replace(/\s+$/, "")}\n${f}`;
}

function recordMd(r: DocRecord, doc: Doc, o: ExportOpts, decided: ReturnType<typeof decisionModel>): string {
  const mark = o.markPending && r.status !== "approved" ? (r.status === "draft" ? "draft" : "not reviewed") : "";
  const cap = r.caption ? lit(r.caption) : "";
  const title = (fallback: string) => `**${cap || fallback}${mark ? ` (${mark})` : ""}**`;
  const out: string[] = [];
  switch (r.type) {
    case "evidence": {
      const src = sourceMd(r, doc);
      const day = r.extra.date && /^\d{4}-\d{2}-\d{2}$/.test(r.extra.date) ? `, ${r.extra.date}` : "";
      const line = src ? `Source: ${src}${day}` : r.refs?.length ? "" : "No source given";
      const refs = refLinks(r.refs);
      const foot = [line, refs, mark ? `(${mark})` : ""].filter(Boolean).join(". ");
      out.push(quote([lead(r.label ? `**${lit(r.label)}.**` : "", body(r)), foot].filter(Boolean).join("\n\n")));
      return out.join("\n\n");
    }
    case "problem": {
      const p = r.problem;
      if (!p) break;
      const url = p.url ? safeUrl(p.url) : null;
      const from = [p.from ? lit(p.from) : "", p.date ?? "", url && url[0] !== "#" ? link(p.source, url) : p.source === "other" ? "" : p.source].filter(Boolean).join(", ");
      const words = visible(p.quote).split("\n").map((l) => lit(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
      out.push(quote([words, [from, mark ? `(${mark})` : ""].filter(Boolean).join(" ")].filter(Boolean).join("\n\n")));
      if (p.questions.length) out.push(p.questions.map((q) => `- [${q.done ? "x" : " "}] ${lit(q.text)}`).join("\n"));
      break;
    }
    case "impact": {
      const m = r.impact;
      if (!m) break;
      const figure = `${m.count.toLocaleString("en-US")}${m.of !== undefined ? ` of ${m.of.toLocaleString("en-US")}` : ""} ${lit(m.unit)}`;
      const facts = [m.source ? `Source: ${lit(m.source)}` : "", m.confidence !== undefined ? `Confidence ${m.confidence} of 5` : "", mark ? `(${mark})` : ""].filter(Boolean).join(". ");
      out.push(`**${figure}.** ${lit(m.who)}.${facts ? ` ${facts}${facts.endsWith(")") ? "" : "."}` : ""}`);
      if (body(r)) out.push(body(r));
      break;
    }
    case "options": {
      const t = r.options;
      if (!t) break;
      if (cap || mark) out.push(title("Options"));
      out.push(table(["Option", ...t.criteria.map(cell)], t.rows.map((x) => {
        const name = `${lit(x.key)}: ${lit(x.title)}`;
        return [x.key === t.chosen ? `**${name} (chosen)**` : name, ...t.criteria.map((_c, i) => cell(x.values[i] ?? ""))];
      })));
      break;
    }
    case "decision": {
      const d = decided.items.find((x) => x.r.id === r.id);
      const state = d?.state ?? r.decision?.state ?? "made";
      const m = r.decision;
      const tag = [state !== "made" ? state : "", mark].filter(Boolean).join(", ");
      out.push(lead(`**${["Decision", r.label ? lit(r.label) : ""].filter(Boolean).join(": ")}${tag ? ` (${tag})` : ""}:**`, body(r)));
      const verb = state === "proposed" ? "Proposed" : state === "rejected" ? "Rejected" : "Decided";
      const url = m?.url ? safeUrl(m.url) : null;
      const facts = [
        m?.by || m?.date ? `${verb}${m.by ? ` by ${lit(m.by)}` : ""}${m.date ? ` on ${m.date}` : ""}` : "",
        m?.source ? `Source: ${url && url[0] !== "#" ? link(m.source, url) : m.source}` : url && url[0] !== "#" ? `Source: ${link("link", url)}` : "",
        d?.replaces ? `Replaces: ${lit(recordTitle(d.replaces))}` : "",
        d?.replacedBy ? `Replaced by: ${lit(recordTitle(d.replacedBy))}` : "",
      ].filter(Boolean);
      if (facts.length) out.push(`${facts.join(". ")}.`);
      break;
    }
    case "figure": {
      const f = r.figure;
      if (!f) break;
      out.push(`${title(f.alt ? lit(f.alt) : "Figure")} (image file: \`${one(f.src).replace(/`/g, "")}\`)`);
      if (f.hotspots.length) out.push(f.hotspots.map((h, i) => `${i + 1}. ${lit(h.label)}`).join("\n"));
      break;
    }
    case "flow":
      out.push(title("Flow"));
      if (r.flow) out.push(flowSteps(r.flow).join("\n"));
      break;
    case "sequence":
      out.push(title("Sequence"));
      if (r.sequence) out.push(sequenceSteps(r.sequence).join("\n"));
      break;
    case "diagram": {
      out.push(title("Diagram"));
      const d = drawDiagram(r.mermaid ?? "");
      if (d.kind === "flow") out.push(flowSteps(d.flow).join("\n"));
      else if (d.kind === "sequence") out.push(sequenceSteps(d.seq).join("\n"));
      else if (r.mermaid) out.push(fenced("mermaid", visible(r.mermaid)));
      break;
    }
    case "timeline":
      out.push(title("Timeline"));
      if (r.timeline) out.push(r.timeline.rows.map((x) => `- **${lit(x.date)}** ${lit(x.label)}${x.text ? `: ${lit(x.text)}` : ""}`).join("\n"));
      break;
    case "chart": {
      const c = r.chart;
      out.push(title("Chart"));
      if (!c) break;
      const unit = c.unit ? ` (${lit(c.unit)})` : "";
      const head = [cell(c.x), `${cell(c.y)}${unit}`, ...(c.series ?? []).map((s) => `${cell(s.column)}${unit}`), ...(c.compare ? [cell(c.compare.label)] : []), ...(c.overlay ? [`${cell(c.overlay.label)}${c.overlay.unit ? ` (${lit(c.overlay.unit)})` : ""}`] : []), ...(c.n ? ["n"] : [])];
      out.push(table(head, c.rows.map((x) => [cell(x.label), num(x.value), ...(c.series ?? []).map((_s, i) => num(x.series?.[i])), ...(c.compare ? [num(x.compare)] : []), ...(c.overlay ? [num(x.overlay)] : []), ...(c.n ? [num(x.n)] : [])])));
      if (c.annotations?.length) out.push(c.annotations.map((a) => `- ${lit(a.label)}: ${lit(a.text)}`).join("\n"));
      const from = c.source ? doc.records.find((x) => x.id === c.source && x.visibility !== "hidden") : undefined;
      if (from) out.push(`Source: ${lit(recordTitle(from))}`);
      break;
    }
    case "schema": {
      out.push(title("Schema"));
      const CHANGE = { "+": "added", "-": "removed", "~": "changed", "": "" } as const;
      for (const t of r.schema?.tables ?? []) {
        out.push(`${lit(t.name)}${t.mark ? ` (${CHANGE[t.mark]})` : ""}`);
        out.push(table(["Column", "Type", "Notes", "Change"], t.cols.map((c) => [cell(c.name), cell(c.type), cell(colWords(c).join(", ")), cell(c.mark === "~" && c.was ? `changed, was ${[c.was.type, ...colWords(c.was)].join(" ")}` : CHANGE[c.mark])])));
      }
      break;
    }
    case "mock": {
      out.push(title("Mock"));
      const m = r.mock;
      if (!m) break;
      out.push(m.screens.map((s, i) => `${i + 1}. ${lit(screenLabel(s))}${s.id === m.start && m.screens.length > 1 ? " (opens here)" : ""}`).join("\n"));
      for (const t of m.traces) out.push(`Path ${lit(t.id)}:`, flowSteps(t.flow).join("\n"));
      break;
    }
    default: {
      const facts: string[] = [];
      if (r.type === "action" && r.action) facts.push(...[r.action.owner ? lit(r.action.owner) : "", r.action.due ? `due ${r.action.due}` : "", r.action.state].filter(Boolean));
      if (r.type === "assumption" && r.assumption) facts.push(r.assumption.state);
      if (r.type === "requirement" && r.requirement) facts.push(...[r.requirement.priority ?? "", r.requirement.state].filter(Boolean));
      if (r.type === "conflict" && r.conflict) facts.push(r.conflict.state);
      if (mark) facts.push(mark);
      const name = [TYPE_WORD[r.type] ?? "", r.label ? lit(r.label) : ""].filter(Boolean).join(": ");
      const words = name ? `**${name}${facts.length ? ` (${facts.join(", ")})` : ""}:**` : facts.length ? `*(${facts.join(", ")})*` : "";
      out.push(lead(words, body(r)));
      if (r.type === "conflict") {
        const sides = (r.between ?? []).map((id) => doc.records.find((x) => x.id === id && x.visibility !== "hidden")).filter((x): x is DocRecord => x !== undefined);
        if (sides.length === 2) out.push(`Between: ${sides.map((x) => `"${lit(recordTitle(x))}"`).join(" and ")}.`);
        if (r.conflict?.note) out.push(`How it stands: ${lit(r.conflict.note)}`);
      }
    }
  }
  const refs = refLinks(r.refs);
  if (refs) out.push(refs);
  return out.filter(Boolean).join("\n\n");
}

/** The doc as plain Markdown. Hidden records are left out; so are approval stamps, comments and record ids. */
export function exportMarkdown(doc: Doc, o: ExportOpts = {}): string {
  const notion = o.flavor === "notion";
  // Notion reads a <tag> in text as a block: bodies are escaped first, so the record keeps its words and the wrapping holds.
  // The toggle title is the record's own words, read before the escape (lit escapes it once).
  const titles = new Map(doc.records.map((r) => [r.id, recordTitle(r)]));
  if (notion) doc = { ...doc, records: doc.records.map((r) => ({ ...r, body: notionSafe(r.body) })) };
  const decided = decisionModel(doc);
  const out: string[] = [`# ${lit(doc.title) || "Untitled"}`];
  if (doc.ask) out.push(lit(doc.ask));
  const facts = [doc.status ? `Status: ${doc.status}` : "", doc.created ? `Created ${doc.created}` : "", doc.shared ? `Shared ${doc.shared}` : ""].filter(Boolean);
  if (facts.length) out.push(`*${facts.join(". ")}.*`);
  const known = new Set(doc.sections.map((s) => s.id));
  const groups = [...doc.sections.map((s) => ({ title: s.title, records: doc.records.filter((r) => r.section === s.id) })), { title: "", records: doc.records.filter((r) => !known.has(r.section)) }];
  for (const g of groups) {
    const shown = g.records.filter((r) => r.visibility !== "hidden");
    if (!shown.length) continue;
    if (g.title) out.push(`## ${lit(g.title)}`);
    for (const r of shown) { const md = recordMd(r, doc, o, decided); if (md) out.push(notion ? notionWrap(r, md, titles.get(r.id) ?? "") : md); }
  }
  return `${visible(out.join("\n\n"))}\n`;
}

export interface ExportCounts { sections: number; records: number; unreviewed: number; hidden: number }
export const exportCounts = (doc: Doc): ExportCounts => {
  const shown = doc.records.filter((r) => r.visibility !== "hidden");
  return { sections: doc.sections.filter((s) => shown.some((r) => r.section === s.id)).length, records: shown.length, unreviewed: shown.filter((r) => r.status !== "approved").length, hidden: doc.records.length - shown.length };
};

const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

/** `docto export <doc.md> [--md] [--out F] [--mark-pending] [--force]`. Markdown on stdout, or in --out; everything else on stderr. */
export function exportCmd(args: string[], io: { out?: (s: string) => void; err?: (s: string) => void; cwd?: string } = {}): number {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const err = io.err ?? ((s: string) => { process.stderr.write(s); });
  let file: string | undefined;
  let outArg: string | undefined;
  let markPending = false;
  let force = false;
  let flavor: Flavor | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--md") continue;
    if (a === "--flavor") {
      const v = args[++i];
      if (!v || !(FLAVORS as readonly string[]).includes(v)) { err(`--flavor takes ${FLAVORS.join(", ")}\n`); return 1; }
      flavor = v as Flavor;
      continue;
    }
    if (a === "--mark-pending") markPending = true;
    else if (a === "--force") force = true;
    else if (a === "--out" || a === "-o") {
      outArg = args[++i];
      if (!outArg) { err("--out needs a file\n"); return 1; }
    } else if (a.startsWith("-") && a.length > 1) { err(`unknown flag ${plainMsg(a).slice(0, 40)}\n`); return 1; }
    else if (file === undefined) file = a;
    else { err(`${CMD} export needs exactly one file\n`); return 1; }
  }
  if (!file) { err(`usage: ${CMD} export <doc.md> --md [--flavor notion] [--out FILE.md] [--mark-pending] [--force]\n`); return 1; }
  const path = io.cwd && !file.startsWith("/") ? `${io.cwd}/${file}` : file;
  const read = readRegular(path, LIMITS.docChars * 4);
  if (!read.ok) { err(`Cannot read ${plainMsg(file)}: ${read.error}\n`); return 1; }
  // Paths on the author's machine are taken out of the source before it is read, as share does: once a value is written
  // as Markdown its backslashes are doubled, and a \\host\share path would no longer be recognised.
  const pre = scrubLocalPaths(read.text);
  let { doc, errors } = parseDoc(pre.text, file);
  if (errors.length && pre.lines.length) {
    const plain = parseDoc(read.text, file);
    if (!plain.errors.length) { err(`Not exporting: ${plainMsg(file)} holds paths on this machine (line ${pre.lines.join(", ")}) that could not be taken out without breaking the doc. Replace them with a path inside the repo, a link, or words, then export again\n`); return 1; }
    ({ doc, errors } = plain);
  }
  if (errors.length) {
    for (const e of errors.slice(0, 20)) err(`${formatError(e)}\n`);
    err(`${plural(errors.length, "error")}, nothing exported\n`);
    return 1;
  }
  pre.found.forEach((f, i) => err(`warning: local path replaced in the export (doc line ${pre.lines[i]}): ${plainMsg(f)} became ${plainMsg(pre.replaced[i] as string)}\n`));
  // A figure whose image changed since it was approved is not reviewed, here as on the page (figure.ts).
  doc = asReviewed(doc, imageChangedIds(doc, path));
  // And once more on the Markdown, for anything the export itself put together.
  const scrub = scrubLocalPaths(exportMarkdown(doc, { markPending, ...(flavor ? { flavor } : {}) }));
  scrub.found.forEach((f, i) => err(`warning: local path replaced in the export (line ${scrub.lines[i]}): ${plainMsg(f)} became ${plainMsg(scrub.replaced[i] as string)}\n`));
  const c = exportCounts(doc);
  const said = `${plural(c.sections, "section")}, ${plural(c.records, "record")}${c.hidden ? `, ${plural(c.hidden, "hidden record")} left out` : ""}${c.unreviewed ? `, ${c.unreviewed.toLocaleString("en-US")} not reviewed (${markPending ? "marked" : "not marked: pass --mark-pending to say so in the text"})` : ""}`;
  if (outArg === undefined) {
    out(scrub.text);
    err(`Exported "${plainMsg(one(doc.title)).slice(0, 80)}" as ${flavor === "notion" ? "Notion-flavoured " : ""}Markdown: ${said}\n`);
    return 0;
  }
  const plan = planOut(outArg, {
    flag: "--out", ext: [".md", ".markdown", ".txt"], never: [{ dev: read.dev, ino: read.ino }], ...(io.cwd ? { cwd: io.cwd } : {}),
    // Only with --force, and never over a doc: a file with this tool's frontmatter and records is somebody's source.
    own: (path, size) => { if (!force || size > LIMITS.docChars * 4) return false; try { return !looksLikeDoc(readFileSync(path, "utf8")); } catch { return false; } },
    notOwn: force ? `--out is a ${NAME} doc, or cannot be read: not overwritten` : "--out is a file that is already there: not overwritten. Give another name, or pass --force to replace it (a doc is never replaced)",
  });
  if (!plan.ok) { err(`${plan.error}\n`); return 1; }
  const why = writeOut(plan, scrub.text);
  if (why) { err(`Could not write ${plainMsg(outArg)}: ${why}\n`); return 1; }
  out(`Wrote ${plainMsg(outArg)}\n`);
  err(`Exported "${plainMsg(one(doc.title)).slice(0, 80)}" as Markdown: ${said}\n`);
  return 0;
}
