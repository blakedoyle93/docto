# Doctopus: MVP plan (personal use)

Status: draft for approval. Date: 2026-12-05. Research: `../../docs/research/2026-12-05-doc-tool/` (01 to 04; 05 costs pending).
Tags: **[confirmed]** Blake said it or research verified it. **[inferred]** evidence-backed. **[decision]** needs Blake.
Name: **Doctopus**, a sleepy octopus doctor. CLI `docto`, environment `DOCTO_*`, localStorage keys `docto-*`, all from one module, `src/brand.ts`. No aliases or fallbacks for any earlier name: the tool has one user and was never used anywhere else (Blake, 2026-12-06). npm package name `@doctopus/docto`: the scope, domains and trademarks were not checked, by choice (internal tool). The package stays `private`, not published. **[decision]**

## Problem and outcome
Blake gets lost in walls of text and jargon, learns best from visuals, and writes docs that must serve a product owner, a reviewing engineer and a skimmer. **[confirmed]**
Outcome: one feature's full research lives in a store. A rendered view shows only what a chosen lens needs. A reader highlights text and asks for what they need (simpler, a diagram, evidence, more research) and gets an answer anchored to that spot. **[confirmed]**
Scope now: Blake only, local, own API key later. No hosting, auth or sharing. **[confirmed]**

## Eventual target (not this build) **[confirmed, Blake 2026-12-05]**
A company-wide tool: anyone creates their own docs, invites others to comment and ask questions, and gets near-instant AI replies. Possible surfaces later: hosted viewer, MCP server, Claude Code skill or plugin, Notion.
**Integrations to look at later (Blake, not this build):** Slack, Figma, Notion, GitHub. Revisit after the personal gate; 06-ai-integration-options.md may cover some.
What that means for the MVP design (cheap now, costly to retrofit):
- Record ids and the format must not assume one author or one doc. Add `author` and `created` fields to records before sharing, with a doc-level `owner` and `access` (owner, commenters, viewers) in frontmatter.
- Comments and answers are records with an `author`, so shared threads and per-reader privacy are a status change, not a new model.
- The `/ask` interface takes a `reader` identity from day one, even if it is always Blake.
- Multi-user work (auth, invites, tenancy, row-level security) is out of scope until the personal gate passes.

## Core model
Store everything as typed records in markdown. Render a projection. Ask reads the store.

Record types **[inferred, from critic 04 section 4]**: `claim`, `evidence`, `decision`, `conflict`, `risk`, `term`, `goal`, `diagram`, `flow`, `summary`, `answer`. `flow` is a standalone `:::flow{id section caption}` with one ```` ```flow ```` fence in the `src/flow.ts` subset (`link NODE record-id` must name a record in the doc).
Every record: `id`, `section`, `audience[]` (po, eng, vis), `depth` (summary, detail, appendix), `visibility` (shown, collapsed, hidden), `status` (draft, approved, pending), `source_hash`. `audience` defaults to all three lenses, except `evidence`, which defaults to `po,eng` (add `vis` to put it in the Visual lens).
Lens = filter plus order over records. **Lens is emphasis, not permission** (separate `visibility`/future `access` field).

Format (diffable, git-friendly):
```
:::claim{id=c12 section=design audience=eng,po depth=summary visibility=shown}
Reads hit the cache first, so p95 stays under 200 ms.
:::evidence{for=c12 kind=benchmark src="docs/bench.md#L40"}
```

### Typed `refs` **[decided, Blake default 2026-12-06: GitHub and Notion first, Slack as links]**
Optional attribute on any record: `refs="github:acme/app#12 github:acme/app@3f9c2ab notion:https://www.notion.so/Spec-abc123"`. Whitespace-separated `kind:target` tokens.
- `github`: `owner/repo#N` (issue or PR), `owner/repo@sha` (commit), or a `https://github.com/...` URL.
- `notion`: `https://` URL on notion.so or notion.site.
- `slack`: `https://` URL on `*.slack.com`. Link only, no fetching.
- Anything else is a parse error (unknown kind, bad shape, non-https, wrong host). No network calls, ever: refs are links, not synced content.
- Rendered as click-through chips in the record footer (`target=_blank rel="noopener noreferrer"`). Parsed form: `refs: {kind, target, href}[]`.

