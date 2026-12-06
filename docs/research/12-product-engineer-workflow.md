# 12 Product-engineer workflow: what SupDoc must do for a customer-problem doc

Names: SupDoc, then loupe, now Doctopus (2026-12-06).

Renamed from SupDoc to loupe on 2026-12-06.

Date: 2026-12-06. Source: Blake's two dictated briefs. Tags: [verified] checked in the repo this session, [new] not built.

## The workflow Blake described
1. **Problem in.** A customer says what hurts (a conversation, a few key points, linked Slack messages).
2. **Impact research.** How many other customers hit this, how many gain if we fix it, the data behind that.
3. **Technical audit.** What the current system does today, internal audit, then external research where there is no existing practice.
4. **Options.** The rough solutions and the changes each would make.
5. **Mock-up.** If a front end is involved, a playable mock someone can click, with the data path visible.
6. **Readers engage.** Comment on any paragraph or any element of a chart, graph or diagram. Ask a question and the author's own AI explains it from the research that is not on the page. Pictures and screenshots where they help.

## Gap map against what exists
| Need | Today | Gap |
|---|---|---|
| Typed doc with lenses and depth | [verified] claim, evidence, decision, risk, term, goal, summary, chart, diagram, flow, sequence, timeline, mock | none |
| Playable mock plus data trace | [verified] `mock` with screens and traces, Chrome-checked | Safari and Firefox unchecked |
| Highlight text, comment, ask | [verified] highlight to ask, comments, author replies | author-side AI explain is opt-in `claude -p`; no tokens by default |
| Link to code, conversations, docs, Slack | [verified] typed `refs` github, notion, slack | [new] file:line code refs, conversation and local-doc refs, a refs picker, link checking |
| Comment on a chart, node, edge, message, timeline row | text only | [new] element-level anchors for charts, flow nodes, sequence messages, timeline rows |
| Pictures and screenshots | mock allows base64 images only | [new] `figure` record (image file, caption, alt, optional hotspots) |
| Customer problem as the start | none | [new] `problem` record and a start template |
| Impact numbers | `chart` with `source=` | [new] `impact` record (who is affected, how many, source), feeding a chart |
| Options and trade-offs | decision records only | [new] `options` record: 2 to 4 options on shared criteria, one marked chosen |
| Guided start | `supdoc new` only | [new] interview that produces the skeleton |
| Editing words and adding records in the browser | toolbar sets attributes, moves, adds visuals | [new] inline text edit, record picker, undo |

## Proposed slices (one writer each, critic and QA after each)
1. **Inline editor.** Edit record text in place, add any record type from a picker, delete, undo. Same `runOp` core, same dry-run diff.
2. **Start template and interview.** `supdoc new --template problem` and a browser "New doc" screen that asks the five questions and writes a skeleton with `problem`, `impact`, `options`, `risk` and `decision` records pending.
3. **New records.** `problem`, `impact`, `options`, `figure` (image files copied next to the doc, size and type limits, alt text required), with lint, CLI, instruct and toolbar support.
4. **Refs 2.** `code` refs (`path:line` plus commit sha, optional GitHub permalink), `convo` refs, local doc refs, a link check in `supdoc check`, and a refs picker in the editor.
5. **Element comments.** Anchor a comment to a node, edge, bar, message or row. Highlight element on hover, comment dot, thread in the side panel.
6. **Author AI explain.** One "explain this" button for the author on a comment, using background records plus the cited sources, opt-in, shows cost, always lands as a pending reply.
7. **Import sources.** Point at files, folders or transcripts and the author's `claude -p` drafts pending claims and evidence.

Order is by what a first real doc needs: 1, 3, 2, 4, then 5 to 7. The booking-reliability dogfood (running now, in `/Users/blakedoyle/supdoc-docs/`) may reorder this.

## Open questions for Blake
- Slack and conversation links: store a URL only, or also a saved excerpt so the doc still reads when the link dies? Excerpts may hold private text and then need the same privacy rules as the doc.
- Images: copy files next to the doc (simple, diffable) or embed as base64 in the HTML (single file, heavy)? Recommendation: copy next to the doc and embed at build.
- Who counts as a reader for comment threads once the doc is shared beyond one machine (needs the hosted viewer and auth from the PLAN)?

## Blake's answers (2026-12-06)
- **Readers:** internal only, anyone in the company: developers and managers who comment, agree or disagree on the technical plan, product managers, marketing. Never a customer. So every doc needs a technical view and a plain view of the same facts (the PO and Engineer lenses, kept as first-class).
- **Lifespan:** a doc lives forever. Today it sits in Notion, gets comments during research, then is read back later to learn why a decision was made. So the decision trail is the long-term value: dated decisions, who decided, what was rejected, what superseded what, and a visible status once the feature ships.
- **Start:** a customer problem arrives as a Slack thread, an email, or meeting notes, often a few key points. The author asks follow-up questions and the feature takes shape from there. Docs used to start blank, and now the problem intake is the beginning.

