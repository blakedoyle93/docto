# 12 Product-engineer workflow: what SupDoc must do for a customer-problem doc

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
