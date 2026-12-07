# Design: Doctopus viewer

Source of truth: `docs/design/options/a2.html` (marked-up proof plus colour-coded type tabs). Product intent: `PRODUCT.md`. Where this file and a2.html disagree, a2.html wins.

## Concept
A printer's proof. Paper, ink, a blue pencil. Records are set text. Reader questions are margin queries in pencil until approved, then ink. No cards, no shadows on content, no rounded UI.

## Tokens
- **Type scale (6 sizes, calm pass 2):** body 17px at 1.6, lede 22px at 1.4, measure `--measure` 58ch. Labels (chip, slug, status, section conflict, conflict side) are 14px, sentence case, 600, no tracking; 12px (`--t1`) is for numerals, ids and registers.
- **Type scale (6 sizes):** 12, 14, 17, 22, 32, 40 px (`--t1`..`--t6`). The stylesheet now matches (it was 13/15/18/21/30/40).
- **Family (1):** `Newsreader` for text, slugs, controls and notes (`--sans` is `--serif`). Embedded as woff2 (src/fonts.ts, Latin subset, 400 to 600). Oldstyle numerals in body, tabular in bars.
- **Colour (direction D6 Hybrid plus brand layer):** two MEANING colours and one BRAND layer, all in `LIGHT_PALETTE` / `DARK_PALETTE` (src/render.ts).
  - Meaning: pink (`--wash`, `--accent`) is decided or proposed. Amber (`--w-amber`, `--hatch`, `--warn`) is draft, in conflict or flagged. Nothing else may use them; tests/look-d6.test.ts scans every stylesheet.
  - Brand (logo navy and pink, chrome and identity only): `--brand` (navy; dark mode pale navy `#A9B9F0`) for the wordmark, links, record type labels (small caps), active states (lens, depth, View, tabs), figure and flow outlines and chart base bars; `--brand-pink` for the one 24 by 3px tick over each section heading (decoration, no meaning), the focus ring and the author handle (the header rule, the section rule and the pink link underline are gone: links are underlined 1px at 45% brand); `--brand-tint` for selection and hovers. `--blue`, `--bar` and `--k-*` (except conflict) alias `--brand`. Chart compare series is brand pink; a flagged bar stays hatched amber. Brand tokens may not appear on a rule that carries a meaning.
  - Dark is the logo's night: paper `#111835`, surface `#1A2248`, warm ink `#F2EEE6`, accent and brand pink `#FF8DB6`. Light ink is navy-black `#141A38`.
  - Contrast (checked from the tokens): text 4.5:1, brand and brand pink on paper and surface, paper text on a brand fill 4.5:1, UI 3:1.
- **Radii (2):** `--r` 2px, `--round` 999px (query keys only).
- **Layout:** `.board` max 1180px, `--pad` 20px, text measure 62ch, margin queries 46ch.
- **Motion:** `--ease` cubic-bezier(.16,1,.3,1). Citation sweep 1.5s, reading rule 1.2s. Honour `prefers-reduced-motion`.

## Colour (OKLCH, light and dark, `data-theme` overrides system)
| Role | Light | Dark |
|---|---|---|
| paper | .948 .014 158 | .205 .018 170 |
| ink | .23 .035 262 | .90 .02 150 |
| graphite | .44 .015 262 | .72 .015 170 |
| blue (pencil, focus, links) | .46 .17 262 | .78 .11 250 |
| red (risk, flagged, error) | .49 .19 24 | .74 .15 28 |
| hair | ink at .28 | ink at .30 |

## Type tabs (one colour per record type)
Solid block, 84px min, 12px bold uppercase sans, paper-coloured text. Never interactive. Dark theme tabs are desaturated (chroma .04 to .05, L .66).
- summary: ink
- claim: hue 205
- evidence: hue 150
- goal: hue 112
- decision: hue 66
- risk: red
- term: hue 305
- diagram: hue 236
- chart: graphite

Light values are L .45, chroma .06 to .13.

