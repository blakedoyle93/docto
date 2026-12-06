<img src="docs/logo/doctopus.svg" width="96" height="96" alt="Doctopus: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">

# Doctopus

Doctopus is the sleepy octopus doctor who looks after your research docs.

- You keep a feature's research in one plain markdown file, as typed records: problem, claim, evidence, decision, risk, chart, flow.
- `docto` checks the file, and every edit goes through it, so a broken doc is never written.
- It builds one self-contained HTML page that reads three ways: product owner, engineer, visual, at the depth you pick.
- Readers highlight text or a chart bar and leave a comment; the author replies and edits in place.
- It runs on your machine only. No hosting, no accounts.

## Quickstart

Ten minutes, from nothing to an approved doc and a page to read.

**1. Install.**

```sh
npm install
npm run build
npm link                                         # puts `docto` on your PATH
```

Without `npm link`, `npm run docto -- <command>` builds and runs the same thing. `npm test` builds, then runs the tests.

**2. Create a doc and write the problem down.** A doc is one plain `.md` file: a list of sections, and records in them.

```sh
# test
docto new holds.md --title "Seat holds expire early" --section problem:Problem --section findings:Findings --section decide:Decide
docto add problem holds.md --section problem --id p-lost-seats --source slack --from "Sam, support" --text "Three buyers lost their seats at checkout today."
```

**3. Add what you found: a claim, the evidence for it, and the decision.**

```sh
# test
docto add claim holds.md --section findings --id c-expiry --text "Holds expire before a slow bank approval comes back."
docto add evidence holds.md --for c-expiry --src docs/bench.md --text "4 of 10 holds were lost in the load test."
docto add decision holds.md --section decide --id d-fifteen --text "Extend the hold to 15 minutes." --by Dana --date 2026-12-01 --source meeting
docto add evidence holds.md --for d-fifteen --src "Dana, payments" --text "Bank approvals take up to 12 minutes."
docto build holds.md                             # out/holds.html: open it in a browser
```

Leave `--id` out and the id is generated and printed. Every edit is parsed before it is written, `--dry-run` shows the change first, and `docto undo holds.md` takes the last one back.

**4. Approve.** Every new record starts as `status=pending`: it is in the page, drawn with a dashed tab and a "Pending review" chip, and it does not count as backing for anything yet (pending evidence does not raise a claim's confidence, a pending decision replaces nothing). That is why the build in step 3 printed "Everything here is pending review". Approving is the author saying "I have checked this":

```sh
# test
docto set holds.md --all-pending status=approved     # everything still pending
docto set holds.md c-expiry status=approved          # or one record (add --by NAME to say who)
docto check holds.md --strict                        # exit 0: no errors, no warnings
docto build holds.md
```

An approval is written on the record with who gave it and when (`approved_by`, from `--by`, else git's `user.name`, else `$USER`; and `approved_on`), and the page shows it. Change what an approved record says and it goes back to pending, and the command says so.

**5. Read it, and edit in the browser.**

```sh
docto serve holds.md --author                    # viewer and editor on 127.0.0.1:4747; approve per record under More, then Status
docto new plan.md --title "Plan" --guided        # or start a doc from guided steps in the browser
```

`docto --help` lists the commands in groups, and `docto <command> --help` has each one's flags and examples. The examples in `examples/` are full docs: `docto serve examples/doctopus-research.md`.

## Library and sharing

<!-- PLACEHOLDER (wave F): the library and share one-liners land with slice 6. When merging, keep slice 6's section in place of this one. -->

`docto library <folder>` (one page that lists and searches every doc) and `docto share <file.md>` (one doc as a folder to hand over) are documented here once slice 6 is merged.

## Names

- Product: Doctopus. Command: `docto`.
- Environment: `DOCTO_PROVIDER`, `DOCTO_MODEL`, `DOCTO_OPENAI_BASE_URL`, `DOCTO_OPENAI_API_KEY`, `DOCTO_CLAUDE_BIN`.
- Package: `@doctopus/docto`, private and not published.
- All of these come from one module, `src/brand.ts`.

## The mark

<img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Doctopus face at 16px"> The mark is pixel art: a 32px drawing for the header and a separate hand-drawn 16px face for the favicon. Both live as grids in `src/logo.ts` and render as crisp SVG. The colours are the PICO-8 palette plus two mixed ones (a magenta for shade, a coffee brown).

Plan: `docs/PLAN.md`. Design: `DESIGN.md`. Product: `PRODUCT.md`.
