# Round 2 component review: batch E (intake and framing records) and batch F (PO kit, answers, doc starts)

2026-12-11, ui-designer, read-only. Judged against `principles.md` (P1..P24) and `DESIGN.md`. Main ed592cd, author servers 4853, 4847, 4844, 4848, 4852, 4855, 4856 and 4845 (`?guide=1`). Nothing was saved, approved or edited.

DEGRADED: single-context (impeccable critique wants two isolated assessments plus `context.mjs` and `detect.mjs`; this role has no shell and no sub-agent tool, so neither ran). Findings are one reviewer's read of live renders.

Evidence tags: `observed` = a shot in `docs/research/2026-12-11-iterative-review/shots/` (every file name below lives there), `code` = file:line, `predicted` = judgement with no render. Pixel sizes are read off the shots, not measured in the DOM, so "looks 12px" is `predicted` until a builder checks the rule. File pointers come from `components.md`; this role has no grep, so selectors are named by what they draw.

Coverage: every component was seen at 390 and 1440 in light. Dark (Menu > Dark) was shot at 390 for impact, problem and figure only. Not rendered: note tones other than the one on 4844, a claim used as lede, hover and focus states, 320 width, print, any guided step after step 1, the guided Live preview tab at 390, the import CLI output itself.

Ruling check: the brief asks for a grep of `ux-benchmark.md` and `PLAN.md` before any removal. This role cannot grep and did not read those files, so nothing below is a removal. Where a fix folds or moves something, it says so, and the only ruling leaned on is the one in memory ("Implied UI, no visible edit chrome: no handles, section buttons or hint text") plus P24. A builder should run the grep before landing F4.1.

Housekeeping: the theme was switched to Dark and back on 4853 and 4847 through the Menu. The switch back was clicked but not confirmed by a shot (the guard blocked the check shot), so those two origins may still hold a stored theme.

Logged, out of scope (other lanes): the launcher covers a word of body text at 390 (ef-4855-full-390.png, "the bank ans..."; ef-4845-guide-390.png); the Slack ref chip in the problem record is a 999px pill with an uppercase kind word and a raw truncated URL (ef-4853-problem-1440.png), same as review-AB A5.2 and B1.2; a 6px dash floats at the top right of labelled records at 390 with no meaning (ef-4852-term-390.png, ef-4848-risk-390.png); the empty Decision trail still renders with its two-sentence intro (ef-4855-full-1440.png, ef-4856-full-1440.png), review-AB B2.2; the goal fixture text says "a chosen lens" (ef-4852-goal-1440.png), which contradicts the simple-by-default ruling in copy only.

## Shots

| File | What it shows |
|---|---|
| ef-4853-full-1440.png, ef-4853-full-390.png | problem-doc, whole page, light |
| ef-4853-problem-1440.png, ef-4853-problem-390.png, ef-4853-problem-390-dark.png | problem record: quote, attribution, follow-up questions |
| ef-4853-impact-1440.png, ef-4853-impact-390.png, ef-4853-impact-390-dark.png | three impact tiles with share bars and rings |
| ef-4853-figure-390.png, ef-4853-figure-390-dark.png | figure with two hotspots on a placeholder image |
| ef-4847-figure-1440.png, ef-4847-figure-390.png, ef-4847-figure-390-dark.png | figure with hotspots and "Figma frame, captured 9 Dec" |
| ef-4844-lede-1440.png, ef-4844-lede-390.png | title, meta line, summary lede, first viewport |
| ef-4844-note-1440.png, ef-4844-note-390.png | note with a tone tint |
| ef-4848-risk-1440.png, ef-4848-risk-390.png | risk record |
| ef-4852-goal-1440.png, ef-4852-goal-390.png, ef-4852-term-1440.png, ef-4852-term-390.png | goal and term records |
| ef-4855-full-1440.png, ef-4855-full-390.png | PO kit doc: status line, assumption, requirement, action, answer |
| ef-4856-full-1440.png, ef-4856-full-390.png | Notion import result, whole page |
| ef-4845-guide-1440.png (whole page), ef-4845-guide-390.png (first viewport) | guided steps, step 1 |

