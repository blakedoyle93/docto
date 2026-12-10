# Integrations: what Doctopus does with other apps, and what to build next (2026-12-11)

**Pick: stop adding "fetch" features; build the write-back half.** Most read-side work already shipped (refresh pass, decisions-since, announce, dated stills, `doc:` refs, verify). What is missing is (1) pushing a doc's actions out as tickets, (2) a deterministic announce message, (3) a Notion-flavoured export, and (4) a few places where the skill promises more than the data model allows. Confidence: medium-high. Size of the pick: S to M per item, no new network code.

Why, in three lines:
1. The 2026-12-09 research (`2026-12-09-ux-benchmark/loved-features-and-integrations.md`) ranked refresh, verify, decisions-since, announce, `doc:` refs, Figma still, export. Code now has all of them `[verified]` (rows below). Rebuilding them would be waste.
2. Every remaining gap is "Docto owns the format, the agent owns the call": a list command, a lint, an export flavour, an enum widened. None needs a token, a server or a subscription credential.
3. Tags: `[v]` read this session (file:line or URL fetched 2026-12-11), `[i]` inferred, `[u]` not confirmed against a primary source.

What would flip it: if Blake never files tickets from a doc (he starts from tickets), drop rank 1 and take rank 6.

Rules respected `[v]`: no network call from Docto (`src/import.ts:1-3`, PLAN "No network calls, ever"), no hosting, no sign-in, no subscription credential (CLAUDE.md). Detection of connectors is agent-side (memory `project-context-kit`; `skills/doctopus-intake/SKILL.md:45`).

## Shared mechanisms already in the code (reuse, do not rebuild)

| Mechanism | Where | Notes |
|---|---|---|
| Typed refs: `github`, `notion`, `slack`, `ticket`, `doc` | `src/records.ts:198`; parse `src/parse.ts:278-290` | Ticket providers `linear`, `jira`, `github-issue`. PLAN line 43 still lists only three kinds (drift, `doc` and `ticket` are built). |
| Ticket status + `refs-checked` + `refs-stale` lint | `src/records.ts:311`, `src/lint.ts:115` | Filing fields: never void an approval. |
| Dated figure still + `figure-stale`, `figure-image-changed` | `src/refresh.ts:45-48`, `src/lint.ts:117` | Label by host: Figma frame, Loom video. |
| Decisions-since, Announce, Refresh pass, Design stills (skill text) | `skills/doctopus/SKILL.md:52-56` | Agent does the fetch and post. |
| Where I looked record | `skills/doctopus-intake/SKILL.md:115` | One row per search. |
| Slack paste to readable text | `src/slack.ts:1-71` | `<url\|label>`, `<@U>`, `<#C\|name>`, `*b*`, `_i_`, `~s~`, emoji codes. |
| Import: Markdown or export folder (Notion, Confluence, Google Docs), csv to charts, images | `src/import.ts`, `src/import-fs.ts`, `src/mcp.ts:289` | Rules only, every record pending. |
| Export plain Markdown, no directives | `src/export-md.ts:1-4`, `src/help.ts:415` | Links line carries ref names and ticket status (`src/export-md.ts:94-99`). |
| Share folder / `--zip`, `og:` tags | `src/library.ts:912`, `src/seo-meta.ts:52` | Built 2026-12-10. |
| Verify stamp (person only) | `src/parse.ts:487`, `src/help.ts:307` | Agents cannot write it. |
| Reviews import (JSON v1, comments only from page) | `src/reviews-import.ts:113` | The path for replies gathered elsewhere. |

## Per-app table

Sizes are for the gap only. "Skill" = text in `skills/doctopus/SKILL.md`.

