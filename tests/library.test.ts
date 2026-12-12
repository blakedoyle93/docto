// Slice 6: the library. Scanning a folder, building every doc with the one pass, the index page and its search
// index, what may be written where, the library-level check and the per-doc share folder.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseHtml } from "./fake-dom.js";
import { LIBRARY_MAX_DOCS, collectLibrary, gitDays, libraryGaps, libraryCheck, looksLikeDoc, outputRefusal, scrubLocalPaths, shareDoc, walkMarkdown, writeLibrary } from "../src/library.js";
import { buildSearchIndex, libSearch, libSnippet, libTokens, type Passage } from "../src/library-search.js";
import { renderLibrary } from "../src/library-view.js";
import { LIMITS } from "../src/limits.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { NAME } from "../src/brand.js";
import { scanHtml } from "./html-scan.js";
import { CLAIM, HOSTILE, NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

const collect = (root: string, extra: Record<string, unknown> = {}) => {
  const pages = new Map<string, string>();
  const lib = collectLibrary(root, { now: NOW, onPage: (e, html) => pages.set(e.slug, html), ...extra });
  return { lib, pages };
};
const entry = (lib: ReturnType<typeof collect>["lib"], rel: string) => {
  const e = lib.entries.find((x) => x.rel === rel);
  if (!e) throw new Error(`no entry ${rel} in ${lib.entries.map((x) => x.rel).join(", ")}`);
  return e;
};

describe("library: which files are docs", () => {
  it("takes markdown with our frontmatter and records, in nested folders, and nothing else", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "Alpha" }));
    put(root, "team/deep/b.md", docSource({ title: "Beta" }));
    put(root, "README.md", "# Just a readme\n\nNo records here.\n");
    put(root, "notes.md", "---\ntitle: Notes\n---\n\nFrontmatter but no records and no sections.\n");
    put(root, "page.html", "<p>not markdown</p>");
    const { lib } = collect(root);
    expect(lib.entries.map((e) => e.rel)).toEqual(["a.md", "team/deep/b.md"]);
    expect(lib.other).toBe(2);
    expect(looksLikeDoc(docSource({ title: "x" }))).toBe(true);
    expect(looksLikeDoc("\uFEFF" + docSource({ title: "x" }))).toBe(true);
    expect(looksLikeDoc("# heading\n\n:::claim{id=a section=s}\nno frontmatter\n:::\n")).toBe(false);
  });

  it("skips node_modules, .git, hidden folders and hidden files", () => {
    const root = tempDir();
    put(root, "ok.md", docSource({ title: "Ok" }));
    for (const rel of ["node_modules/pkg/doc.md", ".git/doc.md", ".hidden/doc.md", "sub/.secret.md", "sub/node_modules/x.md"]) put(root, rel, docSource({ title: rel }));
    expect(collect(root).lib.entries.map((e) => e.rel)).toEqual(["ok.md"]);
  });

  it("never follows a link out of the folder, to a file or to a folder, and says it skipped them", () => {
    const root = tempDir();
    const outside = tempDir("outside");
    put(outside, "secret.md", docSource({ title: "Outside secret" }));
    put(outside, "dir/inner.md", docSource({ title: "Outside inner" }));
    put(root, "ok.md", docSource({ title: "Ok" }));
    symlinkSync(join(outside, "secret.md"), join(root, "link.md"));
    symlinkSync(join(outside, "dir"), join(root, "linked-dir"));
    const { lib, pages } = collect(root);
    expect(lib.entries.map((e) => e.title)).toEqual(["Ok"]);
    expect(lib.skipped.map((s) => s.rel).sort()).toEqual(["link.md", "linked-dir"]);
    for (const s of lib.skipped) expect(s.reason).toMatch(/link/);
    for (const html of pages.values()) expect(html.includes("Outside")).toBe(false);
  });

  it("a link that stays inside the folder is not read twice", () => {
    const root = tempDir();
    put(root, "real/a.md", docSource({ title: "Once" }));
    symlinkSync(join(root, "real"), join(root, "again"));
    expect(collect(root).lib.entries.map((e) => e.rel)).toEqual(["real/a.md"]);
  });

  it("a file or folder with a control character in its name is skipped and named without it", () => {
    const root = tempDir();
    put(root, "ok.md", docSource({ title: "Ok" }));
    put(root, "bad\nname.md", docSource({ title: "Line break in the name" }));
    put(root, "dir\u001b[31m/in.md", docSource({ title: "Escape in the folder name" }));
    const { lib } = collect(root);
    expect(lib.entries.map((e) => e.rel)).toEqual(["ok.md"]);
    expect(lib.skipped.map((s) => s.rel).sort()).toEqual(["bad?name.md", "dir?[31m"]);
  });

  it("skips a file over the doc size limit without reading it as a doc", () => {
    const root = tempDir();
    put(root, "ok.md", docSource({ title: "Ok" }));
    put(root, "huge.md", docSource({ title: "Huge" }) + "x".repeat(LIMITS.docChars + 10));
    const { lib } = collect(root);
    expect(lib.entries.map((e) => e.rel)).toEqual(["ok.md"]);
    expect(lib.skipped).toHaveLength(1);
    expect(lib.skipped[0]!.rel).toBe("huge.md");
    expect(lib.skipped[0]!.reason).toMatch(/limit/);
  });

  it("stops at the doc cap and says so", () => {
    expect(LIBRARY_MAX_DOCS).toBe(2000);
    const root = tempDir();
    for (let i = 0; i < 6; i++) put(root, `d${i}.md`, docSource({ title: `Doc ${i}` }));
    const { lib } = collect(root, { maxDocs: 4 });
    expect(lib.entries).toHaveLength(4);
    expect(lib.capped).toBe(true);
    const html = renderLibrary(lib);
    const note = /<p class="lib-cap"[^>]*>([^<]*)</.exec(html);
    expect(note?.[1]).toMatch(/first 4 docs/);
    expect(collect(root, { maxDocs: 6 }).lib.capped).toBe(false);
  });

  it("a library that runs out of time lists the docs it did not reach, each with the reason, and keeps the ones it built", () => {
    const root = tempDir();
    for (let i = 0; i < 5; i++) put(root, `d${i}.md`, docSource({ title: `Doc ${i}` }));
    // A clock that moves a second each time it is read: no real time is spent or measured.
    let t = 0;
    const { lib, pages } = collect(root, { totalBudgetMs: 2500, clock: () => { const now = t; t += 1000; return now; } });
    expect(lib.entries.map((e) => !!e.error)).toEqual([false, false, true, true, true]);
    expect([...pages.keys()]).toEqual(["d0", "d1"]);
    expect(lib.entries[2]!.error!.message).toMatch(/time budget/);
    expect(collect(root).lib.entries.every((e) => !e.error)).toBe(true);
  });

  it("walks the tree once per folder, in name order", () => {
    const root = tempDir();
    for (const rel of ["b/2.md", "a/1.md", "c.md"]) put(root, rel, docSource({ title: rel }));
    expect(walkMarkdown(root).files.map((f) => f.rel)).toEqual(["a/1.md", "b/2.md", "c.md"]);
  });
});

