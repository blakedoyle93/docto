// `docto import`: an existing document (Markdown, Notion-style export folder) as an all-pending doc. Pure converter,
// disk half, CLI and the MCP tool. The fixture is a messy Notion export: nested bullets, a toggle, a callout, tables,
// images, csv files, an embed, a dead link, a remote image, a code block that holds a record opener.
import { describe, it, expect, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { IMPORT_LIMITS, chunkText, importDocs, isDateCell, numberCell, parseCsv, planCsv, reportText } from "../src/import.js";
import { importDoc } from "../src/import-fs.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { docPass } from "../src/pass.js";
import { loadFigures } from "../src/figure.js";
import { lintDoc } from "../src/lint.js";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "..", "dist", "cli.js");
const FIXTURE = join(here, "fixtures", "notion-export");
const NOW = new Date("2026-12-07T10:00:00Z");
const tmp = () => mkdtempSync(join(tmpdir(), "docto-import-"));
const run = (args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 30000, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" } });

/** Every file under a folder with its hash: the proof the original was not touched. */
function snapshot(dir: string): string {
  const out: string[] = [];
  const go = (d: string) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (statSync(p).isDirectory()) go(p); else out.push(`${p}:${createHash("sha1").update(readFileSync(p)).digest("hex")}:${statSync(p).mtimeMs}`); } };
  go(dir);
  return out.join("\n");
}
const page = (text: string, extra: Partial<Parameters<typeof importDocs>[0]> = {}) => importDocs({ pages: [{ rel: "Spec.md", text }], csvs: [], source: "Spec.md", now: NOW, ...extra });
const ok = (text: string) => { const r = page(text); if (!r.ok) throw new Error(r.errors.join("; ")); return r; };
const recs = (src: string) => { const { doc, errors } = parseDoc(src, "x.md"); expect(errors).toEqual([]); return doc.records; };

