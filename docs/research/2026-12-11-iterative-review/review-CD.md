# Round 2 component review: batch C (drawn records, part 1) and batch D (drawn records, part 2)

2026-12-11, ui-designer, read-only. Judged against `principles.md` (P1..P24) and `DESIGN.md`. Main f4330b6, author servers 4852, 4844, 4853, 4848, 4854.

DEGRADED: single-context (impeccable critique wants two isolated assessments and its detector; this role has no sub-agent tool and its shell is blocked by the role guard, so `context.mjs` and `detect.mjs` were not run). Findings are one reviewer's read of live renders.

STATUS: complete for what was rendered; the coverage gaps below are real and not small.

Evidence tags: `observed` = a shot in `shots/` (every file name below lives there), `code` = file pointer from `components.md` (this role has no grep, so no line was confirmed), `predicted` = judgement with no render. Pixel sizes are read off shots, not measured in the DOM, so "about 10px" is `predicted` until a builder checks the rule.

## Coverage

| Component | 1440 light | 1440 dark | 390 light | 390 dark | Interaction tried |
|---|---|---|---|---|---|
| Diagram (4852) | yes | no | no | yes | none (shares the flow player) |
| Flow (4852, 4844, 4854) | yes | yes (4854) | yes (4854) | yes (4854, 4844 full page) | Play to the end, canvas hover, node hover |
| Sequence (4852) | yes | yes (playing) | no | yes (playing) | Play |
| Record graph | no | no | no | no | not found on the 4844 page; DESIGN.md says the Menu has no Record graph item, so it is CLI only (`docto graph`). Not reviewed. |
| Chart (4853, 4854) | yes (4853) | yes (4854) | yes (4854 funnel) | yes (4854) | none (Data table not opened) |
| Timeline (4852) | yes | yes (row open) | no | yes | Details opened |
| Schema (4848) | yes (ERD) | no | yes (full page) | no | ERD pressed |
| Mock (4854, 4844, 4852) | yes (4852, in a flow shot) | yes | yes | yes | none inside the frame |

Not seen: record graph; schema in dark; schema Before and After; ERD at 390; chart Data table; the mock's press-trace panel, Desktop and Present; node click-through (it would navigate, left alone); neighbour highlight (a node hover showed no dimming straight after playback, cd-4852-flow-nodehover-1440-light.png, so it is unconfirmed either way); keyboard focus states; 320 width; print; reduced motion.

Nothing was saved or approved. Side effects to know about: the theme was switched through the Menu on 4852, 4844 and 4854 to get dark shots, and switched back on 4852. On 4844 and 4854 the page was already light again after a reload (no "Light" item in the Menu), so a manual theme choice does not seem to survive a reload: one for the theme lane.

**Shot naming warning.** `emulate_media` dark had no effect on any of the five ports (P20, theme lane). Three full-page files taken in that pass are named dark but render light: `cd-4853-full-390-dark.jpeg`, `cd-4848-full-390-dark.jpeg`, `cd-4854-full-390-dark.jpeg`. Treat them as 390 light. Every other `-dark` file below was taken after the Menu switch and is dark.

## Shots

| File | What it shows |
|---|---|
| cd-4852-full-1440-light.jpeg | doctopus-research, whole page |
| cd-4852-diagram-1440-light.png, cd-4852-diagram-390-dark.png | diagram record with its step list |
| cd-4852-flow-1440-light.png | flow record at rest |
| cd-4852-flow-hover-1440-light.png | pointer on the flow record, mock panel beside it |
| cd-4852-flow-playing-1440-light.png, cd-4852-flow-playing-late-1440-light.png | playback at step 2 and after the last step |
| cd-4852-flow-nodehover-1440-light.png | pointer on a node: zoom controls and comment button appear |
| cd-4852-sequence-1440-light.png, cd-4852-sequence-390-dark.png | sequence at rest (light), playing (390 dark) |
| cd-4852-sequence-playing-1440-dark.png | sequence playing, step 1 |
| cd-4852-timeline-1440-light.png, cd-4852-timeline-390-dark.png, cd-4852-timeline-open-1440-dark.png | timeline, and with the first row open |
| cd-4844-full-1440-light.jpeg, cd-4844-full-390-dark.jpeg | why-doctopus, whole page |
| cd-4844-flow-1440-dark.png | misnamed: the first figure on 4844 is the mock, not the flow |
| cd-4853-full-1440-light.jpeg, cd-4853-chart-1440-light.png | problem-doc whole page, weekly chart |
| cd-4848-full-1440-light.png, cd-4848-erd-1440-light.png, cd-4848-erd-390-light.png | schema-refunds whole page, ERD at 1440, top of page at 390 (ERD not in view) |
| cd-4854-mock-390-light.png, cd-4854-mock-390-dark.png, cd-4854-mock-1440-dark.png | mock in the product's own look; at 1440 two mocks in one viewport |
| cd-4854-chart-line-390-light.png, cd-4854-chart-line-390-dark.png, cd-4854-chart-line-1440-dark.png, cd-4854-chart-funnel-390-light.png | charts |
| cd-4854-flow-390-light.png, cd-4854-flow-390-dark.png, cd-4854-flow-1440-dark.png | flow record |

