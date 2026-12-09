# U5: a recording gets a plain-English reply first, changes after "go ahead"

In place, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred, keep tsc green). Implied UI. GOTCHA: String.raw client files: single escapes, \u escapes ASCII.

Blake: "based on the recording, these are the things I noticed and this is what I'm probably going to change. Just text." Then he says yep or corrects; THEN changes. Copy/edge cases: docs/ux/u5-recording-journey.md. Code facts: docs/research/2026-12-09-ux-benchmark/recording-agent.md "What should change in the U5 spec".

Today: runner.ts:116 WALK_RULES edits at once; card ends Next change / Keep all (agent-client.ts:509-524); replies clamp to 4 lines (agent-client.ts:18, 502-506).

Build:
1. Walk turn is read-only. WALK_RULES per spec §2: "Mainly:" first, "What I noticed" (m:ss, his words, every point incl. review asks, max 7), numbered "What I'd change" (Docto points under "About Docto, not this doc"), each point answered, up to 3 "Also found". If unsure what it heard, ask ONE question instead of a plan. Ends "Go ahead with these?".
2. Card: plan text shown in full (no clamp, no More), two headed lists, no review marks/Keep. "Go ahead" is the one solid button below it; typed/dictated reply still works ("all but 2").
3. Go ahead / reply = a note on the same thread tied to that plan; that turn writes pending records, replies "Done." + one row per number that jumps to its record ("Could not: reason"), and the existing Keep all N stays on that card. Ambiguous reply: restate only.
4. Progress per spec §1: new "Writing up what I noticed", no editing wording before Go ahead; too-short and failure replies.
5. Spec §4: reload restores; second recording queues; older plan labelled "From your m:ss recording".

Live check: you can't run servers/runner. `npm run build`; tell the coordinator how to show a walk reply without the runner and what to check at 390/1440.

First line: done/not per item, files.
