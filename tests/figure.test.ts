// The `figure` record: a raster image next to the doc, read at build time, embedded as a data URI. Path and bytes are untrusted.
import { wholePage } from "./whole-page.js";
import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

// A seam on lstatSync only: a name in `gone.names` answers ENOENT, as an entry that vanished between readdir and lstat would. Everything else passes through.
const gone = vi.hoisted(() => ({ names: new Set<string>() }));
vi.mock("node:fs", async (orig) => {
  const a = await orig<typeof import("node:fs")>();
  return {
    ...a,
    lstatSync: ((p: unknown, ...rest: unknown[]) => {
      if (gone.names.has(String(p).split("/").pop() ?? "")) throw Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" });
      return (a.lstatSync as (...x: unknown[]) => unknown)(p, ...rest);
    }) as typeof a.lstatSync,
  };
});

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { OPS, addFigure, runOp } from "../src/edit.js";
import { renderDoc, renderLens } from "../src/render.js";
import { FIGURE_MAX_BYTES, importFigure, lintFigures, lintOrphanAssets, loadFigure, loadFigures, sniffImage } from "../src/figure.js";
import { recordTitle } from "../src/records.js";
import { SYSTEM } from "../src/instruct.js";
import { authorScript } from "../src/author-client.js";
import { GIF_HEAD, JPEG_HEAD, WEBP_HEAD, tinyPng } from "./png.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
const block = (attrs: string, body = "") => `:::figure{id=f1 section=s ${attrs}}\n${body}${body ? "\n" : ""}:::\n`;
const doc = (attrs: string, body = "") => parseDoc(HEAD + block(attrs, body), "d.md");
const errs = (attrs: string, body = "") => doc(attrs, body).errors.map((e) => `${e.line}: ${e.message}`);
const PNG = tinyPng();

/** A doc directory with assets/shot.png inside it and a secret outside it. */
function sandbox() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "docto-figure-")));
  const dir = join(top, "docs");
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "assets", "shot.png"), PNG);
  writeFileSync(join(top, "secret.png"), tinyPng(2, 2, [255, 0, 0]));
  const file = join(dir, "d.md");
  return { top, dir, file };
}

describe("figure: parse", () => {
  it("reads src, alt, caption and the hotspots", () => {
    const { doc: d, errors } = doc('src=assets/shot.png alt="Checkout with an expired hold" caption="What the buyer saw"', "12,30,Hold timer at zero\n60.5,80,Pay button, still live");
    expect(errors).toEqual([]);
    expect(d.records[0]!.figure).toEqual({ src: "assets/shot.png", alt: "Checkout with an expired hold", hotspots: [{ x: 12, y: 30, label: "Hold timer at zero" }, { x: 60.5, y: 80, label: "Pay button, still live" }] });
    expect(d.records[0]!.caption).toBe("What the buyer saw");
    expect(d.records[0]!.extra).toEqual({});
    expect(recordTitle(d.records[0]!)).toBe("What the buyer saw");
  });

  it("refuses any src that is not a plain relative path to a raster file", () => {
    const cases: [string, RegExp][] = [
      ["../secret.png", /must not use \.\./],
      ["assets/../../secret.png", /must not use \.\./],
      ["assets/./shot.png", /must not use \.\./],
      ["/etc/passwd.png", /must be a relative path/],
      ["C:/Users/x/shot.png", /must be a relative path/],
      ["assets\\\\shot.png", /must use \/ only/],
      ["https://evil.example/x.png", /must be a relative path/],
      ["data:image/png;base64,AAAA", /must be a relative path/],
      ["file:///etc/x.png", /must be a relative path/],
      ["assets//shot.png", /empty path segment/],
      ["assets/shot.svg", /svg is not allowed/],
      ["assets/shot.SVG", /svg is not allowed/],
      ["assets/shot.png.exe", /must end in/],
      ["assets/shot", /must end in/],
      ["assets/sh ot.png", /letters, digits/],
      ["assets/%2e%2e/secret.png", /letters, digits/],
      [`${"a".repeat(201)}.png`, /over 200/],
    ];
    for (const [src, re] of cases) {
      const e = errs(`src="${src}" alt=A`);
      expect(e, src).toHaveLength(1);
      expect(e[0], src).toMatch(re);
      expect(e[0], src).toMatch(/^8: f1: src /);
    }
    expect(errs("alt=A")).toEqual(['8: f1: figure needs src="..." (an image file next to the doc)']);
  });

  it("limits the hotspots to 12, each a percentage pair and a label, with the line of the bad row", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `${i},${i},Spot ${i}`).join("\n");
    expect(errs("src=a.png alt=A", rows(12))).toEqual([]);
    expect(errs("src=a.png alt=A", rows(13))).toEqual(["8: f1: 13 hotspots, the limit is 12"]);
    expect(errs("src=a.png alt=A", "10,10,ok\n101,10,too far")).toEqual(["10: f1: hotspot x and y must be numbers from 0 to 100"]);
    expect(errs("src=a.png alt=A", "-1,10,neg")).toEqual(["9: f1: hotspot x and y must be numbers from 0 to 100"]);
    expect(errs("src=a.png alt=A", "1e1,10,exp")).toEqual(["9: f1: hotspot x and y must be numbers from 0 to 100"]);
    expect(errs("src=a.png alt=A", "10,10")).toEqual(["9: f1: a hotspot is x,y,label (for example 40,25,Pay button)"]);
    expect(errs("src=a.png alt=A", "10,10,   ")).toEqual(["9: f1: a hotspot is x,y,label (for example 40,25,Pay button)"]);
    expect(errs("src=a.png alt=A", `10,10,${"l".repeat(121)}`)).toEqual(["9: f1: a hotspot label is over 120 characters"]);
  });
});

