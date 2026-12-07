// Render check for the worked mock. Run from the repo root after a build:
//   npm run build && NODE_PATH=$(npm root -g) node examples/reap-mock/render-check.cjs [out-dir]
// Shoots every screen of m-path-v2 on its own at 390 and 1440, then the mock inside a built page (light and dark).
// Needs playwright and Chrome. Writes mock-skill-*.png to out-dir (default docs/render-check). No network is used.
const path = require("path");
const fs = require("fs");
const os = require("os");
const { chromium } = require(path.join(process.env.NODE_PATH || "", "playwright"));
const root = process.cwd();
const out = path.resolve(process.argv[2] || "docs/render-check");
(async () => {
  const { parseDoc } = await import(root + "/dist/parse.js");
  const { frameDoc } = await import(root + "/dist/mock-view.js");
  const src = fs.readFileSync(root + "/examples/reap-mock/doc.md", "utf8");
  const { doc, errors } = parseDoc(src, "doc.md");
  if (errors.length) throw new Error("doc does not parse");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "docto-mock-skill-"));
  fs.writeFileSync(tmp + "/frame.html", frameDoc(doc.records.find((r) => r.id === "m-path-v2").mock, "bm9uY2U="));
  require("child_process").execFileSync(process.execPath, [root + "/dist/cli.js", "build", root + "/examples/reap-mock/doc.md", "-o", tmp + "/page.html"]);
  fs.rmSync(root + "/examples/reap-mock/.docto", { recursive: true, force: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const outside = [];
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  for (const w of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w === 390 ? 2 : 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on("request", (r) => { if (!r.url().startsWith("file:")) outside.push(r.url()); });
    page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto("file://" + tmp + "/frame.html");
    const shot = (n) => page.screenshot({ path: `${out}/mock-skill-frame-${w}-${n}.png`, fullPage: true });
    const press = (name) => page.getByRole("button", { name }).click();
    await shot("1-profile");
    await press("Book Mara");
    check(`${w} form heading has focus`, await page.locator("h1:visible").evaluate((e) => e === document.activeElement));
    await shot("2-form");
    await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
    check(`${w} second tab stop is the name field`, await page.evaluate(() => document.activeElement.getAttribute("name") === "n"));
    await shot("2-form-focus");
    await press("Send request"); await shot("3-sent");
    await press(/Mara accepts/); await shot("4-deposit");
    await press(/payment fails/); await shot("5-failed");
    await press("Try the payment again"); await press(/Pay €50/); await shot("6-paid");
    check(`${w} reached the paid screen`, await page.getByRole("heading", { name: "Deposit paid" }).isVisible());
    check(`${w} no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check(`${w} no page errors`, errs.length === 0);
    await ctx.close();
    for (const scheme of ["light", "dark"]) {
      const c2 = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
      const p2 = await c2.newPage();
      p2.on("request", (r) => { if (!r.url().startsWith("file:")) outside.push(r.url()); });
      await p2.goto("file://" + tmp + "/page.html#lens=eng&depth=detail&r=m-path-v2");
      await p2.waitForTimeout(900);
      const fig = p2.locator('figure.mock[data-mock="m-path-v2"]').first();
      await fig.scrollIntoViewIfNeeded();
      const fl = fig.frameLocator("iframe");
      await fl.locator("h1").first().waitFor();
      await p2.waitForTimeout(300);
      await fig.screenshot({ path: `${out}/mock-skill-viewer-${w}-${scheme}-1-profile.png` });
      if (scheme === "light") {
        await fl.getByRole("button", { name: "Book Mara" }).click();
        await p2.waitForTimeout(500);
        check(`${w} trace panel opens`, await fig.locator(".mock-trace").isVisible());
        await fig.screenshot({ path: `${out}/mock-skill-viewer-${w}-light-2-form-trace.png` });
        await p2.screenshot({ path: `${out}/mock-skill-viewer-${w}-light-page.png` });
      }
      await c2.close();
    }
  }
  check("no request left the machine", outside.length === 0);
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
