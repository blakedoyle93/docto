// Schema record: the parser (marks, was:, limits, line numbers, hostile text), the derived Before and After, the summary
// line, the record in a doc (migration cite, approval wall), the HTML (marks read without colour, Before/After and ERD
// panels, escaping), lint, the add op and search/teaser text. Written before the code: each group failed first.
import { describe, it, expect } from "vitest";
import { parseSchema, schemaView, schemaSummary, SCHEMA_LIMITS, type Schema } from "../src/schema.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { runOp } from "../src/edit.js";
import { passagesOf } from "../src/library.js";
import { teaserHtml, recordWords } from "../src/reader.js";
import { plainMsg } from "../src/records.js";
import { checkCites, repoResolver } from "../src/cite.js";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ok = (s: string): Schema => {
  const r = parseSchema(s);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.schema;
};
const errs = (s: string) => {
  const r = parseSchema(s);
  return r.ok ? [] : r.errors.map((e) => `${e.line}: ${e.message}`);
};

const SRC = `+ table refunds
  + id uuid pk
  + order_id uuid fk -> orders.id not null
  + amount_cents int not null default 0
table orders
  id uuid pk
  ~ total int not null was: bigint
  ~ status text not null default 'open' was: text null
  - legacy_flag bool null
  customer_id uuid fk -> customers.id
- table customers_old
  id uuid pk
table customers
  id uuid pk
`;

