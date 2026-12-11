// Round 3 polish (LEDGER R3-F, lane r3-polish): one test per item.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = (f: string) => readFileSync(`src/${f}`, "utf8");
/** Every CSS rule `selector{body}` in a source file whose selector holds :focus-visible. */
const focusRules = (text: string) => [...text.matchAll(/([^{}`]*:focus-visible[^{}`]*)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

describe("1. focus rings are brand pink, never the old blue pencil (DESIGN.md Rules: Focus)", () => {
  it("no :focus-visible rule in ask, author, elements or playback draws with var(--blue)", () => {
    for (const f of ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts"]) {
      const blue = focusRules(src(f)).filter((r) => /var\(--blue\)/.test(r.body)).map((r) => `${f}: ${r.sel}`);
      expect(blue).toEqual([]);
    }
  });
  it("every pink focus outline there is 2px", () => {
    for (const f of ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts"]) {
      const bad = focusRules(src(f)).filter((r) => /outline:[^;}]*var\(--brand-pink\)/.test(r.body) && !/outline:2px solid var\(--brand-pink\)/.test(r.body)).map((r) => `${f}: ${r.sel}`);
      expect(bad).toEqual([]);
    }
  });
});

const OWNED = ["ask-client.ts", "author-client.ts", "elements.ts", "playback.ts", "reader.ts", "decisions-view.ts", "code-block.ts", "guide-client.ts", "graph-view.ts", "start-page.ts", "mock-view.ts", "diagram.ts", "flow-layout.ts"];

describe("2. no tracking on labels and buttons (DESIGN.md Tokens: sentence case, no tracking)", () => {
  it("no positive letter-spacing in any file this lane owns (nav-client.ts and render.ts belong to r2-chrome)", () => {
    const hits = OWNED.flatMap((f) => [...src(f).matchAll(/letter-spacing:\s*\+?\.?0*[.]?[1-9][^;}]*/g)].filter((m) => !/^letter-spacing:\s*-/.test(m[0])).map((m) => `${f}: ${m[0]}`));
    expect(hits).toEqual([]);
  });
});

import { READER_CSS } from "../src/reader.js";
import { PLAYBACK_CSS } from "../src/playback.js";
import { MOCK_CSS } from "../src/mock-view.js";

describe("3. one chevron rule for every fold row (DESIGN.md Folds: one disclosure glyph, drawn in reader.ts)", () => {
  const GLYPH = /([^{}]*)\{[^{}]*border-width:0 1\.5px 1\.5px 0[^{}]*rotate\(-45deg\)/g;
  it("the step-list fold row draws no chevron of its own; reader.ts's one rule covers it, shut and open", () => {
    expect([...PLAYBACK_CSS.matchAll(GLYPH)]).toEqual([]);
    expect([...MOCK_CSS.matchAll(GLYPH)]).toEqual([]);
    const rules = [...READER_CSS.matchAll(GLYPH)].map((m) => m[1].trim());
    expect(rules.length).toBe(1);
    expect(rules[0]).toContain(".pb-fold>summary");
    expect(READER_CSS).toMatch(/:is\([^)]*\.pb-fold\[open\]>summary[^)]*\)::before\{transform:rotate\(45deg\)\}/);
  });
});

import { parseDoc } from "../src/parse.js";
import { mockHtml } from "../src/mock-view.js";
import { parseHtml } from "./fake-dom.js";

