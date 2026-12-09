# U4: comment cards point at what they're about (C1)

In place in this worktree, no worktree/branch/commit. Read CLAUDE.md, docs/BUILDER-CHECKLIST.md (tests deferred: write none, keep `npx tsc -p .` green), C1 in docs/research/2026-12-09-walkthrough-gaps-2.md (gaps 1-2), U4 in docs/research/2026-12-09-ux-review.md. Rules: implied UI; margins never stretch a record's row (collapse to a count).
GOTCHA: String.raw client files: single escapes, \u escapes ASCII.

Build (both pages):
1. Margin cards (from 1100px) collapse to one line: name and first words. Its top aligns with what it is about (quoted text, flow/sequence element, record top). Many cards on one record stack, then collapse to a count; the text never re-wraps around them.
2. Hover or focus a card: its target is marked (quote highlight, element ring via the existing focus/flash styles, record edge) and scrolled into view if off screen. Click expands the card in place; one expanded at a time.
3. Reverse: clicking the target's dot or chip opens and marks its card.
4. Below 1100px, inline cards show as the same one-line chip under the record, tap to expand. Others' cards never sit full size mid-paragraph.
5. The target chip on the card goes (the highlight replaces it); keep an accessible name saying what it's about. The in-text key chip ("Q7") lost its partner when U2a dropped Qn from the card header: make it the target's dot.

Acceptance: 4821 and 4820 at 390 and 1440: hover a card on a quote, on a flow box and on a whole record, each target marked; click the flow chip, card opens; a record with 5+ comments doesn't grow. Screenshots into docs/render-check/u4/.

Servers: `npm run build`; `pkill -f u1/showcase.md`; then
`S=/private/tmp/claude-501/s/604133264578/scratchpad; nohup node dist/cli.js serve $S/u1/showcase.md --author --port 4820 >$S/u1/a.log 2>&1 & nohup node dist/cli.js serve $S/u1/showcase.md --port 4821 >$S/u1/r.log 2>&1 &`

Report, first line: done / not done per item, files touched, anything cut.
