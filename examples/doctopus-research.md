---
title: Doctopus tool
status: built
created: 2026-12-05
sections:
  - id: context
    title: Context
  - id: goals
    title: Goals and non-goals
  - id: design
    title: Design overview
  - id: asking
    title: Asking and AI replies
  - id: auth
    title: Auth and who pays
  - id: costs
    title: Costs
  - id: decisions
    title: Decisions and alternatives
  - id: risks
    title: Risks and open questions
---

<!-- Hand-converted from docs/research/2026-12-05-doc-tool (reports 01 to 05). Test fixture for the parser and viewer. -->

:::summary{id=sum-po section=context lens=po audience=po depth=summary}
One feature's full research is stored once. Each reader sees a view made for them, and can highlight any text to ask for a simpler explanation, a diagram or the evidence. Personal use costs cents a month. Company use needs a company-paid model account.
:::

:::summary{id=sum-eng section=context lens=eng audience=eng depth=summary}
Typed markdown records with audience, depth and visibility tags. A static HTML viewer filters records per lens. A localhost `/ask` service builds context from permitted records, calls the model with prompt caching, validates Mermaid and returns cited, pending records.
:::

:::summary{id=sum-vis section=context lens=vis audience=vis depth=summary}
Store everything, show what each reader needs, answer questions in place with text or diagrams.
:::

:::claim{id=c-problem section=context audience=po,eng,vis depth=summary}
Long technical docs lose readers who need visuals or a simpler view, and the evidence behind a doc is rarely visible to the people questioning it.
:::

:::evidence{id=evidence-context-1 section=context audience=po,eng depth=detail for=c-problem src="docs/PLAN.md, Problem and outcome" status=approved}
Blake gets lost in walls of text and jargon, learns best from visuals, and writes docs that must serve a product owner, a reviewing engineer and a skimmer.
:::

:::claim{id=c-audiences section=context audience=po,eng depth=detail}
One doc serves three audiences: a product owner (why, scope, risks), a reviewing engineer (low-level design) and a skimmer who wants diagrams.
:::

:::evidence{id=e-spine section=context for=c-audiences kind=research src="01-doc-content-and-audiences.md"}
Google design docs, Rust RFCs, MADR and arc42 share one spine: context, goals and non-goals, design, alternatives, risks. Google's template has no TL;DR.
:::

:::term[record]{id=t-record section=context audience=po,eng,vis depth=summary}
A typed unit of the doc: claim, evidence, decision, risk, term, goal, diagram, summary or answer. Every record carries audience, depth and visibility.
:::

:::term[lens]{id=t-lens section=context audience=po,eng,vis depth=summary}
A filter and ordering over records for one audience. A lens decides emphasis, not permission.
:::

:::goal{id=g-store section=goals audience=po,eng depth=summary}
Store as much information about a feature as possible, and render only what a chosen lens needs.
:::

:::goal{id=g-ask section=goals audience=po,eng,vis depth=summary}
Let a reader highlight text and get an instant, cited answer, a simpler explanation or a diagram anchored to that spot.
:::

:::goal{id=g-personal section=goals audience=po,eng depth=detail}
Ship a personal-use version first: one user, local, own API key.
:::

:::goal{id=g-company section=goals audience=po,eng depth=detail}
Later, let anyone in a company create docs, invite others to comment and ask questions, and get near-instant replies.
:::

:::risk{id=r-nongoal section=goals audience=po,eng depth=detail}
Non-goals for the MVP: hosting, authentication, sharing, a rich editor, real-time collaboration. Scope creep here would delay the test of whether lenses help.
:::

:::claim{id=c-store section=design audience=eng depth=summary}
Records live in markdown as directive blocks, so the store is diffable in git and needs no database for the MVP.
:::

:::evidence{id=evidence-design-1 section=design audience=eng depth=detail for=c-store src="docs/PLAN.md, Core model" status=approved}
Store everything as typed records in markdown. The format is diffable and git-friendly.
:::

:::diagram{id=d-context section=design audience=po,eng,vis depth=summary caption="Records feed lenses, and reader questions read only permitted records"}
```mermaid
flowchart LR
  R[Research inputs] --> S[Record store]
  S --> L[Lens filter]
  L --> V[Rendered doc]
  V --> Q[Reader question]
  Q --> A[Answer service]
  S --> A
  A --> P[Pending records]
  P -->|author approves| S
```
:::