describe("parseSchema", () => {
  it("reads tables, columns, keys, nulls, defaults and marks", () => {
    const s = ok(SRC);
    expect(s.tables.map((t) => `${t.mark || "="}${t.name}`)).toEqual(["+refunds", "=orders", "-customers_old", "=customers"]);
    const refunds = s.tables[0]!;
    expect(refunds.cols.map((c) => c.name)).toEqual(["id", "order_id", "amount_cents"]);
    expect(refunds.cols[0]).toMatchObject({ type: "uuid", pk: true });
    expect(refunds.cols[1]).toMatchObject({ fk: { table: "orders", col: "id" }, nulls: "not null" });
    expect(refunds.cols[2]).toMatchObject({ default: "0", nulls: "not null" });
    const orders = s.tables[1]!;
    expect(orders.cols.map((c) => c.mark)).toEqual(["", "~", "~", "-", ""]);
    expect(orders.cols[2]!.default).toBe("'open'");
  });
  it("a was: of one type keeps the rest of the line; a longer was: is the whole old definition", () => {
    const s = ok(SRC);
    const [total, status] = [s.tables[1]!.cols[1]!, s.tables[1]!.cols[2]!];
    expect(total.was).toMatchObject({ type: "bigint", nulls: "not null" });
    expect(status.was).toMatchObject({ type: "text", nulls: "null" });
    expect(status.was!.default).toBeUndefined();
  });
  it("a column in an added table is added and in a removed table is removed, whatever it says", () => {
    const s = ok(SRC);
    expect(s.tables[0]!.cols.every((c) => c.mark === "+")).toBe(true);
    expect(s.tables[2]!.cols.every((c) => c.mark === "-")).toBe(true);
  });
  it("skips blank lines and # comments, accepts CRLF, tabs and a quoted default with spaces", () => {
    const s = ok("# note\r\n\r\ntable a\r\n\tid int pk\r\n\tname text default 'a b c'\r\n");
    expect(s.tables[0]!.cols[1]!.default).toBe("'a b c'");
    expect(s.tables[0]!.cols[1]!.line).toBe(5);
  });
  it("accepts types with a size and an array mark", () => {
    const s = ok("table a\n  n numeric(10,2)\n  v varchar(255)\n  tags text[]");
    expect(s.tables[0]!.cols.map((c) => c.type)).toEqual(["numeric(10,2)", "varchar(255)", "text[]"]);
  });
  it("says what is wrong and on which line", () => {
    expect(errs("id int pk")).toEqual(["1: a column comes before any table: start with \"table NAME\""]);
    expect(errs("table a\n  id int\n  id2")).toEqual(["3: a column is \"name type\": add a type after id2"]);
    expect(errs("table a\n  ~ x int")).toEqual(["2: a ~ column needs was: with the old definition, like \"~ x int was: text\""]);
    expect(errs("table a\n  + x int was: text")).toEqual(["2: was: belongs on a ~ column"]);
    expect(errs("table a\n  x int fk orders.id")).toEqual(["2: fk needs -> table.col, like \"fk -> orders.id\""]);
    expect(errs("table a\n  x int nope")).toEqual(['2: "nope" is not known here (pk, fk -> table.col, null, not null, default VALUE, was: ...)']);
    expect(errs("table a\n  x int default")).toEqual(["2: default needs a value"]);
    expect(errs("table a\n  x int default 'open")).toEqual(["2: the quote in the default is not closed"]);
    expect(errs("table a\n+x int")).toEqual(["2: put a space after the mark: \"+ x int\""]);
    expect(errs("table a\ntable a")).toEqual(["2: table a is written twice"]);
    expect(errs("table 9a")).toEqual(["1: \"9a\" is not a table name (letters, digits, _ and $, not starting with a digit)"]);
    expect(errs("+ table a\n  - x int")).toEqual(["2: a column of an added table is added: leave off the - (or move the table out of +)"]);
    expect(errs("table a\n  x int not")).toEqual(['2: "not" must be followed by null']);
    expect(errs("")).toEqual(["1: no tables, start with \"table NAME\""]);
  });
  it("keeps going after an error so one run reports every line", () => {
    expect(errs("table a\n  x\n  y int bad\n  z int pk").length).toBe(2);
  });
  it("refuses control, direction and invisible characters, naming the line", () => {
    for (const ch of ["\u0000", "\u001b", "\u0085", "\u202e", "\u2066", "\u200b", "\ufeff", "\u2028", "\u2029"]) {
      const e = errs(`table a\n  x int default 'a${ch}b'`);
      expect(e.length, JSON.stringify(ch)).toBe(1);
      expect(e[0]).toMatch(/^2: .*control|^2: .*hidden/);
    }
  });
  it("holds the limits: tables, columns per table, line length, total size", () => {
    const L = SCHEMA_LIMITS;
    const tables = (n: number) => Array.from({ length: n }, (_, i) => `table t${i}\n  id int pk`).join("\n");
    expect(errs(tables(L.tables)).length).toBe(0);
    expect(errs(tables(L.tables + 1))).toEqual([`1: ${L.tables + 1} tables, the limit is ${L.tables}`]);
    const cols = (n: number) => "table a\n" + Array.from({ length: n }, (_, i) => `  c${i} int`).join("\n");
    expect(errs(cols(L.columns)).length).toBe(0);
    expect(errs(cols(L.columns + 1))).toEqual([`1: table a has ${L.columns + 1} columns, the limit is ${L.columns}`]);
    expect(errs(`table a\n  x text default '${"y".repeat(L.line)}'`)).toEqual([`2: this line is ${L.line + 19} characters, the limit is ${L.line}: split it`]);
    const big = Array.from({ length: 400 }, (_, i) => `table t${i}\n  ${"c".repeat(60)} int default '${"v".repeat(80)}'`).join("\n");
    expect(errs(big)[0]).toMatch(/^1: the schema is .* characters, the limit is 40,960/);
  });
  it("is linear: a 1 MB line, 80,000 repeats of every line break, a deep indent", () => {
    const t = (s: string) => { const a = performance.now(); parseSchema(s); return performance.now() - a; };
    expect(t("table a\n  x int " + "x".repeat(1_000_000))).toBeLessThan(500);
    for (const nl of ["\n", "\r", "\r\n", "\u2028", "\u2029", " ", "\t"]) expect(t(nl.repeat(80_000)), JSON.stringify(nl)).toBeLessThan(2000);
    expect(t("table a\n" + " ".repeat(30_000) + "x int")).toBeLessThan(500);
    expect(t(("table a\n  x int default '" + "'".repeat(150) + "\n").repeat(150))).toBeLessThan(500);
    expect(t(("+ ").repeat(20_000))).toBeLessThan(500);
  });
});

