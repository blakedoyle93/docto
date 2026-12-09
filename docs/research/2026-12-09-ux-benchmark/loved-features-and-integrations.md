# Loved features and team integrations: what to build (2026-12-09)

**Pick: build a "refresh and verify" pass.** The author's agent re-checks every ticket, PR and cited line through its own connectors, writes the status with an as-of date into the doc, and the author stamps the doc "verified until". Confidence: medium-high.

Why, in three lines:
1. Staleness is the complaint that shows up in every team-doc thread read here, and the only answer anyone praises is an owner plus an expiry date (Guru, Notion verified pages).
2. Live status chips are what Notion, Confluence, Coda and Linear all sell. A static file cannot be live, but it can be honest: "Done, checked 9 Dec" beats a chip that silently went stale.
3. Doctopus already has the parts (ticket chips, `owner:`, cite drift, library "Needs attention"). The gap is one agent pass and two dated fields, not a new surface.

What would flip it: if docs are read for a week and then never again, skip verification and build only the decision sweep (rank 3).

Scope: functionality only. UI patterns, comments/diff, recording, charts and the reading surface are other agents' work. Size M. Not redone: `2026-12-07-notion-pain-points.md`, `12-product-engineer-workflow.md`, `13-commercial-direction.md`.

## How this was checked
- **Code** `[verified]` = read this session in this worktree (branch `fable-s26a-suggest`).
- **Web** fetched 2026-12-09. Hacker News through its Algolia API (`hn.algolia.com/api/v1/items/<id>`). HN shows points per story only, never per comment, so quotes carry the thread's points. Quote text was pulled out by the fetch tool from long threads; it flagged that a few author names on nested comments may be wrong. Treat wording as checked, authors as probable.
- **Blocked:** Reddit (reddit.com and one mirror refused the fetch), G2 and Capterra (HTTP 403). Nothing from them is quoted as verified. X was not searched. This is the biggest hole: no r/Notion, r/ProductManagement or r/ExperiencedDevs upvote counts.
- Tags: `[v]` verified, `[i]` inferred, `[u]` unverified (search snippet only).

## Top 15 loved or wished-for features

"Has it" = in this checkout. Effort is for the gap only.

