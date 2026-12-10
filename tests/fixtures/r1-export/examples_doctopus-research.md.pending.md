# Docto tool

*Status: built. Created 2026-12-05.*

## Context

One feature's full research is stored once. Each reader sees a view made for them, and can highlight any text to ask for a simpler explanation, a diagram or the evidence. Personal use costs cents a month. Company use needs a company-paid model account.

Typed markdown records with audience, depth and visibility tags. A static HTML viewer filters records per lens. A localhost `/ask` service builds context from permitted records, calls the model with prompt caching, validates Mermaid and returns cited, pending records.

Store everything, show what each reader needs, answer questions in place with text or diagrams.

Long technical docs lose readers who need visuals or a simpler view, and the evidence behind a doc is rarely visible to the people questioning it.

> Blake gets lost in walls of text and jargon, learns best from visuals, and writes docs that must serve a product owner, a reviewing engineer and a skimmer.
>
> Source: docs/PLAN.md, Problem and outcome

One doc serves three audiences: a product owner (why, scope, risks), a reviewing engineer (low-level design) and a skimmer who wants diagrams.

> Google design docs, Rust RFCs, MADR and arc42 share one spine: context, goals and non-goals, design, alternatives, risks. Google's template has no TL;DR.
>
> Source: 01-doc-content-and-audiences.md

**Term: record:** A typed unit of the doc: claim, evidence, decision, risk, term, goal, diagram, summary or answer. Every record carries audience, depth and visibility.

**Term: lens:** A filter and ordering over records for one audience. A lens decides emphasis, not permission.

## Goals and non-goals

**Goal:** Store as much information about a feature as possible, and render only what a chosen lens needs.

**Goal:** Let a reader highlight text and get an instant, cited answer, a simpler explanation or a diagram anchored to that spot.

**Goal:** Ship a personal-use version first: one user, local, own API key.

**Goal:** Later, let anyone in a company create docs, invite others to comment and ask questions, and get near-instant replies.

**Risk:** Non-goals for the MVP: hosting, authentication, sharing, a rich editor, real-time collaboration. Scope creep here would delay the test of whether lenses help.

## Design overview

Records live in markdown as directive blocks, so the store is diffable in git and needs no database for the MVP.

> Store everything as typed records in markdown. The format is diffable and git-friendly.
>
> Source: docs/PLAN.md, Core model

**Records feed lenses, and reader questions read only permitted records**

1. Research inputs → Record store
2. Record store → Lens filter
3. Lens filter → Rendered doc
4. Rendered doc → Reader question
5. Reader question → Answer service
6. Record store → Answer service
7. Answer service → Pending records
8. Pending records → Record store: author approves

**Ask path on the server: permitted records in, pending records out**

1. POST /ask → Records permitted?
2. Records permitted? → Refuse: no
3. Build context → Model call
4. Model call → Valid reply?
5. Valid reply? → Model call: no, once
6. Valid reply? → Pending records: yes
7. Records permitted? → Build context: yes
8. Pending records → Record store

**One question over time: reader, viewer, ask service, model**

1. Reader → Viewer: highlight text, pick a kind
2. Viewer → Server: POST /ask with record id and quote
3. Note (Server): build context from permitted records only
4. Server → Model: one call, cached doc context
5. Model → Server: cited reply
6. Server → Viewer: pending records
7. Viewer → Reader: answer anchored to the highlight

A lens is a filter plus an ordering over records. PO shows why, scope and risks. Engineer adds detail and appendix. Visual reduces each section to a diagram and a one-line takeaway.

> A lens is a filter plus an order over records. Lens is emphasis, not permission.
>
> Source: docs/PLAN.md, Core model

Visibility (shown, collapsed, hidden) is separate from audience. A static HTML export that embeds every lens leaks hidden records through view-source, so confidential content needs a separate access field.

> Critic: "A lens is not a permission. If Q&A gets the whole doc as context, a PO's question can surface hidden cost or security notes."
>
> Source: 04-critic.md

**One highlight question from popup to approved record**

1. Reader → Viewer: highlight text, pick Explain simply
2. Viewer → Ask service: POST /ask (recordId, kind, lens)
3. Note (Ask service): load permitted records
4. Ask service → Model: cached doc context + question
5. Model → Ask service: answer with citations
6. Note (Ask service): validate Mermaid, check citations
7. Ask service → Viewer: pending answer record
8. Reader → Viewer: author approves

**Reader highlights text, asks, and sees the question saved**

1. Design overview (opens here)
2. Ask
3. Saved

Path t-ask:

1. POST /reviews {kind: comment, text, record} → Local server
2. Local server → reviews/ folder: no token spent
3. Local server → No auth, local only

Comments anchor to a record id first, with the quoted text as a fallback, and are flagged outdated when neither can be re-found. A reader may highlight generated text that is not in the source.

> A reader can highlight an LLM summary that is not in the source. Anchor to the record id first and use the quote only as a fallback.
>
> Source: 04-critic.md

## Asking and AI replies

Every ask has one shape: kind, anchor, text, lens, reader. Every reply is a set of pending records.

> Every ask is one request with kind, anchor (record id plus quote), text, lens and reader. Every reply is proposed records, pending until the author approves.
>
> Source: docs/PLAN.md, What people can ask

Clarify, simplify, visualise and evidence requests are instant, single model calls. Internal audit, external research and design sketches are async jobs, stubbed in the MVP.

> Instant kinds are one model call. Async kinds are jobs with tools. A stub means the popup offers it and saves a queued review item.
>
> Source: docs/PLAN.md, What people can ask

