# S19a Runner spec (slice 6 of docs/research/2026-12-09-octopus-ux-pass.md)

Ruling 2026-12-09 (reversed same day): the runner spawns Blake's **signed-in Claude Code**, unmodified. Docto never reads, stores or passes a credential. No `--bare`, no API key.

## src/runner.ts
`startRunner(folder, opts) -> { ok: true, runner: { stop(): void; state(): { busy: string | null } } } | { ok: false, error }`
- Refuse, no spawn: `claude` not found on PATH (also try `~/.local/bin/claude`) -> "Claude Code is not on this computer."
- Refuse while another answerer's beat is fresh (listen or another runner; `presenceAgeMs` under 15 s and pid not ours). Write the same beat as listen (`live.ts writeBeat/startBeat`), adding `by: "runner"`. `listen` must also refuse while a runner beat is fresh.
- Queue: `unanswered(folder, loadKey(false))` from `listen.ts`, kind `review` only (walkthroughs later). Poll every 2 s plus the reviews watcher if cheap. Oldest first, **one turn at a time**.
- Conversation: the note's thread id (`to`, else its own id). Map thread -> session_id in `<folder>/.docto/runner-sessions.json` (atomic write). `--resume <id>` when known.
- Spawn, no shell, prompt on **stdin** never argv:
  `claude -p --output-format stream-json --verbose --mcp-config <file> --append-system-prompt <skills/doctopus/SKILL.md text + runner rules> --allowedTools <list> --permission-mode dontAsk [--resume id]`, cwd = folder, env = process.env.
  - mcp-config file under `.docto/`: `{"mcpServers":{"docto":{"command": process.execPath,"args":[<this build's cli.js>,"mcp",folder]}}}`. **Never `--allow-approve`.**
  - Allowed: the docto MCP tools, Read, Grep, Glob, WebFetch, `Bash(ffmpeg *)`, `Bash(whisper-cli *)`. Nothing else.
  - Prompt: doc name, record/quote if anchored, thread id, the author's text. Runner rules: reply in plain text, no links or markup; if a decision is needed, end with one question.
- Stream (one JSON per line, cap line size): first event -> say `heard`. `assistant` content `tool_use`: docto write tools -> `editing` (short target text), Read/Grep/Glob/WebFetch/docto read tools -> `reading`, ffmpeg/whisper -> `transcribing`. Throttle to 1 line per 2 s. `result`: save `session_id`; `subtype success` and `!is_error` -> write `result` as a reply `by: "agent"` via `actOnReview` (reviews-cli.ts), then say `done`. Otherwise reply "Could not finish: <errors/result, cut to 300>" and say `done`. Says go through `makeSay` + `appendSay`.
- 15 min cap per turn: kill (SIGTERM, then SIGKILL after 5 s), reply "Stopped after 15 minutes.", `done`. `stop()` kills the turn the same way, stops polling, removes the beat.
- A turn that crashes does not loop: mark the note tried in memory, skip it until restart.

## server.ts
`POST /author/agent {"action":"start"|"stop"}`, author token + checkDoc like `/author/versions`. Start -> `startRunner(dirname(cur.file))`; refused -> 422 `{ok:false,error}`. Stop -> stop it. `/author/live` adds `runner: {running, busy}`. Server close stops the runner.

## Not in this slice
`docto start`, page buttons (slice 7). Walkthroughs. Cost display.