## Health score (Nielsen, drawn records as a set)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Playback marks the step in the list and on the drawing. No cue that a canvas scrolls sideways. |
| 2 | Match with the real world | 3 | Plain words in steps and charts. "Mock, not built" is honest. |
| 3 | User control and freedom | 3 | Pause, previous, next on the sequence; the flow has Play only. |
| 4 | Consistency and standards | 2 | Two players, two segmented controls, three label styles across five records. |
| 5 | Error prevention | n/a | Nothing to get wrong in these records. |
| 6 | Recognition over recall | 3 | Step lists are visible, too visible. |
| 7 | Flexibility and efficiency | 2 | Zoom is hover only and small; no keys seen. |
| 8 | Aesthetic and minimalist | 2 | Captions printed twice, step shown three times, a list three times the height of its picture. |
| 9 | Error recovery | n/a | No error state rendered. |
| 10 | Help and documentation | 3 | "Press Play" in captions is author text; no standing hint from the tool. |
| | **Total** | **21/32 (66%, Acceptable)** | |

Cognitive load: 3 of 8 fail (single focus, visual hierarchy, progressive disclosure), all from the same cause: the drawing is the front and its text double is set at the same weight right under it.

## Batch C

### C1. Diagram record (4852): fix

The drawing itself is good: ink strokes, brand outlines, one tint, no card inside the card, and it holds in dark (cd-4852-diagram-390-dark.png).

1. **P19 (a wide thing scrolls inside itself, visibly) and P4: the drawing is cut off with no sign it scrolls.** At 1440 it sits in a 576px box and "Rendered doc" runs into a half node at the right edge (cd-4852-diagram-1440-light.png). At 390 two of eight nodes show and a third is cut at "Le" (cd-4852-diagram-390-dark.png). Nothing says there is more to the right. Fix: keep natural size, start scrolled to the first node, and fade the cut edge to paper over 24px with a `--hair` rule on that side (drawn only while the region really scrolls). Under 700px lay the flow out top to bottom (DESIGN.md already promises "Narrow variant under 700px"). `src/flow-layout.ts`, `src/flow-view.ts`, `src/diagram.ts`. M.
2. **P19: node labels are about 10 to 11px** on the Mermaid-sourced diagram (cd-4852-diagram-1440-light.png), while the flow on 4844 sets the same boxes at about 14px (cd-4844-full-1440-light.jpeg). Fix: one node label size, `--t2`, for both sources; edge labels stay `--t1`. `src/diagram.ts`. S.
3. **P6: the title is printed twice**, bold above the drawing and again in graphite under the step list (cd-4852-diagram-1440-light.png, cd-4852-diagram-390-dark.png). See X1.
4. The step list: see C2.1.

### C2. Flow record (4852, 4844, 4854): fix, with one rethink (the player)

Best state seen in either batch: the 4844 flow at 1440 runs top to bottom at full width, labels at reading size, in one bordered region (cd-4844-full-1440-light.jpeg). Playback is user-started, marks its row with a 3px rule, dims the rest and pans the canvas to follow (cd-4852-flow-playing-1440-light.png, cd-4852-flow-playing-late-1440-light.png). Two shots at rest are identical apart from the launcher, so P21 passes for the record.

