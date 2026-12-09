# U5 recording reply: author journey (ux-designer, 2026-12-09)

Evidence: src/runner.ts:116, src/agent-client.ts:122-145, reply.json + transcript.vtt of wt-20261209T044606-30f875. Not rendered.

## 1. Progress (pill / octopus)
- "Saved. Waiting for Doctopus"
- "Listening to what you said · 1 of 3"
- "Looking at what you pointed at (frames 4 of 12) · 2 of 3"
- "Writing up what I noticed · 3 of 3"
- "Doctopus wrote back. Go ahead?"
- "Changing the doc" only after Go ahead. Nothing says editing before that.
- Under 2s and no pointer notes: one-line reply, no Go ahead: "That recording was too short to read. Record again when you are ready."
- No voice, frames present: say so in the reply, carry on.
- Read failure: "Could not read your recording. It is saved." + existing Try again.

## 2. Reply shape (plain text, max 14 lines)
- First line "Mainly: ..." names the main complaint. Housekeeping never leads.
- "What I noticed": chronological, m:ss first, his words, every point incl. asks, max 7.
- "What I'd change": numbered; doc changes and Docto changes apart ("About Docto, not this doc" kept).
- Every noticed line is answered by a change, "Not changing: reason", or a question.
- Review asks ("look at it with other users in mind") are done in this read-only turn: up to 3 "Also found" lines.
- Ends "Go ahead with these?"
- Misreads: typed/dictated ("skip 2", "not 2, it was X") or highlight-and-ask. No per-line strike/edit chrome.
- m:ss plain text unless a recording player exists to link to.

## 3. Confirm
- One "Go ahead" = all. Partial is spoken/typed ("all but 2"). "yep" counts.
- Ambiguous reply: runner restates the plan, never edits.
- After: "Done." then one line per number naming its pending record; "Could not: reason" on failure; stale change skipped and said so.
- Go ahead is not one tap from the pill: the author sees the text first (open item for Blake).

## 4. Interruptions
- Reply lives on the thread: leave/reload restores reply and pill.
- Recording again queues; each reply keeps its own Go ahead and applies only its own plan; older labelled "From your 4:48 recording".
- Runner stops mid-reply: "Lost Doctopus. Your note is saved." picked up on restart.

## 5. Not doing
Per-line strike/edit, partial checkboxes, change preview.
