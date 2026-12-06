// The record graph tells the truth (user testing P3 M6, M9): every kind of record has a colour, a claim's count is of
// approved evidence, pending records are marked, and graph --json carries what a review script needs.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { RECORD_TYPES } from "../src/records.js";
import { EDGE_KINDS, buildGraph, filterGraph } from "../src/graph.js";
import { GRAPH_KIND_TOKEN, collapseEvidence, evidenceCountLabel, graphPanelHtml } from "../src/graph-view.js";
import { renderDoc, renderLens } from "../src/render.js";
import { parseHtml } from "./fake-dom.js";
import { honestPage, parse } from "./honest-page.js";

const cli = join(process.cwd(), "dist", "cli.js");
const ev = (id: string, f: string, attrs: string) => `:::evidence{id=${id} section=s for=${f} ${attrs}}\nA fact.\n:::`;
// Five drawn links: the claim mentions the risk, the goal and the decision; the conflict names two claims.
const BODY = [
  `:::claim{id=c1 section=s status=approved}\nSee [the risk](#r1), [the goal](#g1) and [the decision](#d1).\n:::`,
  ev("e-ok", "c1", "src=a status=approved"), ev("e-pend", "c1", "src=b status=pending"),
  `:::claim{id=c2 section=s status=pending}\nOnly pending evidence.\n:::`, ev("e-p2", "c2", "status=pending"),
  `:::risk{id=r1 section=s status=pending}\nA risk.\n:::`, `:::goal{id=g1 section=s status=approved}\nA goal.\n:::`,
  `:::decision{id=d1 section=s date=2026-12-01 source=verbal status=approved}\nDo it.\n:::`,
  `:::conflict{id=x1 section=s between=c1,c2 status=approved}\nThey disagree.\n:::`,
].join("\n\n");

