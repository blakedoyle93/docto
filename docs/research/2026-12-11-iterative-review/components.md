# Doctopus component inventory (for iterative review)

Read-only inventory, 2026-12-11, worktree agent-aebd6e402a77c2ae7. No browser was used; the serve commands are the documented usage (src/help.ts:219) and were not run.
Serve form: `npm run -s docto -- serve <fixture> --author --port 48xx`. Ports: batch A 4801, B 4802, ... K 4811.
"none" = no example or fixture doc renders it (tests build it inline). Record type list: src/records.ts:7-24.

## Batch A: evidence and citations (port 4801)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| evidence record (source line, inline in claim) | record type | src/render.ts:353 (branch), src/src-limit.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4801` |
| claim record with confidence ring and no-source flag | record type | src/render.ts:356-359, 410; src/refresh.ts | examples/why-doctopus.md | same as above |
| code citation excerpt (opt-in lines under evidence src) | reader tool | src/excerpt.ts, src/cite-shape.ts | examples/schema-refunds.md (has `#L` src) | `npm run -s docto -- serve examples/schema-refunds.md --author --port 4801` |
| cross-doc `refs="doc:..."` quoted record | reader tool | src/cite-doc.ts | examples/refs-demo/checkout.md | `npm run -s docto -- serve examples/refs-demo/checkout.md --author --port 4801` |
| refs chips (GitHub, Notion, Slack, Ticket) | page chrome | src/render.ts:108-181 | examples/refs-demo/checkout.md | same as above |
| code citation check and verify dates | CLI-only | src/cite.ts, src/cite-cli.ts, src/refresh.ts | none (CLI: `docto cite-check`, `docto verify`) | n/a (CLI; no page) |

