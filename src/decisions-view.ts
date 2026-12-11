// Decision trail in the viewer: the "since this doc" strip, the dated trail, the "Why we chose this" view,
// and the chips a decision puts on itself and on the records it changes. Build-time HTML, all text escaped.
import { safeUrl } from "./url-policy.js";
import { REVIEW_LABELS, linkName, recordTitle, type DecisionState, type Doc, type DocRecord, type DocStatus, type SourceKind } from "./records.js";
import { decisionTitle, shortDate, type DecisionModel, type TrailItem } from "./decisions.js";
import { evidenceSourceLine, reviewCounts } from "./reader.js";
import { CMD } from "./brand.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const ICON_PATHS: Record<SourceKind | "flag", string> = {
  slack: "M6 2v12M10 2v12M2 6h12M2 10h12",
  ticket: "M2.5 5.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1.2a1.4 1.4 0 0 0 0 2.6v1.2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9.3a1.4 1.4 0 0 0 0-2.6zM9.5 5v6",
  notion: "M4 2.5h5.5L12 5v8.5H4zM6 7.5h4M6 10h4",
  verbal: "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z",
  meeting: "M5.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM1.5 13c0-2.2 1.8-3.5 4-3.5s4 1.3 4 3.5M11 7.2a1.8 1.8 0 1 0 0-3.6M11.5 9.6c1.8.2 3 1.4 3 3.4",
  email: "M2 3.5h12v9H2zM2.3 4l5.7 4.8L13.7 4",
  github: "M5 3.5a1.5 1.5 0 1 0 0 .01M5 5v6M5 12.5a1.5 1.5 0 1 0 0 .01M11 12.5a1.5 1.5 0 1 0 0 .01M11 11V7.5a2 2 0 0 0-2-2H7.5",
  doc: "M4 2.5h5.5L12 5v8.5H4zM9.5 2.5V5H12",
  recording: "M2 4.5h8v7H2zM10 7l4-2.5v7L10 9",
  flag: "M3.5 14V2.5M3.5 3h8L9.9 5.6l1.6 2.6h-8",
};
const icon = (k: SourceKind | "flag") =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON_PATHS[k]}"/></svg>`;

const SOURCE_LABELS: Record<SourceKind, string> = { slack: "Slack", ticket: "Ticket", notion: "Notion", verbal: "Verbal", meeting: "Meeting", email: "Email", github: "GitHub", doc: "Doc", recording: "Recording" };
const STATE_LABELS: Record<DecisionState, string> = { proposed: "Proposed", made: "Made", superseded: "Superseded", rejected: "Rejected" };
const STATE_VERB: Record<DecisionState, string> = { proposed: "proposed", made: "decided", superseded: "decided", rejected: "rejected" };
export const DOC_STATUS_LABELS: Record<DocStatus, string> = { researching: "Researching", decided: "Decided", built: "Built", shipped: "Shipped", archived: "Archived" };

/**
 * What a link is, in words, never its URL (P6): the ticket key when the path carries one ("CHK-431"), else the kind of page
 * ("Slack thread", "Notion page", "GitHub issue"), else the site's name (linkName). The URL itself lives in href and title.
 */
export function linkWords(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return "Link"; }
  const key = /(?:^|\/)([A-Z][A-Z0-9]*-\d+)(?=\/|$)/.exec(u.pathname);
  if (key) return key[1]!;
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  const is = (d: string) => h === d || h.endsWith(`.${d}`);
  if (is("slack.com")) return "Slack thread";
  if (is("notion.so") || is("notion.site")) return "Notion page";
  if (is("linear.app")) return "Linear issue";
  if (is("github.com")) return /\/pull\//.test(u.pathname) ? "GitHub pull request" : /\/issues\//.test(u.pathname) ? "GitHub issue" : /\/commit\//.test(u.pathname) ? "GitHub commit" : "GitHub";
  return linkName(url);
}

/** Source chip: the kind, or with a url the link in words ("Slack thread", "CHK-431"); the full URL is its href and title. */
export function sourceChip(r: DocRecord): string {
  const d = r.decision;
  if (!d?.source) return "";
  if (!d.url) return `<span class="src-chip src-${d.source}">${icon(d.source)}<span class="src-k">${SOURCE_LABELS[d.source]}</span></span>`;
  return `<a class="src-chip src-${d.source}" href="${esc(safeUrl(d.url) ?? "#")}" title="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${icon(d.source)}<span class="src-k">${esc(linkWords(d.url))}</span></a>`;
}

/** What kind of entry this is, before anything else: a proposal is not a decision, and must not read as one. */
export const decisionKind = (state: DecisionState) => (state === "proposed" ? "Proposed" : "Decision");
const kindChip = (s: DecisionState) => `<span class="tr-k${s === "proposed" ? " tr-k-proposed" : ""}">${decisionKind(s)}</span>`;

/** A decision's title without a date typed at its start ("2026-11-30 HEIC uploads..."): the list it is for says they have no date. */
const undatedTitle = (r: DocRecord) => decisionTitle(r).replace(/^\d{4}-\d{2}-\d{2}[\s:,.;\u2013\u2014-]*/, "") || decisionTitle(r);

const stateChip = (s: DecisionState) => `<span class="dstate dstate-${s}">${STATE_LABELS[s]}</span>`;

/** Who decided. The Why view says the verb ("Priya Rao decided"); the trail and the record give the name alone, the state is said once elsewhere. */
function who(t: TrailItem, verb = false): string {
  const by = t.r.decision?.by;
  if (!by) return "";
  return `<span class="tr-who">${esc(by)}${verb ? ` ${STATE_VERB[t.state]}` : ""}</span>`;
}

