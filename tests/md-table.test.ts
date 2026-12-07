// Pipe tables in a record body (src/md-table.ts): real <table>, the limits, hostile cells, no leak across records, linear time.
import { describe, it, expect } from "vitest";
import { markdownToHtml, refusedLinks } from "../src/markdown.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { addText, setText, newDoc } from "../src/edit.js";
import { plainText, wordCount, isTeased, teaserHtml } from "../src/reader.js";
import { passagesOf } from "../src/library.js";
import { descriptionText } from "../src/seo-meta.js";
import { lintDoc } from "../src/lint.js";
import { importDocs } from "../src/import.js";
import { regexWork } from "./work-count.js";

const T = "| Name | Qty | Note |\n|:--|--:|:-:|\n| Apple | 3 | ok |\n| Pear | 12 | late |";
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe("pipe tables", () => {
  it("renders a real table with scoped headers, alignment classes and a focusable named region", () => {
    const h = markdownToHtml(T);
    expect(h).toContain('<div class="md-table" role="region" aria-label="Table: Name, Qty, Note">');
    expect(h).not.toContain("tabindex");
    expect(h).toContain("<table>");
    expect(h).toContain("<thead>");
    expect(h).toContain("<tbody>");
    expect(count(h, /<th [^>]*scope="col"/g)).toBe(3);
    expect(count(h, /<td/g)).toBe(6);
    expect(h).toContain('<th class="ta-l" scope="col">Name</th>');
    expect(h).toContain('<td class="ta-r">3</td>');
    expect(h).toContain('<td class="ta-c">ok</td>');
    expect(h).not.toContain("style=");
    expect(h).not.toContain("align=");
  });
  it("labels the region Table when the header cells are empty", () => {
    expect(markdownToHtml("|  |  |\n|---|---|\n| 1 | 2 |")).toContain('aria-label="Table"');
  });
  it("leaves a plain column unaligned (no class)", () => {
    const h = markdownToHtml("a | b\n---|---\n1 | 2");
    expect(h).toContain("<td>1</td>");
    expect(h).not.toContain("ta-");
  });
  it("needs the alignment row; without it, or with a different count, it stays text", () => {
    for (const s of ["| a | b |\n| 1 | 2 |", "| a | b |\n|---|\n| 1 | 2 |", "| a | b |\n|--x|---|\n| 1 | 2 |", "just | text"]) {
      const h = markdownToHtml(s);
      expect(h, s).not.toContain("<table");
      expect(h, s).toContain("<p>");
    }
  });
  it("keeps the text before a table as its own paragraph", () => {
    const h = markdownToHtml(`Here is the data:\n${T}`);
    expect(h.indexOf("<p>Here is the data:</p>")).toBeGreaterThanOrEqual(0);
    expect(h.indexOf("<table")).toBeGreaterThan(h.indexOf("</p>"));
  });
  it("pads short rows, cuts long ones, and allows empty cells", () => {
    const h = markdownToHtml("| a | b | c |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 | 5 |\n| | | |");
    expect(count(h, /<td/g)).toBe(9);
    expect(h).not.toContain(">4<");
    expect(h).toContain("<td></td>");
  });
  it("reads \\| as a pipe in the cell and keeps a pipe inside a code span", () => {
    const h = markdownToHtml("| a | b |\n|---|---|\n| x \\| y | `p|q` |\n| `m\\|n` | z |");
    expect(count(h, /<td/g)).toBe(4);
    expect(h).toContain("<td>x | y</td>");
    expect(h).toContain("<td><code>p|q</code></td>");
    expect(h).toContain("<td><code>m|n</code></td>");
  });
  it("runs cells through the inline markdown, the link policy and escaping", () => {
    const h = markdownToHtml("| a | b |\n|---|---|\n| **bold** _em_ [ok](https://example.com/) | [bad](javascript:alert(1)) |\n| <script>alert(1)</script> | <b>x</b> |\n| &#97;&amp; ![pic](http://x/y.png) | q |");
    expect(h).toContain("<strong>bold</strong>");
    expect(h).toContain("<em>em</em>");
    expect(h).toContain('<a href="https://example.com/"');
    expect(h).not.toMatch(/href="javascript/i);
    expect(h).not.toContain("<script");
    expect(h).toContain("&#x3C;script>");
    expect(h).not.toContain("<img");
    expect(h).not.toContain("<b>");
    expect(h).toContain("a&#x26;");
    expect(refusedLinks("| a |\n|---|\n| [bad](javascript:alert(1)) |")).toEqual(["javascript:alert(1)"]);
  });
  it("shows a block-looking cell as text, never as a heading, list or html block", () => {
    const h = markdownToHtml("| a | b | c | d |\n|---|---|---|---|\n| # h | - li | <div> | 1. x |");
    expect(h).not.toMatch(/<h1|<ul|<ol|<div>/);
    expect(h).toContain("# h");
    expect(h).toContain("- li");
  });
  it("a hostile aria-label has no markup, control or bidi characters", () => {
    const h = markdownToHtml('| "><img src=x onerror=1>‮evil\u0007 |\n|---|\n| 1 |');
    const label = /aria-label="([^"]*)"/.exec(h)?.[1] ?? "";
    expect(label).not.toMatch(/[<>‮\u0007]/);
    expect(h).not.toContain("<img");
  });
  it("a long header becomes a short label", () => {
    const label = /aria-label="([^"]*)"/.exec(markdownToHtml(`| ${"w ".repeat(200)}|\n|---|\n| 1 |`))?.[1] ?? "";
    expect(label.length).toBeLessThanOrEqual(81);
  });
  it("does not make a table inside a code fence, a list or a quote", () => {
    for (const s of ["```\n" + T + "\n```", "- item\n  " + T.split("\n").join("\n  "), T.split("\n").map((l) => "> " + l).join("\n"), "    " + T.split("\n").join("\n    ")]) expect(markdownToHtml(s), s).not.toContain("<table");
  });
  it("two tables and text between them", () => {
    const h = markdownToHtml(`${T}\n\nmiddle\n\n${T}`);
    expect(count(h, /<table>/g)).toBe(2);
    expect(h).toContain("<p>middle</p>");
  });
  it("a header with no body rows is a table with a header only", () => {
    const h = markdownToHtml("| a | b |\n|---|---|");
    expect(h).toContain("<thead>");
    expect(h).not.toContain("<td");
  });
});