| # | Feature | Best at it | Evidence | Has it | How Doctopus would do it | Effort |
|---|---|---|---|---|---|---|
| 1 | **Plain files you own, no lock-in** | Obsidian | "Obsidian is built on plain Markdown files that can be accessed by any app" ([HN 23324598](https://news.ycombinator.com/item?id=23324598), 1,087 pts) `[v]`. "If you can't get your data out you can't leave." ([HN 43378239](https://news.ycombinator.com/item?id=43378239), 1,952 pts) `[v]`. "Everything is locked in. I want to be able to easily export or back up my notes." ([HN 40832146](https://news.ycombinator.com/item?id=40832146), 551 pts) `[v]` | **y** | Markdown with directives in git is the source (PLAN "Library and sharing"). Say it on the share README. | - |
| 2 | **Works offline** | Obsidian; Notion since Aug 2025 | Notion's own notes: "Judging by Reddit, this is the feature everyone's been waiting for." ([Notion release 2025-08-19](https://www.notion.com/releases/2025-08-19)) `[v]`. "Without internet, Notion is essentially a brick" (HN 43378239) `[v]` | **y** (reading); authoring needs the local server | Nothing to build. | - |
| 3 | **Owner, verified-until, flagged when stale** | Guru; Notion wikis | "Each page has an owner, a contact, and an expiry date." and "Docs become stale and untrusted." ([HN 30371723](https://news.ycombinator.com/item?id=30371723), 187 pts) `[v]`. "The biggest problem about knowledge management is that it gets stale pretty fast" ([HN 28670838](https://news.ycombinator.com/item?id=28670838), 165 pts) `[v]`. Guru: "Every Guru Card has a designated verifier"; overdue is "flagged as unverified but not deleted" ([Guru help](https://help.getguru.com/docs/verifying-and-unverifying-cards)) `[v]`. Notion: owner is mailed when verification expires; outside wikis it is Business and Enterprise only ([Notion help](https://www.notion.com/help/wikis-and-verified-pages)) `[v]` | **partial**: `owner:` on library cards (`src/library.ts:199`), stale after N days of no change (`src/library.ts:374`), "Code changed since" badge. No verified-by, no expiry | See Integrations 4. | M |
| 4 | **Links to issues and PRs that show current status** | Notion link previews, Coda Packs, Confluence Smart Links | Notion: "This preview updates as changes are made to any relevant fields"; 20 tools incl. GitHub, Jira, Linear, Slack, Figma ([Notion help](https://www.notion.com/help/link-previews)) `[v]`. Notion database syncs are one-way and Business/Enterprise only ([Notion help](https://www.notion.com/help/synced-databases)) `[v]`. "two-way sync with external apps" named as most-missing in an r/Notion thread `[u]` | **partial**: ticket chips, status typed by the author, "Never fetched from the provider" (`src/records.ts:196`). GitHub refs are plain link chips | See Integrations 1. | M |
| 5 | **Docs live beside the code and are reviewed like a merge request** | Git plus Markdown; nobody sells it well | "a feature that could set you apart from others is the concept of a 'merge request' for documentation." and "A killer feature would be a staging and approval process." (HN 40832146) `[v]`. "I've always found that wikis are too far from the code." (HN 30371723) `[v]` | **y**: git source, cited lines with drift check, pending then approve | Already the product. Lead with it. | - |
| 6 | **Search that finds the page** | Nobody praised; Confluence most blamed | "It didn't really seem to have any prioritisation - e.g. around titles, headings or any metadata" and "I want a persistent search filter" ([HN 28597895](https://news.ycombinator.com/item?id=28597895), 176 pts) `[v]` | **partial**: library search ranks title, then decision, then claim, with prefix match (PLAN line 201). Filters are not kept in the address; no tag filter (PLAN line 210) | Keep search and filters in the page address; tag filter. | S |
| 7 | **A decision log: why we chose this** | ADRs in git; no doc tool leads | "I like the idea of any sharable decision or conclusion needing to be documented." (HN 30371723) `[v]`. Blake: docs are "read back later to learn why a decision was made" (research 12). External evidence is thin: no ADR thread found | **y**: dated trail, supersedes, library Decisions view | See Integrations 5 for keeping it current. | S |
| 8 | **Reuse one block in many places (transclusion, synced blocks)** | Roam, Obsidian, Notion synced blocks | Obsidian forum: "Edit transcluded (embedded) notes (blocks) in place" 1,082 likes; "rendering block embeds inline" 569 likes ([forum top requests](https://forum.obsidian.md/c/feature-requests/8/l/top?period=all)) `[v]` | **n**: "There is no `doc` ref kind yet" (PLAN line 206) | A `doc:` ref kind, and a build-time copy of another doc's record with a drift hash, the way cited code works. | M |
| 9 | **Typed objects with fields** | Tana supertags, Notion databases, Obsidian Bases | "Obsidian Bases" 695 pts on HN `[v]`. Obsidian forum: nested properties 801 likes; link types and metadata 823 likes `[v]`. Tana page not fetched `[u]` | **y** for typed records; **n** for table views over them | Not now. Library Decisions view covers the main cross-doc query. | - |
| 10 | **Templates** | Notion, Linear | Linear: "Create document templates from workspace settings or from a team's settings." ([Linear docs](https://linear.app/docs/documents)) `[v]`. Obsidian forum: default template for new note 371 likes `[v]` | **partial**: four doc types (`src/doc-types.ts:34`), `--template problem` | See Integrations 6. | S |
| 11 | **History, diff and a draft before it is live** | Google Docs, Almanac | "the only way to work on the next version on Confluence is to have a separate working copy of the page" (HN 40832146) `[v]`. "Maybe keeping a history of plans or even diffing them could be useful." ([HN 39682183](https://news.ycombinator.com/item?id=39682183), 168 pts) `[v]`. Notion keeps 7 to 90 days by plan (prior research) | **y**: git change log (`src/changelog.ts`), checkpoints (`src/versions.ts`), pending state | Covered by the comments/diff agent. | - |
| 12 | **Permissions, SSO, a public link** | Notion, Outline | Top-reacted requests on two open-source wikis: Outline "Local Authentication", "Public sharing of collections"; Docmost "SSO via OIDC?", "Public Wiki" ([Outline](https://github.com/outline/outline/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc), [Docmost](https://github.com/docmost/docmost/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc)) `[v]` order, counts not readable | **n**, by ruling | Do not build. See Integrations 8. | - |
| 13 | **Know who read it; ask for sign-off; subscribe** | Almanac, Linear | Almanac read receipts and approval requests with due dates `[u]` (search snippets of its changelog). Linear: "Subscribers are notified about comments, replies, and significant changes" `[v]` | **n**: static files cannot notify or count readers | The agent posts to Slack (Integrations 2). Sign-off is a comment kind; no read receipts. | S |
| 14 | **AI you can trust: sourced, local, checked** | Nobody yet | "it failed to match basic codebase conventions"; "I wish this ran locally or was self-hosted."; "It would be significantly more helpful if it could ingest my database schema." (HN 39682183) `[v]`. "RAG doesn't fix bad data. It indexes it, amplifies it, and serves it with confidence." ([StagBane, 2026-07-07](https://stagbane.com/blog/stale-confluence-pages-rovo-readiness/), vendor blog) `[v]` | **y**: evidence on every claim, pending until a person approves, "Where I looked" record, runs locally | This is the pitch. A verified-until stamp (row 3) is what makes it hold over time. | - |
| 15 | **The doc tool talks to the other tools** | Notion (MCP server, 20 preview tools), Coda | Notion shipped an MCP server so "AI tools like ChatGPT, Claude, and Cursor reference, create, and update Notion content" (release 2025-08-19) `[v]`. Coda Packs page not fetched `[u]` | **y**, inverted: `docto mcp` plus the author's own connectors | Nothing in Docto touches a provider. Keep it so. | - |

**What the table says.** Rows 1, 2, 5, 11 and 14 are won already and are where the loudest praise is. Rows 3 and 4 are the team gap. Row 8 is the one loved personal-tool feature Doctopus lacks. Rows 9, 12 and 13 are things to decline.

## Integrations: what makes it usable for a team

Rule that holds for all of them `[v]`: Docto makes no network call ("No network calls, ever: refs are links, not synced content", PLAN line 48) and the page allows no connection or frame (`frame-src 'none'`, `src/render.ts:1073`). So every "live" feature becomes: **the agent fetches, Docto stores the result with a date, the page shows the date.**

1. **Issue and PR status chips (Linear, Jira, GitHub).** Today: `refs="ticket:linear:ENG-412@https://..."` plus `ticket-status=TEXT`, typed by hand (`src/cli.ts:119`). Changing it does not un-approve a record (`src/cli.ts:101`) `[v]`, so an agent can refresh it safely. Build: (a) a skill step "refresh refs": for each ticket and GitHub ref, the agent reads the state through its connector and calls `set_record`; (b) a new `refs-checked=YYYY-MM-DD` attribute; (c) the chip reads "In review, checked 9 Dec" and turns quiet-amber when the check is older than N days; (d) status for `github:` PR refs (open, merged, closed), which have none today; (e) `docto check` warns `refs-stale`. Optional later: the author's scheduled agent runs it nightly and commits. **M.** Risk: an agent writes a wrong status; the as-of date and source link are the mitigation, and it is never shown as approved fact.
2. **Slack unfurls.** Slack "crawls the URL, looks for common OpenGraph and X ... Card metadata" ([Slack docs](https://docs.slack.dev/messaging/unfurling-links-in-messages/)) `[v]`. A file behind company sign-in cannot be crawled `[i]`, and the page has a description but no `og:` tags (`src/seo-meta.ts`, no match for `og:`) `[v]`. Build: (a) `og:title` and `og:description` for hosts that are reachable, **S**; (b) better: a skill step "announce" where the agent posts title, status, latest decision, open questions and the link through the author's Slack connector. That is a richer unfurl than Slack would make, and needs no Slack app. **S.** A custom Slack app with `chat.unfurl` is out: it needs a server.
3. **Figma embeds.** A live embed needs a frame, which the page forbids `[v]`. Build: the agent takes a frame screenshot through its Figma connector and adds a `figure` record with the Figma link and `captured=YYYY-MM-DD`; the refresh pass re-captures and flags "design changed since" when the image differs. Same pattern for Loom or a dashboard: a dated still plus a link. **S-M.**
4. **Staleness, ownership, verification (Guru-style).** Have: `owner:`, stale-days, cite drift `[v]`. Build: frontmatter `verified_by`, `verified_on`, `review_by` (stamped by a person, like `approve`: an agent may not set it, same rule as `--allow-approve`); a line under the title "Verified by Blake 9 Dec, review by 9 Mar"; library "Needs attention" gains "verification expired"; editing an approved record or a drifted cite or a ticket that moved to Done makes the doc "needs re-verify" (Guru un-verifies on a non-verifier edit `[v]`). The agent prepares the re-verify: runs cite-check and the ref refresh, lists what moved, proposes pending edits; the person reads the list and stamps. **M.** Note the StagBane point `[v]`: only a human confirming counts as verified; an edit date does not.
5. **Decision log kept current.** Have: the trail and quick-log `[v]`. Gap: decisions made later in Slack or tickets (Blake, research 12). Build: a skill step "decisions since": the agent searches Slack, Linear and Granola from the doc's `updated:` date for the feature's terms, proposes pending `decision` records with source chips, and logs each search in "Where I looked". **S** (skill text only; `log_decision` exists).
6. **Templates.** Have: doc types as a registry and a problem template `[v]`. Build: `docto new --from <doc.md>` that copies sections and record types with placeholder text, so a team's best doc becomes its template; the interview skill is the real template. **S.**
7. **Search.** Have: library search at build time `[v]`. Build: address state and tag filter (row 6). Cross-tool search stays the agent's job. **S.**
8. **Permissions.** Ruling `[v]` (CLAUDE.md, PLAN line 197): no sign-in, no hosting; access is whatever the git host or static host enforces. Research 13 reverses this only for a paid hosted product. Recommend nothing; `needs-decision` only if Blake reopens hosting.
9. **Export.** Have: Markdown source, print stylesheet, `docto share` `[v]`. Not built: `share --zip` (PLAN line 210) and Markdown without directives, so a doc can be pasted into Notion or Confluence (pain-points row 11). **S** each.

## Ranked: top 7 to build

| Rank | Build | Why this rank | Effort |
|---|---|---|---|
| 1 | **Refresh pass**: agent updates ticket and PR status, `refs-checked` date on the chip, `refs-stale` lint | Answers the most-sold team feature without breaking no-network; reuses chips and MCP | M |
| 2 | **Verified-until**: `verified_by`, `review_by`, title line, library flag, auto "needs re-verify" | The one staleness fix people praise; makes agent-written docs trustworthy months later | M |
| 3 | **Decisions-since sweep** (skill) | Blake's own stated need; cheapest; feeds the headline feature | S |
| 4 | **Announce to Slack** (skill) plus `og:` tags | Replaces unfurls, notifications and "who should read this" in one step | S |
| 5 | **`doc:` refs and record transclusion** with drift hash | Most-liked wish in the Obsidian data; stops copy-paste between docs; makes the library a web | M |
| 6 | **Figma frame as a dated figure** | Design context in the doc without a frame; same refresh pass | S-M |
| 7 | **Export**: `share --zip`, plain Markdown out; template from a doc | No-lock-in is the loudest praise; these close the last holes | S |

Ranks 1, 2 and 6 share one mechanism (agent fetches, dated attribute, quiet flag when old). Build the mechanism once in rank 1.

**Runner-up to the pick:** transclusion first. It loses because it helps one author; ranks 1 and 2 are what a second reader needs to trust the page.

## Risks and assumptions
- Assumes authors will run a refresh, or schedule their agent to. If not, dated chips still fail honestly, which is the point.
- An agent-written status is hearsay. Keep it metadata with a date and link; never let it flip a record to approved.
- `set_record` on an approved record through MCP: the CLI rule says filing fields do not un-approve; that MCP's `approvalLeak` treats `ticket-status` the same way was not traced `[i]`.
- HN readers are engineers who like files and git. That biases rows 1 and 5 upward. PM and non-technical voices are missing because Reddit, G2 and Capterra were blocked.

## Docs versus code drift
- PLAN line 43 lists ref kinds github, notion, slack; code has a fourth, `ticket` (`src/records.ts:181`). PLAN is behind.
- PRODUCT.md still says "33 tests", "No ... sharing" and names lenses; share, library and one view have shipped. Not a finding for this decision.

## Not inspected
- Reddit, G2, Capterra, X: blocked or not searched. Craft, Dropbox Paper, Quip, Mem, Reflect, Tettra: nothing fetched; no claims made. Tana, Coda, Slite, Almanac: vendor pages failed (404 or redirect); only snippets.
- Linear issue mentions inside documents (whether they show status): the docs page does not say.
- Whether a built page shows its build date; in-doc search; how `approvalLeak` treats metadata; any connector's real status fields or rate limits.
- GitHub reaction counts on Outline and Docmost: order read, numbers unlabelled.
- No build or test was run.

## Sources (fetched 2026-12-09)
HN via Algolia API: 23324598, 43378239, 40832146, 30371723, 28670838, 28597895, 39682183, 44954665. Notion help: link-previews, wikis-and-verified-pages, synced-databases; release 2025-08-19. Guru help: verifying-and-unverifying-cards. Linear docs: documents. Atlassian: insert-links-and-anchors. Slack: unfurling-links-in-messages. Obsidian forum: feature-requests top (all time). StagBane blog 2026-07-07. GitHub issue lists: outline/outline, docmost/docmost.
