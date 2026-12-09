# S25 Record first (interaction spec, 2026-12-09)

Replaces gap 10's fix in `docs/research/2026-12-09-walkthrough-gaps-2.md` (composer at the top of the menu). Builds on S24 (`docs/briefs/s24-auto-walkthroughs.md`). Structure only: colour, type and motion go to the visual designer (list at the end).

Evidence tags: `code` = file:line read today; `observed` = repo screenshot under `docs/render-check/record/` (not a live walk: no server could be started from this role); `predicted` = heuristic, no user data. The only user evidence is Blake's own words (chat 2026-12-09, recording `wt-20261209T002037-175172`).

## Problem

1. Feedback by recording works, but Record is the fifth of seven menu rows and says only "Record" (`observed` menu-1440.png; `code` chrome-client.ts:54). Nothing says what a recording is for.
2. The octopus opens a chat sheet Blake dislikes (title button, Waiting/Stop row, name, Message) (`code` agent-client.ts:386-438; his words, gaps-2 gap 10).
3. After Stop the page says "Walkthrough saved." and nothing more (`code` walkthrough-client.ts:224). Blake has had to tell an agent by hand three times (gaps-2 line 6).
4. The recording pill is the Stop button but never shows the word Stop (`observed` recording-390.png; `code` walkthrough-client.ts:54-60).
5. Agent edits land pending, but nothing ties them to the recording that asked for them. The only per-record take-back is Revert inside the Changes panel, away from the record (`code` author-client.ts:440-469). Same complaint as gaps 1-2 (cards far from their target).

## Rulings and conflicts

- **R5 (octopus opens the menu) holds.** Record-first is done inside the menu: Record is its first and only solid row. Octopus then Record is two clicks; from the keyboard Enter, Enter (focus lands on the first item, `code` chrome-client.ts:188).
- **"No hint text" (memory, implied UI) vs "it must be obvious".** The one line is the second line of the Record button itself, seen only while the menu is open. Nothing is added to the page at rest.
- **"No visible edit chrome" vs Keep and Undo.** They exist only on records the last recording changed and go once each is decided.
- **S24 "new conversation per walkthrough"** is reversed for one case: Record more (pick 4).
- Scope: author page under `docto start` only. Reader and shared pages are static, have no server and no Record; their octopus is unchanged.

## Picks

### 1. Octopus click

The menu opens as today (same popover, same keys). Its rows, top to bottom:

| Row | Behaviour |
|---|---|
| **Record feedback** (the one solid button; second line: "Talk through what to change. Doctopus edits the doc.") | Closes the menu, starts the recording |
| Write a note | Opens one field inline in the menu (pick 5) |
| "N to review" (only while changes are undecided) | Jumps to the first undecided change |
| History (only when there is some) | Pick 5 |
| Share, Jump to, Comments, Guided steps, New doc, Dark | As today |

Undo last change and Changes stay where they are, shown only when they have something.

Permission path, one click, no screen of our own before it:
1. The browser's share prompt, this tab offered first (`code` walkthrough-client.ts:140). Order kept: the picker needs the click.
2. The browser's microphone prompt.

| Screen | Mic | Result |
|---|---|---|
| shared | allowed | Recording |
| cancelled, or the browser has no screen capture (phones) | allowed | Recording, voice only. Not an error: the pointer log still says what the words were about. No extra question |
| any | refused or none | **Does not start.** Any share is stopped. State "No microphone" (pick 6). Change from today, which records a silent screen (`code` :180): a recording with no voice has nothing to transcribe (`predicted`) |

Agent off when Record is pressed: the page starts it itself (`POST /author/agent`, `code` agent-client.ts:332-344) while the recording runs. No "Agent is off" row, no Start button, unless the start fails (pick 6).

### 2. Recording and stop

- The pill beside the octopus is the one recording surface: dot, time, the word **Stop**. "Voice only" before the time when the screen was not shared. 44px, as now.
- **Clicking the octopus while recording stops it.** No menu during a recording: the thing clicked to start is the thing that stops.
- The browser's own "Stop sharing" also stops (`code` :170). Esc does not.
- After start, focus goes to the page body, not to a Stop control, so Space and the arrow keys scroll instead of stopping (`predicted`). Stop is the next Tab stop.
- Under 700px the octopus does not tuck while recording, saving or working.
- Kept as is: 60 minute cap with its message, the leave-page guard until saved, reloads held until saved (`code` :184-188, :70-81).

### 3. Progress after stop

Where: the same pill slot (it already hosts the agent pill, `code` agent-client.ts:109-122). One line that replaces itself. No sheet opens.

