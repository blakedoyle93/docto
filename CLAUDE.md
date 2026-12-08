# Doctopus

Personal tool: store a feature's research as typed markdown records, render it as one simple view (detail folds out next to what it explains), let a reader highlight text and ask for what they need.

- Plan: `docs/PLAN.md` (source of truth for scope and packages). Research: `../docs/research/2026-12-05-doc-tool/`.
- Scope: Blake only, local, own API key. No hosting, no sign-in. Sharing is static files only (`docto library`, `docto share`). No Claude subscription credentials, ever: Docto never reads, stores or passes one. The runner (`docto start`) spawns the signed-in `claude` binary as is, which uses its own login (Blake, 2026-12-09).
- Stack: TypeScript, Node CLI `docto`, vitest. Viewer is plain TS emitting one HTML file (no framework).
- One writer per package. Briefs under 2,000 characters. Viewer work is not done without render-check screenshots at 390 and 1440.
- Confirm library APIs with ctx7 before using them (remark, remark-directive, Mermaid, Anthropic SDK).
- Commands: `npm test` (builds then runs vitest), `npm run docto -- --help`.
