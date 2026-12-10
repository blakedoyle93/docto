# Doctopus review principles (2026-12-11)

The one yardstick for every component review today. A pick must name the principle it serves (P1..P24).
Written by ui-designer, read-only. No browser was used (another agent held it), so nothing here is `observed` this session: repo shots are `repo-shot`, shots of the older builds on ports 4800/4801 are `observed-stale` (see journey.md), code is `code` (file:line at f4330b6), outside sources are `[web]` or `[mobbin]`, all fetched 2026-12-11.

**Order of authority:** Blake's rulings (memory) > `DESIGN.md` and pinned tests (`tests/look-d6.test.ts`, `tests/a11y-fixes.test.ts`, `tests/excerpt.test.ts`) > this file > taste. Where a principle and a ruling disagree, the ruling wins and the reviewer reports the drift.
**Rulings these principles lean on:** one simple view, detail folds out in place; implied UI, no visible edit chrome (no handles, section buttons or hint text); every component beats Notion; writer deletes own comment only; Undo toast, hover-only cue.
**How to apply a test:** capture 390x844 and 1440x900, light and dark, at rest (no hover, no selection) unless the test names a state. Each test is pass/fail. "At rest" numbers are counted in the first viewport.

## A. Reading and typography

**P1. The text column is the product: 17px or more, line height 1.5 to 1.6, 45 to 75 characters a line.**
- Why: Butterick's key rules give 15 to 25px, 120 to 145% line spacing and 45 to 90 characters [web 1]; iA: "treats text as a user interface" [web 2]; impeccable craft floor sets 65 to 75ch for body.
- Doctopus: `--t3` 17px, `--measure` 58ch (`src/render.ts:602-604`); drawn records may go wide, prose never does.
- Test: count characters in one full body line at 1440: 45 to 75. At 390: body is 17px, side margin is 20px or more, no sideways scroll (also at 320).

**P2. One left edge; hierarchy from size, weight and space, not boxes or labels.**
- Why: Refactoring UI, "labels are a last resort", de-emphasise the label not the data [web 3]; impeccable refuses card stacks and a kicker above a heading; DESIGN.md concept "no cards, no shadows on content".
- Doctopus: headings, ledes, claims, charts and figures share `--edge`; a type label shows only on decision, risk, term, conflict.
- Test: draw a vertical line down the left of the title; every text block starts on it. Count bordered boxes at rest: 0 or 1. No uppercase label sits above a heading.

**P3. Emphasis is rationed and colour carries one meaning.**
- Why: Butterick: bold or italic sparingly, all caps only under one line with 5 to 12% letterspacing [web 1]; Refactoring UI: emphasise by de-emphasising what surrounds [web 3]; DESIGN.md pins pink = decided or proposed, amber = draft, conflict or flagged.
- Doctopus: one solid button per viewport; brand navy and pink are chrome only.
- Test: every pink or amber mark in the shot maps to its meaning. Count solid-fill buttons: 0 or 1. No state is shown by colour alone (a word or shape repeats it).

## B. Density and progressive disclosure

**P4. Show the shortest, most visual version first; detail folds out in place, two levels at most.**
- Why: NN/g: "You must get the right split between initial and secondary features" and designs "beyond 2 disclosure levels typically have low usability" [web 4]; Blake ruling (simple by default); Craft toggles keep the detail under its own title [web 5].
- Doctopus: a section's front is its summary or visual; `depth=detail` and appendix fold as a plain 44px row.
- Test: the first viewport of any section shows its front, not a wall of open detail. Each fold row names what is inside. No fold sits inside a fold inside a fold.

**P5. Never fold what a decision needs, and never accordion continuous prose.**
- Why: NN/g accordions: "Avoid hiding any crucial information within the collapsed panels"; poor fit "when users are likely to immerse in a continued flow of reading" [web 6].
- Doctopus: pending, decision, conflict and visual records never fold; a section with no front shows its text open; finished things (resolved threads, approved stamps) do fold.
- Test: with every fold closed, a reader can still see each decision, each conflict and everything not yet approved.

