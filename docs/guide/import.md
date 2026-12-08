# Import an existing document

Back to the [README](../../README.md).

Record bodies take GitHub-style pipe tables (a header row, an alignment row like `|---|:--:|--:|`, then rows): up to 50 rows by 12 columns by 500 characters a cell, drawn as a table that scrolls sideways on a phone. Over a limit, or with no alignment row, it stays text.

`docto import` turns a document you already have into a Docto doc, so you can put real work docs (Notion, Confluence, Google Docs exported as Markdown) side by side in the library and compare them. No network, no AI, no tokens, no API: it reads files on this machine and applies rules.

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