1. **P4, P5, P8 of Nielsen: the step list is always open and is bigger than the drawing.** 9 rows of 44px under a 200px canvas at 1440 (cd-4852-flow-1440-light.png); at 390 seven rows, half of them wrapped, under a canvas that shows two nodes (cd-4854-flow-390-dark.png). The list restates every arrow. It is the text alternative and it is useful, but it is detail, not front. Rethink R1 below.
2. **P19: at 390 the vertical flow is shrunk to fit.** On 4844 "How a review works" is scaled into the column and its labels read about 6px (cd-4844-full-390-dark.jpeg, size `predicted` from a downscaled full page). The horizontal flows clip instead (C1.1). Two behaviours, both wrong; the fix in C1.1 covers both: never scale below natural size, scroll with a cue.
3. **P18, P7: zoom shows only on hover and its buttons are about 36 by 32px** (cd-4852-flow-nodehover-1440-light.png; absent at rest, cd-4852-flow-hover-1440-light.png). Hover only is right at 1440 (P7). On touch there is no hover, so zoom is unreachable at 390 (`predicted`, no touch render). Fix: 44px hit areas; under 700px drop zoom and rely on natural size plus scroll. `src/flow-tools.ts`. S.
4. **The comment button lands on the node under the pointer** (cd-4852-flow-nodehover-1440-light.png, on "Pending records") and floats over row 1 of the list (cd-4852-flow-hover-1440-light.png). Fix: dock it at the record's top right corner outside the canvas, as it already sits on the diagram (cd-4852-flow-playing-1440-light.png shows it there). Comment lane owns the control; logged as evidence. S.
5. **P3: in the step list a linked node is brand colour and an unlinked one is ink, both bold** (cd-4854-flow-390-dark.png: "Profile view" pale navy, "Booking request" white). It reads as two kinds of step. Fix: all node names ink 600; a linked name gets the normal 1px link underline. `src/playback.ts`. S.
6. **Large dead space at 390:** the canvas is about 190px tall around one 34px row of nodes (cd-4854-flow-390-light.png). Fix: canvas height is the drawing's height plus `--s4` top and bottom. S.

### C3. Sequence record (4852): fix

The player here is the one to keep: caption "Step 1 of 6, Reader to Viewer: highlight text, pick a kind", Play or Pause, previous, next, six dots, and the drawing dims all but the live message (cd-4852-sequence-playing-1440-dark.png). It answers "where am I and how much is left" (P13) in one 44px row.

1. **Zoom controls sit on top of the lane heads.** The minus button covers the end of "Server" and "100%" covers the start of "Model" (cd-4852-sequence-playing-1440-dark.png). Fix: move zoom out of the canvas into the player row, right aligned, or below the lane heads. `src/sequence-view.ts`. S.
2. **P19: lanes are cut at the right at 1440** ("Mod", cd-4852-sequence-1440-light.png), same cause and fix as C1.1 and R2.
3. **P2, P3: "6 STEPS" and "STEP 1 OF 6" are uppercase, tracked, about 12px on a tinted bar** (cd-4852-sequence-1440-light.png, cd-4852-sequence-390-dark.png). DESIGN.md line 9: labels are 14px, sentence case, no tracking. Fix: "6 steps" / "Step 1 of 6" in `--t2` 600 graphite, no bar at rest (the bar earns its tint only while playing). S.
4. **P3: Play is a solid fill** (navy in light, cream in dark), a second solid button next to the mock's selected "Phone" (cd-4852-flow-hover-1440-light.png shows both in one viewport). Fix: `line` variant; the page's one solid stays Add record. S.
5. **List view: boxed lane names make a ragged form.** Linked lanes are 44px outlined boxes, unlinked ones bold text, and at 390 "Note over [Server]" leaves ": build context..." starting a line with a colon (cd-4852-sequence-390-dark.png). Also open at rest in one render and closed in another at 1440 (cd-4852-sequence-1440-light.png against cd-4852-sequence-playing-1440-dark.png), not explained. Fix: plain rows on the flow list's pattern (number, "Reader to Viewer", italic message), linked names underlined, 44px row height from padding not boxes; closed by default at every width. `src/sequence-view.ts`. S.

### C4. Record graph: not reviewed

Not on the page at any port given. See Coverage.

## Batch D

### D1. Chart record (4853, 4854): keep

