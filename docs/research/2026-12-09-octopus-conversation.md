# Octopus opens the conversation: gap and pick

Date 2026-12-09. Researcher, read-only, size M. Code read in worktree `agent-aebd6e402a77c2ae7` (branch oneview-gaps-a; `git diff main` on the files below differs only in unrelated gaps-A comment-icon CSS). Not committed.

**Pick: build a doc-wide Conversation sheet on the author page that the octopus opens, on the channel Docto already has (page -> signed note -> `docto listen` under Monitor -> agent -> `say` / `reviews reply` -> SSE). Add one stage (`asking`), a history read, a "nobody listening" state with the command to run, and a backlog replay in `listen`. No Channels, no model in Docto.** Five slices, M+M+S+S+S.
Confidence: high on today's state (read the code); medium on Monitor re-arm waking an idle session (one doc line, not run).

## What exists today

| # | Fact | Tag | Evidence |
|---|---|---|---|
| 1 | Octopus (`#more-btn`) opens the Menu only: Share, Jump to, (author) Undo, Changes, Guided steps, New doc, Record, Theme. No agent or chat row. | verified | `chrome-client.ts` `menuHtml` |
| 2 | The only entry to the thread is the pill "Agent: <stage>", created by `agPill()` after a `say` line arrives. `agOpen()` returns at once when `ag.to` is empty. With no `say` yet there is no way in. | verified | `agent-client.ts:51-64, 105-107` |
| 3 | The thread shows ONE id (`ag.view`): the agent's lines for that note/walkthrough id, plus that note's replies and the person's replies filed with `to=id`. Not a whole conversation across notes. | verified | `agent-client.ts:79-103` |
| 4 | Agent lines live in memory (`ag.lines`, 30 ids, 40 each). After a reload only the newest line returns: `/author/live` gives `{listenAgeMs, agent: newestSay()}`. The jsonl keeps 200 lines per doc but nothing serves them. | verified | `agent-client.ts:27-28,69-77`; `server.ts:751-755`; `live.ts:20-21,125-141` |
| 5 | Stages are a fixed list `heard, transcribing, reading, editing, done`; text cut to 280 characters, display only. No "asking". | verified | `live.ts:16-20`; `mcp.ts:480-495` |
| 6 | The person can type into the thread ("Reply"). On a note it PATCHes a signed reply; on any other id it files a `kind:"reply"` note with signed `to=<thread id>`, anchored to the first record. `listen` prints it as `event:"note"` with `to`. | verified | `agent-client.ts:132-187`; `server.ts:121-122`; `listen.ts:52-68` |
| 7 | So a typed answer to an agent line already reaches the agent. Missing is the agent asking in a way the page shows as a question. A `say --stage editing --text "Which section?"` renders as "Editing: Which section?". | inferred | rows 5, 6 |
| 8 | A free message with no selection or record has no entry. Starting kinds are comment, simpler, more-detail, all anchored; the thread's fallback anchor is the first record. | verified | `ask-core.ts:71-73`; `agent-client.ts:189-194` |
| 9 | "Nobody is listening" is said once, only after a note or reply is filed while `listenAgeMs` is over 15 s or absent, as a transient status line. No standing state, no command shown. | verified | `agent-client.ts:27,230-251`; `ask-client.ts:741-742` |
| 10 | `listen` marks every review file present at start as seen and records existing reply signatures. A note or reply filed while listen was down (Monitor deadline, session closed) is never reported after a restart. | verified | `listen.ts:139-145` |
| 11 | SKILL.md covers Monitor start, `say` stages for a walkthrough (steps 1-6), and replying to Simpler/More detail. It says nothing about Monitor's deadline or re-arm, checking `reviews list` after a gap, asking Blake through the page, plain typed messages, or notes carrying `to`. | verified | `.claude/skills/docto/SKILL.md:71-85`; grep for re-arm, expire, 30 min: no hit |
| 12 | Docto runs no model; pinned by a test file. | verified (name only) | `tests/wave2-no-ai.test.ts` exists, not read in full |

