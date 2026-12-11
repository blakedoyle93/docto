# Lane rr-p1 results (Reader Record P1)

All 3 items done. tsc green. tests/rr-p1.test.ts 13/13. Full suite not run (tests deferred).

| Item | SHA | Red first | Proof |
|---|---|---|---|
| 1 Recorder + pill on every page, no token -> no token header + reader path | 3be6527 | yes (3 failed) | rr-p1 tests; reader walk below |
| 2 Log v2 in client + cleanEvent, v1 unchanged | 6793df0 | yes (4 failed, v1 passed) | rr-p1 tests; events.jsonl from both walks |
| 3 Reader cap 20 min, author 60, exported | 2da221b | yes (2 failed) | rr-p1 tests |
| Follow-up: log sorted by t; reader pages call walkWire; shots | fe1636b | no (string test written with the fix) | walks below |

## What changed
- `walkScript` + `WALK_CSS` moved out of `authorScript` into `render.ts` for every page (author, reader, static). AU_TOKEN/auEl/auSay are read at call time; reader pages get small stand-ins (`wkEl`, `wkVoice` with its own live region).
- `WT_READER_UPLOAD = "/reader/walkthrough/"` (P4 builds the route; same `<id>/chunk?seq=` and `<id>/done` shape). `WT_READER_MAX_MS = 20 min`. `WT_LOG_HASHES_MAX` 2000, `WT_LOG_VIEW_MAX` 40. All in `src/walkthrough.ts`.
- Log v2 per docs/research/2026-12-11-reader-record-log-v2.md (copied unchanged). Notes for rr-p3:
  - `el` is kept only with a valid `recordId` and only when the `[data-el]` belongs to that record; checked with `validElementKey`, max 120.
  - `hashes` is a null-prototype object after cleaning (a record id may be `__proto__`); hash shape `^[0-9a-f]{8,64}$`.
  - `view` may be `ids: []` (nothing half on screen). First view is re-logged at media start.
  - open/close come from record `<details>` toggles and from `[aria-expanded]` controls inside a record.
  - Log is now stably sorted by `t` before `done` (v1 already backdated `select` by its 300 ms settle).
- Reader pages call `walkWire()`; with no `#mi-record` it does nothing. P5 only has to draw the row.

## Browser proof
- Author, `docto start` (port 5205), Record 20 s at 1440: media.webm 590 KB, video+audio, transcript.vtt, frames, reply.json; page shows "Go ahead with these?" card. Log: start v2 role author + hashes, view/move/select/open/close/click/stop, monotone. No page errors. Shots: author-recording/saved/processed-1440.png. (Same pass also on the pre-follow-up build, port 5201.)
- Reader page render-check: full-page screenshots byte-identical to base 7f8c8de at 390 and 1440 (reader-new-* vs reader-base-*).
- Reader recording (row injected by the test, since P5 owns it; uploads intercepted, since P4 owns the route): 7 posts, all to /reader/walkthrough/<id>/chunk|done, no x-docto-author header, start `role:"reader"` with hashes, views, clicks, monotone, no page errors. On problem-doc.md moves carry `el` (chart element "B"). Shots: reader-recording-1440.png, reader-recording-elements-1440.png.

## Skips and notes
- tests/walkthrough.test.ts: removed one line asserting the reader page has no `getDisplayMedia` (now intended). 11 Chrome tests in that file fail identically on base 7f8c8de (stale "Record" menu label and pill text); not touched.
- Reader cap is enforced in the client; the server-side check is P4's (constant exported).
- `wkCapWords` names the role's limit in the stopped-early line ("60 minute" for the author, as before).

LANE DONE
