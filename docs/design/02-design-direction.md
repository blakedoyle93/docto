# Living Doc viewer: design direction and package 3 spec

Date: 2026-12-05. Input: `01-reference-research.md`, `docs/PLAN.md`, `src/render.ts`, six light screenshots in `docs/render-check/`. No source edited.
Tags: **[R]** from the research (pattern number). **[P]** from the plan. **[O]** observed in code or screenshots. **[I]** inferred here, not verified.

## 1. Direction

A working paper with pencil notes, not a chat product. The doc is ink: approved records, solid type-colour rule, calm. Everything a reader or the model adds is pencil: dashed rule, tinted ground, sitting directly under the text it is about, until Blake inks it by approving **[I, built on R4]**. Asking is a verb on selected text, never a mode or a panel **[R1, R anti-generic]**. The one memorable move: tap a citation chip, the cited record opens and flashes once **[R]**.

Must not look like: a right-hand chat panel, chat bubbles, sparkle icons, purple gradients, glass popovers, shimmer or typewriter loading, illustrated errors, or a stack of identical rounded cards (the current 390 render is close to that last one **[O]**).

## 2. The six open questions, decided

| # | Decision | Why |
|---|---|---|
| 1 | Approve and Discard are on the reader's screen, inside the pending record. No CLI-only approval. | Blake is reader and author; a second surface breaks "answer in place" **[R4, R12]**. |
| 2 | Pill slots: **Explain, Diagram, Evidence, More**. Explain sends `clarify` for 1 to 3 words and `simplify` for anything longer. | Jargon and visuals are the stated problem **[P]**; scope picks the kind so two kinds share one slot **[R3]**. |
| 3 | A not-covered ask is saved the moment it is classified. Dismissing the card collapses it to one line, "Queued for research". Only "Cancel research" removes the job. | The plan queues the stub regardless **[P]**; dismiss must not silently delete work **[I]**. |
| 4 | No highlight without an ask. Cancel before picking a kind saves nothing. Discard removes the highlight; the JSON stays with `status: discarded`. | This is not a highlighter; stray marks would read as open questions **[I]**. |
| 5 | No colour is final until dark is rendered. Package 3 render-check adds dark at both widths; every new token ships with both values. | Dark exists in code but nobody has seen it **[R, O]**. |
| 6 | No follow-up research on Google Docs, Medium, Slite, Coda, GitHub PRs or Linear now. Nothing in package 3 depends on them. Revisit margin threads when other readers can comment. Notion touch selection is replaced by a real iPhone test. | The only borrowed idea ("outdated" label) is from memory and is specified here instead **[I]**. |

## 3. Package 3 spec

**Selection pill (fine pointer).** Inverse pill (`--fg` ground, `--bg` text) 8px above the selection, flips below when there is no room, clamped to the viewport **[R1]**. Four text slots, no icons. `pointerdown` on it is prevented so the selection survives **[I]**. Not shown for selections outside a record.

**Touch fallback (`pointer: coarse`).** Never a floating pill. A fixed bottom bar with the same four slots, 48px targets, safe-area padding, shown 300ms after the selection settles, so the OS callout never collides with it **[R2]**. If the selection sits under the bar, scroll it clear **[I]**. Needs one real iPhone Safari test; emulation does not show the callout **[I]**.

**No-selection path.** Each open record ends with a quiet "Ask" text button (always visible on touch, on hover and focus on desktop). Same slots, `scope: record`, empty quote. It is the only way to ask about a diagram **[I]**.

**More.** Popover on desktop, sheet rising from the bar on touch. One "Ask something else" field (saved as `clarify` with `text`) and three stubs marked "queued, no answer yet": Research further, Check against the code, Sketch it **[P]**. Challenge and Edit stay hidden until they have handlers **[I]**.

**Keyboard.** A Shift+arrow selection shows the pill. While it is visible and focus is not in a field: `e` Explain, `d` Diagram, `v` Evidence, `m` More, `Esc` dismiss (single keys follow Hypothesis **[R]**). On a focused record summary, `a` asks about the whole record. Pill is `role="toolbar"` and does not take focus on appearing. After save, focus moves to the new card and a polite live region says "Saved: Explain" **[I]**.

**Anchor capture [P shape, I detail].** Record = closest `[data-record-id]` to the selection start (nested evidence wins over its parent). A selection crossing records is clamped to the first. Quote = selected text, whitespace collapsed, max 280 characters, plus 32 characters of `prefix` and `suffix` to disambiguate repeats. `scope` = `term` (1 to 3 words), `passage` or `record`. `recordHash` comes from a `data-hash` written at build, so drift is detectable.

```json
{"id":"ask-20261205T203011-x7","doc":"examples/living-doc-research.md","created":"2026-12-05T20:30:11Z",
 "reader":"blake","lens":"po","kind":"simplify","text":"","status":"queued",
 "anchor":{"recordId":"c12","quote":"p95 stays under 200 ms","prefix":"cache first, so ","suffix":".","scope":"passage","recordHash":"9f2c"}}
```

