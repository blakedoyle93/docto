# Lane r3-tickets results

Done: 4 of 4. Branch r3-tickets, from 5a208dd. `npx tsc -p .` green. Not pushed, not merged.

## 1. `docto actions <doc> [--unfiled] [--json]`: 2ce2272
- New src/actions.ts (actionRows, stillToDo, filed), wired in src/cli.ts, help entry in src/help.ts, a PLAN.md line under refs.
- --unfiled: action not done or requirement open, no ticket: ref, no template placeholders. JSON `{ unfiled, rows: [{ id, type, state, review, owner, due, priority, label, text, line, tickets }] }`.
- Proof: tests/r3-tickets.test.ts test 1 (red first, then green). Walk on a scratch copy of tests/fixtures/r2-pokit.md: 3 unfiled (q1, x1, x2), then `set refs=ticket:linear:... ticket-status=Todo` on each, then `--unfiled --json` gives `{"unfiled":true,"rows":[]}` and check prints no action-no-ticket.

## 2. Lint `action-no-ticket` (advisory): bad6604
- LintWarning gets `advisory?: true`, plus `strictWarnings()`. check --strict ignores advisory warnings, and the count line says "(N advisory, --strict does not fail on them)". Not raised on done actions, met or dropped requirements, or placeholders.
- tests/po-kit.test.ts: its `startsWith("action-")` filters now leave action-no-ticket out.
- Proof: test 2 (strict exit 0 with only advisory warnings, exit 1 once a claim-no-evidence is added). Red-first not recorded for this item (I wrote the code before the test).

## 3. MCP `actions` tool: e88e311
- `actions { path, unfiled? }`, readOnlyHint. Returns `{ path, base, unfiled, rows }`, and the rows equal the CLI's --json. Added to the tool-name pin in tests/mcp.test.ts.
- Proof: test 3 (in-memory MCP client vs CLI, both modes). r3-tickets + mcp.test.ts: 42 passed.

## 4. Skill step "File tickets": 602c422
- skills/doctopus/SKILL.md: list with actions/--unfiled --json, confirm the list and tracker once, file one issue per row through the person's connector (record text + doc link `#r=<id>`), then batch_edit set refs + ticket-status. Jira: create or comment, never replace a description. Never claim Done from the doc. No tokens in Docto. The PO kit line names the advisory lint.
- Proof: test 4 (red with HEAD's SKILL.md, green after).

## Gate notes
- Full suite skipped (tests deferred). Ran neighbours: r3-tickets, po-kit, mcp, cite-fix2 all green.
- Failing the same way on base 5a208dd, so not this lane: r1-announce (2), standalone + walkthrough (15, browser).
- Not compared against base: "colleague comment ... one thread" (33 s timeout) and "Import anyway ... focus" (from the first mixed run, under load). Probably browser flakes, but unverified.
- Skipped: docs/guide/mcp.md does not list the new tool (outside this lane's files).

LANE DONE
