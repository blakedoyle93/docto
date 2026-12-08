// The Docto mark: a sleepy octopus doctor straight from the ward. Head tipped over, a heavy lid on one eye and a wired
// stare in the other, head mirror hanging off the corner of the head, coffee up in one arm, a snapped and taped tomahawk
// reflex hammer up in another, stethoscope down the front, two arms folded on the belly, four to stand on.
// Pixel art, dark blue outline. Two grids: 32px for the header and docs, 16px for the favicon (redrawn by hand, a face and
// three arm stubs, not scaled down). One character per pixel: a base-36 digit is a palette index, "." is clear.

/** The 16 PICO-8 colours, by index. */
export const PICO8 = [
  "#000000", "#1D2B53", "#7E2553", "#008751", "#AB5236", "#5F574F", "#C2C3C7", "#FFF1E8",
  "#FF004D", "#FFA300", "#FFEC27", "#00E436", "#29ADFF", "#83769C", "#FF77A8", "#FFCCAA",
] as const;

/** PICO-8 plus the two mixed colours the mark needs: "g" a magenta for the skin in shade, "h" a dark coffee brown. */
export const PALETTE = [...PICO8, "#D83F8B", "#742F29"] as const;

export const DOCTOPUS_32 = [
  ".............................11.",
  "............111111.........11991",
  "........1111eeffee11.....1196991",
  ".......177661feeeeee1...19996991",
  ".......176561eeeeee661...1196941",
  ".1.....1656d1ee666655e1....11441",
  "1h1....166dd1665555eee1....1611.",
  "1hh1111e1111e55e1111eeg1...161..",
  "17hhh71eeeeeeee177771eg1...161..",
  "1777761eeeeeeee177171eg1..17761.",
  "1999941eeggggge177771egg1..17761",
  "1999941ee11111e177771eg1....161.",
  ".177611ee71177ee1111eeg11...161.",
  "..11112eee777eeeeeeeeeg2e1..121.",
  ".1eeeee2e88eeeeeeee88eg2ee11eg1.",
  ".1eeeegg1e6ee1ee1eeee6e2eeeeeg1.",
  "..1ggg111ee61e11eeee6eeg2eeeeg1.",
  "...111.1ggeeceeeeeeceegg1gggg1..",
  ".......1eegeeceeeeceegee11111...",
  "......1eeegeeeceeceegeee1.......",
  "......1eeeeggeecceeggeee1.......",
  ".......1eeeeegeecegeeeeg1.......",
  "......1egeeeegg11ggeeeegg1......",
  "......1eegg11216612g1ggeg1......",
  ".....1777711e167751eg1eee1..11..",
  ".111.16661.1e167751eg1eeee11eg1.",
  "1eee177771.1ee1551eeg11eee11eg1.",
  "1eeeeeeg1..1eg1111eg1.1eeeeeeg1.",
  "1eeeeeeg1.1eeg1.1eeg1..1eeeeeg1.",
  ".1ggggg1..1gg1..1gg1....1gggg1..",
  "..11111....11....11......1111...",
  "................................",
] as const;

export const DOCTOPUS_16 = [
  ".....111111.....",
  "...11efeeee11...",
  "..1eeeeee66661..",
  ".1ee666665555g1.",
  ".1665555e111eg1.",
  "1155eeeee777egg1",
  "1eggggeee717egg1",
  "1e1111eee777egg1",
  "1e7717eee111egg1",
  "1eeeeeeeeeeeeeg1",
  "1e88eeeee1ee88g1",
  "1eeeee111eeeegg1",
  "1eeeg1eeeg1eeeg1",
  "1eeg11eeeg1eeeg1",
  ".111.1eeg11eeg1.",
  "......111..111..",
] as const;

/** Index of the outline colour (dark blue). */
const OUTLINE = "1";
/** On a dark page the dark-blue outline sinks into the paper, so it is drawn in the palette's lavender instead. */
export const DARK_OUTLINE = PICO8[13];

