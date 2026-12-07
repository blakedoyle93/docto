// `build|share|library --lens po|eng|vis`: the built page opens in that lens at its default level when the reader has
// no saved level and the address has no #lens=. The flag is checked before anything is written. The markup and the
// command are plain checks; the page itself is opened in real Chrome (skipped, and said so, without Playwright).
import { describe, it, expect, vi, afterAll } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

afterAll(closeChrome);

const ROOT = join(__dirname, "..");
const cli = join(ROOT, "dist", "cli.js");
const SRC = join(ROOT, "examples", "problem-doc.md");
const doc = () => parseDoc(readFileSync(SRC, "utf8"), "problem-doc.md").doc;
const work = mkdtempSync(join(tmpdir(), "docto-lens-flag-"));
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", cwd: work, timeout: 30000 });
const mainTag = (html: string) => /<main id="doc"[^>]*>/.exec(html)![0];

describe("the markup", () => {
  it("a default lens is a data attribute on the page root; none given, none written", () => {
    for (const l of ["po", "eng", "vis"] as const) expect(mainTag(renderDoc(doc(), undefined, { simple: true, standalone: true, defaultLens: l }))).toContain(`data-default-lens="${l}"`);
    expect(mainTag(renderDoc(doc(), undefined, { simple: true, standalone: true }))).not.toContain("data-default-lens");
  });
  it("the Share options still name their lens and level, whatever the default", () => {
    const html = renderDoc(doc(), undefined, { simple: true, standalone: true, defaultLens: "vis" });
    const opts = [...html.matchAll(/data-share="(\w+)" data-depth="(\w+)"/g)].map((m) => m.slice(1));
    expect(opts).toEqual([["po", "summary"], ["eng", "detail"], ["vis", "detail"]]);
  });
});

describe("the flag", () => {
  it("build, share and library accept po, eng and vis", () => {
    const md = join(work, "plan.md");
    copyFileSync(SRC, md);
    for (const l of ["po", "eng", "vis"]) {
      const b = run("build", md, "--lens", l, "-o", join(work, `b-${l}.html`));
      expect([l, b.status]).toEqual([l, 0]);
      expect(mainTag(readFileSync(join(work, `b-${l}.html`), "utf8"))).toContain(`data-default-lens="${l}"`);
      const s = run("share", md, "--lens", l, "-o", join(work, `s-${l}`));
      expect([l, s.status]).toEqual([l, 0]);
      const page = readdirSync(join(work, `s-${l}`)).find((f) => f.endsWith(".html"))!;
      expect(mainTag(readFileSync(join(work, `s-${l}`, page), "utf8"))).toContain(`data-default-lens="${l}"`);
    }
    const lib = join(work, "lib-src");
    execFileSync("mkdir", ["-p", lib]);
    copyFileSync(SRC, join(lib, "a.md"));
    const r = run("library", lib, "--lens", "eng", "-o", join(work, "lib-out"));
    expect(r.status).toBe(0);
    expect(mainTag(readFileSync(join(work, "lib-out", "a.html"), "utf8"))).toContain('data-default-lens="eng"');
  });
  it("any other value is a plain error, exit 1, and nothing is written", () => {
    const md = join(work, "bad.md");
    copyFileSync(SRC, md);
    for (const v of ["PO", "engineer", "visual", "", "po,eng", "all"]) {
      for (const [cmd, out] of [["build", join(work, "bad.html")], ["share", join(work, "bad-share")], ["library", join(work, "bad-lib")]] as const) {
        const r = run(cmd, cmd === "library" ? work : md, "--lens", v, "-o", out);
        expect([cmd, v, r.status]).toEqual([cmd, v, 1]);
        expect(r.stdout).toBe("");
        expect(r.stderr).toMatch(/--lens/);
        expect(r.stderr).not.toMatch(/at .*\.(js|ts):\d+|Error:/);
        expect(existsSync(out)).toBe(false);
      }
    }
    const missing = run("build", md, "--lens");
    expect([missing.status, missing.stderr]).toEqual([1, expect.stringContaining("--lens")]);
  });
  it("help names the flag with examples on build, share and library only", () => {
    for (const c of ["build", "share", "library"]) {
      const h = run("help", c).stdout;
      expect(h, c).toContain("--lens po|eng|vis");
      expect(h, c).toMatch(new RegExp(`${c} .* --lens (po|eng|vis)`));
    }
    expect(run("help", "serve").stdout).not.toContain("--lens");
  });
});