:::flow{id=f-ask section=design audience=eng,vis depth=detail caption="Ask path on the server: permitted records in, pending records out"}
```flow
flowchart LR
  Q[POST /ask] --> P{Records permitted?}
  P -->|no| X[Refuse]
  subgraph svc [Ask service]
    C[Build context] --> M[Model call]
    M --> V{Valid reply?}
    V -->|no, once| M
    V -->|yes| R[Pending records]
  end
  P -->|yes| C
  R --> S[Record store]
  link C c-visibility
  link S c-store
  link Q c-anchor
```
:::

:::sequence{id=s-ask section=design audience=eng,vis depth=detail caption="One question over time: reader, viewer, ask service, model"}
```sequence
participants Reader, Viewer, Server, Model
Reader->>Viewer: highlight text, pick a kind
Viewer->>Server: POST /ask with record id and quote
Note over Server: build context from permitted records only
Server->>Model: one call, cached doc context
Model-->>Server: cited reply
Server-->>Viewer: pending records
Viewer-->>Reader: answer anchored to the highlight
link Server c-visibility
link Viewer c-anchor
```
:::

:::claim{id=c-lens section=design audience=eng depth=detail}
A lens is a filter plus an ordering over records. PO shows why, scope and risks. Engineer adds detail and appendix. Visual reduces each section to a diagram and a one-line takeaway.
:::

:::evidence{id=evidence-design-2 section=design audience=eng depth=detail for=c-lens src="docs/PLAN.md, Core model" status=approved}
A lens is a filter plus an order over records. Lens is emphasis, not permission.
:::

:::claim{id=c-visibility section=design audience=eng depth=detail}
Visibility (shown, collapsed, hidden) is separate from audience. A static HTML export that embeds every lens leaks hidden records through view-source, so confidential content needs a separate access field.
:::

:::evidence{id=e-visibility section=design for=c-visibility kind=review src="04-critic.md"}
Critic: "A lens is not a permission. If Q&A gets the whole doc as context, a PO's question can surface hidden cost or security notes."
:::

:::diagram{id=d-sequence section=design audience=eng,vis depth=detail caption="One highlight question from popup to approved record"}
```mermaid
sequenceDiagram
  participant R as Reader
  participant V as Viewer
  participant S as Ask service
  participant M as Model
  R->>V: highlight text, pick Explain simply
  V->>S: POST /ask (recordId, kind, lens)
  S->>S: load permitted records
  S->>M: cached doc context + question
  M-->>S: answer with citations
  S->>S: validate Mermaid, check citations
  S-->>V: pending answer record
  R->>V: author approves
```
:::

:::mock{id=m-ask section=design audience=po,eng,vis depth=detail start=reading caption="Reader highlights text, asks, and sees the question saved"}
```screen reading
<h1>Design overview</h1>
<p>Records feed the lenses, and a reader can <strong>highlight any sentence</strong> to ask about it.</p>
<button data-go="ask">Ask about selection</button>
```
```screen ask
<h1>Ask</h1>
<label>Your question <textarea name="q" rows="3" placeholder="Why a flat file?"></textarea></label>
<button data-go="sent" data-sends="t-ask">Send</button>
<button data-go="reading">Cancel</button>
```
```screen sent
<h1>Saved</h1>
<p>The author will reply here. No model call was made.</p>
<button data-go="reading">Back to reading</button>
```
```flow t-ask
flowchart LR
  UI["POST /reviews {kind: comment, text, record}"] --> SV[Local server]
  SV -->|no token spent| FS([reviews/ folder])
  SV --> AU[No auth, local only]
  link FS c-store
  link AU dec-auth
```
:::

:::claim{id=c-anchor section=design audience=eng depth=detail}
Comments anchor to a record id first, with the quoted text as a fallback, and are flagged outdated when neither can be re-found. A reader may highlight generated text that is not in the source.
:::

:::evidence{id=evidence-design-3 section=design audience=eng depth=detail for=c-anchor src=04-critic.md status=approved}
A reader can highlight an LLM summary that is not in the source. Anchor to the record id first and use the quote only as a fallback.
:::