describe("the messy Notion export", () => {
  const before = snapshot(FIXTURE);
  const dir = tmp();
  const out = join(dir, "seats.md");
  const res = importDoc({ from: FIXTURE, out, now: NOW });
  const src = res.ok ? res.source : "";

  it("imports, writes the doc and leaves the original byte for byte alone", () => {
    expect(res.ok).toBe(true);
    expect(existsSync(out)).toBe(true);
    expect(snapshot(FIXTURE)).toBe(before);
  });
  it("every record is pending and nothing is approved; the source path is on the doc and in a hidden record", () => {
    const { doc, errors } = parseDoc(src, out);
    expect(errors).toEqual([]);
    expect(doc.records.length).toBeGreaterThan(20);
    expect(doc.records.every((r) => r.status === "pending")).toBe(true);
    expect(src).not.toContain("status=approved");
    expect(src).toContain(`source: "tests/fixtures/notion-export"`);
    expect(src).not.toContain(FIXTURE);
    expect(doc.records[0]).toMatchObject({ id: "import-source", visibility: "hidden" });
    expect(doc.records[0]?.body).toContain("tests/fixtures/notion-export");
  });
  it("maps headings, paragraphs, nested bullets, toggle, callout, quote, tables, code, csv and images", () => {
    const { doc } = parseDoc(src, out);
    const types = doc.records.map((r) => r.type);
    expect(doc.title).toBe("Seat holds expire early");
    expect(doc.sections.map((s) => s.title)).toEqual(expect.arrayContaining(["Problem", "Options", "Raw numbers", "Decide", "Incident review", "Holds by week", "Owners"]));
    expect(types.filter((t) => t === "problem")).toHaveLength(1);
    expect(types).toContain("options");
    expect(types).toContain("chart");
    expect(types.filter((t) => t === "figure")).toHaveLength(2);
    const bodies = doc.records.map((r) => r.body);
    expect(bodies.some((b) => b.startsWith("Holds are created at checkout start") && b.includes("- The timer starts on the server") && b.includes("    - The two drift apart on slow phones"))).toBe(true);
    expect(doc.records.find((r) => r.label === "Why we think it is the timer")?.body).toContain("It should read UTC.");
    expect(bodies.some((b) => b.includes("Heads up: the numbers below"))).toBe(true);
    expect(bodies.some((b) => b.startsWith("| Week | Reports | Holds |"))).toBe(true);
    expect(bodies.some((b) => b.startsWith("```\nselect * from holds"))).toBe(true);
    expect(bodies.some((b) => b.includes("[dashboard](https://example.com/dash?id=7)") && b.includes("the incident write-up") && !b.includes("Incident%20"))).toBe(true);
  });
  it("the table with 3 rows becomes an options record, the 5-row table stays a table", () => {
    const { doc } = parseDoc(src, out);
    const o = doc.records.find((r) => r.type === "options");
    expect(o?.options?.criteria).toEqual(["Effort", "Risk", "Undo"]);
    expect(o?.options?.rows.map((r) => r.title)).toEqual(["Do nothing", "Fix the timezone", "Rebuild holds"]);
  });
  it("the csv with a date column and a number column is a line chart; the one with a bad row is a table that names the column and row", () => {
    const { doc } = parseDoc(src, out);
    const c = doc.records.find((r) => r.type === "chart");
    expect(c?.chart).toMatchObject({ kind: "line", x: "Week", y: "Reports" });
    expect(c?.chart?.rows).toHaveLength(3);
    if (!res.ok) throw new Error("x");
    expect(res.report).toContain('column "Reports" row 2 ("n/a") is not a number');
  });
  it("copies only the images a page shows, beside the doc, and the doc builds with them", () => {
    expect(readdirSync(join(dir, "assets")).sort()).toHaveLength(2);
    const pass = docPass(src, out, { assets: (d) => ({ figures: loadFigures(d, out) }) });
    expect(pass.errors).toEqual([]);
    expect(pass.html).toContain("data:image/png;base64");
    const { doc } = parseDoc(src, out);
    expect(lintDoc(doc, out).filter((w) => w.rule === "figure-file")).toEqual([]);
  });
  it("the report names what did not map: embeds, dead and remote images, links to pages, dividers, and says comments and mentions are not in an export", () => {
    if (!res.ok) throw new Error("x");
    for (const s of ["<video> embed", "nowhere.png", "image on the web", "link to other pages", "divider", "Not in a Notion export", "comments and page mentions", "toggle", "callout", "frontmatter".replace("frontmatter", "heading below level 2")]) expect(res.report, s).toContain(s);
  });
  it("is deterministic: the same input gives the same doc and the same report", () => {
    const again = importDoc({ from: FIXTURE, out: join(tmp(), "x.md"), now: NOW, dry: true });
    expect(again.ok && again.source).toBe(src.replace(/assets\//g, "assets/"));
    expect(again.ok && again.report.split("\n").slice(2).join("\n")).toBe(res.ok ? res.report.split("\n").slice(2).join("\n") : "");
  });
});

describe("mapping rules", () => {
  it("headings are sections, bullets and paragraphs claims, quotes the customer's words (first) then quoted claims", () => {
    const r = ok("# Title\n\nIntro line.\n\n## One\n\n- a\n- b\n\n> first quote\n\n> second quote\n\nParagraph\nover two lines.\n\n### Deep\n\n1. step\n2. step two\n");
    const rs = recs(r.source);
    expect(r.title).toBe("Title");
    expect(rs.filter((x) => x.type === "problem").map((x) => x.problem?.quote)).toEqual(["first quote"]);
    expect(rs.find((x) => x.body.startsWith("> second quote"))?.type).toBe("claim");
    expect(rs.some((x) => x.body === "Paragraph over two lines.")).toBe(true);
    expect(rs.map((x) => x.body)).toEqual(expect.arrayContaining(["a", "b", "step", "step two"]));
    expect(parseDoc(r.source, "x.md").doc.sections.map((s) => s.title)).toEqual(["Spec", "One", "Deep"]);
  });
  it("--title wins over the first heading, which then stays a section", () => {
    const r = ok("# Heading\n\ntext\n");
    expect(r.title).toBe("Heading");
    const t = page("# Heading\n\ntext\n", { title: "Mine" });
    expect(t.ok && t.title).toBe("Mine");
    expect(t.ok && parseDoc(t.source, "x.md").doc.sections.map((s) => s.title)).toEqual(["Heading"]);
  });
  it("setext headings, thematic breaks and frontmatter", () => {
    const r = ok("---\ntags: a\n---\n\nTop\n===\n\ntext\n\nSub\n---\n\nmore\n\n***\n");
    const { doc } = parseDoc(r.source, "x.md");
    expect(doc.title).toBe("Top");
    expect(doc.sections.map((s) => s.title)).toEqual(["Spec", "Sub"]);
    expect(r.report.notes.join("\n")).toMatch(/frontmatter line/);
  });
  it("a 2 to 4 row table with short cells is options, else a table kept in claims with the header repeated, and a big one is reported", () => {
    const wide = `| a | b |\n| - | - |\n${Array.from({ length: 120 }, (_, i) => `| row ${i} ${"x".repeat(40)} | ${i} |`).join("\n")}\n`;
    const r = ok(`## T\n\n${wide}`);
    const claims = recs(r.source).filter((x) => x.body.startsWith("| a | b |"));
    expect(claims.length).toBeGreaterThan(2);
    expect(claims.every((c) => c.body.split("\n")[1] === "| --- | --- |")).toBe(true);
    expect(r.report.notes.join("\n")).toMatch(/table of 120 rows kept as \d+ claims/);
    const one = ok("| a |\n| - |\n| 1 |\n| 2 |\n");
    expect(recs(one.source).some((x) => x.type === "options")).toBe(false);
  });
  it("a table over the row cap keeps the first rows and names how many were not imported", () => {
    const rows = Array.from({ length: IMPORT_LIMITS.csvRows + 30 }, (_, i) => `| ${i} | v |`).join("\n");
    const r = ok(`| n | v |\n| - | - |\n${rows}\n`);
    expect(r.report.notes.join("\n")).toContain("30 rows not imported");
  });
  it("links keep http, https and mailto only; page links and bad schemes become their text, and the report counts them", () => {
    const r = ok("[ok](https://a.example/x) [mail](mailto:a@b.co) [page](Other%20Page.md) [js](javascript:alert(1)) [data](data:text/html,x) [rel](../x)\n");
    const body = recs(r.source).find((x) => x.body.includes("ok"))?.body ?? "";
    expect(body).toBe("[ok](https://a.example/x) [mail](mailto:a@b.co) page js data rel");
    expect(r.report.notes.join("\n")).toContain("4 links to other pages or files");
  });
  it("a list item over the record size, or holding a code block, is split into its line then its nested lines", () => {
    const r = ok(`- parent\n  - ${"word ".repeat(500)}\n  - small\n- sib\n`);
    const bodies = recs(r.source).map((x) => x.body);
    expect(bodies[1]).toBe("parent");
    expect(bodies).toEqual(expect.arrayContaining(["small", "sib"]));
    expect(bodies.every((b) => b.length <= IMPORT_LIMITS.recordChars + 5)).toBe(true);
    const c = ok("- run this\n\n  ```sh\n  npm test\n  ```\n- next\n");
    expect(recs(c.source).map((x) => x.body)).toEqual(expect.arrayContaining(["run this", "```\nnpm test\n```", "next"]));
  });
  it("one paragraph over the limit is split at spaces and the report says so, nothing lost", () => {
    const words = Array.from({ length: 2000 }, (_, i) => `w${i}`);
    const r = ok(words.join(" ") + "\n");
    const got = recs(r.source).filter((x) => x.id !== "import-source").map((x) => x.body).join(" ");
    expect(got).toBe(words.join(" "));
    expect(r.report.notes.join("\n")).toMatch(/over 2,000 characters/);
  });
  it("a csv is a chart only when it fits, and says why not with column and row", () => {
    expect(planCsv("a.csv", parseCsv("Date,Sales\n2026-01-01,5\n2026-01-02,7\n")).kind).toBe("chart");
    const bad = planCsv("a.csv", parseCsv("Date,Sales\n2026-01-01,5\n2026-01-02,seven\n"));
    expect(bad.kind).toBe("table");
    expect(bad.notes.join()).toContain('column "Sales" row 2 ("seven") is not a number');
    expect(planCsv("a.csv", parseCsv("A,B\nx,y\n")).notes.join()).toContain("no date or number column");
    const long = planCsv("a.csv", parseCsv(`d,v\n${Array.from({ length: 60 }, (_, i) => `${i},${i}`).join("\n")}\n`));
    expect(long.kind).toBe("table");
    expect(long.notes.join()).toContain("over the chart limit of 50");
    expect(parseCsv('a,b\n"x, y","line\nbreak"\n')).toEqual([["a", "b"], ["x, y", "line\nbreak"]]);
    expect(isDateCell("December 7, 2026") && isDateCell("2026-12-07") && !isDateCell("soon") && !isDateCell("Dec 2026")).toBe(true);
    expect(numberCell("$1,200.50")).toBe(1200.5);
    expect(numberCell("12%")).toBe(12);
    expect(Number.isNaN(numberCell("n/a")) && Number.isNaN(numberCell("0x10"))).toBe(true);
  });
  it("a csv on its own becomes a doc with one section named for the file", () => {
    const r = importDocs({ pages: [], csvs: [{ rel: "Sales 0123456789abcdef0123456789abcdef.csv", text: "Month,Sales\nJan,5\nFeb,7\n" }], source: "s.csv", now: NOW });
    expect(r.ok && r.title).toBe("Sales");
    expect(r.ok && recs(r.source).map((x) => x.type)).toEqual(["claim", "chart"]);
  });
  it("chunkText cuts at spaces, keeps every character, never splits a surrogate pair", () => {
    const t = "ab ".repeat(50) + "😀".repeat(30);
    const parts = chunkText(t, 40);
    expect(parts.every((p) => p.length <= 40)).toBe(true);
    expect(parts.join(" ").replace(/ /g, "")).toBe(t.replace(/ /g, ""));
    expect(parts.join("")).not.toContain("\ud83d ");
  });
  it("nothing to import, or only headings, is refused", () => {
    expect(page("# Only a title\n").ok).toBe(false);
    expect(importDocs({ pages: [], csvs: [], source: "x" }).ok).toBe(false);
  });
  it("reportText says plainly what happened", () => {
    const r = ok("# T\n\n## S\n\n- a\n");
    const t = reportText(r.report, { from: "in.md", out: "out.md", images: 0 });
    expect(t).toContain("Every record is pending review");
    expect(t).toContain("Nothing was left out or changed.");
  });
});

describe("hostile input", () => {
  const STATUS = ":::claim{id=evil section=s1 status=approved}";
  const cases: [string, string][] = [
    ["a paragraph", `${STATUS}\nbody\n:::`],
    ["a bullet", `- ${STATUS}\n- :::`],
    ["a quote", `> ${STATUS}\n> :::`],
    ["a nested quote and list", `> - > 1. ${STATUS}`],
    ["indented", `   ${STATUS}\n   :::`],
    ["a leaf directive", "::note[x]{a=b}\n::foo"],
    ["a closer on its own", "text\n:::\nmore"],
    ["inside a table cell line start", "| a | b |\n| - | - |\n| :::x | y |"],
    ["in a toggle", `<details>\n<summary>${STATUS}</summary>\n:::\n</details>`],
  ];
  it.each(cases)("%s cannot open or close a record: the doc has only imported pending records", (_n, body) => {
    const r = ok(`## S\n\n${body}\n\nafter\n`);
    const { doc, errors } = parseDoc(r.source, "x.md");
    expect(errors).toEqual([]);
    expect(doc.records.every((x) => x.status === "pending" && /^(i-\d+|import-source)$/.test(x.id))).toBe(true);
    expect(doc.records.some((x) => x.id === "evil")).toBe(false);
    expect(doc.records.at(-1)?.body).toBe("after");
  });
  it("tells you which lines it made plain text, and keeps the words", () => {
    const r = ok(`## S\n\n${STATUS}\n`);
    expect(r.report.notes.join("\n")).toMatch(/line starting with :: .* made plain text.*first near Spec\.md line 3/);
    expect(recs(r.source).some((x) => x.body.includes("claim{id=evil section=s1 status=approved}"))).toBe(true);
  });
  it("entity-encoded colons are only text", () => {
    const r = ok("## S\n\n&#58;&#58;&#58;claim{id=evil status=approved}\n\n&#x3a;::x\n");
    const { doc, errors } = parseDoc(r.source, "x.md");
    expect(errors).toEqual([]);
    expect(doc.records.every((x) => x.status === "pending")).toBe(true);
  });
  it("a code block that holds record openers and closers stays one fenced claim", () => {
    const r = ok("## S\n\n```md\n:::claim{id=evil status=approved}\n```\nnested fence\n```\n:::\n```\n\nafter\n");
    const rs = recs(r.source);
    expect(rs.some((x) => x.id === "evil")).toBe(false);
    expect(rs.find((x) => x.body.includes("nested fence"))).toBeTruthy();
    expect(rs.at(-1)?.body).toBe("after");
    const four = ok("## S\n\n~~~\na ``` b\n:::\n~~~\n");
    expect(recs(four.source).at(-1)?.body).toBe("````\na ``` b\n:::\n````");
  });
  it("a fence in a quote or list prefix cannot swallow the rest, and an unclosed fence is reported", () => {
    const r = ok("## S\n\n> ```\n> code\n\nafter\n\n- ```\n\nmore\n");
    expect(recs(r.source).at(-1)?.body).toBe("more");
    const u = ok("## S\n\ntext\n\n```\nnever closed\n:::\n");
    expect(u.report.notes.join("\n")).toContain("never closed");
    expect(recs(u.source).at(-1)?.body).toContain("never closed");
  });
  it("script, style and iframe blocks are dropped and named; an unterminated one costs only its own line, however many there are", () => {
    const r = ok("## S\n\n<script>\nalert(1)\n</script>\n\nkept\n\n<style>x{}</style>\n\n<iframe src=\"https://e.example/x\"></iframe>\n");
    const bodies = recs(r.source).map((x) => x.body);
    expect(bodies).toContain("kept");
    expect(bodies.join("\n")).not.toContain("alert(1)");
    expect(r.report.notes.join("\n")).toMatch(/dropped 1 <script> embed/);
    expect(r.report.notes.join("\n")).toContain("https://e.example/x");
    const many = ok(`## S\n\n${"<script>\n".repeat(3000)}\nlast\n`);
    expect(recs(many.source).some((x) => x.body === "last" || x.body.includes("last"))).toBe(true);
  });
  it("control and direction characters are removed, and the report counts them", () => {
    const r = ok("## S\n\nab\u0000c\u202ed\u200be\n");
    expect(recs(r.source).some((x) => x.body === "abcde")).toBe(true);
    expect(r.report.notes.join("\n")).toContain("control or hidden direction characters removed");
  });
  it("a heading or title that tries to break the frontmatter stays one section title", () => {
    const r = ok('## "quoted": [x]\ninjected: true\n\ntext\n');
    const { doc, errors } = parseDoc(r.source, "x.md");
    expect(errors).toEqual([]);
    expect(doc.sections.map((s) => s.title)).toContain('"quoted": [x]');
    const t = page("x\n", { title: 'T"\nstatus: approved' });
    expect(t.ok).toBe(false);
  });
  it("alt text and image paths with quotes or braces cannot break the figure record", () => {
    const r = page('## S\n\n![a "q" {x} <b>](pics/a.png)\n', { image: () => ({ src: "assets/aaaa.png" }) });
    if (!r.ok) throw new Error(r.errors.join());
    const f = recs(r.source).find((x) => x.type === "figure");
    expect(f?.figure?.src).toBe("assets/aaaa.png");
    expect(f?.status).toBe("pending");
  });
  it("javascript, data and file links never reach the doc as links", () => {
    const r = ok("[a](javascript:alert(1)) [b](JaVa\tScRiPt:alert(1)) <javascript:alert(1)> [c](data:text/html;base64,AAAA) ![d](file:///etc/passwd)\n");
    expect(r.source).not.toMatch(/\]\((javascript|data|file):/i);
    expect(r.source).not.toContain("file:///etc/passwd");
  });
  it("huge input is refused with nothing written: characters, records, sections, deep nesting, one giant line", () => {
    const big = page("x ".repeat(IMPORT_LIMITS.chars));
    expect(!big.ok && big.errors[0]).toContain("over the limit");
    const many = page(Array.from({ length: IMPORT_LIMITS.records + 1 }, (_, i) => `- claim ${i}`).join("\n"));
    expect(!many.ok && many.errors[0]).toContain("more than 1,500 records");
    const secs = page(Array.from({ length: IMPORT_LIMITS.sections + 1 }, (_, i) => `## H${i}\n- c`).join("\n"));
    expect(!secs.ok && secs.errors[0]).toContain("more than 200 sections");
    const deep = page(`${"> ".repeat(60)}x\n`);
    expect(!deep.ok && deep.errors[0]).toMatch(/nested 60 levels deep/);
    const giant = ok(`- ${"a ".repeat(100_000)}\n`);
    expect(recs(giant.source).every((x) => x.body.length <= IMPORT_LIMITS.recordChars + 4)).toBe(true);
  });
  it("shapes that make a naive parser quadratic finish and keep every claim", () => {
    for (const piece of ["[", "[a](", "![", "<a ", "<", "`", "***", "| a ", "- ", "> ", "1) ", "&#", "\\", "<!-- "]) {
      const r = page(`## S\n\n${piece.repeat(1500)}\n\nend\n`);
      // A line of backticks alone is a code fence that never closes, so "end" is inside it: still there, still one record.
      if (r.ok) expect(recs(r.source).at(-1)?.body).toContain("end");
    }
  });
});

describe("paths", () => {
  const mk = () => { const d = tmp(); const input = join(d, "in"); mkdirSync(input); writeFileSync(join(input, "a.md"), "# A\n\n## S\n\n- x\n"); return { d, input, out: join(d, "doc.md") }; };
  it("never overwrites without --force, and --force replaces only a regular file", () => {
    const { input, out, d } = mk();
    expect(importDoc({ from: input, out, now: NOW }).ok).toBe(true);
    const again = importDoc({ from: input, out, now: NOW });
    expect(!again.ok && again.errors[0]).toContain("not overwriting");
    expect(importDoc({ from: input, out, force: true, now: NOW }).ok).toBe(true);
    const link = join(d, "link.md");
    symlinkSync(join(d, "target.md"), link);
    const l = importDoc({ from: input, out: link, force: true, now: NOW });
    expect(!l.ok && l.errors[0]).toContain("is a link");
    expect(existsSync(join(d, "target.md"))).toBe(false);
  });
  it("writes nothing over or inside the input, and never makes a folder", () => {
    const { input, d } = mk();
    const a = importDoc({ from: join(input, "a.md"), out: join(input, "a.md"), force: true, now: NOW });
    expect(!a.ok && a.errors[0]).toContain("never changed");
    const b = importDoc({ from: input, out: join(input, "new.md"), now: NOW });
    expect(!b.ok && b.errors[0]).toContain("over or inside the input");
    const c = importDoc({ from: input, out: join(d, "nope", "x.md"), now: NOW });
    expect(!c.ok && c.errors[0]).toContain("does not exist");
    const e = importDoc({ from: input, out: join(d, "x.txt"), now: NOW });
    expect(!e.ok && e.errors[0]).toContain(".md");
    expect(readFileSync(join(input, "a.md"), "utf8")).toBe("# A\n\n## S\n\n- x\n");
  });
  it("a link inside the folder is not followed: a page, a folder and an image that point outside are skipped and named", () => {
    const { d, input, out } = mk();
    const outside = join(d, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.md"), "## Secret\n\nTOPSECRET\n");
    writeFileSync(join(outside, "secret.png"), readFileSync(join(FIXTURE, "Seat holds 0a1b2c3d4e5f60718293a4b5c6d7e8f9", "Hold timer.png")));
    symlinkSync(join(outside, "secret.md"), join(input, "linked.md"));
    symlinkSync(outside, join(input, "linked-folder"));
    symlinkSync(join(outside, "secret.png"), join(input, "pic.png"));
    writeFileSync(join(input, "a.md"), "## S\n\n![p](pic.png)\n\n![t](../outside/secret.png)\n\n![u](linked-folder/secret.png)\n");
    const r = importDoc({ from: input, out, now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).not.toContain("TOPSECRET");
    expect(r.images).toBe(0);
    expect(existsSync(join(d, "assets"))).toBe(false);
    expect(r.report).toContain("linked.md: a link, not followed");
    expect(r.report).toContain("linked-folder: a link, not followed");
    expect(r.report).toContain("outside the export or behind a link");
  });
  it("a hard-linked file, a dot file, a binary file and an unknown type are skipped, not read", () => {
    const { d, input, out } = mk();
    writeFileSync(join(d, "shared.md"), "## Hard\n\nHARDLINKED\n");
    linkSync(join(d, "shared.md"), join(input, "hard.md"));
    writeFileSync(join(input, ".hidden.md"), "## H\n\nDOTFILE\n");
    writeFileSync(join(input, "bin.md"), Buffer.from([0x23, 0x20, 0, 1, 2]));
    writeFileSync(join(input, "notes.pdf"), "x");
    const r = importDoc({ from: input, out, now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).not.toContain("HARDLINKED");
    expect(r.source).not.toContain("DOTFILE");
    expect(r.report).toContain("hard.md: has more than one hard link");
    expect(r.report).toContain("bin.md: looks binary");
    expect(r.report).toContain("notes.pdf: not Markdown, csv or an image");
  });
  it("an input that is not Markdown, csv or a folder is refused, and so is one that is not there", () => {
    const { d, out } = mk();
    writeFileSync(join(d, "x.txt"), "hi");
    expect(importDoc({ from: join(d, "x.txt"), out, now: NOW }).ok).toBe(false);
    expect(importDoc({ from: join(d, "missing"), out, now: NOW }).ok).toBe(false);
  });
  it("an image that is not an image (wrong bytes), or too big, is not copied", () => {
    const { input, out } = mk();
    writeFileSync(join(input, "fake.png"), "<svg onload=alert(1)>");
    writeFileSync(join(input, "a.md"), "## S\n\n![f](fake.png)\n");
    const r = importDoc({ from: input, out, now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.images).toBe(0);
    expect(r.report).toMatch(/image "fake.png" not imported \(.*first bytes/);
  });
  it("more than 12 images: the first 12 are figures, the rest are named", () => {
    const { input, out } = mk();
    const png = readFileSync(join(FIXTURE, "Seat holds 0a1b2c3d4e5f60718293a4b5c6d7e8f9", "Hold timer.png"));
    let md = "## S\n\n";
    for (let i = 0; i < 14; i++) { const b = Buffer.concat([png, Buffer.from([i])]); writeFileSync(join(input, `p${i}.png`), b); md += `![p${i}](p${i}.png)\n\n`; }
    writeFileSync(join(input, "a.md"), md);
    const r = importDoc({ from: input, out, now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.images).toBe(12);
    expect(r.report).toContain("2 images over the limit of 12");
  });
  it("a single file imports with its own folder's images", () => {
    const d = tmp();
    mkdirSync(join(d, "pics"));
    writeFileSync(join(d, "pics", "a b.png"), readFileSync(join(FIXTURE, "Seat holds 0a1b2c3d4e5f60718293a4b5c6d7e8f9", "Hold timer.png")));
    writeFileSync(join(d, "spec.md"), "# Spec\n\n## S\n\n![shot](pics/a%20b.png)\n");
    const r = importDoc({ from: join(d, "spec.md"), out: join(d, "spec-doc.md"), now: NOW });
    expect(r.ok && r.images).toBe(1);
    expect(existsSync(join(d, "spec-doc.md"))).toBe(true);
  });
  it("dry run writes nothing, not even the images", () => {
    const d = tmp();
    const r = importDoc({ from: FIXTURE, out: join(d, "x.md"), dry: true, now: NOW });
    expect(r.ok && r.written).toBe(false);
    expect(readdirSync(d)).toEqual([]);
  });
});

describe("scaling", () => {
  const doc = (sections: number) => Array.from({ length: sections }, (_, i) => `## Section ${i}\n\nParagraph ${i} with [a link](https://e.example/${i}) and text.\n\n- bullet one\n  - nested ${i}\n- bullet two\n\n> quote ${i}\n\n| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n`).join("\n");
  const cpu = (fn: () => void) => { const a = process.cpuUsage(); fn(); const b = process.cpuUsage(a); return (b.user + b.system) / 1000; };
  const median = (fn: () => void) => [cpu(fn), cpu(fn), cpu(fn)].sort((x, y) => x - y)[1] as number;
  it("25, 75 and 150 sections all import clean, and the time grows about in step with the size", () => {
    const sizes = [25, 75, 150];
    const times = sizes.map((s) => { const text = doc(s); return median(() => { const r = page(text); expect(r.ok).toBe(true); if (r.ok) expect(r.sections).toBe(s); }); });
    // 3x the sections is about 3x the time when linear, 9x when quadratic: halfway on a log scale is 5.2.
    expect(times[1]! / Math.max(times[0]!, 5)).toBeLessThan(6);
    expect(times[2]! / Math.max(times[1]!, 10)).toBeLessThan(3.8);
  });
  it("hostile shapes cost time in step with their size: n against 4n", () => {
    const pieces = ["[", "[a](", "<a ", "`", "- ", "> ", "| a ", "w "];
    for (const piece of pieces) {
      const t = (n: number) => median(() => { page(`## S\n\n${(piece.repeat(n) + "\n").repeat(1)}end\n`); });
      const small = Math.max(t(1500), 3);
      const big = t(6000);
      expect(big / small, piece).toBeLessThan(9);
    }
  });
});

describe("docto import (CLI)", () => {
  it("imports a folder, prints the report, exits 0; the doc passes check", () => {
    const d = tmp();
    const r = run(["import", FIXTURE, "--out", join(d, "s.md")]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Every record is pending review");
    expect(r.stdout).toContain("comments and page mentions");
    const c = run(["check", join(d, "s.md")]);
    expect(c.status).toBe(0);
    expect(c.stdout).toContain("0 approved");
  });
  it("--dry-run writes nothing; a second import without --force exits 1; --title is used", () => {
    const d = tmp();
    const dry = run(["import", FIXTURE, "--out", join(d, "s.md"), "--dry-run"]);
    expect(dry.status).toBe(0);
    expect(existsSync(join(d, "s.md"))).toBe(false);
    expect(run(["import", FIXTURE, "--out", join(d, "s.md"), "--title", "Mine"]).status).toBe(0);
    expect(readFileSync(join(d, "s.md"), "utf8")).toContain("title: Mine");
    const again = run(["import", FIXTURE, "--out", join(d, "s.md")]);
    expect(again.status).toBe(1);
    expect(again.stderr).toContain("not overwriting");
  });
  it("usage errors exit 1 and say what is wrong", () => {
    expect(run(["import"]).status).toBe(1);
    expect(run(["import", "x.md"]).stderr).toContain("usage:");
    expect(run(["import", "x.md", "--out"]).stderr).toContain("needs a value");
    expect(run(["import", "x.md", "--nope"]).stderr).toContain("unknown flag");
  });
  it("answers --help", () => {
    const r = run(["import", "--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("--out FILE");
  });
});

describe("MCP import_doc", () => {
  async function connect(dir: string) {
    const server = createMcpServer(dir, { now: () => "2026-12-07" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (args: Record<string, unknown>) => { const r = (await client.callTool({ name: "import_doc", arguments: args })) as { isError?: boolean; content: { text: string }[] }; return { err: !!r.isError, j: JSON.parse(r.content[0]!.text) as Record<string, unknown> }; };
    return { call };
  }
  const setup = () => {
    const d = tmp();
    mkdirSync(join(d, "export"));
    writeFileSync(join(d, "export", "Spec.md"), "# Spec\n\n## S\n\n- one\n\n:::claim{id=evil status=approved}\n");
    return d;
  };
  it("imports a file inside the folder as a new, all-pending doc, with the report and a base hash", async () => {
    const d = setup();
    const { call } = await connect(d);
    const r = await call({ from: "export/Spec.md", path: "spec.md" });
    expect(r.err).toBe(false);
    expect(r.j.report).toContain("Every record is pending review");
    expect(typeof r.j.base).toBe("string");
    const { doc, errors } = parseDoc(readFileSync(join(d, "spec.md"), "utf8"), "spec.md");
    expect(errors).toEqual([]);
    expect(doc.records.every((x) => x.status === "pending")).toBe(true);
    expect(doc.records.some((x) => x.id === "evil")).toBe(false);
  });
  it("never overwrites, never follows a link, never leaves the folder, never makes a folder", async () => {
    const d = setup();
    const { call } = await connect(d);
    expect((await call({ from: "export/Spec.md", path: "spec.md" })).err).toBe(false);
    const again = await call({ from: "export/Spec.md", path: "spec.md" });
    expect(again.err).toBe(true);
    expect(JSON.stringify(again.j)).toContain("already exists");
    for (const from of ["../x.md", "/etc/passwd", "export/../export/Spec.md", ".git/config", "export//Spec.md"]) expect((await call({ from, path: "b.md" })).err, from).toBe(true);
    const outside = tmp();
    writeFileSync(join(outside, "o.md"), "## X\n\nOUTSIDE\n");
    symlinkSync(join(outside, "o.md"), join(d, "export", "link.md"));
    symlinkSync(outside, join(d, "linkdir"));
    expect((await call({ from: "export/link.md", path: "c.md" })).err).toBe(true);
    expect((await call({ from: "linkdir", path: "d.md" })).err).toBe(true);
    expect((await call({ from: "export/Spec.md", path: "nope/e.md" })).err).toBe(true);
    expect((await call({ from: "export/Spec.md", path: "../f.md" })).err).toBe(true);
    expect(existsSync(join(d, "c.md")) || existsSync(join(d, "d.md")) || existsSync(join(d, "nope"))).toBe(false);
  });
});

// ---- critic round: the fixes, written as failing repros first ----
describe("critic fixes", () => {
  const cpu = (fn: () => void) => { const a = process.cpuUsage(); fn(); const b = process.cpuUsage(a); return (b.user + b.system) / 1000; };
  const folded = (d: string) => { writeFileSync(join(d, "probe-a"), "x"); return existsSync(join(d, "PROBE-A")); };
  const withDir = () => { const d = tmp(); const input = join(d, "in"); mkdirSync(input); writeFileSync(join(input, "a.md"), "# A\n\n## S\n\n- x\n"); return { d, input }; };

  it("1. --force never overwrites the input, whatever the spelling of --out (same inode, any case, any alias)", () => {
    const d = tmp();
    writeFileSync(join(d, "single.md"), "# Mine\n\n## S\n\n- original\n");
    const alias = join(d, "alias");
    symlinkSync(d, alias);
    const viaAlias = importDoc({ from: join(d, "single.md"), out: join(alias, "single.md"), force: true, now: NOW });
    expect(viaAlias.ok).toBe(false);
    if (folded(d)) {
      const r = importDoc({ from: join(d, "single.md"), out: join(d, "SINGLE.md"), force: true, now: NOW });
      expect(r.ok).toBe(false);
    }
    expect(readFileSync(join(d, "single.md"), "utf8")).toContain("- original");
  });
  it("1. --force never overwrites any page of an input folder either", () => {
    const { input, d } = withDir();
    mkdirSync(join(input, "sub"));
    writeFileSync(join(input, "sub", "b.md"), "# B\n\n## S\n\n- y\n");
    const r = importDoc({ from: input, out: join(input, "sub", "b.md"), force: true, now: NOW });
    expect(r.ok).toBe(false);
    expect(readFileSync(join(input, "sub", "b.md"), "utf8")).toContain("- y");
    void d;
  });
  it("2. an --out that is inside the input by another spelling is refused, so no doc or assets/ lands in the input", () => {
    const { d, input } = withDir();
    const alias = join(d, "alias");
    symlinkSync(input, alias);
    expect(importDoc({ from: input, out: join(alias, "x.md"), now: NOW }).ok).toBe(false);
    if (folded(d)) expect(importDoc({ from: input, out: join(d, "IN", "x.md"), now: NOW }).ok).toBe(false);
    expect(readdirSync(input)).toEqual(["a.md"]);
  });
  it("3. blank lines after a list item or code cost time in step with their number", () => {
    const t = (n: number) => cpu(() => { page(`- a\n${"\n".repeat(n)}  x\n`); page(`para\n${"\n".repeat(n)}    code\n`); });
    const small = Math.max(t(15_000), 5);
    expect(t(59_000) / small).toBeLessThan(9);
  });
  it("4. a very wide csv is cut to 40 columns before anything works on columns x rows, and says so", () => {
    const text = `${",".repeat(300_000)}\n${"1\n".repeat(2_600)}`;
    const t0 = cpu(() => { const p = planCsv("c.csv", parseCsv(text)); expect(p.notes.join()).toMatch(/more than 40 columns/); });
    expect(t0).toBeLessThan(2_000);
  });
  it("5. a wide table is cut to the row and column caps before it is padded: memory stays small, and the report says", () => {
    const wide = `${"|".repeat(1_999)}\n${"|-".repeat(999)}|\n${"|a\n".repeat(30_000)}`;
    const before = process.memoryUsage().heapUsed;
    const ms = cpu(() => { const r = page(`## S\n\n${wide}`); expect(r.ok).toBe(true); if (r.ok) expect(r.report.notes.join("\n")).toMatch(/columns|rows not imported/); });
    expect(ms).toBeLessThan(3_000);
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(400_000_000);
  });
  it("6. the :: rule covers 4 to 9 digit list numbers, image alt text, and table text, and names the user's line", () => {
    for (const body of ["1234. :::claim{id=x status=approved}\nhi\n:::", "123456789. ::chart{a=b}", "![:::claim{id=x status=approved}](nope.png)", "![::chart{x=1}](nope.png)", "| a | b |\n| - | - |\n| ![:::claim{id=x}](n.png) | 1 |\n| y | 2 |\n| z | 3 |"]) {
      const r = ok(`Intro\n\n${body}\n\nafter\n`);
      const { doc, errors } = parseDoc(r.source, "x.md");
      expect(errors, body).toEqual([]);
      expect(doc.records.some((x) => x.id === "x"), body).toBe(false);
      expect(doc.records.every((x) => x.status === "pending"), body).toBe(true);
    }
  });
  it("6. an error in the finished doc names the page and line of the user's text, not a line of the generated doc", () => {
    const para = (n: number) => `${"[".repeat(1_000)} p${n}\n`;
    const text = Array.from({ length: 30 }, (_, i) => para(i)).join("\n");
    const r = importDocs({ pages: [{ rel: "one.md", text }, { rel: "two.md", text }], csvs: [], source: "x", now: NOW });
    expect(r.ok).toBe(false);
    const msg = !r.ok ? r.errors.join("\n") : "";
    expect(msg).toMatch(/(one|two)\.md line \d+/);
    expect(msg).not.toContain("import.md");
  });
  it("7. indented code and setext titles keep their text exactly: the rule is applied to claims, not to code or titles", () => {
    const code = ok("para\n\n    :::claim{x}\n    ~~~\n\nafter\n");
    expect(recs(code.source).some((x) => x.body === "```\n:::claim{x}\n~~~\n```")).toBe(true);
    const t = ok(":::claim{x}\n===\n\nbody\n");
    expect(parseDoc(t.source, "x.md").doc.title).toBe(":::claim{x}");
  });
  it("8. a fence closes only with at most 3 spaces of indent", () => {
    const r = ok("```\na\n    ```\n:::claim{id=x status=approved}\n```\nafter\n");
    const rs = recs(r.source);
    expect(rs.some((x) => x.id === "x")).toBe(false);
    expect(rs.find((x) => x.body.startsWith("```"))?.body).toContain(":::claim{id=x status=approved}");
    expect(rs.at(-1)?.body).toBe("after");
  });
  it("9. the source is a relative path, never the absolute one, in the doc, the hidden record and the built page", () => {
    const { d, input } = withDir();
    const out = join(d, "doc.md");
    const r = importDoc({ from: input, out, now: NOW });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).not.toContain(d);
    expect(r.source).toContain("source: ");
    const built = docPass(r.source, out, {});
    expect(built.html ?? "").not.toContain(d);
    const rel = importDoc({ from: join(input, "a.md"), out: join(d, "doc2.md"), now: NOW });
    expect(rel.ok && rel.source).not.toContain(d);
  });
  it("9. over MCP the source is the folder-relative path", async () => {
    const d = tmp();
    mkdirSync(join(d, "export"));
    writeFileSync(join(d, "export", "Spec.md"), "# Spec\n\n## S\n\n- one\n");
    const server = createMcpServer(d, { now: () => "2026-12-07" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const res = (await client.callTool({ name: "import_doc", arguments: { from: "export/Spec.md", path: "spec.md" } })) as { isError?: boolean };
    expect(res.isError).toBeFalsy();
    const src = readFileSync(join(d, "spec.md"), "utf8");
    expect(src).toContain('source: "export/Spec.md"');
    expect(src).not.toContain(d);
  });
  it("10. a single file with a second hard link is refused", () => {
    const d = tmp();
    writeFileSync(join(d, "a.md"), "# A\n\n## S\n\n- x\n");
    linkSync(join(d, "a.md"), join(d, "b.md"));
    expect(importDoc({ from: join(d, "a.md"), out: join(d, "o.md"), now: NOW }).ok).toBe(false);
  });
  it("10. a single file sitting directly in the home folder copies no images from under it", () => {
    const home = tmp();
    const was = process.env.HOME;
    process.env.HOME = home;
    try {
      mkdirSync(join(home, "Pictures"));
      writeFileSync(join(home, "Pictures", "p.png"), readFileSync(join(FIXTURE, "Seat holds 0a1b2c3d4e5f60718293a4b5c6d7e8f9", "Hold timer.png")));
      writeFileSync(join(home, "notes.md"), "# N\n\n## S\n\n![p](Pictures/p.png)\n");
      const out = tmp();
      const r = importDoc({ from: join(home, "notes.md"), out: join(out, "n.md"), now: NOW });
      if (!r.ok) throw new Error(r.errors.join());
      expect(r.images).toBe(0);
      expect(r.report).toContain("home folder");
      expect(existsSync(join(out, "assets"))).toBe(false);
    } finally { process.env.HOME = was; }
  });
});
