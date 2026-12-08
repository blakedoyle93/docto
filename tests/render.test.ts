import { describe, it, expect } from "vitest";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { parseDoc } from "../src/parse.js";
import { recordTitle } from "../src/records.js";
import { JUMP_JS } from "../src/render.js";
import { renderDoc, renderLens, markdownToHtml, DEPTH_JS } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const SRC = `---
title: T
sections:
  - {id: a, title: Alpha}
  - {id: b, title: Beta}
---

:::summary{id=s-po section=a lens=po audience=po depth=summary}
PO summary here.
:::

:::summary{id=s-eng section=a lens=eng audience=eng depth=summary}
Eng summary here.
:::

:::claim[Shared claim]{id=c1 section=a audience=po,eng depth=detail}
Body with <script>alert(1)</script> and [x](javascript:alert(1)).
:::

:::evidence{id=e1 section=a for=c1 audience=po,eng}
Evidence text.
:::

:::claim[Eng only]{id=c-eng section=b audience=eng}
Engineer detail.
:::

:::claim[Secret]{id=c-hidden section=b visibility=hidden}
Never shown.
:::

:::risk[Closed]{id=r1 section=b audience=po depth=summary visibility=collapsed}
Collapsed risk.
:::

:::diagram{id=d1 section=b audience=eng caption="A flow"}
\`\`\`mermaid
graph TD
A-->B
\`\`\`
:::
`;
const { doc, errors } = parseDoc(SRC, "t.md");

describe("renderLens", () => {
  it("parses the fixture", () => expect(errors).toEqual([]));

  it("excludes records whose audience omits the lens", () => {
    const po = renderLens(doc, "po");
    expect(po).toContain('data-record-id="c1"');
    expect(po).not.toContain('data-record-id="c-eng"');
    expect(po).not.toContain('data-record-id="d1"');
    const eng = renderLens(doc, "eng");
    expect(eng).toContain('data-record-id="c-eng"');
    expect(eng).not.toContain('data-record-id="r1"');
  });

  it("never emits hidden records, in any lens or the full page", () => {
    for (const l of ["po", "eng", "vis"] as const) {
      const h = renderLens(doc, l);
      expect(h).not.toContain("c-hidden");
      expect(h).not.toContain("Never shown");
    }
    const page = renderDoc(doc);
    expect(page).not.toContain("c-hidden");
    expect(page).not.toContain("Never shown");
  });

  it("shows the lens's own summary first and drops other lenses' summaries", () => {
    const eng = renderLens(doc, "eng");
    expect(eng.indexOf("Eng summary")).toBeGreaterThan(-1);
    expect(eng.indexOf("Eng summary")).toBeLessThan(eng.indexOf("Shared claim"));
    expect(eng).not.toContain("PO summary");
  });

  it("nests evidence under the record it supports", () => {
    const po = renderLens(doc, "po");
    const c1 = po.indexOf('data-record-id="c1"');
    const e1 = po.indexOf('data-record-id="e1"');
    const evidenceBlock = po.indexOf('class="evidence"');
    expect(c1).toBeLessThan(evidenceBlock);
    expect(evidenceBlock).toBeLessThan(e1);
    expect(po.match(/data-record-id="e1"/g)).toHaveLength(1);
  });

  it("writes every record open, at any depth, except one its author collapsed", () => {
    const po = renderLens(doc, "po");
    expect(po).toMatch(/data-record-id="s-po"[^>]* open>/);
    expect(po).toMatch(/data-record-id="c1"[^>]* open>/);
    expect(po).not.toMatch(/data-record-id="r1"[^>]* open>/);
  });

  it("renders sections as headings in frontmatter order", () => {
    const eng = renderLens(doc, "eng");
    expect(eng.indexOf("<h2>Alpha</h2>")).toBeLessThan(eng.indexOf("<h2>Beta</h2>"));
  });

  // Changed with the calm reader: a visible type chip only where the type changes what you do (decision, risk, term, conflict); every record still names its type for a screen reader and in data-type.
  it("labels only a decision, risk, term or conflict with a type chip, and names every other type for a screen reader", () => {
    const eng = renderLens(doc, "eng");
    expect(eng).not.toContain('class="chip chip-diagram"');
    expect(eng).toContain('<span class="vh">Diagram: </span>');
    expect(eng).toContain('data-type="diagram"');
  });
});

