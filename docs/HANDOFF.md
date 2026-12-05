# Handoff: living doc tool (2026-12-05, rollover 2 note)

## Goal
Typed-record docs (claim, evidence, decision, risk, term, diagram...), audience lenses (PO, Engineer, Visual), readers highlight text and ask AI; "not covered" asks become queued research jobs. Personal MVP first, company-wide later (Notion shop). Plan: `docs/PLAN.md`. Status: `STATUS.md`.

## Done (repo /Users/blakedoyle/repos/living-doc, branch main, 5 commits, NOT pushed, no remote)
- Pkg 0 scaffold, pkg 1 parser (`dbc2b6f`, `6cb6ba2`), future-integrations note (`b5f4846`), PLAN not_covered path (`8548cd8`), pkg 2 static viewer (`06b6323`). 33 vitest tests pass. `npm run ldoc -- build examples/living-doc-research.md` writes `out/*.html`.
- Viewer fixes done: unlabeled-record duplicate title, diagram min-width scroll at 390.
- Research in `/Users/blakedoyle/repos/docs/research/2026-12-05-doc-tool/` 01 to 06 (06 = 35 AI integration options; picks: answer service, Notion comment bridge, remote MCP).
- UNCOMMITTED in repo: `docs/research/07-notion-app-path.md` (pick: hybrid, keep our viewer, add Notion publish plus comment bridge; Notion API cannot anchor comments to text selection), `docs/design/01-reference-research.md`, `docs/design/02-design-direction.md` (package 3 spec), `docs/design/mocks/` (Fable mocks plus 4 screenshots), HANDOFF.
- Impeccable skill installed globally: `claude-core` commit `8e1f4bc` on branch `chore/agent-turn-caps` (not pushed), symlinked `~/.claude/skills/impeccable`.
- Artifacts (private): design doc https://claude.ai/artifact/AwTjBssPU7Bjidr3nT9Zqx, mocks https://claude.ai/artifact/PTwu2za7o3BAp8U1PLUHXf.

## In flight (background agents of the previous session; results may be lost if the pane was closed)
- Impeccable critique A (opus) and B (sonnet, detector plus measurements) on `docs/design/mocks/index.html`. Blake says the mocks look like AI slop. Then synthesise one critique and redesign via impeccable new-work (distinct visual world). `PRODUCT.md` does not exist; offer `init`.
- UPDATE: `docs/research/08-diagram-options.md` LANDED after rollover, do not re-run. Pick: in-house SVG engine with dagre layout only (about 16 KB gzip) for flow, architecture, record graph, sequence, timeline and chart; lazy Mermaid wrap for class/ER/state; model emits a Mermaid-subset text; new `chart` record type with csv body; effort 11 to 15 days (estimate, unbuilt). PoC, LLM emission test, touch not run. Critique A status unknown, re-run if no report.
- (old note) Diagram research writing `docs/research/08-diagram-options.md`: Blake leans away from Mermaid, wants interactivity, separate tools per kind and build-our-own are fine, wants charts covered (maybe a `chart` record type). If the file is missing, re-run it.
- Mock diagram panels still show Mermaid look; redo after 08.

## Design round brief (Blake, latest, supersedes earlier mock approach)
- Blake wants a few visual OPTIONS (boards, not words) for the viewer: popup/ask, reading view, lenses, pending answers, diagrams/charts. Offered: A marked-up proof (my pick), B lab notebook, C field guide; Blake has not picked, default to all three as separate boards.
- Must use impeccable (now global): run its critique synthesis (A and B reports below), then new-work to choose a replacement visual world; its detector is degraded (missing htmlparser2, css-select, css-tree, domutils; fix with npm install in `~/.claude/skills/impeccable/scripts` or claude-core, ask first).
- Impeccable is not only for critique: the design OPTIONS themselves must be made through impeccable (init for PRODUCT.md, new-work or shape per option, craft-floor before writing UI, then its finish checks). Every agent that designs gets told to load it.
- Must use Fable and high-effort Opus (never skip either) for the design work; multiple rounds allowed.
- Do real external research again, visually: Mobbin MCP screens plus competitor and non-software references (editorial, proofing, notebooks); show reference boards with the options.
- Think about what else is missing before building: accessibility, dark theme, touch, empty/loading/error states, density, print, Notion/Slack/GitHub surfaces later, charts and diagrams look, how pending answers feel, multi-author later.
- Critique B findings (done): 34 elements with border+tint+radius (repeated-card tell), 18 font sizes, 9 radii, 4 families, 118/128 targets under 44px at 390 (citation and quote chips about 10px tall), 110 text elements under 12px, 2 light contrast near-misses (4.40, 4.49), 4 side-tab 3px borders, no overflow. Dark contrast failures likely parser artifact (color-mix).

## Decisions owed from Blake
1. Pkg 3 pulls a minimal `ldoc serve` (127.0.0.1, `/reviews` endpoints only, no `/ask`) forward. Recommended yes.
2. Lens gate: Blake reads `out/living-doc-research.html` in each lens, says if lenses help. Gate before any AI work.
3. Feedback on redesigned mocks.

## Next
Collect critique A and B, synthesise, redesign mocks with impeccable, fold in 08 diagram pick, commit docs, then pkg 3 (highlight popup, spec in 02) after Blake approves design and answers 1.

## Gotchas
- Directive syntax `:::term[label]{attrs}`. Do not `npm install` carelessly (broke vitest once; fix `rm -rf node_modules package-lock.json && npm install`).
- Confirm library APIs with ctx7 CLI (`npx ctx7@latest ...`); the Context7 MCP fails on API key.
- No `handoff` skill exists; this note is hand-written. Role agents cannot write outside cwd, so move their files after.
- Blake style: first sentence is the answer, no em dashes, bulk in docs, end work blocks with a state report, Fable and Opus only for design and final critique.