**P6. Four choices or fewer at any decision point; chrome at rest is lighter than the text.**
- Why: impeccable cognitive-load checklist (4 or fewer visible options; one primary, one or two secondary, rest in a menu); NN/g H8 "information that is irrelevant or rarely needed" competes with what matters [web 7].
- Doctopus: the Menu is grouped, rows that have nothing to show are hidden, a record at rest carries at most one action.
- Test: squint at the at-rest shot: the title and first paragraph are the darkest mass. Open the Menu: no ungrouped run longer than 5 rows, 3 groups at most, and at 390 it leaves some text visible.

## C. Editing in place

**P7. Click the text to edit the text. No edit chrome at rest.**
- Why: Blake ruling (implied UI); Notion and Asana show formatting only on selection or hover [mobbin 1, 8]; NN/g H7 accelerators stay out of the novice's way [web 7].
- Doctopus: author and reader pages look the same at rest except for review state; grips, `...` and ids appear on hover or focus only.
- Test: the at-rest author shot at 1440 has no handle, pencil icon, "click to edit" text or per-section button. A hover or focus shot shows where to act. At 390 (no hover) one quiet cue per record at most.

**P8. Every write can be undone in one step, and the page says so once, near the change.**
- Why: NN/g H3 "emergency exit", H5 error prevention [web 7]; ruling (Undo toast); impeccable: no modal for a task that needs no interruption.
- Doctopus: one toast with Undo after a write made in this visit; no confirm dialogs for reversible edits.
- Test: after an edit there is exactly one Undo, it does not cover the line just edited at 390, and a fresh load shows none.

## D. Review and approval

**P9. One word per state, on every surface.**
- Why: NN/g H4: "Users should not have to wonder whether different words... mean the same thing" [web 7]; Linear Method: "Don't invent terms if possible" [web 8].
- Doctopus: the record label, header count, Menu row and `docto check` use the same three words (accept a change, stand behind a record, stand behind the doc). Wording is a product call (journey.md needs-decision 2).
- Test: list every review word visible across the at-rest shot and the open Menu. Pass if each state has one name.

**P10. Ask per change, not per paragraph; batch where the pattern repeats.**
- Why: Evernote shows Reject / Accept on each changed block plus one "1/3, Reject all, Accept all" bar [mobbin 3]; Grammarly puts Accept / Reject on the margin card, not in the text [mobbin 2]; Tiptap: suggestions are reviewed one by one while new ones queue [web 9]. Serves Blake input I1 (does the per-record row earn its space; not a removal ruling).
- Doctopus: a record the agent changed gets Keep / Undo beside it; a record that is only unapproved rests as the dashed amber gutter rule and is handled from one review list or stepper.
- Test: count review-prompt rows in one viewport: one or fewer per changed record, none on records nothing changed. Sign-off of N records takes one action after a preview.

**P11. A change reads as a word-level diff, old beside new, with who and when.**
- Why: Contractbook and Grammarly strike the old text and mark the new inline, then repeat it as "Replace X with Y" on the card [mobbin 2, 4]; HIG: "Convey information with more than color alone" [web 10].
- Doctopus: struck old text plus underlined new on the card; long diffs clamp with "Show all".
- Test: in a greyscale copy of the shot the old and new text are still told apart. Author and date are on the card.

**P12. Unapproved content looks provisional everywhere, and only a person makes it ink.**
- Why: DESIGN.md concept (pencil until approved); Google keeps AI suggestions private until approved [web 9]; journey.md "already excellent" (only a person can verify).
- Doctopus: dashed amber rule on pending in every mode, in print and with script off; approval voids when text or sources change.
- Test: a pending record and an approved one differ at a glance in light, dark and print shots, without reading a label.

## E. Navigation and wayfinding

**P13. The page always answers "where am I and how much is left".**
- Why: NN/g H1 visibility of status, H6 recognition over recall [web 7]; Readwise nests highlights under the table of contents [web 11]; impeccable "hidden navigation" violation.
- Doctopus: numbered outline with the current section marked and open counts at 1440; Jump to in the Menu below that; `#r=` links land clear of the bar.
- Test: at 1440 mid-scroll, one outline row is marked current. At 390 the section list is two taps away. A deep-link shot shows the target record fully below the bar with its box on the text column.

