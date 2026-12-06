---
name: loupe
description: Create and edit a loupe markdown doc from plain instructions (new doc; log a decision; add a problem, impact, options, figure, claim, evidence, decision, conflict, risk, term, goal, chart, diagram, flow, sequence, timeline, mock, summary or section; move or re-tag records). Use only when typed as /loupe.
disable-model-invocation: true
---

# /loupe: edit a loupe doc through the CLI

You never edit the markdown by hand. Every change goes through `npm run loupe -- <command>`, which parses the whole file before writing and refuses to write a broken doc.

## Loop
1. Find the doc (an `.md` with `:::type{...}` blocks). Run `npm run loupe -- check <file>` first. If it has errors, stop and report them.
2. Read the doc's section ids (frontmatter `sections:`) and record ids near the target. Never invent an id for `--after` or `--source`.
3. Run `npm run loupe -- --help` and use only the commands and flags listed there.
4. Run the command with `--dry-run`. Show Blake the diff in the reply.
5. After Blake says apply, run it again without `--dry-run`, then run `npm run loupe -- check <file> --strict` and report the result.

## Commands
- `add chart`: needs `--section --x --y --unit --caption` and `--csv "a,b\nx,1"`. Numbers must come from a record in the doc, name it with `--source <record-id>`. Never make numbers up. If no record has them, say so and stop.
- `add diagram`: Mermaid flowchart or sequenceDiagram in `--source` (`\n` for newlines). Start with `flowchart LR` or `flowchart TD`.
- `add flow`: a backend or data flow drawn by loupe itself (no CDN, click-through, collapsible groups). `--source` or `--source-file` holds `flowchart LR` then lines like `A[Box] -->|label| B{Decision}`, optional `subgraph Title` ... `end`, and `link NODE record-id` to open a record from a node (the record must exist). `\n` for newlines. Prefer it over `add diagram` for anything with steps and branches.
- `add sequence`: who calls whom over time, drawn by loupe itself. `--source` or `--source-file` holds `participants A, B, C` (2 to 8) then lines `A->>B: label`, `B-->>A: reply`, `Note over A,B: text`, optional `link A record-id` (the record must exist). Labels are 80 characters or fewer, no angle brackets, at most 40 messages. `\n` for newlines. Every participant should send or receive something.
- `add timeline`: dated milestones. `--source` or `--source-file` holds one row per line, `2026-03-14 | label | optional text` (also `2026-03` or `2026`), at most 30 rows, no angle brackets. Rows sort by date. Use only dates the doc or the user states. Use distinct dates.
- `add mock`: `--template login` for a login example, or `--body-file` with `screen` and `flow` fences plus `--start`. Screens are plain HTML with `<h1>`, buttons use `data-go="screen-id"` and `data-sends="trace-id"`. No scripts, forms, iframes, inline styles or remote URLs.
- `new <file> --title T --section id:Title [--section ...]`: create a valid doc. Refuses to overwrite. Then `add section` for more.
- `add claim|decision|risk|term|goal`: `--section S --text T` (or `--text-file F`, taken as written, use it for anything with several lines). Ids are generated. State only what the doc, the sources or Blake said. Optional `--depth --audience --after ID|--first --id`.
- `add claim ... --evidence "source|text"`: writes the claim and its evidence record in one edit. `add evidence <file> --for CLAIM --text T [--src SOURCE]` adds more evidence later. Every claim needs evidence (`check` warns).
- `add decision`: also takes `--date YYYY-MM-DD --by NAME --state proposed|made|superseded|rejected --source slack|ticket|notion|verbal|meeting|email --url https://... --supersedes DECISION-ID`. Every decision needs a date and a source (`check` warns), except one with `--state proposed`. The date, name and link must come from Blake or the sources, never invented. `add evidence --for` accepts a decision id too.
- `log <file> --text T --by NAME [--date D] [--source KIND] [--url U] [--supersedes ID] [--section S]`: the quick-log for a decision taken after the doc was written (Slack, a ticket, Notion, said out loud). Date defaults to today, source to the link's kind or `verbal`. With `--supersedes` the older decision is struck through in the viewer and points at the new one. To mark what a decision changes, link the claim in the text as `[words](#claim-id)`: that claim gets a "Changed" chip.
- `add conflict <file> --between ID-A,ID-B --text T`: two records that disagree. Use it instead of a risk when two sources contradict each other. `check` lists conflicts, and the viewer lists them in its Contradictions panel. When Blake says how it was settled: `set <file> <id> resolved=explained note="why both hold"` or `resolved=resolved note="which one stands"` (`resolved` takes `open`, `explained`, `resolved`; the note is at most 280 characters). Never mark one settled on your own.
- `set-doc <file> status=researching|decided|built|shipped|archived [created=D] [shared=D]`: the doc's lifecycle. Set `shared=` on the day the doc goes out, so later decisions count as "since this doc".
- `add problem <file> --section S --text T --source slack|email|meeting|ticket|call|other [--url U] [--from NAME] [--date D] [--ask Q ...]`: the customer's words that start the doc, kept exactly as they were said (paste them, never reword, at most 1200 characters). `--ask` adds a follow-up question still to answer (who is affected, how many, what happens today); repeat it. One per doc, first in its section. The name, date and link must come from Blake or the source.
- `add impact <file> --section S --who WHO --count N [--of N] --unit U [--source TEXT] [--confidence 1-5]`: one number that says how big the problem is, as a stat tile. Add them one after another to get a row. Never make a number up: take it from the doc or from Blake and say where it comes from in `--source` (`check` warns without one). `--confidence` is 1 (a guess) to 5 (counted).
- `add options <file> --section S --criteria "effort | risk | undo" --option "A | Title | v | v | v" --option "B | ..." [--chosen KEY] [--caption C]`: 2 to 4 options compared on the same criteria, as a table. One value per criterion in every row. End a row with `| decision=ID` when that option has a decision record (add it with `add decision --state proposed`, which needs no date or source). `--chosen` marks the row the doc proposes.
- `add figure <file> --section S --file ./shot.png --alt "what it shows" [--caption C] [--hotspot "x,y,label" ...]`: a screenshot or photo (png, jpg, webp, gif; at most 2 MB; no svg). `--file` copies it to `assets/` next to the doc under a content-hash name; `build` embeds it in the page. Always write `--alt`. Hotspots are numbered dots at x,y percent of the image, at most 12.
- `add summary`: one per section and lens, `--lens po|eng|vis` with `--text` or `--text-file`.
- `add section`: `--id --title [--after]`.
- `move <file> <record-id> (--after|--before|--section)` and `move section <file> <id> (--first|--last|--before|--after)`.
- `graph <file> [--json]`: read-only. Prints how records relate, one `from --kind--> to` line per edge (kinds `ref evidence link source cite`). Use it to see why a claim stands or what a change touches before you `set` or `move`. Needs no dry-run.
- Audience default: every record shows in all lenses, except evidence, which defaults to `po,eng` (not `vis`). Say `audience=vis` on evidence that belongs in the Visual lens.
- `set <file> <id>[,<id>...] key=value [key=value ...]` (or `--id a,b,c`): keys `audience depth visibility status section caption lens refs ticket-status`, plus `date decided_by state source url supersedes` on a decision, `between resolved note` on a conflict and `confidence` on a claim or an impact. One call can change many records and many keys.
- Confidence ring: every claim shows a 0 to 5 ring derived from its evidence (no approved evidence 0; evidence with no source 1; otherwise 2 plus each approved evidence record that names a source with `--src`, at most 5; minus 1 for each open, approved conflict naming the claim or its evidence). Pending records count for nothing: a new record moves the ring only after Blake approves it, and a pending conflict is not in the Contradictions panel. To raise it, add sourced evidence. `set <file> <claim> confidence=N` overrides it only when Blake gives the number; `confidence=` with no value goes back to the derived ring.
- Tickets: put one in `refs` as `ticket:linear:ENG-412@https://linear.app/...` (providers `linear`, `jira`, `github-issue`; https only), then `set <file> <id> ticket-status="In progress"`. The status is what Blake tells you; loupe never fetches it. It shows as a chip under the record.
- `set <file> <id> text="New body"` (or `--text-file F`): replaces one record's body and nothing else. Use it to fix wording instead of adding a second record. Not for chart, diagram, flow, sequence, timeline or mock.
- `delete <file> <id>`: removes one record. It refuses while other records link to it and lists them; delete or repoint those first. There is no force flag. Dry-run it and show Blake before deleting anything he did not ask to remove.
- `set <file> --all-pending status=approved`: approves every pending record. Only run it after Blake says so.

## Rules
- New records land as `status=pending`. Say so, and that Blake approves with `set <id> status=approved` or `set <file> --all-pending status=approved`.
- Every `add` writes `depth=detail` (summaries write `summary`). "Summary first, detail on demand": give the lead record `--depth summary` when you add it.
- Write for the five-minute read. At Summary the viewer shows one lead per section (the section's summary, else its first text record) and puts the other claims, goals and terms behind an "N more" count and evidence behind an "N evidence" count; decisions, risks, conflicts, the problem and drawings always show. So: one summary per section and lens (the first summary in a lens is the lede above the sections), a drawing where one fits and left open (a `visibility=collapsed` drawing folds no text) (text over 220 characters folds to one line behind it at Summary and Detail), and keep `--depth summary` for what a PM must see. The line under the title shows the blocks on screen and the minutes to read; aim for 5 or less at PO and Summary.
- Write long text to a file with a file-write tool and pass `--text-file`, not a shell heredoc.
- One change per instruction. If an instruction needs two commands, show both dry-runs.
- If a command exits non-zero, show its message and stop. Do not work around it by editing the file.
