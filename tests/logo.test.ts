import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FOLIO_16, FOLIO_32, PICO8, faviconLink, faviconSvg, logoSvg } from "../src/logo.js";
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
    expect(readFileSync(join(root, "docs", "logo", "folio.svg"), "utf8").trim()).toBe(logoSvg(128));
    expect(readFileSync(join(root, "docs", "logo", "folio-16.svg"), "utf8").trim()).toBe(faviconSvg(16));
    const readme = readFileSync(join(root, "README.md"), "utf8");
    expect(readme).toContain("docs/logo/folio.svg");
    expect(readme).toMatch(/^# loupe$/m);
  });
});
