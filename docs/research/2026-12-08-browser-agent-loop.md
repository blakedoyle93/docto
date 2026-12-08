# Browser agent loop: status, talk-back, diffs, versions, Simpler / More detail

Date 2026-12-08. Researcher, read-only. Branch `oneview-s3a-draw`. Size L (4 ideas, 3 channel options, touches the approval wall).

**Pick: keep the channel Docto already has (browser -> `serve --author` -> signed note -> `docto listen` under Monitor -> the person's own Claude Code session -> MCP/CLI edit -> file watcher -> SSE -> page redraws) and build the missing return half. Do not add a server-side model call yet.** Build in this order: D (Simpler / More detail, S), A (live status + talk-back, M), C (checkpoints + one-click revert, M), B (proposals with diff, approve or auto-apply, M/L). A server-run agent (Messages API, not the Agent SDK) is a flip option for later, only if Blake wants the browser to work with no Claude Code session open.

Confidence: high on what exists and on the order; medium on B's shape (propose-first vs. review-after, needs Blake's call); low on Monitor's real-world lifetime (single-source, not re-checked).

## Frame

- Decision: how Blake talks to the octopus and sees its work from the browser, and what to build first.
- Owner: Blake. Crux (what would change the pick): whether he accepts a Claude Code session being open while he works in the browser (skill already assumes it, `.claude/skills/docto/SKILL.md:72`), and whether he wants Docto to start spending API tokens. Docto removed that on purpose one day ago (commit `5347b65`, "Wave 2.1: the page makes no AI calls").

## What exists today (verified in this worktree)

| Piece | Where | Tag |
|---|---|---|
| Author-only live redraw: `/events` SSE, debounced watch of the doc file, page calls `/author/page` and swaps what changed, leaves a half-typed edit alone | `src/server.ts:650-675`, `src/watch.ts:58-120`, `src/author-client.ts:885-944` (`auLiveDirty` at 904) | verified |
| The watcher sees only the doc file (`filename !== name` returns, `watch.ts:114`), so reviews, replies and any agent status never reach the page | `src/watch.ts:111-117` | verified |
| The page loads reviews once (`probe()` fetches `/reviews`); nothing refetches when the agent replies | `src/ask-client.ts:769-787` | verified |
| Author notes are signed with a key in `~/.docto` and `docto listen` prints one JSON line per new signed, pending, author-made note; reader and imported notes are never printed | `src/server.ts:781-801`, `src/listen.ts:20-58`, `listen.ts:43` | verified |
| Walkthrough: chunks then `done`, saved to `walkthroughs/<id>/`, manifest signed; `listen` prints an `event:"walkthrough"` line. Docto transcribes nothing; the agent runs ffmpeg + whisper-cli (skill steps 1-6) | `src/server.ts:568-588`, `src/listen.ts:64-107`, `SKILL.md:72-78` | verified |
| After Stop the page shows one pill line ("Walkthrough saved."). No progress, no conversation | `src/walkthrough-client.ts:43-52`, `:206-215` | verified |
| Highlight popup offers one action, Comment. `ASK_KINDS` is the single list; kinds are an open registry on the server (only shape-checked) | `src/ask-core.ts:68`, `src/server.ts:103-105` | verified |
| "Simplify/Explain" existed and called the model; deleted in `5347b65`. A test pins the page to Comment only and forbids `data-slot="simplify"` | `tests/wave2-no-ai.test.ts` (ASK_KINDS == ["comment"], slot list) | verified |
| Dry-run diff then Apply UI already exists for author edits (`auDiffNode`, `propose()`); server `previewChange` is a head/tail trimmed line diff | `src/author-client.ts:136,342-365`, `src/edit.ts:2039-2052` | verified |
| Batch route: edits in memory, one write, one undo step, base hash, `approvalLeak` check, refuses delete / set-doc / duplicate / keep-status | `src/server.ts:354-401` | verified |
| MCP writes are always pending, refuse approval and keep-status, and are tagged `agent` in undo so MCP can undo only its own change | `src/mcp.ts:182-184,241,388-400` | verified |
| Undo keeps the last 5 whole-file copies with a `what` label; redo 5. Page undo/redo route re-pends any approval the old copy held (`withoutRevivedApprovals`) | `src/undo.ts:11-13,138`, `src/server.ts:484-498`, `src/edit.ts:1967` | verified |
| Git-based "what changed" already feeds the page (`changelogCache`) | `src/server.ts:459`, `src/changelog.ts` | verified |
| A record knows its first and last line, and has `recordHash` | `src/records.ts:293-295`, `src/render.ts:136` | verified |
| Constraint text: local, own API key, no subscription credentials, no sign-in | `CLAUDE.md:6`, `docs/PLAN.md:10,311` | verified |

