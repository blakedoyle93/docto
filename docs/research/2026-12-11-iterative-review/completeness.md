# Completeness audit (2026-12-11, main f4330b6, code read only)

Verdict: the core loop is built and reachable (records, one view, comments, suggestions, approval wall, agent runner, recording, library, share, MCP, import, loved-features 1-5, benchmark picks 1-10). The real gaps are the "start from nothing" front door, the Storybook inventory, a handful of Slice F and Wave 3 polish items, suggestions beyond text and tables, and stale docs.

How checked: grep and reads in src/, `npm run -s docto -- --help` and `help <cmd>` (verify, export, share, library, start, import, setup, reviews, versions, undo, log-changes, cite-check all answer). No browser, no test run (about 479 stale failures are not counted). Rows marked `[unverified]` were not traced to code or were read only from a doc or commit message. Size: S under a day, M a day or two, L more.

## Table

| Feature | Source of intent | State | Evidence | Size |
|---|---|---|---|---|
| Typed records, one view, detail folds in place | PLAN "One view"; memory feedback-simple-by-default | working | `src/render.ts:526-540`; help output lists add/set/move/etc | done |
| Refs (github, notion, slack, ticket) as chips, no network | PLAN "Typed refs"; loved-features int. 1 | working | `src/records.ts:181`; PLAN line 43 still lists three kinds (docs lag) | done |
| Refresh pass: refs-checked day, refs-stale lint | loved-features rank 1; benchmark pick 8 | working (agent-side by design; Docto never fetches) | `src/refresh.ts:21`, `src/lint.ts:115`, `skills/doctopus/SKILL.md` "Refresh pass" | done |
| Verified-until (`docto verify`), review-overdue, library "Review was due" | loved-features rank 2 | working | `src/edit.ts:2068`, `src/lint.ts:189`, `src/library.ts:385`, `src/library-view.ts:68` | done |
| Decisions-since sweep, Announce to Slack (skill text), og: tags | loved-features ranks 3-4; memory loved-features-build | working (skill only; no code that posts) | `skills/doctopus/SKILL.md` "Decisions since", "Announce"; `src/seo-meta.ts:57` | done |
| Figma frame as dated still (`captured=`, `figure-stale`) | loved-features rank 6 | working (agent captures; Docto stores a still) | `src/refresh.ts:34`, `src/help.ts:84` | done |
| `doc:` refs and transclusion with drift stamp | loved-features rank 5 | working | commit 8c14974; `src/cite-doc.ts`; PLAN line 210 | done |
| Export: `export --md`, `share --zip`, `new --from`, library search and tag filter in address | loved-features rank 7 | working | `docto help export/share` output; `docto --help` shows `new --from` | done |
| Library, `library --serve`, Decisions view, Needs attention | PLAN "Library and sharing" | working | `docto help library`; `src/library-view.ts:527` | done |
| Share static folder, comments export, `--no-approvers` | PLAN line 197-217 | working | `docto help share` | done |
| Comments: margin cards, FYI vs needs action, inbox, delete own only | PLAN priority reset; memory feedback-comment-delete | working | `src/ask-client.ts:616,1349`; Discard string gone (only a comment at `:1941`) | done |
| Calm comment list (pick 9) | benchmark pick 9 | working `[unverified live]` | commit 1391976 | done |
| Card weight C2: Reply + Resolve only, FYI chosen at filing | walkthrough-gaps-2 gaps 3-5; ux-review-gaps | partial: Discard removed, "Mark FYI" still a card action | `src/ask-client.ts:1439` | S |
| Cards point at their target (C1, U4, `#r=` box) | ux-review-gaps C1; memory ux-review-picks | working `[unverified live]` | commits fbf037b, 5e425ba, f8e911f | done |
| Word diff + Keep/Undo stepper (pick 1), Changed since approved (pick 2) | benchmark picks 1-2 | working | `src/versions.ts:121,242`, `src/author-client.ts:870,1009` | done |
| Suggestion object, Accept/Decline (pick 6, S26) | benchmark pick 6 | working for prose and pipe tables | `src/server.ts` `/author/suggest/(accept|decline)`; MCP `suggest_comment` | done |
| Suggestions for flow, chart, options, structured records | ux-review-gaps ("any component") | missing | briefs/s26 line 8 "Structured types later"; no grid beyond tables | L |
| Known suggestion defects: accept rewrites table divider `\| --- \|`, import of ~400 suggestions over 6 MB, S25b removed-record base | handoffs listed in ux-review-gaps | missing (no fix commit after 4865669) `[unverified in code]` | `git log` since 12-09 has no such fix | S-M |
| Selection row never covers text, Ask first (pick 3); crumb opens contents (pick 10) | benchmark picks 3, 10 | working `[unverified live]` | commits 8099513, 44ba217 | done |
| Named source chips (pick 4) | benchmark pick 4 | working `[unverified live]` | commit 8c4132f | done |
| Highlight to Simpler / More detail (author), Comment (reader) | memory browser-agent-loop; PLAN ask kinds | working | `src/ask-core.ts:70-74`; reader gets Comment only per ruling | done |
| In-page AI /ask with model call | PLAN package 4 | removed by decision (priority reset); agent answers via MCP | `src/answer.ts` is only diagram check and reply types; no `/ask` route in `src/server.ts` | n/a |
| "Challenge" and "Edit" ask kinds, async research jobs | PLAN ask table "later/stub" | missing, replaced by agent turns | `src/ask-core.ts:70` has three kinds | M |
| Record walkthrough (screen, voice, pointer log) | memory walkthrough-recording | working | `src/walkthrough-client.ts:172`, `src/walkthrough.ts` | done |
| Auto pickup: transcribe, read, plan, Keep/Undo (R4, R5, S24, S25) | memory auto-walkthroughs | working; needs ffmpeg and whisper-cli plus a model file (present on this machine: ffmpeg, whisper-cli, ggml-small.en.bin) | `src/transcribe.ts:80-81`, `src/runner.ts:215`; m:ss fold-out commit 6e110ba | done |
| Talk to the agent in the browser, progress line, Stop, History, review in place | memory browser-agent-loop | working; there is no conversation sheet (deliberate, S25a) | `src/agent-client.ts:1-4`, `src/chrome-client.ts:49-54` | done |
| Version log with per-record restore | memory browser-agent-loop | working | `src/versions.ts:1-8,612`, `docto versions`, `/author/versions` | done |
| Live feedback: `docto listen`, `say`, SSE reload | memory live-feedback | working | `docto --help` (listen, say); `src/server.ts` `/events`, `/author/live` | done |
| Blocking `wait_for_notes` MCP tool, channels | memory live-feedback (later) | missing | `grep wait_for_notes\|claude/channel src` returns nothing | M |
| `docto start` (runner on, newest doc) | memory runner-key-only | working | `docto help start`; `src/cli.ts:1640` | done |
| Start page for an empty folder: composer, doc list, dropped files, record from scratch (S19c, S23) | ux-review-gaps; Blake 12-08 "install, docto start, starting from scratch" | missing: `start` with no doc exits with an error | `src/cli.ts:1678-1680`; `/author/new` exists only once a page is open | M-L |
| Intake from any input (problem, Granola, email, ticket, no video) | memory intake-any-input | working (skill + MCP `start_doc`, `import_doc`) | `skills/doctopus-intake/SKILL.md:12-24`; `src/mcp.ts:261,289` | done |
| Context kit: `docto.config`, detect connectors, "Where I looked" | memory context-kit | working as skill text; docto reads only two keys by design | `skills/doctopus-intake/SKILL.md:33-48,115`; `src/doc-config.ts:1-5` | done |
| `docto inventory` and MCP `inventory` (Storybook index, scan fallback) | memory storybook-at-company; notion-pain-points rank 4 | missing | `grep -i inventory\|storybook src skills` finds only an unrelated path in `src/reader.ts:94` | M |
| Design-system mock skill, `docto mock-tokens`, mock beside doc | PLAN "Mock skill", "Mock beside the doc" | working; no MCP tool for tokens; `device=` not settable via add/set/MCP | `docto --help` mock-tokens; `src/mcp.ts` tool list has no mock_tokens; no `device` in `src/cli.ts`, `src/edit.ts`, `src/mcp.ts` | S |
| Notion/Confluence/Google Docs import | PLAN line 250; memory gaps-rulings | working on a fake export; real work-doc trial not run | `docto help import`; ux-review-gaps "BLAKE'S MOVE" | S (his trial) |
| Notion comment bridge, hosted remote MCP, sign-in, hosting | research 06 picks 2-3; PLAN eventual target | missing by ruling (static files only) | PLAN "Library and sharing"; loved-features row 12 | do not build |
| Live ticket/PR status in chips | loved-features row 4 | by design never fetched; agent writes dated text | `src/records.ts:196` | n/a |
| Flow: labels clear of boxes, step list is playback, fitted, zoom tools off boxes | Wave 3; benchmark pick 7 | working | commits beeaa1c, 589aff1, 1120424, c18f0c1 | done |
| Scroll / trackpad zoom on diagrams | Blake 12-08 (ux-review-gaps Wave 3) | partial: buttons, pinch, drag; no wheel | `grep wheel src/flow-view.ts src/flow-tools.ts` finds nothing | S |
| Slice F: one More/Less pair, options folds under its decision, mock bar drops "Mock, not built" | walkthrough-gaps-2 gaps 6-8 | missing | `src/reader.ts:84-85,573,622` ("Show N words", "Hide text", "Show less"); `src/mock-view.ts:124-126` | S |
| Visual-record extras: code mentions, chart lock then ask, mock beacon, table number bar, schema FK link and flash, timeline gap labels, sequence alt/loop brackets, options hairline skin | benchmark visual table, rank 2-5 and then | missing (chart has a pinned tooltip only; schema shows FK as text) | greps in `src/code-block.ts`, `src/mock-view.ts`, `src/timeline-view.ts`, `src/sequence-view.ts` find no mention, beacon, gap or bracket code; `src/chart-view.ts:264` pin | M each-ish, M-L total |
| Charts, tables, code, schema, timeline, sequence, options, mock | PLAN Wave 3 | working | each has a `*-view.ts`; `docto add` takes each | done |
| Left rail hide, octopus launcher, light default | Wave 3 | working | ux-review-gaps SHIPPED rows (947790f, 061c677) `[unverified live]` | done |
| Check/lint, cite-check with drift, graph, log-changes, undo/redo | PLAN | working | `docto --help`; `src/lint.ts` | done |
| Record graph panel | PLAN one-view removed it from the Menu | working as an inline panel; CLI `docto graph` | `src/render.ts:530`, `src/graph-view.ts:144` | done |
| PO kit (action, assumption, requirement), product-brief type | PLAN "PO kit" | working | PLAN line 426 (spec); records in `src/po-kit-view.ts`, lint `src/lint.ts:95-97` | done |
| Guided authoring, slash menu, inline edit, duplicate | PLAN "Guided authoring" | working `[unverified live]` | `docto help new` output (`--guided`); `src/guide-client.ts` | done |
| `ask:` frontmatter line for the reader | memory ux-review-picks | working but documented only in help | `src/parse.ts:451`; named in `src/help.ts`, not in any skill or README | S |
| Skills: doctopus, intake, mock, research; `docto setup claude` | PLAN MCP and skill | working; no plugin package | `skills/`, `docto help setup` | done |
| Hot reload on file change (serve watcher) | memory live-feedback | working | `src/watch.ts`, `/events` | done |
| Docs accuracy | gaps in loved-features "Docs versus code drift" | partial: STATUS.md says packages 2-4 "not started"; HANDOFF.md is from 2026-12-06; PRODUCT.md says "33 tests", "No sharing", lenses; PLAN ref kinds lag | `STATUS.md:1-9`, `docs/HANDOFF.md:1`, loved-features "Docs versus code drift" | S |
| Real-device phone check, dark mode on new surfaces, print of new records | benchmark "Not seen" lists | unverified | benchmark `n-basis` table | S-M |

