---
title: Authoring a loupe doc
sections:
  - id: recommendation
    title: Recommendation
  - id: decisions
    title: Decisions
  - id: state
    title: Current state
  - id: routes
    title: Routes compared
  - id: ordering
    title: Ordering and per-lens control
  - id: slices
    title: Slices and build order
  - id: failures
    title: Failures to design for
  - id: unknowns
    title: Unknowns and not inspected
---

<!-- Converted from docs/research/11-authoring.md and 10-mock-and-trace.md. Typed records (claim, evidence, decision, risk, term) are hand-written because the CLI has no add command for them; everything else was added through the loupe CLI. -->

:::claim{id=c-rec section=recommendation audience=po,eng depth=summary}
Authoring is a deterministic CLI (add, move, set) with a thin Claude Code skill on top. The CLI costs no tokens, validates every edit and shows a diff before writing. The skill only tells Claude which commands to run.
:::

:::evidence{id=e-rec section=recommendation for=c-rec kind=research src="docs/research/11-authoring.md#recommendation"}
Research 11 compared five routes (skill only, CLI scaffolds, viewer author mode, MCP server, patterns from other tools) and picked the CLI core with a thin skill. Date: 2026-12-06.
:::

:::summary{id=sum-po section=recommendation audience=po depth=summary lens=po status=pending}
loupe docs are edited by a small command line tool that costs nothing to run and cannot write a broken file. Claude can drive it, but the author sees every change as a diff first and approves it.
:::

:::summary{id=sum-eng section=recommendation audience=eng depth=summary lens=eng status=pending}
A deterministic add, move and set CLI re-parses the whole doc before writing and supports a dry-run diff. A skill under 80 lines only runs those commands. Viewer author mode (token-gated, loopback) and an instruct box that spawns claude -p later reused the same op functions.
:::

:::claim{id=c-no-tokens section=recommendation audience=po,eng depth=detail}
The CLI works with no model. A human types one line or edits a template, and Claude is optional: it only fills content such as CSV rows, node labels or a caption. That meets the rule that nothing costs tokens by default.
:::

:::evidence{id=e-no-tokens section=recommendation for=c-no-tokens kind=research src="docs/research/11-authoring.md#recommendation"}
Recommendation point 1: the CLI scaffolds a valid record, checks it and writes it with no model call.
:::

:::claim{id=c-safe section=recommendation audience=eng depth=detail}
The model never edits markdown by hand. It calls the CLI, which re-parses the whole file and refuses to write if the check would fail. That is what makes edits by an LLM safe.
:::

:::evidence{id=e-safe section=recommendation for=c-safe kind=research src="docs/research/11-authoring.md#failures-to-design-for"}
Failure 1 in research 11: text edits could corrupt a block. Mitigation is parse-before-write and cutting by line..endLine, never regex edits, with byte-identical no-op tests.
:::

:::claim{id=c-cheaper section=recommendation audience=eng depth=detail}
The CLI beats the runner-up, viewer author mode, on cost and risk: no new write endpoints, no diff UI and no added bytes in the one-file viewer. It also feeds author mode later, because the CLI is the engine that mode would call.
:::

:::evidence{id=e-cheaper section=recommendation for=c-cheaper kind=research src="docs/research/11-authoring.md#routes-compared"}
The build size row: about 300 lines and no viewer bytes for the CLI, against a new write API plus UI for viewer author mode.
:::

:::decision[Route: CLI core, thin skill on top]{id=dec-route section=decisions audience=po,eng depth=summary}
Build the deterministic add, move and set CLI as the core, and put a skill of under 80 lines on top that only runs those commands. Decided 2026-12-06 (Blake). It flips to browser-side authoring if the author mostly wants to point at a section and type; both routes reuse the same add, move and set functions.
:::

:::decision[Skip the MCP server]{id=dec-mcp section=decisions audience=po,eng depth=detail}
No MCP server for authoring. It would add a dependency and put tool schemas in every session, and its main justification (a hosted product, as with Mintlify) does not apply here.
:::

:::decision[Viewer author mode: deferred, then built]{id=dec-author section=decisions audience=po,eng depth=detail}
Research 11 deferred browser-side editing as the largest and riskiest route. The author later chose it anyway: slices 5a, 5b and 5c shipped it on top of the same CLI functions, off by default, loopback only, with a token.
:::

:::decision[Mock sandbox: scripts only, never same-origin]{id=dec-sandbox section=decisions audience=eng depth=detail}
Mocks run in one iframe with sandbox="allow-scripts" and a CSP nonce, never allow-same-origin. Combining the two lets the frame remove its own sandbox. A press carries a trace id (data-sends), not a payload.
:::

:::claim{id=c-format section=state audience=po,eng depth=summary}
A doc is frontmatter (a title and a sections list) plus directive blocks. Depth, audience, visibility and status are attributes on each record, and sections render in frontmatter order. Anything outside a block is a parse error.
:::

:::evidence{id=e-format section=state for=c-format kind=code src="src/parse.ts:182-187, 215-231, 331" depth=appendix}
Verified against the source in research 11: the parse error for loose text, the attribute lists and the section order.
:::

