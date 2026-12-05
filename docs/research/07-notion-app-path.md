# 07 Notion app path: can living-doc be Notion-native?

Date: 2026-12-05. Size: M-L. Builds on 06-ai-integration-options.md (rows 16, 21 to 24) and docs/PLAN.md.
Tags: [verified] = fetched from Notion official docs/help/blog this session (URL in Sources); [inferred] = reasoned from verified facts; [unverified] = not confirmed.
Tooling note: the context7 MCP returned "Invalid API key". The `npx ctx7@latest` CLI worked for the Notion API library (`/llmstxt/developers_notion_llms_txt`, views endpoint). Everything else is from WebFetch of Notion pages.

## 0. Answer

**Pick: C, hybrid. Keep our viewer as the product (records, lenses, highlight-to-ask). Add Notion as a one-way publish target plus a comment bridge, built after the personal gate. Do not build Notion-native (B).**

1. Notion has no way to add UI on text selection, and the API cannot create a comment anchored to a text range. Highlight-to-ask is the product's core, so B loses it. [verified, section 1]
2. Typed records, validated Mermaid, and `pending` status do map onto Notion databases and code blocks, but as conventions, not enforced types. [inferred]
3. Slack Q&A and GitHub work through our own `ask()` service (6 option 26) far better than through Notion's native integrations, which are one-way and generic. [verified/inferred, section 3]

Flip to B if: the company bans a hosted third-party viewer AND accepts block-level asks instead of selection-level asks. Flip to A (export only, no bridge) if Notion Business plan and webhook hosting are not available.

## 1. What Notion can do today (exact limits)

