// Schema parser: a small fenced subset for database tables and the changes to them. Pure: source text in, a typed model
// or line-numbered errors out. Nothing is executed and nothing is looked up; drawing lives in schema-view.ts.
//
//   + table refunds                      table marks: + added, - removed, ~ changed (no mark: as it was and is)
//     + id uuid pk                       column: [mark] name type then any of
//     + order_id uuid fk -> orders.id not null        pk | fk -> table.col | null | not null | default VALUE | was: OLD
//   table orders
//     ~ total int not null was: bigint   a ~ column says what it was; one word is a type, the rest of the line kept
//     - legacy_flag bool                 a - column is written as it was
//
// Every scan is one pass over a line that has already been held to a length limit, and the whole source is held to a
// size limit first, so the work is bounded whatever the text is (no backtracking pattern on user text).

export type Mark = "+" | "-" | "~" | "";
export type Nulls = "null" | "not null";
export interface SchemaFk { table: string; col: string }
/** What a column is at one moment: its type and the words after it. */
export interface ColDef { type: string; pk: boolean; fk?: SchemaFk; nulls?: Nulls; default?: string }
export interface SchemaCol extends ColDef {
  name: string;
  /** What the author marked, or what the table's mark makes it (every column of an added table is added). */
  mark: Mark;
  /** A ~ column only: the definition before. */
  was?: ColDef;
  /** 1-based line in the doc file (the fence's own line numbers plus the base the caller gave). */
  line: number;
}
export interface SchemaTable { name: string; mark: Mark; cols: SchemaCol[]; line: number }
export interface Schema { tables: SchemaTable[]; /** Any mark anywhere. */ changed: boolean }
export interface SchemaError { line: number; message: string }
export type SchemaResult = { ok: true; schema: Schema } | { ok: false; errors: SchemaError[] };

export const SCHEMA_LIMITS = { tables: 40, columns: 60, line: 200, chars: 40 * 1024 } as const;
const NAME_MAX = 64;
const TYPE_MAX = 40;
const DEFAULT_MAX = 80;
const ERRORS_MAX = 30;
const n = (x: number) => x.toLocaleString("en-US");

const isWord = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_" || c === "$";
const isDigit = (c: string): boolean => c >= "0" && c <= "9";
/** letters, digits, _ and $, not starting with a digit. One pass. */
function isName(s: string, max = NAME_MAX): boolean {
  if (s.length === 0 || s.length > max || isDigit(s[0] as string)) return false;
  for (let i = 0; i < s.length; i++) if (!isWord(s[i] as string)) return false;
  return true;
}
/** name, an optional (size) of digits and one comma, an optional [] : varchar(255), numeric(10,2), text[]. */
function isType(s: string): boolean {
  if (s.length > TYPE_MAX) return false;
  let end = s.length;
  if (s.endsWith("[]")) end -= 2;
  const open = s.indexOf("(");
  let head = s.slice(0, end);
  if (open >= 0) {
    if (s[end - 1] !== ")") return false;
    const inner = s.slice(open + 1, end - 1);
    if (inner.length === 0 || inner.length > 9) return false;
    let commas = 0;
    for (const ch of inner) { if (ch === ",") commas++; else if (!isDigit(ch)) return false; }
    if (commas > 1 || inner[0] === "," || inner[inner.length - 1] === ",") return false;
    head = s.slice(0, open);
  }
  return isName(head, 32);
}

/** Control, direction, zero-width and line-separator characters: never stored, so never echoed. A tab is allowed. */
export function hiddenChar(line: string): boolean {
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if ((c < 32 && c !== 9) || (c >= 127 && c <= 159) || c === 0xad || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2064) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff || c === 0x180e || c === 0x061c || c === 0x115f || c === 0x3164 || (c === 0xdb40 && line.charCodeAt(i + 1) >= 0xdc00 && line.charCodeAt(i + 1) <= 0xdc7f)) return true;
  }
  return false;
}