:::decision[Viewer stack]{id=dec-viewer section=decisions audience=eng depth=detail date=2026-12-05 decided_by=Blake source=verbal}
Plain TypeScript producing one HTML file, not Next.js. Reversible, and keeps the first build small.
:::

:::claim{id=c-kinds section=asking audience=po,eng depth=summary}
Every ask has one shape: kind, anchor, text, lens, reader. Every reply is a set of pending records.
:::

:::evidence{id=evidence-asking-1 section=asking audience=po,eng depth=detail for=c-kinds src="docs/PLAN.md, What people can ask" status=approved}
Every ask is one request with kind, anchor (record id plus quote), text, lens and reader. Every reply is proposed records, pending until the author approves.
:::

:::claim{id=c-instant section=asking audience=eng depth=detail}
Clarify, simplify, visualise and evidence requests are instant, single model calls. Internal audit, external research and design sketches are async jobs, stubbed in the MVP.
:::

:::evidence{id=evidence-asking-2 section=asking audience=eng depth=detail for=c-instant src="docs/PLAN.md, What people can ask" status=approved}
Instant kinds are one model call. Async kinds are jobs with tools. A stub means the popup offers it and saves a queued review item.
:::

:::claim{id=c-cite section=asking audience=eng,po depth=detail}
Answers cite record ids. An answer without a citation is flagged, and stays pending until the author approves it.
:::

:::evidence{id=evidence-asking-3 section=asking audience=po,eng depth=detail for=c-cite src="docs/PLAN.md, What people can ask" status=approved}
Replies cite record ids. No citation means flagged.
:::

:::risk{id=r-diagram section=asking audience=eng depth=detail}
LLM-generated Mermaid can be invalid or claim things the doc never says. Mitigation: validate with the Mermaid parser, retry once, and keep results pending.
:::

:::claim{id=c-auth section=auth audience=po,eng depth=summary}
The builder's Claude subscription cannot serve other people. Anthropic bans routing users through Pro or Max credentials and offering "Sign in with Claude".
:::

:::evidence{id=e-auth section=auth for=c-auth kind=official-doc src="04-critic.md section 2"}
Anthropic legal and compliance page, fetched 2026-12-05: developers may not "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users".
:::

:::claim{id=c-own-claude section=auth audience=eng depth=detail}
A user running their own unmodified Claude Code is allowed. A plugin or skill they run inside their own session is the cleanest route. An in-product button that drives `claude -p` is a grey zone.
:::

:::evidence{id=evidence-auth-1 section=auth audience=eng depth=detail for=c-own-claude src="04-critic.md section 2" status=approved}
A plugin the user installs and runs in their own Claude Code session is the cleanest route. An in-product claude -p run button on subscriptions sits in the grey zone.
:::

:::decision[Auth strategy]{id=dec-auth section=decisions audience=po,eng depth=summary date=2026-12-05 decided_by=Blake source=verbal}
In order: no-LLM copy-prompt, the user's own Claude Code session, server-side API key through a provider-agnostic SDK, hosted at the builder's cost only as a capped trial. Personal MVP uses the owner's own API key on localhost.
:::

:::claim{id=c-cost-personal section=costs audience=po,eng,vis depth=summary}
Personal use costs about $0.11 to $2 a month at 20 questions a week, with $0 hosting and a $5 minimum API credit.
:::

:::evidence{id=e-cost section=costs for=c-cost-personal kind=estimate src="05-costs-and-options.md"}
Inferred from verified prices, with assumed cache hit rates. Haiku 5.5 as default, Sonnet 5.5 for diagrams.
:::

:::claim{id=c-cost-company section=costs audience=po,eng depth=detail}
At 200 readers asking 5 questions a week, model cost is about $58 a month on Sonnet 5.5 with caching, $202 without, and about $3 on Haiku 5.5. Hosting adds $0 to $45 a month.
:::

:::evidence{id=evidence-costs-1 section=costs audience=po,eng depth=detail for=c-cost-company src=05-costs-and-options.md status=approved}
At 200 readers and 5 questions a week, Sonnet 5.5 with caching is about $58 a month and Haiku 5.5 about $3 a month. Hosting adds $0 to $45 a month.
:::

