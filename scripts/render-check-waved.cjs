// Render check for wave D: the Set menu, Move up / Move down on a doc with pinned summaries, and Undo, at 390 and 1440.
// Run: npm run build && node scripts/render-check-waved.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const DOC = `---
title: Seat holds
sections:
  - id: risks
    title: Risks
---

:::risk{id=risk-risks-1 section=risks}
Double booking when two buyers pay inside HOLD_TTL_SECONDS=600.
:::

:::risk{id=risk-risks-2 section=risks depth=summary}
Stale holds keep seats off sale after payment_intent.succeeded is missed.
:::

:::summary{id=sum-risks section=risks lens=po}
Three risks, one of them open.
:::

:::risk{id=risk-risks-3 section=risks}
Refund storms after a cancelled event.
:::

:::impact{id=i1 section=risks who="Buyers" count=3 unit=orders}
:::

:::impact{id=i2 section=risks who="Organisers" count=2 unit=events}
:::

:::sequence{id=q1 section=risks caption="Hold and release"}
\`\`\`sequence
participants Checkout, Inventory
Checkout->>Inventory: assignSeats -> 409
Inventory-->>Checkout: returns Map<string, Seat>
Inventory->>Inventory: hold expires
\`\`\`
:::
`;
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { mkdtempSync, readFileSync, writeFileSync, existsSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  let port = 4830;
  for (const [w, h] of [[390, 900], [1440, 900]]) {
    console.log(w);
    const dir = mkdtempSync(join(tmpdir(), "docto-waved-"));
    const file = join(dir, "doc.md");
    writeFileSync(file, DOC);
    const server = await startServer({ file, port: ++port, answerer: null, author: true });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    const url = `http://127.0.0.1:${port}/`;
    const openEdit = async (id) => {
      const rec = page.locator(`[data-record-id="${id}"]`).first();
      if ((await rec.evaluate(e => e.tagName === "DETAILS" && !e.open))) await rec.locator(":scope > summary").click();
      await rec.scrollIntoViewIfNeeded();
      await rec.locator(".au-btn").first().click();
      return rec.locator(".au-panel").first();
    };
    await page.goto(url); await page.waitForTimeout(500);
    check("no undo offered before any change", (await page.locator(".au-undo").count()) === 0);
    check("a label with -> and generics is drawn as text", /assignSeats -> 409/.test(await page.locator('[data-record-id="q1"]').first().innerText().catch(() => "")) || (await page.content()).includes("assignSeats -&gt; 409"));

    // 1. Set a field on an impact tile: dry-run diff.
    const tile = await openEdit("i1");
    const keys = await tile.locator('select[data-au="set-key"] option').allInnerTexts();
    check("Set menu lists the impact's fields", ["count", "of", "who", "unit", "source"].every(k => keys.some(t => t.trim() === k)));
    await tile.locator('select[data-au="set-key"]').selectOption("count");
    check("the field starts from its current value", (await tile.locator('[data-au="set-value"]').inputValue()) === "3");
    await tile.locator('[data-au="set-value"]').fill("7");
    await tile.getByRole("button", { name: "Preview set" }).click();
    await tile.locator(".au-diff").waitFor();
    check("set: diff shows the new count", /count=7/.test(await tile.locator(".au-diff").innerText()));
    check("set: dry run wrote nothing", readFileSync(file, "utf8") === DOC);
    await tile.locator(".au-diff").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}waved-${w}-1-set.png` });
    check("no horizontal scroll (set)", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

    // 2. Move: the pinned record's buttons are off with the reason; a free record moves up with a real diff.
    await page.goto(url); await page.waitForTimeout(500);
    const pinned = await openEdit("risk-risks-2");
    check("pinned: Move up is off", await pinned.getByRole("button", { name: "Move up" }).isDisabled());
    check("pinned: Move down is off", await pinned.getByRole("button", { name: "Move down" }).isDisabled());
    check("pinned: the reason is on the panel", /pins this record/.test(await pinned.locator('[data-au="mv-why"]').innerText()));
    const free = await openEdit("risk-risks-3");
    await free.getByRole("button", { name: "Move up" }).click();
    await free.locator(".au-diff").waitFor();
    const diff = await free.locator(".au-diff").innerText();
    check("move: the diff is not empty", !/-0 \+0/.test(diff) && /risk-risks-3/.test(diff));
    await pinned.locator('[data-au="mv-why"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}waved-${w}-2-move.png` });
    check("no horizontal scroll (move)", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    const before = await page.locator('.doc-section [data-record-id]').evaluateAll(els => els.map(e => e.getAttribute("data-record-id")));
    await Promise.all([page.waitForNavigation(), free.getByRole("button", { name: "Apply" }).click()]);
    await page.waitForTimeout(500);
    const after = await page.locator('.doc-section [data-record-id]').evaluateAll(els => els.map(e => e.getAttribute("data-record-id")));
    const i = before.indexOf("risk-risks-3");
    const want = [...before]; want.splice(i, 1); want.splice(i - 1, 0, "risk-risks-3");
    check("move: the page shows the record one place up, nothing else moved", JSON.stringify(after) === JSON.stringify(want));
    check("move: an undo copy is kept beside the doc", existsSync(join(dir, ".docto", "undo", "doc.md", "0.md")) && readFileSync(join(dir, ".docto", "undo", "doc.md", "0.md"), "utf8") === DOC);

    // 3. Undo: offered after the change, previewed, then applied.
    const undo = page.locator(".au-undo");
    check("undo: offered after Apply, naming the change", /Last change: move risk-risks-3/.test(await undo.innerText()));
    await undo.getByRole("button", { name: "Undo last change" }).click();
    await undo.locator(".au-diff").waitFor();
    await page.mouse.move(0, 0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${out}waved-${w}-3-undo.png` });
    check("no horizontal scroll (undo)", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await Promise.all([page.waitForNavigation(), undo.getByRole("button", { name: "Apply" }).click()]);
    await page.waitForTimeout(400);
    check("undo: the file is as it was", readFileSync(file, "utf8") === DOC);
    check("undo: not offered again", (await page.locator(".au-undo").count()) === 0);
    check("no page errors", errs.length === 0);
    if (errs.length) console.log(errs);
    await ctx.close();
    server.close();
  }
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "all ok");
  process.exit(bad ? 1 : 0);
})();