class LineError extends Error {}
const fail = (m: string): never => { throw new LineError(m); };
const sp = (c: string | undefined): boolean => c === " " || c === "\t";

/** The next word of a line from `i` (spaces and tabs skipped), and where it ends. A quoted word runs to its closing quote. */
function word(s: string, i: number): { w: string; end: number } | null {
  while (i < s.length && sp(s[i])) i++;
  if (i >= s.length) return null;
  let j = i;
  while (j < s.length && !sp(s[j])) j++;
  return { w: s.slice(i, j), end: j };
}

const KNOWN = "pk, fk -> table.col, null, not null, default VALUE, was: ...";

/** The tokens after a column's type. `bare` is true when there were none. */
function readDef(s: string, from: number, type: string, allowWas: boolean): { def: ColDef; was?: { text: string; at: number }; bare: boolean } {
  const def: ColDef = { type, pk: false };
  let at = from;
  let bare = true;
  for (;;) {
    const t = word(s, at);
    if (!t) break;
    bare = false;
    at = t.end;
    if (t.w === "pk") def.pk = true;
    else if (t.w === "null") def.nulls = "null";
    else if (t.w === "not") {
      const nx = word(s, at);
      if (!nx || nx.w !== "null") fail(`"not" must be followed by null`);
      at = (nx as { end: number }).end;
      def.nulls = "not null";
    } else if (t.w === "fk") {
      const arrow = word(s, at);
      const target = arrow && arrow.w === "->" ? word(s, arrow.end) : null;
      if (!arrow || arrow.w !== "->" || !target) return fail(`fk needs -> table.col, like "fk -> orders.id"`);
      const dot = target.w.indexOf(".");
      const tb = dot < 0 ? "" : target.w.slice(0, dot);
      const cl = dot < 0 ? "" : target.w.slice(dot + 1);
      if (!isName(tb) || !isName(cl)) fail(`fk -> ${target.w.slice(0, 40)} is not table.col (letters, digits and _ on each side of one dot)`);
      def.fk = { table: tb, col: cl };
      at = target.end;
    } else if (t.w === "default") {
      let i = at;
      while (i < s.length && sp(s[i])) i++;
      if (i >= s.length) fail("default needs a value");
      let value: string;
      const q = s[i] as string;
      if (q === "'" || q === '"') {
        const close = s.indexOf(q, i + 1);
        if (close < 0) return fail("the quote in the default is not closed");
        value = s.slice(i, close + 1);
        at = close + 1;
        if (at < s.length && !sp(s[at])) fail("put a space after the closing quote of the default");
      } else {
        let j = i;
        while (j < s.length && !sp(s[j])) j++;
        value = s.slice(i, j);
        at = j;
      }
      if (value.length > DEFAULT_MAX) fail(`the default is longer than ${DEFAULT_MAX} characters`);
      def.default = value;
    } else if (t.w === "was:") {
      if (!allowWas) fail("was: cannot be repeated inside was:");
      const rest = s.slice(at).trim();
      if (!rest) fail("was: needs the old type, like \"was: text\"");
      return { def, was: { text: rest, at }, bare: false };
    } else if (t.w.startsWith("was:")) fail(`put a space after was: (was: ${t.w.slice(4, 24)})`);
    else fail(`"${t.w.slice(0, 24)}" is not known here (${KNOWN})`);
  }
  return { def, bare };
}

