<p align="center">
  <img src="docs/logo/doctopus.svg" width="128" height="128" alt="Doctopus: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">
  <br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/wordmark-dark.svg">
    <img src="docs/logo/wordmark.svg" width="250" height="77" alt="docto">
  </picture>
</p>

# Doctopus

Tell your agent what you are working on. It interviews you, gathers the sources, and writes one readable doc. You read it, comment, and approve.

<p align="center">
  <a href="#get-started">Get started</a> ·
  <a href="#see-it">See it</a> ·
  <a href="#what-to-say">What to say</a> ·
  <a href="examples/why-doctopus.md">Why Doctopus</a> ·
  <a href="docs/guide/github-comments.md">Comments</a> ·
  <a href="docs/guide/sharing.md">Share</a> ·
  <a href="#reference">Reference</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.png">
    <img src="docs/readme/hero-light.png" width="720" alt="A Doctopus page: contents on the left, the title with Verified by Sam and a review date, claims with named source chips, a reader's comment hanging level with the words it is about">
  </picture>
</p>

- **You talk, the agent writes.** Your own Claude (or any MCP client) asks the questions and files the answers. You never learn the record types.
- **Every claim carries its source.** The customer's words, the numbers, the code line, the ticket.
- **Nothing counts until you approve it.** The agent's writes are always pending. It cannot approve for you.
- **One HTML page out.** It reads on a phone or a desk, and teammates comment right on it.
- **Local only.** Plain markdown files, no hosting, no accounts, no AI call of its own. The agent brings the model.

Why it exists, as a Doctopus doc: [examples/why-doctopus.md](examples/why-doctopus.md) (`docto serve examples/why-doctopus.md`). The page in every picture below is that doc.

## See it

**Highlight to comment or ask.** Select words and a small row opens in the margin, never over the text: Ask, Simpler, Comment. The comment then hangs level with what it is about.

<p align="center"><img src="docs/readme/comment.gif" width="800" alt="Selecting 'a stale doc stops being trusted', the Ask, Simpler and Comment row opening in the margin, typing a question, and the comment appearing beside the phrase"></p>

**Sources fold out, drawings play.** Each claim's sources sit behind one chip named for where they come from ("Hacker News +1"), and the quote opens in place. A flow steps through itself with Play.

<p align="center"><img src="docs/readme/sources.gif" width="800" alt="Opening 'Hacker News +1' under a claim to show the quotes in place, then pressing Play on a flow that lights each step in turn"></p>

**The agent suggests, you accept.** Ask for simpler wording and the agent answers on the same card: Replace "x" with "y". Accept writes it, the stepper shows the word diff, and Keep signs it off with your name.

<p align="center"><img src="docs/readme/suggest.gif" width="800" alt="An ask card reading From the agent, Replace 'a stale doc stops being trusted' with 'people stop trusting them'; Accept, the changed words struck and underlined in the record, then Keep and 'Approved by Sam'"></p>

<table>
<tr>
<td width="50%" valign="top"><b>Record, get a plan back.</b> With <code>docto start</code> the agent answers in the page. Record a walkthrough (screen and voice) and it shows what it noticed and what it would change. Press a time and it folds out what you said then and the frame from that moment, so a misread shows at once. Nothing changes until you press Go ahead.<br><br><img src="docs/readme/plan-card.png" width="380" alt="Doctopus's reply to a recording: Mainly, What I noticed with times, one time open showing 'You said, 0:12 to 0:20', the words and the frame, then What I'd change and Go ahead"></td>
<td width="50%" valign="top"><b>Same page on a phone.</b> Mocks click, comments drop under their record, and the crumb at the top opens the contents.<br><br><img src="docs/readme/phone-390.png" width="300" alt="The doc at 390px wide: the crumb reads What Doctopus adds above a clickable phone mock with its step list"></td>
</tr>
</table>

## Get started

