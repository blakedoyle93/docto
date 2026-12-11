#!/usr/bin/env node
import { closeSync, existsSync, readdirSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, mkdtempSync, rmSync, readFileSync, readlinkSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { FIRST, MOCK_TEMPLATES, TEXT_TYPES, addChart, addConflict, addFigure, deleteRecord, renameId, addImpact, addOptions, addProblem, logDecision, addText, newDoc, type TextType, addDiagram, addFlow, addMock, addSequence, addTimeline, addSchema, addSection, addSummary, moveRecord, moveSection, renameSection, deleteSection, previewDiff, previewChange, previewLines, setAttr, setDoc, settableHelp, editableText, BODY_KEYS, CHART_KEYS, setChart, verifyDoc, type EditResult } from "./edit.js";
import { lintDoc, orphanedAnchors, readInbox, reviewItemsFor, reviewTally, strictWarnings } from "./lint.js";
import { EDGE_KINDS, buildGraph } from "./graph.js";
import { badName, decisionModel, pinnedDay, staleSuperseded, today } from "./decisions.js";
import { approver, pendingHint } from "./approval.js";
import { figuresOf, nothingLine, planBase, planApprove, previewApprove } from "./approve-many.js";
import { LIMITS } from "./limits.js";
import { claimConfidence } from "./reader.js";
import { CMD, STORAGE_PREFIX } from "./brand.js";
import { REC_EXT } from "./walkthrough.js";
import { docIdOf, loadReviews } from "./reviews.js";
import { applyUndo, discardedPath, listUndo, planUndo, writeWithUndo } from "./undo.js";
import { listVersions } from "./versions.js";
import { LISTEN_HELP, listenCmd } from "./listen.js";
import { SAY_HELP, sayCmd } from "./say-cli.js";
import { REVIEWS_HELP, reviewRenames, reviewsCmd, writeAll } from "./reviews-cli.js";
import { envVar } from "./env.js";
import { parseDoc } from "./parse.js";
import { docPass } from "./pass.js";
import { savedForBuild } from "./reviews.js";
import { changeLines, readChangelog, type Changelog } from "./changelog.js";
import { formatError, isPlaceholder, plainMsg, type Audience } from "./records.js";
import { addDays } from "./refresh.js";
import { deniedSegment } from "./cite-shape.js";
import { BIND_HOST, startServer } from "./server.js";
import { startEmptyServer } from "./start-page.js";
import { TEMPLATES, guidedDoc, guidedRenameNote, templateDoc } from "./guide.js";
import { DOC_TYPES, addNotes, handToClaude, isDocType, typeMenu, typedDoc, INTAKE_LIMITS } from "./doc-types.js";

import { asReviewed, imageChangedIds, importFigure, lintFigures, lintOrphanAssets, loadFigure, loadFigures } from "./figure.js";
import { isBuiltPage } from "./page-marker.js";
import { LIBRARY_HELP, libraryCmd, shareCmd, skipLens } from "./library-cli.js";
import { exportCmd } from "./export-md.js";
import { announceCmd } from "./announce.js";
import { refsCmd } from "./refs-list.js";
import { actionsCmd } from "./actions.js";
import { diffImportCmd } from "./diff-import.js";
import { docFromDoc, leftWords } from "./new-from.js";
import { readRegular } from "./out-file.js";
import { excerptLines, excerptsFor, takeRepos } from "./excerpt.js";
import { mcpCmd } from "./mcp.js";
import { readCapped } from "./read-capped.js";
import { emptyDocNext, setupCmd, shellWord } from "./setup.js";
import { citeCheckCmd } from "./cite-cli.js";
import { mockTokensCmd } from "./mock-tokens.js";
import { importDoc } from "./import-fs.js";
import { ADD_FLAGS, ADD_REQUIRED, COMMANDS, commandHelp, overview } from "./help.js";
import { importRecording, recordingDocName } from "./record-import.js";
/** The full reference. --help prints the grouped overview (help.ts) and then this; one command's own help is <command> --help. */
const HELP = `Reference, every command and flag:
  ${CMD} check <file.md> [--strict]   Validate (git conflict markers, inside a code fence too, are an error with their line numbers: run git mergetool; an id used twice names both lines and prints the rename-id command that fixes it), count pending and approved records (a warning when a doc marked decided, built or shipped still has pending ones), lint (claims without evidence, bare refs, comments whose chart bar, flow box or other anchored element is gone), list open comments and research jobs. --strict fails on warnings
  ${CMD} mock-tokens <repo-or-folder> [--out file.json]   Print the design tokens (CSS custom properties, a tailwind theme, JSON token files) found under a folder as JSON, each with its file, line and a ready citation. Read-only, local, runs nothing from the folder, never writes inside it
  ${CMD} graph <file.md> [--json]   Print how records relate, one edge per line (from --kind--> to) or as JSON {nodes, edges, edge_kinds}. Edge kinds: ref (body link to #id), evidence, link (flow or sequence node, option row), source (chart), cite (answer cites=), conflict (between=), supersedes. Each JSON node has id, type, title, section, audience, depth and status (approved, pending, draft); a summary its lens; a decision state (superseded only once an approved decision replaces it), date and decided_by; evidence src; a claim confidence {computed, author_set, approved_evidence, pending_evidence, sourced_evidence, open_conflicts, unsupported} (unsupported: author_set is above computed; check warns confidence-unsupported for the same claims). Read-only
  ${CMD} new <file.md> --title T [--section id:Title ...] [--dry-run]   Create a valid empty doc, stamped created: today (the decision trail counts "since this doc" from it). Refuses to overwrite an existing file. Fill it with add section and add claim ...
  ${CMD} new <file.md> --title T --from <doc.md> [--dry-run]   A doc shaped like another: the same sections and, for each of its records, a placeholder of the same type (status=pending, template=1, like --template problem). Makes a team's best doc its template. Only its section titles and an options table's criteria come over: no record text, source, date, name, approval, stamp, comment or ref. Figures, mocks, answers and hidden records are left out and counted
  ${CMD} new <file.md> --title T --template problem [--dry-run]   A doc that starts from a customer problem: sections Problem, Impact, Options and Decide, with a placeholder problem, impact, options table, risk and proposed decision, all status=pending and marked template=1 until their content is first edited (a marked record does not count as a guided step done). Replace their text with set, edit, or Edit in author mode
  ${CMD} new <file.md> --title T --guided [--port N] [--dry-run]   Create the eight-section skeleton (Problem, Impact, Audit, Research, Options, Mock, Decide, Share) and serve it in author mode on the guided steps: the address it prints ends ?guide=1. Each step asks 3 to 5 questions and says what good looks like; an answer becomes a pending record under an id of its own, so coming back to a step edits that record. A step is previewed as one diff and applied in one write (a stale file is refused and what you typed stays in the tab). Pasted text is saved as the problem's excerpt or as evidence; a dropped file gives only its name, as a path next to the doc, and is never uploaded. The meter counts steps that have a pending or approved record, not how good they are. No AI: the page never calls a model
  ${CMD} import <file.md|folder> --out <doc.md> [--title T] [--force] [--dry-run]   Turn an existing document (a Markdown file, or a Notion, Confluence or Google Docs export folder with its images and csv files) into a new doc, with no network, no AI and no tokens: headings become sections, paragraphs and bullets claims, block quotes the customer's words, tables an options record when they fit (else a table inside a claim), csv files with a date or number column charts, images figures copied to assets/. Every record is pending. The original is never changed and its path is the doc's source. Prints what did not map. Refuses to overwrite without --force
  ${CMD} build <file.md> [-o out.html] [--excerpts [--repos name=path ...]]   Write one self-contained HTML file (default out/<name>.html); --excerpts puts the cited code (evidence src=repo:path#L10-L24) into the page, collapsed, up to 60 lines each and 40 a page: it reads your repos and the page then contains source code, so it is off by default (excerpts: true in the front matter only records that the doc expects it and prints a hint), says which files went in, and share and library embed nothing unless given --excerpts too; --lens is no longer used (one view): it is accepted and ignored
  ${CMD} start [folder] [--port N] [--no-open]   Serve the newest doc in the folder (default: here) in author mode with the agent on, and open it in the browser. Same as serve <file> --author, plus the agent runner (the sheet's Stop turns it off). No doc there: it says how to make one
  ${CMD} serve <file.md> [--port N] [--author]   Serve the viewer on 127.0.0.1 (default 4747) and save comments to reviews/. The page makes no AI calls: an agent reads the comments over MCP or the CLI. --author lets the viewer edit the file (token-gated, loopback only): Edit on a record changes its text in place (Save, Cancel, Esc; a change to an approved record, to one with evidence or to a drawing's source is shown as a diff first; an approved record goes back to pending unless Keep approved is ticked), Delete (refused while other records depend on it, and it lists them), "Add to <section>" picks a record type and its fields, "Undo last change" puts the kept copy back, More holds depth, status, audience, move and every other field, and the author bar opens the guided steps (see new --guided), a new doc, or a record for any section. Every write names the version of the file it was planned against
  ${LISTEN_HELP}
  ${SAY_HELP}
  Every add command writes depth=detail unless --depth is given (add summary writes depth=summary: it is the lead). --depth is an author attribute: summary, detail or appendix; detail folds next to what it explains. There is one view. --audience is an old attribute: still read from old files, ignored by the viewer, and not written unless given.
  ${CMD} add chart <file.md> --section S --x COL --y COL --unit U --caption C (--csv "a,b\\nx,1" | --csv-file F) [--kind bar|line|dot|stacked|area] [--source ID] [--after ID] [--id ID] [--dry-run]
      [--compare COL --compare-label L]   A second series from the same csv, in the same unit, drawn as dashed outlines behind the first.
      [--overlay COL --overlay-label L --overlay-unit U]   A second y series on its own scale, drawn as a thin line with its own axis note.
      [--series COL,COL]   kind=stacked or kind=area: more y columns of the same csv, same unit, stacked on y in this order (up to 3, no negatives). A stacked chart needs them; an area chart without them is a filled line. No --compare on either.
      [--n COL --min-n N]   Sample size per row: a csv column called n is read without --n; the size shows as n=42 under the label and in the bar's name. --min-n hatches a bar (amber) whose n is under N. A unit of % or percent draws the axis 0 to 100% and refuses a value outside it.
      [--annotations "x-label | text\\nx-label | text"]   Up to 6 numbered notes, each on one row of the chart (the x label must match a row; text up to 120 characters).
  ${CMD} add summary <file.md> --section S (--text T | --text-file F) [--after ID | --first] [--id ID] [--dry-run]
  ${CMD} add note|claim|decision|risk|term|goal|action|assumption|requirement|answer <file.md> --section S (--text T | --text-file F) [--depth D] [--after ID | --first] [--id ID] [--dry-run]
                           Ids are generated. A claim's or evidence's id is taken from its text (claim-S-ab3f: a letter and three more characters), so two people adding different claims on two git branches get different ids and the branches merge (about 1.2 million possible ids per section: a chance clash is rare, and check reports it as a duplicate id with the rename-id that fixes it); the same text added twice is refused as a duplicate (give --id to add it anyway). Every other type is numbered (risk-S-1). --id ID names any new record yourself (refused if in use). Ids already in a doc are never rewritten. status=pending, depth=detail unless --depth is given. --text reads \\n as a newline, --text-file is taken as written
  ${CMD} add claim ... --evidence "source|text"   Also writes an evidence record for the claim in the same edit. A source over 200 characters that is not a link is written with a note, and check warns (src-too-long): keep it to a link, a path or a few words
  ${CMD} add decision ... [--date YYYY-MM-DD] [--by NAME] [--state proposed|made|superseded|rejected] [--source slack|ticket|notion|verbal|meeting|email|github|doc|recording] [--url https://...] [--supersedes DECISION-ID]
                           A dated, sourced decision for the trail. state defaults to made. --supersedes names the decision this one replaces. It takes effect once the new decision is made AND approved (status=approved): then the older one is struck through in the viewer and state=superseded is written on it in the same edit. Until then the viewer says "Would replace, once approved" (a proposed, rejected or pending decision supersedes nothing). check warns on a decision with no date or no source, except a proposed one (it is still an option)
  ${CMD} log <file.md> --text T --by NAME [--date YYYY-MM-DD] [--state proposed|made|rejected] [--source slack|ticket|notion|verbal|meeting|email|github|doc|recording] [--url https://...] [--supersedes DECISION-ID] [--section S] [--id ID] [--dry-run]
                           Quick-log a decision taken after the doc was written (a Slack thread, a ticket, a Notion page, said out loud). Date defaults to today, source to the link's kind or verbal, section to the superseded decision's or "decisions". To date a decision that was written without one (it then lands on the trail): ${CMD} set <file.md> <id> date=YYYY-MM-DD
  ${CMD} add evidence <file.md> --for CLAIM-OR-DECISION (--text T | --text-file F) [--src SOURCE] [--section S] [--after ID] [--id ID] [--dry-run]   Section and position default to the claim's
  ${CMD} add conflict <file.md> --between ID-A,ID-B (--text T | --text-file F) [--section S] [--after ID | --first] [--id ID] [--dry-run]
                           Two records that disagree, shown as a two-sided card, counted in the section header and, once approved, listed in the viewer's Contradictions panel (the header button counts the open ones, or reads "N settled"). Section defaults to ID-A's. check lists conflicts. Once it is settled: set resolved=explained|resolved and note="how" on it (an open conflict lowers the confidence ring of the claim it names)
  ${CMD} add problem <file.md> --section S (--text T | --text-file F) --source slack|email|meeting|ticket|call|other [--url https://...] [--from NAME] [--date YYYY-MM-DD] [--ask QUESTION ...] [--after ID] [--id ID] [--dry-run]
                           The customer's words that start the doc (up to 1200 characters), shown as a quote card with a source chip. --ask adds a follow-up question to the open checklist (repeat it). Lands first in its section at depth=summary. One per doc (check warns on a second)
  ${CMD} add impact <file.md> --section S --who WHO --count N [--of N] --unit U [--source TEXT] [--confidence 1-5] [--text NOTE] [--after ID | --first] [--id ID] [--dry-run]
                           Who is affected and how many, shown as a stat tile (big number, "of N", unit, source, confidence ring). Impacts next to each other share one row. count above of is an error. check warns on an impact with no source
  ${CMD} add options <file.md> --section S --criteria "effort | risk | undo" --option "A | Title | value | value | value" --option "B | ..." [--chosen KEY] [--caption C] [--after ID | --first] [--id ID] [--dry-run]
                           2 to 4 options compared on the same criteria, shown as a table. Each --option is one row: key, title, then one value per criterion; end a row with "| decision=ID" to open that decision from it. --chosen highlights the winning row (Proposed until its decision is made, then Chosen). Needs no date and no source
  ${CMD} add figure <file.md> --section S (--file IMAGE | --src assets/name.png) --alt TEXT [--caption C] [--captured YYYY-MM-DD] [--url https://...] [--hotspot "x,y,label" ...] [--after ID | --first] [--id ID] [--dry-run]
                           A screenshot or photo: png, jpg, webp or gif, at most 2 MB, never svg. --file copies the image to assets/<content hash>.<ext> next to the doc; --src names one already there. build embeds it in the page. Hotspots are numbered dots, x and y in percent of the image, at most 12. The path may not leave the doc's directory. check warns on missing alt text or a file that is missing, too big or not an image
  ${CMD} add diagram <file.md> --section S --caption C (--source "flowchart LR\\nA-->B" | --source-file F) [--after ID] [--id ID] [--dry-run]
  ${CMD} add flow <file.md> --section S --caption C (--source "flowchart LR\\nA-->B\\nlink B record-id" | --source-file F) [--after ID] [--id ID] [--depth D] [--dry-run]
                           The reader gets Play, Pause and Step under the drawing, captions taken from the edge labels: label the arrows. A line "NODE kind=person" (or service, database, queue, external) draws a small icon in that box.
  ${CMD} add sequence <file.md> --section S --caption C (--source "participants A, B\\nA->>B: label\\nB-->>A: reply\\nNote over A,B: text\\nlink B record-id" | --source-file F) [--after ID] [--id ID] [--depth D] [--dry-run]
  ${CMD} add schema <file.md> --section S --caption C (--source "table orders\\n  + status text not null" | --source-file F) [--migration "repo:db/m.sql#L10-L24"] [--after ID] [--id ID] [--depth D] [--dry-run]
  ${CMD} add timeline <file.md> --section S --caption C (--source "2026-01-15 | label | text\\n2026-03 | label" | --source-file F) [--after ID] [--id ID] [--depth D] [--dry-run]
  ${CMD} add mock <file.md> --section S --caption C (--template login | --body-file F --start SCREEN) [--after ID] [--id ID] [--dry-run]
  ${CMD} add section <file.md> --id ID --title T [--after SECTION] [--dry-run]
  ${CMD} move <file.md> <record-id> (--after ID | --before ID | --section S [--first | --last] | --first | --last) [--dry-run]
                           Cut the record and paste it there. It takes the section it lands in: --after or --before a record of another section rewrites section= in the same edit (the output says "section a -> b"). --section S alone puts it last in S, and works on a section with no records yet; --first and --last without --section stay in its own section. Evidence written straight under the record moves with it, and its other evidence in the old section is re-homed. Links to the record (for=, between=, a flow's link, #id in text) are by id, so they hold. A section that does not exist is refused with the list of sections. An approval is kept: placement is not content
  ${CMD} move section <file.md> <section-id> (--before S | --after S | --first | --last) [--dry-run]
  ${CMD} rename-section <file.md> <section-id> <new-id> [--title T] [--dry-run]   Give a section another id, another title, or both (the same id with --title changes the title only). Rewrites its entry in the frontmatter and section= on every record in it, in one edit and one undo; approvals are kept (where a record is filed is placement). Comments are anchored to records, not sections, so they follow. A reader's bookmark to #s=<old id> no longer finds the section. Refused if the new id is in use
  ${CMD} delete-section <file.md> <section-id> [--move-to SECTION] [--dry-run]   Remove a section. Refused while records are in it (they are named): --move-to SECTION files them under that section in the same edit, or delete or move them first. The last section may go (the doc is left with sections: []). One undo puts the section and its records back
  ${CMD} set <file.md> <id>[,<id>...] key=value [key=value ...] [--dry-run]
  ${CMD} set <file.md> --id a,b,c key=value ...   Same, ids by flag
  ${CMD} set <file.md> <id> source="..." | --source-file F   Replace the fenced source of a flow, sequence, timeline or diagram in place (fix a typo in a label). Same checks as the add command; links to record ids must still exist; the id, its comments and what links to it stay. A chart takes csv= (--csv-file) and annotations= ; a mock takes body= (--body-file) and start= ; an options table criteria= and rows= ("A | Title | v | v\\nB | ...") and chosen= ; a figure alt=, caption=, hotspots= ("x,y,label\\nx,y,label"). key= with no value takes an optional field off (of=, source=, alt=, chosen=)
  ${CMD} edit <file.md> <record-id> [--keep-status] [--dry-run]   Open that one record's body (its text, or its fenced source) in $EDITOR and write it back through the same checks as set. Refused when $EDITOR is not set. If the text does not pass, it is kept in a temporary file and the message names it
  ${CMD} set <file.md> <id> text="New body" | --text-file F [--keep-status] [--dry-run]   An approval is of what the record said: changing an approved record's text, or what it states (confidence, between, a decision's state, decided_by, source, url, supersedes; an action's owner, due or state; an assumption's state; a requirement's priority or state), puts it back to status=pending in the same edit and says so (in the dry run too). Where it is placed (audience, depth, visibility, section, lens), what files it (date, refs, ticket-status, refs-checked, a caption on a claim or decision) and a conflict's resolved and note do not. An approved conflict that is reworded stays in the rings and the Contradictions list until approved again or resolved. --keep-status keeps the approval
                           text= replaces the body of one record and nothing else (\\n is a newline; --text-file is taken as written). A chart, diagram, flow, sequence, timeline or mock takes source=, csv= or body= instead (above)
                           Keys set takes, by record type (a refusal prints the list for that record):
${settableHelp().map((l) => `                             ${l}`).join("\n")}
  ${CMD} log-changes <file.md> [--last N] [--since SHA]   Which records changed in which commit, from git log on the doc (read-only; nothing is approved or written). stdout is one line per change: <sha7> <day> added|changed|removed <id>; the commits and their subjects go to stderr. No git or no history lists nothing (exit 0). build and serve draw the same list as a panel and an "Edited" chip on each record (build and share draw it only with --changelog, because the page then holds commit hashes, days and subjects; serve shows it, locally only)
  ${CMD} undo <file.md> [--list] [--dry-run] [--force]   Put the doc back as it was before the last change ${CMD} made (terminal or browser). Each change keeps a copy in .${CMD}/undo/<name>/ beside the doc, the last 5; run undo again to go further back, --list shows them. Undoing a rename-id puts the reviews it repointed back too. Refused if the file was changed by anything else since (--force restores anyway and keeps the replaced file beside the copies).
  ${CMD} versions <file.md>   List the saved versions the author server keeps in .${CMD}/versions/<name>/ (read-only): when, who made the change (page or outside) and how many records it added, changed or removed. Putting one record back is done from the author page
  ${CMD} rename-id <file.md> <old-id> <new-id> [--line N] [--dry-run]   Give a record another id and repoint all that names it: evidence for=, supersedes=, between=, cites=, a chart's source=, link lines in flows and sequences, an option row's decision=, a mock's data-sends, [text](#id) links, and the reviews and research jobs anchored to it. All of it or nothing; refused if the new id is in use. --line N renames only the record that opens on line N (and evidence straight under it): the fix for an id used twice, which check prints ready to run.
  ${CMD} delete <file.md> <record-id> [--dry-run]   Remove one record. Refused while other records link to it (evidence, a conflict, a superseding decision, an option row, a flow node, a chart, a link in text): it lists them, delete or repoint those first. There is no force flag
  ${CMD} verify <file.md> [--days N | --until YYYY-MM-DD] [--by NAME] [--clear] [--dry-run]   Stamp the doc verified: you read it and stand by it until the next check (default 90 days). Writes verified_by (git's user.name unless --by), verified_on and review_by to the frontmatter; the page shows "Checked by NAME 9 Dec 2026, review by 9 Mar 2027" in the status line under the title, and past that day "review was due", check warns review-overdue and the library flags it. A person's command only: no MCP tool or other write may add or change the stamp. --clear takes it off
  ${CMD} set-doc <file.md> [title="New title"] [status=researching|decided|built|shipped|archived] [created=YYYY-MM-DD] [shared=YYYY-MM-DD] [--dry-run]
                           Doc lifecycle in frontmatter, shown as a chip at the top of the viewer. shared= is the date the doc went out: decisions dated after it count as "since this doc". key= with no value removes the key
  ${CMD} set <file.md> --all-pending key=value   Apply key=value to every record that is still status=pending (not status=approved: that is refused, use approve --all-pending, which previews first)
  ${CMD} set <file.md> <id> status=approved [--by NAME]   Approving also writes approved_by (--by, else git's user.name, else $USER) and approved_on (today) on the record; the page shows them, and a content edit that puts the record back to pending takes them off. build says so while every record is still pending
                           Reorder records and sections, or set any field an add command writes: on every record audience, depth, visibility, status, section, refs, ticket-status; on a decision also date, decided_by, state, source, url, supersedes; on a conflict between, resolved (open, explained, resolved) and note (up to 280 characters); on a claim or an impact confidence (1 to 5); on an impact who, count, of, unit, source; on evidence src and for; on a problem source, url, from, date. Same safety as add
                           A claim's confidence ring is derived from approved records: no approved evidence 0 (labelled "No evidence yet"), evidence with no source 1, else 2 plus the evidence that names a source (src=, source= or refs), at most 5, minus 1 for each open conflict. Pending evidence and pending conflicts count for nothing until approved. A doc with no evidence records draws no rings. confidence=N on the claim sets the number; above what the evidence supports it is drawn dashed as "Author-set N" and check warns (confidence-unsupported). confidence= with no value removes the override. check warns on confidence= anywhere else
                           Reader view: one view for everyone, the simplest and most visual version of each section; detail folds out in place next to what it explains. The line under the title says how many blocks are on screen and how long they take to read (200 words a minute, 15 seconds a drawing)
                           Address: the page keeps the thing last jumped to in its address (#r=<record id>; also s=<section>, t=<trail entry>, a=<comment>), every jump is a history entry, and a copied address opens the same view (a folded record it points at is opened; an id the doc does not have says so and nothing moves). #rec-<id> still works
                           Phone: a left-to-right flow too wide to read at 390px is drawn top to bottom there. Paper: print gives the light palette, no controls, every record on the page opened, link addresses written out and page numbers
                           refs takes github:owner/repo#N, notion:URL, slack:URL, link:https://... (any https page: a Google Doc, a Confluence page, a Loom; the chip is named by its host), doc:other.md#record-id and tickets written ticket:linear:ENG-412@https://linear.app/... (providers linear, jira, github-issue; https only). A ticket shows as a chip. ticket-status=TEXT is the status on the chip, written by you and never fetched (ID=TEXT, ID2=TEXT when a record has several tickets). refs-checked=YYYY-MM-DD is the day the agent's refresh pass last re-read the record's tickets, PRs and cited lines (docto fetches nothing): the chip reads "In review, checked 9 Dec", and a day older than the doc's refs-stale-days (frontmatter, default 14) reads "checked 9 Nov, 25 days ago" and check warns refs-stale. Like ticket-status it files the record and never takes an approval back
                           Insert a validated record or section. Parses before writing, never writes a broken doc, --dry-run prints the change only. New records get status=pending
${REVIEWS_HELP}${LIBRARY_HELP}  ${CMD} --help            Show this help
  ${CMD} --version         Show version
`;

/** Today for the overdue lint: the system clock, or DOCTO_NOW when it is set (a bare day as written, or an ISO time). Read here, never in a pass. */
const lintDay = (): { day: string } | { error: string } => pinnedDay(envVar("NOW"));

/** The DOCTO_NOW pin as a Date for commands that take one: undefined when unset; a bare day becomes local noon of that day (never UTC midnight, which is the day before west of Greenwich); an unreadable pin is an error, never a guess. */
const pinnedDate = (): { now?: Date } | { error: string } => {
  const raw = envVar("NOW");
  if (!raw) return {};
  const d = pinnedDay(raw);
  if ("error" in d) return d;
  const bare = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  return { now: bare ? new Date(Number(bare[1]), Number(bare[2]) - 1, Number(bare[3]), 12) : new Date(raw) };
};

function check(args: string[]): number {
  const strict = args.includes("--strict");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    process.stderr.write(`${CMD} check needs a file\n`);
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  // The same pass build runs (parse, check, draw) under the same deadline: a doc check accepts is a doc build writes.
  const clock = lintDay();
  if ("error" in clock) {
    process.stderr.write(`${clock.error}\n`);
    return 1;
  }
  const pass = docPass(source, file, { today: clock.day, assets: (d) => ({ figures: loadFigures(d, file), docId: docIdOf(file) }) });
  const { doc, errors } = pass;
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}\n`);
    return 1;
  }
  process.stdout.write(`OK: ${doc.records.length} records in ${doc.sections.length} sections\n`);
  const next = emptyDocNext(doc, "person", file);
  if (next) process.stdout.write(`${next}\n`);
  const rv = reviewTally(asReviewed(doc, imageChangedIds(doc, file)));
  if (rv.total) process.stdout.write(`Review: ${rv.pending} pending${rv.draft || rv.hidden ? ` (${[...(rv.draft ? [`${rv.draft} draft`] : []), ...(rv.hidden ? [`${rv.hidden} hidden, so the viewer's header counts ${rv.pending - rv.hidden}`] : [])].join(", ")})` : ""}, ${rv.approved} approved${rv.pending ? ` (a pending record is shown to readers as "Pending review" and counts for nothing in a confidence ring)` : ""}\n`);
  const stale = staleSuperseded(decisionModel(doc));
  if (stale.length) process.stdout.write(`Note: ${stale.map((r) => r.id).join(", ")} ${stale.length === 1 ? "is" : "are"} written state=superseded but nothing approved supersedes ${stale.length === 1 ? "it" : "them"}, so ${stale.length === 1 ? "it is" : "they are"} shown as made. To make the file agree: ${CMD} set ${file} ${stale.map((r) => r.id).join(",")} state=made --keep-status\n`);
  const reviews = loadReviews(file);
  const warnings = [...pass.warnings, ...lintFigures(doc, file), ...lintOrphanAssets(doc, file), ...orphanedAnchors(file, doc, reviews)].sort((a, b) => a.line - b.line);
  for (const w of warnings) {
    process.stdout.write(`${plainMsg(`${file}:${w.line}: warning: ${w.message}`)}\n`);
    // Only the person at the command line can accept new lines: an agent's check answer carries no such advice.
    if (w.rule === "cite-drifted") process.stdout.write(`  To accept the new lines, delete this record's cite_hash, cite_on and cite_state and run ${CMD} cite-check again\n`);
  }
  const conflicts = doc.records.filter((r) => r.type === "conflict" && r.between);
  if (conflicts.length > 0) {
    const open = conflicts.filter((c) => (c.conflict?.state ?? "open") === "open").length;
    const settled = conflicts.length - open;
    process.stdout.write(`Conflicts: ${open} open${settled ? `, ${settled} explained or resolved` : ""}\n`);
    for (const c of conflicts) process.stdout.write(`  ${c.id}: ${c.between?.join(" vs ")}: ${c.body.replace(/\s+/g, " ").slice(0, 80)}${c.conflict && c.conflict.state !== "open" ? ` [${c.conflict.state}]` : ""}\n`);
  }
  const inbox = readInbox(file, reviews);
  if (inbox.length > 0) {
    process.stdout.write(`Inbox: ${inbox.length} open\n`);
    for (const i of inbox) {
      process.stdout.write(`  ${i.kind} ${i.id} on ${i.recordId || "(no record)"}: ${i.text.replace(/\s+/g, " ").slice(0, 80)}${i.answerError ? ` [the answer did not arrive: ${i.answerError.replace(/[^a-z0-9-]/gi, "").slice(0, 30)}]` : ""}\n`);
    }
  }
  // Reviews are scoped to the doc they were left on (their doc field). What is not this doc's is counted, never listed.
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const others = [...reviews.others.entries()];
  if (others.length > 0) {
    const n = others.reduce((a, [, c]) => a + c, 0);
    process.stdout.write(`Reviews: ${plural(n, "review belongs", "reviews belong")} to other docs and ${n === 1 ? "is" : "are"} ignored here (${others.map(([d, c]) => `${d.replace(/[^\x20-\x7e]/g, "?").slice(0, 60)}: ${c}`).join(", ")}). This doc is ${docIdOf(file)}\n`);
  }
  // A doc id with no file behind it: the doc was renamed or removed. Its reviews are not lost, and this is how they come back.
  for (const d of reviews.gone) {
    const n = reviews.others.get(d) ?? 0;
    const safe = d.replace(/[^\x20-\x7e]/g, "?").slice(0, 60);
    process.stdout.write(`Reviews: ${plural(n, "review is", "reviews are")} filed under ${safe}, and no file of that name is in this folder. If this doc was renamed from it, re-attach them: ${CMD} reviews adopt ${file} --from ${safe}\n`);
  }
  if (reviews.unassigned.length > 0) {
    process.stdout.write(`Reviews: ${plural(reviews.unassigned.length, "review has", "reviews have")} no doc field and this folder holds more than one doc, so ${reviews.unassigned.length === 1 ? "it is" : "they are"} unassigned: shown only to the author (serve --author), not counted here. To make them this doc's: ${CMD} reviews adopt ${file}\n`);
  }
  // A file in reviews/ that is not a review this version can read is skipped, and said to be: it never hides the others.
  if (reviews.unreadable.length > 0) {
    const safe = (t: string) => t.replace(/[^\x20-\x7e]/g, "?").slice(0, 80);
    process.stdout.write(`Reviews: ${plural(reviews.unreadable.length, "review file", "review files")} could not be read and ${reviews.unreadable.length === 1 ? "was" : "were"} skipped:\n`);
    for (const u of reviews.unreadable) process.stdout.write(`  ${safe(u.name)} (${safe(u.reason)})\n`);
  }
  const advisory = warnings.length - strictWarnings(warnings).length;
  if (warnings.length > 0) process.stdout.write(`${warnings.length} warning${warnings.length === 1 ? "" : "s"}${advisory ? ` (${advisory} advisory, --strict does not fail on ${advisory === 1 ? "it" : "them"})` : ""}\n`);
  return strict && strictWarnings(warnings).length > 0 ? 1 : 0;
}

const MARKDOWN_EXT = /\.(md|markdown|mdx)$/i;

/**
 * Why build must not write to `target`, or null. build writes HTML: it never writes onto the source doc (by any
 * spelling, link or hard link), onto any markdown file, into the source as if it were a folder, or onto a folder.
 */
function outputProblem(file: string, target: string): string | null {
  const real = (p: string) => { try { return realpathSync(p); } catch { return null; } };
  // Links resolved as far as the path exists: a file that is not there yet is still placed in its real folder.
  const deep = (p: string) => {
    const abs = resolve(p);
    const whole = real(abs);
    if (whole) return whole;
    const parent = real(dirname(abs));
    return parent ? join(parent, basename(abs)) : abs;
  };
  const stat = (p: string) => { try { return statSync(p); } catch { return null; } };
  const from = deep(file);
  const to = deep(target);
  const a = stat(file);
  const b = stat(target);
  const sameFile = from === to || (!!a && !!b && a.ino !== 0 && a.ino === b.ino && a.dev === b.dev);
  if (sameFile) return `Not building: -o ${target} would overwrite the source doc ${file}. Give -o an .html path`;
  if (to.startsWith(from + sep)) return `Not building: ${file} is a file, not a folder, so -o ${target} cannot be inside it`;
  if (b?.isDirectory()) return `Not building: -o ${target} is a folder, give a file path (for example ${join(target, `${basename(file, extname(file))}.html`)})`;
  if (MARKDOWN_EXT.test(target) || MARKDOWN_EXT.test(to)) return `Not building: -o ${target} is a markdown file. build writes HTML and never writes over a doc: give -o an .html path`;
  // A link is followed to where the write would land, even when nothing is there yet.
  let end = resolve(target);
  for (let hops = 0; hops < 40; hops++) {
    let link: string;
    try {
      if (!lstatSync(end).isSymbolicLink()) break;
      link = readlinkSync(end);
    } catch { break; }
    end = resolve(dirname(end), link);
  }
  if (end !== resolve(target)) {
    if (MARKDOWN_EXT.test(end)) return `Not building: -o ${target} is a link to ${end}, which is a markdown file. build writes HTML and never writes over a doc`;
    if (!existsSync(end)) return `Not building: -o ${target} is a link to a file that does not exist (${end}). Give -o the path of the page itself`;
  }
  // build creates a file, or replaces a page it wrote before. Anything else that is already there is someone's work.
  if (b?.isFile() && b.size > 0 && !isBuiltPage(target)) return `Not building: -o ${target} already exists and is not a page this command wrote. build only replaces its own pages: delete the file first, or give another path`;
  if (b && !b.isFile() && !b.isDirectory()) return `Not building: -o ${target} is not a regular file`;
  return null;
}

function build(args: string[]): number {
  let file: string | undefined;
  let out: string | undefined;
  let excerptsFlag = false;
  let withChanges = false;
  const given: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--excerpts") { excerptsFlag = true; continue; }
    if (a === "--changelog") { withChanges = true; continue; }
    if (a === "--repos") {
      const took = takeRepos(args, i, given);
      if (typeof took === "string") { process.stderr.write(`${took}\n`); return 1; }
      i = took;
      continue;
    }
    if (a === "--lens") { i = skipLens(args, i); continue; }
    if (a === "-o" || a === "--out") {
      out = args[++i];
      if (!out) {
        process.stderr.write("-o needs a path\n");
        return 1;
      }
    } else if (a.startsWith("-") && a.length > 1) {
      process.stderr.write(`unknown flag ${a}\n`);
      return 1;
    } else if (file === undefined) file = a;
    else {
      process.stderr.write(`${CMD} build needs exactly one file (got ${file} and ${a})\n`);
      return 1;
    }
  }
  if (!file) {
    process.stderr.write(`${CMD} build needs a file\n`);
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  // One pass, one deadline, the same as check (pass.ts).
  let figures: ReturnType<typeof loadFigures> = new Map();
  // Cited code goes into the page only when the person asked: --excerpts (excerpt.ts). The front matter key switches nothing on.
  let excerptRun: ReturnType<typeof excerptsFor> | undefined;
  const clock = lintDay();
  if ("error" in clock) {
    process.stderr.write(`${clock.error}\n`);
    return 1;
  }
  // A doc quoted from the same folder builds to a page beside this one (out/<name>.html): the quote's chip links it. A doc in another folder gets no link.
  const siblingPage = (rel: string, id: string): string | undefined => (out === undefined && !rel.includes("/") ? `${encodeURIComponent(basename(rel, extname(rel)))}.html#r=${encodeURIComponent(id)}` : undefined);
  const pass = docPass(source, file, { today: clock.day, docRefs: { href: siblingPage }, assets: (d) => ({ figures: (figures = loadFigures(d, file)), docId: docIdOf(file), saved: savedForBuild(file, d), ...(withChanges ? { changes: readChangelog(file) } : {}), ...(excerptsFlag ? { excerpts: (excerptRun = excerptsFor(d, file, given)).excerpts } : {}) }) });
  const { errors } = pass;
  if (errors.length > 0 || pass.html === null) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}, nothing built\n`);
    return 1;
  }
  const target = out ?? join("out", `${basename(file, extname(file))}.html`);
  const refused = outputProblem(file, target);
  if (refused) {
    process.stderr.write(`${refused}\n`);
    return 1;
  }
  const folder = dirname(target);
  const cannot = (why: string): number => {
    process.stderr.write(`Cannot write ${target}: ${why}\n`);
    return 1;
  };
  const reason = (e: unknown, denied: string): string => {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "EACCES" || code === "EPERM" || code === "EROFS") return `${denied} (${code === "EROFS" ? "read-only file system" : "permission denied"})`;
    if (code === "ENOSPC") return "the disk is full";
    return (e as Error).message;
  };
  // The first part of the folder path that is a file, if any: nothing can be made under it.
  let up = folder;
  while (up && up !== dirname(up) && !existsSync(up)) up = dirname(up);
  if (existsSync(up) && !statSync(up).isDirectory()) return cannot(`${up} is a file, not a folder`);
  try {
    mkdirSync(folder, { recursive: true });
  } catch (e) {
    return cannot(reason(e, `the folder ${folder} cannot be created`));
  }
  for (const [id, l] of figures) if (!l.ok) process.stderr.write(`warning: ${id}: ${l.error} (the image is left out)\n`);
  const html = pass.html;
  try {
    writeFileSync(target, html);
  } catch (e) {
    return cannot(reason(e, existsSync(target) ? "the file is read-only" : `the folder ${folder} is read-only`));
  }
  process.stdout.write(`Wrote ${target}\n`);
  if (!excerptsFlag && pass.doc.excerpts === true) process.stderr.write(`hint: this doc says excerpts: true, so it expects its cited code in the page; none was put in. Pass --excerpts to include it\n`);
  if (excerptRun) { const l = excerptLines(excerptRun.report); for (const x of l.say) process.stdout.write(`${x}\n`); for (const x of l.warn) process.stderr.write(`${x}\n`); }
  // Nothing approved yet: the author is told how, where they are looking.
  const hint = pass.doc ? pendingHint(pass.doc, file) : "";
  if (hint) process.stdout.write(`${hint}\n`);
  return 0;
}

/** `multi` flags may be given more than once: their values are joined with a newline. */
function flags(args: string[], allowed: string[], bools: string[] = [], multi: string[] = [], strict = false): { pos: string[]; f: Record<string, string>; dry: boolean } | string {
  const pos: string[] = [];
  const f: Record<string, string> = {};
  let dry = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--dry-run") dry = true;
    else if (a.startsWith("--") && bools.includes(a.slice(2))) f[a.slice(2)] = "1";
    else if (a.startsWith("--")) {
      const k = a.slice(2);
      if (!allowed.includes(k)) return `unknown flag ${a}`;
      const v = args[++i];
      if (v === undefined) return `${a} needs a value`;
      // strict (approve): a flag given twice would keep only the last, and a value that is itself a flag is a mistake: both refused.
      if (strict && f[k] !== undefined && !multi.includes(k)) return `give ${a} once${k === "except" ? " (a comma list: --except a,b)" : ""}`;
      if (strict && v.startsWith("--")) return `${a} needs a value, and "${v.slice(0, 30).replace(/[^\x20-\x7e]/g, "?")}" looks like a flag`;
      f[k] = multi.includes(k) && f[k] !== undefined ? `${f[k]}\n${v}` : v;
    } else pos.push(a);
  }
  return { pos, f, dry };
}

function add(args: string[]): number {
  const kind = args[0];
  const allowed = ADD_FLAGS;
  if (!kind || !allowed[kind]) {
    process.stderr.write(`${CMD} add needs one of: ${Object.keys(allowed).join(", ")}\n`);
    return 1;
  }
  const p = flags(args.slice(1), allowed[kind] as string[], ["first"], ["ask", "hotspot", "option"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const file = p.pos[0];
  if (!file || p.pos.length > 1) {
    process.stderr.write(`${CMD} add ${kind} needs exactly one file\n`);
    return 1;
  }
  const need = (...ks: string[]) => ks.filter((k) => !p.f[k]);
  const isText = (TEXT_TYPES as readonly string[]).includes(kind);
  if (p.f.first && p.f.after) {
    process.stderr.write("give --after or --first, not both\n");
    return 1;
  }
  if (p.f.first && kind === "section") {
    process.stderr.write("--first does not apply to add section (use --after)\n");
    return 1;
  }
  if (p.f.text && p.f["text-file"]) {
    process.stderr.write("give --text or --text-file, not both\n");
    return 1;
  }
  const required = ADD_REQUIRED[kind] as string[];
  if (p.f.first) p.f.after = FIRST;
  const missing = need(...required);
  if (missing.length) {
    process.stderr.write(`${CMD} add ${kind} needs ${missing.map((m) => `--${m}`).join(", ")}\n`);
    return 1;
  }
  let text = p.f.text;
  let rawText = false;
  if (p.f["text-file"]) {
    const t = readText(p.f["text-file"]);
    if (t === null) return 1;
    text = t;
    rawText = true;
  }
  if ((isText || kind === "summary" || kind === "conflict" || kind === "problem") && !text) {
    process.stderr.write(`${CMD} add ${kind} needs --text or --text-file\n`);
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const f = p.f as Record<string, string>;
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  let res: EditResult;
  // add figure --file: the copy into assets/, made only once the doc edit is known to be good.
  let copy: { write: () => boolean; undo: () => void } | undefined;
  if (kind === "chart") {
    let csv = f.csv;
    if (f["csv-file"]) {
      try {
        csv = readFileSync(f["csv-file"], "utf8");
      } catch (e) {
        process.stderr.write(`Cannot read ${f["csv-file"]}: ${(e as Error).message}\n`);
        return 1;
      }
    }
    if (!csv) {
      process.stderr.write(`${CMD} add chart needs --csv or --csv-file\n`);
      return 1;
    }
    res = addChart(source, file, opt({ section: f.section as string, after: f.after, id: f.id, kind: f.kind, x: f.x as string, y: f.y as string, unit: f.unit as string, caption: f.caption as string, csv, source: f.source, depth: f.depth, audience: f.audience, compare: f.compare, compareLabel: f["compare-label"], overlay: f.overlay, overlayLabel: f["overlay-label"], overlayUnit: f["overlay-unit"], n: f.n, minN: f["min-n"], series: f.series, annotations: f.annotations }));
  } else if (kind === "diagram") {
    let mermaid = f.source;
    if (f["source-file"]) {
      const t = readSource(f["source-file"]);
      if (t === null) return 1;
      mermaid = t;
    }
    if (!mermaid) {
      process.stderr.write(`${CMD} add diagram needs --source or --source-file\n`);
      return 1;
    }
    res = addDiagram(source, file, opt({ section: f.section as string, after: f.after, id: f.id, caption: f.caption as string, source: mermaid, depth: f.depth }));
  } else if (kind === "flow") {
    let text = f.source;
    if (f["source-file"]) {
      const t = readSource(f["source-file"]);
      if (t === null) return 1;
      text = t;
    }
    if (!text) {
      process.stderr.write(`${CMD} add flow needs --source or --source-file\n`);
      return 1;
    }
    res = addFlow(source, file, opt({ section: f.section as string, after: f.after, id: f.id, caption: f.caption as string, source: text, depth: f.depth }));
  } else if (kind === "sequence" || kind === "timeline" || kind === "schema") {
    let text = f.source;
    if (f["source-file"]) {
      const t = readSource(f["source-file"]);
      if (t === null) return 1;
      text = t;
    }
    if (!text) {
      process.stderr.write(`${CMD} add ${kind} needs --source or --source-file\n`);
      return 1;
    }
    const common = { section: f.section as string, after: f.after, id: f.id, caption: f.caption as string, source: text, depth: f.depth };
    res = kind === "schema" ? addSchema(source, file, opt({ ...common, migration: f.migration })) : (kind === "sequence" ? addSequence : addTimeline)(source, file, opt(common));
  } else if (kind === "mock") {
    let body: string | undefined;
    let start = f.start;
    if (f.template) {
      const t = MOCK_TEMPLATES[f.template];
      if (!t) {
        process.stderr.write(`unknown template "${f.template}" (use ${Object.keys(MOCK_TEMPLATES).join(", ")})\n`);
        return 1;
      }
      body = t.body;
      start = start ?? t.start;
    } else if (f["body-file"]) {
      const t = readSource(f["body-file"]);
      if (t === null) return 1;
      body = t;
    }
    if (!body || !start) {
      process.stderr.write(`${CMD} add mock needs --template, or --body-file with --start\n`);
      return 1;
    }
    res = addMock(source, file, opt({ section: f.section as string, after: f.after, id: f.id, caption: f.caption as string, start, body, depth: f.depth }));
  } else if (kind === "summary") {
    res = addSummary(source, file, opt({ section: f.section as string, after: f.after, id: f.id, text: text as string, depth: f.depth, ...(rawText ? { raw: true } : {}) }));
  } else if (kind === "problem") {
    res = addProblem(source, file, opt({ section: f.section as string, text: text as string, source: f.source as string, url: f.url, from: f.from, date: f.date, questions: f.ask, after: f.after, id: f.id, depth: f.depth, audience: f.audience, ...(rawText ? { raw: true } : {}) }));
  } else if (kind === "impact") {
    res = addImpact(source, file, opt({ section: f.section as string, who: f.who as string, count: f.count as string, of: f.of, unit: f.unit as string, source: f.source, confidence: f.confidence, text, after: f.after, id: f.id, depth: f.depth, audience: f.audience, ...(rawText ? { raw: true } : {}) }));
  } else if (kind === "options") {
    // Each --option is one row, taken as typed.
    res = addOptions(source, file, opt({ section: f.section as string, criteria: f.criteria as string, rows: f.option as string, chosen: f.chosen, caption: f.caption, after: f.after, id: f.id, depth: f.depth, audience: f.audience, raw: true }));
  } else if (kind === "figure") {
    if (!!f.file === !!f.src) {
      process.stderr.write(`${CMD} add figure needs --file or --src (one of them)\n`);
      return 1;
    }
    let src = f.src as string;
    if (f.file) {
      const imp = importFigure(file, f.file);
      if (!imp.ok) {
        process.stderr.write(`${imp.error}\n`);
        return 1;
      }
      src = imp.src;
      copy = imp;
    } else {
      const there = loadFigure(file, src);
      if (!there.ok) {
        process.stderr.write(`${there.error}\n`);
        return 1;
      }
    }
    res = addFigure(source, file, opt({ section: f.section as string, src, alt: f.alt as string, caption: f.caption, captured: f.captured, url: f.url, hotspots: f.hotspot, after: f.after, id: f.id, depth: f.depth, audience: f.audience, raw: true }));
  } else if (kind === "conflict") {
    res = addConflict(source, file, opt({ between: f.between as string, text: text as string, section: f.section, after: f.after, id: f.id, depth: f.depth, audience: f.audience, ...(rawText ? { raw: true } : {}) }));
  } else if (isText) {
    res = addText(kind as TextType, source, file, opt({ section: f.section, after: f.after, id: f.id, text: text as string, depth: f.depth, audience: f.audience, for: f.for, cites: f.cites, tone: f.tone, src: f.src, evidence: f.evidence, owner: f.owner, due: f.due, priority: f.priority, date: f.date, by: f.by, state: f.state, source: f.source, url: f.url, supersedes: f.supersedes, evidenceSource: f["evidence-source"], evidenceText: f["evidence-text"], ...(rawText ? { raw: true } : {}) }));
  } else {
    res = addSection(source, file, opt({ id: f.id as string, title: f.title as string, after: f.after }));
  }
  if (!res.ok) {
    for (const e of res.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  if (p.dry) {
    process.stdout.write(`${previewChange(source, res.source)}\n`);
    for (const n of res.notes ?? []) process.stdout.write(`note: ${n}\n`);
    process.stdout.write(`dry run: ${file} not written (would add ${res.id})\n`);
    return 0;
  }
  try {
    copy?.write();
    writeDoc(file, source, res.source, res.id);
  } catch (e) {
    // The doc was not written: do not leave an image nothing points at.
    copy?.undo();
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
  process.stdout.write(`Added ${res.id} to ${file} at line ${res.at}\n`);
  for (const n of res.notes ?? []) process.stdout.write(`note: ${n}\n`);
  return 0;
}

/** "and 5 placeholder records, all pending: replace ..., plus 3 from your notes". Notes records are not placeholders. */
function counts(records: { extra?: Record<string, string> }[]): string {
  const tpl = records.filter((r) => r.extra?.template !== undefined).length;
  const notes = records.length - tpl;
  if (!records.length) return "";
  const fromNotes = notes ? `${tpl ? ", plus " : " and "}${notes} from your notes (all pending)` : "";
  return `${tpl ? ` and ${tpl} placeholder records, all pending: replace their text (${CMD} set, ${CMD} edit, or Edit in ${CMD} serve --author)` : ""}${fromNotes}`;
}

function create(args: string[]): number | Promise<number> {
  const sections: string[] = [];
  let title: string | undefined;
  let file: string | undefined;
  let dry = false;
  let template: string | undefined;
  let guided = false;
  let notesFrom: string | undefined;
  let pick = false;
  let from: string | undefined;
  // --guided goes on to serve the new doc: these are handed to serve as given.
  const serveArgs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--dry-run") dry = true;
    else if (a === "--guided") guided = true;
    else if (a === "--pick") pick = true;
    else if (a === "--title" || a === "--section" || a === "--template" || a === "--type" || a === "--notes" || a === "--port" || a === "--from") {
      const v = args[++i];
      if (v === undefined) {
        process.stderr.write(`${a} needs a value\n`);
        return 1;
      }
      if (a === "--title") title = v;
      else if (a === "--from") from = v;
      else if (a === "--template" || a === "--type") template = v;
      else if (a === "--notes") notesFrom = v;
      else if (a === "--port") serveArgs.push(a, v);
      else sections.push(v);
    } else if (a.startsWith("--")) {
      process.stderr.write(`unknown flag ${a}\n`);
      return 1;
    } else if (file === undefined) file = a;
    else {
      process.stderr.write(`${CMD} new needs exactly one file\n`);
      return 1;
    }
  }
  if (!file || !title) {
    process.stderr.write(`usage: ${CMD} new <file.md> --title T [--section id:Title ... | --template ${[...TEMPLATES, ...DOC_TYPES].join("|")} | --pick | --guided [--port N]] [--notes file|-] [--dry-run]\n       ${CMD} new <file.md> --title T --from <doc.md> [--dry-run]\n`);
    return 1;
  }
  // --from: another doc's sections and record types, as placeholders (new-from.ts). Only section titles and options criteria come over.
  if (from !== undefined) {
    if (template !== undefined || guided || pick || sections.length || notesFrom !== undefined || serveArgs.length) {
      process.stderr.write("--from brings its own sections and placeholders: do not combine it with --template, --guided, --pick, --section, --notes or --port\n");
      return 1;
    }
    const clock = pinnedDate();
    if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
    const read = readRegular(from, LIMITS.docChars * 4);
    if (!read.ok) { process.stderr.write(`Cannot read ${plainMsg(from)}: ${read.error}\n`); return 1; }
    const res = docFromDoc(read.text, from, { title, ...clock });
    if (!res.ok) { for (const e of res.errors) process.stderr.write(`${plainMsg(e)}\n`); return 1; }
    if (dry) { process.stdout.write(`${res.source}dry run: ${file} not written\n`); return 0; }
    try {
      writeFileSync(file, res.source, { flag: "wx" });
    } catch (e) {
      process.stderr.write((e as NodeJS.ErrnoException).code === "EEXIST" ? `${file} already exists, not overwriting\n` : `Cannot write ${file}: ${(e as Error).message}\n`);
      return 1;
    }
    const left = leftWords(res.left);
    process.stdout.write(`Created ${file} with ${res.sections} section${res.sections === 1 ? "" : "s"} and ${res.records} placeholder record${res.records === 1 ? "" : "s"} shaped like ${plainMsg(from)}, all pending: replace their text (${CMD} set, ${CMD} edit, or Edit in ${CMD} serve --author). No text, source, approval, comment or ref was copied${left ? `. ${left[0]?.toUpperCase()}${left.slice(1)}` : ""}\n`);
    return 0;
  }
  if (pick) {
    if (template !== undefined || guided || sections.length) {
      process.stderr.write("--pick asks which type: do not combine it with --template, --guided or --section\n");
      return 1;
    }
    if (!process.stdin.isTTY) {
      process.stderr.write(`--pick needs a terminal. Give the type instead: --template <type>\n${typeMenu()}\n`);
      return 1;
    }
    return pickType().then((t) => (t === undefined ? 1 : create([...args.filter((x) => x !== "--pick"), "--template", t])));
  }
  if (notesFrom !== undefined && guided) {
    process.stderr.write("--notes cannot be combined with --guided: paste the notes into the guided steps\n");
    return 1;
  }
  if ((template !== undefined || guided) && sections.length) {
    process.stderr.write(`--section cannot be combined with ${guided ? "--guided" : "--template"}: ${guided ? "the guided skeleton" : "a template"} brings its own sections\n`);
    return 1;
  }
  if (template !== undefined && guided) {
    process.stderr.write("--template and --guided are two ways to start: give one\n");
    return 1;
  }
  if (serveArgs.length && !guided) {
    process.stderr.write(`${serveArgs[0]} only applies with --guided\n`);
    return 1;
  }
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const now = clock;
  let res = guided ? guidedDoc({ title, ...now }) : template !== undefined ? (isDocType(template) ? typedDoc(template, { title, ...now }) : templateDoc(template, { title, ...now })) : newDoc({ title, sections, ...now });
  if (res.ok && notesFrom !== undefined) {
    const text = readNotes(notesFrom);
    if (typeof text !== "string") {
      process.stderr.write(`${text.error}\n`);
      return 1;
    }
    res = addNotes(res.source, file, text);
  }
  if (!res.ok) {
    for (const e of res.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  if (dry) {
    process.stdout.write(`${res.source}dry run: ${file} not written\n`);
    return 0;
  }
  const made = parseDoc(res.source, file).doc;
  const n = made.sections.length;
  // The interview: author mode on the new doc, opened on its first step. The port and the path are checked and the
  // server is listening before the file is made. Nothing costs tokens: the page calls no model.
  if (guided) return serve([file, "--author", ...serveArgs], { source: res.source, created: `Created ${file} with ${n} section${n === 1 ? "" : "s"}\n` });
  try {
    writeFileSync(file, res.source, { flag: "wx" });
  } catch (e) {
    process.stderr.write((e as NodeJS.ErrnoException).code === "EEXIST" ? `${file} already exists, not overwriting\n` : `Cannot write ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const hand = template !== undefined && isDocType(template) ? `\nHand to Claude: ${handToClaude(template, file)}\n` : "";
  process.stdout.write(`Created ${file} with ${n} section${n === 1 ? "" : "s"}${counts(made.records)}\n${hand}`);
  return 0;
}

