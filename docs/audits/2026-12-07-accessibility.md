# Doctopus viewer: accessibility audit (code-only), 2026-12-07

Repo: this one, branch main, commit ea566d7. Target standard: WCAG 2.2 Level AA (no other standard named).

## Scope, request, stance
- Request: "Accessibility audit requested by Blake" for the Doctopus viewer (reader, full page, author bar, Share, Why, Ask/comments, trail, charts, flows, mock, library).
- Stance: no deprioritising ruling found. `PRODUCT.md` "Accessibility & Inclusion": "Blake has ADHD: scannable structure, one idea per block, low noise. Touch targets 44px at 390 wide, light and dark themes, reduced motion respected." Memory has no a11y entry. Default WCAG 2.2 AA applies.
- Findings are information for the owner; no priority or release call is made here.

## Methods actually used, and NOT used
Used: source read (`src/render.ts`, `a11y.ts`, `chrome-client.ts`, `ask-client.ts`, `reader.ts`, `decisions-view.ts`, `chart-view.ts`, `flow-view.ts`, `sequence-view.ts`, `playback.ts`, `mock-view.ts`, `intake-view.ts`, `figure.ts`, `nav-client.ts`, `library-view.ts`); contrast computed by hand from the palette tokens in `render.ts:384-403` (tag `predicted`); three existing repo screenshots viewed (older builds, not re-rendered).

NOT used, and why: no build, no generated pages, no accessibility-tree snapshots, no keyboard walk, no emulated media, no resize, no 200% zoom. Bash is limited to read-only git for this role, so `tsc` and `docto build` could not run; `docto serve` could not be started; the browser refused a localhost probe (ERR_CONNECTION_REFUSED on 127.0.0.1:4173) and no server was running. No screen reader, no scanner (axe is not in the repo; recommended below), no real devices. Every finding is tagged `code` or `predicted`; none is `keyboard` or `a11y-tree` observed. Treat severities as provisional until a browser pass confirms them.

## What the repo already does well (so it is not re-fixed)
Skip link that moves focus (`a11y.ts:5-46`); `lang="en"` and a title per page; 44px floor on touch in `a11y.ts:12-31` and `.btn`; sections as `h2`; chart and flow text equivalents (data table `chart-view.ts:134`, List view `flow-view.ts:212`, step list for sequences, required captions at `parse.ts:687-780`); live regions via `say()` and `role=status` in Share, library, nav note; Escape plus focus return on Share/More (`chrome-client.ts:143-165`), Jump menu (`render.ts:849`), Ask popup (`ask-client.ts:1033`), asks panel, contradictions panel, mock trace; reduced-motion CSS reset (`render.ts:636`) and Play hidden under reduced motion (`playback.ts:148`); status chips carry text, not colour alone; forced-colors file exists (`forced-colors.ts`, not read).

## Barrier register
Counts: B1 0, B2 4, B3 12, B4 11 (27 total). No B1 found by code read; a browser pass could change that.

Contrast pairs computed (predicted): graphite #565A72 on paper #FBFBFA 6.5:1; warn #8A5200 on paper 6.2:1; red #B3261E 6.3:1; focus pink #D83F8B on paper 4.05:1 (passes 3:1), dark pink on dark paper 8.1:1. Text and chip pairs in the main palette pass 4.5. Failures are listed below.

### Status after the fix pass (branch feat/a11y-fixes, measured in real Chrome 2026-12-07)

Each item taken was reproduced first (computed colours, where focus landed, the accessibility tree) and then fixed with a test in `tests/a11y-fixes.test.ts`.