**P14. Finding beats organising: one command surface, fully keyboard reachable.**
- Why: a design study of Arc: "Good search eliminates the need for perfect organization" [web 12]; Readwise and Linear lean on Cmd/Ctrl+K and single keys [web 11]; HIG: "Let people use the keyboard alone" [web 10].
- Doctopus: the Menu is the one surface (no second toolbar grows beside it); Cmd/Ctrl+K is carried from the benchmark.
- Test: every Menu action can be reached and fired with keys only, focus is visible on each row (2px brand pink), Esc returns focus to the launcher.

## F. Comments and collaboration

**P15. A comment sits beside the words it is about; finished threads get out of the way.**
- Why: Notion: comments in the right margin, long threads collapse, a Minimal mode shows icons only, resolved leave the page [web 13, mobbin 1]; Slite splits Open / Unread / Resolved [mobbin 5].
- Doctopus: open threads top-align to their record in the rail from 1100px and follow the record below it; resolved and outdated threads rest as one line.
- Test: at 1440 each open card's top is within one line of its anchor. Resolved or outdated cards are one line tall. At 390 no thread pushes the next paragraph more than a third of the screen.

**P16. The actions offered show whose comment it is.**
- Why: ruling (writer deletes own comment; author never deletes others'; no Discard); NN/g H5 error prevention [web 7].
- Doctopus: Reply and Resolve for the author on others' threads; Delete only on your own.
- Test: on another person's comment the shot shows no Delete or Discard.

**P17. Commenting is the one verb on selected text; a question in it gets its answer at that spot.** (Amended 2026-12-11, Blake: Ask and Comment were the same thing.)
- Why: Matter shows one row (Note, Copy, Co-Reader, Remove) on the highlight; Fable raises a sheet from the bottom on a phone [mobbin 6, 7]; Readwise highlights on select with single keys [web 11]; `docs/design/02-design-direction.md` (no chat panel).
- Doctopus: selection row of four slots at most; on touch a bottom bar, never a floating pill that fights the OS callout; answers and not-covered asks render as records under the anchor.
- Test: a selection shot shows 4 actions or fewer. At 390 the row is docked at the foot and the selection is not under it. No right-hand chat panel exists at any width.

## G. Mobile

**P18. The phone is a first-class reading width.**
- Why: HIG: 44x44pt default control size, about 12pt between bezelled controls [web 10]; DESIGN.md rule (44px including invisible hit areas); impeccable persona Casey (thumb, interrupted).
- Doctopus: every control 44px; fixed elements (launcher, toast, selection bar) never sit on the line being read; the first line of content starts in the top 40% of the screen.
- Test at 390 and 320: measure each tappable box: 44px or more. Fixed elements cover under 10% of the viewport at rest. No sideways page scroll.

**P19. Side by side becomes a sequence, not a shrink.**
- Why: impeccable: responsive is structural, not scaled-down desktop; DESIGN.md layout (rail notes follow their record under 1100px).
- Doctopus: margin notes drop under their record at 14px; wide tables, code and diagrams scroll inside their own named region; menus become sheets.
- Test: the 390 shot has no text under 14px (12px only for numerals and ids), no two-column prose, and each wide thing scrolls inside itself.

## H. Dark mode

**P20. Follow the system; dark is a designed palette, checked as often as light.**
- Why: HIG: "Avoid offering an app-specific appearance setting"; "At a minimum, make sure the contrast ratio between colors is no lower than 4.5:1"; "Soften the color of white backgrounds" [web 14]. Repo floor: text 4.5:1, UI 3:1 (DESIGN.md Tokens).
- Doctopus: first load follows `prefers-color-scheme`; a manual choice then sticks; meaning colours keep their meaning; white-ground figures are dimmed.
- Test: with the OS set to dark and no stored choice, the first paint is dark. Every review ships four shots (390 and 1440, light and dark). No pure-white image block glows on the dark page.

## I. Motion and feedback

**P21. Motion reports a state change. Nothing moves while you read.**
- Why: HIG: "Don't add motion for the sake of adding motion"; "avoid adding motion to UI interactions that occur frequently"; "Let people cancel motion" [web 15]; impeccable Operate: 150 to 250ms, state not decoration.
- Doctopus: allowed: citation sweep, reading rule while an ask loads, fold open, toast in. `--ease`, entries 150 to 250ms, exits shorter, transform and opacity only. Reduced motion removes or fades.
- Test: two at-rest shots taken 2s apart are identical. With reduced motion on, the same holds during hover and focus.

**P22. Every action answers in words, where it happened, including when it fails.**
- Why: NN/g H1 and H9 (plain language, the problem, a way out) [web 7]; Asana shows "Saved, Just now" beside the doc [mobbin 8]; DESIGN.md: not-covered asks render as a record, not a toast.
- Doctopus: saved, queued, failed and outdated each have a line of text at the record; a failed save keeps the typed words.
- Test: an after-action shot shows changed text within the same record or card. An error shot names the cause and one recovery action.

## J. Empty and first-run states

**P23. An empty state says what is so and offers the one next step; a zero is not a control.**
- Why: NN/g: "Totally empty states cause confusion"; give "brief yet explicit instructions or, better yet, link directly to the steps" [web 16]; impeccable: empty states teach the interface.
- Doctopus: zero counts are hidden; an empty folder opens a start page with one title field; an empty library says how to add a doc.
- Test: no boxed "0 ..." appears at rest. An empty-state shot has one sentence and one primary action.

**P24. First run teaches by doing on real content: no tour, no standing hint text.**
- Why: NN/g H10: "It's best if the system doesn't need any additional explanation" [web 7]; Linear Method: "simple to get started with and grow more powerful" [web 8]; ruling (no hint text).
- Doctopus: a hint appears only at the moment its action is possible (for example the send line once one comment is unsent); guided steps show only while template text remains.
- Test: the at-rest shot of a normal doc has no instruction sentence. Any hint in a shot is tied to something the user just did.

## References (fetched 2026-12-11)

| # | Source | Pattern it shows |
|---|---|---|
| mobbin 1 | [Notion, page in Suggesting mode](https://mobbin.com/screens/072bc230-1366-4039-9d25-cce13e422214) | Clean text column; one comment card in the right margin beside its underlined anchor; no toolbars at rest |
| mobbin 2 | [Grammarly, suggesting edits](https://mobbin.com/screens/3f995d5f-e1f2-4e7e-8918-80a759e497c7) | Inline strike and replace; Accept / Reject live on the margin card with "Replaced: X with Y" |
| mobbin 3 | [Evernote, AI text replaced](https://mobbin.com/screens/a21943fe-e301-4c9a-a5bb-7518e8bfc1f5) | Per-block Reject / Accept plus one stepper bar "1/3, Reject all, Accept all" |
| mobbin 4 | [Contractbook, comments and suggestions](https://mobbin.com/screens/968997b3-cd88-45df-ba9d-a67c15c5c18e) | Suggestion as struck old, coloured new, count chip at the line, thread popover |
| mobbin 5 | [Slite, doc with comments panel](https://mobbin.com/screens/b3d6b57e-6d49-4ec3-b3ab-5e75ed439f70) | Open / Unread / Resolved tabs; a quiet "Verified" chip under the title |
| mobbin 6 | [Matter, highlight (iOS)](https://mobbin.com/screens/ee97ab8f-d8de-4f53-8e01-d7f7180ede9f) | One action row on the highlight; serif body about 40 characters a line on a phone |
| mobbin 7 | [Fable, highlight sheet (iOS)](https://mobbin.com/screens/86e78088-6058-4a5e-81cf-fa7d8f7050bb) | Bottom sheet for comment on a phone; text stays visible above it |
| mobbin 8 | [Asana, project brief](https://mobbin.com/screens/a5bd4ef5-d4ff-4b4f-bc2d-28ec7875c95b) | Toolbar only on selection; "Saved, Just now" status in the bar |

Outside the doc vertical: Evernote AI, Contractbook (contracts), Matter and Fable (reading apps), Arc (browser). Mobbin returned no Stripe docs page and no Craft or Arc screen for these queries; Stripe is cited from the web only and Craft only for toggles.

- web 1: Butterick, Summary of key rules, https://practicaltypography.com/summary-of-key-rules.html
- web 2: iA, The web is all about typography, https://ia.net/topics/the-web-is-all-about-typography-period
- web 3: Refactoring UI, Labels are a last resort, https://www.refactoringui.com/previews/labels-are-a-last-resort (emphasise by de-emphasising is from secondary summaries found by search, not the book)
- web 4: NN/g, Progressive disclosure, https://www.nngroup.com/articles/progressive-disclosure/
- web 5: Craft, Toggles, https://support.craft.do/en/write-and-edit/blocks-and-pages/toggles (search result summary only)
- web 6: NN/g, Accordions on desktop, https://www.nngroup.com/articles/accordions-on-desktop/
- web 7: NN/g, 10 usability heuristics, https://www.nngroup.com/articles/ten-usability-heuristics/
- web 8: Linear Method, https://linear.app/method/introduction
- web 9: Tiptap, Make suggestions with AI, https://tiptap.dev/product-guides/tiptap-ai-toolkit-enabling-in-document-ai (search summary; vendor material, as is the Google note)
- web 10: Apple HIG, Accessibility, https://developer.apple.com/design/human-interface-guidelines/accessibility
- web 11: Readwise Reader, highlights FAQ, https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes
- web 12: Arc design study (third party, not The Browser Company), https://blakecrosley.com/guides/design/arc
- web 13: Notion, Comments, mentions and reminders, https://www.notion.com/help/comments-mentions-and-reminders
- web 14: Apple HIG, Dark Mode, https://developer.apple.com/design/human-interface-guidelines/dark-mode
- web 15: Apple HIG, Motion, https://developer.apple.com/design/human-interface-guidelines/motion
- web 16: NN/g, Empty states, https://www.nngroup.com/articles/empty-state-interface-design/
- web 17: Stripe docs, Accept a payment, https://docs.stripe.com/payments/accept-a-payment (one page, variants picked by use case; layout not seen, so no principle rests on it)

Not reached: Linear's review docs (404), Craft help centre body, Arc first-party writing. Treat Linear, Craft and Arc claims as thin.

## Which impeccable mode fits which review

Surface register: the reader page is impeccable's **Read** mode (structure for comprehension, measure and navigation first); author tools, the Menu and the library are **Operate** (earned familiarity, the tool disappears into the task). `context.mjs` and `detect.mjs` were not run here (role guard); a reviewer with a shell runs them first.

| Review | Mode | What it gives | Principles it checks |
|---|---|---|---|
| A component or flow whose value is in question (approval row, comments, Menu, Share, first run) | `critique` | Nielsen 0 to 4 scores, cognitive-load checklist, personas; needs two isolated assessments or a DEGRADED banner | P4 to P17, P22 to P24 |
| Anything touching theme, targets, contrast, motion or width | `audit` | 5 scores out of 20: a11y, performance, theming, responsive, integrity | P1, P18 to P21 |
| A built pick before it is pushed | `polish` | Drift sorted as missing token, one-off, conceptual mismatch or local defect; all states | P2, P3, P8, P22 and the DESIGN.md rules |
| Narrow follow-ups | `distill` (Menu, review rows), `clarify` (vocabulary), `adapt` (390), `onboard` (start page), `typeset` (labels) | One job each | P6, P9, P10, P18, P23, P3 |

Folded in from impeccable: 4-or-fewer choices and the working-memory rule (P6), no kicker and no card stacks (P2), no modal as first thought (P8), every state specified (P22), theme the browser's own surfaces (selection, caret, focus ring, underline offset: check under P3 and P20), bounded verification (one batched round at 390 and 1440, one confirm round, then stop).

## Anti-patterns we have seen in Doctopus

Each has a citation. `observed-stale` rows come from builds older than main and must be re-checked before anyone builds from them.

1. **Theme ignores the system (P20).** `code`: the only `prefers-color-scheme` in `src/` is the logo's own style (`src/logo.ts:107`, `git grep`); the Menu's last row is the only switch (`src/chrome-client.ts:80`). `observed-stale`: `shots/journey-4800-1440-dark-top.png` is light under dark emulation. DESIGN.md says "`data-theme` overrides system", which implies a system default that the code does not have.
2. **Motion at rest beside the text (P21).** `code`: the launcher floats on a 6s loop and hops every 24s, forever (`src/chrome-client.ts:100-104`). DESIGN.md documents it as intended (Wave 3), so this is a tension for Blake, not a bug.
3. **Uppercase tracked 12px labels where DESIGN.md says sentence case, 14px, no tracking (P2, P3).** `code`: `src/reader.ts:471,477,481,493`, `src/author-client.ts:28,62,82`, `src/render.ts:787`; DESIGN.md line 9. `observed-stale`: CHANGED, COMMENT, RESOLVED, SUGGESTED CHANGE in `shots/journey-reader-1440-top.png`.
4. **A prompt row under every paragraph (P10, P6).** `observed-stale`: three "Is this right? Yes / Fix it" rows in one viewport, `shots/journey-4800-1440-dark-top.png`. The string is not in `src/` on this branch (`git grep`), so it may already be gone; Blake saw it today (LEDGER I1).
5. **Finished threads fully open (P15).** `observed-stale`: resolved Q1 and outdated Q3 show diff, reply and three actions in `shots/journey-reader-1440-top.png`; at 390 the thread starts mid-screen and runs past the fold, `shots/journey-author-390-top.png`.
6. **A flat Menu of 12 rows with mixed behaviours that covers the text column at 390 (P6).** `observed-stale`: `shots/journey-author-390-menu.png`; `code`: `src/chrome-client.ts:52-82`.
7. **Several names for one review state (P9).** `code`: "N to review", "N of M signed off", "Not signed off", "Sign off all" (`src/chrome-client.ts:33-45`); `observed-stale`: "2 to review" and "91 not signed off" in the same Menu, "CHANGED Keep / Undo" on the record.
8. **Zero and bare counts as boxed controls (P23, P6).** `observed-stale`: boxed "0 open" (`shots/journey-4800-1440-dark-top.png`) and a bare boxed "2" at 390 (`shots/journey-author-390-top.png`).
9. **An Undo box over the text on load (P8).** `observed-stale`: "Last change: accept suggestion. Undo last change" in `shots/journey-reader-1440-top.png`.
10. **Discard offered on another person's comment (P16).** `observed-stale`: Sam's Q1 in `shots/journey-reader-1440-top.png`.
11. **A control under 44px (P18).** `code`: `.sec-more` is a button with `min-height:30px` (`src/reader.ts:493`); it is `position:relative`, so check for an invisible hit area before calling it a fail. An 11px size outside the six-step scale: `src/reader.ts:451`.
12. **The design doc and the code disagree (affects every polish pass).** `code`: `--r:4px` (`src/render.ts:604`) against "Radii: `--r` 2px" (DESIGN.md line 17); measure 58ch (line 9, `render.ts:604`) against 62ch (line 58).

## Whole page (added 2026-12-11 after Blake caught two misses)

**P25. Say it once. What is true of every record is said once at doc level; only the exception is marked.**
- Why: Blake, 2026-12-11: "Approved by" under every record "repeated far too much". A per-component review never sees it.
- Test: `node scripts/redundancy-scan.cjs <url>` lists no text printed 4 times or more that is the same on each record (dates masked). Each hit is either moved to the header or justified in one line.

**P26. One control per job. Two controls that file or do the same thing are one.**
- Why: Blake, 2026-12-11: Ask and Comment "should just be the same thing"; in code Ask filed kind `comment` with one box pre-ticked.
- Test: for every action row and every record, trace each control to what it writes (kind, route, op). Two that write the same are one finding. The scan's "same name in one record" list is empty or justified.

