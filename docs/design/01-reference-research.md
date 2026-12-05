# Living Doc viewer: reference research

Date: 2026-12-05. Scope: reference research only, no mocks, no source edits. Next owner: ui-designer (directions) after Blake reads the open questions.

## Method and evidence

- Current UI seen: `docs/render-check/po-390.png` and `eng-1440.png` (observed, light theme only; dark not seen). Code read: `src/render.ts`, `docs/PLAN.md`.
- Mobbin: 12 queries (screens, ios and web), about 90 screens viewed. Tag `mobbin:<id>` means `https://mobbin.com/screens/<id>`. Fetched 2026-12-05.
- Web: 3 searches (Readwise docs, Hypothesis help, OpenAI canvas help). Search snippets only, no page fetches. Tag `web`.
- Mobbin notice to pass on: "Your Mobbin AI usage is high this month. Usage is unlimited during beta. If your usage stays at this level, you may need to purchase more credits once limits take effect." Billing: https://mobbin.com/settings/billing-and-usage
- NOT verified: Google Docs, Medium, Slite, Coda, GitHub PRs, Linear comments (Mobbin returned none of these for the queries; Linear only showed a Views list). Anything said about them is memory and tagged `unverified`. Hypothesis and Readwise mobile screens were not seen, only help-text descriptions. No Mobbin screen of Notion's selection toolbar on touch.

## What the current viewer already has (observed)

Sticky bar with pill lens switch (min 44px), `<details>` records with a type chip, title and +/- toggle, evidence nested with a left rule, status word only for non-approved records. Gaps for this brief: no selection affordance, no pending or not-covered visual, no citation chip, collapsed titles truncate mid-sentence at 390 ("Ship a personal-use version first: one user, local, own API key." fine, but "Later, let anyone in a company create docs, invite others to comment and ask questions, and get near-instan..." cut), and the lens switch changes the whole page with no sign of what changed.

## 1. Text-selection popup and action menus (touch first)

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| Matter iOS, `mobbin:058e54c1-2c6e-4568-939e-72ca0bd6ef85` | Floating pill above selection: Play, Highlight, Co-Reader (the AI action), Copy. AI sits as one peer verb, not a separate mode | Native iOS menu clash is avoided only because they own the reader; selection handles still draw over the pill on short selections |
| Fable iOS, `mobbin:c491cd50-9a5b-41ff-9e6b-a60dab87d0c7` | Own pill with colour-coded actions and left/right chevrons for overflow, so 4 icons fit 390 | Overflow chevrons hide actions; discoverability of the 5th item is low |
| Craft iOS, `mobbin:5881a0bc-1644-47a5-9bc6-77782ce35326` | Bottom action bar after block selection: React, Comment, Assistant, Edit, Delete. Thumb reach, labelled icons, AI is named | Block-level only; bar covers content under the thumb |
| Perplexity iOS, `mobbin:9f61959b-8ac5-497f-a58a-a6db44e100be` | "Ask follow up" is the first row of the system menu on selected answer text, so ask-in-place needs no new chrome | Rides the OS menu, so no control over contents or order; list is long (Look Up, Translate, Search Web, Share) |
| Readwise Reader, `web` https://docs.readwise.io/reader/guides/ghostreader/chat | Mobile: ghost icon in the annotation bar opens chat with the passage attached. Presets change with selection size (1 to 3 words gives Quick Lookup, a paragraph gives a different list). Web: "Chat about this" or key G | Chat opens as a separate panel, so the answer is not in place |
| Hypothesis, `web` https://web.hypothes.is/help/annotation-basics/ | Two-verb adder (Annotate, Highlight) with keys a and h. Anchor stores the quote | Mobile needs a special link; a design doc says the adder cannot reuse desktop UI because iOS and Android own the popup (proposal, may not have shipped) |
| ChatGPT canvas, `web` https://help.openai.com/en/articles/9930697-what-is-the-canvas-feature-in-chatgpt | Floating "Ask ChatGPT" on selection; block-comment icon selects a whole paragraph. Targeted edits when text is selected | Explanations land in the side chat, not at the selection |