| Id | Status | What was measured, and what changed |
|---|---|---|
| A-01 | fixed | Reproduced: ring `#1D2B53` on popup `#141A38` (about 1.2:1) light; `#A9B9F0` on `#F2EEE6` (about 1.7:1) dark. Ring is now paper (inside a button, outside a control with its own fill). Test checks every control in the toolbar and the comment box at 3:1 in both themes. |
| A-02 | fixed | Chrome's tree still exposes the buttons inside `role=img` (25 button nodes found), so the loss is not visible in Chrome; the structure was still wrong (an image holding buttons: 5 svgs on the research doc). Figures are now `role=group` with the same label; the List view stays. Safari/VoiceOver not run. |
| A-03 | fixed | Reproduced: focus stayed on the button, 0 main landmarks, skip target `display:none`, no announcement. Now focus goes to `#why-h`, the live region says so, `#why` is the one main landmark while shown, the skip link follows. |
| A-04 | fixed | Reproduced: a Shift+Tab walk parked focus at 0 to 55px under a 69px bar; library arrow walk at 7px. `scroll-padding-top` from the measured bar height on pages and library; the section scroll-margins were cut so landings stay about where they were. |
| A-05 | fixed (lens); level not reproduced | Lens change said nothing; it now says "Showing the Engineer pull". The read line is already a polite live region once the reader acts, so level changes were announced; no change. |
| A-06 | fixed | Reproduced for "See the trail" (focus stayed on the strip). Focus now goes to the target. Links that open a record already moved focus. |
| A-07 | fixed | Reproduced: 0 h1 at 390. The header h1 stays in the tree (clipped, not removed) on a phone; the visible copy is `aria-hidden`. One h1 at every width, also with a long title. |
| A-08 | fixed | Reproduced at 320: line needs 371px (Engineer), 347px (Visual). Under 380px it wraps. |
| A-09 | fixed | Reproduced: after zoom, a Tab landed on a part outside the frame. Focus now reveals it. |
| A-10 | fixed | Reproduced, and worse than predicted: the highlight rule capped the focused stroke at 2.5px. Focused link nodes are brand pink, 3px, flow and sequence. |
| A-11 | cut | Pan buttons or arrow keys are new controls on every drawing (a tab stop each); the List view carries the content. |
| A-12 | cut | The `/` shortcut is a product choice (modifier, scope or off switch). |
| A-13 | cut | Needs a wrapper around every table and a VoiceOver pass to confirm. |
| A-14 | cut | Product decision: does the reader see pending at all. |
| A-15 | fixed | Reproduced: 1.83:1 light, 2.48:1 dark. The default frame's form borders use `--soft`. An author's own mock CSS still wins. |
| A-16 | cut | Needs a design (sentence-stepping mode). |
| A-17 to A-27 | cut | B4, not started. |

### B2 (major difficulty, workaround exists)

**A-01 Ask popup focus ring is near-invisible** (2.4.7, 1.4.11; predicted). Where: `ask-client.ts:67` `.pop button:focus-visible{outline:3px solid var(--blue);outline-offset:-3px;box-shadow:inset 0 0 0 1px var(--paper)}`; popup background is `var(--ink)` (`ask-client.ts:65`). Light theme: outline `--blue`=brand #1D2B53 on ink #141A38 = 1.23:1. Dark theme: #A9B9F0 on ink #F2EEE6 = 1.67:1. The 1px inset paper line sits under the outline (outlines paint last), so it likely does not rescue it. Users: keyboard users inside the Ask/Comment toolbar and composer lose their place. Fix: inside `.pop` use a ring that contrasts with the popup fill, for example `outline:3px solid var(--paper)` plus `box-shadow:0 0 0 2px var(--ink)` (paper on ink is above 12:1 in both themes); same for `.pop input/textarea`. Accept: focused toolbar button shows a ring at 3:1 or better against the popup fill in light and dark, checked by screenshot. Owner for look: ui-designer.

**A-02 Interactive SVG parts inside `role="img"`** (4.1.2, 1.3.1; predicted). Where: `flow-view.ts:117` and `sequence-view.ts:119` (`<svg role="img" aria-label=caption>`), containing focusable `role=button` groups (`flow-view.ts:83,97,108`; `sequence-view.ts:62,79,108`). `role=img` makes children presentational, so a screen reader may not expose these buttons even though Tab lands on them (group toggles, link nodes that open records, commentable parts, sequence messages with `aria-pressed`). Users: screen reader users tabbing a drawing hear nothing or the wrong thing. The List view is a good text equivalent but is not the same control set. Fix: change the svg to `role="group"` with the same `aria-label` (keep `<title>`/`aria-label` on the buttons), keep List view. Keep a short `aria-describedby` pointing at the figure caption. Accept: role query `getByRole("button", {name: /open record/})` finds link nodes; svg exposes as group; call sites: 2 builders (flow, sequence) and everything that reuses `flowSvg` (mock trace, record graph): 4 surfaces.