## Batch B: decisions and trail (port 4802)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| decision record (state, dated, superseded) | record type | src/render.ts:343, 360; src/decisions.ts | examples/decision-trail.md | `npm run -s docto -- serve examples/decision-trail.md --author --port 4802` |
| decision trail view ("since this doc" strip, dated trail, "Why we chose this") | reader tool | src/decisions-view.ts | examples/decision-trail.md | same as above |
| options table (chosen row, decision=<id> cell) | record type | src/render.ts:330; src/intake-view.ts | examples/problem-doc.md | `npm run -s docto -- serve examples/problem-doc.md --author --port 4802` |
| conflict record (between two records, in section header) | record type | src/render.ts:231-245, 339, 551 | examples/decision-trail.md | `npm run -s docto -- serve examples/decision-trail.md --author --port 4802` |
| change log chips ("Edited") and panel | page chrome | src/changelog-view.ts, src/changelog.ts | none on serve (serve has no `--changelog`; `build --changelog` does, src/help.ts:237) | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4802` (chip not confirmed) |

## Batch C: drawn records, part 1 (port 4803)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| diagram record (Mermaid drawn at build time) | record type | src/diagram.ts, src/render.ts:252-265 | examples/doctopus-research.md | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4803` |
| flow record (layout, zoom, neighbour highlight, click-through, playback) | record type | src/flow.ts, src/flow-layout.ts, src/flow-view.ts, src/flow-tools.ts, src/playback.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4803` |
| sequence record (lanes, zoom, playback steps) | record type | src/sequence.ts, src/sequence-view.ts | examples/doctopus-research.md (`sequence{id=s-ask}`) | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4803` |
| record graph (dagre view of record links) | reader tool | src/graph.ts, src/graph-view.ts | examples/why-doctopus.md (no separate fixture) | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4803`; CLI `docto graph <file>` (src/help.ts:364) |

## Batch D: drawn records, part 2 (port 4804)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| chart record (bar, line, dot, stacked, area) | record type | src/chart-view.ts, src/render.ts:321 | examples/problem-doc.md | `npm run -s docto -- serve examples/problem-doc.md --author --port 4804` |
| timeline record (dated rows, depth toggle) | record type | src/timeline.ts, src/timeline-view.ts | examples/doctopus-research.md (one `timeline{`) | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4804` |
| schema record (tables, column changes, migration) | record type | src/schema.ts, src/schema-view.ts | examples/schema-refunds.md | `npm run -s docto -- serve examples/schema-refunds.md --author --port 4804` |
| mock record (sandboxed screens, press-trace panel) | record type | src/mock.ts, src/mock-view.ts | examples/reap-mock/doc.md | `npm run -s docto -- serve examples/reap-mock/doc.md --author --port 4804` |
| design-token extractor for mock skill | CLI-only | src/mock-tokens.ts | examples/reap-mock/tokens.json (output) | n/a (CLI: `docto mock-tokens <folder>`) |

## Batch E: intake and framing records (port 4805)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| problem record (quote card, follow-up questions) | record type | src/intake.ts, src/intake-view.ts | examples/problem-doc.md | `npm run -s docto -- serve examples/problem-doc.md --author --port 4805` |
| impact record (stat tile, share bar, confidence ring) | record type | src/intake-view.ts; src/render.ts:335 | examples/problem-doc.md (`impact{id=i-orders}`) | same as above |
| figure record (raster image, hotspots, captured age) | record type | src/figure.ts, src/render.ts:328 | examples/refs-demo/checkout.md | `npm run -s docto -- serve examples/refs-demo/checkout.md --author --port 4805` |
| note record (info, warn, tip tones) | record type | src/render.ts:52, 341 | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4805` |
| summary and claim as lede (teaser at top) | record type | src/render.ts:246 (LEAD_TYPES) | examples/why-doctopus.md | same as above |
| risk, goal, term records | record type | src/render.ts:277 (LABELLED), 246 | examples/schema-refunds.md (risk); examples/doctopus-research.md (goal, term) | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4805` |

## Batch F: PO kit, answers and doc starts (port 4806)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| action, assumption, requirement records and quiet state row | record type | src/po-kit-view.ts, src/render.ts:345 | none (tests/po-kit.test.ts builds inline) | none; test-only |
| PO kit status line under the title | page chrome | src/po-kit-view.ts | none | none |
| answer record (cites, approved) | record type | src/answer.ts, src/render.ts:246 | none (tests/new-from.test.ts:51 inline) | none |
| guided new doc (`docto new --guided`, eight steps) | CLI-only | src/new-from.ts, src/guide.ts, src/doc-types.ts | none (creates a doc) | `npm run -s docto -- new /private/tmp/claude-501/s/038661758275/scratchpad/guided.md --title T --guided --port 4806` (creates a file; scratchpad only) |
| docto import (Markdown or Notion export) | CLI-only | src/import.ts, src/import-fs.ts | tests/fixtures/notion-export | `npm run -s docto -- import tests/fixtures/notion-export --out <scratch>/imported.md` (writes a file; not a serve) |

## Batch G: author editing (port 4807)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| author page (click-to-edit, set, move, rename, delete) | author tool | src/author-client.ts, src/edit.ts, src/order.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4807` |
| guided authoring rail (eight steps, form per step) | author tool | src/guide-client.ts, src/guide.ts | none (use `docto new --guided`) | none |
| paste or drop image (alt text required) | author tool | src/author-image-client.ts, src/author-image.ts | examples/refs-demo/checkout.md | `npm run -s docto -- serve examples/refs-demo/checkout.md --author --port 4807` |
| approve record and approve-many (approved_by, approved_on) | author tool | src/approval.ts, src/approve-many.ts, src/approval-leak.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4807` |
| undo and checkpoints (versions) | author tool | src/undo.ts, src/versions.ts | examples/problem-doc.md (after an edit) | `npm run -s docto -- serve examples/problem-doc.md --author --port 4807`; CLI `docto versions <file>` |

## Batch H: reader tools (port 4808)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| ask (highlight text, ask, saved reply) | reader tool | src/ask-client.ts, src/ask-core.ts | examples/problem-doc.md with reviews in examples/fixtures/problem-doc-reviews/ (folder name differs from `reviews/`; unverified) | `npm run -s docto -- serve examples/problem-doc.md --author --port 4808` |
| comments on records and parts (reviews/ folder) | reader tool | src/elements.ts, src/reviews.ts, src/reviews-import.ts | examples/problem-doc.md | same as above |
| fold and detail open in place, teaser | reader tool | src/reader.ts, src/render.ts:102 (isOpen) | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4808` |
| print (paper) | reader tool | src/print.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4808`, then print (no browser run) |
| accessibility, forced colours | reader tool | src/a11y.ts, src/forced-colors.ts | examples/why-doctopus.md | same as above |
| code block (language header, copy, scroll) | reader tool | src/code-block.ts, src/highlight.ts | none plain (examples use ```mermaid/```flow only, examples/doctopus-research.md:91,105) | none verified |

## Batch I: page chrome and nav (port 4809)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| the Menu (floating logo, Share, Jump to, theme) | page chrome | src/chrome-client.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4809` |
| left outline rail (hide, remembered, scroll spy) | page chrome | src/render.ts:1015-1118 (OUTLINE_JS) | examples/doctopus-research.md | `npm run -s docto -- serve examples/doctopus-research.md --author --port 4809` |
| jump-to list (buildJump) | page chrome | src/render.ts:1133 | examples/doctopus-research.md | same as above |
| address-bar deep links (`#r=`, back and forward) | page chrome | src/nav-client.ts | examples/doctopus-research.md | same as above |
| light and dark theme toggle (light default) | page chrome | src/render.ts:1171-1172 (themeBtns) | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4809` |
| library back link and head tags (SEO, share) | page chrome | src/render.ts:1258 (LIBRARY_LINK); src/seo-meta.ts | examples/why-doctopus.md (library link needs library build) | same as above |

## Batch J: library and share (port 4810)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| library index page (cards, Decisions view, Needs attention) | library | src/library-view.ts, src/library.ts | examples/ folder | `npm run -s docto -- library --serve examples --port 4810` |
| library search | library | src/library-search.ts | examples/ folder | same as above |
| library server (read-only, GET and HEAD only) | library | src/library-server.ts | examples/ folder | same as above |
| library build and check (`library <folder> -o`, `--check`) | CLI-only | src/library-cli.ts, src/library.ts | examples/ folder | n/a (writes folder; `docto library --check examples`) |
| share (static folder or zip, no approvers) | CLI-only | src/library-cli.ts, src/zip.ts | examples/why-doctopus.md | n/a (`npm run -s docto -- share examples/why-doctopus.md -o <scratch>/share`) |

## Batch K: agent and octopus (port 4811)

| component/surface | kind | main source file(s) | fixture doc | serve command |
|---|---|---|---|---|
| Doctopus logo and launcher (octopus mark) | page chrome | src/logo.ts, src/brand.ts | examples/why-doctopus.md | `npm run -s docto -- serve examples/why-doctopus.md --author --port 4811` |
| agent status line in the pill slot (`docto say`) | agent | src/agent-client.ts, src/say-cli.ts, src/live.ts | examples/why-doctopus.md (status comes from `docto say`) | same as above |
| live feedback (page reloads when the doc changes) | agent | src/watch.ts | examples/why-doctopus.md | same as above |
| walkthrough recording (screen, voice, pointer log) | agent | src/walkthrough-client.ts, src/walkthrough.ts, src/transcribe.ts | none (needs a live browser recording) | none |
| runner and start (`docto start`, spawns the local claude) | CLI-only | src/runner.ts, src/cli.ts:1788 | examples/ folder | `npm run -s docto -- start examples --port 4811 --no-open` (spawns claude when a note is filed; do not run casually) |
| listen (one JSON line per new author note) | CLI-only | src/listen.ts, src/listen-key.ts | examples/ folder | n/a (`npm run -s docto -- listen examples`) |
| MCP server and setup | CLI-only | src/mcp.ts, src/setup.ts | none (stdio) | n/a (`docto mcp <folder>`, `docto setup claude`) |
