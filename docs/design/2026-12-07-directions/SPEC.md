# Doctopus: colour, type and calm author mode (3 directions)

Date 2026-12-07. Scope: viewer palette, type pairing, record look, and the author-mode declutter. Non-goals: the logo (confirmed, unchanged), flow or IA changes, new record types. Edits to `src/` are the engineer's; nothing here touches code.

**Evidence limits, read first.**
- Bash was blocked for this run (role guard allows read-only git only), so I could not build the demo or serve the mocks. I did not render the three mocks. The mocks are unrendered: check them with `node docs/design/2026-12-07-directions/shoot.cjs` (writes `shots/` at 390 and 1440, light and dark, and prints a hover-shift number per mock). Until it runs, every claim about how a mock looks is `predicted`.
- Current-state screenshots are the existing slice 7 captures, not today's build: `docs/render-check/slice7-default-1440.png`, `slice7-default-390.png`, `slice7-author-1440.png`, `slice7-author-390.png` (observed, light theme, Harbour Ferries-style demo doc, `po` lens). Dark theme and 320 not re-inspected.
- Contrast ratios are hand-computed (`predicted`). Verify with the repo's contrast test or the engineer's run.

## 1. Current state

**Why the colour fights the logo** (`observed` slice7-default-1440.png; `code` `src/render.ts:370-385`). The logo (`docs/logo/doctopus.svg`) is PICO-8: pink `#FF77A8`/`#D83F8B`, navy `#1D2B53`, amber `#FFA300`, cyan `#29ADFF`, cream `#FFF1E8`. The page is a mint paper (`--paper: oklch(.948 .014 158)`), teal-green record tags (`--k-claim` hue 205, `--k-evidence` 150, `--k-goal` 112) and a blue ink. A pink animal on green paper reads as complementary clash, and eleven record colours (`render.ts:486-488`) make every block a different colour, which is the opposite of calm. The shipped type is STIX Two Text (a Times-style serif) with Archivo Narrow uppercase labels, fine for reading, but the uppercase tracked labels in filled chips add noise.

**Why author hover shifts and clutters** (`code`, `observed` slice7-author-1440.png). Per record in author mode I count: filled type chip, id (hover only, `render.ts:491`), three audience squares (`.pulls`, hover only, `render.ts:499-504`), a dashed status chip, the "approved by" text (`.appr`), the +/- toggle, then a row of More, Edit, Delete under the body, then a "Connections" list in the gutter. About ten items. Shift cause: `.pulls{display:none}` becomes `display:flex` on `:hover` and `:focus-within` inside a wrapping flex summary (`render.ts:499,504`), so the row reflows. Also the pending chip turns outline-dashed (`render.ts:495`), changing its box. Each section also ends with two full-width buttons ("Add to ...", "Rename or delete section") and repeats a Summary/Detail/All switch.

## 2. References (Mobbin, fetched 2026-12-07)

Mobbin usage notice: none returned. Links are Mobbin screens.

