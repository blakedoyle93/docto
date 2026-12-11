// rr-p5 walk, author side: the held group in the Comments panel (shots 1440/390, light/dark, one m:ss open), Keep the ask, Drop the
// praise, then the kept card's "from a recording · m:ss" cue (author: opens the fold-out) and the reader's plain cue.
// Usage: PW=<playwright dir> node proof-author.mjs <repo> <author port> <reader port> [phase: held|act|kept]
import { createRequire } from "node:module";
import { join } from "node:path";
const [REPO, APORT, RPORT, PHASE = "all"] = process.argv.slice(2);
const SHOTS = join(REPO, "docs", "render-check", "rr-p5");
const pw = createRequire(import.meta.url)(process.env.PW);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};
const browser = await pw.chromium.launch({ channel: "chrome" });
const VARIANTS = [[1440, "light"], [390, "light"], [1440, "dark"], [390, "dark"]];
const open = async (w, scheme, port = APORT) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { (out.errors ??= []).push(String(e)); });
  await page.goto(`http://127.0.0.1:${port}/`);
  await sleep(800);
  return { ctx, page };
};
const panel = async (page) => {
  await page.click("#more-btn");
  await page.click("#asks-btn");
  await page.waitForSelector("#asks-panel:not([hidden])");
  await sleep(300);
};

if (PHASE === "all" || PHASE === "held") {
  for (const [w, scheme] of VARIANTS) {
    const { ctx, page } = await open(w, scheme);
    out[`row${w}${scheme}`] = await page.evaluate(() => document.getElementById("asks-btn")?.textContent);
    await panel(page);
    out[`held${w}${scheme}`] = await page.evaluate(() => [...document.querySelectorAll("#asks-held h3, #asks-held .held-i")].map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    await page.screenshot({ path: join(SHOTS, `held-${w}-${scheme}.png`) });
    // The first m:ss opens what Mara said then, and the frame.
    await page.locator("#asks-held .ag-ts").first().click();
    await page.waitForFunction(() => { const d = document.querySelector("#asks-held .ag-fold:not([hidden])"); return d && !/Loading/.test(d.textContent); }, null, { timeout: 10_000 }).catch(() => {});
    await sleep(300);
    out[`fold${w}${scheme}`] = await page.evaluate(() => document.querySelector("#asks-held .ag-fold:not([hidden])")?.textContent.replace(/\s+/g, " ").trim());
    await page.screenshot({ path: join(SHOTS, `held-fold-${w}-${scheme}.png`) });
    await ctx.close();
  }
}

if (PHASE === "all" || PHASE === "act") {
  const { ctx, page } = await open(1440, "light");
  await panel(page);
  const items = page.locator("#asks-held .held-i");
  const n = await items.count();
  const ask = items.filter({ hasText: "why not 20" }).first(), praise = items.filter({ hasText: "really clear" }).first();
  await ask.locator(".held-keep").click();
  await page.waitForFunction((k) => document.querySelectorAll("#asks-held .held-i").length === k - 1, n, { timeout: 10_000 });
  out.afterKeep = { focus: await page.evaluate(() => document.activeElement?.className + " " + document.activeElement?.textContent), live: await page.locator("#live").textContent() };
  await page.screenshot({ path: join(SHOTS, "after-keep-1440.png") });
  await praise.locator(".held-drop").click();
  await page.waitForFunction(() => document.getElementById("asks-held").hidden, null, { timeout: 10_000 });
  await sleep(300);
  out.afterDrop = { focus: await page.evaluate(() => document.activeElement?.id || document.activeElement?.className), row: await page.locator("#asks-btn").textContent() };
  await page.screenshot({ path: join(SHOTS, "after-drop-1440.png") });
  await ctx.close();
}

if (PHASE === "all" || PHASE === "kept") {
  for (const [w, scheme] of VARIANTS) {
    const { ctx, page } = await open(w, scheme);
    const card = page.locator(".query").filter({ hasText: "why not 20" }).first();
    await card.scrollIntoViewIfNeeded().catch(() => {});
    const tg = card.locator(".q-tg");
    if ((await card.getAttribute("data-open")) !== "1") await tg.click().catch(() => {});
    await sleep(300);
    const cue = card.locator(".q-from .ag-ts");
    out[`cue${w}${scheme}`] = await card.locator(".q-from").textContent().catch(() => null);
    await card.screenshot({ path: join(SHOTS, `kept-card-${w}-${scheme}.png`) }).catch((e) => { out[`cardErr${w}${scheme}`] = String(e).slice(0, 200); });
    if (await cue.count()) {
      await cue.click();
      await page.waitForFunction(() => { const d = document.querySelector(".q-from .ag-fold:not([hidden])"); return d && !/Loading/.test(d.textContent); }, null, { timeout: 10_000 }).catch(() => {});
      await sleep(300);
      out[`cueFold${w}${scheme}`] = await page.evaluate(() => document.querySelector(".q-from .ag-fold:not([hidden])")?.textContent.replace(/\s+/g, " ").trim());
      await page.screenshot({ path: join(SHOTS, `kept-fold-${w}-${scheme}.png`) });
    }
    await ctx.close();
  }
  const { ctx, page } = await open(1440, "light", RPORT);
  const card = page.locator(".query").filter({ hasText: "why not 20" }).first();
  await card.scrollIntoViewIfNeeded().catch(() => {});
  if ((await card.getAttribute("data-open").catch(() => null)) !== "1") await card.locator(".q-tg").click().catch(() => {});
  await sleep(300);
  out.readerCue = await card.locator(".q-from").textContent().catch(() => null);
  out.readerCueButton = await card.locator(".q-from button").count().catch(() => -1);
  await card.screenshot({ path: join(SHOTS, "reader-kept-card-1440.png") }).catch(() => {});
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
