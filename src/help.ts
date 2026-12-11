// Per-command help: `docto <command> --help` and `docto help <command>`. One entry per command (what it is for, its
// usage lines, flags, examples, exit codes). The flags `add` takes per record type live here too, so the help and the
// command read one table; the keys `set` takes come from edit.ts (settableHelp), the table set itself refuses from.
import { CMD } from "./brand.js";
import { TEXT_TYPES, settableHelp } from "./edit.js";

const COMMON = ["section", "after", "id"];
/** add <kind>: the value flags it takes. (--first and --dry-run are switches every kind but section takes.) */
export const ADD_FLAGS: Record<string, string[]> = {
  chart: [...COMMON, "kind", "x", "y", "unit", "caption", "csv", "csv-file", "source", "depth", "audience", "compare", "compare-label", "overlay", "overlay-label", "overlay-unit", "series", "n", "min-n", "annotations"],
  summary: [...COMMON, "lens", "text", "text-file", "depth"],
  ...Object.fromEntries(TEXT_TYPES.map((t) => [t, [...COMMON, "text", "text-file", "depth", "audience", ...(t === "evidence" ? ["for", "src"] : []), ...(t === "claim" ? ["evidence", "evidence-source", "evidence-text"] : []), ...(t === "answer" ? ["cites"] : []), ...(t === "note" ? ["tone"] : []), ...(t === "decision" ? ["date", "by", "state", "source", "url", "supersedes"] : []), ...(t === "action" ? ["owner", "due", "state"] : []), ...(t === "assumption" ? ["state"] : []), ...(t === "requirement" ? ["priority", "state"] : [])]])),
  conflict: [...COMMON, "between", "text", "text-file", "depth", "audience"],
  problem: [...COMMON, "text", "text-file", "source", "url", "from", "date", "ask", "depth", "audience"],
  impact: [...COMMON, "who", "count", "of", "unit", "source", "confidence", "text", "text-file", "depth", "audience"],
  options: [...COMMON, "criteria", "option", "chosen", "caption", "depth", "audience"],
  figure: [...COMMON, "file", "src", "alt", "caption", "captured", "url", "hotspot", "depth", "audience"],
  diagram: [...COMMON, "caption", "source", "source-file", "depth"],
  flow: [...COMMON, "caption", "source", "source-file", "depth"],
  sequence: [...COMMON, "caption", "source", "source-file", "depth"],
  timeline: [...COMMON, "caption", "source", "source-file", "depth"],
  schema: [...COMMON, "caption", "source", "source-file", "migration", "depth"],
  mock: [...COMMON, "caption", "template", "body-file", "start", "depth"],
  section: ["id", "title", "after"],
};

/** add <kind>: the flags it cannot do without. */
export const ADD_REQUIRED: Record<string, string[]> = {
  ...Object.fromEntries(TEXT_TYPES.map((t) => [t, t === "evidence" ? ["for"] : ["section"]])),
  chart: ["section", "x", "y", "unit", "caption"], summary: ["section"], conflict: ["between"], problem: ["section", "source"],
  impact: ["section", "who", "count", "unit"], options: ["section", "criteria", "option"], figure: ["section", "alt"], section: ["id", "title"],
  diagram: ["section", "caption"], flow: ["section", "caption"], sequence: ["section", "caption"], timeline: ["section", "caption"], schema: ["section", "caption"], mock: ["section", "caption"],
};

const ADD_SUMMARY: Record<string, string> = {
  note: "plain writing: paragraphs, lists, quotes, tables. Not a claim: no evidence expected. --tone info|warn|tip makes it a callout",
  claim: "a statement the doc makes (back it with evidence)",
  evidence: "what backs a claim or a decision, and where it comes from",
  decision: "a decision, with who took it, when and where",
  risk: "something that could go wrong",
  term: "a word the reader needs explained",
  goal: "what the work is meant to achieve",
  action: "a task: who owns it, when it is due, open, done or blocked",
  assumption: "something taken as true: unchecked, holds or broken (evidence can point at it)",
  requirement: "what the work must, should or could do: open, met or dropped",
  answer: "a reply to a reader's question, citing the records it relies on",
  summary: "the lead of a section: the short version the page draws first",
  conflict: "two records that disagree",
  problem: "the customer's own words that start the doc",
  impact: "who is affected and how many, as a stat tile",
  options: "2 to 4 options compared on the same criteria",
  figure: "a screenshot or photo with numbered hotspots",
  chart: "a bar, line or dot chart from csv",
  diagram: "a Mermaid flowchart or sequence diagram",
  flow: "a flow of boxes and arrows the reader can play step by step",
  sequence: "who calls whom over time",
  timeline: "dated events in order",
  schema: "database tables, columns, keys and what a change adds, removes or alters, with a Before/After switch and an ERD",
  mock: "a clickable screen mock",
  section: "a new section in the doc's frontmatter",
};