/** `docto import <file-or-folder> --out doc.md [--title T] [--force] [--dry-run]`: an existing document as a new, all-pending doc. */
function importCmd(args: string[]): number {
  let from: string | undefined;
  let out: string | undefined;
  let title: string | undefined;
  let force = false;
  let dry = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--force") force = true;
    else if (a === "--dry-run") dry = true;
    else if (a === "--out" || a === "--title") {
      const v = args[++i];
      if (v === undefined) { process.stderr.write(`${a} needs a value\n`); return 1; }
      if (a === "--out") out = v; else title = v;
    } else if (a.startsWith("--")) { process.stderr.write(`unknown flag ${a}\n`); return 1; }
    else if (from === undefined) from = a;
    else { process.stderr.write(`${CMD} import needs exactly one file or folder\n`); return 1; }
  }
  if (!from || !out) { process.stderr.write(`usage: ${CMD} import <file.md|folder> --out <doc.md> [--title T] [--force] [--dry-run]\n`); return 1; }
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const now = clock;
  const res = importDoc({ from, out, force, dry, ...(title !== undefined ? { title } : {}), ...now });
  if (!res.ok) { for (const e of res.errors) process.stderr.write(`${e}\n`); return 1; }
  process.stdout.write(`${res.report}\n${res.written ? "" : `\ndry run: ${out} not written\n`}`);
  return 0;
}