// Ids are "trail:<record id>" and "why:<record id>": the colon keeps them clear of the fixed ids (trail-h, why-btn).
/** Link to a decision: its trail row when it is dated, else the record. */
function decLink(target: DocRecord, text: string, prefix: "trail" | "why"): string {
  if (prefix === "why") return `<a href="#why:${esc(target.id)}" data-goto="why:${esc(target.id)}">${text}</a>`;
  if (target.decision?.date) return `<a href="#trail:${esc(target.id)}" data-goto="trail:${esc(target.id)}">${text}</a>`;
  return `<a href="#rec-${esc(target.id)}" data-jump="${esc(target.id)}">${text}</a>`;
}

/** Title line: a superseded decision is struck through with an arrow to its replacement. On the trail the title is the link to the record. */
function titleLine(t: TrailItem, prefix: "trail" | "why", tag = "p"): string {
  const plain = t.state === "superseded" ? `<s>${esc(decisionTitle(t.r))}</s>` : esc(decisionTitle(t.r));
  // The clamp sits on an inner span, so the link keeps its phone tap padding (a11y.ts) without showing a cut third line.
  const words = t.r.label ? plain : `<span class="tr-cl">${plain}</span>`;
  // R4-5 (P3): a title made from the first sentence is not a real title: regular weight, clamped to a line (two on a phone).
  const title = prefix === "trail" ? `<a class="tr-t-a${t.r.label ? "" : " tr-auto"}" href="#rec-${esc(t.r.id)}" data-jump="${esc(t.r.id)}">${words}</a>` : words;
  if (t.state !== "superseded") return `<${tag} class="tr-t">${title}</${tag}>`;
  const to = t.replacedBy
    ? `<span class="tr-to${t.replacedBy.label ? "" : " tr-auto"}"><span class="tr-arr" aria-hidden="true">→</span><span class="vh">replaced by</span>${decLink(t.replacedBy, t.replacedBy.label ? esc(t.replacedBy.label) : `<span class="tr-cl">${esc(decisionTitle(t.replacedBy))}</span>`, prefix)}</span>`
    : "";
  return `<${tag} class="tr-t">${title}${to}</${tag}>`;
}

/** A superseded trail row is the section's one-liner (R5-7): the struck title (the link to the record), "Superseded 6 Dec" and an arrow to the replacement's row. */
const trailSupLine = (m: DecisionModel, t: TrailItem) =>
  `<p class="tr-t tr-sup"><a class="tr-t-a${t.r.label ? "" : " tr-auto"}" href="#rec-${esc(t.r.id)}" data-jump="${esc(t.r.id)}"><s>${esc(decisionTitle(t.r))}</s></a>${supersededLineHtml(m, t.r)}</p>`;

/** "Replaces X" once the decision has taken effect; until then (a proposal, or one still pending review) it only would. */
const replacesLine = (t: TrailItem, prefix: "trail" | "why") =>
  t.replaces ? `<p class="tr-was${t.replacing ? "" : " tr-would"}">${t.replacing ? "Replaces" : t.r.status !== "approved" && t.state !== "proposed" && t.state !== "rejected" ? "Would replace, once approved:" : "Would replace"} ${decLink(t.replaces, esc(decisionTitle(t.replaces)), prefix)}</p>` : "";

/** A decision nobody has approved says so wherever it is listed. */
// Review state is the author's: a reader sees no "Not reviewed yet" chip (U2b).
const pendingChip = (t: TrailItem, author: boolean) => (!author || t.r.status === "approved" ? "" : `<span class="dstate dstate-pending">${REVIEW_LABELS[t.r.status]}</span>`);

/** The one value every entry shares, else undefined (an entry without one counts as different). */
function sharedOf<T>(xs: (T | undefined)[]): T | undefined {
  return xs.length && xs[0] !== undefined && xs.every((x) => x === xs[0]) ? xs[0] : undefined;
}
/** A source kind as a word inside a sentence: names keep their capital ("Slack"), the rest are lower case ("verbal"). */
const kindWord = (k: SourceKind) => (k === "slack" || k === "notion" || k === "github" ? SOURCE_LABELS[k] : SOURCE_LABELS[k].toLowerCase());

const dateCell = (iso: string, same = false) => `<time datetime="${esc(iso)}"${same ? ` class="tr-same"` : ""}><span class="tr-d">${shortDate(iso)}</span><span class="tr-y">${iso.slice(0, 4)}</span></time>`;

function evidenceOf(doc: Doc, id: string): DocRecord[] {
  return doc.records.filter((r) => r.type === "evidence" && r.for === id && r.visibility !== "hidden");
}