:::claim{id=c-gap section=state audience=eng depth=detail}
At research time a flow was parsed only inside mock traces, so there was no standalone flow record and "make this a flow diagram" meant a Mermaid diagram. A standalone flow record has since shipped, along with sequence and timeline.
:::

:::evidence{id=e-gap section=state for=c-gap kind=code src="src/mock.ts:3,108 (research 11); docs/PLAN.md flow record"}
Research 11 found flow parsed only in mock traces. The plan records the standalone flow record as built.
:::

:::claim{id=c-endline section=state audience=eng depth=detail}
DocRecord stored only the start line. Move and replace need an end line, which is a one-line parser change because the markdown tree already carries position.end.line.
:::

:::evidence{id=e-endline section=state for=c-endline kind=code src="src/records.ts:83 (research 11)"}
Research 11 read the record type and found only a start line stored.
:::

:::risk{id=r-drift section=state audience=eng depth=appendix}
Research 08 and 10 still said ldoc and living-doc after the CLI was named supdoc (it is loupe now). Fixed in a later docs pass.
:::

:::claim{id=c-compare section=routes audience=po,eng depth=summary}
The CLI scaffold route is strongest on the things that matter here: zero tokens by default, parse before write, a dry-run diff, and about 300 lines of code with no dependencies. A skill alone has the model write raw directive text, which is the most error-prone path.
:::

:::evidence{id=e-compare section=routes for=c-compare kind=research src="docs/research/11-authoring.md#routes-compared"}
The comparison table scores each route on human effort, LLM effort, token cost, fit with records and check, undo and build size.
:::

:::claim{id=c-others section=routes audience=po,eng depth=detail}
Other tools suggest what to borrow. Mintlify gives edit, diff, undo and a suggest-only mode (our dry run). Notion and Coda treat a chart as a named block chosen from a list (our add chart). Observable shows the source it generated. Quarto makes the caption mandatory and the id addressable.
:::

:::evidence{id=e-others section=routes for=c-others kind=official-doc src="mintlify.com/docs/editor/agent; observablehq.com/documentation/cells/chart; quarto.org/docs/authoring/figures (fetched 2026-12-06)" depth=appendix}
One fetch or search per product. Notion and Coda came from search results only.
:::

:::risk{id=r-unverified section=routes audience=eng depth=appendix}
Two claims about other tools are unverified: that Notion AI cannot create charts (from a Traditional Chinese page) and that Mintlify's admin MCP exposes edit_page, create_node and update_config (a search snippet).
:::

:::claim{id=c-nosetting section=ordering audience=po,eng depth=summary}
Ordering and per-lens control need no new schema. Everything is an attribute or a frontmatter edit, so it diffs cleanly. Sections reorder through the frontmatter list, records by cutting and pasting a block.
:::

:::evidence{id=e-nosetting section=ordering for=c-nosetting kind=research src="docs/research/11-authoring.md#section-ordering-and-per-lensdepth-control"}
Research 11 lists the move section, move record and set commands, each an attribute or frontmatter edit.
:::

:::claim{id=c-lead section=ordering audience=eng depth=detail}
Summary first, detail on demand: the lead record of each section gets depth=summary and the rest depth=detail. The reader switch appears by itself once a section has two depths. The skill rule is exactly one summary record per section, placed first.
:::

:::evidence{id=e-lead section=ordering for=c-lead kind=code src="src/render.ts:216-223; docs/PLAN.md per-section detail switch"}
The Summary, Detail and All switch is built from the depths present in a section, default All.
:::

:::claim{id=c-lens section=ordering audience=po,eng depth=detail}
A lens is a preset, not a wall. Setting audience only changes the default view. Lens-specific wording is a summary record with a lens attribute.
:::

:::evidence{id=e-lens section=ordering for=c-lens kind=decision src="docs/PLAN.md decision log, 2026-12-06 lens gate"}
The lens gate passed on 2026-12-06 with lenses as presets, not walls.
:::

:::claim{id=c-guard section=ordering audience=eng depth=detail}
Set accepts only keys the parser knows and checks values against the same lists, so a typo is an error rather than a silent extra attribute.
:::

:::evidence{id=e-guard section=ordering for=c-guard kind=research src="docs/research/11-authoring.md#section-ordering-and-per-lensdepth-control"}
The guard bullet: set validates with the same DEPTHS and AUDIENCES lists the parser uses.
:::

:::term[lens]{id=t-lens section=ordering audience=po,eng depth=detail}
A filter and ordering over records for one audience (PO, Engineer, Visual). A lens decides emphasis, not permission.
:::

:::claim{id=c-slices section=slices audience=po,eng depth=summary}
Research 11 split the build into five slices with one writer each, run in order. Slice 1 is the add command with parse-before-write (about 250 lines), slice 2 is move and set (about 120 lines), slice 3 is diagram and mock, slice 4 is the skill (under 80 lines) and slice 5 is viewer author mode, left for its own plan.
:::

:::evidence{id=e-slices section=slices for=c-slices kind=research src="docs/research/11-authoring.md#slices-one-writer-each-serial"}
The slice table lists a size and an acceptance test for each slice.
:::

