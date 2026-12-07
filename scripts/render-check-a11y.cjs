// Accessibility fix pass render check. Run: npm run build && node scripts/render-check-a11y.cjs [outDir]
// Writes a11y-<state>-<w>-<scheme>.png: the Ask popup with a focused button, the Why view, a focused flow link node,
// the trail after "See the trail", and the phone header with its one h1.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const root = process.cwd();
const out = process.argv[2] || root + "/docs/render-check";
(async () => {
  const { parseDoc } = await import(root + "/dist/parse.js");
  const { renderDoc } = await import(root + "/dist/render.js");
  const tmp = fs.mkdtempSync(require("node:os").tmpdir() + "/a11y-rc-");
  const page = (f) => { const p = tmp + "/" + f + ".html"; fs.writeFileSync(p, renderDoc(parseDoc(fs.readFileSync(root + "/examples/" + f + ".md", "utf8"), f + ".md").doc, undefined, { standalone: true })); return "file://" + p; };
  const prob = page("problem-doc"), trail = page("decision-trail");
  const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    const shot = (name, o = {}) => p.screenshot({ path: `${out}/a11y-${name}-${w}-${scheme}.png`, ...o });
    await p.goto(prob); await p.waitForTimeout(500);
    // Ask popup, keyboard focus on a toolbar button.
    await p.locator(".ask-rec").first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    await p.keyboard.press("ArrowRight"); await p.waitForTimeout(100);
    const box = await p.locator(".pop").boundingBox();
    await shot("ask-ring", { clip: { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: Math.min(w, box.width + 40), height: box.height + 40 } });
    await p.keyboard.press("Escape");
    // Focused flow link node (desktop: eng lens).
    await p.goto(prob + "#lens=eng&depth=all"); await p.waitForTimeout(500);
    const node = p.locator(".flowrec .fl-link").first();
    await node.scrollIntoViewIfNeeded(); await p.keyboard.press("Tab"); await node.focus(); await p.waitForTimeout(150);
    await p.locator(".flowrec").first().screenshot({ path: `${out}/a11y-flow-ring-${w}-${scheme}.png` });
    // Why view and trail.
    await p.goto(trail); await p.waitForTimeout(500);
    await p.locator("a[data-goto='trail']").first().click(); await p.waitForTimeout(500);
    await shot("trail-focus");
    await p.evaluate(() => scrollTo(0, 0));
    if (await p.locator("#why-btn").isVisible()) { await p.locator("#why-btn").click(); await p.waitForTimeout(400); }
    await shot("why");
    console.log(w, scheme, "active", await p.evaluate(() => document.activeElement.id), "h1", await p.getByRole("heading", { level: 1 }).count());
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