/** What a flag means. A kind's own wording wins (kind:flag), else the shared one. */
const FLAG_WORDS: Record<string, string> = {
  section: "S   The section id the record goes in",
  "evidence:section": "S   Section (default: the section of the record it is for)",
  "conflict:section": "S   Section (default: the section of the first record named in --between)",
  after: "ID   Put it straight after this record (default: last in the section)",
  "section:after": "SECTION   Put it after this section (default: last)",
  id: "ID   Name the record yourself (letters, digits, _ or -, starting with a letter; refused if in use)",
  "section:id": "ID   The section's id, as records name it in section=",
  title: "T   The section's title, as readers see it",
  text: "T   The text (\\n is read as a newline)",
  "text-file": "F   The text from a file, or - for stdin (many lines: cat note.txt | ... --text-file -), taken as written. Same checks and size limit as --text. Give --text or --text-file",
  "impact:text": "NOTE   A note under the number",
  depth: "D   author attribute: summary, detail or appendix; detail folds next to what it explains (default detail)",
  "summary:depth": "D   author attribute: summary, detail or appendix; detail folds next to what it explains (default summary: it is the lead)",
  audience: "A   old attribute, po, eng, vis comma separated: still read from old files, ignored by the viewer",
  for: "ID   The claim, decision or assumption this supports",
  tone: "T   info, warn or tip: a quiet ruled callout (warn only for a caution). Leave it off for plain text",
  cites: "ID[,ID]   The records the answer relies on (each must exist)",
  src: "SOURCE   Where it comes from: an https link, a path in the repo (src/a.ts:42) or plain words",
  "figure:src": "PATH   An image already under the doc's folder (assets/name.png). Give --file or --src",
  captured: "YYYY-MM-DD   The day the still was captured (a Figma frame, a Loom frame, a dashboard); check warns once it is older than refs-stale-days",
  "figure:url": "URL   An https link to the design the still was taken from; the caption links it",
  evidence: '"source|text"   Also write an evidence record for the claim in the same edit (the source ends at the first |: for a source that holds one, use --evidence-source and --evidence-text)',
  "evidence-source": 'SOURCE   The evidence\'s source, on its own (it may hold a |). Give with --evidence-text, not with --evidence',
  "evidence-text": "T   The evidence's text (\\n is read as a newline). Give with --evidence-source",
  date: "YYYY-MM-DD   When",
  by: "NAME   Who decided",
  state: "S   proposed, made, superseded or rejected (default made)",
  "action:state": "S   open, done or blocked (default open)",
  "assumption:state": "S   unchecked, holds or broken (default unchecked)",
  "requirement:state": "S   open, met or dropped (default open)",
  owner: "NAME   Who owns the action: plain text, no markup (check warns without one)",
  due: "YYYY-MM-DD   The day the action is due (check warns when it is open and past)",
  priority: "P   must, should or could (check warns without one)",
  source: "KIND   Where it was decided: slack, ticket, notion, verbal, meeting, email, github (a PR or review), doc (another doc) or recording (a Loom or call recording)",
  "problem:source": "KIND   Where the words come from: slack, email, meeting, ticket, call or other",
  "impact:source": "TEXT   Where the number comes from (check warns without one)",
  "chart:source": "ID   The record the numbers come from",
  "diagram:source": 'TEXT   The Mermaid source ("flowchart LR\\nA-->B"). Give --source or --source-file',
  "flow:source": 'TEXT   The flow ("flowchart LR\\nA[Box] -->|label| B{Choice}\\nlink B record-id"). Give --source or --source-file',
  "sequence:source": 'TEXT   The sequence ("participants A, B\\nA->>B: label"). Give --source or --source-file',
  "schema:source": 'TEXT   The tables ("table orders" then one column per line: "+ status text not null"; marks + - ~, ~ takes was:). Give --source or --source-file',
  migration: "REF   The migration that makes the change, cited like evidence: repo:db/m.sql#L10-L24",
  "timeline:source": 'TEXT   The events ("2026-01-15 | label | text"). Give --source or --source-file',
  "source-file": "F   The source from a file, taken as written",
  url: "URL   An https link to it",
  supersedes: "ID   The decision this one replaces (takes effect once this one is made and approved)",
  between: "ID-A,ID-B   The two records that disagree",
  from: "NAME   Who said it",
  ask: "QUESTION   A follow-up question still to answer (repeat the flag)",
  who: "WHO   Who is affected",
  count: "N   How many",
  of: "N   Out of how many",
  unit: "U   The unit of the number. On a chart, % or percent draws the axis 0 to 100% and refuses a value outside it",
  confidence: "1-5   How sure the number is: 1 a guess, 5 counted",
  criteria: '"effort | risk | undo"   The criteria every option is compared on',
  option: '"A | Title | value | value"   One option: key, title, one value per criterion (repeat the flag, 2 to 4 times)',
  chosen: "KEY   The winning option's key",
  caption: "C   The caption under it",
  file: "IMAGE   An image to copy into assets/ next to the doc (png, jpg, webp or gif, at most 2 MB)",
  alt: "TEXT   What the image shows, for a reader who cannot see it",
  hotspot: '"x,y,label"   A numbered dot, x and y in percent of the image (repeat the flag, at most 12)',
  kind: "K   bar, line, dot, stacked or area (default bar). Stacked and area stack the --series columns on y",
  x: "COL   The csv column on the x axis",
  y: "COL   The csv column on the y axis",
  csv: '"a,b\\nx,1"   The data. Give --csv or --csv-file',
  "csv-file": "F   The data from a csv file",
  compare: "COL   A second series in the same unit, drawn as dashed outlines",
  "compare-label": "L   Its name in the legend",
  overlay: "COL   A second series on its own scale, drawn as a line",
  "overlay-label": "L   Its name in the legend",
  "overlay-unit": "U   Its unit",
  series: "COL,COL   kind=stacked or kind=area: the csv columns stacked on y, in order, same unit (up to 3; no negatives; an empty cell adds nothing)",
  n: "COL   The csv column of sample sizes (whole numbers), shown as n=42 under each label. A column called n is read without this flag",
  "min-n": "N   Hatch (amber) a bar or point whose n is under N. Needs an n column",
  annotations: '"x-label | text"   Up to 6 numbered notes, each on one row (\\n between notes)',
  lens: "L   accepted and ignored: there is one view (the po summary is the one drawn)",
  template: "NAME   A ready-made mock: login",
  "body-file": "F   The mock's screens and flow, from a file (with --start)",
  start: "SCREEN   The screen the mock opens on",
};

const ADD_EXAMPLES: Record<string, string[]> = {
  claim: ['add claim doc.md --section impact --text "Holds expire early under load." --evidence "docs/bench.md|4 of 10 holds were lost"', 'add claim doc.md --section impact --text "Holds expire early." --evidence-source "bench | week 48" --evidence-text "4 of 10 holds were lost"'],
  answer: ['add answer doc.md --section impact --cites claim-impact-ab3f --text "Because the hold timer starts at checkout."'],
  evidence: ['add evidence doc.md --for claim-impact-ab3f --text "A second run lost 5 of 10." --src docs/bench.md'],
  decision: ['add decision doc.md --section decide --text "Extend the hold to 15 minutes." --by Dana --date 2026-12-01 --source meeting'],
  risk: ['add risk doc.md --section decide --text "Longer holds lower the sell-through on busy nights."'],
  term: ['add term doc.md --section problem --text "Hold: seats kept for one buyer while they pay."'],
  goal: ['add goal doc.md --section problem --text "No buyer loses seats they were paying for." --first'],
  action: ['add action doc.md --section actions --text "Ask support for last month\'s ticket count." --owner Sam --due 2026-12-14'],
  assumption: ['add assumption doc.md --section assumptions --text "Buyers pay within ten minutes." --state unchecked'],
  requirement: ['add requirement doc.md --section requirements --text "A held seat stays held while the bank answers." --priority must'],
  summary: ['add summary doc.md --section problem --text "Buyers lose their seats while paying."'],
  conflict: ['add conflict doc.md --between claim-a,claim-b --text "The bench says 4 of 10, support says it never happens."'],
  problem: ['add problem doc.md --section problem --source slack --from "Sam, support" --text "Three buyers lost their seats at checkout today."'],
  impact: ['add impact doc.md --section impact --who "Buyers at checkout" --count 212 --of 5400 --unit "orders a week" --source "orders db, week 48"'],
  options: ['add options doc.md --section options --criteria "effort | risk" --option "A | Longer hold | 1 day | low" --option "B | Queue | 2 weeks | medium" --chosen A'],
  figure: ['add figure doc.md --section problem --file ~/Desktop/checkout.png --alt "The checkout page with the timer at zero" --hotspot "62,18,The timer"'],
  chart: ['add chart doc.md --section impact --x week --y lost --unit orders --caption "Lost holds a week" --csv "week,lost\\n46,180\\n47,201\\n48,212"'],
  diagram: ['add diagram doc.md --section research --caption "Checkout" --source "flowchart LR\\nA[Cart]-->B[Pay]"'],
  flow: ['add flow doc.md --section research --caption "What happens to a hold" --source "flowchart LR\\nA[Buyer picks seats] -->|holds them for 10 min| B{Paid in time?}\\nB -->|yes| C[Order]\\nB -->|no| D[Seats released]"'],
  sequence: ['add sequence doc.md --section research --caption "Paying" --source "participants Buyer, Shop, Bank\\nBuyer->>Shop: pay\\nShop->>Bank: charge\\nBank-->>Shop: ok"'],
  schema: ['add schema doc.md --section data --caption "Refunds" --source "+ table refunds\\n  + id uuid pk\\n  + order_id uuid fk -> orders.id not null\\ntable orders\\n  id uuid pk" --migration "app:db/migrate/20261208_refunds.sql#L1-L18"'],
  timeline: ['add timeline doc.md --section research --caption "So far" --source "2026-11-03 | First report | Sam in support\\n2026-12-01 | Decision"'],
  mock: ["add mock doc.md --section mock --caption \"Sign in\" --template login"],
  section: ['add section doc.md --id risks --title "Risks" --after options'],
};

