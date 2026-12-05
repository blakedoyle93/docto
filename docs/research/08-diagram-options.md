# 08 Diagram options for living-doc

Date: 2026-12-05. Size: L. Researcher run. Tags: [verified] read or fetched this session, [inferred] reasoned from verified facts, [unverified] not confirmed against a primary source.

## Summary (read this first)

**Pick: BUILD a small in-house diagram engine (TypeScript, SVG, dagre for layout only), with a thin WRAP of Mermaid as a lazy fallback.** One new library, `@dagrejs/dagre` 3.1.4 (MIT, 15.9 KB gzip [verified, bundlephobia]). Everything else is our own code, inlined in the one HTML file.

- Why build: Blake wants look, hover, click-through, neighbour highlight, pan/zoom, collapse. Own SVG makes all of these plain DOM and CSS, reuses the existing `--c-*` tokens and the light/dark switch, and draws the dashed "pencil" rule for pending diagrams that design direction 02 asks for. Off-the-shelf options either fail on look (Mermaid), on weight (ELK, Mermaid, beautiful-mermaid), on framework (React Flow, Excalidraw, tldraw), on licence (GoJS) or on DOM control (canvas libraries).
- Verdict per kind: flow, architecture and record graph: BUILD. Sequence, timeline, chart: BUILD (templates, no layout engine). Class, ER, state, gantt: WRAP Mermaid lazily. Large force graphs (not needed now): ADOPT Cytoscape later.
- LLM source: a **Mermaid-compatible subset** (flowchart, sequence) in fenced blocks, parsed by our own parser with line-numbered errors for the one retry. Record graph needs no LLM source: it is generated from record ids and `for=` links.
- New `chart` record type: **yes**, fenced `csv` body plus a few attributes (section 7).
- Runner-up: Cytoscape.js 3.35.0 (139 KB gzip). Flip conditions in section 6.

## 1. Frame

Decision: how living-doc draws diagrams in the static viewer and the package 4 answer service. Owner: Blake. Crux: does interactivity plus our design language (ink and pencil, tokens, dark) need DOM-level control (own SVG), or is a graph library's tested interaction worth losing that. Blake has said separate libraries per kind are fine, and building our own is fine if it works better.

## 2. Current state

- [verified] Two diagram records in the example, both Mermaid: a `flowchart LR` (9 nodes, `examples/living-doc-research.md:80-91`) and a `sequenceDiagram` (4 participants, `:106-121`). Parser requires a fenced `mermaid` block and a `caption` (`src/parse.ts:187-191`).
- [verified] Viewer loads Mermaid from CDN `mermaid@11.17.2` at runtime (`src/render.ts:7`, `:191-212`), renders into `.diagram-out`, falls back to showing the source. A diagram is a `role="img"` figure: no hover, click, pan/zoom.
- [verified] PLAN package 4 validates with `mermaid.parse` then one retry (`docs/PLAN.md:62`). That changes under this pick.
- [verified, drift] npm latest is mermaid 12.4.1; the viewer pins 11.17.2. Mermaid 12 bundles ELK and makes it the default layout for flowchart, state, class and ER (Mermaid 12.3.0 docs via ctx7), so upgrading changes the look.

## 3. Diagram kinds the product needs

| Kind | Needed? | Source an LLM emits | Best tool |
|---|---|---|---|
| Flow (process, data flow) | Yes, most common ask ("show how data flows here", PLAN Visualise row) | `flow` fence, Mermaid flowchart subset | Own SVG + dagre |
| Architecture (grouped components) | Yes, engineer lens | same `flow` fence with `subgraph` | Own SVG + dagre, collapsible groups |
| Sequence | Yes, one exists already | `sequence` fence, Mermaid sequence subset | Own SVG template (columns and rows, no layout engine) |
| Record / citation graph | Yes, core (claim to evidence, decision to risk) | None, derived from parsed records | Own SVG + dagre |
| Timeline | Likely (research dates, rollout) | `timeline` fence, `date \| label \| record-id` lines | Own SVG template |
| Chart (cost, counts) | Yes, the costs section has numbers | `csv` fence in a `chart` record | Own SVG bar/line; Observable Plot if more kinds are needed |
| Class, ER, state, gantt, mindmap | Not now | Mermaid text | Mermaid fallback, lazy CDN |

