# Batches E+F: critic second read (2026-12-11)

Verdict on review-EF.md: FIX. Top 6: 0 approved as written, 6 amended. Rejected sub-picks: F1.2 (Blocked in amber) and the "words, not ring" half of E2.1. Rethinks: R1-A approve (answer.ts not read), R1-B to Blake, R2-A approve with copy fix, R2-B reject.

Basis: main ed592cd code, PLAN.md, DESIGN.md, ux-benchmark.md, docs/plans/2026-12-08-one-view.md, docs/design/2026-12-07-evidence-and-readability.md, ../docs/research/12-product-engineer-workflow.md, git log -S. No live page opened (turn cap); render claims rest on the ef-* shots. Saved by the coordinator from the critic's hand-back.

## Blake rulings found
- Guided steps, live preview, meter, "what good looks like", gap blocks: concept B, Blake's authoring pick (12-product-engineer-workflow.md:73,79). R2-B would remove a Blake pick.
- Confidence ring: kept from concept C (12-product-engineer-workflow.md:73). Calm reader limited a claim's ring to 1-2 of 5 or disputed (DESIGN.md:58, render.ts:355-357). Impact tile exempt on purpose: "an impact keeps its own ring" (tests/reader.test.ts:384; PLAN.md:84,103).
- Simple by default: "Implied UI: no global switch, no hint text" (one-view.md:3). Backs F4.1-F4.3.
- No Blake ruling behind: PO kit look (builder spec, 13a288f, PLAN.md:436); meter "does not measure quality" text (review should-fix, 3d1c121, PLAN.md:157); "No source" (designer rec, evidence-and-readability.md:172, made universal by 0f54a86, tests/one-draw.test.ts:121-125); import mapping callouts/toggles to plain records (builder spec, PLAN.md:256, import.ts:842-843); figure pins (PLAN.md:86,97).
- Already built: figure capture stale state (amber + days past refs-stale-days; PLAN.md:95; intake-view.ts:128 `age`).

## Rulings on the top 6
1. **Notion import (F5.2-F5.4): amend.** "Created:"/"Status:" are body lines in the fixture (Seat holds ...01.md:3-4); import only drops frontmatter properties (import.ts:481). Map them to the meta row. `- [ ]` -> action, open, pending (action-no-owner fires on every one: say so in the report, import.ts:836-857). `<aside>` -> note tone=info (DESIGN.md:59; import.ts:310-311). `<details>` -> author fold (one-view.md:3,26; store form not verified). Amend PLAN.md:256 and report lines import.ts:842-843. F5.3: keep alt text, wrap in "Not brought in: ..." ("Paste it here" backed by DESIGN.md:80 `.au-imgform`). F5.4: page line "Imported from Notion, DATE" from frontmatter `source:`.
2. **PO kit (F1, F2): amend.** F1.1 sentence first: approve (PLAN.md:436 says state row under the text; render.ts:346 puts kitMetaHtml above). Fold the type word into the one meta line; remove action/requirement/assumption from LABELLED (render.ts:277, widened in 13a288f beyond DESIGN.md:58). F1.2 Blocked amber: reject (PLAN.md:436 "Navy and graphite only ... Blocked and Broken are bold ink"); louder = bold ink + hatch at 12px. F1.3 drop "Owner"/"Priority" labels: approve with PLAN.md:436 amendment (po-kit-view.ts:14-24). F2.2 "1 open requirement": approve (po-kit-view.ts:72-75). F2.1 not verified. F2.3 counts as jump links: approve, predicted.
3. **"No source" (F5.1): amend.** (a) Move under the sentence and grow 12px -> 14px (render.ts:726; DESIGN.md:9); `.rec.q` rules at render.ts:728-729 move with it. Label lives at render.ts:410, 414, 726-729. (b) Per-record hide until a source exists: question for Blake.
4. **Guided steps (F4): amend.** Fold meter text (guide-client.ts:300) and the "Sources for this step" hint behind a disclosure (text stays, PLAN.md:157 holds). Drop "Step N of 8" kicker (guide-client.ts:75,327); "Live preview" sentence case (:103). Title plain h2, click to edit. Selected tab: tint + 3px rule (DESIGN.md:78) instead of solid fill (:72). One solid primary: header Add record is already the one solid fill (DESIGN.md:49; guide-client.ts:9): hide it in guide mode or keep Preview changes outline. F4.4 "0/4 · 4 gaps": approve.
5. **Impact tiles (E2): amend.** E2.1 ring only at 1-2 overrides the deliberate exception (tests/reader.test.ts:384): Blake question. Reject "words instead of ring"; replace bare "2/5" (intake-view.ts:53) with "2 of 5". Defect: tile rings show on reader pages while claim rings never do (render.ts:356 `!ctx.simple`; PLAN.md:225): match claims. E2.3 one tile per row under 700px (intake-view.ts:217): approve. E2.2, E2.4: approve.
6. **Figure (E3): amend.** Rendering is `figureHtml` in intake-view.ts:128-145 (CSS ~:277), not figure.ts. E3.3 only the year is new. E3.2 pins are aria-expanded buttons (intake-view.ts:143): a smaller dot keeps a 44px hit area. E3.1 dim in dark: approve; add a figure dim rule to DESIGN.md.

