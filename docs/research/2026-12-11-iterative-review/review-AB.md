# Round 1 component review: batch A (evidence and citations) and batch B (decisions and trail)

2026-12-11, ui-designer, read-only. Judged against `principles.md` (P1..P24). Main f4330b6, scratch servers 4844, 4846, 4847, 4848 (author) and 4841 (reader).

DEGRADED: single-context (impeccable critique wants two isolated assessments and its detector; this role has no sub-agent tool and no shell, so `context.mjs` and `detect.mjs` were not run). Findings are one reviewer's read of live renders.

Not re-reviewed (lane r1-page owns them): Menu, Share, theme switch, review wording. Seen but out of batch: launcher, comment button, figure, schema, mock, risk label.

Evidence tags: `observed` = a shot in `docs/research/2026-12-11-iterative-review/shots/` (every file name below lives there), `code` = file:line, `predicted` = judgement with no render. Sizes quoted in px are read off the shots, not measured in the DOM (no script access), so treat "looks 12px" as `predicted` until a builder checks the rule. File:line pointers come from `components.md`; this role has no grep, so selectors are named by what they draw where the class was not confirmed.

Coverage: every component below was seen at 390 and 1440. Dark was shot for every component except the reader-mode trail. Not rendered: no-source claim, excerpt-on code citation, GitHub ref chip, change log panel, hover and focus states, 320 width, print.

## Shots

| File | What it shows |
|---|---|
| ab-4844-1440-light-full.jpeg | why-doctopus, whole page, 1440 light |
| ab-4844-390-dark-full.jpeg | why-doctopus, whole page, 390 dark |
| ab-4844-evidence-open-1440-light.png, ab-4844-evidence-open-1440-dark.png | two source chips opened under claims, 1440 |
| ab-4844-evidence-open-390-light.png, ab-4844-evidence-open-390-dark.png | same, 390 (dark: launcher over the quote) |
| ab-4844-options-1440-light.png, ab-4844-options-1440-dark.png | options table, chosen row, decision record, 1440 |
| ab-4844-options-390-light.png, ab-4844-options-390-dark.png | options table stacked, 390 |
| ab-4847-1440-light-full.png, ab-4847-390-light-full.png | checkout (refs demo), whole page: doc: quotes, drift mark, missing ref, empty trail |
| ab-4847-rules-1440-dark.png, ab-4847-rules-390-dark.png | doc: quotes plus the opened Linear chip, dark |
| ab-4848-390-light-full.jpeg | schema-refunds, whole page, 390 light (empty trail at the foot) |
| ab-4848-cite-390-light.png, ab-4848-cite-390-dark.png, ab-4848-cite-1440-light.png, ab-4848-cite-1440-dark.png | code citation chip opened |
| ab-4846-1440-light-full.png, ab-4846-390-light-full.png | decision-trail, whole page (390 is 6159px tall) |
| ab-4846-problem-1440-light.png, ab-4846-problem-1440-dark.png, ab-4846-problem-390-dark.png | claim rings, Changed pill, conflict record, rail notes |
| ab-4846-options-1440-light.png, ab-4846-options-1440-dark.png | superseded and replacing decision records, Decisions section |
| ab-4846-trail-1440-light.png, ab-4846-trail-1440-dark.png, ab-4846-trail-390-dark.png | trail view |
| ab-4841-reader-trail-end-1440-light.png | trail in reader mode, 1440 light (mid-trail, not the foot) |

## Batch A

### A1. Evidence record (source line under a claim): keep

The best component in either batch. A claim reads as plain text, one quiet underlined source name sits under it, and the quote opens in place on the same left edge with a hanging rule in the gutter (ab-4844-evidence-open-1440-light.png). It holds in dark and at 390. Passes P2, P4, P7.

