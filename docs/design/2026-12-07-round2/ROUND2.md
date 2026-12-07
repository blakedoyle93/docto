# Round 2: verdict

Six mocks, same records, light and dark, shot at 390 and 1440 in `shots/`. Open the `.html` files directly; the Dark/Light button and the pressed handle both work.

## Ranking

1. **D6 Hybrid** (`d6-hybrid.html`). D1's page with D5's marks. One face (Newsreader), rules, sources in the margin. Colour has exactly two jobs: a pink band means decided or proposed, an amber underline or hatch means draft, in conflict or flagged. You can find the draft claim and the proposed option from arm's length, which D1 alone cannot do.
2. **D1 Print proof** (`d1-print-proof.html`). The best-set page and the calmest. Loses to D6 because pink means two things (the decision and the flagged chart bars) and a draft is only one dashed word.

Then: D4 Pico Swiss (the only one with real nerve; too loud to read daily), D3 Report (solid, but it is a report template), D5 (superseded by D6: Spectral is looser and the bracket adds a third colour for little), D2 Lamp (last).

## What I changed after seeing renders

- Flow diagram was unreadable at 390 (6px labels). Added a vertical layout for narrow screens in every mock.
- Options table hid two columns on a phone in round 1. It now stacks each option with Effort, Risk, Undo labelled.
- Bar heights were distorted by the value label. Heights are now true to the numbers.
- D5: the handle sat in a different place on each record. Now one position, in the gutter beside the text.
- D5: amber hatch on the flagged bars was too faint on white. Darker stripe.
- D4: a stray dot led the percentages; the 214 block now reads as one sentence.
- D3: "Options" label repeated under the Options band. Removed. Number labels no longer wrap.
- D2, D5: Effort and Undo cells wrapped ("3 / weeks"). No wrap on those columns.
- Menu: "Detail · all" wrapped. Wider popover.
- D6: dropped D5's bracket (the run-in "Flow." and "Chart." already name the visual), and took pink off links and the quote mark so pink only ever means decided.

## Honest weaknesses

- **D6 and D1** lean on a handsome serif and white space. That is tasteful, not distinctive: the octopus logo is the only thing that says Doctopus. On a phone the handle floats in the first line and shortens it. The margin column is empty beside most records at 1440.
- **D6**: a full-sentence amber underline is fine for one draft; ten drafts in a row would look like a ransom note. Untested with a long document.
- **D4**: the pink quote block outshouts the claim that matters, and the giant 214 is the hero-metric pattern, on purpose.
- **D3**: evidence in the side column separates it from its claim on wide screens, which cuts against "evidence stays attached".
- **D2**: dark, amber, raised cards. It is the one that still looks generated. Shape marks are small and need the word next to them anyway.
- All: contrast was judged by eye from the screenshots, not measured. Fonts come from Google Fonts in the mocks; none are the shipped faces.
- No real hover or long-content test beyond the one sample page.

## Files

`build.cjs` assembles each mock from `parts/body.html` (content, written once) plus `parts/base.css` and `parts/dN.css`. Edit parts and rebuild; do not edit the generated `.html`. `shoot.cjs` re-takes the screenshots and prints font-load, overflow and hover-shift checks (all zero at last run).