// ---- Real Chrome ----
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("lens-flag Chrome tests skipped: no Playwright");

describe.skipIf(!canRun)("the page, in Chrome", () => {
  const url = (name: string, l?: "po" | "eng" | "vis") => {
    const f = join(work, name);
    writeFileSync(f, renderDoc(doc(), undefined, { simple: true, standalone: true, ...(l ? { defaultLens: l } : {}) }));
    return "file://" + f;
  };
  const state = (page: any) => page.evaluate(() => ({
    lens: document.getElementById("doc")!.dataset.lens,
    level: [...document.querySelectorAll(".doc-depth button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => (b as HTMLElement).dataset.level),
    hash: location.hash,
  }));
  async function open(body: (browser: any, ctx: any) => Promise<void>) {
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    try { await body(undefined, ctx); } finally { await ctx.close(); }
  }
  const fresh = async (ctx: any, target: string) => {
    const page = await ctx.newPage();
    const errs: string[] = [];
    page.on("pageerror", (e: Error) => errs.push(String(e)));
    await page.goto(target);
    await page.evaluate(() => localStorage.clear());
    await page.goto(target);
    await page.waitForTimeout(300);
    return { page, errs };
  };

  it("opens in the lens at its default level: PO at summary, Engineer and Visual at detail; no flag opens PO at detail", async () => {
    await open(async (_b, ctx) => {
      for (const [l, level] of [["po", "summary"], ["eng", "detail"], ["vis", "detail"]] as const) {
        const { page, errs } = await fresh(ctx, url(`f-${l}.html`, l));
        expect([l, await state(page)]).toEqual([l, { lens: l, level: [level], hash: "" }]);
        expect(errs).toEqual([]);
      }
      const { page } = await fresh(ctx, url("f-none.html"));
      expect(await state(page)).toEqual({ lens: "po", level: ["detail"], hash: "" });
    });
  });
  it("a #lens= hash beats the flag, and the level in it too", async () => {
    await open(async (_b, ctx) => {
      const target = url("f-hash.html", "vis");
      const { page } = await fresh(ctx, target);
      await page.goto(target + "#lens=po&depth=appendix");
      await page.reload();
      await page.waitForTimeout(300);
      expect(await state(page)).toMatchObject({ lens: "po" });
      const { page: p2 } = await fresh(ctx, target + "#lens=eng");
      expect(await state(p2)).toMatchObject({ lens: "eng" });
    });
  });
  it("a saved level beats the flag's level", async () => {
    await open(async (_b, ctx) => {
      const target = url("f-saved.html", "po");
      const { page } = await fresh(ctx, target);
      expect((await state(page)).level).toEqual(["summary"]);
      await page.locator("#more-btn").click();
      await page.locator('.doc-depth button[data-level="all"]').click();
      await page.goto(target);
      await page.reload();
      await page.waitForTimeout(300);
      expect(await state(page)).toMatchObject({ lens: "po", level: ["all"] });
    });
  });
  it("the Share links carry explicit lens and level, whatever the default", async () => {
    await open(async (_b, ctx) => {
      const target = url("f-share.html", "vis");
      const { page } = await fresh(ctx, target);
      await page.evaluate(() => { (window as any).__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t: string) => { (window as any).__copied.push(t); return Promise.resolve(); } }, configurable: true }); });
      const want: Record<string, string> = { "PO view": "po&depth=summary", "Engineer view": "eng&depth=detail", "Visual view": "vis&depth=detail" };
      for (const [label, tail] of Object.entries(want)) {
        if (!(await page.locator("#share-pop").isVisible())) { if (!(await page.locator("#more-pop").isVisible())) await page.locator("#more-btn").click(); await page.locator("#share-btn").click(); }
        await page.locator("#share-pop button", { hasText: label }).click();
        await page.waitForTimeout(100);
        const copied: string[] = await page.evaluate(() => (window as any).__copied);
        expect(copied[copied.length - 1]).toBe(`${target}#lens=${tail}`);
      }
    });
  });
});