/** The pasted notes for `new --notes`: a file, or - for stdin. Never read past the intake limit. */
function readNotes(from: string): string | { error: string } {
  const r = readCapped(from, INTAKE_LIMITS.chars * 4 + 1);
  if ("over" in r) return { error: `the notes are over the limit of ${INTAKE_LIMITS.chars.toLocaleString("en-US")} characters: nothing written` };
  return "error" in r ? { error: `Cannot read the notes (${from}): ${r.error}` } : r.text;
}

/**
 * The text of --text-file: a file, or - for stdin. Read in capped chunks (no more than a doc may hold), then it goes
 * through the same guards as --text: no :: line, no open fence, no nested directive, the record's own parser.
 * Prints why and returns null when it cannot be read.
 */
function readText(from: string): string | null {
  if (from === "-" && process.stdin.isTTY) {
    process.stderr.write("--text-file - reads stdin, and stdin is a terminal here: pipe the text in (cat note.txt | " + CMD + " ...) or give a file path\n");
    return null;
  }
  const r = readCapped(from, LIMITS.docChars * 4 + 1);
  if ("over" in r) {
    process.stderr.write(`the text (${from === "-" ? "stdin" : from}) is over the limit of ${LIMITS.docChars.toLocaleString("en-US")} characters: nothing written\n`);
    return null;
  }
  if ("error" in r) {
    process.stderr.write(`Cannot read ${from === "-" ? "stdin" : from}: ${r.error}\n`);
    return null;
  }
  if (from === "-" && r.text.trim() === "") {
    process.stderr.write("stdin was empty: pipe the text in (cat note.txt | " + CMD + " ... --text-file -)\n");
    return null;
  }
  return r.text;
}