Answers cite record ids. An answer without a citation is flagged, and stays pending until the author approves it.

> Replies cite record ids. No citation means flagged.
>
> Source: docs/PLAN.md, What people can ask

**Risk:** LLM-generated Mermaid can be invalid or claim things the doc never says. Mitigation: validate with the Mermaid parser, retry once, and keep results pending.

## Auth and who pays

The builder's Claude subscription cannot serve other people. Anthropic bans routing users through Pro or Max credentials and offering "Sign in with Claude".

> Anthropic legal and compliance page, fetched 2026-12-05: developers may not "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users".
>
> Source: 04-critic.md section 2

A user running their own unmodified Claude Code is allowed. A plugin or skill they run inside their own session is the cleanest route. An in-product button that drives `claude -p` is a grey zone.

> A plugin the user installs and runs in their own Claude Code session is the cleanest route. An in-product claude -p run button on subscriptions sits in the grey zone.
>
> Source: 04-critic.md section 2

## Costs

Personal use costs about $0.11 to $2 a month at 20 questions a week, with $0 hosting and a $5 minimum API credit.

> Inferred from verified prices, with assumed cache hit rates. Haiku 5.5 as default, Sonnet 5.5 for diagrams.
>
> Source: 05-costs-and-options.md

At 200 readers asking 5 questions a week, model cost is about $58 a month on Sonnet 5.5 with caching, $202 without, and about $3 on Haiku 5.5. Hosting adds $0 to $45 a month.

> At 200 readers and 5 questions a week, Sonnet 5.5 with caching is about $58 a month and Haiku 5.5 about $3 a month. Hosting adds $0 to $45 a month.
>
> Source: 05-costs-and-options.md

**Monthly model cost by scenario, USD**

| scenario | usd_per_month (USD) |
| --- | --- |
| Personal (Haiku) | 0.11 |
| Personal (Sonnet) | 2 |
| Company (Haiku) | 3 |
| Company (Sonnet, cached) | 58 |
| Company (Sonnet, no cache) | 202 |

Source: At 200 readers asking 5 questions a week, model cost is about $58 a month on Sonnet 5.5 with caching, $202 without, and about $3 on Haiku…

**Risk:** A 5-minute cache miss costs 1.25 times input, so a cold cache is worse than no cache. Log cache_read_input_tokens from the first call.

Wrapped docs assistants are the expensive path. Mintlify is about $0.25 per answer, roughly $1,430 a month at 200 readers.

> Wrapped assistants are the expensive path. Mintlify charges 25 credits per answer at $0.01 per overage credit, about $0.25 per answer.
>
> Source: 05-costs-and-options.md

## Decisions and alternatives

**Decision: Viewer stack:** Plain TypeScript producing one HTML file, not Next.js. Reversible, and keeps the first build small.

Decided by Blake on 2026-12-05. Source: verbal.

**Decision: Auth strategy (superseded):** In order: no-LLM copy-prompt, the user's own Claude Code session, server-side API key through a provider-agnostic SDK, hosted at the builder's cost only as a capped trial. Personal MVP uses the owner's own API key on localhost.

Decided by Blake on 2026-12-05. Source: verbal. Replaced by: Readers leave comments and the author replies. AI answering is optional and secondary: nothing a reader does costs tokens by default, and….

**Decision: Company paths (proposed):** Path A: hosted viewer plus answer service on a company-owned API account, the only path with highlight-to-ask. Path B: records exposed as an MCP server into company-paid Claude, ChatGPT or Cursor seats, near-zero ops but no highlight UI. Both need internal approval.

Proposed by Blake on 2026-12-05. Source: verbal.

**How the scope moved, from research to company use**

- **2026-12-05** Research and plan drafted: Four research reports and the MVP plan, personal use only.
- **2026-12-06** Lens gate passed: Lenses became presets, not walls. Priority moved to comments, typed refs and author lint before more AI.
- **2027** Company use: Auth, invites and hosting, only after the personal gate holds.

**Decision:** Lenses are presets, not walls. PO, Engineer and Visual stay as three starting views, but an audience tag only sets the default view, and nothing is hard-hidden in the personal MVP. This settles [the lens risk](#r-lenses): the gate passed.

Decided by Blake on 2026-12-06. Source: verbal.

> Lens gate passed on 2026-12-06: Blake read the example doc in each lens and kept all three as starting views.
>
> Source: docs/PLAN.md decision log

**Decision:** Readers leave comments and the author replies. AI answering is optional and secondary: nothing a reader does costs tokens by default, and the author may use their own signed-in Claude or none.

Decided by Blake on 2026-12-06. Source: verbal. Replaces: Auth strategy.

**Decision:** Typed refs cover GitHub and Notion first, with Slack as links only. Refs are links, never synced content, so the viewer makes no network calls for them.

Decided by Blake on 2026-12-06. Source: verbal.

## Risks and open questions

**Risk:** Lenses may not help real reading. A gate after the static viewer tests this before any AI work is built.

**Risk:** Company docs are confidential. Sending them to a model provider needs a security review and an approved model route.

**Risk:** No product was found that combines reader lenses, a highlight question returning an anchored diagram and an agent-resolved review. This is absence of evidence, so trial Notion, GitBook agents and Gemini comments before relying on it.

Open questions: who are the first five readers, is hidden content confidential or only de-emphasised, and do reader answers become part of the doc or stay private.

> Is hidden content just de-emphasised for a lens, or confidential for some readers? Do reader answers become part of the doc or stay private to the reader?
>
> Source: 04-critic.md, open questions
