# Batches C+D: critic second read (2026-12-11)

Verdict on review-CD.md: FIX. Top 6: 0 approved as written, 4 amended, 2 rejected as written (#2 = R1-A, #3 = R2-A). Checked against main 13fefc5 code, the cd-* shots and one live check (4844 at 390, .playwright-mcp/crit-4844-flow-390.png). Saved by the coordinator from the critic's hand-back (critic is read-only).

## Rulings
1. **#1 Never shrink, never clip silently: amend.** The defect is real: content is cut off with no cue. The diagnosis is partly wrong.
   - The 4844 flow at 390 is not scaled to 6px. It is drawn at 0.88 and cut at both edges. See crit-4844-flow-390.png and flow-view.ts:20,448.
   - The 1440 clipping (cd-4852-flow-hover-1440-light.png, cd-4852-diagram-1440-light.png) comes from the mock section, which holds drawn records to the measure (mock-view.ts:211). PLAN.md:425 already lists it. Fixed by R2 amended.
   - The fade cue already exists as data-ml/data-mr (md-table.ts:439-494). Extend it to `.fl.fl-scroll`. Cost S.
   - Do not quietly reverse "fitted at 0.72" (commit 1120424) or "on a screen the drawing as written is always shown" (flow-view.ts:326-327). A top-to-bottom drawing under 700px is a question for Blake (DESIGN.md:64 promises it; template exists at flow-view.ts:331-335).
   - C1.2 rejected as diagnosed: diagram and flow share one stylesheet (13px node text, flow-view.ts:219). Small labels come from the fit scale, 13 x 0.72 = 9.4px (flow-view.ts:24,451).
2. **#2 / R1-A one player, steps folded: reject.**
   - Benchmark pick 7 (Blake-approved) removed exactly this: strip, solid Play, boxed arrows, dots, list behind List view (ux-benchmark.md:36,323,329-330,343; commit 589aff1).
   - Approve the reverse: the sequence adopts the flow pattern (flowStepsHtml, flow-view.ts:294-322).
   - C3.5 "closed by default at every width" rejected: under 480px the sequence drawing is hidden and the list is the only view (sequence-view.ts:143,175-181).
   - Folding any step list is a decision for Blake.
3. **#3 / R2-A mock inline: reject A, take B without `pin`.**
   - The side panel is planned (PLAN.md:416) and a Blake walkthrough ruling (mock-view.ts:202). Present needs it (mock-view.ts:249-272; PLAN.md:420).
   - Amend: the mock is sticky only when its section holds no other drawn record (a :has guard on SIDE, mock-view.ts:142). Otherwise it stacks inline and Present is hidden.
   - Two phones in one viewport: not verified (mock-view.ts:206-207 already stacks a second mock in the same section).
4. **#4 labels, sentence case: approve with amends.**
   - Uppercase/tracking confirmed: playback.ts:101, mock-view.ts:158,162,177.
   - Selected segment: copy schema pattern (schema-view.ts:186). Tint alone is ~1:1; the 3px brand rule and brand text carry the selection.
   - A `line` Play button's hair edge is under 3:1. Use a graphite edge, or the Play text control from #2.
   - Amend DESIGN.md:61 (small caps) in the same lane. "Skip mock" on focus only: approve.
5. **#5 say it once: amend.** Hide the repeat visually (`.vh`, as schema-view.ts:166), do not delete it.
   - The figcaption is the Skip mock target `after-<id>` (mock-view.ts:126,137); the ask script reads a diagram's caption through it (render.ts:255).
   - Duplicates: flow-view.ts:337, sequence-view.ts:170, mock-view.ts:137. `.mock-live` is the polite live region: hide visually, keep.
6. **#6 schema at 390: amend.**
   - The Change column is a DESIGN.md:78 contract; folding it into the first cell under 700px needs DESIGN.md amendment text in the same lane.
   - Re-enable the right-edge fade for schema regions (md-table.ts:492-494).
   - Unchanged tables collapse to "1 table unchanged: customers" in Tables view only; the ERD keeps the table.

## Extra finding
- Sequence zoom tools cover the lane heads (cd-4852-sequence-playing-1440-dark.png): tool placement only counts `.fl-node` (flow-view.ts:385,513); the sequence draws `.sq-part`.

## Checks
- Contrast from tokens: graphite on paper 6.54 light / 8.41 dark; on tint 5.58 / 5.77. Hair edges under 3:1.
- Only 390 checked live. 320 and dark: not verified.

## Build list
1. **S, drawn-scroll-cue.** flow-view.ts FLOW_CSS + FLOW_SCRIPT, md-table.ts:492-494. Test: at 390 the 4844 flow and 4852 diagram show a 24px fade on each cut edge, gone at scroll end; 4848 Changes fades right; no fade when nothing scrolls; no mask in print.
2. **M, mock-side-release.** mock-view.ts:142,197-229. Test: at 1440 on 4852 "Design overview" the flows, diagram and sequence get --comp width and the mock stacks inline after them; Present hidden when the mock is not beside the text; a section with only a mock and prose stays sticky; tests/mock-side-chrome green.
3. **M, one-player.** sequence-view.ts, playback.ts. Sequence uses list-as-playback: numbered plain rows, Play as a text control, no strip/dots/prev-next, linked names underlined. Test: at 1440 pressing a row lights its message; at 390 the list shows with no drawing and no line starting with a colon; arrow keys walk rows. Mock trace keeps playbackHtml.
4. **S, drawn-labels.** mock-view.ts:158-182, playback.ts:100-110, DESIGN.md:61. Test: no uppercase or letter-spacing in MOCK_CSS or PLAYBACK_CSS; selected segment = tint + 3px rule; Skip mock on focus only; shots of 4854 at 390/1440 light/dark.
5. **S, say-once.** flow-view.ts:337, sequence-view.ts:170, mock-view.ts:130,137. Test: at 390 caption shows once and is still read by a screen reader; Skip mock lands on `after-<id>`; asking on a diagram still reads its caption.
6. **S, schema-390.** schema-view.ts, DESIGN.md:78. Test: at 390 in 4848 Changes, symbol + word in the first cell, "1 table unchanged: customers" links to After, ERD unchanged; 1440 unchanged.
7. **S, sequence-zoom.** flow-view.ts:385,513 (count `.sq-part`). Test: hovering the 4852 sequence at 1440, zoom tools cover no lane head.

Questions for Blake (not lanes): fold the step lists (R1-A); a top-to-bottom flow on screen under 700px; drop the 0.72 fit scale.
