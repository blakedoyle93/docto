# 10 Embedded clickable mock and press-trace

Date: 2026-12-06. Size: M. Tags: [verified] read or fetched this session, [inferred] reasoned from verified facts, [unverified] not confirmed.

## Recommendation

**Pick: your lean, with three changes.** A `mock` record holds screens as author HTML/CSS rendered in one sandboxed iframe; a press opens a trace that is a normal `flow` diagram.
1. **Sandbox `allow-scripts` only, never `allow-same-origin`, plus a CSP meta with one nonce.** `sandbox=""` alone cannot work: with no scripts, `data-go` does nothing. Our ~1 KB bootstrap (nonced) does navigation and `postMessage`; author scripts are blocked by the CSP and rejected by the parser.
2. **`data-sends` holds a trace id, not a payload.** `data-sends="t-login"` points at a `flow` record. The payload goes in the trace's first node label. JSON in an HTML attribute is an escaping failure for an LLM, and a record id is lint-checkable (like `link` in `src/flow.ts:124`).
3. **All screens in one iframe** (one srcdoc, sections toggled by the bootstrap), not one iframe per screen. State, scroll and focus stay in one place.

Why it beats the runner-up (Storybook-style stories): zero dependencies and zero build tooling, fits the one-HTML-file rule, and LLMs write plain HTML best. Flip: if Blake wants real component code or state machines in mocks, Storybook-style is the only option that scales, at the cost of a framework toolchain.

## Current state
- [verified] No iframe, srcdoc, sandbox or CSP anywhere in `src/` (rg). Only CDN use is Mermaid (`src/render.ts:10`).
- [verified] `flow` parser already supports `link NODE record-id` and rejects `<`/`>` in labels (`src/flow.ts:73,124`), `MAX_FLOW_NODES=60`. A trace needs no new diagram code.
- [verified] PLAN: no hosting, one HTML file, no framework, render-check at 390 and 1440. Research 08 pick is own SVG engine plus dagre, not yet built (`PLAN.md:49`).
- Not read: `src/parse.ts`, `src/records.ts`. Whether a directive can hold several fenced blocks is unknown; the format below assumes the parser is extended (spike step 1).

## Iframe facts (MDN via ctx7 `/mdn/content`, fetched 2026-12-06)
- [verified] `srcdoc` runs any markup; if not sandboxed, or sandboxed with `allow-same-origin`, the frame is same-origin with the parent and has full DOM access both ways. Mitigation: sandbox without `allow-same-origin`. https://github.com/mdn/content/blob/main/files/en-us/web/api/htmliframeelement/srcdoc/index.md
- [verified] `allow-scripts` plus `allow-same-origin` lets the frame remove its own `sandbox` attribute: "no more secure than not using sandbox". https://github.com/mdn/content/blob/main/files/en-us/web/html/reference/elements/iframe/index.md
- [verified] Sandboxed frame without same-origin has opaque origin. Messages from it report origin `"null"`, so validate with `event.source === iframe.contentWindow`, not origin; post to it with `"*"`. Source: MDN WebExtensions sandbox page, same principle for iframes [inferred transfer]. https://github.com/mdn/content/blob/main/files/en-us/mozilla/add-ons/webextensions/manifest.json/sandbox/index.md
- [verified] Without `allow-popups`, `target=_blank` and `window.open` silently fail; without `allow-forms`, submit does nothing; without `allow-top-navigation*`, the frame cannot navigate the viewer. All stay off.
- [unverified] A `<meta http-equiv=Content-Security-Policy>` inside srcdoc is enforced in current Chrome, Safari, Firefox. Spike step 2 tests it.