describe("library: what a card knows about its doc", () => {
  const root = tempDir();
  put(root, "plan.md", docSource({
    title: "Seat holds", status: "decided",
    front: "created: 2026-10-01\nshared: 2026-10-05\nowner: Ada Lovelace\ntags: [checkout, payments, 42]\n",
    body: claim("c1", "Holds expire early.") + claim("c2", "Banks are slow.", "status=pending") + claim("c3", "Third.", "status=pending")
      + `:::conflict{id=x1 section=s audience=po,eng,vis depth=detail between=c1,c2 status=approved}\nThey disagree.\n:::\n\n`
      + decision("d-old", "Keep the ten minute hold.", "status=approved date=2026-10-02 source=verbal decided_by=Grace")
      + decision("d-new", "Renew the hold when approval starts.", "status=approved date=2026-11-20 source=slack decided_by=Ada supersedes=d-old")
      + decision("d-maybe", "Maybe drop holds entirely.", "status=pending state=proposed"),
  }), "2026-12-01");
  put(root, "broken.md", docSource({ title: "Broken", body: `:::claim{id=c1 section=nowhere}\nBad section.\n:::\n` }));
  put(root, "sub/plan.md", docSource({ title: "Other plan", status: "researching" }), "2026-06-01");
  const { lib, pages } = collect(root);

  it("title, status, dates, counts, pending, conflicts, owner and tags", () => {
    const e = entry(lib, "plan.md");
    expect(e).toMatchObject({ title: "Seat holds", status: "decided", created: "2026-10-01", shared: "2026-10-05", updated: "2026-11-20", updatedFrom: "decision", fileDay: "2026-12-01", sections: 2, records: 7, pending: 3, conflicts: 1, owner: "Ada Lovelace", tags: ["checkout", "payments", "42"] });
  });

  it("the latest decision with its date, title and state, and every decision for the Decisions view", () => {
    const e = entry(lib, "plan.md");
    expect(e.latest).toMatchObject({ id: "d-new", date: "2026-11-20", state: "made", by: "Ada", title: "Renew the hold when approval starts." });
    const states = Object.fromEntries(e.decisions.map((d) => [d.id, d.state]));
    expect(states).toEqual({ "d-old": "superseded", "d-new": "made", "d-maybe": "proposed" });
    expect(e.decisions.find((d) => d.id === "d-maybe")!.pending).toBe(true);
  });

  it("a doc that does not parse is listed with its error and the rest are built", () => {
    const e = entry(lib, "broken.md");
    expect(e.error?.message).toMatch(/nowhere/);
    expect(e.error?.line).toBeGreaterThan(0);
    expect(pages.has(e.slug)).toBe(false);
    expect([...pages.keys()].sort()).toEqual(["plan", "sub-plan"]);
  });

  it("slugs are flat, unique file names and never 'index'", () => {
    const r = tempDir();
    for (const rel of ["index.md", "a/b.md", "a-b.md", "A B!.md", "\u00FCn\u00EFcode/\u65E5\u672C.md"]) put(r, rel, docSource({ title: rel }));
    const slugs = collect(r).lib.entries.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) { expect(s).toMatch(/^[a-z0-9][a-z0-9-]*$/); expect(s).not.toBe("index"); }
  });

  it("needs attention: pending in a decided doc, open conflicts, and no change for N days on a doc still in flight", () => {
    expect(entry(lib, "plan.md").attention.map((a) => a.kind).sort()).toEqual(["conflicts", "pending"]);
    const stale = entry(lib, "sub/plan.md").attention;
    expect(stale.map((a) => a.kind)).toEqual(["stale"]);
    expect(stale[0]!.text).toMatch(/189 days/);
    const r = tempDir();
    put(r, "shipped.md", docSource({ title: "Shipped long ago", status: "shipped" }), "2025-01-01");
    put(r, "fresh.md", docSource({ title: "Fresh", status: "researching" }), "2026-12-01");
    put(r, "edge.md", docSource({ title: "Edge", status: "researching" }), "2026-09-08");
    const l = collect(r, { staleDays: 90 }).lib;
    expect(entry(l, "shipped.md").attention).toEqual([]);
    expect(entry(l, "fresh.md").attention).toEqual([]);
    expect(entry(l, "edge.md").attention.map((a) => a.kind)).toEqual(["stale"]);
    expect(entry(collect(r, { staleDays: 91 }).lib, "edge.md").attention).toEqual([]);
  });

  it("a built doc carries a Library link only in a library build", () => {
    const linksTo = (html: string) => scanHtml(html).filter((t) => t.tag === "a" && t.attrs.href === "index.html");
    expect(linksTo(pages.get("plan")!)).toHaveLength(1);
    const single = renderDoc(parseDoc(docSource({ title: "Single" }), "s.md").doc, undefined, { standalone: true });
    expect(linksTo(single)).toHaveLength(0);
  });
});

