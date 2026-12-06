PICK: one small Node server (the existing `docto serve` code, in hosted mode) on Fly.io with a 1 GB volume, plus Clerk for sign-in. Runner-up: the same server with Better Auth (SQLite, no vendor), if Clerk's lock-in or price worries you. Why: markdown files and `reviews/*.json` comments already work from a folder, so a server plus a disk keeps your document features unchanged. Everything else needs a storage rewrite first.

Research for Blake, 2026-12-07. Sources: docs/research/13-commercial-direction.md, docs/PLAN.md. Prices fetched 2026-12-07 unless marked [unverified]. Prices are USD unless marked.

## Why this pick (3 facts)
- [verified] Research 13 already chose "markdown files stay the truth, one small managed server, hosted auth, no login code of our own". This pick is that sentence made concrete.
- [verified] Comments are already files: `POST /reviews` writes review files, `check` reads `reviews/` (PLAN.md lines 96, 137). A hosted copy needs auth, an ACL and a disk, not a new database.
- [inferred] Serverless (Workers, Lambda, Vercel) has no normal filesystem, so `runOp`, the `:::` guard and `check` would need a storage adapter before anything ships.

## Comparison (hosting)
| Option | Free / entry | Files + comments live | Static-HTML fit | Lock-in, exit | Effort |
|---|---|---|---|---|---|
| **Fly.io + volume (pick)** | $5 credit/mo once a card is added, max 3 Machines; shared-cpu-1x 256 MB $2.19/mo; volume $0.15/GB | Files and review JSON on volume; small SQLite for users and shares | Excellent: serve the built HTML, sandbox origin for hosted docs | Low: Docker image + folder; move to any VPS | Low |
| Self-hosted VPS + Litestream | Hetzner from 5.49 EUR/mo (Regular Performance) | Same; Litestream streams SQLite to object storage (v0.5.x, maintained) | Same | Lowest | Low-medium: you patch the OS and own backups |
| Render | Web service from $7/mo (512 MB), disk $0.25/GB; Pro workspace $25 | Same, needs a disk | Same | Low | Low |
| Railway | Hobby $5/mo incl. $5 usage; volume about $0.15/GB; 30-day trial | Same | Same | Low | Low |
| Cloudflare (Workers, R2, D1) | Workers Paid $5/mo; D1 5 GB, R2 10 GB free, no egress fee; Workers free CPU limit 10 ms | Markdown in R2, comments in D1: new storage layer | Good for static; our Node code needs porting | Medium (D1, Workers APIs) | Medium-high |
| Vercel + Supabase (you know it) | Supabase Free: 500 MB DB, 1 GB files, pauses after 1 week idle; Pro from $25. Vercel price [unverified] | Markdown in Storage or Postgres, comments in Postgres: rewrite | OK | Medium (Postgres portable, RLS not) | Medium |
| AWS (Amplify/Lambda/S3/DynamoDB/Cognito) | Cents at this scale | S3 + DynamoDB: rewrite | OK (S3 + CloudFront) | High | High |
| Netlify | Pro $20/mo, 3,000 credits; auth only on Enterprise (SSO/SCIM) | Needs a separate DB | Great for static, no help for comments | Medium | Medium |
| Firebase | Spark has no Cloud Storage; Blaze (pay as you go) needed | Firestore + Storage: rewrite | OK | High | Medium |