:::timeline{id=tl-dates section=slices audience=po,eng,vis depth=detail caption="Research and slice dates: everything landed within two days" status=pending}
```timeline
2026-12-05 | MVP plan drafted | Personal use only, lenses to be tested.
2026-12-06 | Research 10, research 11 and slices 1 to 5c | Mock trace and authoring research written, then the CLI, skill, author mode and instruct box shipped the same day.
```
:::

:::chart{id=ch-lines section=slices audience=po,eng,vis depth=detail kind=bar x=slice y=lines unit="lines (estimate)" source=c-slices caption="Estimated size of each slice with a stated size, in lines of code" status=pending}
```csv
slice,lines
1 add command,250
2 move and set,120
4 skill (ceiling),80
```
:::

:::flow{id=f-build section=slices audience=po,eng,vis depth=detail caption="Build-slice order: one writer each, run in sequence" status=pending}
```flow
flowchart LR
  S1[1 add chart, section, summary] --> S2[2 move and set]
  S2 --> S3[3 add diagram and mock]
  S3 --> S4[4 skill that runs the CLI]
  S4 --> S5[5 viewer author mode]
  S5 --> S5C[5c instruct via claude -p]
  link S1 c-slices
  link S3 c-mock-tpl
  link S5C c-instruct
```
:::

:::claim{id=c-instruct section=slices audience=eng depth=detail}
The instruct box turns a typed sentence into a reviewable edit. The server spawns the author's own claude -p with no tools, an empty working directory, a 60 second limit and only the doc outline. The model returns one to three JSON ops, each checked against the known ops and dry-run chained. The reader sees one diff, and Apply makes no further model call.
:::

:::evidence{id=e-instruct section=slices for=c-instruct kind=plan src="docs/PLAN.md#authoring-cli-skill-author-mode"}
Slice 5c as recorded in the plan, shipped 2026-12-06. Not part of research 11, which deferred author mode.
:::

:::sequence{id=s-instruct section=slices audience=eng,vis depth=detail caption="Author instruct: browser, server, claude -p, dry run, apply" status=pending}
```sequence
participants Browser, Server, Claude, Edit
Browser->>Server: POST /author/instruct with text and base hash
Note over Server: doc outline only, no tools, 60s limit
Server->>Claude: spawn claude -p with the outline
Claude-->>Server: 1 to 3 JSON ops
Server->>Edit: dry-run each op in a chain
Edit-->>Server: combined diff
Server-->>Browser: diff to review
Note over Browser: author reads the diff
Browser->>Server: Apply via POST /author/edit
Server->>Edit: run the ops for real, no model call
Edit-->>Browser: file written, viewer reloads
link Server c-instruct
link Edit c-safe
```
:::

:::claim{id=c-mock-tpl section=slices audience=eng depth=detail}
Slice 3 scaffolds a mock from a login template taken from research 10, and checks it with the mock parser before writing. Screens are plain HTML with no scripts, forms, iframes, inline styles or remote URLs.
:::

:::evidence{id=e-mock-tpl section=slices for=c-mock-tpl kind=research src="docs/research/10-mock-and-trace.md#proposed-minimal-source-format"}
Research 10 gives the screen, flow and data-sends format, the denylist and a four hour spike plan.
:::

:::risk{id=r-corrupt section=failures audience=po,eng depth=summary}
An edit could corrupt a block. Mitigation: parse before write, cut by line range and never by regex, and a no-op round trip that leaves the file byte-identical.
:::

:::risk{id=r-invent section=failures audience=po,eng depth=detail}
An LLM could invent numbers for a chart. Mitigation: every chart names a source record, new records stay pending until approved, and a chart-no-source warning in the author check (shipped).
:::

:::risk{id=r-skill-drift section=failures audience=eng depth=detail}
The skill could drift from the CLI flags. Mitigation: a test that every command in the skill exists in the CLI help (shipped).
:::

:::risk{id=r-lost section=failures audience=eng depth=detail}
An apply could clobber uncommitted work. The idea is a refusal on unstaged changes unless forced. Not decided with the author, and the shipped CLI does not do it; author mode uses a base hash and returns 409 instead.
:::

:::risk{id=r-phantom section=failures audience=eng depth=appendix}
A mistyped section id could create a phantom section. The parser already rejects a section that is not in the frontmatter.
:::

:::risk{id=r-reformat section=failures audience=eng depth=appendix}
Editing could reformat untouched lines. The edit code must not rewrite them; test with CRLF line endings and HTML comments, which are allowed.
:::

:::risk{id=r-skill-reliability section=unknowns audience=po,eng depth=summary}
Skill reliability on the five example instructions was not run in research 11. It remains the acceptance test for slice 4.
:::

:::risk{id=r-not-inspected section=unknowns audience=eng depth=appendix}
Research 11 did not inspect the server write paths, render ordering beyond the lines it cites, the tests, the full docs of each compared tool, the MCP SDK API, live skill behaviour or token counts of any route. Research 10 did not read the parser or run any browser.
:::