describe("figure: reading the file", () => {
  let s: ReturnType<typeof sandbox>;
  beforeEach(() => { s = sandbox(); });

  it("embeds a real image as a base64 data URI", () => {
    const r = loadFigure(s.file, "assets/shot.png");
    expect(r).toEqual({ ok: true, mime: "image/png", bytes: PNG.length, dataUri: `data:image/png;base64,${PNG.toString("base64")}` });
  });

  it("knows the four raster types by their first bytes", () => {
    expect([sniffImage(PNG), sniffImage(JPEG_HEAD), sniffImage(GIF_HEAD), sniffImage(WEBP_HEAD)]).toEqual(["png", "jpeg", "gif", "webp"]);
    for (const b of [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), Buffer.from("<!doctype html>"), Buffer.from("RIFF....WAVE"), Buffer.alloc(0), Buffer.from([0x89, 0x50])]) expect(sniffImage(b)).toBeNull();
    writeFileSync(join(s.dir, "p.jpg"), JPEG_HEAD);
    writeFileSync(join(s.dir, "p.jpeg"), JPEG_HEAD);
    writeFileSync(join(s.dir, "p.gif"), GIF_HEAD);
    writeFileSync(join(s.dir, "p.webp"), WEBP_HEAD);
    for (const [n, mime] of [["p.jpg", "image/jpeg"], ["p.jpeg", "image/jpeg"], ["p.gif", "image/gif"], ["p.webp", "image/webp"]] as const) {
      const r = loadFigure(s.file, n);
      expect(r.ok && r.mime, n).toBe(mime);
    }
  });

  it("checks the bytes, not the name: an SVG or HTML file called .png is refused, and so is a type that does not match its name", () => {
    writeFileSync(join(s.dir, "evil.png"), "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
    writeFileSync(join(s.dir, "page.png"), "<html><script>alert(1)</script></html>");
    writeFileSync(join(s.dir, "really-png.jpg"), PNG);
    writeFileSync(join(s.dir, "empty.png"), "");
    for (const n of ["evil.png", "page.png", "empty.png"]) expect(loadFigure(s.file, n), n).toEqual({ ok: false, error: `${n} is not a PNG, JPEG, WebP or GIF image (its first bytes say otherwise)` });
    expect(loadFigure(s.file, "really-png.jpg")).toEqual({ ok: false, error: "really-png.jpg holds a PNG image, rename it to match" });
  });

  it("refuses a file over 2 MB and takes one of exactly 2 MB", () => {
    const pad = (n: number) => Buffer.concat([PNG, Buffer.alloc(n - PNG.length)]);
    writeFileSync(join(s.dir, "max.png"), pad(FIGURE_MAX_BYTES));
    writeFileSync(join(s.dir, "big.png"), pad(FIGURE_MAX_BYTES + 1));
    expect(FIGURE_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(loadFigure(s.file, "max.png").ok).toBe(true);
    expect(loadFigure(s.file, "big.png")).toEqual({ ok: false, error: "big.png is 2,097,153 bytes, the limit is 2 MB" });
  });

  it("never follows a path out of the doc's directory", () => {
    // Traversal in the string is refused before any file is touched.
    for (const src of ["../secret.png", "assets/../../secret.png", join(s.top, "secret.png"), "/etc/hosts"]) {
      const r = loadFigure(s.file, src);
      expect(r.ok, src).toBe(false);
      if (!r.ok) expect(r.error, src).toMatch(/must not use \.\.|must be a relative path/);
    }
    // A symlinked file and a symlinked directory that point outside are refused after resolving them.
    symlinkSync(join(s.top, "secret.png"), join(s.dir, "assets", "link.png"));
    symlinkSync(s.top, join(s.dir, "up"));
    expect(loadFigure(s.file, "assets/link.png")).toEqual({ ok: false, error: "assets/link.png resolves outside the doc's directory" });
    expect(loadFigure(s.file, "up/secret.png")).toEqual({ ok: false, error: "up/secret.png resolves outside the doc's directory" });
    // A symlink that stays inside is fine.
    symlinkSync(join(s.dir, "assets", "shot.png"), join(s.dir, "inside.png"));
    expect(loadFigure(s.file, "inside.png").ok).toBe(true);
    // Not a file, and not there.
    mkdirSync(join(s.dir, "dir.png"));
    expect(loadFigure(s.file, "dir.png")).toEqual({ ok: false, error: "dir.png is not a file" });
    expect(loadFigure(s.file, "assets/none.png")).toEqual({ ok: false, error: "assets/none.png was not found next to the doc" });
  });

  it("no error message names a path outside the doc's directory", () => {
    symlinkSync(join(s.top, "secret.png"), join(s.dir, "l.png"));
    for (const src of ["l.png", "nope.png", "../secret.png"]) {
      const r = loadFigure(s.file, src);
      if (!r.ok) expect(r.error).not.toContain(s.top);
    }
  });
});

describe("figure: lint", () => {
  it("warns on missing alt, and on a file that is missing, too big, the wrong type or outside the directory", () => {
    const s = sandbox();
    writeFileSync(join(s.dir, "big.png"), Buffer.concat([PNG, Buffer.alloc(FIGURE_MAX_BYTES)]));
    writeFileSync(join(s.dir, "evil.png"), "<svg/>");
    symlinkSync(join(s.top, "secret.png"), join(s.dir, "out.png"));
    const src = HEAD + ["assets/shot.png", "big.png", "evil.png", "out.png", "gone.png"].map((p, i) => `:::figure{id=f${i} section=s src=${p}${i === 0 ? "" : " alt=A"}}\n:::\n`).join("\n");
    writeFileSync(s.file, src);
    const d = parseDoc(src, s.file);
    expect(d.errors).toEqual([]);
    expect(lintDoc(d.doc).map((w) => [w.line, w.rule])).toEqual([[8, "figure-no-alt"]]);
    expect(lintFigures(d.doc, s.file).map((w) => [w.line, w.rule, w.message])).toEqual([
      [11, "figure-file", "f1: big.png is 2,097,227 bytes, the limit is 2 MB"],
      [14, "figure-file", "f2: evil.png is not a PNG, JPEG, WebP or GIF image (its first bytes say otherwise)"],
      [17, "figure-file", "f3: out.png resolves outside the doc's directory"],
      [20, "figure-file", "f4: gone.png was not found next to the doc"],
    ]);
    const check = spawnSync("node", [cli, "check", s.file], { encoding: "utf8", timeout: 15000 });
    expect(check.status).toBe(0);
    expect(check.stdout).toContain("warning: f0: figure has no alt text");
    expect(check.stdout).toContain("warning: f1: big.png is 2,097,227 bytes");
    expect(spawnSync("node", [cli, "check", s.file, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(1);
  });
});

describe("figure: orphan assets", () => {
  it("one entry that vanishes while the folder is read does not hide the other orphans", () => {
    const s = sandbox();
    for (const n of ["b.png", "vanishes.png", "c.gif"]) writeFileSync(join(s.dir, "assets", n), PNG);
    const d = parseDoc(HEAD + ":::figure{id=f0 section=s src=assets/b.png alt=A}\n:::\n", s.file).doc;
    const orphans = () => lintOrphanAssets(d, s.file).map((w) => w.message);
    expect(orphans().map((m) => m.split(" ")[0])).toEqual(["assets/c.gif", "assets/shot.png", "assets/vanishes.png"]);
    gone.names.add("vanishes.png");
    try {
      expect(orphans().map((m) => m.split(" ")[0])).toEqual(["assets/c.gif", "assets/shot.png"]);
    } finally { gone.names.clear(); }
  });

  it("a file that a sibling doc in the same folder names is not an orphan", () => {
    const s = sandbox();
    writeFileSync(join(s.dir, "assets", "mine.png"), PNG);
    writeFileSync(join(s.dir, "other.md"), HEAD + ":::figure{id=g0 section=s src=assets/mine.png alt=A}\n:::\n");
    const d = parseDoc(HEAD + ":::figure{id=f0 section=s src=assets/shot.png alt=A}\n:::\n", s.file).doc;
    expect(lintOrphanAssets(d, s.file).map((w) => w.message.split(" ")[0])).toEqual([]);
  });
});

describe("figure: view", () => {
  const s = sandbox();
  const src = HEAD + block('src=assets/shot.png alt="Checkout <b>with</b> an expired hold" caption="What the buyer saw"', "12,30,Hold timer at zero\n60.5,80,<img src=x onerror=alert(1)>");
  const d = parseDoc(src, s.file).doc;
  const figures = loadFigures(d, s.file);

  it("is an image with alt text, a caption and numbered dots that open their label, in every lens", () => {
    for (const lens of ["po", "eng", "vis"] as const) {
      const h = renderLens(d, lens, { figures });
      expect(h).toMatch(/<details class="rec record type-figure" id="rec-f1"[^>]* open>/);
      expect(h).toContain(`<img src="data:image/png;base64,${PNG.toString("base64")}" alt="Checkout &lt;b&gt;with&lt;/b&gt; an expired hold" decoding="async">`);
      expect(h).toContain("<figcaption>What the buyer saw</figcaption>");
      expect(h).toContain('<button type="button" class="hs" style="left:12%;top:30%" aria-expanded="false" aria-controls="hs-f1-1" aria-label="Point 1: Hold timer at zero" data-el="Hold timer at zero" data-el-i="1" data-el-label="Spot 1 · Hold timer at zero" aria-keyshortcuts="c">1</button>');
      expect(h).toContain('<li id="hs-f1-1" data-hs="1">Hold timer at zero</li>');
      expect(h).toContain('style="left:60.5%;top:80%"');
      expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(h).not.toMatch(/<img src=x|<b>with/);
    }
  });

  it("every image in the page is a data URI, and the page says so in its content security policy", () => {
    const html = renderDoc(d, undefined, { figures });
    expect(html).toMatch(/<meta http-equiv="Content-Security-Policy" content="[^"]*; img-src data:; /);
    const imgs = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)].map((m) => m[1] as string);
    expect(imgs.length).toBeGreaterThan(0);
    for (const u of imgs) expect(u.startsWith("data:image/")).toBe(true);
    expect(html).not.toContain("assets/shot.png\"");
  });

  it("a file that fails any check is never embedded or linked: the reader sees the alt text and why", () => {
    const bad = parseDoc(HEAD + block('src=assets/none.png alt="A chart of <i>orders</i>"'), s.file).doc;
    for (const h of [renderLens(bad, "po", { figures: loadFigures(bad, s.file) }), renderLens(bad, "po")]) {
      expect(h).not.toContain("<img");
      expect(h).toContain('<div class="fig-missing" role="img" aria-label="A chart of &lt;i&gt;orders&lt;/i&gt;">');
      expect(h).toContain("Image not shown");
    }
    expect(renderLens(bad, "po", { figures: loadFigures(bad, s.file) })).toContain("assets/none.png was not found next to the doc");
  });

  it("docto build embeds the image and writes one file", () => {
    writeFileSync(s.file, src);
    const out = join(s.top, "o.html");
    const r = spawnSync("node", [cli, "build", s.file, "-o", out], { encoding: "utf8", timeout: 15000 });
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(out, "utf8")).toContain(`<img src="data:image/png;base64,${PNG.toString("base64")}"`);
  });
});