[inferred] from the plan table and example doc. Timeline and chart demand is judgement, not confirmed by Blake.

## 4. Options and scores

Scores 1 (poor) to 5 (strong). Look = default look plus theming ceiling. Interact = hover, click, pan/zoom, collapse, highlight. Size: 5 is under 50 KB gzip. LLM = how reliably a model emits valid source. Single-file = fits one HTML file, no framework. Touch = mobile pinch/tap. Fit = sum, max 35. Sizes are bundlephobia gzip unless noted [verified, fetched 2026-12-05]. The scores are [inferred] judgement.

| # | Option (version, licence) | Gzip / size | Look | Interact | Size | Licence | LLM | Single-file | Touch | Fit |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Build own: SVG engine + dagre** (dagre 3.1.4, MIT) | 15.9 KB + own code | 5 | 5 | 5 | 5 | 4 (Mermaid subset) | 5 | 4 (own pointer events) | **33** |
| 1b | Build own with ELK.js 0.12.2 for layout (EPL-2.0 OR GPL-3.0+) | 448 KB | 5 | 5 | 1 | 4 | 4 | 4 | 4 | 27. Same engine, better layout, 28 times the weight. Upgrade path only |
| 2 | Cytoscape.js 3.35.0 (MIT) + expand-collapse 4.1.1 (MIT) | 138.9 KB + 8.9 KB | 3 (canvas) | 5 | 3 | 5 | 3 (JSON elements) | 4 | 5 | 28 |
| 3 | beautiful-mermaid 1.1.3 (MIT) | 482 KB (pulls elkjs) | 4 | 2 (static SVG, add events) | 2 | 5 | 5 | 3 | 3 | 24 |
| 4 | Mermaid 12.4.1 with custom theme + own events (MIT) | 163 KB main bundle only; lazy chunks not measured [unverified] | 2 | 2 | 2 | 5 | 5 | 4 | 3 | 23 |
| 5 | Mermaid `look: handDrawn` / `layout: elk` | same as 4 | 3 | 2 | 2 | 5 | 5 | 4 | 3 | 24 |
| 6 | D3 7.9.2 force/tree (ISC) used directly | 93 KB full; force+zoom subset smaller [inferred] | 5 | 5 | 4 | 5 | 3 | 5 | 4 | 31. This is "build own" with d3 modules as the helper; viable substitute for dagre |
| 7 | React Flow `@xyflow/react` 13.0.3 (MIT) | 88 KB plus React and ReactDOM peers | 4 | 5 | 2 | 5 | 3 | 1 | 5 | 25. **Excluded**: React peer dependency breaks "no framework" and one-file. Svelte Flow not checked [unverified], would add a compiler step |
| 8 | D2 `@terrastruct/d2` 0.3.0 (MPL-2.0, WASM) | 17.3 MB unpacked, gzip not measured [unverified] | 5 | 2 | 1 | 4 | 3 | 2 | 3 | 20 |
| 9 | Graphviz WASM `@viz-js/viz` 3.31.0 (MIT) | 5.0 MB unpacked, gzip not measured [unverified] | 2 | 2 | 1 | 5 | 5 (DOT) | 2 | 3 | 20 |
| 10 | vis-network 10.1.5 (Apache-2.0 OR MIT) | 118 KB | 3 | 4 | 3 | 5 | 3 | 4 | 4 | 26 |
| 11 | Sigma.js 4.0.6 (MIT) | 97 KB | 3 | 4 | 3 | 5 | 2 | 4 | 4 | 25. Built for 10k+ nodes, wrong scale |
| 12 | rough.js 4.6.6 (MIT) as a look layer | 8.9 KB | 4 (sketch) | 1 | 5 | 5 | 2 | 5 | 3 | 25. Optional skin for the own engine, not a diagram tool |
| 13 | Excalidraw 0.18.1 (MIT, React peer, 46.8 MB unpacked) | huge | 4 | 4 | 1 | 5 | 1 | 1 | 4 | 20. Excluded: React |
| 14 | tldraw 5.7.0 (custom licence, React peer) | 16.7 MB unpacked | 4 | 4 | 1 | 1 | 1 | 1 | 5 | 17. Excluded: React and licence |
| 15 | JointJS `@joint/core` 4.3.5 (MPL-2.0) | 139.8 KB | 3 | 5 | 3 | 4 | 2 | 4 | 3 | 24 |
| 16 | GoJS 4.0.6 (commercial) | 277.9 KB | 4 | 5 | 2 | 1 | 2 | 4 | 4 | 22. Excluded: commercial licence |
| 17 | Hand-written SVG templates only (no layout engine) | 0 KB | 5 | 5 | 5 | 5 | 4 | 5 | 4 | 33 for sequence, timeline, chart; cannot lay out graphs alone, so it is part of option 1 |
| 18a | Observable Plot 0.6.19 (ISC) | 126.9 KB | 4 | 3 | 3 | 5 | 4 | 4 | 3 | 26 |
| 18b | ECharts 6.1.0 (Apache-2.0) | 368 KB | 4 | 5 | 1 | 5 | 3 | 3 | 5 | 26 |
| 19 | nomnoml 1.7.0 (MIT) | 22 KB | 2 | 1 | 5 | 5 | 3 | 5 | 2 | 23 |
| 20 | AntV G6 5.1.1 (MIT) | 7.6 MB unpacked, gzip not measured [unverified] | 4 | 5 | 1 | 5 | 2 | 3 | 4 | 24 |