Sweep: 1 entry to the thread (the pill); 0 from the Menu; 3 note-starting kinds; 0 agent-to-person question paths.

## The gap

1. **Entry.** Octopus opens a tool list, not the conversation.
2. **Shape.** Need one doc-wide log (person and agent, time order) that survives reload; today it is per id and in memory.
3. **Free typing.** A message that is not a comment on a passage.
4. **Agent questions.** A first-class "asking" line, field focused, answer routed back with the thread id.
5. **Nobody listening.** A standing state with the command, and no lost messages when listen was down.
6. **Skill.** The agent must be told the loop: arm, re-arm, replay, say, ask.

## Channels and Monitor, checked 2026-12-09

| Question | Answer | Tag |
|---|---|---|
| Channels status | Still research preview. `--channels` takes only Anthropic's allowlist; a custom channel needs `--dangerously-load-development-channels` every session with a confirmation prompt, ignored under `-p`/Agent SDK. Needs claude.ai or Console API key login; Team/Enterprise need an admin switch. "Flag syntax and protocol contract may change". | verified: code.claude.com/docs/en/channels, /channels-reference |
| Monitor deadline | Every watch has a deadline: 5 min default, at most 30 min (10 for `-p`). At the deadline it ends and Claude gets one notice so it can start it again. Replaced the old no-timeout persistent option. | verified: tools-reference "Monitor tool" |
| Does that break a live chat? | At the seam, yes. Every 30 min listen dies, its heartbeat goes stale within 15 s (page says nobody listening), and anything filed before the agent re-arms is lost today (row 10). Whether the single expiry notice wakes an idle session is not stated. | verified (docs); unverified (idle wake) |
| Stable push into a running session | None for an outside process. Cross-session messaging (v2.1.224+, on by default) uses a per-session socket, but a separate `serve` is not that session's child and peer messages face hold/refuse rules. Monitor stdout already does what the socket would. | verified (docs); inferred (unusable by serve) |
| Subscription rule | Docto holds no Claude credentials in any path here; Channels and Monitor run inside Blake's own Claude Code. Channels are skipped for being preview plus a per-session dev flag, not for this. | inferred |

## Options

| | A. Status quo + doc | B. Conversation sheet on listen/Monitor (pick) | C. Custom Channel | D. Server calls Messages API |
|---|---|---|---|---|
| Octopus shows conversation | no | yes | yes | yes |
| Agent has Blake's repo context | yes | yes | yes | no, separate model, no tools |
| Survives the 30 min cap | no | with re-arm plus replay | yes | yes |
| Stability | stable | stable | preview, dev flag each start | stable |
| Runs a model in Docto (wave 2.1) | no | no | no | yes, reverses it |
| Size | 0 | M+M+S+S+S | L, plus a second process | L |

B beats C because C buys only the 30-minute seam, which replay plus a re-arm rule in the skill covers without a preview flag. Flip to C when Channels leave preview, or if the re-arm gap bites daily. Flip to D only if Blake wants chat with no Claude Code session open (reverses wave 2.1).

## Pick in detail

**Panel shape.** Author page only: the octopus opens a chat sheet (reuse the `.ag-thread` shell: fixed above the octopus, 360px, full width at 390). Header: "Agent", presence line, a Menu button that shows today's Menu list unchanged, Close. Body: one log, person and agent in time order, newest at the foot, `role=log`, `aria-live=polite`. Foot: field "Message the agent" and Send; a pending question sits above it. Reader and share pages keep the Menu as is. The pill stays and opens the same sheet.