The strongest drawn record. Hairline axis, tabular values on the bars, two-line date labels, a numbered marker tied to a plain-words note under the plot, and at 1440 the title and source move to the rail so nothing is said twice (cd-4853-chart-1440-light.png). Dark is a designed palette, not an inversion: pale navy bars on night paper, the amber hatch still reads (cd-4854-chart-line-1440-dark.png, cd-4854-chart-line-390-dark.png). At 390 it fits with no sideways scroll (cd-4854-chart-funnel-390-light.png).

1. **P3 (colour carries one meaning): the amber hatch marks a bar that has a note.** On 4854 the 19 Oct and 9 Nov bars are hatched and their only difference is a numbered note (cd-4854-chart-line-390-dark.png); same on 4853 for 4 Nov (cd-4853-chart-1440-light.png). DESIGN.md gives the hatch one job: a bar under `min-n`, or flagged. If these bars are hatched because they are annotated, the numbered marker already says so: draw them as normal bars. If the fixtures flag them on purpose, the chart must say what the hatch means in words, as DESIGN.md asks, and it does not. `src/chart-view.ts`. S.
2. **The compare series is nearly invisible.** "Refund tickets that week" is a dashed pink outline a few px tall at the foot of each bar (cd-4853-chart-1440-light.png). Fix: draw it as a marker line or dot at its value with a 2px stroke, or give it its own small-multiple row; a dashed box at 3px height carries no reading. S.
3. **The legend is orphaned at 1440**: bottom right under the rail, 250px below the title it belongs to (cd-4853-chart-1440-light.png). Fix: legend directly under the title in the rail, before the source line. S.
4. Minor: the funnel prints 54,450 twice, on the axis and on the bar (cd-4854-chart-funnel-390-light.png): drop the top axis label when bars carry values. "Data table" reads about 12px (P19): `--t2`. "Approved by Blake on 2026-12-07" is the only ISO date on the page (review wording lane).

### D2. Timeline record (4852): fix (small)

Calm and right in both themes: a hairline spine, hollow and filled dots, date column, title at body size, and Details opens in place under its own row with a tint (cd-4852-timeline-open-1440-dark.png). P4 passes.

1. **P7, P2: a boxed "Details" button on every row** (three boxes in three rows, cd-4852-timeline-1440-light.png; about 44 by 56px each at 390, cd-4852-timeline-390-dark.png). DESIGN.md: a fold is a plain row with a chevron. The radius also reads about 6px against `--r`. Fix: the row is the toggle (whole row 44px, chevron at the right in graphite, `aria-expanded`), no button box, no "Details" or "Hide" word. `src/timeline-view.ts`. S.
2. `predicted`: filled against hollow dot has no words (2027 is filled; planned? current?). Say it in the row ("Planned") or drop the difference.
3. Caption under the timeline at 14px graphite is the only title it has, which is correct here (no title row above). Keep.

### D3. Schema record (4848): keep, two fixes at 390

It beats a Notion table at the job: a change is a symbol, a word, a struck name and a tint (never colour alone, P3 pass), and the ERD at 1440 is the best drawing in the batch: boxes at natural size, mono columns, a heavy arrow for the added key, a struck removed column (cd-4848-erd-1440-light.png). Segmented controls match DESIGN.md (tint plus 3px rule).

1. **P19: at 390 the tables are cut at the right with no scroll cue**: "FK to cu", a Notes column showing "No" and "nc" (cd-4848-full-390-dark.jpeg, which renders light). In the Changes view the Change column is an empty 80px on every unchanged row, which is what pushes Keys and Notes off. Fix: under 700px drop the Change column and put the symbol and word in the first cell before the name ("~ total, changed"); same edge fade as C1.1 when the region scrolls. `src/schema-view.ts`. M.
2. **P4: the Changes view lists a table with no change.** `customers` shows two plain rows under an empty Change header (same shot). Fix: Changes shows changed and added tables only, then one line "1 table unchanged: customers" that links to After. S.
3. **P2: two bold 17px lines stacked**, the title and then "1 table changed, 1 table added, 1 column added, 1 column removed, 2 columns changed" (cd-4848-erd-1440-light.png). Fix: the count line in 400 weight; the title stays the one bold line. And the mono migration chip wraps mid-phrase at 390 (cd-4848-erd-390-light.png): path only in mono, "lines 2 to 14" in serif graphite (same fix as review-AB A3.2). S.