describe("markdown and page", () => {
  it("escapes raw HTML and neutralises javascript links", () => {
    const h = renderLens(doc, "po");
    expect(h).not.toContain("<script>alert");
    expect(h).toContain("&#x3C;script>");
    expect(h).not.toContain("javascript:");
    expect(markdownToHtml("**b**")).toBe("<p><strong>b</strong></p>");
  });

  it("is one self-contained file that loads no script (diagrams are drawn at build time) and has a hash lens", () => {
    const page = renderDoc(doc);
    expect(page).not.toMatch(/jsdelivr|mermaid@|\bimport\s*\(|<script[^>]+src=/);
    expect(page).toContain("lens=");
    // Light by default: dark is the reader's choice (data-theme), not the system setting.
    expect(page).not.toMatch(/@media \(prefers-color-scheme:dark\)\{:root/);
    expect(page).toContain('[data-theme="dark"]');
    expect(page).not.toMatch(/<link[^>]+stylesheet/);
  });

  it("embeds the fonts and a tab colour for every record type", () => {
    const page = renderDoc(doc);
    expect(page).toContain("data:font/woff2;base64,");
    for (const t of ["summary", "claim", "evidence", "goal", "decision", "risk", "term", "diagram", "answer", "chart", "mock", "flow", "sequence", "timeline"]) {
      expect(page).toContain(`[data-type="${t}"]{--k:`);
    }
  });

  it("docto build writes the file", () => {
    const out = join(mkdtempSync(join(tmpdir(), "docto-")), "x", "o.html");
    execFileSync("node", [join(root, "dist", "cli.js"), "build", join(root, "examples", "doctopus-research.md"), "-o", out]);
    expect(existsSync(out)).toBe(true);
    expect(readFileSync(out, "utf8")).toContain("<!doctype html>");
  });
});

describe("refs render", () => {
  it("renders refs as safe click-through links", () => {
    const { doc } = parseDoc(`:::claim{id=c1 section=s refs="github:acme/app#12"}\nx\n:::\n`, "a.md");
    const html = renderDoc(doc);
    expect(html).toContain('href="https://github.com/acme/app/issues/12" target="_blank" rel="noopener noreferrer"');
  });
});

describe("depth switch", () => {
  const src = `:::claim{id=a section=s depth=summary}\nA\n:::\n\n:::claim{id=b section=s depth=appendix}\nB\n:::\n\n:::claim{id=c section=t depth=detail}\nC\n:::\n`;
  it("renders a switch only for sections with more than one depth", () => {
    const html = renderLens(parseDoc(src, "a.md").doc, "po");
    expect(html.match(/class="depth"/g)).toHaveLength(1);
    expect(html).toContain('data-level="summary"');
    expect(html).toContain('data-level="detail" aria-pressed="true"');
  });
});

describe("chart render", () => {
  const csv = "```csv\nn,v\nA,1\nB,4\n```";
  const mk = (kind: string) =>
    renderDoc(parseDoc(`:::chart{id=ch section=s kind=${kind} x=n y=v unit=USD caption="Cap"}\n${csv}\n:::\n`, "a.md").doc);
  it("renders bar widths relative to the max with a text alternative", () => {
    const html = mk("bar");
    expect(html).toContain('<span class="chp-bar" data-ser="m" style="height:100.00%">');
    expect(html).toContain('<span class="chp-bar" data-ser="m" style="height:25.00%">');
    expect(html).toContain('aria-label="Cap. A: 1 USD; B: 4 USD"');
  });
  it("renders dot and line variants", () => {
    expect(mk("dot")).toContain('<span class="chp-pt" data-ser="m" style="bottom:100.00%">');
    expect(mk("line")).toContain("<polyline");
  });

  it("renders a flow record as static SVG with a list view and link buttons, no CDN", () => {
    const src = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n:::claim{id=c1 section=a}\nHi.\n:::\n\n:::flow{id=f1 section=a caption="Read path"}\n\`\`\`flow\nflowchart LR\n  subgraph g [Svc]\n    A[Client] -->|GET| B[Cache]\n  end\n  B --> C[Store]\n  link C c1\n\`\`\`\n:::\n`;
    const { doc, errors } = parseDoc(src, "f.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain('class="flowrec"');
    expect(html).toContain('<svg class="fl-svg"');
    // Three boxes in the drawing, and three again in the drawing a phone gets (kept in a template until then).
    expect((html.split('<template class="fl-alt">')[0]!.match(/class="fl-node/g) ?? []).length).toBe(3);
    expect((html.match(/class="fl-node/g) ?? []).length).toBe(6);
    expect(html).toContain('data-jump="c1"');
    expect(html).toContain('class="fl-gtoggle"');
    expect(html).toContain("List view");
    expect(html).not.toMatch(/mermaid/i);
  });

  it("gives each flow SVG its own arrow marker so url(#...) never resolves to another flow", () => {
    const f = (id: string) => `:::flow{id=${id} section=a caption="C"}\n\`\`\`flow\nflowchart LR\n  A --> B\n\`\`\`\n:::\n`;
    const src = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n${f("f1")}\n${f("f2")}`;
    const { doc, errors } = parseDoc(src, "f.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    const ids = [...html.matchAll(/<marker id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(html).toContain(`marker-end="url(#${id})"`);
    expect(html).not.toContain("url(#fl-arrow)");
  });

  it("escapes hostile labels in flow nodes, edges and group titles, and rejects a link id with a quote", () => {
    const body = (extra: string) => `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n:::claim{id=c1 section=a}\nHi.\n:::\n\n:::flow{id=f1 section=a caption="Read"}\n\`\`\`flow\nflowchart LR\n  subgraph g [Svc "G" & co]\n    A[Tom & "Jerry"] -->|a "b" & c| B[Cache]\n  end\n${extra}\`\`\`\n:::\n`;
    const { doc, errors } = parseDoc(body("  link B c1\n"), "f.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain("Tom &amp; &quot;Jerry&quot;");
    expect(html).toContain("a &quot;b&quot; &amp; c");
    expect(html).toContain("Svc &quot;G&quot; &amp; co");
    expect(html).toContain('aria-label="Group Svc &quot;G&quot; &amp; co, collapse"');
    // every attribute value in the SVG is well formed: no raw quote inside a quoted value
    const svg = /<svg[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
    expect(svg).not.toMatch(/\w="[^"<>]*"[^\s>\/"][^>]*>/);
    expect(svg).not.toContain('Tom & "');
    const bad = parseDoc(body('  link B c"1\n'), "f.md");
    expect(bad.errors.map((e) => e.message).join()).toMatch(/link "c"1" is not a record/);
  });
});

describe("record graph panel", () => {
  const hdr = `---\ntitle: T\nsections:\n  - {id: a, title: A}\n---\n`;
  const rec = (type: string, id: string, attrs = "", body = "Text.") => `:::${type}{id=${id} section=a${attrs ? " " + attrs : ""}}\n${body}\n:::\n\n`;
  const few = hdr + rec("claim", "c1") + rec("evidence", "e1", "for=c1") + rec("evidence", "e2", "for=c1");
  const many = few + rec("evidence", "e3", "for=c1 audience=eng", "Eng only.") + rec("risk", "r1", "", "Linked: [c](#c1).") + rec("risk", "r2", "audience=eng", "Also [c](#c1).") + rec("risk", "r3", "audience=eng", "And [c](#c1).") + rec("risk", "r4", "audience=eng", "And [c](#c1).");

  it("stays out of the page under 4 edges, and the connections list still shows", () => {
    const html = renderLens(parseDoc(few, "a.md").doc, "po");
    expect(html).not.toContain("graph-panel");
    expect(html).toContain("Connections (2)");
  });

  it("draws the shared flow svg with typed nodes and a list per record, no scripts needed", () => {
    const { doc, errors } = parseDoc(many, "a.md");
    expect(errors).toEqual([]);
    const eng = renderLens(doc, "eng");
    expect(eng).toContain('<details class="graph-panel"');
    expect(eng).toContain("5 records, 4 links");
    expect(eng).toContain("fl-node fl-link gk-claim");
    expect(eng).toContain('data-jump="c1"');
    expect(eng).toContain("Supported by");
    expect(eng).toContain('id="rec-c1"');
    expect(eng).toContain('href="#rec-e1"');
    const po = renderLens(doc, "po");
    expect(po).toContain("Connections (3)");
    expect(po).not.toContain('data-id="e3"');
    expect(po).not.toContain("graph-panel");
  });

  it("is wired into the page script for depth filtering and print", () => {
    const html = renderDoc(parseDoc(many, "a.md").doc);
    expect(html).toContain("function graphDepth");
    expect(html).toContain("beforeprint");
    expect(html).toContain(".graph-panel");
  });
});

/** Declarations of the last CSS rule in the page whose selector list contains `sel` exactly (a CSS-rule check, no browser). */
function cssDecls(page: string, sel: string, within?: string): string {
  const style = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  const scope = within ? style.slice(style.indexOf(within)) : style;
  let found = "";
  for (const m of scope.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.split(",").map((x) => x.trim()).includes(sel)) found = m[2]!;
  }
  return found;
}

describe("status badge", () => {
  const { doc: pdoc } = parseDoc(`:::claim{id=p1 section=s status=pending}\nPending claim.\n:::\n\n:::claim{id=p2 section=s status=approved}\nDone claim.\n:::\n\n:::claim{id=p3 section=s status=draft}\nDraft claim.\n:::\n`, "p.md");
  const plain = renderDoc(pdoc);
  const author = renderDoc(pdoc, { token: "tok", base: "b" });
  it("puts a badge inside the record summary for pending and draft, none for approved", () => {
    const html = renderLens(pdoc, "po");
    expect(html).toMatch(/<details[^>]*data-record-id="p1"[\s\S]*?<summary>[\s\S]*?<span class="status status-pending vh">Needs your review<\/span>[\s\S]*?<\/summary>/);
    expect(html).toContain('<span class="status status-draft">Draft</span>');
    expect(html).not.toContain("status-approved");
  });
  it("shows pending to the reader and to the author alike", () => {
    expect(plain).toContain('<html lang="en">');
    expect(plain).not.toContain('content="tok"');
    expect(author).toContain('<html lang="en" data-author>');
    expect(author).toContain('content="tok"');
    expect(cssDecls(plain, ".rec>summary .status-pending")).toBe("");
    expect(cssDecls(plain, ".rec>summary .status")).toContain("display:inline-flex");
    expect(cssDecls(author, ".rec>summary .status")).toContain("display:inline-flex");
  });
});

describe("order and one-line titles", () => {
  it("puts the depth=summary lead first in a section, then file order, in every lens", () => {
    const src = `:::claim{id=a section=s audience=po,eng depth=detail}\nA\n:::\n\n:::claim{id=b section=s audience=eng depth=detail}\nB\n:::\n\n:::claim{id=lead section=s audience=po,eng depth=summary}\nL\n:::\n\n:::claim{id=c section=s audience=po,eng depth=detail}\nC\n:::\n`;
    const { doc: d } = parseDoc(src, "o.md");
    const ids = (lens: "po" | "eng") => [...renderLens(d, lens).matchAll(/data-record-id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids("eng")).toEqual(["lead", "a", "b", "c"]);
    expect(ids("po")).toEqual(["lead", "a", "c"]);
  });
  it("cuts a long first line at a word boundary with an ellipsis", () => {
    const long = "word ".repeat(60).trim();
    const { doc: d } = parseDoc(`:::claim{id=l section=s}\n${long}\n:::\n`, "o.md");
    const t = recordTitle(d.records[0]!);
    expect(t.endsWith("…")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(141);
    expect(t.slice(0, -1).split(" ").every((w) => w === "word")).toBe(true);
    const { doc: d2 } = parseDoc(`:::claim{id=l section=s}\nShort line.\n:::\n`, "o.md");
    expect(recordTitle(d2.records[0]!)).toBe("Short line.");
  });
});

describe("visual lens", () => {
  const src = `:::claim{id=t1 section=s depth=summary}\nText lead.\n:::\n\n:::evidence{id=ev1 section=s for=t1}\nNo vis by default.\n:::\n\n:::evidence{id=ev2 section=s for=t1 audience=vis}\nVis evidence.\n:::\n\n:::chart{id=ch section=s depth=detail kind=bar x=n y=v unit=USD caption="Sizes"}\n\`\`\`csv\nn,v\na,1\nb,2\n\`\`\`\n:::\n`;
  const { doc: vd, errors: verrs } = parseDoc(src, "v.md");
  it("parses", () => expect(verrs).toEqual([]));
  it("defaults evidence out of vis, keeps it when the audience says vis", () => {
    expect(vd.records.find((r) => r.id === "ev1")!.audience).toEqual(["po", "eng"]);
    expect(vd.records.find((r) => r.id === "ev2")!.audience).toEqual(["vis"]);
  });
  it("lists drawings first and open, even at detail depth (in every lens: a record is closed only by its author)", () => {
    const html = renderLens(vd, "vis");
    expect(html.indexOf('data-record-id="ch"')).toBeLessThan(html.indexOf('data-record-id="t1"'));
    expect(html).toMatch(/data-record-id="ch"[^>]*data-depth="detail"[^>]*data-hash="[0-9a-f]+" open>/);
    expect(renderLens(vd, "po")).toMatch(/data-record-id="ch"[^>]*open>/);
  });
  it("hides a section when every record in it is hidden by the depth level", async () => {
    const { honestPage, parse } = await import("./honest-page.js");
    const p = honestPage(parse(`:::claim{id=a section=s depth=summary}\nA\n:::\n\n:::claim{id=b section=t depth=detail}\nB\n:::\n\n:::claim{id=c section=t depth=appendix}\nC\n:::`));
    const t = () => p.main.querySelectorAll(".doc-section").find((s) => s.getAttribute("data-section") === "t")!.hidden;
    expect(t()).toBe(false);
    await p.level("summary");
    expect(t()).toBe(true);
    await p.level("detail");
    expect(t()).toBe(false);
  });
});

describe("collapsed title clamp", () => {
  it("clamps a collapsed title to 2 lines in the base rule, with no 3-line rule", () => {
    const page = renderDoc(doc);
    const d = cssDecls(page, ".rec:not([open])>summary .rtitle");
    expect(d).toContain("-webkit-line-clamp:2");
    expect(page).not.toContain("-webkit-line-clamp:3");
  });
});

describe("narrow header", () => {
  const page = renderDoc(doc);
  const narrow = page.slice(page.indexOf("@media (max-width:699px){\n"));
  it("has the lens as a segmented control and one Menu holding the theme button, with Dark and Light copy (calm pass 2: no select, no second theme button)", () => {
    expect(page).not.toContain("lens-sel");
    expect(page).toMatch(/<button type="button" class="hm-i theme-btn" id="theme">Dark<\/button>/);
    expect(page.match(/class="[^"]*theme-btn/g)).toHaveLength(1);
    expect(page).toContain('"Light":"Dark"');
    expect(page).not.toContain("Night proof");
    expect(page).not.toContain("Day proof");
  });
  it("under 700px the bar stays one row: the lens is the same segmented control, the wordmark text goes, the Menu stays", () => {
    expect(cssDecls(page, ".bar-in", "@media (max-width:699px){\n")).toContain("gap:var(--s2)");
    expect(cssDecls(page, ".lens", "@media (max-width:699px){\n")).not.toContain("display:none");
    expect(cssDecls(page, ".brand .wm", "@media (max-width:699px){\n")).toContain("display:none");
    expect(page).not.toContain(".title-m");
    expect(narrow.length).toBeGreaterThan(0);
  });
});

describe("depth levels store", () => {
  const api = new Function(`${DEPTH_JS}; return {parseLevels, depthDefault, depthLevel, recHidden};`)() as {
    parseLevels: (raw: string | null) => Record<string, unknown>;
    depthDefault: (l: Record<string, unknown>, stored: unknown, ids: string[]) => string | null;
    depthLevel: (l: Record<string, unknown>, d: unknown, id: string) => string;
    recHidden: (sw: boolean, depth: string, level: string) => boolean;
  };
  it("treats a stored number, string or junk as an empty store", () => {
    expect(api.parseLevels("5")).toEqual({});
    expect(api.parseLevels('"x"')).toEqual({});
    expect(api.parseLevels("[1]")).toEqual({});
    expect(api.parseLevels("{bad")).toEqual({});
    expect(api.parseLevels(null)).toEqual({});
  });
  it("ignores inherited and invalid values: toString is not a level", () => {
    const l = api.parseLevels('{"x":"toString","y":"constructor","z":"summary"}');
    expect(api.depthLevel(l, null, "x")).toBe("detail");
    expect(api.depthLevel(l, null, "y")).toBe("detail");
    expect(api.depthLevel(l, null, "z")).toBe("summary");
    expect(api.depthLevel({}, "toString", "toString")).toBe("detail");
    expect(api.depthLevel({}, "detail", "toString")).toBe("detail");
  });
  it("reads the doc default from its own key, and the old star shape only when no section is called *", () => {
    const old = api.parseLevels('{"*":"summary"}');
    expect(api.depthDefault(old, null, ["a", "b"])).toBe("summary");
    expect(api.depthDefault(old, null, ["*", "a"])).toBeNull();
    expect(api.depthLevel(old, null, "*")).toBe("summary");
    expect(api.depthDefault({}, "detail", ["*"])).toBe("detail");
    expect(api.depthDefault({}, "bogus", ["a"])).toBeNull();
    const starSec = api.parseLevels('{"*":"detail"}');
    expect(api.depthLevel(starSec, "summary", "*")).toBe("detail");
    expect(api.depthLevel(starSec, "summary", "other")).toBe("summary");
  });
  it("never hides records in a section without a depth switch", () => {
    expect(api.recHidden(false, "appendix", "summary")).toBe(false);
    expect(api.recHidden(true, "appendix", "summary")).toBe(true);
    expect(api.recHidden(true, "detail", "detail")).toBe(false);
    expect(api.recHidden(true, "summary", "summary")).toBe(false);
  });
});

describe("doc-level depth switch", () => {
  const src = `:::claim{id=a section=s depth=summary}\nA\n:::\n\n:::claim{id=b section=s depth=detail}\nB\n:::\n\n:::claim{id=c section=t depth=detail}\nC\n:::\n`;
  it("renders one switch at the top when any section has a depth switch", () => {
    const html = renderLens(parseDoc(src, "a.md").doc, "po");
    expect(html.match(/class="doc-depth"/g)).toHaveLength(1);
    expect(html.indexOf('class="doc-depth"')).toBeLessThan(html.indexOf('class="doc-section"'));
    expect(html).toContain('data-level="detail"');
  });
  it("is absent when no section has more than one depth", () => {
    const one = `:::claim{id=a section=s depth=detail}\nA\n:::\n`;
    expect(renderLens(parseDoc(one, "a.md").doc, "po")).not.toContain("doc-depth");
  });
});

describe("the Jump to menu stays on screen (P2: off-screen at 700 to 860 wide)", () => {
  const place = new Function(JUMP_JS + "\nreturn jumpPlace;")() as (a: { left: number; right: number; bottom: number }, pw: number, vw: number, vh: number) => { left: number; width: number; maxHeight: number };
  // Between 700 and 860 the header wraps and the button sits at the left of its own row: a menu hung from the
  // button's right edge then starts left of the viewport.
  for (const vw of [700, 760, 860, 1100, 1440, 390, 320]) {
    it(`at ${vw} wide the menu is inside the viewport wherever the button is`, () => {
      for (const left of [0, 16, 40, vw / 2, vw - 110, vw - 90]) {
        const a = { left, right: left + 90, bottom: 100 };
        const p = place(a, 300, vw, 800);
        const x = a.left + p.left;
        expect(x, `button at ${left}`).toBeGreaterThanOrEqual(8);
        expect(x + p.width, `button at ${left}`).toBeLessThanOrEqual(vw - 8);
        expect(p.width).toBeLessThanOrEqual(300);
      }
    });
  }
  it("E2 M7 repro: 720 by 450 (a 1440 laptop at 200%), the button at the left of its own row: the list was at x = -198 to 102", () => {
    const a = { left: 20, right: 102, bottom: 116 };
    const p = place(a, 300, 720, 450) as { left: number; width: number; maxHeight: number; shift: number };
    expect(a.left + p.left).toBeGreaterThanOrEqual(8);
    expect(a.left + p.left + p.width).toBeLessThanOrEqual(712);
    expect(p.width).toBe(300);
    // And it ends above the bottom edge of the short window.
    expect(a.bottom + 6 - p.shift + p.maxHeight).toBeLessThanOrEqual(450 - 8);
  });
  it("E2's sweep: every 20px from 480 to 1300, at 450 and 900 tall, the button anywhere along its row", () => {
    let n = 0;
    for (let vw = 480; vw <= 1300; vw += 20) for (const vh of [450, 900]) for (let left = 0; left + 82 <= vw; left += 37) {
      const a = { left, right: left + 82, bottom: 116 };
      const p = place(a, 300, vw, vh) as { left: number; width: number; maxHeight: number; shift: number };
      const x = a.left + p.left, top = a.bottom + 6 - p.shift;
      if (!(x >= 8 && x + p.width <= vw - 8 && top >= 8 && top + p.maxHeight <= vh - 8 && p.maxHeight >= 120)) throw new Error(`off screen at ${vw}x${vh}, button at ${left}: ${JSON.stringify(p)}`);
      n++;
    }
    expect(n).toBeGreaterThan(1500);
  });
  it("hangs from the button's right edge when there is room, as before", () => {
    expect(place({ left: 1300, right: 1390, bottom: 50 }, 300, 1440, 900)).toMatchObject({ left: -210, width: 300 });
  });
  it("is never taller than the space under the button, so a long list scrolls instead of running off the bottom", () => {
    expect(place({ left: 16, right: 106, bottom: 100 }, 300, 760, 500)).toMatchObject({ maxHeight: 500 - 106 - 8, shift: 0 });
  });
  it("with less than 120px under the button it is 120 tall and moved up to end at the bottom edge, when the viewport has 120", () => {
    const p = place({ left: 16, right: 106, bottom: 480 }, 300, 760, 500) as { maxHeight: number; shift: number };
    expect(p.maxHeight).toBe(120);
    // Its top is shift px above the usual place, its bottom 8px above the viewport's.
    expect(480 + 6 - p.shift + p.maxHeight).toBe(500 - 8);
  });
  it("in a viewport shorter than 120px it takes what there is and never more", () => {
    const p = place({ left: 16, right: 106, bottom: 40 }, 300, 760, 90) as { maxHeight: number; shift: number };
    expect(p.maxHeight).toBe(90 - 16);
    expect(40 + 6 - p.shift).toBeGreaterThanOrEqual(8);
    expect(40 + 6 - p.shift + p.maxHeight).toBeLessThanOrEqual(90 - 8);
  });

  // The wiring, run for real against a fake page: what the menu's style is after each thing that can move it.
  function wired(o: { vv?: { width: number; height: number; offsetLeft: number; offsetTop: number }; width?: number; height?: number } = {}) {
    const on = new Map<string, (() => void)[]>();
    const vvOn = new Map<string, (() => void)[]>();
    const style: Record<string, string> = {};
    const pop = { style, offsetWidth: 300 };
    const summary = { focused: 0, focus() { this.focused++; } };
    const own = new Map<string, ((e: unknown) => void)[]>();
    const jump = {
      open: false, box: { left: 16, right: 106, bottom: 100 },
      querySelector: (s: string) => (s === ".jump-pop" ? pop : s === "summary" ? summary : null),
      getBoundingClientRect() { return this.box; },
      addEventListener: (t: string, fn: (e: unknown) => void) => { own.set(t, [...(own.get(t) ?? []), fn]); },
    };
    const vv = o.vv ? { ...o.vv, addEventListener: (t: string, fn: () => void) => { vvOn.set(t, [...(vvOn.get(t) ?? []), fn]); } } : undefined;
    const env = { document: { documentElement: { clientWidth: o.width ?? 760 } }, innerHeight: o.height ?? 800, visualViewport: vv, addEventListener: (t: string, fn: () => void) => { on.set(t, [...(on.get(t) ?? []), fn]); } };
    new Function(...Object.keys(env), JUMP_JS + "\njumpWire(jump);".replace("jump)", "arguments[" + Object.keys(env).length + "])"))(...Object.values(env), jump);
    const fire = (m: Map<string, ((e: never) => void)[]>, t: string, e: unknown = {}) => { for (const fn of m.get(t) ?? []) fn(e as never); };
    return { jump, pop, style, summary, vv, win: (t: string) => fire(on as never, t), view: (t: string) => fire(vvOn as never, t), self: (t: string, e?: unknown) => fire(own as never, t, e), listens: (t: string) => (on.get(t) ?? []).length };
  }
  it("the menu is placed when it opens: at 760 wide with the button at the left it starts inside the viewport", () => {
    const w = wired();
    w.self("toggle");
    expect(w.style.left).toBeUndefined();
    w.jump.open = true;
    w.self("toggle");
    expect(w.style).toMatchObject({ right: "auto", left: "-8px", width: "300px", maxHeight: `${800 - 106 - 8}px`, top: "calc(100% + 6px)" });
    expect(16 + parseFloat(w.style.left!)).toBeGreaterThanOrEqual(8);
  });
  it("it is placed again on resize and on scroll, and not at all while closed", () => {
    const w = wired();
    w.jump.open = true;
    w.self("toggle");
    w.jump.box = { left: 400, right: 490, bottom: 60 };
    w.win("resize");
    expect(w.style.left).toBe("-210px");
    w.jump.box = { left: 16, right: 106, bottom: 700 };
    w.win("scroll");
    expect(w.style.left).toBe("-8px");
    expect(w.style.maxHeight).toBe("120px");
    expect(w.style.top).toBe(`calc(100% + ${6 - (120 - (800 - 706 - 8))}px)`);
    w.jump.open = false;
    w.jump.box = { left: 400, right: 490, bottom: 60 };
    w.win("resize");
    expect(w.style.left).toBe("-8px");
  });
  it("on a zoomed-in phone it is measured against the part of the page that can be seen (the visual viewport)", () => {
    const w = wired({ vv: { width: 380, height: 400, offsetLeft: 200, offsetTop: 50 }, width: 760 });
    w.jump.box = { left: 520, right: 610, bottom: 150 };
    w.jump.open = true;
    w.self("toggle");
    // The visible part runs from x=200 to x=580: the menu must sit inside it, 8px clear.
    const x = 520 + parseFloat(w.style.left!);
    expect(x).toBeGreaterThanOrEqual(200 + 8);
    expect(x + parseFloat(w.style.width!)).toBeLessThanOrEqual(580 - 8);
    expect(parseFloat(w.style.maxHeight!)).toBe(400 - (150 - 50 + 6) - 8);
    w.vv!.offsetLeft = 0;
    w.view("scroll");
    expect(520 + parseFloat(w.style.left!) + 300).toBeLessThanOrEqual(380 - 8);
    w.vv!.width = 760;
    w.view("resize");
    expect(w.style.left).toBe("-210px");
  });
  it("Escape closes it and puts focus back on its button; other keys and a closed menu are left alone", () => {
    const w = wired();
    const ev = (key: string) => ({ key, stopped: 0, stopPropagation() { this.stopped++; } });
    const closed = ev("Escape");
    w.self("keydown", closed);
    expect(closed.stopped).toBe(0);
    w.jump.open = true;
    w.self("keydown", ev("a"));
    expect(w.jump.open).toBe(true);
    const e = ev("Escape");
    w.self("keydown", e);
    expect(w.jump.open).toBe(false);
    expect(e.stopped).toBe(1);
    expect(w.summary.focused).toBe(1);
  });
});

describe("menu with no sections", () => {
  const jump = () => {
    const set = new Set<string>();
    return { set, open: true, classList: { toggle: (c: string, on: boolean) => (on ? set.add(c) : set.delete(c)) } };
  };
  const state = new Function(JUMP_JS + "\nreturn jumpState;")() as (j: unknown, n: number) => void;
  it("marks the menu as list-less at zero sections, so only the list goes and the theme button stays", () => {
    const j = jump();
    state(j, 0);
    expect([...j.set]).toEqual(["nosec"]);
    expect(j.open).toBe(false);
    state(j, 3);
    expect([...j.set]).toEqual([]);
  });
  it("never hides the menu itself, and the page still carries its theme button and the rule that shows it", () => {
    const html = renderDoc(parseDoc(`---\ntitle: T\nsections: []\n---\n:::claim{id=c1 section=x}\nA\n:::\n`, "a.md").doc);
    expect(html).not.toContain("jump.hidden=");
    expect(html).toContain('class="hm-i theme-btn" id="theme"');
  });
  it("keeps list markers in claim bodies", () => {
    const html = renderDoc(parseDoc(`---\ntitle: T\nsections: []\n---\n:::claim{id=c1 section=x}\n- a\n- b\n:::\n`, "a.md").doc);
    expect(html).toContain(".rbody>.body ul{list-style:disc}");
    expect(html).toContain("<li>a</li>");
  });
});