Evidence notes:
- [verified] Cytoscape 3.35.0 documents pinch-to-zoom (`userZoomingEnabled`) and a `neighborhood()` API including compound nodes (ctx7, v3.35.0 docs). It draws to canvas [inferred, not re-checked this run], so DOM-level styling and the dashed pending rule score lower.
- [verified] beautiful-mermaid 1.1.3 renders six Mermaid kinds (flowchart, state, sequence, class, ER, XY chart) to SVG, themed with CSS custom properties, synchronous, MIT; `interactive` only adds XY tooltips (ctx7 README). It depends on elkjs ^0.11.0 (npm registry), which explains 482 KB.
- [verified] Mermaid `theme: base`, `look` and `layout` are config options, and `handDrawn` plus `elk` is supported (ctx7, Mermaid 12.3.0). They change colour and stroke, not node vocabulary or interactivity.
- [verified] `@xyflow/react` 13.0.3 peers: react and react-dom >=18 (npm registry).
- [unverified] dagre cluster (compound) limits (edges cannot attach to clusters). Remembered, not fetched. The collapse design contracts groups to one node before layout, so it does not rely on cluster edges. The PoC checks it.
- [unverified] That models emit Mermaid and DOT more reliably than D2 or a bespoke DSL. Based on training-data prevalence; the PoC measures it.

## 5. Build-our-own: effort, coverage, maintenance, LLM source

All figures here are [inferred] estimates from the example doc and scope; nothing was built.

**What it is.** A `src/diagrams/` module set, plain TS, no framework, emitting SVG strings or DOM into `.diagram-out`:
1. Parsers (flow, sequence, timeline, csv chart) returning typed models or `{line, message}` errors.
2. Graph engine: model to dagre layout to SVG, with tokens for colour, shapes (box, rounded, diamond, pill), edge routing from dagre's points, labels, groups.
3. Interaction layer shared by all kinds: hover and focus neighbour highlight, click-through to a record, pan/zoom and pinch, fit button, keyboard, reduced-motion.
4. Collapse for groups (contract before layout, tween after).
5. Templates for sequence, timeline, chart (no layout engine).
6. Record graph builder from parsed records.

