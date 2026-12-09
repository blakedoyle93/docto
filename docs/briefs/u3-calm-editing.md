# U3: calm author editing

In place in this worktree, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred: write none, keep `npx tsc -p .` green), "Author mode" in docs/research/2026-12-09-ux-review.md. Rule: implied UI, at most one subtle hover affordance per record, no hint text, nothing new at rest.
GOTCHA: String.raw client files: single escapes, \u escapes ASCII.

Build (author page only; reader page unchanged):
1. One editor at a time: opening another saves the first. No Save/Cancel row. Save on blur and Cmd/Ctrl+Enter, Esc cancels, a short "Saved" tick in the margin. Saving must keep today's write path and conflict handling (base hash, undo).
2. Delete leaves the Save row: a small "…" shown only while a record is being edited opens Delete; after Delete, an Undo toast (uses the existing undo).
3. Hover cue: a 1px left rule on an editable record on hover (pointer devices), nothing at rest.
4. Comments inbox with nothing in it: one line, no tabs/filters/key hint/Import button, and it does not open by itself on load. The "N open" chip hides at 0.
5. Sign-off all (R1 ruling stays): after it runs, an Undo toast that puts back exactly the records it signed off (person's click; no agent path may approve, see Approval wall in the checklist).
6. Rail collapse target is 24px and shows on rail hover.

Acceptance: walk 4820 at 390 and 1440: edit, click a second paragraph (first saves), Esc, Cmd+Enter, delete + Undo, sign-off all + Undo, empty inbox on a doc with no comments. Reader 4821 unchanged. Screenshots into docs/render-check/u3/.

Servers: `npm run build`; `pkill -f u1/showcase.md`; then
`S=/private/tmp/claude-501/s/604133264578/scratchpad; nohup node dist/cli.js serve $S/u1/showcase.md --author --port 4820 >$S/u1/a.log 2>&1 & nohup node dist/cli.js serve $S/u1/showcase.md --port 4821 >$S/u1/r.log 2>&1 &`

Report, first line: done / not done per item, files touched, anything cut.
