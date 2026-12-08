# Builder checklist (read before writing code; cite it in every brief)

Every critic round so far found the same bug classes. Write these guards FIRST, with a failing test for each, not after review.

## Text and parsing
- No backtracking regex on user text. Use per-line scans or `indexOf`. `\s` crosses newlines and matches U+2028/2029 under `m`: never `^\s*` with `m`. Test 80,000 repeats of each of `\n`, `\r`, `\r\n`, U+2028, U+2029, space, tab; each under 2 s.
- Every value the parser decodes (entities `&#97;`, `&#x61;`, `&amp;`, backslash escapes, single quotes, spaces around `=`) must be checked on the DECODED or PARSED result, not the raw text. Compare before/after parse, not strings.
- `::` and fence guards must hold after list markers, quote markers, indents, CRLF, BOM, NBSP and other Unicode whitespace.
- Duplicate attribute keys: refuse, or edit the token the parser reads (last wins).
- Control characters (C0, C1, ESC, BEL, bidi U+202A-202E and U+2066-2069, zero-width, U+2028/9) never stored and never echoed raw to a terminal. Use `plainMsg` for anything that echoes doc text.

## Approval wall (agents never approve)
- Approval comes only from an explicit person action. No default, flag, entity, unlisted batch, import, undo, instruct replay or `keep-status` path may approve or keep an approval.
- Check the whole doc after every write: no record becomes approved, gains or changes a stamp, or stays approved after its content changed, unless the person named it in that one action (one record, or exactly the records the Menu's Sign off all list showed, bound by plan base).
- Template placeholders need `--include-templates`, CLI only, never over MCP.
- A preview must be bound to the apply (`--base` over file bytes + chosen ids + approver).

## Files and paths
- Resolve with `realpathSync.native` once, use that path for read, parse, undo and write. Case-fold compares on macOS.
- Open with `O_RDONLY|O_NONBLOCK|O_NOFOLLOW`, then `fstat`: regular file, `nlink === 1`, dev/ino match. Never `openSync` before `stat` (FIFOs hang the process).
- Deny list on EVERY path segment above and below the root: `deniedSegment` and `inSystemSecrets` in `src/cite-shape.ts`. Refuse `$HOME`, its parents and `/` as a root.
- Writes are temp file in the same folder (O_EXCL) then rename, with dev/ino/size/mtime rechecked. Pass `expect` to `writeWithUndo`.
- Error text never contains an absolute path or an OS error under MCP.

## Output and shell
- Never print text derived from a doc (title, id, file name) into a line meant to be executed. Quote every word with `shellWord`; machine-readable output is one line on stdout, everything else on stderr.
- Values pasted into HTML or CSS: allow-list the shape (colour, length, font list), never raw strings.

## Process
- Red first: write the failing test, watch it fail, then fix. Record that you did.
- Run `npm test` yourself; re-run any failure alone before calling it a flake. Machine load makes timing tests time out.
- Keep `grep -c "rolldown/binding" package-lock.json` at 48. `npm ci`, never `npm install`.
- Report first line: done/not done per item, SHA, test count, anything cut.
