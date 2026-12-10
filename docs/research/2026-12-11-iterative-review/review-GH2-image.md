# G2 image paste/drop (coordinator, scripted)

2026-12-11, rollover 58. Main 27cb0bd, throwaway problem-doc copy on 4860 (author). Drop fired as synthetic DragEvents with a real PNG File (Playwright, Chrome); paste uses the same `auImgTake` path. Shots `shots/gh2-img-*` at 1440/390, light/dark.

Works: dragover outlines the whole section (dashed brand pink); form opens with a preview, alt focused, Add disabled until alt is typed; Add posts, figure lands after the record dropped on, Undo toast offered.

Findings (observed unless tagged):
1. **Form far from the drop.** The form opens at the end of the section; the figure lands after the record you dropped on (1440: ~700px apart, the form below the conflict record). Show the form where the figure will go. M.
2. **Form wider than the measure at 1440.** Inputs run to the rail edge (~940px) while text is the measure. Cap at the measure. S.
3. **Labels uppercase** ("DESCRIBE THE IMAGE (REQUIRED)", "CAPTION (OPTIONAL)"): known sentence-case drift. S.
4. **Placeholder clipped at 390** ("...for someone who cannot s"). Shorter placeholder ("What it shows, for someone who can't see it") or none: the label already says it. S.
5. **Ids and "review" in the messages.** Live region: "Added figure-impact-1. It needs your review."; toast "Last change: add figure figure-impact-1 (in the browser)." Plain words: "Figure added. Not approved yet." Folds into r2-editing items 3 and 7 (display text only). S.
6. **Caption gap.** ~30px between image box and caption; caption reads detached. S (predicted fix: 8px).

Not checked: oversize (>2 MB) message, wrong type, 409 stale path, paste from clipboard in a real OS, drop outside a section ("Drop the image on a section.").
