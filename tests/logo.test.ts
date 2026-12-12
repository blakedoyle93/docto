import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NAME, WORDMARK } from "../src/brand.js";
import { DARK_OUTLINE, DOCTOPUS_16, DOCTOPUS_32, LOGO_DARK_CSS, PALETTE, PICO8, faviconLink, faviconSvg, logoFile, logoSvg, logoUse, outlinePixels } from "../src/logo.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const colours = (grid: readonly string[]) => [...new Set(grid.join("").replace(/\./g, ""))].sort();

describe("the Docto mark", () => {
  it("is two square grids, 32px and 16px, drawn in PICO-8 colours plus two mixed ones", () => {
    expect(PICO8).toHaveLength(16);
    expect(PALETTE.slice(0, 16)).toEqual([...PICO8]);
    // The two colours outside the fixed sixteen: the skin in shade and the coffee.
    expect(PALETTE.slice(16)).toEqual(["#D83F8B", "#742F29"]);
    for (const [grid, n] of [[DOCTOPUS_32, 32], [DOCTOPUS_16, 16]] as const) {
      expect(grid).toHaveLength(n);
      for (const row of grid) expect(row).toMatch(new RegExp(`^[0-9a-h.]{${n}}$`));
    }
    // 32px: outline, inner line, hammer shade, mirror and band shade, steel, white, blush, hammer, stethoscope, mirror glint, skin, highlight, skin shade, coffee.
    expect(colours(DOCTOPUS_32)).toEqual(["1", "2", "4", "5", "6", "7", "8", "9", "c", "d", "e", "f", "g", "h"]);
    expect(colours(DOCTOPUS_16)).toEqual(["1", "5", "6", "7", "8", "e", "f", "g"]);
  });

  it("the 16px is its own drawing, not the 32px scaled down", () => {
    const halved = DOCTOPUS_32.filter((_, y) => y % 2 === 0).map((row) => [...row].filter((_, x) => x % 2 === 0).join(""));
    expect(halved).not.toEqual([...DOCTOPUS_16]);
  });

  it("renders crisp: whole-pixel rects, crispEdges, no filters, gradients or strokes", () => {
    for (const [svg, n] of [[logoSvg(), 32], [faviconSvg(), 16]] as const) {
      expect(svg).toContain(`viewBox="0 0 ${n} ${n}"`);
      expect(svg).toContain('shape-rendering="crispEdges"');
      expect(svg).not.toMatch(/filter|gradient|stroke|opacity|\d\.\d/);
      for (const m of svg.matchAll(/fill="([^"]+)"/g)) expect(PALETTE as readonly string[]).toContain(m[1]);
    }
    expect(logoSvg(128)).toContain(' width="128" height="128"');
    expect(logoSvg()).not.toContain("width=\"32\"");
  });

  it("paints exactly the pixels in the grid", () => {
    const painted = (svg: string) => [...svg.matchAll(/width="(\d+)" height="1"/g)].reduce((n, m) => n + Number(m[1]), 0);
    const filled = (grid: readonly string[]) => grid.join("").replace(/\./g, "").length;
    expect(painted(logoSvg())).toBe(filled(DOCTOPUS_32));
    expect(painted(faviconSvg())).toBe(filled(DOCTOPUS_16));
  });

  it("the viewer shows the 32px mark beside the lowercase wordmark, and the 16px one as an inline favicon", () => {
    const html = renderDoc(parseDoc("---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n", "x.md").doc);
    expect(html).toContain(`<span class="brand"><span class="mark" aria-hidden="true">${logoSvg(undefined, "docto-mark")}</span><span class="wm">doctopus</span></span>`);
    // The launcher draws the same mark again from that one, not a second 24 KB copy.
    expect(html).toContain(`<span class="mark lc-i" aria-hidden="true">${logoUse("docto-mark", 40)}</span>`);
    expect(html.match(/<rect /g)!.length).toBe(logoSvg().match(/<rect /g)!.length);
    expect(html).toContain(faviconLink());
    expect(faviconLink()).toContain(`href="data:image/svg+xml,${encodeURIComponent(faviconSvg())}"`);
    expect(html).toContain("<title>T · Doctopus</title>");
    expect(html).not.toMatch(/<link rel="icon"[^>]*href="(?!data:)/);
    // The name people read is Doctopus (the command stays docto, and so do the ids built from it, "docto-mark").
    expect(WORDMARK).toBe("doctopus");
    expect(NAME).toBe("Doctopus");
  });

  it("the README images are the generated marks, so they cannot drift from the code", () => {
    expect(readFileSync(join(root, "docs", "logo", "doctopus.svg"), "utf8").trim()).toBe(logoFile(128));
    expect(readFileSync(join(root, "docs", "logo", "doctopus-16.svg"), "utf8").trim()).toBe(faviconSvg(16));
    const readme = readFileSync(join(root, "README.md"), "utf8");
    expect(readme).toContain("docs/logo/doctopus.svg");
    expect(readme).toMatch(/^# Doctopus$/m);
  });

  describe("dark theme: the outline gets lighter, the art stays", () => {
    const at = (grid: readonly string[], x: number, y: number) => grid[y]?.[x] ?? ".";

    it("the outline is every dark-blue pixel that touches the outside of the figure, never a face pixel", () => {
      for (const grid of [DOCTOPUS_32, DOCTOPUS_16]) {
        const out = outlinePixels(grid);
        expect(out.size).toBeGreaterThan(40);
        for (const k of out) {
          const [x, y] = k.split(",").map(Number) as [number, number];
          expect(at(grid, x, y), k).toBe("1");
        }
        // Some dark-blue pixels are not outline: the eyes, the mouth, the lines round a prop.
        const dark = grid.join("").split("").filter((c) => c === "1").length;
        expect(out.size).toBeLessThan(dark);
      }
      const out = outlinePixels(DOCTOPUS_32);
      // Hammer tip, the coffee, the top of the head, a foot, an arm tip.
      for (const k of ["29,0", "0,6", "12,1", "1,29", "11,30", "30,13"]) expect(out.has(k), k).toBe(true);
      // The heavy lid, the pupil of the wide eye, the mouth, the chest-piece rim, the mirror's inner edge.
      for (const k of ["9,11", "18,9", "13,15", "16,22", "12,4"]) expect(out.has(k), k).toBe(false);
    });

    it("only outline rects carry the class, and no pixel or fill changes", () => {
      const svg = logoSvg();
      const classed = [...svg.matchAll(/<rect class="fo" x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="([^"]+)"\/>/g)];
      const n = classed.reduce((a, m) => a + Number(m[3]), 0);
      expect(n).toBe(outlinePixels(DOCTOPUS_32).size);
      for (const m of classed) expect(m[4]).toBe(PICO8[1]);
      expect(svg.replace(/ class="fo"/g, "")).not.toContain("class=");
      expect(svg).not.toContain("<style");
    });

    it("the lighter colour is from the same palette and applies in dark only", () => {
      expect(PICO8 as readonly string[]).toContain(DARK_OUTLINE);
      expect(DARK_OUTLINE).not.toBe(PICO8[1]);
      // Through a custom property, so the launcher's <use> copy (where `.mark .fo` cannot match) turns too.
      expect(LOGO_DARK_CSS).toContain(`.fo{fill:var(--logo-fo,${PICO8[1]})}`);
      // Light by default: the page goes dark only on the reader's choice, never on the system setting.
      expect(LOGO_DARK_CSS).not.toContain("prefers-color-scheme");
      expect(LOGO_DARK_CSS).toContain(`[data-theme="dark"] .mark{--logo-fo:${DARK_OUTLINE}}`);
      const html = renderDoc(parseDoc("---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n", "x.md").doc);
      expect(html).toContain(LOGO_DARK_CSS);
    });

    it("the favicon and the README files carry their own dark rule, since no page styles reach them", () => {
      const rule = `<style>@media (prefers-color-scheme:dark){.fo{fill:${DARK_OUTLINE}}}</style>`;
      expect(faviconSvg()).toContain(rule);
      expect(logoFile(128)).toContain(rule);
      expect(logoFile(128).replace(rule, "")).toBe(logoSvg(128));
    });
  });
});
