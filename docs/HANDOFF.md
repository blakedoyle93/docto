# Handoff: living doc tool (2026-12-06, rollover 3 note, after pkg 3)

## Goal
Typed-record docs (claim, evidence, decision, risk, term, diagram, chart...), lenses as presets, readers highlight text and ask AI; "not covered" asks become queued research jobs. Personal MVP first, company-wide later. Plan: `docs/PLAN.md` (has a Decision log). Product: `PRODUCT.md`. Visual spec: `DESIGN.md`.

## Done (repo /Users/blakedoyle/repos/living-doc, NOT pushed, no remote)
- `main` at `e56c254`: pkgs 0 to 3 merged, 70 vitest tests. A2 viewer (`0ccfe30`, nested-evidence fix `c2559ae`), `DESIGN.md`, diagram playground (`docs/design/diagram-demo.html`, artifact https://claude.ai/artifact/W3G1dMt5aKvfpu2ZhPNEYD), pkg 3 highlight popup plus `ldoc serve` (127.0.0.1, `/reviews` only), browser-verified at 390 and 1440 (`docs/render-check/ask-*.png`).
- Lens gate PASSED by Blake: lenses are presets, not walls. Extensibility rule: ask kinds, record types, lens presets are registries; server saves unknown kinds and lenses.
- Diagram research 08 pick: in-house SVG engine with dagre, lazy Mermaid for class/ER/state, new `chart` record type with csv body. Unbuilt (est. 11 to 15 days).

## IN FLIGHT (first thing to check)
- Package 4 (`POST /ask`) is being built by backend-engineer agent `ac884bdbf4076b8bf` on branch `feat/pkg4-ask` (off `e56c254`, uncommitted, not merged). The rollover was NOT run because closing the pane would kill this agent. When it reports: run `npm test`, read the diff, browser-check the pencil card and Approve flow (serve over localhost, Playwright with Chrome `executablePath`), then commit and ff-merge to main.
- Spec: PLAN row 4. Stubbed-model fixtures only; no live call has happened. Key from `ANTHROPIC_API_KEY`, default model `claude-sonnet-5-5`, cost log `reviews/cost.jsonl`.

## Next
1. Finish pkg 4 as above.
2. Blake runs three real questions live (needs own API key from the Anthropic Console, spend cap set; API is pay-as-you-go, separate from Claude plan).
3. Diagram engine per 08 and the playground (clickable charts, links out, record graph).
4. Optional: `detect.mjs` for impeccable is degraded (missing deps; ask before npm install in `~/.claude/skills/impeccable/scripts`). Re-anchor for outdated asks not built.

## Gotchas
- Role agents are blocked on `main`, on `node`, on `file://` browsing and on shell redirects. Create a feature branch first; do serving, shots and font or data generation yourself. Playwright: global install, browsers mismatched, use `executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'` (script examples in the session scratchpad, recreate as needed).
- Do not `npm install` carelessly (fix: `rm -rf node_modules package-lock.json && npm install`). pkg 4 is approved to add `@anthropic-ai/sdk` only.
- Directive syntax `:::term[label]{attrs}`. Confirm library APIs with `npx ctx7@latest` (Context7 MCP fails on API key).
- Briefs under 2,000 characters, one writer per package. Fable and Opus only for design and final critique. Viewer work needs render-check shots at 390 and 1440.
- Blake style: first sentence is the answer, no em dashes, bulk in docs, end work blocks with a state report. Merge to main is fine locally; do not push.

## Owed from Blake
- Anthropic Console API key with a spend cap, exported as `ANTHROPIC_API_KEY`, before the live test of pkg 4.