/**
 * The outline: every dark-blue pixel that touches the outside of the figure (the clear pixels joined to the edge of the
 * canvas, or the edge itself). Dark-blue pixels inside the art (eyes, mouth, the lines between a prop and the arm that
 * holds it) are not in it, and neither is the rim of a clear pocket the figure closes off. Keys are "x,y".
 */
export function outlinePixels(grid: readonly string[]): Set<string> {
  const n = grid.length;
  const at = (x: number, y: number) => (grid[y] as string)[x];
  // Clear pixels reachable from the canvas edge, through a one-pixel clear border round the grid.
  const outside = new Set<string>();
  const todo: [number, number][] = [[-1, -1]];
  while (todo.length) {
    const [x, y] = todo.pop() as [number, number];
    const k = `${x},${y}`;
    if (x < -1 || y < -1 || x > n || y > n || outside.has(k)) continue;
    if (x >= 0 && y >= 0 && x < n && y < n && at(x, y) !== ".") continue;
    outside.add(k);
    todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const out = new Set<string>();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (at(x, y) !== OUTLINE) continue;
    if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => outside.has(`${x + dx},${y + dy}`)))) out.add(`${x},${y}`);
  }
  return out;
}

/** Page CSS: lighten the outline in the dark theme only (system dark unless the page is forced light, or forced dark). */
export const LOGO_DARK_CSS = `.fo{fill:var(--logo-fo,${PALETTE[1]})}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .mark{--logo-fo:${DARK_OUTLINE}}}
[data-theme="dark"] .mark{--logo-fo:${DARK_OUTLINE}}
`;
/** The same rule for an SVG that stands alone (favicon, README image): it follows the system scheme. */
const OWN_DARK_STYLE = `<style>@media (prefers-color-scheme:dark){.fo{fill:${DARK_OUTLINE}}}</style>`;

/**
 * One rect per run of same-coloured pixels in a row. Whole-pixel coordinates and crispEdges: no smoothing at any scale.
 * Outline runs carry class "fo" so a dark theme can lighten them; `own` embeds that rule in the SVG itself.
 */
function gridSvg(grid: readonly string[], size?: number, own = false, id?: string): string {
  const n = grid.length;
  const outline = outlinePixels(grid);
  const rects: string[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x] as string;
      const fo = outline.has(`${x},${y}`);
      let x2 = x;
      while (x2 < row.length && row[x2] === c && outline.has(`${x2},${y}`) === fo) x2++;
      if (c !== ".") rects.push(`<rect${fo ? ' class="fo"' : ""} x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${PALETTE[parseInt(c, 36)]}"/>`);
      x = x2;
    }
  });
  const wh = size ? ` width="${size}" height="${size}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${id ? ` id="${id}"` : ""} viewBox="0 0 ${n} ${n}"${wh} shape-rendering="crispEdges">${own ? OWN_DARK_STYLE : ""}${rects.join("")}</svg>`;
}

/** SVG markup for the 32px mark, for inline use in a page that has LOGO_DARK_CSS. `size` adds width/height; `id` lets a second copy be a `<use>` of this one (logoUse). */
export function logoSvg(size?: number, id?: string): string {
  return gridSvg(DOCTOPUS_32, size, false, id);
}

/** A second mark on the same page, drawn from the one with `id` (about 24 KB saved). The outline's dark colour reaches it through --logo-fo, which crosses into the <use> copy where `.mark .fo` cannot. */
export function logoUse(id: string, size: number): string {
  return `<svg viewBox="0 0 ${DOCTOPUS_32.length} ${DOCTOPUS_32.length}" width="${size}" height="${size}"><use href="#${id}"/></svg>`;
}

/** The 32px mark as a file of its own (README image): carries its own dark rule. */
export function logoFile(size?: number): string {
  return gridSvg(DOCTOPUS_32, size, true);
}

/** SVG markup for the hand-drawn 16px mark, used as the favicon. Carries its own dark rule. */
export function faviconSvg(size?: number): string {
  return gridSvg(DOCTOPUS_16, size, true);
}

/** `<link rel=icon>` with the 16px mark inlined as a data URI, so the built file stays one HTML file. */
export function faviconLink(): string {
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(faviconSvg())}">`;
}