/** The terminal picker: three types, by number or name. */
async function pickType(): Promise<string | undefined> {
  const { createInterface } = await import("node:readline/promises");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const a = (await rl.question(`What are you writing?\n${typeMenu()}\nType a number or a name: `)).trim();
    const t = DOC_TYPES[Number(a) - 1] ?? (isDocType(a) ? a : undefined);
    if (!t) process.stderr.write(`"${a.slice(0, 40)}" is not one of ${DOC_TYPES.join(", ")}\n`);
    return t;
  } finally {
    rl.close();
  }
}

/** Every write of a doc that already exists goes through here: the doc is written, then what it was is kept for undo. Throws if the doc cannot be written (nothing is kept then). */
function writeDoc(file: string, before: string, after: string, id: string, extra?: { path: string; before: string; after: string }[]): void {
  const kept = writeWithUndo(file, before, after, `${process.argv[2] ?? "edit"} ${id}`.trim(), extra ? { extra } : {});
  if (kept.warning) process.stderr.write(`${kept.warning}\n`);
  if (kept.hint) process.stdout.write(`${kept.hint}\n`);
}

/** A time as the person at this machine reads it, with the zone it is in: 2026-12-07 14:02:01 +01:00. */
function localTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const two = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())} ${off < 0 ? "-" : "+"}${two(off / 60)}:${two(off % 60)}`;
}

/**
 * log-changes: which records changed in which commit, from git. Read-only (no write, no approval touched). stdout is one
 * machine line per change (`<sha7> <day> <added|changed|removed> <id>`); the commits with their subjects go to stderr.
 * No git or no history is an empty list and exit 0.
 */
function logChangesCmd(args: string[]): number {
  const p = flags(args, ["last", "since"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file] = p.pos;
  if (!file || p.pos.length !== 1) {
    process.stderr.write(`usage: ${CMD} log-changes <file.md> [--last N] [--since SHA]\n`);
    return 1;
  }
  let log: Changelog = readChangelog(file);
  // --since first (the commits newer than that one), then --last of those.
  if (p.f.since !== undefined) {
    const want = p.f.since.toLowerCase();
    const at = /^[0-9a-f]{4,40}$/.test(want) ? log.commits.findIndex((c) => c.sha.startsWith(want)) : -1;
    if (at < 0) { process.stderr.write("--since needs the start (4 or more characters) of a commit that changed this doc\n"); return 1; }
    log = { ...log, commits: log.commits.slice(0, at) };
  }
  if (p.f.last !== undefined) {
    const n = /^\d{1,4}$/.test(p.f.last) ? Number(p.f.last) : 0;
    if (n < 1) { process.stderr.write("--last needs a number of commits, 1 or more\n"); return 1; }
    log = { ...log, commits: log.commits.slice(0, n) };
  }
  for (const l of changeLines(log)) process.stdout.write(`${l}\n`);
  for (const c of log.commits) process.stderr.write(`${plainMsg(`${c.sha.slice(0, 7)} ${c.day} ${c.subject}`)}  (${c.changes.length} change${c.changes.length === 1 ? "" : "s"})\n`);
  if (!log.commits.length) process.stderr.write("No git history for this doc, nothing to list\n");
  else if (log.truncated) process.stderr.write("Older history is not listed (cap or time)\n");
  return 0;
}

function undoCmd(args: string[]): number {
  const p = flags(args, [], ["list", "force"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file] = p.pos;
  if (!file || p.pos.length !== 1) {
    process.stderr.write(`usage: ${CMD} undo <file.md> [--list] [--dry-run] [--force]\n`);
    return 1;
  }
  if (p.f.list) {
    const list = listUndo(file);
    if (!list.length) return process.stdout.write(`No earlier version of ${file} is kept\n`), 0;
    for (const v of list) process.stdout.write(`${v.n + 1}  ${localTime(v.at)}  before: ${v.what}  (${v.lines} lines${v.files ? `, and ${v.files} review file${v.files === 1 ? "" : "s"}` : ""})\n`);
    process.stdout.write(`${CMD} undo ${file} goes back one step (the first line); run it again for the next\n`);
    return 0;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const plan = planUndo(file, source, { force: Boolean(p.f.force) });
  if (!plan.ok) {
    for (const e of plan.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  if (p.dry) {
    process.stdout.write(`${previewChange(source, plan.source)}\n${plan.files.length ? `would put back ${plan.files.length} review file${plan.files.length === 1 ? "" : "s"}\n` : ""}dry run: ${file} not written (would undo: ${plan.what})\n`);
    return 0;
  }
  try {
    applyUndo(file, plan);
  } catch (e) {
    process.stderr.write(`undo failed, nothing was changed: ${(e as Error).message}\n`);
    return 1;
  }
  if (plan.discards !== undefined) process.stdout.write(`The file as it was (with the change made outside ${CMD}) is kept in ${discardedPath(file)}\n`);
  if (plan.files.length) process.stdout.write(`Put back ${plan.files.length} review file${plan.files.length === 1 ? "" : "s"} with it\n`);
  process.stdout.write(`Undid ${plan.what}: ${file} is as it was before${plan.left ? ` (${plan.left} more step${plan.left === 1 ? "" : "s"} kept)` : ""}\n`);
  return 0;
}

/** The saved versions the author server keeps, newest first (read only: putting a record back is done from the author page). */
function versionsCmd(args: string[]): number {
  const p = flags(args, []);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file] = p.pos;
  if (!file || p.pos.length !== 1) {
    process.stderr.write(`usage: ${CMD} versions <file.md>\n`);
    return 1;
  }
  if (!existsSync(file)) {
    process.stderr.write(`Cannot read ${file}: no such file\n`);
    return 1;
  }
  const list = listVersions(file);
  if (!list.length) return process.stdout.write(`No saved version of ${file} yet (the author server keeps them: ${CMD} serve ${file} --author)\n`), 0;
  for (const v of list) process.stdout.write(`${localTime(v.at)}  ${v.who === "page" ? "page" : "outside"}  +${v.added.length} added, ~${v.changed.length} changed, -${v.removed.length} removed\n`);
  return 0;
}

function finishEdit(file: string, source: string, res: EditResult, dry: boolean, preview: (before: string, after: string) => string = previewChange, /** What to say in place of "Updated file (id)". */ done?: string, /** Review files the same edit rewrote: kept with the undo copy. */ extra?: { path: string; before: string; after: string }[]): number {
  if (!res.ok) {
    for (const e of res.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  const notes = (res.notes ?? []).map((n) => `${n}\n`).join("");
  if (dry) {
    const diff = preview(source, res.source).split("\n");
    const shown = diff.length > 40 && preview === previewChange ? [...diff.slice(0, 40), `... ${diff.length - 40} more changed lines (a long move shifts everything between the two places)`] : diff;
    process.stdout.write(res.source === source ? `${notes}dry run: no change, ${file} already reads that way\n` : `${shown.join("\n")}\n${notes}dry run: ${file} not written\n`);
    return 0;
  }
  if (res.source === source) {
    process.stdout.write(`${notes}No change: ${file} left as it was\n`);
    return 0;
  }
  try {
    writeDoc(file, source, res.source, res.id, extra);
  } catch (e) {
    process.stderr.write(`Cannot write ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  process.stdout.write(notes);
  process.stdout.write(done ? `${done}\n` : `Updated ${file} (${res.id})\n`);
  return 0;
}

