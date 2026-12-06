# 13 Commercial direction: what it takes to sell Doctopus

Date: 2026-12-07. Source: Blake's brief (a ramble, then four answers). Status: direction chosen by judgement, to be reviewed.

## What Blake decided
- First buyer: **small product teams** (5 to 50 people), docs shared inside one company.
- Claude's role: **MCP server plus skill first**. Users bring their own Claude; the platform exposes tools and refuses bad writes. The in-app chat comes later, once people pay.
- Storage and hosting: "not sure", so chosen below. Both are reversible.

## Chosen by judgement
- **Markdown files stay the source of truth.** A hosted copy is built from them by a publish step. Git diffs, local editing and the CLI all keep working. The cloud database option was rejected because it means rewriting storage before the first paying customer.
- **One small managed server plus a hosted auth service.** No login code of our own. A self-host image is a later option for security-conscious buyers.
- This reverses the earlier "no sign-in, no hosted viewer" rule (docs/PLAN.md, slice 6), which assumed personal use. That rule stays true for the local tool: nothing in the local CLI changes.

## The point of difference over Notion plus Claude
A free-form page cannot enforce anything. Doctopus documents are typed and checkable:
1. **Provenance:** a claim points at evidence, with a source. A claim with none is shown as such.
2. **Trust state:** pending versus approved, with who approved and when. Nothing is quietly trusted.
3. **Decision trail:** dated decisions, who made them, what they replaced. Docs live forever and get read back later.
4. **Two reading levels from one source:** PO and Engineer lenses, Summary to All, so the PM reads in five minutes and the engineer drills down.
5. **Claude writes into the structure, the platform checks it.** The MCP tools refuse a record with a bad link, an unsourced number or a hidden-record leak, so Claude's output is checked. A chat with a Notion page cannot do this.
Everything on the list above already exists locally. The commercial work is access, hosting and permissions around it.

## Phases
1. **MCP server and skill (no hosting needed).** Tools: list/read docs, outline, add/set/move/delete records via the existing `runOp` core, dry-run diff, `check`, approve, log a decision, build. Same guards as the author routes: base hash on every write, the `:::` guard, URL policy, parse limits. It runs locally against a folder. Test with Claude Desktop and Claude Code.
2. **Hosted viewer, read and comment.** `docto publish` uploads the built HTML, the review files and a manifest to the hosted server. Accounts via a hosted auth provider; a workspace has members and each doc has people or the whole workspace. Comments and asks work in the hosted viewer and sync back to the files on the next pull.
3. **Sync and permissions.** `docto pull` fetches new comments and replies into `reviews/`; a conflict policy for edits (files win, comments merge). Roles: owner, editor, commenter, viewer. Audit log.
4. **Billing and hardening.** Seats, plans, limits. Security review before any customer data.
5. **Later:** in-app chat, self-host image, SSO/SAML, real-time editing if buyers ask.

## Security checklist before a single customer
- Authentication through a hosted provider; no passwords stored by us. Sessions with short lifetime, httpOnly secure cookies, CSRF tokens on every write.
- Authorization on every route by workspace and doc, never by id alone. Tests for each role on each route, including denied paths.
- Tenant isolation: each workspace's docs in separate prefixes; no shared caches without tenant keys; no cross-workspace search.
- Uploaded content: the existing CSP with script hash, URL policy, parse limits, figure limits and the build sandbox; rendering of hosted docs on a separate origin from the app, so a hostile doc cannot reach the session.
- Rate limits and size caps on publish, comments and asks. Abuse controls for the MCP endpoint (per-token scopes, expiry, revocation).
- Secrets: none in the repo; tokens hashed at rest; per-user MCP tokens with scopes (read, comment, write).
- Backups and recovery; logs without document text; a data deletion path; a clear statement of what is stored.
- A third-party security review and a penetration test before launch.

## Open questions
- Hosting vendor and auth provider choice (Fly or Render; WorkOS, Clerk or Auth0). Decide after phase 1 with real numbers.
- Pricing shape (per seat versus per workspace) and whether AI tokens are ever our cost.
- Whether comments written in the hosted viewer should sync back to Slack or Notion (still open from research 12).
- Data residency and whether any customer needs self-host from day one.

## What this changes in the product now
- Slice 7 (simple-mode reader) goes ahead as planned: the reader view has to be calm before strangers pay to use it.
- A new slice 8: the MCP server and skill (phase 1). It is the first thing to build and needs no hosting.
