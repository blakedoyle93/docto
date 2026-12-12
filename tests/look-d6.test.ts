// Direction D6 Hybrid plus the brand layer: the palette (contrast worked out from the tokens), the closed set of colour
// tokens, and the two jobs MEANING colour has. Pink (--wash, --accent) means decided or proposed. Amber (--w-amber,
// --hatch, --warn and its aliases) means draft, in conflict or flagged. A scan of every stylesheet in src/ fails when
// either appears on anything else. The BRAND tokens (--brand navy, --brand-pink, --brand-tint) are chrome and identity
// only (header, active states, links, labels, outlines, base bars); they may not stand in for a meaning.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { DARK_PALETTE, LIGHT_PALETTE, renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { fontCss } from "../src/fonts.js";

const tokens = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
const themes = { light: tokens(LIGHT_PALETTE), dark: tokens(DARK_PALETTE) };
type RGB = [number, number, number];
const rgba = (t: Map<string, string>, v: string): { c: RGB; a: number } => {
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v);
  if (ref) return rgba(t, t.get(ref[1]!)!);
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
  if (!m) throw new Error(`not a hex colour: ${v}`);
  return { c: [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255) as RGB, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
};
const over = (fg: { c: RGB; a: number }, bg: RGB): RGB => fg.c.map((x, i) => x * fg.a + bg[i]! * (1 - fg.a)) as RGB;
const lum = (c: number[]) => { const l = c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
const ratio = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };

/** Every colour token a palette may define. A new one is a design decision, so it has to be added here on purpose. */
const ALLOWED = ["--paper", "--surface", "--ink", "--graphite", "--hair", "--hair-soft", "--brand", "--brand-pink", "--brand-tint", "--accent", "--wash", "--warn", "--warn-tint", "--w-amber", "--hatch", "--bar", "--red", "--shadow", "--blue", "--blue-tint", "--amber", "--amber-soft", "--k-summary", "--k-claim", "--k-evidence", "--k-term", "--k-goal", "--k-decision", "--k-answer", "--k-risk", "--k-conflict", "--k-diagram", "--k-action", "--k-assumption", "--k-requirement"];

