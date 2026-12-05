// SupDoc mark: the cheeky pixel carrot (X eye, pie eye, gap-tooth grin). 16x16 grid, one rect per pixel run.
const PAL: Record<string, string> = { "#": "#1b1410", O: "#ff7a1a", o: "#d9480f", G: "#2fc45a", W: "#fff6e5" };
const GRID = [
  "...##..##..##...",
  "..#GG##GG##GG#..",
  "..#GG#GGGG#GG#..",
  "...#GGGGGGGG#...",
  "..############..",
  ".#OOOOOOOOOOOO#.",
  ".#O#O#OOO#WOOO#.",
  ".#OO#OOOO##OOo#.",
  ".#O#O#OOO##OOo#.",
  ".#OOOOOOOOOOOo#.",
  "..#O########o#..",
  "..#O#WW#WWW#o#..",
  "...#O######o#...",
  "....#OOOOoo#....",
  ".....#OOoo#.....",
  "......####......",
];

/** SVG markup for the mark. `size` adds width/height (omit for CSS-sized inline use). */
export function logoSvg(size?: number): string {
  const rects: string[] = [];
  GRID.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x] as string;
      let x2 = x;
      while (x2 < row.length && row[x2] === c) x2++;
      if (c !== ".") rects.push(`<rect x="${x}" y="${y}" width="${x2 - x}" height="1" fill="${PAL[c]}"/>`);
      x = x2;
    }
  });
  const wh = size ? ` width="${size}" height="${size}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"${wh} shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

/** `<link rel=icon>` with the mark inlined as a data URI, so the built file stays one HTML file. */
export function faviconLink(): string {
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(logoSvg())}">`;
}