describe("schemaView and schemaSummary", () => {
  const s = ok(SRC);
  it("Before drops what was added and shows what was written before; After drops what was removed", () => {
    const before = schemaView(s, "before");
    const after = schemaView(s, "after");
    expect(before.map((t) => t.name)).toEqual(["orders", "customers_old", "customers"]);
    expect(after.map((t) => t.name)).toEqual(["refunds", "orders", "customers"]);
    expect(before[0]!.cols.map((c) => `${c.name}:${c.type}`)).toEqual(["id:uuid", "total:bigint", "status:text", "legacy_flag:bool", "customer_id:uuid"]);
    expect(after[1]!.cols.map((c) => `${c.name}:${c.type}`)).toEqual(["id:uuid", "total:int", "status:text", "customer_id:uuid"]);
    expect(before[0]!.cols[2]!.nulls).toBe("null");
    expect(after[1]!.cols[2]!.default).toBe("'open'");
  });
  it("counts what changed in words", () => {
    expect(schemaSummary(s)).toBe("1 table changed, 1 table added, 1 table removed, 1 column removed, 2 columns changed");
    expect(schemaSummary(ok("table a\n  x int\ntable b\n  y int"))).toBe("2 tables, 2 columns, no changes marked");
    expect(schemaSummary(ok("table a\n  + x int\n  + y int\n  + z int\n  - w int\ntable b\n  ~ q int was: text"))).toBe("2 tables changed, 3 columns added, 1 column removed, 1 column changed");
  });
});

const doc = (rec: string, extra = "") => `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${rec}\n${extra}`;
const rec = (src: string, attrs = "") => `:::schema{id=sc1 section=s caption="Orders and refunds"${attrs}}\n\`\`\`schema\n${src}\n\`\`\`\n:::\n`;

describe("a schema record in a doc", () => {
  it("parses, keeps the source, and puts parse errors on the real line of the fence", () => {
    const d = parseDoc(doc(rec(SRC)), "a.md");
    expect(d.errors).toEqual([]);
    const r = d.doc.records[0]!;
    expect(r.type).toBe("schema");
    expect(r.schema?.tables.length).toBe(4);
    expect(r.schemaSource?.trim()).toBe(SRC.trim());
    const bad = parseDoc(doc(rec("table a\n  x int\n  y")), "a.md");
    expect(bad.errors.map((e) => `${e.line}: ${e.message}`)).toEqual(["12: sc1: a column is \"name type\": add a type after y"]);
  });
  it("needs a caption and a schema fence", () => {
    expect(parseDoc(doc(":::schema{id=a section=s}\n```schema\ntable a\n  x int\n```\n:::\n"), "a.md").errors.map((e) => e.message)).toEqual(['a: schema needs a "caption" (used as alt text)']);
    expect(parseDoc(doc(':::schema{id=a section=s caption=c}\ntext\n:::\n'), "a.md").errors.map((e) => e.message)).toEqual(["a: schema needs a fenced ```schema block"]);
  });
  it("a bad migration cite is a lint warning, a good one is not", () => {
    const w = (m: string) => lintDoc(parseDoc(doc(rec("table a\n  x int", ` migration="${m}"`), "", ), "a.md").doc).map((x) => x.rule);
    expect(w("repo:db/m.sql#L1-L4")).toContain("cite-unmapped-repo");
    expect(w("repo:db/m.sql#L9-L2")).toContain("cite-bad-shape");
  });
  it("is a normal record: the parser's default is untouched and the add op writes status=pending", () => {
    const src = doc("");
    const res = runOp(src, "a.md", "add-schema", { section: "s", caption: "Orders", source: "table a\\n  id int pk" }, {});
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.source).toMatch(/:::schema\{[^}]*status=pending/);
      const d = parseDoc(res.source, "a.md");
      expect(d.errors).toEqual([]);
      expect(d.doc.records[0]!.status).toBe("pending");
    }
  });
  it("the add op refuses a bad source with the parser's line numbers and a migration that is not a quoted value", () => {
    const res = runOp(doc(""), "a.md", "add-schema", { section: "s", caption: "x", source: "table a\\n  id" }, {});
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.join(" ")).toMatch(/schema: line 2: a column is "name type"/);
    const m = runOp(doc(""), "a.md", "add-schema", { section: "s", caption: "x", source: "table a\\n  id int", migration: 'a"b' }, {});
    expect(m.ok).toBe(false);
    const good = runOp(doc(""), "a.md", "add-schema", { section: "s", caption: "x", source: "table a\\n  id int", migration: "repo:db/m.sql#L1-L4" }, {});
    expect(good.ok).toBe(true);
    if (good.ok) expect(parseDoc(good.source, "a.md").doc.records[0]!.extra.migration).toBe("repo:db/m.sql#L1-L4");
  });
  it("set source= replaces the fence and re-checks it; a change drops an approval", () => {
    const src = doc(rec("table a\n  x int", " status=approved"));
    const bad = runOp(src, "a.md", "set", { id: "sc1", key: "source", value: "table a\\n  x" }, {});
    expect(bad.ok).toBe(false);
    const good = runOp(src, "a.md", "set", { id: "sc1", key: "source", value: "table a\\n  x bigint" }, {});
    expect(good.ok).toBe(true);
    if (good.ok) {
      const r = parseDoc(good.source, "a.md").doc.records[0]!;
      expect(r.schemaSource).toBe("table a\n  x bigint");
      expect(r.status).not.toBe("approved");
    }
  });
});

