// Render check for lane r2-editing. Run: npm run build && node scripts/render-check-r2-editing.cjs <item> [item...]
// Each item walks 390 and 1440, light and dark, on the author page (and the reader page where it changes) of a scratch copy.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { copyFileSync, mkdtempSync, mkdirSync, cpSync } = require("fs");
const { tmpdir } = require("os"); const { join, dirname } = require("path");
const root = process.cwd();
const out = root + "/docs/render-check/r2-editing/";
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
const VIEWS = [[390, 844], [1440, 900]];
const SCHEMES = ["light", "dark"];

async function serve(startServer, example, port, author) {
  const dir = mkdtempSync(join(tmpdir(), "docto-r2e-"));
  const file = join(dir, example.split("/").pop());
  if (example.includes("refs-demo")) { cpSync(dirname(root + "/" + example), dir, { recursive: true }); }
  else copyFileSync(root + "/" + example, file);
  return { server: await startServer({ file, port, author }), file };
}

async function page(browser, w, h, scheme, port) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/404|422|409|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(500);
  return { ctx, p, errs };
}
const shot = (p, name) => p.screenshot({ path: out + name + ".png" });
const noScroll = async (p) => !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));

const ITEMS = {};
// Each item: async ({browser, w, h, scheme, A, R}) where A/R are author/reader ports.
ITEMS[1] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `1-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const body = p.locator('[data-record-id="c-scattered"] > .rbody > .body');
  await body.scrollIntoViewIfNeeded(); await body.click();
  const ta = p.locator('[data-record-id="c-scattered"] .au-inline textarea');
  await ta.press("End"); await ta.type(" Most of it never gets read.");
  await p.locator("h1").first().click(); await p.waitForTimeout(400);
  const wd = p.locator('[data-record-id="c-scattered"] .au-wdiff');
  check(tag + " word diff shown", await wd.isVisible());
  check(tag + " no source hunk", (await p.locator('[data-record-id="c-scattered"] .au-diff').count()) === 0);
  const box = await wd.boundingBox();
  check(tag + " diff wraps in the measure (no inner scroll)", await wd.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await wd.scrollIntoViewIfNeeded(); await shot(p, `${tag}-author-risky-preview`);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  check(tag + " Esc drops preview, text stays", (await wd.count()) === 0 && /never gets read/.test(await ta.inputValue()));
  await p.locator("h1").first().click(); await p.waitForTimeout(400);
  await p.keyboard.press("Enter"); await p.waitForTimeout(900);
  check(tag + " Enter applied", /never gets read/.test(await p.locator('[data-record-id="c-scattered"] > .rbody > .body').innerText()));
  await shot(p, `${tag}-author-applied`);
  // A plain record: blur saves, no preview.
  const n = p.locator('[data-record-id="n-artifact"] > .rbody > .body');
  if (await n.count()) {
    await n.scrollIntoViewIfNeeded(); await n.click();
    const t2 = p.locator('[data-record-id="n-artifact"] .au-inline textarea');
    await t2.press("End"); await t2.type(" Plain.");
    await p.locator("h1").first().click(); await p.waitForTimeout(900);
    check(tag + " plain record saved on blur", /Plain\./.test(await p.locator('[data-record-id="n-artifact"] > .rbody > .body').innerText()));
  }
  check(tag + " no sideways scroll", await noScroll(p));
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
  const r = await page(browser, w, h, scheme, R);
  await r.p.locator('[data-record-id="c-scattered"]').scrollIntoViewIfNeeded(); await shot(r.p, `${tag}-reader-rest`);
  await r.ctx.close();
};

ITEMS[2] = async ({ browser, w, h, scheme, A }) => {
  const tag = `2-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  for (const id of ["c-scattered", "n-artifact"]) {
    const body = p.locator(`[data-record-id="${id}"] > .rbody > .body`);
    await body.scrollIntoViewIfNeeded();
    const before = await body.boundingBox();
    const below = p.locator(`[data-record-id="${id}"] > .rbody > :last-child`);
    const nextTop = (await p.locator(`[data-record-id="${id}"]`).evaluate((e) => { const n = e.nextElementSibling; return n ? n.getBoundingClientRect().top : 0; }));
    if (id === "c-scattered") await shot(p, `${tag}-author-before-click`);
    await body.click(); await p.waitForTimeout(200);
    const ta = p.locator(`[data-record-id="${id}"] .au-inline textarea`);
    const after = await ta.boundingBox();
    const nextTop2 = (await p.locator(`[data-record-id="${id}"]`).evaluate((e) => { const n = e.nextElementSibling; return n ? n.getBoundingClientRect().top : 0; }));
    check(`${tag} ${id} same height (${before.height} -> ${after.height})`, Math.abs(before.height - after.height) <= 2);
    check(`${tag} ${id} next record did not move (${nextTop} -> ${nextTop2})`, Math.abs(nextTop - nextTop2) <= 2);
    if (id === "c-scattered") await shot(p, `${tag}-author-after-click`);
    await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  }
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

