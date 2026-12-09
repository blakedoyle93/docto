# Doctopus: asked, raised or approved by Blake, not yet built or settled

Checked 2026-12-09 against main 4865669 (== origin/main). Blake's messages: the Dec 6-9 transcripts (timestamps are UTC), handoffs 85aa1e19 / 4b48fed1, memory, docs/research/2026-12-09-*, docs/briefs/*, PLAN.md. Skipped as handled elsewhere: S26 open items, comment chip size, Ask popover covering text, empty "simpler" card, flow edge label overlap.
Note: the name "Slice F" is used twice. "oneview-gaps-f" (calm inline editor, merged) is gap 5 in walkthrough-gaps.md. "Slice F" below is the folds and chrome slice in walkthrough-gaps-2.md (gaps 6-8), not built.

## OPEN and PARTIAL (by theme)

### Comments and suggestions
| item | Blake's words | date | source file | status | evidence |
|---|---|---|---|---|---|
| C1: a card shows what it is about; hover or click highlights and scrolls to the target; cards line up with the target in a minimal state | "should we have to click this to see exactly what it's referring to"; "living over the right hand side in a more minimal state?" | 12-09 | docs/research/2026-12-09-walkthrough-gaps-2.md gaps 1-2 | OPEN | No commit names C1; build order put it after S25. Not in git log main since 498f090. |
| C2: card weight. Reply + Resolve only; FYI chosen at filing; Discard stops hiding (struck through, Restore); header is name + time only | "Do we need reply, resolve, mark FYI and discard?"; Discard "got rid of it. I feel like we shouldn't" | 12-09 | same, gaps 3-5 | OPEN | src/ask-client.ts:1206 still draws "Mark FYI", :1393 "Discard", :1603 "Discarded." |
| Slice F: one "More / Less" pair (no "Show 41 words", "Hide text", "Show less"); options table folds out in place under its decision (no mystery rail link); mock bar drops "Mock, not built", skip link only on focus | "Show 41 words, then Hide text, elsewhere Show less"; "Reading a value off a chart: purpose unclear" | 12-09 | same, gaps 6-8 | OPEN | src/reader.ts:84-85, 491 ("Show N words" / "Hide text"); src/mock-view.ts:124-126 ("Mock, not built", "Skip mock"). |
| Suggested changes beyond prose and tables (any component: flow, chart, structured records, "changed fields") | "I would suggest adding another row or changing this, almost like a pull request review... for any of the components" | 12-09 | docs/briefs/s26-suggested-changes.md line 8 ("Structured types later") | PARTIAL | Phase 1 shipped (0f7bc2f, 9ef8eb7, 3c72160): text types + pipe tables only. |
| Small known defects Claude raised: accept rewrites the table divider row to `\| --- \|`; import of ~400 full suggestions exceeds 6 MB; S25b: a removed record holds the review base, the review card's N counts every undecided mark, a hand edit inside the same agent turn is absorbed | (Claude's, offered to Blake, no ruling) | 12-09 | ~/.claude/handoffs/4b48fed1...md, 85aa1e19...md | OPEN | Listed as "known open" in both handoffs; no fix commit after 4865669. |

### Starting from nothing, and talking to the agent
| item | Blake's words | date | source file | status | evidence |
|---|---|---|---|---|---|
| Start page: `docto start` with no doc; centred composer, doc list, dropped files to `intake/`, record from scratch (S19c, S23) | "all we need to do is install Docto and do docto start... starting from scratch... chat experience and use screen recording, voice recording" | 12-08 | docs/research/2026-12-09-octopus-ux-pass.md slices 9, 12; docs/briefs/s19b-start.md line 28 | OPEN | `start` lands on the newest existing doc (s19b-start.md line 7); no start-page code in src/server.ts. Blake: "happy to go with your picks". |
| Changed-lines links open the Changes diff with Keep/Revert (S21); selected text rides on the next message as its quote (S22) | (octopus UX pass, polish, "build on his say") | 12-09 | octopus-ux-pass.md slices 10, 11 | OPEN | No S21/S22 commits. S25b added review in place, which may cover S21; check before building. |
| Notes: dictation in the menu note field | "they should be able to talk and dictate" | 12-09 | walkthrough-gaps-2.md R5 | SETTLED (dropped) | s25-record-first.md line 122: "a voice-only recording is the dictation". No action unless Blake wants it back. |