### Slack
- **Today:** paste parsing `src/slack.ts`; `slack:` ref is a link chip, never fetched (`src/parse.ts`, PLAN line 47); decision/problem `source=slack`; Announce skill step (`SKILL.md:56`): plain text, at most six lines, shown to the person before sending; `og:` tags for reachable hosts (`src/seo-meta.ts:52`); decisions-since searches Slack (`SKILL.md:55`).
- **Loved:** a message that previews itself, and a thread where the discussion happens (HN 30371723 "docs become stale and untrusted"; Notion sells Slack link previews, per prior research row 4).
- **Gap:** the announce message is improvised by the agent each time, so it varies and cannot be tested. Replies in the thread never come back as comments on records. The skill says "plain text", but Slack's own syntax gives links as `<https://...|label>` and bold as `*x*`, and "There's no specific list syntax" `[v]` (docs.slack.dev/messaging/formatting-message-text, fetched 2026-12-11). Docto already writes the inverse parser (`src/slack.ts`) but not the writer.
- **Design:** (a) `docto announce <doc.md> --slack [--link URL]` prints the message from the doc only: title, status line, latest decision, open question count, unreviewed count, the link as `<url|label>`, `&`, `<`, `>` escaped, at most six lines. No network. The agent posts it. **S.** (b) Skill step "gather replies": agent reads the thread through its connector, writes comment JSON, `docto reviews import` files them (existing format). Docto never contacts Slack. **S.** (c) A custom Slack app with `chat.unfurl` stays out (needs a server).
- **Do not:** treat a Slack reply as an approval.

### Notion
- **Today:** `docto import` reads a Notion export folder (page id stripped from names, `src/import.ts:54-62`; dates "December 7, 2026" parsed at `:117`); callouts and toggles become plain notes; `export --md` for pasting (`src/help.ts:415`, example `| pbcopy`); `notion:` ref is a link chip; decision `source=notion`; context kit lists Notion as a source.
- **Loved:** pages that stay editable by everyone, link previews, Notion's own MCP "so AI tools like ChatGPT, Claude, and Cursor reference, create, and update Notion content" (release 2025-08-19, prior research row 15).
- **New fact `[v]`** (developers.notion.com/guides/data-apis/working-with-markdown-content, fetched 2026-12-11): the Notion API now creates pages from Markdown (`POST /v1/pages` with `markdown`), reads a page as Markdown (`GET /v1/pages/:page_id/markdown`) and patches it (`PATCH` with `update_content`, `replace_content`, `insert_content`). `v2` "Notion-flavored Markdown" is the default on Notion-Version `2026-12-01`; `v1` returns `validation_error` there. It supports `<callout>`, `<toggle>`, `<columns>`, `<table-of-contents />`, `<page url>`, `<unknown>` for blocks it cannot show. Create is capped at 5,000 blocks. Reads truncate near 20,000 records and file URLs in the output expire. The page did not state a release date.
- **Gap:** our export has no Notion flavour (a Risk or a depth-folded record becomes a plain paragraph); no way to see what colleagues changed in Notion since export; the 2026-12-05 research (`07-notion-app-path.md` section 0) already ruled one-way publish plus comments, not Notion-native.
- **Design:** (a) `export --md --flavor notion`: `note`/`risk` as `<callout>`, `depth=detail` records as `<toggle>`, tables as GFM; default output unchanged. The agent then calls its Notion create/update tool with the text and writes back `refs="notion:URL"` plus `refs-checked` on the doc's source record. **S-M.** (b) `docto diff-import <doc.md> <page.md>`: runs the rules importer in memory on the page the agent fetched and prints records whose text differs (nothing written); the agent files each as a pending edit. **M.**
- **Do not:** write the Notion API key anywhere; the connector holds it.

### Linear
- **Today:** `ticket:linear:ENG-412@https://linear.app/...` chip, host must be `linear.app` (`src/parse.ts:278`); `ticket-status`; refresh pass; decisions-since searches Linear; context kit takes a team scope.
- **Loved:** statuses that update themselves, issue keys that auto-link. Linear: typing `ENG-123` links the issue, and `linear.app/team/issue/ENG-123` works `[v]` (linear.app/docs/editor, fetched 2026-12-11). Linear pastes Markdown into rich text and has "Copy issue as Markdown" `[v]` (same page). Linear imports documents from Notion, Confluence and Google Docs, and "Images, equations and comments don't transfer" from Google Docs `[v]` (linear.app/docs/documents).
- **Gap:** actions and requirements in a doc are never turned into tickets; nobody can see which are unfiled. After the agent files them, the link back to the doc is manual. The export's `Links:` line prints `ENG-412 (In review)` but plain text does not carry a status to a place that auto-links keys (fine: Linear links the key itself).
- **Design:** (a) `docto actions <doc.md> --unfiled [--json]` lists `action` and `requirement` records with no `ticket:` ref; lint `action-no-ticket` advisory only (warn, never `--strict` unless asked). (b) Skill step "file tickets": agent creates each issue through its connector with the record text and the doc link, then `set <id> refs=... ticket-status=...`. **S-M** (see rank 1).
- **Do not:** claim an issue is Done from the doc; the chip shows what the agent read on a date.

