# Schema and table changes

Back to the [README](../../README.md).

A `:::schema{id caption migration}` record shows database tables and what a change does to them, drawn at build time with no script needed. The body is one ```` ```schema ```` fence in a small subset of our own (nothing is executed, and it is not SQL):

```
+ table refunds
  + id uuid pk
  + order_id uuid fk -> orders.id not null
  + amount_cents int not null default 0
table orders
  id uuid pk
  ~ total int not null was: bigint
  - legacy_flag bool null
```

A table is `table NAME`, a column is `name type` then any of `pk`, `fk -> table.col`, `null`, `not null`, `default VALUE` (quote a value with spaces), `was: OLD`. A `+` mark means added, `-` removed, `~` changed; a `~` column must say `was:` (one word is the old type and the rest of the column is kept, a longer `was:` is the whole old definition). Every column of a `+` table is added and every column of a `-` table removed. `#` starts a comment line. Limits: 40 tables, 60 columns a table, 200 characters a line, 40 KB in all; a refusal names the line, and a line with a control, direction or hidden character is refused. Names are letters, digits, `_` and `$`; a column cannot be called `table`.

The reader sees, first, a summary line ("1 table changed, 1 table added, 1 column removed, 2 columns changed"), then a column table per table (name, type, keys, notes). A change reads without colour: a leading symbol and the word added, removed or changed, a removed name struck through, `was: bigint` in the notes; colour (brand navy for added, red for removed, ink for changed) only repeats it, and pink and amber stay reserved for decided and draft. Buttons switch between **Changes**, **Before** and **After** (the tables as they were and as they are), and between **Tables** and an **ERD** (tables as boxes, one arrow per foreign key, dotted for a removed one, bold for an added one; each box is a tab stop and its arrows light up). With no script, and in print, Changes, Before, After and the ERD are all shown one under another. A table wider than the page scrolls inside its own named region. `migration="repo:db/migrate/20261208_refunds.sql#L2-L14"` shows the migration under the summary like an evidence source, and `docto cite-check` resolves and hashes it like an evidence `src`.

`docto add schema doc.md --section S --caption C --source "..." [--migration REF]` (and the MCP `add_record` with `type: schema`) write a pending record; `set <id> source=...` replaces the fence with the same checks. `docto check` warns `schema-fk-unknown` (a foreign key to a table or column no schema record of the doc defines), `schema-column-duplicate` and `schema-fk-removed` (a column that stays still points at one this change removes). A worked example is `examples/schema-refunds.md`.
