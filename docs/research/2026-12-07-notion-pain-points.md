# What Notion gets wrong, what each doc type needs, and what to build next (2026-12-07)

Repo: this one, main 8b972a2. Read first: README.md, docs/PLAN.md, DESIGN.md, PRODUCT.md, docs/audits/2026-12-07-gap-review.md. No source edited. Goal in Blake's words: a nicer Notion for technical research docs that compare options, link to real code, show data flow, schema changes and a clickable mock, with tables, scrolling and charts that do not look broken, repos and the design system as context, comments and a change log, other doc types for a PO, and above all beautiful and easy on the eyes.

Filing note: the brief asked for `docs/audits/2026-12-07-notion-pain-points.md`; the research role can only write under `docs/research/`, so this sits here. Move it with `git mv` if it should live in audits.

## Verdict in five lines
1. The gap review's slices 1 and 2 are done (comment round trip `7a121ee`, note record `f05da7d`, pipe tables `776f330`), so what is left of its order is slices 3 to 8. Its rows 1.1, 1.2, 5.x and C1 to C3, C7 are stale in this checkout (README and PLAN line 199 say so).
2. Most Notion pain is structural, and a file in git plus one static HTML page answers it: history, offline, export, performance. It does not answer charts, editing feel or notifications.
3. The most visible beauty problem is layout and rules, not typography: at 1440 the text fills the left half of the page, a full-width pink rule sits over every section, and the chart is wider than the text above it.
4. The biggest gap for Blake's technical ask: cited code is shown as words only (a reader cannot read the lines), there is no schema or ERD record at all, and the design-system step is a manual skill with no component inventory.
5. Only three doc types exist (technical, data-report, research-brief). PO docs need records we do not have: action item, assumption, requirement with acceptance, status.

## How this was checked
- Code: read the files and lines named in each row (`verified` = I read it). The rendered look comes from two committed screenshots, `docs/render-check/calm-1440-light.png` and `calm-390-dark.png` (committed today), which I viewed. I could not build a fresh page: the research role cannot run `node`, so no new screenshots exist. One demo doc only.
- Web: fetched vendor help pages (Notion) and a few reviews and design essays, all on 2026-12-07. Searches in extended mode returned mostly review-site and vendor blog text; no Reddit or Hacker News threads were retrievable. Tags: **measured** (a stated limit or number from the vendor or a test), **opinion** (a reviewer's or user's view), **unverified** (seen only in a search snippet, not fetched).

---

# Part 1. What people complain about in Notion, and whether we answer it

"Answered" means verified in this repo. "Partly" and "No" say what is missing.

