# 11 Authoring: how an author creates and instructs a SupDoc doc

Date: 2026-12-06. Size: M. Tags: [verified] read or fetched this session, [inferred] reasoned from verified facts, [unverified] not confirmed.

## Recommendation

**Build route (b) as the core and put a thin route (a) on top: a deterministic `supdoc add | move | set` CLI (zero tokens, validated, git-diffable), plus a 50-line Claude Code skill that only tells Claude which of those commands to run.** Skip the MCP server (d). Defer the viewer author mode (c).
1. The CLI works with no model: scaffold a valid record, check it, write it. A human types one line or edits the template; Claude is optional and only fills content (CSV rows, node labels, caption). That meets "no tokens by default".
2. The skill is the "instruct" path ("put a chart of costs here") and runs on Blake's own signed-in `claude`, so cost is his own session and no code of ours touches credentials (research 09). The model never edits markdown by hand: it calls the CLI, which re-parses the whole file and refuses to write if `supdoc check` would fail. That is what makes LLM edits safe.
3. It beats the runner-up (viewer author mode) on cost and risk: no new write endpoints on `supdoc serve`, no diff UI, no added bytes in the one-file viewer. It also feeds author mode later, because the CLI is the engine that mode would call.

Flip: if Blake mostly wants to point at a section in the browser and type, build (c) next; it reuses the same `add/move/set` functions.

## Current state
- [verified] A doc is frontmatter (`title`, `sections: [{id,title}]`) plus `:::type{attrs}` blocks. Anything else outside a block is a parse error (`src/parse.ts:182-187`). Sections render in frontmatter order (`src/parse.ts:331`, `src/render.ts:208-211`); records render in file order [inferred from the linear `records.push`, `parse.ts:316`].
- [verified] Per-record controls already exist as attributes: `audience=po,eng,vis`, `depth=summary|detail|appendix`, `visibility`, `status` (`parse.ts:215-231`); `summary` records take `lens=`. A section whose records span more than one depth gets the Summary/Detail/All switch automatically (`render.ts:216-223`, PLAN:45).
- [verified] Authorable visual types today: `chart` (csv fence, `parse.ts:290-304`), `mock` (screen and flow fences, `parse.ts:306-314`), `diagram` (Mermaid fence, CDN render, `parse.ts:282-288`).
- [verified] Gap: `flow` is parsed only inside `mock` traces (`src/mock.ts:3,108`); there is no standalone flow record. "Make this a flow diagram" therefore means a `diagram` with a Mermaid flowchart. `validateDiagram` (`src/answer.ts:123`) already checks that subset with line-numbered errors, so scaffolds can reuse it.
- [verified] `DocRecord` stores only the start `line`, not the end (`src/records.ts:83`). `move` and `replace` need an `endLine`. mdast has `position.end.line`, so this is a one-line parser change [inferred].
- [verified] CLI has `check`, `build`, `serve` only (`src/cli.ts:12-17`). `answer.ts` is the reader path (`runAsk`, kinds clarify/simplify/visualise/evidence) and is not an author tool: it returns pending records to the reader and cites only existing records.
- [verified] `supdoc check` is read-only, exits 1 on parse errors, 0 on warnings unless `--strict` (`cli.ts:35-51`). No `.claude/` dir or skill exists in the repo.
- [verified, drift] `docs/research/08` and `10` still say `ldoc` and `living-doc`; the CLI is `supdoc` (`cli.ts:10`).