export const GROUPS = ["Start", "Write", "Sections", "Check and read", "Comments", "Share", "Help"] as const;
export interface CommandDoc {
  name: string;
  group: (typeof GROUPS)[number];
  /** One line, no full stop: what the command is for. */
  summary: string;
  usage: string[];
  flags?: [string, string][];
  examples: string[];
  /** Exit codes, when they differ from "0 done, 1 refused". */
  exit?: string[];
  /** More lines, after the exit codes. */
  notes?: () => string[];
}

const DRY: [string, string] = ["--dry-run", "Print the change as a diff and write nothing"];
const EXIT = ["0  done (or, with --dry-run, the change was shown)", "1  refused or failed: the reason is on stderr and the file is left as it was"];

export const COMMANDS: CommandDoc[] = [
  {
    name: "new", group: "Start", summary: "create a doc",
    usage: ["new <file.md> --title T [--section id:Title ...] [--dry-run]", "new <file.md> --title T --template problem [--dry-run]", "new <file.md> --title T --from <doc.md> [--dry-run]", "new <file.md> --title T --template technical|data-report|research-brief [--notes file|-] [--dry-run]", "new <file.md> --title T --pick", "new <file.md> --title T --guided [--port N]"],
    flags: [["--title T", "The doc's title (required)"], ["--from DOC", "Start from another doc's shape: the same sections and, for each of its records, a placeholder of the same type, all pending and marked template=1. No text, source, date, name, approval, comment or ref is copied (an options table keeps its criteria). Figures, mocks, answers and hidden records are left out and counted. Not with --template, --guided, --pick, --section or --notes"], ["--section id:Title", "A section, in order (repeat the flag). More can be added later with add section"], ["--template problem", "Start from a customer problem: four sections and five placeholder records to replace"], ["--template technical|data-report|research-brief", "Start from a doc type: its sections in reading order and placeholder records (all pending, marked template). Prints the line to hand to Claude"], ["--pick", "Ask which type in the terminal (needs a TTY)"], ["--notes file|-", "File pasted notes into pending records, no AI: headings become sections, bullets claims, quoted lines the customer's words. Over the limits or with a line starting :: nothing is written"], ["--guided", "Create the eight-section skeleton and open the guided steps in the browser (author mode). No AI"], ["--port N", "With --guided: the port to serve on (default 4747)"], DRY],
    examples: ['new refunds.md --title "Refunds by card" --from holds.md', 'new holds.md --title "Seat holds expire early" --section problem:Problem --section impact:Impact --section decide:Decide', 'new holds.md --title "Seat holds expire early" --template problem', 'new holds.md --title "Seat holds expire early" --guided', 'new holds.md --title "Seat holds expire early" --template research-brief --notes notes.txt'],
    exit: ["0  the doc was created (with --guided: and is being served until you stop it)", "1  refused: the file exists, the title is missing, or the flags do not go together. Nothing is overwritten"],
  },
  {
    name: "import", group: "Start", summary: "turn an existing document or export folder into a doc",
    usage: ["import <file.md|folder> --out <doc.md> [--title T] [--force] [--dry-run]"],
    flags: [["--out FILE", "Where the new doc goes (required, a .md in a folder that exists). Never over or inside the input"], ["--title T", "The doc's title (default: the first # heading, else the file's name)"], ["--force", "Replace a doc already at --out (a regular file, never a link)"], DRY],
    examples: ["import spec.md --out spec-doc.md", 'import "Notion Export" --out seats.md --title "Seat holds"', "import spec.md --out spec-doc.md --dry-run"],
    exit: ["0  the doc was written (or, with --dry-run, planned): the report says what mapped and what did not", "1  refused: the input is over the limits or has a line that would break a record, --out exists, or a path is not safe. Nothing is written"],
    notes: () => ["Input: a Markdown file, or a folder of .md pages with their images and .csv files (a Notion export). Links are not followed, nothing is fetched, nothing is sent anywhere.", "Every record is pending review: nothing is approved. Notion comments and page mentions are not in the export, so they are not imported (the report says so)."],
  },
  {
    name: "start", group: "Start", summary: "open the newest doc in a folder in the browser, with the agent on",
    usage: ["start [folder] [--port N] [--no-open]"],
    flags: [["--port N", "The port on 127.0.0.1 (default 4747; if that is taken, a free one is used. A port you name that is taken is an error)"], ["--no-open", "Do not open the browser; the address is printed either way"]],
    notes: () => ["The newest doc is the most recently changed .md in the folder or one folder down (reviews, .docto, node_modules and dot folders are skipped) that has no errors. It is served as serve <file> --author does, and the agent runner starts with it: each note you write is answered by your own signed-in Claude Code, one claude -p per message. The conversation sheet's Stop turns the agent off, Start turns it on. If the agent cannot start (Claude Code not found, or another agent already answering this folder) the reason is printed and the page still serves."],
    examples: ["start", "start docs/research", "start --no-open --port 5000"],
    exit: ["0  serving (the command keeps running: stop it with Ctrl-C, which also stops the agent)", "1  no doc in the folder, the folder is not a folder, or a port you named is taken"],
  },
  {
    name: "serve", group: "Start", summary: "open the doc in the browser, with comments, and editing in author mode",
    usage: ["serve <file.md> [--port N] [--author]"],
    flags: [["--port N", "The port on 127.0.0.1 (default 4747; 0 picks a free one)"], ["--author", "Let the page edit the file: Edit, Add, Delete, Move, Approve and Undo on every record. Loopback only, token-gated. The page also hears when the file changes on disk (GET /events); reader mode runs no watcher"]],
    examples: ["serve holds.md", "serve holds.md --author", "serve holds.md --author --port 5000"],
    exit: ["0  serving (the command keeps running: stop it with Ctrl-C)", "1  the doc has errors, the port is taken, or the file cannot be read"],
  },
  {
    name: "listen", group: "Start", summary: "print each new note you file from the page in author mode, for your own agent to act on",
    usage: ["listen <folder>"],
    examples: ["listen docs/"],
    exit: ["0  stopped with Ctrl-C", "1  no folder given"],
  },
  {
    name: "say", group: "Start", summary: "tell the author's page which stage you are at (heard, transcribing, reading, editing, done), or ask the author one question (asking)",
    usage: ["say <folder> --doc F --to <note-or-walkthrough-id> --stage heard|transcribing|reading|editing|asking|done [--text T]", "say <folder> --doc F --to <id> --stage asking --text \"the question\"   (then end your turn; the answer arrives as a note with to = this id)"],
    examples: ["say docs/ --doc holds.md --to wt-20261208T101500-ab12cd --stage reading"],
    exit: ["0  the line was added", "1  a bad stage, id or doc, or the folder cannot be used"],
  },
  {
    name: "build", group: "Start", summary: "write the doc as one self-contained HTML file",
    usage: ["build <file.md> [-o out.html] [--changelog] [--excerpts [--repos name=path ...]]"],
    flags: [["-o PATH", "Where to write the page (default out/<name>.html). Never a markdown file, never the doc itself"], ["--changelog", "Put the git change log in the page: an \"Edited\" chip on records changed in the last 5 commits and a What changed panel with short commit hashes, days and subjects (never an author or email; an address-like word in a subject is replaced). It READS the doc's git history and the page then holds commit subjects, so it is off unless you pass the flag. serve shows it (local only)"], ["--excerpts", "Put the code that evidence cites (src=repo:path#L10-L24) into the page, collapsed under the source line: at most 60 lines each and 40 a page, never a secret or key file, a line that looks like a secret refuses that excerpt. It READS YOUR REPOS and the page then contains source code, so it is off unless you pass the flag (excerpts: true in the doc's front matter only records that it expects it, and prints a hint when the flag is missing); the command lists the files that went in. share and library embed nothing unless given --excerpts too"], ["--repos name=path", "With --excerpts: where a repo is when it is outside the doc's folder (as for cite-check)"]],
    examples: ["build holds.md", "build holds.md -o ~/Desktop/holds.html", "build holds.md --excerpts"],
    notes: () => [`While every record is still pending review the command says so and prints the command that approves them (${CMD} approve <file.md> --all-pending: it previews first and prints the line that applies it).`],
    exit: ["0  the page was written", "1  the doc has errors (they are listed) or the page cannot be written there: nothing is built"],
  },
  {
    name: "add", group: "Write", summary: "add a record or a section",
    usage: ["add <type> <file.md> --section S ... [--after ID | --first] [--id ID] [--dry-run]"],
    examples: ['add claim doc.md --section impact --text "Holds expire early under load."', "add impact --help"],
    notes: () => ["Record types (each has its own help: add <type> --help):", ...Object.keys(ADD_FLAGS).map((k) => `  ${k.padEnd(9)} ${ADD_SUMMARY[k]}`), "", "A new record is status=pending until you approve it (set --help).", "status=draft marks a record as work in progress: readers see \"Draft\" instead of \"Pending review\". add writes pending; to make one a draft: set <file.md> <id> status=draft. Nothing is approved by either."],
  },
  {
    name: "log", group: "Write", summary: "quick-log a decision taken after the doc was written",
    usage: ["log <file.md> --text T --by NAME [--date YYYY-MM-DD] [--state proposed|made|rejected] [--source KIND] [--url URL] [--supersedes ID] [--section S] [--id ID] [--dry-run]"],
    flags: [["--text T | --text-file F", "What was decided (required)"], ["--by NAME", "Who decided (required)"], ["--date YYYY-MM-DD", "When (default today)"], ["--state S", "proposed, made or rejected (default made)"], ["--source KIND", "slack, ticket, notion, verbal, meeting, email, github, doc or recording (default: the link's kind, else verbal)"], ["--url URL", "An https link to where it was decided"], ["--supersedes ID", "The decision this one replaces"], ["--section S", "Section (default: the superseded decision's, else decisions)"], ["--id ID", "Name the record yourself"], DRY],
    examples: ['log holds.md --text "Hold is 15 minutes from January." --by Dana --source slack --url https://example.slack.com/archives/C1/p1'],
  },
  {
    name: "set", group: "Write", summary: "change fields of records that are already in the doc",
    usage: ["set <file.md> <id>[,<id>...] key=value [key=value ...] [--dry-run]", "set <file.md> --id a,b,c key=value ...", "set <file.md> --all-pending key=value", "set <file.md> <id> status=approved [--by NAME]", "set <file.md> <id> text=\"New text\" | --text-file F | --text-file - [--keep-status]", "set <file.md> <id> status=draft", "set <file.md> <chart-id> x=COL y=COL csv=\"a,b\\n1,2\" note=\"1 | A dip\""],
    flags: [["--id a,b,c", "The record ids by flag instead of by position"], ["--all-pending", "Every record that is still status=pending, for a key other than status=approved. status=approved with --all-pending is refused: use approve --all-pending, which previews first"], ["--by NAME", "With status=approved: who approves (default: git's user.name, else $USER). Written on the record as approved_by, with the day as approved_on"], ["--keep-status", "Keep an approval although the record's content changes"], ["--include-templates", "With status=approved on named records: approve template text nobody has written too (without it a placeholder is refused)"], ["--text-file F", "text= from a file, taken as written (also --source-file, --csv-file, --body-file, --rows-file, --hotspots-file, --annotations-file). --text-file - reads stdin (many lines: pipe them in, cat note.txt | ... --text-file -). Same checks and size limit as text="], DRY],
    examples: ["set holds.md --all-pending depth=summary", "set holds.md claim-impact-ab3f status=approved --by Dana", "set holds.md claim-impact-ab3f depth=summary", 'set holds.md i-orders count=230 source="orders db, week 49"', "set holds.md d-hold date=2026-12-01"],
    notes: () => ["Approving: a new record is pending. Readers see it marked \"Pending review\" and it counts for nothing in a confidence ring.", "Approving writes who and when beside the status (approved_by, approved_on); the page shows them. Neither is set by hand.", "status=draft: work in progress. A draft shows readers \"Draft\" (not \"Pending review\"), is left out of --all-pending and of approve --all-pending, and can be approved by name. status=pending puts it back in review.", "A chart takes its keys together: x=, y= and csv= in one command are checked as one result (the new columns must be in the new csv). note= on a chart is its annotations (\"x-label | text\" per row, \\n between notes; it replaces the chart's notes). On a conflict, note= is the conflict's own note.", "For many records at once, with a dry run first: approve --help.", "Changing what an approved record says puts it back to pending and takes approved_by and approved_on off (the command says so), unless --keep-status is given. key= with no value takes an optional field off.", "", "Keys, by record type:", ...settableHelp().map((l) => `  ${l}`)],
  },
  {
    name: "approve", group: "Write", summary: "approve several records at once (a dry run unless --yes)",
    usage: ["approve <file.md> <id> [<id> ...] [--by NAME] [--base HASH] [--yes]", "approve <file.md> --all-pending [--except id,id] [--include-templates] [--by NAME] --base HASH --yes   (--base is printed by the preview)", "approve <file.md> <id> | --all-pending ... --print-command   (prints only the apply line: run it yourself)"],
    flags: [["--all-pending", "Every record that is status=pending (a draft or an approved record is not)"], ["--except id,id", "With --all-pending: records to leave out (each must exist)"], ["--include-templates", "Approve template placeholders too. Without it they are never approved: they are skipped and listed (all-pending) or refused (named by id)"], ["--by NAME", "Who approves (default: git's user.name, else $USER). Written as approved_by, with the day as approved_on, exactly as set status=approved does"], ["--base HASH", "Printed by the preview in the line to run. It binds the file and the records chosen (so --except and --include-templates are part of it): a changed file or selection is refused. Required with --all-pending --yes; optional with named ids"], ["--print-command", "Print only the line that applies what the preview shows (every word shell-quoted); the preview goes to stderr. Run the line yourself, never pipe it to sh or eval"], ["--yes", "Apply. Without it nothing is written: the command lists what it would approve and the line to run"], DRY],
    examples: ["approve holds.md c-expiry c-timer", "approve holds.md --all-pending --except c-draft-idea", "approve holds.md --all-pending --by Dana   (preview; then run the line it prints)"],
    exit: ["0  done, or (without --yes) the preview was shown", "1  refused: an id is not in the doc, the file changed since the preview (--base), a placeholder was named without --include-templates, or the flags do not go together. Nothing is written"],
    notes: () => ["The preview names each record (id, type, first words), the ones left alone (already approved records keep their who and when) and any placeholders skipped.", "One write, one undo step (undo). A decision that supersedes another takes effect as it does with set status=approved."],
  },
  {
    name: "edit", group: "Write", summary: "open one record's text in $EDITOR and write it back through the same checks as set",
    usage: ["edit <file.md> <record-id> [--keep-status] [--dry-run]"],
    flags: [["--keep-status", "Keep an approval although the text changes"], DRY],
    examples: ["edit holds.md claim-impact-ab3f"],
    notes: () => ["Set your editor first, for example: export EDITOR=nano"],
    exit: ["0  written, or nothing was changed", "1  $EDITOR is not set, the editor failed, or the text did not pass: it is kept in a temporary file the message names"],
  },
  {
    name: "move", group: "Write", summary: "move a record, or reorder sections",
    usage: ["move <file.md> <record-id> (--after ID | --before ID | --section S [--first | --last] | --first | --last) [--dry-run]", "move section <file.md> <section-id> (--before S | --after S | --first | --last) [--dry-run]"],
    flags: [["--after ID / --before ID", "Next to that record; the moved record takes its section"], ["--section S", "Into that section (last, or with --first, first)"], ["--first / --last", "First or last in its own section"], DRY],
    examples: ["move holds.md claim-impact-ab3f --section problem --first", "move section holds.md decide --after impact"],
  },
  {
    name: "rename-id", group: "Write", summary: "give a record another id and repoint everything that names it",
    usage: ["rename-id <file.md> <old-id> <new-id> [--line N] [--dry-run]"],
    flags: [["--line N", "Rename only the record that opens on line N: the fix for an id used twice (check prints the command)"], DRY],
    examples: ["rename-id holds.md claim-impact-1 claim-holds-expire", "rename-id holds.md claim-impact-1 claim-impact-2 --line 19"],
  },
  {
    name: "delete", group: "Write", summary: "remove one record",
    usage: ["delete <file.md> <record-id> [--dry-run]"],
    flags: [DRY],
    examples: ["delete holds.md risk-decide-1 --dry-run", "delete holds.md risk-decide-1"],
    exit: ["0  deleted (undo puts it back)", "1  refused: other records or comments are attached to it (they are listed), or there is no such record. To remove a section: delete-section"],
  },
  {
    name: "set-doc", group: "Write", summary: "set the doc's own title, status and dates",
    usage: ['set-doc <file.md> [title="New title"] [status=researching|decided|built|shipped|archived] [created=YYYY-MM-DD] [shared=YYYY-MM-DD] [--dry-run]'],
    flags: [DRY],
    examples: ["set-doc holds.md status=decided shared=2026-12-07"],
  },
  {
    name: "verify", group: "Write", summary: "stamp the doc verified by you until a review day",
    usage: ["verify <file.md> [--days N | --until YYYY-MM-DD] [--by NAME] [--dry-run]", "verify <file.md> --clear [--dry-run]"],
    flags: [["--days N", "Review it again in N days (default 90)"], ["--until YYYY-MM-DD", "Review it again on that day"], ["--by NAME", "Who verifies (default: git's user.name, else $USER)"], ["--clear", "Take the stamp off"], DRY],
    examples: ["verify holds.md", "verify holds.md --until 2027-03-01"],
    notes: () => ["You read the whole doc and stand by it until the next check (frontmatter review_by). Writes verified_by, verified_on and review_by to the frontmatter. The page shows one quiet line under the title; past that day it says the check was due, check warns review-overdue and the library lists the doc under Needs attention.", "Only a person verifies: no MCP tool, set-doc key or page route writes the stamp, and any other write that would add or change it is refused. An undo from an agent or the page leaves an old stamp off; your own docto undo puts the file back as it was."],
  },
  {
    name: "log-changes", group: "Check and read", summary: "which records changed in which commit, read from git",
    usage: ["log-changes <file.md> [--last N] [--since SHA]"],
    flags: [["--last N", "Only the newest N commits that touched the doc"], ["--since SHA", "Only commits newer than this one (the start of its sha, 4 characters or more)"]],
    examples: ["log-changes holds.md", "log-changes holds.md --last 3", "log-changes holds.md --since 3f9c2ab"],
    exit: ["0  listed, or there is no git history for the doc (nothing is printed)", "1  a flag is wrong or --since names a commit that did not touch the doc"],
    notes: () => ["stdout is one line per change: <sha7> <day> added|changed|removed <id>. The commits (short sha, day, subject, at most 80 characters) go to stderr. Never an author or an email; the doc, the repository and every approval are only read.", "A change is a record's content: an approval, a status or a stamp is not one. At most 200 commits and 10 seconds; past either, the list says it is cut."],
  },
  {
    name: "undo", group: "Write", summary: "put the doc back as it was before the last change",
    usage: ["undo <file.md> [--list] [--dry-run] [--force]"],
    flags: [["--list", "Show the kept versions (the last 5 changes)"], ["--force", "Restore even though the file was changed by something else since; the replaced file is kept beside the copies"], DRY],
    examples: ["undo holds.md --list", "undo holds.md"],
    exit: ["0  restored (or listed, or the dry run was shown)", "1  nothing is kept, or the file was changed outside the command since (see --force)"],
  },
  {
    name: "versions", group: "Write", summary: "list the saved versions of the doc (read only)",
    usage: ["versions <file.md>"],
    flags: [],
    examples: ["versions holds.md"],
    exit: ["0  listed (or none is kept yet)", "1  a flag is wrong"],
    notes: () => ["The author server (serve --author) saves the doc when it has been quiet for 90 seconds, or every 10 minutes while it keeps changing: at most 50 versions and 32 MB, in .docto/versions/<name>/ beside the doc. Putting one record back is done from the author page; this command only lists."],
  },
  {
    name: "rename-section", group: "Sections", summary: "give a section another id (and title) and move its records with it",
    usage: ["rename-section <file.md> <section-id> <new-id> [--title T] [--dry-run]"],
    flags: [["--title T", "A new title too (the id may stay the same: rename-section f.md risks risks --title \"Open risks\")"], DRY],
    examples: ['rename-section holds.md decide decision --title "The decision"', "rename-section holds.md decide decision --dry-run"],
    notes: () => ["Rewrites the section in the frontmatter, section= on every record in it, and the comments anchored to the section. One undo puts all of it back."],
  },
  {
    name: "delete-section", group: "Sections", summary: "remove a section",
    usage: ["delete-section <file.md> <section-id> [--move-to SECTION] [--dry-run]"],
    flags: [["--move-to SECTION", "File the section's records under that section first (their comments follow them)"], DRY],
    examples: ["delete-section holds.md scratch", "delete-section holds.md audit --move-to research"],
    exit: ["0  removed (undo puts it back)", "1  refused: the section still has records (give --move-to, or delete or move them), or there is no such section"],
  },
  {
    name: "check", group: "Check and read", summary: "validate the doc, count pending and approved records, lint, list open comments",
    usage: ["check <file.md> [--strict]"],
    flags: [["--strict", "Warnings fail too"]],
    examples: ["check holds.md", "check holds.md --strict"],
    exit: ["0  the doc parses (warnings are printed)", "1  the doc has errors, or with --strict, warnings (a cited-code drift, cite-drifted, is a warning: with --strict it fails the check on purpose). Advisory warnings (action-no-ticket) never fail it"],
    notes: () => ["A record whose code citation drifted at the last cite-check warns cite-drifted; check --strict exits 1 on it, so drift can fail CI.", `An id used twice (two branches merged) is an error that names both lines and prints the ${CMD} rename-id command that fixes it.`, "Git conflict markers are an error with their line numbers: run git mergetool."],
  },
  {
    name: "mock-tokens", group: "Check and read", summary: "list a product's design tokens as JSON, each with a citation",
    usage: ["mock-tokens <repo-or-folder> [--out file.json]"],
    flags: [["--out file.json", "Write the JSON to a file instead of printing it. Never inside the folder read, never through a link, and an existing file is replaced only if this command wrote it"]],
    examples: ["mock-tokens ../reap", "mock-tokens ../reap --out tokens.json"],
    exit: ["0  tokens printed or written (a count goes to stderr)", "1  no folder, an unknown flag, a folder that cannot be read or is refused, or an output file that cannot be written"],
    notes: () => ["Reads CSS custom properties, the written-out part of a tailwind theme and JSON token files. Every token has its file, line and a cite you can paste as an evidence src. Nothing in the folder is run, no link is followed, secret files are never opened. No network, no AI."],
  },
  {
    name: "graph", group: "Check and read", summary: "print how records relate",
    usage: ["graph <file.md> [--json]"],
    flags: [["--json", "{nodes, edges, edge_kinds}, each node with status, confidence and decision state"]],
    examples: ["graph holds.md", "graph holds.md --json"],
    exit: ["0  printed", "1  the doc has errors"],
  },
  {
    name: "reviews", group: "Comments", summary: "list, answer, resolve and import readers' comments",
    usage: ["reviews list <file.md> [--all]", "reviews reply <file.md> <review-id> --text T [--by NAME] [--dry-run]", "reviews resolve <file.md> <review-id> [--note T] [--by NAME] [--dry-run]", "reviews suggest <file.md> <review-id> --text-file F|- [--dry-run]", "reviews import <file.md> (<export.json> | --stdin) [--dry-run] [--force]", "reviews adopt <file.md> [--from <old-doc-id>] [--dry-run]"],
    examples: ["reviews list holds.md", 'reviews reply holds.md a1b2c3 --text "Fixed in the impact section." --by Dana', "reviews import holds.md --stdin < pr-comment.txt"],
  },
  {
    name: "record", group: "Comments", summary: "bring in a recording a reader saved from a static page, as theirs",
    usage: ["record import [<file.md>] <file.docto-rec> [--reader NAME] [--force]"],
    flags: [["--reader NAME", "The reader's name (default: the name saved in the file; one is required)"], ["--force", "Bring in a recording made on another doc"]],
    notes: () => ["A page opened from a file has no server to send a recording to, so the reader's Save recording downloads one .docto-rec file. This writes it to walkthroughs/<id>/ beside the doc, the same as a reader on a served page, marked role reader with the name, and signed with your listen key so the agent picks it up. Without <file.md>, the doc the file names is looked for in this folder. Stdout is walkthroughs/<id>. Nothing is transcribed or sent here."],
    examples: ["record import holds-wt-20261211T120000-a1b2c3.docto-rec", 'record import holds.md walk.docto-rec --reader "Mara"'],
    exit: ["0  imported", "1  not a recording, cut short, over 20 minutes, no reader's name, made on another doc (without --force) or already imported"],
  },
  {
    name: "library", group: "Share", summary: "build every doc under a folder, with one page that lists and searches them",
    usage: ["library <folder> [-o <out-folder>] [--stale-days N] [--strict] [--no-approvers]", "library --serve <folder> [--port N] [--no-approvers]", "library --check <folder> [--strict]"],
    flags: [["-o PATH", "Where to write the library (default out/library/)"], ["--serve", "Serve it on 127.0.0.1, read-only, rebuilt as files change"], ["--port N", "With --serve: the port (default a free one)"], ["--check", "Report problems across docs and build nothing"], ["--stale-days N", "After how many days without a change a doc is listed as needing attention"], ["--strict", "With a build or --check: exit 1 on any problem"], ["--no-approvers", "Leave the names on approval stamps out of the pages (the day stays). Without it the pages show who approved each record, and the command says so"]],
    examples: ["library docs/", "library docs/ -o site/", "library --check docs/ --strict"],
    notes: () => ["On the page: search, status chips, a tag filter (a doc must carry every tag picked) and sort. They are kept in the page address after #, so Back, Forward, a reload and a pasted link restore them: index.html#q=holds&status=decided&tag=payments"],
    exit: ["0  the library was built, or checked", "1  the folder cannot be read, the output cannot be written, or --strict found a problem"],
  },
  {
    name: "cite-check", group: "Check and read", summary: "check the code citations in a doc against the code, and report which changed",
    usage: ["cite-check <file.md> [--repos name=path ...] [--strict] [--dry-run]"],
    flags: [["--repos name=path", "Where a repo is, for a name the doc's frontmatter repos: does not map (or to override it). Repeat, or give several after one flag"], ["--strict", "Drifted citations and citations to an unmapped repo fail too"], ["--dry-run", "Check and print, record nothing"]],
    examples: ["cite-check holds.md", "cite-check holds.md --repos reap=../reap --strict"],
    exit: ["0  every citation was found (drift is printed)", "1  a cited file or line is missing, a citation is malformed, or with --strict: an excerpt changed or a repo is not mapped"],
    notes: () => ["A citation is an evidence src written repo:path#L10-L24 (or path#L10 when the doc maps one repo). The first check records the hash of the cited lines (cite_hash, cite_on) on the record; a later check says which no longer match. Every run also records the outcome (cite_state=ok or drifted, drifted too when the cited file or lines are gone), which the viewer shows as \"Code changed since <day>\". To accept a change you have read, delete that record's cite_hash, cite_on and cite_state and check again. Files are read under the repo's folder only: no .., no link out. No network, no AI.", "The same run checks every doc ref (refs=\"doc:other.md#record-id\": a record quoted from another doc in this doc's folder). The first check records what the quoted record says (doc-hash, doc-on) on the record that holds the ref; a later check says which changed, and the page shows \"Changed in source\". A ref whose file or record is gone fails the run. To accept a change you have read, delete that record's doc-hash and doc-on and check again."],
  },
  {
    name: "mcp", group: "Share", summary: "let an agent work a folder of docs through MCP tools (local, stdio, no AI calls)",
    usage: ["mcp <folder> [--allow-approve] [--repo-root <folder> ...]"],
    flags: [["--repo-root FOLDER", "Let the cite_check tool read code under this folder (repeat for more). A repo a doc maps is read only if it is inside the served folder or one of these"], ["--allow-approve", "Let the agent call the approve tool. Without it approve is refused and an agent can only write pending records. Turn it on only when you are the one directing the agent"]],
    examples: ["mcp docs/", "mcp docs/ --allow-approve"],
    notes: () => ["A relative folder is read against CLAUDE_PROJECT_DIR when it is set to an absolute path (Claude Code sets it for the servers it starts), else against the current folder."],
    exit: ["0  serving on stdio until the client disconnects", "1  the folder cannot be read or the arguments are wrong"],
  },
  {
    name: "setup", group: "Share", summary: `set up Claude Code in a project: the ${CMD} MCP server and the skills`,
    usage: ["setup claude <docs-folder> [--project DIR] [--force] [--dry-run]"],
    flags: [["--project DIR", "The project folder Claude Code runs in (default: the current folder). .mcp.json and .claude/skills/ are written there"], ["--force", `Replace a ${CMD} server entry or an installed skill that differs from this build's`], DRY],
    examples: ["setup claude docs/", "setup claude docs/ --project ~/code/shop --dry-run"],
    exit: ["0  written, or already set up (or the dry run was shown)", "1  refused: a home or secrets folder, a docs folder outside the project, a .mcp.json that is not JSON or is a link, or a different entry or skill without --force. Nothing is written"],
    notes: () => [`Adds a ${CMD} entry to the project's .mcp.json (other servers are kept) that runs mcp <docs-folder>, without --allow-approve. The docs folder must be inside the project and is written relative to it (mcp reads a relative folder against CLAUDE_PROJECT_DIR, which Claude Code sets). The command is ${CMD} itself when ${CMD} on your PATH is this build (npm link); otherwise node and this build by their full paths on this machine, and setup says so. It also copies the skills (skills/*/SKILL.md) into .claude/skills/. No key, no token, no network. Then ask Claude Code to use the ${CMD}pus-intake skill.`],
  },
  {
    name: "share", group: "Share", summary: "write one doc as a folder to hand over: the page, its comments export and a README",
    usage: ["share <file.md> [-o <folder>] [--no-approvers] [--changelog]", "share <file.md> --zip [-o <file.zip>] [--no-approvers] [--changelog]"],
    flags: [["-o PATH", "Where to write the folder (default out/share/<name>/), or with --zip the file (default out/share/<name>.zip)"], ["--zip", "Write one .zip holding the same three files in a folder named after the doc. Only a new name, or a zip share wrote before, is written"], ["--no-approvers", "Leave the names on approval stamps out of the copy (the day stays; the source doc is not changed). Without it the page shows who approved each record, and the command and README.txt say so"], ["--changelog", "Put the git change log in the page (as build --changelog): commit hashes, days and subjects, off unless given"]],
    examples: ["share holds.md", "share holds.md -o ~/Desktop/holds", "share holds.md --zip"],
    exit: ["0  the folder or the zip was written", "1  the doc has errors or the folder or zip cannot be written"],
  },
  {
    name: "export", group: "Share", summary: "print one doc as plain Markdown to paste into Notion or Confluence",
    usage: ["export <file.md> --md [--flavor notion] [--out FILE.md] [--mark-pending] [--force]"],
    flags: [["--md", "Markdown (the only format, so it may be left out)"], ["--flavor notion", "Notion-flavoured Markdown, for the Notion API or its MCP: a risk or a note with a tone becomes a <callout>, a record the page folds (visibility=collapsed) a <toggle> titled with the record. Without it the output is plain Markdown, unchanged"], ["--out FILE", "Write a file instead of printing (.md, .markdown or .txt). Never the doc itself; a file that is already there only with --force, and never a doc"], ["--mark-pending", "Say (not reviewed) on each pending record and (draft) on each draft. Without it the text reads as the page does for a reader, and the last line counts what is not reviewed"], ["--force", "With --out: replace a file that is already there"]],
    examples: ["export holds.md --md | pbcopy", "export holds.md --md --flavor notion --out holds-notion.md", "export holds.md --md --out holds-notion.md --mark-pending"],
    exit: ["0  the Markdown was printed or written", "1  the doc has errors or the file cannot be written. Nothing is written"],
    notes: () => ["No ::: lines come out. A section is a ## heading, a text record a paragraph, evidence a quote with its source, an options record a table with the chosen row marked, a decision carries who and when, and a flow, sequence, timeline or mock is its list of steps. A chart is its table of numbers.", "Left out: hidden records, record ids, approval stamps and comments. Paths on your machine are replaced, each with a warning. The doc is not changed."],
  },
  {
    name: "refs", group: "Check and read", summary: "list every ref, ticket, figure still and code citation with when it was last checked",
    usage: ["refs <file.md> --list [--json]"],
    flags: [["--list", "One row per ref (the only mode, so it may be left out)"], ["--json", "One line of JSON on stdout: { today, staleAfterDays, rows: [{ record, kind, name, href, status, checked, days, stale, rule, hint }] }"]],
    examples: ["refs holds.md --list", "refs holds.md --json"],
    exit: ["0  listed (stale rows do not fail it: check --strict does)", "1  the doc has errors"],
    notes: () => ["Rows are oldest check first, never-checked last. checked is refs-checked (captured for a figure still); a row is STALE exactly when check warns refs-stale or figure-stale on its record (the doc's refs-stale-days, default 14). A github: ref to an issue or PR gets a hint: ticket:github-issue carries a status. Today is the clock, or DOCTO_NOW. Nothing is fetched and the doc is not changed."],
  },
  {
    name: "actions", group: "Check and read", summary: "list action and requirement records with the ticket each is filed as",
    usage: ["actions <file.md> [--unfiled] [--json]"],
    flags: [["--unfiled", "Only the ones still to do (an action not done, a requirement neither met nor dropped) with no ticket: ref"], ["--json", "One line of JSON on stdout: { unfiled, rows: [{ id, type, state, review, owner, due, priority, label, text, line, tickets: [{ provider, id, href, status }] }] }"]],
    examples: ["actions holds.md --unfiled", "actions holds.md --unfiled --json"],
    exit: ["0  listed (unfiled rows do not fail it)", "1  the doc has errors"],
    notes: () => [`Rows are in doc order. To file one: create the issue with your own Linear, Jira or GitHub tool, then ${CMD} set <file.md> <id> refs="ticket:linear:ENG-9@https://linear.app/..." ticket-status=Todo. check warns action-no-ticket on each unfiled one, and never fails --strict on it. Nothing is fetched and the doc is not changed.`],
  },
  {
    name: "diff-import", group: "Check and read", summary: "compare a copy of the doc kept elsewhere (a Notion page as Markdown) with the doc, and list the records whose text differs",
    usage: ["diff-import <file.md> <page.md> [--json]"],
    flags: [["--json", "One line of JSON on stdout: { changed: [{ id, type, old, new, by }], added: [{ text }], missing: [id], unchanged }"]],
    examples: ["diff-import holds.md notion-page.md", "diff-import holds.md notion-page.md --json"],
    exit: ["0  compared (changes do not fail it)", "1  the doc has errors, or a file cannot be read"],
    notes: () => ["The page goes through the import rules in memory (as import would read it), and each record is matched to its text there: the same text, else the same id (a doc made by import), else the paragraph that shares most of its words. The export's own labels (**Decision:**, a closing Source: line) are not compared.", `Nothing is written and nothing is fetched: the agent fetches the page (Notion's read-as-Markdown, a Confluence or Google Docs export) and files each change as a pending edit with ${CMD} set <file.md> <id> text=..., so you review it like any other. Page-only paragraphs and records not on the page are listed, never added or deleted.`],
  },
  {
    name: "announce", group: "Share", summary: "print the Slack message that shares one doc (you post it)",
    usage: ["announce <file.md> --slack [--link URL]"],
    flags: [["--slack", "Slack mrkdwn (the only format, so it may be left out)"], ["--link URL", "An https link to the doc (a hosted copy, a repo page), written as Slack link markup"]],
    examples: ["announce holds.md --slack --link https://github.com/o/r/blob/main/docs/holds.md | pbcopy"],
    exit: ["0  the message was printed", "1  the doc has errors or --link is not an https address"],
    notes: () => [`At most six lines, from the doc only, the same every time: the title, its ask, the status with how many records are not reviewed yet, the latest decision (marked not reviewed yet when it is pending), the open questions (unticked problem questions and open conflicts), the link. & < and > are escaped. A pending record is never called approved.`, "Nothing is sent: post it with your own Slack tool after the person says send. The doc is not changed."],
  },
  {
    name: "help", group: "Help", summary: "show the help for one command",
    usage: ["help [<command> [<record type>]]"],
    examples: ["help set", "help add impact"],
    exit: ["0  printed", "1  there is no such command"],
  },
];

