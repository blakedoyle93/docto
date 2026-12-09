# U2a: card weight and reader permissions

Work in place in this worktree (branch fable-s26a-suggest). No new worktree, branch or commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred: write none, keep `npx tsc -p .` green), C2 in docs/research/2026-12-09-walkthrough-gaps-2.md, Reader item 1 in docs/research/2026-12-09-ux-review.md.

GOTCHA: src/ask-client.ts is a String.raw template: single escapes ("\n", /\s/), keep \u escapes ASCII.

Build:
1. Card actions: Reply for everyone. Resolve only for the author (isAuthor()) or the comment's writer (a.reader matches me(), case-folded; not repliers). Mark FYI and Discard go under a quiet More, same two people only. Today all show unconditionally (~ask-client.ts:1205, :1393).
2. Discard stops hiding: the card stays, struck through, collapsed to one line, with Restore (same people). Check list, count and filter paths that drop discarded items. `share`/export keep leaving discarded out.
3. Card header: name · relative time. Drop Qn, the kind label and OPEN; resolved shows a tick. Keep the target chip (U4 replaces it).
4. Composer: label "Needs a reply or action" becomes "I need an answer".

Acceptance: reader page, someone else's comment shows Reply only; your own shows Reply, Resolve, More. Author page shows Reply, Resolve, More on every card. Discard then Restore survives a reload. Screenshots at 390 and 1440 into docs/render-check/u2a/.

Servers (this build): `npm run build`, then `pkill -f u1/showcase.md`, then from the worktree:
`S=/private/tmp/claude-501/s/604133264578/scratchpad; nohup node dist/cli.js serve $S/u1/showcase.md --author --port 4820 >$S/u1/a.log 2>&1 & nohup node dist/cli.js serve $S/u1/showcase.md --port 4821 >$S/u1/r.log 2>&1 &`
Reader name: set it the way the composer asks.

Report, first line: done / not done per item, files touched, anything cut.
