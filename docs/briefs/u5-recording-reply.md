# U5: a recording gets a plain-English reply first, changes after "go ahead"

In place, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred, keep tsc green). Implied UI. GOTCHA: String.raw client files: single escapes, \u escapes ASCII.

Blake: "Give me in plain English: based on the recording, these are the things I noticed and this is what I'm probably going to change. Just text." Copy and edge cases: docs/ux/u5-recording-journey.md (follow it).

Today: src/runner.ts WALK_RULES (~116) edits the doc at once as pending records; the page shows review marks and diffs.

Build:
1. Walk turn changes nothing: read-only docto tools for walk items. WALK_RULES asks for spec §2: "Mainly:" line first (never housekeeping), "What I noticed" (m:ss, his words, every point incl. review asks, max 7), numbered "What I'd change" (Docto points under "About Docto, not this doc"), each noticed line answered, up to 3 "Also found" from review asks, ends "Go ahead with these?". Max 14 lines.
2. Page: that reply reads as text, two headed lists, no review marks/diff/Keep-Undo. Under it one "Go ahead" button plus the existing reply (type/dictate).
3. "Go ahead" or a typed/dictated reply is a normal note on the same thread, tied to that recording's plan; that turn makes the changes as pending records, then "Done." and one line per number (or "Could not: reason"). Ambiguous reply: restate, don't edit.
4. Progress copy per spec §1 (agent-client.ts ~122-145): new step 3 "Writing up what I noticed", no "editing" before Go ahead; too-short and failure replies.
5. Spec §4: reload restores reply and pill; a second recording queues; older reply labelled "From your m:ss recording".

Live check: you can't run servers or the runner. Run `npm run build`. Tell the coordinator how to show a walk reply without the runner (fixture say line or reply.json) and what to look at at 390 and 1440.

Report, first line: done / not done per item, files touched, anything cut.