:::chart{id=ch-cost section=costs audience=po,eng,vis depth=detail kind=bar x=scenario y=usd_per_month unit=USD source=c-cost-company caption="Monthly model cost by scenario, USD"}
```csv
scenario,usd_per_month
Personal (Haiku),0.11
Personal (Sonnet),2
Company (Haiku),3
"Company (Sonnet, cached)",58
"Company (Sonnet, no cache)",202
```
:::

:::risk{id=r-cache section=costs audience=eng depth=detail}
A 5-minute cache miss costs 1.25 times input, so a cold cache is worse than no cache. Log cache_read_input_tokens from the first call.
:::

:::claim{id=c-wrapped section=costs audience=po depth=detail}
Wrapped docs assistants are the expensive path. Mintlify is about $0.25 per answer, roughly $1,430 a month at 200 readers.
:::

:::evidence{id=evidence-costs-2 section=costs audience=po depth=detail for=c-wrapped src=05-costs-and-options.md status=approved}
Wrapped assistants are the expensive path. Mintlify charges 25 credits per answer at $0.01 per overage credit, about $0.25 per answer.
:::

:::decision[Company paths]{id=dec-company section=decisions audience=po,eng depth=summary date=2026-12-05 decided_by=Blake source=verbal state=proposed}
Path A: hosted viewer plus answer service on a company-owned API account, the only path with highlight-to-ask. Path B: records exposed as an MCP server into company-paid Claude, ChatGPT or Cursor seats, near-zero ops but no highlight UI. Both need internal approval.
:::

:::risk{id=r-lenses section=risks audience=po,eng,vis depth=summary}
Lenses may not help real reading. A gate after the static viewer tests this before any AI work is built.
:::

:::risk{id=r-conf section=risks audience=po,eng depth=summary}
Company docs are confidential. Sending them to a model provider needs a security review and an approved model route.
:::

:::risk{id=r-gap section=risks audience=po depth=detail}
No product was found that combines reader lenses, a highlight question returning an anchored diagram and an agent-resolved review. This is absence of evidence, so trial Notion, GitBook agents and Gemini comments before relying on it.
:::

:::claim{id=c-open section=risks audience=po,eng depth=detail}
Open questions: who are the first five readers, is hidden content confidential or only de-emphasised, and do reader answers become part of the doc or stay private.
:::

:::evidence{id=evidence-risks-1 section=risks audience=po,eng depth=detail for=c-open src="04-critic.md, open questions" status=approved}
Is hidden content just de-emphasised for a lens, or confidential for some readers? Do reader answers become part of the doc or stay private to the reader?
:::

:::timeline{id=tl-build section=decisions audience=po,eng depth=detail caption="How the scope moved, from research to company use"}
```timeline
2026-12-05 | Research and plan drafted | Four research reports and the MVP plan, personal use only.
2026-12-06 | Lens gate passed | Lenses became presets, not walls. Priority moved to comments, typed refs and author lint before more AI.
2027 | Company use | Auth, invites and hosting, only after the personal gate holds.
```
:::

:::decision{id=dec-lens-presets section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by=Blake state=made source=verbal status=approved}
Lenses are presets, not walls. PO, Engineer and Visual stay as three starting views, but an audience tag only sets the default view, and nothing is hard-hidden in the personal MVP. This settles [the lens risk](#r-lenses): the gate passed.
:::

:::evidence{id=e-lens-gate section=decisions audience=po,eng,vis depth=detail for=dec-lens-presets src="docs/PLAN.md decision log" status=approved}
Lens gate passed on 2026-12-06: Blake read the example doc in each lens and kept all three as starting views.
:::

:::decision{id=dec-comments-first section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by=Blake state=made source=verbal supersedes=dec-auth status=approved}
Readers leave comments and the author replies. AI answering is optional and secondary: nothing a reader does costs tokens by default, and the author may use their own signed-in Claude or none.
:::

:::decision{id=dec-refs section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by=Blake state=made source=verbal status=approved}
Typed refs cover GitHub and Notion first, with Slack as links only. Refs are links, never synced content, so the viewer makes no network calls for them.
:::