1. **P4 (a fold row names what is inside): the chip label is a file slug.** "12-product-engineer-workflow" tells a reader nothing, and the same path is printed again in the mono chip inside the fold (ab-4844-evidence-open-1440-light.png). Fix: when a source has no title, the label is a kind word plus a cleaned name, "Research note: product engineer workflow" (strip the leading number and hyphens, sentence case). Label builder near `src/render.ts:353`. S.
2. **P18 (fixed elements never sit on the line being read): at 390 the launcher covers the end of the opened quote** (ab-4844-evidence-open-390-dark.png). Belongs to the launcher (batch K); logged as evidence only.
3. **Minor, P19: the caret is about 6px** and is the only sign of open or closed. Draw it at 8 to 9px in `--graphite` (ab-4844-evidence-open-390-light.png). S.

### A2. Claim record with confidence ring and no-source flag: fix

1. **P3 (no state by a mark alone) and P2: the ring is a bare "2" in a circle on its own row above the claim** (ab-4846-problem-1440-light.png). Nothing says 2 of what, and it spends a 40px row before the text. At 390 it floats right-aligned with a stray dash beside it (ab-4846-problem-390-dark.png). Fix: move the ring out of the slug row into the source line, after the chip, with its words shown: `checkout config · Confidence 2 of 5` (ring 16px, then 14px graphite text; the accessible name already has the words). The claim then starts on its first line like every other claim. `src/render.ts:356-359, 410`. S.
2. **P2, P3, P18: "CHANGED 5 DEC" is an uppercase tracked pill above the claim, and at 390 it is drawn about 122 by 44px, heavier than the claim it labels** (ab-4846-problem-390-dark.png). DESIGN.md line 9 says labels are 14px, sentence case, no tracking; the concept line says no rounded UI. Fix: plain 14px graphite text "Changed 5 Dec" at the end of the same source line as the ring, no border, no radius; keep a 44px invisible hit area if it opens the change log. One edit with A2.1. S.
3. **No-source flag: not seen.** No fixture on the five servers renders a claim with no evidence. Ask: add one source-less claim to `examples/why-doctopus.md` for round 2.

### A3. Code citation excerpt: fix (small)

1. **P4: the fold repeats its own label.** Chip "20261208_refunds.sql L13 to 14"; inside, a paraphrase and a mono chip "app, db/migrate/20261208_refunds.sql, lines 13 to 14" (ab-4848-cite-1440-light.png). A technical reader opens a code citation to see code and gets the path twice. Fix: with the excerpt off, make the mono path a link (repo or editor URL when `docto.config` has one) and drop the "lines 13 to 14" tail the chip already said; with it on, the lines replace the mono chip. `src/excerpt.ts`, `src/cite-shape.ts`. S.
2. **P19: at 390 the mono run wraps mid-phrase inside its tint** (ab-4848-cite-390-dark.png). Fix: keep only the path in mono; anything else goes in 14px serif graphite after it. S.
3. Excerpt-on state was not rendered (the fixture has it off). `predicted` only.

### A4. Cross-doc `refs="doc:..."` quoted record: fix

Good bones: quoted text at body size, a quiet "From Seat holds plan, Decision" line, an amber rule plus the words "Changed in source since 10 Dec" for drift (colour and words, passes P3 and P12) in both themes (ab-4847-rules-1440-dark.png).

1. **P2 (one left edge): the quote is indented about 16px with its rule on the edge** (ab-4847-1440-light-full.png, section 2). Evidence quotes do the opposite, rule in the gutter and text on the edge (ab-4844-evidence-open-1440-light.png), which is what DESIGN.md lines 18 and 58 ask for. Fix in the quote's style in `src/cite-doc.ts`: from 700px `margin-left:calc(-1*var(--s4));padding-left:calc(var(--s4) - 2px)` with the 2px rule on the outer edge; under 700px keep the inset (no gutter there). S.
2. **P22 (an error names the cause and one way out): "Linked record not shown pricing.md#d-fees"** (ab-4847-rules-1440-dark.png) is system talk. Fix: one line per cause the builder already knows: "Not shown: pricing.md is not in this folder" / "Not shown: d-fees is not approved yet" / "Not shown: pricing.md has no record d-fees", and link the file name when the doc exists. `src/cite-doc.ts`. S.
3. **P19: the "From ..." line looks 12px** (ab-4847-rules-390-dark.png); 12px is for numerals and ids. Fix: `--t2`, and give "Seat holds plan" the normal link underline; bold alone does not read as a link. S.