| S24 stage | Line | Step |
|---|---|---|
| (uploading) | Saving your recording | |
| saved, nothing said yet | Saved. Waiting for Doctopus | |
| heard, transcribing | Listening to what you said | 1 of 3 |
| reading | Looking at what you pointed at | 2 of 3 |
| editing | Changing the doc, N so far | 3 of 3 |
| asking | Doctopus has a question (opens the result card) | |
| done | Result (pick 4) | |

The long wait:
- Elapsed time shows on the line from 10 s. No estimate: there is one data point (a 4 minute recording, 1 to 2 minutes of work).
- During step 3 each change appears in the doc as it lands (file watcher redraw, already there). The page never scrolls itself. Clicking the line jumps to the newest change.
- Nothing blocks. The person can read, scroll, or record again: a second recording queues, the line says "1 more waiting".
- No new stage for 60 s: the line adds "still working".
- Stop sits at the end of the line during steps 1 to 3 (stops the runner, the existing action). What was already changed stays and is reviewable.
- Reload or reconnect: the line is rebuilt from the stored stage lines (`code` agent-client.ts:127-136). A `done` older than this page load with nothing undecided shows nothing.
- Tab in the background when it finishes: the tab title leads with "(N changes)" until the tab is seen.
- Live region says each step once. Reduced motion: the line changes with no animation.

### 4. Results: changes in place, not a review list

| | In place (pick) | Review list in a panel |
|---|---|---|
| What exists | Agent edits already land pending and the page already redraws; pending records already carry a mark (`observed` dashed rule, "2 to review" in the bar) | The Changes panel is this list today |
| Distance from the change to its target | none | the gap Blake raised twice (gaps 1-2, 5 above) |
| Covers both of his outcomes | yes: applied and visible at once, and each one reviewable | review only |
| Cost | marks on the page while undecided | a second surface that repeats the doc |

**On a changed record.** A state word that does not rest on colour (Changed, New, Removed), then **Keep** and **Undo**, 44px each. From 1100px they sit in the rail at the record's top (the margin note slot); below that, under the record. A drawn record (chart, flow, mock) gets them under it at every width. "What changed" is a fold in place under the record showing the diff (the same diff the Changes row shows, `code` author-client.ts:465). A removed record leaves a one line stub in its old place ("Removed: title") with the same two actions.

