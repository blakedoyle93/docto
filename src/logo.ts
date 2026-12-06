// loupe mark: Folio, a sheet of paper with a face holding a loupe up so one eye comes out huge.
// Pixel art in the fixed PICO-8 palette, dark blue outline. Two hand-placed grids: 32px for the header and docs,
// 16px for the favicon (redrawn by hand, not scaled down). One character per pixel: a hex digit is a palette index, "." is clear.

/** The 16 PICO-8 colours, by index. */
export const PICO8 = [
  "#000000", "#1D2B53", "#7E2553", "#008751", "#AB5236", "#5F574F", "#C2C3C7", "#FFF1E8",
  "#FF004D", "#FFA300", "#FFEC27", "#00E436", "#29ADFF", "#83769C", "#FF77A8", "#FFCCAA",
] as const;

export const FOLIO_32 = [
  "................................",
  "................................",
  "................................",
  "............................9...",
  ".......1111111111111........a...",
  "......16777777777777111...9a7a9.",
  ".....1f677777778e8888881....a...",
  "....1666777777e8222228881...9...",
  "....177777777e821111112881......",
  "..9.1777777788211cccc112881.....",
  ".979177777778811c7777ccc881.....",
  "..9.17777777821c777777cc881.....",
  "....1777117782177171177c881.....",
  "....1777117782177111177c881.....",
  "....1777117782c77111177c881.....",
  "....1777777788cc777777cc881.....",
  "....17ee7777888cc7777cc8821.....",
  "....177777777888cccccc8821......",
  "....17717717778888888e82111.....",
  "....177711777772888882217771....",
  "..1.1777777777777776111177711...",
  "..1117777777777777761..17771a1..",
  "....1777666666666776111.1119a1..",
  "....17777777777777761....19991..",
  "....1777aaaaaa7777761.....111...",
  "....17777777777777761...........",
  "....17777777777777761...........",
  "....17666666666666661...........",
  ".....111111111111111............",
  "........111...111...............",
  "........111...111...............",
  "................................",
] as const;

export const FOLIO_16 = [
  "................",
  ".1111111111.....",
  "1777777eee81....",
  "177777eeee881...",
  "17777ee7777881..",
  "17777887117881..",
  "17717887117881..",
  "17717887777881..",
  "1777778888881...",
  "17711778888191..",
  "177777777619991.",
  "1776666676119991",
  "17777777761.191.",
  "17777777761..1..",
  ".111111111......",
  "................",
] as const;

/** One rect per run of same-coloured pixels in a row. Whole-pixel coordinates and crispEdges: no smoothing at any scale. */
function gridSvg(grid: readonly string[], size?: number): string {
  const n = grid.length;
  const rects: string[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x] as string;
      let x2 = x;
      while (x2 < row.length && row[x2] === c) x2++;
      if (c !== ".") rects.push(`<rect x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${PICO8[parseInt(c, 16)]}"/>`);
      x = x2;
    }
  });
  const wh = size ? ` width="${size}" height="${size}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"${wh} shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

/** SVG markup for the 32px Folio. `size` adds width/height (omit for CSS-sized inline use). */
export function logoSvg(size?: number): string {
  return gridSvg(FOLIO_32, size);
}

/** SVG markup for the hand-drawn 16px Folio, used as the favicon. */
export function faviconSvg(size?: number): string {
  return gridSvg(FOLIO_16, size);
}

/** `<link rel=icon>` with the 16px mark inlined as a data URI, so the built file stays one HTML file. */
export function faviconLink(): string {
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(faviconSvg())}">`;
}