**Saving [I, changes the plan, needs Blake's yes].** A static file cannot write `reviews/*.json`. Package 3 pulls a minimal `ldoc serve <file.md>` forward from package 4: `node:http`, bound to 127.0.0.1 (`--host` opt-in for the phone test), serving the page plus `GET/POST /reviews` and `PATCH /reviews/:id`. One file per ask. Asks go to a `localStorage` outbox first, then flush; under `file://` they stay there with a Download link. No `/ask`, no API key.

**Saved state.** The quote is wrapped in `<mark data-ask>` (tappable; the CSS Highlight API was not checked). A request card is inserted under the anchor record. `applyLens` replaces `<main>` from a template **[O]**, so marks and cards are re-applied after every lens switch and on load. The sticky bar gains "n asks", opening a jump list **[R12]**, the only route to asks whose record is not in the current lens.

**Popup states**

| State | Trigger | Shows | Leaves when |
|---|---|---|---|
| Hidden | No selection, or selection outside a record | Nothing | Valid selection |
| Idle | Valid selection settles | Four slots; Explain reads "Explain term" at term scope | Slot picked, Esc, selection cleared, scroll past |
| More | More picked | Text field and three stubs | Submit, Esc, tap outside |
| Saving | Slot picked | Picked slot reads "Saving", others disabled, no spinner | Write returns |
| Saved | Write ok | Pill closes, mark and card appear, focus to card | n/a |
| Save failed | Server unreachable or `file://` | Pill closes; card reads "Not saved to disk. Kept in this browser." Retry, Download | Retry succeeds |

**Request and pending answer record states.** One card component, one `data-state`. Card is indented under the anchor, with a kind label and a quote chip (2-line clamp, tap scrolls to the mark **[R5]**).

| State | Pkg | Looks like | Actions | JSON `status` |
|---|---|---|---|---|
| Queued | 3 | Dashed `--c-answer` rule, `--pending-bg`, "Saved. Waiting for the answer service." | Discard | `queued` |
| Outdated | 3 | Quote chip struck through, "Text changed since this ask". Record missing in this lens: jump list only, "Not in this lens" | Discard, Re-anchor to record | unchanged, `outdated: true` |
| Discarded | 3 | Card and mark removed; one line "Discarded. Undo" until reload | Undo | `discarded` |
| Loading | 4 | Same card, plain line "Reading 34 records", text streams in. No shimmer | Stop | `answering` |
| Answered | 4 | `ANSWER` chip, body, record-id citation chips at sentence ends **[R6]**, status word "Pending" | Approve, Discard | `answered` |
| Flagged, no citation | 4 | Rule switches to dashed `--c-risk`; line "No citation. Nothing in the doc backs this." | Approve anyway (secondary), Discard | `flagged` |
| Not covered, researching | 4 | Dashed `--muted` rule, no risk colour: "Not covered by this doc. Queued for research. Keep reading, the result lands here." No guess shown **[R7, P]**. Collapses to one line | Cancel research | `not_covered` |
| Error | 4 | One `--c-risk` line with the cause (offline, model failed, diagram invalid after one retry with source shown) **[R8]** | Retry, Discard | `error` |
| Approved | 4 | Rule turns solid, tint and status word go, mark drops to an underline. Reads as a normal answer record | none | `approved` |

Approve in package 4 only sets the JSON status; writing the record into the markdown stays a later CLI step **[I, P "not in this plan"]**.

## 4. Token and type changes (8)

| # | Change | When |
|---|---|---|
| 1 | `--mark` highlight tint, light and dark values, contrast checked in render | Now |
| 2 | `--pending-bg` pencil ground for unapproved cards | Now |
| 3 | `--pop-shadow` for the pill and More, the only floating elements. No-citation reuses `--c-risk`, not-covered reuses `--muted`; no other state tokens | Now |
| 4 | Per-type `--c` on `.record` and a 3px left rule: solid when approved, dashed when not. Carries the ink and pencil language **[R11 half]** | Now |
| 5 | `:focus-visible` ring, 2px `--accent`, on summaries, lens pills, slots and cards. Flash and scroll respect `prefers-reduced-motion` | Now |
| 6 | Gist: emit the full first line and clamp to 2 lines in CSS instead of the 110-character cut that produces "near-instan..." **[O, R10]**. Selected title text then matches the body. Also stop the +/- wrapping under nested evidence titles at 390 **[O]** | Now |
| 7 | Document pass: serif reading stack for record bodies (Charter, Iowan Old Style, Georgia; no font loading), system-ui stays for chrome; drop the border box on summary-depth records **[R11]** | Later, after Blake's lens gate, so the gate judges lenses and not a restyle |
| 8 | Monospace record-id citation chip in the cited type's colour, plus the lens hidden-count line **[R6, R9]** | Later (package 4) |

## 5. Package 3 vs package 4

**Package 3 builds:** pill, bottom bar, More, per-record Ask, keyboard path, anchor capture, `<mark>` and re-apply after lens switch, the card in Queued, Outdated, Discarded and Save-failed, bar count and jump list, minimal `ldoc serve` with `/reviews`, tokens 1 to 6.
**Deferred to package 4:** `/ask`, Loading, Answered, Flagged, Not covered, Error, Approved, citation chips and flash, streaming, research job stub handling, token 8. **After the gate:** token 7, section counts and expand all **[R10]**.

**Tests (vitest, pure functions first):** quote located among repeats via prefix and suffix; scope from word count; Explain maps to `clarify` or `simplify`; cross-record selection clamps; request has anchor, kind, lens, reader (the plan's acceptance test); quote capped at 280; `POST /reviews` writes one valid file and rejects a path-escaping id; `PATCH` sets `discarded`; outdated detected on quote or hash mismatch; no card in a lens that lacks the record; server binds 127.0.0.1 by default; every built record has `data-hash`.

**Render-check (light and dark unless noted):** pill idle (1440); pill flipped below (1440, light); bottom bar idle (390); More open (both widths); Queued card with mark (both); Save failed (390, light); Outdated (1440, light); jump list (both); same ask after switching PO to Engineer (1440, light); focus ring on a slot (1440, light). Plus one manual iPhone Safari pass on the bottom bar.