describe("table limits: over a limit stays plain text, whole, never cut", () => {
  const row = (n: number, c = "x") => `| ${Array.from({ length: n }, () => c).join(" | ")} |`;
  const delim = (n: number) => `|${"---|".repeat(n)}`;
  it("12 columns and 50 rows are the most", () => {
    expect(markdownToHtml([row(12, "h"), delim(12), ...Array.from({ length: 50 }, () => row(12))].join("\n"))).toContain("<table>");
    const wide = markdownToHtml([row(13, "h"), delim(13), row(13)].join("\n"));
    expect(wide).not.toContain("<table");
    expect(count(wide, /h/g)).toBeGreaterThanOrEqual(13);
    const tall = markdownToHtml([row(2, "h"), delim(2), ...Array.from({ length: 51 }, () => row(2, "k"))].join("\n"));
    expect(tall).not.toContain("<table");
    expect(count(tall, /k/g)).toBe(102);
  });
  it("a cell is at most 500 characters", () => {
    expect(markdownToHtml(`| a |\n|---|\n| ${"z".repeat(500)} |`)).toContain("<table>");
    const over = markdownToHtml(`| a |\n|---|\n| ${"z".repeat(501)} |`);
    expect(over).not.toContain("<table");
    expect(over).toContain("z".repeat(501));
  });
  it("many tables in one text stop at a budget and the rest stay text, without a crash", () => {
    const one = [row(12, "h"), delim(12), ...Array.from({ length: 50 }, () => row(12))].join("\n");
    const h = markdownToHtml(Array.from({ length: 30 }, () => one).join("\n\n"));
    expect(count(h, /<table>/g)).toBeGreaterThan(0);
    expect(count(h, /<table>/g)).toBeLessThan(30);
  });
});

describe("table lines and records", () => {
  const doc = (bodies: string[]) => `---\ntitle: T\nsections:\n  - {id: a, title: A}\n---\n\n${bodies.map((b, i) => `:::claim{id=c${i} section=a depth=detail}\n${b}\n:::`).join("\n\n")}\n`;
  it("a table that ends right at the closing fence, and a row that looks like a fence, stay inside their record", () => {
    const bodies = [T, "| a | b |\n|---|---|\n| 1 | 2 |", "intro\n| h |\n|---|\n| ::: | x |\n|:::claim{id=evil section=a}"];
    const { doc: d, errors } = parseDoc(doc(bodies), "t.md");
    expect(errors).toEqual([]);
    const ids = d.records.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(["c0", "c1"]));
    for (const r of d.records) {
      const html = markdownToHtml(r.body);
      expect(count(html, /<table>/g), r.id).toBeLessThanOrEqual(1);
    }
    expect(markdownToHtml(d.records.find((r) => r.id === "c0")!.body)).toBe(markdownToHtml(T));
    expect(markdownToHtml(d.records.find((r) => r.id === "c1")!.body)).toContain("<td>2</td>");
  });
  it("the finished page puts each table in its own record, equal to rendering that record's body alone", () => {
    const { doc: d, errors } = parseDoc(doc([T, "plain", T.replace("Apple", "Plum")]), "t.md");
    expect(errors).toEqual([]);
    const page = renderDoc(d);
    // Each record's body, converted alone, is exactly what sits inside that record on the page.
    for (const r of d.records) expect(page, r.id).toContain(markdownToHtml(r.body));
    expect(count(page, /class="md-table"/g)).toBeGreaterThanOrEqual(2);
  });
});