const table = (rows: [string, string][]) => {
  const w = Math.min(34, Math.max(...rows.map(([a]) => a.length)));
  return rows.map(([a, b]) => `  ${a.padEnd(w)}   ${b}`);
};

/** The top of `docto --help`: every command in its group, one line each. */
export function overview(): string {
  const out = [`${CMD}: store research as typed records, read it as one view`, ""];
  for (const g of GROUPS) {
    if (!COMMANDS.some((c) => c.group === g)) continue;
    out.push(`${g}:`, ...table(COMMANDS.filter((c) => c.group === g).map((c) => [`${CMD} ${c.name}`, c.summary])), "");
  }
  out.push(`  ${CMD} <command> --help   That command's usage, flags, examples and exit codes`, `  ${CMD} --version`, "");
  return `${out.join("\n")}\n`;
}

function addKindHelp(kind: string, reference: string): string {
  const flags = ADD_FLAGS[kind] as string[];
  const required = ADD_REQUIRED[kind] as string[];
  const rows: [string, string][] = flags.map((f) => {
    const words = FLAG_WORDS[`${kind}:${f}`] ?? FLAG_WORDS[f] ?? "VALUE";
    const cut = words.indexOf("   ");
    return [`--${f} ${words.slice(0, cut)}`, `${words.slice(cut + 3)}${required.includes(f) ? " (required)" : ""}`];
  });
  if (kind !== "section") rows.push(["--first", "Put it first in its section (not with --after)"]);
  rows.push(DRY);
  const need = required.map((f) => `--${f} ${(FLAG_WORDS[`${kind}:${f}`] ?? FLAG_WORDS[f] ?? "V").split("   ")[0]}`).join(" ");
  // The reference's own lines on this type: `docto add claim|decision|... <file.md>` and what is indented under them.
  const ref: string[] = [];
  let on = false;
  for (const l of reference.split("\n")) {
    const m = new RegExp(`^  ${CMD} add ([a-z|]+) `).exec(l);
    if (m) on = (m[1] as string).split("|").includes(kind);
    else if (!/^ {6,}\S/.test(l)) on = false;
    if (on) ref.push(`  ${l.trim()}`);
  }
  return [
    `${CMD} add ${kind}: ${ADD_SUMMARY[kind]}`, "",
    "Usage:", `  ${CMD} add ${kind} <file.md> ${need} [flags]`, "",
    "Flags:", ...table(rows), "",
    "Examples:", ...(ADD_EXAMPLES[kind] ?? []).map((e) => `  ${CMD} ${e}`), "",
    "Exit codes:", ...EXIT.map((e) => `  ${e}`), `  The new record's id is printed (Added <id> ...). It is status=pending until approved: ${CMD} set --help`, `  status=draft marks work in progress (readers see "Draft"): ${CMD} set <file.md> <id> status=draft`,
    ...(ref.length ? ["", "Reference:", ...ref] : []),
    "",
  ].join("\n");
}

/** The help for one command (for `add`, of one record type when `rest` starts with it), or null when there is none. */
export function commandHelp(name: string, rest: string[], reference: string): string | null {
  const c = COMMANDS.find((x) => x.name === name);
  if (!c) return null;
  if (name === "add" && rest[0] !== undefined && !rest[0].startsWith("-")) return ADD_FLAGS[rest[0]] ? addKindHelp(rest[0], reference) : null;
  const out = [`${CMD} ${c.name}: ${c.summary}`, "", "Usage:", ...c.usage.map((u) => `  ${CMD} ${u}`), ""];
  if (c.flags?.length) out.push("Flags:", ...table(c.flags), "");
  out.push("Examples:", ...c.examples.map((e) => `  ${CMD} ${e}`), "", "Exit codes:", ...(c.exit ?? EXIT).map((e) => `  ${e}`));
  const notes = c.notes?.() ?? [];
  if (notes.length) out.push("", ...notes);
  if (name === "reviews") out.push("", "Reference:", ...reference.split("\n").filter((l) => l.startsWith(`  ${CMD} reviews `)).map((l) => `  ${l.trim()}`));
  out.push("");
  return out.join("\n");
}
