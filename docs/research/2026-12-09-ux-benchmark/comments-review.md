# UX benchmark: comments, suggestions, diff and review, approval, history and undo (2026-12-09)

Scope: external benchmark only. Nothing built, no source edited. Recommendations are for Blake to approve.

## How this was checked

- **Doctopus, observed:** author page `127.0.0.1:4820` at 1440 and reader page `:4821` at 390, this session. Screenshots in `docs/research/2026-12-09-ux-benchmark/shots/` (`comments-author-1440-list.png`, `-margin.png`, `-changes.png`, `comments-reader.png`). Clicks were limited to opening the comments list, the Menu, History and Changes. Nothing was sent, resolved, approved or undone.
- **Limits:** the browser was shared with another session that scrolled, resized to 390 and opened menus mid-walk, so the walk is partial: the "1 to review" queue, a pending record, the open margin card, hover states, dark mode and the reader at 1440 were **not seen**. Code was **not traced** (the role guard blocks shell search), so claims about `recordHash` and the 5 undo copies come from `docs/research/2026-12-07-notion-pain-points.md`, not from this session.
- **External:** Mobbin screens (viewed as images) and vendor help pages fetched today. Items marked *snippet* were seen only in a search result. No user evidence beyond Blake's own walkthrough quotes in `docs/briefs/u6-use-the-page.md`; every gap below is `observed` plus `predicted`, not measured.
- **Rulings applied:** implied UI (no visible edit chrome, no hint text), simple by default (one view, detail folds out in place), writer deletes own comment only.

---

## 1. Anchored comments in the margin