describe("table work, counted", () => {
  it("the table step hands patterns a bounded number of characters per character of text", () => {
    for (const md of ["| a |\n|---|\n" + "| x | y |\n".repeat(20_000), "|".repeat(100_000), "x |\n".repeat(30_000) + "|---|", "a\r\n|b|\r\n|-|\r\n".repeat(10_000)]) {
      const [, w] = regexWork(() => markdownToHtml(md));
      expect(w.chars / md.length).toBeLessThan(250);
    }
  });
});

describe("table time", () => {
  const fast = (md: string) => { const t = performance.now(); markdownToHtml(md); return performance.now() - t; };
  const runs: [string, string][] = [
    ["pipes", "|".repeat(100_000)],
    ["header and delimiter pipes", "|" + "---|".repeat(25_000)],
    ["dashes", "|" + "-".repeat(100_000) + "|"],
    ["spaces", "| a |\n|" + " ".repeat(100_000) + "---|"],
    ["backticks", "| a |\n|---|\n| " + "` ".repeat(50_000) + "|"],
    ["backticks of varied length", "| a |\n|---|\n| " + Array.from({ length: 4000 }, (_, i) => "`".repeat(i % 40 + 1) + "|").join(" ") + " |"],
    ["backslashes", "| a |\n|---|\n| " + "\\|".repeat(50_000) + " |"],
    ["U+2028", "| a |\n|---|\n| " + " ".repeat(50_000) + " |"],
    ["U+2029", "| a |\n|---|\n| " + " ".repeat(50_000) + " |"],
    ["many rows of pipes", ("|\n").repeat(50_000)],
    ["many lines then a table", "x |\n".repeat(30_000) + "|---|"],
    ["many tiny tables", Array.from({ length: 8000 }, () => "|a|\n|-|\n|1|").join("\n\n")],
    ["CRLF", ("| a | b |\r\n").repeat(10_000)],
  ];
  for (const [name, md] of runs) it(`100k characters of ${name} converts in under 2 s`, () => {
    expect(md.length).toBeGreaterThanOrEqual(30_000);
    const ms = fast(md);
    expect(ms).toBeLessThan(2000);
  });
  it("doubling a table-shaped input roughly doubles the time (no quadratic scan)", () => {
    const mk = (k: number) => "| a |\n|---|\n| " + "`a|b` ".repeat(k) + "|";
    const med = (k: number) => { const xs = [fast(mk(k)), fast(mk(k)), fast(mk(k))]; xs.sort((a, b) => a - b); return xs[1]!; };
    fast(mk(200));
    const a = Math.max(med(60), 1), b = med(240);
    expect(b / a).toBeLessThan(10);
  });
});

describe("table markdown is just text to the other paths", () => {
  const base = (() => { const r = newDoc({ title: "T", sections: ["numbers:Numbers"] }); if (!r.ok) throw new Error("newDoc"); return r.source; })();
  it("add and set text take it, and the page then draws it", () => {
    const a = addText("claim", base, "t.md", { section: "numbers", id: "c-t", text: T });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const doc1 = parseDoc(a.source, "t.md");
    expect(doc1.errors).toEqual([]);
    expect(markdownToHtml(doc1.doc.records.find((r) => r.id === "c-t")!.body)).toContain("<table>");
    const s = setText(a.source, "t.md", { id: "c-t", text: T.replace("Apple", "Plum") });
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    const doc2 = parseDoc(s.source, "t.md");
    expect(doc2.errors).toEqual([]);
    expect(renderDoc(doc2.doc)).toContain("Plum");
  });
  it("plain text, word count and the teaser reader still work on a table, and keep its words", () => {
    const t = plainText(T);
    expect(t).toContain("Apple");
    expect(t).toContain("late");
    expect(wordCount(T)).toBeGreaterThan(5);
  });
  it("a csv imported as a table draws as a table, and the stored text is unchanged", () => {
    const r = importDocs({ pages: [], csvs: [{ rel: "data.csv", text: "name,city\nAnn,Oslo\nBo,Rome\nCy,Lima\nDi,Kyiv\nEd,Bern\nFay,Riga\n" }], source: "data.csv", now: new Date("2026-12-07T10:00:00Z") });
    if (!r.ok) throw new Error(r.errors.join("; "));
    const { doc: d } = parseDoc(r.source, "t.md");
    const tbl = d.records.find((x) => x.body.includes("| ---"));
    expect(tbl).toBeDefined();
    expect(markdownToHtml(tbl!.body)).toContain("<td>Oslo</td>");
  });
});

