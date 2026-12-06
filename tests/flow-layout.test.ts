import { describe, expect, it } from "vitest";
import { parseFlow } from "../src/flow.js";
import { layoutFlow } from "../src/flow-layout.js";
import { fitBox } from "../src/flow-view.js";

describe("fitBox", () => {
  it("sizes the frame to a wide one-row flow, with no blank band", () => {
    const g = fitBox(1800, 90, 880, 380, 0.6);
    expect(g.boxH).toBe(96);
    expect(g.boxH).toBeLessThan(180);
  });
  it("shows an 8-lane sequence to its bottom, within the cap", () => {
    const g = fitBox(1456, 620, 880, 900, 0.85);
    expect(g.s).toBe(0.85);
    expect(g.boxH).toBeGreaterThanOrEqual(Math.ceil(620 * 0.85));
    expect(g.boxH).toBeLessThanOrEqual(900);
  });
  it("does not blow a small drawing up past 1.2x", () => {
    const g = fitBox(300, 120, 1000, 380, 0.6);
    expect(g.s).toBe(1.2);
    expect(g.boxH).toBe(Math.ceil(120 * 1.2) + 12);
  });
  it("caps a tall drawing at the max and fills the box when it fits", () => {
    expect(fitBox(500, 2000, 800, 380, 0.6).boxH).toBe(380);
    const g = fitBox(400, 300, 800, 380, 0.6);
    expect(g.vh).toBeCloseTo(g.boxH / g.s);
  });
});

const lay = (src: string) => {
  const r = parseFlow(src);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return layoutFlow(r.flow);
};

describe("layoutFlow", () => {
  it("places every node inside the canvas, LR ranks left to right", () => {
    const l = lay(`flowchart LR\n  A[One] --> B[Two]\n  B -->|yes| C([Three])\n  link C rec-1`);
    expect(l.nodes).toHaveLength(3);
    const [a, b, c] = l.nodes;
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    for (const n of l.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w).toBeLessThanOrEqual(l.width);
      expect(n.y + n.h).toBeLessThanOrEqual(l.height);
    }
    expect(c.link).toBe("rec-1");
    expect(l.edges.find((e) => e.label === "yes")).toBeTruthy();
    expect(l.edges.every((e) => /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/.test(e.d))).toBe(true);
  });

  it("TD ranks top to bottom", () => {
    const l = lay(`flowchart TD\n  A --> B`);
    expect(l.nodes[0].y).toBeLessThan(l.nodes[1].y);
  });

  it("is deterministic", () => {
    const s = `flowchart LR\n  A --> B\n  A --> C\n  B --> D\n  C --> D`;
    expect(lay(s)).toEqual(lay(s));
  });

  it("draws group boxes around their members", () => {
    const l = lay(`flowchart LR\nsubgraph srv [Server]\nA --> B\nend\nX --> A`);
    const g = l.groups[0];
    expect(g.title).toBe("Server");
    for (const id of ["A", "B"]) {
      const n = l.nodes.find((x) => x.id === id)!;
      expect(n.x).toBeGreaterThanOrEqual(g.x);
      expect(n.x + n.w).toBeLessThanOrEqual(g.x + g.w + 0.5);
      expect(n.y + n.h).toBeLessThanOrEqual(g.y + g.h + 0.5);
    }
  });
});