### Jira
- **Today:** same ticket chip (`jira`; host check is open for jira, `src/parse.ts:278`); `atlassian.net` named "Jira" (`src/reader.ts:136`); refresh pass lists Jira.
- **Loved:** the key as the thread's identity; rich descriptions.
- **Gap:** how descriptions are written. Community reports say the Atlassian Rovo MCP server takes the description as markdown only and can silently strip embedded media on edit `[u]` (community.developer.atlassian.com thread 101278; Jira ECO-1688; search results, not Atlassian docs). So: never edit an existing description; create issues with the new text, comment instead of overwrite.
- **Design:** same as Linear (rank 1), plus a skill sentence "in Jira, create or comment, never replace a description". **S** (skill text).
- **Do not:** generate Jira wiki markup or ADF in Docto; that is the connector's job.

### GitHub
- **Today:** `github:owner/repo#N` or `@sha` or URL becomes a link chip (`src/parse.ts:282-290`); a PR gets a status only as `ticket:github-issue:#123@https://github.com/o/r/pull/123` (`SKILL.md:52`); cited code lines with drift (`cite-drifted`, `src/lint.ts:19`); `docto check --strict` is a CI-shaped exit code; `export --md` and git are the "docs beside the code" story.
- **Loved:** docs in the repo, reviewed like a merge request ("a 'merge request' for documentation", HN 40832146).
- **Gap:** two ways to link a PR (`github:` has no status; `ticket:github-issue` does) and nothing tells the author; no ready CI recipe that fails a PR on `cite-drifted` or `refs-stale`.
- **Design:** (a) lint `github-ref-no-status` is noise, so instead make `refresh` skill text say "convert `github:` PR refs to `ticket:github-issue`" and have `docto refs --list` show kind and age (rank 4). (b) `docs/recipes/ci-check.yml` and a README line: `docto check --strict` on changed docs. **S.**
- **Do not:** ask for a GitHub token in Docto; `gh` and the connector carry it.

### Figma
- **Today:** dated still as `figure` with `url` and `captured`; `figure-stale`, `figure-image-changed`; skill compares bytes and sends a changed image back to pending (`SKILL.md:54`); mock skill reads Figma read-only (`skills/doctopus-mock/SKILL.md:37`).
- **Loved:** the real frame next to the text. A live embed needs a frame; the page has `frame-src 'none'` (`src/render.ts`, per prior research).
- **Gap:** none worth building now. One S item: the still's caption names the frame node (from the `node-id` in the URL) so two frames of one file are told apart `[i]`.
- **Design:** nothing new in this round. **-**

### Google Docs / Drive
- **Today:** import accepts a Google Docs export folder (`src/mcp.ts:289`); `docs.google.com` is named "Google Docs" on a chip (`src/reader.ts:136`) but `refs` has no kind for it.
- **Loved:** everyone can open it. Google Docs now imports and exports Markdown: File > Download > Markdown (.md); File > Open > Upload; "Copy as Markdown" and "Paste from Markdown" are off until enabled under Tools > Preferences `[v]` (workspaceupdates.googleblog.com/2024/07/import-and-export-markdown-in-google-docs.html, via search 2026-12-11; the Help Center page itself not fetched).
- **Gap:** no `link:` ref kind, so a Drive doc, Confluence page, Loom or Figma file cannot be a typed ref, only evidence `src` or a figure `url`. Export `--md` is already the path out; nothing tells the person how to get it into Docs.
- **Design:** (a) a generic `link:https://...` ref kind (https only, host-named chip). **S.** (b) one README recipe: `docto export --md --out`, then Docs File > Open > Upload. **S.**
- **Do not:** use a Drive API from Docto.

