# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Plain TypeScript emitting one self-contained HTML file. No framework. Node CLI `docto`, vitest.

## Users
Blake, solo, local, own API key. Reads AI-generated research for a feature and needs to reuse it for different readers. Later: a company-wide audience via a Notion shop (open, not decided).

## Product Purpose
Store a feature's research as typed markdown records (claim, evidence, decision, risk, term, diagram, maybe chart), render it as one simple view (the shortest, most visual version of each section, with detail folding out next to what it explains), and let a reader highlight text and ask AI for what they need. "Not covered" asks become queued research jobs. Success: one source of truth that anyone can read and that answers questions in place.

## Positioning
Typed records plus one simple view plus highlight-to-ask on the reader's own text. A generic doc tool or chat transcript cannot keep every claim's evidence attached and fold the detail out in place.

## Operating Context
Local files in git, viewer opened from disk or `docto serve` on 127.0.0.1. Answers come from the Anthropic API with Blake's key. Notion publish and comment bridge, Slack, Figma, GitHub are possible later surfaces.

## Capabilities and Constraints
- Record types and directive syntax `:::term[label]{attrs}`; parser and static viewer exist (33 tests).
- Diagrams: research 08 picks an in-house SVG engine plus dagre, Mermaid only as lazy fallback; a `chart` record is proposed.
- No hosting, auth, sharing, or Claude subscription credentials.
- Undecided: company-wide rollout, multi-author, minimal `docto serve` in package 3.

## Evidence on Hand
`examples/doctopus-research.md`, research 01 to 08, `docs/PLAN.md`, `docs/design/02-design-direction.md`. No real users beyond Blake.

## Product Principles
- Evidence stays attached to every claim.
- The reader's selection is the interface for asking.
- One view for everyone: folding changes what is open, never the facts.
- Pending and unanswered states are visible, not hidden.
- Personal and local first.

## Accessibility & Inclusion
Blake has ADHD: scannable structure, one idea per block, low noise. Touch targets 44px at 390 wide, light and dark themes, reduced motion respected. Viewer work needs render-check screenshots at 390 and 1440.