describe("D6 palette", () => {
  it.each(["light", "dark"] as const)("%s: defines exactly the allowed tokens", (name) => {
    expect([...themes[name].keys()].filter((k) => k !== "color-scheme" && !ALLOWED.includes(k))).toEqual([]);
    expect(ALLOWED.filter((k) => !themes[name].has(k))).toEqual([]);
  });
  it.each(["light", "dark"] as const)("%s: the D6 values (paper, ink, graphite, accent, hatch, warn, brand)", (name) => {
    const want = name === "light"
      ? { "--paper": "#FBFBFA", "--ink": "#141A38", "--graphite": "#565A72", "--accent": "#B0245F", "--hatch": "#DE9300", "--warn": "#8A5200", "--brand": "#1D2B53", "--brand-pink": "#D83F8B" }
      : { "--paper": "#111835", "--ink": "#F2EEE6", "--graphite": "#AEB3CE", "--accent": "#FF8DB6", "--hatch": "#FFC247", "--warn": "#FFB547", "--brand": "#A9B9F0", "--brand-pink": "#FF8DB6" };
    for (const [k, v] of Object.entries(want)) expect(themes[name].get(k), k).toBe(v);
  });
  it.each(["light", "dark"] as const)("%s: links, record kinds, charts and diagram outlines are the brand navy; only a conflict is amber", (name) => {
    const t = themes[name];
    const hue = (k: string) => { let v = t.get(k)!; while (/^var\(/.test(v)) v = t.get(/^var\((--[a-z0-9-]+)\)$/.exec(v)![1]!)!; return v.slice(0, 7).toLowerCase(); };
    for (const k of ["--blue", "--k-summary", "--k-claim", "--k-evidence", "--k-term", "--k-goal", "--k-decision", "--k-answer", "--k-risk", "--k-diagram", "--bar"]) expect(hue(k), k).toBe(hue("--brand"));
    expect(hue("--k-conflict")).toBe(hue("--warn"));
  });
  it("dark paper is the logo's night: a deep navy, not a grey-black", () => {
    const [r, g, b] = rgba(themes.dark, "var(--paper)").c.map((x) => x * 255) as RGB;
    expect(b - r).toBeGreaterThanOrEqual(25);
    expect(b).toBeGreaterThan(g);
    expect(lum([r / 255, g / 255, b / 255])).toBeLessThan(0.025);
  });
  it.each(["light", "dark"] as const)("%s: text is 4.5:1 on paper and surface, and on the pink and amber marks laid over paper", (name) => {
    const t = themes[name], c = (k: string) => rgba(t, `var(${k})`), paper = c("--paper").c, low: string[] = [];
    for (const bg of ["--paper", "--surface"]) for (const fg of ["--ink", "--graphite", "--accent", "--warn", "--red", "--brand"]) {
      const r = ratio(c(fg).c, c(bg).c); if (r < 4.5) low.push(`${fg} on ${bg} ${r.toFixed(2)}`);
    }
    for (const mark of ["--wash", "--w-amber", "--warn-tint", "--hair", "--hair-soft", "--brand-tint"]) {
      const ground = over(c(mark), paper);
      for (const fg of ["--ink", ...(mark === "--hair-soft" || mark === "--brand-tint" ? ["--graphite"] : []), ...(mark === "--brand-tint" ? ["--brand"] : [])]) { const r = ratio(c(fg).c, ground); if (r < 4.5) low.push(`${fg} on ${mark} ${r.toFixed(2)}`); }
    }
    expect(low).toEqual([]);
  });
  it.each(["light", "dark"] as const)("%s: the hatch has its ink outline at 3:1, and the focus ring and graphite edges are 3:1", (name) => {
    const t = themes[name], c = (k: string) => rgba(t, `var(${k})`).c;
    expect(ratio(c("--ink"), c("--paper"))).toBeGreaterThanOrEqual(3);
    expect(ratio(c("--accent"), c("--paper"))).toBeGreaterThanOrEqual(3);
    for (const bg of ["--paper", "--surface"]) expect(ratio(c("--brand-pink"), c(bg)), `brand-pink on ${bg}`).toBeGreaterThanOrEqual(3);
    for (const bg of ["--paper", "--surface"]) expect(ratio(c("--brand"), c(bg)), `brand on ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c("--paper"), c("--brand")), "paper text on a brand fill").toBeGreaterThanOrEqual(4.5);
    expect(ratio(c("--graphite"), c("--surface"))).toBeGreaterThanOrEqual(3);
    expect(ratio(over(rgba(t, "var(--hair)"), c("--paper")), c("--paper"))).toBeLessThan(3);
  });
});

const SRC = readdirSync("src").filter((f) => f.endsWith(".ts") && !["fonts.ts", "logo.ts"].includes(f));
const files = SRC.map((f) => [f, readFileSync(`src/${f}`, "utf8")] as const);

describe("D6 colour stays inside the palette", () => {
  const paletteHex = new Set([...Object.values(themes).flatMap((t) => [...t.values()])].flatMap((v) => (/^#/.test(v) ? [v.slice(0, 7).toLowerCase()] : [])));
  it("no stylesheet or script writes a colour of its own: every hex is a grey or a palette value", () => {
    const stray: string[] = [];
    for (const [f, text] of files) {
      if (f === "render.ts") continue; // the palettes live here; the rest of the file is checked below with them cut out
      for (const m of text.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
        const h = m[1]!.toLowerCase(), neutral = h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6);
        if (!neutral && !paletteHex.has(`#${h}`)) stray.push(`${f} #${h}`);
      }
    }
    const render = files.find(([f]) => f === "render.ts")![1].replace(/export const (LIGHT|DARK)_PALETTE = `[^`]*`;/g, "");
    for (const m of render.matchAll(/#([0-9a-fA-F]{6})\b/g)) stray.push(`render.ts #${m[1]}`);
    expect(stray).toEqual([]);
  });
  it("the mock's iframe palette is the page's: brand navy links and buttons, brand pink on the focus ring", () => {
    const src = files.find(([f]) => f === "mock-view.ts")![1];
    for (const v of ["#FBFBFA", "#141A38", "#111835", "#F2EEE6"]) expect(src, v).toContain(v);
    expect(src).toContain("--blue:#1D2B53;--ring:#D83F8B");
    expect(src).toContain("--blue:#A9B9F0;--ring:#FF8DB6");
  });
  it("the retired palette hues are gone from the source", () => {
    for (const [f, text] of files) expect(text, f).not.toMatch(/#(131A33|F7F4F7|0B6FB8|5CBBFF|9DB0FF|29ADFF)/i);
  });
});

/** Rules whose declarations read a pink or an amber token, with the words that say what they are for. */
const PINK = /var\(--(wash|accent)\b/, AMBER = /var\(--(w-amber|hatch|warn|warn-tint|amber|amber-soft|k-conflict)\b/;
// .stg-decided: the library's decided dot (R4-10).
const PINK_FOR = /\.dstate-(made|proposed)|\.ds-decided|\.stg-decided|\.opt-on|\[data-type="decision"\]/;
const AMBER_FOR = /\.dstate-pending|\.sec-pend|\.noted|\.lown|\.gd-(step|q|gap)|\.fchip-attn|\.pend\b|\.conf\b|\.card-a|\.contra|\.cx-|\.conf-disputed|\.ev-src-flag|\.ev-pend|\[data-status="pending"\]|^mark$|\[data-type="conflict"\]|\[data-tone="warn"\]|\.status\b|\.sec-conf|\.cf-vs|\.review-btn|\.au-rule::before|\.doc-ver-due|\[data-warn\]|\.fig-old|\.xq-(flag|rev|drift)|\.tk-old/;
// Added since: the author's draft rule (.au-rule), a check that is due (.doc-ver-due), a flagged relation ([data-warn]),
// a figure or ticket whose source has moved on (.fig-old, .tk-old) and a quote flagged or drifted (.xq-*). Each is a draft or a flag.
const rules = () => files.flatMap(([f, text]) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ f, sel: m[1]!.trim().split("\n").pop()!.trim(), body: m[2]! })));