Drift: `docs/PLAN.md:139` still describes `/author/instruct`, `--instruct` and the draft route in the present tense before saying they were removed in wave 2.1; `SKILL.md:20` still says "Draft with my AI" is absent (correct). `ask-core.ts:64-66` comment is accurate. No other drift found in the files read.

## Channel options

| | 1. Session loop (status quo, finish it) | 2. Server calls Messages API with Blake's key | 3. Server runs Claude Agent SDK |
|---|---|---|---|
| Path | page -> server -> signed note -> `listen` (Monitor) -> Claude Code -> MCP/CLI -> watcher -> SSE | page -> server -> `POST api.anthropic.com/v1/messages` -> ops -> `runOp` dry run -> page diff -> Apply | page -> server -> `query()` -> spawns Claude Code binary with tools |
| Needs open Claude Code session | Yes | No | No |
| Cost / constraint | No tokens spent by Docto. Fits "Docto runs no model" | Tokens on Blake's key. Reverses wave 2.1 and `wave2-no-ai.test.ts`. Fits `CLAUDE.md:6` (own API key) | Same, plus a heavy dependency and a subprocess. Must run on an API key, never subscription login |
| Real progress ("thinking", per-tool) | Only stages the agent chooses to report | Server sees the stream: real | Server sees tool-use messages: real |
| Approval wall | Existing: MCP refuses approval | By construction: the model only returns ops; the person's click applies them | Needs `allowedTools`/`canUseTool` set up right; more surface |
| Speech to text | Agent runs whisper-cli (works today) | Docto would have to spawn ffmpeg + whisper, or skip audio | Same |
| Size | S to M | L | L+ |