### `docto check` author lint **[shipped 2026-12-06]**
Parse errors still fail (exit 1). Advisory warnings print and exit 0, `--strict` makes them fail: `claim-no-evidence` (no evidence record, no refs), `chart-no-source` (a chart with no `source=` that is not approved), `ref-not-link` (bare `owner/repo#N`, `owner/repo@sha`, or github/notion/slack URL in a body, outside code and links). Also `decision-no-date` and `decision-no-source`, `comment-orphaned-anchor` (an open comment in `reviews/` anchored to a chart bar, flow box or other element the doc no longer has), and a list of open `conflict` records. Then an **Inbox** from `reviews/`: queued `not_covered` research jobs and open comments with no reply. Read-only, no network, no model call.

### Per-section detail switch **[shipped 2026-12-06]**
Each section whose records span more than one `depth` gets a Summary / Detail / All switch (default All, so nothing is hidden until the reader chooses). Summary shows `depth=summary` only, Detail adds `detail`, All adds `appendix`. Hidden records get `hidden` (still in the DOM, so Ask anchors survive) with an "N hidden" note. Choice is per section, kept in `localStorage` per doc title, survives lens switches and reloads. Client-only, no model call.

### `flow` record **[built on feat/flow-record, not merged]**
Standalone `:::flow{id section audience depth caption status}` holding one ```` ```flow ```` fence in the `src/flow.ts` subset (flowchart LR/TD, shapes, labelled edges, `subgraph`, `link NODE record-id`). Own parser and build-time dagre SVG (`src/flow-layout.ts`, `src/flow-view.ts`, shared with `mock` traces), no CDN, no tokens. Viewer: neighbour highlight (hover, focus, click to pin), `link` nodes flash and scroll to the record, pan and zoom, collapsible subgroups, a List view as the accessible alternative, static full SVG in print. Authoring: `docto add flow`, `add-flow` op (accepts `first`), instruct prompt, skill, author "Add after" menu. Lint: `flow-too-big` (more than 12 nodes at `depth=summary`) and `flow-link-other-section`. Choose `flow` over `diagram` for backend or data flows; `diagram` stays Mermaid for sequence charts. Check: `node scripts/render-check-flow.cjs`.

### `sequence` and `timeline` records **[built on feat/sequence-timeline, not merged]**
`:::sequence{id section audience depth caption status}` holds one ```` ```sequence ```` fence: `participants A, B, C` (2 to 8), then `A->>B: label`, `B-->>A: label` (dashed), `Note over A,B: text` and optional `link A record-id` (must exist). Limits: 40 messages, 80-char labels, no `<>`, no self messages. Own parser (`src/sequence.ts`) and build-time SVG lanes (`src/sequence-view.ts`, no CDN, no dagre), a per-SVG arrow marker id, all text escaped. Viewer: click a message to pin a highlight, a linked participant flashes its record, pan, zoom and fit through the flow wiring (fit-first, legible scale held), a List view fallback, static full SVG in print. `:::timeline{id section audience depth caption status}` holds one ```` ```timeline ```` fence of `YYYY-MM-DD | label | optional text` rows (also `YYYY-MM`, `YYYY`), sorted by date, max 30 rows. Plain HTML vertical list (`src/timeline-view.ts`), readable at 390; row text is collapsed behind a Details button at `depth=detail` and `appendix`, shown at `depth=summary`, and always shown in print. Authoring: `docto add sequence|timeline`, `add-sequence` and `add-timeline` ops (accept `first`), instruct prompt, skill, author "Add after" menu. Lint: `sequence-idle-participant`, `timeline-duplicate-date`. Check: `node scripts/render-check-sequence.cjs`.

### Record graph **[built on feat/record-graph, not merged]**
Derived at build time from parsed records, no model, no network, not a record type. `src/graph.ts` `buildGraph(doc)` gives typed nodes (hidden records left out) and deduped edges in document order, dangling ids ignored. Edge kinds: `evidence` (`for=`), `link` (flow `link NODE id`), `source` (chart `source=`), `cite` (answer `cites="a b"`; a dangling id is a parse error, and `cites=` on any other type is ignored), `ref` (a body link `[text](#record-id)`; the typed `refs=` attribute stays external links). `filterGraph` applies a lens and depth cap. Viewer: a collapsible "Record graph" panel per lens (`src/graph-view.ts`, drawn by the flow dagre SVG, nodes coloured and shaped by type, click flashes the record, follows the per-section depth switch, static SVG in print), left out when the lens has fewer than 4 links, plus a per-record "Connections" details list that works without JS. CLI: `docto graph <file> [--json]`. Check: `node scripts/render-check-graph.cjs`.

### Decision trail **[built on feat/decision-trail, not merged; research 12 slice 1]**
A doc lives on as the record of why. Decisions keep happening after it (Slack, tickets, Notion, said out loud), so they are logged on the doc with a date and a source.
- **Decision attributes:** `date=YYYY-MM-DD`, `decided_by="plain text"`, `state=proposed|made|superseded|rejected` (default made), `source=slack|ticket|notion|verbal|meeting|email` with an optional https `url=`, `supersedes=<decision id>`. The decision state is `state=`, not `status=`, because every record already has a review `status` (draft, approved, pending). Parse errors with line numbers: bad date, markup in `decided_by`, unknown state or source, non-https url, `supersedes` naming a missing record, a non-decision, itself, or a cycle. Evidence may support a decision (`add evidence --for <decision>`). The view marks a decision superseded when a made decision names it; if two name the same one the later-dated wins and `check` warns (`decision-superseded-twice`); a rejected decision stays rejected.
- **`conflict` record:** `:::conflict{between="id-a,id-b"}` plus text. Both ids required, distinct, must exist. A two-sided card in the viewer, counted in the section header, listed by `docto check` (not a warning). Graph edge kinds `conflict` and `supersedes`.
- **Doc lifecycle:** frontmatter `status: researching|decided|built|shipped|archived`, `created:` and `shared:` dates. `docto set-doc <file> status=... [created=D] [shared=D]`. Shown as a chip under the title. A bad value is a lint warning (`frontmatter-bad-value`, with its line), is ignored, and never blocks a build; an ISO timestamp is read as its date.
- **CLI:** `docto add decision` takes `--date --by --state --source --url --supersedes`; `docto log <file> --text T --by NAME [--date D] [--source K] [--url U] [--supersedes ID] [--section S]` is the quick-log (date defaults to today, source to the link's kind or verbal, section to the superseded decision's, else `decisions`, else the last decision's). `docto add conflict --between a,b --text T`. `set` takes the decision attributes. Ops `add-decision`, `add-conflict`, `log-decision`, `set-doc` in `runOp`, the instruct prompt, the skill and the author "Add after" menu.
- **Lint:** `decision-no-date`, `decision-no-source` and `decision-superseded-twice` warnings.
- **Viewer (lens-independent, `src/decisions.ts` model, `src/decisions-view.ts` HTML):** an amber "N decisions since this doc" strip under the title. The strip and the "since this doc" wording appear only when frontmatter has `shared:` or `created:`; a doc with neither still gets a section titled "Decision trail". With `shared:`, N counts every non-proposed decision dated on or after it. Without `shared:`, N counts every decision dated after `created:`. **Same-day rule:** a decision dated on the shared day was taken after the doc went out, so it counts, gets its Changed chip and sorts below the "Doc shared" marker; a decision dated on the created day is part of the doc itself, so it does not count and sorts above the "Doc created" marker. It jumps to the dated trail: date, who, source chip (icon plus kind, a link when there is a url), state, a marker where the doc was shared, a superseded decision struck through with an arrow to its replacement. A record that a later decision supersedes or links (`[text](#id)`) gets a "Changed <date>" chip that jumps to that decision. "Why we chose this" (button under the title, `#lens=..&view=why`) lists only decisions with their reasoning and evidence, newest first. Author mode adds a Quick-log form to the trail (text, who, date, source kind with pasted-link detection, supersedes) that calls `log-decision` as a dry-run diff, then Apply. No model call anywhere.
- **Examples and check:** `examples/decision-trail.md` (made-up fixture, authored with the CLI), `examples/doctopus-research.md` (dated decisions, one superseded, `check --strict` clean). `node scripts/render-check-trail.cjs`; screens in `docs/render-check/trail-*.png`.
- **Not built yet:** a `resolved_by` on conflicts, a drift nudge when a new decision contradicts a claim it does not link, `supersedes` on a claim (use a body link for now), ticket refs with status, the Revisit view.

### Problem-first records **[built on feat/records-2, not merged; research 12 slice 2]**
A doc now starts from a customer problem. Five additions, all typed blocks with line-numbered parse errors, lint, `docto add`, a `runOp` op, the instruct prompt, the skill and the author menu. Example: `examples/problem-doc.md`, written with the CLI only. Render check: `scripts/render-check-records.cjs`.
- `problem{source url from date}`: the customer's words (up to 1200 characters, shown as text) as a quote card with a source chip, plus open follow-up questions (`- [ ] ...`). One per doc (lint), first in its section.
- `impact{who count of unit source confidence}`: a stat tile (number, "of N", unit, share bar, source, confidence ring 1 to 5). Consecutive impacts share a row. count above of is a parse error; no source is a lint warning.
- `options{chosen caption}`: `criteria: a | b | c` then 2 to 4 rows `KEY | Title | value...`, optional last cell `decision=<id>`. The chosen row reads Proposed until its decision is made, then Chosen. No date or source needed, and `check` no longer asks a `state=proposed` decision for either.
- `figure{src alt caption}` with `x,y,label` hotspot rows (percent, at most 12). Raster only (png, jpg, webp, gif), at most 2 MB, never svg. `src/figure.ts` is the only file access: the path must resolve inside the doc's directory (no `..`, no absolute path, no symlink out) and the first bytes must match the type. Embedded as a data URI at build and serve; the page carries `img-src data:`. `add figure --file` copies to `assets/<content hash>.<ext>`.
- Ticket refs: `ticket:<linear|jira|github-issue>:<ID>@<https url>` in `refs`, shown as a chip with the status from `ticket-status` (author-set, never fetched).

Friction fixes from writing a real doc: `--supersedes` also writes `state=superseded` on the older decision; `docto new` stamps `created:`; a flow may link into any section; `set <id> text=` replaces a body; `docto delete <id>` refuses while other records link to the record and lists them (no force). Text edit and delete are in the author toolbar as dry runs.

Markdown images: the page carries `img-src data:`, so `![alt](https://...)` in a record body is no longer loaded. It renders as a plain link with the alt text, and `check` warns (`markdown-image-blocked`). Pictures come in as `figure` records. Each figure's bytes are in the page once (the lens templates name it), a doc holds at most 12 figures and 8 MB of them, and a declared canvas over 8000 px a side or 40 megapixels is refused.

Not built: hotspot labels open in the list under the image, not as a popover on the dot. Ticket status is one attribute, not per-ticket history. The author menu adds a figure by path only (no upload from the browser).

### Reader view 3a **[built on feat/reader-3a, not merged; research 12 slice 3, first half]**
The doc was too word-heavy and a PM could not finish it in five minutes. No model, no network, no new dependency, CSP unchanged. Code: `src/reader.ts` (rules, HTML, CSS, page script), wired in `src/render.ts`. Tests: `tests/reader.test.ts`. Check: `node scripts/render-check-reader.cjs`.
- **Visual-first teaser.** At Summary and Detail a claim, evidence or section summary over 220 characters, in a section with a visual on screen (chart, diagram, flow, sequence, timeline, mock, figure, impact tile, options), folds to one line with "Show N words". A button with `aria-expanded`, expands in place, not stored. All shows full text. A decision, risk, conflict or problem never folds. The lens lede never folds. The 220 is measured on the words a reader sees (`plainText`), so a long link or a code block does not make text long, and a body with no words gets no teaser. Impact tiles and an options table count as visuals; a visual with `visibility=collapsed` does not (it is not on show, so the text stays). The button is named "Show N words" with the line as its description.
- **Read line.** Under the title: "Showing 19 of 29 blocks, about 4 min" ("19 of 29 blocks, ~4 min" under 700 px). A block is a record on screen, open or as its title row; a record inside a closed record is not on screen. Minutes are the words on screen at 200 a minute plus 15 seconds for each open drawing (figure, chart, diagram, flow, sequence, timeline, mock), rounded up. Updates on lens, depth, a teaser, a count or a record opening, worked out once a frame (500 records stay cheap); announced to screen readers only after the reader's first click or key.
- **Confidence ring** on every claim, derived (`claimConfidence`) from approved, not hidden records only (`counted`, the one rule the Contradictions list shares): no approved evidence 0; evidence with no source 1; else 2 plus the evidence that names a source (`src=`, `source=` or `refs=`), at most 5; minus 1 for each open conflict naming the claim or its evidence, never below 1. Pending evidence is named in the tooltip and worth nothing. The ring counts the doc's evidence and is the same in every lens; the "N evidence" chip counts what this lens shows, so the tooltip says "3 approved evidence in the doc". `confidence=1..5` on the claim overrides (anything else is a parse error; `set confidence=` removes the attribute; `check` warns on `confidence=` on any other type). An impact keeps its own `confidence=`. `set` and the author toolbar write it.
- **Contradictions panel.** A header button when the doc has approved conflict records: "Contradictions (N)" counts the open ones, "Contradictions (N settled)" when none is open. It opens a panel of two-sided rows, the same in every lens. `conflict` takes `resolved=open|explained|resolved` (default open) and `note=` (280 characters, no control characters); a bad value is a parse error. Only an open conflict lowers a ring. The record graph has no "contradicts" edge, so the panel lists conflict records only.
- **Reveal on jump.** Any jump to a record (panel row, graph node, Connections, a body `(#id)` link, a mock or flow hop, the trail) now shows it first: it opens the count it sits behind, raises that section's depth for this visit, or switches to the lens that carries it (pushState, so Back works) and says so. The raise is kept apart from the stored levels (`raised` in `DEPTH_STATE_JS`): it is never saved and any depth click or lens change drops it. Fixes booking friction 1.
- **Summary is the five-minute read.** The first summary in a lens is the lede above the sections; every further summary sits first under its own section heading. At Summary each section shows its lead in full and the other claims, goals, terms and answers wait behind one "N more records" count; evidence waits behind an "N evidence" count on its record and a tall evidence card is capped with "Show all" at Summary and Detail. Counts expand in place, are not stored, and print as plain text ("2 evidence", "3 more records"). Fixes booking friction 2 and 3: that doc's PO Summary went from 32 records and 10,894 px at 1440 to 17 blocks, about 6 min and 6,841 px; the examples read in 1 to 2 min.
- **Not in 3a:** step-through playback, annotated charts, element-level comments (all three built in 3b, below), drawing-first reorder inside a section in the PO and Engineer lenses, a word-budget lint.

### Reader view 3b **[built on feat/reader-3b, not merged; research 12 slice 3, second half]**
The drawings were plain and could only be commented on as a whole. No model, no network, no new dependency, CSP unchanged, still one HTML file. Tests: `tests/playback.test.ts`, `tests/elements.test.ts`, `tests/chart.test.ts`, `tests/polish.test.ts` (page scripts run against the renderer's own HTML in `tests/fake-dom.ts`). Check: `node scripts/render-check-elements.cjs`.
- **Playback** (`src/playback.ts`). Under every flow and sequence record: Play/Pause, step back, step forward and one dot per step. A flow's steps are its nodes and edges in reading order from the first node (every edge once; a second start is "Also starts at"); a sequence's are its messages and notes. The step's box or arrow is lit, earlier ones stay, later ones dim; the caption is the edge or message label, in an `aria-live` line. The step is panned into the frame. Keyboard: Space, arrows, Home, End, Escape. Under reduced motion there is no Play, stepping still works. Pointing at a flow box traces its whole upstream and downstream path.
- **Element anchors** (`src/elements.ts`). A comment can point at one part of a drawing: a chart bar or point (key: its x label), a flow box (node id) or arrow (`a>b`), a sequence message (`from > to: label`), a timeline row (`date label`), an options row (its key), a figure hotspot (its label), an impact tile (`tile`). Messages, rows and hotspots are keyed by what they say, never by position, so inserting or re-ordering them cannot move a comment; a repeat gets ` #2`, ` #3`. Two chart parts that would share a key: the first has it. A comment dot shows on hover and on keyboard focus (each drawing is one tab stop and the arrow keys, Home and End move between its parts; `c` opens it too) and opens the existing composer with the part named in a chip. The review file gains `anchor.element`; `POST /reviews` checks it against the record's real keys at write time (unknown key, a position, control characters, over 120 characters, a hidden record: 400, nothing written; `<` and `>` are allowed, keys are escaped wherever they are drawn). `GET /reviews` leaves out `anchor.element` and the quoted words of a comment whose record is hidden now. The thread card shows the chip, which scrolls to and flashes the part; the part carries a count badge (grey once every thread on it is resolved) that jumps to the thread, or opens a list when there are several. A part that no longer exists keeps its thread, with an "Element no longer exists" chip, and `docto check` warns `comment-orphaned-anchor` for an open one. An element comment is not marked outdated when the record's text changes: only its anchor going away matters. The exception is an old comment saved by position: it still shows on its part while the record hash is the one it was saved with, and once the record changes it is marked outdated and shown on no part ("The drawing changed since this comment"); `docto check` warns about every open one. `docto check` does not report a comment on a hidden record, and reads only review files named as the server names them. In a lens that does not carry the record the list says "Part of a drawing (Not in this lens)".
- **Charts** (`src/chart-view.ts`). Up to 12 bars or dots, and a line of any length, are a column plot; longer bar and dot charts stay as rows. `compare=<col>` (+ `compare-label`) draws a second column of the same csv, same unit, as dashed outlines behind (a dashed line on a line chart); `overlay=<col>` (+ `overlay-label`, `overlay-unit`) draws a thin line on its own scale with its own axis note; an empty cell is a gap. A second fence, ```` ```annotations ````, holds up to 6 rows `x-label | text` (the label must be a row, text up to 120 characters, plain text): a numbered flag with a leader line on the bar and the text in a numbered list under the chart. A legend when there is more than one series, a tooltip per bar with every value and its note (hover, focus or tap), and a "Data table" details with every number. Any bad extra is a parse error; the chart is never drawn with half of what was asked. `docto add chart` takes `--compare --compare-label --overlay --overlay-label --overlay-unit --annotations`, and so does the `add-chart` op.
- **Polish.** Flow line `NODE kind=person|service|database|queue|external` draws a small icon in the box (unknown kind: none; unknown node: error). Boxes, sequence participants and notes are rounded and tinted from `--k-diagram`; arrowheads are larger; edge labels sit on a paper halo; in a frame under 600px a flow is never drawn under 0.8 scale (labels stay above 10px at 390, the reader pans, playback pans for them); a wide frame still fits the whole drawing. Two arrows there and back between the same boxes run side by side with a label each.
- **Not in 3b:** a docked discussion panel beside the doc (threads are the cards in the record plus the "N asks" list in the bar); kind icons on sequence participants; curved or routed flow edges (a straight arrow can still cross a box, and two arrows in the same direction between the same boxes still share a line); callout text drawn on the plot itself (it is in the list under it and in the tooltip); re-anchoring an orphaned comment from the page.

### `chart` record **[shipped 2026-12-06, diagram engine slice 1]**
Per research 08 section 7. `:::chart{id section kind=bar|line|dot x=<col> y=<col> unit=<text> caption="..." source=<record id>}` with a fenced `csv` body (double-quote cells that hold commas, max 50 rows). Parse errors: missing csv, caption, x, y or unit, bad kind, missing column, non-numeric y, unknown `source`. Bar and dot render as aligned HTML rows (linear scale from min(0, data) to max, value labels, `role="img"` with every value in the label), line as inline SVG plus a value list. No dependency, no model call. Not built yet from research 08: `flow`, `sequence`, `timeline` fences and the dagre engine (needs `@dagrejs/dagre`, install needs Blake's OK).

### Diagrams drawn at build time, and the page's script policy **[built on fix/wave-a, 2026-12-06; user testing E1 M5]**
A `diagram` record used to be drawn in the browser by Mermaid, imported from jsDelivr when the page opened: the "self-contained" file made 27 requests, drew nothing offline, told a third party who read it, and ran remote script in the page's origin (which in author mode holds the edit token).

Two ways out were weighed:

| | Vendor Mermaid into the page | Draw at build time with the flow and sequence drawings |
|---|---|---|
| Page weight | `mermaid.min.js` 11.17.2 is 3.57 MB, over the 1.5 MB limit set for inlining, on every doc that has one diagram | 0 bytes of library; a diagram costs what a flow costs |
| Coverage | All Mermaid | Flowcharts in the `src/flow.ts` subset and plain `sequenceDiagram`s: every diagram in the examples and what `add diagram` and the answer service produce in practice |
| Script policy | Needs the library's hash and, for some diagram types, style and eval allowances | One inline script, named by hash |
| Reader gets | Mermaid's look | The same drawing, pan, zoom, list view and playback as a flow record |

**Chosen: build time.** `src/diagram.ts` turns a flowchart into a `Flow` and a `sequenceDiagram` into a `Sequence` (aliases become the names shown; a message a participant sends itself becomes a note on its lane). What it cannot read (other diagram types, `alt`/`loop` blocks, `--o` edges, `style` lines) is shown as its source in a code block under "This diagram needs Mermaid, which this page does not load", and `docto check` warns (`diagram-needs-mermaid`) so the author can rewrite it as a flow or sequence record. Nothing is dropped silently. Cost accepted: the long tail of Mermaid types is source-only until someone asks for one.

The page carries this `Content-Security-Policy` (hardened after review, 2026-12-07):

| Directive | Value | Why |
|---|---|---|
| `default-src` | `'none'` | Anything not named below is refused. |
| `script-src` | one `'sha256-...'` per inline script the build wrote | The page's one script, and the small script each mock frame runs (a srcdoc frame inherits the policy). Nothing a doc's text adds can run, and no script is fetched. |
| `connect-src` | `'none'` for a file from `build`, `'self'` for a page from `serve` | Reviews, ask and author routes exist only behind `serve`. A built page's script is also told it has no server, so a copy on a static web host asks for nothing but itself. |
| `img-src` | `data:` | Only the images the build embeds. |
| `style-src` | `'self' 'unsafe-inline'` | The page's own style block and the inline styles the drawings use. |
| `font-src` | `data:` | The embedded woff2 faces. |
| `frame-src` | `'none'` | A mock is an `<iframe srcdoc>`, which loads no address. Checked in Chrome only: the mock runs with this value. If another browser applies `frame-src` to srcdoc frames, mocks there would stay blank, and this is the line to revisit. |
| `media-src`, `worker-src`, `object-src` | `'none'` | Never used. |
| `base-uri`, `form-action` | `'none'` | No `<base>`, no form posts. |

`scripts/render-check-safety.cjs` opens a built page with the network blocked (zero requests, fonts loaded, mock running), the same file behind a static web server (one request: the page), and the pages from `serve` and `serve --author` (zero console errors and policy violations) at 1440 and 390.

### Authoring: CLI, skill, author mode **[decided Blake 2026-12-06; research 11]**
- **Shipped on main:** `docto add chart|diagram|mock|summary|section`, `move` (record, section), `set`. Every edit re-parses before writing, never writes a broken doc, `--dry-run` shows the diff, new records land `status=pending`. Skill `.claude/skills/docto/SKILL.md` (`/docto`) only calls the CLI. No tokens by default.
- **CLI authoring gaps closed (feat/author-gaps, 2026-12-06):** `docto add claim|evidence|decision|risk|term|goal` (ops `add-claim` etc., generated ids, `--evidence "src|text"` writes claim plus evidence, `--text-file` on all text, `--first`), `docto new <file> --title T --section id:Title` (refuses to overwrite; `sections: []` is valid and `add section` fills it), depth default `detail` for every add except `add summary`, `set` with several ids (`--id a,b,c`) and `set --all-pending status=approved`. Skill, instruct prompt, `--help` and the author "Add after" menu cover the new types. See `docs/DOGFOOD.md` items 1, 2, 8 (backend), 13.
- **Author mode (slice 5), 5a, 5b and 5c done:** `docto serve --author` enables `POST /author/edit` `{op, args, dry?, base?}` over the same edit functions (`runOp`). Off by default, loopback only, Host and Origin checks, per-run token in a `<meta>` (header `x-docto-author`), `base` sha1 gives 409 if the file changed, edits serialised. **5b:** viewer UI (`src/author-client.ts`, emitted only when `renderDoc` gets a token): per-record toolbar (set depth, audience, status; move up or down; add chart, diagram, mock, summary after), dry-run diff then Apply, reload on success. **5c:** `docto serve --author --instruct` adds `POST /author/instruct {text, base}` (`src/instruct.ts`) and an Instruct box. The server spawns the user's own `claude -p` (no tools, empty cwd, 60s, one at a time, doc outline only, `DOCTO_CLAUDE_BIN` overrides the binary), the model returns 1 to 3 JSON ops, each checked against `OPS` and dry-run chained through `runOp`. The UI shows the combined diff; Apply runs the ops through `/author/edit` with no further model call. New records stay `pending`.

## What people can ask: one request shape, one response shape
Every ask is `Request{kind, anchor(recordId + quote), text, lens, reader}`.
Every reply is **proposed records** (`answer`, `diagram`, `evidence`, `summary`, `patch`) with `status: pending` until Blake approves. Replies cite record ids. No citation means flagged.

| Kind | Example | Context it gets | Output record | Speed | MVP |
|---|---|---|---|---|---|
| Clarify | "what does idempotent mean here" | anchor record, neighbours, `term` records | `answer` (+ new `term`) | instant | yes |
| Simplify / re-lens | "explain for a PO" | anchor or section, target lens | `summary` per lens | instant | yes |
| Visualise | "show how data flows here" | section records, diagram type map | `diagram` (Mermaid, validated) | instant | yes |
| Evidence | "why do we believe this" | claim, its `evidence` records | `answer` with citations | instant | yes |
| Challenge | "what is missing or risky here" | section, `risk`, `decision` | proposed `risk` or open question | instant | later |
| Audit internal | "check this against the code" | repo access, tools | `evidence` (pending) | async job | stub |
| External research | "how do others do this" | web tools | `evidence` (pending) | async job | stub |
| Design | "sketch the review screen" | section, brand notes | HTML or Mermaid wireframe attachment | async | stub |
| Edit | "reword this for clarity" | record | `patch`, approve per hunk | instant | later |

Stub means the popup offers it and it saves a queued review item. A handler comes later, no schema change.
Routing: instant kinds are one model call. Async kinds are jobs (tools, longer). Both write the same record types, so the doc stays cohesive. **[inferred]**

## Packages
Parallel: none. Serial: 0, 1, 2 (gate), then 3 and 4.

| # | Package | Acceptance test |
|---|---|---|
| 0 | **Project scaffold.** TypeScript, Node CLI `docto`, vitest, `CLAUDE.md`, `STATUS.md`. | `npm test` runs, `docto --help` works |
| 1 | **Records format + parser.** Parse directive blocks, validate required fields and ids, error with file and line. Convert the Doctopus research (`summary.html` content) into a test doc `examples/doctopus-research.md` by hand. | Tests: valid doc parses, duplicate id and missing field fail with line numbers. Example doc has 30+ records across 3 lenses |
| 2 | **Static viewer.** `docto build examples/doctopus-research.md` writes one HTML file. Lens switch (PO, Engineer, Visual), per-record show/collapse, Mermaid rendered client-side (since replaced: diagrams are drawn at build time, see Core model), light and dark. **Gate: Blake reads it in each lens and says whether it helps.** | Render-check screenshots at 390 and 1440 for each lens. Hidden records absent from the DOM in a lens that excludes them |
| 3 | **Highlight popup + request capture.** Selection to record id plus quote, preset buttons per kind, saved to `reviews/*.json` through a minimal `docto serve` (127.0.0.1 only, `/reviews` endpoints only, no `/ask`; decided 2026-12-05). | Highlight any text, pick a kind, JSON has anchor, kind, lens. Server binds 127.0.0.1 only and rejects non-local Host headers |
| 4 | **Answer service (localhost).** `POST /ask` added to the package 3 `docto serve`, Anthropic API key from env, prompt caching of the doc context, streaming, Mermaid `mermaid.parse` then one retry, citations check. | Five fixtures, one per instant kind, return cited answers. Invalid Mermaid retried once then shown as an error. Cost per call logged Not-covered path: if the records do not cover a question the service answers `not_covered` (no guess) and queues a `research` job stub, later handled async and landing as pending records. Fixtures include 2 questions the example doc does not cover. |

Not in this plan: `/doc review` skill, approval UI per hunk, async job kinds, Notion export, hosting, auth, multi-user, rich editor, Yjs. Next after package 4.

## Decision log
- **2026-12-06, lens gate passed (Blake):** lenses are **presets, not walls**. Keep PO, Engineer and Visual as three starting views, but an `audience` tag only sets the default view. Readers reshape the doc through asks (simplify, show a diagram, show evidence) and it should just work for them. Nothing is hard-hidden for the personal MVP. **[confirmed]**
- **Extensibility rule:** record types, ask kinds, lens presets and diagram kinds are registries (add one entry, no schema change). Unknown kinds render generically and are saved, never rejected. Package 3 and 4 follow this. **[inferred, reversible]**
- Ask kinds to ship first are the common set from the plan: clarify, simplify, visualise, evidence, plus free text. Challenge and edit come later.
- **2026-12-06, priority reset (Blake):** the product is **nicer interactive docs than Notion, where readers pick their level of detail**. AI answering is optional and secondary. Readers leave **comments**; the **author** replies and does any research, using their own Claude (`claude -p`, opt-in) or none. Nothing the reader does should cost tokens by default. Background records (hidden, not rendered) stay as the author's knowledge base. Comments shipped on feat/pkg5-providers: kind `comment` saved via /reviews, `replies[]` and status `resolved` via PATCH, no model call, no auth (local, anyone with the viewer can reply; author-only replies need auth, deferred). Typed `refs` (GitHub, Notion, Slack) and an author-side `docto check` come before more AI. **[confirmed]**

## Constraints
- Personal use. We never read or handle subscription credentials. Providers: own API key, OpenAI-compatible endpoint (Ollama etc.), or spawning the signed-in `claude -p` (opt-in, research 09, terms reading is inferred) **[confirmed, research 03/04/09]**.
- One writer per package. Parallel agents only read. One browser at a time. Briefs under 2,000 characters, one per package **[confirmed, workflow rules]**.
- Slice 2 is not done until render-check screenshots exist **[confirmed]**.
- Library choices (remark, remark-directive, Mermaid, Anthropic SDK) confirmed with ctx7 at build time, not from memory.

## Decisions needed
1. **[decision]** Package 2 stack: plain TypeScript templating to one HTML file (recommended, no framework, easy to ship as a single file) or Next.js. Reversible.
2. **[decision]** Hidden content: treat as de-emphasised for the personal MVP (recommended), add an `access` field before anyone else uses it.

## Verification
Automated: parser unit tests, build snapshot test per lens, hidden-record DOM test, `/ask` fixtures with a stubbed model. Manual: Blake reads the example doc in each lens (gate after package 2), then runs three real questions through package 4.

## Risks
- Lenses may not help real reading. Gate after package 2 tests this before any AI work.
- Hand-written records are tedious. Mitigation: package 1 also tests a `/doc` skill prompt that drafts records from a research file (later).
- Generated diagrams can claim things the doc does not say. Mitigation: answers stay `pending`, citations required.
- Anchors drift when text changes. Mitigation: anchor on record id first, quote as fallback, flag outdated.

## Not inspected
Costs (research 05 pending), Notion options, local model quality, MCP-based reader surface.