**A-03 Why view swaps the whole page with no focus move, announcement or landmark** (2.4.3, 4.1.3, 1.3.1, 2.4.1; code). Where: `decisions-view.ts:319` (`body.view-why #doc{display:none}`), `decisions-view.ts:337-351` (`setWhy` toggles `hidden`, button text and `aria-pressed`, then `scrollTo(0)`; focus stays on the button), `render.ts:1085-1088` (`#why`, `#trail` and the panels sit outside `<main>`). Consequences: no `main` landmark in the tree while Why is on; the skip link targets `#doc` which is `display:none` (`a11y.ts:41` focus fails); no announcement that the content changed. Users: screen reader and keyboard users cannot tell the view changed or reach it quickly. Fix: wrap trail and Why in the `main` landmark or give `#why` `role="main"` only while visible and `#doc` `aria-hidden` consistent; on `setWhy(true)` move focus to the `#why-h` heading (`tabindex=-1`), on close focus `main` (already done for Back button only); retarget the skip link to the visible region; `say("Showing why we chose this")`. Acceptance: pressing Why moves focus to the Why heading; Tab order starts in the Why list; `getByRole("main")` exists in both states.

**A-04 Sticky header can cover the focused element** (2.4.11; predicted). Where: `render.ts:444` `.bar{position:sticky;top:0;z-index:5}`; only sections and a few cards have `scroll-margin-top` (`render.ts:486,493`, `ask-client.ts:106`); no `scroll-padding-top` anywhere in `src` (git grep). Shift+Tab or `scrollIntoView({block:"nearest"})` (library `library-view.ts:355`) can park the focused control under the 60 to 110px header. Also bottom sheets (`.pop` on coarse pointers, `.contra`, `.asks-panel`, `.nav-note`) can cover focus. Fix: `html{scroll-padding-top:calc(var(--bar-h,72px) + 8px)}` (the page already sets `--bar-h` in `chrome-client.ts:172`) and `scroll-padding-bottom` while a bottom sheet is open; library: same with its own bar height. Accept: Shift+Tab through a long section never leaves the focus ring beneath the header at 390, 1440 and 200% zoom.

### B3 (friction)

**A-05 Lens and depth changes are not announced** (4.1.3; code). `applyLens` (`render.ts:857-883`) replaces `main` content; `#slug-lens` and `#slugline` are not live (`render.ts:1084`); only per-section `.depth-note` is live (`render.ts:369`). Fix: call the existing `say()` (live region at `ask-client.ts:60`) in `applyLens` and the depth click handlers: "Showing the Engineer pull, 14 of 30 blocks" using the `readLine` text. Acceptance: live region text changes on lens radio change.

**A-06 Trail and Changed links scroll but do not move focus** (2.4.3; code). `trailGo` (`decisions-view.ts:342-350`) calls `preventDefault` flow then `scrollIntoView` and flash, no focus. Affects `.dstrip`, `.chg` chips, "replaced by" links. Fix: after scroll, focus the target (`tabindex=-1` on `.tr` or its `.tr-open` link) like `flashRecord` does (`ask-client.ts:709`). Acceptance: after activating "See the trail", next Tab starts inside the trail.

**A-07 No `h1` at phone widths** (1.3.1, best practice; code). `.bar h1{display:none}` under 700px (`render.ts:478`); the replacement `.title-m` is a `<p>` (`render.ts:1083`). Fix: make `.title-m` the `h1` below 700 and hide the header copy with `aria-hidden`/`display:none` the other way, or keep one `h1` and restyle it. Acceptance: exactly one `h1` in the tree at 390 and 1440.

**A-08 Slugline clips at narrow width and zoom** (1.4.10, 1.4.4; predicted). `render.ts` READER_CSS `reader.ts:441` `.slugline{white-space:nowrap;overflow:hidden}` with "PO pull . 14 of 30 blocks, ~3 min". At 320 CSS px (or 400% zoom) the read line can be cut. Fix: allow wrap (`white-space:normal`) under 700px. Acceptance: no clipping at 320 wide.

**A-09 Focused flow node can be outside the visible viewBox** (2.4.7, 2.4.11; code). After zoom in the viewBox crops the drawing; Tab to a node outside it shows no focus. Only playback calls `__reveal` (`flow-view.ts:380`). Fix: on `focusin` of a node, call `fl.__reveal(node)`. Acceptance: zoom in, Tab through nodes, each focused node is within the frame.

**A-10 Link-node focus indicator is a stroke-width change only** (2.4.7; code). `flow-view.ts:187` `.fl-link:focus-visible rect{stroke-width:3;outline:none}` and `sequence-view.ts:130`: same colour, 1.5px to 3px; the global pink ring is suppressed. Fix: add a pink ring rect: `.fl-link:focus-visible rect{stroke:var(--brand-pink);stroke-width:3}` (pink is 4.05:1 on paper). Owner: ui-designer.