describe("library: the index page", () => {
  const root = tempDir();
  put(root, "a.md", docSource({ title: "Alpha", status: "decided", body: CLAIM + decision("d1", "Ship the cache.") }), "2026-12-01");
  put(root, "b.md", docSource({ title: "Beta" }), "2026-12-02");
  const { lib } = collect(root);
  const html = renderLibrary(lib);
  const tags = scanHtml(html);

  it("is one file a build would call its own, with the script named by hash and no connection allowed", () => {
    expect(html.startsWith('<!doctype html>\n<html lang="en">')).toBe(true);
    expect(/<title>([^<]*)<\/title>/.exec(html)![1]).toBe(`Library · ${NAME}`);
    const csp = tags.find((t) => t.tag === "meta" && t.attrs["http-equiv"] === "Content-Security-Policy")!.attrs.content!;
    const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)![1]!;
    // Two scripts are named by hash, and only those run: the theme script in the head (no flash of the wrong theme) and the page's own.
    const sha = (t: string) => `'sha256-${createHash("sha256").update(t, "utf8").digest("base64")}'`;
    const head = /<head>[\s\S]*?<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    expect(csp).toContain(`script-src ${sha(head)} ${sha(script)};`);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("asks the network for nothing: every address is a doc of this library or a place in the page", () => {
    const slugs = new Set(lib.entries.map((e) => `${e.slug}.html`));
    for (const t of tags) {
      for (const k of ["src", "srcset", "action", "poster", "data"]) if (t.tag !== "html") expect(t.attrs[k] === undefined || t.attrs[k]!.startsWith("data:"), `${t.tag} ${k}`).toBe(true);
      if (t.attrs.href !== undefined) {
        const h = t.attrs.href;
        expect(h.startsWith("data:") || h.startsWith("#") || slugs.has(h.split("#")[0]!), h).toBe(true);
      }
    }
    // The theme script in the head, the data block and the page script.
    expect(tags.filter((t) => t.tag === "script").map((t) => t.attrs.type ?? "")).toEqual(["", "application/json", "module"]);
    expect(tags.filter((t) => t.tag === "link").every((t) => t.attrs.rel === "icon")).toBe(true);
  });

  it("links a decision into its doc at the record, in the page's address form", () => {
    const dec = tags.find((t) => t.tag === "a" && t.attrs.href === "a.html#r=d1");
    expect(dec).toBeTruthy();
  });

  it("with no docs it says how to make one, and offers no controls that would do nothing", () => {
    const empty = renderLibrary(collect(tempDir()).lib);
    const t = scanHtml(empty);
    expect(t.find((x) => x.attrs.id === "lib-empty")).toBeTruthy();
    expect(t.find((x) => x.attrs.id === "lib-q")).toBeUndefined();
    expect(t.filter((x) => x.tag === "li")).toHaveLength(0);
  });
});

describe("library: search index", () => {
  const P = (kind: Passage["kind"], text: string, at = ""): Passage => ({ kind, at, text });

  it("words are lowercased, accents folded, and split on anything that is not a letter or digit", () => {
    expect(libTokens("Caf\u00E9-Na\u00EFve  HOLD_TTL 2026!")).toEqual(["cafe", "naive", "hold", "ttl", "2026"]);
    expect(libTokens("")).toEqual([]);
  });

  it("matches the start of a word, and every word asked for must be in the doc", () => {
    const ix = buildSearchIndex([[P(0, "Seat holds"), P(2, "Payment approval is slow")], [P(0, "Refund policy"), P(2, "Seats are refunded")]]);
    expect(libSearch(ix, "pay")!.map((h) => h.d)).toEqual([0]);
    expect(libSearch(ix, "seat")!.map((h) => h.d)).toEqual([0, 1]);
    expect(libSearch(ix, "eat")!).toEqual([]);
    expect(libSearch(ix, "seat refund")!.map((h) => h.d)).toEqual([1]);
    expect(libSearch(ix, "seat zebra")!).toEqual([]);
    expect(libSearch(ix, "   ")).toBeNull();
  });

  it("ranks a title above a decision above a claim above other text", () => {
    const ix = buildSearchIndex([[P(0, "Other"), P(3, "cache in passing")], [P(0, "Claimed"), P(2, "cache claim")], [P(0, "Decided"), P(1, "cache decision")], [P(0, "Cache")]]);
    expect(libSearch(ix, "cache")!.map((h) => h.d)).toEqual([3, 2, 1, 0]);
  });

  it("points a hit at the passage that matched best, with where it is in the doc", () => {
    const ix = buildSearchIndex([[P(0, "Holds"), P(3, "the bank is slow", "r=e1"), P(1, "Tell the bank first", "r=d1")]]);
    const hit = libSearch(ix, "bank")![0]!;
    expect(ix.pa[hit.p]).toBe("r=d1");
    expect(ix.pt[hit.p]).toBe("Tell the bank first");
  });

  it("a snippet is the passage around the match, the matched letters marked, never more than asked", () => {
    const long = `${"lead in words ".repeat(30)}the payment approval window ${"and trailing words ".repeat(30)}`;
    const parts = libSnippet(long, "appro", 120);
    expect(parts.filter((p) => p[1]).map((p) => p[0])).toEqual(["appro"]);
    const text = parts.map((p) => p[0]).join("");
    expect(text.length).toBeLessThanOrEqual(122);
    expect(text.startsWith("\u2026")).toBe(true);
    expect(text.endsWith("\u2026")).toBe(true);
    expect(libSnippet("Caf\u00E9 culture", "cafe").filter((p) => p[1]).map((p) => p[0])).toEqual(["Caf\u00E9"]);
    expect(libSnippet("no match here", "zebra").some((p) => p[1])).toBe(false);
  });

  it("a snippet never cuts an emoji in half", () => {
    const text = "\u{1F419}".repeat(200) + " octopus";
    for (const max of [20, 21, 33]) {
      for (const [t] of libSnippet(text, "zzz", max)) expect(t.isWellFormed()).toBe(true);
      for (const [t] of libSnippet(text, "octo", max)) expect(t.isWellFormed()).toBe(true);
    }
  });

  it("is built once for 2,000 docs and answers from the term list, not by reading every passage", () => {
    const words = ["hold", "seat", "bank", "refund", "queue", "cache", "ticket", "organiser", "payment", "window"];
    const docs = Array.from({ length: 2000 }, (_, i) => [P(0, `Doc ${i} about ${words[i % 10]}`), P(1, `We decided on ${words[(i + 3) % 10]} in week ${i % 52}`, `r=d${i}`), P(2, `Unique${i} claim about ${words[(i + 5) % 10]}`, `r=c${i}`)]);
    const ix = buildSearchIndex(docs);
    expect(ix.n).toBe(2000);
    expect(ix.pt).toHaveLength(6000);
    expect([...ix.terms]).toEqual([...ix.terms].sort());
    expect(libSearch(ix, "unique1999")!.map((h) => h.d)).toEqual([1999]);
    const hits = libSearch(ix, "cache")!;
    expect(hits).toHaveLength(600);
    expect(hits[0]!.d % 10).toBe(5);
    // The same index after a round trip through the page's JSON block.
    const again = JSON.parse(JSON.stringify(ix));
    expect(libSearch(again, "week 7 seat")!.length).toBe(libSearch(ix, "week 7 seat")!.length);
  });

  it("keeps to a text budget: the first passages of each doc are kept whole, the rest are cut and counted", () => {
    const docs = Array.from({ length: 10 }, () => [P(0, "Title words"), P(1, "decision ".repeat(50)), P(2, "tailword ".repeat(500))]);
    const ix = buildSearchIndex(docs, { perDoc: 600 });
    expect(ix.cut).toBe(10);
    expect(ix.pt.reduce((a, t) => a + t.length, 0)).toBeLessThanOrEqual(6000);
    expect(libSearch(ix, "title")!).toHaveLength(10);
    expect(libSearch(ix, "decision")!).toHaveLength(10);
    expect(buildSearchIndex(docs).cut).toBe(0);
  });
});

describe("library: hostile text stays text", () => {
  const root = tempDir();
  const longTitle = "L".repeat(10_000);
  put(root, "evil.md", docSource({
    title: `${HOSTILE.script} ${HOSTILE.quotes}`, status: "decided",
    front: `owner: ${JSON.stringify(HOSTILE.script)}\ntags: [${JSON.stringify(HOSTILE.script)}, ${JSON.stringify(HOSTILE.rtl)}, ${JSON.stringify(HOSTILE.emoji)}]\n`,
    body: claim("c1", `${HOSTILE.script} ${HOSTILE.rtl} ${HOSTILE.emoji}`) + decision("d1", `${HOSTILE.quotes} ${HOSTILE.script}`, `status=approved date=2026-11-01 source=verbal decided_by=Eve`),
  }));
  put(root, "long.md", docSource({ title: longTitle }));
  put(root, "rtl.md", docSource({ title: `${HOSTILE.rtl} ${HOSTILE.emoji}` }));
  const { lib } = collect(root);
  const html = renderLibrary(lib);
  const tags = scanHtml(html);

  it("no tag, attribute or address in the page comes from a doc's text", () => {
    expect(tags.filter((t) => t.tag === "script")).toHaveLength(3);
    expect(tags.filter((t) => t.tag === "img" || t.tag === "iframe" || t.tag === "object" || t.tag === "b")).toHaveLength(0);
    for (const t of tags) for (const k of Object.keys(t.attrs)) expect(k.startsWith("on"), `${t.tag} ${k}`).toBe(false);
  });

  it("the data block cannot end its own script element", () => {
    const block = /<script type="application\/json" id="[\w-]+">([\s\S]*?)<\/script>/.exec(html)![1]!;
    expect(block.includes("<")).toBe(false);
    const data = JSON.parse(block) as { pt: string[] };
    expect(data.pt.some((t) => t.includes("<script>window.pwned=1</script>"))).toBe(true);
  });

  it("a 10,000 character title is shown cut, and the page stays small", () => {
    const e = lib.entries.find((x) => x.rel === "long.md")!;
    expect(e.title).toHaveLength(10_000);
    const shown = [...html.matchAll(/L{100,}/g)].map((m) => m[0].length);
    expect(Math.max(...shown)).toBeLessThanOrEqual(400);
  });
});

describe("library: page weight", () => {
  it("200 docs the size of the examples make an index page under 5 MB", () => {
    const sources = ["decision-trail.md", "doctopus-research.md", "problem-doc.md"].map((f) => readFileSync(`examples/${f}`, "utf8"));
    const root = tempDir("weight");
    for (let i = 0; i < 6; i++) put(root, `doc-${i}.md`, sources[i % 3]!);
    const { lib } = collect(root);
    expect(lib.entries.every((e) => !e.error)).toBe(true);
    // The other 194 are the same six entries again: the page is drawn from entries, so its weight is what 200 files give.
    const many = { ...lib, entries: Array.from({ length: 200 }, (_, i) => ({ ...lib.entries[i % 6]!, slug: `doc-${i}`, rel: `doc-${i}.md` })) };
    const html = renderLibrary(many);
    const bytes = Buffer.byteLength(html);
    expect(bytes).toBeLessThan(5 * 1024 * 1024);
    expect(scanHtml(html).filter((t) => t.tag === "li" && t.attrs.class?.split(" ").includes("card"))).toHaveLength(200);
  });
});

describe("library: what may be written", () => {
  it("writes the index and one page per doc into the out folder, and lists them", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "Alpha" }));
    put(root, "sub/b.md", docSource({ title: "Beta" }));
    const out = join(tempDir("out"), "site");
    const res = writeLibrary(root, out, { now: NOW });
    expect(res.ok).toBe(true);
    expect(readdirSync(out).sort()).toEqual(["a.html", "index.html", "sub-b.html"]);
    if (res.ok) expect(res.written.map((w) => w.slice(out.length + 1)).sort()).toEqual(["a.html", "index.html", "sub-b.html"]);
    // A second run replaces its own pages.
    expect(writeLibrary(root, out, { now: NOW }).ok).toBe(true);
  });

  it("refuses the whole build when a file it would write is someone else's, and writes nothing", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "Alpha" }));
    put(root, "b.md", docSource({ title: "Beta" }));
    const out = tempDir("out");
    writeFileSync(join(out, "b.html"), "<html><body>My own page</body></html>");
    const res = writeLibrary(root, out, { now: NOW });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/b\.html/);
    expect(readdirSync(out)).toEqual(["b.html"]);
    expect(readFileSync(join(out, "b.html"), "utf8")).toBe("<html><body>My own page</body></html>");
  });

  it("refuses to write through a link, onto a file used as the folder, or over a foreign index", () => {
    const out = tempDir("out");
    const elsewhere = tempDir("elsewhere");
    writeFileSync(join(elsewhere, "target.html"), "");
    symlinkSync(join(elsewhere, "target.html"), join(out, "a.html"));
    expect(outputRefusal(out, ["a.html", "index.html"])).toMatch(/link/);
    const file = join(tempDir("f"), "not-a-folder");
    writeFileSync(file, "x");
    expect(outputRefusal(file, ["index.html"])).toMatch(/not a folder/);
    const out2 = tempDir("out2");
    writeFileSync(join(out2, "index.html"), "<h1>Company intranet</h1>");
    expect(outputRefusal(out2, ["index.html"])).toMatch(/index\.html/);
    expect(outputRefusal(join(out2, "fresh"), ["index.html"])).toBeNull();
  });

  it("never writes a source doc's folder full of pages when the out folder is the library itself: pages only, docs untouched", () => {
    const root = tempDir();
    const src = docSource({ title: "Alpha" });
    put(root, "a.md", src);
    expect(writeLibrary(root, root, { now: NOW }).ok).toBe(true);
    expect(readFileSync(join(root, "a.md"), "utf8")).toBe(src);
    expect(readdirSync(root).sort()).toEqual(["a.html", "a.md", "index.html"]);
  });
});

