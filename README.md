<img src="docs/logo/doctopus.svg" width="96" height="96" alt="Doctopus: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">

# Doctopus

Doctopus is the sleepy octopus doctor who looks after your research docs.

- You keep a feature's research in one plain markdown file, as typed records: problem, claim, evidence, decision, risk, chart, flow.
- `docto` checks the file, and every edit goes through it, so a broken doc is never written.
- It builds one self-contained HTML page that reads three ways: product owner, engineer, visual, at the depth you pick.
- Readers highlight text or a chart bar and leave a comment; the author replies and edits in place.
- It runs on your machine only. No hosting, no accounts. A team shares docs as plain files (below).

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

**Or start from a doc type.** Three types, each with its sections in reading order and placeholder records (all pending, marked template until you replace them): `technical` (how it works and what to change), `data-report` (what the numbers say) and `research-brief` (what we learned, what to do). `--notes` files pasted notes into pending records with no AI and no tokens: a heading becomes a section, a bullet a claim, a quoted line the customer's words. Notes over the limits, or with a line starting `::`, write nothing and say why.

```sh
docto new seats.md --title "Seat holds expire early" --pick                                    # asks which type (terminal)
docto new seats.md --title "Seat holds expire early" --template research-brief --notes notes.txt   # or "--notes -" to paste on stdin
```

It prints the line to hand to Claude. Over MCP, `start_doc` does the same (`path`, `type`, `title`, optional `notes`; never overwrites, never makes folders).

**3. Add what you found: a claim, the evidence for it, and the decision.**

```sh
# test
docto add claim holds.md --section findings --id c-expiry --text "Holds expire before a slow bank approval comes back."
docto add evidence holds.md --for c-expiry --src docs/bench.md --text "4 of 10 holds were lost in the load test."
docto add decision holds.md --section decide --id d-fifteen --text "Extend the hold to 15 minutes." --by Dana --date 2026-12-01 --source meeting
docto add evidence holds.md --for d-fifteen --src "Dana, payments" --text "Bank approvals take up to 12 minutes."
docto build holds.md                             # out/holds.html: open it in a browser
```

Text with many lines comes from a file or from stdin: `--text-file note.txt`, or `cat note.txt | docto add claim holds.md --section findings --text-file -` (the same checks and size limit as `--text`; `set ... --text-file -` replaces a body the same way). A claim's evidence can be given as two flags when its source holds a `|`: `--evidence-source "bench | week 48" --evidence-text "4 of 10 holds were lost"`. A record you are still writing can be marked `docto set holds.md c-expiry status=draft` (readers see "Draft", not "Pending review"; it is left out of `--all-pending`).

On a chart, `x=`, `y=` and `csv=` in one `docto set` are checked as one result, and `note="46 | A dip"` sets its annotations after it was made.
A chart with `unit="%"` (or `percent`) is drawn 0 to 100% and refuses a value outside it. A csv column called `n` (or `n=COL`) is each row's sample size, shown as `n=42` under the label; `min-n=30` hatches the bars under it.

Leave `--id` out and the id is generated and printed. Every edit is parsed before it is written, `--dry-run` shows the change first, and `docto undo holds.md` takes the last one back. In the author page, `/` on a record opens a menu to add after it, a write redraws only what changed (no reload), Cmd/Ctrl+Z undoes and Cmd/Ctrl+Shift+Z redoes (an approval is never brought back), and a record's menu can Duplicate it. Every record and section has a drag grip: drag it (mouse, pen or touch) to reorder within or across sections, or focus it, press Space, use Up and Down, and press Space to drop (Escape cancels). One drop is one undo step and never changes an approval. Paste or drop a PNG, JPEG, WebP or GIF on a section to add a pending figure: you describe it (alt text is required), the server saves it as `assets/<hash>.<ext>` (5 MB each, 20 MB per doc, checked byte by byte; SVG is refused), and `docto check` warns about files in `assets/` no figure uses. Photos keep their metadata (such as location) as sent.

