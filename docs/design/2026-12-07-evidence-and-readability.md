# Evidence tuck and readability (Doctopus viewer)

Date 2026-12-07. Repo main e627950. System of record: DESIGN.md, PRODUCT.md, src/render.ts. Role: ui-designer, read-only on src. Size: Medium plus options.
Evidence tags: `observed` (screenshot or Playwright box, width, theme), `code` (file:line), `predicted` (no render, hand judgement). Not done: mocks were not rendered (file:// blocked, no served URL), so every mock claim is `predicted`. Blake's own screenshots (stamp overlap, 2/5 ring, Risk label) were described to me, not seen; those findings are `code` or `predicted`. Visual lens not captured. 320 wide not captured.

Gate: the flow is settled (claims, evidence, queries, lenses stay). This is hierarchy and reduction only. One IA question goes to ux-designer (section 8).

## 1. Diagnosis of the current page

Screenshots (all in `/Users/blakedoyle/repos/supdoc/docs/design/mocks/shots/`): `cur-1440-light-po-summary.png`, `cur-1440-light-po-detail-claim-top.png`, `cur-1440-light-po-detail-claim.png`, `cur-1440-dark-po-detail-claim.png`, `cur-1440-light-eng-detail.png`, `cur-390-dark-po-detail-top.png`, `cur-1440-light-full.png`. Box dumps: `snap-1440-po-summary.yml`, `snap-1440-po-detail.yml`, `snap-1440-eng-detail.yml`, `snap-390-po-detail.yml` (same folder).

### Measured left edges, 1440 (board content 170 to 1270, width 1100) `observed`
| Block | left x | width | note |
|---|---|---|---|
| h2, section rule, type label (CLAIM, FLOW) | 170 | 1100 | labels hang here |
| Summary body, claim body, evidence label | 320 | 683 (62ch at 17px) | 150px indent from the label |
| Problem card (tinted, 3px left rule) | 320 | 683 | card padding 24px |
| Quote text, queries, follow-ups inside the card | 344 | 638 | 24px deeper than the claim text |
| Margin query (aside) | 344 | 403 | different from claim edge by 24 |
| Evidence label | 320 | 683 | |
| Evidence body | 448 | 555 | 128px deeper than its own label |
| Flow figure | 320 | 880 | wider than every text block |
| Source rail (Linear pill, Slack URL) | 1043 | 224 | third column, URL breaks mid word "archiv / es" |
| Actions "..." button, confidence ring | 1035 | 44, 28 | floats in the gutter between body and rail |
| "Show all" | 320 to 1003 | centred text | only centred thing on the page |

Distinct left edges on one screen: 170, 320, 344, 448, plus 1035 and 1043 on the right: six. At 390 `observed`: 20, 39 (quote), 44 (query): three, and evidence collapses to 20.

### Type, rhythm `observed`
Body 17px, line height about 28.7px (1.7). Evidence body is also 17px, so it looks as loud as the claim (screenshot `cur-1440-light-po-detail-claim.png`). Query text 14px, 21.7px lines. Quote italic about 19px, 30px lines. Label to text gap: "THE CUSTOMER'S WORDS" box 661 to 677, quote starts 676: zero gap. Slug label row is 34px tall above every record, then the body: heading rhythm is label, label, h2, label. Hit-test: four type labels in 1.4 screens.

### Ranked by harm to reading
1. Five-plus left edges and indents that do not step on one grid (320 / 344 / 448 / 1043). The eye re-finds the margin on every block. Gestalt alignment broken.
2. Evidence at body size, always open, at a deeper indent: each claim is followed by 90 to 500px of equal-weight text, so the claim stops being the thing you read. Plus the source rail and margin query repeat the same evidence three ways (rail pill, query note, evidence record).
3. Labels and stamps that restate what position already says: CLAIM, EVIDENCE, PROBLEM under an h2 "The problem", "THE CUSTOMER'S WORDS" above a blockquote with a named attribution, SOURCE with no content, the ring, "Approved by X on date".
4. Text column floats: 683px column centred inside a 1100 board with a 150px empty left gutter and an empty right half, so the page reads as off-centre.
5. Mid-word URL breaks in the rail, centred "Show all", raw `:rotating_light:` shortcode shown as text in the quote `observed` (content bug, not design).
6. Drift: "Approved" renders amber in light and dark `observed` and the pencil underline on an approved query is amber `observed`. DESIGN.md says amber means draft, conflict or flagged only (and approved is ink, pink means decided). Report to the engineer; tests/look-d6 scans stylesheets, not usage.

### Stamp overlap bug (Blake's screenshot) `code`
Selector `.rbody>.rec-foot` has `margin-top:-8px` (src/render.ts:552). The footer (`<div class="rec-foot"><span class="appr">`, built at render.ts:284 from `approvalLine`, src/approval.ts:36) is pulled 8px up into whatever precedes it. After a paragraph that hides in its margin; after a bordered, padded card (the Problem quote card) the stamp lands on the card's bottom border at the card's left padding, which is the x~410 collision. `.rec-foot` is also `display:flex;min-height:0` (src/ask-client.ts:103). The stamp is hidden in author mode (src/author-client.ts:26) which is why 4747 does not show it; it shows on reader and shared pages. Fix in section 6.

## 2. Readability rules and the numbers for this design
Evidence base (training knowledge, stable): measure 45 to 75 characters is the long-standing range for single-column text (Bringhurst; Baymard and Dyson studies on line length find comprehension holds up to about 75 and falls on speed beyond about 100); line height 1.4 to 1.6 for 16 to 18px sans, 1.5 to 1.7 for serif at reading size (WCAG 1.4.12 floor 1.5 for body paragraphs); ragged right beats justified on screen because justified text opens uneven word gaps and rivers (Gregory and Poulton; Rello); one left edge for scanning (F-pattern scanning studies, NN/g); a small ratio-based spacing scale reduces perceived disorder; text contrast at least 4.5:1; serif is fine at 17px on a retina screen and gives the printed-proof concept, with sans reserved for UI chrome (here the family is one: Newsreader, DESIGN.md, so hierarchy comes from size, weight, small caps and colour, not a second face).

| Rule | Number for Doctopus |
|---|---|
| Body measure | 62ch (about 683px at 17px). Keep. Range allowed 55 to 70ch |
| Body size / line height | 17px / 1.7 (28.9px). Keep |
| Lede (section summary) | 22px / 1.45, same 62ch column |
| Secondary text (evidence, queries, meta) | 14px / 1.55, graphite, max 62ch of its own size (about 565px) |
| Alignment | Ragged right, `text-wrap: pretty` on paragraphs, `balance` on headings. No justification, no hyphenation |
| Left edge | One. x=170 at 1440, 20 at 390, for h2, ledes, claims, notes, evidence, queries, quotes text, figures, charts |
| Hanging marks | Rules (quote 3px, evidence 2px) hang in the gutter: `margin-left:-16px; padding-left:13px` so text keeps the edge |
| Spacing scale (proposal, 7 steps) | 4, 8, 12, 16, 24, 32, 48. Replaces the ad hoc 6, 10, 14, 18 in src. Inside a block 8 to 12; between blocks 24; between claim groups 32; section rule to h2 16; section gap 48 |
| Heading rhythm | h2 32px, 16 below, blocks 24 apart. No label row between h2 and first block |
| Contrast | text 4.5:1, graphite secondary at 14px must hold 4.5:1 on paper in both themes (predicted: light graphite #555B70 on #FAFAFA about 6.9:1; dark #B4B8CC on #111835 about 9:1; builder: use real tokens and extend the existing contrast test), UI parts 3:1 |
| Weight | claims 400, strong 600, labels 12px 700 caps only where kept |
| Wide elements | Figures, charts, tables may break the measure up to the board width 1100 but start on the same left edge |

## 3. Three evidence-tuck options
Mocks: `/Users/blakedoyle/repos/supdoc/docs/design/mocks/evidence-tuck-options.html` (1440 and 390, light and dark, collapsed and expanded). All use the pending rule: pending or conflicting evidence is never tucked.

### A. Source chip, inline expand
A quiet 14px graphite text button after the claim: "2 sources" with a small caret. Expands inline below the claim at the same left edge, 14px, a 2px hair rule hanging in the gutter. Pending: chip becomes amber text "1 pending" with a dashed underline, the pending item keeps a dashed amber rule and the words "Pending review". Conflict: chip reads "conflict" in the existing conflict token.
- Keyboard: button, Enter or Space toggles, `aria-expanded`, `aria-controls`, focus stays on the chip, Tab moves into the opened links. Screen reader: "2 sources, button, collapsed"; region is `role=group aria-label="Sources for this claim"`.
- Print: chip hidden, group shown, no hanging rule needed (print.ts already hides `.rec-foot`; add `.evidence{display:block}`).
- Phone: identical, 44px hit area, evidence full width.
- Cost: low. `.ev-chip` and `.evidence` already exist (render.ts:272 renders `${n} evidence` chip and `.evidence` wrapper). It is a restyle plus moving the chip inline.

### B. Margin rail on desktop, chip on phone
Superscript markers in the claim; a 330px right rail holds one-line notes (title, short source), click opens in place. Pending notes are amber with PENDING in words.
- Keyboard: markers are buttons; rail notes reachable in DOM order after the paragraph. Print: rail linearises under the paragraph.
- Cost: highest. Two layouts, rail collision when claims are shorter than their notes, and the rail is the thing that already created a third column. Notes drift away from their claims when stacked. Rejected.

### C. One Evidence drawer per section
`<details>` at the section end: "Evidence, 2 sources, 1 pending". Cheapest to build and quietest, but evidence leaves its claim: the PRODUCT principle "evidence stays attached to every claim" is lost, you cannot see which claim a source backs, and a pending item hides in a section-level drawer. Runner-up only as a Summary-depth fallback.

### Why not more
Expand-all control: the View control (Summary, Detail, All) already exists; at depth All the chips start open (engineer default). No new control.

## 4. The pick: A, the source chip
Why it beats B and C: it is the only option that keeps each source next to its claim, tucked, with one control per claim (information scent: the label says how many and whether any is pending), one reading column, and the least new code (the chip exists). B adds a column; C detaches.
Mock of the whole calmer section: `/Users/blakedoyle/repos/supdoc/docs/design/mocks/pick-calm-section.html` (1440 light collapsed and expanded, dark; 390 four frames). The dashed red line is the one left edge.

### Lenses
- PO: chip says "N sources" only; no ring; no ids; queries stay in the margin only while pending or reading, approved queries fold into the chip (see audit). Lede 22px.
- Engineer: chip "N sources" plus `Code changed` badge visible when drift; chips start open at depth All; the confidence value appears as text "4 of 5" inside the expanded group header, not a ring; record id and approval info on focus or hover.
- Visual: figures and charts at full 1100 on the left edge; chip sits under the caption as "Data: N sources"; no stamp, no ring; the chart `n=` and min-n hatch stay (they are the evidence for the chart).

## 5. UX audit and decisions
Principles used: Nielsen 1 visibility of status (pending must stay loud), 6 recognition over recall, 8 aesthetic and minimalist design; progressive disclosure; signifiers (a thing that looks pressable is pressable); Gestalt proximity and alignment; information scent; Notion, Medium and Stripe docs convention: the page is mostly prose, structure is carried by size, weight and whitespace, and metadata lives behind hover or an info affordance. Rule: show a label only if removing it changes what the reader does or believes.

Default-visible items today (`observed` / `code`) and the verdict. K keep, I imply, D demote, R remove.
| Item | PO | Engineer | Visual | Reason |
|---|---|---|---|---|
| Type label CLAIM | R | I | R | A paragraph under a heading is a claim. Position says it |
| Type label EVIDENCE | I | I | I | Indented, smaller, graphite, hanging rule, under its claim: implied by chip and shape |
| Type label PROBLEM under h2 "The problem" | R | R | R | Duplicates the heading. Rule: suppress a type label when its text equals or is contained in the section heading, or the record is the section's first block |
| Type labels DECISION, RISK, TERM, CONFLICT, OPEN QUESTION | K | K | K | The type changes how you act on it. Small caps 12px, one per block, same left edge, directly above the text (4px gap) |
| "THE CUSTOMER'S WORDS" | R | R | R | Blockquote and named attribution already say it. Zero gap bug disappears with it |
| Slug row (chip, id, path) | D | D | D | Show on hover and focus-within (the rule exists for id and pull register); author mode keeps it |
| Record id | D | K on hover | D | Needed for citation only |
| Pull register (filled and open boxes) | D | D | D | Already hover. Keep |
| Confidence ring | R (K only when below 3 of 5, as amber text "Low confidence") | D into chip header as "4 of 5" | R | A number with no scale, beside no action. Keep what is exceptional |
| Approval stamp "Approved by X on date" | R | D (info popover on the record id, and `title`) | R | Approved is the default state: imply by absence. Doc level line "Approved by Blake, 2026-12-07" once in the header meta and in the Share and print footer |
| Pending, draft, conflict status | K | K | K | The approval wall. Dashed tab, amber status text, "N of M pending review" bar and "Show only approved" stay untouched |
| Code changed badge | K | K | K | Meaning-bearing |
| "Approved" word on nested evidence cards (amber) | R | D | R | Also the wrong colour (amber is draft) |
| Source rail pills and raw URLs | R from the rail, move into the chip body | same | same | Third column and mid-word breaks. Inside the expanded group: link text is the page title; fallback host name; truncate, never break |
| Bare SOURCE pill with no content | R | R | R | A label for nothing is noise. Render a source only if it has a link or text; fallback is the host. Never an empty label |
| Dotted or pencil claim underline | K only while the query is pending or reading (pencil, 2px) | same | same | It carries meaning (the question anchor). For approved queries use no underline at rest; the 1px ink underline appears on chip expand, hover or focus of the Q key |
| Q key chip (round) | K while pending | same | same | The one allowed round shape. Approved Q folds into the chip |
| "Show all" cut-off button | K, left aligned, 14px | same | same | Not centred; it is a text button on the edge |
| Actions "..." button | D (hover, focus, always visible on touch) | same | same | Move to the right end of the first line of the block, x=1226 to 1270, off the text edge. Author mode only |
| Hanging gutter label dot | R | R | R | The dotted-dot label hangs at 170 beside a 320 body: that is the alignment problem itself |
| Query card margin note | D | D | D | Fold approved Q and A into the chip group, same 14px, same edge; pending queries stay as a margin note under the claim, not beside it |
| Figure caption, chart n and hatch | K | K | K | Data integrity |
| `:rotating_light:` raw shortcode | n/a | n/a | n/a | Content; lint should flag shortcodes |

### Answers to Blake's questions
- Do type labels need to show: no. Only where the type changes meaning (decision, risk, term, conflict, open question).
- Does the dotted underline earn its place: only while a question is pending.
- "Approved by X on date" on every card: no. Absence means approved. Who and when go in a popover and the Engineer lens; the doc header says it once.
- Ring in PO: no. Show only a low value, as words.

## 6. Build spec (frontend builder, our own code, no new colours)

### One left edge and column rule
```
.board{max-width:1180px;--pad:20px}            /* unchanged; content 1100 at 1440 */
.doc-section>*, .rec, .rbody, .evidence, .quote{margin-left:0}   /* remove the 150px record indent and the 128px evidence indent */
.rbody{max-width:62ch}                         /* was 65ch; matches DESIGN.md 62ch */
.rec[data-type="figure"],.rec[data-type="chart"],.rec[data-type="flow"],.rec[data-type="diagram"]{max-width:1100px}  /* wide, same edge */
```
Before 1440: edges 170 / 320 / 344 / 448 / 1035 / 1043 (six). After: 170 only (hanging rules at 154, actions at 1226). At 390: before 20 / 39 / 44; after 20. Body measure stays 683px at 1440 (62ch); evidence 14px at 62ch is about 565px.
Right half of the board is empty by design on desktop: breathing room is the point; this is not a centred column (so the left edge reads as the page's edge). Optional later: a pending margin note column. Not in this slice.

### Records (selectors are the existing ones)
- `.rec>summary .slug`: hidden except `.rec:hover,.rec:focus-within` and author mode. Keep the type chip visible when `data-type` is decision, risk, term, conflict, open (and `chip-proposed`). Suppress otherwise. Section-heading match: compute in render.ts at the slug (skip label when `TYPE_LABELS[r.type]` is in the section title, case-insensitive, or the record is the first block of a section).
- Remove the inner heading element for the Problem quote ("The customer's words") from the quote card in render; the card becomes `.quote`: no fill, `border-left:3px solid var(--hair)`, `margin-left:-16px`, `padding-left:13px`, italic, attribution 14px graphite 8px below.
- Evidence: `.evidence` becomes `.ev`: `font-size:var(--t2);line-height:1.55;color:var(--graphite);border-left:2px solid var(--hair);margin:4px 0 0 -14px;padding-left:12px;max-width:62ch`. Items 12px apart. Source line: 14px, link text or host, `overflow-wrap:normal; text-overflow:ellipsis`. Empty source is not rendered.
- Chip: reuse `.ev-chip` (render.ts:272). Move it to the end of the claim paragraph (inline, `display:inline-flex;min-height:44px`, `margin-left:4px`), 14px 500, graphite, caret `▸` that rotates 90deg on `[aria-expanded=true]`, 1px hair underline on the label, no border, no radius. Label: `N sources` (count of evidence plus named sources), plus `, N pending` and `, code changed` as words. If any child is pending or conflicting: label colour `--warn` (amber token), underline dashed, text includes the word pending.
- Pending item inside the group: `border-left:2px dashed var(--warn)` and a 12px caps "Pending review" line (the status label stays). The doc bar "N of M pending review" and dashed tab on pending records are unchanged.
- Confidence ring: `confidenceHtml` rendered only when lens is engineer, inside the expanded group header as text "4 of 5"; in PO only when value below 3, as text "Low confidence" in `--warn`.
- Approval: stop rendering `.rec-foot>.appr` in the body (render.ts:284). Put the string in `title` on `.rid` (already done, line 282) and add `button.appr-info` (44px hit, "i" glyph, popover pattern from chrome-client.ts) in the Engineer lens only. Doc header meta gets one "Approved by NAME, DAY" when every record shares the approver (otherwise omit). Keep the approvals leak guard (src/approval-leak.ts) behaviour for shared copies.
- Stamp overlap fix (also needed if any stamp remains): delete `.rbody>.rec-foot{margin-top:-8px}` (render.ts:552); give `.rec-foot` `margin-top:var(--s2,8px)`; make `.rec-foot` `position:static; clear:both` and never `margin` negative; when it contains only an empty flex row it renders nothing. Test: a record whose body ends in a bordered card and has `approved-by` set must show the stamp at least 8px below the card border (add to tests, render-check).
- Source rail: remove the right-hand `.refs`/`.ref-ticket` column from the claim; the same links render inside `.ev` as list items.
- "Show all" (`.ev-more`): `text-align:left; margin-left:0`.
- Actions "..." : `position:absolute; right:0; top:0` of the record, `opacity:0` until `.rec:hover,.rec:focus-within`, `@media (hover:none){opacity:1}`.

### States (per theme, tokens from DESIGN.md only)
| Element | default | hover | focus-visible | expanded | pending | disabled |
|---|---|---|---|---|---|---|
| Chip | graphite, hair underline | ink text, ink underline | 2px `--brand-pink` ring, 2px offset | caret rotated, underline ink | amber, dashed | N/A (always available) |
| Evidence group | hidden | n/a | links ringed | shown, 2px hair rule | amber dashed rule | n/a |
| Quote | hair rule, italic | n/a | n/a | n/a | n/a | n/a |
Empty, 0 evidence: no chip at all (a plain note and a claim with no evidence look identical; see section 7). Error/loading: N/A, static.

### Responsive
- 1440: as above. 390: column 350px (20px edges), chip 44px tall, evidence full width 14px, hanging rules need the 20px gutter (they use 16px, fits), figures full width. 320: same; long source names ellipsise.
- Content extremes: 12 sources: label "12 sources" and the list scrolls with the page, no inner scroll; long file path wraps at `/` using `overflow-wrap:anywhere` only inside `code`.

### Motion
Caret rotation 120ms `--ease`; evidence group appears instantly with an opacity fade 120ms (no height animation, transform and opacity only). Reduced motion: no transition. Exits are immediate.

### Print
Chip hidden; `.ev` shown, rule kept; pending items keep the word "Pending review". `.rec-foot` already hidden (print.ts:18). The doc-level approval line prints in the header.

## 7. The plain note
A free paragraph block with no evidence expectations. Looks like a claim minus the chip: same 17px/1.7 ink text, same edge, same 62ch, no underline, no chip, no ring, no label, no warning for missing evidence. If it must be distinguishable, the only difference is that it never grows a chip. Engineer lens shows a 12px "Note" slug on hover only. Do not italicise (italic is the quote), do not indent, do not grey it (grey means secondary and would read as evidence). Lint must not warn about missing sources on `note`. Print and share: identical to a claim.
Open decision for ux-designer: should a claim with zero evidence be flagged ("no sources yet") or look like a note? Recommend no chip and a low-key "No source" only in Engineer lens, so PO stays quiet and the exception is exactly what the engineer wants to find.

## 8. Acceptance checklist (for engineer and ui-walkthrough)
1. 1440 and 390, light and dark, PO summary, PO detail, Engineer detail: Playwright box dump shows one left x for h2, lede, claim, evidence, quote text, query, note (170 and 20), figures start at the same x.
2. No block narrower than 55ch or wider than 70ch except figures and charts.
3. Collapsed default: no EVIDENCE label, no ring in PO, no approval stamp, no SOURCE label without content.
4. Pending and conflicting evidence: chip says pending in words, amber dashed, doc bar count unchanged, dashed tab unchanged. A test asserts a pending child is never inside a closed container without a visible word "pending" on its chip.
5. Stamp: no element overlaps another's border (add a box-overlap assertion for `.rec-foot`).
6. Chip keyboard: Tab reaches, Enter and Space toggle, `aria-expanded` flips, focus stays; ring contrast 3:1 on both papers; chip 44px tall.
7. Reduced motion: no transition. Print: evidence visible, chips hidden.
8. Contrast pairs to verify (predicted, builder runs the tests): graphite 14px text on paper 4.5:1 both themes; amber chip text on paper 4.5:1 both themes (light amber must be darker than the current approximation, check `--warn`); hair rule on paper 3:1 is not required (decorative) but the focus ring is.
9. Visual lens: chart footer has no stamp; `n=` and hatch intact. Engineer lens: drift badge visible; approval in popover.
10. Render-check screenshots at 390 and 1440, both themes, per CLAUDE.md.

## 9. Risks and handoffs
- Removing labels can hide that a block is a claim for assistive tech: keep `data-type` and an `aria-label` on the record group (the label is visually hidden, not removed).
- Evidence tucked by default lowers visible proof for PO. Mitigation: chip count, pending words, depth All opens them; ask ux-designer to confirm.
- Drift items to engineer: amber on approved states; `:rotating_light:` shortcode; `.rbody` max-width 65ch vs DESIGN 62ch.
- Token proposal: spacing scale `--s1..--s7` (4, 8, 12, 16, 24, 32, 48), no new colours.
- critic should review the pick; I do not grade it.