### A5. Refs chips (GitHub, Notion, Slack, Ticket): rethink

1. **P4: a fold that holds only itself.** "Linear ENG-412" opens to a pill that says "LINEAR ENG-412" (ab-4847-rules-1440-dark.png, ab-4847-rules-390-dark.png). One press, no new information. Fix: a record whose only sources are link refs with no quote renders them as plain links in the source line, no fold: `Linear ENG-412`, underlined, opening the ticket. Keep the fold only when there is a quote, an excerpt or more than two sources. `src/render.ts:108-181`. S/M.
2. **P2, P3: the opened pill is a 999px outline with an uppercase tracked kind word**, the one rounded control in the text column (DESIGN.md: `--round` is for query keys only). A5.1 removes it; if a chip stays anywhere, kind word in 14px graphite sentence case, id in ink, no border. S.
3. **P2: the chip hangs between two records.** It sits directly under the quote's "From" line with its rule further left than the quote's rule (ab-4847-rules-390-dark.png), so it reads as part of the quote when it belongs to the claim above. Fix: a claim's own sources print before its doc: quote, or the chip gets `margin-top:var(--s2)`. S.

In decision rows the same refs print the raw URL as link text; see B1.2. GitHub chip not on any fixture.

### A6. Code citation check and verify dates: CLI only, not reviewed

The page side is "Verified by Sam, 9 Dec 2026. Review by 9 Mar 2027." under the title (ab-4844-evidence-open-1440-light.png): one quiet 14px line. Keep.

## Batch B

### B1. Decision record (state, dated, superseded): fix

What works: no card, a 2px pink hanging rule only on decided or proposed, state as a word plus a dot (ab-4846-options-1440-light.png, lower half). In a section titled "Decisions" the type label is dropped, as DESIGN.md asks.

1. **P2, P4 (shortest version first): the decision itself is the last thing in its own record.** Order today for a replacing decision: label row, "Replaces ..." line, date and decider, a Slack row, then the statement (ab-4846-options-1440-light.png, second record in Options: four rows of 12 to 14px meta before the 17px sentence). Fix: statement first on the pink rule, then one 14px graphite meta line under it: `5 Dec 2026 · Priya Rao · Slack thread · replaces "Renew the hold by 10 minutes..."`. `src/render.ts:343, 360`; `src/decisions.ts`. M.
2. **P6 (chrome lighter than the text): the source prints a raw truncated URL as link text**, "Slack larkspur.slack.com/archives/C04CHECKOUT/p17…", "Ticket larkspur.atlassian.net/browse/CHK-431" (ab-4846-options-1440-light.png; three wrapped rows per entry at 390, ab-4846-trail-390-dark.png). Fix: the kind word is the link ("Slack thread", "Notion page"); a ticket shows its key ("CHK-431"); the URL lives in `href` and `title`. Same label rule as A5.1, so build once. S.
3. **P3 (colour carries one meaning): a superseded decision is struck through in red** (ab-4846-options-1440-light.png), and red is risk, flagged, error in DESIGN.md. In dark the strike turns salmon and sits next to the pink "Made" dot, so two meanings share one hue (ab-4846-options-1440-dark.png). Fix: `text-decoration-color:var(--graphite)` and graphite text; the word "Superseded" already carries the state. Also "Replaced by" and "Replaces" are said twice at 1440, once in the record and once as a rail note beside it: drop the rail note when the relation is printed in the record. S.

### B2. Decision trail view: rethink

It is the feature that sets Doctopus apart from Notion, and right now it is the heaviest thing on the page: at 390 the Decisions section plus the trail are more than half of a 6159px page (ab-4846-390-light-full.png), and the trail repeats six decisions that sit just above it with the same meta.

