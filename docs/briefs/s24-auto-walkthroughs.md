# S24 Auto walkthroughs (ruling R4, docs/research/2026-12-09-walkthrough-gaps-2.md)

Goal: Blake records a walkthrough and never has to tell anyone. While `docto start` (or the sheet's Start) has the runner on, a saved recording is picked up, transcribed, read against the doc, and answered with pending edits plus a reply, with each stage on the page. Claude picks below; no open questions.

## Queue
- The runner takes walkthroughs as well as author notes, from the same `unanswered()` source (`listen.ts:173,187`: finished, signed, names a doc here, no `done` said). Oldest first, interleaved with notes by time. Same tried-set, backlog cap and beat lock as notes.
- A walkthrough counts as answered only by `say done` to its id (unchanged protocol).

## Transcribe: the runner does it, not the agent
- Stage `transcribing`. Fixed argv, no shell, `execFile`-style, each step with a timeout:
  1. `ffmpeg -nostdin -loglevel error -i <media> -ar 16000 -ac 1 -y <rec>/audio.wav` (only when `hasAudio`).
  2. `whisper-cli -m <model> -f <rec>/audio.wav -ovtt -of <rec>/transcript -np`. Model: `whisper:` in docto.config if set, else the first `ggml-*.bin` in `~/.cache/whisper-models/`.
  3. Frames: `ffmpeg -ss <s> -i <media> -frames:v 1 -vf scale=1200:-2 <rec>/frames/f-<s>.jpg` at the start of each transcript segment, deduped to one per 5 s, max 30. Video only.
  4. Delete `audio.wav` after. Keep `transcript.vtt` and `frames/` in the recording folder, 0600 files, so a rerun skips steps already done.
- Missing ffmpeg, whisper-cli or model: reply in plain words what is missing and the brew line (`brew install ffmpeg whisper-cpp`, model download URL from whisper.cpp), say done. Never hangs.
- Paths: media path comes from the signed manifest, resolved inside the recording folder (refuse anything that escapes it).

## Agent turn
- Stage `reading`. One `claude -p` turn (same flags, denies and strict MCP as notes). Read scope adds the recordings root when it is outside the doc folder.
- Prompt: doc path, recording id, duration, window size; the transcript as `m:ss text` lines; per line, what the pointer was over (recordId from the events log, clicks, scroll) in that span; the frame paths to Read. Rules: list each gap the person raised with its time; fix what is clearly a doc fix as pending edits through the docto tools; anything about the tool itself rather than this doc goes in the reply as "about Docto, not this doc"; final message is the reply.
- New conversation per walkthrough (no resume).

## Back on the page
- Final message posts as the agent's reply in the walkthrough's thread (the id the conversations list from S18 already uses for walkthrough say lines), so it reads as a conversation: the recording, then the reply.
- `say done` text: first line of the reply, cut to 280.
- Stage lines `heard`, `transcribing`, `reading`, `editing`, `done` show as today.

## Out of scope
Menu-first octopus and dictation (S25), comment card work (C1, C2), tests (deferred).