## Options
| | Notion/Figma embed | Storybook-style stories | Declarative screens (Mermaid/PlantUML-like) | **Sandboxed iframe, author HTML** |
|---|---|---|---|---|
| Human authoring | Design in Figma, link prototype; best fidelity | Write components + stories in a project | Learn a new DSL; low fidelity | Write HTML/CSS; ~30 to 60 lines per screen |
| LLM authoring | Cannot author (Figma needs MCP and a file) | Good code, heavy context (framework, build) | Weak: bespoke grammar, few training examples [inferred] | Strong: plain HTML/CSS |
| Safety | Third-party frame; access is Figma's [unverified] | Own code, trusted; build-time only | Safest: we render, no author HTML | Safe if no same-origin, CSP, parser denylist |
| 390px | Figma device frame, own scaling [unverified] | Per component; you build the layout | We control; limited widgets | Frame at 100% width capped 390; author CSS responsive |
| Offline single file | **Fails**: needs network and a Figma/Notion link; Embed Kit is iframe-based, JS API for events (fetched, thin) | **Fails**: `build-storybook` outputs a static app served by a web server (file:// not documented) | **Passes** | **Passes** (srcdoc inline) |
| Accessibility | Opaque iframe, Figma's | Whatever the author builds | We control, but only basic roles | Author-controlled; we lint (below) |
| Weight | Network only | Framework + build tooling, MBs | ~5 to 10 KB own renderer [inferred] | ~1 KB bootstrap, 0 dependencies |
| Click to trace | Not possible without postMessage Embed API | Possible, needs addon code | Native | Native via `data-sends` |

Sources: https://developers.figma.com/docs/embeds (fetched 2026-12-06, overview only; security/access pages not read), https://storybook.js.org/docs/sharing/publish-storybook (fetched 2026-12-06). Mermaid/PlantUML wireframe support not checked [unverified].
Status quo (no mock, text and flow only) remains valid for backend features and is the default when `mock` is absent.

## Proposed minimal source format
Three part-types inside one directive: `screen` fences and optional `flow` fences. A press opens the flow named by `data-sends`.

`````
:::mock{id=m-login section=design audience=po,eng depth=summary caption="Sign in, then land on the dashboard" start=login}
```screen login
<h1>Sign in</h1>
<label>Email <input type="email" name="email"></label>
<label>Password <input type="password" name="pw"></label>
<button data-go="home" data-sends="t-login">Sign in</button>
```
```screen home
<h1>Dashboard</h1>
<p>Welcome back.</p>
<button data-go="login">Sign out</button>
```
```flow t-login
flowchart LR
  UI["POST /login {email, pw}"] --> GW[API gateway]
  GW -->|bearer check| AU[Auth service]
  AU --> CA{Session cache}
  CA -->|miss| DB([users table])
  CA -->|hit| OK[Return 200 + session]
  DB --> OK
  link AU dec-auth
  link CA c-cache
```
:::
`````
(Example uses `([ ])` pill for the DB: `[(` cylinder is not in `SHAPES`, `src/flow.ts:34`.)

Rules (parser, line-numbered errors like `flow.ts`):
- `screen` ids unique; `start` must exist; every `data-go` targets a screen; every `data-sends` targets a `flow` in the same mock or a `diagram` record id.
- Denylist in screens: `<script>`, `<iframe>`, `<object>`, `<embed>`, `<link>`, `<meta>`, `<base>`, `on*=` attributes, `javascript:` URLs, any `http(s)://` src/href/`url()` (data: images only), `<form action>`. Max 6 screens, 4 KB each.
- Elements with `data-go` or `data-sends` must be `<button>` or `<a href="#">`. Every `<img>` needs `alt`. Every screen needs an `<h1>`.
- Mock CSS comes from `<style>` in a screen, and our base tokens (`--c-*`) are injected so it matches light/dark.

Runtime: viewer builds `<iframe sandbox="allow-scripts" title="{caption}" srcdoc="...">`. Srcdoc has CSP `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-N'` (fresh nonce per build). Bootstrap shows one `<section hidden>`-toggled screen, moves focus to its `h1` (`tabindex=-1`), and posts only `{k:"go",screen}`, `{k:"sends",id}`, `{k:"h",px}`. Parent ignores any message whose `source` is not that frame, whitelists ids against the parsed mock, clamps height to 200-1200. Trace opens in a parent panel under the frame (`role=region`, Esc closes, focus returns to the pressed control), drawn by the existing flow renderer. Hop `link` scrolls to the record.

## Failure list
1. CSP meta in srcdoc not enforced in some browser: author JS runs (origin still opaque, but can beacon out). Mitigation: parser denylist is the primary control; spike tests all three engines.
2. Author HTML escapes via `<base>`, `<meta refresh>`, CSS `url()`/`@import`, SVG `<use href>`. Denylist must cover them; add tests per vector.
3. Iframe height wrong or jumps on screen change, causing layout shift or inner scroll trap at 390. Needs the `h` message and a min height.
4. Keyboard trap: tabbing into the iframe and out needs a visible focus style and a "skip mock" link before it.
5. Screen reader: hidden screens must use `hidden`, not CSS off-screen; focus move on `go` must announce the new `h1`.
6. Dark mode: srcdoc does not inherit tokens, so tokens must be injected and re-injected on theme switch (`postMessage` theme).
7. `[(` cylinder in the worked example is rejected by the current flow parser; DB hops need a shape or the example uses `([ ])`.
8. Trace and mock drift: UI sends a field the trace omits. Only a human or later lint can catch it; mark traces `status=draft` until reviewed.
9. Fake-looking mock read as final design. Caption and a visible "Mock, not built" badge required.
10. Sandboxing is useless if the frame is opened in its own tab ("Open full screen" button): do not add one.
11. Printed or exported doc shows an empty iframe. Fallback: render screen 1 as `<noscript>`-style static HTML [inferred].

## 4-hour spike plan (one writer, throwaway branch)
- 0:00-1:00 Parser: `mock` directive with `screen` and `flow` fences, errors by line, denylist, tests for each rule and each of the failure-2 vectors.
- 1:00-2:30 Renderer: iframe srcdoc, CSP meta, bootstrap, `go`, height message, focus move; parent message validation.
- 2:30-3:15 Trace panel reusing `parseFlow` (flat list of nodes/edges is acceptable if the SVG engine is not built yet); `link` scroll.
- 3:15-4:00 Example doc gets the login mock; render-check at 390 and 1440, light and dark; real iPhone or Chrome device mode pass.

Acceptance test (all must pass):
- Worked example parses; removing a screen referenced by `data-go` fails with the correct line.
- Fixture with `<script>`, `onclick`, `javascript:`, `<base>`, `<meta refresh>`, remote `<img>` each fail parse (6 tests).
- In Chromium, a hand-injected `<script>` (bypassing the parser) does not execute (CSP), and `parent.document` access throws.
- Clicking "Sign in" shows the home screen, opens the `t-login` trace, Esc closes it and focus returns to the button; verified by a DOM test plus keyboard-only run.
- Forged message from another window (wrong `source`) does nothing.
- No horizontal page scroll at 390; output stays one HTML file; added JS under 3 KB gzip; zero new npm dependencies.
- Decision at end: pass means build the polished slice; a CSP or a11y failure means fall back to `sandbox=""` plus static screen images with no clicks.

## Unknowns
- Whether `parse.ts` allows several fenced blocks per directive (owner: spike step 1).
- Meta-CSP enforcement across engines (owner: spike).
- Figma/Notion embed access rules (security pages not read); Mermaid/PlantUML wireframe syntax (not checked). Neither changes the pick, since both fail offline.

## Not inspected
`src/parse.ts`, `src/records.ts`, `src/render.ts` beyond the CDN line, tests, the HTML spec itself, any browser behaviour, LLM emission rate for `screen` fences.