/** `base` is added to every line number: pass the line of the opening fence so errors and lint point into the doc file. */
export function parseSchema(src: string, base = 0): SchemaResult {
  const L = SCHEMA_LIMITS;
  if (src.length > L.chars) return { ok: false, errors: [{ line: base + 1, message: `the schema is ${n(src.length)} characters, the limit is ${n(L.chars)}` }] };
  const errors: SchemaError[] = [];
  const tables: SchemaTable[] = [];
  const seen = new Set<string>();
  let cur: SchemaTable | undefined;
  let changed = false;
  let lineNo = 0;
  let start = 0;
  const err = (line: number, message: string) => { if (errors.length < ERRORS_MAX) errors.push({ line: base + line, message }); };
  for (;;) {
    const nl = src.indexOf("\n", start);
    const end = nl < 0 ? src.length : nl;
    lineNo++;
    if (end - start > L.line + 1) {
      // One long line stops the run: nothing else on it is read, and the work stays one pass over the text.
      err(lineNo, `this line is ${n(end - start)} characters, the limit is ${L.line}: split it`);
      return { ok: false, errors };
    }
    let raw = src.slice(start, end);
    if (raw.endsWith("\r")) raw = raw.slice(0, -1);
    start = end + 1;
    const stop = nl < 0;
    if (raw.length > L.line) { err(lineNo, `this line is ${n(raw.length)} characters, the limit is ${L.line}: split it`); if (stop) break; continue; }
    if (hiddenChar(raw)) { err(lineNo, "this line has a control, direction or hidden character, which a schema never holds"); if (stop) break; continue; }
    const line = raw.trim();
    if (line === "" || line[0] === "#") { if (stop) break; continue; }
    try {
      let mark: Mark = "";
      let rest = line;
      if (line[0] === "+" || line[0] === "-" || line[0] === "~") {
        mark = line[0] as Mark;
        if (line.length === 1) fail(`a mark needs a table or a column after it`);
        if (!sp(line[1])) fail(`put a space after the mark: "${mark} ${line.slice(1, 60)}"`);
        rest = line.slice(1).trim();
      }
      const first = word(rest, 0) as { w: string; end: number };
      if (first.w === "table") {
        const nm = word(rest, first.end);
        if (!nm) return fail("table needs a name, like \"table orders\"");
        if (!isName(nm.w)) fail(`"${nm.w.slice(0, 40)}" is not a table name (letters, digits, _ and $, not starting with a digit)`);
        const extra = word(rest, nm.end);
        if (extra) fail(`unexpected "${extra.w.slice(0, 24)}" after the table name`);
        if (seen.has(nm.w)) fail(`table ${nm.w} is written twice`);
        seen.add(nm.w);
        cur = { name: nm.w, mark, cols: [], line: base + lineNo };
        tables.push(cur);
        if (mark) changed = true;
        if (stop) break;
        continue;
      }
      if (!cur) fail(`a column comes before any table: start with "table NAME"`);
      const table = cur as SchemaTable;
      if (!isName(first.w)) fail(`"${first.w.slice(0, 40)}" is not a column name (letters, digits, _ and $, not starting with a digit)`);
      const ty = word(rest, first.end);
      if (!ty) fail(`a column is "name type": add a type after ${first.w}`);
      const typeWord = (ty as { w: string; end: number });
      if (!isType(typeWord.w)) fail(`"${typeWord.w.slice(0, 40)}" is not a type (a word like int or text, with an optional size like varchar(255) or [] after it)`);
      const parsed = readDef(rest, typeWord.end, typeWord.w, true);
      const eff: Mark = table.mark === "+" ? "+" : table.mark === "-" ? "-" : mark;
      if ((table.mark === "+" || table.mark === "-") && mark !== "" && mark !== table.mark) fail(`a column of ${table.mark === "+" ? "an added" : "a removed"} table is ${table.mark === "+" ? "added" : "removed"}: leave off the ${mark} (or move the table out of ${table.mark})`);
      let was: ColDef | undefined;
      if (parsed.was) {
        if (mark !== "~") fail("was: belongs on a ~ column");
        const wt = word(parsed.was.text, 0) as { w: string; end: number };
        if (!isType(wt.w)) fail(`"${wt.w.slice(0, 40)}" after was: is not a type`);
        const old = readDef(parsed.was.text, wt.end, wt.w, false);
        // One word after was: names only the old type; the rest of the column is taken as it is now.
        was = old.bare ? { ...parsed.def, type: wt.w } : old.def;
      } else if (mark === "~") fail(`a ~ column needs was: with the old definition, like "~ ${first.w} ${typeWord.w} was: text"`);
      const col: SchemaCol = { name: first.w, mark: eff, ...parsed.def, ...(was ? { was } : {}), line: base + lineNo };
      table.cols.push(col);
      if (eff) changed = true;
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      err(lineNo, e.message);
    }
    if (stop) break;
  }
  if (tables.length > L.tables) err(1, `${tables.length} tables, the limit is ${L.tables}`);
  for (const t of tables) if (t.cols.length > L.columns) err(1, `table ${t.name} has ${t.cols.length} columns, the limit is ${L.columns}`);
  if (tables.length === 0 && !errors.length) err(1, `no tables, start with "table NAME"`);
  if (errors.length) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, schema: { tables, changed } };
}