### Confluence
- **Today:** import reads a Confluence export folder; no ref kind; a Marketplace approach is out of scope.
- **Loved:** space structure and macros (prior research says Confluence is the most blamed for search).
- **Gap:** getting a doc in. Native paste behaviour is inconsistent: a 2017 Atlassian Community answer says the Cloud editor converts pasted Markdown, 2025 threads report it showing as a code snippet; Marketplace apps do folder import `[u]` (community.atlassian.com threads, search 2026-12-11). Do not promise it.
- **Design:** covered by `link:` ref and the export recipe; state "paste may not convert; use a Marketplace Markdown importer" in the recipe. **S.**

### Loom
- **Today:** a Loom link on a figure is captioned "Loom video, captured 9 Dec" (`src/refresh.ts:45`); host named on chips; Docto's own walkthrough recording and transcription is a separate path (`src/transcribe.ts`, memory `project-walkthrough-recording`).
- **Loved:** a face and a voice next to the text.
- **Gap:** a decision made on a Loom or in a PR review cannot be logged with a truthful source: `SOURCE_KINDS` is `slack, ticket, notion, verbal, meeting, email` (`src/records.ts:58`, `src/parse.ts:724`). Decisions-since searches GitHub and Granola (`SKILL.md:55`) but the enum has no `github` or `recording` value.
- **Design:** widen the decision source enum with `github`, `doc`, `recording`; update help text and skill. **S** (rank 6).
- **Do not:** download or host video.

### Granola
- **Today:** intake treats "a meeting log (Granola, Otter, notes)" as a source (`skills/doctopus-intake/SKILL.md:20`); decisions-since names Granola; source text `Granola 9 Dec`.
- **Loved:** `[u]` not researched this round (no primary source fetched). Whether a Granola connector exists in the user's tool list was not checked.
- **Gap:** meeting log to `problem` record keeps quotes verbatim (skill rule); no gap in Docto itself.
- **Design:** nothing. Agent detection handles absence (context kit).

### Email (Gmail)
- **Today:** `source=email` on decisions and problems (`src/records.ts:58,111`); intake: "quotes stay verbatim with sender and date" (`skills/doctopus-intake/SKILL.md:21`); decisions-since lists email.
- **Loved:** `[u]` not researched.
- **Gap:** an email has no stable public URL, so `url=` for a decision is usually empty; lint `decision-no-source` accepts `source=email` without a url (`src/lint.ts:102`). Fine.
- **Design:** nothing. Never put message ids or addresses in a shared doc (`share` already strips names without email addresses per `.claude/skills/docto/SKILL.md:69`).

## Ranked build list (top 8)

Each item names the one line that proves it works. All rules-only, no network.

1. **Unfiled actions to tickets (Linear, Jira, GitHub).** `docto actions <doc> --unfiled --json` plus lint `action-no-ticket` (advisory) plus a "File tickets" skill step that writes `ticket:` refs back. Size S-M. Test: a fixture with two `action` records, one with a `ticket:linear:` ref, prints exactly the other; after `set <id> refs=ticket:linear:ENG-9@https://linear.app/x/issue/ENG-9`, the list is empty and `check` is quiet.
2. **`docto announce <doc> --slack [--link URL]`.** Deterministic six-line mrkdwn message from the doc. Size S. Test: output is at most six lines, the link is `<url|label>`, a title containing `<` and `&` is escaped, a pending record is counted as unreviewed and never described as approved, and the command makes no network call (runs with the network blocked).
3. **`export --md --flavor notion`.** Callouts and toggles for Notion-flavoured Markdown. Size S-M. Test: a doc with a `risk` and a `depth=detail` record exports `<callout>` and `<toggle>`, no `:::` line, and the default `export --md` output is byte-identical to before.
4. **`docto refs <doc> --list [--json]`.** Every ref, ticket, figure and cite with kind, last checked day and age, so the refresh pass needs no parsing; nudge `github:` PR refs to `ticket:github-issue`. Size S. Test: fixture with one stale ticket, one fresh, one figure over the limit lists three rows sorted by age and flags the two stale ones the same way `check` does.
5. **`link:` ref kind (any https host, host-named chip) plus the Docs/Confluence/Loom export recipe.** Size S. Test: `refs="link:https://docs.google.com/document/d/x"` parses, renders a chip reading "Google Docs", and `link:http://...` is refused with the existing URL policy message.
6. **Widen decision `source` with `github`, `doc`, `recording`.** Size S. Test: `docto log --source github --url https://github.com/o/r/pull/9` is accepted, `check` raises no `decision-no-source`, a made-up kind is still refused.
7. **Slack reply gather (skill step) via `reviews import`.** Agent turns a thread's replies into comment JSON v1; a test fixture proves a thread with two replies imports as two open comments anchored to one record. Size S. Test: `docto reviews import` on the fixture writes two reviews and approves nothing.
8. **`docto diff-import <doc> <page.md>` for Notion edits.** Rules importer in memory against a page fetched with Notion's read-as-Markdown endpoint; prints records whose text differs. Size M. Test: editing one paragraph in the page makes exactly one record show as changed and the doc file is byte-identical afterwards.

