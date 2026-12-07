# Calm pass 2 and reading rail (Doctopus viewer)

Date 2026-12-08. Repo main 7d2991c. Role ui-designer, read-only on src. Size: Large-lite (one spec, one mock, no 3 directions: Blake's brief fixes the direction, one pick per question). System of record: DESIGN.md, `src/render.ts` CSS (lines 482-750), `src/mock-view.ts` 217-233.

Evidence tags: `observed` (Playwright box or screenshot, width, theme), `code` (file:line), `predicted` (hand computed, no render), `reference` (fetched 2026-12-07 in docs/research/2026-12-07-notion-pain-points.md part 4; not refetched today).

**Not done, said plainly.** (1) The mock `docs/design/mocks/calm-pass-after.html` is NOT rendered: the served port returns 404 for it (`observed`), file:// is blocked, and I have no way to place it on the served root. Every claim about it is `predicted`. The engineer or `ui-walkthrough` must open it from any static server and screenshot it. It uses the real token values and falls back to Georgia (the viewer embeds Newsreader), so wraps will differ. (2) 1100 and 320 were not captured; 1440 and 390 only, "before" only. (3) The author page is not served: header Add record, More, undo box are `code`/`predicted`. (4) Mobbin and a web reference sweep were not run (turn cap); the references are the fetched ones in the research doc (Butterick, iA, Stripe, Linear). Tag: no new references.

## 0. Gate
The flow is settled (lenses, records, chips, approval wall). Everything here is layout, hierarchy and chrome. Two questions go to ux-designer (section 9).

## 1. What I saw (before) `observed`
Shots in `docs/design/mocks/shots/`: `cur2-1440-light-top.png`, `cur2-1440-light-mid.png`, `cur2-1440-dark-mock.png`, `cur2-390-dark-top.png`; box dumps `snap2-1440-top.yml`, `snap2-390-top.yml`.

| Measure | Value | Source |
|---|---|---|
| Bar, 1440 | 76px tall, 3px pink bottom rule, four 44px boxed buttons (View 68, Share 74, Jump to 90, asks 76, Dark 69) at x 845 to 1270 | snap2-1440-top |
| Title | twice: bar h1 at 22px (clamped 2 lines, x 350 to 821) and again as H1 below at 390 (aria-hidden copy, 89px tall) | snap2-390-top |
| Status stack above the first text line | 1440: chip 28 + banner 44 + pull line 43, first text at y 213 of 900. 390: 59 bar + 89 title + 137 status + 43 pull line = first sentence at y 328 of 844 (39% of the screen is chrome) | snap2 both |
| Text column | 615px (62ch at 17px = about 75 characters, counted on the rendered line "Third Saturday running ... gate this" = 76) at x 170 to 785 of a 1100 board. Right 485px empty at 1440 | snap2-1440-top |
| Figure | 880px wide, starts at 170: 265px wider than the text | snap2-1440-top |
| Chart | about 710px against 615px text, right edges do not meet | cur2-1440-light-mid.png |
| Section rule | `.doc-section{border-top:2px solid var(--brand-pink)}` full board width 1100 | `code` render.ts:470 |
| Existing right gutter | at 1280 and up a 220px "Connections" column beside prose (62ch + 220 + 32 gap), at 1100 the mock panel (62ch + 414 + 32 gap) | `code` render.ts:722, mock-view.ts:220 |
| Label size | 12px small caps, 600, tracked .08em: `--t1` serif at the limit iA names (serifs "don't render sharply enough" below 12px) | `code` render.ts:589, `reference` |

Hierarchy audit: the squint test shows three heavy horizontals (header rule, section rule, banner box) and no clear first read; the pink carries four jobs (rule, link underline, focus, decided). Dark at 390 is already the best thing on the page; do not touch its palette.

## 2. The page grid (deliverable 1)

One centred composite: **text, gap, rail**. Centring the composite (not the text alone) is what answers "text uses the left half": at 1440 the block is 895px wide with 272px each side. The left edge of everything (wordmark, H1, text, wide figures) is the one text-start line.

Tokens proposed (add to `:root`):
```
--measure: 58ch;        /* was 62ch */
--gap: 40px;
--rail: clamp(220px, 22vw, 280px);
--wide: calc(var(--measure) + var(--gap) + var(--rail));
```
Why 58ch not 62 or 66: `ch` is the width of "0", which is wide in Newsreader; 62ch rendered about 75 characters per line (`observed`, one counted line). Butterick's 45 to 90 holds for 75, but iA and the reference range centre on 66. 58ch is about 70 characters (615 x 58/62 = 575px at 17px, `predicted`: engineer counts characters on three paragraphs, accept 66 to 74). 66ch would give about 80, which is worse. Do not pick 66ch.

| Width | Columns | Text | Rail | Outline | Wide (figure, chart, table, flow, diagram) |
|---|---|---|---|---|---|
| 1440 (and 1440 up) | gutter, text, gap, rail, gutter. Composite 575 + 40 + 280 = 895, gutters 272 | x 272 to 847 (`predicted`) | x 887 to 1167, notes only | left margin, 192px wide at x 40 to 232, sticky | text-start to rail-end = 895 |
| 1280 to 1439 | same, rail 22vw clamp (about 280) | centred, left edge 192 at 1280 | notes | none: current section shows in the bar crumb, full list in the menu | 895 |
| 1100 to 1279 | rail 242 at 1100: composite 857, left 121 | | notes | none (crumb) | 857 |
| under 1100 (390, 320) | one column, `--pad` 20 (16 at 359 and under) | 100% up to 58ch, centred above 700 | none: notes follow their block at 14px, 8px gap | none | 100% of the column |

Where things live, one rule: **text is 58ch. A figure that is wider than the text is exactly `--wide` and starts on text-start; nothing else is any other width.**
- Chart, flow, diagram, Mermaid, pipe table: `grid-column: text-start / rail-end` (wide). A table narrower than text stays text width. A table wider than wide scrolls inside its region (as built).
- Code block: text width, scroll inside with a 24px fade at the clipped edge, `--r` corner, tint `color-mix(ink 5%, paper)`. It never goes wide (a code line that needs more is the case for scroll, not a new width). Code needs `font-family` monospace (render.ts:706 sets `var(--sans)`: fix in commit 2, `observed` in research, `code`).
- Figure caption, chart source and n, sample note: in the rail at 1100 and up, top aligned to the figure; under it at 14px on narrower screens. A wide figure spans the rail, so its caption sits **under** the figure on the text edge at 14px (this is the one exception: wide beats rail). Say it plainly in code: caption is in the rail only for text-width figures.
- Pending asks, comments, "Code changed" note: rail, top aligned to the block they anchor, 14px graphite, 2px dashed amber rule on the left only if pending. Max 1 per block visible; further ones stack and push down (no overlap: grid rows of a subgrid per `.rec`).
- Sources: stay behind the `N sources` chip inline (built). The rail takes only a figure's source line. Do not duplicate a claim's sources in the rail.
- Mock side panel (shipped): keep the grid, change the left edge to the same text-start and raise its breakpoint from 1100 to 1200 (62ch + 414 + 32 needs 1021 + 2x40 + the centred left of 102 = 1163, so 1200 is the first width it fits with the one left edge). 1100 to 1199 stacks, as under 1100 does. This is a deliberate loss; flag it to Blake. The mock occupies the rail zone and beyond; the rail has no notes in that section (they follow their block).
- Outline on the LEFT margin, not in the rail. Reason: the outline is sticky and notes are anchored; both in one column collide (a note scrolls under the sticky list). A left margin of 272 at 1440 holds a 192px list with a 40px gap. This deviates from the research's "right rail with outline"; the alternative (outline at the top of the rail, notes pushed below by JS) costs a collision algorithm and I do not recommend it. Decision for Blake in section 9.
- Existing Connections gutter (220px, 1280 up): becomes a rail note under the same rules (first item in the rail of its record).

Hanging marks: quote rule 2px at `margin-left:-16px`, as built (`.q::before` in the mock). Left edge is the text edge. Right edge of text 575px; a ragged right.

## 3. Header (deliverable 2)

One quiet bar, 56px (was 76 and 59). Sticky, `--paper` background, no pink rule. A 1px `--hair` bottom border appears only once the page has scrolled (class `.stuck`, toggled by one scroll listener or an IntersectionObserver on the H1). The bar inner uses the same composite columns, so the wordmark sits on text-start.

Row, left to right (`.bar-row`, flex, gap `--s4`):
1. Wordmark: mark 24px + `doctopus` 17px 600 `--brand` (was 22px). A link to the library or top.
2. Crumb (flex 1, truncates with ellipsis): empty at the top of the page; once the H1 has scrolled out it fades in as `Title · Current section` (title 600 ink, section graphite, 14px). `aria-hidden="true"`. The H1 in the page is the only real h1 at every width, always visible text: **delete `.title-m` and `body.title-cut`** (render.ts:512, 546), delete the 1px clipped h1 in the bar (render.ts:539); the H1 moves to the page body at `--t6` 40px.
3. Lens: segmented control `PO | Engineer | Visual`, no outline on the group. Track `--brand-tint`, 2px padding, `--r`; selected segment `--surface` fill, ink 600, 1px `--hair` ring (not a navy fill). Unselected graphite 500. Visible height 32px, hit area 44px via `::before{inset:-6px -1px}`. Min width 72px. This replaces the lens select below 700 (render.ts:540): at 390 the same control fits (3 x 72 + 4 = 220; with mark 24 + gap + menu 44 + padding 40: 24+16+220+16+44 = 320 of 350, `predicted`).
4. Menu: one text button "Menu" with three dots, 44px tall, graphite, no box. Opens the one popover pattern in chrome-client.ts (Esc, arrows, focus return, 44px items). Contents in order: View (Summary / Detail / All, as radios), Share, Jump to (section list), Open asks (count), Contradictions, Print or Save as PDF, Theme (Light / Dark / System). Author mode adds: Add record (a menu item, then the one solid button only on the author page header, outside this spec: author keeps its own bar, `predicted`), More items. A badge on the Menu button: an 8px dot, `--warn`, when asks are open or any record is pending; `aria-label` says "Menu, 2 asks open, 3 pending review".
5. At 390: mark only (wordmark text `.wm-t` hidden under 700, the logo mark stays), lens, menu. At 320: segment labels PO / Eng / Vis (visible text; `aria-label` full name), `--pad` 16, min 60px segments: 16 + 24 + 8 + 190 + 8 + 44 + 16 = 306 of 320 (`predicted`).
6. Sticky: `position:sticky;top:0`; `--bar-h` is now 56 (measured by existing script, keep) so `scroll-padding-top` follows. Section scroll-margin-top becomes `--bar-h + --s4`.

Removed from the bar: four outlined boxes, bold 14px labels, the 3px rule, the second title.

## 4. Section headings (deliverable 3)

One style for every `h2` including Decision trail:
```
.doc-section{border-top:0;padding:0;margin-top:var(--s7)}      /* 48 */
.doc-section:first-of-type{margin-top:var(--s6)}
.doc-section>.sec-head>h2{position:relative;padding-top:var(--s4);font:500 var(--t5)/1.15 var(--serif);letter-spacing:-.01em;text-wrap:balance;margin:0}
.doc-section>.sec-head>h2::before{content:"";position:absolute;top:0;left:0;width:24px;height:3px;background:var(--brand-pink)}
.sec-head{margin-bottom:var(--s4)}
```
- Pink is allowed in exactly one decorative place: this 24 x 3px tick above each h2 (brand pink, no meaning). Everything else on chrome goes ink or hair: header rule gone, section rule gone, link underline 2px pink becomes 1px at 45% brand (`color-mix(in oklch, var(--brand) 45%, transparent)`, mock line `a`). Pink stays where it MEANS decided or proposed (`--wash` band, Decided chip dot, `--accent`) and the focus ring (an a11y floor).
- Risk (named): the tick is the same hue as the decided band. It is 24px, above a heading, on no text, and the decided band is a wash behind words; a test cannot tell them apart but a reader can. If Blake sees confusion, drop the tick and use ink (`--ink` 3px); one-line change.
- Weight 500 not 400 (Newsreader embedded 400 to 600): 32px at 400 reads thin against 17px 400 body; `predicted`.
- h3 (inside records): 22px 600 `--t4`, margin-top `--s5`. h1: `--t6` 40px/1.1 500, `-0.015em`, `text-wrap:balance`, `max-width:var(--measure)` at under 1100, `max-width:var(--wide)` above.
- Rhythm: section gap 48, h2 to first block 16, block to block 24, claim group 32 (as built, spacing scale `--s1..--s7` unchanged).
- Heading contrast: ink on paper 16.4:1 light, 14.9:1 dark (`predicted`).

## 5. Status stack to one line (deliverable 4)

Below the H1: `.meta`, one line, 14px 500 graphite, items separated by a 12px gap and a centred dot, wraps to a second line on 390 (still a single block).

| Item | Where | Why |
|---|---|---|
| Pending review count | FIRST item, dashed 1px `--warn` outline, `--warn` text 600, 32px tall (44px hit with `::before` inset), a link/button that opens the pending list (the existing "show only pending" action). Only when count over 0 | Approval wall: the one coloured thing on the page when something is unapproved. Also: amber dot on Menu, dashed amber rule on each pending record (unchanged), doc-bar count text kept inside the pending list. Never hidden at any width, never tucked behind hover |
| Decided / status chip | second: 8px accent dot + word in ink 600 ("Decided") | pink dot = decided meaning, allowed |
| Shared date | text | |
| Reading time | "11 min" | The lens label already says which pull it is |
| Decisions since | last item, graphite link, underlined: "2 decisions since, 1 changes this doc" (the "changes this doc" part ink 600). Goes to the trail | Replaces the grey banner box (44px tall, outlined) |
| "Approved by NAME, DAY" | after Shared, only when one approver (as built) | |
| "PO pull, showing 61 of 80 blocks" | REMOVED from view; as `title` on the lens control and in the Menu under View ("Summary: 61 of 80 blocks") | The count is a status of a filter the reader chose; the segmented control already says which |
| Undo box (author) | a toast: fixed bottom-left, 44px row, `role="status"`, "Undo" text button, auto-dismisses after 10s but not while it has focus or hover; reduced motion: no slide, opacity only | Out of flow, nothing above the first line (`predicted`: author page not served) |

First-screen budget: 1440 first text line at y about 213 now becomes about y 262 (bar 56, h1 two lines 88, meta 32 and 16 gaps) but there is no banner or pull line; at 390 the lede starts at about y 250 against 328 (`predicted`). Pending count over 0 adds no height (it sits in the same line).
Sentence-case everywhere: no uppercase tracking on labels or the pull line.

## 6. Type tune (deliverable 5)

Pinned: six sizes 12, 14, 17, 22, 32, 40 (`--t1..--t6`) and the spacing scale. No new sizes.

| Token use | Now | Proposed | Evidence |
|---|---|---|---|
| Measure `--measure` | 62ch (about 75 cpl) | 58ch (about 70 cpl, `predicted`) | section 2 |
| Body | 17px / 1.7 | 17px / 1.6 | iA's benchmark is 1.4; WCAG 1.4.12 floor 1.5; a shorter measure needs less leading; 1.7 at 70 cpl is airy enough to read as double spaced. Taste call, Blake compares at 390 and 1440 |
| Lede | 22px / 1.45 | 22px / 1.4 | |
| Secondary (evidence, notes, captions, meta) | 14/1.55 | 14/1.55 | already right |
| Labels (decision, risk, term, conflict, evidence group, chips, status) | 12px 600 small caps tracked | 14px (`--t2`) 600 sentence case, tracking 0, brand colour for type, ink for status | 12px serif caps is at iA's limit; sentence case is quieter and more legible; the DESIGN.md small-caps rule changes |
| `--t1` 12px | labels | numerals only: axis ticks, chart n, counts, rid | |
| h1 / h2 / h3 | 22 in bar / 32 400 / | 40 500 / 32 500 / 22 600 | section 4 |
| Quote | italic 17 | italic 17, same measure, 2px hair rule | as built |

Contrast pairs (all `predicted`, hand computed from the token hex in render.ts:447-462; builder extends the existing contrast test):
| Pair | Light | Dark | Target |
|---|---|---|---|
| ink on paper | 16.4:1 | 14.9:1 | 4.5 |
| graphite on paper (meta, notes, captions, labels) | 6.5:1 (#565A72 on #FBFBFA) | 8.4:1 (#AEB3CE on #111835) | 4.5 |
| `--warn` on paper (pending item text) | 6.2:1 | 9.9:1 | 4.5 |
| `--brand-pink` tick on paper (non-text) | 4.1:1 | 8.1:1 | 3 |
| segmented selected: ink on `--surface` | above 15:1 | above 13:1 | 4.5 |
| segmented track `--brand-tint` on paper (non-text edge) | about 1.1:1 | about 1.3:1 | decorative: the selected segment is told by a 1px `--hair` ring plus 600 weight plus `aria-checked`, not colour |
| current outline item: ink 600 + 2px ink rule | above 15:1 | above 13:1 | 3 |

## 7. Themes, print, reduced motion, forced colors, 320 (deliverable 6)

- **Light and dark:** no palette change. Selected-lens segment uses `--surface`, the tick uses `--brand-pink`, both already themed (dark pink #FF8DB6). Dark: the hairline under the stuck bar uses `--hair` (#F2EEE633). Emulate with the real mechanism: `data-theme` attribute and `prefers-color-scheme` (render.ts:487-489).
- **Print (print.ts):** bar, outline, rail chrome and the menu are hidden. H1 and `.meta` print (pending count prints as the words "3 pending review", dashed outline kept). Rail notes print inline under their block at 14px with a 2px hair rule; figure captions under the figure; text 100% of the page, wide figures 100%. Tick prints (black or colour per the printer) and carries no meaning. Existing evidence-open rule stays.
- **Reduced motion:** the crumb switches without a fade; the scroll-spy marker moves without transition; the toast appears without slide; `scroll-behavior:auto`; nothing is transform-animated otherwise. With motion on: crumb fade 120ms `--ease` (opacity only), exit immediate.
- **Forced colors:** lens selected = `outline:2px solid Highlight` plus `font-weight:700`; unselected has `border:1px solid ButtonBorder`; the tick `background:CanvasText`; the current outline item `border-left-color:Highlight`; pending outline keeps its dashed border in `LinkText`/`CanvasText` plus the word "pending"; the Menu dot badge becomes a `border:2px solid CanvasText` ring plus the count in the aria-label. Nothing relies on `--brand-tint`.
- **320:** one column, `--pad` 16, lens labels PO / Eng / Vis, no sideways scroll on the page (tables and code scroll in their own regions, as built), bar 306 of 320 (`predicted`), meta wraps to two lines, menu popover `width:min(260px, 100vw - 2*pad)`.

## 8. The mock (deliverable 7)

`docs/design/mocks/calm-pass-after.html`: Frame A first screen (bar not stuck, H1, meta line with one pending item, lede, h2 with tick, quote, claim with chip), Frame B mid-document (stuck bar with crumb, left-margin outline with the current section, text-width paragraph, wide chart on the left edge with its caption on the text edge, a pending note in the rail, wide table, code). Responsive by CSS: it is the same file at 1440, 1100 and 390; dark follows the system setting. **Not rendered** (see top). The before shots are the four listed in section 1; the engineer's first task after commit 1 is to screenshot the built after at 1440 and 390, light and dark, into `docs/design/mocks/shots/` for Blake. Tokens in the mock are copied from render.ts:447-486.

## 9. Build spec for the engineer (deliverable 8), two commits, smallest first

### Commit 1: calm chrome (S to M, no grid change)
1. Headings: `.doc-section` rules above (render.ts:470, 554, 569 and sec-head). Remove `D6_CSS` line 470. Test update: tests/look-d6.test.ts must still pass (brand pink only on tick, focus ring, decided).
2. Links: `a:not(.btn){text-decoration-thickness:1px;text-decoration-color:color-mix(in oklch,var(--brand) 45%,transparent)}` replace lines 471-472. Check the link contrast (underline decorative; the link text is `--brand`, unchanged).
3. Header: new `.bar` per section 3 (height 56, hairline on `.stuck`, no pink rule), wordmark 17px, crumb, segmented lens (replaces `.lens .opts` borders and the mobile `.lens-sel` select), one Menu popover (reuse chrome-client.ts pattern: View, Share, Jump to, asks, Contradictions, Print, Theme), badge dot. Delete `.title-m`, `title-cut`, the clipped h1; H1 in body at `--t6`.
4. Status line: `.meta` per section 5; remove `.slugline` (render.ts:551), the decisions banner box, the pull line; add `title` to the lens control; pending first item (amber dashed), Menu dot.
5. Type: `--measure:58ch`, body line-height 1.6, labels 14px sentence case 600 (`.chip`, `.slug`, `.status`, `.sec-conf`, `.cf-k`), `--t1` only for numerals. Update `.rbody{max-width:var(--measure)}` (render.ts:624) and figcaption/diagram-src.
6. Code: `pre code` monospace (render.ts:706), tint, scroll fade.

### Commit 2: grid, rail, outline (M)
1. Add tokens `--measure, --gap, --rail, --wide`. Wrap: `main{display:grid;grid-template-columns:minmax(var(--pad),1fr) minmax(0,var(--measure)) var(--gap) minmax(0,var(--rail)) minmax(var(--pad),1fr)}` at 1100 and up; `main>*{grid-column:2}`; `.wide{grid-column:2/5}`; under 1100 `grid-template-columns:minmax(var(--pad),1fr) minmax(0,var(--measure)) minmax(var(--pad),1fr)`. The bar inner uses the same columns.
2. Wide set: `.rec[data-type=chart|flow|diagram|sequence|timeline|figure]` and `.md-table` wrapper that overflows: `grid-column:2/5`. Caption and source in the rail for text-width figures, under for wide ones.
3. Rail: per-record subgrid (or `grid-row` span) so a `.rail-note` (figure source, pending ask, comment, drift note) is `grid-column:4` aligned to its block's top; under 1100 it follows its block. Replace the 220px Connections gutter at render.ts:721-725 with this.
4. Outline: `<nav class="outline" aria-label="On this page">` sticky at `top:calc(var(--bar-h) + var(--s6))`, 192px, left margin, 1440 and up only; scroll-spy via IntersectionObserver (rootMargin `-20% 0 -70% 0`), sets `aria-current="location"`, mirrored to the crumb; `max-height` with inner scroll for long docs.
5. Mock side: breakpoint 1100 to 1200 and left edge = text-start (mock-view.ts:219-224); under 1200 stacks.
6. Wire forced-colors and print blocks from section 7.

### Selectors and states
| Element | default | hover | focus-visible | active/selected | disabled | pending/error | loading/empty |
|---|---|---|---|---|---|---|---|
| `.lens` segment | graphite 500 | ink | 2px `--brand-pink` ring offset 2 | `--surface`, ink 600, 1px hair ring, `aria-checked` | N/A | N/A | N/A |
| Menu button | graphite | ink | pink ring | open: `--brand-tint` fill | N/A | `--warn` dot | N/A |
| `.meta .pend` | dashed warn, warn 600 | `--warn-tint` fill | pink ring | N/A | N/A | is the state | hidden at 0 |
| Outline item | graphite | ink | pink ring | ink 600 + 2px ink rule + `aria-current` | N/A | N/A | no sections: nav not rendered |
| Rail note | graphite 14 | N/A | N/A | N/A | N/A | dashed amber rule + word "Pending review" | none: no rail content, column stays empty (text stays put: grid is fixed) |

### Tests
1. Left edge (Playwright box dump at 1440, 1100, 390, light and dark): h1, `.meta`, h2, lede, claim, quote text, evidence, table, chart, flow and code share one `left` (+- 1px); hanging rules at left minus 16. Wordmark left equals the same value.
2. Text width: body paragraph `width` 575 +- 8px at 1440 (62 to 74 characters on three measured paragraphs); wide figure width equals `--wide` (895 at 1440) and its right edge equals the rail's right edge; no block between those widths.
3. 320, 390, 1440: `document.documentElement.scrollWidth <= innerWidth`; bar width fits (no wrap) at 320 and 390.
4. Contrast: extend the existing contrast test with section 6 pairs; replace "predicted" with computed.
5. Pending: a doc with a pending record shows `.meta .pend` as the first item at every width, with the word "pending"; at 0 pending it is absent; the Menu dot exists when pending or asks over 0.
6. One h1; crumb is `aria-hidden`; outline `aria-current` follows scroll (scroll to 3 sections, assert).
7. Print: no bar, rail notes inline, wide figures within page width.
8. Reduced motion: `getComputedStyle(crumb).transitionDuration === "0s"`.
9. Render-check screenshots at 390 and 1440, light and dark, first screen and mid-document, committed (CLAUDE.md rule); also 1100 and 320.

### Acceptance checklist
- [ ] No full-width rule anywhere in the body; pink only on the 24 x 3px tick, the focus ring, decided/proposed.
- [ ] Bar 56px, one title (the H1), lens segmented control, one Menu; first text line at or above y 270 at 1440 and 260 at 390.
- [ ] One left edge at 1440, 1100, 390 (test 1); text 58ch; wide 895 at 1440.
- [ ] Pending is the first and only coloured item on the meta line and dots the Menu.
- [ ] Right rail holds only notes and captions; outline only at 1440 up, left margin.
- [ ] 320: no sideways page scroll; lens labels abbreviate.
- [ ] Print, reduced motion, forced colors per section 7.

### What I cut
- Three directions and a Mobbin and web reference sweep (turn cap, direction fixed by Blake's brief).
- Search in doc, a Print button beyond the Menu item, sticky table header, line numbers in code (later slices).
- A decorative pink anywhere beyond the tick; any card, shadow or gradient.
- Margin notes for claim sources (the chip is enough) and a right-rail outline (collision).
- A transform animation of any kind.
- A mock panel at 1100 to 1199 (stacks instead).

## 10. Decisions and handoffs
- `needs-decision` Blake: (a) outline on the left margin at 1440 and up with the crumb below it (my pick), or at the top of the right rail with a note push algorithm; (b) mock side panel starting at 1200 rather than 1100; (c) tick above h2 in brand pink, or ink; (d) body line-height 1.6 vs 1.7, taste, compare in the build.
- ux-designer: is the pending item the right first slot on the meta line, and is a Menu that holds View and Share findable enough for a first-time reader (Share is the most used item and is now one tap deeper)? Fallback: Share stays a text button next to Menu.
- Engineer: both commits above. DESIGN.md line 13 (brand pink on the header rule and section rule), 46 (header menus), 52 (type labels small caps) become stale; update after landing.
- critic: review this pick; I do not grade it.
- Drift observed: the research doc reports `:rotating_light:` shortcode shown as a red emoji in the quote (`observed` in cur2-1440-light-top.png: it renders as a colour emoji); the harbour doc's body is struck through ("We offered a voucher") as content.
- Mobbin notices: none (no Mobbin call made).
