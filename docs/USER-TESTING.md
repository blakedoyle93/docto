# User-testing findings and fix plan (2026-12-06)

Five persona runs on a frozen build of main at b7fef89. Full reports with repros and screenshots live in the `user-testing/` folder of Blake's private docs folder, outside this repo (P1 product engineer, P2 product manager, P3 tech lead, E1 scale/text/hostile/CLI, E2 environment/a11y/concurrency). Scores for "would I use this instead of Notion": P1 4, P2 5, P3 4.

Counts: blocker 3, major 47, minor 88, polish 50 (before de-duplication).

## Waves (blocker and major items; minors batched into the nearest wave)
| Wave | Theme | Key items |
|---|---|---|
| A | Safety and data loss | reference-style `javascript:` links survive markdown (blocker, E1); `add mock --body-file` and author `add-mock` skip the `::` guard; `build -o` overwrites the source md; BOM and `:::` inside a code fence fail; Mermaid loads from a CDN (not self-contained, no CSP); pathological markdown hangs the parser; a CSP covering scripts and connect |
| B | Comments and Ask | Ask without an API key fails and loses the question (blocker, P2); reviews leak between docs in one folder, ignore the `doc` field; a review file with no `anchor` hides all comments; Ask toolbar wraps mid-word, covers the record, no keyboard focus, stray `e` fires Explain; "N asks" list grows the header; standalone HTML Ask error; comments show no author or time; 409 Reload discards typed text |
| C | Honest state | evidence `src=` is never rendered (blocker, P3); pending is invisible, the booking doc is 129/129 pending and looks finished; confidence ring misreports (ring with hidden evidence, `confidence=5` with none, approved text rewritten stays approved, pending supersedes approved); proposals look like made decisions; Summary hides the Decisions section with no stub; trail wording for undated decisions; every claim shows ring 0 |
| D | Edit and move | most fields cannot be changed after creation (`set` refuses impact count, evidence src and for, figure alt, options chosen, chart and flow source); `move --after` into another section leaves `section=` stale; browser Move up/down follow file order vs pinned summaries; sequence labels reject `->` and generics; teaser strips underscores; conflict-marker detection in `check`; duplicate generated ids across authors (`claim-impact-1`) |
| E | Navigation, print, phone, a11y, perf | in-doc jumps do not touch hash or history; deep link to a hidden record lands at the top silently; depth and lens plus record not in URL; Impact and Options graph nodes are black (1.24:1) on screen and print; flows open cropped at 390 and 320 with 5px labels; print: graph box, controls printed, folded text cut off, dark-mode print is white on black; Jump to menu off-screen at 700 to 860px; forced-colours chart bars vanish; each record rendered 4 times so 2000 records is a 13.7 MB page; slow depth switch; default `depth=detail` collapses a fresh doc even at All; pasted Slack markup shown raw; wall-clock perf tests flaky under load |

Order: A and B in parallel (disjoint files), then C, D, E sequentially. Every wave ends with a critic review, fixes, merge and push, then the affected personas re-run their failing steps.
