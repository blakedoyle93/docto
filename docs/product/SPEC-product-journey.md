# Doctopus product journey spec (task B)

Date 2026-12-07. Size L (new surface, auth, customer data). Stage: product. Path note: the brief named docs/SPEC-product-journey.md, the role guard only allows docs/product/, so this file is here; move it if wanted. Tags: V = verified in code or doc (path), B = from the brief, A = assumption, U = unverified.
Inputs: CLAUDE.md, docs/PLAN.md, research 13, DOCTOPUS-JOURNEY-AND-TASKS.md, HOSTING-OPTIONS-2026-12-07.md.
Problem (B): a person with a customer problem needs a readable, visual doc (technical doc, data report, research brief) that Claude helps research, that a PO and an engineer each read at their level, and that others can comment on.
Hard stops when built: auth, customer data, outbound email, production hosting. Strictest push policy (PR, human merge); run `critic` and a security review before any hosted slice.

## 1. Doc types and start flow

Exists (V): one template only, `new --template problem` (src/guide.ts:116, TEMPLATES = ["problem"]); `new --guided` eight steps; the Problem step takes pasted text. No type picker. No whole-doc notes intake (U: src/intake.ts holds record validators only).

| Type | Reader's question | Required sections (existing record types) | Default lens, depth |
|---|---|---|---|
| Technical doc | How does it work and what do we change? | Problem, How it works (flow or sequence, claims with `src` to repo path and line), Decision (options), Risks, optional mock | Engineer, Detail |
| Data report | What do the numbers say? | Problem, Impact tiles, charts from CSV (`source=`, annotations), claims citing a chart, Decision | PO, Summary |
| Research brief | What did we learn, what do we do? | Problem (customer words), Options, claims with evidence, conflicts, Decision | PO, Summary |

Start flow, one path for all three:
1. Pick a type (3 cards) or Blank. 2. Paste notes (text, Slack paste, a CSV for a data report; dropped files are named, never read, V PLAN.md guided sources). 3. Doc is written from the type's skeleton; notes become the problem excerpt or a hidden background record. 4. "Hand to Claude" shows one copyable instruction naming the doc and type, plus MCP setup if absent. 5. Claude writes only pending records. 6. Author reviews and approves (`approve` is off unless `--allow-approve`, V PLAN.md MCP section). 7. Share.

Acceptance criteria (automated unless marked manual)
- Given a new author picks "Research brief" and pastes notes, then a valid doc exists in under 60 seconds with the type's sections, placeholders marked template, and `docto check` exits 0.
- Given each type, then the first screen shows the problem first in the default lens and depth above, and a PO reaches the decision within the Summary read (read line at most 5 min, V reader 3a).
- Given a CSV with a non-numeric y value, when imported, then nothing is written and the message names the column and row.
- Given pasted notes over the limit or containing `:::`, then the doc is not written and the reason shows (existing guard, V).
- Given Claude writes through MCP, then every new record is pending and none approved; a claim with no evidence or `src` is flagged by `check` (V `claim-no-evidence`).
- Given a claim citing `path#L40` and the repo file later changed, then the viewer and `check` show "code changed" (GAP, U: no stale-code rule in the lint list, src/lint.ts:15).
- Given a role link `#lens=eng&depth=summary` (V src/nav-client.ts:3), when opened, then that lens and depth show with no reader action; given a bad value, the default lens shows.
- Given a shared page with pending records, then they are not read as settled (known risk, V PLAN.md simple-mode): manual check that the share is blocked or labelled.
- Manual: a PO new to Doctopus finds the decision and its evidence in 5 minutes on a real Reap doc.

## 2. Discipline table