## Components
- **Viewer bar (calm pass 2):** one 56px row on the page's left edge (bar and page share the board and padding, so the wordmark starts where the text starts): 24px mark and the `doctopus` wordmark (17px, 600; under 700px the mark alone), the lens as a segmented control (radios; brand-tint track, selected segment is paper with a hairline ring and 600 weight, 32px to see and 44px to hit; PO, Eng, Vis at 359px and under, the full name stays in the page for a screen reader) and one Menu. No rule at the top; a 1px hairline shadow only once the page has scrolled (`.bar.stuck`). The title is the page's one h1 in the body (40px, 32px under 700), never in the bar. The pull line ("Showing 61 of 80 blocks") is the lens control's `title` and a visually hidden live region.
- **Meta line (`.doc-meta>.meta`):** one flex row under the h1, 14px graphite: the pending count FIRST (dashed amber box, `#pend`, in every lens, in the calm view, print and with script off), then the lifecycle word ("Decided" only while nothing is pending), the date, "Approved by NAME, DAY" (the doc header rule), reading time (filled by script) and "N decisions since, M of them change this doc" (singular and plural agree). Each item is `nowrap` and carries its own separator dot in the gap before it (absolute, so it never ends a line); the row clips on its left, so a dot that would start a line is not seen. The Menu button carries an amber dot whenever any record is pending (aria-label "Menu, N pending review").
- **The Menu (src/chrome-client.ts):** one pattern, in every mode: a button, a popover of plain buttons and links fixed over the page (opening moves nothing), Esc closes and returns focus, Up/Down/Home/End walk the items, Tab closes, a closed popover has no focusable item, 44px items. Inside it: View (the whole-doc level, where the page has no row of its own for it: calm view and author), Share (opens its three options inline), Jump to, Contradictions, Why we chose this, Asks, the author's Guided steps, New doc and Record graph, and the theme. Share copies this page's address plus `#lens=po|eng|vis&depth=...` (PO summary, Engineer and Visual detail; no query string) with the Clipboard API or a selected text field, and says "Link copied" in a polite live region. A file or loopback address, and the author page, say in the popover that the link only opens on this computer. Selected lens is a brand tint with an underline, an open Share or More is a tint too: Add record is the one solid fill. The author's bar is the same row plus Add record (the one solid button) beside the Menu; under 700px it is two short rows (wordmark, lens and Menu, then Add record). The undo box on the author page is a toast: fixed at the foot, out of the page flow, same preview and live region, and it takes no focus.
- **Section:** no rule. 48px of space, then a 24 by 3px brand-pink tick over the h2 (`.sec-head>h2::before`, also on the decision trail and Why views), h2 at 32px 500, balanced.
- **Record (`.rec`):** slug row (tab, id, path), body, notes. Record id and pull register show only on hover or focus-within (`hover:hover` devices).
- **Pull register:** which lenses carry the record. Filled box is in, open box is out.
- **Code changed badge (`.status-drift`):** in a record's slug row, amber (flagged, like `.status`) with a dot and the words "Code changed since YYYY-MM-DD" (date kept on one line, the words wrap). Only on a record whose last `docto cite-check` found drift; no hash, no path, nothing for ok.
- **Why we chose this:** the list is a one-column grid (`minmax(0,1fr)`) and each item wraps long words and links, so it never scrolls sideways at 320.
- **Backing line:** sources and citations, graphite, 46ch max.
- **Calm reader (2026-12-07, docs/design/2026-12-07-evidence-and-readability.md):** one left edge for h2, ledes, claims, quotes, evidence, charts and figures (hanging rules sit in the gutter, text keeps the edge); 62ch measure, 17px/1.7 body, 14px/1.55 secondary; spacing scale `--s1..--s7` = 4, 8, 12, 16, 24, 32, 48. A visible type label only on decision, risk, term and conflict, and never when the section title says it (the type is still named to a screen reader, `.vh`). A record with no label, status or ring is `.rec.q`: its summary row takes no room until it has keyboard focus. Evidence the reader can lean on sits behind a quiet "N sources" chip (`.ev-chip`: a 44px button, `aria-expanded`, `aria-controls`; open by default at All, visible with no script and in print). Pending or conflicting evidence is never tucked: its own always-visible amber group, "N pending", dashed rule. A record's own links (ticket, GitHub, Slack) are sources in the same group. No approval stamp in the body: who and when are in a closed Engineer-lens disclosure (`.appr-d`) and once in the doc header ("Approved by NAME, DAY", only when one approver). Author pages keep the hidden `.rec-foot>.appr` node. The ring is drawn only at 1 or 2 of 5 or when disputed; the Engineer lens says "No source" on a claim with no evidence. "Approved" is ink, never amber.
- **Note (`.rec[data-type="note"]`):** plain body text, same size and edge as a claim, no chip, ring, label or underline. Lists, quotes (italic), small headings via markdown. `tone` callout: 2px hanging rule in the gutter (info hair, tip brand, warn amber for caution only) over a 4% ink tint; text keeps the edge. Pending and draft notes keep the calm reader's mark.
- **Table (`.md-table`, src/md-table.ts):** a pipe table in a record body. On the one left edge, no box and no zebra: header row bold in the secondary type (graphite, 14px, `--t2`), one hairline under the header and under each row, 8px above and below each cell (row at least 24px, measured 38px). Right-aligned and tabular only where the column is marked `--:`. A table wider than the measure scrolls inside its own region (focusable, the 2px pink ring, named by the first header); the page never scrolls sideways at 320, 390 or 1440. The row rules are decoration (`--hair`, about 1.4:1 against paper): structure also comes from alignment, the header rule and the row spacing, so no colour change is needed. Print: region open, fixed layout, every column on the page, black borders kept.
- **Mock (`.mock`, src/mock-view.ts):** at 1100px and up a sticky side panel in the second column of its section (prose keeps the 62ch measure and the one left edge), fixed height, scrolls inside; stacked below. A device bezel drawn in CSS: ink border, 28px corners and a notch for the phone, the `--r` corner and three dots for desktop (the one place a larger radius is used: it is a drawing of a device, not UI). Under it the live caption (`pb-cap` look: brand tint, small-caps "Step 2 of 3"), then the numbered step list (44px rows, hairline between, the current one bold with a 3px brand rule and `aria-current="step"`: never colour alone). Phone and Desktop are a segmented control, Present a toggle; both 44px. A trace's payload is a dashed brand chip, the dot is brand.
- **Marks:** `mark` is a 2px blue underline (pencil). `mark.inked` is a 1px ink underline. Key chip (pill, blue border) ties a mark to its margin query.
- **Margin query:** dashed graphite top rule in pencil state. States: reading (animated dashed rule), approved (solid ink rule, ink key), flagged and error (red rule and status).
- **Figures:** SVG flow, ink strokes 1.25px, `pencil` class = dashed. Hover or focus dims non-adjacent nodes. Narrow variant under 700px.
- **Bars (chart):** hairline axis, ink fill, tabular numbers. A % chart has a 0 to 100% axis with ticks and faint grid lines at 25%. A sample size is a small `n=42` under the label (graphite, tabular). A bar or point under `min-n` is the amber hatch with an ink outline, and the chart says what the hatch means in words.
- **Buttons:** solid ink, hover blue; `line` and `text` variants. Min height 44px.