1. **P2 ("no uppercase label sits above a heading") and P3: every row has an uppercase tracked "DECISION" kicker, eight times, under a heading that says "Decisions since this doc"** (ab-4846-trail-1440-light.png). DESIGN.md: a type label never shows when the section title says it. Fix: delete the kicker on decision rows; keep words only where they differ ("Doc shared", "Proposed"), 14px sentence case graphite, no tracking, no dashed box. `src/decisions-view.ts`. S.
2. **P24 (no standing instruction text) and P23: the trail explains itself, twice, and shows up empty.** "A doc is one stop on the way. Slack threads, tickets, Notion pages and hallway calls keep deciding things after it. This is the dated record, oldest first." is on every doc; the count is said in the heading ("7 of 8 entries are after the doc was shared (6 decided, 1 proposed)") and again on the Doc shared row. On docs with no dated decision the whole section still renders as a numbered h2, the two sentences and "No dated decisions yet." (ab-4847-1440-light-full.png, ab-4848-390-light-full.jpeg; on 4844 "0 of 1 entry is after the doc was created", ab-4844-1440-light-full.jpeg). Fix: (a) remove the intro paragraph; (b) keep the count once, on the Doc shared row; (c) render no trail section and no outline entry when there is no dated decision after the doc (author mode keeps the one-row "Log a decision" from B2.4). `src/decisions-view.ts`. S.
3. **P1 and P19: rows ignore the measure and carry the full meta line.** Titles run to about 95 characters on one line at 1440 ("Capturing the payment later (option C) is out: ... no time for.", ab-4846-trail-1440-light.png), and at 390 each entry is title plus three wrapped meta rows, about 190px each (ab-4846-trail-390-dark.png). Fix: cap the list at `max-width:var(--measure)` plus the date column; one meta line per row: `Priya Rao · CHK-431 · Open record` (B1.2 labels; drop "decided", the word "Made" and "1 evidence", all of which are on the record one tap away). The date column can lose the year when every row shares it. M.
4. **P7 (no edit chrome at rest) and P6: the quick-log form is always open at the foot in author mode**: a dashed box, six fields with uppercase labels, a hint sentence and a solid button (ab-4846-1440-light-full.png; a full screen at 390, ab-4846-390-light-full.png). Fix: at rest one 44px text row "Log a decision" that folds the form out in place; labels 14px sentence case; the native date shows as "11/12/2026" against "5 Dec 2026" everywhere else, so show the trail's format beside it. S.

Also, `predicted`: the marker has four looks (hollow, filled, square, red ring) with no words for filled; if filled means "changes this doc", say so in the row. Whether a trail should repeat decisions the body already lists is an IA question for ux-designer, not a visual one.

### B3. Options table (chosen row): keep

Reads at a glance at 1440 and turns into one stacked block per option at 390, a real sequence and not a shrink (ab-4844-options-390-dark.png). Chosen is told three ways (rule, filled key, the word), so it passes P3 in both themes.

1. **P2, drift: the header is uppercase and tracked on a tinted row inside a full box** (ab-4844-options-1440-light.png), against the table rule in DESIGN.md line 60 (header bold 14px graphite, hairlines, no box). Fix: sentence case `--t2` 600 graphite, no tint, drop the outer border and keep row hairlines plus the chosen row's left rule. `src/render.ts:330`, `src/intake-view.ts`. S.
2. **P3: "CHOSEN" is a solid navy pill**, a second solid fill in the viewport and uppercase. Fix: the word "Chosen" in 14px 600 ink beside the option name; the filled key and the rule already mark the row. S.
3. **P6: the link to the decision is said three times**: a truncated line under the table, the decision record itself directly below, and a rail note pointing back up (ab-4844-options-1440-light.png). Fix: drop the line under the table and the rail note when the decision is the next record. S.

### B4. Conflict record: rethink

The section pill "1 conflict" beside the h2 is right: amber, a word, never folded (P5 pass). The record under it is the problem.

