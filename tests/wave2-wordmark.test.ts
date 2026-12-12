// Wave 2 slice 1, item 2: the wordmark is the lowercase name, "doctopus" since the rename (it was "docto"), in Darumadrop One
// (Google Fonts, SIL OFL 1.1), embedded in the single HTML as a woff2 subset of the name's seven letters (c, d, o, p, s, t, u). Used in the viewer's top bar, the library page and
// the README hero. The OFL notice ships with it.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { CALM_SRC } from "./calm-fixture.js";
import { parseHtml, type El } from "./fake-dom.js";
import { WORDMARK_FONT_CSS } from "../src/fonts.js";
import { WORDMARK } from "../src/brand.js";
import { renderLibrary } from "../src/library-view.js";
import { collectLibrary } from "../src/library.js";
import { NOW, claim, docSource, put, tempDir } from "./library-fixtures.js";

/** The code points a woff2 font maps, read from its cmap (format 4 or 12). */
export function woff2CodePoints(buf: Buffer): number[] {
  expect(buf.subarray(0, 4).toString("latin1")).toBe("wOF2");
  const numTables = buf.readUInt16BE(12);
  let p = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = buf[p++] as number; v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v; } throw new Error("bad UIntBase128"); };
  const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill"];
  const tables: { tag: string; len: number }[] = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++] as number;
    let tag = KNOWN[flags & 63] as string;
    if ((flags & 63) === 63) { tag = buf.subarray(p, p + 4).toString("latin1"); p += 4; }
    const orig = base128();
    const tv = (flags >> 6) & 3;
    const transformed = tag === "glyf" || tag === "loca" ? tv === 0 : tv !== 0;
    tables.push({ tag, len: transformed ? base128() : orig });
  }
  const stream = brotliDecompressSync(buf.subarray(p, p + buf.readUInt32BE(20)));
  let off = 0;
  const at: Record<string, Buffer> = {};
  for (const t of tables) { at[t.tag] = stream.subarray(off, off + t.len); off += t.len; }
  const cmap = at.cmap as Buffer;
  const out = new Set<number>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const s = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4));
    const fmt = s.readUInt16BE(0);
    if (fmt === 4) {
      const seg = s.readUInt16BE(6) / 2;
      for (let k = 0; k < seg; k++) {
        const end = s.readUInt16BE(14 + k * 2), start = s.readUInt16BE(16 + seg * 2 + k * 2);
        for (let c = start; c <= end; c++) if (c !== 0xffff) out.add(c);
      }
    } else if (fmt === 12) {
      for (let k = 0; k < s.readUInt32BE(12); k++) for (let c = s.readUInt32BE(16 + k * 12); c <= s.readUInt32BE(20 + k * 12); c++) out.add(c);
    }
  }
  return [...out].sort((a, b) => a - b);
}

const fontOf = (css: string): Buffer => {
  const m = /@font-face\{font-family:"Darumadrop One";[^}]*src:url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/.exec(css);
  expect(m, "an embedded Darumadrop One face").not.toBeNull();
  return Buffer.from((m as RegExpExecArray)[1] as string, "base64");
};

describe("the wordmark face", () => {
  it("is a woff2 that maps exactly the letters of the wordmark, and is small", () => {
    const buf = fontOf(WORDMARK_FONT_CSS);
    expect(WORDMARK).toBe("doctopus");
    expect(woff2CodePoints(buf)).toEqual([...new Set(WORDMARK)].sort().map((c) => c.charCodeAt(0)));
    expect(buf.length).toBeLessThan(3000);
  });
  it("is in the viewer page, used by the top bar's lowercase wordmark, with no request to a font server", () => {
    const html = renderDoc(parseDoc(CALM_SRC, "d.md").doc);
    fontOf(html);
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    const wm = parseHtml(html).querySelector("header.bar .wm") as El;
    expect(wm.textContent).toBe("doctopus");
    expect(html).toMatch(/\.wm\{[^}]*font-family:"Darumadrop One"/);
  });
  it("is on the library page too", () => {
    const root = tempDir("wm");
    put(root, "a.md", docSource({ title: "Seat holds", body: claim("c1", "Holds expire.") }), "2026-12-01");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    fontOf(html);
    expect((parseHtml(html).querySelector("header.bar .wm") as El).textContent).toBe("doctopus");
    expect(html).toMatch(/\.wm\{[^}]*font-family:"Darumadrop One"/);
  });
});

describe("the README hero and the licence", () => {
  it("the README hero shows the wordmark drawing, light and dark", () => {
    const readme = readFileSync("README.md", "utf8");
    const hero = readme.slice(0, readme.indexOf("<p align=\"center\">\n  <a href"));
    expect(hero).toContain("docs/logo/wordmark.svg");
    expect(hero).toContain("docs/logo/wordmark-dark.svg");
    for (const f of ["docs/logo/wordmark.svg", "docs/logo/wordmark-dark.svg"]) {
      const svg = readFileSync(f, "utf8");
      expect(svg, f).toMatch(/^<svg [^>]*viewBox=/);
      expect(svg, f).toContain("<path");
      expect(svg, f).not.toMatch(/<text|<script|font-family/);
    }
  });
  it("the OFL notice ships, with the font's copyright line", () => {
    const f = "licenses/DarumadropOne-OFL.txt";
    expect(existsSync(f)).toBe(true);
    const t = readFileSync(f, "utf8");
    expect(t).toContain("Copyright 2020 The Darumadrop One Project Authors");
    expect(t).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(readFileSync("README.md", "utf8")).toContain("licenses/DarumadropOne-OFL.txt");
  });
});