Library facts (ctx7, fetched 2026-12-08): Agent SDK TypeScript is `@anthropic-ai/claude-agent-sdk`; `query({prompt, options})` takes `allowedTools`, `permissionMode`, `canUseTool`, `maxTurns`, `cwd`, `includePartialMessages`, and `createSdkMcpServer`/`tool` build in-process tools [verified, code.claude.com/docs/en/agent-sdk/*]. Anthropic TS SDK has `messages.stream`, `messages.parse` with `output_config: { format: jsonSchemaOutputFormat(schema) }` and `cache_control: { type: "ephemeral", ttl: "5m" | "1h" }` [verified, sdk helpers.md]. The deleted `src/anthropic.ts` already did the Messages call with plain `fetch` and a cached doc prefix, so option 2 needs no new dependency (`git show 5347b65^:src/anthropic.ts`) [verified]. Prior research (`docs/research/09-llm-providers.md:7-12`, fetched 2026-12-06) reads the terms as: products built on the Agent SDK use API keys; Docto must not touch subscription login. I did not re-fetch that page [unverified this session].

Channels (the push-into-session feature): fetched 2026-12-08, still a research preview. A custom channel needs `--dangerously-load-development-channels` every session, can be two-way with a reply tool, and fakechat is the official localhost-chat-page demo [verified, code.claude.com/docs/en/channels]. It would give real push without Monitor, but it is not stable. Stay on `listen`; revisit when it leaves preview. Earlier research reached the same view (`/Users/blakedoyle/supdoc-docs/review/live-feedback-research.md`, option B).

## Idea A: agent progress and conversation in the browser, talk back, hot reload

Today: hot reload of doc edits works (table above). Missing: any status, any conversation after a walkthrough, replies appearing without reload, and any way to know nobody is listening.

Smallest build (channel 1):
1. **Presence.** `docto listen` touches `<folder>/.docto/live/listen.json` every ~5 s. The server reads its age; the page shows nothing at rest, and says "Nobody is listening" only when Blake files something while it is stale. This is the biggest practical risk: talking to an empty room. Monitor's lifetime (about 30 min per prior research, public docs not checked) makes it real [unverified].
2. **Agent says.** New CLI `docto say <folder> --doc F --to <note-or-walkthrough-id> --stage heard|transcribing|reading|editing|done [--text T]` and an MCP tool `say`. It appends one sanitized line (`plainMsg`, length caps) to `.docto/live/<doc>.jsonl`. The skill's walkthrough steps (SKILL.md:73-77) each get a `say`. Server watches that file the way it watches the doc, pushes `event: agent` on `/events` (author only, same token check). Streams cap is 8 (`server.ts:652`); fine.
3. **Page.** Reuse the one pill slot next to the logo menu (`wkPill`) for the current stage, and open the existing comment-card style thread on click. Text only (`textContent`), no markup, no buttons that act. A walkthrough id becomes a thread; a normal note is already a thread (reply exists, `server.ts:190-197`).
4. **Replies live.** Watch `reviews/` too and push `event: reviews`; the page refetches (`probe`). Today replies need a reload (`ask-client.ts:769`).
5. **Talk back.** A short text field in the thread files a note `kind: "reply"` anchored where the thread is, through the same author-token `POST /reviews`; extend `listen.ts:note()` to report it (same signature, same pending check). No new trust path. Voice: OS dictation into the field (no audio handled by Docto), as decided in `project-live-feedback`.

Why not option 2 here: it would give true "thinking" text, but it reverses wave 2.1 and puts audio-to-text inside Docto. Stage lines from the agent are coarse but honest, and cost nothing.

Risks: forged `.docto/live` lines are local-only and display text, never actions (do not let status lines carry buttons or links). Walkthrough recording defers page reloads (`wkActive`, `walkthrough-client.ts:60`), correct and unchanged. The agent must be told, in the skill, to call `say`, or the line stays empty: a skill change, not a code guarantee. Prompt injection: the mic hears others; the skill already says to ignore it (`SKILL.md:72`).

Size: M. Two builders at most: (a) server watch + `say` CLI/MCP + presence, (b) page pill/thread/composer + listen kind.

## Idea B: per-section before/after diff, approve, or auto-apply

Today: the diff UI and Apply flow exist for the person's own edits. An agent's MCP write lands immediately as a pending record (the "propose" state is `status=pending`), and shows only in the agent's terminal reply. There is no proposal queue.

Two shapes, same UI:
- **B1, review after (cheap, comes free with C):** the agent writes as today; the page shows what changed since the last checkpoint, per record, with Keep or Revert this. Nothing new for the agent to learn.
- **B2, propose first (what Blake described):** new MCP tool and CLI `propose` writes `.docto/proposals/<id>.json {base, ops, note}`. Server lists them (`GET /author/proposals`), runs the existing batch dry run (`server.ts:385-392`, which can even return the drawn section HTML via `preview`) and the page shows a git-style diff card per section: Apply (calls `/author/batch` with the ops and base, from the page, with the author token) or Dismiss. The agent never writes the doc, so approval wall holds by construction. A stale base gives 409 as today.
- **Auto-apply:** one switch, held in server memory, off after restart, that makes the server run the same batch path on arrival. It grants "apply", never "approve a record". Keep the batch refusals (delete, set-doc, duplicate, keep-status) and `approvalLeak` (`server.ts:381`); add a test that after auto-apply no record is approved, stamped or kept approved. Show it as a small switch inside the status thread, visible only while a conversation is live (implied UI).

Recommendation: ship B1 inside C, then B2 only if Blake still wants a gate before text changes after living with B1. The pending state plus per-record revert may be enough, and B2 asks every agent to change its habits.

Risks: two different words, "apply" and "approve", will blur for Blake; label the buttons "Apply" and keep "Approve" for the record badge only (`docs/BUILDER-CHECKLIST.md:12-16`). A forged proposal file can only put a diff in front of him; he sees what the server computed, and base binding stops stale applies. Optionally sign proposals with the listen key (`listen-key.ts`). Size: B1 included in C; B2 M to L (new route, new store, diff cards, tests, render-check at 390 and 1440).

## Idea C: version log in meaningful chunks, one-click revert

Today: undo is 5 whole-file copies, one per write, labelled "set c1 (in the browser)". That is per-keystroke-ish and capped; git history shows only if Blake commits.

Smallest build:
- `src/versions.ts`: the server already sees every change (the watcher). A **checkpoint** is saved when the doc has been quiet for ~90 s after a burst of changes, or at named moments (walkthrough finished, agent `say --stage done`, Approve, page load of a new session). Stored under `.docto/versions/<doc>/` (self-ignored like undo, `undo.ts:151`) as `<time>-<sha>.md` plus an `index.json` with: time, who (page, agent, walkthrough id if any), and record ids added / changed / removed, found by parsing both versions and comparing `recordHash`. Keep the newest 50 and a byte cap.
- Page: a "History" row in the logo menu (not at rest in the page) listing chunks as "Agent changed 3 records after your walkthrough, 14:02", each with the diff. Revert this section/record, or the whole doc.
- Revert path: `POST /author/revert {version, ids?, base}`. Splice the record block (`line`..`endLine`) from the checkpoint into the current source; an added-since record is removed; a removed one is re-inserted after its former neighbour or refused with a message in v1. Then parse it (refuse on errors), run `withoutRevivedApprovals` and `approvalLeak`, and write through `writeWithUndo` so the revert itself is undoable. Same guards as the undo route (`server.ts:484-498`).

Risks: reinserting a deleted record, and a record whose links/evidence moved, are the hard cases; v1 may refuse them. Disk growth on big docs; cap it. A revert must never bring back an approval: reuse `withoutRevivedApprovals`. Size: M.

## Idea D: highlight -> Simpler / More detail

Today: popup has Comment only; the model-backed Simplify was deleted in wave 2.1.

Smallest build (channel 1, no model call from the page):
- Add two entries to `ASK_KINDS` (`ask-core.ts:68`): `simpler` (label "Simpler", key `s`) and `more-detail` (label "More detail", key `d`), `pill: true`, `text: false` so one click files a note, shown only on the author page (`askHtml(true)`). The server already accepts unknown kinds with a valid id shape. `listen` already reports them (it does not filter by kind).
- Skill rules, written once in `SKILL.md`:
  - Simpler: rewrite the selected passage (`set_record text=` or an `edit`), plain everyday words, common jargon is fine ("API", "login", "deploy"), explain a rare term once in a few words, never "like I'm five", keep every number, id and link, no longer than before. If the selection is a single term, add or point to a `term` record instead of rewriting.
  - More detail: do not lengthen the lead. Add a `depth=detail` record next to the target (folds out in place, per `feedback-simple-by-default`), stating only what the doc, its sources or Blake said; if nothing supports more, say so in a reply and offer a question instead of inventing.
  - Both: pending result, reply on the note with what changed, never approve.
- Tests to change on purpose: `tests/wave2-no-ai.test.ts` (kinds list and the forbidden `simplify` slot). Its intent, no AI call from the page, still holds. Render-check at 390 and 1440 for the wider pill (`CLAUDE.md`).

Channel alternative: server calls the Messages API for an instant inline suggestion with "Use this" (option 2). Better latency (seconds, streamed), but it brings back the key, the cost and a prompt that must treat the doc as hostile (`git show 5347b65^` shows the old design). Not needed for v1; revisit if the session round trip feels slow. Because notes only come from the author page, a reader on a shared copy never gets these pills.

Risks: latency is the agent's turn length; no visible reaction until it replies, so D benefits from A's status line. If Monitor lapsed, the click silently queues (A's presence check covers it). Size: S.

## Approval wall, as it applies to every idea

- No new path writes `status=approved` or an approval stamp. The only ones stay the page's own Set (`server.ts:500`) and MCP's `approve` tool when started with `--allow-approve`.
- Anything an agent says (status lines, replies, proposals) is data shown as text. It carries no controls that act on their own.
- Revert, undo, redo and proposal Apply all go through `withoutRevivedApprovals` + `approvalLeak`, and every apply carries a base hash. Add a failing test for each before the code (`docs/BUILDER-CHECKLIST.md:29-31`), and cap sizes, use `plainMsg` on echoed text, write files by temp + rename inside `.docto/` (`BUILDER-CHECKLIST.md:18-27`).
- Auto-apply is memory-only, per server run, and never covers delete, set-doc or any approval.

## Proposed slices, in order

1. **S1 Simpler / More detail (S).** Two ASK_KINDS, author-only pills, SKILL rules, update `wave2-no-ai.test.ts`, render-check. Accept: click Simpler on a highlighted passage, within one agent turn the record is rewritten pending and the page redraws in place; a reader page shows neither pill.
2. **S2 Live status (M, two writers).** Presence heartbeat from `listen`, `docto say` + MCP `say`, `.docto/live` watch + `event: agent`, `event: reviews` and refetch, page pill + thread. Accept: after Stop on a walkthrough the pill moves through the stages the agent reports; an agent reply appears with no reload; with no listener the page says so once.
3. **S3 Talk back (S).** Thread composer files `kind:reply`; `listen` reports it. Accept: typing a reply in the thread wakes the agent and its next edit lands on the page.
4. **S4 Checkpoints + revert + after-the-fact diff (M).** `versions.ts`, History in the menu, `/author/revert`, B1 diff view. Accept: revert one record restores its bytes, never an approval, and is undoable; a deleted record is restored or refused with a message.
5. **S5 Propose / Apply / auto-apply (M to L), only if S4 leaves a gap.** Proposal store, `propose` tool, diff cards, Apply, memory-only auto-apply switch.
6. **S6 Server-run loop (L), only on Blake's call.** Messages API (not Agent SDK) returning ops through `runOp`, local whisper-cli spawn, a visible cost line. Needs a decision to reverse wave 2.1 and the "Docto transcribes nothing" rule.

## Challenge: evidence against the pick

- The session loop dies whenever Claude Code is closed or Monitor expires; a browser-only Blake gets silence. Mitigation is the presence check, not a cure. If this bites in daily use, S6 is the answer.
- Stage lines depend on the agent following the skill; there is no way to force them. A dropped `say` looks like a stuck agent.
- B2 may be unnecessary if pending-plus-revert feels safe enough: unknown until Blake uses S4.

## Unknowns (owner Blake unless noted)

- Does he want a gate before agent text lands (B2), or is pending plus revert enough?
- Is a Claude Code session always open when he is in the browser? (S6 trigger.)
- Reversing wave 2.1 for S6: yes or no.
- Real Monitor lifetime and restart behaviour: Claude Code docs, not checked (owner: next builder, one test run).

## Not inspected

`src/author-client.ts` beyond lines 1-4, 115-365 and 880-950 (selected by grep), `src/ask-client.ts` outside lines 1-30 and 555-790, `src/edit.ts` beyond signatures, `src/render.ts`, tests other than `wave2-no-ai.test.ts` (list only), `docs/PLAN.md` beyond grep hits, `src/walkthrough.ts` internals, `src/listen-key.ts`. No code was run; no test was run; no screenshot taken. The Monitor tool's behaviour and the Agent SDK terms page were not fetched this session.

## Sources

- Repo files cited inline with line numbers (worktree `/Users/blakedoyle/repos/supdoc/.claude/worktrees/agent-aebd6e402a77c2ae7`).
- Prior research: `docs/research/09-llm-providers.md`; `/Users/blakedoyle/supdoc-docs/review/live-feedback-research.md`.
- https://code.claude.com/docs/en/channels (fetched 2026-12-08).
- ctx7 `/websites/code_claude_en_agent-sdk` and `/anthropics/anthropic-sdk-typescript` (queried 2026-12-08).
- `git show 5347b65` (wave 2.1) and `5347b65^:src/anthropic.ts`.
