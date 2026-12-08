# Quiet rail (2026-12-08)

Placed in docs/design/ because the role guard blocks writes to docs/plans/. Move it to docs/plans/2026-12-08-quiet-rail.md if wanted. Mock: docs/design/mocks/quiet-rail/quiet-rail.html (not rendered, no screenshots: no served URL and no shell).

Problem (Blake, two screenshots, showcase.md at 1440): beside a claim the rail stacks "Connections (N)", "SUPPORTED BY e-x <title>", "SOURCE FOR ch-x <title>" (raw ids, verbs nobody asked for), then a dashed "1 NEEDS YOUR REVIEW" block repeating the evidence text and src line, with its own nested "Connections (1) SUPPORTS ...". Under a chart: "Source: c-widths". Blake: what are "supported by" and "source for" for, how much must be present, how much tucked away. Code (read, not rendered): `src/render.ts:310-317,350-354`, CSS `:712-728` (`grid-row:1/span 30` lets a tall rail grow the record's row), `src/graph-view.ts:167-182`.

Intent: a reader sees the claim, and at most one quiet "N sources" chip. Everything else is silent. One view, no hint text, no ids to readers.

## 1. Each relation kind: why a reader cares, where it lives

| Kind (today's words) | Why a reader cares | Lives |
|---|---|---|
| Supported by / Supports (claim and evidence) | "Can I trust this?" | Behind the one chip "N sources", opens in place. Never a rail row. Evidence's own "Supports" is dropped (it is its parent) |
| Source for (record feeds a chart or table) | "Where does this drawing come from?" | Dropped when the drawing is adjacent in the same section; otherwise one plain link row (rail) titled by the record's words |
| Cites / Cited by, Mentions, Links to | "Where else does this come up?" | Rail row `.rel` (first one) + "+N" popover |
| Conflict (sets against) | "Is this disputed?" | Visible: rail row, amber, word "Conflict". Also the existing section chip |
| Supersedes (replaces / replaced by) | "Is this still current?" | Rail row, word "Replaced" or "Replaces" |
| Pending evidence | author: "what do I approve?" | Author only, inline once. Reader: not drawn (the claim's own pending mark says it is unsettled) |
| Code changed | "Is the code still like this?" | Rail row, top priority, both audiences |

Reader sees: claim + chip. Reader never sees: ids, verbs, "Connections", the evidence twice.

## 2. Where things go

- Approved sources: inline chip "1 source" / "N sources" under the text (existing `.ev-chip`), opens in place; no rail row.
- Pending or in-conflict evidence, author only: inline under the text, existing dashed amber rule, drawn once, no heading, no inner rail (nested records draw no rail). Sr-only label "Evidence that needs your review". Conflicting child carries "In conflict". Drift from `render.ts:318` ("review state is information for every reader"): readers no longer get the block; the claim keeps its dashed pending rule and "Evidence needs your review" mark.
- Chart caption (`Source: c-widths`): replace the id with the claim's own words, short title clamped to one line ("Source: Phone widths overflow"); when no title exists, drop the line. Never an id. It links (`data-jump`).
- Comments: `.rail>.query`, unchanged (see risks).

## 3. The row (`.rel`)

One line, 27px at 1100+ (never above one text line, so it cannot stretch the row; `grid-row:1/span 1`). Order: 6px dot, title (ellipsis), optional state word, optional chip.

- Shown item priority: code changed, conflict, replaces/replaced by, then first link, cite, mention (file order). Edges to children, parent, sources and an adjacent source drawing are removed first.
- Dot `--warn` for code changed and conflict, else `--graphite`. Title is a link (`data-jump`). Its `title` attribute holds the verb for hover ("Cites", "Mentions", "Links to", "Sets against", "Replaces").
- State word 12px: "Conflict" (amber), "Replaces", "Replaced" (graphite). Plain relations have none.
- Chip `+N` only when more exist: `<summary>` of `<details class="rel-more">`. The list holds the other N (shown one not repeated), priority order, no headings, titles clamp to 2 lines, `max-height:min(360px,60vh)`, scrolls, absolute at 1100+ (zero layout cost).
- 0 items: no `.rel`, no `.rail` unless comments exist. 1: row, no chip. 5: "+4". 50: "+49", scrolling list, row still 27px.

## 4. States

| State | 1440 | 390 / under 1100 |
|---|---|---|
| No relations | nothing | same |
| 1 approved source | chip "1 source"; rail empty | same |
| Pending evidence, author | dashed block under text, once | same, full width |
| Pending evidence, reader | not drawn; claim's dashed rule + mark | same |
| Conflict | row: amber dot, opposing title, "Conflict" | row under text, 44px |
| 5 / 50 relations | row + "+4" / "+49", popover list | row + chip, inline list `max-height:min(320px,50vh)` scrolls |
| Author vs reader | author adds Approve on the pending child and the id on hover in the corner (`.rid`); ids never in rail or list | no ids, no controls |
| Long title | ellipsis; list wraps 2 lines | same |
| Print | `.rel` hidden; sources chip opens per the print rule | n/a |

390: no side column; `.rel` follows the record after the chip, min-height 44px, full width, chip hit area 44px (24px drawn), list inline, never an overlay.

## 5. Tokens (all existing; render.ts:451-493)

`--graphite --warn --ink --brand-tint --hair --surface --paper --shadow --r --round --t1 --t2 --s1..--s5 --rail --gap --measure --ease --sans`. Row 14px/1.5 w500; chip and word 12px w600. Row and popover CSS are in the mock's `<style>` (the `.rel`, `.rel-more`, `.rel-list` rules): copy from there. Grid cell: `.rail{grid-column:3;grid-row:1;align-self:start}`.

Visual states: title link default graphite + hair underline; hover ink; focus-visible global ring (`--brand-pink` 2px); chip brand-tint, hover ink 8% mix, focus ring. Disabled, loading, error: not drawn (hidden records are filtered before the row).

## 6. Contrast (predicted, hand computed; 4.5:1 text, 3:1 dot)

Light: graphite on paper about 6.9; warn on paper 6.4; ink on tint above 13. Dark: graphite #AEB3CE on #111835 about 8; warn #FFB547 about 9.5; ink on tint above 12. The dot always sits beside text. Forced colours: dot and chip get a `CanvasText` border (forced-colors.ts, as `.status::before`).

## 7. Motion

List: opacity and translateY 4px to 0, 120ms `--ease`, close 80ms. None for the inline list. Reduced motion: global rule (render.ts:744).

## 8. Builder ask

1. `render.ts:350-354`: take `nested()` out of `rail()`; `par` records return no rail; render the pending block only when `ctx.author`.
2. `graph-view.ts:167-182`: replace `connectionsHtml` with `relationsHtml(g, id, skip)` per section 3 (no `cn-id`, no kind captions).
3. `render.ts:316`: drop `ev-pend-h`; keep role and aria-label.
4. Chart caption source line (`chart-view.ts`, `evidenceSourceLine`): claim title instead of id, or nothing.
5. CSS from the mock; delete `.rail-note .conns .cn-k .cn-id .ev-pend-h`. Script: Esc and outside click close `.rel-more[open]`.

## 9. Acceptance (ui-walkthrough)

- 0, 1, 5, 50 relations beside a one-line record, 1440 light and dark: `.rbody` height equals text height within 1px; next record does not move.
- No id text, no "Connections", no "Supported by" or "Source for" in any rail or caption, author or reader.
- Pending evidence text appears once (author); absent for a reader. No sideways scroll at 320.
- 50-row list scrolls inside 360px; Esc closes; focus returns to the chip. 390: row 44px, inline list.

## 10. Risks

- Reader no longer sees pending evidence: reverses a comment at `render.ts:318`; confirm with Blake.
- Comments in `.rail>.query` can still stretch a short record; follow-up: "+N" after 3 cards.
- Mock caption "Pending evidence (author and reader)" is stale: should read "author only"; reader state is the claim alone. Mock uses Georgia for Newsreader.