Five minutes. You need Node and [Claude Code](https://claude.com/claude-code).

**1. Install docto once.**

```sh
git clone https://github.com/blakedoyle93/docto.git
cd docto && npm ci && npm run build && npm link   # puts `docto` on your PATH
```

**2. Connect it to your project.** In the project you want to document:

```sh
docto setup claude docs/
```

That adds a `docto` server to the project's `.mcp.json` and copies the skills into `.claude/skills/`. Your docs live in `docs/` as plain markdown. No key, no token, no network. Restart Claude Code so it picks the server up.

**3. Ask.** Open Claude Code in the project and say what the doc is about:

> Start a docto doc on why seat holds expire early. Interview me.

The agent asks one question at a time (what did the customer say, how many hit it, how do you know, what are the options) and writes each answer as a record with its source. When it stops, it tells you what is still missing.

**4. Read it.** Ask "show me the doc", or run it yourself:

```sh
docto serve docs/holds.md --author   # opens on 127.0.0.1:4747
```

Highlight any sentence to comment on it. Your agent sees the comment next time you ask. Or run `docto start` in the folder: it opens the newest doc with the agent on, so notes and recordings you make on the page get answered there. `--author` also lets you approve records and fix wording in place.

**5. Approve.** With `--author` the page asks nothing: records are assumed right, and you change what is wrong by clicking it. The Menu has one quiet row, "N not signed off", that lists them by section (each row jumps to its record) with one "Sign off all" button, your click and nothing else; a reader sees "Not reviewed yet" only. You can also approve in the terminal with `docto approve` (the agent can show you the line; you run it). Changing an approved record sends it back for review.

Other agents: `docto mcp <folder>` is a plain stdio MCP server. Setup for Claude Desktop and other clients is in [Agents](docs/guide/mcp.md).

## What to say

| You want | Say |
| --- | --- |
| A new doc | "Start a docto doc on <topic>. Interview me." |
| To start from one problem | "Customers say checkout times out on slow banks. Start a docto doc on it." |
| To start from notes you have | Paste a Granola log, an email or a Slack thread: "Make a docto doc from this." |
| To pull in what you already have | "Import this Notion export into docs/ as a doc." / "Add the numbers from this query, with the query as the source." |
| To know what is weak | "Check the doc. What is still missing or unsourced?" |
| To answer teammates | "Import the comments from PR 12 and answer them." |
| To hand it over | "Share the doc as a folder" / "Build the library for docs/." |

The agent follows the `doctopus-intake` skill: it asks before changing anything you approved, treats comments as questions (never as orders), and never approves.

## How it works

```mermaid
flowchart LR
  you["You"] <--> agent["Your agent"]
  agent -- "MCP tools" --> md["docs/*.md<br>typed records"]
  md --> page["One HTML page"]
  page -- "comments" --> agent
  page -- "approve" --> md
```

Every write goes through the same parser and guards, so a broken doc is never saved. `docto undo` takes the last write back.

## Team comments

Teammates open the shared page, highlight words and comment, then paste the comment block into a PR or issue. Your agent pulls them in with `gh` and answers each one. Doctopus makes no network call. See [Comments through GitHub](docs/guide/github-comments.md).

**Keeping it fresh.** `docto verify holds.md` stamps "Verified by you, review by" a date (90 days unless you say), and `check` and the library flag it once the date passes. The agent's tools cannot stamp it; you do. Ask your agent to "refresh the doc" and it re-reads the tickets, PRs and cited lines through its own tools, then dates each chip ("checked 8 Dec"), so an old check shows its age.

<details>
<summary><b>Without an agent: the CLI by hand</b></summary>

Everything the agent does is a `docto` command you can run yourself. This path is tested on every build.

**1. Create a doc and write the problem down.**

```sh
# test
docto new holds.md --title "Seat holds expire early" --section problem:Problem --section findings:Findings --section decide:Decide
docto add problem holds.md --section problem --id p-lost-seats --source slack --from "Sam, support" --text "Three buyers lost their seats at checkout today."
```

Or start from a doc type (`--template technical`, `data-report` or `research-brief`): see [Writing and editing](docs/guide/authoring.md).

**2. Add what you found: a claim, the evidence for it, and the decision.**

```sh
# test
docto add claim holds.md --section findings --id c-expiry --text "Holds expire before a slow bank approval comes back."
docto add evidence holds.md --for c-expiry --src docs/bench.md --text "4 of 10 holds were lost in the load test."
docto add decision holds.md --section decide --id d-fifteen --text "Extend the hold to 15 minutes." --by Dana --date 2026-12-01 --source meeting
docto add evidence holds.md --for d-fifteen --src "Dana, payments" --text "Bank approvals take up to 12 minutes."
docto build holds.md                             # out/holds.html: open it in a browser
```

Every edit is parsed before it is written, `--dry-run` shows the change first, and `docto undo holds.md` takes the last one back.

**3. Approve.**

> [!NOTE]
> Every new record starts as `status=pending`. It shows in the page with a dashed amber rule in the margin ("Not reviewed yet" to a reader; the author page draws no rule and counts them in the Menu; a claim the importer guessed keeps its amber draft underline), and counts for nothing yet: pending evidence does not raise a claim's confidence. That is why the build above printed "Everything here is pending review". Approving is you saying "I have checked this", and an agent never does it for you.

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

**4. Read it, edit in the browser, hand it over.**

```sh
docto serve holds.md --author                    # viewer and editor on 127.0.0.1:4747
```

```sh
# test
docto library . -o out/library                   # every doc under this folder, listed and searchable
docto share holds.md                             # one doc as a folder to hand over: out/share/holds/
```

`docto --help` lists the commands in groups, and `docto <command> --help` has each one's flags. Full docs to try: `docto serve examples/doctopus-research.md`.

</details>

## Reference

| Topic | File | What is in it |
| --- | --- | --- |
| Writing and editing | [authoring.md](docs/guide/authoring.md) | Doc types, adding records, approving, the author page |
| Import | [import.md](docs/guide/import.md) | Turn a Notion, Confluence or Markdown export into a doc |
| Library and sharing | [sharing.md](docs/guide/sharing.md) | The library page, `share`, names in copies, how a team shares |
| Agents | [mcp.md](docs/guide/mcp.md) | The MCP server, its tools, the agent skills, other clients |
| Team comments | [github-comments.md](docs/guide/github-comments.md) | Comments pasted into a PR or issue, pulled back with `gh` |
| Mock beside the doc | [mock.md](docs/guide/mock.md) | A click-through screen panel next to the text |
| Schema changes | [schema.md](docs/guide/schema.md) | Tables, columns, ERD, migrations |
| Code and citations | [citations.md](docs/guide/citations.md) | `cite-check`, drift, code in the page, cited excerpts |
| CI | [ci-check.yml](docs/recipes/ci-check.yml) | A GitHub Actions job: `docto check --strict` on the docs a PR changes |

Also: [PLAN.md](docs/PLAN.md), [DESIGN.md](DESIGN.md), [PRODUCT.md](PRODUCT.md).

## What this is not

No sign-in, no hosting, no upload, no AI call of its own. Doctopus runs no service; who can read a shared page is decided by where you put the file.

## Names

- Product: Doctopus. Command: `docto`. Package: `@docto/docto`, private and not published.
- Environment: `DOCTO_NOW` (pins the day `check` lints against) and `DOCTO_BUDGET_MS`. No model key: the page and the CLI make no AI calls. All names come from `src/brand.ts`.
- The wordmark: lowercase "docto" in Darumadrop One (Google Fonts, SIL Open Font License 1.1, notice in [licenses/DarumadropOne-OFL.txt](licenses/DarumadropOne-OFL.txt)). The page embeds only its four letters (c, d, o, t) as a woff2 of under 2 KB; the README drawings are the same letters as paths.
- The mark: <img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Doctopus face at 16px"> pixel art, a 32px drawing for the header and a hand-drawn 16px face for the favicon, in the PICO-8 palette plus two mixed colours. The grids live in `src/logo.ts`.
