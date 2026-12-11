# Lane r3-integrate results

All 4 items done, one commit each, red test first on each. `npx tsc -p .` green. tests/r3-integrate.test.ts 10/10; neighbours (mcp, mcp-cut, import, agent-loop-mcp, build-guard, cli-gaps, r3-tickets) 247/247. rolldown/binding count 48. Full suite not run (tests deferred).

| # | Item | SHA | Proof |
|---|---|---|---|
| 1 | CI recipe `docs/recipes/ci-check.yml` + README reference row | 47a7886 | Test: parses as YAML, `pull_request`, `permissions: {contents: read}`, script runs `check "$f" --strict` on `git diff --name-only`, no `${{ }}` in the script, no `secrets.`. Script body run against a temp git repo: README skipped, a doc named with a space checked, advisory `action-no-ticket` only = exit 0, a claim with no evidence = exit 1. |
| 2 | Skill step **Gather replies** after Announce (skills/doctopus/SKILL.md) | 1923b6e | Fixture `tests/fixtures/slack-thread/` (doc + comment JSON v1, two replies, one says "ship it"): `reviews import --stdin --force` writes 2 reviews, both kind comment, status pending, anchored to d-fifteen; doc byte-identical; `check` 0 approved; rerun adds nothing. Skill test pins order, `reviews import`, the JSON shape, "own Slack connector", "never an approval". |
| 3 | docs/guide/mcp.md lists `actions` | 81d6e86 | Test: Tools line has `outline`, `actions`, `start_doc` and a sentence on `unfiled`. |
| 4 | `docto diff-import <doc.md> <page.md> [--json]` + help + MCP `diff_import` | fb40ba8 | One paragraph edited in an exported page = exactly one changed record (d-fifteen, label stripped), doc byte-identical and same mtime, no new files; unchanged page = 0 changed, 5 unchanged; a doc made by `docto import` matches by id; ESC/RLO not echoed; 80,000 repeats of \n \r \r\n U+2028 U+2029 space tab each < 4 s; MCP returns the CLI's JSON plus base hash, writes nothing, no absolute path in a refusal (guard proven load-bearing: red without it). Also checked by hand on `export --md --flavor notion` (callout round-trips; a changed risk shows as one change). |

## Choices to know (coordinator pick, not Blake approved)
- Item 2 needs `--force`: agents cannot read a record's hash, so an agent-built comment carries `recordHash: ""` and the importer refuses without `--force` ("none matches"). With `--stdin`, `--force` never lets in another doc's block, so the skill uses `--stdin --force`. Side effect: the import line says the comments "were written on an earlier version of their record". A cleaner fix (treat an empty hash as matching, or expose hashes in `outline`) touches reviews-import.ts or mcp outline, outside this lane.
- Item 4 matching: same text, then same id, then word overlap >= 0.5 (letters and digits only). Export-written lines ("Created ...", "Decided on ...") are dropped from page-only. Exit 0 even when changes are found.
- Item 1 identifies a doc as a .md whose front matter has `sections:`; docto is checked out from `blakedoyle93/docto` (comment says how to add a token for a private copy).

## Skips / found
- Pre-existing failure, not mine and not fixed (tests deferred): tests/reviews-cli.test.ts "--help lists the reviews commands" expects `list, resolve, reply, import, adopt`; the CLI now also lists `suggest`.
- docs/guide/mcp.md Tools line still lacks `say` (registered in mcp.ts). Not in the brief; left as is.

LANE DONE
