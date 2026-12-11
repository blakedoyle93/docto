rr-p4: items 1-4 done, plus the two rr-p3 follow-ups. Commits: 2a015f8 (item 1), 0679c7b (item 2), 3bab87b (item 3), 05fdf30 (merged main with rr-p3), 5864124 (follow-ups a+b), plus this one (proof and results). Tests: tests/rr-p4.test.ts 25/25. With rr-p3, rr-p1, help, listen-notes and listen-cli: 106/106. tsc green. Nothing was cut.

## Items
1. **Same-machine reader route** (2a015f8): `/reader/walkthrough/<id>/(chunk|done)` in src/server.ts. It needs no token, takes one recording at a time (409), refuses over 20 min + 60 s (413), and requires `reader` in the done body (`checkReaderName`). A refused done aborts and frees the slot. The manifest gets `role:"reader"` and `reader`, signed with the listen key.
2. **`docto record import [<doc.md>] <file.docto-rec> [--reader NAME] [--force]`** (0679c7b), in src/record-import.ts:
   - Opening: lstat, O_NOFOLLOW|O_NONBLOCK, then fstat. The file must be regular with nlink 1, so a link or FIFO is refused.
   - Checks: magic, the header capped at 8 MB + 64 KB, mediaBytes equal to the rest of the file, cleanDone, 20 min, the media's magic bytes against its mime, and a reader name (the flag, else the file).
   - It refuses a recording made on another doc unless `--force`. A bad id gets a fresh one, and "already imported" is refused.
   - It writes through `WalkthroughStore({maxMs: WT_READER_MAX_MS})`, the same writer as the route. Stdout is `walkthroughs/<id>`. It has a help entry.
3. **Static Save recording** (3bab87b), in src/walkthrough-client.ts:
   - **Container:** the magic line `DOCTO-REC 1\n`, one JSON header line, then the raw media. It needs no base64 (+33%) and no zip or CRC code in the page, the media is already compressed, and the import copies it straight across.
   - **Detection:** `wkNoServer()` = `!wkTok()&&location.protocol!=="http:"`, decided at start. It is the page's own rule: render.ts fileOnly rewrites it to `true` in a built page, whose CSP is connect-src 'none' anyway. Deciding at start means no chunk is lost waiting for a 404, and a served page with a passing network error never turns into a download.
   - Chunks stay in memory, with the 1 GB cap. On stop the page downloads `<doc>-<id>.docto-rec` and the pill says "Downloaded as … Send that file to the author."
   - The reader done body now carries `reader` from localStorage `docto-name`. There is no row (P5 draws it). A cancelled picker still records voice and log only.
4. **Proof** (real Chrome, fake devices, port 5221; script in docs/render-check/reader-save/proof.mjs):
   - A served non-author tab recorded, and walkthroughs/<id>/ landed with `role:"reader"`, `reader:"Mara"`, a signature, and a start event with role reader.
   - A built page opened from file:// downloaded `d-wt-….docto-rec` (it starts with `DOCTO-REC 1`). `docto record import <file>` exited 0 and wrote the same manifest keys (sameShape true), with role reader and the 3 files.
   - Shots: docs/render-check/reader-save/saved-390.png and saved-1440.png. The "Record" button at the top left is the proof's stand-in for the P5 row.

## rr-p3 follow-ups (5864124)
- **(a) Role is now signed.** signWalkthrough signs a reader recording under tag v3, which also covers `role` and `reader`. An author's recording stays v2, so the ones on disk still verify. If the role is stripped, the name changed, or the log's start event rewritten to author, the recording fails verification and never reaches `unanswered` or the author path. Tested, and the tests were red before the fix.
  - The rr-p3 test fixtures signed v2 and only then added the role. They now sign with it, and the "author path" test re-signs as a real author recording.
- **(b) listen keeps quiet.** listen.ts never prints a reader's recording, neither live nor in the backlog. `unanswered` still returns it, marked `role:"reader", reader`, so the runner can give it a reader's turn. LISTEN_HELP says so.

## Known, not this lane
- 11 Chrome tests in tests/walkthrough.test.ts fail with main's walkthrough-client.ts too (checked): the Menu row markup on main no longer matches `class="hm-i"`, and most of the rest are 30 s timeouts.
- 2 lens tests in tests/walkthrough-fixes.test.ts fail on main too. 3 lens tests in edit.test.ts are leftovers from the lens removal.
- For P5: a served reader with no name loses the upload (done aborts it). Ask for the name before start.

LANE DONE