### D4. Mock record (4854, 4844, 4852): rethink (the sticky panel), fix (the chrome)

What works: the device bezel reads as a drawing, the second mock in the product's own colours is the page's one moment a reader would screenshot (cd-4854-mock-390-dark.png), and the step rows are 44px with a rule on the current one.

1. **P2, P3: five uppercase tracked labels around one phone**: "MOCK, NOT BUILT", "PHONE", "DESKTOP", "SKIP MOCK", "STEP 1 OF 6" (cd-4854-mock-390-dark.png, cd-4852-flow-hover-1440-light.png). DESIGN.md line 61 asks for small caps on the caption, line 9 for sentence case on labels; the doc disagrees with itself and the page follows the louder one. Fix: all five in `--t2` sentence case, 600, no tracking; "Mock, not built" as plain graphite text with no border. `src/mock-view.ts`. S.
2. **P3, consistency: the selected segment is a solid fill** (navy in light, pale navy in dark), where the schema's selected segment is a tint with a 3px rule (cd-4854-mock-1440-dark.png against cd-4848-erd-1440-light.png). Fix: use the schema pattern. S.
3. **P6: "Skip mock" is a keyboard skip link shown to everyone at rest.** Fix: visible on focus only, like "Skip to the doc". S.
4. **The current step is said three times in 120px**: in the caption bar ("Step 1 of 6, Mara Voss"), in the highlighted row directly under it ("1 Mara Voss") and on the screen itself (cd-4854-mock-390-dark.png). Fix: when the step list is visible, drop the caption bar; keep it only in Present, where the list is hidden. And the record title is printed again under the list (X1). S.
5. **Rethink R2: the sticky side panel.** At 1440 on 4852 the mock takes the rail for the whole section, so four drawn records above it lose their width and clip (cd-4852-flow-hover-1440-light.png, C1.1, C3.2). On 4854 two mocks share one viewport, one in the column and the earlier one still stuck beside it (cd-4854-mock-1440-dark.png): two phones, two step lists, and no way to tell which one the prose is about.
6. P20, for the record: the product-look screen is cream on the night page (cd-4854-mock-1440-dark.png). It is the product's own ground, not pure white, and it is the point of the mock. Pass; do not dim it.
7. `predicted`, launcher lane: at 390 the launcher sits on step row 3 of the mock (cd-4854-mock-390-dark.png).

## Cross-cutting

**X1. P6: a drawn record's title is printed twice under 1100px and whenever the record sits in the text column.** Bold above the drawing, then the same sentence in graphite under it: diagram, flow, sequence, mock (cd-4852-diagram-390-dark.png, cd-4852-sequence-390-dark.png, cd-4854-mock-390-dark.png, cd-4854-flow-390-dark.png). DESIGN.md already rules this for the chart ("the title row is not drawn twice") and the chart obeys it. Fix: one rule for every drawn record: the title row is the caption; under the drawing only the source or related line. `src/render.ts` (drawn record branch near 252-265), plus the four views. S.

**X2. Drift between DESIGN.md and the page**, for whoever lands these: line 61 (small-caps caption) against line 9 (sentence case labels); "drawn records are wide" (line 18) against what happens when a mock is in the section (R2); "Narrow variant under 700px" (line 64) is not what 390 renders (C1.1, C2.2).

## Rethinks, two options each

**R1. The player and its step list (flow, diagram, sequence).**
- Option A, one player, list folded: every drawn record with steps gets the sequence's player row (Play as a `line` button, previous, next, dots, and the caption "Step 2 of 9, POST /ask to Records permitted?" only once something has been pressed). The step list becomes a plain fold row "Steps · 9" under it, closed by default, open in print and with script off.
- Option B, list stays open but leaves the column: from 1100px the list sits in the rail beside the drawing; under 1100px it folds as in A.
- **Pick: A.** It serves P4 (shortest visual first, detail folds in place) and removes the two-player split in one move. B keeps 400px of restated arrows on screen at the width where the drawing needs the room least, and it fights R2 for the rail. Cost: M, `src/playback.ts`, `src/flow-view.ts`, `src/sequence-view.ts`. Critic should check the pick.

