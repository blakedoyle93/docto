---
title: "UX benchmark: what would make Doctopus world class"
created: 2026-12-09
sections:
  - id: summary
    title: The short version
  - id: comments
    title: Comments and review
  - id: recording
    title: Recording and the agent
  - id: reading
    title: Reading surface
  - id: visual
    title: Visual records
  - id: team
    title: Loved features and company use
  - id: decisions
    title: Conflicts and decisions
  - id: bugs
    title: Bugs found along the way
---

:::summary{id=sum-top section=summary depth=summary status=pending}
Doctopus already matches or beats Notion on calm reading, margin comments and evidence on every claim. It is behind on its own core loop: the agent edits, and the author cannot see what changed inside a record or trust that an approval still holds. Fix that loop first. Ten changes, ranked, below.
:::

:::note{id=n-top10 section=summary depth=summary status=pending}
| # | Change | Area | Effort |
|---|---|---|---|
| 1 | **See the edit.** Word-level diff inside a changed record, with a Keep / Undo stepper. [Pick](#o-diff) | Comments | M (L with drawings) |
| 2 | **An approval that means something.** A later edit sends the record back to the queue; the queue holds only new and changed records. [Open decision](#o-void) | Comments | M |
| 3 | **Selection row that never covers the text**, with Ask on it. [Pick](#o-select) | Reading | M |
| 4 | **Named source chips**, excerpt opens in place, same for reader and author. | Reading | S to M |
| 5 | **m:ss lines fold out his words and the frame**, so a misread is caught without memory. | Recording | M |
| 6 | **One suggestion object**: Replace "x" with "y", shared by reader and agent, accepted on the card. | Comments | M |
| 7 | **Flow: the step list is the playback.** Frame fits, list leads at 390. | Visual | M |
| 8 | **Refresh and verify.** The agent re-checks tickets, PRs and cited lines; the author stamps "verified until". [Pick](#o-team) | Company use | M + M |
| 9 | **Calm comment list.** Reply on demand, send-and-resolve, no hint lines, Import in the Menu. | Comments | S |
| 10 | **The crumb opens the contents** below 1440. Re-check against U6 first ([row 8](#n-disagree)). | Reading | S |
:::

:::note{id=n-order section=summary depth=detail tone=tip status=pending}
Build 1 first: its diff renderer is reused by 2, 6 and the one-History pick. 9 is S and removes two implied-UI breaches that are live today, so it can ride alongside.
:::

:::note{id=n-basis section=summary depth=detail status=pending}
How solid this is. The cross-area ranking above is this doc's synthesis; each input ranks only its own area. No input has user data beyond Blake's own walkthrough and rulings: every gap is `observed` on the live page or `predicted` by inspection.

| Input | Seen live | Not seen |
|---|---|---|
| Comments and review | Author at 1440, reader at 390 (partial walk, shared browser) | The "1 to review" queue, a pending record, an open margin card, hover, dark mode. Code not traced |
| Recording and agent | One author state at 390 | Nothing was recorded or sent: the pill, reply card and Go ahead were read in code |
| Reading surface | Reader and author at 1440 and 390 | Library, first run, a live ask, print, dark mode, a real phone |
| Visual records | Screenshots at 390 and 1440, light theme | Dark, 320, hover, focus and playing states, author mode |
| Loved features | Code read in this worktree; Hacker News and vendor help pages fetched | Reddit, G2 and Capterra were blocked; X not searched |
:::

:::summary{id=sum-comments section=comments depth=summary status=pending}
Margin cards and triage already match Notion. The gap is the core loop: the author cannot see what the agent changed inside a record, and one status mixes "1 to review" with "90 not signed off".
:::

:::figure{id=fig-comments-list section=comments depth=detail src=assets/04b3de542a0313cb.png alt="Author page at 1440 with the comments panel open: tabs, filters, a Keys hint line, an Import comments block, then cards with a name field, reply box, Send, Resolve and Mark FYI all open" caption="Comments panel today (observed, author, 1440). The triage model is good; the panel is not calm" status=pending}
76,27,Hint line: Keys: j next, k previous
80,36,Import sits between the filters and the work
86,70,A name field and reply form open on every card
84,86,Second hint line: Ctrl or Cmd + Enter sends
:::

:::note{id=n-comments-table section=comments depth=summary status=pending}
| Area | Today (observed) | Gap | Pick | Effort |
|---|---|---|---|---|
| Margin anchors | Amber underline, dot after the word, one-line card level with the record. Level with Notion, calmer than Google Docs | What a card does when its record is rewritten was not seen | Keep quote plus a few words either side, re-find after an edit; if gone, the card stays on the record with the quote struck and a "Text changed" filter | S |
| List and triage | Needs action / FYI / Resolved / All, Next unresolved, j and k: better than Notion | A form open on every card, two hint lines, Import above the work, no "new since I last looked" | Cards read-only at rest; reply on the open card only; send-and-resolve key; advance to next; unread dot | S |
| Suggestions | A reader can comment or ask "Simpler"; the ask carries no proposed words | The agent's answer is not tied to the ask as old against new | One object for reader and agent: Replace "x" with "y", Accept and Reject on the open card | M |
| Diff of agent edits | Menu, Changes: one row per record tagged CHANGED. No before and after | The author cannot see what changed inside a record | Gutter rule at rest; open it for a word-level inline diff; one Keep / Undo stepper | M, L with drawings |
| Approval | Status per record; Menu says "1 to review" and "90 not signed off" | Two jobs share one status; 90 reads as debt and hides the 1 | Approval remembers its text; an edit re-queues it as "Changed since approved"; "not signed off" becomes a quiet fraction | M |
| History and undo | Three Menu entries: Undo last change, History (recordings only), Changes | One idea split three ways; nothing restores one record | One History of checkpoints named by cause, with per-record Restore; Changes becomes its top row | M |
:::

:::claim{id=c-diff-gap section=comments depth=detail status=pending}
The agent edits and the author approves, but the author cannot see what changed inside a record.
:::

:::evidence{id=evidence-comments-ixqc section=comments depth=detail for=c-diff-gap src=docs/research/2026-12-09-ux-benchmark/comments-review.md status=pending}
Section 4, observed at 1440: Menu, Changes opens a small box, "Changed since 15:18", one row per record with its first line and the tag CHANGED, and Close. No before and after.
:::

:::figure{id=fig-changes section=comments depth=detail src=assets/db2736cadc346268.png alt="Author page at 1440 with a small box titled Changed since 15:18 listing one record tagged CHANGED and a Close button" caption="The Changes box today (observed): which record changed, not what changed in it" status=pending}
53,87,One row per record, tag CHANGED, no before and after
:::

:::options{id=o-diff section=comments depth=detail chosen=C caption="How the author sees an agent edit" status=pending}
criteria: fits the prose column | who does it | effort
A | Do nothing: the Changes box lists records only | n/a | Doctopus today | none
B | Split view, old beside new | no: wrong for a 58ch column | code review tools | not sized
C | Inline word-level diff in the record, one Keep / Undo stepper | yes | VS Code agent review, Linear, Word Simple Markup | M, L with drawings
:::

:::claim{id=c-queue-gap section=comments depth=detail status=pending}
Two jobs share one status. "The agent changed this" is 1 item; "nobody ever signed this" is 90. The 90 reads as debt and hides the 1.
:::

:::evidence{id=evidence-comments-m6ci section=comments depth=detail for=c-queue-gap src=docs/research/2026-12-09-ux-benchmark/comments-review.md status=pending}
Section 5, observed: the Menu says "1 to review" and "90 not signed off". Not seen: whether an approved record that is later edited drops its approval.
:::

:::note{id=n-comments-refs1 section=comments depth=detail status=pending}
Best in class: comments and suggestions. *snippet* means seen only in a search result.

| For | Product | What it does | Source |
|---|---|---|---|
| Anchors | Google Docs | Card sits level with its anchor; a suggestion and a comment share one card shape | [Help](https://support.google.com/docs/answer/6033474?hl=en) |
| Anchors | Notion | Thread in the right gutter; resolve shows on hover; reply field on the open thread only | [Mobbin](https://mobbin.com/screens/8b8ab65e-65fe-404a-8a35-53cef6673d17) |
| Anchors | Zoom Docs | The open card repeats the quoted text | [Mobbin](https://mobbin.com/screens/a9eb1f56-bae1-4d2a-b3ed-19d94cc51c56) |
| Anchors | Hypothesis | Re-finds a quote by fuzzy search after an edit; keeps the rest in an Orphans tab | [Fuzzy anchoring](https://web.hypothes.is/blog/fuzzy-anchoring/), [Orphans](https://web.hypothes.is/blog/showing-orphaned-annotations) (*snippets*) |
| Triage | Figma | Sort by unread, only your threads, resolving moves to the next | [Help](https://help.figma.com/hc/en-us/articles/360041547593) (*snippet*) |
| Triage | Linear | Resolve by sending the reply with Cmd+Opt+Enter | [Docs](https://linear.app/docs/documents), [changelog](https://linear.app/changelog/2023-12-06-editor-improvements) (*snippet for the shortcut*) |
| Triage | Slite | Three plain tabs: Open, Unread, Resolved | [Mobbin](https://mobbin.com/screens/b3d6b57e-6d49-4ec3-b3ab-5e75ed439f70) |
| Triage | Productboard | Quote on each row; sort by newest or oldest thread | [Mobbin](https://mobbin.com/screens/38fcfb5b-d083-4947-b958-22649ad20034) |
| Suggest | Google Docs | One card per change, Accept and Reject, preview with all accepted or all rejected | [Help](https://support.google.com/docs/answer/6033474?hl=en) |
| Suggest | Grammarly | The card states the change in words: Replaced "old" with "new" | [Mobbin](https://mobbin.com/screens/3f995d5f-e1f2-4e7e-8918-80a759e497c7) |
| Suggest | GitHub | A comment carries the exact replacement; apply one or a batch | [Docs](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/incorporating-feedback-in-your-pull-request) |
| Suggest | Notion | Limited to text, to-do, heading and list blocks; no accept-all documented. The weakest, easy to beat | [Help](https://www.notion.com/help/suggested-edits) |
| Suggest | Langdock | Old sentence red, new green, one tick and one cross after the change | [Mobbin](https://mobbin.com/screens/879416cc-ee0b-42c9-999b-3f829c041b12) |
:::

:::note{id=n-comments-refs2 section=comments depth=detail status=pending}
Best in class: diff, approval and history.

| For | Product | What it does | Source |
|---|---|---|---|
| Diff | VS Code agent review | "Nothing is permanent until you say so." Keep and Undo per change, Keep All and Undo All; each response is a checkpoint | [Docs](https://code.visualstudio.com/learn/foundations/reviewing-and-controlling-agent-changes) |
| Diff | Linear | Prose diff in place, a Highlight changes switch, a "1 of 3" stepper | [Mobbin](https://mobbin.com/screens/6c14e085-9ff5-4e61-9a21-b04f1b0a3433) |
| Diff | Word, Simple Markup | At rest only a margin line marks a changed paragraph; Accept and Move to Next is one action | [Help](https://support.microsoft.com/en-us/office/track-changes-in-word-197ba630-0f5f-4a8e-9a77-3712475e806a) |
| Diff | Graphite, GitHub | Show only what moved since your last review; Viewed is unmarked when the file changes | [Graphite](https://graphite.com/docs/pull-request-versions), [GitHub](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/reviewing-proposed-changes-in-a-pull-request) |
| Diff | Ferndesk, GitBook | "Reviewing 1 of 1 change" over an inline prose diff, beside the chat that caused it | [Ferndesk](https://mobbin.com/screens/5a0a9d00-4005-41b2-93e7-59ed3bc6a2ab), [GitBook](https://mobbin.com/screens/3ca28996-7b99-4add-af2f-c3ee8a8ceac4) |
| Approval | Maze | Approve or Request changes sits in the reply row of a block's thread | [Mobbin](https://mobbin.com/screens/11300a56-b150-4583-b60e-13770fdc603c) |
| Approval | Slite | A doc-level Verified mark with an expiry | [Mobbin](https://mobbin.com/screens/b3d6b57e-6d49-4ec3-b3ab-5e75ed439f70) |
| History | Linear | An agent or automation edit is saved as its own version | [Docs](https://linear.app/docs/documents) |
| History | Plane, Canva | Version list beside the page as it was, one Highlight changes switch, Restore | [Plane](https://mobbin.com/screens/afc55a5a-4236-4f12-859d-9d38a55bd06d), [Canva](https://mobbin.com/screens/6310d866-4fb9-4b78-bcb6-4015b7f332f5) |
| History | Google Docs | Named versions and "only show named versions" | [Google blog](https://www.blog.google/products/g-suite/get-same-page-new-google-docs-features-power-team-collaboration) (*snippet*) |
| History | Notion, the bar to beat | A flat list of timestamps and one Restore for the whole page | [Mobbin](https://mobbin.com/screens/3647446f-f959-4e58-baba-ef7e4f9ab6b0) |
:::

:::summary{id=sum-recording section=recording depth=summary status=pending}
Progress and "what changed" are already strong and meet Linear's agent guidelines. The gap: timestamps in the agent's reply are dead numbers, so a misread can only be caught from memory of what he said.
:::

:::note{id=n-rec-caveat section=recording depth=detail tone=warn status=pending}
Nothing was recorded or sent in this research. The pill, the reply card and Go ahead were read in code, not seen. Every gap in this section is `predicted`.
:::

:::flow{id=f-rec-loop section=recording depth=detail caption="The recording loop under the Go ahead ruling, and where each pick attaches" status=pending}
```flow
flowchart LR
R[Record] -->|level mark shows the mic is live| S[Stop sends]
S -->|one progress line| A[Agent reads, read-only]
A -->|asks one question if unsure| P[Plan in plain text]
P -->|m:ss lines fold out his words and the frame| G{Go ahead?}
G -->|corrects by typing or voice| P
G -->|yes| W[Pending records]
W -->|Done rows jump, Undo these N| K[Keep all]
link G dec-go-ahead
```
:::

:::note{id=n-rec-table section=recording depth=summary status=pending}
| Moment | Today (from code) | Gap (predicted) | Pick | Effort |
|---|---|---|---|---|
| While recording | The pill is timer and Stop; a dead mic is found afterwards | Nothing says the mic is live; a silent take costs a full agent turn | A level mark in the pill; "No voice yet" after 5 seconds; drop a take from the Undo toast | S |
| Dictating a note | Menu has Write a note; dictation code not inspected | Misheard text should be fixable before it costs a turn | Words land in the note field as plain text; Enter sends; never send on silence | S, or M if dictation does not fill the field yet |
| Progress | One line with a count, a clock from 10 seconds, Stop. Calmer than Lindy | Nothing says what was actually read | One receipt line on the reply: "Read 2:14 of voice, 12 frames, 9 pointer notes" | S |
| Read-back | Reply is text only; m:ss is plain text | The stamp is a dead number; transcript and frames are on disk but unreachable | A line that starts with m:ss folds out his words and the nearest frame, drawn by the page. No player | M |
| Confirm | At research time the runner edited in the reading turn | Research wanted one gate sized by risk. Blake ruled Go ahead first: [decision](#dec-go-ahead) | Go ahead is the one solid button under the full plan text | ruled |
| What changed | Strong: "Done. N to review", Next change, Keep all N | Done lines are text; a reply cannot be undone as one batch | One row per changed record that jumps to it; "Undo these N"; "Could not: reason" in the same list | M |
| Correcting a misread | Typed, dictated or highlight-and-ask, after the fact | The agent never says "I am not sure I heard this" | One question before the plan, through the existing asking stage | S |
| Stopping | Stop, "picks up on next Start", reload restores | On par | No change | - |
:::

:::claim{id=c-readback-gap section=recording depth=detail status=pending}
The agent's reply is the one place "evidence stays attached" is not applied yet: he cannot check what the agent heard.
:::

:::evidence{id=evidence-recording-qez2 section=recording depth=detail for=c-readback-gap src=docs/research/2026-12-09-ux-benchmark/recording-agent.md status=pending}
Section 4, predicted: Loom, Jam, Granola and Otter all make the timestamp the door to the evidence. In Doctopus the reply is text only (agent-client.ts:18, 502-506) and the transcript and frames are on disk but unreachable from the reply.
:::

:::claim{id=c-risk-gate section=recording depth=detail status=pending}
The research recommends one gate sized by risk: clear fixes land as pending records with the read-back, and Go ahead shows only for a delete, a move, a section change, more than about five records, or a line the agent was unsure it heard.
:::

:::evidence{id=evidence-recording-c42l section=recording depth=detail for=c-risk-gate src=docs/research/2026-12-09-ux-benchmark/recording-agent.md status=pending}
Section 5, predicted, marked needs-decision: plan gates in the references sit in front of work that is slow, costly or hard to reverse. Doctopus edits are already pending, undoable and behind Keep, so Go ahead then Keep all is two confirmations for a typo fix.
:::

:::note{id=n-rec-u5 section=recording depth=detail status=pending}
Where the U5 brief already stands (docs/briefs/u5-recording-reply.md, as edited today):

- **Taken from this research:** plan text shown in full with no clamp, one question when unsure, Done rows that jump, "Could not: reason".
- **Not in the brief yet:** the m:ss fold (rank 5 above), "Undo these N" per reply, the voice level mark, the receipt line, dictation as editable text.
:::

:::note{id=n-rec-refs section=recording depth=detail status=pending}
Best in class. `mobbin` = screen seen, `doc` = vendor page fetched, `search` = search summary only.

| For | Product | What it does | Source |
|---|---|---|---|
| Recording | Loom | Stop, pause, elapsed time, restart and delete in one small bar | [Mobbin](https://mobbin.com/screens/5ae5edcf-1f5d-49dd-a0cf-2cfe56f75d2c) `mobbin`, [Atlassian](https://www.atlassian.com/blog/loom/3-tips-to-record-in-one-take-with-loom) `search` |
| Recording | Fabric | Level bars, timer, Stop, and the words it is hearing above the bar | [Mobbin](https://mobbin.com/screens/7865a0a4-8161-46b0-b5bf-f772cb6d2024) `mobbin` |
| Recording | Vimeo | "Stop recording and discard" is a separate, confirmed act | [Mobbin](https://mobbin.com/screens/ba303c6e-dcbd-4672-9349-156e18a99ca6) `mobbin` |
| Dictation | ChatGPT, stoic., Todoist (iOS) | The field says Transcribing, then holds editable text; send stays his act | [ChatGPT](https://mobbin.com/screens/0069ce94-7f48-4420-b6eb-594f6f5bbdbd), [stoic.](https://mobbin.com/screens/f4608b7d-8d4b-4535-9f21-ddb44212a2be), [Todoist](https://mobbin.com/screens/a3bcf07b-20f0-4cc1-8938-16f1b5035a14) `mobbin` |
| Progress | Rox, Lindy | "Step 1 of 7, 3 min left"; finished steps stay as ticked one-liners | [Rox](https://mobbin.com/screens/107c729c-a68d-48e3-8ece-51d43eff4215), [Lindy](https://mobbin.com/screens/9f4affd5-f387-4149-860e-95c83f9bbba5) `mobbin` |
| Progress | Linear agent guidelines | Instant feedback, clear internal state, respect requests to disengage | [Linear](https://linear.app/developers/aig) `doc` |
| Read-back | Loom | Summary and chapters, each m:ss a jump; editable in place | [Chapters](https://mobbin.com/screens/5ae5edcf-1f5d-49dd-a0cf-2cfe56f75d2c), [edit](https://mobbin.com/screens/e7a57df0-61c3-4f5e-b1ad-83ecc41f9944) `mobbin`, [Atlassian support](https://support.atlassian.com/loom/docs/how-auto-titles-summaries-and-chapters-work/) `doc` |
| Read-back | Jam | Repro steps "with timestamps linked to the recording" | [dev.to](https://dev.to/jamdotdev/we-built-an-ai-bug-reporter-with-gemini-20-1l4j) `doc` |
| Read-back | Granola | Hover a line, see the matching transcript quotes, click to jump | [Docs](https://docs.granola.ai/help-center/taking-notes/ai-enhanced-notes) `doc` |
| Read-back | Otter (iOS) | Topic headings carry (0:03), (1:50) | [Mobbin](https://mobbin.com/screens/00677c66-a41c-40e4-92cc-3fb26688bf5a) `mobbin` |
| Confirm | Descript Underlord | The plan is prose; the composer's primary button becomes Approve plan | [Mobbin](https://mobbin.com/screens/58151c1c-fa16-45ec-92a3-f778e57c5080) `mobbin` |
| Confirm | Gemini, Copilot | A plan gate in front of slow, costly work | [Gemini](https://mobbin.com/screens/c7dbab4c-ec0a-43f3-a888-f8c21e5be86b), [Copilot](https://mobbin.com/screens/5e05dc5f-b40b-4df7-8c69-c81e71d20fcf) `mobbin` |
| Confirm | Cursor plan mode | Questions first, plan as an editable file, build on a click | [Plan mode page](https://docs.grok.com/build/agents-window/agent/plan-mode) `doc` (reached by redirect from cursor.com) |
| Apply first | Lovable, Google AI Studio | "1 edit made", Revert; View changes and Restore under each reply | [Lovable](https://mobbin.com/screens/94b4bb69-45ad-4ca0-934b-a03e1e33a880), [AI Studio](https://mobbin.com/screens/26c8f8ba-2aaa-4028-8983-d41f4b71b784) `mobbin`; ChatGPT canvas [help](https://help.openai.com/en/articles/9930697-what-is-the-canvas-feature-in-chatgpt) `search` |
| What changed | Grammarly, Cursor | New words marked inside the old paragraph; Keep or Undo per change | [Grammarly](https://mobbin.com/screens/ff462cf8-321c-4989-b25f-b183690d1ade) `mobbin`, [Cursor forum](https://forum.cursor.com/t/per-change-keep-undo-buttons-missing-after-agent-edits-only-undo-all-available/158983) `search` |
| Misreads | Loom, Unify | Click the wrong word and correct it; one clarifying question with options before work | [Loom](https://mobbin.com/screens/9df20125-7090-49e5-bb7a-1f560c3d757a), [Unify](https://mobbin.com/screens/ca1f0060-e1ab-4ba2-98f9-6a9789f2afc4) `mobbin` |
| Ambiguity | Cursor forum | Reports the opposite failure: "Plan mode executes on ambiguous phrasing" | [Thread](https://forum.cursor.com/t/plan-mode-executes-on-ambiguous-phrasing-user-meant-update-plan-not-execute/154149) (title only, `search`) |
:::

:::summary{id=sum-reading section=reading depth=summary status=pending}
At 1440 the page reads as well as any reference. The gaps sit around the text: the selection popover covers the words above it and gives a reader one verb, a source is a count and not a name, and below 1440 nothing on screen says where you are.
:::

:::figure{id=fig-select section=reading depth=detail src=assets/ea91f8b31b3498c6.jpg alt="Reader page at 1440 with one word selected and a boxed Comment popover sitting over the line above the selection" caption="Selecting a word on the reader page (observed, 1440): one verb, and it hides the words above" status=pending}
45,50,The popover covers the line above: broken: one press is hidden
93,3,The only boxed control at rest
:::

:::options{id=o-select section=reading depth=detail chosen=B caption="Acting on a selection. Same row on Cmd/Ctrl+Shift+M. Whether a static shared page gets Ask is open" status=pending}
criteria: covers the text | verbs for a reader | effort
A | Do nothing: one boxed popover centred above the selection | yes, the line above | Comment | none
B | One verb row at the end of the selection, in the line gap or in the rail from 1100 | no | Ask, Simpler, Comment | M
:::

:::note{id=n-reading-table section=reading depth=summary status=pending}
| Area | Today | Gap | Pick | Effort |
|---|---|---|---|---|
| Layout | Text 575px, comment rail, numbered contents. Matches Tufte and Gwern in structure (`observed`) | Tables, code and sequences are held to the prose width while the rail beside them is empty | Three fit-to-content widths (text, wide, full) decided at build time; no toggle | S to M |
| Type | Newsreader 17/1.6, 58ch (`observed`) | At 390 a line holds about 34 to 36 characters, under the 45 floor | Compare 16px page padding against today's 20 at 390; Blake picks. Lowest priority | S |
| Contents | Numbered outline with scroll-spy and counts at 1440: better than Notion. At 390 it is two taps away under the octopus (`observed`) | Below 1440 no way to see place or jump without the menu | The section name in the bar opens the same numbered list: sheet on a phone, popover on a laptop | S |
| Folding | "Show 45 words" over a clipped preview (`observed`) | A machine measure as the label; the preview cuts mid-word ("Notion's Merm") | First full sentence stays, the rest fades, the whole block is the target, folded text findable with Cmd+F | S |
| Selection | Reader: one boxed "Comment" popover above the selection (`observed`) | Covers the line above; one verb; no keyboard path found | [One verb row that never covers text](#o-select) | M |
| Sources | Author: "1 source" under each claim. Reader: no source row on the same claims (`observed`) | A count is not a name; the reader sees less evidence than the author | The chip names the source ("ttl.ts L10 to 24", "Slack, 3 Dec", "+2"); a press opens the excerpt in place | S to M |
| State marks | Boxed "6 comments" / "6 open" button in the bar (`observed`) | The heaviest object on a calm page; pending ones found by scrolling (`predicted`) | The count is plain text and a stepper: a press goes to the next one | S |
| Undo | Toast 12s, held on hover; a boxed "Last change" bar seen on author load (`observed`) | The box covers content; undo has no standing home | Cmd/Ctrl+Z is the standing undo; the toast shows only after a change; same undo in the menu | S to M |
| Loading | A running ask is an animated dashed rule (not seen live) | Nothing says what the agent is reading (`predicted`) | A step line in the margin card that settles to "Answered from 3 records" | M |
| Library | Not inspected | - | Recency-first list, one line per doc with pending count, open comments, last changed (`predicted`) | S to M, after an inspection |
| First doc | `docto start` and New doc; first run not walked | - | The first doc is a Doctopus doc about Doctopus. No tour, no tips | S |
| Phone | Comment rows under each paragraph; the octopus sits over the end of a text line (`observed`) | Pointer popovers share the screen with the iOS selection callout (`predicted`, no device test) | One sheet from the foot for thread, sources, contents and ask; selection verbs docked at the foot | M |
| Keyboard | Menu walks with arrows; no key shown on any item, no search (`observed`) | No fast path for a daily user | Cmd/Ctrl+K opens the octopus menu as a palette | M |
:::

:::claim{id=c-source-gap section=reading depth=detail status=pending}
The reader, who most needs to check a claim, sees less evidence than the author. "Evidence stays attached" is the differentiator, and a count is not evidence.
:::

:::evidence{id=evidence-reading-qvjb section=reading depth=detail for=c-source-gap src=docs/research/2026-12-09-ux-benchmark/reading-surface.md status=pending}
Section 6, observed: the author page shows a "1 source" disclosure under each claim (author-1440-select); the reader page shows no source row on the same three claims (reader-1440-select). May be a bug or a stale build.
:::

:::figure{id=fig-reader-390 section=reading depth=detail src=assets/456e4c80617c7dbf.png alt="Reader page at 390 wide: mark, a boxed 6 comments button, meta line, text, one-line comment rows under paragraphs, the octopus over the end of a text line" caption="Reader at 390 (observed): no contents on screen, clipped comment rows, the octopus over the text" status=pending}
80,4,Boxed count: the heaviest thing on the page
50,100,Comment row clipped with an ellipsis
95,96,Octopus over the end of a line
:::

:::note{id=n-reading-accept section=reading depth=detail status=pending}
Acceptance scenarios for the top three, as the input wrote them:

- **Selection row.** At 1440, every word of the selected line and the lines above and below stays visible; Esc removes the row and keeps the selection.
- **Source chip.** A claim with a code citation and a Slack link shows the first source and "+1"; a press opens the excerpt without scrolling the page.
- **Contents.** At 390 in section 6, pressing the section name opens the numbered list with 6 marked; choosing 9 closes it and lands the heading below the bar.
- **Ask fails.** The margin card says so beside the quoted words, keeps the question text and offers Retry. A toast alone is not enough.
:::

:::note{id=n-reading-refs1 section=reading depth=detail status=pending}
Best in class: layout, contents, folding, selection, sources. `mobbin` = screen viewed, `fetched` = page fetched, `snippet` = search result only.

| For | Product | What it does | Source |
|---|---|---|---|
| Layout | Tufte CSS | Three widths only; margin content behind a toggle on small screens; headings stop at h3 | [Tufte CSS](https://edwardtufte.github.io/tufte-css/) `fetched` |
| Layout | Gwern | Sidenotes laid out at runtime to avoid overlap; long ones partly collapsed | [Gwern](https://gwern.net/sidenote) `fetched` |
| Layout, state | incident.io | Centred text, status pill by the title, tick minimap on the right edge | [Mobbin](https://mobbin.com/screens/f27150cd-5e29-4c24-8612-0ef4db267fdd) `mobbin` |
| Type | Medium iOS, Atoms | About 40 characters a line on a phone, meta on one quiet line | [Medium](https://mobbin.com/screens/a7822048-31b1-43de-b57f-cf6b10e01924), [Atoms](https://mobbin.com/screens/240fb9aa-e3e6-4a45-8a21-640462917329) `mobbin` |
| Contents | Productboard, folk, Headway | Ticks at the right edge; one collapsed row under the title; one icon in the top bar | [Productboard](https://mobbin.com/screens/153f886a-c1c3-4e59-850a-7ed7c61182d3), [folk](https://mobbin.com/screens/3cc0b73d-f97b-4d94-9729-e5416e4d1549), [Headway](https://mobbin.com/screens/429adfc3-b185-499a-bc72-1c9ba0d36fce) `mobbin` |
| Contents | Mintlify | Page actions can move into the contents column; Copy page and Open in Claude | [Mintlify](https://www.mintlify.com/docs/ai/contextual-menu) `fetched` |
| Folding | Microsoft Loop | First lines show, then "Show more lines" inside the block | [Mobbin](https://mobbin.com/screens/62c41127-a54c-49c0-9cee-c4f931ef8e8c) `mobbin` |
| Folding | Distill | Details on demand; warns that interactivity often goes unused | [Distill](https://distill.pub/2020/communicating-with-interactive-articles/) `fetched` |
| Folding | Notion toggles | No default-open setting: a weakness to beat | [Help](https://www.notion.com/help/writing-and-editing-basics) `fetched` |
| Selection | Canva Docs | One pill above the selection, "Ask Canva" first | [Mobbin](https://mobbin.com/screens/7b5e3beb-9ff1-46ce-9741-0b17a4afd629) `mobbin` |
| Selection, sources | Perplexity | "Check sources" for the selected span; chips name the publisher; popover with excerpt | [Teardown](https://aiuxplayground.com/teardowns/perplexity/citations) `fetched`, third party |
| Selection | Readwise Ghostreader | Selecting 1 to 3 words slides up Define, Lookup, Translate | [Docs](https://docs.readwise.io/reader/docs/faqs/ghostreader) `fetched` |
| Selection | Notion | Select, Comment, or Cmd/Ctrl+Shift+M; a Minimal comments mode | [Help](https://www.notion.com/help/comments-mentions-and-reminders) `fetched` |
| Sources | Gemini Notebook, ChatGPT research | Numbered or domain chips inline, sources list beside | [Gemini](https://mobbin.com/screens/e5ced159-147b-4772-bb7b-78d83dba09ef), [ChatGPT](https://mobbin.com/screens/73833b79-1dd5-4354-8fc4-a2e99c33a75e) `mobbin` |
| Sources | Grammarly Citation Finder | Excerpt opens under the claim; "Claims cited 0/1" | [Mobbin](https://mobbin.com/screens/5b3ad81a-9ff1-47cc-a27b-b78a1c301093) `mobbin` |
:::

:::note{id=n-reading-refs2 section=reading depth=detail status=pending}
Best in class: undo, loading, library, first doc, keyboard.

| For | Product | What it does | Source |
|---|---|---|---|
| Undo | Sonner-style guidance | About 10s for a toast with an action; a keyboard route; never the only way to reverse | [shadcn.io Sonner](https://www.shadcn.io/ui/ui-sdk/sonner) `snippet` |
| Undo | marmelab admin kit | Hold the write until the undo window ends | [marmelab](https://marmelab.com/shadcn-admin-kit/docs/notification/) `snippet` |
| Undo | Subframe | Undo and Redo first-class on the shortcut sheet | [Mobbin](https://mobbin.com/screens/4f9b8ef8-e518-4702-accf-311b0bb3bafb) `mobbin` |
| Loading, first doc | Slite | Says what it is reading, line by line; the first doc is the onboarding | [Mobbin](https://mobbin.com/screens/07f88f48-e5b6-4581-bd6a-fd99bcea67b2) `mobbin` |
| Empty | Grammarly Docs | "Nothing here yet", one sentence, two actions | [Mobbin](https://mobbin.com/screens/2e2daf15-97ce-49e1-8834-dfa45fa5e5c6) `mobbin` |
| Library | Notion, Sketch | One table with Recents, Favorites, Shared; an empty list says where documents come from | [Notion](https://mobbin.com/screens/efba4a5c-d108-4388-9210-12a819599453), [Sketch](https://mobbin.com/screens/4574f9b6-e17f-4b0e-8a8a-b4ed23e77339) `mobbin` |
| Library, keyboard | Readwise Reader | "Fully keyboard shortcut driven"; `?` opens the reference; Cmd/Ctrl+K palette | [Docs](https://docs.readwise.io/reader/docs/faqs/navigation) `fetched` |
| First doc | Stripe docs | The page opens with how an agent should use it | [Stripe](https://docs.stripe.com/keys) `fetched` |
| Keyboard | GitBook Assistant | Cmd/Ctrl+I opens the assistant, Cmd/Ctrl+K asks or searches with the page as context | [GitBook](https://gitbook.com/docs/publishing-documentation/gitbook-ai-assistant) `fetched` |
| Keyboard | iA Writer, Fabric | One key for focus; a shortcut sheet | [iA Writer](https://ia.net/writer/support/editor/focus-mode) `fetched`, [Fabric](https://mobbin.com/screens/2442e0fe-b8d6-40cf-b70e-417b1b72f117) `mobbin` |
:::

:::summary{id=sum-visual section=visual depth=summary status=pending}
One idea runs through the best references: the prose points at the drawing. Doctopus marks a quote on hover, but it stops at text. And the playback chrome (strip, solid Play, boxed arrows, dots) outweighs the drawings it serves.
:::

:::figure{id=fig-flow-1440 section=visual depth=detail src=assets/1a0529b978d0aced.png alt="A flow record at 1440: small boxes and arrows in the top half of a large frame, then a grey 8 STEPS strip, a solid Play button, two boxed arrows, a dot row and a List view link" caption="Flow today at 1440 (observed): labels near 9px, about 55% of the frame empty, Play is the heaviest thing on the page" status=pending}
40,12,Labels near 9px
35,40,Frame about 55% empty
5,72,Solid Play outweighs the drawing
4,84,The step list is hidden behind List view
:::

:::figure{id=fig-flow-390 section=visual depth=detail src=assets/d2166c1df719c9ce.png alt="The same flow at 390 wide: the whole drawing scaled so small no label can be read, with a Changed since 15:18 panel covering the lower part" caption="Flow today at 390 (observed): no label can be read. The panel over the lower part is a bug, listed below" status=pending}
50,10,Whole drawing scaled to the column
50,75,Changed since panel stuck over the capture
:::

:::note{id=n-visual-table section=visual depth=summary status=pending}
Each kind already has a proposal on the live page. This is what the benchmark adds on top; nothing here replaces an approved proposal.

| Kind | Today (observed) | Proposal already covers | Benchmark adds | Effort |
|---|---|---|---|---|
| Flow | Labels near 9px; unreadable at 390; chrome heavier than the drawing | Words when they fit, numbered chips when not | The step list is the playback: numbered rows under the drawing, Play as a text control, frame fits; under 700px the list leads | M |
| Code | Real highlighting, marked line; 44px header on a one-line command; long line clipped | Path as title, no header on short snippets, wide breakout, wrap for shell | Code mentions: a phrase in the prose marks its lines and dims the rest | M |
| Chart | Two ticks, direct labels, dashed compare outline. Honest and calm | Round ticks, a snapping readout in a fixed line | Lock the readout, then ask: the pinned line is selectable text; one optional reference line | M |
| Mock | Phone bezel about 75% empty; the caption has to say what to press | A data path pane that stays in view | A beacon on the next control (pulses twice, then rests) and a bezel that fits its content | S to M |
| Table | Hairline rows, no box: better than Plane. At 390 the third column is cut mid-word | Fit to content, sticky first column, edge fade | A number column can draw a slim bar behind each figure. No heatmap | S to M |
| Schema | The most readable diff of any reference. Added and changed rows share one grey; Notes cut at 390 | Three distinct marks, unchanged table as one line | A key is a link: "FK → orders.id" scrolls to and flashes that column (`predicted`, not rendered) | S |
| Timeline | Calm rail; a one-day and a two-day gap look the same | Whole row opens, today tick | Say the gap: "2 days" on the rail between rows; no proportional spacing | S |
| Sequence | Clean at 1440; the 390 list leaks "Note over Server" with a stray colon | Message numbers | Labelled brackets for alt and loop; fix the note row | S, M with brackets |
| Options | Boxed with a grey header: the one place the page looks generic | - | Give it the pipe table's hairline skin (observed only, outside the input's area) | S |
:::

:::note{id=n-visual-rank section=visual depth=detail status=pending}
The input's own order:

1. Flow: the step list is the playback. Fixes the most visibly broken record and removes the heaviest chrome. M
2. Code mentions. The cheapest proof of "prose points at the drawing". M
3. Chart: lock the readout, then ask. No reference product lets you comment on a data point in a doc. M
4. Mock: beacon and fitted frame. Removes instruction text, in line with implied UI. S to M
5. Table: a number column draws a slim bar. S to M

Then: schema key links (S), timeline gap labels (S), sequence brackets (M).
:::

:::note{id=n-visual-trends section=visual depth=detail status=pending}
- **Fit:** a numbered key as the phone fallback; fixed readouts over floating tooltips; prose linked to figure parts.
- **Skip:** sticky scrollytelling (one view is a ruling); canvas chrome such as minimaps and zoom bars; icon and pastel colour modes and dark glossy code panels (both break the two-meaning-colour rule).
- **The moment to remember:** touch a phrase and watch the line of code, the hop or the bar answer. The input asks for a critic to judge this, not its author.
:::

:::note{id=n-visual-refs section=visual depth=detail status=pending}
Best in class, all seen 2026-12-09.

| For | Product | What it does | Source |
|---|---|---|---|
| Prose points at drawing | Ciechanowski, Code Hike | A colour-coded word names a part; a phrase links to code lines | [Ciechanowski](https://ciechanow.ski/mechanical-watch/), [Code Hike](https://codehike.org/docs/layouts/scrollycoding) |
| Flow, chart | Datawrapper | Annotations become a numbered key under the chart on mobile | [Datawrapper](https://www.datawrapper.de/academy/how-to-create-text-annotations) |
| Flow, mock | WRITER, Gumloop | A run log with the canvas, one row per step | [WRITER](https://mobbin.com/screens/2368f17d-4fcc-4590-912d-08cb39245dab), [Gumloop](https://mobbin.com/screens/224b7136-c3ff-4d7a-8a88-c76591716761) |
| Flow | AirOps | A "Step N" chip on every node | [Mobbin](https://mobbin.com/screens/4834f2ed-49f1-4015-bec7-e47ba07c922a) |
| Sequence | Eraser, Swimlanes.io | autoNumber, activation bars, loop / alt / opt / par blocks; rich text in labels | [Eraser](https://docs.eraser.io/docs/syntax-2), [Swimlanes](https://swimlanes.io/) |
| Timeline | Linear changelog, Temporal | The date stands alone and groups; a Compact view groups raw events | [Linear](https://linear.app/changelog), [Temporal](https://docs.temporal.io/web-ui) |
| Chart | Observable Plot | Only the nearest point renders; a click locks it so the text can be selected | [Plot pointer](https://raw.githubusercontent.com/observablehq/plot/main/docs/interactions/pointer.md) |
| Chart | Linktree, The Pudding | Dashed reference lines labelled at the right edge; on a phone replace hover with fixed text | [Linktree](https://mobbin.com/screens/a3c353b2-54c2-4451-88f3-d3fe328bae27), [The Pudding](https://pudding.cool/process/responsive-scrollytelling/) |
| Chart | Notion, to beat | Needs a database; hover labels only; no annotations mentioned | [Help](https://www.notion.com/help/charts) |
| Table | Datawrapper | Bar, heatmap and mini line columns in cells; sticky first column | [Datawrapper tables](https://www.datawrapper.de/tables) |
| Table | Plane, Productboard, to beat | Boxed grid with a grey header | [Plane](https://mobbin.com/screens/8f57d90e-2bc1-450a-a670-c26de50fb02c), [Productboard](https://mobbin.com/screens/20359f90-5379-48d4-8069-26848c0b5d1d) |
| Code | Shiki, Mintlify | Focus, word and diff marks as comments in the source; title, highlight, expandable, tabbed groups | [Shiki](https://shiki.style/packages/transformers), [Mintlify](https://www.mintlify.com/docs/create/code) |
| Code | Cohere, fal | Language tabs flush on the block | [Cohere](https://mobbin.com/screens/05a4c027-824e-4426-a2ef-2dfb4c311721), [fal](https://mobbin.com/screens/f5760b25-bcc4-4ea4-a6e4-ae5561275a3d) |
| Code | Notion, to beat | Language, wrap, copy, caption, nothing else documented | [Help](https://www.notion.com/help/code-blocks) |
| Schema | Supabase, Twenty, Vercel | One glyph per column with a legend; "N fields" to open the rest; FK lines land on the exact row | [Supabase](https://mobbin.com/screens/c85a4e1b-6afe-431f-843f-fa561d034234), [Twenty](https://mobbin.com/screens/5cef3d3f-8af5-4353-9da9-e2d955a6ebb1), [Vercel](https://mobbin.com/screens/817a3207-0185-423e-9313-37472ef382f9) |
| Schema | dbdiagram | Collapsible table groups and a version compare | [dbdiagram](https://dbdiagram.io/home) |
| Mock | Arcade, Navattic | A hotspot on the thing to press; a pulsing beacon and "1 of 7, Next" | [Arcade](https://mobbin.com/screens/155798ab-23e8-4662-9854-32fe21adc33d), [Navattic](https://mobbin.com/screens/6b715e33-1c01-449b-ae1e-94d292809a91) |
:::

:::summary{id=sum-team section=team depth=summary status=pending}
The loudest praise (plain files you own, offline, docs reviewed like code, sourced AI) is already won. The team gap is staleness. Pick: a "refresh and verify" pass, where the agent re-checks every ticket, PR and cited line and the author stamps "verified until". The input's confidence: medium-high.
:::

:::options{id=o-team section=team depth=detail chosen=B caption="What to build first for company use. Flips to the decision sweep alone if docs are read for a week and never again" status=pending}
criteria: who it helps | reuses | effort
A | Do nothing: ticket status typed by hand, no verified-by, no expiry | nobody new | - | none
B | Refresh pass, then verified-until | a second reader who must trust the page | ticket chips, owner, cite drift, library Needs attention | M + M
C | Transclusion first: doc refs and record copies with a drift hash | one author | the cited-code drift hash | M
:::

:::note{id=n-team-rule section=team depth=detail tone=info status=pending}
One rule holds for every integration: Docto makes no network call and the page allows no frame. So every "live" feature becomes: **the agent fetches, Docto stores the result with a date, the page shows the date.** "Done, checked 9 Dec" beats a chip that silently went stale.
:::

:::flow{id=f-refresh section=team depth=detail caption="The refresh and verify pass: one mechanism shared by ticket chips, verified-until and dated Figma stills" status=pending}
```flow
flowchart LR
A[Author asks for a refresh] -->|agent reads each ticket, PR and cited line through its own connectors| B[Agent]
B -->|writes status and a refs-checked date| C[Record chip]
C -->|reads In review, checked 9 Dec| D{Check older than N days?}
D -->|yes: quiet amber, check warns refs-stale| B
D -->|no| E[Author reads what moved]
E -->|a person stamps, never the agent| F[Verified until]
```
:::

:::note{id=n-team-rank section=team depth=summary status=pending}
| Rank | Build | Why this rank | Effort |
|---|---|---|---|
| 1 | **Refresh pass**: agent updates ticket and PR status, `refs-checked` date on the chip, `refs-stale` lint | Answers the most-sold team feature without breaking no-network | M |
| 2 | **Verified-until**: `verified_by`, `review_by`, a line under the title, library flag, auto "needs re-verify" | The one staleness fix people praise | M |
| 3 | **Decisions-since sweep** (skill text only) | Blake's own stated need; cheapest | S |
| 4 | **Announce to Slack** (skill) plus `og:` tags | Replaces unfurls and notifications in one step | S |
| 5 | **`doc:` refs and record transclusion** with a drift hash | The most-liked wish in the Obsidian data | M |
| 6 | **Figma frame as a dated figure** | Design context without a frame; same refresh pass | S to M |
| 7 | **Export**: `share --zip`, plain Markdown out, template from a doc | No lock-in is the loudest praise; closes the last holes | S |

Ranks 1, 2 and 6 share one mechanism. Build it once in rank 1.
:::

:::note{id=n-team-loved section=team depth=detail status=pending}
The 15 loved or wished-for features. `[v]` = fetched and checked, `[u]` = search snippet only. Hacker News shows points per story, not per comment.

| # | Feature | Best at it | Has it | Evidence | Do |
|---|---|---|---|---|---|
| 1 | Plain files you own | Obsidian | yes | [HN 23324598](https://news.ycombinator.com/item?id=23324598) 1,087 pts, [HN 43378239](https://news.ycombinator.com/item?id=43378239) 1,952 pts, [HN 40832146](https://news.ycombinator.com/item?id=40832146) 551 pts `[v]` | Say it on the share README |
| 2 | Works offline | Obsidian; Notion since Aug 2025 | yes, for reading | [Notion release](https://www.notion.com/releases/2025-08-19) `[v]` | Nothing |
| 3 | Owner, verified-until, flagged when stale | Guru; Notion wikis | partial | [HN 30371723](https://news.ycombinator.com/item?id=30371723) 187 pts, [HN 28670838](https://news.ycombinator.com/item?id=28670838) 165 pts, [Guru](https://help.getguru.com/docs/verifying-and-unverifying-cards), [Notion](https://www.notion.com/help/wikis-and-verified-pages) `[v]` | Rank 2 |
| 4 | Links that show current status | Notion previews, Coda, Confluence | partial | [Notion previews](https://www.notion.com/help/link-previews), [synced databases](https://www.notion.com/help/synced-databases) `[v]`; r/Notion thread `[u]` | Rank 1 |
| 5 | Docs beside the code, reviewed like a merge request | Git plus Markdown; nobody sells it well | yes | HN 40832146, HN 30371723 `[v]` | Already the product. Lead with it |
| 6 | Search that finds the page | Nobody praised | partial | [HN 28597895](https://news.ycombinator.com/item?id=28597895) 176 pts `[v]` | Keep search and filters in the address; tag filter. S |
| 7 | A decision log | ADRs in git | yes | HN 30371723 `[v]`. External evidence is thin | Rank 3 |
| 8 | Reuse one block in many places | Roam, Obsidian, Notion | no | [Obsidian forum](https://forum.obsidian.md/c/feature-requests/8/l/top?period=all) 1,082 and 569 likes `[v]` | Rank 5 |
| 9 | Typed objects with fields | Tana, Notion databases, Obsidian Bases | yes for records, no for table views | Obsidian Bases 695 pts on HN, forum 801 and 823 likes `[v]`; Tana `[u]` | Not now |
| 10 | Templates | Notion, Linear | partial | [Linear docs](https://linear.app/docs/documents), Obsidian forum 371 likes `[v]` | `docto new --from`. S |
| 11 | History, diff, a draft before live | Google Docs, Almanac | yes | HN 40832146, [HN 39682183](https://news.ycombinator.com/item?id=39682183) 168 pts `[v]` | See [Comments and review](#n-comments-table) |
| 12 | Permissions, SSO, a public link | Notion, Outline | no, by ruling | [Outline](https://github.com/outline/outline/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc), [Docmost](https://github.com/docmost/docmost/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc) `[v]` order, counts not readable | Do not build |
| 13 | Who read it, sign-off, subscribe | Almanac, Linear | no | Almanac `[u]`; Linear `[v]` | Rank 4; no read receipts |
| 14 | AI you can trust: sourced, local, checked | Nobody yet | yes | HN 39682183, [StagBane](https://stagbane.com/blog/stale-confluence-pages-rovo-readiness/) (vendor blog) `[v]` | This is the pitch |
| 15 | The doc tool talks to other tools | Notion MCP, Coda | yes, inverted | Notion release 2025-08-19 `[v]`; Coda `[u]` | Nothing in Docto touches a provider. Keep it so |
:::

:::note{id=n-team-more section=team depth=detail status=pending}
Integration detail the ranking leans on:

- **Slack.** Slack unfurls by crawling OpenGraph tags ([Slack docs](https://docs.slack.dev/messaging/unfurling-links-in-messages/)); the page has a description but no `og:` tags. Better: the agent posts title, status, latest decision and the link through the author's own Slack connector.
- **Figma.** A live embed needs a frame, which the page forbids. The agent adds a `figure` with the link and a capture date; the refresh pass flags "design changed since".
- **Verification.** Only a person confirming counts as verified; an edit date does not. An agent may not set it, the same rule as approve.
- **Decline:** table views over records, permissions and SSO, read receipts.
:::

:::risk{id=r-team-hearsay section=team depth=detail status=pending}
An agent-written ticket status is hearsay. Keep it as metadata with a date and a link; never let it flip a record to approved.
:::

:::risk{id=r-team-bias section=team depth=detail status=pending}
The evidence leans on Hacker News, whose readers are engineers who like files and git. Reddit, G2 and Capterra were blocked, so PM and non-technical voices are missing.
:::

:::summary{id=sum-decisions section=decisions depth=summary status=pending}
One conflict is settled: Blake kept "Go ahead first" over the research's risk-sized gate. Two decisions are open for Blake: what voids an approval, and whether a static shared page offers Ask. Eight smaller disagreements between the inputs are in the table.
:::

:::decision{id=dec-go-ahead section=decisions depth=detail date=2026-12-09 decided_by=Blake state=made source=verbal status=pending}
Go ahead first, on every recording. The walk turn is read-only: the agent says what it noticed and what it would change, he says yep or corrects, then the changes are written as pending records.
:::

:::evidence{id=e-go-ahead section=decisions depth=detail for=dec-go-ahead src=docs/briefs/u5-recording-reply.md status=pending}
Blake, quoted in the U5 brief: "based on the recording, these are the things I noticed and this is what I am probably going to change. Just text." Then he says yep or corrects; then changes.
:::

:::options{id=o-gate section=decisions depth=detail chosen=B caption="The confirm gate after a recording" status=pending}
criteria: confirms for a typo fix | where it stands
A | Edit in the reading turn, then Keep all | 1 | the code at research time (runner.ts:116)
B | Go ahead on every recording, then Keep all | 2 | Blake's ruling, U5 brief | decision=dec-go-ahead
C | One gate sized by risk | 1, or 2 when the plan is risky | recommended by the research, not taken
:::

:::conflict{id=x-gate section=decisions depth=detail between=c-risk-gate,dec-go-ahead status=pending resolved=resolved note="Kept Blake's ruling. The research's other points survive inside it: the plan opens in full, one question when unsure, Done rows that jump."}
The research calls Go ahead then Keep all a double confirm for a typo fix. Blake wants to read the plan in plain words before anything changes.
:::

:::note{id=n-void-facts section=decisions depth=detail status=pending}
**Open decision 1: what voids an approval.** What is known:

- The comments research asks for GitHub's Viewed rule: any later edit puts the record back in the queue as "Changed since approved". It did not see whether this happens today.
- The CLI and the agent skill already say a change to what an approved record says sends it back to pending (`docto set --help`, skills/doctopus/SKILL.md).
- The loved-features research found that filing fields such as `ticket-status` do not un-approve (`src/cli.ts:101`), and its refresh pass depends on that. Whether MCP treats it the same way was not traced.
:::

:::options{id=o-void section=decisions depth=detail caption="What voids an approval. Not chosen: this is a lifecycle rule for Blake, not a UI choice" status=pending}
criteria: an approval means | refresh pass stays safe
A | Do nothing: the rule lives in the CLI; the page shows no Changed since approved | approved once, at some point | yes
B | Any edit voids the approval | exactly this record as it is now | no: a nightly status refresh would un-approve records
C | An edit to what the record says voids it; sources and filing fields do not | these words | yes
:::

:::note{id=n-ask-facts section=decisions depth=detail status=pending}
**Open decision 2: Ask on a static shared page.** PRODUCT.md says the reader's selection is the interface for asking, but the reader page offers only Comment. A static page has no key and no server.
:::

:::options{id=o-static-ask section=decisions depth=detail caption="Ask on a static shared page. Not chosen: for Blake" status=pending}
criteria: needs a server or key | reader gets
A | Do nothing: Comment only on shared pages | no | a comment the author answers later
B | Ask is on the row and is filed as a Not covered job for the author's agent | no | the Ask verb, an answer later
C | Ask answers live on the shared page | yes: against the no-hosting ruling | an answer in place
:::

:::note{id=n-disagree section=decisions depth=summary status=pending}
Where the inputs disagree with each other or with a ruling. "Call" is this doc's suggestion unless it says ruled.

| # | Topic | One side | Other side | Call |
|---|---|---|---|---|
| 1 | Confirm gate | Recording research: gate sized by risk | Blake: Go ahead first | Ruled. [Decision](#dec-go-ahead) |
| 2 | Where undo lives | Comments: the toast, for the last change only | Reading: Cmd/Ctrl+Z as standing undo plus a menu entry. Recording: "Undo these N" per reply | Not exclusive, but three scopes. Settle one undo model before building any |
| 3 | What a reader can do on a selection | Comments research (observed): comment or ask "Simpler" | Reading research (observed): Comment only | A fact in dispute. Re-walk the reader page before building the verb row |
| 4 | The "Changed since" box | Recording: part of a strong what-changed set | Comments: a dead end; fold it into History. Visual: it sat over every 390 capture | Fix the 390 bug now; fold into History with pick 1 |
| 5 | History and diff: has it? | Loved features: yes (git change log, checkpoints, pending state) | Comments: the page shows no before and after | Both true. The data exists; the page does not show it. Supports effort M for pick 1 |
| 6 | Pressing a count | Reading: the count is a stepper, no list to open first | Comments: the count opens a triage panel with tabs | Open. The panel's triage is rated better than Notion's, so it should stay reachable |
| 7 | Showing keys | Reading: every palette item shows its key | Implied UI ruling: no hint text; comments research drops the "Keys:" line | Keys inside the Cmd/Ctrl+K palette only, never as a standing line. Needs Blake's word |
| 8 | Contents below 1440 | Reading research: crumb only from 1100 to 1439 (from a repo doc, not re-verified) | Commit 6bb70f2 (U6): contents toggle always visible, folded by default under 1280, opens as an overlay | The research may predate U6. Re-check before building the crumb pick |
| 9 | Refresh against approval | Loved features: the agent refreshes ticket status on approved records | Comments: any edit voids an approval | [Open decision 1](#o-void) |
:::

:::note{id=n-open-checks section=decisions depth=detail status=pending}
Checks the inputs ask for before building:

- Confirm in code whether an approved record keeps its approval after an edit made in the page, and how an outdated comment renders. Neither was seen.
- Walk a real recording end to end at 390 and 1440. Everything about the pill and card is from code.
- Count how often the agent misreads across saved walkthroughs before building ask-when-unsure.
- Confirm browser support for `hidden="until-found"` before the partial-collapse pick.
- Inspect the library page before the library pick.
- Hosting and permissions stay closed unless Blake reopens them.
:::

:::summary{id=sum-bugs section=bugs depth=summary status=pending}
Five bugs turned up while benchmarking. Two break the implied-UI ruling today. Two are not confirmed and need a second look.
:::

:::note{id=n-bugs section=bugs depth=summary status=pending}
| # | Bug | Where | Seen in | Confidence |
|---|---|---|---|---|
| 1 | Hint lines in the comments panel: "Keys: j next, k previous." and "Ctrl or Cmd + Enter sends" | Author, 1440 | Comments research, section 2; [figure](#fig-comments-list) | Observed. Breaks implied UI |
| 2 | A boxed "Last change: sign off 1 record. Undo last change" bar sits over content right after page load | Author, 1440. Also reported on the reader page in the brief for this doc; no input shows that | Reading research, section 8; [figure](#fig-undo-box) | Observed on author. The researcher could not rule out that it predates the visit |
| 3 | The "Changed since 15:18" panel sits over the lower part of the page at 390 and could not be dismissed | 390 | Visual and recording research; [figure](#fig-flow-390) | Observed. Another session was editing the doc at the time |
| 4 | Reference figures render as blank grey boxes at 1440; the same image shows at 390 | 1440 | Visual research; [figure](#fig-blank) | Not confirmed. Possibly lazy loading in an element capture |
| 5 | The reader page shows no source row where the author page shows "1 source" | Reader, 1440 | Reading research, section 6; [claim](#c-source-gap) | Observed. May be a stale build |
:::

:::figure{id=fig-undo-box section=bugs depth=detail src=assets/0ba494a0a6cb12a1.jpg alt="Author page at 1440 just after load with a boxed bar at the foot reading Last change: sign off 1 record (in the browser), with an Undo last change button, covering a table" caption="Bug 2 (observed, author, 1440): the last-change bar over a table with no fresh action" status=pending}
33,94,Boxed bar covers the table
:::

:::figure{id=fig-blank section=bugs depth=detail src=assets/a1bbfaf11ee68a6d.png alt="The chart section captured at 1440: a chart, an options table, then a tall blank grey box where a reference figure should be, captioned Reference: Linktree" caption="Bug 4 (not confirmed): the reference figure is a blank grey box at 1440" status=pending}
50,60,Blank where the reference image should be
:::

:::note{id=n-bugs-small section=bugs depth=detail status=pending}
Smaller flaws the inputs noted in passing:

- A folded claim's preview cuts mid-word ("Notion's Merm") and its label is a word count.
- At 390 the sequence note row reads "Note over Server" then ": build context..." with a stray colon.
- At 390 a table's third column is cut mid-word with nothing to say more is there; the schema's Notes column is cut off.
- At 390 the octopus sits over the end of a text line.
- Docs behind code: PLAN lists three ref kinds and the code has a fourth (`ticket`); PRODUCT.md still says "33 tests", "No sharing" and names lenses.
:::