export type SchemaState = "before" | "after";
export interface ViewCol extends ColDef { name: string; line: number }
export interface ViewTable { name: string; cols: ViewCol[] }

/** The tables as they were (before) or are (after): what was added is not in Before, what was removed is not in After, a ~ column is its was: definition in Before. */
export function schemaView(s: Schema, state: SchemaState): ViewTable[] {
  const out: ViewTable[] = [];
  for (const t of s.tables) {
    if (t.mark === (state === "before" ? "+" : "-")) continue;
    const cols: ViewCol[] = [];
    for (const c of t.cols) {
      if (c.mark === (state === "before" ? "+" : "-")) continue;
      const d: ColDef = state === "before" && c.was ? c.was : c;
      cols.push({ name: c.name, type: d.type, pk: d.pk, ...(d.fk ? { fk: d.fk } : {}), ...(d.nulls ? { nulls: d.nulls } : {}), ...(d.default !== undefined ? { default: d.default } : {}), line: c.line });
    }
    out.push({ name: t.name, cols });
  }
  return out;
}

export interface SchemaCounts { tables: number; columns: number; tAdded: number; tRemoved: number; tChanged: number; cAdded: number; cRemoved: number; cChanged: number }
export function schemaCounts(s: Schema): SchemaCounts {
  const c: SchemaCounts = { tables: s.tables.length, columns: 0, tAdded: 0, tRemoved: 0, tChanged: 0, cAdded: 0, cRemoved: 0, cChanged: 0 };
  for (const t of s.tables) {
    c.columns += t.cols.length;
    if (t.mark === "+") { c.tAdded++; continue; }
    if (t.mark === "-") { c.tRemoved++; continue; }
    let touched = t.mark === "~";
    for (const col of t.cols) {
      if (col.mark === "+") { c.cAdded++; touched = true; }
      else if (col.mark === "-") { c.cRemoved++; touched = true; }
      else if (col.mark === "~") { c.cChanged++; touched = true; }
    }
    if (touched) c.tChanged++;
  }
  return c;
}

const plural = (k: number, one: string): string => `${n(k)} ${one}${k === 1 ? "" : "s"}`;
/** The line above a schema, first thing a reader sees: "2 tables changed, 1 table added, 3 columns added, 1 column removed". */
export function schemaSummary(s: Schema): string {
  const c = schemaCounts(s);
  if (!s.changed) return `${plural(c.tables, "table")}, ${plural(c.columns, "column")}, no changes marked`;
  const parts: string[] = [];
  if (c.tChanged) parts.push(`${plural(c.tChanged, "table")} changed`);
  if (c.tAdded) parts.push(`${plural(c.tAdded, "table")} added`);
  if (c.tRemoved) parts.push(`${plural(c.tRemoved, "table")} removed`);
  if (c.cAdded) parts.push(`${plural(c.cAdded, "column")} added`);
  if (c.cRemoved) parts.push(`${plural(c.cRemoved, "column")} removed`);
  if (c.cChanged) parts.push(`${plural(c.cChanged, "column")} changed`);
  return parts.join(", ");
}

