# U6: use the whole page (edges, contents bar, comments beside drawings)

In place in this worktree, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred: none, keep tsc green). Rules: implied UI; a record's row never stretches for margin cards. GOTCHA: String.raw client files: single escapes, \u escapes ASCII.

Blake (walkthrough wt-20261209T044606-30f875, frames f-25, f-42, f-63 in /private/tmp/claude-501/s/604133264578/scratchpad/u1/walkthroughs/ are the coordinator's, ask if you need them described): "utilise more of the whole page", "the Doctopus title top left, move it to the edge", "the comments, if it's for this, should be on the right-hand side, we've still got space", "single chevron you can't even see exists, and why does it start down there? It should use the top of the page", "it's highlighting something and there's no comment, so what am I replying to?"

Build (both pages, from 1100px; phone unchanged unless a fix needs it):
1. Logo at the left edge of the bar (same inset as the contents bar), not aligned to the text column.
2. Contents bar starts at the top under the bar, not partway down. Collapsed: a clearly visible control at the same top spot (not a faint lone chevron). Open or closed, the text column and the comment column take the freed width; nothing jumps on toggle.
3. Comments on drawn records (flow, sequence, chart, options, tiles) sit in the right column beside the drawing, level with the part they're about where it fits, using the space right of the drawing; under the drawing only when the window has no room.
4. A card with no text (a "simpler" or "more detail" ask) says what it asks, e.g. "Asked for simpler wording", never a blank card or a lone highlight.
5. The anchor dot sits after the whole word, never inside one ("Notion h●ad").

Acceptance: 1440 and 1100 on 4820 and 4821: logo at edge; contents bar top aligned, toggle visible both ways; fl-today comments beside the flow; sum-north card names the ask; no dot mid-word; 390 unchanged.

Live check: you can't run servers. Run `npm run build` and list exactly what to look at.

Report, first line: done / not done per item, files touched, anything cut.
