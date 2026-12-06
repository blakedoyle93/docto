<img src="docs/logo/doctopus.svg" width="96" height="96" alt="Doctopus: a pink pixel-art octopus doctor, half asleep, with a head mirror, a coffee, a taped reflex hammer and a stethoscope">

# Doctopus

Doctopus is the sleepy octopus doctor who looks after your research docs.

- You keep a feature's research in one plain markdown file, as typed records: problem, claim, evidence, decision, risk, chart, flow.
- `docto` checks the file, and every edit goes through it, so a broken doc is never written.
- It builds one self-contained HTML page that reads three ways: product owner, engineer, visual, at the depth you pick.
- Readers highlight text or a chart bar and leave a comment; the author replies and edits in place.
- It runs on your machine only. No hosting, no accounts.

## Quickstart

```sh
npm install
npm run build
npm link                                         # puts `docto` on your PATH

docto --help                                     # every command and flag
docto check examples/doctopus-research.md --strict
docto build examples/doctopus-research.md        # one HTML file in out/
docto serve examples/doctopus-research.md        # viewer on 127.0.0.1:4747
```

Without `npm link`, `npm run docto -- <command>` builds and runs the same thing. `npm test` builds, then runs the tests.

Docs are plain `.md` files with `:::type{...}` record blocks. Edit them through the CLI (`docto new`, `add`, `log`, `move`, `set`): every edit is parsed before it is written, and `--dry-run` shows the change first.

## Names

- Product: Doctopus. Command: `docto`.
- Environment: `DOCTO_PROVIDER`, `DOCTO_MODEL`, `DOCTO_OPENAI_BASE_URL`, `DOCTO_OPENAI_API_KEY`, `DOCTO_CLAUDE_BIN`.
- Package: `@doctopus/docto`, private and not published.
- All of these come from one module, `src/brand.ts`.

## The mark

<img src="docs/logo/doctopus-16.svg" width="16" height="16" alt="The Doctopus face at 16px"> The mark is pixel art: a 32px drawing for the header and a separate hand-drawn 16px face for the favicon. Both live as grids in `src/logo.ts` and render as crisp SVG. The colours are the PICO-8 palette plus two mixed ones (a magenta for shade, a coffee brown).

Plan: `docs/PLAN.md`. Design: `DESIGN.md`. Product: `PRODUCT.md`.