**Best in class**
- **Google Docs:** the card sits level with its anchor and the active card slides to the anchor; a suggestion and a comment share one card shape. [Help: suggest edits](https://support.google.com/docs/answer/6033474?hl=en)
- **Notion:** thread floats in the right gutter beside the highlighted phrase; resolve is a check that shows on hover, reply field at the foot of the open thread only. [Mobbin: Notion margin thread](https://mobbin.com/screens/8b8ab65e-65fe-404a-8a35-53cef6673d17?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Zoom Docs:** the open card repeats the quoted text above the first comment, so the reader never asks "what am I replying to". [Mobbin: Zoom Docs](https://mobbin.com/screens/a9eb1f56-bae1-4d2a-b3ed-19d94cc51c56?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Hypothesis:** stores quote plus prefix and suffix, re-finds the text by fuzzy search after an edit, and keeps what it cannot place in an Orphans tab instead of dropping it. [Fuzzy anchoring](https://web.hypothes.is/blog/fuzzy-anchoring/), [Orphans](https://web.hypothes.is/blog/showing-orphaned-annotations) (*snippets*)

**Doctopus today (observed):** amber underline on the phrase with a dot after the word; one-line cards in the right margin level with the record (name, age, first words); a card with no text says its ask ("Asked for simpler wording"); a drawing folds its cards to "4 comments"; at 390 the cards sit under the record, truncated. This is already level with Notion and calmer than Google Docs.

**Gap:** what happens to a card when its record is rewritten. The agent rewrites records often, which is the case Hypothesis measured as common (about a fifth to a quarter of highlights lost their anchor in a 2015 study, *snippet*). Not seen this session how an outdated comment renders.

**Recommend (S):** Hypothesis-style quote anchoring with a visible fallback. Keep quote plus a few words either side; after an edit re-find it; if it is gone, the card stays on the record, shows its original quote struck through, and counts under its own "Text changed" filter in the list. A comment never silently loses its target.

---

## 2. Comment list, triage and resolve

**Best in class**
- **Figma:** sort by unread, "Only your threads", mark as unread, and resolving moves on to the next comment. [Help: comments](https://help.figma.com/hc/en-us/articles/360041547593) (*snippet*)
- **Linear:** resolve from the check icon, or resolve by sending the reply with Cmd+Opt+Enter; resolving the first comment collapses the thread. [Docs](https://linear.app/docs/documents), [changelog](https://linear.app/changelog/2023-12-06-editor-improvements) (*snippet for the shortcut*)
- **Slite:** three plain tabs (Open, Unread, Resolved) and one compose row. [Mobbin: Slite](https://mobbin.com/screens/b3d6b57e-6d49-4ec3-b3ab-5e75ed439f70?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Productboard:** quote on each row, sort by newest thread, oldest thread or newest comment. [Mobbin: Productboard](https://mobbin.com/screens/38fcfb5b-d083-4947-b958-22649ad20034?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

**Doctopus today (observed, `comments-author-1440-list.png`):** "6 open" in the bar opens a right panel: Next unresolved, tabs Needs action (6) / FYI (1) / Resolved (0) / All (7), Mine, section filter, order, the line "Keys: j next, k previous.", an Import comments block above the first comment, then cards. A card shows a "Your name" field, a reply box, Send, "Ctrl or Cmd + Enter sends", Resolve and Mark FYI, all open at rest. The outline carries per-section counts.

**Gap:** the triage model (needs action vs FYI, next unresolved, j and k) is better than Notion's. The panel is not calm: a form is open on every card, two hint lines break the implied-UI ruling, and Import sits between the filters and the work. There is no "new since I last looked".

**Recommend (S):** cards read-only at rest; the reply field appears only on the card that is open (click, Enter or j/k). Name asked once and remembered. Resolve and FYI show on the open card only. Add Linear's "send and resolve" key and Figma's advance-to-next after resolve. Drop both hint lines; move Import into the Menu. Add an unread dot from a last-seen stamp kept in local storage.

---

## 3. Suggestions (a proposed replacement, not a remark)

**Best in class**
- **Google Docs:** inserted text in a colour, deleted text struck, one card per change with Accept and Reject, and a preview of the doc with all accepted or all rejected before deciding. [Help](https://support.google.com/docs/answer/6033474?hl=en)
- **Grammarly docs:** the card states the change in words, `Replaced: "old" with "new"`, with Accept and Reject and a reply row under it. [Mobbin: Grammarly](https://mobbin.com/screens/3f995d5f-e1f2-4e7e-8918-80a759e497c7?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **GitHub suggestion blocks:** a comment carries the exact replacement; the author applies one or a batch as a single commit, and the suggester is credited. [Docs](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/incorporating-feedback-in-your-pull-request)
- **Notion:** suggestions sit at the side, tick or cross on hover, replies under the suggestion; limited to text, to-do, heading and list blocks and no accept-all is documented. [Help](https://www.notion.com/help/suggested-edits). This is the weakest of the four and easy to beat.
- **Langdock canvas (AI edit):** old sentence in red, new in green, one tick and one cross right after the change. [Mobbin: Langdock](https://mobbin.com/screens/879416cc-ee0b-42c9-999b-3f829c041b12?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

**Doctopus today (observed):** a reader can comment or ask "Simpler" on a phrase. The ask is a request with no proposed words; the card says "Asked for simpler wording". No reader-written replacement and no agent answer shown as old against new was visible on this page. The branch is named for suggest work; its code was not read.

**Gap:** the reader says what they want, never what it should say, and the agent's answer is not tied back to the ask as a before and after. The author has to compare by memory.

**Recommend (M):** one suggestion object, the same for a reader and the agent: quote plus replacement. In the record it renders as the old words struck and the new words after them, each with a leading mark so it never rests on colour (the schema record already does this with `+ - ~`). The margin card reads `Replace "x" with "y"`. Accept and Reject live on the open card and on keys; on touch they show when the card is open. An agent answer to a "Simpler" ask lands as a suggestion on that same card, so ask and answer are one thread. A suggestion whose quote has changed shows "Text changed" and cannot be accepted blind (Notion calls this stale, *snippet*).

---

## 4. Diff and review of agent edits

**Best in class**
- **VS Code agent review:** "Nothing is permanent until you say so." Keep and Undo on each change, arrows step between changes, Keep All and Undo All for the round. [Docs](https://code.visualstudio.com/learn/foundations/reviewing-and-controlling-agent-changes)
- **Linear version history:** prose diff in place (added tinted, removed struck), a Highlight changes switch and a "1 of 3" stepper. [Mobbin: Linear](https://mobbin.com/screens/6c14e085-9ff5-4e61-9a21-b04f1b0a3433?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Word, Simple Markup:** at rest only a line in the margin marks a changed paragraph; the full markup is one step away. Accept and Move to Next is one action. [Help](https://support.microsoft.com/en-us/office/track-changes-in-word-197ba630-0f5f-4a8e-9a77-3712475e806a)
- **Graphite and GitHub:** after an update, "hide reviewed changes" shows only what moved since your last review; a file marked Viewed is unmarked when it changes. [Graphite versions](https://graphite.com/docs/pull-request-versions), [GitHub review](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/reviewing-proposed-changes-in-a-pull-request)
- **Ferndesk and GitBook (docs, not code):** "Reviewing 1 of 1 change" over an inline prose diff beside the chat that caused it; a change request that filters to changed pages. [Mobbin: Ferndesk](https://mobbin.com/screens/5a0a9d00-4005-41b2-93e7-59ed3bc6a2ab?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp), [Mobbin: GitBook](https://mobbin.com/screens/3ca28996-7b99-4add-af2f-c3ee8a8ceac4?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

**Doctopus today (observed, `comments-author-1440-changes.png`):** Menu, Changes opens a small box, "Changed since 15:18", "Some of these were made outside this page", one row per record with its first line and the tag CHANGED, and Close. No before and after. DESIGN.md gives a pending record a dashed amber rule in the gutter (not seen: nothing was pending in view).

**Gap:** this is the product's core loop (the agent edits, the author approves) and the author cannot see what changed inside a record. Split view, the code-review default, is wrong for a 58ch prose column; every doc-first reference above uses an inline diff.

**Recommend (M for text, L with drawings):** Word's Simple Markup as the rest state plus VS Code's Keep and Undo as the action. At rest a changed record keeps only its gutter rule. Opening it (click the rule, or step to it) shows a word-level inline diff in place: removed words struck, added words marked, each with a `-` or `+`. One quiet stepper where the undo toast sits ("2 of 7", previous, next, Keep, Undo, Keep all). Drawn records (flow, chart, mock) swap Before and After with the segmented control the schema record already has. Rows in the Changes box jump to the record and open its diff, so the box becomes the index, not a dead end.

---

## 5. Approval and sign-off

**Best in class**
- **GitHub:** Viewed per file with a progress count in the header; "If the file changes after you view the file, it will be unmarked as viewed." Comments stay pending until one verdict (Approve, Request changes, Comment). [Docs](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/reviewing-proposed-changes-in-a-pull-request)
- **Maze:** Approve or Request changes sits in the reply row of a block's thread, and approving closes that block's open requests in the same step. [Mobbin: Maze](https://mobbin.com/screens/11300a56-b150-4583-b60e-13770fdc603c?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Word:** Accept and Move to Next; "Accept all changes shown" acts only on what the current filter shows. [Help](https://support.microsoft.com/en-us/office/track-changes-in-word-197ba630-0f5f-4a8e-9a77-3712475e806a)
- **Slite:** a doc-level Verified mark with an expiry next to it. [Mobbin: Slite](https://mobbin.com/screens/b3d6b57e-6d49-4ec3-b3ab-5e75ed439f70?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

**Doctopus today (observed):** each record carries a status ("Not reviewed yet", "Proposed"); an approved one shows "Approved by blakedoyle on 2026-12-09" under its text on the author page and an "Approval" disclosure on the reader page. The Menu says "1 to review" and "90 not signed off". The last sign-off has an Undo toast.

**Gap:** two different jobs share one status. "The agent changed this, look at it" is 1 item. "Nobody has ever signed this" is 90. A count of 90 reads as debt and hides the 1 that matters. Not seen: whether an approved record that is later edited drops its approval.

**Recommend (M):** GitHub's Viewed rule applied to records. An approval remembers the text it approved; any later edit puts the record back in the queue as "Changed since approved" with the diff from section 4. The queue ("N to review") holds only new and changed records, and Keep in the stepper is the sign-off, then it moves to the next. Bulk sign-off acts on what is shown (a section), with the existing Undo toast. "Not signed off" becomes a quiet doc-level fraction, not a to-do.
`needs-decision` for product: whether an edit should always void an approval, or only an edit to the claim text (not to its sources). This is a lifecycle rule, not a UI choice.

---

## 6. History and undo

**Best in class**
- **Linear:** every doc has version history, and an agent or automation edit is saved as its own version to review or restore. [Docs](https://linear.app/docs/documents)
- **VS Code:** each agent response is a checkpoint; Restore returns to it, Fork branches from it. [Docs](https://code.visualstudio.com/learn/foundations/reviewing-and-controlling-agent-changes)
- **Plane and Canva:** version list on the right, the page as it was on the left, one Highlight changes switch, Compare versions, Restore. [Mobbin: Plane](https://mobbin.com/screens/afc55a5a-4236-4f12-859d-9d38a55bd06d?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp), [Mobbin: Canva](https://mobbin.com/screens/6310d866-4fb9-4b78-bcb6-4015b7f332f5?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
- **Google Docs:** named versions and "only show named versions", which turns a noisy autosave list into a short one. [Google blog](https://www.blog.google/products/g-suite/get-same-page-new-google-docs-features-power-team-collaboration) (*snippet*)
- **Notion (the bar to beat):** a flat list of timestamps and one Restore for the whole page; no highlight, no cause, no per-block restore. [Mobbin: Notion](https://mobbin.com/screens/3647446f-f959-4e58-baba-ef7e4f9ab6b0?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)

**Doctopus today (observed):** three separate Menu entries. "Undo last change" plus a toast that names it ("Last change: sign off 1 record (in the browser)"). "History" opens a list of recordings ("Recording, Today, changed 1 record"). "Changes" is the since-15:18 box from section 4. Undo depth is not shown (5 copies per the 12-07 research, not re-checked).

**Gap:** one idea, "what happened to this doc and can I go back", is split across three entries with three different units (last action, recording, time). History knows only recordings, not agent runs, hand edits, sign-offs or edits made outside the page. Nothing restores one record.

**Recommend (M):** one History, a list of checkpoints named by cause, which no competitor above does for prose: "Recording, changed 3 records", "Agent answered 2 asks", "You signed off 5", "Edited outside this page". Picking a row shows the page as it was with the section 4 diff highlighted, and offers Restore for the whole checkpoint or for one record. Undo stays as the toast for the last change only. "Changes" folds into History as its top row ("Since you last looked"). The file is in git, so the list has no 7, 30 or 90 day limit.

---

## Ranked top 5

| # | Pattern | From | Why first | Effort |
|---|---|---|---|---|
| 1 | Word-level inline diff on a changed record, with a Keep / Undo stepper (section 4) | VS Code agent review, Linear, Word Simple Markup | The core loop is "agent edits, author approves" and the author cannot see the edit today | M (L with drawings) |
| 2 | Approval that is voided by a later edit, and a queue of only new and changed records (section 5) | GitHub Viewed, Graphite | Turns "90 not signed off" into "1 to review"; makes an approval mean something | M |
| 3 | Suggestion as one object, `Replace "x" with "y"`, shared by reader and agent, accepted on the card (section 3) | Google Docs, Grammarly, GitHub suggestion blocks | Ties an ask to its answer; beats Notion's block-limited suggestions | M |
| 4 | One History of checkpoints named by cause, with highlight and per-record restore (section 6) | Linear, VS Code checkpoints, Plane | Replaces three Menu entries with one; nobody else names the cause | M |
| 5 | Calm comment list: reply on demand, send-and-resolve, advance to next, no hint lines, Import in the Menu (section 2) | Linear, Figma, Slite | Cheapest; removes two implied-UI breaches seen today | S |

Order note: 1 builds the diff renderer that 2, 3 and 4 reuse, so it goes first even though 5 is cheaper. Section 1's anchor fallback (S) rides with 3.

## For other roles
- **Product:** the `needs-decision` in section 5 (what voids an approval).
- **Visual designer:** the look of struck and added words inside the proof concept (pink and amber are reserved for decided and draft, so the diff needs its own marks), the stepper, and the "Text changed" state of a card.
- **Critic and owning engineer:** 2 and 4 change what an approval and a restore do to stored data.
- **Investigator or QA:** confirm in code whether an approved record keeps its approval after an edit, and how an outdated comment renders. Neither was seen.
