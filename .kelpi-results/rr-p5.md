rr-p5: items 1-6 done, plus two bugs the walk found. Branch rr-p5 from main b7eabd5, 10 commits, not pushed. Tests: tests/rr-p5.test.ts 20/20; with rr-p1, rr-p3, rr-p4 and rr-frames, 104/104. tsc green. Nothing was cut.

## Items
1. **Reader Menu Record row** (44a8a81): the reader's Menu gets the author's `#mi-record` row, the same two-line row and pill. A reader with no name gets the comment form's name step over the launcher first (`askWho`). Recording starts once the name is given. A served reader is told "Sent to the author." A built page saves the .docto-rec as in P4.
2. **Author keeps or drops** (a712f50):
   - **Where:** the Comments panel, in the `.ap-import` band at the top (`#asks-held`). It is where the author already reads and acts on comments, and Import comments previews third-party comments in that same band before they land.
   - **Server:** `GET /author/held` and `POST /author/held/<id> {action: keep|drop}`, author token plus checkDoc. Keep takes off `held`; the comment stays pending, keeps fyi and from, and counts against the page's room (checkRoom). Drop removes the file under its lock (`dropHeld`). Held comments are never in GET /reviews.
   - **reviews.ts:** findReview and updateReview take `{held: true}`. Without it, findReview names a held id as held.
   - **Client:** one h3 per recording ("From Mara's recording"). Each item shows what it is on (words or part, record, section), the words, an m:ss button that reuses the agent card's fold-out ("Mara said, 0:09 to 0:18", words and frame), then Keep and Drop. Focus moves to the next item, or to the heading.
   - The Menu's Comments row says "· N from a recording", so it shows while any wait. agFoldPaint now looks at the whole document, and agFoldFill says "<name> said" when `st.who` is set.
3. **Kept card cue** (528f9e5): one graphite line under the card's words, "from a recording · 0:09". On the author page the m:ss opens the same fold-out; on a reader's page it is plain words. cleanAsk keeps `from` only in its own shape and always strips `held`.
4. **Prompt pass** (1312ce8): `readerRules(frames)` replaces READER_RULES. A voice-only turn's rules say it has no tools. The prompt tail now says a plain remark, praise included ("that part is really clear"), gets a line without ask. In the real run, the praise landed as an FYI comment on the record the pointer was on.
5. **Walk** (35fb311): scratch copy of examples/everything.md. `docto start` on 5230 (author, runner) and `docto serve` on 5231 (reader), same folder.
   - The reader tab used Chrome fake devices, with the mic fed a spoken WAV made with macOS `say`. The pointer rested on c-silent, then on d-window-15. Name step, Record, then "Sent to the author."
   - A real `claude -p` reader turn placed 2 held comments: the praise as FYI on c-silent, and "why not 20?" as an ask on d-window-15 with quote "15 minutes".
   - The author kept the ask and dropped the praise. The dropped file is gone. The kept one is pending with no held flag. Reader page: cue in words, no button.
   - Shots in docs/render-check/rr-p5/ (I looked at them): name-step 1440/390 light+dark, held and held-fold 1440/390 light+dark, after-keep, after-drop, kept-card and kept-fold 1440/390 light+dark, reader-kept-card-1440. Scripts: proof-record.mjs and proof-author.mjs.
   - The walk led to three UI fixes in the same commit:
     - Name the record and section in the held item, not "the whole record".
     - Let the held band use the panel when the list is empty.
     - Drop "No comments yet." under waiting held comments.
6. **Critic items** (a63f934):
   1. Every ffmpeg run (audio and each frame, author recordings too) gets `-t ceil(durationMs/1000)+60`. Tested with a fake ffmpeg that logs its argv.
   2. READER_DENIED adds `mcp__*`.
   3. Held comments get their own caps, HELD_MAX 200 per doc and HELD_MAX_BYTES 4 MB, and writeHeld no longer counts the page's MAX_REVIEWS or bytes. reviewsFolderSize counts this doc's held files apart (`held: {files, bytes}`), so they stay out of checkRoom and the import's folder limit.
   4. cleanDone keeps only the first start event.

## Found in the walk (fixed, red test first)
- **9adc2d5:** `docto start` in the doc's own folder (no folder, or ".") ran with the agent off: "The folder's path has characters the agent's tool settings cannot hold." The runner got the relative ".", which cannot be a Read rule. It now gets resolvePath(dirname(file)). main has this bug too.
- **4aff38d:** a reader line's pointer notes ran to the next line's start, so a scroll made in the pause was pinned on the line before it. In the first real run that put the praise on d-window-15 (and listed its screen). The notes now end 1.5 s after the line's words (LINE_SLACK_MS).

## Known, not this lane
- tests/r1-page-c-chrome.test.ts "a reader's Menu has the same three groups with its own rows" now fails, because a reader's Menu has the Record row. It needs re-pinning when tests are taken up (tests deferred). "review is said once" and "lens tooltip" there may already fail on main. That file rewrites docs/render-check/*.png: run `git checkout -- docs/render-check` after it.
- tests/round-trip.test.ts: 2 Chrome tests (import preview, Import anyway) fail on base b7eabd5 too (checked in a clean worktree).
- At 390 the launcher sits half off the right edge (button x 343, width 72, viewport 390), on a plain page too. This lane did not cause it.
- Whisper dropped a short phrase ("That part is really clear.") on its own, 2 s into silence. A longer remark was transcribed. This is the transcriber, not the prompt.

LANE DONE