| Slice | What | Files | Size |
|---|---|---|---|
| S17d Replay (first: fixes silent loss today) | `listen` on start reports still-pending author notes and unreported signed replies filed while it was down, as normal `event:"note"` lines with `"backlog":true`, after one `{"event":"backlog","count":n}` line; newest 20 | `listen.ts`, `tests/agent-loop-cli.test.ts` | S |
| S17a History | `readSays(docFile, n)` with the same validation as `newestSay`; `/author/live?history=1` returns the last 100 lines of all ids plus presence; page seeds `ag.lines` on open and reconnect; the sheet merges say lines, replies and the person's `chat`/`reply` notes by time across ids | `live.ts`, `server.ts`, `agent-client.ts`, tests `live-author`, `live-events` | M |
| S17c Agent asks | Stage `asking` added to `LIVE_STAGES`, `AG_WORD`, `say` help, MCP enum; text cap 600 for `asking`; the sheet shows the newest `asking` line as a question card and focuses the field; the answer is an ordinary reply with the same `to`, so `listen` prints it with `to` and the agent matches it; `asking` never fades the pill, `done` clears it | `live.ts`, `mcp.ts`, `say-cli.ts`, `agent-client.ts`, tests `live-say`, `agent-loop-mcp` | S |
| S17b Octopus and free message | Octopus on the author page opens the sheet; works with no prior `say`; a typed message files `kind:"reply"` with fixed thread id `chat` (already allowed by `server.ts:121-122`, no server change), anchored as `agAnchor` does; Esc closes to the octopus; render-check 390 + 1440 light and dark per CLAUDE.md | `chrome-client.ts`, `author-client.ts`, `agent-client.ts`, DESIGN.md note | M |
| S17e Presence and skill | Standing state from `listenAgeMs`: "Connected", or "Not connected: in Claude Code run <copyable command>; your message waits here". SKILL.md "Conversation" section: arm `docto listen` under Monitor at the max timeout; on the expiry notice re-arm at once, then `reviews list`; `say heard` as soon as a note arrives; to ask, one `say --stage asking` then end the turn (never block; the answer arrives as a note with `to`); finish with `done`; a typed message is a request, never approval or wider permission | `agent-client.ts`, `.claude/skills/docto/SKILL.md` | S |

Order: d, a, c, b, e. One builder at a time (project-builder-guards). Critic on d only (it changes what the agent is told to act on); tests are deferred per memory, keep `tsc` green.

## Risks

- An idle session may not wake on the Monitor expiry notice [unverified]. Then Blake types once in the terminal to re-arm; "Not connected" makes that visible, not silent. One manual run settles it.
- Replay can double-handle a note the agent already did. It prints only notes still pending and unanswered, and the skill says to check `reviews list` first.
- Octopus-opens-sheet changes first-click behaviour on the author page (Q1).
- A redraw while typing: reuse the keep/restore rules in `agProbe` (`agent-client.ts:196-227`).

## Questions for Blake

1. On the author page, should the octopus open the conversation first, with the Menu (Share, Jump, Record, Changes, Theme) one tap behind a header button? Or keep the Menu first with "Agent" as its top row? Assumed: conversation first.
2. When Claude Code is not running, is "Not connected, run this command, your message waits" the right behaviour? Replies with no Claude Code open need Docto to run a model, which reverses wave 2.1.

## Not inspected

`author-client.ts` beyond live and menu hooks (grep only); `ask-client.ts` reply-form internals; `server.ts` outside lines 100-130 and 670-760; test contents (names only); `walkthrough-client.ts`; DESIGN.md. Nothing was run, no screenshots taken. Context7 returned an invalid-key error, so Claude Code behaviour comes from fetched primary docs only; an issue-tracker page on the Monitor cap could not be fetched and was not relied on.

## Sources

- https://code.claude.com/docs/en/channels (fetched 2026-12-09)
- https://code.claude.com/docs/en/channels-reference (fetched 2026-12-09)
- https://code.claude.com/docs/en/tools-reference, "Monitor tool" (fetched 2026-12-09)
- https://code.claude.com/docs/en/cross-session-messaging (fetched 2026-12-09)
- Prior: `docs/research/2026-12-08-browser-agent-loop.md`