describe("library --check", () => {
  it("a clean library has no errors and no warnings", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "Alpha" }));
    put(root, "b.md", docSource({ title: "Beta" }));
    expect(libraryCheck(collect(root).lib)).toEqual({ errors: [], warnings: [] });
  });

  it("two docs with one file name, and two with one title, are named together", () => {
    const root = tempDir();
    put(root, "x/plan.md", docSource({ title: "Plan A" }));
    put(root, "y/plan.md", docSource({ title: "Plan B" }));
    put(root, "one.md", docSource({ title: "Same title" }));
    put(root, "two.md", docSource({ title: "same  TITLE" }));
    const { warnings, errors } = libraryCheck(collect(root).lib);
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(2);
    expect(warnings.find((w) => w.includes("x/plan.md") && w.includes("y/plan.md"))).toMatch(/file name/);
    expect(warnings.find((w) => w.includes("one.md") && w.includes("two.md"))).toMatch(/title/);
  });

  it("a decision that supersedes a decision of another doc is explained, not just 'unknown id'", () => {
    const root = tempDir();
    put(root, "old.md", docSource({ title: "Old", body: decision("d-hold", "Keep the hold.") }));
    put(root, "new.md", docSource({ title: "New", body: decision("d-renew", "Renew it.", "status=approved date=2026-11-02 source=verbal supersedes=d-hold") }));
    put(root, "lost.md", docSource({ title: "Lost", body: decision("d-x", "Replace it.", "status=approved date=2026-11-02 source=verbal supersedes=d-nowhere") }));
    const { errors } = libraryCheck(collect(root).lib);
    const cross = errors.filter((e) => e.includes("old.md"));
    expect(cross).toHaveLength(1);
    expect(cross[0]).toMatch(/^new\.md:\d+: /);
    expect(cross[0]).toContain("d-hold");
    expect(errors.some((e) => e.startsWith("lost.md:") && e.includes("d-nowhere"))).toBe(true);
    expect(errors.some((e) => e.startsWith("lost.md:") && e.includes("another doc"))).toBe(false);
  });

  it("a link to a record of another doc is checked: the doc must be in the library and hold that record", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "A", body: claim("c1", "See b.md#r=c9 and b.md#r=nope and gone.md#r=c1, and sub/c.md#lens=eng&r=c1.") }));
    put(root, "b.md", docSource({ title: "B", body: claim("c9", "Target.") }));
    put(root, "sub/c.md", docSource({ title: "C", body: claim("c1", "Back to ../a.md#r=c1 and b.html#r=c9 and b.html#r=zip.") }));
    const { warnings } = libraryCheck(collect(root).lib);
    expect(warnings).toHaveLength(3);
    expect(warnings.find((w) => w.startsWith("a.md:") && w.includes("nope"))).toMatch(/no record/);
    expect(warnings.find((w) => w.startsWith("a.md:") && w.includes("gone.md"))).toMatch(/not in this library/);
    expect(warnings.find((w) => w.startsWith("sub/c.md:") && w.includes("zip"))).toMatch(/no record/);
  });
});