/** The dated trail, oldest first. Lives outside <main>. */
export function trailHtml(doc: Doc, m: DecisionModel, author = false): string {
  const opts = JSON.stringify(m.items.map((t) => ({ id: t.r.id, title: decisionTitle(t.r).slice(0, 70), date: t.r.decision?.date ?? "" })));
  // Rows under the marker: every dated entry after the baseline. With no doc date there is no "after", and every dated entry is the trail.
  const after = m.baseline ? m.dated.filter((t) => m.after(t.r.decision?.date as string)).length : m.dated.length;
  // Nothing dated after the doc: a reader gets no trail at all (no section, no outline entry, P23). The author keeps a bare
  // #trail, no heading, that holds only the "Log a decision" row the page script adds (author-client.ts auQuickLog).
  if (!after) return author ? `<section class="trail-sec trail-bare" id="trail" aria-label="Log a decision" data-decisions="${esc(opts)}"></section>` : "";
  const n = m.since.length;
  const base = m.baseline ? (m.baselineKind === "shared" ? "Doc shared" : "Doc created") : "";
  const rows: string[] = [];
  let baseDone = !base;
  // Rows under the marker: every dated entry after the baseline. Proposals sit there too, and are not counted as decisions.
  const below = m.dated.filter((t) => m.after(t.r.decision?.date as string)).length;
  const proposedBelow = m.dated.filter((t) => m.after(t.r.decision?.date as string) && t.state === "proposed").length;
  const baseNote = !below ? "Nothing is dated after this yet." : proposedBelow ? `Everything below is dated after this: ${below - proposedBelow} decided, ${proposedBelow} still proposed.` : "Everything below was decided after this.";
  // The decisions that change what the doc says: the `by` of each Changed chip. Their row says so in words, and its dot is filled.
  const changes = new Set([...m.changed.values()].map((c) => c.by));
  // R4-4 (P25): a decider (and source kind) every row shares is said once under the heading, and only differing rows print theirs.
  const byAll = sharedOf(m.dated.map((t) => t.r.decision?.by));
  const kindAll = byAll ? sharedOf(m.dated.map((t) => t.r.decision?.source)) : undefined;
  const allLine = byAll ? `<p class="tr-all">All decided by ${esc(byAll)}${kindAll ? `, ${kindWord(kindAll)}` : ""}</p>` : "";
  // A day is printed once per run of same-day rows: the later rows keep the date for screen readers, the rail runs on.
  let prevDate = "";
  const cell = (iso: string) => { const same = iso === prevDate; prevDate = iso; return dateCell(iso, same); };
  const baseRow = () => `<li class="tr tr-base">${cell(m.baseline as string)}<div class="tr-b"><p class="tr-t">${base}</p><p class="tr-meta">${baseNote}</p></div></li>`;
  for (const t of m.dated) {
    const date = t.r.decision?.date as string;
    if (!baseDone && m.after(date)) { rows.push(baseRow()); baseDone = true; }
    // One line per row: the title (the link to the record), then who, where, and a state word only where it differs from decided.
    const chg = changes.has(t.r.id);
    const src = kindAll && !t.r.decision?.url ? "" : sourceChip(t.r);
    // R5-7 (P2, P25): every state word sits under the title, in this meta line ("Proposed", "Rejected"); a superseded row says
    // its state once, on its one line (trailSupLine), and a replacing row leaves "Replaces ..." to its record and to that line.
    const meta = `${byAll ? "" : who(t)}${src}${t.state === "proposed" || t.state === "rejected" ? stateChip(t.state) : ""}${pendingChip(t, author)}${chg ? `<span class="tr-chg">Changes this doc</span>` : ""}`;
    rows.push(
      `<li class="tr${m.baseline && !m.after(date) ? " tr-before" : " tr-since"}" id="trail:${esc(t.r.id)}" data-decision="${esc(t.r.id)}" data-state="${t.state}"${t.replaces ? " data-replaces" : ""}${chg ? " data-changes" : ""}>` +
        `${cell(date)}<div class="tr-b">${t.state === "superseded" ? trailSupLine(m, t) : titleLine(t, "trail")}${t.replacing ? "" : replacesLine(t, "trail")}` +
        `${meta ? `<p class="tr-meta">${meta}</p>` : ""}</div></li>`,
    );
  }
  if (!baseDone) rows.push(baseRow());
  const nu = m.undated.length;
  const undated = nu
    ? `<div class="trail-undated"><p>${m.dated.length ? `${nu} more ${nu === 1 ? "decision has" : "decisions have"} no date, so ${nu === 1 ? "it is" : "they are"} not on the trail.` : `${nu === 1 ? "The one decision here has no date yet" : `None of the ${nu} decisions here has a date yet`}, so there is no trail to draw.`}` +
      `${author ? ` <span class="tu-hint">Date one to put it on the trail: ${CMD} set &lt;file&gt; &lt;id&gt; date=YYYY-MM-DD</span>` : ""}</p>` +
      `<details class="tu"><summary>Show the ${nu} undated</summary><ul>` +
      m.undated.map((t) => `<li>${t.state === "proposed" ? `<span class="tu-k">Proposed</span>` : ""}<a href="#rec-${esc(t.r.id)}" data-jump="${esc(t.r.id)}">${esc(undatedTitle(t.r))}</a></li>`).join("") +
      `</ul></details></div>`
    : "";
  const list = `<ol class="trail">${rows.join("")}</ol>`;
  return (
    `<section class="trail-sec" id="trail" aria-labelledby="trail-h"${author ? ` data-decisions="${esc(opts)}"` : ""}>` +
    // The count is said once, on the Doc shared row; no intro paragraph (P24).
    `<div class="sec-head"><h2 id="trail-h">${n ? "Decisions since this doc" : "Decision trail"}</h2></div>${allLine}` +
    `${list}${undated}</section>`
  );
}

/** Every decision with its reasoning, newest first. `md` renders a record body. */
export function whyHtml(doc: Doc, m: DecisionModel, md: (body: string) => string, back = false): string {
  if (!m.items.length) return "";
  const secTitle = new Map(doc.sections.map((s) => [s.id, s.title]));
  const items = m.newest.map((t) => {
    const d = t.r.decision;
    const ev = evidenceOf(doc, t.r.id);
    const evList = ev.length
      ? `<ul class="why-ev">${ev.map((e) => `<li><span class="why-ev-k">Evidence</span>${esc(recordTitle(e))}${evidenceSourceLine(e)}</li>`).join("")}</ul>`
      : "";
    return (
      `<li class="why-i" id="why:${esc(t.r.id)}" data-state="${t.state}">` +
      `<p class="why-top">${d?.date ? `<time datetime="${esc(d.date)}">${shortDate(d.date, true)}</time>` : `<span>No date</span>`}${kindChip(t.state)}${stateChip(t.state)}${pendingChip(t, back)}` +
      `<span class="why-in">${esc(secTitle.get(t.r.section) ?? t.r.section)}</span></p>` +
      `${replacesLine(t, "why")}${t.replacedBy ? `<p class="tr-was">Replaced by ${decLink(t.replacedBy, esc(decisionTitle(t.replacedBy)), "why")}</p>` : ""}` +
      `${t.r.label ? `<h3 class="tr-t">${esc(t.r.label)}</h3>` : ""}` +
      `<div class="body">${md(t.r.body)}</div>` +
      `<p class="tr-meta">${who(t, true)}${sourceChip(t.r)}<a class="tr-open" href="#rec-${esc(t.r.id)}" data-jump="${esc(t.r.id)}">Open record</a></p>${evList}</li>`
    );
  });
  return (
    // While Why is on, #doc is not drawn and this is the page's one main landmark (a hidden section is not in the tree, so the role costs nothing the rest of the time).
    `<section class="why-sec" id="why" role="main" aria-labelledby="why-h" hidden>` +
    `<div class="sec-head"><h2 id="why-h" tabindex="-1">Why we chose this</h2><span class="trail-n">${m.items.length} decision${m.items.length === 1 ? "" : "s"}, newest first</span>${back ? `<button type="button" class="btn why-back" id="why-back">Back to the doc</button>` : ""}</div>` +
    `<p class="trail-lede">Only the decisions, with their reasoning. Struck-through ones were later replaced.</p>` +
    `<ol class="why">${items.join("")}</ol></section>`
  );
}

