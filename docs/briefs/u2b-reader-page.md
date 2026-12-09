# U2b: the reader page reads as a reader's

In place in this worktree, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred: write none, keep `npx tsc -p .` green), "Reader mode" in docs/research/2026-12-09-ux-review.md, memory rule: implied UI, no hint text.
GOTCHA: src/ask-client.ts is String.raw: single escapes, \u escapes ASCII.

Build (reader = not isAuthor(); author page unchanged unless said):
1. Optional frontmatter `ask:` (one line, plain text, length-capped, same control-char rules as titles) shows as one quiet line under the title on both pages, hidden when absent. Header row: src/decisions-view.ts:196. Add `ask:` to the showcase copy at $S/u1/showcase.md to check.
2. Composer: echo the selected quote (short, muted, clamped to 2 lines) at its top. In suggest mode the send button says "Suggest" and the reason box sits below the edit.
3. Readers never see "Not reviewed yet" rails/labels or "Showing N of N blocks" (src/render.ts:336, records.ts:47, reader.ts:466).
4. Comments panel for readers: plain list plus Next; tabs, Mine, section filter, sort and the key hint show only past 10 comments.
5. Phone header count reads "6 comments", not a bare "6".
6. At 390 the octopus never covers body text (page foot room or side inset).
7. First-time cue, readers only, no text: the first paragraph hovered gets a faint highlight once per browser (localStorage), pointer devices only, off under reduced motion.

Acceptance: walk 4821 (reader) and 4820 (author) at 390 and 1440, screenshots into docs/render-check/u2b/. Author page shows nothing new except the `ask:` line.

Servers: `npm run build`; `pkill -f u1/showcase.md`; then
`S=/private/tmp/claude-501/s/604133264578/scratchpad; nohup node dist/cli.js serve $S/u1/showcase.md --author --port 4820 >$S/u1/a.log 2>&1 & nohup node dist/cli.js serve $S/u1/showcase.md --port 4821 >$S/u1/r.log 2>&1 &`

Report, first line: done / not done per item, files touched, anything cut.