describe("4. a mock's step list folds like a flow's: a closed Steps · N row under the mock (P4)", () => {
  const md = `---\ntitle: T\nsections: [{id: s, title: S}]\n---\n:::mock{id=m1 section=s caption="Sign in flow" start=login}\n\`\`\`screen login\n<h1>Sign in</h1><button data-go="home">Go</button>\n\`\`\`\n\`\`\`screen home\n<h1>Home</h1>\n\`\`\`\n\`\`\`screen out\n<h1>Out</h1>\n\`\`\`\n:::\n`;
  it("the same details.pb-fold markup as a flow, closed, holding the ol; the caption above it shows the step", () => {
    const root = parseHtml(mockHtml(parseDoc(md, "a.md").doc.records[0]!));
    const fold = root.querySelector("figure.mock > details.pb-fold")!;
    expect(fold).not.toBeNull();
    expect(fold.hasAttribute("open")).toBe(false);
    expect(fold.querySelector("summary")!.textContent).toBe("Steps · 3");
    expect(fold.querySelector("ol.mock-steps")).not.toBeNull();
    expect(root.querySelector("figure.mock > ol.mock-steps")).toBeNull();
    const live = root.querySelector("figure.mock > p.mock-live")!;
    expect(live.getAttribute("class")).toBe("mock-live");
    expect(live.nextElementSibling).toBe(fold);
  });
  it("open in print and with script off (the playback rule, which the page always carries)", () => {
    expect(PLAYBACK_CSS).toMatch(/@media print,\(scripting:none\)\{[^}]*\.pb-fold::details-content\{content-visibility:visible/);
  });
});

describe("5. at 390 a drawn record's frame is as wide on the reader page as on the author's (P18, P19)", () => {
  // Re-pinned in r7-draw: R5-1 (f0655f0) dropped the reader's 44px phone gutter, so there is nothing for a figure to take back.
  it("the reader's phone page holds no gutter for the floating mark, so a drawn figure is as wide as the author's", () => {
    expect(READER_CSS).not.toContain("margin-right:-44px");
    expect(READER_CSS).toContain('@media (max-width:699px){html:not([data-author]) .doc-section>.rec[data-type="mock"]{-webkit-mask-image:none;mask-image:none}}');
  });
});

import { parseFlow } from "../src/flow.js";
import { layoutFlow, type FlowLayout } from "../src/flow-layout.js";

describe("6. the phone's top-to-bottom drawing routes a back edge down one side, so nothing crosses (P19)", () => {
  type Pt = { x: number; y: number };
  const segs = (d: string): [Pt, Pt][] => {
    const pts = [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map((m) => ({ x: +m[1]!, y: +m[2]! }));
    return pts.slice(1).map((q, i) => [pts[i]!, q]);
  };
  const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => {
    const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const e = 1e-6;
    return o(a, b, c) * o(a, b, d) < -e && o(c, d, a) * o(c, d, b) < -e;
  };
  const throughBox = (p: Pt, q: Pt, n: { x: number; y: number; w: number; h: number }) => {
    // Sample the segment: any point strictly inside the box (1px in from its border) is a pass through it.
    for (let t = 0; t <= 1; t += 0.01) {
      const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
      if (x > n.x + 1 && x < n.x + n.w - 1 && y > n.y + 1 && y < n.y + n.h - 1) return true;
    }
    return false;
  };
  const problems = (L: FlowLayout) => {
    const out: string[] = [];
    L.edges.forEach((e, i) => {
      for (const [p, q] of segs(e.d)) for (const n of L.nodes) if (n.id !== e.from && n.id !== e.to && throughBox(p, q, n)) out.push(`${e.from}>${e.to} through ${n.id}`);
      L.edges.forEach((f, j) => {
        if (j <= i) return;
        for (const [p, q] of segs(e.d)) for (const [r, s] of segs(f.d)) if (cross(p, q, r, s)) out.push(`${e.from}>${e.to} x ${f.from}>${f.to}`);
      });
    });
    return [...new Set(out)];
  };
  const CONTEXT = "flowchart TD\nR[Research inputs] --> S[Record store]\nS --> L[Lens filter]\nL --> V[Rendered doc]\nV --> Q[Reader question]\nQ --> A[Answer service]\nS --> A\nA --> P[Pending records]\nP -->|author approves| S";
  const LOOP = "flowchart TD\nA[Draft] --> B[Review]\nB --> C[Changes asked]\nC --> D[Revise]\nD -->|send again| B\nB --> E[Approved]";
  for (const [name, src] of [["the demo's context diagram", CONTEXT], ["a review loop", LOOP]] as const) {
    it(`${name}: no arrow crosses another or runs through a box, and the back edge enters its box from the side`, () => {
      const r = parseFlow(src);
      if (!r.ok) throw new Error(JSON.stringify(r.errors));
      const L = layoutFlow(r.flow, true, true);
      expect(problems(L)).toEqual([]);
      const back = L.edges.find((e) => e.label && /author approves|send again/.test(e.label))!;
      expect(segs(back.d).length).toBe(3);
      const xs = L.nodes.map((n) => [n.x, n.x + n.w]).flat();
      const lane = segs(back.d)[1]![0].x;
      expect(lane < Math.min(...xs) || lane > Math.max(...xs)).toBe(true);
      expect(back.lx).toBeGreaterThan(0);
      for (const e of L.edges) for (const [p, q] of segs(e.d)) for (const v of [p, q]) { expect(v.x).toBeGreaterThanOrEqual(0); expect(v.x).toBeLessThanOrEqual(L.width); }
    });
  }
  it("the wide drawing is unchanged: its edges stay one straight line", () => {
    const r = parseFlow(CONTEXT.replace("TD", "LR"));
    if (!r.ok) throw new Error("parse");
    for (const e of layoutFlow(r.flow, false, true).edges) expect(segs(e.d).length).toBe(1);
  });
});