ITEMS[3] = async ({ browser, w, h, scheme, A }) => {
  const tag = `3-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const n = p.locator('[data-record-id="n-artifact"] > .rbody > .body');
  await n.scrollIntoViewIfNeeded(); await n.click();
  await p.locator('[data-record-id="n-artifact"] textarea').press("End"); await p.keyboard.type(" Edited.");
  await p.locator("h1").first().click(); await p.waitForTimeout(900);
  await n.scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  const t = p.locator(".au-undo");
  check(tag + " toast visible", await t.isVisible());
  const txt = await t.innerText();
  check(tag + " plain words: " + JSON.stringify(txt), /^Edit saved\.\s*Undo$/.test(txt.trim()));
  const tb = await t.boundingBox(); const hb = await p.locator("h1").first().boundingBox();
  check(`${tag} one row (h=${tb.height})`, tb.height <= 48);
  check(`${tag} on the text's edge (${tb.x} vs ${hb.x})`, Math.abs(tb.x - hb.x) <= 2);
  await shot(p, `${tag}-author-toast`);
  await p.locator('.au-undo [data-au="undo"]').click(); await p.waitForTimeout(900);
  check(tag + " one press undid it", !/Edited\./.test(await p.locator('[data-record-id="n-artifact"] > .rbody > .body').innerText()));
  await shot(p, `${tag}-author-undone`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

ITEMS[4] = async ({ browser, w, h, scheme, A }) => {
  const tag = `4-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const body = p.locator('[data-record-id="c-scattered"] > .rbody > .body');
  await body.scrollIntoViewIfNeeded(); await body.click();
  await p.locator('[data-record-id="c-scattered"] .au-more').click(); await p.waitForTimeout(150);
  const snap = await p.locator('[data-record-id="c-scattered"] .au-inline').ariaSnapshot();
  require("fs").writeFileSync(out + `${tag}-author-aria.txt`, snap);
  check(tag + " names by type and words", /Edit claim: A doc is only the start/.test(await p.locator('[data-record-id="c-scattered"] .au-inline').getAttribute("aria-label")) && /Delete claim: A doc is only the start/.test(snap));
  check(tag + " no id in names", !/c-scattered/.test(snap));
  await shot(p, `${tag}-author-menu-open`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

(async () => {
  const items = process.argv.slice(2).map(Number);
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const fixtures = { why: "examples/why-doctopus.md", problem: "examples/problem-doc.md", refs: "examples/refs-demo/checkout.md" };
  for (const it of items) {
    const fx = ITEMS[it].fixture || "why";
    for (const [w, h] of VIEWS) for (const scheme of SCHEMES) {
      // A fresh copy for every pass, so one pass's writes never change the next one's page.
      const a = await serve(startServer, fixtures[fx], 4890, true);
      const r = await serve(startServer, fixtures[fx], 4891, false);
      console.log("item", it, w, scheme);
      try { await ITEMS[it]({ browser, w, h, scheme, A: 4890, R: 4891, file: a.file }); }
      catch (e) { check(`item ${it} ${w} ${scheme} threw ${String(e).slice(0, 300)}`, false); }
      a.server.close(); r.server.close();
    }
  }
  await browser.close();
  console.log(bad ? `${bad} FAIL` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