| Discipline | A full product needs | Exists | Gap | Pri |
|---|---|---|---|---|
| Product: doc types | 3 templates, type picker | 1 template (V src/guide.ts:116) | Technical, data, research templates, picker | P0 |
| Product: notes intake | Paste notes to a first draft | Problem step paste (V PLAN.md) | Whole-doc intake; CSV to chart in the browser (CLI `--csv-file` exists, V src/cli.ts:39) | P0 |
| Claude research loop | Skill that walks repos, writes cited pending records, states doubt | MCP tools, pending-only writes, SKILL.md (V) | Research skill, confidence wording, repo and line cite shape | P0 |
| Citations and drift | Repo and line link, stale warning | `src` text, github `refs` (V) | Stale-code check (U) | P1 |
| Look and readability | One chosen palette and type system | Calm reader (V slice 7) | Direction pick (task A); author-mode hover clutter (journey doc, U in code) | P0 |
| Mocks | From design system, repo or Figma, beside the doc | Click-through mocks, login template (V src/cli.ts:67) | Design skill; side-panel placement | P1 |
| Role links | "Open as PO" link, per-role default depth | Hash `lens=`, `depth=` (V) | Copy-link control; default lens in share output (U) | P1 |
| Comments | Multi-user threads, notice of replies | Local comments, JSON export (V) | Needs sign-in; no notifications | P1 |
| Library | Mine, shared with me | Static library, local server (V) | Signed-in home (hosted) | P1 |
| UX hard paths | Per screen: empty, error, offline, double submit | Many in render checks (V) | Start flow, hand-to-Claude, approve-many, share; UX owns the catalogue | P0 |
| QA | Test per criterion, role matrix, real-doc run | vitest, render-check scripts (V CLAUDE.md) | Start-flow tests; denied-path tests per role; a real Reap doc | P0 |
| Performance | Written budgets | Measured: 100 records 472 KB, 2,000 records 3.4 MB; 2,000-doc library loads 0.4 s (V PLAN.md) | No budget file; no hosted check | P1 |
| Security | Auth, tenant isolation, second origin, rate limits, review | Strict CSP, URL policy, folder wall, MCP guards (V) | All hosted items (research 13 checklist); threat model; pen test | P0 before customers |
| Privacy | Stated storage, deletion, no doc text in logs | Local only, no network (V) | Privacy note; deletion path; sub-processor list (Fly, Clerk, email) | P0 before customers |
| Accessibility | WCAG 2.2 AA on reader and app chrome | Skip link, landmarks, 44px targets, forced colours, list fallback for drawings (V wave E) | No audit of new or signed-in chrome; open items m15, m18 (V PLAN.md) | P1 |
| SEO, sharing previews | Title, description, link preview, no indexing of private docs | No description, og or canonical tag (V git grep over src, no match); charset and viewport only (V src/render.ts:1025) | Preview card for links; `noindex` for hosted docs | P0 noindex, P1 preview |
| Analytics | A few counts, no doc text | None (V git grep, no match) | Events below; opt-out | P2 |
| Onboarding, support | Quickstart, example, help, contact | README quickstart tested, `--help`, 3 examples (V) | First-run in app; sample doc; support address; status note | P1 |
| Pricing | Plan, limits, who pays for AI | None | Decision (Q9) | P2 |
| Legal | Terms, privacy policy, AI-output notice, licence | No LICENSE, terms or privacy file (V git ls-files) | Lawyer-reviewed drafts before paid use | P0 before customers |
| DevOps, recovery | Image, deploy, backup, restore drill, alerts | No Dockerfile or workflow in repo (V git ls-files) | Fly image, nightly copy, restore drill, uptime ping, rollback | P0 before hosted |
| Doc survival | Docs open without the service | Standalone HTML, share folder (V) | Keep as the export promise | P0 (keep) |

Measure only to decide (counts only, no doc text, local default off): doc created by type (are three types used? Q1); start to first approved record (does the flow work?); share opened by lens (do role links matter?); pending older than 7 days (is review the bottleneck?); MCP write refused by a guard (do guards save or annoy?).

## 3. Questions for Blake (recommendation first)

1. Three types: technical doc, data report, research brief? Yes; technical first, it is what Reap needs.
2. Is "no hosting" reversed now? No: Reap uses static share plus MCP first; hosted after A, B, C. Research 13 reversed it in principle (V).
3. Hosting and auth: Fly plus Clerk (HOSTING-OPTIONS pick)? Yes, started only after Q2.
4. Who approves a record? Owner and named editors; never Claude; keep `--allow-approve` off by default.
5. Pending in a shared doc: block, label, or allow? Label every pending record in shared builds. This reverses the 2026-12-07 "authors only" ruling (V PLAN.md), so your call.
6. Role links: one link, or two buttons? Two buttons ("PO view", "Engineer view") that copy the one `lens=` link.
7. Who may comment? Invited people per doc; whole workspace as an option.
8. Who pays for AI? The user's own Claude, until a paid plan exists.
9. Pricing: per seat or per workspace? Per workspace flat; free while Reap is the only user; revisit at 3 customers.
10. Legal: who writes terms and privacy? A lawyer-reviewed template; no outside customer data until done.
11. Data promise: one region, delete within 30 days on request? Yes (A: a Fly region near Reap).
12. What does "done for Reap" mean? One named Reap technical doc, one named PO reader, a date; success is the PO reading it without asking you.

## 4. Slice order (S under a day, M 2 to 4 days, L a week or more; A)

| # | Slice | Size | Depends |
|---|---|---|---|
| 1 | Task A: palette and type direction, author-mode declutter spec | M | none |
| 2 | Doc types: 3 templates, picker, whole-doc notes intake, CSV browser import | M | Q1 |
| 3 | Research skill (task C) on one real Reap doc, cite shape, confidence wording | M | 2 |
| 4 | Declutter build, role-link buttons (task F), pending label in shares | M | 1, Q5, Q6 |
| 5 | Stale-code check for cited repo files | S | 3 |
| 6 | Design-system mock skill (task D), side-panel placement | L | 3 |
| 7 | Preview tags, noindex, privacy note, support address, accessibility audit of new chrome | S | 4 |
| 8 | Hosting spike (task E): Fly, Clerk, workspace folders, second origin, denied-path tests | L | 1, Q2, Q3 |
| 9 | Backup, restore drill, logs without text, deletion path, threat model, security review | M | 8 |
| 10 | Cross-user comments, library home, share by role | L | 9, Q7 |
| 11 | Terms, privacy policy, pricing page, billing | M | 10, Q9, Q10 |

## 5. What we are NOT doing
- A rich text editor, real-time co-editing, Notion or Confluence import (A: could be asked for; not now).
- Claude approving its own records, or Claude calls paid by us.
- Reading Figma or repos inside Doctopus; the agent does it through MCP.
- Search-engine indexing of any doc, or public sites.
- Access rules finer than the doc (lens is emphasis, not permission, V PLAN.md).
- Customer data in any hosted copy before slices 8 and 9 are done and reviewed.