/** The "Why we chose this" switch, or nothing when the doc has no decisions. */
export function whyButtonHtml(m: DecisionModel): string {
  return m.items.length ? `<button class="why-btn" id="why-btn" type="button" aria-pressed="false">Why we chose this<span class="why-c">${m.items.length}</span></button>` : "";
}

/** What the meta line says about the decisions made since the doc was shared: right plural, and "changes" agrees with its count. */
export function sinceText(since: number, changing: number): string {
  const head = `${since} decision${since === 1 ? "" : "s"} since`;
  if (!changing) return head;
  if (since === 1) return `${head}, and <b>it changes this doc</b>`;
  if (changing === since) return `${head}, <b>all change this doc</b>`;
  return `${head}, <b>${changing} of them ${changing === 1 ? "changes" : "change"} this doc</b>`;
}

/**
 * Under the title: the one meta line. Items in this order: `pend` (empty since wave 2: Review N in the top bar is the
 * one pending readout, reader.ts reviewButtonHtml), the lifecycle word, the date, "Approved by NAME, DAY"
 * (`approval`; the page now folds it into the status slot instead), the reading time (filled in by the page
 * script) and the link to the decisions made since. "Decided" is not said while any record is still pending.
 */
export function docMetaHtml(doc: Doc, m: DecisionModel, /** Unused since wave 2 (Review N is in the bar); kept so callers need not change. */ pend = "", /** "Approved by NAME, DAY" (approval.ts docApprovalLine), said once here instead of on every record. */ approval = "", /** The header's status slot (po-kit-view.ts statusLineHtml): drawn right under the meta row (R4-1). */ slot = ""): string {
  const row: string[] = [];
  if (pend) row.push(pend);
  const pending = reviewCounts(doc).unapproved;
  if (doc.status && !(doc.status === "decided" && pending)) row.push(`<span class="doc-status ds-${doc.status}" title="Where this doc is in its life"><i aria-hidden="true"></i>${DOC_STATUS_LABELS[doc.status]}</span>`);
  if (doc.shared) row.push(`<span class="doc-date">Shared ${shortDate(doc.shared, true)}</span>`);
  else if (doc.created) row.push(`<span class="doc-date">Created ${shortDate(doc.created, true)}</span>`);
  if (approval) row.push(`<span class="doc-appr">${esc(approval)}</span>`);
  const n = m.since.length;
  // `ask:` is one quiet line above the meta row, for every reader, hidden when the doc has none.
  const ask = doc.ask ? `<p class="doc-ask">${esc(doc.ask)}</p>` : "";
  if (!row.length && !n && !ask && !slot) return "";
  row.push(`<span class="meta-min" id="meta-min" hidden></span>`);
  if (n) {
    const latest = m.since[n - 1]?.r.decision?.date as string;
    const ch = m.changing ? ` ${m.changing} of them ${m.changing === 1 ? "changes" : "change"} what the doc says.` : "";
    // The trail under this link also lists what is only proposed: say how many, so the count here and the list agree.
    const props = m.dated.filter((t) => m.after(t.r.decision?.date as string) && t.state === "proposed" && !t.since).length;
    const pr = props ? ` ${props} more ${props === 1 ? "is" : "are"} still proposed.` : "";
    row.push(`<a class="dstrip" id="dstrip" href="#trail" data-goto="trail" title="${n} decision${n === 1 ? "" : "s"} since this doc. Latest ${shortDate(latest)}.${ch}${pr} See the trail.">${`<span class="ds-t">${sinceText(n, m.changing)}</span>`}</a>`);
  }
  return `<div class="doc-meta">${ask}<div class="meta">${row.join("")}</div>${slot}</div>\n`;
}

/** Chip for a record that a later decision superseded or pointed at. */
export function changedChip(m: DecisionModel, id: string): string {
  const c = m.changed.get(id);
  if (!c) return "";
  return `<a class="chg" href="#trail:${esc(c.by)}" data-goto="trail:${esc(c.by)}" title="A later decision changed this. Open it on the trail.">Changed ${shortDate(c.date)}</a>`;
}

/** What a decision record says it replaces, or is replaced by, as one item of its meta line. */
function relItem(t: TrailItem): string {
  const q = (x: DocRecord) => `\u201c${decLink(x, esc(decisionTitle(x)), "trail")}\u201d`;
  const was = t.replaces
    ? `<span class="dec-rel${t.replacing ? "" : " tr-would"}">${t.replacing ? "Replaces" : t.r.status !== "approved" && t.state !== "proposed" && t.state !== "rejected" ? "Would replace, once approved," : "Would replace"} ${q(t.replaces)}</span>`
    : "";
  const by = t.replacedBy ? `<span class="dec-rel">Replaced by ${q(t.replacedBy)}</span>` : "";
  return `${was}${by}`;
}

/**
 * A superseded decision rests as one line (R4-3; P4, P5): the struck title (the record's own .rtitle), then "Superseded 6 Dec"
 * and an arrow to the replacement, in its summary row; the old statement and its meta line fold under it.
 */
