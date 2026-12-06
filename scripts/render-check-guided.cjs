// Render check for guided authoring and inline editing (research 12 slices 4 and 5).
// Run: npm run build && node scripts/render-check-guided.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { guidedDoc, runBatch } = await import(root + "/dist/guide.js");
  const { parseDoc } = await import(root + "/dist/parse.js");
  const { mkdtempSync, readFileSync, writeFileSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-guided-"));
  const file = join(dir, "seats.md");
  const made = guidedDoc({ title: "Seats reset to 1 when a VAT ID is entered at checkout" });
  const filled = runBatch(made.source, file, [
    { op: "add-problem", args: { section: "problem", id: "g-problem", source: "slack", url: "https://acme.slack.com/archives/C1/p170", from: "Odd Loaf bakery", text: "We picked 12 seats, typed our VAT ID, and the invoice says 1 seat. <@U123> had to add eleven people by hand." } },
    { op: "add-goal", args: { section: "problem", id: "g-problem-job", text: "Buy twelve seats for the team in one checkout." } },
    { op: "add-impact", args: { section: "impact", id: "g-impact", who: "Paid orders that lost their seats at checkout", count: "60", of: "214", unit: "checkouts", source: "impact_q3.sql" } },
    { op: "add-claim", args: { section: "impact", id: "g-impact-who", text: "Almost all are EU teams of 8 to 30 people upgrading from Starter to Team, which is our most valuable upgrade path." } },
    { op: "add-evidence", args: { for: "g-impact-who", src: "exports/helpdesk.csv", text: "Helpdesk tag seat-mismatch: 38 tickets, median two days to resolve." } },
    { op: "add-claim", args: { section: "audit", id: "g-audit-where", text: "The cart service rebuilds the cart when the VAT ID changes and drops the seat count." } },
    { op: "set", args: { id: "g-audit-where", key: "status", value: "approved" } },
    { op: "add-flow", args: { section: "audit", id: "f-path", caption: "Checkout today", source: "flowchart LR\n  A[Pick seats] -->|POST /cart| B[Cart]\n  B -->|PATCH vat_id| C[Cart rebuilt]\n  C -->|POST /charge| D[Charged for 1]" } },
  ]);
  if (!filled.ok) throw new Error(filled.errors.join("\n"));
  writeFileSync(file, filled.source);
  const orig = filled.source;
  const reset = () => writeFileSync(file, orig);
  process.env.DOCTO_CLAUDE_BIN = root + "/tests/fixtures/fake-claude.sh";
  const plain = await startServer({ file, port: 4787, answerer: null });
  const server = await startServer({ file, port: 4788, answerer: null, author: true });
  const ins = await startServer({ file, port: 4789, answerer: null, author: true, instruct: true });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  let bad = 0;
  const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
  const records = () => parseDoc(readFileSync(file, "utf8"), file).doc.records;
  {
    const p = await (await browser.newContext()).newPage();
    await p.goto("http://127.0.0.1:4787/?guide=1"); await p.waitForTimeout(400);
    check("reader page: no guide, no bar, no Edit", (await p.locator("#guide, .au-bar, .au-ed, .au-rm, .au-add").count()) === 0);
    await p.context().close();
  }
  // The reader's impact tile: the status chip and the record id never sit on the label, at phone widths, with a mouse or without.
  const apart = () => {
    const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const out = [];
    for (const t of document.querySelectorAll("#doc .tiles > .rec")) {
      const label = t.querySelector(".tile-w").getBoundingClientRect();
      for (const e of t.querySelectorAll(":scope > summary .status, :scope > summary .rid")) {
        const r = e.getBoundingClientRect();
        if (r.width && getComputedStyle(e).visibility !== "hidden" && hit(r, label)) out.push(t.dataset.recordId + " " + e.className);
      }
    }
    return { n: document.querySelectorAll("#doc .tiles > .rec > summary .status").length, out, hscroll: document.documentElement.scrollWidth > innerWidth };
  };
  for (const w of [390, 320]) for (const scheme of ["light", "dark"]) for (const touch of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 700 }, colorScheme: scheme, hasTouch: touch, isMobile: touch });
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:4787/"); await p.locator("#doc .tiles").waitFor();
    if (!touch) await p.locator("#doc .tiles > .rec").first().hover();
    const f = await p.evaluate(apart);
    check(`reader ${w} ${scheme} ${touch ? "touch" : "mouse over it"}: the Pending review chip is off the impact label ${JSON.stringify(f.out)}`, f.n === 1 && f.out.length === 0 && !f.hscroll);
    if (w === 320 && scheme === "light" && touch) {
      await p.emulateMedia({ forcedColors: "active" });
      const g = await p.evaluate(apart);
      check("reader 320 forced colors: chip off the label", g.out.length === 0);
      await p.emulateMedia({ forcedColors: "none", media: "print" });
      const h = await p.evaluate(apart);
      check("reader 320 print: chip off the label", h.out.length === 0);
    }
    await ctx.close();
  }
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const scheme = w === 390 ? "dark" : "light";
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: w === 390 });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); // The one refusal this walk asks for on purpose (delete with a dependent) is a 422 the browser also logs.
    page.on("console", m => m.type() === "error" && !/status of 422/.test(m.text()) && errs.push(m.text()));
    const noScroll = async (name) => check(name + ": no horizontal scroll", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    // ---- guided: rail or stepper, a step with gaps, the preview
    await page.goto("http://127.0.0.1:4788/?guide=1"); await page.locator("#guide").waitFor();
    check("guide opens on step 1 of 8", (await page.locator(".gd-kick").innerText()).toUpperCase() === "STEP 1 OF 8");
    const focused = () => page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + ":" + (a.getAttribute("data-gd") || a.getAttribute("data-f") || a.textContent || "").slice(0, 30) : "none"; });
    check("focus after ?guide=1 is on the step heading (" + (await focused()) + ")", (await focused()) === "H3:Problem");
    check("eight steps", (await page.locator(".gd-step").count()) === 8);
    check("reader doc is out of the way", !(await page.locator("#doc").isVisible()));
    await page.locator(".gd-step").nth(1).click();
    await page.locator('.gd-prev-body .rec[data-record-id="g-impact"]').waitFor({ state: "attached" });
    check("meter counts steps with a record", /3 of 8 steps have a record/.test(await page.locator(".gd-meter").innerText()));
    check("meter says it is not a quality score", /does not say whether they are right or enough/.test(await page.locator(".gd-meter").innerText()));
    check("two gaps on Impact", (await page.locator('.gd-q[data-state="gap"]').count()) === 2);
    const railBox = await page.locator(".gd-rail").boundingBox(), formBox = await page.locator(".gd-form").boundingBox();
    if (w === 1440) {
      check("rail is to the left of the form", railBox.x + railBox.width <= formBox.x + 1 && railBox.height > 300);
      const prevBox = await page.locator(".gd-prev").boundingBox();
      check("preview is beside the form", prevBox.x >= formBox.x + formBox.width - 1 && Math.abs(prevBox.y - formBox.y) < 40);
      check("preview holds the section as the renderer draws it", await page.locator(".gd-prev-body .tiles .rec[data-type=impact]").isVisible());
      check("preview shows the gap blocks", (await page.locator(".gd-prev .gd-gap").count()) === 2);
    } else {
      check("stepper is above the form, one row", railBox.y + railBox.height <= formBox.y + 1 && railBox.height < 80);
      check("preview waits behind its tab", !(await page.locator(".gd-prev").isVisible()));
      const small = await page.evaluate(() => [...document.querySelectorAll("#guide button, #guide input, #guide select, #guide textarea")].filter(e => e.getClientRects().length && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map(e => (e.textContent || e.getAttribute("data-f") || e.tagName).slice(0, 30)));
      check("every control in the guide is 44px or more " + JSON.stringify(small), small.length === 0);
    }
    await noScroll("guide");
    await page.screenshot({ path: `${out}guided-${w}-step.png`, fullPage: w === 390 });
    // keyboard: the steps are reached by Tab and walked with the arrows
    await page.locator(".gd-step").nth(1).focus();
    await page.keyboard.press("ArrowDown");
    check("arrow moves along the steps", (await page.evaluate(() => document.activeElement.getAttribute("data-step"))) === "audit");
    await page.keyboard.press("Enter");
    check("Enter opens the step and focus lands on its heading", (await page.evaluate(() => document.activeElement.tagName + ":" + document.activeElement.textContent)) === "H3:Audit");
    await page.locator('.gd-prev-body .rec[data-record-id="f-path"]').waitFor({ state: "attached" });
    await page.locator(".gd-step").nth(1).click();
    // ---- type an answer: the preview fills in, the diff is one for the step, apply writes once
    const cost = page.locator('.gd-q[data-slot="g-impact-cost"] textarea');
    await cost.fill("38 support tickets with a median of two days to resolve, and about $9,400 of monthly revenue that arrived late.");
    await cost.blur();
    if (w === 390) await page.locator('[data-gd="tab-p"]').click();
    await page.locator('.gd-prev-body .rec[data-record-id="g-impact-cost"]').waitFor();
    check("typed answer is in the preview as a pending record", (await page.locator('.gd-prev-body .rec[data-record-id="g-impact-cost"]').getAttribute("data-status")) === "pending");
    check("typing wrote nothing", readFileSync(file, "utf8") === orig);
    if (w === 390) { await noScroll("preview tab"); await page.screenshot({ path: `${out}guided-390-preview.png`, fullPage: true }); await page.locator('[data-gd="tab-q"]').click(); }
    await page.locator('[data-gd="preview-btn"]').click();
    await page.locator('[data-gd="result"] .au-diff').waitFor();
    check("one diff for the step", /\+:::claim\{id=g-impact-cost/.test(await page.locator('[data-gd="result"] .au-diff').innerText()));
    if (w === 1440) { await page.locator('[data-gd="result"]').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}guided-1440-diff.png` }); }
    await Promise.all([page.waitForNavigation(), page.locator('[data-gd="apply"]').click()]);
    await page.locator("#guide").waitFor();
    check("apply wrote the record, pending", records().some(r => r.id === "g-impact-cost" && r.status === "pending"));
    check("the page comes back on the same step", (await page.locator(".gd-form h3").innerText()) === "Impact");
    check("focus after the Apply reload is on the step heading (" + (await focused()) + ")", (await focused()) === "H3:Impact");
    // Add source: focus stays in the source box, on its first field, ready for the next one
    await page.locator('[data-gd="src-text"]').fill("Finance export, October.");
    await page.locator('[data-gd="src-link"]').fill("exports/finance.csv");
    await page.locator('[data-gd="src-add"]').click();
    check("focus after Add source is on the first source field (" + (await focused()) + ")", (await focused()) === "TEXTAREA:src-text");
    await page.locator('.gd-srcs li[data-src="pending"] button').click();
    check("the answer now reads as saved", (await page.locator('.gd-q[data-slot="g-impact-cost"] .gd-chip').innerText()) === "Saved, pending review");
    // drafts survive a reload
    await page.locator('.gd-q[data-slot="g-impact-sure"] textarea').fill("Sessions without analytics consent are missing.");
    await page.reload(); await page.locator("#guide").waitFor();
    check("typed text survives a reload", (await page.locator('.gd-q[data-slot="g-impact-sure"] textarea').inputValue()) === "Sessions without analytics consent are missing.");
    check("no AI button without --instruct", (await page.locator('[data-gd="ai"]').count()) === 0);
    await page.locator('[data-gd="exit"]').click();
    check("Reader view shows the doc again", await page.locator("#doc").isVisible());
    reset();
    // ---- opt-in AI: the cost is said first
    if (w === 1440) {
      await page.goto("http://127.0.0.1:4789/?guide=1"); await page.locator("#guide").waitFor();
      await page.locator('[data-gd="ai-open"]').click();
      check("cost warning before any call", /signed-in claude CLI, about [\d,]+ tokens/.test(await page.locator('[data-gd="ai-warn"]').innerText()));
      process.env.FAKE_REPLY = JSON.stringify([{ op: "add-claim", args: { section: "problem", id: "g-problem-steps", text: "Pick 12 seats, enter the VAT ID, pay: the invoice is for 1 seat." } }]);
      await page.locator('[data-gd="ai-run"]').click();
      await page.locator('[data-gd="result"] .au-diff').waitFor();
      check("AI draft lands as a diff, nothing written", /g-problem-steps/.test(await page.locator('[data-gd="result"] .au-diff').innerText()) && readFileSync(file, "utf8") === orig);
      await page.locator('[data-gd="exit"]').click();
    }
    // ---- inline edit
    await page.goto("http://127.0.0.1:4788/"); await page.locator(".au-bar").waitFor();
    await page.evaluate(() => sessionStorage.clear());
    const rec = page.locator('details[data-record-id="g-impact-who"]');
    await rec.locator(":scope > .rbody > .rec-foot .au-ed").click();
    const box = rec.locator(":scope > .rbody > .au-inline");
    check("inline editor opens with the text, focused", (await box.locator("textarea").inputValue()).startsWith("Almost all are EU teams") && await box.locator("textarea").evaluate(e => e === document.activeElement));
    await page.keyboard.press("Escape");
    check("Esc closes it", (await box.count()) === 0);
    await rec.locator(":scope > .rbody > .rec-foot .au-ed").click();
    await box.locator("textarea").fill("Almost all are EU teams of 8 to 30 people.");
    await box.getByRole("button", { name: "Save" }).click();
    await box.locator(".au-diff").waitFor();
    check("a claim with evidence shows its diff first", readFileSync(file, "utf8") === orig);
    await box.scrollIntoViewIfNeeded();
    await noScroll("inline edit");
    await page.screenshot({ path: `${out}inline-${w}-edit.png` });
    await Promise.all([page.waitForNavigation(), box.getByRole("button", { name: "Apply" }).click()]);
    check("apply wrote the text", records().find(r => r.id === "g-impact-who").body === "Almost all are EU teams of 8 to 30 people.");
    await page.locator(".au-undo").waitFor();
    await page.locator('[data-au="undo"]').click();
    await page.locator(".au-undo .au-diff").waitFor();
    await Promise.all([page.waitForNavigation(), page.locator(".au-undo").getByRole("button", { name: "Apply" }).click()]);
    check("undo put it back", readFileSync(file, "utf8") === orig);
    // delete with a dependent
    await page.locator(".au-bar").waitFor();
    await rec.locator(":scope > .rbody > .rec-foot .au-rm").click();
    await rec.locator(":scope > .rbody > .au-inline .au-err").waitFor();
    check("delete is refused while evidence depends on it", /cannot delete g-impact-who: 1 record links to it/.test(await rec.locator(":scope > .rbody > .au-inline .au-err").innerText()));
    await rec.locator(":scope > .rbody > .rec-foot .au-rm").click();
    // ---- picker
    const sec = page.locator('.doc-section[data-section="audit"]');
    await sec.locator(".au-add").click();
    const pick = sec.locator(".au-pick");
    check("picker lists 16 record types", (await pick.locator(".au-type").count()) === 16);
    await pick.locator('.au-type[data-kind="sequence"]').click();
    await pick.getByLabel("Caption").fill("Who calls whom");
    await pick.getByLabel("Sequence source").fill("participants Browser, Cart, Billing\nBrowser->>Cart: PATCH vat_id\nCart-->>Browser: seats 1\nBrowser->>Billing: POST /charge");
    check("source field is monospace", /mono|Menlo/i.test(await pick.getByLabel("Sequence source").evaluate(e => getComputedStyle(e).fontFamily)));
    await pick.getByRole("button", { name: "Preview add" }).click();
    await pick.locator(".au-diff").waitFor();
    await pick.scrollIntoViewIfNeeded();
    await noScroll("picker");
    if (w === 390) {
      const small = await page.evaluate(() => [...document.querySelectorAll(".au-pick button, .au-pick input, .au-pick textarea, .au-lnk, .au-add")].filter(e => e.getClientRects().length && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map(e => (e.textContent || e.tagName).slice(0, 30)));
      check("picker and record controls are 44px or more " + JSON.stringify(small), small.length === 0);
    }
    await page.screenshot({ path: `${out}picker-${w}.png` });
    await Promise.all([page.waitForNavigation(), pick.getByRole("button", { name: "Apply" }).click()]);
    check("picker added a pending sequence at the end of the section", (() => { const a = records().filter(r => r.section === "audit"); const l = a[a.length - 1]; return l.type === "sequence" && l.status === "pending"; })());
    reset();
    check("no page errors or policy violations " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  await browser.close(); server.close(); plain.close(); ins.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