## Batch E

### E1. Problem record (quote, attribution, follow-up questions): keep, two small fixes

The customer's own words open the doc, in italic on a hanging rule, with who and when on one line under them (ef-4853-problem-1440.png). It is the right front for the section (P4) and it holds in dark (ef-4853-problem-390-dark.png).

1. **P7 and P3: the follow-up questions look like tick boxes and are not.** Each open question starts with an empty rounded square the size of a checkbox (ef-4853-problem-390.png). The accessibility tree has no checkbox there, only the word "Open:" (`.playwright-mcp` snapshot of 4853), so a reader who clicks gets nothing. Under the implied-UI ruling a thing that looks pressable must be pressable. Fix: draw the open state as the same small ring the PO kit uses for "Unchecked" (ef-4855-full-1440.png), 10px, not a 14px box, or as a plain list marker; a resolved question gets a filled mark plus the word. `src/intake-view.ts`. S.
2. **P2 and DESIGN.md line 9: "FOLLOW-UP QUESTIONS 3 OPEN" is uppercase, tracked, about 12px** (ef-4853-problem-1440.png). DESIGN.md says labels are 14px, sentence case, 600, no tracking. Fix: "Follow-up questions · 3 open" in `--t2` graphite. S.
3. Minor, P2: the dashed hairline between the attribution and the questions is a fourth rule style on this page (solid hanging rule, hairline, dashed amber for pending). Dashed means pending or empty everywhere else. Use `--s5` of space and no rule. `predicted`.

### E2. Impact record (stat tile, share bar, confidence ring): fix

The big figure with "of 9,120" beside it and a thin share bar is a strong, quiet stat: no box, one hairline above, as DESIGN.md asks (ef-4853-impact-1440.png). Dark holds; the bar track stays visible (ef-4853-impact-390-dark.png).

1. **P3, P6 and DESIGN.md drift: the ring is drawn on every tile, with a bare "5/5", "4/5", "2/5".** DESIGN.md (Calm reader) says the ring is drawn only at 1 or 2 of 5 or when disputed. Two of the three rings here report "fine" and nothing says what the fraction counts (ef-4853-impact-1440.png). Fix: follow the doc: no ring at 3 and up; at 1 or 2 print the words once, "Confidence 2 of 5", in the source line. Same rule as review-AB A2.1, so build once. `src/intake-view.ts`, `src/render.ts:335`. S.
2. **P2 (grouping): the conflict row belongs to tile 1 and runs under tile 2.** "Support counted about three a week from tickets. The orders export shows 2... Conflict +1" is about 600px wide and ends under the second tile's source line (ef-4853-impact-1440.png), so it reads as a note on both. Fix: clip it to its own tile's column, or move it under the whole tile row with the tile's label in front ("Paid orders: ..."). S.
3. **P19 (a sequence, not a shrink): at 390 tiles 2 and 3 sit side by side at about 165px each**, and their source lines wrap to three lines of two or three words with the ring wedged beside them (ef-4853-impact-390.png). Fix: one tile per row under 700px; the figure and its "of N" stay on one line. S.
4. **P2 (alignment): the money tile puts its unit on its own row.** "18,460" then "GBP" below, while the other tiles carry "of 9,120" on the figure's baseline (ef-4853-impact-1440.png). Fix: the unit rides the baseline in the same small size as "of N" ("18,460 GBP"), so the three second rows line up. S.

### E3. Figure record (raster image, hotspots, captured age): fix

Numbered pins on the image and the same numbers in a plain list under it is the right pattern, and the caption line "Pay step, desktop · Figma frame, captured 9 Dec" is one quiet 14px row (ef-4847-figure-1440.png).

