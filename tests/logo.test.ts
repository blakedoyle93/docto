import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DARK_OUTLINE, FOLIO_16, FOLIO_32, LOGO_DARK_CSS, PICO8, faviconLink, faviconSvg, logoFile, logoSvg, outlinePixels } from "../src/logo.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const colours = (grid: readonly string[]) => [...new Set(grid.join("").replace(/\./g, ""))].sort();

describe("Folio, the loupe mark", () => {
  it("is two square hand-placed grids, 32px and 16px, drawn only in PICO-8 colours", () => {
    expect(PICO8).toHaveLength(16);
    for (const [grid, n] of [[FOLIO_32, 32], [FOLIO_16, 16]] as const) {
      expect(grid).toHaveLength(n);
      for (const row of grid) expect(row).toMatch(new RegExp(`^[0-9a-f.]{${n}}$`));
    }
    // 32px: outline, rim shadow, paper shade, paper, rim, handle, highlight line, glass, rim light, page-corner fold.
    expect(colours(FOLIO_32)).toEqual(["1", "2", "6", "7", "8", "9", "a", "c", "e", "f"]);
    expect(colours(FOLIO_16)).toEqual(["1", "6", "7", "8", "9", "e"]);
  });

  it("the 16px is its own drawing, not the 32px scaled down", () => {
    const halved = FOLIO_32.filter((_, y) => y % 2 === 0).map((row) => [...row].filter((_, x) => x % 2 === 0).join(""));
    expect(halved).not.toEqual([...FOLIO_16]);
  });

  it("renders crisp: whole-pixel rects, crispEdges, no filters, gradients or strokes", () => {
    for (const [svg, n] of [[logoSvg(), 32], [faviconSvg(), 16]] as const) {
      expect(svg).toContain(`viewBox="0 0 ${n} ${n}"`);
      expect(svg).toContain('shape-rendering="crispEdges"');
      expect(svg).not.toMatch(/filter|gradient|stroke|opacity|\d\.\d/);
      for (const m of svg.matchAll(/fill="([^"]+)"/g)) expect(PICO8 as readonly string[]).toContain(m[1]);
    }
    expect(logoSvg(128)).toContain(' width="128" height="128"');
    expect(logoSvg()).not.toContain("width=\"32\"");
  });

  it("paints exactly the pixels in the grid", () => {
    const painted = (svg: string) => [...svg.matchAll(/width="(\d+)" height="1"/g)].reduce((n, m) => n + Number(m[1]), 0);
    const filled = (grid: readonly string[]) => grid.join("").replace(/\./g, "").length;
    expect(painted(logoSvg())).toBe(filled(FOLIO_32));
    expect(painted(faviconSvg())).toBe(filled(FOLIO_16));
  });

  it("the viewer shows the 32px mark beside the lowercase wordmark, and the 16px one as an inline favicon", () => {
    const html = renderDoc(parseDoc("---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n", "x.md").doc);
    expect(html).toContain(`<span class="brand"><span class="mark" aria-hidden="true">${logoSvg()}</span><span class="wm">loupe</span></span>`);
    expect(html).toContain(faviconLink());
    expect(faviconLink()).toContain(`href="data:image/svg+xml,${encodeURIComponent(faviconSvg())}"`);
    expect(html).toContain("<title>T · loupe</title>");
    expect(html).not.toMatch(/<link rel="icon"[^>]*href="(?!data:)/);
  });

  it("the README images are the generated marks, so they cannot drift from the code", () => {
    expect(readFileSync(join(root, "docs", "logo", "folio.svg"), "utf8").trim()).toBe(logoFile(128));
    expect(readFileSync(join(root, "docs", "logo", "folio-16.svg"), "utf8").trim()).toBe(faviconSvg(16));
    const readme = readFileSync(join(root, "README.md"), "utf8");
    expect(readme).toContain("docs/logo/folio.svg");
    expect(readme).toMatch(/^# loupe$/m);
  });

  describe("dark theme: the outline, arms and feet get lighter, the art stays", () => {
    const at = (grid: readonly string[], x: number, y: number) => grid[y]?.[x] ?? ".";

    it("the outline is every dark-blue pixel joined to the edge of the figure, never a face pixel", () => {
      for (const grid of [FOLIO_32, FOLIO_16]) {
        const out = outlinePixels(grid);
        expect(out.size).toBeGreaterThan(40);
        for (const k of out) {
          const [x, y] = k.split(",").map(Number) as [number, number];
          expect(at(grid, x, y), k).toBe("1");
        }
        // Some dark-blue pixels are not outline: the eyes, the mouth, the pupil in the glass.
        const dark = grid.join("").split("").filter((c) => c === "1").length;
        expect(out.size).toBeLessThan(dark);
      }
      const out = outlinePixels(FOLIO_32);
      // Feet (rows 29 and 30), the left arm (row 21), the paper's left edge.
      for (const k of ["8,29", "14,30", "2,21", "4,12"]) expect(out.has(k), k).toBe(true);
      // The small eye on the paper (row 12, columns 8 and 9), the mouth, the pupil seen through the glass.
      for (const k of ["8,12", "9,13", "7,18", "8,19", "17,12", "19,13"]) expect(out.has(k), k).toBe(false);
    });

    it("only outline rects carry the class, and no pixel or fill changes", () => {
      const svg = logoSvg();
      const classed = [...svg.matchAll(/<rect class="fo" x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="([^"]+)"\/>/g)];
      const n = classed.reduce((a, m) => a + Number(m[3]), 0);
      expect(n).toBe(outlinePixels(FOLIO_32).size);
      for (const m of classed) expect(m[4]).toBe(PICO8[1]);
      expect(svg.replace(/ class="fo"/g, "")).not.toContain("class=");
      expect(svg).not.toContain("<style");
    });

    it("the lighter colour is from the same palette and applies in dark only", () => {
      expect(PICO8 as readonly string[]).toContain(DARK_OUTLINE);
      expect(DARK_OUTLINE).not.toBe(PICO8[1]);
      expect(LOGO_DARK_CSS).toContain(`@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .mark .fo{fill:${DARK_OUTLINE}}}`);
      expect(LOGO_DARK_CSS).toContain(`[data-theme="dark"] .mark .fo{fill:${DARK_OUTLINE}}`);
      expect(LOGO_DARK_CSS).not.toMatch(/^\.mark \.fo/m);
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
