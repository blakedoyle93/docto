# Doctopus journey re-walk on main f4330b6 (2026-12-11)

Status: **partial live walk.** Servers 4844, 4841, 4845 walked in a real browser (Playwright). Library 4842 was opened but not examined (stopped by coordinator before any screenshot). Every row below says what was seen and what was not.

## Method limits (read first)

- Verified HEAD of the worktree: f4330b6 (`git rev-parse HEAD`). I assumed the scratch servers serve that build; I did not confirm a build id.
- **Screenshots could not be saved under `shots/`.** The role guard only allows browser files in the session scratchpad, but the Playwright server only accepts paths inside the worktree, so any named path was refused. Unnamed screenshots landed in `/Users/blakedoyle/repos/supdoc/.claude/worktrees/agent-aebd6e402a77c2ae7/.playwright-mcp/` as `page-2026-12-10T19-51-45-980Z.png` onward (about 20 files; timestamps 19-51 to 19-54). They are not renamed `walk-<journey>-<width>-<theme>.png`. Mapping:
  - guided 390 light: `page-...19-51-45-980Z`; guided 390 manual dark: `...19-52-09-258Z`; guided 390 menu: `...19-51-58-815Z`; guided Share row: `...19-52-03-441Z`; guided 1440 dark: `...19-52-14-867Z`
  - author 1440 light: `...19-52-20-304Z`; author 1440 menu: `...19-52-26-162Z`; sign-off list open: `...19-52-39-871Z`; record "..." menu (Delete only): `...19-53-14-431Z`; author 390 top: `...19-54-24-659Z`; author 390 menu: `...19-54-31-106Z`
  - reader 1440: `...19-53-23-660Z`; reader 390 selection bar: `...19-53-32-907Z`; composer: `...19-53-40-906Z`; name prompt: `...19-54-12-957Z`; placed comment: `...19-54-19-274Z`
- **Misnamed `journey-reader-1440-*` shots were not deleted or renamed**: the guard allows no rm or mv. Files: `shots/journey-4800author-1440-menu.png`, `shots/journey-4800author-1440-top.png`. Someone with a shell should rename them (they show the author page on 4800, not reader mode).
- **Dark mode:** `prefers-color-scheme: dark` emulation is ignored by every page (guided and author stayed light). Manual Dark in the menu works (guided 390 and 1440 seen).
- No agent asks were sent. Writes made only on scratch copies: one reader comment ("QA walk test comment", name "QA") on 4841.
- Not run: tests. This was a behaviour walk only.

## Coverage

| Journey | 390 light | 390 dark | 1440 light | 1440 dark | Notes |
|---|---|---|---|---|---|
| First run, guided (4845) | seen | seen (manual Dark) | not covered | seen | No lens switch. Nothing typed or applied. |
| Start from nothing (`docto start`, empty folder) | n/a | n/a | n/a | n/a | Per coordinator: exits "No doc in ...: make one with docto new <file.md> --guided", serves nothing. Not run by me. |
| Author view, menu, Share (4844) | seen | not covered | seen | not covered | Menu opened at both widths. |
| Author edit / approve / sign off / undo | not covered | not covered | not covered | not covered | Opened the signed-off list and the record "..." menu only. No approve, Keep or Undo performed. |
| Reader highlight, comment (4841) | seen | not covered | top only | not covered | Select, Comment, name prompt, placed comment seen. Ask and Simpler not pressed. |
| Resolved comment cards, Discard on others' comments | not covered | not covered | not covered | not covered | 4844 reports "Comments, none open"; 4841 had none. No fixture with a resolved thread. Discard checked in code only. |
| Share / export from page | seen (guided) | n/a | seen | n/a | Share row only. Built page not opened. |
| Library browse, search, filters (4842) | not covered | not covered | not covered | not covered | Loaded, stopped before any look. |
| Agent menu (open only) | seen | n/a | seen | n/a | Nothing sent. |

## Verdicts on the stale audit

