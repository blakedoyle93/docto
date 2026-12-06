// Decision trail render check. Run: npm run build && node scripts/render-check-trail.cjs [outDir] [widths,..]
// For examples/decision-trail.md and examples/doctopus-research.md, at each width, light and dark, PO and Engineer:
// trail-<doc>-<lens>-top-<w>-<scheme>.png (status chip and strip), -trail- (the dated trail), -why- (Why we chose this),
// plus trail-author-<w>-<scheme>.png (quick-log with a dry-run diff). Prints layout facts and fails on any cropped text.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
const widths = (process.argv[3] || "390,1440").split(",").map(Number);
const docs = [["trail", "/examples/decision-trail.md"], ["research", "/examples/doctopus-research.md"]];
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let port = Number(process.env.DOCTO_CHECK_PORT) || 4830; // DOCTO_CHECK_PORT moves the range when another server holds it
  // Anything inside the trail, strip or why view that is wider than its box, or pokes out of the page.
  const cropped = (sel) => (s => {
    const out = [];
    document.querySelectorAll(s).forEach(root => root.querySelectorAll("*").forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || el.closest("[hidden],.vh,.au-diff")) return;
      if (r.right > innerWidth + 1 || r.left < -1) out.push("off-page " + el.className + " " + Math.round(r.right));
      const clip = getComputedStyle(el).overflow !== "visible" && !el.classList.contains("src-l") && !el.classList.contains("au-diff");
      if (clip && el.tagName !== "INPUT" && el.scrollWidth > el.clientWidth + 1) out.push("clipped " + el.tagName + "." + el.className);
    }));
    return out;
  });
  for (const [name, file] of docs) {
    const server = await startServer({ file: root + file, port, answerer: null });
    for (const w of widths) for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
      for (const lens of ["po", "eng"]) {
        const tag = `${name}-${lens}`, end = `${w}-${scheme}.png`;
        await page.goto(`http://127.0.0.1:${port}/#lens=${lens}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(400);
        await page.screenshot({ path: `${outDir}/trail-${tag}-top-${end}` });
        const strip = page.locator("#dstrip");
        const stripText = (await strip.count()) ? (await strip.innerText()).replace(/\s+/g, " ") : "(no strip)";
        const chip = (await page.locator(".doc-status").count()) ? await page.locator(".doc-status").innerText() : "(no status)";
        if (await strip.count()) {
          await strip.click(); await page.waitForTimeout(250);
          const top = await page.evaluate(() => document.getElementById("trail").getBoundingClientRect().top);
          if (top < 0 || top > 400) bad(tag, w, scheme, "strip did not jump to the trail, top", top);
        }
        await page.locator("#trail").screenshot({ path: `${outDir}/trail-${tag}-trail-${end}` });
        const rows = await page.locator("#trail .tr[data-decision]").count();
        const struck = await page.locator("#trail .tr-t s").count();
        const chg = await page.locator("#doc .chg").count();
        // A Changed chip jumps to its trail row.
        if (chg) {
          await page.evaluate(() => { const c = [...document.querySelectorAll("#doc .chg")].find(x => x.offsetParent); if (c) { c.scrollIntoView({ block: "center" }); } });
          const c = page.locator("#doc .chg:visible").first();
          if (await c.count()) {
            await c.screenshot({ path: `${outDir}/trail-${tag}-chg-${end}` }).catch(() => {});
            const goto = await c.getAttribute("data-goto");
            await c.click(); await page.waitForTimeout(250);
            const ok = await page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, goto);
            if (!ok) bad(tag, w, scheme, "Changed chip did not bring", goto, "into view");
            if (!/lens=/.test(page.url()) || !page.url().includes(`lens=${lens}`)) bad(tag, w, scheme, "chip changed the lens", page.url());
          }
        }
        const crop1 = await page.evaluate(cropped(".doc-meta,#trail,#doc .conflict,#doc .dec-meta"), ".doc-meta,#trail,#doc .conflict,#doc .dec-meta");
        if (crop1.length) bad(tag, w, scheme, "cropped", JSON.stringify(crop1.slice(0, 6)));
        // Open the conflict card and one superseded decision, then check them for cropping too.
        await page.evaluate(() => document.querySelectorAll("#doc .rec[data-type=conflict],#doc .rec[data-type=decision]").forEach(d => { d.open = true; }));
        const conflict = page.locator("#doc .rec[data-type=conflict]").first();
        if (await conflict.count()) { await conflict.scrollIntoViewIfNeeded(); await conflict.screenshot({ path: `${outDir}/trail-${tag}-conflict-${end}` }); }
        const sup = page.locator("#doc .rec[data-dstate=superseded]").first();
        if (await sup.count()) { await sup.scrollIntoViewIfNeeded(); await sup.screenshot({ path: `${outDir}/trail-${tag}-superseded-${end}` }); }
        const crop3 = await page.evaluate(cropped("#doc .conflict,#doc .dec-meta"), "#doc .conflict,#doc .dec-meta");
        if (crop3.length) bad(tag, w, scheme, "record cropped", JSON.stringify(crop3.slice(0, 6)));
        // Why we chose this
        await page.locator("#why-btn").click(); await page.waitForTimeout(200);
        const whyShown = await page.evaluate(() => !document.getElementById("why").hidden && getComputedStyle(document.getElementById("doc")).display === "none");
        if (!whyShown) bad(tag, w, scheme, "why view did not open");
        await page.screenshot({ path: `${outDir}/trail-${tag}-why-${end}`, fullPage: true });
        const order = await page.locator("#why .why-i time").evaluateAll(ts => ts.map(t => t.getAttribute("datetime")));
        if (order.join() !== [...order].sort().reverse().join()) bad(tag, w, scheme, "why view is not newest first", order.join());
        const crop2 = await page.evaluate(cropped("#why"), "#why");
        if (crop2.length) bad(tag, w, scheme, "why cropped", JSON.stringify(crop2.slice(0, 6)));
        await page.locator("#why-btn").click(); await page.waitForTimeout(150);
        const back = await page.evaluate(() => document.getElementById("why").hidden && getComputedStyle(document.getElementById("doc")).display !== "none");
        if (!back) bad(tag, w, scheme, "why view did not close");
        const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        if (hscroll) bad(tag, w, scheme, "horizontal scroll");
        console.log(name, w, scheme, lens, "| status:", chip, "| strip:", stripText, "| trail rows", rows, "struck", struck, "changed chips", chg, "why items", order.length, "hscroll", hscroll);
      }
      if (errs.length) bad(name, w, scheme, "console errors", JSON.stringify(errs));
      await ctx.close();
    }
    server.close(); port++;
  }
  // Author mode: quick-log on a throwaway copy. Paste a link, see the kind detected, dry-run diff, Apply, file changed.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-trail-"));
  const copy = path.join(dir, "doc.md");
  for (const w of widths) for (const scheme of ["light", "dark"]) {
    fs.copyFileSync(root + "/examples/decision-trail.md", copy);
    const server = await startServer({ file: copy, port, answerer: null, author: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/#lens=eng`); await page.waitForTimeout(400);
    const q = page.locator("#trail .qlog");
    if (await q.count() !== 1) bad("author", w, scheme, "quick-log forms:", await q.count());
    await q.locator("input[type=text]").nth(0).fill("Pilot with six organisers <b>now</b>");
    await q.locator("input[type=text]").nth(1).fill("https://larkspur.slack.com/archives/C04CHECKOUT/p1765000000");
    const detected = await q.locator("label em").innerText();
    const kind = await q.locator("select").nth(0).inputValue();
    if (kind !== "slack") bad("author", w, scheme, "link not detected as slack:", kind);
    await q.locator("input[type=text]").nth(2).fill("Mara Okafor");
    await q.locator("input[type=date]").fill("2026-12-07");
    await q.locator("select").nth(1).selectOption("d-five");
    await q.locator("button[type=submit]").click(); await page.waitForSelector("#trail .qlog .au-diff");
    const diff = await q.locator(".au-diff").innerText();
    if (!/\+:::decision\{.*date=2026-12-07.*source=slack.*supersedes=d-five/.test(diff)) bad("author", w, scheme, "diff is wrong:", diff.slice(0, 300));
    if (fs.readFileSync(copy, "utf8") !== fs.readFileSync(root + "/examples/decision-trail.md", "utf8")) bad("author", w, scheme, "dry run wrote the file");
    await q.scrollIntoViewIfNeeded();
    await q.screenshot({ path: `${outDir}/trail-author-${w}-${scheme}.png` });
    const crop = await page.evaluate(cropped("#trail .qlog"), "#trail .qlog");
    if (crop.length) bad("author", w, scheme, "cropped", JSON.stringify(crop.slice(0, 6)));
    await Promise.all([page.waitForEvent("load"), q.locator("button.au-go").click()]);
    await page.waitForTimeout(400);
    const after = fs.readFileSync(copy, "utf8");
    if (!after.includes("supersedes=d-five") || !after.includes("Pilot with six organisers <b>now</b>")) bad("author", w, scheme, "Apply did not write the decision");
    const struck = await page.locator("#trail .tr[data-decision=d-five] .tr-t s").count();
    const rawTag = await page.locator("#trail b:text-is('now'), #why b:text-is('now')").count();
    // A logged decision is pending: it says what it would replace and strikes nothing until someone approves it.
    if (struck) bad("author", w, scheme, "a pending decision struck the approved one it would replace");
    const would = await page.locator("#trail .tr .tr-was").evaluateAll((els) => els.map((e) => e.textContent).filter((t) => t.startsWith("Would replace, once approved:")).length);
    if (would !== 1) bad("author", w, scheme, "the new decision does not say 'Would replace, once approved'");
    const newId = (after.match(/:::decision\{id=([^ }]+)[^}]*supersedes=d-five/) || [])[1];
    const ap = require("node:child_process").spawnSync("node", [root + "/dist/cli.js", "set", copy, newId, "status=approved"], { encoding: "utf8" });
    if (ap.status !== 0) bad("author", w, scheme, "approving the new decision failed:", ap.stderr.slice(0, 200));
    await page.reload(); await page.waitForTimeout(400);
    if (!(await page.locator("#trail .tr[data-decision=d-five] .tr-t s").count())) bad("author", w, scheme, "superseded decision is not struck through once the new one is approved");
    if (rawTag) bad("author", w, scheme, "typed markup was rendered as HTML");
    await page.locator("#trail").screenshot({ path: `${outDir}/trail-author-after-${w}-${scheme}.png` });
    console.log("author", w, scheme, "| detected:", detected, "| applied, d-five struck:", struck, "| errors", JSON.stringify(errs));
    if (errs.length) bad("author", w, scheme, "page errors");
    await ctx.close(); server.close(); port++;
  }
  fs.rmSync(dir, { recursive: true, force: true });
  await browser.close();
  if (failed) { console.log(failed + " check(s) failed"); process.exit(1); }
  console.log("trail render check: all passed");
})().catch(e => { console.error(e); process.exit(1); });