| Capability | What it does | Limit that matters here | Tag |
|---|---|---|---|
| Internal integration | Static token, workspace owner creates it, each page must be shared with it | Owner-only creation | verified |
| OAuth (public/scoped) integration | Per-user OAuth; user picks pages; scope fixed at creation | Marketplace review not needed to start auth; admin install rules not described | verified |
| Comments API | `comments.create` attaches to exactly one of `parent.page_id`, `parent.block_id`, `discussion_id` | **"Does not support creating a new discussion anchored to a selected range of text."** You can reply into an existing selected-text discussion via `discussion_id`. Needs insert and read comment capabilities (off by default) | verified |
| Webhooks | `comment.created` arrives "within a few seconds"; aggregated events (`page.content_updated`) take a minute or two | Payload is ids only (`entity.id`), so fetch the comment. Endpoint must be public HTTPS, so no localhost. HMAC `X-Notion-Signature`. Retry behaviour not seen | verified |
| Rate limits | 600 req/min Business/Enterprise, 180 other plans; data-source query about 3 req/s; 2000 chars per rich-text object; 100 elements per array; 1000 blocks and 500KB per payload | No API price listed on the limits page. Notion API pricing beyond plan seats: not found | verified |
| Blocks | Code block `language` enum includes `mermaid`; toggle, callout (with children), embed (url or file_upload), bookmark, equation (KaTeX in rich text), synced block | Mermaid is stored as source text. Whether the Notion app renders it as a diagram: not stated in the API doc [unverified]. Synced block: "The API does not support updating synced block content." Embed: API skips the metadata lookup the app does | verified |
| Embeds (app) | Paste an `https` URL; 1,900+ domains via Iframely; some sites refuse framing ("Failed to Load"); login-gated embeds fail in desktop/mobile apps | Arbitrary self-hosted viewer embed: not stated for or against, test it. An uploaded `.html` becomes an HTML block via API (what it renders: unverified) | verified / unverified |
| Database views | `POST /v1/views` with `database_id`, `data_source_id`, `name`, `type` (table, board, calendar), `filter`, `sorts` (Notion-Version 2026-03-11) | Views are saved filters; a reader picks one. A lens that filters by multi-select `audience` works. No per-record "collapse by depth" beyond grouping/toggles | verified (ctx7 CLI) |
| Notion AI | Highlight text then "Edit with AI" (fix grammar, length, tone, review). Searches pages the user can access; follows permissions | Article does not list "explain" or "diagram" as selection actions, and does not describe Q&A on the open page. No Mermaid mention. Business/Enterprise; image generation capped (10 per 24h in beta). Not our prompts, no citations-to-record, no `pending` | verified |
| Custom Agents | Triggers: schedule; Notion events (comment added to a page, page added/removed in a database, property updated); Slack (message, emoji reaction, @mention). Filters by property, view, keyword. Tools: Notion pages added explicitly, web toggle, Slack, sub-agents | Business/Enterprise only, run on Notion credits (about 5/10/25 credits for simple/medium/complex tasks; creator's credits). Page does not say agents can reply to comments, and does not mention GitHub or MCP [unverified]. Agent prompt is Notion's model, not our `ask()` | verified |
| Workers (public beta, May 2026) | Hosted runtime for custom code: agent tools, database sync from any API, webhook triggers; CLI `ntn` on all plans | Deploy needs Business/Enterprise; same credit system, free through August 2026. Blog: no UI extensions, custom views or selection hooks mentioned | verified |
| External Agent API | Bring outside agents in as workspace participants | Private beta, waitlist | verified |
| Notion MCP | Search workspace, create/edit pages, manage databases; clients Claude, ChatGPT, Gemini; admins manage clients | Tool list, auth and rate limits not on the page I fetched. 06 says per-user OAuth, guests blocked (from 05) | verified / see 06 |
| UI on text selection | No integration surface found: no browser-side plugin API, custom view API or selection hook in anything fetched | Absence of evidence, not a proof [inferred]. A browser extension (06 option 29) is the only third-party route and anchors to page text, not record ids | inferred |

Direct answers to 06's "not confirmed" list:
- Webhook delay: `comment.created` within a few seconds; aggregated events 1 to 2 minutes. [verified]
- Comment anchoring to a text selection: cannot create one via API; reply to an existing one is possible. [verified]
- Embed support: URL embeds yes via Iframely, framing can be refused, own viewer untested. [verified / unverified]
- API pricing and rate limits: limits above; no separate API fee found; Custom Agents and Workers cost credits, Business plan needed for several features. Seat and plan prices not fetched. [verified / unverified]

## 2. Mapping our model to Notion

| Our concept | Notion form | Fidelity |
|---|---|---|
| Doc | One parent page plus one database (data source) of records | good |
| Record (claim, evidence, decision, risk, term, goal, summary, answer) | Database row; body as page content; `type`, `id`, `section`, `audience` (multi-select), `depth`, `visibility`, `status`, `source_hash`, `author` as properties | Properties are not enforced types. No parser-grade validation (our `ldoc check`) unless a Worker or our sync does it [inferred] |
| Diagram | Row with a code block `language: mermaid` | Source is storable [verified]. Render in app unverified. No `mermaid.parse` gate unless our sync runs it |
| Evidence link (`for=c12`) | Relation property | good |
| Lens (PO/Eng/Visual) | Saved database view with `audience` filter and sort | Good for filtering [verified API]. Lens is a view the reader chooses, and filtering is the only effect: no prose re-ordering, no per-lens collapse default |
| Collapse | Toggle block or group-by | Weaker than our per-record collapse |
| Pending answers | Rows with `status = pending`, filtered out of default views | good |
| Highlight then ask | Comment on the block, or @mention a Custom Agent | **Lost**: selection granularity is block, not quote. We would store block id plus the user's typed quote [inferred] |
| Ask kinds (simplify, diagram, evidence) | Parsed from comment text prefix (`/simplify`, `/diagram`) | Typed by hand, no preset buttons |
| Cited answer | Reply comment with links to record pages, plus a pending row | Citations become links, not enforced |
| Not covered then research job | Bridge replies `not_covered` and creates a `research` row; Worker or our queue runs it | good [inferred] |
| Streaming | Not available; one reply after the model finishes | Lost; 06 estimated 3 to 8 s via bridge, plus webhook seconds |
| Git-friendly diffs, `source_hash`, one-file build | Notion page history only | Lost unless our markdown stays source of truth and syncs one way |
| Multi-author, comments with author | Native: Notion permissions, comment author, sharing | **Gained**. This is the real upside, matching the company-wide target |
| `access` vs lens | Notion page permissions are real access control; views are not | Gained if sensitive records are separate pages [inferred] |

Lost versus our viewer: selection-anchored asks, preset popup, streaming, enforced record schema and Mermaid validation, single-file portability, per-record collapse. Gained: company adoption, identity, permissions, notifications, mobile.

## 3. Slack and GitHub

| Integration | Native Notion behaviour [verified] | Fit for this product |
|---|---|---|
| Slack link preview | Pasting a Notion link shows a preview; AI summary property shown for database pages | Useful: share a record or lens page in a channel |
| Slack notifications | Mentions, comments, property changes, page invites to Slack via settings; database automations on paid plans | Useful for "new pending answer" and "research job done" |
| Send to Notion | `/notion create`, `/notion task`; "Send to Notion"; not in Slack threads | Weak: creates generic pages, not typed records; could seed a `question` row |
| Custom Agent in Slack | Triggers: message, emoji reaction, @mention (public and private channels it is given); Q&A template about $0.03 to $0.11 per run (search result, Notion help) | Partial: answers from granted Notion pages, with Notion's model and no record-id citation or `pending` control. Business/Enterprise, credits |
| Notion AI answering from Slack | Mentioned; detail on a separate page, not read | Unverified |
| GitHub database sync | PRs and issues, one-way into Notion, read-only properties, Business plan; excludes PR comments and review details; description is plain text | Weak: syncs PRs not repo files. Does not bring `docs/*.md` records into Notion. Could link records to PRs as a relation |
| GitHub as agent tool or trigger | Not stated on the custom-agent page; a developer blog lists GitHub as a partner MCP integration | Unverified; do not plan on it |
| Workers database sync | Any API into Notion databases on a schedule | Our records into Notion: a Worker could do it, but our own sync using the Notion API does the same without credits [inferred] |

What works: Slack previews and notifications (free to us), and our own Slack bot calling `ask()` (06 option 26) for typed, cited, pending answers. GitHub: our CI step (06 option 35) re-checks anchors and pushes records to Notion; Notion's GitHub sync adds PR context only. [inferred]

## 4. Three architectures

| | A: Own viewer plus Notion export | B: Notion-native, comment bridge | C: Hybrid (viewer plus Notion publish plus bridge) |
|---|---|---|---|
| Build effort | Plan packages 0 to 4, plus an export package: records to rows (about 1 package) | Skip viewer packages 2, 3. New: schema setup, sync, webhook receiver, `ask()` adapter, comment parser | A plus B's bridge (about 2 extra packages) after the personal gate |
| Running cost | Own API key, $0.11 to $2/mo personal (06/05 figures); Notion needs only a token | Same model cost, plus Notion Business for Workers/agents; webhook host (Worker about $0 to $5/mo per 06) | Both; seats already paid if the company has Business |
| Highlight-to-ask UX | Full: quote anchor, preset kinds, streaming | Block-level comment or @agent; typed prefix; no streaming; selection-anchor impossible via API [verified] | Full in viewer; block-level in Notion |
| Lenses | Full in viewer; Notion views are optional extras | Saved views only | Both |
| Typed records and Mermaid validation | Source of truth stays ours | Conventions only | Ours is source of truth, Notion is a projection |
| Slack fit | Our bot or notifications later | Notion native previews/notifications, Slack Q&A agent partial | Native previews plus our bot |
| GitHub fit | CI plus git-native markdown (best) | Notion sync PRs only | CI plus git-native |
| Multi-author, company adoption | Needs hosting, SSO | Native | Native in Notion, viewer for power users |
| Risk | Readers must leave Notion | Core feature lost; coupled to Notion beta features (Workers, agents) and credits | Two surfaces to keep consistent; one-way sync avoids edit conflicts [inferred] |

Recommendation: **C, staged.** Order: personal gate (packages 0 to 4, unchanged) then Notion publish (one-way export, records as rows, lens views created via `POST /v1/views`) then comment bridge (`comment.created` webhook to the existing `ask()`, block-level anchor, reply via `comments.create`, pending rows). This matches 06's pick order and keeps the `ask()` adapter rule.
Why it beats B: B drops the one feature the product is about, and Notion's own selection AI cannot explain, diagram or cite to records [verified: only edit actions listed].
Why it beats A alone: company uses Notion, and comments, permissions and notifications there cost us nothing to build.

Flip conditions:
- To B: company forbids any hosted viewer and the team accepts block-level asks. Test first: does the Notion app render `mermaid` code blocks? If not, B also loses Visual lens.
- To A only: the company has no Notion Business plan (Workers, agents need it; GitHub sync needs it) or IT blocks a public webhook endpoint.
- Re-open C if Notion ships selection-anchored comment creation or a UI extension API (not present in anything fetched).
- Re-check the Custom Agent route if its comment replies and GitHub tool support are confirmed: it could replace the bridge, at the price of Notion credits and less control over prompts and citations.

## 5. Risks, assumptions, unknowns

- Single-source: the Notion docs I fetched are summaries from WebFetch's small model, not raw pages. Quotes ("does not support creating a new discussion anchored...", "does not support updating synced block content") should be re-read on developers.notion.com before building.
- Notion Slack AI details, Custom Agent GitHub support, comment reply by agents: unverified.
- Mermaid rendering in the Notion app, self-hosted viewer embed, HTML block rendering: need a 10-minute manual test in a Notion workspace (owner: Blake).
- Notion plan and credit prices; whether the company is on Business/Enterprise (owner: Blake, ask IT).
- Workers are public beta and free only through August 2026; pricing after that unknown. [verified for the date; price unknown]
- Assumption: a one-way export is acceptable; two-way sync would need conflict rules and is not recommended.
- Does reading a selected-text comment's discussion expose the quoted text? Not confirmed; if yes, the bridge could recover a quote anchor for replies only.

## Not inspected

Notion webhook retry and event-delivery page; Notion MCP tool list and auth page; "Notion AI in Slack" page; Custom Agent GitHub tool support; Notion plan pricing; Notion marketplace review rules; whether Notion renders Mermaid; any code or workspace test run; Notion Developer Platform docs for Workers limits (runtime, timeouts).

## Sources (fetched 2026-12-05)

- https://developers.notion.com/reference/create-a-comment
- https://developers.notion.com/reference/webhooks
- https://developers.notion.com/reference/request-limits
- https://developers.notion.com/reference/block
- https://developers.notion.com/guides/get-started/authorization
- https://developers.notion.com/guides/mcp/mcp
- ctx7 CLI `/llmstxt/developers_notion_llms_txt` (POST /v1/views, Notion-Version 2026-03-11)
- https://www.notion.com/help/embed-and-connect-other-apps
- https://www.notion.com/help/slack
- https://www.notion.com/help/github
- https://www.notion.com/help/notion-ai-faqs
- https://www.notion.com/help/custom-agent
- https://www.notion.com/help/custom-agent-pricing
- https://www.notion.com/blog/introducing-developer-platform
- Search leads (not primary): TechCrunch 2026-05-13 on Notion developer platform; Notion Custom Agents product and pricing pages (Slack Q&A about $0.03 to $0.11 per run).
