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
  if (example.endsWith("problem-doc.md")) {
    cpSync(root + "/examples/assets", join(dir, "assets"), { recursive: true });
    cpSync(root + "/examples/fixtures/problem-doc-reviews", join(dir, "reviews"), { recursive: true });
  }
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

ITEMS[5] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `5-${w}-${scheme}`;
  for (const [port, who] of [[A, "author"], [R, "reader"]]) {
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    const rec = p.locator('[data-record-id="ch-weeks"]');
    await rec.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    const badge = rec.locator(".el-n").first();
    check(`${tag} ${who} comment mark is the glyph`, (await badge.locator("svg").count()) === 1 && !/\d/.test(await badge.innerText()));
    const bg = await badge.evaluate((e) => getComputedStyle(e).backgroundColor);
    const ink = await p.evaluate(() => getComputedStyle(document.body).color);
    check(`${tag} ${who} mark is not an ink disc (${bg})`, bg !== ink);
    if (w === 1440) {
      const card = rec.locator(".query").first();
      if (await card.count()) {
        const cb = await card.boundingBox(); const key = await rec.locator(".ch-key").boundingBox();
        check(`${tag} ${who} thread sits above the chart's key (${Math.round(cb.y)} < ${Math.round(key.y)})`, cb.y < key.y);
        const part = await rec.locator('[data-el="4 Nov"]').first().boundingBox();
        check(`${tag} ${who} thread level with its part (${Math.round(cb.y)} vs ${Math.round(part.y)})`, Math.abs(cb.y - part.y) <= 40);
      }
    }
    const chip = p.locator(".cm-chip");
    if (who === "author" && await chip.isVisible()) {
      const lab = await chip.getAttribute("aria-label"), txt = (await chip.innerText()).replace(/\s+/g, " ").trim();
      check(`${tag} chip "${txt}" name "${lab}" share "open"`, /open/.test(txt) ? /^1 open/.test(lab) : true);
    }
    await shot(p, `${tag}-${who}-chart-thread`);
    // The hover dot on a plain record: outline; at 390 on the source line.
    const c = p.locator('.rec[data-type="claim"]').first();
    await c.scrollIntoViewIfNeeded(); await c.locator(":scope > .rbody > .body").hover(); await p.waitForTimeout(300);
    const dot = p.locator(".el-dot");
    if (await dot.isVisible()) {
      const db = await dot.boundingBox(); const body = await c.locator(":scope > .rbody > .body").boundingBox();
      if (w === 390) { const foot = await c.locator(":scope > .rbody > .src-wrap").boundingBox(); check(`${tag} ${who} dot on the source line (dot ${Math.round(db.y)} foot ${foot && Math.round(foot.y)})`, !!foot && db.y >= foot.y - 8 && db.y <= foot.y + foot.height); }
      check(`${tag} ${who} dot does not cover the words`, db.x >= body.x + body.width - 2 || db.y >= body.y + body.height - 2 || db.y + db.height <= body.y + 2);
      await shot(p, `${tag}-${who}-hover-dot`);
    } else check(`${tag} ${who} hover dot shows`, who === "reader");
    check(`${tag} ${who} no page errors ` + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};
ITEMS[5].fixture = "problem";

ITEMS[6] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `6-${w}-${scheme}`;
  for (const [port, who] of [[A, "author"], [R, "reader"]]) {
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    const rec = p.locator('[data-record-id="ch-weeks"]');
    await rec.locator(".ch-data").scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    const g = await p.evaluate(() => [".ev-chip", ".fold>summary", ".rec .ch-data>summary"].map((sel) => { const e = document.querySelector(sel); if (!e) return null; const c = getComputedStyle(e, "::before"); return [sel, c.content, c.width, c.height, c.borderRightWidth, c.transform]; }).filter(Boolean));
    const sig = new Set(g.map((x) => x.slice(1, 5).join("|")));
    check(`${tag} ${who} one glyph for ${g.length} fold kinds ${JSON.stringify([...sig])}`, g.length >= 2 && sig.size === 1);
    await shot(p, `${tag}-${who}-folds`);
    check(`${tag} ${who} no page errors ` + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  // A jump to a short record shows no Show less.
  const { ctx, p } = await page(browser, w, h, scheme, A);
  await p.goto(`http://127.0.0.1:${A}/#r=c-window`); await p.waitForTimeout(800);
  const stray = await p.evaluate(() => [...document.querySelectorAll(".ev-more")].filter((b) => !b.hidden && b.getClientRects().length).map((b) => b.closest(".rec").dataset.recordId));
  check(`${tag} no stray Show less after a jump ${JSON.stringify(stray)}`, stray.length === 0);
  await shot(p, `${tag}-author-after-jump`);
  await ctx.close();
};
ITEMS[6].fixture = "problem";

ITEMS[7] = async ({ browser, w, h, scheme, A }) => {
  const tag = `7-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  await p.locator("#more-btn").click(); await p.waitForTimeout(300);
  const menu = await p.locator("#more-pop").innerText();
  check(`${tag} Menu uses approved, never signed off/reviewed`, /approved/.test(menu) && !/signed off|reviewed/i.test(menu));
  await shot(p, `${tag}-author-menu`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

ITEMS[8] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `8-${w}-${scheme}`;
  for (const [port, who] of [[A, "author"], [R, "reader"]]) {
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    const pend = await p.evaluate(() => { const r = document.querySelector('.rec[data-status="pending"]'); const c = getComputedStyle(r); return c.borderLeftStyle; });
    check(`${tag} ${who} pending record has no dashed rule (${pend})`, pend !== "dashed");
    await p.emulateMedia({ forcedColors: "active" }); await p.waitForTimeout(150);
    await shot(p, `${tag}-${who}-forced`);
    await p.emulateMedia({ forcedColors: "none", media: "print" }); await p.waitForTimeout(150);
    await shot(p, `${tag}-${who}-print`);
    check(`${tag} ${who} no page errors ` + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

ITEMS[9] = async ({ browser, w, h, scheme, A }) => {
  const tag = `9-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const body = p.locator('[data-record-id="c-scattered"] > .rbody > .body');
  await body.scrollIntoViewIfNeeded(); await body.click();
  await p.locator('[data-record-id="c-scattered"] .au-more').click(); await p.waitForTimeout(150);
  const del = p.locator('[data-record-id="c-scattered"] .au-menu button');
  const st = await del.evaluate((e) => { const c = getComputedStyle(e); return { t: e.textContent, deco: c.textDecorationLine, bg: c.backgroundColor, h: e.getBoundingClientRect().height }; });
  check(`${tag} Delete says what goes, no underline, 44px ${JSON.stringify(st)}`, st.t === "Delete claim" && st.deco === "none" && st.h >= 44);
  await shot(p, `${tag}-author-menu-click`);
  await del.hover(); await p.waitForTimeout(100); await shot(p, `${tag}-author-menu-hover`);
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  await p.keyboard.press("Enter"); await p.waitForTimeout(150);
  const ring = await del.evaluate((e) => getComputedStyle(e).outlineStyle + " " + getComputedStyle(e).outlineWidth);
  check(`${tag} keyboard focus shows the ring (${ring})`, /solid 2px/.test(ring));
  await p.mouse.move(0, 0); await shot(p, `${tag}-author-menu-keyboard`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

ITEMS[10] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `10-${w}-${scheme}`;
  for (const [port, who] of [[A, "author"], [R, "reader"]]) {
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    const para = p.locator('[data-record-id="c-scattered"] > .rbody > .body p').first();
    await para.scrollIntoViewIfNeeded();
    const b = await para.boundingBox();
    await p.mouse.move(b.x + 2, b.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 160, b.y + 10, { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(400);
    const pop = p.locator("#ask-pop");
    const vis = await pop.isVisible();
    const slots = vis ? await pop.locator(".slots button:visible").allInnerTexts() : [];
    check(`${tag} ${who} selection row shows, no Ask ${JSON.stringify(slots)}`, vis && slots.length > 0 && !slots.includes("Ask") && slots.includes("Comment"));
    await shot(p, `${tag}-${who}-selection-row`);
    if (vis) {
      await pop.locator('.slots button[data-slot="comment"]').click(); await p.waitForTimeout(200);
      if (await p.locator("#ask-name").isVisible()) { await p.locator("#ask-name").fill("Mara"); await p.locator("#ask-who .go").click(); await p.waitForTimeout(200); }
      await p.locator("#ask-text").fill("Is this measured?"); await p.locator("#ask-text").dispatchEvent("input"); await p.waitForTimeout(100);
      check(`${tag} ${who} "?" ticks I need an answer`, await p.locator("#ask-needs").isChecked());
      await shot(p, `${tag}-${who}-question-comment`);
    }
    check(`${tag} ${who} no page errors ` + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

async function approveAll(p) {
  await p.locator("#more-btn").click(); await p.waitForTimeout(200);
  await p.locator("#mi-signoff").click(); await p.waitForTimeout(400);
  await p.locator("#so-all").click(); await p.waitForTimeout(1200);
}
ITEMS[11] = async ({ browser, w, h, scheme, A, file, startServer }) => {
  const tag = `11-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  await approveAll(p);
  await p.reload(); await p.waitForTimeout(600);
  const stamps = await p.evaluate(() => [...document.querySelectorAll("#doc *")].filter((e) => e.children.length === 0 && /Approved by/.test(e.textContent) && e.getClientRects().length).map((e) => e.className));
  check(`${tag} author: no visible per-record stamp ${JSON.stringify(stamps)}`, stamps.length <= 1);
  await shot(p, `${tag}-author-after-approve-all`);
  const body = p.locator('[data-record-id="c-scattered"] > .rbody > .body');
  await body.scrollIntoViewIfNeeded(); await body.click();
  await p.locator('[data-record-id="c-scattered"] .au-more').click(); await p.waitForTimeout(150);
  const line = p.locator('[data-record-id="c-scattered"] .au-menu .au-appr');
  check(`${tag} the ... menu says who approved`, (await line.count()) === 1 && /^Approved by .+, \d{1,2} [A-Z][a-z]{2} \d{4}$/.test(await line.innerText()));
  await shot(p, `${tag}-author-menu-approver`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
  const rs = await startServer({ file, port: 4892 });
  const r = await page(browser, w, h, scheme, 4892);
  const rstamps = await r.p.evaluate(() => ({ fold: document.querySelectorAll(".appr-d").length, vis: [...document.querySelectorAll("#doc *")].filter((e) => e.children.length === 0 && /Approved by/.test(e.textContent) && e.getClientRects().length).length }));
  check(`${tag} reader: no Approval fold, stamp said once at most ${JSON.stringify(rstamps)}`, rstamps.fold === 0 && rstamps.vis <= 1);
  await r.p.locator('[data-record-id="c-scattered"]').scrollIntoViewIfNeeded(); await shot(r.p, `${tag}-reader-approved`);
  await r.ctx.close(); rs.close();
};

ITEMS[12] = async ({ browser, w, h, scheme, A }) => {
  const tag = `12-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  await approveAll(p);
  await p.waitForTimeout(2500);
  const menuRows = async () => { await p.locator("#more-btn").click(); await p.waitForTimeout(400); const t = await p.locator("#more-pop").innerText(); return t; };
  let t = await menuRows();
  check(`${tag} right after Approve all the Menu has no 'to review' (${JSON.stringify(t.match(/\d+ to review/))})`, !/to review/.test(t));
  await shot(p, `${tag}-author-menu-after-approve-all`);
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  // The author edits an approved record: it goes back to pending, and is not 'to review' either.
  const n = p.locator('[data-record-id="n-artifact"] > .rbody > .body');
  await n.scrollIntoViewIfNeeded(); await n.click();
  await p.locator('[data-record-id="n-artifact"] textarea').press("End"); await p.keyboard.type(" Own edit.");
  await p.locator("h1").first().click(); await p.waitForTimeout(900);
  if (await p.locator('[data-record-id="n-artifact"] .au-wdiff').count()) { await p.keyboard.press("Enter"); await p.waitForTimeout(900); }
  await p.waitForTimeout(2500);
  t = await menuRows();
  check(`${tag} after the author's own edit of an approved record: still no 'to review' (${JSON.stringify(t.match(/\d+ to review/))}), and it is in the approved count (${JSON.stringify(t.match(/\d+ of \d+ approved/))})`, !/to review/.test(t) && /\d+ of \d+ approved/.test(t));
  await shot(p, `${tag}-author-menu-after-own-edit`);
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

ITEMS[13] = async ({ browser, w, h, scheme, A, R }) => {
  const tag = `13-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const sec = p.locator(".doc-section").first(), h2 = sec.locator(":scope > .sec-head > h2");
  await h2.scrollIntoViewIfNeeded();
  const geo = () => h2.evaluate((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { x: Math.round(r.x), y: Math.round(r.y), fs: c.fontSize, ff: c.fontFamily, bw: c.borderTopWidth, bg: c.backgroundColor }; });
  const before = await geo();
  await h2.click(); await p.waitForTimeout(200);
  const during = await geo();
  check(`${tag} the heading is the field: same spot, size and face ${JSON.stringify([before, during])}`, before.x === during.x && Math.abs(before.y - during.y) <= 1 && before.fs === during.fs && before.ff === during.ff && during.bw === "0px");
  check(`${tag} no box, input or Save/Cancel`, (await sec.locator("input, .au-ren button").count()) === 0 && (await h2.getAttribute("contenteditable")) === "plaintext-only");
  check(`${tag} focus is in the heading`, await h2.evaluate((e) => document.activeElement === e));
  await shot(p, `${tag}-author-rename-editing`);
  await p.keyboard.type("The problem we solve");
  await shot(p, `${tag}-author-rename-typed`);
  const y0 = await p.evaluate(() => scrollY);
  await p.keyboard.press("Enter"); await p.waitForTimeout(1200);
  const y1 = await p.evaluate(() => scrollY);
  check(`${tag} the page does not move on save (${y0} -> ${y1}) and focus is back on the heading`, Math.abs(y1 - y0) <= 2 && await p.evaluate(() => document.activeElement && document.activeElement.matches(".sec-head > h2")));
  const h2b = p.locator(".doc-section").first().locator(":scope > .sec-head > h2");
  check(`${tag} Enter saved the new title`, (await h2b.innerText()).trim() === "The problem we solve" && !(await h2b.getAttribute("contenteditable")));
  await shot(p, `${tag}-author-rename-saved`);
  await h2b.click(); await p.waitForTimeout(150);
  check(`${tag} the renamed heading can be renamed again`, (await h2b.getAttribute("contenteditable")) === "plaintext-only");
  await p.keyboard.type("Throwaway"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  check(`${tag} Esc put the title back`, (await h2b.innerText()).trim() === "The problem we solve" && !(await h2b.getAttribute("contenteditable")));
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
  const r = await page(browser, w, h, scheme, R);
  check(`${tag} reader: heading is not editable`, (await r.p.locator("[contenteditable]").count()) === 0);
  await r.p.locator(".doc-section").first().scrollIntoViewIfNeeded(); await shot(r.p, `${tag}-reader-heading`);
  await r.ctx.close();
};

function seedResolved(file) {
  const fs = require("fs"), path = require("path");
  const dir = path.join(path.dirname(file), "reviews"); fs.mkdirSync(dir, { recursive: true });
  const doc = path.basename(file), y = new Date().getFullYear();
  const one = (id, rec, o) => fs.writeFileSync(path.join(dir, id + ".json"), JSON.stringify({ id, doc, created: `${y}-12-09T10:00:00.000Z`, kind: "comment", reader: "Mara", anchor: { recordId: rec, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" }, ...o }));
  one("ask-20261209T100000-aa0001", "c-scattered", { text: "Is Slack really where most decisions happen, or is that our team only?", status: "resolved", resolved_by: "Sam", resolved_on: `${y}-12-11T09:00:00.000Z`, replies: [{ ts: `${y}-12-10T09:00:00.000Z`, by: "Sam", text: "Three teams said the same in the interviews." }] });
  one("ask-20261209T100000-aa0002", "n-artifact", { text: "Can we link the artifact examples here?", status: "pending" });
}
ITEMS[14] = async ({ browser, w, h, scheme, A, R, file, rfile }) => {
  const tag = `14-${w}-${scheme}`;
  seedResolved(file); seedResolved(rfile);
  for (const [port, who] of [[A, "author"], [R, "reader"]]) {
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.waitForTimeout(600);
    const card = p.locator("#q-ask-20261209T100000-aa0001");
    await card.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    const closed = (await card.locator(".q-tg").innerText()).replace(/\s+/g, " ").trim();
    check(`${tag} ${who}: the resolved thread is one line ${JSON.stringify(closed)}`, closed === "✓ Resolved by Sam, 11 Dec" && !(await card.locator(".qtext").isVisible()));
    await shot(p, `${tag}-${who}-resolved-folded`);
    await card.locator(".q-tg").click(); await p.waitForTimeout(300);
    check(`${tag} ${who}: a click opens the thread`, (await card.getAttribute("data-open")) === "1" && (await card.locator(".qtext").isVisible()) && (await card.locator(".qreply").isVisible()) && !(await card.locator(".q-res").isVisible()));
    await shot(p, `${tag}-${who}-resolved-open`);
    if (who === "author") {
      const open = p.locator("#q-ask-20261209T100000-aa0002");
      await open.scrollIntoViewIfNeeded();
      if ((await open.getAttribute("data-open")) !== "1") { await open.locator(".q-tg").click(); await p.waitForTimeout(200); }
      await open.locator(".q-resolve").click(); await p.waitForTimeout(1200);
      const o2 = p.locator("#q-ask-20261209T100000-aa0002");
      if ((await o2.getAttribute("data-open")) === "1") { await o2.locator(".q-tg").click(); await p.waitForTimeout(200); }
      const t2 = (await o2.locator(".q-tg").innerText()).replace(/\s+/g, " ").trim();
      check(`${tag} author: resolved from the page folds to ${JSON.stringify(t2)}`, /^✓ Resolved \d{1,2} [A-Z][a-z]{2}$/.test(t2));
      await shot(p, `${tag}-author-resolved-from-page`);
    }
    check(`${tag} ${who} no page errors ${JSON.stringify(errs)}`, errs.length === 0);
    await ctx.close();
  }
};

ITEMS[15] = async ({ browser, w, h, scheme, A }) => {
  const tag = `15-${w}-${scheme}`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const rec = p.locator('[data-record-id="c-scattered"]');
  const body = rec.locator(":scope > .rbody > .body");
  await body.scrollIntoViewIfNeeded(); await body.click(); await p.waitForTimeout(200);
  await rec.locator(".au-more").click(); await p.waitForTimeout(150);
  await rec.locator(".au-menu button").last().click(); await p.waitForTimeout(1200);
  const said = rec.locator(".au-refused");
  const t = (await said.innerText()).replace(/\s+/g, " ").trim();
  check(`${tag} refusal in plain words ${JSON.stringify(t)}`, t === "This claim has 1 source. Delete with its sources" && (await rec.locator(".au-err").count()) === 0 && !/e-scattered/.test(t));
  const red = await said.evaluate((e) => { const c = getComputedStyle(e); return c.backgroundColor + "|" + c.borderTopWidth; });
  check(`${tag} no red box (${red})`, /rgba\(0, 0, 0, 0\)|transparent/.test(red) && red.endsWith("|0px"));
  await shot(p, `${tag}-author-delete-refused`);
  await said.locator("button.au-delall").click(); await p.waitForTimeout(1500);
  check(`${tag} the claim and its source are gone`, (await p.locator('[data-record-id="c-scattered"], [data-record-id="e-scattered"]').count()) === 0);
  const toast = (await p.locator(".au-undo").innerText()).replace(/\s+/g, " ").trim();
  check(`${tag} one toast with Undo ${JSON.stringify(toast)}`, /^Claim and its sources deleted\. Undo$/.test(toast));
  await shot(p, `${tag}-author-deleted-with-sources`);
  await p.locator('.au-undo [data-au="undo"]').click(); await p.waitForTimeout(1500);
  check(`${tag} one Undo brings both back`, (await p.locator('[data-record-id="c-scattered"]').count()) === 1 && (await p.locator('[data-record-id="e-scattered"]').count()) === 1);
  await shot(p, `${tag}-author-undone`);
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
      try { await ITEMS[it]({ browser, w, h, scheme, A: 4890, R: 4891, file: a.file, rfile: r.file, startServer }); }
      catch (e) { check(`item ${it} ${w} ${scheme} threw ${String(e).slice(0, 300)}`, false); }
      a.server.close(); r.server.close();
    }
  }
  await browser.close();
  console.log(bad ? `${bad} FAIL` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
