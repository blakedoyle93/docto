# UX benchmark: recording and talking to the agent in the page

Date 2026-12-09. ux-designer, read-only. Scope: Record, dictation, agent progress, the agent's read-back and plan, confirm, what changed, correcting a misread. Not in scope: the look (ui-designer), the runner's trust rules (unchanged by anything here).

**Evidence tags.** `mobbin` = screen image seen this session. `doc` = vendor page fetched this session. `search` = search summary only, page not confirmed. `code` = file:line. `observed` = live page. `predicted` = heuristic, no user data. There is no user evidence beyond the one walkthrough U5 cites; every gap below is inspection.

**What was and was not looked at.** Live author page: one state only, at 390 wide (`.playwright-mcp/page-2026-12-09T05-04-32-254Z.jpeg`: a "Changed since 15:18" list with a CHANGED row, Close, and Record more). Nothing was recorded, sent or kept, so the recording pill, the reply card and Go ahead were read in code, not seen. Code read: `src/agent-client.ts:1-590`, `src/runner.ts:80-135`. Not read: the walkthrough capture client, any dictation code, `author-client.ts`. Not found on Mobbin or the web this session: Jam screens, Screen Studio, Cap, Tella, Superwhisper and Wispr Flow UI detail, Claude artifacts, Figma AI, Linear Asks. Those products are named only where a fetched source supports the claim. A saved screenshot to the scratchpad was blocked by the role guard; the inline capture above stands in.

## 1. While recording

