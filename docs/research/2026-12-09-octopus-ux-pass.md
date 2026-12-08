# Octopus experience: UX direction pass

Date 2026-12-09. One direction pass (Fable), read-only on `src`. Builds on `2026-12-09-octopus-conversation.md` (the sheet on listen/Monitor) and `2026-12-08-browser-agent-loop.md`. Nothing was run or built; no screenshots.

**Pick: one conversation sheet, two ways to drive it. `docto start` serves the folder, opens the browser and answers each message by spawning Blake's own installed Claude Code, one headless turn per message (`claude -p --resume <session>`, prompt on stdin, stream-json out). Docto still holds no key, calls no model API and reads no credential. The 12-09 listen/Monitor path stays as the second driver for when a Claude Code session is already open. The Messages API option is rejected.**

Confidence: high on the page flow and on what exists; medium on the runner (flags read in the docs today, not run); the account question in R1 is Blake's call.

## The fork: who answers when only `docto start` is running

| | (a) Docto calls the Messages API | (b1) start opens Claude Code in a terminal, it arms Monitor | (b2) start spawns `claude -p` per message (pick) | (c) Channel / Agent SDK |
|---|---|---|---|---|
| Terminal Blake must touch | none | one window stays open | none | flag each start / none |
| Agent has the repo, the docto skill, MCP tools, whisper | no: Docto would rebuild tools, link fetching and transcription | yes | yes | yes |
| 30 minute Monitor seam, lost messages | none | still there | none: the server owns the queue | none |
| Real progress on the page | yes (stream) | only what `say` reports | yes: tool events in the stream become stage lines, no `say` needed | yes |
| Docto holds a key or calls a model | yes, reverses wave 2.1 fully | no | no | SDK: a dependency around the same binary |
| What it reverses | "page makes no AI calls", "Docto runs no model" | nothing | only "Docto starts no agent" (memory `project-live-feedback`) | Channels still preview |
| Size | L | S, fragile | M | L |

Why b2:
1. Same agent as today. The skill, the approval wall (MCP refuses approve), `docto.config` sources and the walkthrough steps all keep working. Option (a) is a second, weaker agent that cannot read the repo or transcribe.
2. It removes the weakest part of the 12-09 pick instead of patching it. No Monitor deadline, no re-arm, no pipe that dies quietly (the `grep` gotcha in memory). A message is a file; the runner takes the oldest unanswered one.
3. PLAN already allows it: Constraints lists "spawning the signed-in `claude -p` (opt-in, research 09)". It is opt-in by construction: only `docto start` runs it; `serve --author` alone never spawns anything.
4. The 12-09 slices are not wasted. The sheet, history, `asking` and replay are driver-neutral; only the "nobody listening" copy changes.

Facts checked today (ctx7 `/websites/code_claude`, Claude Code 2.1.340 is on this Mac at `~/.local/bin/claude`): `claude -p "..." --resume <session_id>` continues a session by id from any directory; `--output-format stream-json --verbose` streams events; `--allowedTools` plus `--permission-mode dontAsk` refuses anything not pre-approved; `--bare` skips skills, MCP, CLAUDE.md and the claude.ai login and takes `ANTHROPIC_API_KEY` [verified, headless, cli-reference, best-practices pages]. Not checked: event shapes in the stream, cold start time per turn, whether claude.ai connectors load under `-p` [unverified].

**R1, needs Blake's ruling (the one real cost of this pick).** The spawned `claude` uses whatever account Blake's Claude Code is signed in with. Docto never reads, stores or passes a credential, which is the letter of CLAUDE.md, and research 09 reads "one person, own machine, unmodified binary" as allowed [inferred there, not confirmed by Anthropic]. If Blake wants the stricter reading (API key only), `agent: key-only` in `docto.config` makes start refuse without `ANTHROPIC_API_KEY` and run `--bare` with an explicit `--mcp-config` and the skill as `--append-system-prompt`; the cost is his claude.ai connectors. Default proposed: inherit his Claude Code setup.