| # | Pain | Evidence (source, date, type) | Doctopus today |
|---|---|---|---|
| 1 | **Tables and database views are underpowered or slow** | "Simple Tables are heavily underpowered": cells cannot hold blocks; "databases are not usable beyond 300 rows"; "at least a 3s load time on data views" with about 10 items (personal blog, 2024-01-26, updated 2024-09-25, opinion from own use) [nerdymomocat](https://nerdymomocat.github.io/posts/my-annoyances-with-notion). Heavy relations, rollups and gallery views slow down, no benchmark given (2026 edition review, opinion) [hackceleration](https://hackceleration.com/notion-review/). | **Partly.** Pipe tables are a real block with their own pass (`src/md-table.ts`), limits 50 rows x 12 columns x 500 characters, right-aligned numerals only where marked (DESIGN.md "Table"). Static HTML, so no load wait. No sort, filter, sticky header or first column, no CSV download, no formulas or totals. |
| 2 | **Wide tables and page width**: content capped near 700 px, table squeezed or a scrollbar underneath | A how-to says the default page caps at about 700 px and the fix is the Full-width toggle (blog, undated, opinion; seen in a search result, not fetched) [plusai](https://plusai.com/blog/how-to-remove-the-horizontal-scrollbar-underneath-database-tables-in-notion/). No Notion forum thread was retrievable. | **Answered for tables.** A table wider than the measure scrolls inside its own focusable, named region; the page never scrolls sideways at 320, 390 or 1440 (DESIGN.md "Table", commit `9e40931`). **Not answered visually:** the text stops at 62ch and leaves the right 40% of a 1440 page empty (Part 4). |
| 3 | **Charts and embeds**: few types, limits, free plan capped | Notion's own page: five chart types (vertical bar, horizontal bar, line, donut, number), "up to 200 groups and 50 subgroups", drill-down shows only as a table, free plan "can create one chart" (help page, measured) [Notion help: charts](https://www.notion.com/help/charts). "No real number-driven dashboards" (review, opinion). | **Partly.** `bar`, `line`, `dot` only (`src/records.ts:161`), plus overlay, compare, n and min-n hatch, percent axis; strong accessibility and a Data table. Hover is CSS only: no legend toggle, zoom or drill (gap review 2.1 to 2.2, `src/chart-view.ts`). No stacked, area, donut, funnel, sparkline. **Better than Notion:** every bar can state its sample size and a thin one is hatched. No embed (`frame-src 'none'`). |
| 4 | **Code blocks and diagrams** | Mermaid in Notion: sources conflict; a 2026 post says native Mermaid exists in code blocks with a fixed pastel look and no theme control; another says the data Notion sends cannot render a Mermaid block (search snippets, **unverified**). No source on line numbers (not found). | **Diagrams answered, code not.** A Mermaid subset is drawn at build time with no browser library (`src/diagram.ts`); flows use dagre with link nodes, playback and a List view (`src/flow-view.ts`, PLAN line 50). **Code blocks: gap.** Fenced code goes through `remark-rehype` to plain `<pre><code>`; `package.json` has no highlighter; `src/render.ts:706` sets `pre code` to `var(--sans)`, which DESIGN.md says is the serif text face, overriding the monospace rule at line 480 (inferred from the cascade, not rendered). No syntax colour, line numbers or copy button. |
| 5 | **Mobile and print/PDF** | PDF export: "Custom emojis will not be appear", "If a PDF export fails, Notion will instead export as HTML", "You cannot print a full-page database this way", one view only; callouts export as HTML in Markdown (Notion help, measured) [Notion help: export](https://www.notion.com/help/export-your-content). Mobile: "large databases are slow, especially on mobile" (review, opinion). | **Mostly.** A thorough print stylesheet opens every record, writes links out and numbers pages (`src/print.ts`); tables print fully (DESIGN.md). Mobile reading is sound at 390 (gap review 4.8, screenshot `calm-390-dark.png`). **Missing:** a Print / Save as PDF button (gap review 4.1). The 77-record demo is 26,244 px tall on a phone. |
| 6 | **Performance on long pages** | "Lately, the #1 piece of feedback we've heard from users has been unambiguous: Notion feels slow"; loads and navigation "50% faster" after a fix (Notion blog, 2021-04-21, vendor-measured) [Notion blog](https://www.notion.com/blog/faster-page-load-navigation). A 5,000-word page is "thousands of blocks" (vendor guide, search snippet, **unverified**). | **Answered by design.** One self-contained HTML file, no network, and a page-weight test that fails on growth (commit `8b972a2`). Not measured by me: a 1,500-record doc in the browser. |
| 7 | **Page width and typography** | Narrow default column (row 2); dark-mode "brown, orange and yellow are too similar" (blog, 2024, opinion). | **Answered, with a flaw.** 62ch measure, 17/1.7 body, six-step type scale, accessible tokens (DESIGN.md). One serif face for everything, including 12 px uppercase labels. See Part 4. |
| 8 | **Version history and change tracking** | Page history is 7 days Free, 30 Plus, 90 Business, any on Enterprise; a version about every 10 minutes while editing (Notion help, measured) [Notion help: history](https://www.notion.com/help/duplicate-delete-and-restore-content). No per-record "what changed since I read it" is described. | **Not answered, but the base is better.** The doc is a file in git, so history is unlimited. In the product there are only 5 undo copies (`src/undo.ts`) and the decision trail (`src/decisions.ts`). No history list, no diff, no "changed since" for text (gap review 4.3, C10). See 3.6. |
| 9 | **Comments and notifications** | No "Off" for a page, only "All updates / All comments / Replies and @mentions"; one incremental save can fire repeated push notifications (two how-to posts, search snippets, **unverified**). | **Partly, and quieter by design.** Highlight-to-comment, element anchors, replies, resolve, export and import; the round trip is closed (README "Library and sharing", PLAN line 199). No notifications, no last-seen or "new" marker, no reviewer reply from a static page, no sign-off kind (PLAN line 199, gap review C4, C5, C11). |
| 10 | **Permissions and sharing** | Only a Loom clip titled "Database Permission Limitations" surfaced (search, **unverified**). **Thin: no fetched evidence.** | **By omission.** No sign-in, no hosting; access is whoever has the folder or static host (README "What this is not"). A link opens only on this machine (`src/chrome-client.ts:185`, per gap review 4.9). Hosting is parked (`docs/research/2026-12-07-hosting-options.md`). |
| 11 | **Import and export fidelity** | Workspace export can take "up to 30 hours", links expire after 7 days (Notion help, measured); "relations between databases become plain text" and migrators "lost their links" (review, reported). Markdown covers non-database pages only; comments export only as HTML (Notion help, measured). | **Answered for leaving, partly for arriving.** The doc is plain Markdown with directives; nothing to export. `docto import` reads a Notion export folder; callouts and toggles become plain notes and comments are not in an export (README Import table). No Markdown-without-directives export. |
| 12 | **Offline** | Offline works page by page and device by device, a downloaded database keeps its first 50 rows, forms, buttons and sharing do not work offline (review quoting vendor limits, measured) [hackceleration](https://hackceleration.com/notion-review/). My fetch of Notion's offline help page returned 404, so this is second-hand. | **Answered.** A built page works from disk with fonts embedded (`src/fonts.ts`); a library is a folder you open (README). Authoring needs the local server. |
| 13 | **AI features** | Agents at "$10 per 1,000 credits", pause when credits run out; a consumer review calls the subscription "very misleading"; Plus users complained when the standalone AI add-on was removed for new Free and Plus accounts (review, mixed measured and opinion) [hackceleration](https://hackceleration.com/notion-review/). | **Different model.** Own API key, no model call in build, check or import (README); answers arrive pending and cite records; the risk that a shared build reads a pending answer as settled is open (PLAN line 209). Cost per ask is a plan estimate (`STATUS.md`), not measured by me. |
| 14 | **Small editor annoyances** | Cannot paste over blocks; sidebar shift on side peek; tab order fixed (blog, 2024, opinion). | **We are worse here.** No slash menu, drag, inline format toolbar, paste or Cmd+Z; every write reloads (gap review 1.3 to 1.9, `src/author-client.ts`). The "Write like Notion" slice is still ahead. |

What the table says: Notion's complaints about **speed, history, offline, export and charts-as-dashboards** are things a static file in git beats by construction; its complaints about **editing feel** are where we still lose. Evidence is thin on permissions and sharing, AI quality and notifications (vendor blogs, snippets). Treat those three as leads, not findings.

---

# Part 2. What each doc type needs, and what we cover

"Must-haves" are my judgement from common practice for each form. I did not fetch a primary standard per type, so read them as a proposed checklist, not a citation. Coverage is verified against `RECORD_TYPES` (`src/records.ts:6`: note, problem, impact, claim, evidence, decision, options, figure, conflict, risk, term, goal, diagram, flow, sequence, timeline, chart, mock, summary, answer), the three doc types in `src/doc-types.ts:26`, three lenses (PO, Engineer, Visual) and chart kinds bar, line, dot.

| Doc type | Five must-haves | We have | Gaps |
|---|---|---|---|
| **Technical design / RFC** | 1 context, goals, non-goals; 2 proposed design with data flow; 3 data and schema changes; 4 alternatives; 5 risks, rollout, open questions | `technical` doc type (problem, how, options, decide, risks); goal, flow, sequence, options, risk, decision, mock; cited code with drift check | No non-goals marker; **no schema or ERD**; no rollout or migration record; no reviewer sign-off or status lifecycle; open questions live only inside `problem` |
| **ADR** | 1 title and status; 2 context; 3 decision; 4 consequences; 5 supersedes or superseded by | Decision record with state, approval stamp, dated trail, library Decisions view | No ADR doc type; **no consequences field**; `supersedes` not built (PLAN line 67); no accepted/superseded lifecycle |
| **Research report with options** | 1 the question; 2 method and sources; 3 findings with evidence; 4 options against criteria; 5 recommendation, confidence, what would flip it | This is the product: `research-brief`, claim plus evidence, conflict, options, decision, cite-check, MCP and skill | Option scoring and weights; recommendation confidence; "what would flip it" field; method record |
| **PRD** | 1 problem and users; 2 goals and non-goals; 3 requirements with acceptance criteria; 4 success metrics; 5 scope and open questions | problem, goal, impact tiles, mock, decision | **No requirement-with-acceptance record**, no metric record, no non-goals, no doc type |
| **Business case** | 1 the ask in one paragraph; 2 cost and benefit over time; 3 assumptions, each with owner and confidence; 4 sensitivity (best, base, worst); 5 recommendation and risks | impact tiles, options, chart (bar, line), table, risk, decision | **No assumptions register**, no scenario or sensitivity view, no totals, payback or NPV from a table, no stacked or area chart, no cost-model table with sums |
| **Data / analytics readout** | 1 the question; 2 headline finding first; 3 charts that state n and caveats; 4 definitions and source; 5 next step | `data-report` type; chart with percent axis, n and min-n hatch, Data table; risk as caveat; term for definitions | Kinds (stacked, funnel, sparkline, small multiples); period-over-period compare side by side; query or snapshot date field; chart-to-claim highlight link (gap review 2.5) |
| **Post-mortem** | 1 summary and impact; 2 timeline; 3 root cause and contributing factors; 4 what went well and badly; 5 action items with owner and date | `timeline` record, flow, claim, risk | **No action-item record** (owner, due, status); no severity field; no causal-chain view; no doc type |
| **Roadmap / status update** | 1 status (on track, at risk, off); 2 progress since last update; 3 next; 4 blockers and risks; 5 decisions needed | timeline, risk, decision trail strip | No status field; **no "since last update" view** (gap review C10); owner and last-updated only on library cards (gap review 6.1); no doc type |
| **Meeting notes** | 1 date and attendees; 2 agenda; 3 decisions; 4 action items; 5 notes | Notes intake (plain notes into pending records, `src/doc-types.ts`), decision, note record | No action items, attendees or date metadata; no template |
| **Onboarding guide** | 1 goal and prerequisites; 2 ordered steps with a check each; 3 glossary; 4 who to ask; 5 where next | term, note, sequence, flow, mock | No checklist or progress record; persistent outline and in-doc search missing (gap review 4.5, 4.6); no link between docs (4.7) |

**Pattern.** Three records unlock most of the table: an **action item** (owner, due, status) for post-mortem, meeting notes, status and PRD follow-ups; an **assumption** (statement, owner, confidence, what breaks if wrong) for business case, research and PRD; a **requirement** (statement plus acceptance check) for PRD and technical design. Add a **status line** on the doc (draft, in review, decided, superseded) and a sign-off, and ADR, roadmap and RFC are mostly covered. Doc types themselves are cheap: `DOC_TYPE_INFO` is a registry of sections and starter ops, and PLAN line 301 already says record types are registries.

---

# Part 3. Technical-research superpowers, gap by gap

### 3.1 Linking to code across several repos (the cite system)
- **Exists [verified, README "Researching code"]:** `src="reap:src/holds/ttl.ts#L10-L24"`, a `repos:` map in the doc's frontmatter, `docto cite-check` with a hash of the cited lines, drift shown as "Code changed since <day>", `check --strict` for CI, an MCP `cite_check` with `--repo-root`, secret files never read.
- **Missing:** (a) the reader sees "reap, src/holds/ttl.ts, lines 10 to 24" as words, so **the cited code cannot be read in the doc**; (b) no link to the code on the company's forge (only a content hash is stored, no remote URL or commit SHA) [inferred from the README]; (c) lines drift on every refactor and the only anchor is a line range, no symbol anchor; (d) `repos:` is repeated per doc, no shared workspace file [inferred: only frontmatter and `--repos` are documented]. Notion and Confluence have nothing like cite-check, so this is the strongest differentiator and the most worth finishing.
- **Pick:** at build time embed the cited lines as a collapsed excerpt under the evidence chip (path, lines, the day it was read), and let the repo map carry an optional `url` template so a line range becomes a permalink. Symbol anchors later. Size M.

### 3.2 Data-flow diagrams and traces
- **Exists [verified]:** `flow` (dagre layout, link nodes to records, neighbour highlight, pan and zoom, List view, Play and step for flow and sequence in `src/playback.ts`), `sequence`, `diagram` (Mermaid subset drawn at build), mock traces that reuse flow layout.
- **Missing:** a payload or state per hop (what moved, before and after); lanes for front end, back end and data store (subgroups exist but are generic); playback for mock traces, which `src/playback.ts` never references (gap review 3.3).
- **Pick:** optional `layer=` on flow nodes and sequence participants that draws swimlanes, and a `data` line per edge shown during playback. Size M. Reuses the engine, no new dependency.

### 3.3 Schema and table changes
- **Exists:** nothing specific. A table can be a pipe table in a note; a flow can draw boxes. **No ERD, no before/after schema diff** [verified: no schema or migration handling in `src/`, README or PLAN].
- **Options:** (a) status quo, a pipe table per table; (b) a flow with a box per table, poor for columns and keys; (c) a new `schema` record holding a small fenced subset (tables, columns, types, pk, fk, with `+` `-` `~` marks), drawn at build time as a column table per table, an ERD view reusing dagre, and a Before/After switch.
- **Pick (c).** The marks (+ added, - removed, ~ changed) must read without colour (DESIGN.md: never colour alone; pink and amber are reserved for decided and draft), which a bespoke renderer controls and a generic diagram does not. Evidence records cite the migration file by line range. Flip to (a) only if schema changes are rare in Blake's docs. Size M.

### 3.4 Repos and the design system as context
- **Exists [verified, README line 196, `src/mock-tokens.ts`, `skills/doctopus-mock/SKILL.md`]:** `docto mock-tokens <repo>` reads CSS custom properties, the written-out part of a Tailwind theme and JSON token files, each with file and line as a ready citation; the mock skill tells Claude to read the component library by hand (step "Components") and cite each file.
- **Missing:** a component **inventory** (exports, props, variants with file and line; only a manual step); Storybook or design-system docs as a source (no mention in `src/` or the skills); SCSS, JS theme objects and CSS-in-JS (gap review 3.5); an MCP tool for the extractor (the README tool list has none, so an agent needs a shell); a **workspace config** naming repos, design system and allowed roots once.
- **Pick:** three small pieces in this order: (1) a `docto.config` at the docs root with `repos`, `design-system` and `repo-root`s, read by `cite-check`, `mock-tokens` and MCP; (2) `docto inventory <repo>` for components, with story names and arguments read from static `*.stories.*` files or a built `index.json` (format **unverified**; confirm with ctx7 before building); (3) MCP tools `mock_tokens` and `inventory`, read-only, same confinement as `cite_check`. Sizes S, M, S.

### 3.5 Mock fidelity
- **Exists [verified]:** token-matched composed mock, no JavaScript, system font, at most 6 screens of 4 KB each (`src/mock.ts:10-11`), cosmetic inputs, worked example `examples/reap-mock/`.
- **Missing:** beside-the-prose placement and linking a paragraph to a step (gap review 3.1, 3.2); device frame; the product's font; real component states.
- **Pick:** keep the static, no-script mock and add a **fidelity ladder**: rung 1 composed from tokens (today); rung 2 a screenshot of the real Storybook story or page as a `figure` with hotspots (highest fidelity for existing UI, no new engine); rung 3 an embedded subset woff2 of the product font under a byte cap (`src/fonts.ts` already embeds one face). Size S per rung; rung 2 needs `inventory`.

### 3.6 Change log and comment history
- **Exists:** decision trail with "Changed <date>" chips (`src/decisions.ts`); comments with replies and a round trip; `recordHash` in comment anchors marks a comment outdated when its record changes (gap review C10).
- **Missing:** any text change log.
- **Pick:** derive it from git at build. Hash each record per commit of the doc file, then show a "What changed" panel (since a chosen date or the last share) and a per-record changed chip. No new store and no 7, 30 or 90 day limit. Comment history stays in `reviews/*.json`. Size M. Outside git, the fallback is the share-time hash list (gap review C10).

---

# Part 4. Beauty

### What the references say (fetched)
- **Measure.** "Aim for an average line length of 45-90 characters, including spaces" (Butterick) [line-length](https://practicaltypography.com/line-length.html). We are at 62ch: right.
- **Size and leading.** iA: "Georgia 16px was a good benchmark for body text sizes" (and becoming obsolete on high-resolution screens); "140% is a good benchmark" for line height, tighter at closer viewing; serifs "don't render sharply enough" below 12 px; prefer dark grey over pure black on bright screens; the leading "lets the text breathe" [iA](https://ia.net/topics/responsive-typography-the-basics). We use 17 px at 1.7 (DESIGN.md), roomier than iA's benchmark, and 12 px serif labels at the edge of its limit.
- **Colour.** Stripe moved to a perceptually uniform space so lightness compares across hues, and made contrast predictable: colours five levels apart pass for small text [Stripe](https://stripe.com/blog/accessible-color-systems). Linear generates themes in LCH from three inputs (base, accent, contrast), limits accent chrome for a neutral feel, darkens text in light mode and lightens it in dark mode, and sets headings in a display cut [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui). We already use OKLCH tokens with contrast checks; what Linear adds is **restraint in accent** and fewer variables.
- **Density and alignment.** Linear: "reduce visual noise, maintain visual alignment, and increase the hierarchy and density"; alignment is "something that you'll feel after a few minutes".
- **Not inspected:** Notion's best pages, Medium, Are.na and Apple's documentation (the Apple page returned no body text); I do not cite them. Motion: no fetched source; I recommend nothing new, only keeping what exists (citation sweep, reading rule, reduced motion honoured per DESIGN.md).

### What the current pages look like (two committed screenshots, one demo doc)
Observed in `docs/render-check/calm-1440-light.png` and `calm-390-dark.png`:
- At 1440, text stops about 790 px in, a column of about 620 px inside a 1100 px board; the right 45% of the screen is empty.
- A 2 px pink rule spans the full board over each section, wider than the text under it. Five sections, five heavy pink bars; the "Decision trail" heading is lighter and larger than the others.
- The header is four outlined boxes in bold serif (View, Share, Jump to, Dark).
- The chart is about 710 px wide against 620 px of text, so its right edge does not align; three bars carry a 0 to 100% frame and fill much of the viewport.
- Pending review is an amber dashed group with its own label in the middle of a reader page; a colour emoji in a quote breaks the navy and pink palette.
- Dark mode at 390 is good: navy paper, warm ink, pale chart bars, readable. It is the most distinctive thing about the product.
- One serif for everything, including 12 px uppercase letter-spaced labels such as "FOLLOW-UP QUESTIONS" and "PO PULL".

### Ten changes, ranked by effect on beauty for the cost
| Rank | Change | Grounded in | Size |
|---|---|---|---|
| 1 | **Calm the section rhythm.** Replace the full-width pink rule over every section with a short mark or a hairline at the text width; one heading style for all sections including Decision trail. | Screenshot: five heavy rules, mismatched headings | S |
| 2 | **Use the wide screen: a margin rail.** At 1100 px and up keep text at 62ch and put a sticky outline with reading progress, margin queries, comments and sources in the right column. Merges the gap review's outline (4.6) and discussion panel (4.4). | Right 45% empty at 1440 | M |
| 3 | **Quiet the header.** Text buttons, not four outlined boxes; wordmark, title, lens, Share; the rest under a menu. | Screenshot header | S |
| 4 | **Spend the pink once.** Brand pink for focus, wordmark and one header rule; ink for rules and link underlines. Today pink is also the decided colour, so one hue carries two jobs. Take the Linear lesson: fewer accent surfaces. | DESIGN.md Colour; Linear essay | S |
| 5 | **One width scale.** Text 62ch; a "wide" width for charts, tables, figures and mocks with the same left edge and an aligned right edge; thinner bars with more gap. | Chart wider than text | S |
| 6 | **Type tune.** Labels at 13 px or more at weight 600 (iA's 12 px serif limit), try 1.55 to 1.6 line height at 17 px against 1.7, `text-wrap: pretty` on paragraphs, tabular numerals in tables. Compare at 390 and 1440 before committing; this is a taste call for Blake. | iA essay; DESIGN.md type scale | S |
| 7 | **Code blocks that read.** Monospace, soft tint, scroll fade, copy button, line numbers for cited code; syntax colour only with a build-time highlighter, which needs Blake's OK to add a dependency (PLAN line 104 sets that rule for dagre). | `src/render.ts:706`; no highlighter in `package.json` | S style, M with colour |
| 8 | **A cover at the top.** Title, status, owner, last updated and the decision in one glance (gap review 6.1). | Screenshot shows only "Approved by" and a pull line | S |
| 9 | **Collapse pending chrome in the reader.** One doc-level "N records still pending" chip instead of an amber group inside the reading flow; full marks stay for the author (gap review 5.1). Also have `check` warn on colour emoji in body text. | Amber group mid-page in screenshot | S |
| 10 | **Cited code in place.** The excerpt from 3.1, collapsed under the evidence chip, so the reader sees the real lines without leaving. | README: citation shown as words | M |

Not recommended: new motion, gradients, illustrations, cards or shadows. DESIGN.md's printer's-proof concept ("no cards, no shadows on content") is the right restraint and none of the references argue against it.

---

# Recommended order of the next 8 slices

Merged with the gap review's build order. **E#** = existing slice number in the gap review; **NEW** = added by this audit. Slices 1 and 2 of that review are done, so E3 to E8 are what remain.

| Order | Slice | Label | Size | Why here |
|---|---|---|---|---|
| 1 | **Calm pass 2 and reading rail**: beauty changes 1 to 6, 8, 9; sticky outline, Print/PDF button, search in doc (gap review 4.1, 4.5, 4.6, 6.1) | NEW (absorbs E7's outline, cover, print button and in-doc search) | M | Cheapest change that makes every doc look better; every later slice is judged against it; needs render-check at 390 and 1440, light and dark |
| 2 | **Code you can read**: code block style, cited-code excerpt, forge permalink template, line numbers; decide the highlighter | NEW (3.1, beauty 7 and 10) | M | The strongest differentiator against Notion and the first thing an engineer judges |
| 3 | **Schema record**: before/after tables, ERD view, `+` `-` `~` marks, layer lanes and per-edge data on flows | NEW (3.2, 3.3) | M | Named in Blake's list; nothing exists; reuses dagre |
| 4 | **Context kit**: `docto.config`, `docto inventory` (components and stories), MCP `mock_tokens` and `inventory` | NEW (3.4) | M | Needed before the mock slice can match the real product; lets the research skill build against the real design system |
| 5 | **Mock beside the doc with data flowing**: sticky side panel, numbered steps tied to prose, device frame, playback and payload chips on traces, story-screenshot rung | E4 (plus 3.5) | L | Blake's headline ask; after 4 so fidelity is real |
| 6 | **PO doc kit**: doc types ADR, PRD, business case, post-mortem, status; records action item, assumption, requirement; status line and sign-off kind | NEW types and records; sign-off and doc or section comments from E6 (C11, C12) | M | Opens the business-case and PO-share half of the goal at registry cost |
| 7 | **Charts and data grid**: stacked, area, funnel, sparkline, scenario compare; legend toggle, pinned tooltip, grid with CSV paste | E5 (plus business-case kinds) | L | Business case and readout need the kinds; interactivity second |
| 8 | **What changed since, from git**: per-record change chips, "since share" list, last-seen badge, history list with diff | E6 (C4, C10) merged with E8 (history, 4.3) | M | Needs git and record hashes only; hosting stays parked |

Deferred past 8: **E3 Write like Notion** (slash menu, drag, no-reload, paste and drop, Cmd+Z). It is still the largest honest gap in editing feel (Part 1 row 14), but most docs are written by Claude through the skill and MCP, so it moves last. Also the **hosting decision** in E8 (Blake's call).

**What would change this order.** If the next real doc is for a PO, swap 6 ahead of 2 to 4. If Blake writes docs by hand more than agents do, move E3 up to 3. If the highlighter dependency is refused, slice 2 shrinks to S.

---

## Not inspected
- Any fresh render: no build was run (the role cannot execute `node`), so no new screenshots; looks come from two committed ones. Print output, the Visual lens, mocks and charts at 390 were not seen this session.
- Notion's own forum, Reddit and Hacker News: not retrievable by search; Notion's offline help page 404'd; Apple's typography page returned no body.
- Medium, Are.na, Notion's showcase pages and Stripe's and Linear's actual docs as reading surfaces; only their design essays were read.
- Storybook's `index.json` format and any highlighter library (version, size, licence): not checked against docs; both need ctx7 before building (CLAUDE.md).
- The gap review's measurements were not re-run; anything in it marked "browser" is carried over.
- Per-doc-type must-haves are my judgement, not fetched standards.

## Sources (fetched 2026-12-07 unless marked)
- Notion help, charts: https://www.notion.com/help/charts
- Notion help, export: https://www.notion.com/help/export-your-content
- Notion help, history and trash: https://www.notion.com/help/duplicate-delete-and-restore-content
- Notion blog, faster page load (2021-04-21): https://www.notion.com/blog/faster-page-load-navigation
- Review, 2026 edition: https://hackceleration.com/notion-review/
- Personal annoyances list (2024-01-26): https://nerdymomocat.github.io/posts/my-annoyances-with-notion
- Full-width how-to (search result only, not fetched): https://plusai.com/blog/how-to-remove-the-horizontal-scrollbar-underneath-database-tables-in-notion/
- Butterick, line length: https://practicaltypography.com/line-length.html
- iA, responsive typography: https://ia.net/topics/responsive-typography-the-basics
- Stripe, accessible color systems: https://stripe.com/blog/accessible-color-systems
- Linear, how we redesigned the UI: https://linear.app/now/how-we-redesigned-the-linear-ui
