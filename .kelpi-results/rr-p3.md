# Lane rr-p3 results (Reader Record P3: comment writer)

Branch rr-p3, base be5ef99. Not pushed, not merged.

## Items
1. DONE 46fb2a5: readerPrompt in src/reader-record.ts: windowed transcript + log v2 notes per line (on screen, pointer + el, selected, opened/closed, clicked); frames listed only for vague "this/here/that" lines the log cannot place. v1 and v2 logs read.
2. DONE 725e2c6: reader turn in runner.ts (prepareReader after transcription, cwd = recording frames dir, no resume). parseAnswer (JSON lines, max 50, 8KB/line) -> placeComments through validateRequest; quote via locateQuote + captureAnchor (<=280) else record-level; bad element drops to record; recordHash from the log's start hash.
3. DONE 66658bf: writeHeld -> reviews/<id>.json {reader, kind comment, fyi unless ask, from {walkthrough, t}, pending, held:true}; dedupe on (walkthrough, t, anchor, text); MAX_REVIEWS caps. Held reviews go to ReviewSet.held: off page GET /reviews, inbox, list_comments, build embed and counts.
4. DONE e277731 + bc9c4a8: stub fixture through startRunner (2 held, 1 dropped, read-only argv, cwd in recording folder; author recording keeps author path). Real claude -p run found a bug the stub could not: voice-only recordings passed an empty --allowedTools and claude exited 1. Fixed in bc9c4a8: no frames means --tools "" and no allow list.

Tests: tests/rr-p3.test.ts 29 green. npx tsc -p . green.
Neighbour tests: 37 failures (17 inbox/inbox-fixes, 20 across review/walkthrough/listen files) are identical on base be5ef99. Pre-existing, not rr-p3.

## Real run (claude -p, signed-in binary)
Scratch doc: examples/everything.md copy. 21 s voice-only reader recording ("Mara"), 4 spoken parts with 1 s gaps, events v2 with role reader.
- Transcribed by whisper-cli; reader turn 10 s wall time end to end.
- Landed 1 held comment: "15 minutes feels too short for people at work. Can you say why not 20?" on d-window-15, quote "15 minutes" (prefix/suffix filled, scope term), t 9, ask (not fyi).
- "And this line here, I don't get what it shows" with no record in the log: no line, correct (no frames on a voice-only recording to resolve it).
- "Sorry, my coffee went cold": no line, correct.
- "That part is really clear" after reading c-silent aloud (with "nobody is told" selected): no line. The model read it as thinking aloud. Arguably a FYI remark; prompt tuning call for P5 or later, not changed here.
- mine 0, so nothing reached the page.

## Notes for P4/P5
- role and reader are NOT covered by the manifest signature (listen-key.ts signWalkthrough v2). P4 should sign them (new tag) when it writes reader manifests. Either signal of "reader" takes the narrower path, so stripping role is the only way to get the author path.
- listen.ts still prints reader recordings to the author's Monitor agent as walkthroughs (untrusted:true); P4 should mark or skip role reader there.
- Read allow rules merge with the person's user settings, so a broad user Read allow could let the turn read beyond frames. No exit path (no Bash/Web/MCP), output lands only as held local comments. Voice-only turns now have no tools at all.
- READER_RULES says "You have one tool, Read"; on a voice-only turn it has none. Harmless (the prompt names no frames), worth a wording pass.
- from.t is whole seconds (matches readSpan); agent contract asks t in seconds.
- Held reviews are invisible to findReview/updateReview: P5 needs set.held for keep/drop.

LANE DONE