**Effort** (one builder, with tests and render-check; ranges, not commitments):

| Piece | Estimate |
|---|---|
| Flow/architecture parser + dagre + SVG draw + theme | 2 to 3 days |
| Interaction layer (highlight, click-through, pan/zoom, pinch, keyboard) | 2 days |
| Collapse and animation | 1 to 2 days |
| Sequence template + parser | 1 to 2 days |
| Timeline template | 0.5 day |
| Chart template + csv validation + `chart` record type | 1 to 2 days |
| Record graph generation | 1 day |
| Tests, render-check at 390 and 1440 light/dark, iPhone pass | 2 days |
| **Total** | **about 11 to 15 days of builder time; a usable flow-only slice in 4 to 5** |

**Coverage.** Flow, architecture, sequence, timeline, chart, record graph. Not covered: class, ER, state, gantt, mindmap, git graph (fallback to Mermaid, or never).

**Maintenance burden.** About 2,000 to 3,000 lines of TS to own [inferred]. Recurring costs: edge routing edge cases (self-loops, long labels, crossings), text measurement (SVG has no auto-wrapping; need a fixed char-width estimate or `getComputedTextLength`), dagre's layout quality on dense graphs, accessibility of SVG nodes, and a format spec that prompts, parser and tests must all track. One dependency (dagre) to watch; no framework churn. Compared with Mermaid, there is no upstream look change on upgrade (Mermaid 12 switched default layout to ELK, which is that kind of churn [verified]).

**How the LLM emits source.**

| Kind | Fence | Source |
|---|---|---|
| flow / architecture | `flow` | Mermaid flowchart subset: `flowchart LR`, `A[Label] --> B`, `-->\|label\|`, `subgraph`, plus one added line form `link A c-store` for click-through |
| sequence | `sequence` | Mermaid sequence subset: `participant R as Reader`, `R->>V: text`, `-->>` |
| timeline | `timeline` | `2026-12-05 \| Plan approved \| dec-viewer` |
| chart | `csv` | header row, data rows |
| record graph | none | generated |

The prompt carries the grammar and two examples; unsupported Mermaid syntax produces a parser error with line number, which is fed back for the one retry. Valid-but-wrong claims are handled by `pending` and citations, as in the plan. Using a Mermaid subset means the same text can be pasted into Mermaid if the engine is ever dropped, which limits lock-in.

**Verdict per kind**

| Kind | Verdict | Reason |
|---|---|---|
| Flow | **Build** | Most-used kind; look and interaction are the point; layout outsourced to dagre so the build is the draw and interaction code |
| Architecture (groups) | **Build** | Same engine, plus collapse, which no lightweight library gives with our look |
| Record / citation graph | **Build** (same engine) | No LLM source, no extra cost beyond a builder function |
| Sequence | **Build** (template) | Layout is arithmetic, a library would add weight for nothing; step-through animation is cheap |
| Timeline | **Build** (template) | Trivial layout; no good small library found that matches the look |
| Chart | **Build** bar/line/dot; **Adopt** Observable Plot only if more kinds are requested | Three marks cost under a day; Plot is 127 KB |
| Class, ER, state, gantt | **Wrap** Mermaid, lazy CDN import, restyled via theme variables | Not worth building; keeps the status quo working |
| Force-directed whole-doc graph (not needed now) | **Adopt** Cytoscape.js | Tested touch and scale; only if requested |
| Layout engine | **Adopt** dagre now; **adopt** ELK later if crossings are bad | Never write layout |

Build vs the cheaper path (wrap beautiful-mermaid): wrapping gets Mermaid text with a better look in about 2 days, but costs 482 KB gzip, offers no collapse, and gives interaction only by decorating a sealed SVG [inferred]. It is the fallback if the PoC fails, not the pick.

