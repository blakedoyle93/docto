# Handoff: living doc tool (2026-12-06, rollover 3 note)

## Goal
Typed-record docs (claim, evidence, decision, risk, term, diagram, chart...), audience lenses (PO, Engineer, Visual), readers highlight text and ask AI; "not covered" asks become queued research jobs. Personal MVP first, company-wide later (Notion shop). Plan: `docs/PLAN.md`. Product: `PRODUCT.md`.

## Done (repo /Users/blakedoyle/repos/living-doc, branch main, NOT pushed, no remote)
- Pkgs 0, 1, 2 done (33 vitest tests). Research 07 (Notion path: hybrid, keep our viewer, Notion publish plus comment bridge) and 08 (diagrams) committed.
- 08 pick: in-house SVG engine with dagre layout only (about 16 KB gzip) for flow, architecture, record graph, sequence, timeline, chart; lazy Mermaid wrap for class/ER/state; model emits Mermaid-subset text; new `chart` record type with csv body; effort 11 to 15 days (estimate, unbuilt).
- `PRODUCT.md` written (impeccable init, confirmed by Blake).
- Design: Blake picked **A (marked-up proof) plus C's colour-coded type tabs**. Board `docs/design/options/a2.html` plus 4 PNGs. Opus critic ran, all 7 fixes applied (`5eedd1b`). Boards A, B, C also in `docs/design/options/`. Old `docs/design/mocks/` is the rejected "AI slop" look.
- Plan: minimal `ldoc serve` (127.0.0.1, `/reviews` only, no `/ask`) pulled into pkg 3 (`ffe3f42`). Pkg 4 adds `POST /ask` to it.
- Tooling: npm `playwright@1.65.2` global; Playwright MCP added at user scope (loads after restart). Impeccable skill global via `claude-core` commit `8e1f4bc` on branch `chore/agent-turn-caps` (not pushed).
- Artifacts (private): design doc https://claude.ai/artifact/AwTjBssPU7Bjidr3nT9Zqx, mocks https://claude.ai/artifact/PTwu2za7o3BAp8U1PLUHXf (both predate A2).

## Next
1. Documenter writes `DESIGN.md` from a2 (impeccable `document`, `impeccable-documenter`). Detector `detect.mjs` is degraded (missing htmlparser2, css-select, css-tree, domutils; ask before npm install in `~/.claude/skills/impeccable/scripts`).
2. Apply A2 to the viewer in `src/render.ts` (type tabs, margin queries, pencil/ink marks, pull register on hover), tests green, render-check shots at 390 and 1440.
3. Pkg 3: highlight popup plus capture to `reviews/*.json` via minimal `ldoc serve`; spec `docs/design/02-design-direction.md`. Server rejects non-local Host headers.
4. Diagram engine per 08 as package 4 nears.

## Owed from Blake
- **Lens gate:** read `out/living-doc-research.html` in each lens, say if lenses help. Gate before any AI work.

## Gotchas
- Directive syntax `:::term[label]{attrs}`. Do not `npm install` carelessly (broke vitest once; fix `rm -rf node_modules package-lock.json && npm install`).
- Confirm library APIs with ctx7 CLI (`npx ctx7@latest ...`); the Context7 MCP fails on API key.
- Role agents cannot write outside cwd. Briefs under 2,000 characters. One writer per package.
- Fable and Opus only for design and final critique. Viewer work needs render-check shots at 390 and 1440.
- Blake style: first sentence is the answer, no em dashes, bulk in docs, end work blocks with a state report.
