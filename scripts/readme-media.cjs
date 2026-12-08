// Makes the README media in docs/readme/ from docs/readme/showcase.md (every record pending).
// Run: npm run build && node scripts/readme-media.cjs
// Needs Playwright (global), Chrome, ffmpeg and gifsicle. Serves the built CLI (`node dist/cli.js serve`), so the
// pictures are the real page. Writes hero-light/dark.png, phone-390.png and demo.gif.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { spawn, execFileSync } = require("child_process");
const { mkdtempSync, mkdirSync, readdirSync, renameSync, rmSync, copyFileSync, statSync } = require("fs");
const { tmpdir } = require("os");
const { join } = require("path");

const root = process.cwd();
const out = join(root, "docs", "readme");
const PORT = 4799;
const base = `http://127.0.0.1:${PORT}/`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const scaled = (file, w) => {
  const tmp = file + ".tmp.png";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vf", `scale=${w}:-1:flags=lanczos`, tmp]);
  renameSync(tmp, file);
};

(async () => {
  const work = mkdtempSync(join(tmpdir(), "docto-readme-media-"));
  copyFileSync(join(out, "showcase.md"), join(work, "showcase.md"));
  const server = spawn(process.execPath, [join(root, "dist", "cli.js"), "serve", join(work, "showcase.md"), "--port", String(PORT)], { stdio: "ignore" });
  await wait(1500);
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const named = (ctx) => ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Mara"); localStorage.clear; } catch (e) {} });
  try {
    // Hero, light and dark: PO lens at Summary, the top of the page.
    for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, colorScheme: scheme, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await page.goto(`${base}#lens=po&depth=summary`);
      await wait(700);
      await page.screenshot({ path: join(out, `hero-${scheme}.png`) });
      await ctx.close();
    }
    // Phone, dark.
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", reducedMotion: "reduce", deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.goto(`${base}#lens=po&depth=summary`);
      await wait(600);
      await page.screenshot({ path: join(out, "phone-390.png") });
      await ctx.close();
    }
    // The demo: select text and comment, switch lens, click a chart bar. Recorded as WebM, then a palette GIF.
    const vdir = join(work, "video");
    mkdirSync(vdir);
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, colorScheme: "light", recordVideo: { dir: vdir, size: { width: 1000, height: 640 } } });
    await named(ctx);
    const page = await ctx.newPage();
    await page.goto(`${base}#lens=po&depth=summary`);
    await wait(500);
    await page.evaluate(() => document.querySelector("#rec-c-window").scrollIntoView({ block: "center" }));
    await wait(500);
    // A real drag over the first words, so the page sees a reader's selection.
    const box = await page.evaluate(() => {
      const p = document.querySelector("#rec-c-window .body p");
      const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
      const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 38);
      const b = r.getBoundingClientRect();
      return { x1: b.left + 1, x2: b.right - 1, y: b.top + b.height / 2 };
    });
    await page.mouse.move(box.x1, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x2, box.y, { steps: 10 });
    await page.mouse.up();
    await wait(500);
    await page.locator('button[data-slot="comment"]').click();
    await wait(300);
    await page.locator("#ask-text").pressSequentially("Is 15 minutes the worst case, or the average?", { delay: 22 });
    await wait(500);
    await page.locator("#ask-more .go").click();
    await wait(1200);
    // Switch lens (the page keeps its place), then click a chart bar.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await wait(300);
    await page.locator("label[for=lens-in-vis]").click().catch(() => page.locator("#lens-in-vis").check({ force: true }));
    await wait(900);
    const bar = page.locator(".chp-col").nth(5);
    await bar.scrollIntoViewIfNeeded();
    await wait(600);
    await bar.click();
    await wait(1400);
    const video = page.video();
    await ctx.close();
    const webm = await video.path();
    const pal = join(work, "pal.png"), raw = join(work, "raw.gif");
    const vf = "fps=10,scale=900:-1:flags=lanczos";
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-t", "10", "-i", webm, "-vf", `${vf},palettegen=max_colors=128`, pal]);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-t", "10", "-i", webm, "-i", pal, "-lavfi", `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4`, raw]);
    execFileSync("gifsicle", ["-O3", "--lossy=60", "--colors", "128", raw, "-o", join(out, "demo.gif")]);
  } finally {
    await browser.close();
    server.kill();
    rmSync(work, { recursive: true, force: true });
  }
  let total = 0;
  for (const f of readdirSync(out)) { const s = statSync(join(out, f)).size; total += s; console.log(f, Math.round(s / 1024) + " KB"); }
  console.log("total", Math.round(total / 1024) + " KB");
})().catch((e) => { console.error(e); process.exit(1); });
