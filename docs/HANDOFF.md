# Handoff: living doc tool (2026-12-05)

## Goal
Blake wants a tool where a technical doc is stored as typed records (claims, evidence, decisions, risks, terms, diagrams), rendered through audience lenses (PO, engineer, visual), and readers highlight text to ask for a simpler explanation, a diagram, evidence, etc. Personal MVP first. Eventual target: company-wide, anyone creates docs, invites others to comment and ask, near-instant AI replies. Company uses Notion.

## Done
- Tattoo trend finder research: published artifact https://claude.ai/artifact/Hrtnip5ehHuUWwKn4Dcech. Blake dropped the idea (IG limits, personal use only).
- Doc-tool research, files in `/Users/blakedoyle/repos/docs/research/2026-12-05-doc-tool/`: 01 content and audiences, 02 landscape, 03 build and auth, 04 Opus critic, 05 costs. Merged artifact: https://claude.ai/artifact/55CN54vmWosrY5or7G7ZZU
- Project `/Users/blakedoyle/repos/living-doc` (git init, NO commits, nothing pushed, no remote). Plan: `docs/PLAN.md`. Status: `STATUS.md`.
  - Package 0 scaffold done. Package 1 parser done: 22 vitest tests pass, `ldoc check examples/living-doc-research.md` gives 39 records in 8 sections.

## In flight
- Opus research agent (id a62a21b11ac0a1324) writing `/Users/blakedoyle/repos/docs/research/2026-12-05-doc-tool/06-ai-integration-options.md`: 30+ AI integration options, MCP and skill deep section, company-wide multi-author criteria. Not finished when this note was written. Rollover was skipped so the agent's result is not lost. If the file is missing, resume with SendMessage to that id, or re-run.

## Decisions made (Blake)
- Separate project plus thin skill later, not a skill alone.
- Viewer is plain TypeScript to one HTML file, not Next.js. Hidden content is de-emphasised for the personal MVP, add an `access` field before anyone else uses it.
- Instant answers wanted: answer service on localhost with Blake's own API key (never subscription credentials), same interface hosted later with a company key.
- Personal use first, expand later. MCP or skill likely for company use.

## Next
1. Ask Blake whether to commit packages 0 and 1 (two commits). He has not said yes, so nothing is committed.
2. Package 2: static viewer (`ldoc build`), lens switch PO/Engineer/Visual, per-record show/collapse, Mermaid client-side, light and dark. GATE: render-check screenshots at 390 and 1440 per lens, then Blake reads it in each lens and says if lenses help. No AI work before the gate.
3. When 06 lands, summarise for Blake and fold into the plan. Later: add `author`, `created`, `owner`, `access` fields (see PLAN.md eventual target).

## Gotchas
- Directive label syntax is `:::term[label]{attrs}` (label before attributes).
- Do not run `npm install <pkg>` carelessly: one install broke vitest's native binding. Fix was `rm -rf node_modules package-lock.json && npm install`.
- Confirm library APIs with ctx7 (`npx ctx7@latest library ...`) before using them. There is no `handoff` skill in the skill list, so this note was written by hand.
- Blake style: first sentence carries the answer, no em dashes, bulk goes in a doc, end work blocks with a state report.