function readSource(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return null;
  }
}

function move(args: string[]): number {
  const isSection = args[0] === "section";
  const p = flags(isSection ? args.slice(1) : args, ["before", "after", "section"], ["first", "last"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, id] = p.pos;
  if (!file || !id || p.pos.length > 2) {
    process.stderr.write(`usage: ${CMD} move ${isSection ? "section " : ""}<file.md> <${isSection ? "section" : "record"}-id> ...\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  const res = isSection
    ? moveSection(source, file, opt({ id, before: p.f.before, after: p.f.after, first: p.f.first ? true : undefined, last: p.f.last ? true : undefined }))
    : moveRecord(source, file, opt({ id, before: p.f.before, after: p.f.after, section: p.f.section, first: p.f.first ? true : undefined, last: p.f.last ? true : undefined }));
  return finishEdit(file, source, res, p.dry);
}

function del(args: string[]): number {
  const p = flags(args, []);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, id] = p.pos;
  if (!file || !id || p.pos.length !== 2) {
    process.stderr.write(`usage: ${CMD} delete <file.md> <record-id> [--dry-run]\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  return finishEdit(file, source, deleteRecord(source, file, { id, attached: reviewItemsFor(file, id) }), p.dry, previewChange, `Deleted ${id} from ${file}`);
}

/** rename-section and delete-section: the frontmatter entry and section= on the section's records, in one edit and one undo. */
function sectionCmd(which: "rename-section" | "delete-section", args: string[]): number {
  const rename = which === "rename-section";
  const p = flags(args, rename ? ["title"] : ["move-to"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, id, to] = p.pos;
  if (!file || !id || (rename ? !to || p.pos.length !== 3 : p.pos.length !== 2)) {
    process.stderr.write(rename ? `usage: ${CMD} rename-section <file.md> <section-id> <new-id> [--title T] [--dry-run]\n` : `usage: ${CMD} delete-section <file.md> <section-id> [--move-to SECTION] [--dry-run]\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  let res = rename ? renameSection(source, file, opt({ id, to: to as string, title: p.f.title })) : deleteSection(source, file, opt({ id, moveTo: p.f["move-to"] }));
  // A guided doc's steps find their answers by section id: say what the rename does to them.
  const guided = res.ok && rename ? guidedRenameNote(parseDoc(source, file).doc, id as string, to as string) : "";
  if (res.ok && guided) res = { ...res, notes: [...(res.notes ?? []), guided] };
  return finishEdit(file, source, res, p.dry, previewDiff, rename ? `Renamed section ${id} to ${to} in ${file}` : `Deleted section ${id} from ${file}`);
}

/** rename-id: the record, every link to it in the file, and the reviews and research jobs anchored to it. All of it or none of it. */
function renameIdCmd(args: string[]): number {
  const p = flags(args, ["line"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, from, to] = p.pos;
  const line = p.f.line === undefined ? undefined : Number(p.f.line);
  if (!file || !from || !to || p.pos.length !== 3 || (line !== undefined && (!Number.isInteger(line) || line < 1))) {
    process.stderr.write(`usage: ${CMD} rename-id <file.md> <old-id> <new-id> [--line N] [--dry-run]\n  --line N renames only the record that opens on line N: for an id used twice (check prints the command)\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const res = renameId(source, file, { from, to, ...(line !== undefined ? { line } : {}) });
  // With --line the other record keeps the id, and the reviews stay with it.
  const reviews = res.ok && line === undefined ? reviewRenames(file, from, to) : [];
  if (!res.ok || p.dry) {
    if (res.ok) for (const r of reviews) process.stdout.write(`would repoint ${r.what} to ${to}\n`);
    return finishEdit(file, source, res, p.dry, previewLines);
  }
  const failed = writeAll(reviews);
  if (failed !== null) {
    process.stderr.write(`rename failed and was undone, ${file} not written: ${failed}\n`);
    return 1;
  }
  const code = finishEdit(file, source, res, false, previewLines, undefined, reviews);
  if (code !== 0) {
    writeAll(reviews.map((r) => ({ path: r.path, before: r.after, after: r.before })));
    process.stderr.write("the rename was undone: the reviews are as they were\n");
    return code;
  }
  if (reviews.length) process.stdout.write(`Repointed ${reviews.length} review item${reviews.length === 1 ? "" : "s"} to ${to}\n`);
  return code;
}

/** set: a body part read from a file, taken as written. Flag name -> the key it sets. */
const SET_FILES: Record<string, string> = { "text-file": "text", "source-file": "source", "csv-file": "csv", "body-file": "body", "rows-file": "rows", "hotspots-file": "hotspots", "annotations-file": "annotations" };

function set(args: string[]): number {
  const p = flags(args, ["id", "by", ...Object.keys(SET_FILES)], ["all-pending", "keep-status", "include-templates"]);
  const keepStatus = p !== null && typeof p !== "string" && p.f["keep-status"] === "1";
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const allPending = p.f["all-pending"] === "1";
  const [file, ...rest] = p.pos;
  const usage = `usage: ${CMD} set <file.md> <id[,id...]> key=value [key=value ...]   |   set <file.md> --id a,b,c key=value ...   |   set <file.md> --all-pending key=value ...\nKeys, by record type:\n${settableHelp().map((l) => `  ${l}`).join("\n")}`;
  const fileFlags = Object.keys(SET_FILES).filter((k) => p.f[k] !== undefined);
  // ids come from --id, else the first positional after the file (unless --all-pending, which takes none).
  const idArg = p.f.id ?? (allPending ? undefined : rest.shift());
  if (!file || (rest.length === 0 && !fileFlags.length) || (!allPending && idArg === undefined) || (allPending && idArg !== undefined)) {
    process.stderr.write(`${usage}\n`);
    return 1;
  }
  const pairs: [string, string][] = [];
  for (const pair of rest) {
    const eq = pair.indexOf("=");
    if (eq < 1) {
      process.stderr.write(`"${pair}" is not key=value\n`);
      return 1;
    }
    pairs.push([pair.slice(0, eq), pair.slice(eq + 1)]);
  }
  // --text-file, --source-file, --csv-file, --body-file: the new body, taken as written. key=... on the command line reads \n as a newline.
  const rawKeys = new Set<string>();
  for (const flag of fileFlags) {
    const key = SET_FILES[flag] as string;
    if (pairs.some(([k]) => k === key)) {
      process.stderr.write(`give ${key}=... or --${flag}, not both\n`);
      return 1;
    }
    const t = flag === "text-file" ? readText(p.f[flag] as string) : readSource(p.f[flag] as string);
    if (t === null) return 1;
    pairs.push([key, t.replace(/\r?\n$/, "")]);
    rawKeys.add(key);
  }
  // Who approves and when is written with status=approved. DOCTO_NOW pins the day, as it does for log.
  const approves = pairs.some(([k, v]) => k === "status" && v === "approved");
  if (allPending && approves) {
    process.stderr.write(`set --all-pending does not approve: it has no preview and no --base. Preview what it would approve with: ${CMD} approve ${shellWord(file)} --all-pending   (it prints the exact line that applies it). Nothing approved\n`);
    return 1;
  }
  if (p.f["include-templates"] === "1" && !approves) {
    process.stderr.write("--include-templates goes with status=approved\n");
    return 1;
  }
  if (p.f.by !== undefined && !approves) {
    process.stderr.write("--by names who approves: use it with status=approved\n");
    return 1;
  }
  if (p.f.by !== undefined) {
    const why = p.f.by.trim() === "" ? "needs a name (leave --by out to use git's user.name or $USER)" : badName(p.f.by);
    if (why) {
      process.stderr.write(`--by ${why}\n`);
      return 1;
    }
  }
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const approval = approves ? { by: approver(p.f.by), on: today(clock.now) } : undefined;
  let source = readSource(file);
  if (source === null) return 1;
  const original = source;
  let ids: string[];
  if (allPending) {
    const { doc, errors } = parseDoc(source, file);
    if (errors.length) {
      for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
      return 1;
    }
    // status=approved never gets here (refused above: approve --all-pending is the way), so every pending record is a target.
    ids = doc.records.filter((r) => r.status === "pending").map((r) => r.id);
    if (ids.length === 0) {
      process.stdout.write("nothing pending, no change\n");
      return 0;
    }
  } else {
    ids = (idArg as string).split(",").map((x) => x.trim());
    if (ids.some((x) => !x)) {
      process.stderr.write("--id has an empty id\n");
      return 1;
    }
    ids = [...new Set(ids)];
  }
  const typeOf = new Map(parseDoc(source, file).doc.records.map((r) => [r.id, r.type]));
  // note= on a chart is its annotations, a body part like csv: one record's, and never beside annotations=.
  const chartNote = pairs.some(([k]) => k === "note") && ids.some((x) => typeOf.get(x) === "chart");
  const bodyKey = pairs.find(([k]) => BODY_KEYS.includes(k))?.[0] ?? (chartNote ? "note" : undefined);
  if (ids.length > 1 && bodyKey) {
    process.stderr.write(`${bodyKey}= sets one record's body: name one id\n`);
    return 1;
  }
  let res: EditResult = { ok: true, source, id: ids[0] as string, at: 0 };
  const notes: string[] = [];
  const types = typeOf;
  for (const id of ids) {
    // On a chart, the keys that shape it (x, y, csv, note ...) are one edit, checked once on the result: x=, y= and csv= together are valid
    // when the new columns are in the new csv, though none of them is valid beside the old one. The rest go one at a time, in order.
    const chartKeys = types.get(id) === "chart" ? pairs.filter(([k]) => CHART_KEYS.includes(k)) : [];
    // At the place of the last of them, so a status= written before them is taken back by the content change, as when they are set one at a time.
    const lastAt = chartKeys.length < 2 ? -1 : pairs.map(([k]) => CHART_KEYS.includes(k)).lastIndexOf(true);
    for (const [at, [key, value]] of pairs.entries()) {
      if (at === lastAt) {
        res = setChart(source, file, { id, pairs: chartKeys, raw: rawKeys, ...(keepStatus ? { keepStatus: true } : {}) });
        if (!res.ok) {
          process.stderr.write(`${id}: `);
          break;
        }
        source = res.source;
        notes.push(...(res.notes ?? []));
        continue;
      }
      if (chartKeys.length >= 2 && CHART_KEYS.includes(key)) continue;
      res = setAttr(source, file, { id, key, value, ...(rawKeys.has(key) ? { raw: true } : {}), ...(keepStatus ? { keepStatus: true } : {}), ...(key === "status" && approval ? { approval } : {}), ...(key === "status" && p.f["include-templates"] === "1" ? { includeTemplates: true } : {}) });
      if (!res.ok) {
        process.stderr.write(`${id}: `);
        break;
      }
      source = res.source;
      notes.push(...(res.notes ?? []));
    }
    if (!res.ok) break;
  }
  // A later key=value in the same command can approve it again (text=... status=approved): only say what is still true.
  if (res.ok) {
    const now = parseDoc(res.source, file).doc.records;
    const still = [...new Set(notes)].filter((n) => now.find((r) => n.startsWith(`${r.id}: `))?.status === "pending");
    res = { ok: true, source: res.source, id: res.id, at: res.at, ...(still.length ? { notes: still } : {}) };
  }
  if (res.ok && allPending && !p.dry) process.stdout.write(`Set ${pairs.map(([k, v]) => `${k}=${v}`).join(" ")} on ${ids.length} pending record${ids.length === 1 ? "" : "s"}\n`);
  // Every record that was changed is named (the first ten of a long list), not only the last.
  const all = ids.length > 1 ? `Updated ${file} (${ids.length} records: ${ids.slice(0, 10).join(", ")}${ids.length > 10 ? `, and ${ids.length - 10} more` : ""})` : undefined;
  return finishEdit(file, original, res, p.dry, previewChange, all);
}

// shellWord (shell-safe words for a command the author is told to run) comes from setup.ts.

/**
 * approve: several records in one command. A dry run by default (what would change, and the line to run with --yes);
 * the stamp is the one `set status=approved` writes. A template placeholder is never approved without --include-templates.
 */
function approveCmd(args: string[]): number {
  const p = flags(args, ["by", "except", "base"], ["all-pending", "include-templates", "yes", "print-command"], [], true);
  const printOnly = typeof p !== "string" && p.f["print-command"] === "1";
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, ...named] = p.pos;
  const allPending = p.f["all-pending"] === "1";
  if (!file || (!allPending && named.length === 0)) {
    process.stderr.write(`usage: ${CMD} approve <file.md> <id> [<id> ...] [--yes]   |   approve <file.md> --all-pending [--except id,id] [--include-templates] [--yes]   (--by NAME says who; a dry run unless --yes)\n`);
    return 1;
  }
  if (p.f.by !== undefined) {
    const why = p.f.by.trim() === "" ? "needs a name (leave --by out to use git's user.name or $USER)" : badName(p.f.by);
    if (why) {
      process.stderr.write(`--by ${why}\n`);
      return 1;
    }
  }
  const ids = named.flatMap((x) => x.split(",")).map((x) => x.trim());
  if (ids.some((x) => !x)) {
    process.stderr.write("an id is empty\n");
    return 1;
  }
  const except = p.f.except === undefined ? [] : p.f.except.split(",").map((x) => x.trim());
  if (except.some((x) => !x)) {
    process.stderr.write("--except has an empty id\n");
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  // The hash of the file as read: a preview prints it, and --base refuses to apply to a file that is no longer that one.
  const applying = p.f.yes === "1" && !p.dry;
  const by = approver(p.f.by);
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const on = today(clock.now);
  // The images are read once: the base below and the stamps come from the same bytes.
  const figures = figuresOf(source, file);
  const plan = planApprove(source, file, { ...(allPending ? { allPending: true } : {}), ...(ids.length ? { ids } : {}), ...(except.length ? { except } : {}), ...(p.f["include-templates"] ? { includeTemplates: true } : {}), approval: { by, on }, figures });
  if (!plan.ok) {
    for (const e of plan.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  const apply = applying;
  if (apply && allPending && p.f.base === undefined) {
    process.stderr.write(`approve --all-pending --yes needs --base: run the preview first (leave --yes off) and paste the line it prints, which carries it. Nothing approved\n`);
    return 1;
  }
  // The hash binds the file as read and the records chosen (so --except and --include-templates are in it): a base from another selection does not match.
  const base = planBase(source, plan.approve.map((l) => l.id), by, file, figures);
  if (apply && p.f.base !== undefined && p.f.base !== base) {
    process.stderr.write(`${file} or the records chosen changed since the preview (or --base is not the one it printed): nothing approved. Run the preview again\n`);
    return 1;
  }
  if (printOnly && /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(file)) {
    process.stderr.write("--print-command cannot print a file name with a newline or control character in it: rename the file\n");
    return 1;
  }
  if (printOnly && applying) {
    process.stderr.write("--print-command only prints the line: leave --yes off\n");
    return 1;
  }
  if (!apply) {
    // Rebuilt from what was parsed (a --yes that is a flag's value stays), and tied to this file's hash: it approves what was shown.
    const again = `${CMD} approve ${[file, ...ids, ...(allPending ? ["--all-pending"] : []), ...(except.length ? ["--except", except.join(",")] : []), ...(p.f["include-templates"] ? ["--include-templates"] : []), ...(p.f.by !== undefined ? ["--by", p.f.by] : []), "--base", base, "--yes"].map(shellWord).join(" ")}`;
    const shown = `${previewApprove(plan, { file, by, on, again }).join("\n")}\n`;
    // --print-command: stdout is only the apply line (every word quoted, so no record text or file name can add a command); the preview goes to stderr.
    if (printOnly) {
      process.stderr.write(shown);
      if (plan.approve.length) process.stdout.write(`${again}\n`);
      return 0;
    }
    process.stdout.write(shown);
    return 0;
  }
  const n = plan.approve.length;
  if (!n) {
    process.stdout.write(`${nothingLine(plan, file)}, no change\n`);
    return 0;
  }
  const skipped = [plan.already.length ? `${plan.already.slice(0, 10).join(", ")}${plan.already.length > 10 ? ", and more" : ""}: already approved, left as ${plan.already.length === 1 ? "it is" : "they are"}` : "", plan.templates.length ? `${plan.templates.length} template placeholder${plan.templates.length === 1 ? "" : "s"} skipped` : "", plan.unshown.length ? `${plan.unshown.length} figure${plan.unshown.length === 1 ? "" : "s"} whose image is not on the page skipped (${plan.unshown.slice(0, 10).join(", ")})` : ""].filter(Boolean);
  const ids10 = plan.approve.slice(0, 10).map((l) => l.id);
  const done = `Approved ${n} record${n === 1 ? "" : "s"} in ${file}${by ? ` by ${by}` : ""} on ${on} (${ids10.join(", ")}${n > 10 ? `, and ${n - 10} more` : ""})${skipped.length ? `; ${skipped.join("; ")}` : ""}`;
  return finishEdit(file, source, { ok: true, source: plan.source, id: plan.id, at: 0, notes: plan.notes }, false, previewChange, done);
}

/**
 * edit: one record's body in the author's own editor. Only that text is in the temporary file; it comes back through
 * the same checks as set (the :: guard, the record's own parser, a parse of the whole doc) before the doc is written.
 */
function editCmd(args: string[]): number {
  const p = flags(args, [], ["keep-status"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, id] = p.pos;
  if (!file || !id || p.pos.length !== 2) {
    process.stderr.write(`usage: ${CMD} edit <file.md> <record-id> [--keep-status] [--dry-run]\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const e = editableText(source, file, id);
  if (!e.ok) {
    for (const m of e.errors) process.stderr.write(`${m}\n`);
    return 1;
  }
  const fileFlag = Object.entries(SET_FILES).find(([, k]) => k === e.key)?.[0] as string;
  const editor = process.env.EDITOR?.trim();
  if (!editor) {
    process.stderr.write(`${CMD} edit opens the record in your editor, and $EDITOR is not set. Set it (for example: export EDITOR=nano), or change the record without an editor: ${CMD} set ${file} ${id} --${fileFlag} <file>\n`);
    return 1;
  }
  const dir = mkdtempSync(join(tmpdir(), `${CMD}-edit-`));
  const tmp = join(dir, `${id}.${e.key === "csv" ? "csv" : e.key === "text" ? "md" : "txt"}`);
  writeFileSync(tmp, `${e.text}\n`);
  const kept = `Your text is kept in ${tmp}. Fix it there and run: ${CMD} set ${file} ${id} --${fileFlag} ${tmp}`;
  const run = spawnSync(`${editor} "${tmp.replace(/(["\\$`])/g, "\\$1")}"`, { shell: true, stdio: "inherit" });
  if (run.error || run.status !== 0) {
    rmSync(dir, { recursive: true, force: true });
    process.stderr.write(`the editor (${editor}) ${run.error ? `could not be started: ${run.error.message}` : `exited with ${run.status ?? run.signal}`}, nothing written\n`);
    return 1;
  }
  const text = readFileSync(tmp, "utf8").replace(/\r\n/g, "\n").replace(/\n+$/, "");
  if (text === e.text.replace(/\r\n/g, "\n").replace(/\n+$/, "")) {
    rmSync(dir, { recursive: true, force: true });
    process.stdout.write(`No change: ${id} left as it was\n`);
    return 0;
  }
  // The doc may have been changed while the editor was open: this edit was made against the text as it was.
  if (readSource(file) !== source) {
    process.stderr.write(`${file} changed while the editor was open, nothing written. ${kept}\n`);
    return 1;
  }
  const res = setAttr(source, file, { id, key: e.key, value: text, raw: true, ...(p.f["keep-status"] ? { keepStatus: true } : {}) });
  if (!res.ok) {
    for (const m of res.errors) process.stderr.write(`${m}\n`);
    process.stderr.write(`${kept}\n`);
    return 1;
  }
  // A dry run writes nothing, so what was typed is kept: it is the only copy.
  if (p.dry) {
    const code = finishEdit(file, source, res, true);
    process.stdout.write(`Your text is kept in ${tmp}. To apply it: ${CMD} set ${file} ${id} --${fileFlag} ${tmp}\n`);
    return code;
  }
  rmSync(dir, { recursive: true, force: true });
  return finishEdit(file, source, res, false);
}

function log(args: string[]): number {
  const p = flags(args, ["text", "text-file", "by", "date", "source", "url", "supersedes", "section", "id", "state"]);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const file = p.pos[0];
  if (!file || p.pos.length > 1) {
    process.stderr.write(`usage: ${CMD} log <file.md> --text T --by NAME [--date YYYY-MM-DD] [--state STATE] [--source KIND] [--url URL] [--supersedes ID] [--section S] [--dry-run]\n`);
    return 1;
  }
  const f = p.f as Record<string, string | undefined>;
  if (f.text && f["text-file"]) {
    process.stderr.write("give --text or --text-file, not both\n");
    return 1;
  }
  let text = f.text;
  let raw = false;
  if (f["text-file"]) {
    const t = readText(f["text-file"]);
    if (t === null) return 1;
    text = t;
    raw = true;
  }
  if (!text) {
    process.stderr.write(`${CMD} log needs --text or --text-file\n`);
    return 1;
  }
  if (!f.by) {
    process.stderr.write(`${CMD} log needs --by (who decided)\n`);
    return 1;
  }
  const source = readSource(file);
  if (source === null) return 1;
  const opt = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  // DOCTO_NOW pins the clock (an ISO time), so "defaults to today" can be tested.
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const now = clock.now;
  const res = logDecision(source, file, opt({ now, text, by: f.by, date: f.date, source: f.source, url: f.url, supersedes: f.supersedes, section: f.section, id: f.id, state: f.state, ...(raw ? { raw: true } : {}) }));
  if (!res.ok) {
    for (const e of res.errors) process.stderr.write(`${e}\n`);
    return 1;
  }
  if (p.dry) {
    process.stdout.write(`${previewChange(source, res.source)}\ndry run: ${file} not written (would log ${res.id})\n`);
    return 0;
  }
  try {
    writeDoc(file, source, res.source, res.id);
  } catch (e) {
    process.stderr.write(`Cannot write ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const d = parseDoc(res.source, file).doc.records.find((r) => r.id === res.id)?.decision;
  process.stdout.write(`Logged ${res.id} in ${file} (${d?.date}, ${d?.source}${d?.supersedes ? `, will supersede ${d.supersedes} once it is approved: ${CMD} set ${file} ${res.id} status=approved` : ""})\n`);
  return 0;
}

function setDocCmd(args: string[]): number {
  const p = flags(args, []);
  if (typeof p === "string") {
    process.stderr.write(`${p}\n`);
    return 1;
  }
  const [file, ...rest] = p.pos;
  if (!file || rest.length === 0) {
    process.stderr.write(`usage: ${CMD} set-doc <file.md> [title="New title"] [status=researching|decided|built|shipped|archived] [created=YYYY-MM-DD] [shared=YYYY-MM-DD] [--dry-run]\n`);
    return 1;
  }
  let source = readSource(file);
  if (source === null) return 1;
  const original = source;
  let res: EditResult = { ok: true, source, id: "", at: 0 };
  const keys: string[] = [];
  for (const pair of rest) {
    const eq = pair.indexOf("=");
    if (eq < 1) {
      process.stderr.write(`"${pair}" is not key=value\n`);
      return 1;
    }
    res = setDoc(source, file, { key: pair.slice(0, eq), value: pair.slice(eq + 1) });
    if (!res.ok) break;
    source = res.source;
    keys.push(pair.slice(0, eq));
  }
  return finishEdit(file, original, res, p.dry, previewChange, `Updated ${file} (${keys.join(", ")})`);
}

function verifyCmd(args: string[]): number {
  const p = flags(args, ["days", "until", "by"], ["clear"]);
  if (typeof p === "string") { process.stderr.write(`${p}\n`); return 1; }
  const [file, ...rest] = p.pos;
  if (!file || rest.length) { process.stderr.write(`usage: ${CMD} verify <file.md> [--days N | --until YYYY-MM-DD] [--by NAME] [--clear] [--dry-run]\n`); return 1; }
  const clear = p.f.clear === "1";
  if (clear && (p.f.days !== undefined || p.f.until !== undefined || p.f.by !== undefined)) { process.stderr.write("--clear takes no other flag\n"); return 1; }
  if (p.f.days !== undefined && p.f.until !== undefined) { process.stderr.write("give --days or --until, not both\n"); return 1; }
  const clock = pinnedDate();
  if ("error" in clock) { process.stderr.write(`${clock.error}\n`); return 1; }
  const on = today(clock.now);
  let until = p.f.until;
  if (until === undefined) {
    const raw = p.f.days ?? "90";
    if (!/^[0-9]{1,4}$/.test(raw) || Number(raw) < 1 || Number(raw) > 3650) { process.stderr.write("--days is a whole number from 1 to 3650\n"); return 1; }
    until = addDays(on, Number(raw));
  }
  const by = clear ? "" : approver(p.f.by);
  if (!clear && !by) { process.stderr.write("no name to stamp: pass --by NAME, or set git's user.name\n"); return 1; }
  const source = readSource(file);
  if (source === null) return 1;
  const res = verifyDoc(source, file, clear ? { clear: true } : { by, on, until });
  return finishEdit(file, source, res, p.dry, previewChange, clear ? `Took the verification off ${file}` : `Verified ${file}: by ${plainMsg(by)} on ${on}, next check ${until}`);
}

function graph(args: string[]): number {
  const json = args.includes("--json");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    process.stderr.write(`${CMD} graph needs a file\n`);
    return 1;
  }
  let source: string;
  try {
    source = readFileSync(file, "utf8");
  } catch (e) {
    process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
    return 1;
  }
  const { doc, errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}\n`);
    return 1;
  }
  const g = buildGraph(doc);
  if (json) {
    // What a review script asks: is it approved, where does a decision stand, where does evidence come from, what backs a claim.
    const byId = new Map(doc.records.map((r) => [r.id, r]));
    const shown = new Map(decisionModel(doc).items.map((t) => [t.r.id, t.state]));
    const nodes = g.nodes.map((n) => {
      const r = byId.get(n.id);
      if (r?.type === "decision") return { ...n, state: shown.get(n.id) ?? n.state };
      if (r?.type !== "claim") return n;
      const c = claimConfidence(doc, r);
      return { ...n, confidence: { computed: c.derived, author_set: r.confidence ?? null, approved_evidence: c.evidence, pending_evidence: c.pending, sourced_evidence: c.sourced, open_conflicts: c.disputed, unsupported: c.unsupported } };
    });
    process.stdout.write(`${JSON.stringify({ nodes, edges: g.edges, edge_kinds: EDGE_KINDS }, null, 2)}\n`);
  }
  else for (const e of g.edges) process.stdout.write(`${e.from} --${e.kind}--> ${e.to}\n`);
  return 0;
}

const arg = process.argv[2];

async function serve(args: string[], /** new --guided: the doc to create once the server is listening, and the line to print for it. */ fresh?: { source: string; created: string }, /** docto start: the runner is on from the first moment, the browser is opened, and a taken default port falls back to a free one. */ start?: { open: boolean; retryFree: boolean }): Promise<number> {
  const guide = fresh !== undefined;
  let file: string | undefined;
  let port = 4747;
  let author = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--port" || a === "-p") {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 0 || n > 65535) {
        process.stderr.write("--port needs a number from 0 to 65535\n");
        return 1;
      }
      port = n;
    } else if (a === "--author") author = true;
    else if (a !== undefined && a.startsWith("--")) {
      process.stderr.write(`${CMD} serve: unknown flag ${a.replace(/[^\x21-\x7e]/g, "?").slice(0, 40)}\n`);
      return 1;
    } else if (file === undefined) file = a;
  }
  if (!file) {
    process.stderr.write(`${CMD} serve needs a file\n`);
    return 1;
  }
  let source: string;
  if (fresh) {
    // Checked before anything is started or written: the file must not exist and its folder must.
    if (existsSync(file)) {
      process.stderr.write(`${file} already exists, not overwriting\n`);
      return 1;
    }
    if (!existsSync(dirname(resolve(file)))) {
      process.stderr.write(`Cannot write ${file}: the folder ${dirname(resolve(file))} does not exist\n`);
      return 1;
    }
    source = fresh.source;
  } else {
    try {
      source = readFileSync(file, "utf8");
    } catch (e) {
      process.stderr.write(`Cannot read ${file}: ${(e as Error).message}\n`);
      return 1;
    }
  }
  const { errors } = parseDoc(source, file);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`${formatError(e)}\n`);
    process.stderr.write(`${errors.length} error${errors.length === 1 ? "" : "s"}, not serving\n`);
    return 1;
  }
  try {
    let server: Awaited<ReturnType<typeof startServer>>;
    try {
      server = await startServer({ file, port, author, ...(start ? { runner: true } : {}) });
    } catch (e) {
      if (!(start?.retryFree && (e as NodeJS.ErrnoException).code === "EADDRINUSE")) throw e;
      server = await startServer({ file, port: 0, author, runner: true });
    }
    if (fresh) {
      // The server is listening: only now is the file made. If that fails the server stops and nothing is left behind.
      try {
        writeFileSync(file, fresh.source, { flag: "wx" });
      } catch (e) {
        server.close();
        process.stderr.write((e as NodeJS.ErrnoException).code === "EEXIST" ? `${file} already exists, not overwriting\n` : `Cannot write ${file}: ${(e as Error).message}\n`);
        return 1;
      }
      process.stdout.write(fresh.created);
    }
    // Ctrl-C or a kill: close the server, which stops the agent runner (its turn is answered "Stopped." and its process group killed).
    // The loop then drains on its own; the timer is only a backstop and does not keep the process alive.
    const shutdown = (): void => {
      try { server.close(); server.closeAllConnections(); } catch { /* already closed */ }
      setTimeout(() => process.exit(0), 7000).unref();
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
    server.once("close", () => {
      process.off("SIGINT", shutdown);
      process.off("SIGTERM", shutdown);
    });
    const addr = server.address();
    const bound = typeof addr === "object" && addr ? addr.port : port;
    process.stdout.write(`Serving ${file} at http://${BIND_HOST}:${bound}/${guide ? "?guide=1" : ""} (reviews in ${join(dirname(file), "reviews")})${author ? " AUTHOR MODE: the viewer can edit this file" : ""}\n`);
    if (start?.open) openBrowser(`http://${BIND_HOST}:${bound}/`);
  } catch (e) {
    process.stderr.write(`Cannot start server: ${(e as Error).message}\n`);
    return 1;
  }
  return 0;
}

/** The browser, by the OS's own opener: argv only, no shell, detached, and a failure to open is not ours to report. */
function openBrowser(url: string): void {
  try {
    const child = spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { stdio: "ignore", detached: true });
    child.on("error", () => { /* no opener here: the printed address is enough */ });
    child.unref();
  } catch { /* same */ }
}

/** The newest doc in a folder or one level down: the most recently changed .md that parses with no errors. Reviews, .docto, node_modules and dot folders are not looked in. */
function newestDoc(folder: string): string | undefined {
  const found: { path: string; at: number }[] = [];
  const take = (dir: string, names: string[]): void => {
    for (const name of names) {
      if (!name.toLowerCase().endsWith(".md") || deniedSegment(name)) continue;
      const path = join(dir, name);
      try {
        const st = lstatSync(path);
        if (st.isFile()) found.push({ path, at: st.mtimeMs });
      } catch { /* gone or unreadable: not a candidate */ }
    }
  };
  let top;
  try { top = readdirSync(folder, { withFileTypes: true }); } catch { return undefined; }
  take(folder, top.filter((d) => d.isFile()).map((d) => d.name));
  for (const d of top) {
    if (!d.isDirectory() || d.name.startsWith(".") || d.name === "reviews" || d.name === "node_modules" || deniedSegment(d.name)) continue;
    try { take(join(folder, d.name), readdirSync(join(folder, d.name), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name)); } catch { /* skipped */ }
  }
  found.sort((a, b) => b.at - a.at);
  for (const f of found) {
    try {
      if (statSync(f.path).size > 5 * 1024 * 1024) continue;
      if (parseDoc(readFileSync(f.path, "utf8"), f.path).errors.length === 0) return f.path;
    } catch { /* not a doc */ }
  }
  return undefined;
}

/** docto start [folder] [--port N] [--no-open]: serve --author on the newest doc, runner on, browser opened. */
/** `record import`: a recording a static page saved (a .docto-rec file) into walkthroughs/ beside the doc, as a reader's. */
async function recordCmd(args: string[]): Promise<number> {
  const usage = `usage: ${CMD} record import [<doc.md>] <file${REC_EXT}> [--reader NAME] [--force]\n`;
  if (args[0] !== "import") { process.stderr.write(usage); return 1; }
  const pos: string[] = [];
  let reader: string | undefined;
  let force = false;
  for (let i = 1; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--reader") {
      const v = args[++i];
      if (v === undefined) { process.stderr.write(`--reader needs a name\n${usage}`); return 1; }
      reader = v;
    } else if (a === "--force") force = true;
    else if (a.startsWith("-")) { process.stderr.write(`${CMD} record import: unknown flag ${a.replace(/[^\x21-\x7e]/g, "?").slice(0, 40)}\n${usage}`); return 1; }
    else pos.push(a);
  }
  if (pos.length < 1 || pos.length > 2) { process.stderr.write(usage); return 1; }
  let doc: string;
  const rec = pos[pos.length - 1] as string;
  if (pos.length === 2) doc = resolve(pos[0] as string);
  else {
    const named = await recordingDocName(rec);
    if (!named.ok) { process.stderr.write(`${named.error}\n`); return 1; }
    doc = resolve(named.doc);
    if (!existsSync(doc)) { process.stderr.write(`the recording was made on ${named.doc}, which is not in this folder: run this beside it, or give the doc as record import <doc.md> <file>\n`); return 1; }
  }
  const r = await importRecording(doc, rec, { ...(reader !== undefined ? { reader } : {}), force });
  if (!r.ok) { process.stderr.write(`${r.error}\n`); return 1; }
  const where = `${basename(dirname(r.dir))}/${r.id}`;
  process.stderr.write(`Imported ${String(r.manifest.reader)}'s recording into ${where}${r.manifest.sig ? "" : ` (unsigned: the listen key in ~/.${STORAGE_PREFIX} is missing or not safe, so ${CMD} listen will not report it)`}\n`);
  process.stdout.write(`${where}\n`);
  return 0;
}

async function startCmd(args: string[]): Promise<number> {
  let folder: string | undefined;
  let port: string | undefined;
  let open = true;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--port" || a === "-p") {
      const v = args[++i];
      const n = Number(v);
      if (v === undefined || v === "" || !Number.isInteger(n) || n < 0 || n > 65535) {
        process.stderr.write("--port needs a number from 0 to 65535\n");
        return 1;
      }
      port = v;
    } else if (a === "--no-open") open = false;
    else if (a.startsWith("-")) {
      process.stderr.write(`${CMD} start: unknown flag ${a.replace(/[^\x21-\x7e]/g, "?").slice(0, 40)}\n`);
      return 1;
    } else if (folder === undefined) folder = a;
    else {
      process.stderr.write(`${CMD} start takes one folder\n`);
      return 1;
    }
  }
  const dir = folder ?? ".";
  let real: string;
  try {
    if (!statSync(dir).isDirectory()) throw new Error("not a folder");
    real = realpathSync.native(dir);
  } catch {
    process.stderr.write(`${CMD} start: ${plainMsg(dir)} is not a folder\n`);
    return 1;
  }
  if (real === "/" || real === realpathSync.native(homedir())) {
    process.stderr.write(`${CMD} start: pick a folder with your docs in it, not ${real === "/" ? "/" : "your home folder"}\n`);
    return 1;
  }
  const file = newestDoc(dir);
  if (!file) {
    // No doc yet: a start page on the same port (start-page.ts). It makes the guided doc or imports a file, then the doc's own server takes the port.
    try {
      const page = await startEmptyServer({ dir, port: port !== undefined ? Number(port) : 4747, retryFree: port === undefined, runner: true, clock: pinnedDate, onDoc: (made) => process.stdout.write(`Created ${plainMsg(made)}\nServing ${plainMsg(made)} at http://${BIND_HOST}:${page.port}/ AUTHOR MODE: the viewer can edit this file\n`) });
      const shutdown = (): void => {
        page.close();
        setTimeout(() => process.exit(0), 7000).unref();
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
      process.stdout.write(`No doc in ${plainMsg(dir)} yet: start one at http://${BIND_HOST}:${page.port}/\n`);
      if (open) openBrowser(`http://${BIND_HOST}:${page.port}/`);
    } catch (e) {
      process.stderr.write(`Cannot start server: ${(e as Error).message}\n`);
      return 1;
    }
    return 0;
  }
  return serve([file, "--author", ...(port !== undefined ? ["--port", port] : [])], undefined, { open, retryFree: port === undefined });
}

// The reader of our output went away (check | head -1): that is not an error. Stop quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (e: NodeJS.ErrnoException) => {
    if (e.code === "EPIPE") process.exit(0);
    throw e;
  });
}