1. **P20 (no white image block glows on the dark page): the white-ground figure is shown at full brightness in dark** (ef-4847-figure-390-dark.png). It is the brightest thing on the screen, several times brighter than the text. DESIGN.md has no dim rule for figures and principles.md says "white-ground figures are dimmed", so this is a gap between the two. Fix: in dark, raster figures get `filter:brightness(.85)` (a proposal, value to be tuned by eye on this fixture) and return to full on hover, focus or when opened; or sit on a `--surface` mat with a hairline so the edge is designed. `src/figure.ts`. S.
2. **P18 and P4: at 390 the pins cover what they point at.** Pin 1 sits on the corner of the Pay button and pin 2 on the timer bar; each pin is about 24px on an image scaled to 350px (ef-4847-figure-390.png). Fix: under 700px the pin is the 16px dot only, offset so its stem ends at the anchor point, and the number lives in the list; if a pin is pressable it needs the 44px invisible hit area DESIGN.md asks for (not checked: `predicted`). S.
3. **P22: "captured 9 Dec" has no year and no age.** The record's point is how old the capture is; a date with no year cannot say that next spring. Fix: "captured 9 Dec 2026"; when older than the doc's review window, the amber "flagged" treatment with words ("captured 9 Dec 2026, 4 months ago"). `predicted` for the stale state, which no fixture shows. S.
4. Minor: a tiny placeholder image is scaled up to a 160px square with pins (ef-4853-figure-390.png). Fixture only, but a floor would help: an image under 64px wide is shown at natural size with a "small image" note. `predicted`.

### E4. Note record (tone callout): fix (small)

1. **P2: the tint has no inner margin, so the text touches the tint's edge** on the left and nearly on the right (ef-4844-note-390.png, ef-4844-note-1440.png). DESIGN.md wants the text to keep the page edge, which it does, but a filled block with flush text reads as a rendering slip. The guided page's "What good looks like" block uses the same tint with padded text (ef-4845-guide-1440.png), so the product has two versions of one pattern. Fix: keep the text on `--edge` and let the tint bleed outward: `margin-inline:calc(-1*var(--s3)); padding:var(--s3)` (12px, inside the 20px page margin at 390). Use the same rule on the guided block. `src/render.ts:52, 341`. S.
2. **P3: the tint looks heavier than the "4% ink" in DESIGN.md** (it reads as a mid grey block, ef-4844-note-1440.png). `predicted`: a builder should read the computed value; if it is the token, the doc is right and this is perception only.
3. Not seen: which tone this is, the hanging rule in the gutter (cropped out of the element shot), the tip and warn tones, dark.

### E5. Summary and claim as lede: keep

The lede is the darkest, largest block after the title, on the one left edge, about 55 characters a line at 1440 (ef-4844-lede-1440.png). At 390 it is 22px, about 27 characters a line and nine lines, and the first section heading still lands in the first viewport (ef-4844-lede-390.png). Passes P1, P2, P4, P18. Nothing to change. A claim used as the lede was not on a fixture.

### E6. Risk, goal, term records: fix (small)

Goal is plain body text with no label, as DESIGN.md says (ef-4852-goal-1440.png). Keep.

1. **P3 (colour carries one meaning) and DESIGN.md: a risk looks exactly like a term.** Both are a navy dot and a 14px bold word; only the word differs (ef-4848-risk-1440.png, ef-4852-term-1440.png). The same navy dot marks Assumption, Requirement and Action on 4855, so the dot means "has a label", nothing more. DESIGN.md's colour table gives red to "risk, flagged, error". Fix: the risk dot and word take `--red`; every other type label loses the dot (the word is enough). Contrast: red .49 .19 24 on paper, about 5.5:1 `predicted`, target 4.5:1; a builder confirms with the repo's contrast test, and checks `tests/look-d6.test.ts` does not forbid red on a label. `src/render.ts:277`. S.
2. **P2 and P4: a term spends three rows to define one word**: the "Term" label, the bold word, then the definition (ef-4852-term-390.png). Fix: run-in head: the bold term, then the definition on the same line, with the label kept as the first row only where terms are not already under a section called Glossary or Terms (DESIGN.md already drops a label the section title says). S.

## Batch F

### F1. Action, assumption, requirement records and the state row: fix

State is a shape plus a word (empty square Open, filled square Met, hatched square Blocked, ring Unchecked), never colour alone (ef-4855-full-1440.png). That passes P3 and should stay.