## 6. Recommendation and flip conditions

Pick: build the engine (option 1), wrap Mermaid for rare kinds. Why it beats the runner-up (Cytoscape): look and pencil language are CSS on SVG, the library cost is nine times smaller, and every interaction Blake listed is small code on the DOM. Cytoscape wins on touch handling and scale, which this product does not need yet.

Interactions, all DOM on SVG [inferred feasible; the PoC proves it]:
- Hover or focus a node: class on it, its edges and neighbours; dim the rest. Nodes are `tabindex` focusable; `Esc` clears.
- Click a node with a `link`: scroll to the cited record and flash it (the "one memorable move" in design direction 02 section 1).
- Pan/zoom: pointer events plus `viewBox`, two-finger pinch, fit and reset buttons, `touch-action` set so page scroll still works at 390 px.
- Collapse: chevron on a `subgraph`; contract members and merge edges before layout; tween positions.
- Animation: edge dash flow on hover, sequence step-through; off under `prefers-reduced-motion`.
- Pending diagram from `/ask`: dashed outlines and `--pending-bg`.

**Flip conditions**
- Graphs routinely above about 150 nodes, or a force-directed explore view is wanted: Cytoscape for the record graph.
- dagre output is poor on the fixtures: swap the layout call to ELK.js; the engine is unchanged.
- The flow-only slice takes more than about 6 days or fails the touch test: wrap beautiful-mermaid and drop collapse.
- Several more chart kinds requested: Observable Plot.

## 7. Does the product need a `chart` record type?

[inferred] Yes. A chart is data plus a presentation choice. It needs different validation (numeric columns, units, a source citation) and different lens behaviour (PO and visual lenses want it). Overloading `diagram` would force the single `mermaid` check in the parser to branch on content.

````
:::chart{id=ch-cost section=costs audience=po,eng,vis depth=summary kind=bar x=scenario y=usd_per_month unit=USD source=e-cost caption="Monthly model cost by scenario"}
```csv
scenario,usd_per_month
Personal (Haiku),0.11
Personal (Sonnet),2
Company (Haiku),3
Company (Sonnet, cached),58
Company (Sonnet, no cache),202
```
:::
````