1. **P2, P4: the two sides are bordered boxes with bold underlined 17px text, and the actual finding comes last in plain text** (ab-4846-problem-1440-light.png). The boxes repeat, word for word, the two claims printed directly above them. The eye lands on "vs" and two restated claims, not on "The hold runs out before a slow bank approval can finish". Fix: statement first at body size with a 2px amber hanging rule in the gutter; under it one 14px graphite line: `Between "A seat hold lasts 10 minutes..." and "Bank approval can take up to 15 minutes."`, each a link to its claim. No boxes, no "vs" cell, no Claim c-hold ids at rest. `src/render.ts:231-245, 339, 551`. M.
2. **P3 (emphasis is rationed): one conflict is flagged six times in one viewport**: the section pill, the "Conflict" label, the "OPEN" pill and three amber "Conflict" rail notes (ab-4846-problem-1440-light.png; same in dark, ab-4846-problem-1440-dark.png). Fix: label reads "Conflict, open" (one label, sentence case, no pill); drop the rail notes on the two claims and on the conflict when all three sit in the same section, and keep them only across sections. S.
3. **P19: at 390 the sides stack as two tall boxes and the statement falls below the fold of the record** (ab-4846-problem-390-dark.png). B4.1 fixes it; no separate work.

### B5. Change log chip and panel: fix (chip), panel not reviewed

The chip does render on serve: it is the "CHANGED 5 DEC" pill on claims and decisions (ab-4846-problem-1440-light.png, ab-4846-options-1440-light.png). Verdict and fix are A2.2: plain "Changed 5 Dec" text in the meta line. The panel was not opened (kept to read-only presses on source chips), so it is unreviewed.

## Top 6 fixes, ranked

| # | Fix | Serves | Size | Where |
|---|---|---|---|---|
| 1 | Trail rows: drop the "DECISION" kicker, the intro paragraph and the duplicate count; one meta line; cap at the measure (B2.1, B2.2a-b, B2.3) | P2, P24, P1, P19 | M | `src/decisions-view.ts` |
| 2 | No trail section (and no outline row) when no dated decision follows the doc; quick-log rests as one "Log a decision" row (B2.2c, B2.4) | P23, P7, P6 | S | `src/decisions-view.ts` |
| 3 | Decision record: statement first, one meta line under it, graphite strike for superseded, no duplicate Replaces rail note (B1.1, B1.3) | P2, P4, P3 | M | `src/render.ts:343, 360`, `src/decisions.ts` |
| 4 | Conflict record: finding first on an amber gutter rule, sides as one linked line, one "Conflict, open" label, no same-section rail notes (B4.1, B4.2) | P2, P3, P4 | M | `src/render.ts:231-245, 339, 551` |
| 5 | Claim slug row: ring moves into the source line with the words "Confidence 2 of 5"; "Changed 5 Dec" becomes plain 14px text there, pill removed (A2.1, A2.2, B5) | P3, P2, P18 | S | `src/render.ts:356-359, 410`, `src/changelog-view.ts` |
| 6 | Link refs: a kind word or ticket key as the link text everywhere (no raw URLs), and no fold when a record's only sources are links; the rounded pill goes (A5.1, A5.2, B1.2) | P4, P6, P2 | S/M | `src/render.ts:108-181` |

Next after these (all S): cross-doc quote onto the one left edge and a plain-words missing-ref line (A4.1, A4.2); options table header and "Chosen" word (B3.1, B3.2); source chip label and code path link (A1.1, A3.1).

## For other roles

- ux-designer: should the trail repeat decisions the body already lists, or show only what is dated after the doc (B2)? One question; it changes how big fix 1 is.
- Fixture owner: add a no-source claim, an excerpt-on code citation and a GitHub ref so round 2 can shoot them.
- Lane r1-page / batch K: launcher over an opened quote at 390 (A1.2); boxed "0 comments" in reader mode (ab-4841-reader-trail-end-1440-light.png).
- critic: rethink verdicts on A5, B2 and B4 are this reviewer's alone; a second read is owed before they are built.