1. **P2 and P6 (chrome lighter than the text): every record is two rows of meta before its sentence.** Row 1 "Action", row 2 "Blocked · Owner Sam, support · Due 14 Dec 2026", row 3 the sentence. In the Plan section four records make eight meta rows for four one-line sentences, and the labels form the darkest column in the shot (ef-4855-full-1440.png; at 390 the same, ef-4855-full-390.png). Same defect as review-AB B1.1. Fix: sentence first at 17px, then one 14px graphite line: `Action · Blocked · Sam, support · due 14 Dec 2026`; `Requirement · Must · Open`; `Assumption · Unchecked`. The state glyph leads that line. `src/po-kit-view.ts`, `src/render.ts:345`. M.
2. **P3: Blocked does not stand out from Open.** The hatched square is 10px and the word is the same navy bold (ef-4855-full-1440.png). DESIGN.md gives amber to "flagged". Fix: the word "Blocked" in `--warn` with the hatch glyph; nothing else on the record changes. A builder confirms `--warn` on paper meets 4.5:1 at 14px (`predicted`, not computed here). S.
3. **P6: "Priority Must", "Owner Sam", "Due 14 Dec" each carry a graphite field label.** Refactoring UI's rule in P2 ("labels are a last resort") applies: "Must", a name and a date explain themselves. Fix: drop "Priority" and "Owner", keep "due" lower case before the date. S.

### F2. PO kit status line under the title: fix

1. **P2 and DESIGN.md (meta line is one row): the title is followed by three stacked 14px rows**: the status line, the doc's question, then "1 min" (ef-4855-full-1440.png). The question the whole doc exists to answer is set in the smallest, lightest type on the page. Fix: the question takes the lede slot (22px, ink); the status line and reading time join one meta row under the title. See Rethink R1 for the answer. `src/po-kit-view.ts`. S/M.
2. **P9 (one word order per state): "1 blocked action, 1 open action, 1 unchecked assumption, 1 requirement open"** (ef-4855-full-1440.png). Three items are adjective then noun, the last is noun then adjective. Fix: "1 open requirement". S.
3. **P13: the counts are not links.** Each count should jump to its first matching record, blocked first; blocked carries the F1.2 treatment here too so the one thing that needs a person is not the same grey as the rest. `predicted` (interaction not tested). S.

### F3. Answer record: rethink (R1)

1. **P4 and P5: the answer to the doc's question is the last line of section 2 and looks like any other sentence.** "Yes: keep the seat held until the bank answers or 20 minutes pass." has no label, no state and no tie to the question under the title, and it sits after four requirement and action records (ef-4855-full-1440.png). A reader who scans labels will miss the one line that settles the doc.
2. **P22: the rail notes on the answer and on the claim it answers are bare truncated sentences** ("Buyers lose their seat when the bank takes long...", "Yes: keep the seat held until the bank answers o..."). Nothing says which is the question side and which the answer (ef-4855-full-1440.png). Fix either way: prefix the relation, "Answers: ..." and "Answered by: ...", and cut on a word. `src/answer.ts`. S.

### F4. Guided steps (rail, step form, live preview; gap cards not judged): fix, one rethink (R2)

The step list with a count per step and the one-question-per-box form are easy to follow at 1440 (ef-4845-guide-1440.png).

