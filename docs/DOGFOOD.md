# SupDoc dogfood: friction log

Date: 2026-12-06. Doc: `docs/supdoc/authoring.md` (converted from `docs/research/11-authoring.md`, with facts from `10-mock-and-trace.md` and `docs/PLAN.md`). `supdoc check --strict` passes: 53 records, 8 sections, 0 warnings.
Screens: `docs/render-check/dogfood-*.png` (`dogfood-<lens>-<summary|detail|all>-<390|1440>-<light|dark>.png` full page, `dogfood-graph-*` the graph panel, `dogfood-rec-*` single records expanded). Rerun with `npm run build && node scripts/render-check-dogfood.cjs`. No console errors, no horizontal scroll at 390 or 1440; each page loaded in about 1 s.

## What was built, and by what
- 6 of 53 records came from CLI commands: 2 summaries (po, eng), 1 flow, 1 sequence, 1 timeline, 1 chart. 7 sections came from `add section`. `set` ran 17 times (promote leads to `depth=summary`, push 7 records to `appendix`, fix audience), `move` twice.
- 47 of 53 records (claim, evidence, decision, risk, term) were typed by hand. No command exists for them. This is the bulk of any real doc.
- Not used: a `mock` (research 11 has no UI to mock; the CLI example would be a terminal, which `mock` cannot show). A chart was added, but see item 9: the doc has only three stated numbers.
- Full command log: every `supdoc` call (61 lines incl. checks) was recorded in the session scratchpad and is summarised above.

## Friction, ranked

### Blocker class (would stop a real author)

**1. [DONE 2026-12-06, feat/author-gaps] No command for claim, evidence, decision, risk, term, goal; 47 of 53 records hand-typed.** The CLI covers the visual types and summaries only. The skill says "never edit by hand", which is impossible for the main content. Hand typing meant long attribute lines (`id section audience depth` on each) and a `check` round trip to find 11 claims missing evidence.
Fix: `supdoc add claim|evidence|decision|risk|term --section S --text T [--for CLAIM] [--src ...]`, ids auto-generated, `--evidence "src|text"` on `add claim` that writes both blocks. Size: M (one parser-checked op each, reuse `add-*` plumbing).

**2. [DONE 2026-12-06] Cannot create a doc, or its first section.** `check` on a file with only `title:` fails ("no block-style sections list"), and `add section` needs an existing file with one. I hand wrote the frontmatter with one section, then added seven via CLI.
Fix: `supdoc new <file> --title T --section id:Title` (and allow an empty `sections:`). Size: S.

**3. Visual lens is wrong for a text-heavy doc.** At Summary depth it shows only evidence stubs (hand-written evidence defaults to all audiences, so the Visual lens "pulls" every evidence record), and the sections with nothing visual render as a heading, a depth switch and "3 hidden" with nothing under it. At All depth the flow, sequence, chart and timeline are shown as a collapsed title row behind a "+", so the Visual view contains no visuals until you open each one. See `dogfood-vis-summary-390-dark.png`, `dogfood-vis-all-1440-light.png`.

> Fixed (feat/reader-polish): Visual lens opens drawings first and expanded, drops sections with nothing visible, evidence defaults out of vis.
Fix: Visual lens should open visual record types by default, rank them first, and drop evidence and empty sections. Evidence should not default to `vis`. Size: M.

**4. Lens and depth interplay hides the lead.** I set `depth=summary` on the lead claim of every section, as the skill says. In the Engineer lens the lead is not first in All view: shorter collapsed claims sort above the open lead (see `dogfood-eng-all-1440-light.png`, Recommendation: the lead claim is third, under two truncated one-liners). Order is not file order and nothing says why.

> Fixed (feat/reader-polish): the lead is first, then file order, in every lens.
Fix: keep file order inside a section, or sort summary first and say so. Size: S to M.

### Major (reader would not stay)

**5. Layout wastes the page: a 250 px text column on a 1440 screen, 100 px gaps between records.** At 1440 the body copy sits in a narrow column with the right half empty; each record has about 100 px of blank above and below, so a 9-record PO summary is 3,850 px tall (4,200 at 390). Evidence records are indented again with tiny width, wrapping to 5 lines.

> Fixed (feat/reader-polish): 65ch measure, halved record padding, Connections in the right gutter at 1280+.
Fix: widen the measure to about 65 characters, halve record padding, use the right gutter for evidence and Connections. Size: M.

**6. [FIXED feat/diagram-polish] Record graph is unreadable for a doc like this.** 35 nodes, 22 links, but nearly all links are evidence to claim pairs, so the graph is a column of 2-node islands. Labels are record ids (`e-cheaper`, `c-nosetting`), not text. The panel clips at about 650 px and the layout is a tall strip 170 px wide with the rest empty (`dogfood-graph-eng-1440-light.png`). It is not useful at 390 either. The Visual lens, which most needs it, has no graph panel (fewer than 4 links).
Fix: label with a short title, collapse evidence into a count badge on its claim, lay out wide, raise the panel height. Size: M.

**7. [FIXED feat/diagram-polish: frame height fits the drawing; sequences under 480px show the open list] Sequence diagram is cropped at 390.** A 4-participant sequence shows 2.5 lanes and needs a pan to read messages (`dogfood-rec-s-instruct-eng-390.png`). The "fit-first, legible scale" rule picks legibility over fit, so a reader sees the middle of a diagram with no hint to pan. The flow at 1440 has the opposite problem: 6 boxes in a 920 px canvas with 7 px text and 150 px of blank below.
Fix: a fixed min text size with a vertical stack layout under 480 px for sequences (or auto rotate flows to top-down), and shrink canvas height to content. Size: M.