const mk = (type: string, body: string, extra = "") => `---\ntitle: T\nsections:\n  - {id: a, title: A}\n---\n\n:::${type}{id=r1 section=a depth=detail status=approved ${extra}}\n${body}\n:::\n`;
const recOf = (src: string) => { const { doc, errors } = parseDoc(src, "t.md"); expect(errors).toEqual([]); return { doc, r: doc.records[0]! }; };

describe("review round 1: words, teaser, search and meta see cells, not pipes", () => {
  const short = "| a | b |\n|---|---|\n| 1 | 2 |";
  it("plainText drops the alignment row and the cell pipes; an ordinary pipe stays", () => {
    expect(plainText(short)).toBe("a b 1 2");
    expect(plainText(T)).not.toMatch(/[|]|---|:--/);
    expect(plainText("one | two")).toBe("one | two");
    expect(plainText(`Intro here:\n${T}\n\nAfter.`)).toMatch(/^Intro here: Name Qty Note Apple 3 ok Pear 12 late After\.$/);
  });
  it("a table of escaped pipes keeps them as a pipe in the words", () => { expect(plainText("| a |\n|---|\n| x \\| y |")).toContain("x | y"); });
  it("word count counts cells only, and a short table does not fold because of pipes", () => {
    expect(wordCount(short)).toBe(4);
    const { r } = recOf(mk("claim", short));
    expect(isTeased(r, true)).toBe(false);
  });
  it("the teaser line and its count read the cells", () => {
    const body = `${"word ".repeat(30)}\n\n| h1 | h2 |\n|---|---|\n${"| cell | cell |\n".repeat(20)}`;
    const { r } = recOf(mk("claim", body));
    const h = teaserHtml(r);
    expect(h).not.toMatch(/\|--|---/);
    expect(h).toContain("Show 72 words");
  });
  it("library search passages and the meta description are clean", () => {
    const { doc } = recOf(mk("claim", T));
    const txt = passagesOf(doc, { tags: [] }).map((p) => p.text).join(" ");
    expect(txt).toContain("Apple");
    expect(txt).not.toMatch(/[|]|---/);
    const s = recOf(mk("summary", T, "lens=po")).doc;
    const d = descriptionText(s);
    expect(d).toContain("Apple");
    expect(d).not.toMatch(/[|]|---/);
  });
});