describe("lint (docto check)", () => {
  const lint = (body: string, more = "") => lintDoc(parseDoc(doc(rec(body), more), "a.md").doc).filter((w) => w.rule.startsWith("schema-")).map((w) => `${w.rule} ${w.message}`);
  it("an fk to a table or column nobody defines", () => {
    expect(lint("table a\n  b_id int fk -> b.id")).toEqual([expect.stringMatching(/^schema-fk-unknown sc1: a\.b_id points at b\.id, but no table b/)]);
    expect(lint("table a\n  b_id int fk -> b.nope\ntable b\n  id int pk")).toEqual([expect.stringMatching(/^schema-fk-unknown .*b\.nope.*table b has no column nope/)]);
    expect(lint("table a\n  b_id int fk -> b.id\ntable b\n  id int pk")).toEqual([]);
  });
  it("an fk to a table another schema record in the doc defines is fine", () => {
    const other = `:::schema{id=sc2 section=s caption=other}\n\`\`\`schema\ntable b\n  id int pk\n\`\`\`\n:::\n`;
    expect(lint("table a\n  b_id int fk -> b.id", other)).toEqual([]);
  });
  it("a column written twice in one table", () => {
    expect(lint("table a\n  x int\n  y int\n  x text")).toEqual([expect.stringMatching(/^schema-column-duplicate sc1: table a has a column x twice/)]);
  });
  it("a removed column or table that a remaining fk still points at", () => {
    expect(lint("table a\n  b_id int fk -> b.id\ntable b\n  - id int pk\n  code text")).toEqual([expect.stringMatching(/^schema-fk-removed .*a\.b_id still points at b\.id, which this change removes/)]);
    expect(lint("table a\n  b_id int fk -> b.id\n- table b\n  id int pk")).toEqual([expect.stringMatching(/^schema-fk-removed .*b\.id/)]);
    // The pointing column goes too: no problem.
    expect(lint("table a\n  - b_id int fk -> b.id\ntable b\n  - id int pk\n  code text")).toEqual([]);
  });
});