Rules: `kind` is bar, line or dot; `x` and `y` name CSV columns; `unit` and `caption` required (caption is alt text, as for diagrams); `source` must be a record id and goes through the package 4 citation check; every y value must parse as a number or the record errors with a line number (the model's one retry). [verified] The numbers are the example doc's own claims (`examples/living-doc-research.md:165,173`). Parser change: `diagram` accepts `flow`, `sequence`, `timeline`, `mermaid` fences; `chart` is a new type in `src/records.ts`.

Storage: every kind's source is a fenced text block inside the record, so git diffs are line diffs of the diagram itself; no binary or JSON blob.

## 8. Total bundle cost of the pick

| Piece | Gzip |
|---|---|
| dagre 3.1.4 | 15.9 KB [verified] |
| Own engine and templates | 10 to 20 KB minified [inferred, unbuilt] |
| Mermaid fallback | 0 on pages without a `mermaid` fence (lazy CDN import) |
| **Common page** | **about 30 to 40 KB** versus Mermaid 163 KB for its main bundle alone [verified] |

## 9. Docs-vs-code drift

| Doc says | Code says | Note |
|---|---|---|
| PLAN: diagram "Mermaid, validated" via `mermaid.parse` (`docs/PLAN.md:42,62`) | Viewer renders Mermaid at runtime from a CDN pin (`src/render.ts:7`) | Under this pick, validation is our parser |
| `DocRecord.mermaid` (`src/records.ts:43`) | Single field for source | Needs `source` plus `lang`, and a `chart` type |
| Mermaid pin 11.17.2 | npm latest 12.4.1, ELK default | Look changes on upgrade |

## 10. Proof-of-concept plan (no code here)

Time box: one builder, one writer, one throwaway branch. Slice 1 (flow only, 4 to 5 days) decides go or flip; slices 2 and 3 follow only on pass.

Steps:
1. Parser: accept `flow`, `sequence`, `timeline`, `mermaid` fences; add `chart` with CSV validation; errors carry file and line.
2. Flow engine: dagre layout, SVG draw with tokens, neighbour highlight, click to record, pan/zoom with pinch, collapse.
3. Convert the two example diagrams; add one architecture with two groups, one timeline, one chart, and the record graph of the example doc.
4. LLM source test: ten prompts in the style of the plan's Visualise ask, with the grammar in the system prompt, scored by the parser only.

Acceptance test (all must pass):
- Both original diagrams render with the same node and edge counts as their Mermaid versions (asserted in tests).
- Hover on a node highlights exactly its neighbours and dims the rest; test asserts class counts in the DOM.
- Click on a linked node scrolls to the record and sets the flash class; Esc and fit work by keyboard.
- Collapsing a group reduces visible nodes and keeps edges to outside nodes.
- Render-check screenshots at 390 and 1440, light and dark, per kind; no horizontal page scroll at 390; label text at least 11 px effective at fit zoom.
- One manual iPhone Safari pass: pinch zooms the diagram, a one-finger drag outside it still scrolls the page.
- Added library weight at most 40 KB gzip; built example HTML under a budget the builder sets from today's size.
- LLM test: at least 9 of 10 outputs parse first time, 10 of 10 within one retry with the parser error fed back. If lower, change the source format or flip to beautiful-mermaid before building more.
- Invalid source shows the source and a one-line error, never a blank figure.

## 11. Risks and unknowns

- Own code to maintain; dagre quality on dense graphs (flip: ELK).
- SVG accessibility: roles, labels, hidden edge list. Not designed here.
- LLM reliability of the subset is unmeasured (owner: PoC step 4).
- Effort figures are estimates by a researcher, not builder-validated (owner: builder after slice 1).
- Licence: ELK is EPL-2.0 OR GPL-3.0+, fine for personal use, recheck before any company rollout. tldraw and GoJS licences rule them out for the company-wide future [inferred].
- Slack, Figma and Notion integrations may want image or Mermaid export; Mermaid-subset source keeps that open [inferred].

## Not inspected

`src/parse.ts` beyond lines 187-191, `tests/`, existing CSS tokens beyond grep hits, `docs/design/mocks`, rendered output of any option, the full Mermaid 12 bundle with lazy chunks, gzip sizes for D2, Viz, G6, Excalidraw and tldraw, Svelte Flow, ELK versus dagre layout quality on the fixtures, touch behaviour of any library on a device, any LLM emission rate, the effort estimates against real build time.

## Sources (fetched 2026-12-05)

- npm registry `latest` entries: mermaid 12.4.1, cytoscape 3.35.0, d3 7.9.2, elkjs 0.12.2, @dagrejs/dagre 3.1.4, @xyflow/react 13.0.3, @terrastruct/d2 0.3.0, @viz-js/viz 3.31.0, vis-network 10.1.5, sigma 4.0.6, roughjs 4.6.6, @excalidraw/excalidraw 0.18.1, tldraw 5.7.0, @joint/core 4.3.5, gojs 4.0.6, @observablehq/plot 0.6.19, echarts 6.1.0, @antv/g6 5.1.1, @mermaid-js/layout-elk 1.0.2, nomnoml 1.7.0, beautiful-mermaid 1.1.3, cytoscape-expand-collapse 4.1.1.
- bundlephobia size API for the gzip figures (Mermaid figure is the main bundle only).
- ctx7: `/mermaid-js/mermaid` 12.3.0 docs (layouts, look, theming), `/lukilabs/beautiful-mermaid` README, `/cytoscape/cytoscape.js` v3.35.0 docs.