describe("share: a folder for one doc", () => {
  const review = (id: string, doc: string, text: string) => JSON.stringify({ id, doc, created: "2026-12-01T10:00:00.000Z", reader: "Grace", lens: "po", kind: "comment", text, status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });
  function setup() {
    const root = tempDir("share");
    const file = put(root, "plan.md", docSource({ title: "Plan" }));
    put(root, "other.md", docSource({ title: "Other" }));
    put(root, "reviews/ask-20261201T100000-aaaa11.json", review("ask-20261201T100000-aaaa11", "plan.md", "Is 200 ms the p95 or the mean?"));
    put(root, "reviews/ask-20261201T100001-bbbb22.json", review("ask-20261201T100001-bbbb22", "other.md", "Not this doc's."));
    return { root, file, out: join(tempDir("shared"), "plan") };
  }

  it("writes the page, the doc's own reviews and a readme, and says exactly which files", () => {
    const { file, out } = setup();
    const res = shareDoc(file, out);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(readdirSync(out).sort()).toEqual(["README.txt", "index.html", "reviews-export.json"]);
    expect(res.written.map((w) => w.slice(out.length + 1)).sort()).toEqual(["README.txt", "index.html", "reviews-export.json"]);
    const exp = JSON.parse(readFileSync(join(out, "reviews-export.json"), "utf8"));
    expect(exp).toMatchObject({ format: "docto-reviews", version: 1, doc: "plan.md", title: "Plan" });
    expect(exp.reviews.map((r: { text: string }) => r.text)).toEqual(["Is 200 ms the p95 or the mean?"]);
    const readme = readFileSync(join(out, "README.txt"), "utf8");
    expect(readme).toMatch(/index\.html/);
    expect(readme).toMatch(/nothing is uploaded/i);
    // The shared page is a single-doc build: no Library link, no connection allowed.
    const page = readFileSync(join(out, "index.html"), "utf8");
    expect(scanHtml(page).filter((t) => t.tag === "a" && t.attrs.href === "index.html")).toHaveLength(0);
    expect(page).toContain("connect-src 'none'");
  });

  it("shares again into its own folder, and refuses a folder that holds anything else", () => {
    const { file, out } = setup();
    expect(shareDoc(file, out).ok).toBe(true);
    expect(shareDoc(file, out).ok).toBe(true);
    const mine = tempDir("mine");
    writeFileSync(join(mine, "holiday.jpg"), "not ours");
    const res = shareDoc(file, mine);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not a folder .* made|not empty/i);
    expect(readdirSync(mine)).toEqual(["holiday.jpg"]);
    // Our readme beside a foreign index.html: the index is still someone's work.
    const mixed = tempDir("mixed");
    expect(shareDoc(file, mixed).ok).toBe(true);
    writeFileSync(join(mixed, "index.html"), "<h1>Replaced by hand</h1>");
    const again = shareDoc(file, mixed);
    expect(again.ok).toBe(false);
    expect(readFileSync(join(mixed, "index.html"), "utf8")).toBe("<h1>Replaced by hand</h1>");
  });

  it("a doc that does not parse is not shared and nothing is written", () => {
    const root = tempDir("share");
    const file = put(root, "bad.md", docSource({ title: "Bad", body: `:::claim{id=c1 section=nowhere}\nx\n:::\n` }));
    const out = join(tempDir("shared"), "bad");
    const res = shareDoc(file, out);
    expect(res.ok).toBe(false);
    expect(existsSync(out)).toBe(false);
  });

  it("takes paths on the author's machine out of the page and the reviews, and warns with the line", () => {
    const root = tempDir("share");
    const body = `:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nThe export is at /Users/ada/Desktop/orders.csv and ~/notes/call.md, also C:\\Users\\ada\\dump.txt.\nA URL path like /api/holds and https://example.com/Users/guide stay.\n:::\n\n`
      + `:::evidence{id=e1 section=s audience=po,eng,vis depth=summary for=c1 src="/Users/ada/work/holds.sql" status=approved}\nCounted.\n:::\n`;
    const file = put(root, "plan.md", docSource({ title: "Plan", body }));
    put(root, "reviews/ask-20261201T100000-aaaa11.json", JSON.stringify({ id: "ask-20261201T100000-aaaa11", doc: "plan.md", created: "2026-12-01T10:00:00.000Z", reader: "Grace", lens: "po", kind: "comment", text: "See /Users/grace/proof.png", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
    const out = join(tempDir("shared"), "plan");
    const res = shareDoc(file, out);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const page = readFileSync(join(out, "index.html"), "utf8");
    const json = readFileSync(join(out, "reviews-export.json"), "utf8");
    for (const leaked of ["/Users/ada", "ada/Desktop", "~/notes", "C:\\Users", "/Users/grace", root]) {
      expect(page.includes(leaked), leaked).toBe(false);
      expect(json.includes(leaked), leaked).toBe(false);
    }
    expect(page).toContain("orders.csv");
    expect(page).toContain("/api/holds");
    expect(page).toContain("https://example.com/Users/guide");
    expect(res.warnings.filter((w) => /plan\.md:\d+/.test(w)).length).toBeGreaterThanOrEqual(4);
    expect(res.warnings.some((w) => w.includes("review"))).toBe(true);
    // The source doc is not changed by sharing it.
    expect(readFileSync(file, "utf8")).toBe(docSource({ title: "Plan", body }));
  });

  it("exports only what a reader of the shared page could already see: no hidden record's text, no unapproved answer, no email address", () => {
    const root = tempDir("share");
    const body = claim("c1", "Visible claim.") + `:::claim{id=secret section=s audience=po,eng,vis depth=summary visibility=hidden status=approved}\nThe acquisition price is 4 million.\n:::\n\n`;
    const file = put(root, "plan.md", docSource({ title: "Plan", body }));
    const rv = (id: string, o: Record<string, unknown>) => put(root, `reviews/${id}.json`, JSON.stringify({ id, doc: "plan.md", created: "2026-12-01T10:00:00.000Z", reader: "Grace", lens: "po", kind: "comment", text: "t", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" }, ...o }));
    rv("ask-20261201T100000-aaaa11", { reader: "Grace Hopper <grace@example.com>", text: "A plain comment", replies: [{ ts: "2026-12-02T10:00:00.000Z", by: "ada@example.com", text: "Thanks" }] });
    rv("ask-20261201T100001-bbbb22", { text: "About the hidden one", anchor: { recordId: "secret", quote: "The acquisition price is 4 million.", prefix: "", suffix: "", scope: "passage", recordHash: "" } });
    rv("ask-20261201T100002-cccc33", { kind: "clarify", text: "What does this mean?", answerError: "provider", clientId: "local-1", reply: { outcome: "answered", model: "m", attempts: 1, records: [{ type: "answer", body: "Unapproved guess", cites: [], status: "pending" }, { type: "answer", body: "Approved answer", cites: ["c1"], status: "approved" }, { type: "answer", body: "Flagged guess", cites: [], status: "flagged" }] } });
    rv("ask-20261201T100003-dddd44", { kind: "evidence", text: "Any proof?", reply: { outcome: "answered", model: "m", attempts: 1, records: [{ type: "answer", body: "Only a pending guess", cites: [], status: "pending" }] } });
    rv("ask-20261201T100004-eeee55", { text: "Thrown away", status: "discarded" });
    rv("ask-20261201T100005-ffff66", { text: "On a record that is gone", anchor: { recordId: "nope", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });
    const out = join(tempDir("shared"), "plan");
    const res = shareDoc(file, out);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const json = readFileSync(join(out, "reviews-export.json"), "utf8");
    for (const leak of ["acquisition", "4 million", "example.com", "Unapproved guess", "Flagged guess", "Only a pending guess", "provider", "local-1", "Thrown away", "record that is gone", "hidden one"]) expect(json.includes(leak), leak).toBe(false);
    const exp = JSON.parse(json) as { reviews: { id: string; reader: string; replies?: { by: string }[]; reply?: { records: { body: string }[] }; answerError?: string }[] };
    expect(exp.reviews.map((r) => r.id.slice(-6))).toEqual(["aaaa11", "cccc33", "dddd44"]);
    expect(exp.reviews[0]!.reader).toBe("Grace Hopper");
    expect(exp.reviews[0]!.replies![0]!.by).toBe("(name withheld)");
    expect(exp.reviews[1]!.reply!.records.map((x) => x.body)).toEqual(["Approved answer"]);
    expect(exp.reviews[2]!.reply).toBeUndefined();
    expect(res.counts).toEqual({ comments: 1, asks: 2, dropped: 3 });
    expect(res.summary).toBe("1 comment, 2 asks (answers approved only), 3 dropped");
    const readme = readFileSync(join(out, "README.txt"), "utf8");
    expect(readme).toContain("1 comment, 2 asks (answers approved only), 3 dropped");
    expect(readme).toMatch(/hidden/);
    expect(readFileSync(join(out, "index.html"), "utf8").includes("acquisition")).toBe(false);
  });

  it("takes out a path with spaces, a path under any home root, and says exactly what it replaced", () => {
    const s = (t: string) => scrubLocalPaths(t).text;
    expect(s('see "/Users/Blake Doyle/My Docs/plan v2.md" for more')).toBe('see "[local-path]/plan v2.md" for more');
    expect(s("[the plan](/Users/Blake Doyle/x y.md)")).toBe("[the plan]([local-path]/x y.md)");
    expect(s("at /Users/Blake Doyle/notes/a.md today")).toBe("at [local-path]/a.md today");
    expect(s("home is /Users/Blake Doyle")).toBe("home is [local-path]");
    expect(s("/home/ada/x.txt")).toBe("[local-path]/x.txt");
    expect(s("/home/ada")).toBe("[local-path]");
    expect(s("/mnt/c/Users/ada/x.txt")).toBe("[local-path]/x.txt");
    expect(s("/mnt/c/Users/ada")).toBe("[local-path]");
    expect(s("/Volumes/Backup Disk/a/b.png and more")).toBe("[local-path]/b.png and more");
    expect(s("/private/tmp/x.log")).toBe("[local-path]/x.log");
    expect(s("/var/folders/ab/cd/T/x.txt")).toBe("[local-path]/x.txt");
    expect(s("/root/.ssh/id_ed")).toBe("[local-path]/id_ed");
    expect(s("$HOME/notes/a.md")).toBe("[local-path]/a.md");
    expect(s("~ada/notes/a.md")).toBe("[local-path]/a.md");
    expect(s("C:\\Users\\Ada Lovelace\\Desktop\\plan.docx")).toBe("[local-path]/plan.docx");
    expect(s("\\\\fileserver\\team\\plans\\q3.docx")).toBe("[local-path]/q3.docx");
    for (const same of ["https://example.com/home/feed", "http://x.test/private/a b", "https://x.test/~ada/page", "https://x.test/mnt/c/a", "see https://x.test/root/a and https://x.test/Volumes/b", "about ~5 of them", "$HOMEWORK/a"]) expect(s(same)).toBe(same);
    expect(s("/Users/ada/a.md and https://example.com/home/feed")).toBe("[local-path]/a.md and https://example.com/home/feed");
    const r = scrubLocalPaths('x\n"/home/ada/My Notes/a.md"');
    expect(r.lines).toEqual([2]);
    expect(r.found).toEqual(["/home/ada/My Notes/a.md"]);
    expect(r.replaced).toEqual(["[local-path]/a.md"]);
    const root = tempDir("share");
    const file = put(root, "plan.md", docSource({ title: "Plan", body: claim("c1", 'Kept in "/home/ada/My Notes/a.md" for now.') }));
    const res = shareDoc(file, join(tempDir("shared"), "plan"));
    expect(res.ok && res.warnings.some((w) => w.includes('"/home/ada/My Notes/a.md" became "[local-path]/a.md"'))).toBe(true);
  });

  it("finds a local path wherever it sits and leaves ordinary text alone", () => {
    const s = (t: string) => scrubLocalPaths(t).text;
    expect(s("at /Users/ada/a b.txt")).toBe("at [local-path]/a b.txt");
    expect(s("(~/x/y.md)")).toBe("([local-path]/y.md)");
    expect(s("/Users/ada")).toBe("[local-path]");
    expect(s("D:\\work\\plan.docx,")).toBe("[local-path]/plan.docx,");
    expect(s("file:///Users/ada/x.png")).toBe("[local-path]/x.png");
    for (const same of ["/api/users/42", "a ~ b", "https://github.com/Users/x", "ratio 1:/2", "~/", "C: drive", "and/or /usr/bin/env"]) expect(s(same)).toBe(same);
    expect(scrubLocalPaths("one /Users/a/b\ntwo\nthree ~/c/d").lines).toEqual([1, 3]);
  });
});

describe("library: an out folder inside the library is not read back as docs", () => {
  it("built pages are html and are never scanned", () => {
    const root = tempDir();
    put(root, "a.md", docSource({ title: "Alpha" }));
    mkdirSync(join(root, "out"));
    expect(writeLibrary(root, join(root, "out"), { now: NOW }).ok).toBe(true);
    expect(collect(root).lib.entries.map((e) => e.rel)).toEqual(["a.md"]);
  });
});

describe("library: a long record is searched to its end", () => {
  it("finds a word that only appears as the last word of a 6,000 character record", () => {
    const root = tempDir("long");
    const long = `${Array.from({ length: 1000 }, (_, i) => `word${i}`).join(" ")} zyzzyva`;
    put(root, "a.md", docSource({ title: "Long", body: claim("c1", long) }));
    put(root, "b.md", docSource({ title: "Short", body: claim("c1", "Nothing much.") }));
    const lib = collectLibrary(root, { now: NOW });
    const ix = buildSearchIndex(lib.entries.map((e) => e.passages));
    expect(ix.cut).toBe(0);
    const hits = libSearch(ix, "zyzzyva")!;
    expect(hits.map((h) => lib.entries[h.d]!.rel)).toEqual(["a.md"]);
    expect(libSearch(ix, "word999 zyzzyva")!.length).toBe(1);
  });
});

describe("library: where a doc's updated day comes from", () => {
  const noGit = { git: () => null };
  it("the doc's own updated: date wins over everything, and an in-flight doc goes stale by it however fresh the file is", () => {
    const root = tempDir("upd");
    put(root, "a.md", docSource({ title: "A", status: "researching", front: "updated: 2026-06-01\ncreated: 2026-01-05\n", body: CLAIM + decision("d1", "Go.") }), "2026-12-07");
    const { lib } = collect(root, { git: () => ({ days: new Map([["a.md", "2026-12-06"]]), dirty: new Set<string>() }) });
    const e = entry(lib, "a.md");
    expect([e.updated, e.updatedFrom]).toEqual(["2026-06-01", "updated"]);
    expect(e.attention.map((a) => a.kind)).toEqual(["stale"]);
  });
  it("without one, the newest dated evidence: the frontmatter dates, the newest decision and the last commit", () => {
    const root = tempDir("upd");
    put(root, "dec.md", docSource({ title: "Dec", front: "created: 2026-01-05\n", body: CLAIM + decision("d1", "Go.") }), "2026-12-07");
    put(root, "shared.md", docSource({ title: "Shared", front: "created: 2026-01-05\nshared: 2026-11-20\n", body: CLAIM + decision("d1", "Go.") }), "2026-12-07");
    put(root, "sub/git.md", docSource({ title: "Git", front: "created: 2026-01-05\n" }), "2026-12-07");
    put(root, "dirty.md", docSource({ title: "Dirty", front: "created: 2026-01-05\n" }), "2026-12-03");
    put(root, "plain.md", docSource({ title: "Plain" }), "2026-03-04");
    const { lib } = collect(root, { git: () => ({ days: new Map([["sub/git.md", "2026-10-10"], ["dirty.md", "2026-02-02"]]), dirty: new Set(["dirty.md"]) }) });
    const got = (rel: string) => { const e = entry(lib, rel); return [e.updated, e.updatedFrom]; };
    expect(got("dec.md")).toEqual(["2026-11-01", "decision"]);
    expect(got("shared.md")).toEqual(["2026-11-20", "shared"]);
    expect(got("sub/git.md")).toEqual(["2026-10-10", "git"]);
    // A change not yet committed is the newest thing known about the file.
    expect(got("dirty.md")).toEqual(["2026-12-03", "file"]);
    // Nothing dated and no commit: the file's own time is all there is.
    expect(got("plain.md")).toEqual(["2026-03-04", "file"]);
  });
  it("a copied or freshly checked out file is not fresh: its file time is not used when the doc is dated", () => {
    const root = tempDir("upd");
    put(root, "a.md", docSource({ title: "A", status: "researching", front: "created: 2026-01-05\n" }), "2026-12-07");
    const e = entry(collect(root, noGit).lib, "a.md");
    expect([e.updated, e.updatedFrom]).toEqual(["2026-01-05", "created"]);
    expect(e.attention.map((a) => a.kind)).toEqual(["stale"]);
  });
  it("the card says the day and, on hover, where it came from", () => {
    const root = tempDir("upd");
    put(root, "a.md", docSource({ title: "A", front: "updated: 2026-06-01\n" }));
    put(root, "b.md", docSource({ title: "B" }), "2026-03-04");
    const { lib } = collect(root, noGit);
    const page = parseHtml(/<body[^>]*>([\s\S]*)<\/body>/.exec(renderLibrary(lib))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    const tip = (title: string) => page.querySelectorAll(".card").find((c) => c.querySelector(".card-t")!.textContent === title)!.querySelector(".card-up")!;
    expect(tip("A").textContent).toBe("Updated 1 Jun 2026");
    expect(tip("A").getAttribute("title")).toBe("From the doc's updated: date");
    expect(tip("B").getAttribute("title")).toBe("From the file's modified time (the doc has no dates and no commit)");
  });
  it.skipIf(spawnSync("git", ["--version"]).status !== 0)("reads the last commit day of each doc in one go, and marks an uncommitted change", () => {
    const root = tempDir("git");
    const git = (args: string[], env: Record<string, string> = {}) => {
      const r = spawnSync("git", ["-C", root, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { env: { ...process.env, ...env }, encoding: "utf8" });
      if (r.status !== 0) throw new Error(r.stderr);
    };
    git(["init", "-q"]);
    put(root, "docs/a.md", docSource({ title: "A" }));
    put(root, "docs/sub/b c.md", docSource({ title: "B" }));
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "one"], { GIT_COMMITTER_DATE: "2026-10-10T12:00:00" });
    put(root, "docs/a.md", docSource({ title: "A2" }));
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "two"], { GIT_COMMITTER_DATE: "2026-11-11T12:00:00" });
    put(root, "docs/sub/b c.md", docSource({ title: "B changed" }));
    put(root, "docs/new.md", docSource({ title: "New" }));
    const info = gitDays(join(root, "docs"))!;
    expect([...info.days].sort()).toEqual([["a.md", "2026-11-11"], ["sub/b c.md", "2026-10-10"]]);
    expect([...info.dirty].sort()).toEqual(["new.md", "sub/b c.md"]);
    expect(gitDays(tempDir("nogit"))).toBeNull();
  });
});

describe("library: page names stay put and pages of removed docs are taken away", () => {
  const slugs = (root: string) => Object.fromEntries(collect(root, { git: () => null }).lib.entries.map((e) => [e.rel, e.slug]));
  it("a name comes from the doc's path alone: adding another doc does not rename the pages that are there", () => {
    const root = tempDir("slug");
    put(root, "plan.md", docSource({ title: "Plan" }));
    put(root, "a/plan.md", docSource({ title: "A plan" }));
    put(root, "a-plan.md", docSource({ title: "A-plan" }));
    const before = slugs(root);
    expect(before["plan.md"]).toBe("plan");
    // Two paths that spell the same name each carry a short mark of their own path: neither depends on the other being there.
    expect(before["a/plan.md"]).toMatch(/^a-plan-[0-9a-f]{6}$/);
    expect(before["a-plan.md"]).toMatch(/^a-plan-[0-9a-f]{6}$/);
    expect(before["a/plan.md"]).not.toBe(before["a-plan.md"]);
    put(root, "a plan.md", docSource({ title: "Third" }));
    put(root, "0-first.md", docSource({ title: "First" }));
    const after = slugs(root);
    for (const rel of Object.keys(before)) expect(after[rel], rel).toBe(before[rel]);
  });
  it("a doc named index, or with a name Windows keeps for itself, gets a page name that can be written anywhere", () => {
    const root = tempDir("slug");
    for (const name of ["index", "con", "NUL", "com1", "lpt9", "aux", "prn"]) put(root, `${name}.md`, docSource({ title: name }));
    const got = slugs(root);
    for (const [rel, slug] of Object.entries(got)) expect(slug, rel).toMatch(new RegExp(`^${rel.slice(0, -3).toLowerCase()}-[0-9a-f]{6}$`));
  });
  it("a rebuild removes the page of a doc that is gone, says so, and touches no file it did not write", () => {
    const root = tempDir("stale");
    const out = tempDir("stale-out");
    put(root, "a.md", docSource({ title: "A" }));
    const b = put(root, "b.md", docSource({ title: "B" }));
    const first = writeLibrary(root, out, { now: NOW });
    expect(first.ok && first.removed).toEqual([]);
    // Someone's own page, a page from a single-doc build, and a note: none is the library's to remove.
    writeFileSync(join(out, "notes.html"), "<!doctype html><title>Mine</title>");
    writeFileSync(join(out, "single.html"), renderDoc(parseDoc(docSource({ title: "Single" }), "s.md").doc, undefined, { standalone: true }));
    writeFileSync(join(out, "keep.txt"), "x");
    rmSync(b);
    put(root, "c.md", docSource({ title: "C" }));
    const second = writeLibrary(root, out, { now: NOW });
    expect(second.ok && second.removed).toEqual([join(out, "b.html")]);
    expect(readdirSync(out).sort()).toEqual(["a.html", "c.html", "index.html", "keep.txt", "notes.html", "single.html"]);
  });
});

describe("library --check: what counts as a link to another doc", () => {
  it("only a link written as a link: not one inside code, and not a web address", () => {
    const root = tempDir("links");
    put(root, "other.md", docSource({ title: "Other" }));
    const body = claim("c1", [
      "See [the claim](other.md#r=missing) for more.",
      "In code: `other.md#r=inline-code` is how a link is written.",
      "Published at https://docs.example.com/lib/other.md#r=on-the-web and <http://x.test/gone.md#r=web2>.",
      "",
      "```",
      "other.md#r=in-a-fence",
      "gone.md#r=in-a-fence",
      "```",
      "",
      "~~~md",
      "[x](gone.md#r=tilde-fence)",
      "~~~",
      "",
      "After the code: gone.md#r=real-one.",
    ].join("\n"));
    put(root, "a.md", docSource({ title: "A", body }));
    const { warnings, errors } = libraryCheck(collect(root).lib);
    expect(errors).toEqual([]);
    expect(warnings.length).toBe(2);
    expect(warnings[0]).toMatch(/^a\.md:\d+: the link other\.md#r=missing goes nowhere/);
    expect(warnings[1]).toMatch(/^a\.md:\d+: the link gone\.md#r=real-one names a doc that is not in this library/);
  });
});

describe("library: a library that is not whole says so", () => {
  const deep = (root: string) => { const rel = `${Array.from({ length: 41 }, () => "d").join("/")}`; put(root, `${rel}/far.md`, docSource({ title: "Far" })); return rel; };
  it("a folder more than 40 levels down is listed as skipped, with the reason", () => {
    const root = tempDir("deep");
    put(root, "near.md", docSource({ title: "Near" }));
    const rel = deep(root);
    const { lib } = collect(root);
    expect(lib.entries.map((e) => e.rel)).toEqual(["near.md"]);
    expect(lib.skipped).toEqual([{ rel: rel.slice(0, 81), reason: "too deep: folders more than 40 levels down are not read" }]);
    expect(libraryGaps(lib)).toEqual(["1 folder skipped (too deep): the docs under it are not in this library"]);
  });
  it("names every way it fell short: the doc cap with its number, and docs it ran out of time for", () => {
    const root = tempDir("gaps");
    for (let i = 0; i < 6; i++) put(root, `d${i}.md`, docSource({ title: `Doc ${i}` }));
    expect(libraryGaps(collect(root).lib)).toEqual([]);
    expect(libraryGaps(collect(root, { maxDocs: 4 }).lib)).toEqual(["stopped at 4 docs: the folder holds more than the cap of 4"]);
    let t = 0;
    const { lib } = collect(root, { totalBudgetMs: 2500, clock: () => { const now = t; t += 1000; return now; } });
    expect(lib.unreached).toBe(4);
    expect(libraryGaps(lib)).toEqual(["4 docs not built: the build ran out of time"]);
    const note = /<p class="lib-cap lib-partial"[^>]*>([^<]*)</.exec(renderLibrary(lib));
    expect(note?.[1]).toMatch(/^Partial library: 4 of 6 docs were not built because the build ran out of time/);
    expect(renderLibrary(collect(root).lib)).not.toMatch(/lib-partial"/);
  });
});

describe("library: a card counts what a reader of the doc can see, in the doc's own words", () => {
  it("a draft decision is marked Draft and a pending one To review (the library's one review word)", () => {
    const root = tempDir("draft");
    put(root, "a.md", docSource({ title: "A", body: CLAIM + decision("d1", "A draft call.", "status=draft state=proposed") + decision("d2", "A pending call.", "status=pending state=proposed") }));
    const { lib, pages } = collect(root);
    const page = parseHtml(/<body[^>]*>([\s\S]*)<\/body>/.exec(renderLibrary(lib))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    const marks = Object.fromEntries(page.querySelectorAll("#lib-decs .dec").map((li) => [li.querySelector(".dec-t")!.textContent, li.querySelector(".pend")!.textContent]));
    expect(marks).toEqual({ "A draft call.": "Draft", "A pending call.": "To review" });
    // The reader page keeps Draft, but review state is the author's: no "Not reviewed yet" on a reader's page (U2b, render.ts).
    const doc = pages.get("a")!;
    expect(doc).toContain(">Draft<");
    expect(doc).not.toContain("Not reviewed yet");
  });
  it("a hidden record is not counted: not as a record, not as pending, not as a conflict, and it raises no flag", () => {
    const root = tempDir("hidden");
    const hidden = `:::claim{id=h1 section=s audience=po,eng,vis depth=summary visibility=hidden status=pending}\nNot for readers yet.\n:::\n\n`;
    put(root, "a.md", docSource({ title: "A", status: "decided", body: claim("c1", "One.") + claim("c2", "Two.") + hidden }));
    put(root, "b.md", docSource({ title: "B", status: "decided", body: claim("c1", "One.") + claim("c2", "Two.", "status=pending") + hidden }));
    const { lib } = collect(root);
    const a = entry(lib, "a.md");
    expect([a.records, a.pending, a.attention]).toEqual([2, 0, []]);
    const b = entry(lib, "b.md");
    expect([b.records, b.pending, b.attention.map((x) => x.text)]).toEqual([2, 1, ["1 record to review in a decided doc"]]);
  });
});

describe("library: three guards the review asked to pin", () => {
  it("a hidden record's words are not in the search index, the page data or the cards", () => {
    const root = tempDir("hid");
    const hidden = `:::claim{id=h1 section=s audience=po,eng,vis depth=summary visibility=hidden status=approved}\nThe wombat budget is secret.\n:::\n\n`
      + `:::decision{id=dh section=d audience=po,eng,vis depth=summary visibility=hidden status=approved date=2026-11-01 source=verbal}\nBuy the wombat sanctuary.\n:::\n\n`;
    put(root, "a.md", docSource({ title: "A", body: claim("c1", "Visible numbat words.") + hidden }));
    const { lib } = collect(root);
    const ix = buildSearchIndex(lib.entries.map((e) => e.passages));
    expect(libSearch(ix, "numbat")!.length).toBe(1);
    for (const q of ["wombat", "secret", "sanctuary"]) expect(libSearch(ix, q), q).toEqual([]);
    expect(renderLibrary(lib).toLowerCase().includes("wombat")).toBe(false);
    expect(entry(lib, "a.md").decisions).toEqual([]);
  });
  it("a decision that supersedes one in its own doc is not reported because another doc uses the same id", () => {
    const root = tempDir("own");
    const body = decision("d-old", "The old call.", "status=approved date=2026-10-01 source=verbal") + decision("d-new", "The new call.", "status=approved date=2026-11-01 source=verbal supersedes=d-old");
    put(root, "a.md", docSource({ title: "A", body }));
    put(root, "b.md", docSource({ title: "B", body: decision("d-old", "Another doc's own d-old.") }));
    const { lib } = collect(root);
    expect(libraryCheck(lib).errors).toEqual([]);
    expect(entry(lib, "a.md").decisions.map((d) => [d.id, d.state])).toEqual([["d-new", "made"], ["d-old", "superseded"]]);
  });
  it("a doc that does not parse gives the Decisions view no rows, though decisions were read from it", () => {
    const root = tempDir("bad");
    put(root, "good.md", docSource({ title: "Good", body: decision("d1", "A good call.") }));
    put(root, "broken.md", docSource({ title: "Broken", body: decision("d2", "A call in a broken doc.") + `:::claim{id=x section=nowhere audience=po depth=summary status=approved}\nx\n:::\n` }));
    const { lib } = collect(root);
    expect(entry(lib, "broken.md").error).toBeDefined();
    const page = parseHtml(/<body[^>]*>([\s\S]*)<\/body>/.exec(renderLibrary(lib))![1]!.replace(/<script[\s\S]*?<\/script>/g, ""));
    expect(page.querySelectorAll("#lib-decs .dec").map((li) => li.querySelector(".dec-t")!.textContent)).toEqual(["A good call."]);
    expect(renderLibrary(lib).includes("A call in a broken doc.")).toBe(false);
  });
});