describe("rendering", () => {
  const page = (src: string, attrs = "") => renderLens(parseDoc(doc(rec(src, attrs)), "a.md").doc, "eng");
  const html = page(SRC);
  it("starts with the summary line", () => {
    expect(html.indexOf("1 table changed, 1 table added, 1 table removed")).toBeGreaterThan(-1);
    expect(html.indexOf("sch-sum")).toBeLessThan(html.indexOf("<table"));
  });
  it("marks read without colour: a symbol and a word, and a removed name struck through with its word", () => {
    const changes = /<div class="sch-p"[^>]*data-state="changes" data-view="tables"[\s\S]*?(?=<div class="sch-p"|<\/figure>)/.exec(html)![0];
    expect(changes).toMatch(/<span class="sch-sym" aria-hidden="true">\+<\/span> added/);
    expect(changes).toMatch(/<span class="sch-sym" aria-hidden="true">~<\/span> changed/);
    expect(changes).toMatch(/<span class="sch-sym" aria-hidden="true">-<\/span> removed/);
    expect(changes).toMatch(/<s class="sch-gone">legacy_flag<\/s>/);
    expect(changes).toMatch(/was: <code class="sch-was">bigint<\/code>/);
    expect(changes).toMatch(/<th scope="col">Change<\/th>/);
  });
  it("has Before, After and Changes panels, tables and ERD, and a switch that is hidden until the script runs", () => {
    for (const st of ["changes", "before", "after"]) for (const v of ["tables", "erd"]) expect(html).toContain(`data-state="${st}" data-view="${v}"`);
    expect(html).toMatch(/<div class="sch-ctl"[^>]*>[\s\S]*aria-pressed="true"[^>]*>Changes<[\s\S]*>Before<[\s\S]*>After</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>ERD</);
  });
  it("a schema with no marks has no Before or After and still has an ERD", () => {
    const h = page("table a\n  id int pk\ntable b\n  a_id int fk -> a.id");
    expect(h).not.toContain(">Before<");
    expect(h).toContain("data-view=\"erd\"");
    expect(h).toContain("2 tables, 2 columns, no changes marked");
  });
  it("the ERD has a focusable box per table and an edge per fk, a title on each, and no raw text outside attributes", () => {
    const erd = /<svg class="sch-svg"[\s\S]*?<\/svg>/.exec(html)![0];
    expect((erd.match(/class="sch-box[ "]/g) ?? []).length).toBe(4);
    expect((erd.match(/tabindex="0"/g) ?? []).length).toBe(4);
    // An edge is a part a reader can comment on now, so it carries its own name too; the title is unchanged.
    expect(erd).toMatch(/<g class="sch-edge[^"]*" data-from="refunds" data-to="orders"[^>]*><title>refunds\.order_id references orders\.id<\/title>/);
    expect(erd).toMatch(/aria-label="Table refunds, added, 3 columns"/);
  });
  it("escapes everything: names, defaults and the caption", () => {
    const h = page(`table a\n  x text default '<img src=x onerror=1>'\n  y text default "\\"><script>1</script>"`, ` migration="https://example.com/m?<b>"`);
    expect(h).not.toMatch(/<img src=x/);
    expect(h).not.toMatch(/<script>1<\/script>/);
    expect(h).toContain("&lt;img src=x onerror=1&gt;");
  });
  it("shows the migration like an evidence source: a repo citation as words, a link only for https", () => {
    const h = page("table a\n  x int", ` migration="repo:db/m.sql#L10-L24"`);
    expect(h).toMatch(/Migration<\/span>.*class="ev-src-p"/s);
    expect(h).toContain("db/m.sql");
  });
  it("renders in every lens and in the whole-page build, with the stylesheet and the script", () => {
    const d = parseDoc(doc(rec(SRC)), "a.md").doc;
    const full = renderDoc(d);
    expect(full).toContain(".sch-sum");
    expect(full).toContain("sch-ctl");
    for (const l of ["po", "eng", "vis"] as const) expect(renderLens(d, l)).toContain('class="sch"');
  });
  it("names the status as any record does: a pending schema says Not approved yet on the author's page (to a screen reader), nothing on a reader's (U2b)", () => {
    const d = parseDoc(doc(rec(SRC, " status=pending")), "a.md").doc;
    expect(/id="rec-sc1"[\s\S]*?<\/summary>/.exec(renderDoc(d, { token: "t", base: "b" }))![0]).toContain('<span class="status status-pending vh">Not approved yet</span>');
    expect(page(SRC, " status=pending")).not.toMatch(/status-pending/);
  });
});