/** The words a column says after its type, for a search and a reading: "pk", "fk to orders.id", "not null", "default 0". */
export function colWords(c: ColDef): string[] {
  return [...(c.pk ? ["pk"] : []), ...(c.fk ? [`fk to ${c.fk.table}.${c.fk.col}`] : []), ...(c.nulls ? [c.nulls] : []), ...(c.default !== undefined ? [`default ${c.default}`] : [])];
}

/** Everything a search should find in a schema: table and column names, types, keys and what was. Never the marks or the fence. */
export function schemaText(s: Schema): string {
  const out: string[] = [];
  for (const t of s.tables) {
    out.push(t.name);
    for (const c of t.cols) {
      out.push(c.name, c.type, ...colWords(c));
      if (c.was) out.push(`was ${c.was.type}`, ...colWords(c.was));
    }
  }
  return out.join(" ");
}

export interface SchemaRef { id: string; line: number; schema: Schema }
export interface SchemaFinding { line: number; rule: "schema-fk-unknown" | "schema-column-duplicate" | "schema-fk-removed"; message: string }

/** What `docto check` says about the schema records of one doc. The tables of every schema record count as defined: a foreign key may point into another record. */
export function schemaFindings(refs: SchemaRef[]): SchemaFinding[] {
  const out: SchemaFinding[] = [];
  // table name -> column name -> still there (some record keeps it) ; a table or column with no record keeping it is removed.
  const alive = new Map<string, Map<string, boolean>>();
  const tableAlive = new Map<string, boolean>();
  for (const { schema } of refs) {
    for (const t of schema.tables) {
      const keeps = t.mark !== "-";
      // An explicit - in any record wins over a record that shows the table or column unmarked.
      tableAlive.set(t.name, (tableAlive.get(t.name) ?? true) && keeps);
      const cols = alive.get(t.name) ?? alive.set(t.name, new Map()).get(t.name)!;
      for (const c of t.cols) cols.set(c.name, (cols.get(c.name) ?? true) && keeps && c.mark !== "-");
    }
  }
  for (const { id, schema } of refs) {
    for (const t of schema.tables) {
      const names = new Set<string>();
      const said = new Set<string>();
      for (const c of t.cols) {
        if (names.has(c.name) && !said.has(c.name)) { said.add(c.name); out.push({ line: c.line, rule: "schema-column-duplicate", message: `${id}: table ${t.name} has a column ${c.name} twice: a rename is one - line and one + line with different names, a type change is one ~ line` }); }
        names.add(c.name);
      }
      if (t.mark === "-") continue;
      for (const c of t.cols) {
        if (c.mark === "-" || !c.fk) continue;
        const { table, col } = c.fk;
        const where = `${id}: ${t.name}.${c.name} points at ${table}.${col}`;
        if (!tableAlive.has(table)) out.push({ line: c.line, rule: "schema-fk-unknown", message: `${where}, but no table ${table} is defined in this doc: add it (a table you do not change needs only its key column) or fix the name` });
        else if (!tableAlive.get(table)) out.push({ line: c.line, rule: "schema-fk-removed", message: `${where}, but table ${table} is removed by this change: remove or repoint ${t.name}.${c.name} too` });
        else {
          const cols = alive.get(table)!;
          if (!cols.has(col)) out.push({ line: c.line, rule: "schema-fk-unknown", message: `${where}, but table ${table} has no column ${col}` });
          else if (!cols.get(col)) out.push({ line: c.line, rule: "schema-fk-removed", message: `${id}: ${t.name}.${c.name} still points at ${table}.${col}, which this change removes: remove or repoint ${t.name}.${c.name} too` });
        }
      }
    }
  }
  return out;
}