**8. [BACKEND HALF DONE: `set --all-pending status=approved`; reader half fixed on feat/reader-polish] Every CLI-added record lands `pending`, and pending is loud and unattached.** Four visuals plus both summaries show a floating "PENDING" label in the gutter, detached from the record (see the PO summary at the top of `dogfood-po-summary-1440-light.png`). A reader sees a doc that looks unfinished. The doc is not mine to approve, so I left them.

> Reader half fixed (feat/reader-polish): pending is a small badge on the record, shown only in author mode.
Fix: hide `pending` from the reader view unless the author mode is on, or show it as a badge on the record. Plus `supdoc set <file> --all-pending status=approved` for the author. Size: S.

### Moderate

**9. Chart only fits a doc with real numbers, and this one has three.** Research 11 states slice sizes of about 250, 120 and under 80 lines (and "about 300" for the whole CLI). That made a 3-bar chart where one bar is a ceiling, not an estimate. It is honest (caption and unit say so) but weak, and the caption is shown twice (title, then again with "Source: c-slices"). `add chart` does not warn that 3 points is thin. Fix: render caption once; optional `chart-too-few-points` advisory. Size: S.

**10. Timeline needs distinct dates and this project has two.** Research 10, research 11 and slices 1 to 5c all happened on 2026-12-06, so `timeline-duplicate-date` (a warning that fails `--strict`) forced me to merge them into one row. Time of day, or a `|` free-form label like `2026-12-06a`, would fit real work. Fix: allow `YYYY-MM-DD HH:MM` or relax the lint to same date, different label. Size: S.

**11. Truncated mid-sentence, with no way to see the rest without clicking.** Collapsed one-line records cut at about 90 characters ("... so there was no standalone flow record and "mak..."). In the Engineer lens most of a 41-record view is such stubs, each needing a click. Fix: cut at a sentence boundary, or show the first sentence whole. Size: S.

> Fixed (feat/reader-polish): cut at a word boundary with an ellipsis, 2-line clamp at 1440.

**12. Per-section depth switches do not carry a global choice.** To screenshot "Detail" I had to click the switch in each of 8 sections (24 buttons in the DOM). There is no doc-level Summary/Detail/All, which is what a PO reader wants first. Size: S (one extra control that sets all sections, still stored per section).

> Fixed (feat/reader-polish): doc-level Summary/Detail/All at the top, stored under the supdoc-depth key.

**13. `add chart/flow/sequence/timeline` default depth is inconsistent.** `add chart` defaults `depth=summary`, the others `detail`, so the chart became a second "lead" until I ran `set`. Fix: one default (detail), say so in `--help`. Size: S.
**13. [DONE: chart and diagram now default to detail, `--help` says so] `add chart/flow/sequence/timeline` default depth is inconsistent.** `add chart` defaults `depth=summary`, the others `detail`, so the chart became a second "lead" until I ran `set`. Fix: one default (detail), say so in `--help`. Size: S.

**14. Sticky header takes about 150 px at 390.** Logo row, lens row and "Jump to / Night proof" row stack to roughly 18% of an 844 px screen, always on. The theme button also reads "Night proof" in light and "Day proof" in dark, which is odd copy. Fix: hide on scroll down, one row of icons. Size: S.

> Fixed (feat/reader-polish): one-row header at 390 (logo, lens select, menu); theme button reads Dark / Light.

**15. Hand edits needed for cross-references.** A `link` in a flow or sequence needs a record to exist first, so I had to write the hand records before the CLI visuals (order of work is forced). The "Connections" list helps but there is no `supdoc add link`/`set refs` equivalent for body links (`[text](#id)`), so no in-body cross-links were written. Size: S to M.

### Minor
- [DONE: `set <id,id,...>`, `--id a,b,c`, several key=value] `set` with several `key=value` is supported, but each call rewrites and reprints, so a batch of 17 sets is 17 calls and 17 parses. A `--from-file` or a repeated `--id` form would shorten it. S.
- [DONE: `--text-file` on every text add] `add summary` text with commas, quotes and `\n` needs shell escaping; `--text-file` would help like the other add commands. S.
- Evidence `src=` is free text; the doc mixes paths, anchors, URLs and "src/parse.ts:182-187, 215-231, 331". No lint, no click-through. Typed `refs=` is only for github/notion/slack, so Mintlify, Quarto and Observable links had to go in `src`. S to M.
- The agent worktree sandbox refused heredocs, so a doc written by an agent should expect a file-write tool, not `cat <<EOF`; not a SupDoc problem, noted for the skill.

## Would I show this to a reader today?
Not yet. The PO lens at Summary is the best view: nine short records with a lead per section, readable at 390 and 1440, dark and light both fine. It still needs items 3 to 5 fixed first (Visual lens, ordering, spacing), and the graph (6) hidden or fixed. Items 1 and 2 decide whether anyone but the author can build a doc at all; both are the next slice.

> feat/diagram-polish: Visual-lens mock shows a placeholder with a link to the Engineer lens; wide Mermaid diagrams show an edge fade and a "Scroll sideways" hint; a doc with no sections keeps the menu and theme button at 390.