**A-11 Pan after zoom needs a drag** (2.5.7; code). `flow-view.ts:404-417` pointer drag and pinch are the only pan; the +, -, Fit buttons zoom about the centre only. List view is an equivalent for content but not for the same function. Fix: add four pan buttons or arrow-key handling on the `.fl` frame (tabindex 0, `role=group`) that shifts `vb` by 10 percent. Note: the scrolling phone frame is native-scrollable and fine.

**A-12 Single-key shortcut `/` on the library page** (2.1.4; code). `library-view.ts:345` focuses search on `/` anywhere on the page, with no way to turn it off or remap. Fix: only active when focus is inside the page's own search region, or add Esc-to-disable, or require a modifier. Viewer shortcuts (`a` on a record summary, toolbar letters) are active only when the component has focus, which satisfies the exception.

**A-13 Tables lose table semantics in some browsers** (1.3.1; predicted). `render.ts:610` `table{display:block;overflow-x:auto}` applies to markdown tables and the chart data tables; `intake-view.ts:212-221` makes the options table `display:block` on phones. Safari/VoiceOver drops table roles when display is changed. Fix: keep `display:table` and wrap in a scroll `div` with `tabindex=0 role=region aria-label`; the options mobile stack could keep `role=table/row/cell` attributes. Also gives scroll areas a keyboard stop in browsers that do not add it.

**A-14 Pending amber underline with no text in the reader view** (1.4.1, 1.3.1; code). `ctx.simple` drops the status chip (`render.ts:274`) but `D6_CSS` `render.ts:411` still draws the amber underline on pending claims; nothing in the tree says pending. Fix: either drop the underline when `[data-simple]`, or keep a visually-hidden "Pending review" in the summary. Decision for product: whether the reader should see pending at all (PRODUCT.md principle says visible).