- **Keep** = sign the record off, the same write as today's sign-off (`code` approve-many.ts:1-3). The mark goes. Flagged `needs-decision` below.
- **Undo** = put that one record back to how it was before the first undecided recording. A New record is removed, a Removed one returns. Written through the undo store, so the existing "Undo last change" toast takes either choice back (`code` versions.ts:1-5).
- Both wait for the server (the page's write queue and base hash). The file moved since (409): nothing is written, the record redraws as it is now, the line says "The doc changed. Check it again."
- After either, focus moves to Keep on the next undecided change; after the last, to the octopus. Live region: "Kept. 2 left."
- Doing nothing loses nothing: changes stay in the doc, marked, and count in "N to review".

**Result card.** On `done` the line opens once into a small card above the octopus (the menu's place; a bottom sheet under 600px). Not a chat: no field, no header, no names.
- Doctopus's reply, plain text, four lines then More.
- "N changes": Next change (walks them in page order, scrolls and focuses each), **Keep all** (one write, one undo step, only this review's records, never other pending ones).
- **Record more** (starts a recording at once, as pick 1).
- "N notes about Doctopus itself" as a closed fold, when there are any.
- Esc or a click outside closes it. The pill then reads "N to review" and reopens it. At zero the pill goes.

**Record more.** The follow-up recording names the same thread, so the agent keeps what it did and what was said. Undecided changes stay marked; new ones join them. Undo still means "before the first undecided recording", so two rounds on one record undo as one. The base clears when nothing is undecided.

**Zero changes.** The card shows the reply and Record more only.

**Partial.** The turn stopped, failed or timed out after some edits: the card says so first ("Stopped before it finished. 2 changes were made."), the changes are reviewable as usual, plus Try again. Never only a toast.

**Gaps about Docto, not the doc.** Never doc edits. S24's reply already separates them. The runner also appends them to `.docto/tool-notes.md` in the doc folder (day, recording id, the words), and the card's fold lists them with Copy. Reason: tool feedback given by voice has been lost three times.

### 5. Typing and past conversations

- **Write a note**: the menu's second row. Opens one field inline (as Share opens inline); Enter sends, Shift+Enter breaks the line. It files the same author note the sheet files today (`code` agent-client.ts:484-520). The menu closes; progress and results are exactly picks 3 and 4. Text selected in the doc when it is sent rides along as the quote.
- **A question from Doctopus** shows in the result card. Answer with Record more or Write a note; both go to that thread.
- **History**: one menu row, absent until there is something. A plain list, newest first: day, "Recording 4:23" or the note's first words, "changed N records" (`code` agent-client.ts:229-248). A row opens its reply read only, in the same popover, with Back. No composer there.
- The octopus never opens the sheet. No name field on the author page (gaps-2 gap 10).
- Dictation into the note field is dropped from S25: a voice-only recording is the dictation.

### 6. States

The pill slot and the card, at both widths. Light and dark use the same structure and existing tokens only.

| State | 1440 | 390 |
|---|---|---|
| Rest | octopus only | same; tucks on scroll |
| Menu open | popover above the octopus, Record feedback first | sheet at the foot, same order |
| Asking permission | the browser's prompts; menu closed; pill "Starting" | same; mic prompt only |
| Recording | pill: time, Stop; octopus stops | pill left of the octopus, usually "Voice only"; no tuck |
| Saving, waiting, steps 1 to 3 | one line in the pill slot, Stop at its end | same line, wraps to two lines at most, never under the octopus |
| Changes landing | marks and Keep/Undo in the rail | under each record |
| Done | card above the octopus, about 360px wide | bottom sheet, up to 60% of the height; the doc scrolls behind it |
| To review | pill "N to review" | same |
| All decided | nothing | nothing |

N/A: skeletons and empty states (nothing loads before a recording exists); offline queueing (local server: lost server is the failure row below).

Failures. Each says what happened and the next step, in the pill slot or the card, and never loses a saved recording.

| Failure | What shows | Next step offered |
|---|---|---|
| No microphone (refused or none) | "Doctopus could not hear you. Allow the microphone for this page in the address bar." | Record again; Write a note |
| Browser cannot record | Record feedback is absent; Write a note is the solid row (`code` walkthrough-client.ts:234) | |
| Save failed or cut short | Today's words, kept (`code` :224-226); a cut-short recording is still processed | Record again |
| No listen key | "Saved, but Doctopus cannot be told about it on this computer." (today's line reworded, `code` :222) | none on the page; `needs-decision` if this should self-heal |
| Agent would not start | "Saved. Doctopus could not start: Claude Code is not on this computer." (the server's words, `code` runner.ts:204-210) | Try again |
| Another agent already answering | treated as on: "Saved. Waiting for Doctopus" | |
| Transcription tools missing | Card: "Could not listen to the recording: ffmpeg and whisper are not installed." The install line with Copy | Try again (same recording, no re-record) |
| Agent error or 15 minute cap | Card, partial rule above, with the agent's plain reason (`code` runner.ts:423-448) | Try again; Record more |
| Server gone mid-wait | "Lost Doctopus. Your recording is saved." Checks again every 5 s and resumes the line | |
| Stopped by the person | "Stopped." Changes so far stay reviewable | Record more |

Hard paths: double click on Record starts one recording (`code` :133). Reload mid-recording is held by the guard. A hand edit to a record under review keeps its mark; Undo then previews first (the existing dry run) instead of writing at once.

## Interaction contract (what QA checks)

- The page at rest has no new element. Everything in this spec is the menu, the pill slot, the card, or marks on changed records.
- One pill slot, one owner at a time, in this order: recording, failure, progress, to review.
- Focus: menu close returns to the octopus; recording start moves to the page body; card open moves into the card; card close returns to the octopus; Keep or Undo moves to the next undecided change.
- Nothing typed is lost: a note that fails to send stays in the field with "Not sent" and Retry (`code` agent-client.ts:193-196).
- Keep, Undo and Keep all wait for the server. Progress lines are whatever the server has said, never guessed ahead.
- Agent text is shown as text only: no links, no controls from the agent (unchanged).
- Times are the viewer's local time; History rows say Today, Yesterday, or the day (`code` agent-client.ts:220-227).

## Acceptance scenarios

1. Given the author page at rest, when I click the octopus, then the first row is Record feedback with its one line, and Enter on it starts the browser's share prompt.
2. Given I cancel the share prompt and allow the mic, when recording starts, then the pill reads "Voice only", a time and Stop, and no error shows.
3. Given I refuse the mic, then nothing records, any share ends, the no microphone line shows with Record again and Write a note.
4. Given a recording in progress, when I click the octopus, then it stops and the line goes Saving, Listening (1 of 3), Looking (2 of 3), Changing the doc (3 of 3) with no sheet opening.
5. Given the agent is off, when I record and stop, then the runner starts without me pressing Start and the recording is answered.
6. Given step 3, when an edit lands, then the record redraws in place with its state word, Keep and Undo, and the page does not scroll.
7. Given 4 changes, when I press Undo on one and Keep all, then one record is as it was before the recording, three are signed off, no mark remains, and "Undo last change" takes Keep all back in one step.
8. Interruption: given step 2, when I reload, then the line returns at the current step and the finished result still opens its card.
9. Mid-flow error: given whisper is missing, then the card names what is missing with the install line, and Try again processes the same recording after install.
10. Partial: given the agent fails after 2 edits, then the card says it stopped and that 2 changes were made, and both are reviewable.
11. Given undecided changes, when I press Record more and ask to shorten one, then the new change joins the same review and Undo on that record returns it to before the first recording.
12. Given 390 wide in dark, then every state above is reachable, no line sits under the octopus, and every target is 44px.

## Slices (one builder at a time; render check 390 and 1440, light and dark)

**S25a Record first and progress** (viewer only, on existing code). Size M, no critic.
- `src/chrome-client.ts:42-60`: menu order; Record feedback as the first, two line solid row (keeps id `mi-record`); Write a note row with its inline field; History row; "N to review" row.
- `src/walkthrough-client.ts`: `wkStart` mic rule (:145-147, :180); pill shows Stop (:46-64); octopus stops while recording; focus to the body; no tuck; start the runner when off.
- `src/agent-client.ts`: `agWire` no longer hijacks the octopus (:363-385); `agPill` becomes the progress line with the stage table and steps (:64, :109-122); `agOpen`'s sheet is not reachable; `agForm`/`agSend` feed Write a note; `agList` feeds History; drop the name field.
- Failure rows that need no server change: no mic, cannot record, save failed, agent would not start, stopped.

Found in the S25a live run (2026-12-09), fix in S25b: with another recording queued ahead, the pill follows that item's stages under this recording's clock; it should say "Saved. Waiting for Doctopus" until a line names this recording's id. A cached transcript writes no frames lines, so steps can read oddly.

**S25b Review in place** (viewer plus small server and runner changes). Size M, critic yes: it writes approvals and reverts.
- `src/author-client.ts:360-469` (`auVer*`): the marks, fold and Keep/Undo are drawn from the same `/author/versions` items; Undo reuses the row's revert, Keep reuses sign-off (`so-all` path, `src/approve-many.ts`).
- Result card, Keep all, Next change, Record more, partial and zero states.
- Server and runner: a checkpoint at the start of the first turn of a review, so Undo has an exact base (`src/versions.ts` checkpoints are time based today); a recording may name a thread and the runner resumes it (`src/runner.ts:408`); Try again for a recording already tried (the `tried` set blocks it until restart, `src/runner.ts:224,405`); tool notes appended to `.docto/tool-notes.md`.

## Not inspected, not verified

- No live walk: the role cannot start `docto start`. Screens are the repo's render-check images, which git shows as modified and may be newer than the code read.
- S24 is not in `src/runner.ts` yet; its stage order and the "about Docto" wording are taken from its brief.
- Not read: `src/server.ts`, `src/live.ts`, `src/listen.ts`, `src/walkthrough.ts`, `author-client.ts` past line 470 (sign-off wiring, the watcher redraw). How a pending delete is stored, and whether an agent edit to an approved record always returns it to pending, are assumed, not confirmed.
- No user evidence beyond Blake. Every "predicted" above is a heuristic.

## Needs Blake

**Ruled 2026-12-09 (Blake): all four picks taken.** Keep signs off; refused mic blocks; tool notes go to `.docto/tool-notes.md`; author page only. Also approved: PR-style suggested changes phase 1 (prose + tables) after S25.

1. **Keep = sign off?** Pick: yes, one act. Alternative: Keep only clears the mark and sign-off stays a separate step. This decides what "Approved by" means after a review.
2. **Mic refused blocks the recording** (today it records a silent screen). Pick: block.
3. **Tool notes file** `.docto/tool-notes.md`. Pick: yes. Or reply only.
4. **"Someone opens the doc."** This spec covers the author page on this computer. Recording by other readers needs a server they can reach, which CLAUDE.md rules out.

## For the visual designer

Whether an agent change reads as proposed (pink) or pending (amber), and how it differs from an older pending record; the two line Record row; the pill with Stop; the step mark for 1 of 3; the card; the removed stub; dark values for each.