Ranks 1 to 3 give the most-visible team value (tickets, chat, wiki) and reuse shipped parts. 4 and 6 fix places where the skill and the data model disagree. 8 is last because it has the most surface for a small win.

Runner-up to the pick: a Jira/Confluence-specific exporter. It loses because the connector's own format conversion decides what lands and reports of it are `[u]`.

## Risks and assumptions
- Agent-written statuses are hearsay with a date; never shown as approval (existing rule).
- Notion Markdown behaviour is documented for Notion-Version `2026-12-01`; the connector's pinned version may differ, so keep flavour output small (callout, toggle, tables) and test import of the fetched page `[i]`.
- A connector may lack a tool Docto assumes (e.g. Granola, Gmail). The context kit's agent-side detection covers it; skill text must say "if your tools lack this, say so" `[i]`.
- Jira description overwrite risks are community-reported only `[u]`.

## Docs versus code drift
| Doc says | Code says |
|---|---|
| PLAN line 43: refs kinds github, notion, slack | `src/records.ts:198`: plus `ticket`, `doc` |
| PLAN line 15 "Integrations to look at later: Slack, Figma, Notion, GitHub" | refresh, announce skill, stills, import, export all shipped |
| Skill `SKILL.md:55` searches GitHub and Granola for decisions | decision `source` enum has neither (`src/records.ts:58`) |
| `SKILL.md:56` "Plain text" announce | Slack's own link syntax is `<url\|label>` `[v]`; plain URLs auto-link, so the skill is workable but untested |

## Not inspected
- Tests for any of the above; no build or test was run.
- Whether `docto reviews import` takes Slack-sourced comments without `--commentsOnly`, and whether any MCP tool writes comments (the MCP tool list was not enumerated).
- Whether the Notion API `v2` tags (`<callout>`, `<toggle>`) round-trip through `GET .../markdown` exactly as written; only the doc page was read.
- Linear's Markdown tables and list handling on paste; Atlassian Rovo MCP official docs; Granola, Loom, Gmail connector docs and tool lists; Google Docs Help Center page (blog and search summary only).
- ctx7 was not used: none of the facts above are about an installed library (Notion, Linear, Slack, Google, Atlassian are services, read from vendor pages).

## Sources (fetched 2026-12-11)
- Notion, Working with Markdown content: https://developers.notion.com/guides/data-apis/working-with-markdown-content
- Slack, Formatting message text: https://docs.slack.dev/messaging/formatting-message-text/
- Linear, Editor: https://linear.app/docs/editor ; Documents: https://linear.app/docs/documents
- Google Workspace Updates, Markdown in Docs (2024-07-16): https://workspaceupdates.googleblog.com/2024/07/import-and-export-markdown-in-google-docs.html (search result, not fetched)
- Atlassian Community and Jira bug (search results only): https://community.developer.atlassian.com/t/rovo-mcp-server-no-attachment-upload-tool-and-description-drops-adf-media-nodes-on-edit/101278 ; https://jira.atlassian.com/browse/ECO-1688 ; https://community.atlassian.com/forums/Confluence-questions/Import-markdown-into-Confluence/qaa-p/1866270
- Prior research: `docs/research/2026-12-09-ux-benchmark/loved-features-and-integrations.md`, `docs/research/07-notion-app-path.md`, `docs/research/2026-12-07-notion-pain-points.md`
