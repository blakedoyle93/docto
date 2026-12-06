<img src="docs/logo/doctopus.svg" width="96" height="96" alt="Doctopus: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">

# Doctopus

Doctopus is the sleepy octopus doctor who looks after your research docs.

- You keep a feature's research in one plain markdown file, as typed records: problem, claim, evidence, decision, risk, chart, flow.
- `docto` checks the file, and every edit goes through it, so a broken doc is never written.
- It builds one self-contained HTML page that reads three ways: product owner, engineer, visual, at the depth you pick.
- Readers highlight text or a chart bar and leave a comment; the author replies and edits in place.
- It runs on your machine only. No hosting, no accounts. A team shares docs as plain files (below).

## Quickstart

```sh
npm install
npm run build
npm link                                         # puts `docto` on your PATH

docto --help                                     # every command and flag
docto check examples/doctopus-research.md --strict
docto build examples/doctopus-research.md        # one HTML file in out/
docto serve examples/doctopus-research.md        # viewer on 127.0.0.1:4747
```

Without `npm link`, `npm run docto -- <command>` builds and runs the same thing. `npm test` builds, then runs the tests.

Docs are plain `.md` files with `:::type{...}` record blocks. Edit them through the CLI (`docto new`, `add`, `log`, `move`, `set`): every edit is parsed before it is written, and `--dry-run` shows the change first.

## Library and sharing

```sh
docto library docs/                  # every doc under docs/ -> out/library/index.html and one page per doc
docto library --serve docs/          # the same, on 127.0.0.1, rebuilt as files change (read-only)
docto library --check docs/          # problems across docs: same title, same file name, links that go nowhere
docto share docs/plan.md             # one doc as a folder: out/share/plan/
```

The library page lists every doc as a card and searches all of them: titles, decisions, who decided, and the text of every record. Filter by status, switch to Decisions to see every decision across all docs by date, and use Needs attention for docs that say they are decided but still hold pending records, have an open conflict, or are still `researching` or `decided` and have not changed in 90 days (`--stale-days N` to change that). The Updated day on a card is the doc's own `updated:` date when its frontmatter has one. Without one it is the newest of `shared:`, `created:`, the newest decision date and the file's last git commit; the file's modified time is used only for a change that is not committed yet, or when there is nothing else (a copy or a fresh checkout makes every file look new). Hover the Updated day to see which one it is. Keys: `/` to search, arrow keys through the results, Enter to open. Add `owner:` and `tags: [a, b]` to a doc's frontmatter and the card shows them.

**What this is not.** There is no sign-in and no hosting. Doctopus never uploads anything and runs no service. The library is a folder of self-contained HTML files; who can read it is decided by where you put it.

How a team shares:

- **A git repository and a static host.** Keep the `.md` docs in a repo. Run `docto library docs/ -o site/` (by hand or in CI) and publish `site/` with whatever internal static hosting you already have. Access is your host's access.
- **A shared folder.** Run `docto library docs/ -o /path/to/shared/library/` and tell people to open `index.html`. It works straight from the disk: no server.

A page is named after its doc's path (`plans/q3.md` is `plans-q3.html`), so links to it keep working when other docs come and go. Rebuilding into the same folder removes the pages of docs that are gone and lists each one; it only ever removes a page a library build wrote.
- **One doc.** `docto share plan.md` writes `index.html`, `reviews-export.json` and `README.txt`. The export holds comments and asks on records that are in the page, the approved parts of answers only, and names without email addresses; anything on a hidden record, anything discarded and every pending answer is left out, and the command says how many (`2 comments, 1 ask (answers approved only), 0 dropped`). Paths on your own machine (`/Users/...`, `/home/...`, `~/...`, `$HOME/...`, `/Volumes/...`, `/mnt/c/...`, `/private/...`, `C:\...`, `\\host\share\...`, with or without spaces) are replaced in the copy, and each warning says exactly what was replaced (`"/Users/ada/My Notes/a.md" became "[local-path]/a.md"`). A web address such as `https://example.com/home` is left alone.

Comments do not sync between readers. A reader comments in the built page and exports them; the author takes them in with `docto reviews import`. `library --serve` shows no comments: open one doc with `docto serve <file.md>` for that.

## Names

- Product: Doctopus. Command: `docto`.
- Environment: `DOCTO_PROVIDER`, `DOCTO_MODEL`, `DOCTO_OPENAI_BASE_URL`, `DOCTO_OPENAI_API_KEY`, `DOCTO_CLAUDE_BIN`.
- Package: `@doctopus/docto`, private and not published.
- All of these come from one module, `src/brand.ts`.

## The mark

<img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Doctopus face at 16px"> The mark is pixel art: a 32px drawing for the header and a separate hand-drawn 16px face for the favicon. Both live as grids in `src/logo.ts` and render as crisp SVG. The colours are the PICO-8 palette plus two mixed ones (a magenta for shade, a coffee brown).

Plan: `docs/PLAN.md`. Design: `DESIGN.md`. Product: `PRODUCT.md`.