Takeaway: on touch the OS menu always opens too. Everyone either owns a pill (Matter, Fable) or adds one row to the OS menu (Perplexity). Selection scope should change the offered kinds (Readwise).

## 2. Inline comments and ask-in-place

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| Craft web, `mobbin:d2215d8a-48a5-4c3d-856f-10dd9d4bc7cb` | Highlighted span, reaction chips under it, popover thread anchored below | Popover covers the next paragraph; desktop only |
| Cofounder, `mobbin:b281e31b-4f28-456e-88bd-83791e276879` | "Whole document" vs "Use selection" toggle in the comment box, comment is addressed to an agent, "0 pending requests" counter | Dense composer; counter has no link to the items |
| Confluence, `mobbin:b1d8a6e4-ac59-44d7-b237-816ee1d678fb` | Right-edge thread card with up/down to step comments, resolve | Margin card is gone at 390; mobile falls to a list (unverified) |
| Notion AI, `mobbin:f9b9cd0f-383d-45c0-af2f-893c1b5e612d` (order of Notion results assumed) | Result appears over the selected paragraph with undo and accept check, so the change is reviewable in place | Replaces text; living-doc must not overwrite approved records |
| Dovetail, `mobbin:9560df4e-9dba-41bc-b331-512d9ad90a3c` | Persistent tinted highlights over source text plus a side comment panel | Highlights lack any type or status colour |
| Plane, `mobbin:3b473173-2b86-470d-a998-3a2b677cf834` | Quote chip echoed in the comment composer ("the core design principles...") | Chip is plain text with no jump-back link |

Google Docs, Medium, Slite, Coda, GitHub PR inline threads: not verified in this session. From memory (`unverified`): GitHub and Google use a margin or gutter thread with resolve and "outdated" labels; useful precedent for the PLAN's "flag outdated" anchor drift.

## 3. Lens, audience and view switching

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| Depop stats, `mobbin:89830f70-0f7a-41ce-b98c-178bc6e87f32` | Compact two-state segmented "View as: Graph / Table" for the same data | Label says "View as" but no description of what differs |
| Record Club, `mobbin:0e985575-eb61-46a9-a60e-329def798423` | Tabs for scope plus filter chips and a toggle list of what is "included" | Two stacked controls; too heavy for 3 lenses |
| Hashnode preview, `mobbin:b4bd5e18-e7a6-4374-9a1b-e50ccfeff7da` | "Web Desktop / Web Mobile / Email" radio row previews the same content per audience | Radios, not touch sized |
| Linear Views, `mobbin:7e48f41c-5f98-4a2b-8e2c-f397d5abfd5b` | Saved view list with an owner and "Personal views, only visible to you" wording, a good model for lens-is-emphasis-not-permission | List page only, no in-document switch |
| Notion AI summary instructions, `mobbin:fa0f3ae6-c4cc-432f-87ba-77e66f63146e` | Audience-presets menu (Auto, Candidate Interview, Customer Call, Stand-Up) next to the same summary | Hidden in a menu |

Takeaway: nobody tells the reader what the lens hid. Existing pill switcher is already the right control; the missing piece is a "N records hidden for PO" cue.

## 4. Collapsible record lists and dense card reading

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| Current living-doc 390 (observed, `docs/render-check/po-390.png`) | 44px rows, chip plus title, one-tap expand | Several rows truncate mid-word; no count or expand-all; dense wall of identical white cards |
| Gemini Notebook, `mobbin:b102da47-7fa9-4356-8b85-493a5eab06e7` | Numbered footnote markers in prose, sources list in a left rail, suggested next questions | Three-panel layout is desktop only |
| Dovetail, `mobbin:9560df4e-9dba-41bc-b331-512d9ad90a3c` | Q&A blocks with a question header and tinted answer body | Heavy block chrome |
| Notion toggles, no Mobbin screen, `unverified` | Toggle with rotating caret, children indented | n/a |

Takeaway: the app's type chips already work. Improve by showing a one-line gist that ends at a word boundary, a section count ("4 records, 1 open"), and a subtler card (rule instead of border box) so 30+ records read as a document, not a list of boxes.

