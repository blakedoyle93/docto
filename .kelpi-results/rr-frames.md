# Lane rr-frames (Reader Record P2) results

Items 1-3 are done. Item 4 is done except the agent step with frames (see below). Tests: `tests/rr-frames.test.ts` has 17 passing. `npx tsc -p .` is green. Full suite skipped (tests deferred). `grep -c rolldown/binding package-lock.json` = 48 (`npm ci`).

## 1. frameTimes across the whole recording: 1f77167
- The rule is unchanged while the gap-filtered segment starts fit in 30 and no silence is over 60 s, so short recordings get the same frames as before.
- Otherwise it uses 30 even slots over the whole length. Each slot takes the segment start nearest its middle, or the middle itself in a silence. Frames stay at least 5 s apart.
- Red first: 3 of 6 tests failed on the old rule.
- Real 15-min run: frames went from 0:18 to 14:44 (`f-18` ... `f-884`).

## 2. Windows: a6da8ad
- `windows()` in transcribe.ts cuts on the first segment start 3 min into a part, or on the clock when there is no speech. A tail under 90 s joins the part before. Under 4 min stays one part, and that prompt has the same shape as before.
- **Pick: one prompt with the parts marked** (the smaller change), not one prompt per part. Each part header shows its time span and its pointer slice ("pointer over A, B; selected ..."), then its lines, then "Frames in part k". walkthrough.ts is untouched.
- Red first: 5 of 7 failed.
- Real run: 5 parts (3:03, 3:02, 3:06, 3:02, 2:47) with 5-7 frames each. Prompt is 20,398 chars.

## 3. Progress: b66fd2f
- The runner maps each frame file to its part. A Read of a frame in a later part says `reading` "part k of n" at once, past the throttle, and never goes back. Other reading lines carry the same words.
- **agent-client.ts gets one line**, which shows that text as "Reading part 2 of 4" after "Listening to what you said". agent-client.ts is not on the avoid list, and r6-polish does not touch it. With no new component, the words could not show without that line.
- One part, or frames that cannot be Read (audio-only), keep the old words.
- Limit: progress is driven by frame Reads. In the real run the agent did Read part 1's frames in order.
- Red first: 3 of 4 failed. The pill test runs `agentScript()` with stubbed globals.

## 4. End-to-end timing (Apple M3, other lanes running, load avg 10-56)
- **Synthetic WebM:** 15:00 with `testsrc2` at 1440x900, 30 fps, VP8 at 1 Mbps, plus the coordinator's `say` speech WAV as Opus at 64k. `-live 1` was used, so there are no cues and no duration, like MediaRecorder. 123 MB.
- **Real Chrome MediaRecorder check:** a 90 s canvas capture at the app's settings came out as VP9. It had **a keyframe every ~4 s (100 frames)**, and seeks took 0.05 s.

| Stage | Time |
|---|---|
| ffmpeg audio extract | 0.7 s |
| whisper small.en (142 cues) | 100.4 s (the coordinator measured 74.8 s at lower load) |
| 30 frame seeks, keyframe every 10 s | **2.1 s total** |
| 30 frame seeks, only one keyframe (worst case) | 165 s total (0.5 s at 1:00, 5.9 s at 7:30, 11.7 s at 14:40) |
| Agent step (`claude -p`, frames denied, see below) | 31 s, 8 turns, $0.42, 44k cache-create + 79k cache-read tokens |

- **Seeks:** fast for real Chrome recordings, because keyframes come every 100 frames. Slow only with a single keyframe, which Chrome does not produce. A one-line arg cannot help that case: `-noaccurate_seek` would return frame 0. No fix made.
- **Agent step: frames not measured.** My allow rule was `Read(/private/tmp/...)`, but absolute paths need `Read(//private/tmp/...)`. So all 6 frame Reads were denied, and the agent stopped and went by the transcript. It did Read part 1's frames in order (f-18 ... f-165), which supports the progress design.
- **Next:** rerun with the `//` rule to time the turn with 30 images.
- Scripts and media are in the session scratchpad `perf/` (time-prepare.mjs, mr-keyframes.cjs, agent.jsonl).