### What this changes in the plan
1. **Decision log is a headline feature.** Decisions get `date`, `decided_by`, `state` (proposed, made, superseded, rejected; the attribute is `state=`, the review `status` stays separate), `supersedes`, evidence, and a "Why we chose this" view across the whole doc. Friction items 4 and 5 from the booking dogfood (decisions cannot carry evidence or a date, no conflict record) move to the front.
2. **Doc lifecycle.** A doc status (researching, decided, built, shipped, archived) shown at the top, and a "Revisit" view for someone reading back months later: what was decided, what was later changed, what was never built.
3. **Intake as the first step.** A `problem` record that holds the pasted Slack thread, email or meeting notes as a saved excerpt plus link, and a short list of follow-up questions the author must answer (who, how many, what happens today, what would good look like). Excerpts stay inside the internal doc.
4. **A library, not just one doc.** Search across all docs, filter by status, feature and decision, so people find the old reasoning. This pulls the hosted internal viewer and sign-in forward from "later".
5. **Two reading levels per fact.** Keep lens and depth, and fix the Summary view so a PM can finish a doc in about five minutes (lead per section, evidence as a count).

Open questions that remain: where the shared viewer lives (company server, or a static site per doc), how people sign in, and whether comments should sync back to Slack or Notion.

## More from Blake (2026-12-06, later)
- **A doc is only one part of the story.** After it, tickets are made and work starts, and further decisions get made as questions come up. They live in Slack threads, tickets, Notion, or were verbal. The doc needs to stay current without a heavy edit each time.
- **Too word-heavy.** He wants it far more visual and easy to take in. Flows and charts in current tools look plain and boring. He wants interactivity and a nicer-looking platform than Notion allows.

### What this adds
1. **Decisions since** (quick-log): add a decision in under 30 seconds from a pasted Slack, ticket or Notion link or a typed verbal note: date, who decided, and the earlier claim or decision it changes. It lands on the dated decision trail with a source chip, and a superseded decision is struck through with an arrow to its replacement. A drift nudge when a new decision contradicts a claim still shown as current.
2. **Linked tickets.** A `ticket` ref kind (Linear, Jira, GitHub issue) with status shown inline, so the doc shows what was built from it. Read-only, link and status only.
3. **Visual-first rendering.** Diagram or chart first, text collapsed behind it. Animated step-through playback for flows and sequences, hover-to-trace paths, annotated and comparison charts, icons per record type, and a calmer, richer visual design than the current plain SVG.
4. **Word budget lint.** Warn on a section whose visible text at Summary depth exceeds a limit and has no visual, so authors are pushed toward diagrams.

## Direction chosen (2026-12-06): concept A is the reader view, concept B is the authoring flow
Concepts live outside the repo in the session scratchpad (A document-first, B guided workflow, C evidence map). Blake likes A and B. From C keep only the confidence ring and the Contradictions panel; the map itself is a later tab.

### Slice order (one Fable builder each, critic after each, merge and push after each)
1. **Decision trail.** Decisions get `date`, `decided_by`, `state` (proposed, made, superseded, rejected; built as `state=`, not `status=`, because every record already has a review `status`), `supersedes`, and may carry evidence. A `conflict` record (`--between a,b`). Doc `status` lifecycle in frontmatter. Viewer: a "Decisions since this doc" strip and dated trail with source chips (slack, ticket, notion, verbal), a superseded decision struck through with an arrow to its replacement, and a quick-log in author mode.
2. **New records.** `problem` (quote, source chip, saved excerpt), `impact`, `options` (shared criteria, chosen marked), `figure` (image copied next to the doc, alt required), `ticket` refs with status shown inline.
3. **Reader view per A.** Visual first with the paragraph collapsed to a one-line teaser and word count, a live "showing N of M blocks, about X min" line, step-through playback on flows and sequences, annotated and comparison charts, element-level comments (bars, nodes, messages, rows), confidence ring and a Contradictions panel.
4. **Guided authoring per B.** A browser "New doc" interview and an 8-step rail (Problem, Impact, Audit, Research, Options, Mock, Decide, Share) with 3 to 5 guiding questions per step, "what good looks like", a source drop-zone, gaps shown as visible "Not yet researched" blocks, completeness meter, live preview, and an opt-in "draft with my AI" button showing cost first.
5. **Inline editor.** Edit text in place, record picker, delete, undo.
6. **Library and sharing.** Search across docs, filters by status and decision, internal hosted viewer and sign-in. *(Built 2026-12-07 without the hosted viewer and sign-in: static files and a local read-only server. Why: docs/PLAN.md, "Library and sharing".)*

Skipped for now: the Today / With option B scenario switch (needs a model of alternatives per figure).