// A file system error nothing above caught (a read-only doc, a full disk) is one line, not a stack trace.
process.on("uncaughtException", (e: NodeJS.ErrnoException) => {
  if (e && typeof e.code === "string" && typeof e.syscall === "string") process.stderr.write(`Cannot ${e.syscall === "open" || e.syscall === "write" || e.syscall === "mkdir" ? "write" : e.syscall} ${e.path ?? "the file"}: ${e.message}\n`);
  else process.stderr.write(`${e?.stack ?? String(e)}\n`);
  process.exit(1);
});

// <command> --help, <command> -h, help <command>: that command's own page. Nothing is read or written.
const rest = process.argv.slice(3);
const known = arg !== undefined && COMMANDS.some((c) => c.name === arg);
// --help is help where a flag can stand. Straight after a flag that takes a value it is that value (--text "--help").
const NO_VALUE = ["--clear", "--dry-run", "--first", "--all-pending", "--keep-status", "--list", "--force", "--guided", "--author", "--no-open", "--strict", "--json", "--serve", "--check", "--no-approvers", "--excerpts", "--all", "--yes", "--print-command", "--include-templates", "--md", "--slack", "--mark-pending", "--zip", "--help"];
const takesValue = (a: string): boolean => /^-/.test(a) && !NO_VALUE.includes(a);
const helpAt = rest.findIndex((a, i) => a === "--help" && !(i > 0 && takesValue(rest[i - 1] as string) && !(i > 1 && takesValue(rest[i - 2] as string))));
const asksHelp = known && arg !== "help" && (helpAt >= 0 || rest[0] === "-h" || rest[1] === "-h");
if (arg === undefined || arg === "--help" || arg === "-h" || (arg === "help" && rest.length === 0)) {
  process.stdout.write(overview() + HELP);
} else if (asksHelp || arg === "help") {
  const words = rest.filter((a) => a !== "--help" && a !== "-h");

  const name = arg === "help" ? (words[0] ?? "help") : arg;
  const more = arg === "help" ? words.slice(1) : words;
  const page = commandHelp(name, more, HELP);
  if (page !== null) process.stdout.write(page);
  else {
    process.stderr.write(COMMANDS.some((c) => c.name === name) ? `${CMD} ${name} has no record type "${more[0]}". Types: ${Object.keys(ADD_FLAGS).join(", ")}\n` : `${CMD} has no command "${name}". Commands: ${COMMANDS.map((c) => c.name).join(", ")}\n`);
    process.exitCode = 1;
  }
} else if (arg === "--version" || arg === "-v") {
  process.stdout.write("0.0.1\n");
} else if (arg === "check") {
  process.exitCode = check(process.argv.slice(3));
} else if (arg === "cite-check") {
  process.exitCode = citeCheckCmd(process.argv.slice(3));
} else if (arg === "mock-tokens") {
  process.exitCode = mockTokensCmd(process.argv.slice(3));
} else if (arg === "graph") {
  process.exitCode = graph(process.argv.slice(3));
} else if (arg === "add") {
  process.exitCode = add(process.argv.slice(3));
} else if (arg === "new") {
  Promise.resolve(create(process.argv.slice(3))).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else if (arg === "import") {
  process.exitCode = importCmd(process.argv.slice(3));
} else if (arg === "move") {
  process.exitCode = move(process.argv.slice(3));
} else if (arg === "log") {
  process.exitCode = log(process.argv.slice(3));
} else if (arg === "verify") {
  process.exitCode = verifyCmd(process.argv.slice(3));
} else if (arg === "set-doc") {
  process.exitCode = setDocCmd(process.argv.slice(3));
} else if (arg === "set") {
  process.exitCode = set(process.argv.slice(3));
} else if (arg === "approve") {
  process.exitCode = approveCmd(process.argv.slice(3));
} else if (arg === "edit") {
  process.exitCode = editCmd(process.argv.slice(3));
} else if (arg === "reviews") {
  process.exitCode = reviewsCmd(process.argv.slice(3));
} else if (arg === "log-changes") {
  process.exitCode = logChangesCmd(process.argv.slice(3));
} else if (arg === "undo") {
  process.exitCode = undoCmd(process.argv.slice(3));
} else if (arg === "versions") {
  process.exitCode = versionsCmd(process.argv.slice(3));
} else if (arg === "rename-id") {
  process.exitCode = renameIdCmd(process.argv.slice(3));
} else if (arg === "rename-section" || arg === "delete-section") {
  process.exitCode = sectionCmd(arg, process.argv.slice(3));
} else if (arg === "delete") {
  process.exitCode = del(process.argv.slice(3));
} else if (arg === "build") {
  process.exitCode = build(process.argv.slice(3));
} else if (arg === "library") {
  libraryCmd(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else if (arg === "mcp") {
  mcpCmd(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else if (arg === "setup") {
  process.exitCode = setupCmd(process.argv.slice(3));
} else if (arg === "share") {
  process.exitCode = shareCmd(process.argv.slice(3));
} else if (arg === "export") {
  process.exitCode = exportCmd(process.argv.slice(3));
} else if (arg === "refs") {
  process.exitCode = refsCmd(process.argv.slice(3));
} else if (arg === "actions") {
  process.exitCode = actionsCmd(process.argv.slice(3));
} else if (arg === "diff-import") {
  process.exitCode = diffImportCmd(process.argv.slice(3));
} else if (arg === "announce") {
  process.exitCode = announceCmd(process.argv.slice(3));
} else if (arg === "listen") {
  process.exitCode = listenCmd(process.argv.slice(3));
} else if (arg === "say") {
  process.exitCode = sayCmd(process.argv.slice(3));
} else if (arg === "record") {
  recordCmd(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else if (arg === "start") {
  startCmd(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else if (arg === "serve") {
  serve(process.argv.slice(3)).then((code) => {
    if (code !== 0) process.exitCode = code;
  });
} else {

  process.stderr.write(`Unknown command: ${arg}\n\n${overview()}`);
  process.exitCode = 1;
}