| Old # | Old claim | Verdict | Evidence |
|---|---|---|---|
| 1 | Share is a dead end in author mode | CONFIRMED | observed: Share opens one "Copy link" and "This opens the author page and only works on this computer. To send a reader link, share the built page." at 390 (guided) and 1440 (author). No share, zip or markdown output offered. |
| 2 | One review status, many names | CONFIRMED (list below) | observed, see names table |
| 3 | `docto start` fails on empty folder | CONFIRMED | coordinator-reported message; not rerun by me |
| 4 | Library and editing are separate servers | not covered | code claim, not re-checked |
| 5 | Menu flat, up to 13 rows | CONFIRMED, now 11 rows on author, 9 on guided | observed: author menu rows: Record feedback, Write a note, Share, Jump to, Undo last change, Import comments, Guided steps, New doc, "0 of 38 signed off", Comments, Dark. No grouping or hairlines. Four behaviours remain (solid button, expanding rows, plain actions, toggle). At 390 it covers the text column from mid-height. |
| 6 | Resolved cards open at rest | not covered | no resolved thread in any server |
| 7 | Discard on others' comments | FIXED (code only) | `rg "Discard" src` finds one hit, a comment at `src/ask-client.ts:1941`; no UI label. Not seen in a browser. |
| 8 | "Last change" box on load | FIXED at rest | observed: author 390 and 1440 on load show no box. Menu still lists "Undo last change" on a fresh load (see finding 5). |
| 9 | Library filters fill first screen at 390 | not covered | |
| 10 | Reader goes stale | not covered | |
| 11 | Static page instruction line and boxed "0 comments" | CHANGED | observed on live reader page: boxed "0 comments" still sits top right at 390 and 1440 with zero threads. Static page not opened. |
| 12 | Guided shows lenses and Reader view | CHANGED | observed: no PO/Engineer/Visual lens switch. A "Reader view" button remains top of Guided steps (390 and 1440). |
| 13 | Author header count bare boxed "2" | CHANGED | observed: no header count on author at 390 or 1440 (doc has no open comments). Not tested with open comments. |
| 14 | Theme ignores OS | CONFIRMED | observed: dark emulation ignored on guided 390 and author 1440; manual Dark works. |
| 15 | `export --md` unfindable | CONFIRMED | follows from 1 |
| "Is this right? Yes / Fix it" row | | FIXED | `rg "Is this right" src` has no hits; not on any record at rest on author 390 or 1440. Count per screen: 0, cost 0px. |

## Review-state names seen (observed, plus code where noted)

1. "Not reviewed yet" (author record accessible label, `Claim: Not reviewed yet`, author 4844).
2. "Verified by Sam, 9 Dec 2026. Review by 9 Mar 2027." (doc line, author).
3. "N of M signed off" (author menu row: "0 of 38 signed off").
4. "All records reviewed" (reader header, 4841).
5. "Decided" and "Researching" (doc life stage, both pages).
6. "Not yet researched" (guided question label).
7. "N gaps" / "0 of 8 steps have a record" (guided).
8. "CHANGED 5 DEC" and "OPEN" chips, "1 conflict" (reader).
9. "Nothing needs action" (reader chip title) next to visible text "0 comments".

Nine vocabularies across three pages for roughly one idea. No "Keep" wording seen (no agent-changed record to test).

## Ranked findings

| # | Sev | Journey | Finding | Evidence |
|---|---|---|---|---|
| 1 | H | Share | Share offers only Copy link plus a note to "share the built page"; no way to get Page, Zip or Markdown from the page. | observed, `.playwright-mcp/page-2026-12-10T19-52-03-441Z.png` (390), `...19-52-26-162Z` + snapshot (1440) |
| 2 | H | First run | `docto start` on an empty folder exits with an error and serves nothing. | coordinator-reported, not rerun |
| 3 | H | Review | Nine different state strings across author, reader, guided (list above); no word links "signed off", "reviewed", "verified". | observed, `...19-52-20-304Z`, `...19-53-23-660Z`, `...19-52-39-871Z` |
| 4 | M | Reader | Header shows boxed "0 comments" while one FYI comment is placed in the text; its title says "Nothing needs action". Count means "needs action", label says comments. | observed, `...19-54-19-274Z` |
| 5 | M | Author | Menu still flat, 11 rows, covers the text column at 390; "Undo last change" and "Guided steps" are present with no change made this visit and a doc with no template records. | observed, `...19-54-31-106Z`, `...19-52-26-162Z` |
| 6 | M | Theme | OS dark preference ignored on every page; only the last menu row switches theme. | observed (emulation on guided and author) |
| 7 | M | Reader comment | Comment typed, then Comment press shows a "Your name" prompt only after the text is written; the typed text was lost in my first attempt (I never saw the prompt and left via the comments list, which said "No comments yet"). Needs a deliberate retest. | observed, `...19-53-40-906Z`, `...19-53-52-354Z` -> `...19-54-12-957Z` |
| 8 | L | Guided | "Reader view" button still sits in the Guided steps header at 390 and 1440; the lens switch is gone. The "Counts steps..." paragraph shows a long caveat at 390 above the steps (about 90px). | observed, `...19-51-45-980Z` |
| 9 | L | Author | Record "..." menu offers only Delete; approving or signing a record is not reachable from the record at rest. How a record is signed off was not found in this walk. | observed, `...19-53-14-431Z` |
| 10 | L | Walk | Resolved cards, Discard UI, library filters at 390, reader staleness, approve / sign off / undo were not walked. | not covered |

## Open evidence needs

1. Seed a doc with a resolved thread and a thread by someone else, then check cards and Discard in the browser.
2. Library at 390 and 1440 (filters, first doc position, search).
3. Author approve, Keep, sign off, Undo round trip with the persisted file checked.
4. Retest finding 7 with the name already stored.
5. Rename or delete the misnamed `shots/journey-reader-1440-*` files and copy the `.playwright-mcp` shots into `shots/` with the `walk-<journey>-<width>-<theme>.png` names.
