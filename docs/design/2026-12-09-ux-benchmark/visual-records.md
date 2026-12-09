# Visual records: external benchmark

Date: 2026-12-09. Role: ui-designer, read-only. Scope: flow, sequence, timeline, chart, table, code, schema, mock (options and callouts noted only). Non-goals: flow or IA changes, new record kinds, any build.

Tags: `observed` = screenshot in `shots/` (width in the file name, light theme), `reference` = fetched or searched this session (2026-12-09), `predicted` = my judgement, not rendered. System of record: `DESIGN.md` (printer's proof; pink = decided or proposed, amber = draft or flagged, navy brand for chrome; 2px radius; no cards; 44px targets). Rulings applied: implied UI, simple by default, hover-only cue.

The live page already carries a proposal for most kinds. Each section says what that proposal covers, then the one pattern the benchmark adds on top. Nothing here replaces an approved proposal.

## Cross-cutting findings (observed)

- One idea runs through the best references: **the prose points at the drawing**. Ciechanowski colour-codes a word and the part it names [W1]; Code Hike links a phrase to code lines [W2]; Datawrapper numbers an annotation and repeats the number in a key [W3]. Doctopus already has the mechanism (hover or focus marks a quote, U4). It stops at text; it does not reach into a drawing yet.
- Playback chrome outweighs the drawing. Flow, sequence and mock each carry a grey "N STEPS" strip, a solid Play button, two boxed arrows and a dot row (`flow-1440.png`, `sequence-1440.png`, `mock-1440.png`). Play is the heaviest thing on the page, against "one solid fill: Add record".
- Frames do not hug content. The flow frame is about 55% empty at 1440 (`flow-1440.png`); the phone bezel is about 75% empty (`mock-1440.png`).
- For `ui-walkthrough`: reference figures render as blank grey boxes at 1440 in my captures (`chart-1440.png`, `code-1440.png`, `mock-1440.png`) but the image shows at 390 (`chart-390.png`). Possibly lazy loading in an element capture; not confirmed as a bug.

## Flow

- **Best in class.** WRITER: canvas on top, run log under it, one row per step with status, a Trace button and a time [M1]. Gumloop: "Current run" panel beside the canvas, each node a row that opens its inputs and outputs [M2]. AirOps: a "Step N" chip on every node, so order needs no arrow reading [M3]. Datawrapper: annotations become a numbered key under the chart on mobile "to prevent overlap and cropping" [W3].
- **Doctopus today.** `flow-1440.png`: labels near 9px, plot in the top 45% of its frame, then strip, Play, arrows, dots, "List view". `flow-390.png`: the whole drawing is scaled to the column and no label can be read.
- **Gap.** The already proposed fix (words when they fit, numbered chips when not) solves collisions. It does not solve the 390 scale or the chrome weight, and the step list is still a second thing hidden behind "List view".
- **Pattern: the step list is the playback.** Numbered rows under the drawing in Play order (the Datawrapper key). Pressing or arrowing a row lights that hop and pans to it; the current row carries the 3px brand rule already used by the mock step list. Play becomes a text control on the list's first line; strip, dots and boxed arrows go. Frame height fits the drawing. Under 700px the list leads and the drawing is a pannable strip above it. Effort **M**.

## Sequence

- **Best in class.** Eraser: `autoNumber`, activation bars, and `loop` / `alt` / `opt` / `par` blocks with a label [W4]. Swimlanes.io: bold, code and links inside message labels, notes as plain text blocks [W5].
- **Doctopus today.** `sequence-1440.png`: clean lifelines, dashed returns, one dashed note box, wrapped labels. `sequence-390.png`: falls back to "Reader → Viewer *text*" rows, and the note reads "Note over Server" then ": build context..." on a second line with a stray colon.
- **Gap.** No message numbers (already proposed), no way to show a branch or a loop, and the 390 note row leaks source syntax.
- **Pattern: numbered messages (as proposed) plus labelled brackets.** An `alt` or `loop` is a hairline bracket in the left gutter of the drawing with a small-caps word, not a filled box; in the 390 list it is an indented group under that word. Fix the note row to "Server: build context..." in italics. Effort **S** for numbers and the note row, **M** with brackets (parser change, engineer to size).

## Timeline

- **Best in class.** Linear changelog: the date stands alone and groups everything under it [W6]. Temporal: a Compact view "groups Activities, Signals and Timers logically" instead of one row per raw event; a click opens the full detail [W7].
- **Doctopus today.** `timeline-1440.png`, `timeline-390.png`: calm rail, date column, bold title, one line of detail. Hollow and filled dots are unexplained; a one-day and a two-day gap look the same.
- **Gap.** Small. The proposal (whole row opens, today tick) covers the chrome. Time itself is not drawn.
- **Pattern: say the gap.** Where two rows are more than one unit apart, a graphite "2 days" (or "3 weeks") sits on the rail between them at 12px, tabular. No proportional spacing, so a long gap never makes a tall blank. Effort **S**.

## Chart

- **Best in class.** Observable Plot pointer: only "the point closest to the pointer is rendered", `pointerX` for bars, and "clicking on the chart locks the currently-focused point", so the text can be selected [W8]. Linktree: dashed reference lines labelled at the right edge ("Benchmark", "Your average") and round ticks [M4]. Datawrapper: annotation with a connector, numbered key on mobile [W3]. The Pudding: on a phone "replace hover events with fixed text or annotations" [W9]. Notion charts need a database, have hover labels only, and the help page mentions no annotations [W10].
- **Doctopus today.** `chart-1440.png`, `chart-390.png`: two ticks (0 and the max), direct value labels, dashed pink compare outline, legend above at 390, caption in the rail at 1440. Honest and calm.
- **Gap.** The proposal (round ticks, a snapping readout in a fixed line) matches Plot and The Pudding. What is missing is the step that makes it a Doctopus chart: the value cannot be asked about.
- **Pattern: lock the readout, then ask.** A press (or Enter) pins the snapped point; the fixed line above the plot is real, selectable text ("Flow: needed 1,182 px, given 878 px"). Selecting it opens the same Ask as any sentence, and the comment's dot sits on that point. Add one optional reference line per chart (hairline, dashed, labelled at its right end). Effort **M** on top of the proposed readout.

## Table

- **Best in class.** Datawrapper tables: bar, heatmap and mini line columns inside cells, "first column sticky" for "very wide tables", sortable selected columns, a mobile fallback [W11]. Attio (already cited on the page): the name column stays put. Plane and Productboard doc tables: boxed grid with a grey header, the generic look to beat [M5][M6].
- **Doctopus today.** `table-1440.png`: hairline rows, graphite header, no box; reads like a set table, better than [M5]. `table-390.png`: third column is cut mid-word with nothing to say more is there; a sort caret shows on one header only.
- **Gap.** The proposal (fit to content, sticky first column, edge fade, quiet carets) fixes the 390 cut. After that the table is tidy but still only text: numbers are not compared for the reader.
- **Pattern: a number column can draw itself.** A column marked `--:` with an opt-in attribute draws a slim bar behind each right-aligned figure (brand at a low tint, ink number on top, same scale down the column). No heatmap: tint ramps would collide with the two meaning colours. Effort **S** to **M**.

## Code block

- **Best in class.** Shiki transformers: `[!code focus]`, `[!code word:x]`, `[!code error]`, `[!code ++]` as comments in the source [W12]. Mintlify: `title=`, `highlight={1-2,5}`, `focus=`, `expandable`, `wrap`, and CodeGroup where "each code block's title becomes its tab label" [W13]. Code Hike: Code Mentions, Callout, Fold, Token Transitions [W2]. Cohere and fal: language tabs flush on the block [M7][M8]. Notion: language, wrap, copy, caption, nothing else documented [W14].
- **Doctopus today.** `code-1440.png`, `code-390.png`: real highlighting, a marked line with a 3px rule, Copy behind a hairline, 44px header on every block including a one-line command; the long line is clipped at the column edge.
- **Gap.** The proposal (path as title, no header on short snippets, wide breakout, wrap for shell) brings it level with Mintlify. Nothing ties a sentence to the lines it is about, which is the product's own promise ("detail next to what it explains").
- **Pattern: code mentions.** A phrase in the record's prose can name lines (`[the ttl](#L2)`). Hover or focus on the phrase marks those lines with the existing marked-line style and dims the rest to graphite (Shiki focus); on touch a tap toggles it. No new control, no hint text. Effort **M**.

## Schema

- **Best in class.** Supabase visualizer: one glyph per column for key, identity, unique, nullable, with a legend line at the foot [M9]. Twenty: each object box shows a few fields then "N fields" to open the rest [M10]. Vercel (Neon): dense boxes, FK lines land on the exact column row [M11]. dbdiagram: collapsible table groups and a version compare [W15].
- **Doctopus today.** `schema-1440.png`: summary line, Changes / Before / After and Tables / ERD, per-row change words with symbols. None of the references shows a diff this readable. Flaws: every row of an added table is tinted, so "added" and "changed" are the same grey; `schema-390.png`: Notes is cut off.
- **Gap.** The proposal (three distinct marks, unchanged table as one line, two-line rows on a phone) closes both flaws. Left open: a foreign key is only text.
- **Pattern: a key is a link.** "FK → orders.id" scrolls to and flashes that column (the flash flows already use for a linked node); in the ERD, focus on a box thickens only its own relation lines. Effort **S**. `predicted`, not rendered.

## Mock

- **Best in class.** Arcade: a hotspot on the thing to press and a scrub bar of steps [M12]. Navattic: a pulsing beacon on the target and "1 of 7, Next" in the step card [M13]. WRITER and Gumloop: the run log beside the canvas, a row per hop [M1][M2].
- **Doctopus today.** `mock-1440.png`, `mock-390.png`: phone bezel with three lines of content in a tall empty frame, "MOCK, NOT BUILT", Phone / Desktop, step list. The caption has to say "Press Book Mara and look for what happens".
- **Gap.** The proposal (data path pane that stays in view) matches the run-log pattern. The reader still has to be told what to press.
- **Pattern: a beacon, and a frame that fits.** The next step's control carries a 2px brand ring that pulses twice then rests (static ring under reduced motion; opacity and transform only, about 600ms). The bezel's height follows the screen's content between a floor and the current cap. Captions can then drop the instruction. Effort **S** to **M** (the ring is drawn inside the iframe by the bootstrap: engineer to confirm).

## Options and callouts (outside my area, observed only)

Options (`chart-1440.png`, `chart-390.png`): boxed, grey header, stacks to labelled cards at 390, which works. Its box is the one place the page looks like [M5]; give it the pipe table's hairline skin (**S**). Callouts: the page's own pick (a word per tone) is right; not benchmarked here.

## Trends: three that fit, three to skip

- Fit: numbered key as the phone fallback [W3]; fixed readouts over floating tooltips [W8][W9]; prose linked to figure parts [W1][W2].
- Skip: sticky scrollytelling (The Pudding itself says only when the transition is "truly meaningful" [W9], and one view is a ruling); canvas chrome such as minimaps and zoom bars [M9][M11] (a record is a figure in a doc, not a workspace); icon and pastel colour modes on nodes [W4] and dark glossy code panels (Resend, seen in the Mobbin pull) since both break the two-meaning-colour rule and the proof look.
- Taste check: the moment to remember is touching a phrase and watching the line of code, the hop or the bar answer. That is the one a person would screenshot. `critic` should judge it, not me.

## Ranked top 5

1. **Flow: the step list is the playback, frame fits, list leads at 390.** Fixes the most visibly broken record and removes the heaviest chrome. M.
2. **Code mentions** (phrase marks lines). Cheapest proof of "prose points at the drawing". M.
3. **Chart: lock the readout, then ask.** Builds on the approved readout; no reference product lets you comment on a data point in a doc. M.
4. **Mock: beacon and fitted frame.** Removes instruction text, in line with implied UI. S to M.
5. **Table: a number column draws a slim bar.** Small, and the clearest step past Notion's simple table. S to M.

Then: schema key links (S), timeline gap labels (S), sequence brackets (M).

## Not inspected

Dark theme; 320 width; hover, focus and playing states; author mode; print. All 390 captures carry a "Changed since 15:18" panel over their lower part (another session was editing the doc) and a floating comments button; I could not dismiss it. NYT blocked the fetch; Observable's own site returned 429 (Plot docs read from its repo). Not fetched: Stripe Press, Vercel docs, Excalidraw, tldraw, Mermaid Live; Whimsical, dbdiagram and Stripe quickstart pages were fetched but showed no visual detail, so nothing about their look is claimed. No contrast pairs computed: no new colour is proposed; every pattern reuses brand, graphite, hair and the marked-line style.

## References (all 2026-12-09)

Mobbin (web): [M1] [WRITER](https://mobbin.com/screens/2368f17d-4fcc-4590-912d-08cb39245dab?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M2] [Gumloop](https://mobbin.com/screens/224b7136-c3ff-4d7a-8a88-c76591716761?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M3] [AirOps](https://mobbin.com/screens/4834f2ed-49f1-4015-bec7-e47ba07c922a?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M4] [Linktree](https://mobbin.com/screens/a3c353b2-54c2-4451-88f3-d3fe328bae27?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M5] [Plane](https://mobbin.com/screens/8f57d90e-2bc1-450a-a670-c26de50fb02c?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M6] [Productboard](https://mobbin.com/screens/20359f90-5379-48d4-8069-26848c0b5d1d?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M7] [Cohere](https://mobbin.com/screens/05a4c027-824e-4426-a2ef-2dfb4c311721?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M8] [fal](https://mobbin.com/screens/f5760b25-bcc4-4ea4-a6e4-ae5561275a3d?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M9] [Supabase](https://mobbin.com/screens/c85a4e1b-6afe-431f-843f-fa561d034234?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M10] [Twenty](https://mobbin.com/screens/5cef3d3f-8af5-4353-9da9-e2d955a6ebb1?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M11] [Vercel](https://mobbin.com/screens/817a3207-0185-423e-9313-37472ef382f9?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M12] [Arcade](https://mobbin.com/screens/155798ab-23e8-4662-9854-32fe21adc33d?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) · [M13] [Navattic](https://mobbin.com/screens/6b715e33-1c01-449b-ae1e-94d292809a91?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

Web: [W1] https://ciechanow.ski/mechanical-watch/ · [W2] https://codehike.org/docs/layouts/scrollycoding · [W3] https://www.datawrapper.de/academy/how-to-create-text-annotations · [W4] https://docs.eraser.io/docs/syntax-2 · [W5] https://swimlanes.io/ · [W6] https://linear.app/changelog · [W7] https://docs.temporal.io/web-ui · [W8] https://raw.githubusercontent.com/observablehq/plot/main/docs/interactions/pointer.md · [W9] https://pudding.cool/process/responsive-scrollytelling/ · [W10] https://www.notion.com/help/charts · [W11] https://www.datawrapper.de/tables · [W12] https://shiki.style/packages/transformers · [W13] https://www.mintlify.com/docs/create/code · [W14] https://www.notion.com/help/code-blocks · [W15] https://dbdiagram.io/home

Mobbin usage notice, passed on as required:

---

**Your Mobbin AI usage is high this month**

Usage is unlimited during beta. If your usage stays at this level, you may need to purchase more credits once limits take effect. [View usage and plan options](https://mobbin.com/settings/billing-and-usage?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