**4. Approve.** Every new record starts as `status=pending`: it is in the page, drawn with a dashed tab and a "Pending review" chip, and it does not count as backing for anything yet (pending evidence does not raise a claim's confidence, a pending decision replaces nothing). That is why the build in step 3 printed "Everything here is pending review". Approving is the author saying "I have checked this":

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

To approve some of them, not all, `docto approve` is a dry run first: it lists what it would approve (and names any open conflict among them), and the line it prints to run, with `--yes` and a `--base` hash of the file, applies exactly what was shown with the same stamp as `set status=approved`. `--all-pending --yes` is refused without the `--base` the preview prints (it binds the file and the records chosen, `--except` included). A template placeholder is never approved unless you say `--include-templates` (on `approve` or on `set ... status=approved`): `set --all-pending status=approved` is refused (it has no preview: it prints the `approve --all-pending` command instead), `set <id> status=approved` and the MCP `approve` refuse one.

```sh
docto approve holds.md c-expiry c-timer                        # preview: names each record, writes nothing
docto approve holds.md --all-pending --except c-idea           # preview: prints the line to run, with a --base hash
# then run that line (it ends --base <hash> --yes): one undo step, and only what was shown
```

An approval is written on the record with who gave it and when (`approved_by`, from `--by`, else git's `user.name`, else `$USER`; and `approved_on`), and the page shows it. Change what an approved record says and it goes back to pending, and the command says so.

**5. Read it, and edit in the browser.**

```sh
docto serve holds.md --author                    # viewer and editor on 127.0.0.1:4747; approve per record under More, then Status
docto new plan.md --title "Plan" --guided        # or start a doc from guided steps in the browser
```

The author bar is one row: the lens (PO, Engineer, Visual), View (Summary, Detail, All), **Add record**, **Share** and **More** (jump to a section, contradictions, why we chose this, guided steps, new doc, record graph, asks, dark mode). **Share** copies a link that opens as a chosen lens and level (`#lens=po&depth=summary`). On the built file or the served page it says when the link only opens on this computer. Send a reader the built page (`docto build`, `docto share`), not the author address.

`docto --help` lists the commands in groups, and `docto <command> --help` has each one's flags and examples. The examples in `examples/` are full docs: `docto serve examples/doctopus-research.md`.

## Import an existing document

Record bodies take GitHub-style pipe tables (a header row, an alignment row like `|---|:--:|--:|`, then rows): up to 50 rows by 12 columns by 500 characters a cell, drawn as a table that scrolls sideways on a phone. Over a limit, or with no alignment row, it stays text.

`docto import` turns a document you already have into a Doctopus doc, so you can put real work docs (Notion, Confluence, Google Docs exported as Markdown) side by side in the library and compare them. No network, no AI, no tokens, no API: it reads files on this machine and applies rules.

```sh
docto import spec.md --out spec-doc.md
docto import "Notion Export" --out seats.md --title "Seat holds expire early"
docto import spec.md --out spec-doc.md --dry-run     # the report only, nothing written
```

The input is a Markdown file, or a folder of `.md` pages with their images and `.csv` files (what a Notion export looks like). What becomes what:

| In the source | In the doc |
| --- | --- |
| Headings | Sections (the first `#` is the title, unless you pass `--title`) |
| A plain paragraph (no number, link, code or asserting word such as "because", "must", "fails") | A note: plain writing, no evidence expected |
| Other paragraphs, and bullets | Claims. A bullet with nested bullets is one claim with the nested list inside it |
| The first block quote | The customer's words (the doc's one problem record); later quotes are claims |
| A table of 2 to 4 rows with short cells | An options record. Any other table stays a table inside a claim, the header repeated when it is split |
| A `.csv` with a date or number column (up to 50 rows) | A chart. If it does not fit, a table, and the report names the column and row that failed |
| Images a page shows | Figure records, copied beside the doc under `assets/` (png, jpg, gif, webp, up to 12) |
| Links | Kept when they are http, https or mailto. A link to another page or file becomes its text |
| Callouts, toggles | Ordinary paragraphs (notes or claims by the rule above), no callout box |
| Code blocks | A claim holding the code |

Every record comes in pending: nothing is approved. The original is never changed, and its path is written on the doc as `source:` and in a hidden record. The command prints a plain report of what mapped and what did not: embeds that were dropped (an `<iframe>` is not text), images it could not copy, tables that were big, lines made plain text because they began with `::`, and so on. It never drops content without saying so. Comments and page mentions are not in a Notion export, so they are not imported (the report says so; fetching them would need Notion's API, which this tool does not use).

It reuses the notes intake's guards: a line that would open or close a record block is made plain text, text cannot leave its record (the finished doc is parsed and compared record by record before anything is written), and the markdown limits apply. Over the limits (1,000,000 characters of input, 1,500 records, 200 sections, 60 pages) it writes nothing and says why. Paths are confined: a link inside the folder is not followed, a file with a second hard link or a name starting with a dot is skipped, an image must sit inside the folder, nothing is written over or inside the input, and an existing doc is only replaced with `--force`. Over MCP, `import_doc` does the same inside the server's folder (`from`, `path`, optional `title`; never overwrites, no `--force`).

## Library and sharing

With the doc from the quickstart:

```sh
# test
docto library . -o out/library                   # every doc under this folder: out/library/index.html lists and searches them
docto share holds.md                             # one doc as a folder to hand over: out/share/holds/
docto build holds.md --lens po                   # the page opens as PO at Summary (also --lens eng|vis on build, share, library); a #lens= link and a reader's saved level win
```

```sh
docto library docs/                  # every doc under docs/ -> out/library/index.html and one page per doc
docto library --serve docs/          # the same, on 127.0.0.1, rebuilt as files change (read-only)
docto library --check docs/          # problems across docs: same title, same file name, links that go nowhere
docto share docs/plan.md             # one doc as a folder: out/share/plan/
```

The library page lists every doc as a card and searches all of them: titles, decisions, who decided, and the text of every record. Filter by status, switch to Decisions to see every decision across all docs by date, and use Needs attention for docs that say they are decided but still hold pending records, have an open conflict, or are still `researching` or `decided` and have not changed in 90 days (`--stale-days N` to change that). The Updated day on a card is the doc's own `updated:` date when its frontmatter has one. Without one it is the newest of `shared:`, `created:`, the newest decision date and the file's last git commit; the file's modified time is used only for a change that is not committed yet, or when there is nothing else (a copy or a fresh checkout makes every file look new). Hover the Updated day to see which one it is. Keys: `/` to search, arrow keys through the results, Enter to open. Add `owner:` and `tags: [a, b]` to a doc's frontmatter and the card shows them.

**Names in shared copies.** Approval stamps (approved by NAME on DAY, the name taken from `--by`, git `user.name` or `$USER`) are included in the shared page and in library pages; both commands say so when they write one. `docto share plan.md --no-approvers` and `docto library docs/ --no-approvers` leave the names out of the copy and keep the day. The source doc is not changed.

**What this is not.** There is no sign-in and no hosting. Doctopus never uploads anything and runs no service. The library is a folder of self-contained HTML files; who can read it is decided by where you put it.

How a team shares:

- **A git repository and a static host.** Keep the `.md` docs in a repo. Run `docto library docs/ -o site/` (by hand or in CI) and publish `site/` with whatever internal static hosting you already have. Access is your host's access.
- **A shared folder.** Run `docto library docs/ -o /path/to/shared/library/` and tell people to open `index.html`. It works straight from the disk: no server.
- **One doc.** `docto share plan.md` writes `index.html` (with the comments and replies embedded, as `build` does), `reviews-export.json` and `README.txt`. The export holds comments and asks on records that are in the page, the approved parts of answers only, and names without email addresses; anything on a hidden record, anything discarded and every pending answer is left out, and the command says how many (`2 comments, 1 ask (answers approved only), 0 dropped`). Paths on your own machine (`/Users/...`, `/home/...`, `~/...`, `$HOME/...`, `/Volumes/...`, `/mnt/c/...`, `/private/...`, `C:\...`, `\\host\share\...`, with or without spaces) are replaced in the copy, and each warning says exactly what was replaced (`"/Users/ada/My Notes/a.md" became "[local-path]/a.md"`). A web address such as `https://example.com/home` is left alone.

A page is named after its doc's path (`plans/q3.md` is `plans-q3.html`), so links to it keep working when other docs come and go. Rebuilding into the same folder removes the pages of docs that are gone and lists each one; it only ever removes a page a library build wrote.

Comments do not sync between readers. A reader comments in the built page and downloads them as `<doc>-comments-<yyyy-mm-dd>.json`; the author takes them in with `docto reviews import`, or, on the served author page (`docto serve --author`), with **Import comments** in the asks list (pick the file or drop it there): it shows how many, from whom and the words (as plain text) before anything is saved, and **Apply** writes them as open comments. Imported text never sets a status, a reply or an approval. `docto share` and `docto build` both carry the saved comments and the author's replies into the page, read-only, so a colleague who opens the new copy sees the answer on the thread (who and when) and one thread, not their own copy twice. `library --serve` shows no comments: open one doc with `docto serve <file.md>` for that.

## Agents: the MCP server

`docto mcp <folder>` runs a local MCP server on stdio so an agent (Claude Code, Claude Desktop) can work the docs in a folder. There is no hosting, no network and no AI call from Doctopus: the agent brings its own model.

Tools: `list_docs`, `read_doc`, `outline`, `dry_run_diff`, `add_record`, `set_record`, `move_record`, `delete_record`, `log_decision`, `check`, `cite_check`, `approve`, `approve_many`, `build`. Writes use the same core and guards as the browser editor: the base hash from `read_doc` is required on every write and a stale one is refused, text with a `:::` line is refused, URLs follow the URL policy, parse limits and size caps apply, and paths cannot leave the folder (no `..`, no links, no hard links). An agent's write is always pending. The separate `approve` and `approve_many` tools are refused unless you start the server with `--allow-approve` (`approve_many` only previews until `confirm` is true; text from a file or stdin is not exposed over MCP); then it stamps the name of whoever runs the server (git `user.name` or `$USER`) and the day.

Add it to a client. Doctopus is not published, so point `node` at your build (`npm run build` makes `dist/cli.js`) and give the folder as an absolute path.

Claude Desktop (`claude_desktop_config.json`) and any client that reads an `mcpServers` block:

```json
{
  "mcpServers": {
    "doctopus": {
      "command": "node",
      "args": ["/absolute/path/to/this-repo/dist/cli.js", "mcp", "/absolute/path/to/your/docs"]
    }
  }
}
```

Claude Code:

```sh
claude mcp add doctopus -- node /absolute/path/to/this-repo/dist/cli.js mcp /absolute/path/to/your/docs
```

Add `"--allow-approve"` to `args` (or the flag to the command) only when you want the agent able to approve records on your word.

`skills/doctopus/SKILL.md` tells the agent how to use the tools (outline first, dry run before a write, always pass the base hash, never approve unasked). Copy it into `~/.claude/skills/doctopus/` or the project's `.claude/skills/doctopus/`.

`docto mock-tokens <repo-or-folder> [--out file.json]` lists the design tokens a product repo writes out (CSS custom properties, a tailwind theme, JSON token files) as JSON, each with its file and line as a ready citation. Local and read-only; it keeps only design-shaped values (colours, lengths, font lists) and never reads secret files. `skills/doctopus-mock/SKILL.md` is the method for Claude building a click-through mock that uses those tokens, so a mock looks like the real product (the mock record has no JavaScript and no web fonts, so it shows the system font). `examples/reap-mock/` is a worked example. Copy the skill next to the `doctopus` skill.

**A mock beside the doc.** A `:::mock{id caption start device=phone|desktop}` record holds ```` ```screen ID ```` fences (the steps, numbered in the order written, named by each screen's first heading) and ```` ```flow ID ```` fences (what happens when a button with `data-sends` is pressed). At 1100px wide and up the mock is a sticky side panel next to the text: a device frame (phone is 390 wide, desktop is a 1024 screen scaled to the panel; `device=` sets which one it opens in, Phone and Desktop buttons switch), the numbered step list and a live caption ("Step 2 of 3") under it, and the trace opens inside the panel, which scrolls, so the page never grows. Below 1100px it stacks and the frame fits the width. A trace has Play, Pause and the step buttons (the same control a flow record has), a dot that walks the hop being played, and the hop's label (the text on the arrow in the flow) shown beside the drawing; with reduced motion there is no Play and no moving dot, only the step buttons.

Text can drive the mock. A link `[see step 3](#mock-id.3)` (or by screen id, `#mock-id.home`) moves the mock to that step when pressed. A step that does not exist, or a step link to a record that is not a mock, is refused at parse with the line of the link. A **Present** button appears on a mock that some text links to: on, the mock follows the paragraph you are reading (opt-in, never stored). Print shows the first screen and the numbered step list. A mock has no JavaScript in its screens, only the allowlisted tags and attributes, 6 screens of 4 KB at most, and the same sandbox as before.

## Schema and table changes

A `:::schema{id caption migration}` record shows database tables and what a change does to them, drawn at build time with no script needed. The body is one ```` ```schema ```` fence in a small subset of our own (nothing is executed, and it is not SQL):

```
+ table refunds
  + id uuid pk
  + order_id uuid fk -> orders.id not null
  + amount_cents int not null default 0
table orders
  id uuid pk
  ~ total int not null was: bigint
  - legacy_flag bool null
```

A table is `table NAME`, a column is `name type` then any of `pk`, `fk -> table.col`, `null`, `not null`, `default VALUE` (quote a value with spaces), `was: OLD`. A `+` mark means added, `-` removed, `~` changed; a `~` column must say `was:` (one word is the old type and the rest of the column is kept, a longer `was:` is the whole old definition). Every column of a `+` table is added and every column of a `-` table removed. `#` starts a comment line. Limits: 40 tables, 60 columns a table, 200 characters a line, 40 KB in all; a refusal names the line, and a line with a control, direction or hidden character is refused. Names are letters, digits, `_` and `$`; a column cannot be called `table`.

The reader sees, first, a summary line ("1 table changed, 1 table added, 1 column removed, 2 columns changed"), then a column table per table (name, type, keys, notes). A change reads without colour: a leading symbol and the word added, removed or changed, a removed name struck through, `was: bigint` in the notes; colour (brand navy for added, red for removed, ink for changed) only repeats it, and pink and amber stay reserved for decided and draft. Buttons switch between **Changes**, **Before** and **After** (the tables as they were and as they are), and between **Tables** and an **ERD** (tables as boxes, one arrow per foreign key, dotted for a removed one, bold for an added one; each box is a tab stop and its arrows light up). With no script, and in print, Changes, Before, After and the ERD are all shown one under another. A table wider than the page scrolls inside its own named region. `migration="repo:db/migrate/20261208_refunds.sql#L2-L14"` shows the migration under the summary like an evidence source, and `docto cite-check` resolves and hashes it like an evidence `src`.

`docto add schema doc.md --section S --caption C --source "..." [--migration REF]` (and the MCP `add_record` with `type: schema`) write a pending record; `set <id> source=...` replaces the fence with the same checks. `docto check` warns `schema-fk-unknown` (a foreign key to a table or column no schema record of the doc defines), `schema-column-duplicate` and `schema-fk-removed` (a column that stays still points at one this change removes). A worked example is `examples/schema-refunds.md`.

## Researching code: citations and `cite-check`

Evidence can cite code: `src="reap:src/holds/ttl.ts#L10-L24"` (repo name, path inside the repo, line range; `path#L10` when the doc maps one repo). The viewer shows it as words (`reap, src/holds/ttl.ts, lines 10 to 24`). Name the repos in the doc's frontmatter:

```yaml
repos:
  reap: ./reap         # relative to the doc's folder
```

The command reads a repo the front matter maps only if it sits inside the doc's folder; for one outside it (a sibling checkout, an absolute path) pass `--repos reap=../reap` to say you mean it. Absolute paths in `repos:` get a `local-path-in-repos` warning. Files under `.git`, `.ssh`, `.aws`, `.env*`, `id_*`, `*.pem`, `*.key`, `.npmrc` and similar are never read, by any segment of the real path or the repo folder's own name.

`docto cite-check <doc> [--repos name=path ...] [--strict] [--dry-run]` checks every citation against the files: the path stays inside the repo (no `..`, no link that leaves it), the lines exist, and it prints a hash of the cited lines. The first check records a drift checksum of the cited lines (not a secret: a short line could be guessed from it, which is why secret files are never read at all) and the day on the evidence record (`cite_hash`, `cite_on`); a later run reports `drifted` for any citation whose lines no longer hash the same, which is the stale-code check. Missing or out-of-range lines and malformed citations always exit 1; drift and unmapped repos exit 1 with `--strict`. Editing a record's `src` starts a fresh checksum: the next check records the new citation without comparing it to the old one. Every run also records the outcome on each record (`cite_state=ok` or `drifted`), and the viewer shows "Code changed since <day>" on a drifted one (words only, never the checksum or the path); `check` warns `cite-drifted`, and `check --strict` exits 1 on it, on purpose, so drift can fail CI (a cited file or line range that is gone counts as drift). To accept a change you have read, delete that record's `cite_hash`, `cite_on` and `cite_state` and run it again. Local files only, no network, no AI. `check` warns on a `src` that looks like a citation but is malformed (`cite-bad-shape`) and on one to a repo the doc does not map (`cite-unmapped-repo`).

The MCP tool `cite_check` is the read-only version for an agent: repos come only from the doc's `repos:` map and must sit inside the served folder or a folder allowed at start (`docto mcp <folder> --repo-root <folder>`, repeatable). It never records, and `set_record` refuses `cite_hash` and `cite_on`. `skills/doctopus-research/SKILL.md` is the method for Claude researching repos into a doc (cite real lines, doubt as its own pending claim, questions not facts, dry run first, never approve, a short end-of-run report). Copy it next to the `doctopus` skill.

### Code in the page

A fenced code block (` ```ts `, js, jsx, tsx, json, sql, python, bash or sh, yaml, css, html, diff; any other language is plain) is coloured at build time by a small scanner of our own: static spans, no script, no dependency. Each block has a header with the language and a Copy button (it says "Copied"). After the language word, `numbers` shows line numbers, `hl=2,5-7` marks lines (and says so in the header) and `start=10` begins the numbers at 10. A block over 2,000 lines or 200 KB stays plain. A diff shows its `+` and `-` marks as well as colour. A long line scrolls inside the block, and print wraps it. Control and bidi characters in code are shown as `U+202E` and never copied raw.

**Cited code in the page (opt-in).** `docto build doc.md --excerpts` puts the lines an evidence `src="repo:path#L10-L24"` cites into the page, collapsed under the source line, with the path, the lines, the day it was read and a "Code changed since" note when the lines no longer match the `cite-check` checksum. This READS YOUR REPOS and the page then contains source code, so it is off by default, lists the files that went in and prints a warning. `build`, `share` and `library` each need `--excerpts` on the command line (`excerpts: true` in the front matter only records that the doc expects it, and `build` and `share` print a hint when the flag is missing); `share` and `library` take machine paths out of the code with the same scrubber as the doc source and warn; `--repos name=path` works on build and share for a repo outside the doc's folder. At most 60 lines per excerpt and 40 per page. The files go through the same checks as `cite-check`, plus one link only; a line that looks like a secret (a key shape, a private key header, a password set to a literal, a long token) refuses the whole excerpt (it is not masked) and the page says "Code not shown"; lines that are not there say "Code not found". An MCP agent cannot turn it on or read code through it; a served page never shows it. A `repos:` entry can be `{ path, url }` with an https `url` template using `{path}`, `{start}` and `{end}` to turn each citation into a link.

## Names

- Product: Doctopus. Command: `docto`.
- Environment: `DOCTO_PROVIDER`, `DOCTO_MODEL`, `DOCTO_OPENAI_BASE_URL`, `DOCTO_OPENAI_API_KEY`, `DOCTO_CLAUDE_BIN`.
- Package: `@doctopus/docto`, private and not published.
- All of these come from one module, `src/brand.ts`.

## The mark

<img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Doctopus face at 16px"> The mark is pixel art: a 32px drawing for the header and a separate hand-drawn 16px face for the favicon. Both live as grids in `src/logo.ts` and render as crisp SVG. The colours are the PICO-8 palette plus two mixed ones (a magenta for shade, a coffee brown).

Plan: `docs/PLAN.md`. Design: `DESIGN.md`. Product: `PRODUCT.md`.