## Reachable only if you know where to look (watch list)
- `ask:` frontmatter, mock `device=`, `--changelog`, `--excerpts`, `refs-stale-days` are flags or fields, discoverable by `help` or the skills only in part (device is not settable at all).
- Undo/redo keys, the `/` slash menu and duplicate are implied UI by ruling (feedback-implied-ui); no first-run cue exists. `[unverified]`
- A static shared page shows Comment only by ruling, so a reader of a shared copy cannot Ask or Simpler.

## Finish next: top 10

1. **Start page for `docto start` with no doc (S19c/S23).** Blake's stated entry ("install, docto start, start from scratch"); today it exits with an error (`src/cli.ts:1680`). M-L.
2. **`docto inventory` and MCP `inventory` (Storybook index, scan fallback).** Only context-kit piece not built; matters for the company trial. M.
3. **Run the real Notion import trial and fix what it shows.** Import is proven only on a fake export; this is the milestone Blake named. S plus fixes.
4. **Slice F plus card-weight leftovers.** One "More/Less" pair (`src/reader.ts:84,573,622`), drop "Mock, not built" (`src/mock-view.ts:124`), settle "Mark FYI" (`src/ask-client.ts:1439`). Cheap and visible on every page. S.
5. **Known suggestion defects** (table divider rewrite, 6 MB import, removed-record review base). Data-fidelity bugs on the approval path. S-M.
6. **Suggested changes beyond prose and tables** (flow, chart, options, structured fields). Blake asked for it "for any of the components". L.
7. **Visual-record extras from the benchmark** (code mentions, mock beacon, timeline gap labels, table bar, schema key links, sequence brackets, options skin). Delivers "every component beats Notion". M-L, split by record.
8. **Wheel and trackpad zoom on diagrams.** Explicit Blake ask, no `wheel` code in the flow view. S.
9. **Agent surface gaps:** MCP tools for `mock_tokens`, `verify` read, `graph`, `export`; `device=` through add/set/MCP; `ask:` in the skill; `wait_for_notes`. Lets an agent do everything the CLI does. S-M.
10. **Refresh stale docs** (STATUS.md, HANDOFF.md, PRODUCT.md, PLAN ref kinds and "Not built" notes) so the next audit starts true. S.