export function supersededLineHtml(m: DecisionModel, r: DocRecord): string {
  const t = m.items.find((x) => x.r === r);
  if (!t || t.state !== "superseded") return "";
  const day = t.replacedBy?.decision?.date ?? m.changed.get(r.id)?.date;
  const to = t.replacedBy ? `<span class="sup-to"><span class="tr-arr" aria-hidden="true">\u2192</span><span class="vh">replaced by </span>${decLink(t.replacedBy, esc(decisionTitle(t.replacedBy)), "trail")}</span>` : "";
  return `<span class="sup-w">Superseded${day ? ` ${shortDate(day)}` : ""}</span>${to}`;
}

/** The meta line under a decision record's statement (P2, P4): date, who, source, state, and what it replaces or what replaced it. One line of words, a dot between items. */
export function decisionMetaHtml(m: DecisionModel, r: DocRecord): string {
  const t = m.items.find((x) => x.r === r);
  if (!t) return "";
  const d = r.decision;
  const date = d?.date ? `<time datetime="${esc(d.date)}">${shortDate(d.date, true)}</time>` : "";
  // A proposed decision's record already carries its "Proposed" chip, and a superseded one's summary line says "Superseded" and
  // links its replacement (supersededLineHtml): the state and the replacement are drawn there, once.
  const sup = t.state === "superseded";
  const state = t.state === "proposed" || sup ? "" : stateChip(t.state);
  const rel = sup ? relItem({ ...t, replacedBy: undefined } as TrailItem) : relItem(t);
  if (!date && !d?.by && !d?.source && !state && !rel) return "";
  if (!date && !d?.by && !d?.source && t.state === "made" && !rel) return "";
  return `<div class="dec-meta"><p class="tr-meta">${date}${who(t)}${sourceChip(r)}${state}${rel}</p></div>`;
}

/** The decisions a record's own meta line already names (what it replaces, what replaced it): the rail does not say them again. */
export function decisionPartners(m: DecisionModel, r: DocRecord): DocRecord[] {
  const t = m.items.find((x) => x.r === r);
  return t ? [t.replaces, t.replacedBy].filter((x): x is DocRecord => !!x) : [];
}