## The two open questions from 12-09

1. **Octopus opens the conversation first** on the author page. The Menu's rows move behind one "More" button in the sheet header. Record leaves the Menu and sits in the composer; New doc becomes New conversation. Reader and shared pages have no agent, so their octopus stays the Menu, unchanged.
2. **No "run this command" copy.** A message is always accepted and shows "Waiting" under it until an agent takes it. When nothing is answering, the sheet's header shows "Agent is off" and one button, Start, which starts the runner (the same thing `docto start` does). If Claude Code is not installed: "Claude Code is not on this computer." The message still waits. The command line never appears on the page.

## References (Mobbin, 2026-12-09)

| Reference | What to take | Where Doctopus goes further |
|---|---|---|
| [Otter chat](https://mobbin.com/screens/138fddb7-df36-4017-8107-34e8f6b2f69f): History and New chat in the header above the log | Past conversations live one tap from the current one, not on a separate screen | A past conversation says what it changed ("3 records") |
| [Fabric history drawer](https://mobbin.com/screens/3b1b6686-3c44-40d7-8989-c16e877374bb): plain titled list, New AI Chat at the top | A list of titles is enough; no avatars, no previews | Titles are Blake's first words, no generated names |
| [Grok composer](https://mobbin.com/screens/e4ac1711-9da8-4fcf-a942-df5d07ef7d4d): attach, mic, and Send becomes Stop while it works | One field holds every input mode; Stop replaces Send | The mic is a screen and voice recording, tied to what the pointer was on |
| [Notion AI start](https://mobbin.com/screens/7f5c8c5c-01c0-4b83-a505-cf3fe0bd49bc): centred composer on an empty page | From scratch is one field in the middle, recents below | The same composer shrinks into the corner sheet once the doc exists; no second chat product |
| [Loom](https://mobbin.com/screens/d242095e-02f1-41e5-9773-01ea800e02c3) and [Slack clip](https://mobbin.com/screens/decae83f-4dd8-4bb2-b8fe-381d1a8a2576): one Start, then timer and Stop | No settings before recording; the browser's own picker is the only choice | Stop sends it; the recording is a message in the conversation with the agent's progress under it |

## The flow

### Screen 1. Start (`docto start [folder]`, nothing chosen yet)
Browser opens by itself. The page is the paper, the octopus mark, one composer in the middle and, under it, the folder's docs (title, updated day), newest first.

| State | What shows |
|---|---|
| Empty folder | Heading "What are we working on?", the composer. Nothing else |
| Folder with docs | Same, plus the doc list. A click opens that doc with its last conversation |
| Typing or pasting | Pasted links and long text stay as typed. A dropped file shows as a chip with its name (saved under `intake/` in the folder) |
| Sent | The message sits above the composer with the live line under it ("Reading the links"). The agent may ask one question at a time (intake rule: no questionnaire) |
| Doc created | The agent runs `docto new`; the server switches to it (as `/author/new` does today) and the page becomes Screen 2 with the sheet open on the same conversation |
| Agent off / Claude Code missing | Same lines as question 2 above, under the composer |

### Screen 2. Doc page, author
At rest: the doc and the octopus, bottom right. Nothing else. While the agent works with the sheet closed, the existing pill beside the octopus shows the stage; a question from the agent turns the pill into "Agent asks" and it does not fade. Click the octopus or the pill, or press Enter on it: the sheet opens with focus in the field. Esc closes to the octopus.

### Screen 3. Conversation sheet
Anchored above the octopus, 400px wide and up to 70vh at 1440; a full-width bottom sheet up to 85vh at 390. Not a modal: the doc stays readable, scrollable and selectable beside it.

- Header: the conversation's title (Blake's first words, cut to one line) as a button that opens Screen 4; More; Close. No "Agent" label, no status text when all is well.
- Log: one column in time order, newest at the foot, `role=log`. Blake's messages right-set on tint, the agent's plain. Text only, as today (`textContent`).
- Composer: one field (label "Message", shown as its placeholder), a Record button, Send. Enter sends, Shift+Enter breaks the line.

| State | What shows |
|---|---|
| New conversation | Empty log, field focused. No greeting, no suggestions |
| Sent | Message appears at once. Send is off until the server has it. Failure: "Not sent" under the message with Retry; the text is kept |
| Waiting | "Waiting" in small type under the message while no agent has taken it |
| Working | One live line at the foot of the log: stage word plus the agent's few words ("Editing: the rollout section"). It replaces itself; finished stages do not pile up. Send becomes Stop (runner only) |
| Agent replies | A plain message. The live line goes |
| Agent asks | The question is a message with a rule above it; the field is focused; the pill reads "Agent asks". The answer is an ordinary message |
| Records changed | A line "Changed 3 records" under the agent's reply; each title is a link that scrolls the doc to it. The doc has already redrawn (watcher + SSE). Later: the line opens the Changes diff with Keep or Revert |
| Recording | See Screen 6 |
| Stopped by Blake | "Stopped" where the live line was. What was already written stays pending |
| Agent off | Header line "Agent is off" and Start. Messages can still be sent and wait |
| Turn failed or timed out | "The agent stopped: <its words, plain>" as a line; the message keeps a Retry |
| Reload, reconnect | The log is rebuilt from disk (history read); a half-typed message is kept (the `agProbe` keep rules) |
| Another conversation gets a line | The sheet does not swap under Blake; the title button shows a dot |

### Screen 4. Conversations
Opens in place of the log (same sheet, Back in the header). First row: New conversation. Then past ones, newest first: title, day, and "changed N records" when it did. A click opens it; typing there continues it (the runner resumes that session). Empty: only New conversation. No search until there are more than 20.

### Screen 5. More
The Menu as it is today minus Record and New doc: Share, Jump to, Undo last change, Changes, Guided steps, Theme. Same popover, opened from the sheet header; Esc returns to the sheet.

### Screen 6. Recording
Record in the composer starts today's walkthrough capture (screen, voice, pointer log). The sheet closes so the doc is clear; the pill beside the octopus is the timer and Stop, as now. On Stop the sheet reopens: the recording is Blake's message ("Recording 2:14"; "voice only" when the picker was cancelled), with the live line under it (Transcribing, Reading, Editing). Mic refused: the message says "No voice recorded". Over the time cap: it stops itself and says so.

### Screen 7. Reader and shared pages
Unchanged: the octopus is the Menu. No sheet, no agent, no Record.

## What stays true (approval wall and trust)

- Only Blake's signed author notes reach an agent, in either driver. Reader and imported comments never do.
- What the agent says is shown as text. No links, no buttons from the agent.
- The runner passes the message on stdin with no shell, never in argv. Allowed tools by default: the docto MCP tools, Read, Grep, Glob, WebFetch, `ffmpeg`, `whisper-cli`. No general Bash, no Edit or Write: the doc changes only through docto. `dontAsk` refuses the rest; the agent says what it could not do.
- MCP started by the runner never gets `--allow-approve`. A typed message is a request, never approval.
- One answerer per folder: the runner writes the same heartbeat as `listen`, tagged; each refuses to start while the other's beat is fresh.

## Slices, in build order

One builder at a time (project-builder-guards). Tests deferred per memory; `tsc` stays green. Viewer slices need render-check at 390 and 1440, light and dark. The first five are the 12-09 slices, kept, with the changes marked.

| # | Slice | What | Size | Critic |
|---|---|---|---|---|
| 1 | S17d Replay | As 12-09: `listen` reports still-pending author notes on start. Change: the "which notes are unanswered" read is one exported function, since the runner uses it as its queue | S | yes |
| 2 | S17a History | As 12-09. Change: a conversation is a thread id `c-<stamp>-<hex>`, not the fixed `chat`; the history read returns lines grouped by thread | M | no |
| 3 | S17c Agent asks | As 12-09: stage `asking`, cap 600, pill "Agent asks", never fades | S | no |
| 4 | S17b Sheet | Octopus opens the sheet on the author page; free message; log states Sent, Waiting, Working, replies, asks; More holds the old Menu rows; phone bottom sheet | M | no |
| 5 | S18 Conversations | Title button, list, New conversation, "changed N records" count from checkpoints, dot for news elsewhere | S | no |
| 6 | S19a Runner | `src/runner.ts`: for each unanswered author note spawn `claude -p` (stdin prompt, `--resume` per conversation, stream-json, allowlist, `dontAsk`), map tool events to stage lines, write the final text as a reply, one turn at a time, 15 minute cap, Stop kills it; heartbeat; `POST /author/agent` start and stop. Before building: one manual run to read the real stream events and time a cold turn | M | yes |
| 7 | S19b `docto start` | `start [folder] [--port]`: serve in author mode, runner on, open the browser (`open`), land on the newest doc. "Agent is off" + Start, "Waiting", Stop wired in the sheet. SKILL.md "Conversation" section for both drivers | S | no |
| 8 | S20 Record in the composer | Record moves from the Menu to the composer; the recording is a message with the live line under it | S | no |
| 9 | S19c Start page | Server can run with no doc chosen; centred composer, doc list, dropped files to `intake/`, hand over to the doc page when the agent creates one | M | yes (file writes) |
| 10 | S21 Changed lines | "Changed N records" links, then opens the Changes diff with Keep or Revert | S | no |
| 11 | S22 Point then talk | Text selected in the doc while the sheet is open rides on the next message as its quote (the anchor fields exist) | S | no |
| 12 | S23 Record from scratch | Record on the start page: any window, saved at folder level with no doc | M | yes |

Stop points: after 5 the 12-09 goal is met on the Monitor driver. After 7 Blake can run `docto start` and never open a terminal for an existing doc. After 9 he can start from nothing. 10 to 12 are polish; build on his say.

## Open risks

- **R1 account ruling** (above). Until Blake rules, build 1 to 5 only; they do not depend on it.
- Stream event shapes and cold start per turn are unread. If a turn takes over about 5 s to show its first line, keep one long-lived process on `--input-format stream-json` instead of a spawn per message [unverified].
- claude.ai connectors (Notion, Linear) may not load under `-p`; the context kit depends on them. Check in the slice 6 manual run. If absent, the Monitor driver remains the way to use them.
- A resumed session grows with every turn; long conversations cost more and slow down. New conversation is the release valve; the sheet may need to suggest it later.
- Usage: every message is a full agent turn on Blake's account. Nothing shows cost at rest. The stream reports a total per turn; show it in the conversation list only if he asks.
- WebFetch on pasted links is a prompt-injection path. Edits land pending and approve is refused, so the worst case is bad pending text, visible in Changes.
- The octopus now does different things on author and reader pages. Accepted: only Blake sees the author page.
- Two drivers can confuse: which one answered? The heartbeat lock stops double answers; the sheet does not name the driver.
- Text-only agent replies read worse than a chat app's formatted ones. Kept on purpose (no markup from the agent); lists arrive as plain lines.

## Not inspected

`author-client.ts` beyond menu and live hooks (grep); how the author token reaches the page and whether `open` can carry it safely; `walkthrough.ts` store internals (doc-bound today, per `server.ts:581-599`); `versions.ts`; `tests/wave2-no-ai.test.ts` contents (12-08 research says it pins ask kinds and the simplify slot, which this pick does not touch); DESIGN.md tokens for the sheet. The Anthropic terms page was not re-read; R1 rests on research 09.
