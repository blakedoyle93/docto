<img src="docs/logo/folio.svg" width="96" height="96" alt="Folio, the loupe mascot: a sheet of paper with a face, holding a loupe up to one eye">

# loupe

Store a feature's research as typed markdown records, then read it through the lens you need (product owner, engineer, visual) at the level of detail you pick. Readers highlight text and leave comments; the author replies.

Personal tool, local only. No hosting, no accounts. Renamed from SupDoc on 2026-12-06.

## Use

```sh
npm test                      # build, then run the tests
npm run loupe -- --help       # every command and flag
npm run loupe -- check examples/supdoc-research.md --strict
npm run loupe -- build examples/supdoc-research.md    # one self-contained HTML file in out/
npm run loupe -- serve examples/supdoc-research.md    # viewer on 127.0.0.1:4747
```

Docs are plain `.md` files with `:::type{...}` record blocks. Edit them through the CLI (`loupe new`, `add`, `log`, `move`, `set`): every edit is parsed before it is written, and `--dry-run` shows the change first.

## Names

- Command: `loupe`. The old `supdoc` command still runs and prints one deprecation line.
- Environment: `LOUPE_PROVIDER`, `LOUPE_MODEL`, `LOUPE_OPENAI_BASE_URL`, `LOUPE_OPENAI_API_KEY`, `LOUPE_CLAUDE_BIN`. The old `SUPDOC_*` names are still read, with one deprecation line.
- Package: `@loupe-docs/loupe` is provisional (bare `loupe` is taken on npm). The package is private and not published.

## The mark

<img src="docs/logo/folio-16.svg" width="16" height="16" alt="Folio at 16px"> Folio is pixel art in the PICO-8 palette: a 32px drawing for the header and a separate hand-drawn 16px one for the favicon. Both live as grids in `src/logo.ts` and render as crisp SVG.

Plan: `docs/PLAN.md`. Design: `DESIGN.md`. Product: `PRODUCT.md`.