**Best in class**
- [Loom player with its control bar](https://mobbin.com/screens/5ae5edcf-1f5d-49dd-a0cf-2cfe56f75d2c) `mobbin`: stop, pause, elapsed time, restart and delete in one small bar. Loom's help also names restart for a clean take and rewind `search` ([Atlassian](https://www.atlassian.com/blog/loom/3-tips-to-record-in-one-take-with-loom)).
- [Fabric voice note bar](https://mobbin.com/screens/7865a0a4-8161-46b0-b5bf-f772cb6d2024) `mobbin`: level bars, timer, Stop, and the words it is hearing shown just above the bar. Proof of hearing arrives while talking, not after.
- [Vimeo "Stop recording and discard"](https://mobbin.com/screens/ba303c6e-dcbd-4672-9349-156e18a99ca6) `mobbin`: dropping a take is a separate, confirmed act from stopping.

**Doctopus today.** The pill beside the octopus is the timer and Stop; Stop saves and sends (octopus pass, Screen 6; not walked). A dead mic is found afterwards: "No voice recorded", or the agent says so in its reply (U5 section 1).

**Gap** `predicted`. Nothing during the take says the mic is live. A two minute silent recording costs a full agent turn before he learns it. There is also no way to drop a take he fumbled short of letting it send.

**Pattern (S).** A level mark inside the existing pill that moves with his voice. After 5 seconds of none, the pill's own line reads "No voice yet". No new control. Dropping a take rides on the existing Undo toast after Stop ("Recording sent. Undo"), in line with the Undo toast ruling, not a confirm dialog.

## 2. Dictating a short note

**Best in class**
- [ChatGPT composer "Transcribing"](https://mobbin.com/screens/0069ce94-7f48-4420-b6eb-594f6f5bbdbd) `mobbin` (iOS): the field itself says Transcribing, then holds the words as editable text. Send is still his act.
- [stoic.](https://mobbin.com/screens/f4608b7d-8d4b-4535-9f21-ddb44212a2be) `mobbin` (iOS): words appear as spoken, settled words dark and the unsettled tail grey, one tick to accept.
- [Todoist "Listening"](https://mobbin.com/screens/a3bcf07b-20f0-4cc1-8938-16f1b5035a14) `mobbin` (iOS): pause and confirm are the only two controls.

**Doctopus today.** Menu rows are Record feedback, Write a note, N to review, History (`code` agent-client.ts:1-5). Ruling R5 says the octopus opens the Menu and he can dictate. Dictation code was not inspected.

**Gap** `predicted`. A recording sends on Stop because the video is the message. A dictated note is text, and text that was misheard should be fixable before it costs a turn.

**Pattern (S if dictation already fills the note field, else M).** Dictated words land in the note field as plain text, focus in the field, Enter sends. Never send on silence. This is the one place speech gets a review-before-send step.

## 3. Progress while the agent reads

**Best in class**
- [Rox "Step 1 of 7, 3 min left"](https://mobbin.com/screens/107c729c-a68d-48e3-8ece-51d43eff4215) `mobbin`: one bar, a count, a time estimate, and the current action in plain words.
- [Lindy step list](https://mobbin.com/screens/9f4affd5-f387-4149-860e-95c83f9bbba5) `mobbin`: finished steps stay as ticked one-liners; the live one says Processing.
- [Linear Agent Interaction Guidelines](https://linear.app/developers/aig) `doc`: "An agent should provide instant feedback", "be clear and transparent about its internal state" (thinking, waiting for input, executing, finished), "respect requests to disengage".

**Doctopus today** `code` agent-client.ts:123-170. One line: "Saved. Waiting for Doctopus", "Listening to what you said (frames 4 of 12) · 1 of 3", "Looking at what you pointed at · 2 of 3", "Changing the doc, N so far · 3 of 3". A clock from 10 seconds, "still working" after a quiet minute, Stop at the end of the line, "Lost Doctopus. Your recording is saved." This already meets the Linear principles and is calmer than Lindy's pile of steps.

**Gap** `predicted`. Once the line is replaced by the reply, nothing says what was actually read. He cannot tell "read all 12 frames and 2:14 of voice" from "read the transcript only".

**Pattern (S).** One receipt line at the foot of the reply card, drawn by the page from the runner's own stage lines: "Read 2:14 of voice, 12 frames, 9 pointer notes". No step log.

## 4. The read-back: what the agent understood

**Best in class**
- [Loom summary and timestamped chapters](https://mobbin.com/screens/5ae5edcf-1f5d-49dd-a0cf-2cfe56f75d2c), [editable in place](https://mobbin.com/screens/e7a57df0-61c3-4f5e-b1ad-83ecc41f9944) `mobbin`: each chapter is m:ss plus a title, and the stamp is a jump. Chapters are skipped under 60 seconds or with no speech `doc` ([Atlassian support](https://support.atlassian.com/loom/docs/how-auto-titles-summaries-and-chapters-work/)).
- Jam: the AI writes a short description and repro steps "with timestamps linked to the recording" from video, console and network `doc` ([Jam on dev.to](https://dev.to/jamdotdev/we-built-an-ai-bug-reporter-with-gemini-20-1l4j)).
- Granola: hover a line, click the magnifying glass, see the matching transcript quotes, click a quote to jump there `doc` ([Granola docs](https://docs.granola.ai/help-center/taking-notes/ai-enhanced-notes)).
- [Otter outline](https://mobbin.com/screens/00677c66-a41c-40e4-92cc-3fb26688bf5a) `mobbin` (iOS): topic headings carry (0:03), (1:50).

**Doctopus today.** Reply is text only, clamped to four lines with More (`code` agent-client.ts:18, 502-506). U5 section 2 keeps m:ss as plain text "unless a recording player exists". The transcript and frames are on disk but unreachable from the reply.

**Gap** `predicted`. All four references make the timestamp the door to the evidence. In Doctopus the stamp is a dead number, so a misread can only be caught from memory of what he said. This is the product's own first principle (evidence stays attached) not yet applied to the agent's reply.

**Pattern (M).** A noticed line that starts with m:ss folds out, in place, his transcript words for that span and the frame nearest that time. The page draws the fold from the saved transcript and frames by parsing the leading m:ss; the agent still sends text only, so the trust rule holds. No player is needed.

## 5. Confirm before acting

**Best in class**
- [Descript Underlord "Approve plan"](https://mobbin.com/screens/58151c1c-fa16-45ec-92a3-f778e57c5080) `mobbin`: the plan is prose in the thread and the composer's own primary button becomes Approve plan. Typing instead revises it.
- [Gemini "Edit plan / Start research"](https://mobbin.com/screens/c7dbab4c-ec0a-43f3-a888-f8c21e5be86b) and [Copilot "Edit research plan", est. 10 min](https://mobbin.com/screens/5e05dc5f-b40b-4df7-8c69-c81e71d20fcf) `mobbin`: a plan gate in front of work that is slow and costly.
- Cursor plan mode `doc` ([plan mode page](https://docs.grok.com/build/agents-window/agent/plan-mode), reached by redirect from cursor.com): questions first, plan as an editable file, build on a click; in the terminal the approval screen is not skipped by auto-approve settings.
- The other school applies first and makes undo cheap: [Lovable "1 edit made, Show all", Revert](https://mobbin.com/screens/94b4bb69-45ad-4ca0-934b-a03e1e33a880), [Google AI Studio "View changes / Restore" under each reply](https://mobbin.com/screens/26c8f8ba-2aaa-4028-8983-d41f4b71b784) `mobbin`; ChatGPT canvas Show changes and version restore `search` ([OpenAI help](https://help.openai.com/en/articles/9930697-what-is-the-canvas-feature-in-chatgpt)).

**Doctopus today** `code`. The runner tells the agent to "Fix what is clearly a fix to this doc as pending records" in the same turn as the read (runner.ts:116). The card then offers Next change and Keep all N, naming the records (agent-client.ts:509-524). There is no Go ahead in the code. U5 section 3 proposes a read-only turn, then Go ahead, then edits.

**Gap** `predicted`. Plan gates in the references sit in front of work that is slow, costly or hard to reverse. Doctopus edits are already pending, undoable and behind Keep. U5 as written puts a second gate in front of the first: Go ahead, wait, then Keep all. For a daily loop that is two confirmations for a typo fix.

**Pattern (M), needs-decision.** One gate, sized by risk. Clear fixes land as pending records with the read-back, as the code does now. Go ahead appears only when the plan holds a delete, a move, a section change, more than about five records, or a line the agent was unsure it heard. When it appears it is the card's one solid button with the plan text fully open above it (Descript), and typed "all but 2" still works.

## 6. What changed after

**Best in class**
- [Lovable](https://mobbin.com/screens/94b4bb69-45ad-4ca0-934b-a03e1e33a880) `mobbin`: every reply ends with a named version; Revert returns to it and says later changes stay in the chat to reapply.
- [Grammarly suggestion](https://mobbin.com/screens/ff462cf8-321c-4989-b25f-b183690d1ade) `mobbin`: the new words are marked inside the old paragraph, Insert or Dismiss, anchored beside the text it changes.
- Cursor: Keep or Undo per change and per file; pending changes stay in review across later turns `search` (staff replies on [forum.cursor.com](https://forum.cursor.com/t/per-change-keep-undo-buttons-missing-after-agent-edits-only-undo-all-available/158983)).

**Doctopus today.** Strong. Pill "Done. N to review"; tab title "(N changes)"; card with Next change and Keep all N; History rows "changed N records" (`code` agent-client.ts:149-151, 220-225, 311); a "Changed since 15:18" list `observed`. U5 section 3 adds "Done." plus one text line per plan number.

**Gap** `predicted`. The Done lines are text, so "2. Rewrote the rollout claim" does not take him there. And a reply's changes cannot be taken back as one batch; undo is last-change or per record.

**Pattern (M).** After a reply, the page draws one row per changed record (from the checkpoint it already reads), each row jumps to its record, and one "Undo these N" takes back exactly that reply's batch. "Could not: reason" rows stay in the same list, so partial success is on the card, not in a toast.

## 7. Correcting a misread

**Best in class**
- [Loom "Correct transcript"](https://mobbin.com/screens/9df20125-7090-49e5-bb7a-1f560c3d757a) `mobbin`: click the wrong word, type the right one, Correct or Correct all.
- [Unify clarifying question](https://mobbin.com/screens/ca1f0060-e1ab-4ba2-98f9-6a9789f2afc4) `mobbin`: when unsure, the agent stops and asks one question with options, Other and Skip, before doing work.
- Granola `doc`: edit the note directly, or fix your own notes and regenerate.
- Cursor `doc`: when the build misses, revert, refine the plan and rerun, in preference to stacking follow-up prompts.

**Doctopus today.** U5 section 2: typed or dictated ("skip 2", "not 2, it was X") or highlight-and-ask; no per-line chrome (implied UI ruling). Record more continues the thread. The `asking` stage and its pill exist (`code` agent-client.ts:146-147).

**Gap** `predicted`. All correction is after the fact and on him. The agent never says "I am not sure I heard this", so a wrong word becomes a wrong plan line he has to spot.

**Pattern (S).** When a noticed line rests on words the transcript is unsure of, or on a pointer note with no words, the agent asks one question before the plan ("At 1:12 I heard 'holds table'. Did you mean the Holds section?") through the existing asking stage. One question, never a questionnaire. Section 4's fold is what lets him catch the rest.

## 8. Stopping and coming back

**Best in class.** Linear `doc`: a stop request halts at once and stays halted. Lovable `mobbin`: reverting says what happens to later work.

**Doctopus today.** Stop on the pill, "Stopped, picks up on next Start", "Lost Doctopus", reload restores (U5 section 4, `code` agent-client.ts:42, 125-127). On par; no change recommended.

## What should change in the U5 spec

1. **Go ahead against the code (sections 1 and 3).** U5 says nothing edits before Go ahead; the runner edits in the reading turn and the card ends in Keep all (runner.ts:116, agent-client.ts:509-524). U5 must say whether Go ahead replaces Keep all or stacks on it. Recommendation: section 5's risk-sized gate. `needs-decision`: does every recording need Go ahead, or only risky plans?
2. **The reply clamp hides the question (section 2).** U5 allows 14 lines ending "Go ahead with these?"; the card shows four and folds the rest behind More, and the runner allows 24 (agent-client.ts:18, 502-506; runner.ts:118). A plan awaiting an answer must open in full, or Go ahead must sit below the whole text.
3. **m:ss is not plain text (section 2, last line).** Make it the fold in section 4. No player needed.
4. **Add ask-when-unsure (section 2, misreads).** Section 7's one question, before the plan.
5. **Done lines become rows (section 3).** Section 6's jump rows and "Undo these N".
6. **Keep as written.** "Mainly:" first (it is all that shows before More). Ambiguous reply restates and never edits: a Cursor forum thread title reports the opposite failure, "Plan mode executes on ambiguous phrasing" ([thread](https://forum.cursor.com/t/plan-mode-executes-on-ambiguous-phrasing-user-meant-update-plan-not-execute/154149), title only, `search`). No per-line strike or checkboxes, no change preview: the plan gates seen (Descript, Gemini, Copilot) are all prose, none shows a diff before approval.

## Ranked top 5

| # | Change | Why first | Effort |
|---|---|---|---|
| 1 | Timestamp lines fold out his words and the frame (section 4) | The only way to check what the agent heard without memory; every reference does it; it is the product's own evidence principle | M |
| 2 | One gate sized by risk, not Go ahead on everything (section 5) | Removes a double confirm from the daily loop; resolves the U5 against code conflict | M, needs Blake |
| 3 | Ask one question when unsure of what it heard (section 7) | Cheapest cut in misreads; the asking stage already exists | S |
| 4 | Done rows that jump, and "Undo these N" per reply (section 6) | Makes apply-first safe, which is what lets item 2 drop the gate | M |
| 5 | Voice level in the recording pill, "No voice yet" (section 1) | Stops a silent take before it costs a turn | S |

Next, in order: the receipt line (section 3, S), dictation lands as editable text (section 2).

## Open evidence needs

- Walk a real recording end to end at 390 and 1440 once Blake allows a test take; everything about the pill and card here is from code.
- Whether dictation exists in the page today, and where its words land.
- How often the agent misreads: count misread lines across the saved walkthroughs' replies against their transcripts before building item 3.
- Jam, Screen Studio, Cap, Granola's live view, Superwhisper and Wispr Flow were not seen as screens; a hands-on pass would firm up sections 1 and 2.
