# UX benchmark: the reading surface and everything around it (2026-12-09)

Role ux-designer, read-only. Branch `fable-s26a-suggest`. Live pages walked at 1440x900 and 390x844: reader `:4821`, author `:4820` (look only).
Rulings kept: implied UI (no visible edit chrome, no hint text), simple by default (one view, detail folds in place), menu first (octopus).

**Evidence tags.** `observed` = rendered page, screenshot in `shots/`. `mobbin` = screen viewed this session. `fetched` = page fetched this session. `snippet` = search result only, not fetched. `predicted` = heuristic, no user data. `doc` = repo doc, not re-verified in code.
**No user evidence** beyond Blake's rulings: everything below is inspection. Counts: 11 observed, 19 mobbin, 12 fetched, 3 snippet, 9 predicted.

Screenshots: `shots/reader-1440-top.jpg`, `shots/reader-1440-menu.jpg`, `shots/reader-1440-select.jpg`, `shots/reader-390-top.jpg`, `shots/author-1440-select.jpg`.

---

## 1. Page layout and widths
- **Best.** [Tufte CSS](https://edwardtufte.github.io/tufte-css/): three widths only (text column, margin, `fullwidth`), margin content hidden behind a toggle on small screens (`fetched`). [Gwern, sidenotes](https://gwern.net/sidenote): `sidenotes.js` lays notes out at runtime to avoid overlap, partly collapses long ones, highlights note and anchor together on hover (`fetched`). [incident.io post-incident doc](https://mobbin.com/screens/f27150cd-5e29-4c24-8612-0ef4db267fdd?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): centred text, status pill by the title, tick minimap on the right edge (`mobbin`).
- **Doctopus today.** Text 575px from x 365, comment rail x 980 to 1307, numbered contents in the left margin, wide figures on the text edge (`observed`, reader-1440-top). This already matches Tufte and Gwern in structure.
- **Gap.** Tables, code and sequences are held to the 58ch prose width (the live doc says so in its own "Everything else that renders" section, `observed`). The rail is empty for most of the page while a table beside it scrolls sideways.
- **Recommend: three fit-to-content widths decided at build time** (text, wide, full), Tufte's rule. A block takes the next width only when it measures wider; no toggle. Effort **S to M**.

## 2. Typography
- **Best.** Tufte CSS: links in body colour with an underline, headings stop at h3 ("redesign the document" before h4) (`fetched`). [Medium iOS article](https://mobbin.com/screens/a7822048-31b1-43de-b57f-cf6b10e01924?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) and [Atoms article sheet](https://mobbin.com/screens/240fb9aa-e3e6-4a45-8a21-640462917329?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): about 40 characters a line on a phone, meta on one quiet line (`mobbin`). Measure and leading references are in `docs/research/2026-12-07-notion-pain-points.md` part 4 (`doc`, not refetched).
- **Doctopus today.** Newsreader 17/1.6, 58ch, one quiet meta line ("Created 8 Dec 2026 · 18 min"). At 1440 it reads as well as any reference (`observed`).
- **Gap.** Small. At 390 a body line holds about 34 to 36 characters (counted on "The target is "a Claude artifact and"", `observed`), under the 45 floor the repo's own research cites.
- **Recommend: no type change at desktop; at 390 and under compare 16px page padding against today's 20** in a render-check and let Blake pick. Effort **S**. Lowest priority here.

## 3. Contents / TOC
- **Best.** incident.io tick minimap (link above) and [Productboard doc](https://mobbin.com/screens/153f886a-c1c3-4e59-850a-7ed7c61182d3?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): a column of ticks at the right edge that shows place without words (`mobbin`). [folk help panel](https://mobbin.com/screens/3cc0b73d-f97b-4d94-9729-e5416e4d1549?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): in a narrow column the contents is one collapsed row under the title (`mobbin`). [Headway iOS](https://mobbin.com/screens/429adfc3-b185-499a-bc72-1c9ba0d36fce?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): contents is one icon in the top bar (`mobbin`). [Mintlify](https://www.mintlify.com/docs/ai/contextual-menu) can move page actions into the contents column (`fetched`).
- **Doctopus today.** 1440: numbered left outline with scroll-spy and a per-section "needs action" count, plus a title and section crumb in the stuck bar (`observed`, reader-1440-select). This is better than Notion. 390: no contents on screen; it is two taps away under the octopus, Jump to (`observed`, reader-390-top and reader-1440-menu). 1100 to 1439: crumb only (`doc`, calm-pass spec).
- **Gap.** Below 1440 there is no way to see where you are in the doc or jump without opening the menu. The phone page is the longest (26,244px for 77 records, `doc`).
- **Recommend: the crumb is the contents control below 1440.** Pressing the current section name in the bar opens the same numbered list (with counts) as a sheet on a phone and a popover on a laptop. The crumb is content, so no new chrome and no hint text. Effort **S**.

## 4. Folding detail
- **Best.** [Microsoft Loop code block](https://mobbin.com/screens/62c41127-a54c-49c0-9cee-c4f931ef8e8c?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): content shows its first lines, then "Show more lines" inside the block (`mobbin`). Gwern: long sidenotes are partly collapsed until clicked (`fetched`). [Distill, interactive articles](https://distill.pub/2020/communicating-with-interactive-articles/): details on demand, StretchText, preview cards; warns that interactivity often goes unused (`fetched`). [Notion toggles](https://www.notion.com/help/writing-and-editing-basics): open one at a time, no default-open setting (`fetched`); a weakness to beat.
- **Doctopus today.** A folded claim is a button "Show 45 words" over a clipped preview; options, mocks and Approval are chevron rows (`observed`, snapshot).
- **Gap.** The label is a machine measure (word count), and the preview cuts mid-word ("Notion's Merm"). Not tested: whether browser find reaches folded text.
- **Recommend: partial collapse.** The first full sentence stays readable, the rest fades, the whole block is the target, and folded text is findable with Cmd+F (`hidden="until-found"`; confirm browser support before building). Drop the word count. Effort **S**.

## 5. Highlight-to-ask
- **Best.** [Canva Docs](https://mobbin.com/screens/7b5e3beb-9ff1-46ce-9741-0b17a4afd629?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): one pill above the selection, "Ask Canva" first, then comment icons (`mobbin`). [Perplexity teardown](https://aiuxplayground.com/teardowns/perplexity/citations): selecting a passage offers "Check sources" for that span only, beside "Add to follow-up" (`fetched`, third-party teardown). [Readwise Ghostreader](https://docs.readwise.io/reader/docs/faqs/ghostreader): on mobile, selecting 1 to 3 words slides up a panel with Define, Lookup, Translate "with no prompt to run" (`fetched`). [Notion comments](https://www.notion.com/help/comments-mentions-and-reminders): select, Comment, or Cmd/Ctrl+Shift+M (`fetched`).
- **Doctopus today.** Reader: selecting a word shows one boxed "Comment" popover centred above the selection (`observed`, reader-1440-select). Author: my double-click selected a word and marked the record; no ask popover was in the capture (`observed`, author-1440-select; not pursued, no mutation allowed).
- **Gap.** (a) The popover covers words on the line above ("broken: one press" is hidden), which are the context the reader is selecting from. (b) PRODUCT.md says "the reader's selection is the interface for asking", but the reader page offers only Comment. (c) No keyboard path to act on a selection was found in the menu (`observed`); not exhaustively tested.
- **Recommend: one verb row that never covers the text.** Anchor it at the end of the selection, in the gap between lines or in the rail beside the line at 1100 and up; verbs in order Ask, Simpler, Comment (each is one press, as in Canva); the same row on Cmd/Ctrl+Shift+M. Effort **M**. `needs-decision` for product-manager: should a static shared page offer Ask at all (it has no key), or queue it as a "Not covered" job?

## 6. Sources and citations
- **Best.** Perplexity (teardown above): inline chips name the publisher ("northjersey +3"), a click opens a popover with favicon, domain, headline, excerpt and 1/N paging; the teardown says to avoid "markers without visible domain names" (`fetched`). [Gemini Notebook](https://mobbin.com/screens/e5ced159-147b-4772-bb7b-78d83dba09ef?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): numbered chips after each sentence, sources list beside (`mobbin`). [ChatGPT research](https://mobbin.com/screens/73833b79-1dd5-4354-8fc4-a2e99c33a75e?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): domain chips inline, one Sources pill, a side panel (`mobbin`). [Grammarly Citation Finder](https://mobbin.com/screens/5b3ad81a-9ff1-47cc-a27b-b78a1c301093?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): the source excerpt opens under the claim, with "Claims cited 0/1" (`mobbin`).
- **Doctopus today.** Author: a "1 source" disclosure under each claim (`observed`, author-1440-select). Reader: the same three claims show no source row (`observed`, reader-1440-select).
- **Gap.** "1 source" says how many, not what: a repo file, a Slack thread and a ticket look the same until opened. And the reader, who most needs to check a claim, sees less evidence than the author. The second may be a bug or a stale build: evidence for `investigator`.
- **Recommend: name the source in the chip.** "ttl.ts L10 to 24", "Slack, 3 Dec", then "+2"; a press opens the excerpt in place (the cited-code block already exists). Same on reader and author. Effort **S to M**.

## 7. Approval state marks
- **Best.** incident.io: one status pill ("In progress") beside the title, nothing on the body (`mobbin`). Grammarly Citation Finder: a doc-level progress line, "Claims cited 0/1" (`mobbin`). Notion comments "Minimal": icons only on the right, press to open (`fetched`).
- **Doctopus today.** Dashed amber gutter rule per pending record, "N pending" by the section and first on the meta line (`doc`, DESIGN.md); an "Approval" disclosure under a record and a boxed "6 comments" (reader) or "6 open" (author) button in the bar (`observed`).
- **Gap.** The bar button is the heaviest object on a calm page (2px ink box) and the only boxed control at rest. With 77 records, pending ones are found by scrolling (`predicted`).
- **Recommend: the count is a stepper.** The meta-line count ("3 pending", "6 comments") and its bar twin are plain text; a press goes to the next one, and again to the one after. No list to open first. Effort **S**.

## 8. Toasts and undo
- **Best.** Sonner-style guidance: 4s default is too short to decide on an undo, about 10s for a toast with an action, give a keyboard route, and never make the toast the only way to reverse (`snippet`, shadcn.io Sonner page). Delayed commit: hold the write until the undo window ends (`snippet`, marmelab admin kit). Subframe's shortcut sheet lists Undo Cmd+Z and Redo Cmd+Shift+Z as first-class ([Mobbin](https://mobbin.com/screens/4f9b8ef8-e518-4702-accf-311b0bb3bafb?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp), `mobbin`).
- **Doctopus today.** Quick toast 12s, held on hover, Undo undoes its own change (`doc`, commits 307ce03 and 6db7434). On the author page a boxed "Last change: sign off 1 record (in the browser). Undo last change" sat at the foot over a table right after load and one double-click on a paragraph (`observed`, author-1440-select). I pressed no approval control; I cannot rule out that the box predates my visit.
- **Gap.** A last-change box that shows with no fresh action covers content and reads as an alert. Undo has no standing home once a toast is gone.
- **Recommend: Cmd/Ctrl+Z is the standing undo; the toast appears only after a change.** The same undo sits in the octopus menu as "Undo: sign off 1 record". No box on load. Effort **S to M**.

## 9. Empty and loading states
- **Best.** [Slite agent](https://mobbin.com/screens/07f88f48-e5b6-4581-bd6a-fd99bcea67b2?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): while it works it says what it is reading, line by line (`mobbin`). Perplexity: "Completed N steps" collapses to one line and opens to plain-language steps (`fetched`). [Grammarly Docs empty](https://mobbin.com/screens/2e2daf15-97ce-49e1-8834-dfa45fa5e5c6?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): "Nothing here yet", one sentence, New doc and Upload (`mobbin`).
- **Doctopus today.** The empty decision trail says why it is empty and offers the next step ("None of the 10 decisions here has a date yet... Show the 10 undated") (`observed`). A running ask is an animated dashed rule (`doc`); not seen live.
- **Gap.** While an ask runs, nothing says what the agent is reading or whether it is stuck (`predicted`).
- **Recommend: a step line in the margin card** ("Reading 3 records", "Checking ttl.ts"), which settles to "Answered from 3 records" and stays openable. Effort **M**.

## 10. The library
- **Best.** [Notion Library](https://mobbin.com/screens/efba4a5c-d108-4388-9210-12a819599453?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): one table, tabs for Recents, Favorites, Shared, columns name, created by, last edited (`mobbin`). [Sketch All Documents](https://mobbin.com/screens/4574f9b6-e17f-4b0e-8a8a-b4ed23e77339?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): an empty list states where documents come from (`mobbin`). [Readwise Reader](https://docs.readwise.io/reader/docs/faqs/navigation): the list is "fully keyboard shortcut driven" (`fetched`).
- **Doctopus today.** Not inspected: no library page was served on either port and `docto library` output was not rendered this session.
- **Recommend (`predicted`): a recency-first list, one line per doc,** carrying the state a returning author needs (pending count, open comments, last changed), type to filter, no cards. Effort **S to M**, after an inspection.

## 11. Onboarding and first doc
- **Best.** [Slite "Getting started"](https://mobbin.com/screens/07f88f48-e5b6-4581-bd6a-fd99bcea67b2?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp): the first doc is the onboarding (`mobbin`). [Stripe docs](https://docs.stripe.com/keys): the page opens with how to read it in a terminal and how an agent should use it (`fetched`). Mintlify: "Copy page" as Markdown and "Open in Claude" on every page (`fetched`).
- **Doctopus today.** `docto start` and a New doc item in the author menu (`doc`); the first-run path was not walked.
- **Recommend: the first doc is a Doctopus doc about Doctopus.** `docto start` in an empty folder opens a short, editable sample that uses each record once. No tour, no tips, which fits implied UI. Effort **S**.

## 12. Phone reading
- **Best.** Medium iOS: actions in one bottom bar, text untouched (`mobbin`). Headway: Read or Listen, contents, text size in the top bar (`mobbin`). Tufte CSS: margin content is toggled in line (`fetched`). Readwise: lookups arrive as a sheet from the foot (`fetched`).
- **Doctopus today.** 390: mark, boxed "6 comments", title, meta, text; each comment is a one-line row under its paragraph, clipped with an ellipsis; the octopus sits over the end of a text line at the lower right (`observed`, reader-390-top).
- **Gap.** Popovers designed for a pointer (selection row, comment card, menu) share the screen with the iOS selection callout and the mascot (`predicted`; no device test).
- **Recommend: one sheet from the foot for everything that is a rail or popover on desktop** (comment thread, sources, contents, ask), and the selection verbs docked at the foot while text is selected. Effort **M**.

## 13. Keyboard
- **Best.** Readwise Reader: every action has a key, keys show in hover tooltips, `?` opens the reference, Cmd/Ctrl+K opens a palette (`fetched`). [GitBook Assistant](https://gitbook.com/docs/publishing-documentation/gitbook-ai-assistant): Cmd/Ctrl+I opens the assistant, Cmd/Ctrl+K asks or searches, with the current page as context (`fetched`). [iA Writer](https://ia.net/writer/support/editor/focus-mode): one key (Cmd+D) for focus (`fetched`). [Fabric shortcut sheet](https://mobbin.com/screens/2442e0fe-b8d6-40cf-b70e-417b1b72f117?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp) (`mobbin`).
- **Doctopus today.** The menu walks with arrows and closes on Esc (`doc`); the reader menu holds Share, Jump to, comments, Dark, with no key shown on any item and no search (`observed`, reader-1440-menu).
- **Recommend: Cmd/Ctrl+K opens the octopus menu as a palette.** Type to filter sections, actions and "ask"; each item shows its key. One surface, and it is the menu-first ruling with a keyboard on it. Effort **M**.

---

## Ranked top 5
| # | Change | Why first | Effort |
|---|---|---|---|
| 1 | **Selection verb row that never covers text, with Ask on it** (5) | The selection is the product's stated interface; today it hides the words beside it and offers the reader one verb | M |
| 2 | **Named source chips with the excerpt in place, same for reader and author** (6) | "Evidence stays attached" is the differentiator; a count is not evidence, and the reader sees none | S to M |
| 3 | **Crumb opens the contents below 1440** (3) | Fixes place and jumping on the phone and laptop with no new chrome | S |
| 4 | **Cmd/Ctrl+K on the octopus menu** (13) | One keyboard surface for jump, ask, undo, share; daily-expert fast path | M |
| 5 | **Phone sheet for rail and popover content** (12) | Removes the pointer-only popovers from the smallest screen | M |

Next: 8 (standing undo, no box on load), 7 (count as stepper), 4 (partial collapse).

## Acceptance scenarios for the top 3
- Given a reader selects words mid-paragraph at 1440, when the row appears, then every word of the selected line and the lines above and below stays visible, and Esc removes the row and keeps the selection.
- Given a claim with a code citation and a Slack link, when the page renders for a reader, then the chip names the first source and "+1", and a press opens the excerpt without scrolling the page.
- Given a 390 wide page scrolled into section 6, when the reader presses the section name in the bar, then the numbered list opens with section 6 marked, and choosing 9 closes it and lands the heading below the bar.
- Interruption: given the contents sheet is open and the phone rotates or the page reloads, then the reader is at the same scroll position with the sheet closed.
- Mid-flow error: given Ask is pressed and the agent cannot be reached, then the margin card says so beside the quoted words, keeps the question text, and offers Retry; a toast alone is not enough.

## Not inspected, and leads for others
- Library, first run, a live ask, print, dark mode, 1100 and 320 widths, a real phone, screen reader. Stripe, Linear, Craft, Arc, Substack and Obsidian Publish as rendered pages (fetches returned text only; Obsidian's page listed toggles without behaviour; Medium's help page returned 403; Readwise's shortcut page 404).
- `investigator`: reader page shows no source row where the author shows "1 source"; the "Last change" box on author load.
- `ui-designer`: the look of the verb row, the named chip, the sheet detents, the plain-text count.
- Other sources (`snippet` only): [shadcn.io Sonner](https://www.shadcn.io/ui/ui-sdk/sonner), [marmelab notification](https://marmelab.com/shadcn-admin-kit/docs/notification/).

---

**Your Mobbin AI usage is high this month**

Usage is unlimited during beta. If your usage stays at this level, you may need to purchase more credits once limits take effect. [View usage and plan options](https://mobbin.com/settings/billing-and-usage?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp)