export const TRAIL_CSS = `
/* The meta line: one flex row under the title, 14px graphite. Each item is on one line and carries its own separator dot, drawn in the gap before it, so a dot never ends a line; a dot that would start a line falls outside the clip and is not seen. */
.doc-meta{margin:0;padding:var(--s4) calc(var(--edge) + var(--comp) - var(--measure)) var(--s5) var(--edge)}
/* The check stamp in the status slot: one item that drops to its own line whole (R5-5); only when it alone is wider than the line (320) does it wrap inside, its days holding together. Past the check day the words say so, the warn colour only repeats it. */
.sl-p.doc-ver{white-space:normal;overflow-wrap:anywhere}
.doc-ver-due{color:var(--warn)}
.doc-ask{margin:0 0 var(--s3);font:500 var(--t2)/1.55 var(--serif);color:var(--graphite);max-width:var(--measure);overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--s4);margin:-12px -4px;padding:12px 4px;overflow:clip;font:500 var(--t2)/1.55 var(--serif);color:var(--graphite)}
.meta>*{position:relative;white-space:nowrap}
.meta>*+*::before{content:"\\00b7" / "";position:absolute;left:-10px;color:var(--graphite)}
.meta>[hidden]{display:none}
.doc-status{display:inline-flex;align-items:center;gap:6px;color:var(--ink);font-weight:600}
.doc-status i{width:8px;height:8px;border-radius:50%;background:var(--c)}
.ds-researching{--c:var(--graphite)}.ds-decided{--c:var(--accent)}.ds-built{--c:var(--graphite)}.ds-shipped{--c:var(--graphite)}
.ds-archived{--c:var(--graphite);color:var(--graphite)}.ds-archived i{background:transparent;border:1.5px solid var(--c)}
.doc-date,.doc-appr{color:var(--graphite)}
.why-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin-left:auto;padding:0 14px;border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);cursor:pointer}
.why-btn:hover,.why-btn[aria-pressed="true"]{background:var(--ink);color:var(--paper)}
.why-c{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 6px;border-radius:var(--round);background:var(--k-decision);color:var(--paper);font:700 var(--t1)/1 var(--sans);font-variant-numeric:lining-nums}
.dstrip{display:inline-flex;align-items:center;min-height:32px;color:var(--graphite);text-decoration:underline;text-decoration-color:var(--hair);text-underline-offset:.2em}
.dstrip::after{content:"";position:absolute;inset:-6px -2px}
.dstrip:hover{color:var(--ink);text-decoration-color:var(--ink)}
.dstrip b{color:var(--ink);font-weight:600}
main.has-trail{padding-bottom:40px}
.trail-sec,.why-sec{margin:0;padding:0 var(--edge) 96px;scroll-margin-top:calc(var(--bar-h,56px) + var(--s4))}
.trail-sec>.sec-head,.why-sec>.sec-head{justify-content:flex-start;align-items:baseline}
/* The author's bare trail: only the "Log a decision" row, under the last section, no heading. */
.trail-sec.trail-bare{padding-top:var(--s4);padding-bottom:48px;counter-increment:none}
.trail-n{font:500 var(--t2)/1.3 var(--sans);color:var(--graphite)}
.trail-lede{max-width:84ch;margin-top:6px;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.trail{margin:22px 0 0;max-width:calc(var(--measure) + 70px)}
.tr{display:grid;grid-template-columns:56px minmax(0,1fr);gap:14px;padding-bottom:24px;scroll-margin-top:60px}
.tr>time{font:700 var(--t2)/1.3 var(--sans);font-variant-numeric:tabular-nums lining-nums;color:var(--graphite);text-align:right;padding-top:2px;white-space:nowrap}
.tr-y{display:block;font-weight:500;font-size:var(--t1)}
.tr>time.tr-same>*{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.tr-all{margin:6px 0 0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.tr-b{position:relative;padding-left:28px;min-width:0}
/* R4-8 (P3): one dot code, shared with the timeline. Filled = holds now (a made decision); hollow = no longer holds or not
   yet (superseded, rejected, proposed), and each of those rows says its word. No fill by position or by what a row changes. */
.tr-b::before{content:"";position:absolute;left:0;top:5px;width:13px;height:13px;border-radius:50%;background:var(--ink);border:2px solid var(--ink);z-index:1}
.tr:is([data-state="superseded"],[data-state="rejected"],[data-state="proposed"]) .tr-b::before{background:var(--paper)}
.tr[data-state="superseded"] .tr-b::before{border-color:var(--graphite)}
.tr-b::after{content:"";position:absolute;left:5.5px;top:20px;bottom:-30px;border-left:2px solid var(--hair)}
.tr:last-child .tr-b::after{display:none}
.tr[data-state="rejected"] .tr-b::before{border-color:var(--red)}
/* One hollow stroke (R6-4): proposed is told by its word, not a thinner ring. */
.tr[data-state="proposed"] .tr-b::before{border-color:var(--graphite)}
.tr-base .tr-b::before{border-radius:var(--r);border-color:var(--graphite);background:var(--graphite)}
.tr-base .tr-t{font:600 var(--t2)/1.5 var(--sans);color:var(--graphite)}
.tr-base .tr-meta{margin-top:0}
.tr-t{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;margin:0;font:600 var(--t3)/1.4 var(--serif)}
.tr-t s{color:var(--graphite);font-weight:400;text-decoration-color:var(--graphite);text-decoration-thickness:1.5px}
.tr-t a{color:var(--ink)}
.tr-t-a{text-decoration:underline;text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent);text-underline-offset:.2em}
.tr-t-a:hover{text-decoration-color:var(--ink)}
.tr-t-a s{text-decoration-color:var(--graphite)}
.tr-to.tr-auto a,.tr-t-a.tr-auto{font-weight:400}
.tr-auto .tr-cl{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;line-clamp:1;overflow:hidden}
.tr-chg{color:var(--ink);font-weight:600}
/* A trail row's meta is one line of words: a dot between items, drawn before each, never at a line's end. */
/* Same trick as the meta line under the title: each item draws its dot in the gap before it, and the row clips on its left, so a dot never starts or ends a line. */
.tr-b>.tr-meta{gap:2px 18px;margin:-1px -4px -9px;padding:9px 4px;overflow:clip}
.tr-b>.tr-meta>*{position:relative}
.tr-base .tr-b>.tr-meta{margin-top:-9px}
.tr-b>.tr-meta>*+*::before{content:"\\00b7" / "";position:absolute;left:-12px;color:var(--graphite)}
/* R5-7: a superseded row is one line, as in its section: struck title (cut first), "Superseded 6 Dec", arrow and replacement (cut with an ellipsis). Two lines on a phone. */
.tr-t.tr-sup{flex-wrap:nowrap;gap:2px 10px}
.tr-sup>.tr-t-a{flex:0 0 auto;min-width:0;max-width:45%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.tr-sup>.sup-w,.tr-sup>.sup-to{color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
/* The rail's hollow dot already marks a proposal: its meta word has no second dot (R4-8, R5-6). */
.tr .tr-meta .dstate-proposed::before{content:none}
@media (max-width:699px){.tr-t.tr-sup{flex-wrap:wrap}.tr-sup>.tr-t-a{max-width:100%}.tr-sup>.sup-to{flex:1 0 100%}.tr-sup>.sup-to>a{display:inline-block;padding:4px 0;min-height:44px;box-sizing:border-box}}
.tr-to{display:inline-flex;align-items:baseline;gap:8px;min-width:0;font:500 var(--t2)/1.4 var(--sans)}
.tr-arr{flex:none;color:var(--ink);font:700 var(--t3)/1 var(--sans)}
.tr-was{margin:0 0 2px;color:var(--ink);font:600 var(--t2)/1.4 var(--sans)}
.tr-b>.tr-was{margin:4px 0 0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans);letter-spacing:0}
.tr-was a{color:inherit;font-weight:500}
.tr-meta{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:8px 0 0;color:var(--graphite);font:500 var(--t2)/1.3 var(--sans)}
.tr-meta>time{font-weight:700;font-variant-numeric:lining-nums}
.tr-who{display:inline-flex;align-items:center;gap:7px}
.src-chip{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:26px;max-width:100%;padding:2px 10px;border:1px solid var(--hair);border-radius:var(--round);color:var(--ink);font:500 var(--t2)/1.2 var(--sans);text-decoration:none}
a.src-chip:hover{border-color:var(--ink)}
a.src-chip::after,.chg::after,.tr-open::after{content:"";position:absolute;inset:-9px 0}
.src-chip svg{width:14px;height:14px;flex:none;color:var(--graphite)}
.src-k{flex:none;color:var(--graphite);font:600 var(--t2)/1 var(--sans);white-space:nowrap;overflow-wrap:normal}
.dstate{white-space:nowrap;display:inline-flex;align-items:center;min-height:22px;padding:2px 8px;border:1px solid var(--graphite);border-radius:var(--round);color:var(--graphite);font:600 var(--t2)/1.2 var(--sans)}
.dstate-made{border-color:var(--k-evidence);color:var(--k-evidence)}
.dstate-superseded{border-color:var(--ink);color:var(--ink)}
.dstate-rejected{border-color:var(--red);color:var(--red)}
.dstate-proposed{border-style:dashed}
.dstate-pending{border-style:dashed;border-color:var(--ink);color:var(--ink)}
.tr-would{color:var(--graphite)}
.tr-ev{white-space:nowrap}
.tr-open{position:relative;color:var(--blue);font-weight:700;white-space:nowrap}
.trail-undated{max-width:65ch;margin:10px 0 0;color:var(--graphite);font:500 var(--t2)/1.5 var(--sans)}
.trail-undated p{margin:0}
.tu-hint{display:block;color:var(--ink)}
.tu>summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;color:var(--blue);font:700 var(--t2)/1 var(--sans)}
.tu ul{display:grid;gap:6px;margin:0 0 8px;padding-left:14px;border-left:1px solid var(--hair)}
.tu li{color:var(--ink)}
.tu a{color:var(--ink)}
.tu-k,.tr-k{display:inline-block;margin-right:8px;color:var(--graphite);font:600 var(--t2)/1.4 var(--sans)}
.tr-b>.tr-k{display:block;margin:2px 0 0}
.tr-k-proposed,.tu-k{padding:0 6px;border:1px dashed var(--ink);border-radius:var(--r);color:var(--ink)}
/* On the trail Proposed is a plain word above the title: 14px sentence case, no box, no tracking (P2). */
.tr-b>.tr-k-proposed{display:block;margin:0 0 2px;padding:0;border:0;color:var(--graphite);font:600 var(--t2)/1.4 var(--sans)}
.tr.flash .tr-b,.why-i.flash{background:var(--blue-tint);transition:background-color .6s}
/* "Changed 5 Dec": plain 14px graphite words, a link to the trail row, 44px tall to press (P2, P18). */
.chg{position:relative;display:inline-flex;align-items:center;min-height:44px;padding:0;border:0;border-radius:0;color:var(--graphite);font:500 var(--t2)/1.55 var(--sans);text-decoration:underline;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent);text-underline-offset:.2em;white-space:nowrap}
.chg:hover{color:var(--ink);text-decoration-color:var(--ink)}
/* In a record's label row the link keeps the row's height: its 44px target is drawn by ::after instead (P18). */
.slug>.chg{min-height:0}
.slug>.chg::after{inset:-11px 0}
/* Under the statement: one 14px graphite line, a dot before each item, clipped on the left so a dot never starts a line. A long replaces item wraps on its own. */
.dec-meta{margin:6px 0 0}
.dec-meta .tr-meta{gap:2px 18px;margin:-9px -4px;padding:9px 4px;overflow:clip;font-family:var(--serif)}
.dec-meta .tr-meta>*{position:relative}
.dec-meta .tr-meta>*+*::before{content:"\\00b7" / "";position:absolute;left:-12px;color:var(--graphite)}
.dec-meta .tr-meta>time{font-weight:500}
.dec-rel{min-width:0;overflow-wrap:anywhere}
.dec-rel a{color:inherit}
.rec[data-dstate="superseded"]>summary .rtitle{text-decoration:line-through;text-decoration-color:var(--graphite);text-decoration-thickness:1px;color:var(--graphite)}
/* R5-10 (P1, P11): a reader who opens it chose to read the old statement: graphite, not struck. The struck title already says it no longer holds. */
.rec[data-dstate="superseded"]>.rbody>.body{color:var(--graphite)}
/* R4-3: the superseded decision's one line. Title, "Superseded 6 Dec" and the arrow to its replacement on one row, each cut
   with an ellipsis rather than wrapped; the shared disclosure chevron (reader.ts) at its start; the old body folds under it. */
.rec[data-dstate="superseded"]>summary{flex-wrap:nowrap;gap:0 var(--s3);min-height:44px;max-width:var(--measure);padding-right:0;color:var(--graphite);font:500 var(--t2)/1.4 var(--sans)}
.rec[data-dstate="superseded"]>summary::after{content:none}
.rec[data-dstate="superseded"]>summary::before{content:"";flex:none;display:inline-block;box-sizing:border-box;width:7px;height:7px;margin:0 2px 0 2px;border:solid currentColor;border-width:0 1.5px 1.5px 0;color:var(--graphite);transform:rotate(-45deg);transition:transform 120ms var(--ease)}
.rec[data-dstate="superseded"][open]>summary::before{transform:rotate(45deg)}
.rec[data-dstate="superseded"]>summary>.slug{display:none}
.rec[data-dstate="superseded"]>summary .rtitle,.rec[data-dstate="superseded"]:not([open])>summary .rtitle{display:block;flex:0 0 auto;max-width:45%;order:0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 var(--t2)/1.4 var(--sans);-webkit-line-clamp:unset}
.rec[data-dstate="superseded"][open]>summary .rtitle.auto{display:block}
.sup-w{flex:none;white-space:nowrap}
.sup-to{display:flex;align-items:baseline;gap:6px;flex:0 1 auto;min-width:0}
.sup-to>a{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--graphite)}
.sup-to>a:hover{color:var(--ink)}
/* On a phone the replacement gets its own line under the title, so it is not cut to one letter. */
@media (max-width:699px){.rec[data-dstate="superseded"]>summary{flex-wrap:wrap;row-gap:0}.sup-to{flex:1 0 100%;padding-left:calc(11px + var(--s3))}}
@media (prefers-reduced-motion:reduce){.rec[data-dstate="superseded"]>summary::before{transition:none}}
.rec[data-dstate="rejected"]>summary .rtitle{color:var(--graphite)}
.why{margin:22px 0 0;max-width:860px;display:grid;grid-template-columns:minmax(0,1fr);gap:0}
.why-i{min-width:0;overflow-wrap:anywhere;padding:16px 0 18px;border-top:1px solid var(--hair);scroll-margin-top:60px}
.why-i:first-child{border-top:0;padding-top:0}
.why-top{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:0 0 6px;color:var(--graphite);font:700 var(--t2)/1.3 var(--sans);font-variant-numeric:lining-nums}
.why-in{font-weight:500}
.why-in::before{content:"in ";}
.why-i h3.tr-t{font-size:var(--t4);line-height:1.25;margin:0 0 4px}
.why-i .body{max-width:65ch}
.why-i .body>:first-child{margin-top:0}
.why-i .body p{margin:.6em 0 0}
.why-i[data-state="superseded"] .body,.why-i[data-state="rejected"] .body{color:var(--graphite)}
.why-i[data-state="superseded"] h3{text-decoration:line-through;text-decoration-color:var(--graphite);text-decoration-thickness:1px}.why-i[data-state="superseded"] .body{color:var(--graphite)}
.why-ev{display:grid;gap:4px;margin:10px 0 0;padding-left:12px;border-left:1px solid var(--ink);max-width:65ch;font:500 var(--t2)/1.45 var(--sans)}
.why-ev-k,.why-ev-s{margin-right:8px;color:var(--graphite);font-size:var(--t2);font-weight:600}
.why-ev-k{font-weight:700}
body.view-why #doc,body.view-why #trail,body.view-why #dstrip{display:none}
@media (max-width:699px){
.why-btn{margin-left:0}
.tr{grid-template-columns:44px minmax(0,1fr);gap:10px}
.tr-b{padding-left:24px}
.tr-auto .tr-cl{-webkit-line-clamp:2;line-clamp:2}
.trail-sec>.sec-head,.why-sec>.sec-head{flex-direction:column;align-items:flex-start;gap:4px}
}
@media print{.tr-auto .tr-cl{display:inline;-webkit-line-clamp:none;line-clamp:none;overflow:visible}}
@media print{.why-btn,.dstrip .go,.tr-open{display:none}.why-sec[hidden]{display:none!important}}
/* A decision row says its state, who and where in plain words: no outlined pill, no avatar. A pink dot marks decided or proposed (its meaning); a pending decision keeps its dashed amber tag (the approval wall). */
.tr-meta .dstate,.why-top .dstate{min-height:0;padding:0;border:0;border-radius:0;color:var(--graphite);font:500 var(--t2)/1.3 var(--serif)}
.tr-meta .dstate-made::before,.tr-meta .dstate-proposed::before,.why-top .dstate-made::before,.why-top .dstate-proposed::before{content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:var(--accent);vertical-align:.05em}
.tr-meta .dstate-proposed::before{background:transparent;border:1.5px solid var(--accent);width:6px;height:6px}
.tr-meta .dstate-pending,.why-top .dstate-pending{padding:0 8px;border:1px dashed var(--warn);border-radius:var(--r);color:var(--warn);font-weight:600}
.tr-meta .src-chip{min-height:0;padding:0;border:0;border-radius:0;color:var(--graphite);font:500 var(--t2)/1.3 var(--serif)}
.tr-meta .src-chip svg{display:none}
.tr-meta .src-k{color:inherit;font:inherit}
.tr-meta a.src-chip{text-decoration:underline;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent);text-underline-offset:.2em}
.tr-meta a.src-chip:hover{color:var(--ink)}
.tr-who{gap:0}
/* On the record the 2px pink rule already marks decided: the state word takes the plain separator dot, not the pink one. */
.dec-meta .tr-meta>.dstate::before{content:"\\00b7" / "";position:absolute;left:-12px;width:auto;height:auto;margin:0;border:0;border-radius:0;background:none;color:var(--graphite)}
.dec-meta .tr-meta>.dstate:first-child::before{content:none}
`;