### Diagrams and components (Wave 3)
| item | Blake's words | date | source file | status | evidence |
|---|---|---|---|---|---|
| Scroll / touchpad zoom on diagrams, drag to pan | "allow scroll to zoom in and zoom out... touchpad... drag to move left and right" | 12-08 | transcript d9b3af2f (07:35 UTC) | PARTIAL | src/flow-view.ts has +/- buttons, two-finger pinch (pointer events) and drag; `grep wheel src` finds nothing, so no trackpad pinch or scroll zoom on desktop. |
| Component-by-component design pass "significantly better than Notion" with Mobbin and other apps, then fix in slices (charts, tables, sequence, timeline, schema, mock; phone first-class) | "just focusing on the UI and UX... significantly better than what Notion offers" | 12-08 | docs/PLAN.md "Wave 3" (still "review first") | PARTIAL | Only Wave 3 slice 1 (wide tables and code, sticky column, 4f52d24) and slice 2 (cut edit chrome, 7f47fbf) landed; no component review doc in docs/design after 2026-12-08. |
| Complete UI/UX review from a non-author reader's view; "anything else we haven't addressed"; things implied, not described | "see the perspective of someone who is not the author... complete review, a UIUX review... implied instead of explicitly described" | 12-09 | transcript 8657f4b4 (03:26 UTC) | OPEN | No write-up newer than walkthrough-gaps-2.md in docs/research; reader mode got only Not reviewed yet and the shared comment round trip. |

### Context kit
| item | Blake's words | date | source file | status | evidence |
|---|---|---|---|---|---|
| `docto inventory <repo>` and MCP `inventory`: component source from Storybook's index, fall back to scanning component files when stories are sparse | "yes I think storybook is used, not too sure if its as utilised as it could be" | 12-07 | memory project-storybook-at-company.md | OPEN | No `inventory` command in src/cli.ts and no Storybook mention in src, skills or docs/PLAN.md. The mock skill reads tokens and components from the repo (skills/doctopus-mock/SKILL.md), which is the nearest thing. |

### Waiting on Blake, or unverifiable
| item | Blake's words | date | source file | status | evidence |
|---|---|---|---|---|---|
| Work-laptop trial: pull main, convert a real Notion doc | "I will pull the latest on my work laptop and try... a Notion doc... transform that into a docto one" | 12-08 | memory project-gaps-rulings-and-next-push.md | BLAKE'S MOVE | Import shipped and smoke-tested (docs/PLAN.md line 244); main is pushed (origin/main == main). |
| Seed two or three sample comments (text, flow node, whole image) in the scratch copy before the next walkthrough | "can you also add a couple of comments so I can see what it looks like" | 12-09 | walkthrough-gaps.md gap G | UNKNOWN | Scratch `reviews/` only, no repo trace. Cheap to redo. |

## SHIPPED (checked, nothing to do)
| item | date | status | evidence |
|---|---|---|---|
| One simple view, fold-out detail, no lenses or depth toggle | 12-08 | SHIPPED | oneview S1-S7 (4ddc56c, 93d90ef) |
| Hide the left rail; remembered | 12-08 | SHIPPED | 947790f, 903be3d (collapse toggle) |
| Octopus logo bottom right with idle motion | 12-08 | SHIPPED | 061c677, 3a0178e |
| Rename visible name to Doctopus, CLI stays docto | 12-08 | SHIPPED | d12fe85 |
| Comment on the whole of any component, incl. images, flows, tables, schema, mock screens | 12-08 | SHIPPED | fb41bac, d0395cc; record icon fb5f33d |
| Comments not all "to resolve" (FYI vs needs action) | 12-08 | SHIPPED | ask-client.ts canFlip / fyi |
| Record stops with one press; recordings folder and retention configurable | 12-08 | SHIPPED | 7cad7be, ce01a3e |
| Recording is screen + voice + pointer; not mandatory (intake from any input) | 12-08 | SHIPPED | 07619ea, fe77e57 |
| Agent-first README; wordmark font | 12-08 | SHIPPED | 07619ea, e61946a |
| Live feedback in the browser, runner uses his signed-in claude, `docto start` | 12-08/09 | SHIPPED | S13-S19b, 99a8bcb, 28fdadd |
| R4 walkthroughs picked up automatically with progress | 12-09 | SHIPPED | d736e0c, ef3e624 |
| R5 menu-first octopus, record first, review in place, Keep/Undo | 12-09 | SHIPPED | 93ca135, 078b88e |
| R1-R3: stop asking per record, sign-off in Menu, evidence behind one chip | 12-09 | SHIPPED | cb938ab, de1e0ee, fb5f33d |
| Walkthrough gaps A, B, C (fades), D, E, F (calm editor) | 12-09 | SHIPPED | fb5f33d, f38037a, cdd86a8, d69755c, f459fc3, deed28d |
| Suggested changes phase 1 (prose + tables) and its open items | 12-09 | SHIPPED | 3c72160, 4865669 |
| Notion import (one-way file conversion) | 12-07 | SHIPPED | docs/PLAN.md line 244 |
