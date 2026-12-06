// Render check for author mode. Run: npm run build && node scripts/render-check-author.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { copyFileSync, mkdtempSync, readFileSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-author-"));
  const file = dir + "/doc.md";
  copyFileSync(root + "/examples/doctopus-research.md", file);
  const plain = await startServer({ file, port: 4797, answerer: null });
  const server = await startServer({ file, port: 4798, answerer: null, author: true });
  process.env.DOCTO_CLAUDE_BIN = root + "/tests/fixtures/fake-claude.sh";
  const ins = await startServer({ file, port: 4799, answerer: null, author: true, instruct: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  {
    const p = await (await browser.newContext()).newPage();
    await p.goto("http://127.0.0.1:4797/"); await p.waitForTimeout(400);
    check("no toolbar without --author", (await p.locator(".au-btn").count()) === 0);
    check("no instruct box without --author", (await p.locator(".au-ins").count()) === 0);
    const q = await (await browser.newContext()).newPage();
    await q.goto("http://127.0.0.1:4798/"); await q.waitForTimeout(400);
    check("no instruct box with --author only", (await q.locator(".au-ins").count()) === 0);
  }
  const orig = readFileSync(file, "utf8");
  for (const [w, h] of [[390, 900], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|violates the following Content Security Policy/.test(m.text()) && errs.push(m.text()));
    await page.goto("http://127.0.0.1:4798/"); await page.waitForTimeout(600);
    const rec = page.locator('details[data-record-id="ch-cost"]');
    if (!(await rec.evaluate(e => e.open))) await rec.locator(":scope > summary").click();
    await rec.scrollIntoViewIfNeeded();
    await rec.locator(":scope > .rbody > .rec-foot .au-btn").click();
    const panel = rec.locator(":scope > .rbody > .au-panel");
    check("panel opens", await panel.isVisible());
    await panel.getByLabel("Depth").selectOption("summary");
    await panel.locator(".au-diff").waitFor();
    check("diff shown", /depth=summary/.test(await panel.locator(".au-diff").innerText()));
    check("dry run wrote nothing", readFileSync(file, "utf8") === orig);
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}author-${w}-${scheme}-1-diff.png` });
    const add = panel.getByLabel("Add after this record");
    await add.selectOption("diagram");
    await panel.getByLabel("Caption").fill("x"); await panel.getByLabel("Mermaid source").fill("not a diagram");
    await panel.getByRole("button", { name: "Preview add" }).click();
    await panel.locator(".au-err").waitFor();
    check("422 errors shown", await panel.locator(".au-err li").count() > 0);
    await page.screenshot({ path: `${out}author-${w}-${scheme}-2-error.png` });
    check("no horizontal scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    if (w === 1440 && scheme === "light") {
      await panel.getByRole("button", { name: "Cancel" }).click();
      await panel.getByLabel("Add after this record").selectOption("mock");
      await panel.getByLabel("Caption").fill("Login flow");
      await panel.getByRole("button", { name: "Preview add" }).click();
      await panel.locator(".au-diff").waitFor();
      check("mock preview", /:::mock/.test(await panel.locator(".au-diff").innerText()));
      // stale base: change file under the page, then apply
      await panel.getByRole("button", { name: "Apply" }).waitFor();
      require("fs").appendFileSync(file, "\n");
      await panel.getByRole("button", { name: "Apply" }).click();
      await panel.locator(".au-err").waitFor();
      check("stale base shows reload message", /reload/i.test(await panel.locator(".au-err").innerText()));
      require("fs").writeFileSync(file, orig);
      await page.reload(); await page.waitForTimeout(500);
      const r2 = page.locator('details[data-record-id="ch-cost"]');
      if (!(await r2.evaluate(e => e.open))) await r2.locator(":scope > summary").click();
      await r2.locator(":scope > .rbody > .rec-foot .au-btn").click();
      const p2 = r2.locator(":scope > .rbody > .au-panel");
      await p2.getByLabel("Depth").selectOption("summary");
      await p2.locator(".au-diff").waitFor();
      await Promise.all([page.waitForNavigation(), p2.getByRole("button", { name: "Apply" }).click()]);
      check("apply wrote the file", /id=ch-cost[^\n]*depth=summary/.test(readFileSync(file, "utf8")));
      require("fs").writeFileSync(file, orig);
    }
    // instruct box (5c), fake claude binary
    await page.goto("http://127.0.0.1:4799/"); await page.waitForTimeout(600);
    const box = page.locator(".au-ins");
    check("instruct box present", await box.isVisible());
    check("cost note shown", /your own claude session/.test(await box.innerText()));
    process.env.FAKE_REPLY = JSON.stringify({ op: "add-chart", args: { section: "costs", after: "ch-cost", caption: "Costs", x: "scenario", y: "usd", unit: "USD", csv: "scenario,usd\\nA,1\\nB,2" } });
    await box.getByLabel("Instruct").fill("put a chart of costs after the cost claim");
    await box.getByRole("button", { name: "Preview" }).click();
    await box.locator(".au-diff").waitFor();
    check("instruct diff shown", /:::chart/.test(await box.locator(".au-diff").innerText()));
    check("instruct preview wrote nothing", readFileSync(file, "utf8") === orig);
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}instruct-${w}-${scheme}-1-diff.png` });
    process.env.FAKE_REPLY = "Sure, done!";
    await box.getByRole("button", { name: "Preview" }).click();
    await box.locator(".au-err").waitFor();
    check("instruct junk shows readable error", /valid JSON/.test(await box.locator(".au-err").innerText()));
    await page.screenshot({ path: `${out}instruct-${w}-${scheme}-2-error.png` });
    check("instruct no horizontal scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    check("no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  await browser.close(); server.close(); plain.close(); ins.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