## 5. Loading, not-covered, error and pending-approval

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| ChatGPT research, `mobbin:b045e2cd-4f54-424a-97f6-4c5954f0c1e1` and `mobbin:73833b79-1dd5-4354-8fc4-a2e99c33a75e` | Async job card: title, progress bar, "2 sources", Stop; "Multitasking" note says you can keep reading; side activity log of what it read | Takes a column; log is long |
| Copilot, `mobbin:c2cad8e4-77eb-4cd8-ae5e-26748339323c` | Plan text, bar, "Reading: site" line, Cancel | Single line of progress is vague |
| Mistral, `mobbin:181ce284-3dcd-4d44-bb1f-368d2e5db997` | "Researching...", 30 sources avatar stack, "15 min estimate", Cancel | Pixel-bar animation is decoration |
| Dropbox Dash, `mobbin:f4ca9d48-c17a-40e5-98a2-f3a293483967` | "Thinking" with named steps ("Searching for...", "Analyzing 20 sources") | Looks like a transcript |
| Grammarly, `mobbin:82d0d01f-8aa2-4fe4-a658-1498c92fb1ae` and Confluence AI, `mobbin:048344a5-3f3c-4740-b41f-c8ca1e34b23f` | Pending-approval pattern: suggestion card with Accept / Dismiss, or Discard / Insert below / Replace, with "AI. Verify results." | Accept is the only styled option; no source shown |
| Bevel, `mobbin:ce3d6d39-0356-43a0-be24-cd8bcf302c6f` | Error is inline under the user's message with a single Retry, not a full screen | Generic "Something Went Wrong", no cause |
| Full-screen errors (Zomato `75f456ee-9a20-476e-9ff6-ba091ff27adb`, Bolt Food `68295fea-b87b-4e4a-b87b-4e4a`) | none useful | Illustrated full-page errors are wrong for an in-place answer |
| Remote, `mobbin:ba95143b-a6c8-4f24-8351-2f39bf6d7e52` | Honest scope line: "This answer draws on Remote's knowledge base and isn't official support" | Footer-size, easy to miss |

No reference shows a distinct "not covered by the source" state with a queued follow-up. That one we design ourselves; closest are Remote's scope line plus the ChatGPT job card.

## 6. Citations inline

| Reference | Does well | Does badly or does not fit |
|---|---|---|
| Gemini Notebook, `mobbin:b102da47-7fa9-4356-8b85-493a5eab06e7` | Small numbered superscripts in prose, count under the composer ("8 sources") | Number does not say which kind of source |
| Customer.io, `mobbin:fafcbfb9-fa85-4b4d-b17f-54df962305b5` | "5 references" popover: title plus URL per row, external-link icon | Popover floats over the composer |
| Cohere, `mobbin:4100675f-3440-45a6-8b20-de1a8c765568` | Favicon+domain chips under the paragraph they support, "+8" overflow | Chip row per paragraph, not per claim |
| ChatGPT, `mobbin:73833b79-1dd5-4354-8fc4-a2e99c33a75e` | "Sources" button with stacked avatars, side panel lists them | Sources detached from sentences |
| Voicenotes, `mobbin:8441e812-7920-4e2e-b1e1-a44224f92574` | Quiet "Sources" line under the answer naming the note | Not tappable in the screenshot |

Our citations are record ids, not URLs, so a chip can carry the target record's type colour (`--c-claim` etc.) and tap to scroll and open that record.

## Recommended patterns (8 to 12)

All use existing tokens from `src/render.ts` (`--accent`, `--c-*`, `--line`, `--card`) unless marked.