Cloudflare Access is a gate, not hosting: free under 50 users, then $7/user/mo billed annually [search summary of Cloudflare's pricing page, not fetched directly]. At 200 users that is about $1,400/mo, so it fails the cost test.

## Auth providers (the part a security review asks about first)
| Provider | Free tier | Magic link / code | SSO / SAML | Fit |
|---|---|---|---|---|
| **Clerk (pick)** | 50,000 retained users/app; Pro $25/mo ($20 annual) | Magic links and email codes on all plans | Pro includes 1 connection; more $75/mo each | 100 free orgs, 20 members each, roles included. Least code. |
| Better Auth (runner-up) | Free library, you host it | `magicLink` plugin; organization plugin with roles; works with `better-sqlite3` (ctx7 `/better-auth/better-auth`) | SSO plugin exists [details not verified] | You store users and sessions and write the email sending. |
| Supabase Auth | 50,000 MAU | Yes [not re-verified] | Pro plan only | Only if you also take Supabase. |
| WorkOS AuthKit | 1M MAU free | Magic Auth included | $125 per connection | Best SSO story for phase 5. |
| Auth0 | 25,000 MAU; 1 SSO connection free | Passwordless on all plans | Free 1; B2B Essentials $150/mo | Price cliff when you need B2B organisations. |
| Cognito | 10,000 MAU (Lite, Essentials) | Email OTP on Essentials; no magic link listed | $0.015 per federated MAU beyond 50 free | Cheap, clumsy UI work. |
| Cloudflare Access | See above | One-time PIN [unverified] | Yes | Gate only, no "my docs" identity inside the app. |

## Monthly cost, hosting + auth (my estimates)
| Stack | 1 user | 20 users | 200 users | Notes |
|---|---|---|---|---|
| Fly + Clerk (pick) | about $3-6 | about $3-6 | about $5-15 | Fly size is my estimate (256-512 MB, 1 GB volume, egress $0.05/GB). Clerk $0 until you need SSO or branding removal, then $25. |
| VPS + Better Auth | about 6 EUR | about 6 EUR | about 6-12 EUR | Plus an email sender (pricing unverified). |
| Cloudflare + Clerk | $5 | $5 | $5-10 | Plus porting work. |
| Vercel + Supabase | $0-25 | $25+ | $25+ | Free projects pause after a week idle. Vercel plan unverified. |
| AWS | under $5 | under $5 | under $10 | Plus most build time. |
| Auth0 B2B | $0 | $0 | $150 | Free 25k MAU covers you until you need organisation features. |

Cost is not the deciding axis: every option is under about $30/mo for 200 users. Build effort and the storage rewrite decide it.

## What the security review will ask, and the answer under the pick
- Who stores passwords? Nobody; magic link or code through Clerk. Sessions: httpOnly secure cookies, short life.
- Tenant isolation? Folder per workspace on the volume; every route checks workspace and doc, never id alone; denied-path tests per role (research 13 checklist).
- Hostile doc in the session? Serve built docs from a second origin. Existing CSP and URL policy stay.
- Backup and deletion? Litestream for SQLite; nightly copy of the files folder to object storage; Fly snapshot retention [unverified]. Deletion is a folder delete plus ACL rows.
- Sub-processors? Fly, Clerk, one email sender. Short list.
- Logs without document text; rate limits and size caps on publish, comments and asks.

## Risks
- One machine plus one volume means no high availability: a deploy or host failure is minutes of downtime. Fine for small teams; say so. [inferred]
- Clerk is a hosted dependency with seat-style costs later (SSO $75/mo per connection). Exit means moving users to Better Auth or WorkOS; key the user table by email so exit is a migration, not a rewrite.
- Better Auth means you own login security; a security review may count that against you.
- Clerk counts "retained users" (return after 24 h); irrelevant at your scale.
- Pricing pages change; refetch before committing.
- Notion/AWS storage (shelved, research 13 addendum) does not change the pick; the `--s3` publish adapter stays a later add-on.

## What Blake must decide
1. Clerk (hosted, zero login code, matches research 13) or Better Auth (no vendor, you own login security)? Pick: Clerk.
2. Fly.io or a plain VPS (Hetzner)? Fly for no OS upkeep; VPS for lowest fixed cost and exit.
3. Comments as files on the server (pick) or in SQLite? Files keep `docto pull` simple and git-friendly.
4. Accept no high availability for the first customers?
5. Magic-link emails from Clerk's sender (pick) or your own domain?

## Not inspected
Vercel pricing, email-sender pricing (Resend etc.), Fly snapshot retention, Better Auth SSO plugin, Clerk SDK APIs (none named, so no ctx7 check), Supabase Auth magic link, Cloudflare Access one-time PIN, any code in the repo beyond PLAN.md.

## Sources (fetched 2026-12-07)
https://clerk.com/pricing, https://workos.com/pricing, https://supabase.com/pricing, https://auth0.com/pricing, https://aws.amazon.com/cognito/pricing/, https://firebase.google.com/pricing, https://www.netlify.com/pricing/, https://developers.cloudflare.com/workers/platform/pricing/, https://developers.cloudflare.com/d1/platform/pricing/, https://developers.cloudflare.com/r2/pricing/, https://docs.fly.io/about/pricing, https://railway.com/pricing, https://render.com/pricing, https://www.hetzner.com/cloud/, https://litestream.io/, https://www.better-auth.com/docs/plugins/magic-link, ctx7 `/better-auth/better-auth`.
