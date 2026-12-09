# Walkthrough gaps 2: comments, folds, mocks, 2026-12-09

Source: Blake's 4:23 recording `wt-20261209T002037-175172` of `showcase.md` in author mode (window 1470 x 695, light), plus his chat message the same day.
Method: whisper transcript joined to the pointer log, frames at each remark (`ffmpeg -ss <s> -i <W>/media.webm -frames:v 1 -vf scale=1200:-2 f-<s>.png`). Code refs are `src/` at `28fdadd`.

Not picked up by anything: the runner skips walkthroughs (S19a scope) and no Monitor listener was running. Blake had to say so, for the third time. Ruling R4 below makes that the next slice.

## Rulings from Blake (chat, 2026-12-09)

- **R4 Walkthroughs are handled automatically.** When a recording is saved, Docto transcribes it, reads it against the doc and comes back with suggested fixes, without Blake telling an agent. The page shows it happening (transcribing, reading, the fixes).
- **R5 The octopus opens the menu, not the sheet.** The current sheet (New conversation, Waiting/Stop row, last stage line, Your name, Message) "isn't great". Clicking the octopus opens the menu; you can type or dictate from there; conversations are one step in.

## Summary

| # | Gap | When | Size | Slice |
|---|-----|------|------|-------|
| 1 | A comment card does not show what it is about; clicking it does nothing | 0:00, 0:33-0:52 | M | C1 |
| 2 | Cards sit apart from their target, at full size | 0:52-0:57 | M | C1 |
| 3 | Four actions on every card: Reply, Resolve, Mark FYI, Discard | 1:01-1:18 | S | C2 |
| 4 | Discard makes the comment vanish | 1:18-1:32 | S | C2 |
| 5 | Card header is busy: Q3, COMMENT, OPEN, name, date and "2 h ago", target chip | 1:32-1:59 | S | C2 |
| 6 | "Show 41 words", then "Hide text", elsewhere "Show less" | 2:27-2:49 | S | F |
| 7 | Rail link "Reading a value off a chart": purpose unclear | 2:49-3:05 | S | F |
| 8 | Mock bar busy: "Mock, not built", Phone, Desktop, Skip mock | 3:05-3:15 | S | F |
| 9 | Ask: suggested changes on any component, like a GitHub PR review | 3:43-4:22 | L | needs ruling |
| 10 | Octopus opens the conversation; should open the menu (R5) | 0:11-0:26 | M | S25 |

Fine as is: sources, as long as an https source (Slack, GitHub) opens the origin (it does: `f-172.png`). Code block.

## Gaps

### 1-2. Card to target (slice C1)
- **His words.** "should we have to click this to see exactly what it's referring to"; "it should highlight, but also be more in line with whatever it's actually referring to"; "living over the right hand side in a more minimal state?"
- **On screen.** `f-4`, `f-62`: card Q4 "Whole record" and Q3 "Box · Buyer" sit in the right margin below the record's caption, 150-300px from the flow node they mean. Nothing links them.
- **Fix (pick).** Margin cards collapse to one line (name, first words) whose top aligns with the anchored element (record top, flow node, quoted text). Hover or click a card: the target gets the focus outline (node ring, quote highlight, record edge) and scrolls into view; click expands the card. Click the target's dot: same, reversed.

### 3-5. Card weight (slice C2)
- **His words.** "Do we need reply, resolve, mark FYI and discard?"; "good to have comments someone can leave as needs resolving or just a general comment"; Discard "got rid of it. I feel like we shouldn't"; header "a bit too much going on".
- **Fix (pick).** Expanded card shows Reply and Resolve only. Needs action vs FYI is chosen by the writer when filing (one toggle in the composer, default needs action), the author can still flip it from the card's More. Discard moves under More and no longer hides: the card stays, struck through and collapsed, with Restore. Header: name · relative time. Drop Qn, the kind label and OPEN (open is the default; resolved shows a tick). The target chip goes: gap 1's highlight replaces it.
- **Code.** `ask-client.ts:903-921` (meta line, flip buttons), `:966` (Discard), `:1392` (discard handler).

### 6-8. Folds and chrome (slice F)
- **Show 41 words** (`reader.ts:84-85,491`) and **Show all/Show less** (`reader.ts:539`): one pair everywhere, "More" and "Less", no word count.
- **Rail link** (`f-172`): "Reading a value off a chart" is the caption of options record `o-chart` (depth detail) that decision `d-chart` cites. Blake read it as a mystery link. Pick: the decision folds its options table out in place under itself ("Compared 3 options"), no rail link, per the one-simple-view rule.
- **Mock bar** (`mock-view.ts:124-126`, `f-185`): drop the "Mock, not built" badge (the caption already says "Sketch of the pick"); Phone/Desktop stays as a quiet toggle; Skip mock becomes a skip link shown only on keyboard focus.

### 9. Suggested changes (ask, L)
- **His words.** "like GitHub where they can add suggestions... I would suggest adding another row or changing this, almost like a pull request review... for any of the components."
- **Shape (pick, needs his yes).** A reader's comment can carry a proposed edit: prose as a text diff, table as added or changed rows, any record as changed fields. The author sees the diff on the card and presses Accept, which applies it as a pending change (Changes shows it, approve as usual). Phase 1: prose and table records; other types later.

### 10. Octopus opens the menu (R5, slice S25)
- **His words.** "it showed the conversation by default. I feel like it should show the menu by default and then they can go into the conversations"; chat: "it should just open up the menu and they should be able to talk and dictate".
- **Also seen.** Author mode asks "Your name" (`agent-client.ts`): the author is known, drop it. The last stage line ("12 gaps found, 3 calls for you") sits alone with no context.
- **Fix (pick).** Octopus click opens the menu with a composer at its top (type, or a mic button that dictates via the existing voice capture and whisper). Sending opens the conversation in place. Conversations list is a menu item. The runner status lives as one quiet line in the menu.

## Build order (Claude pick)
1. **S24 auto walkthroughs (R4)**: runner picks up a saved recording, transcribes it itself (fixed-argv ffmpeg + whisper, not the agent's Bash), hands transcript + pointer log + frames to `claude -p`, stage lines on the page, findings back as pending edits plus a reply.
2. **S25 menu first (R5)**, with dictation.
3. C1, C2, F. Then 9 on his yes.