| # | Pattern | Reason | Source refs |
|---|---|---|---|
| 1 | Own floating selection pill, anchored above selection, 4 slots max: Simplify, Diagram, Evidence, More. Challenge and the async kinds live under More. On 390, 44px targets and flip below the selection when no room above. | Matches Matter and Fable; PLAN has 9 kinds, which will not fit a pill | Matter, Fable |
| 2 | On touch, fall back to a bottom action bar (Craft style) whenever the OS callout would collide with the pill; also expose the same kinds as one row in the OS menu is not possible on the web, so the bar is the reliable path | iOS callout sits in the same place as an own pill | Craft, Perplexity |
| 3 | Scope-aware presets: 1 to 3 words offers Clarify (term lookup); a sentence offers all instant kinds; a whole record offers re-lens | Readwise does this and it cuts menu length | Readwise `web` |
| 4 | Answer inserts directly under the anchor record as an indented pending record: dashed or tinted edge, `answer` chip, "Pending" status text plus Approve and Discard buttons. Never replace approved text. | Notion and Confluence show results over text; we want the PLAN rule that replies stay pending | Notion, Confluence AI, Grammarly |
| 5 | Persist the highlight as a tinted quote with a small marker, and echo the quote as a chip in the pending record that scrolls back to it | Dovetail and Plane do the first and second halves | Dovetail, Plane |
| 6 | Citation chips are record-id chips coloured by the cited record's type, shown at the end of the sentence they support; tap scrolls to and opens the record. A reply with no chip shows "No citation" in the risk colour. | Cohere chip pattern, adapted to ids; satisfies "no citation means flagged" | Cohere, Gemini Notebook |
| 7 | Job card for async and not-covered states: "Not covered by this research. Researching." plus plain-language step line, Stop, and "keep reading" note; result lands later as a pending record under the same anchor. Distinct from error: neutral colour, no icon illustration. | No reference has a not-covered state; ChatGPT and Copilot cards are the closest structure | ChatGPT, Copilot, Remote |
| 8 | Inline error: one line under the anchor, reason (model failed, Mermaid invalid, offline), single Retry. A failed diagram keeps its existing source fallback. | Bevel pattern; current code already has `.diagram-err` | Bevel |
| 9 | Lens switch stays as pills but adds a hidden-count line under the bar ("PO lens: 9 records hidden. Emphasis only, not access"). Optional per-lens summary stays first. | Nobody tells the reader what the lens hid; Linear wording model | Depop, Linear |
| 10 | Collapsed row gist: cut at a word boundary, two lines max, section header shows "n records". Add Expand all and Collapse all for the section. | Observed truncation at 390; Notion toggles pattern | observed `po-390.png` |
| 11 | Lighten cards: keep type chip and left type-colour rule, drop the full border box on summary-depth records so the page reads as a document | Observed 390 render is a uniform stack of boxes | observed |
| 12 | Pending count in the bar ("2 pending") that opens a list of pending records and jumps to each; replaces a separate approval screen for the MVP | Cofounder "pending requests" counter, made actionable | Cofounder |

## Anti-generic notes

Tells to avoid: right-hand chat panel for answers (ChatGPT canvas, Notion) because mobile has no room and the PLAN wants answers anchored; illustrated full-screen errors; typewriter shimmer as decoration; sparkle icons for AI. Trends worth skipping: pixel-bar research animation (Mistral), three-pane notebook layout (Gemini Notebook), glass popovers. One memorable moment to design for: tap a record id chip and the cited record opens and flashes once.

## Open questions

1. Is the pending Approve/Discard on the reader's screen (you are the only user now), or only in the CLI? Decides pattern 4 and 12.
2. Which 3 kinds go in the primary pill: Simplify, Diagram, Evidence (my guess) or Clarify instead of Evidence?
3. Should a not-covered question also be saved if you dismiss the job card? PLAN says it queues a `research` stub; the UI needs a visible "queued" end state.
4. Should highlights persist across reloads even when the ask is cancelled (pattern 5)?
5. Dark theme is in code but I saw only light; mock phase should include both. Needs dark render before final colours.
6. Not verified: Google Docs, Medium, Slite, Coda, GitHub PR and Linear comment UIs, plus Notion selection toolbar on touch. Worth a short follow-up if those matter.

## Hand-off to next step

Directions and mocks (390 and 1440, light and dark) for: selection pill and bar, pending answer record, not-covered job card, inline error, citation chip, lens hidden-count. New tokens likely needed for pending (tint) and not-covered (neutral) states; propose in the mock phase, none added here.