/** Page script. Uses main, findRec, flashRecord, say and reducedMotion from the scripts before it. */
export const TRAIL_SCRIPT = `
const whySec=document.getElementById("why"),whyBtn=document.getElementById("why-btn");
function whyOn(){return document.body.classList.contains("view-why");}
function setWhy(on,keepHash){
  if(!whySec)return;
  document.body.classList.toggle("view-why",on);
  whySec.hidden=!on;
  // The skip link goes to what is on screen.
  const skipA=document.querySelector("a.skip");if(skipA)skipA.setAttribute("href",on?"#why":"#doc");
  if(whyBtn){whyBtn.setAttribute("aria-pressed",String(on));whyBtn.firstChild.textContent=on?"Back to the doc":"Why we chose this";}
  // replaceState does not fire hashchange, so nothing is redrawn under the reader.
  if(!keepHash){if(typeof navWrite==="function")navWrite(false);else history.replaceState(null,"",on?"#view=why":location.pathname+location.search);}
}
function trailSync(){setWhy(/(^|[#&])view=why(&|$)/.test(location.hash),true);}
function trailGo(id,quiet){
  const el=document.getElementById(id);if(!el)return;
  if(whyOn()&&!el.closest("#why"))setWhy(false);
  if(!quiet&&typeof navTarget==="function")navTarget("t",id);
  el.scrollIntoView({behavior:reducedMotion()?"auto":"smooth",block:id==="trail"?"start":"center"});
  // Focus goes where the page went, so the next Tab starts inside the trail and a screen reader says where it landed.
  if(!el.matches("a,button,summary,input,select,textarea,[tabindex]"))el.setAttribute("tabindex","-1");
  el.focus({preventScroll:true});
  if(id==="trail")return;
  el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash");
  setTimeout(()=>el.classList.remove("flash"),1800);
}
// The view swaps the whole page, so focus and a spoken note go with it: to the heading on the way in, to the doc on the way out.
function whyLand(on){
  if(on){const h=document.getElementById("why-h");if(h)h.focus({preventScroll:true});say("Showing why we chose this");}
  else{main.setAttribute("tabindex","-1");main.focus({preventScroll:true});say("Back to the doc");}
}
if(whyBtn)whyBtn.addEventListener("click",()=>{const on=!whyOn();setWhy(on);scrollTo({top:0});whyLand(on);});
const whyBack=document.getElementById("why-back");
if(whyBack)whyBack.addEventListener("click",()=>{setWhy(false);scrollTo({top:0});whyLand(false);});
document.addEventListener("click",(e)=>{
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey)return;
  const g=e.target.closest("a[data-goto]");
  if(g){e.preventDefault();trailGo(g.dataset.goto);return;}
  const j=e.target.closest("#trail a[data-jump],#why a[data-jump],#chlog a[data-jump],.dec-meta a[data-jump]");
  if(j){e.preventDefault();if(whyOn())setWhy(false);flashRecord(j.dataset.jump,j);return;}
  const b=e.target.closest("#why .body a[href^='#']");
  if(b){e.preventDefault();let id=null;try{id=decodeURIComponent(b.getAttribute("href").slice(1));}catch(_){}
    if(id===null)return;setWhy(false);flashRecord(id,b);}
});
`;