describe("figure: add", () => {
  const base = HEAD + ':::claim{id=c1 section=s refs="github:a/b#1"}\nA claim.\n:::\n';
  const add = (o: Partial<Parameters<typeof addFigure>[2]> = {}) => addFigure(base, "d.md", { section: "s", src: "assets/shot.png", alt: "A screenshot", ...o });

  it("writes a pending figure that reads back exactly", () => {
    const r = add({ caption: "What the buyer saw", hotspots: "12,30,Hold timer\n60.5,80,Pay button, still live" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    const rec = parseDoc(r.source, "d.md").doc.records[1]!;
    expect([rec.id, rec.type, rec.status, rec.caption]).toEqual(["figure-s-1", "figure", "pending", "What the buyer saw"]);
    expect(rec.figure).toEqual({ src: "assets/shot.png", alt: "A screenshot", hotspots: [{ x: 12, y: 30, label: "Hold timer" }, { x: 60.5, y: 80, label: "Pay button, still live" }] });
  });

  it("is an op that takes a path next to the doc, never a file to copy", () => {
    expect(OPS).toContain("add-figure");
    expect(runOp(base, "d.md", "add-figure", { section: "s", src: "assets/shot.png", alt: "A" }).ok).toBe(true);
    expect(runOp(base, "d.md", "add-figure", { section: "s", src: "assets/shot.png" })).toEqual({ ok: false, errors: ["add-figure needs alt"] });
    const r = runOp(base, "d.md", "add-figure", { section: "s", src: "../../etc/passwd.png", alt: "A", file: "/etc/passwd" });
    expect(r.ok).toBe(false);
  });

  it("refuses hostile or wrong input and writes nothing", () => {
    const bad: [Partial<Parameters<typeof addFigure>[2]>, RegExp][] = [
      [{ src: "../secret.png" }, /must not use \.\./],
      [{ src: "/abs/shot.png" }, /relative path/],
      [{ src: "assets/shot.svg" }, /svg is not allowed/],
      [{ src: "https://evil.example/x.png" }, /relative path/],
      [{ alt: "" }, /alt/],
      [{ alt: 'x" onerror="alert(1)' }, /quotes and newlines/],
      [{ caption: "x}\n:::claim{id=evil section=s}" }, /quotes and newlines|control/],
      [{ hotspots: Array.from({ length: 13 }, (_, i) => `${i},${i},S${i}`).join("\n") }, /limit is 12/],
      [{ hotspots: "200,10,off the image" }, /0 to 100/],
      [{ hotspots: "10,10,ok\n:::\n:::claim{id=x section=s}\nInjected\n:::" }, /x,y,label|line starting with ::/],
      [{ section: "nope" }, /not declared/],
    ];
    for (const [o, re] of bad) {
      const r = add(o);
      expect(r.ok, JSON.stringify(o)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(o)).toMatch(re);
    }
  });
});

describe("figure: docto add figure --file", () => {
  let s: ReturnType<typeof sandbox>;
  const base = HEAD + ':::claim{id=c1 section=s refs="github:a/b#1"}\nA claim.\n:::\n';
  const run = (...args: string[]) => spawnSync("node", [cli, "add", "figure", s.file, ...args], { encoding: "utf8", timeout: 15000 });
  beforeEach(() => { s = sandbox(); writeFileSync(s.file, base); });

  it("copies the image under assets/ with a content-hash name and writes the record", () => {
    const from = join(s.top, "Screen Shot 1.png");
    writeFileSync(from, tinyPng(2, 2, [1, 2, 3]));
    const dry = run("--file", from, "--section", "s", "--alt", "Checkout", "--dry-run");
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toMatch(/\+:::figure\{id=figure-s-1 .*src=assets\/[0-9a-f]{16}\.png/);
    expect(readFileSync(s.file, "utf8")).toBe(base);
    expect(readdirSync(join(s.dir, "assets"))).toEqual(["shot.png"]);
    const r = run("--file", from, "--section", "s", "--alt", "Checkout", "--caption", "What the buyer saw", "--hotspot", "12,30,Hold timer", "--hotspot", "60,80,Pay button");
    expect(r.status, r.stderr).toBe(0);
    const rec = parseDoc(readFileSync(s.file, "utf8"), s.file).doc.records[1]!;
    expect(rec.figure!.src).toMatch(/^assets\/[0-9a-f]{16}\.png$/);
    expect(rec.figure!.hotspots).toHaveLength(2);
    expect(readFileSync(join(s.dir, rec.figure!.src)).equals(tinyPng(2, 2, [1, 2, 3]))).toBe(true);
    // shot.png (the sandbox's own file) is used by no figure: the orphan warning says so, so --strict fails until it is gone.
    const strict = spawnSync("node", [cli, "check", s.file, "--strict"], { encoding: "utf8", timeout: 15000 });
    expect(strict.status).toBe(1);
    expect(strict.stdout + strict.stderr).toContain("assets/shot.png is not used by any figure");
    rmSync(join(s.dir, "assets", "shot.png"));
    expect(spawnSync("node", [cli, "check", s.file, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    // The same image again reuses the same file.
    expect(run("--file", from, "--section", "s", "--alt", "Again").status).toBe(0);
    expect(readdirSync(join(s.dir, "assets")).length).toBe(1);
  });

  it("names the file by what it holds: a .png that is really a JPEG is stored as .jpg", () => {
    const from = join(s.top, "photo.png");
    writeFileSync(from, JPEG_HEAD);
    expect(run("--file", from, "--section", "s", "--alt", "Photo").status).toBe(0);
    expect(parseDoc(readFileSync(s.file, "utf8"), s.file).doc.records[1]!.figure!.src).toMatch(/^assets\/[0-9a-f]{16}\.jpg$/);
  });

  it("refuses a non-image, an SVG, an oversize file, a missing alt, and an assets directory that points elsewhere", () => {
    const svg = join(s.top, "x.svg");
    writeFileSync(svg, "<svg xmlns='http://www.w3.org/2000/svg'/>");
    const fake = join(s.top, "fake.png");
    writeFileSync(fake, "#!/bin/sh\necho hi\n");
    const big = join(s.top, "big.png");
    writeFileSync(big, Buffer.concat([PNG, Buffer.alloc(FIGURE_MAX_BYTES)]));
    const ok = join(s.top, "ok.png");
    writeFileSync(ok, PNG);
    for (const [args, re] of [
      [["--file", svg, "--section", "s", "--alt", "A"], /not a PNG, JPEG, WebP or GIF/],
      [["--file", fake, "--section", "s", "--alt", "A"], /not a PNG, JPEG, WebP or GIF/],
      [["--file", big, "--section", "s", "--alt", "A"], /limit is 2 MB/],
      [["--file", join(s.top, "none.png"), "--section", "s", "--alt", "A"], /Cannot read/],
      [["--file", ok, "--section", "s"], /--alt/],
      [["--section", "s", "--alt", "A"], /--file or --src/],
      [["--file", ok, "--section", "nope", "--alt", "A"], /not declared/],
    ] as [string[], RegExp][]) {
      const r = run(...args);
      expect(r.status, args.join(" ")).toBe(1);
      expect(r.stderr, args.join(" ")).toMatch(re);
    }
    expect(readFileSync(s.file, "utf8")).toBe(base);
    expect(readdirSync(join(s.dir, "assets"))).toEqual(["shot.png"]);
    // assets is a symlink to somewhere else: nothing is written through it.
    const t = sandbox();
    writeFileSync(t.file, base);
    const outside = join(t.top, "outside");
    mkdirSync(outside);
    spawnSync("rm", ["-rf", join(t.dir, "assets")], { timeout: 15000 });
    symlinkSync(outside, join(t.dir, "assets"));
    const r = spawnSync("node", [cli, "add", "figure", t.file, "--file", ok, "--section", "s", "--alt", "A"], { encoding: "utf8", timeout: 15000 });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/assets .*outside the doc's directory/);
    expect(readdirSync(outside)).toEqual([]);
    expect(readFileSync(t.file, "utf8")).toBe(base);
  });

  it("importFigure reports where the copy will go without writing until asked", () => {
    const from = join(s.top, "ok.png");
    writeFileSync(from, tinyPng(3, 3));
    const r = importFigure(s.file, from);
    if (!r.ok) throw new Error(r.error);
    expect(r.src).toMatch(/^assets\/[0-9a-f]{16}\.png$/);
    expect(existsSync(join(s.dir, r.src))).toBe(false);
    r.write();
    expect(existsSync(join(s.dir, r.src))).toBe(true);
  });
});

describe("figure: instruct, help, skill and author menu", () => {
  it("is in the instruct prompt, --help, the skill and the author's add menu", () => {
    expect(SYSTEM).toContain("- add-figure:");
    expect(spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout).toContain("docto add figure <file.md>");
    expect(readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8")).toContain("`add figure <file>");
    expect(authorScript()).toContain('op:"add-figure"');
  });
});

describe("figure: one copy per page, and limits per doc", () => {
  const big = (seed: number) => Buffer.concat([tinyPng(2, 2, [seed, seed, seed]), Buffer.alloc(FIGURE_MAX_BYTES - 80, seed)]);

  it("two 2 MB figures: each data URI is in the page exactly once, whatever the lens", () => {
    const s = sandbox();
    writeFileSync(join(s.dir, "a.png"), big(1));
    writeFileSync(join(s.dir, "b.png"), big(2));
    // b is only in the Engineer lens, so it is not in the first lens drawn.
    const src = HEAD + ":::figure{id=fa section=s src=a.png alt=A}\n10,10,Spot\n:::\n\n:::figure{id=fb section=s src=b.png alt=B audience=eng}\n:::\n";
    const d = parseDoc(src, s.file).doc;
    const figures = loadFigures(d, s.file);
    const html = renderDoc(d, undefined, { figures });
    for (const id of ["fa", "fb"]) {
      const l = figures.get(id)!;
      if (!l.ok) throw new Error(l.error);
      expect(html.split(l.dataUri).length - 1, id).toBe(1);
    }
    expect(html.length).toBeLessThan(6.2 * 1024 * 1024);
    // Every lens still names the figure it shows, for the script that fills the image in.
    // fa is drawn the same in every lens: it is in the page once and the other lenses name that copy (wave E 5; it was four).
    expect([...html.matchAll(/<figure class="fig" data-fig="fa">/g)].length).toBe(1);
    // The page still shows both images in the Engineer lens: fa copied from the first lens, fb filled from the store.
    const p = wholePage(d, { assets: { figures }, hash: "#lens=eng" });
    const shown = p.main.querySelectorAll(".fig img").map((i) => [i.closest("[data-fig]")!.getAttribute("data-fig"), i.getAttribute("src")]);
    expect(shown.map(([id, src]) => [id, src === (figures.get(id as string) as { dataUri: string }).dataUri])).toEqual([["fa", true], ["fb", true]]);
    expect(html).toContain('<div id="docto-figs" hidden><span data-fig="fb">');
    expect(html).toContain("fillFigs()");
  });

  it("a doc embeds at most 8 MB of images: the figure that would pass it is left out, with the reason", () => {
    const s = sandbox();
    const names = ["a", "b", "c", "d", "e"];
    names.forEach((n, i) => writeFileSync(join(s.dir, `${n}.png`), big(i + 1)));
    const src = HEAD + names.map((n) => `:::figure{id=f${n} section=s src=${n}.png alt=A}\n:::\n`).join("\n");
    const d = parseDoc(src, s.file).doc;
    const figures = loadFigures(d, s.file);
    expect(names.map((n) => figures.get("f" + n)!.ok)).toEqual([true, true, true, true, false]);
    expect(figures.get("fe")).toEqual({ ok: false, error: "e.png would take this doc past 8 MB of embedded images" });
    expect(lintFigures(d, s.file).map((w) => w.message)).toEqual(["fe: e.png would take this doc past 8 MB of embedded images"]);
  });

  it("a doc holds at most 12 figures: the thirteenth is a parse error on its own line", () => {
    const src = HEAD + Array.from({ length: 13 }, (_, i) => `:::figure{id=f${i} section=s src=a${i}.png alt=A}\n:::\n`).join("\n");
    expect(parseDoc(src, "d.md").errors.map((e) => `${e.line}: ${e.message}`)).toEqual(["44: f12: a doc holds at most 12 figures, this is number 13"]);
  });
});

describe("figure: hardening", () => {
  it("a FIFO named like an image is refused at once, it never blocks the read", () => {
    const s = sandbox();
    expect(spawnSync("mkfifo", [join(s.dir, "pipe.png")], { timeout: 5000 }).status).toBe(0);
    writeFileSync(s.file, HEAD + ":::figure{id=f1 section=s src=pipe.png alt=A}\n:::\n");
    const r = spawnSync("node", [cli, "check", s.file], { encoding: "utf8", timeout: 8000 });
    expect(r.error, "check hung on a FIFO").toBeUndefined();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("warning: f1: pipe.png is not a file");
    const b = spawnSync("node", [cli, "build", s.file, "-o", join(s.top, "o.html")], { encoding: "utf8", timeout: 8000 });
    expect(b.error).toBeUndefined();
    expect(b.status).toBe(0);
    const add = spawnSync("node", [cli, "add", "figure", s.file, "--file", join(s.dir, "pipe.png"), "--section", "s", "--alt", "A"], { encoding: "utf8", timeout: 8000 });
    expect(add.error).toBeUndefined();
    expect(add.stderr).toContain("pipe.png is not a file");
  });

  it("refuses an image whose header declares a huge canvas, in every format it can read", () => {
    const s = sandbox();
    const le16 = (n: number) => [n & 255, n >> 8];
    const gif = (w: number, h: number) => Buffer.from([...Buffer.from("GIF89a", "latin1"), ...le16(w), ...le16(h), 0, 0, 0, 0x3b]);
    const jpeg = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xd9]);
    const webp = (w: number, h: number) => Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.from([22, 0, 0, 0]), Buffer.from("WEBPVP8X", "latin1"), Buffer.from([10, 0, 0, 0, 0, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, (w - 1) >> 16, (h - 1) & 255, ((h - 1) >> 8) & 255, (h - 1) >> 16])]);
    const cases: [string, Buffer, boolean][] = [
      ["ok.png", tinyPng(2, 2), true],
      ["wide.png", (() => { const b = Buffer.from(tinyPng(2, 2)); b.writeUInt32BE(60000, 16); return b; })(), false],
      ["tall.png", (() => { const b = Buffer.from(tinyPng(2, 2)); b.writeUInt32BE(8001, 20); return b; })(), false],
      ["area.png", (() => { const b = Buffer.from(tinyPng(2, 2)); b.writeUInt32BE(7000, 16); b.writeUInt32BE(7000, 20); return b; })(), false],
      ["edge.png", (() => { const b = Buffer.from(tinyPng(2, 2)); b.writeUInt32BE(8000, 16); b.writeUInt32BE(5000, 20); return b; })(), true],
      ["ok.gif", gif(640, 480), true],
      ["big.gif", gif(65535, 65535), false],
      ["ok.jpg", jpeg(1200, 800), true],
      ["big.jpg", jpeg(65000, 100), false],
      ["ok.webp", webp(1200, 800), true],
      ["big.webp", webp(16000, 16000), false],
    ];
    for (const [name, bytes, ok] of cases) {
      writeFileSync(join(s.dir, name), bytes);
      const r = loadFigure(s.file, name);
      expect(r.ok, name).toBe(ok);
      if (!r.ok) expect(r.error, name).toMatch(/pixels, the limit is 8000 on a side and 40 megapixels$/);
    }
    expect(loadFigure(s.file, "wide.png")).toEqual({ ok: false, error: "wide.png is 60,000 x 2 pixels, the limit is 8000 on a side and 40 megapixels" });
    const imp = importFigure(s.file, join(s.dir, "wide.png"));
    expect(imp.ok).toBe(false);
  });

  it("an existing assets file must hold the bytes its name says", () => {
    const s = sandbox();
    writeFileSync(s.file, HEAD + ':::claim{id=c1 section=s refs="github:a/b#1"}\nA claim.\n:::\n');
    const from = join(s.top, "new.png");
    writeFileSync(from, tinyPng(2, 2, [9, 9, 9]));
    const plan = importFigure(s.file, from);
    if (!plan.ok) throw new Error(plan.error);
    writeFileSync(join(s.dir, plan.src), tinyPng(2, 2, [1, 1, 1]));
    const again = importFigure(s.file, from);
    expect(again).toEqual({ ok: false, error: `${plan.src} already exists and holds different bytes than its name says; remove it and add the figure again` });
    const r = spawnSync("node", [cli, "add", "figure", s.file, "--file", from, "--section", "s", "--alt", "A"], { encoding: "utf8", timeout: 8000 });
    expect(r.status).toBe(1);
    expect(readFileSync(s.file, "utf8")).not.toContain("figure");
  });

  it("a dangling assets link gives a readable error, and a failed doc write leaves no orphan image", () => {
    const s = sandbox();
    const base = HEAD + ':::claim{id=c1 section=s refs="github:a/b#1"}\nA claim.\n:::\n';
    writeFileSync(s.file, base);
    spawnSync("rm", ["-rf", join(s.dir, "assets")], { timeout: 5000 });
    symlinkSync(join(s.top, "nowhere"), join(s.dir, "assets"));
    const from = join(s.top, "ok.png");
    writeFileSync(from, PNG);
    expect(importFigure(s.file, from)).toEqual({ ok: false, error: "assets is a link that points nowhere, nothing copied" });
    // The copy is undone when asked.
    const t = sandbox();
    const plan = importFigure(t.file, from.replace(s.top, s.top));
    writeFileSync(join(t.top, "x.png"), tinyPng(2, 2, [7, 7, 7]));
    const p2 = importFigure(t.file, join(t.top, "x.png"));
    if (!p2.ok || !plan.ok) throw new Error("import failed");
    const made = p2.write();
    expect(made).toBe(true);
    expect(existsSync(join(t.dir, p2.src))).toBe(true);
    p2.undo();
    expect(existsSync(join(t.dir, p2.src))).toBe(false);
    // An image that was already there is not removed by undo.
    writeFileSync(join(t.top, "shot-copy.png"), PNG);
    const p3 = importFigure(t.file, join(t.top, "shot-copy.png"));
    if (!p3.ok) throw new Error(p3.error);
    p3.write(); p3.undo(); p3.write();
    const p4 = importFigure(t.file, join(t.top, "shot-copy.png"));
    if (!p4.ok) throw new Error(p4.error);
    expect(p4.write()).toBe(false);
    p4.undo();
    expect(existsSync(join(t.dir, p4.src))).toBe(true);
  });
});