describe("every kind of record has a colour in the graph", () => {
  // The colours are worked out from the page's own stylesheet: each theme's tokens, the node fill rule
  // (color-mix in oklch of the kind colour into the paper) and the label colour, then WCAG contrast.
  type Lch = [number, number, number];
  const tokens = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
  const resolve = (t: Map<string, string>, v: string): Lch => {
    const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v);
    if (ref) { const next = t.get(ref[1]!); if (!next) throw new Error(`no ${ref[1]}`); return resolve(t, next); }
    const hx = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(v);
    if (hx) {
      const c = [0, 2, 4].map((i) => parseInt(hx[1]!.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      const l = Math.cbrt(0.4122214708 * c[0]! + 0.5363325363 * c[1]! + 0.0514459929 * c[2]!), m2 = Math.cbrt(0.2119034982 * c[0]! + 0.6806995451 * c[1]! + 0.1073969566 * c[2]!), s2 = Math.cbrt(0.0883024619 * c[0]! + 0.2817188376 * c[1]! + 0.6299787005 * c[2]!);
      const L = 0.2104542553 * l + 0.793617785 * m2 - 0.0040720468 * s2, a = 1.9779984951 * l - 2.428592205 * m2 + 0.4505937099 * s2, b = 0.0259040371 * l + 0.7827717662 * m2 - 0.808675766 * s2;
      return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
    }
    const m = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(v);
    if (!m) throw new Error(`not a plain oklch colour: ${v}`);
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const mix = (a: Lch, b: Lch, p: number): Lch => { let dh = a[2] - b[2]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360; return [a[0] * p + b[0] * (1 - p), a[1] * p + b[1] * (1 - p), (b[2] + dh * p + 360) % 360]; };
  const luminance = ([L, C, H]: Lch) => {
    const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s2 = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s2, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s2, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s2].map((x) => Math.min(1, Math.max(0, x)));
    return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
  };
  const contrast = (x: Lch, y: Lch) => { const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
  const page = renderDoc(parse(BODY));
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
  const block = (sel: string) => { const i = css.indexOf(sel + "{"); if (i < 0) throw new Error(`no ${sel}`); return css.slice(i, css.indexOf("}", i)); };
  const themes = { light: tokens(block(':root,[data-theme="light"]')), dark: tokens(block('[data-theme="dark"]')) };
  const share = Number(/\.graph-panel \.fl-node rect,[^{]*\{[^}]*fill:color-mix\(in oklch,var\(--k,var\(--graphite\)\) (\d+)%,var\(--paper\)\)/.exec(css)![1]) / 100;

  it("the conversion is right: black on white is 21:1, mid grey on white about 4.5", () => {
    expect(contrast([0, 0, 0], [1, 0, 0])).toBeCloseTo(21, 1);
    // A grey of oklch lightness 0.5693 is close to #767676, the lightest grey that passes on white (4.54:1).
    expect(Math.abs(contrast([0.5693, 0, 0], [1, 0, 0]) - 4.54)).toBeLessThan(0.1);
    // Pure sRGB red, oklch(0.628 0.2577 29.23), on white is 4:1.
    expect(Math.abs(contrast([0.628, 0.2577, 29.23], [1, 0, 0]) - 4.0)).toBeLessThan(0.1);
  });
  it("every record type's node: label on fill is 4.5:1 or better, and the outline stands off the paper by 3:1, in light and in dark", () => {
    const low: string[] = [];
    for (const [name, t] of Object.entries(themes)) {
      const paper = resolve(t, "var(--paper)"), ink = resolve(t, "var(--ink)");
      for (const type of RECORD_TYPES) {
        const k = resolve(t, `var(${GRAPH_KIND_TOKEN[type]})`);
        const label = contrast(ink, mix(k, paper, share));
        const outline = contrast(k, paper);
        if (label < 4.5 || outline < 3) low.push(`${name} ${type}: label ${label.toFixed(2)}, outline ${outline.toFixed(2)}`);
      }
      // A pending node is paper-filled; a kind with no token falls back to graphite.
      expect(contrast(ink, paper), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, mix(resolve(t, "var(--graphite)"), paper, share)), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(low).toEqual([]);
  });
  it("impact and options, the two that were drawn black, are a tinted fill a long way from black", () => {
    for (const t of Object.values(themes)) for (const type of ["impact", "options"] as const) {
      const fill = mix(resolve(t, `var(${GRAPH_KIND_TOKEN[type]})`), resolve(t, "var(--paper)"), share);
      expect(contrast(fill, [0, 0, 0])).toBeGreaterThan(1.3);
      expect(contrast(fill, resolve(t, "var(--paper)"))).toBeLessThan(1.6);
    }
  });
  it("P3 M6 repro: impact and options nodes on the example doc carry a kind class with a colour, and a legend swatch", () => {
    const d = parseDoc(readFileSync("examples/problem-doc.md", "utf8"), "problem-doc.md").doc;
    const panel = parseHtml(renderLens(d, "po")).querySelector(".graph-panel")!;
    const kinds = new Set(panel.querySelectorAll(".fl-node").flatMap((n) => n.className.split(" ").filter((c) => c.startsWith("gk-"))));
    expect([...kinds]).toEqual(expect.arrayContaining(["gk-impact", "gk-options"]));
    for (const k of kinds) expect(GRAPH_KIND_TOKEN[k.slice(3) as keyof typeof GRAPH_KIND_TOKEN], k).toBeTruthy();
    const legend = panel.querySelectorAll(".gp-legend li").map((li) => li.textContent);
    expect(legend).toEqual(expect.arrayContaining(["Impact", "Options"]));
    expect(panel.querySelectorAll(".gp-legend li").filter((li) => !li.querySelector(".gp-sw"))).toEqual([]);
  });
});

describe("the panel counts approved, pending and hidden correctly", () => {
  const g = filterGraph(buildGraph(parse(BODY)), { lens: "po" });
  it("a claim's count is of approved evidence, pending is named as pending", () => {
    const c = collapseEvidence(g);
    expect([c.counts.get("c1"), c.pending.get("c1")]).toEqual([1, 1]);
    expect([c.counts.get("c2"), c.pending.get("c2")]).toEqual([undefined, 1]);
    expect([evidenceCountLabel(2, 0), evidenceCountLabel(1, 1), evidenceCountLabel(0, 2), evidenceCountLabel(0, 0)]).toEqual(["2 evidence", "1 evidence, 1 pending", "2 evidence pending", ""]);
  });
  it("P3 M6 repro: the node says what the ring says, not '1 evidence' for evidence nobody approved", () => {
    const root = parseHtml(renderLens(parse(BODY), "po"));
    const node = (id: string) => root.querySelectorAll(".graph-panel .fl-node").find((n) => n.getAttribute("data-id") === id)!;
    const lines = (id: string) => node(id).querySelectorAll("tspan").map((t) => t.textContent);
    expect(lines("c2")[lines("c2").length - 1]).toBe("1 evidence pending");
    expect(lines("c1")[lines("c1").length - 1]).toBe("1 evidence, 1 pending");
    expect(root.querySelector('[data-record-id="c2"]')!.querySelector(".conf")!.getAttribute("data-level")).toBe("0");
    expect(root.querySelector('[data-record-id="c1"]')!.querySelector(".conf")!.getAttribute("aria-label")).toBe("Confidence 2 of 5: 1 approved evidence in this lens (1 names a source), 1 disputed, 1 pending review");
  });
  it("pending records are drawn dashed, named in the legend and counted in the summary line", () => {
    const panel = parseHtml(graphPanelHtml(g, "po"));
    const pend = panel.querySelectorAll(".fl-node").filter((n) => n.classList.contains("gp-pend")).map((n) => n.getAttribute("data-id"));
    expect(pend.sort()).toEqual(["c2", "r1"]);
    expect(panel.querySelector(".gp-n")!.textContent).toBe("6 records, 5 links, 2 pending review");
    expect(panel.querySelector(".gp-legend .gp-pend-k")!.textContent).toBe("Pending review");
    const all = parseHtml(graphPanelHtml(filterGraph(buildGraph(parse(BODY.replace(/status=pending/g, "status=approved"))), { lens: "po" }), "po"));
    expect(all.querySelector(".gp-n")!.textContent).toBe("6 records, 5 links");
    expect(all.querySelector(".gp-pend-k")).toBeNull();
  });
  it("with 'Show only approved' on, the panel takes the pending nodes out and says how many and why", async () => {
    const p = honestPage(parse(BODY));
    const note = () => p.main.querySelector(".graph-panel .gp-hidden")!.textContent;
    expect(note()).toBe("");
    await p.click(p.document.getElementById("pend-btn"));
    const gone = p.main.querySelectorAll(".graph-panel .fl-node").filter((n) => n.classList.contains("dgone")).map((n) => n.getAttribute("data-id")).sort();
    expect(gone).toEqual(["c2", "r1"]);
    expect(note()).toBe("2 of 6 hidden by the detail level or the approved-only filter");
    await p.click(p.document.getElementById("pend-btn"));
    expect(note()).toBe("");
  });
});

describe("graph --json answers review questions", () => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-graph-")), "doc.md");
  writeFileSync(f, `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${BODY}\n\n` +
    `:::claim{id=c3 section=s confidence=5 status=approved}\nSure.\n:::\n\n:::summary{id=s1 section=s lens=eng audience=eng depth=summary status=approved}\nFor engineers.\n:::\n\n` +
    `:::decision{id=d2 section=s date=2026-12-03 decided_by=Jo source=verbal supersedes=d1 status=pending}\nRedo it.\n:::\n`);
  const out = spawnSync("node", [cli, "graph", f, "--json"], { encoding: "utf8" });
  const j = JSON.parse(out.stdout) as { nodes: Record<string, unknown>[]; edges: { from: string; to: string; kind: string }[]; edge_kinds: string[] };
  const node = (id: string) => j.nodes.find((n) => n.id === id)!;
  it("every node has status, depth and audience; a summary its lens", () => {
    expect(out.status).toBe(0);
    expect(j.nodes.filter((n) => typeof n.status !== "string" || typeof n.depth !== "string" || !Array.isArray(n.audience))).toEqual([]);
    expect(node("c2").status).toBe("pending");
    expect(node("s1")).toMatchObject({ lens: "eng", depth: "summary" });
  });
  it("P3 M9: 'claims with no approved evidence', 'evidence with no source' and 'unsupported overrides' can be scripted", () => {
    const lensRing = { computed: 2, approved_evidence: 1, pending_evidence: 1, sourced_evidence: 1, open_conflicts: 1, hidden_in_this_lens: 0 };
    // Doc-wide first, then the ring each lens that shows the claim draws: the Visual lens does not show the evidence.
    expect(node("c1").confidence).toEqual({ computed: 2, author_set: null, approved_evidence: 1, pending_evidence: 1, sourced_evidence: 1, open_conflicts: 1, unsupported_in: [],
      by_lens: { po: lensRing, eng: lensRing, vis: { computed: 0, approved_evidence: 0, pending_evidence: 0, sourced_evidence: 0, open_conflicts: 1, hidden_in_this_lens: 1 } } });
    expect((node("c3").confidence as { unsupported_in: string[] }).unsupported_in).toEqual(["po", "eng", "vis"]);
    expect(node("c3").confidence).toMatchObject({ computed: 0, author_set: 5 });
    const claims = j.nodes.filter((n) => n.type === "claim") as { id: string; confidence: { approved_evidence: number } }[];
    expect(claims.filter((n) => n.confidence.approved_evidence === 0).map((n) => n.id)).toEqual(["c2", "c3"]);
    expect(j.nodes.filter((n) => n.type === "evidence" && !n.src).map((n) => n.id)).toEqual(["e-p2"]);
    expect(node("e-ok").src).toBe("a");
  });
  it("a decision carries state, date and who; superseded only once an approved decision replaces it", () => {
    expect(node("d1")).toMatchObject({ state: "made", date: "2026-12-01", status: "approved" });
    expect(node("d2")).toMatchObject({ state: "made", date: "2026-12-03", decided_by: "Jo", status: "pending" });
    writeFileSync(f, readFileSync(f, "utf8").replace("supersedes=d1 status=pending", "supersedes=d1 status=approved"));
    const again = JSON.parse(spawnSync("node", [cli, "graph", f, "--json"], { encoding: "utf8" }).stdout) as typeof j;
    expect(again.nodes.find((n) => n.id === "d1")).toMatchObject({ state: "superseded" });
  });
  it("edges carry their kind, and the kinds the output can hold are listed in the output", () => {
    expect(j.edge_kinds).toEqual([...EDGE_KINDS]);
    expect(j.edges.filter((e) => !j.edge_kinds.includes(e.kind))).toEqual([]);
    expect(new Set(j.edges.map((e) => e.kind))).toEqual(new Set(["ref", "evidence", "conflict", "supersedes"]));
  });
  it("a hidden record is not in the output", () => {
    const g2 = join(mkdtempSync(join(tmpdir(), "docto-graph-")), "doc.md");
    writeFileSync(g2, `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s}\nA.\n:::\n\n${ev("e1", "c1", "src=secret visibility=hidden")}\n`);
    const r = JSON.parse(spawnSync("node", [cli, "graph", g2, "--json"], { encoding: "utf8" }).stdout) as typeof j;
    expect(r.nodes.map((n) => n.id)).toEqual(["c1"]);
    expect(r.nodes[0]!.confidence).toMatchObject({ approved_evidence: 0 });
  });
});