describe("D6: pink and amber only for their two meanings", () => {
  it("pink (wash, accent) is on a decision, the chosen option and the decided dot only (the focus ring is brand pink now)", () => {
    const hits = rules().filter((r) => PINK.test(r.body));
    expect(hits.length).toBeGreaterThan(3);
    expect(hits.filter((r) => !PINK_FOR.test(r.sel)).map((r) => `${r.f}: ${r.sel}`)).toEqual([]);
  });
  it("amber (w-amber, hatch, warn and its aliases) is on a draft, a conflict, a flag or a gap only", () => {
    const hits = rules().filter((r) => AMBER.test(r.body));
    expect(hits.length).toBeGreaterThan(8);
    expect(hits.filter((r) => !AMBER_FOR.test(r.sel)).map((r) => `${r.f}: ${r.sel}`)).toEqual([]);
  });
  it("brand tokens (brand, brand-pink, brand-tint) are chrome only: never on a rule that carries a meaning", () => {
    const BRAND = /var\(--brand/;
    const hits = rules().filter((r) => BRAND.test(r.body));
    expect(hits.length).toBeGreaterThan(15);
    expect(hits.filter((r) => PINK_FOR.test(r.sel) || AMBER_FOR.test(r.sel)).map((r) => `${r.f}: ${r.sel}`)).toEqual([]);
    expect(rules().filter((r) => /var\(--(accent|wash)\b/.test(r.body) && /focus-visible|\.lens|\.depth|\.btn|^a\b|\.wm|\.bar\b|\.doc-section/.test(r.sel)).map((r) => r.sel)).toEqual([]);
  });
  it("the scan can fail: a pink link or an amber chart bar would be caught", () => {
    expect(PINK_FOR.test("a")).toBe(false);
    expect(AMBER_FOR.test(".chp-bar")).toBe(false);
    expect(PINK_FOR.test(":focus-visible")).toBe(false);
  });
  it("the retired record colours are not read anywhere (--rec-*, --visual, --c1..--c4, --accent-tint)", () => {
    for (const [f, text] of files) expect(text, f).not.toMatch(/var\(--(rec-\d|visual|c[1-4]|accent-tint)\)/);
  });
});

describe("D6 on a page", () => {
  const doc = parseDoc(`---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::decision{id=d1 section=a status=approved date=2026-12-01 source=verbal}\nWe renew the hold once.\n:::\n\n:::claim{id=c1 section=a status=pending}\nA draft claim.\n:::\n\n:::chart{id=ch section=a kind=bar x=w y=n unit=n status=approved}\n\`\`\`csv\nw,n\na,1\nb,5\n\`\`\`\n\`\`\`annotations\nb | A spike\n\`\`\`\n:::\n`, "d.md").doc;
  const html = renderDoc(doc);
  it("is set in one embedded face, Newsreader, with no remote font and no second family", () => {
    expect(fontCss()).toContain('font-family:"Newsreader"');
    expect(html).toContain('font-family:"Newsreader"');
    expect(html).not.toMatch(/STIX|Archivo|fonts\.googleapis|fonts\.gstatic/);
    expect(html).toContain("--sans:var(--serif)");
  });
  it("embeds the face at a size that keeps the page light", () => { expect(fontCss().length).toBeLessThan(110_000); });
  it("the brand layer: header wordmark, one pink tick over each heading (no header or section rule), navy base bars", () => {
    expect(html).toMatch(/\.wm\{[^}]*color:var\(--brand\)/);
    expect(html).not.toMatch(/\.bar\{[^}]*border-bottom:3px/);
    expect(html).not.toMatch(/\.doc-section\{border-top:2px/);
    expect(html).not.toMatch(/\.sec-head>h2::before\{[^}]*brand-pink/);
    expect(html).toMatch(/:focus-visible\{outline:2px solid var\(--brand-pink\)/);
    expect(html).toMatch(/\.chip\{[^}]*color:var\(--brand\)/);
  });
  it("a bar with a note is marked flagged (hatch), and an unmarked bar is not", () => {
    expect(html).toMatch(/class="chp-bar noted"/);
    expect(html).toMatch(/class="chp-bar"/);
  });
});
