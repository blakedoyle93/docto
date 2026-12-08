# Library and sharing

Back to the [README](../../README.md).

With the doc from the quickstart:

```sh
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

**What this is not.** There is no sign-in and no hosting. Docto never uploads anything and runs no service. The library is a folder of self-contained HTML files; who can read it is decided by where you put it.

How a team shares:

- **A git repository and a static host.** Keep the `.md` docs in a repo. Run `docto library docs/ -o site/` (by hand or in CI) and publish `site/` with whatever internal static hosting you already have. Access is your host's access.
- **A shared folder.** Run `docto library docs/ -o /path/to/shared/library/` and tell people to open `index.html`. It works straight from the disk: no server.
- **One doc.** `docto share plan.md` writes `index.html` (with the comments and replies embedded, as `build` does), `reviews-export.json` and `README.txt`. The export holds comments and asks on records that are in the page, the approved parts of answers only, and names without email addresses; anything on a hidden record, anything discarded and every pending answer is left out, and the command says how many (`2 comments, 1 ask (answers approved only), 0 dropped`). Paths on your own machine (`/Users/...`, `/home/...`, `~/...`, `$HOME/...`, `/Volumes/...`, `/mnt/c/...`, `/private/...`, `C:\...`, `\\host\share\...`, with or without spaces) are replaced in the copy, and each warning says exactly what was replaced (`"/Users/ada/My Notes/a.md" became "[local-path]/a.md"`). A web address such as `https://example.com/home` is left alone.

A page is named after its doc's path (`plans/q3.md` is `plans-q3.html`), so links to it keep working when other docs come and go. Rebuilding into the same folder removes the pages of docs that are gone and lists each one; it only ever removes a page a library build wrote.

Comments do not sync between readers. A reader comments in the built page and downloads them as `<doc>-comments-<yyyy-mm-dd>.json`; the author takes them in with `docto reviews import`, or, on the served author page (`docto serve --author`), with **Import comments** in the asks list (pick the file or drop it there): it shows how many, from whom and the words (as plain text) before anything is saved, and **Apply** writes them as open comments. Imported text never sets a status, a reply or an approval. `docto share` and `docto build` both carry the saved comments and the author's replies into the page, read-only, so a colleague who opens the new copy sees the answer on the thread (who and when) and one thread, not their own copy twice. `library --serve` shows no comments: open one doc with `docto serve <file.md>` for that.