## Rethinks
- R1-A approve (not verified against answer.ts). R1-B (hoist question + answer above section 1): Blake.
- R2-A approve with copy: "Nothing to preview yet. Preview changes shows it here." (preview is a dry run, guide-client.ts:480; PLAN.md:158). R2-B reject (Blake pick).

## Batch E smaller items
- E1.1 16px box reads as a checkbox (intake-view.ts:182-185, 42). E1.2 uppercase/tracking (:179). Also uppercase: `.opts thead th` (:224), `.opt-chip` (:232), `.opts td[data-h]::before` (:245).

## Checks
- Contrast from CD critic: graphite on paper 6.54 / 8.41. --warn, --red not computed; dashed amber gap border not verified at 3:1. States at 320/390/1440 not verified live.

## Build list
1. **M, import-notion-blocks.** src/import.ts, PLAN.md:256. Properties -> meta row, `[ ]` -> action, `<aside>` -> tone=info note, `<details>` -> author fold, alt-text fallback wrapped "Not brought in: ...", page line "Imported from Notion, DATE · N without a source". Test: `docto import tests/fixtures/notion-export` gives no "Created:" record, 1 open action, 1 toned note, 1 fold holding "Why we think it is the timer", no bare "Missing"/"Embedded:" line; report names each mapping.
2. **M, po-kit-line.** render.ts:277,346; po-kit-view.ts:12-24,72; PLAN.md:436. Test: on 4855 at 390/1440 each kit record's first line is its sentence, then one 14px line "Action · Blocked · Sam, support · due 14 Dec 2026"; Blocked bold ink + hatch, no amber; status line "1 open requirement"; tests/po-kit green.
3. **S, nosrc-under.** render.ts:414,726-729. Test: on 4856 each claim starts on its first line, "No source" under it at 14px graphite; tests/one-draw:124 passes.
4. **S, guide-calm.** guide-client.ts:72,75,103,300,327,497. Test: 4845/?guide=1 at 390 first field in first viewport; meter text behind a closed disclosure; no uppercase; tab tint + rule; at most one solid button visible incl. header; empty preview one sentence.
5. **S, impact-tiles.** intake-view.ts:53,65,217. Test: 4853 at 390 one tile per row, "of N"/unit on the figure's baseline, ring reads "2 of 5", conflict row inside its tile, no tile ring on reader pages.
6. **S, figure-dark-pins.** intake-view.ts:128-145,277; DESIGN.md. Test: 4847 figure dimmed in dark, full on hover/focus; at 390 dot <= 16px with 44px hit area; caption "captured 9 Dec 2026"; stale state unchanged.
7. **S, labels-sentence-case.** intake-view.ts:179-185,224,232,245. Test: no uppercase/letter-spacing on these; open questions use a 10px ring, not a 16px box.
8. **S, answer-relation (R1-A).** answer.ts, render.ts:246. Test: rail notes start "Answers:" / "Answered by:", cut on a word.

## Questions for Blake
1. Impact tiles: drop the ring at 3-5 of 5 like claims? Reverses "an impact keeps its own ring".
2. Blocked actions: bold ink (PO kit spec) or amber?
3. Imported doc: "No source" once at the top, per record only on hover/focus until the first source?
4. Hoist a doc's question and approved answer above section 1 (R1-B)?
5. Import: callouts/toggles as notes and folds, replacing the "plain claims" mapping?