**R2. The mock's sticky side panel.**
- Option A, inline and wide: the mock is a drawn record like the others, set in the flow where the author put it, bezel on the left edge and the step list beside it from 1100px (list under it below that). No sticky.
- Option B, sticky by opt-in: sticky only when the author marks it (`pin`) and it is the only drawn record in its section; otherwise A. A second mock entering the viewport releases the first.
- **Pick: A.** One simple view is the ruling; a panel that follows you is a second view. It also gives the diagrams their width back with no other change. B is the fallback if Blake misses reading prose beside a live screen. Cost: M, `src/mock-view.ts` and the layout rules in `src/render.ts`. Where a mock sits relative to its prose is partly a flow question: ux-designer should confirm before build.

## Top 6 fixes, ranked

| # | Fix | File | Principle | Observed evidence |
|---|---|---|---|---|
| 1 | Drawings never shrink and never clip silently: natural size, start at the first node, fade plus hairline on the cut edge, top-to-bottom layout under 700px (C1.1, C2.2, C3.2) | `src/flow-layout.ts`, `src/flow-view.ts`, `src/sequence-view.ts`, `src/diagram.ts` | P19, P4 | cd-4852-diagram-390-dark.png (third node cut at "Le"), cd-4852-diagram-1440-light.png, cd-4844-full-390-dark.jpeg (flow scaled to about 6px labels) |
| 2 | One player for flow, diagram and sequence; step list folds to "Steps · N" (R1 option A, C2.1, C3.4) | `src/playback.ts`, `src/flow-view.ts`, `src/sequence-view.ts` | P4, P3 | cd-4852-flow-1440-light.png (9 open rows under a 200px drawing), cd-4852-sequence-playing-1440-dark.png (the player to copy) |
| 3 | Mock leaves the sticky rail and sits inline and wide (R2 option A) | `src/mock-view.ts`, `src/render.ts` | P6, P19, ruling: one simple view | cd-4854-mock-1440-dark.png (two phones in one viewport), cd-4852-flow-hover-1440-light.png (flow clipped beside the panel) |
| 4 | Drawn-record labels to 14px sentence case, no tracking, no solid selected fill: "Mock, not built", Phone, Desktop, "Step 1 of 6", "6 steps"; Skip mock on focus only; Play as a line button (D4.1 to D4.3, C3.3, C3.4) | `src/mock-view.ts`, `src/sequence-view.ts` | P2, P3 | cd-4854-mock-390-dark.png, cd-4852-sequence-1440-light.png |
| 5 | Say it once: the title row is the caption on every drawn record; drop the mock caption bar when its list is visible (X1, D4.4) | `src/render.ts` near 252-265, the four views | P6 | cd-4852-diagram-390-dark.png, cd-4854-mock-390-dark.png |
| 6 | Schema at 390: fold the Change column into the first cell, show only changed tables in Changes, edge fade when a table scrolls (D3.1, D3.2) | `src/schema-view.ts` | P19, P4 | cd-4848-full-390-dark.jpeg (renders light; "FK to cu", Notes cut to "No") |

Next after these (all S): zoom controls off the lane heads and at 44px (C3.1, C2.3); timeline row as the toggle, no boxed Details (D2.1); sequence list view as plain rows (C3.5); chart hatch only for `min-n` or with its meaning in words, and a readable compare series (D1.1, D1.2); one node label size for Mermaid and flow (C1.2).

## For other roles

- critic: R1 and R2 picks are this reviewer's alone; a second read is owed before they are built.
- ux-designer: where a mock sits relative to the prose that explains it (R2); whether neighbour highlight and click-through on flow nodes still earn their place (not confirmed in this pass).
- Theme lane: dark emulation ignored on all five ports; a manual Dark did not survive a reload on 4844 and 4854.
- Launcher and comment lanes: launcher on mock step row 3 at 390 (cd-4854-mock-390-dark.png); comment button on the hovered node (cd-4852-flow-nodehover-1440-light.png).
- Fixture owner: a page that shows the record graph, a chart with a real `min-n` bar, and a schema with enough tables to scroll the ERD, so round 3 can shoot them.
- Engineer: confirm the px sizes quoted here from the stylesheet (node labels, zoom buttons, "Data table", the Details radius); all are read off shots.