## Routes compared
| | (a) Skill/slash only | **(b) CLI scaffolds** | (c) Viewer author mode | (d) MCP server | (e) Patterns, see below |
|---|---|---|---|---|---|
| Human effort | Chat; no syntax | One line, or edit a template | Best: type in browser | Same as (a) | n/a |
| LLM effort | Writes raw directive text: most error-prone | Fills a few args; CLI owns syntax | Same as (a) plus diff UI | Typed tool args; good | n/a |
| Token cost | Whole doc in context per edit | Zero by default; small when skill-driven | A model call per instruct box | Tool schemas in every session | n/a |
| Fit with records and `check` | Weak: model can emit invalid blocks, caught after | Strong: parse before write | Strong if it calls (b) | Strong if it calls (b) | n/a |
| Undo | git diff after the fact | `--dry-run` diff, then git | Accept/reject in UI, own code | git | n/a |
| Build size | 0 bytes of product code | ~300 lines CLI, 0 deps, 0 viewer bytes | New write API on a read/review server plus UI: largest, grows the HTML | New dep `@modelcontextprotocol/sdk` [inferred; ctx7 resolved the SDK, API not read] | n/a |

### (e) What others do (borrow, do not copy)
- Mintlify editor agent: plain-language request, can "add, rename, reorder" navigation, edits land on a branch, diff view per file, per-message Undo, and it can "ask for comments or suggestions instead of direct edits" ([docs](https://www.mintlify.com/docs/editor/agent), fetched 2026-12-06). **Borrow:** edit-then-diff-then-undo, and a suggest-only mode (our `--dry-run`). Its admin MCP exposes `edit_page`, `create_node`, `update_config` [search snippet, unverified]; this is the (d) pattern, justified there by a hosted product.
- Notion: charts are database views made by hand with `/chart`; a help page lists charts among things Notion AI cannot create ([search result](https://www.notion.com/help/guides/charts-visualize-data-track-progress-in-notion); the limit claim comes from a Traditional Chinese page, unverified in English). **Borrow:** `/chart` as a named block type chosen from a list, which is `supdoc add chart`.
- Coda: `/chart` is a separate feature from AI; AI generates tables and cannot add some Coda-specific blocks ([search](https://help.superhuman.com/hc/en-us/articles/46210077710989-Overview-Use-charts-in-Coda)). **Borrow:** data first, chart second; our chart `source=` ties a chart to a record.
- Observable: "Chart cell" is point-and-click and converts to the equivalent `Plot.auto` code; AI Assist can generate Plot or D3 charts, and naming the library in the prompt matters ([chart cell](https://observablehq.com/documentation/cells/chart), [AI Assist](https://observablehq.com/documentation/ai-assist/); single search, older notebook product). **Borrow:** scaffold shows the exact source it generated, so the human learns the format; name the exact fence in the skill prompt.
- Quarto: figure is a div with a `#fig-` id, last paragraph is the caption, `layout-ncol` sets columns ([figures](https://quarto.org/docs/authoring/figures), fetched 2026-12-06); no dedicated reorder, order is file order [search inference]. **Borrow:** caption mandatory and id-addressable (already true: `parse.ts:286,293`); reorder is moving text, not a setting.

## Section ordering and per-lens/depth control
No new schema. Everything is an attribute or frontmatter edit, so it diffs cleanly.
- Reorder sections: `supdoc move section <id> --before <id>|--after <id>|--first|--last` rewrites the frontmatter `sections` list only.
- Reorder records: `supdoc move <record-id> --after <record-id> [--section <id>]` cuts the block by `line..endLine` and pastes it; with `--section` it also rewrites `section=`.
- "Summary first, detail on demand": `supdoc set <id> depth=summary` on the lead record and `depth=detail` on the rest. The reader switch appears by itself once two depths exist. The skill rule: exactly one `summary` per section, before the detail records.
- Per-lens: `supdoc set <id> audience=po` (default view only; lenses are presets, not walls, PLAN:84). Lens-specific wording is a `summary` record with `lens=po|eng|vis`; `supdoc add summary --lens po`.
- Guard: `set` accepts only keys the parser knows and validates values with the same lists (`DEPTHS`, `AUDIENCES`), so a typo is an error, not a silent extra attribute.

## Worked example
Author types in Claude Code: `/supdoc put a chart of costs after the cost claim in the costs section, bar, USD per month`.
The skill reads the doc's cost records, then runs (figures below are illustrative, not from the example doc):
```
supdoc add chart examples/supdoc-research.md --section costs --after c-cost \
  --kind bar --x item --y usd --unit "USD/month" --source c-cost \
  --caption "Monthly cost by line item" --csv "item,usd\nModel calls,4\nHosting,0" --dry-run
```
Output is a unified diff; the author says "apply" and the skill reruns without `--dry-run`. Resulting diff:
```diff
@@ costs section, after :::claim{id=c-cost ...}
+:::chart{id=chart-costs-1 section=costs audience=po,eng,vis depth=summary kind=bar x=item y=usd unit="USD/month" source=c-cost caption="Monthly cost by line item" status=pending}
+```csv
+item,usd
+Model calls,4
+Hosting,0
+```
+:::
```
The CLI picked a free id, set `status=pending` (Blake approves by editing one word, matching PLAN:53), parsed the file in memory (csv columns, numeric y, `source` exists, caption present) and only then wrote it. Without the skill the same command is typed by hand; `supdoc add chart --template` prints the block with blanks.

## Slices (one writer each, serial)
| # | Slice | Size | Acceptance test |
|---|---|---|---|
| 1 | `endLine` on `DocRecord` plus `src/edit.ts`: pure text edits (insert, move, set) returning new source; `supdoc add chart\|section\|summary`, `--dry-run`, id generation | M, ~250 lines, 0 deps | Vitest: add chart to the example, output parses with 0 errors; bad csv or unknown `--after` exits 1 and the file is byte-identical; `--dry-run` writes nothing; ids never collide |
| 2 | `supdoc move` (section and record) and `supdoc set` | S, ~120 lines | Moving a record then back gives a byte-identical file; `set depth=bogus` fails with the parser's message; frontmatter reorder changes only the `sections` lines (git diff check) |
| 3 | `add diagram` (Mermaid via `validateDiagram`) and `add mock` (login template from research 10, `parseMock`-checked) | S-M | Scaffolded diagram and mock parse; an invalid flowchart is rejected before write with a line number |
| 4 | Skill `.claude/skills/supdoc/SKILL.md` (`disable-model-invocation: true`, so it runs only when typed; frontmatter fields per ctx7 Claude Code changelog entries) | S, under 80 lines | Manual: the five example instructions each yield a dry-run diff that passes `supdoc check --strict`; skill text names every command and the exact fences |
| 5 (later) | Viewer author mode calling slices 1-3 over a local-only POST | L | Not scoped here; needs its own plan |

## Failures to design for
1. Text edits corrupt a block: mitigated by parse-before-write plus byte-identical no-op tests; never regex-edit, cut by `line..endLine`.
2. Skill drifts from CLI flags: keep the skill to "run `supdoc add --help`, then use it"; test that every command in SKILL.md exists in `HELP`.
3. LLM invents numbers for a chart: `source=` plus `status=pending` and the existing `claim-no-evidence`-style lint; add a `chart-no-source` warning.
4. Uncommitted work lost in an apply: CLI refuses to write when the file has unstaged changes unless `--force` [design choice, not yet decided with Blake].
5. Section id typo creates a phantom section: `add --section` must exist in frontmatter (parse already errors, `parse.ts:334-337`).
6. Hand-edited markdown inside a block is reformatted: `edit.ts` must not rewrite untouched lines; test with CRLF and comments (`<!-- -->` are allowed, `parse.ts:184`).

## Unknowns
- Whether Blake wants browser-side instruction soon (decides slice 5). Owner: Blake.
- Whether a skill under `.claude/skills/` in this repo or a user-level skill is preferred; also whether `/supdoc` conflicts with other installed skills. Owner: Blake.
- Skill reliability on the five instructions (not run). Owner: slice 4 acceptance.
- A standalone `flow` record (research 08 pick, dagre now installed per `package.json`) is not built; slice 3 emits Mermaid `diagram` until it is.

## Not inspected
`src/server.ts` write paths, `src/render.ts` record ordering beyond the lines cited, tests, the full Mintlify/Notion/Coda/Observable/Quarto docs (single fetch or search each), MCP SDK API, any live Claude Code skill behaviour, token counts of any route.
