<p align="center">
  <img src="docs/logo/doctopus.svg" width="128" height="128" alt="Docto: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">
  <br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/wordmark-dark.svg">
    <img src="docs/logo/wordmark.svg" width="250" height="77" alt="docto">
  </picture>
</p>

# Docto

Docto is the sleepy octopus doctor who looks after your research docs: plain markdown in, one readable page out, for the product owner, the engineer and the designer.

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#one-doc-three-ways-to-read-it">Lenses</a> ·
  <a href="docs/guide/sharing.md">Share</a> ·
  <a href="docs/guide/mcp.md">Agents</a> ·
  <a href="#reference">Reference</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.png">
    <img src="docs/readme/hero-light.png" width="720" alt="A Docto page in the product owner lens: the title, the customer's words, and a claim with its pending evidence in the margin">
  </picture>
</p>

- One plain markdown file per feature, as typed records: problem, claim, evidence, decision, risk, chart, flow.
- `docto` checks the file and every edit goes through it, so a broken doc is never written.
- One self-contained HTML page that reads three ways, at the depth you pick.
- Readers highlight text or a chart bar and comment; the author replies and edits in place.
- Runs on your machine only. No hosting, no accounts. A team shares docs as plain files.

<p align="center">
  <img src="docs/readme/demo.gif" width="720" alt="Selecting a sentence and posting a comment, switching to the Visual lens, then clicking a chart bar to see its note">
  <br>
  <sub>Comment on a sentence, switch lens, click a bar. The doc is <a href="docs/readme/showcase.md">docs/readme/showcase.md</a>, every record still pending.</sub>
</p>

## How it works

```mermaid
flowchart LR
  md["doc.md<br>typed records"] --> check["docto check"]
  check --> build["docto build"]
  build --> po["PO lens"]
  build --> eng["Engineer lens"]
  build --> vis["Visual lens"]
  po & eng & vis --> share["docto share<br>docto library"]
```

## One doc, three ways to read it

PO reads what and why at Summary, Engineer reads sources, code and schema at Detail, Visual leads with charts, flows and mocks. Pick a lens and a depth (Summary, Detail, All) from the bar, or open a link such as `#lens=eng&depth=detail`. On a phone the same page reflows to one column.

<p align="center">
  <img src="docs/readme/phone-390.png" width="240" alt="The same page on a 390 pixel wide phone, in dark mode">
</p>

## Quickstart

Ten minutes, from nothing to an approved doc and a page to read.

**1. Install.**

```sh
npm install
npm run build
npm link                                         # puts `docto` on your PATH
```

Without `npm link`, `npm run docto -- <command>` builds and runs the same thing. `npm test` builds, then runs the tests.

**2. Create a doc and write the problem down.**

```sh
# test
docto new holds.md --title "Seat holds expire early" --section problem:Problem --section findings:Findings --section decide:Decide
docto add problem holds.md --section problem --id p-lost-seats --source slack --from "Sam, support" --text "Three buyers lost their seats at checkout today."
```

Or start from a doc type (`--template technical`, `data-report` or `research-brief`): see [Writing and editing](docs/guide/authoring.md).

**3. Add what you found: a claim, the evidence for it, and the decision.**

```sh
# test
docto add claim holds.md --section findings --id c-expiry --text "Holds expire before a slow bank approval comes back."
docto add evidence holds.md --for c-expiry --src docs/bench.md --text "4 of 10 holds were lost in the load test."
docto add decision holds.md --section decide --id d-fifteen --text "Extend the hold to 15 minutes." --by Dana --date 2026-12-01 --source meeting
docto add evidence holds.md --for d-fifteen --src "Dana, payments" --text "Bank approvals take up to 12 minutes."
docto build holds.md                             # out/holds.html: open it in a browser
```

Every edit is parsed before it is written, `--dry-run` shows the change first, and `docto undo holds.md` takes the last one back.

**4. Approve.**

> [!NOTE]
> Every new record starts as `status=pending`. It shows in the page with a dashed tab and a "Pending review" chip, and counts for nothing yet: pending evidence does not raise a claim's confidence. That is why the build above printed "Everything here is pending review". Approving is you saying "I have checked this", and an agent never does it for you.

```sh
# test
docto approve holds.md --all-pending                 # preview: lists what it would approve and prints the line to run
docto approve holds.md --all-pending --print-command  # prints only that line (--base and --yes in it): you run it
```

Read the printed line, then run it yourself (do not pipe it into `sh` or `eval`).

```sh
# test
docto set holds.md c-expiry status=approved          # or one record (add --by NAME to say who)
docto check holds.md --strict                        # exit 0: no errors, no warnings
docto build holds.md
```

Changing an approved record sends it back to pending. More in [Writing and editing](docs/guide/authoring.md#approving).

**5. Read it, edit in the browser, hand it over.**

```sh
docto serve holds.md --author                    # viewer and editor on 127.0.0.1:4747
docto new plan.md --title "Plan" --guided        # or start a doc from guided steps in the browser
```

```sh
# test
docto library . -o out/library                   # every doc under this folder, listed and searchable
docto share holds.md                             # one doc as a folder to hand over: out/share/holds/
```

`docto --help` lists the commands in groups, and `docto <command> --help` has each one's flags. Full docs to try: `docto serve examples/doctopus-research.md`.

## Reference

| Topic | File | What is in it |
| --- | --- | --- |
| Writing and editing | [authoring.md](docs/guide/authoring.md) | Doc types, adding records, approving, the author page |
| Import | [import.md](docs/guide/import.md) | Turn a Notion, Confluence or Markdown export into a doc |
| Library and sharing | [sharing.md](docs/guide/sharing.md) | The library page, `share`, names in copies, how a team shares |
| Agents | [mcp.md](docs/guide/mcp.md) | The MCP server, its tools, the agent skills |
| Mock beside the doc | [mock.md](docs/guide/mock.md) | A click-through screen panel next to the text |
| Schema changes | [schema.md](docs/guide/schema.md) | Tables, columns, ERD, migrations |
| Code and citations | [citations.md](docs/guide/citations.md) | `cite-check`, drift, code in the page, cited excerpts |

Also: [PLAN.md](docs/PLAN.md), [DESIGN.md](DESIGN.md), [PRODUCT.md](PRODUCT.md).

## What this is not

No sign-in, no hosting, no upload, no AI call of its own. Docto runs no service; who can read a shared page is decided by where you put the file.

## Names

- Product: Docto. Command: `docto`. Package: `@docto/docto`, private and not published.
- Environment: `DOCTO_NOW` (pins the day `check` lints against) and `DOCTO_BUDGET_MS`. No model key: the page and the CLI make no AI calls. All names come from `src/brand.ts`.
- The wordmark: lowercase "docto" in Darumadrop One (Google Fonts, SIL Open Font License 1.1, notice in [licenses/DarumadropOne-OFL.txt](licenses/DarumadropOne-OFL.txt)). The page embeds only its four letters (c, d, o, t) as a woff2 of under 2 KB; the README drawings are the same letters as paths.
- The mark: <img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Docto face at 16px"> pixel art, a 32px drawing for the header and a hand-drawn 16px face for the favicon, in the PICO-8 palette plus two mixed colours. The grids live in `src/logo.ts`.