1. **P24 and the implied-UI ruling (no hint text), P19: three lines of standing explanation sit under the progress bar at about 12px**: "Counts steps that have at least one record written for review (pending or approved). Template text does not count, nor does anything typed and not applied. It is a count of records, not of quality: It does not say whether they are right or enough." (ef-4845-guide-1440.png). At 390 it is four lines and, with the Reader view button, the step chips and the tab switch, it pushes the first question's field below the first viewport (ef-4845-guide-390.png). Fix: fold it behind the count ("0 of 8 steps have a record" becomes a disclosure, closed by default); put Reader view on the same row as the count. The first field then lands near y=600 at 390 (`predicted`). A second hint paragraph in "Sources for this step" gets the same fold. `src/guide-client.ts`. S.
2. **P2 ("no uppercase label sits above a heading"): "STEP 1 OF 8" is an uppercase tracked kicker directly over the "Problem" heading, and "LIVE PREVIEW" repeats the style** (ef-4845-guide-1440.png). Fix: drop the kicker (the rail already marks step 1 as current); "Live preview" in 14px sentence case. S.
3. **P7 and P2: the step title is drawn as a 32px text field in a 2px box that starts about 6px left of the column edge** (ef-4845-guide-1440.png, ef-4845-guide-390.png). It is the heaviest box on the page, it breaks the one left edge, and it is edit chrome at rest on a thing most people will not rename. Fix: plain h2 on the edge; click to edit, as on the author page. S.
4. **P6: each rail row says the same thing twice**, "0/4 · 4 gaps" (ef-4845-guide-1440.png). Fix: one of them, "4 gaps", and nothing when a step is complete except its filled ring. At 390 the rail is a sideways strip showing two of eight steps with no sign there are more (ef-4845-guide-390.png): let the third chip show cut at the edge, or print "1 of 8" beside the strip. S.
5. **DESIGN.md drift (segmented control): at 390 the selected tab "Questions" is a solid navy fill** (ef-4845-guide-390.png). DESIGN.md's segmented buttons are a brand tint with a 3px brand rule, and a solid fill is reserved for the one primary button (P3). Fix: use the schema and mock segmented style. S.
6. **P3 (one clear primary): Back, Skip, Preview changes and Reader view are four outline buttons of equal weight** (ef-4845-guide-1440.png). Fix: Preview changes is the one solid button on this page; Skip becomes a text button. S.

### F5. Notion import result: fix (highest value in this batch)

What works: a quote arrives as a quote on a hanging rule, an options table is recognised and drawn as the options component, a numeric table becomes a line chart with a data table fold, and a code fence keeps a record-like line inert (ef-4856-full-1440.png). This already beats a pasted Notion page.

1. **P6 and P2: "No source" is printed above eleven records on one page**, at about 12px, each on its own row before the sentence (ef-4856-full-1440.png, ef-4856-full-390.png; once on 4855, ef-4855-full-1440.png). On an import every statement is source-less by definition, so the flag stops meaning anything and turns the page into a column of grey labels. Not a removal: (a) move the flag from above the sentence to the source-line slot under it, where a source chip would sit, at `--t2`, so every record starts on its first line; (b) on an imported doc say it once in the meta row, "11 statements have no source yet", and show the per-record flag only on hover, focus or when the record is opened, until the first source is added anywhere in the doc. (b) changes when a state shows, so it needs ux-designer's yes. `src/render.ts:356-359, 410`. S for (a).
2. **P22 and the north star (beat Notion): four Notion blocks arrive as raw or orphaned text.**
   - A to-do arrives as the literal "[ ] Confirm the release job interval". Map it to an action record, state Open (F1 exists).
   - Page properties arrive as a sentence, "Created: December 1, 2026 Status: In review", under a "No source" flag in its own section. Map Created and Status to the doc's meta row and write no record.
   - A callout arrives as a plain paragraph, "Heads up: the numbers below come from the support export, not the database." Map it to a note with a tone (E4).
   - A toggle heading arrives as a bare line, "Why we think it is the timer". Map it to a fold row with its children inside (P4).
   All `observed` in ef-4856-full-1440.png; which Notion block each came from is inferred from the text (`predicted`); check against `tests/fixtures/notion-export`. `src/import.ts`. M.
3. **P22 (say what failed, where, with a way out): things that did not import leave a bare word.** "Remote diagram", "Missing" and "Embedded:" stand alone in the Decide and Raw numbers sections (ef-4856-full-1440.png). They look like stray sentences. Fix: one 14px graphite line each in the existing "Not shown: ..." voice from review-AB A4.2: "Not brought in: image 'Remote diagram' (hosted elsewhere). Paste it here to add it." `src/import.ts`, `src/import-fs.ts`. S.
4. **P23: nothing on the page says it was imported or what needs a look.** Fix: reuse the F2 status line: "Imported from Notion, 11 Dec 2026 · 11 statements without a source · 2 images not brought in", each count a jump link. New use of an existing line, so flag it to the engineer. S/M.
5. Minor: the chart caption stutters, "Holds by week: Reports by Week", and the x labels are full dates, "December 1, 2026" (ef-4856-full-1440.png). Use the section title alone when the generated caption starts with it; format ticks as "1 Dec". Imported images sit as 160px squares with no caption or alt shown; print the alt as the caption. S.