## Rules
- Touch targets 44px minimum, including invisible hit areas (`.key::after`).
- Focus: 2px outline, 2px offset, everywhere: brand pink (4.0:1 on light paper, higher on dark), blue on the lens control. The header's Share and More menus use the same pink ring.
- Focus inside the Ask popup (an ink fill) is a paper ring: inside a button, outside a control that has its own paper fill. Focused flow and sequence link nodes are brand pink, 3px. Both are measured at 3:1 or better in light and dark (tests/a11y-fixes.test.ts).
- The sticky bar never covers focus: `html{scroll-padding-top}` is the measured bar height plus 8px (`--bar-h`); section scroll-margins only add air.
- One h1 at every width: on a phone the header h1 is clipped, not removed, and the visible title under the bar is `aria-hidden`.
- Never colour alone: every tab carries its label, every state its status text.
- Not covered asks render as a record, not a toast.
- Render-check at 390 and 1440, light and dark, before any viewer change is done.
- **Slash menu (`.au-slash`):** a fixed popover (no move of the page): a 44px filter field (role combobox) over a listbox of 44px options, selected option a brand tint with a 3px brand rule, tokens only. Under 700px it is a sheet at the foot with a 2px ink border. Its form is an `.au-panel` in place under the record. A write redraws only what changed; the live region `#au-live` says what happened.
- **Schema (`.sch`, src/schema-view.ts):** the record body is a summary line (bold, 17px) then a column table per table on the Table (`.md-table`) pattern, in a named scrolling region. A change never rests on colour: a leading symbol (`+` `-` `~`, `aria-hidden`) and the word added, removed or changed in a first Change column, a removed name struck through, `was: <old type>` in the notes; the tint (brand 11% added, red 11% removed, ink 7% changed) and a 3px rule on the first cell only repeat it, and pink and amber are not used. Changes, Before and After and Tables and ERD are 44px segmented buttons (`aria-pressed`, selected a brand tint with a 3px brand rule), hidden until the script runs; with no script and in print every panel is stacked with a small-caps label. The ERD is the flow layout drawn as boxes (name over a hairline, then one monospace line per column with its mark, `PK` or `FK`), arrows for foreign keys (dotted removed, 3px added), a keyboard focus ring in brand pink 3px on the box, scrolling inside a named region, never scaled below its natural size.
- **Code block (`.codeblock`, src/code-block.ts, src/highlight.ts):** a hairline above and below on a tint of ink over paper, no radius or shadow. Header row 44px: the language in small caps (graphite), a note such as "Lines 2 to 3 highlighted", and a 44px Copy button on the right behind a hairline (it says "Copied"). Code is the monospace stack (never the serif) at 14px/1.55; line numbers are CSS counters (not copied, not selectable); a marked line is a brand tint with a 3px brand rule at its left. Token colours are mixes of existing tokens, computed at 4.5:1 or better on the block, a marked line, an added line and a removed line in both themes (tests/excerpt.test.ts): keyword brand and bold, string and function pink-brand mixes, number red-brand, type brand-graphite italic, comment graphite italic. Diff lines carry their own `+` or `-` as a bold mark and a tint, so colour is never the only signal. A long line scrolls inside the block, which becomes a named, focusable region only while it really scrolls. Print wraps. Cited excerpt: a `details` under the source line, "Cited code" and the words path and lines, the block inside, then the day read and (bold) a drift note.
