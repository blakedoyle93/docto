# Writing and editing docs

The detail behind the README quickstart. Back to the [README](../../README.md).

## Start from a doc type

Three types, each with its sections in reading order and placeholder records (all pending, marked template until you replace them): `technical` (how it works and what to change), `data-report` (what the numbers say) and `research-brief` (what we learned, what to do). `--notes` files pasted notes into pending records with no AI and no tokens: a heading becomes a section, a bullet a claim, a quoted line the customer's words. Notes over the limits, or with a line starting `::`, write nothing and say why.

```sh
docto new seats.md --title "Seat holds expire early" --pick                                    # asks which type (terminal)
docto new seats.md --title "Seat holds expire early" --template research-brief --notes notes.txt   # or "--notes -" to paste on stdin
```

It prints the line to hand to Claude. Over MCP, `start_doc` does the same (`path`, `type`, `title`, optional `notes`; never overwrites, never makes folders).


## Adding records

Text with many lines comes from a file or from stdin: `--text-file note.txt`, or `cat note.txt | docto add claim holds.md --section findings --text-file -` (the same checks and size limit as `--text`; `set ... --text-file -` replaces a body the same way). A claim's evidence can be given as two flags when its source holds a `|`: `--evidence-source "bench | week 48" --evidence-text "4 of 10 holds were lost"`. A record you are still writing can be marked `docto set holds.md c-expiry status=draft` (readers see "Draft", not "Pending review"; it is left out of `--all-pending`).

On a chart, `x=`, `y=` and `csv=` in one `docto set` are checked as one result, and `note="46 | A dip"` sets its annotations after it was made.
A chart with `unit="%"` (or `percent`) is drawn 0 to 100% and refuses a value outside it. A csv column called `n` (or `n=COL`) is each row's sample size, shown as `n=42` under the label; `min-n=30` hatches the bars under it.

Leave `--id` out and the id is generated and printed. Every edit is parsed before it is written, `--dry-run` shows the change first, and `docto undo holds.md` takes the last one back. In the author page, `/` on a record opens a menu to add after it, a write redraws only what changed (no reload), Cmd/Ctrl+Z undoes and Cmd/Ctrl+Shift+Z redoes (an approval is never brought back), and a record's menu can Duplicate it. Every record and section has a drag grip: drag it (mouse, pen or touch) to reorder within or across sections, or focus it, press Space, use Up and Down, and press Space to drop (Escape cancels). One drop is one undo step and never changes an approval. Paste or drop a PNG, JPEG, WebP or GIF on a section to add a pending figure: you describe it (alt text is required), the server saves it as `assets/<hash>.<ext>` (2 MB each, 20 MB per doc, checked byte by byte; SVG is refused), and `docto check` warns about files in `assets/` no figure uses. Photos keep their metadata (such as location) as sent.

## Approving

Every new record starts as `status=pending`: it is in the page, drawn with a dashed tab and a "Pending review" chip, and it does not count as backing for anything yet (pending evidence does not raise a claim's confidence, a pending decision replaces nothing). That is why the build in step 3 printed "Everything here is pending review". Approving is the author saying "I have checked this":

```sh
docto approve holds.md --all-pending                 # preview: lists what it would approve and prints the line to run
docto approve holds.md --all-pending --print-command  # prints only that line (--base and --yes in it): you run it
```

Read the printed line, then run it yourself (do not pipe it into `sh` or `eval`).

```sh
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

## The author page

The author bar is one row: the lens (PO, Engineer, Visual), View (Summary, Detail, All), **Add record**, **Share** and **More** (jump to a section, contradictions, why we chose this, guided steps, new doc, record graph, asks, dark mode). **Share** copies a link that opens as a chosen lens and level (`#lens=po&depth=summary`). On the built file or the served page it says when the link only opens on this computer. Send a reader the built page (`docto build`, `docto share`), not the author address.

`docto --help` lists the commands in groups, and `docto <command> --help` has each one's flags and examples. The examples in `examples/` are full docs: `docto serve examples/doctopus-research.md`.