## Ranked top 6 fixes

| # | What | File | Principle | Evidence |
|---|---|---|---|---|
| 1 | Notion import: map to-do, properties, callout and toggle to real records; a "Not brought in" line for what failed; one import status line (F5.2 to F5.4) | `src/import.ts`, `src/import-fs.ts` | P22, P23, P4 | ef-4856-full-1440.png |
| 2 | PO kit records: sentence first, one meta line under it; Blocked in amber; question in the lede slot and one meta row (F1.1, F1.2, F2.1) | `src/po-kit-view.ts`, `src/render.ts:345` | P2, P6, P3 | ef-4855-full-1440.png, ef-4855-full-390.png |
| 3 | "No source" moves under the sentence at 14px, and is said once per imported doc (F5.1) | `src/render.ts:356-359, 410` | P6, P2 | ef-4856-full-1440.png, ef-4856-full-390.png |
| 4 | Guided steps: fold the standing explanation, drop the "STEP 1 OF 8" kicker, title as plain h2, one solid primary, tint for the selected tab (F4.1 to F4.3, F4.5, F4.6) | `src/guide-client.ts` | P24, P2, P7, P3 | ef-4845-guide-1440.png, ef-4845-guide-390.png |
| 5 | Impact tiles: ring only at 1 or 2 of 5 with words, conflict row inside its tile, one tile per row at 390, unit on the baseline (E2.1 to E2.4) | `src/intake-view.ts`, `src/render.ts:335` | P3, P2, P19 | ef-4853-impact-1440.png, ef-4853-impact-390.png |
| 6 | Figure: dim or mat white-ground images in dark; smaller pins at 390; year on the captured date (E3.1 to E3.3) | `src/figure.ts` | P20, P18, P22 | ef-4847-figure-390-dark.png, ef-4847-figure-390.png |

Next in line, all S: follow-up questions that look like tick boxes (E1.1), note tint bleed (E4.1), risk in red and no dot on other labels (E6.1).

## Rethinks

**R1. Answer record (F3).** The line that settles the doc is unmarked and last.
- Option A, visual only: the answer stays where the author put it and gets a run-in "Answer" label (14px, 600, sentence case, like Risk and Term), the relation words on both rail notes ("Answers", "Answered by"), and the approved state shown the way decisions show it. Buildable now in `src/answer.ts` and `src/render.ts:246`.
- Option B, question and answer as the front of the doc: the doc's question renders as the lede and an approved answer to it prints directly under, in ink, with the in-body record becoming a link to it. Strongest reading order (P4), but it moves content and adds a state (question with no answer yet), which is a flow call.
- Pick: A now. It fixes the miss with existing parts and no new state. B goes to ux-designer as a question: should a doc's own question and its approved answer be hoisted above section 1?

**R2. Guided steps live preview (F4).** At the start the preview column is a bordered box holding four dashed boxes that repeat the four questions shown 30px to its left (ef-4845-guide-1440.png); at 390 it costs a tab switch (ef-4845-guide-390.png).
- Option A, keep the panel, make it earn its space: while nothing is typed it shows one sentence ("Nothing to preview yet. It fills in as you type.") and no boxes; the outer border goes, the heading is 14px sentence case. Once an answer exists it draws only answered records.
- Option B, no panel: each question's preview folds out under its own field once typed ("detail folds out next to what it explains", the simple-by-default ruling), the form column widens to the text measure, and the 390 tab switch goes away.
- Pick: A now (S, no flow change, removes the duplicate, P23). B is the better end state under the ruling but it restructures the screen, so it needs ux-designer and a grep of `ux-benchmark.md` and `PLAN.md` for any ruling on the preview panel before anyone builds it.