| # | Product | What it does well | Steal | Does not fit |
|---|---|---|---|---|
| 1 | [Slite doc](https://mobbin.com/screens/a8abc4cf-6e17-4642-a542-7ffca6b8fe59) | Single 600px column, one grey callout, no chrome around paragraphs | Measure and generous leading; one callout style | Side nav and agent panel are chrome we do not need |
| 2 | [Searchable report](https://mobbin.com/screens/d6e10068-32a3-48be-b24c-8d791e819788) | Prose lede, then a chart in a quiet frame with a legend, same page | Chart as first-class block in the prose rhythm; hairline frame | Product-orange branding, AI side panel |
| 3 | [Productboard doc](https://mobbin.com/screens/012ed5bd-791c-4f02-bb42-501c2f6fb611) | Title, meta line (author, date), sticky quiet toolbar; block handle `::` appears only at the line start | The left-margin handle that appears on hover (our one more-handle) | Tables are plain grids with no hierarchy |
| 4 | [Microsoft Loop page](https://mobbin.com/screens/df96baf2-fbd4-4a62-9ee3-367bde63faba) | Block toolbar floats over the block, not in the flow; diagram block has a hairline frame | Floating per-block actions over content | Purple gradient chrome |
| 5 | [Plausible dashboard](https://mobbin.com/screens/a8ff1448-8e59-4c73-a8df-dbadb766aa1e) (outside the vertical) | One stroke colour for the main series, big number tiles with a tiny delta, no decoration | Stat tiles as number-first; one hue per series | Dashboard density |

Also looked at, not used: Webflow instructions doc (centred card on grey), Subframe docs (code blocks dominate). Trend read: the 2026 doc apps converge on a narrow column, sans UI, ghost handles on hover, and a single accent. Skip: glass panels, gradient AI buttons (Canva, Loop), emoji section icons (Slite, Copilot). Taste check: the memorable moment is the pixel octopus beside a calm navy-and-pink page, nothing else is trying to be memorable.

## 3. Anti-generic notes

- Warm cream plus serif is the current "editorial AI" default. A avoids it (cool pink-grey paper). C keeps warm bone on purpose: the page is a reading object and plum is the logo's own `#7E2553`. That is a reasoned default, not an accident; it is also why C is not the pick.
- Three equal cards: the impact tiles are three equal cards in the product already. A and B keep them; C turns them into a ruled row with no card fill.
- Dark navy plus neon is the other tell. B leans closest to it; the pixel shadow on the problem quote is B's one nod to the logo and the first thing to cut if it feels gimmicky.

## 4. The three directions

Mocks: `a-night-shift-paper.html`, `b-arcade-ledger.html`, `c-field-notes.html`. Same real page (problem quote, claims, flow, impact tiles, chart with a flagged bar, options table, pending decision), light and dark via the Theme button, author hover and the open menu shown on the second and third claim. All three collapse eleven record colours to **four roles**: core (ink or hair), decide (accent), warn (amber), visual (blue or lavender).

### A. Night shift paper (subtle, recommended)
Intent: the logo's own day clothes. Cool pink-grey paper, navy ink, one pink accent. Same fonts as shipped, so no new bytes.
- Type: STIX Two Text body 18/1.6, headings 600, Archivo Narrow labels 13px sentence-case (not uppercase), scale 13/15/18/21/30/40. Measure 66ch.
- Spacing: 4-step base (4, 8, 12, 16, 24, 40, 64). Radius 4px (was 2).
- Record look: no chips. A 8px dot in the role colour plus a 13px label; cards only for quote, tiles and chart frames.
- Chart and flow: navy bars, pink for the flagged weeks, amber flag, blue for links in diagrams. Flow boxes white on paper, navy stroke, pink fill-tint on the highlighted node.

| Token | Light | Dark |
|---|---|---|
| paper | `#F7F4F7` | `#131A33` |
| surface | `#FFFFFF` | `#1B2342` |
| ink | `#1D2B53` | `#F1EDF2` |
| graphite | `#55597A` | `#A9AEC9` |
| hair / hair-soft | `#1D2B5329` / `#1D2B5314` | `#F1EDF233` / `#F1EDF21A` |
| accent (text, links, active) | `#B0245F` | `#FF8DB6` |
| warn | `#8A5200` | `#FFB547` |
| visual | `#0B6FB8` | `#5CBBFF` |
| chart c1 / c2 / c3 / c4 | `#1D2B53` / `#D83F8B` / `#B36B00` / `#0B6FB8` | `#9DB0FF` / `#FF77A8` / `#FFA300` / `#29ADFF` |

### B. Arcade ledger (medium)
Intent: a modern product-doc feel from the logo's arcade hues. Cool lavender-white, all sans, dark-first.
- Type: Atkinson Hyperlegible Next (body 17/1.65, headings 700 to 800) and Atkinson Hyperlegible Mono (labels 12px). Designed for legibility; claim of ADHD benefit is not evidenced, treat it as a legibility choice only. Two new embedded files (OFL).
- Record look: on hover or focus the record gets a surface and hairline (padding reserved at rest). Label is a tinted pill.
- Chart and flow colours: blue, pink, green `#3DDC84` dark / `#0B7A3E` light, amber. Quote card has a 4px hard pixel shadow.

| Token | Light | Dark |
|---|---|---|
| paper / surface | `#F4F3F9` / `#FFFFFF` | `#11142B` / `#1A1F42` |
| ink / graphite | `#191C3A` / `#555A78` | `#ECEBFA` / `#A7ABCB` |
| accent | `#7E2553` | `#FF77A8` |
| warn / visual | `#8A5200` / `#0B6FB8` | `#FFB547` / `#5CBBFF` |
| chart c1-c4 | `#0B6FB8 #D83F8B #B36B00 #0B7A3E` | `#29ADFF #FF77A8 #FFA300 #3DDC84` |

### C. Field notes (overhaul)
Intent: a book page with a margin. Warm bone paper, warm ink, plum.
- Type: Literata (reading serif, optical size axis) body 18/1.65, headings 600; Hanken Grotesk 12px caps labels. Measure 62ch, 148px rail.
- Record look: type label sits in a left rail with a 3px tick in the role colour; a run of the same type hides its repeat words. Draft dot and the handle live in the rail. Impact becomes a ruled row (no cards), flow boxes line-drawn with no fill. At 900px and under the rail folds into a label row above the body.
- Cost: a layout change in `.rec` (grid with rail) and two embedded fonts (Literata is the heavy one, subset to Latin).

| Token | Light | Dark |
|---|---|---|
| paper / surface | `#F4F0E8` / `#FBF8F2` | `#1B1820` / `#232029` |
| ink / graphite | `#211D28` / `#5C5663` | `#EDE6DA` / `#B0A9B5` |
| accent | `#7E2553` | `#FF8DB6` |
| warn / visual | `#8A5200` / `#5E5380` | `#FFB547` / `#B3A6DD` |
| chart c1-c4 | `#7E2553 #5E5380 #B36B00 #211D28` | `#FF8DB6 #B3A6DD #FFA300 #EDE6DA` |

### Contrast pairs (`predicted`, hand computed; targets 4.5:1 text, 3:1 UI and chart marks)

| Pair | A light | A dark | B light | B dark | C light | C dark |
|---|---|---|---|---|---|---|
| ink on paper | 12.6 | 14 | 14 | 13 | 14 | 12 |
| graphite on paper | 6.2 | 7.8 | 6.4 | 7.7 | 6.3 | 8 |
| accent text on paper | 5.9 | 7.9 | 8.3 | 6.9 | 8.3 | 7.9 |
| warn on paper | 5.9 | 8 | 5.9 | 8 | 5.9 | 8 |
| chart c1 vs paper | 12 | 8.2 | 4.9 | 7 | 8.3 | 7.9 |
| chart pink vs paper | 3.9 | 6.9 | 3.9 | 6.9 | n/a | n/a |
Cells are rounded from luminance maths; the weakest is pink bars on light paper (3.9, over the 3:1 floor). The repo pins a contrast test: run it after the token swap, it overrides this table.

## 5. Recommendation: A

A fixes the stated dislike (the colour next to the logo) with the logo's own navy, pink and amber, costs no font bytes, changes no layout, and so can land in one palette swap plus the declutter below. C is the better long-form reading page (its rail also helps scanning), so it is the runner-up and a phase 2 after A; its one portable idea, quieter type labels, is already in A. B is the most app-like, which is the Notion direction Blake wants to leave.

Migration order: (1) swap `LIGHT_PALETTE` and `DARK_PALETTE` (`render.ts:370-385`) and reduce the eleven `--k-*` to four roles; (2) replace the filled `.chip` with dot plus label; (3) radius and type scale; (4) retest contrast, `render-check-*` at 390 and 1440. `mock-view.ts:11-12`, `library-view.ts:205` and `print.ts:13` carry their own paper values and need the same swap (drift to report: the in-mock iframe paper `#f2f6f3` is mint too).

## 6. Author-mode declutter spec

Principle: the document is the page, controls are a guest. At rest it reads like the reader view. One handle per record, in a slot that is reserved at rest, so hover changes only opacity.

### What shows

| State | Per record | Per section |
|---|---|---|
| Rest (pointer away, no focus) | Body. Quiet label row: role dot, type label. If status is not approved: amber "Draft" dot and word (or "Pending"). Nothing for approved. The handle slot exists, 44x44, opacity 0 (touch: opacity .85, always; .6 measured 2.63:1 and fails 3:1) | Heading only |
| Hover or `:focus-within` | The same, plus the handle at opacity 1 (120ms ease-out). No other change: no surface, no id, no squares | A quiet "+ Add" text button at the section end appears (opacity only) |
| Focus (keyboard) | Each record's summary is one tab stop and the handle is the second; handle gets the 2px accent focus ring; Enter or Space opens the menu; Esc closes and returns focus to the handle. Menu is a popover over content | "+ Add" is reachable by Tab after the last record |
| Handle pressed | Popover (240px wide, absolute, does not push content): **Approve** (primary, only when Draft), Edit, Move up or down, Set depth and audience (shows current value), Connections (N), then divider and Delete (dry run as today) | n/a |

Removed from the record row: filled type chip, id, three audience squares, dashed status chip, "approved by" text, the +/- toggle (the label row itself toggles open, existing behaviour), the More/Edit/Delete row, the gutter Connections list. Item count at rest drops from about ten to two (label, plus the Draft dot only when not approved); on hover to three.
- Status only when not approved: approved shows no mark in author mode or reader. "Approved by" and date move into the menu header line.
- Connections: stays in the menu and in the existing record graph panel; the gutter list goes.
- Audience: shown as text in the menu row ("PO, Eng"), not as squares.
- Section "Add to X" and "Rename or delete section": one "+ Add" at hover, rename and delete go to a section handle in the heading, same pattern. The per-section Summary/Detail/All switch repeating in author mode is an IA matter, flagged to ux-designer, not changed here.

### No layout shift
- The label row has a fixed `min-height:28px`; the handle is `position:absolute` in a reserved 44px slot (A, B: row end; C: rail). Hover and focus may only change `opacity`, `background-color` and `border-color`, never `display`, `visibility`-with-reflow, `padding`, `border-width`, or `font-weight`.
- B's hover surface uses a 1px transparent border at rest, so the box is identical.
- The pending look must not change box on hover (today `render.ts:495` swaps chip fill for a dashed outline; drop it with the chip).

### Motion
Feedback only: handle opacity 120ms `cubic-bezier(.16,1,.3,1)` in, 80ms out; popover opacity and 4px translateY, 140ms in, 80ms out. Interruption: leaving cancels the transition; popover stays until Esc, outside click or another handle. Reduced motion: no transitions, instant state.

### Visual state matrix (handle, popover item, Draft mark)

| State | Handle | Menu item | Draft dot |
|---|---|---|---|
| default | opacity 0 desktop, .85 touch, graphite | ink on surface | warn dot + word |
| hover | opacity 1, bg `hair-soft`, ink | bg `hair-soft` | no change |
| focus-visible | 2px accent ring, offset 2px | same ring | n/a |
| active (pressed) | bg `hair`, `aria-expanded=true` | bg `hair` | n/a |
| disabled | opacity .35, `aria-disabled` (e.g. Move up on first record) | graphite, no hover | n/a |
| loading (dry run in flight) | 16px spinner replaces the dots (reduced motion: static "..." ) | item shows "Working" | unchanged |
| error | handle ring `warn`, error text in menu footer | n/a | n/a |
| success | none beyond the doc reloading as today | n/a | Draft dot disappears on approve |
| selected | n/a | the current depth value shown in `small` | n/a |
| empty | n/a (section with no records shows only "+ Add") | n/a | n/a |

### Responsive
- 1440: the handle at the row end (A, B) or in the rail (C). Popover opens down and left-aligned to the handle, flips up if less than 280px below.
- 390 and 320: no hover, so the handle is always at opacity .85 inside the label row (the row already exists, so nothing moves). Popover is a bottom sheet, full width minus 16px, max-height 70vh, items 44px high. No toolbar row under any body.
- Long ids and names go only in the menu, truncated with ellipsis; 0 / 1 / many records: the label row is the same height for all. Missing evidence or many chips wrap under the body, unchanged.
- Safe area: bottom sheet pads `env(safe-area-inset-bottom)`.

## 7. Acceptance checklist (engineer and `ui-walkthrough`)

1. No shift: for each record type, `getBoundingClientRect()` of the body at rest, hover, and focus-within differ by under 0.5px at 390 and 1440 (`shoot.cjs` prints this for the mocks; add it to the author render-check).
2. At rest, a record has at most two visible non-body elements (label, Draft dot); approved has one.
3. Handle: 44x44 hit area at 390 and 320; reachable by Tab as one stop; Esc returns focus; `aria-expanded` and `role=menu` set.
4. Palette: all pairs in the contrast table pass in the repo's contrast test in light and dark; flow, chart and graph use `c1-c4` only; `mock-view.ts`, `library-view.ts`, `print.ts` match the new paper.
5. Widths 390, 1440, plus 320 for the menu sheet; themes light and dark; forced-colors and print still render the label as text.
6. Reduced motion: no transitions on handle or popover.
7. Hover on touch emulation (`hover:none`): handle visible at .85, nothing else appears.

## 8. Risks and handoffs

- Unrendered mocks: run `shoot.cjs`, check the screenshots before choosing. (`ui-walkthrough` or the caller.)
- Fonts for B and C are new embedded woff2 and stretch the inline budget; A has none. Engineer to size them before any move off A.
- Section switch repeated per section in author mode is an IA matter: `ux-designer`.
- Distinctiveness verdict on A: `critic` should review; I do not grade my own pick.
- Drift: `mock-view.ts` iframe palette is mint and not in `LIGHT_PALETTE`.
