# S19b `docto start` (slice 7 of docs/research/2026-12-09-octopus-ux-pass.md)

Goal: Blake runs `docto start` and never opens a terminal again for an existing doc. Claude picks below; no open questions.

## CLI: `docto start [folder] [--port N] [--no-open]`
- folder defaults to cwd; must exist and be a directory.
- Newest doc: the most recently modified `.md` in the folder or one level of subfolders (skip `reviews/`, `.docto/`, `node_modules/`, dot folders) that parses with no errors via `parseDoc`. None: stderr `No doc in <folder>: make one with docto new <file.md> --guided` and exit 1 (S19c adds a start page later).
- Serves that doc in author mode, same as `serve <file> --author`, reusing serve's code path (shutdown handlers, printed line).
- Port: default 4747; on EADDRINUSE with no explicit `--port`, retry once on port 0 (any free). Explicit `--port` in use: error, exit 1.
- Runner on at start: the server starts it through the same function `/author/agent start` uses (add a `runner: true` server option, not a self-POST). If start is refused (listener beat fresh, claude not found) print the reason, keep serving with runner off.
- Opens the browser: `open <url>` on darwin, `xdg-open` elsewhere, spawned without a shell, detached, errors ignored. `--no-open` skips.
- Help text line for `start` next to `serve`.

## Sheet (src/agent-client.ts), from `/author/live` `runner` + `listenAgeMs`
One status row (the existing `#ag-off` spot):
- runner off and listener stale: "Agent is off" + text button **Start** (POST `/author/agent {action:"start"}` with the author header).
- runner running, busy null: "Waiting" + text button **Stop**.
- runner running and busy: stage lines show as today; Stop stays.
- runner off but listener fresh (Monitor driver): "Waiting", no button (cannot stop Monitor from here).
- Start/Stop error: the server's `error` text in the row, button stays.
- Buttons disable while their request is in flight (no double POST). Row updates on the next live poll, no optimistic flip.
- Implied UI: plain text buttons in the row, no icons, no hint text. Tokens from DESIGN.md. Works 390 and 1440, light and dark.

## SKILL.md "Conversation" section
In skills/doctopus/SKILL.md (and the .claude/skills/docto copy if it mirrors it): how author messages reach an agent by either driver: `docto listen` under Monitor, or `docto start` (runner, one `claude -p` per message, resumed per conversation). Final message is the reply; stage lines via say; never approve; edits land pending. Under 25 lines.

## Out of scope
Start page with no doc (S19c), Record in composer (S20), tests (deferred).
