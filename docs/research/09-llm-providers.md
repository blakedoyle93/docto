# 09 LLM providers for `supdoc serve` (researched 2026-12-06)

**Recommendation: default provider = spawn the official `claude -p` binary (Blake's logged-in subscription). Fallback = Gemini free tier through its OpenAI-compatible endpoint, for non-sensitive docs only. Keep a single `/chat/completions`-shaped adapter plus a `claude -p` adapter behind one interface.**

## Q1. Claude subscription

- [verified] Legal page (https://code.claude.com/docs/en/legal-and-compliance, fetched 2026-12-06): OAuth "is intended exclusively for purchasers of ... Pro, Max ... and is designed to support ordinary use of Claude Code and other native Anthropic applications." Advertised limits "assume ordinary, individual usage of Claude Code and the Agent SDK."
- [verified] Same page: developers building products, "including those using the Agent SDK", should use API keys. Anthropic does not permit third parties to offer Claude.ai login or "route requests through ... plan credentials on behalf of their users", and developers "may not collect, store, or intermediate Claude.ai credentials or session tokens."
- [verified] Same page: nothing prevents "an end user from signing in to the unmodified Claude Code binary with their own Claude subscription."
- [verified] Agent SDK overview (https://code.claude.com/docs/en/agent-sdk/overview, 2026-12-06): "Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK."
- [verified] Headless docs (https://code.claude.com/docs/en/headless, 2026-12-06): `claude -p ... --output-format json [--json-schema ...]` returns `result`, `structured_output`, `total_cost_usd`. `--bare` never reads OAuth/keychain and needs `ANTHROPIC_API_KEY`, so subscription runs must omit `--bare`. Without it, `-p` loads the cwd's CLAUDE.md, hooks and MCP servers, so spawn from a neutral empty cwd. Piped stdin cap 10MB.
- [inferred] A personal tool that only spawns `claude -p` while Blake is logged in meets the repo rule (we never touch credentials) and fits "ordinary, individual usage". Anthropic does not name this exact case. Use the CLI spawn, not the Agent SDK package, to stay clear of the SDK warning. Heavy or automated looping could breach the "ordinary" assumption and hit plan limits. Confirm with Anthropic support if you want it in writing [unverified: no explicit ruling found].
- Latency and cost: each spawn loads Claude Code's agent harness; expect slower and heavier than a raw API call [inferred, not measured].

## Q2. Free or cheap options (limits change often; re-check before relying)

| Provider | Free limits | /chat/completions | JSON | 30k ctx fit | Trains on free data |
|---|---|---|---|---|---|
| Gemini API | Per-project RPM/TPM/RPD; the rate-limit page only showed a few models, rest in AI Studio console [verified]. Pricing page lists several Flash/Flash-Lite models free [verified] | Yes, `https://generativelanguage.googleapis.com/v1beta/openai/` [verified] | `response_format` structured output documented via SDK parse helpers; raw json_schema not shown [verified] | 1M ctx stated for one model only; others not stated [verified]. Likely fine [inferred] | **Yes**, free is "used to improve our products", human reviewers may read it; "do not submit sensitive/confidential" [verified: terms and pricing pages] |
| Groq | Free needs no card [verified via search, community staff]. Developer-plan base table: gpt-oss-120b 30 RPM, 1K RPD, 8K TPM, 200K TPD [verified]. Free numbers are in the console [unverified] | OpenAI-compatible [unverified this session] | unverified | **8K TPM would block a 30k prompt** on the listed model [verified] | Not checked (404 on policy page) |
| OpenRouter `:free` | 20 RPM, 50 RPD, rising to 1,000 RPD after buying 10 credits (so a card) [verified] | Yes, OpenAI-compatible [unverified this session] | varies by model | varies by model | Per-provider, with a separate free-model training setting in account [verified] |
| GitHub Models | **Retired 2026-07-30**, inference API gone [verified, single source: https://docs.github.com/en/github-models/prototyping-with-ai-models] | n/a | n/a | n/a | n/a |
| Mistral free (Experiment) | 1 req/s, 500K TPM, 1B tokens/month [verified via search of help center, not fetched] | OpenAI-style [unverified] | unverified | likely [inferred] | **Yes**, Experiment requests may train models [verified via search snippet] |
| Cloudflare Workers AI | 10,000 Neurons/day, reset 00:00 UTC [verified]. Card requirement not stated [unverified] | Yes, `https://api.cloudflare.com/client/v4/accounts/{id}/ai/v1/chat/completions`, Bearer token [verified] | model dependent | model dependent | Not stated on pricing page [unverified] |
| Ollama / LM Studio (local) | Free, unlimited, no data leaves the machine | Ollama `/v1/chat/completions` yes; JSON mode and `response_format` listed supported [verified]. LM Studio unverified | Weaker on small models [inferred] | Default context is not documented; must set `num_ctx` (e.g. 32768) via Modelfile [verified] | No |

Notes:
- The Gemini pages returned model names I do not recognise (for example "Gemini 4 Hydrogen", "Gemini Decision 1"). They may be real as of Dec 2026, but verify the exact model ID in AI Studio before hard-coding [unverified].
- None of the free tiers except local Ollama is private. Doc content with client or company data should not go to Gemini or Mistral free.

## Q3. Company-wide later

- [verified] Legal page: each end user must authenticate with their own API key, subscription credentials or 3P provider credential. Do not pay for or intermediate their usage. Running unmodified Claude Code on each person's machine with their own login is the permitted pattern.
- Option A (recommended): each person installs `supdoc` and signs in to their own `claude` CLI. The tool only spawns the binary. No central server holds tokens.
- Option B: BYO API key in each person's local env (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or any OpenAI-compatible base URL and key). Billed to the key owner.
- Not allowed: a shared hosted `supdoc` that proxies everyone through one subscription or collects tokens. A central company-paid API key would be a separate Commercial Terms decision [inferred]; owner is Blake.

## Pick and what would flip it
- Pick beats Gemini-first because it gives the best quality, nothing to sign up for, no training on content, and respects the credential rule. Cost: slower spawns and plan usage limits.
- Flip to Gemini or Groq if spawn latency or plan limits hurt the reply UX. Flip to Ollama if docs become confidential and spawning is unacceptable.
- Smoke test before building: `claude -p "reply with {}" --output-format json --json-schema '{...}'` from an empty temp dir, with a 30k-token stdin. This was not run.

## Not inspected
LM Studio, Groq/OpenRouter/Mistral JSON-mode reliability, Groq data policy, Mistral and Cloudflare card requirements, Anthropic Consumer Terms text, actual `claude -p` latency, any support-confirmed ruling.