describe("search, teaser and word counts carry words, not markup", () => {
  const d = parseDoc(doc(rec(SRC)), "a.md").doc;
  it("search finds table, column and type names and no fence or mark characters", () => {
    const text = passagesOf(d, { tags: [] }).map((p) => p.text).join(" | ");
    expect(text).toContain("refunds");
    expect(text).toContain("amount_cents");
    expect(text).toContain("bigint");
    expect(text).not.toMatch(/```|->|~ total|\+ table/);
  });
  it("the teaser and the read time are the caption, not the source", () => {
    expect(recordWords(d.records[0]!)).toBe(3);
    expect(teaserHtml(d.records[0]!)).not.toMatch(/table refunds/);
  });
});

describe("cite-check resolves a schema's migration like an evidence src", () => {
  it("reports ok and out-of-range", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-schema-"));
    mkdirSync(join(dir, "r", "db"), { recursive: true });
    writeFileSync(join(dir, "r", "db", "m.sql"), "a\nb\nc\nd\n");
    const mk = (m: string) => parseDoc(doc(rec("table a\n  x int", ` migration="${m}"`)), join(dir, "d.md")).doc;
    const res = (m: string) => checkCites({ ...mk(m), repos: { r: "r" } }, repoResolver({ map: { r: "r" }, baseDir: dir, confine: [dir] })).results;
    expect(res("r:db/m.sql#L1-L3").map((x) => `${x.id} ${x.status}`)).toEqual(["sc1 unrecorded"]);
    expect(res("r:db/m.sql#L1-L9").map((x) => x.status)).toEqual(["out-of-range"]);
    expect(res("r:db/missing.sql#L1").map((x) => x.status)).toEqual(["missing"]);
  });
});

describe("hostile source reaching the page", () => {
  it("a message with control characters never prints raw", () => {
    const r = parseSchema("table a\n  x int default 'a\u001b[31mb'");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(plainMsg(r.errors[0]!.message)).not.toMatch(/\u001b/);
  });
});

describe("critic round 1", () => {
  const withMig = doc(rec("table a\n  x int", ' migration="repo:db/m.sql#L1-L2"'));
  it("set migration= makes the checks add schema makes", () => {
    for (const bad of ["app:db/‮lqs.sql", "app:db/\u001b[31m.sql", "javascript:alert(1)", "app:db/؜.sql"]) {
      const r = runOp(withMig, "a.md", "set", { id: "sc1", key: "migration", value: bad }, {});
      expect(r.ok, JSON.stringify(bad)).toBe(false);
    }
    expect(runOp(withMig, "a.md", "set", { id: "sc1", key: "migration", value: "repo:db/n.sql#L1-L2" }, {}).ok).toBe(true);
    const add = runOp(doc(""), "a.md", "add-schema", { section: "s", caption: "x", source: "table a\\n  id int", migration: "app:db/‮lqs.sql" }, {});
    expect(add.ok).toBe(false);
  });
  it("a local-path migration is linted like an evidence src", () => {
    const w = lintDoc(parseDoc(doc(rec("table a\n  x int", ' migration="/Users/someone/secret/db.sql"')), "a.md").doc).map((x) => x.rule);
    expect(w).toContain("local-path-in-src");
  });
  it("an explicit - in any record wins over an unmarked column in another", () => {
    const other = `:::schema{id=sc2 section=s caption=o}\n\`\`\`schema\ntable b\n  id int pk\n\`\`\`\n:::\n`;
    const w = lintDoc(parseDoc(doc(rec("table a\n  b_id int fk -> b.id\ntable b\n  - id int pk"), other), "a.md").doc).map((x) => x.rule);
    expect(w).toContain("schema-fk-removed");
  });
  it("the ERD says FK self on a self-referencing column, never drops it", () => {
    const h = renderLens(parseDoc(doc(rec("table a\n  id int pk\n  parent_id int fk -> a.id")), "a.md").doc, "eng");
    expect(h).toContain("parent_id int FK self");
  });
  it("quoted defaults refuse U+061C, tag characters, U+115F and U+3164", () => {
    for (const ch of ["؜", "\u{e0041}", "ᅟ", "ㅤ"]) expect(errs(`table a\n  x int default 'a${ch}b'`).length, JSON.stringify(ch)).toBe(1);
  });
  it("an added table says so once, not on every row", () => {
    const h = renderLens(parseDoc(doc(rec("+ table a\n  + id int pk\n  + n int\ntable b\n  ~ q int was: text")), "a.md").doc, "eng");
    const a = /<div class="md-table sch-reg"[^>]*aria-label="a columns, changes"[\s\S]*?<\/table>/.exec(h)![0];
    expect(a).toContain("+</span> added");
    expect((a.match(/ added/g) ?? []).length).toBe(1);
    expect(a).not.toContain("<th scope=\"col\">Change</th>");
  });
  it("the labels are sentence case, not upper-cased by CSS", async () => {
    const { SCHEMA_CSS } = await import("../src/schema-view.js");
    expect(/\.sch-(k|ph)\{[^}]*text-transform:uppercase/.test(SCHEMA_CSS)).toBe(false);
  });
  it("forced colours: only the mark cells get the bar", async () => {
    const { SCHEMA_CSS } = await import("../src/schema-view.js");
    expect(SCHEMA_CSS).not.toMatch(/forced-colors:active\)\{[^\n]*\.sch-t \.sch-m\{border-left-color/);
  });
});