**A-15 Mock frame default input borders are about 1.8:1** (1.4.11; predicted). `mock-view.ts:18` input border `var(--hair)` = ink at 28 percent: about 1.8:1 light, 2.5:1 dark. Fix: use `var(--soft)` (#565A72, 6.5:1) for form control borders in `FRAME_CSS`. Authors' own mock CSS may override.

**A-16 Selection-anchored comments need a mouse or caret browsing** (2.1.1, partial; code). `ask-client.ts:964` starts from `selectionchange`. Keyboard users can still comment per record via the Ask button and the `a` key (`ask-client.ts:1047`), so the function exists at record level; text-level anchoring is not reachable without caret browsing. Document this; consider a "Comment on a sentence" mode that steps through sentences with arrow keys. Owner: ux-designer.

### B4 (best practice or minor)
- A-17 Play button changes label ("Play"/"Pause") and sets `aria-pressed` (`playback.ts:178,193`): pick one (keep label, drop `aria-pressed`).
- A-18 Why button does the same (`decisions-view.ts:337`).
- A-19 Chart hover/focus tooltip is not dismissible with Escape and is `pointer-events:none` (1.4.13; `chart-view.ts:210-214`). It repeats data in the table, so low impact.
- A-20 Literal 11 to 12px text in charts, chips and axes (`chart-view.ts:177,204,206,210`, `reader.ts:378`, `decisions-view.ts:277`) while the token floor is 13px. Not a WCAG failure; hurts low vision and ADHD scanning. Owner: ui-designer.
- A-21 `aria-label="versus"` on plain spans (`render.ts:180`, `reader.ts:344`) is ignored by assistive tech; the visible "vs" text is read anyway. Drop the attribute.
- A-22 `target=_blank` links give no "opens in a new tab" cue (`render.ts:104,119`, `reader.ts:115`, `decisions-view.ts:45`).
- A-23 Record titles are inside `summary`, not headings, so heading navigation only finds section titles (`render.ts:280`). Consider `role=heading aria-level=3` on `.rtitle`... only if testing shows a need.
- A-24 `.rid` is `visibility:hidden` on hover-capable devices until hover or focus (`render.ts:525`), so the record id is not in the tree for screen reader users on desktop.
- A-25 Label in name: hotspot buttons show "1" but are named "Point 1: label" (`intake-view.ts:117`); teaser button visible text starts with the teaser sentence but the name is "Show N words" (`reader.ts:84`). Low risk.
- A-26 Below the repo's own 44px floor on touch: `.mock-trace-close` 32px (`mock-view.ts:162`), figure hotspots 26px visible (hit area extended by `::before`, fine). Not a WCAG failure (24px met).
- A-27 Chart columns are empty `role=group` elements with long names (`chart-view.ts:94,119`); the data table is the real equivalent. Check with VoiceOver that they are not noise.

## Remediation by shared primitive (call-site counts)
- Focus ring tokens: one global `:focus-visible` (`render.ts:435`, `library-view.ts:102`) is sound; exceptions to fix are `.pop` (A-01), flow/sequence nodes (A-10), `outline:none` cases at `render.ts:10 (a11y.ts) #doc`, `sequence-view.ts:130,136`, `flow-view.ts:187,193`.
- `flowSvg`/`sequenceSvg`: one change each for A-02, A-09, A-10, A-11; used by flow records, sequence records, mock traces, record graph.
- `say()` live region: reuse for A-03, A-05, A-06.
- Sticky header offset: one CSS rule for A-04.

## Verification plan
| Check | Layer | Owner |
|---|---|---|
| Role/name/state of Why, lens, depth, Play, flow nodes | vitest with the repo's fake DOM (`tests/fake-dom.ts`) and role queries; existing `tests/a11y-wave-e.test.ts` is the place | frontend-engineer |
| Focus on open/close, Why focus, skip link target, Shift+Tab not under header | render-check scripts in `scripts/` (Chrome already used by `tests/chrome-launch.ts`) with Tab steps and screenshots at 390, 1440, 200% zoom | frontend-engineer then qa-engineer |
| Automated rule scan | adopt axe-core in the existing Chrome runner (needs a dependency decision from Blake) | qa-engineer |
| Contrast of `.pop` focus ring, mock inputs | screenshot plus computed ratio | ui-designer |
| Real screen reader pass: VoiceOver (macOS, iOS), tables (A-13), SVG buttons (A-02), live announcements | human | not done; no named person |

## SEO and privacy meta (brief)
Status: fixed in feat/a11y-fixes. Built pages (`build`, `share`, library pages: every standalone page) and the library index carry `<meta name="robots" content="noindex">`; every doc page carries a `<meta name="description">` from the first approved, shown summary record (pending, draft, hidden and collapsed ones never feed it; else the title). Entities are decoded once, then paths, emails, addresses and key-like or long random words are dropped, the text is capped at 160 characters (ellipsis included) and escaped once (`src/seo-meta.ts`). `lang="en"` verified. `docto serve` pages carry no robots tag; `library --serve` pages do (they use the same library page as the built one). Print keeps the title at phone width. Canonical link: not added (no public address is known).

- `render.ts:1059-1070`: no `<meta name="description">`, no `<link rel="canonical">`, no `<meta name="robots">`. Shared static copies (`docto share`, library) are indexable if hosted. Recommend `noindex,nofollow` on shared and library builds unless Blake wants them found; description from the doc summary. `library-view.ts:380-390` has the same gaps.
- `lang="en"` present, titles present, favicon present. Fixed `lang` ignores docs written in another language (3.1.1 only if such docs exist).
- Privacy positives: CSP `default-src 'none'` with `connect-src 'none'` on standalone builds (`render.ts:985-1003`), no third-party requests. The reader's name is stored in `localStorage` (`ask-client.ts:196-207`); the page tells the reader "Remembered on this device".

## Product bugs (non-accessibility, plain UX terms)
- `.fl-svg{touch-action:none}` above 599px blocks page scroll with a finger over a drawing (`flow-view.ts:171`).
- `.mock-trace-close` and a few small controls are 32px on phones, below the repo's own 44px rule.
- Pending claims show an amber underline in the reader page with no explanation.

## What I did not check (second pass)
Author bar and its menus (`author-client.ts`, Add record, guided steps, `guide-client.ts`); `elements.ts` (comment dots on drawn parts, menu); `graph-view.ts` record graph, `timeline-view.ts`, `print.ts`, `forced-colors.ts` (read only by name; forced-colours emulation not run); `markdown.ts` output (link text, heading levels inside records); `slack.ts`; the four sample docs and the library page were not built or rendered, so no real page was seen; light and dark rendering, 320/390/1440, 200% zoom, text spacing, reduced-motion replay, print preview, a11y-tree snapshots and any keyboard walk were all not run (no build or server possible). Contrast was computed for the main palette only, not for every state colour combination (wash, hatch, tints over hairlines). Screen reader behaviour is entirely predicted.