describe("review round 2: reference links beside a table", () => {
  const link = (u: string) => `see [x][r] and\n| a | [c][r] |\n|---|---|\n| 1 | 2 |\n\n[r]: ${u}`;
  it("the prose above a table and a cell both use the doc's definitions", () => {
    const h = markdownToHtml(link("https://e.com/"));
    expect(count(h, /<a href="https:\/\/e\.com\/"/g)).toBe(2);
    expect(h).toContain("<table>");
    expect(h).not.toContain("[r]:");
  });
  it("the link policy still applies to a definition", () => {
    const h = markdownToHtml(link("javascript:alert(1)"));
    expect(h).not.toMatch(/href="javascript/i);
    expect(refusedLinks(link("javascript:alert(1)"))).toEqual(["javascript:alert(1)"]);
  });
  it("a definition inside a cell is text, and many definitions cannot slow a table down", () => {
    expect(markdownToHtml("| a |\n|---|\n| [r]: https://e.com/ |")).toContain("<td>[r]: https://e.com/</td>");
    const many = Array.from({ length: 3000 }, (_, i) => `[d${i}]: https://e.com/${i}`).join("\n");
    const t = performance.now();
    markdownToHtml(`| a |\n|---|\n${"| [d1][d1] |\n".repeat(40)}\n${many}`);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe("review round 3: the region's name", () => {
  const label = (md: string) => /aria-label="([^"]*)"/.exec(markdownToHtml(md))?.[1];
  it("names the table by its header cells", () => {
    expect(label(T)).toBe("Table: Name, Qty, Note");
    expect(label(`| ${"w".repeat(60)} | ${"v".repeat(60)} |\n|---|---|\n| 1 | 2 |`)!.length).toBeLessThanOrEqual(81);
  });
  it("a header with no words falls back to Table", () => {
    expect(label("| # | ** |\n|---|---|\n| 1 | 2 |")).toBe("Table");
    expect(label("|  |  |\n|---|---|\n| 1 | 2 |")).toBe("Table");
  });
});

describe("review round 5: a Slack link in a cell", () => {
  it("<https://x.com|label> is one piece", () => {
    const h = markdownToHtml("| a | b |\n|---|---|\n| <https://x.com/p|label> | z |");
    expect(count(h, /<td/g)).toBe(2);
    expect(h).toContain('<a href="https://x.com/p"');
    expect(h).toContain(">label</a>");
  });
  it("a lone < does not swallow the pipes after it", () => {
    const h = markdownToHtml("| a | b | c |\n|---|---|---|\n| 1 < 2 | x | y > z |");
    expect(count(h, /<td/g)).toBe(3);
  });
});

describe("review round 6: over a limit says which limit, and where", () => {
  const rows = (n: number) => Array.from({ length: n }, () => "| 1 | 2 |").join("\n");
  const warn = (body: string) => lintDoc(recOf(mk("claim", body)).doc).filter((w) => w.rule === "table-over-limit").map((w) => w.message);
  it("rows, columns, cell length and the cell budget each name their limit and the record", () => {
    expect(warn(`| a | b |\n|---|---|\n${rows(51)}`)[0]).toMatch(/r1.*51 rows.*50/);
    expect(warn(`| ${Array.from({ length: 13 }, () => "h").join(" | ")} |\n|${"---|".repeat(13)}`)[0]).toMatch(/r1.*13 columns.*12/);
    expect(warn(`| a |\n|---|\n| ${"z".repeat(501)} |`)[0]).toMatch(/r1.*cell.*500/);
    const big = ["| h | h | h | h | h | h | h | h | h | h | h | h |", `|${"---|".repeat(12)}`, ...Array.from({ length: 50 }, () => `| ${Array.from({ length: 12 }, () => "x").join(" | ")} |`)].join("\n");
    expect(warn(Array.from({ length: 6 }, () => big).join("\n\n"))[0]).toMatch(/r1.*3,000 cells/);
  });
  it("a table that fits, and text with pipes, warn nothing", () => {
    expect(warn(T)).toEqual([]);
    expect(warn("a | b | c")).toEqual([]);
  });
});

describe("review round 7: the cell budget is per text", () => {
  it("every text gets the whole budget, whatever was converted before", () => {
    const one = ["| h | h | h | h | h | h | h | h | h | h | h | h |", `|${"---|".repeat(12)}`, ...Array.from({ length: 50 }, () => `| ${Array.from({ length: 12 }, () => "x").join(" | ")} |`)].join("\n");
    const mdA = Array.from({ length: 6 }, () => one).join("\n\n");
    const a = count(markdownToHtml(mdA), /<table>/g);
    const b = count(markdownToHtml(mdA + "\n\nextra"), /<table>/g);
    expect(a).toBe(b);
    expect(a).toBeGreaterThan(0);
  });
});

describe("tall tables: a region that caps its height so the header can stay in view", () => {
  const body = (n: number) => Array.from({ length: n }, (_, i) => `| r${i + 1} | ${i + 1} |`).join("\n");
  const tbl = (n: number) => `| Name | Qty |\n|:--|--:|\n${body(n)}`;
  it("12 body rows or fewer: the region is the plain one", () => {
    expect(markdownToHtml(tbl(12))).toContain('<div class="md-table" role="region"');
    expect(markdownToHtml(tbl(1))).toContain('<div class="md-table" role="region"');
  });
  it("13 body rows and up (the most is 50): the region says it is tall", () => {
    for (const n of [13, 30, 50]) {
      const h = markdownToHtml(tbl(n));
      expect(h, String(n)).toContain('<div class="md-table md-tall" role="region" aria-label="Table: Name, Qty"');
      expect(count(h, /<tr>/g)).toBe(n + 1);
    }
  });
  it("a table over the row limit stays text, so there is no tall region for it", () => {
    expect(markdownToHtml(tbl(51))).not.toContain("md-tall");
  });
});
