// Render check for the wave B fixes: the selection toolbar, the asks panel, the Jump to menu between 700 and 860 wide,
// and the built file with no server. Run: npm run build && node scripts/render-check-waveb.cjs
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { STORAGE_PREFIX } = await import(root + "/dist/brand.js");
  const { copyFileSync, mkdtempSync, rmSync } = require("fs");
  const { execFileSync } = require("child_process");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-wb-"));
  copyFileSync(root + "/examples/doctopus-research.md", dir + "/doc.md");
  const server = await startServer({ file: dir + "/doc.md", port: 4796, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  const SHOTS = new Set(["toolbar-1440-light", "touch-390-light", "touch-320-dark", "asks-1440-dark", "asks-390-light", "jump-760-light", "standalone-1440-light", "standalone-390-dark"]);
  let bad = 0;
  const check = (what, ok, detail) => { if (!ok) { bad++; console.log("FAIL", what, detail === undefined ? "" : JSON.stringify(detail)); } };
  const shot = async (page, name) => { if (SHOTS.has(name)) await page.screenshot({ path: `${out}waveb-${name}.png` }); };
  const open = async (w, h, scheme, url, touch) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addInitScript((k) => { try { localStorage.setItem(k, "Priya"); } catch (e) {} }, `${STORAGE_PREFIX}-name`);
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|ERR_/.test(m.text()) && errs.push(m.text()));
    await page.goto(url); await page.waitForTimeout(500);
    return { ctx, page, errs };
  };
  const select = (page) => page.evaluate(() => {
    const p = document.querySelector(".rec .body p"); p.scrollIntoView({ block: "center" });
    const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
    const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, Math.min(30, t.length));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  // What the toolbar looks like: every label on one line, inside the viewport, clear of the selected words.
  const toolbar = (page) => page.evaluate(() => {
    const pop = document.getElementById("ask-pop"), b = pop.getBoundingClientRect();
    const sel = getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : null;
    const labels = [...pop.querySelectorAll(".slots button")].map(x => { const r = document.createRange(); r.selectNodeContents(x); const tops = new Set([...r.getClientRects()].map(c => Math.round(c.top))); return { t: x.textContent, lines: tops.size, name: x.getAttribute("aria-label"), off: x.disabled }; });
    return { hidden: pop.hidden, box: [b.left, b.top, b.right, b.bottom].map(Math.round), inside: b.left >= 0 && b.top >= 0 && b.right <= document.documentElement.clientWidth && b.bottom <= innerHeight,
      covers: sel ? !(b.bottom <= sel.top || b.top >= sel.bottom || b.right <= sel.left || b.left >= sel.right) : null, labels, hint: document.getElementById("ask-hint").hidden ? "" : document.getElementById("ask-hint").textContent };
  });

  // 1. The selection toolbar, served.
  for (const [w, h] of [[390, 844], [700, 800], [1100, 800], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    rmSync(dir + "/reviews", { recursive: true, force: true });
    const { ctx, page, errs } = await open(w, h, scheme, "http://127.0.0.1:4796/");
    const posts = []; page.on("request", r => r.method() !== "GET" && posts.push(r.url()));
    await select(page); await page.waitForTimeout(700);
    const t = await toolbar(page);
    check(`toolbar ${w} ${scheme}: shown, inside the viewport`, !t.hidden && t.inside, t.box);
    check(`toolbar ${w} ${scheme}: does not cover the selection`, t.covers === false, t.box);
    check(`toolbar ${w} ${scheme}: every label on one line`, t.labels.every(l => l.lines === 1), t.labels);
    check(`toolbar ${w} ${scheme}: every action has a name`, t.labels.every(l => l.name && l.name.length > 3), t.labels);
    await shot(page, `toolbar-${w}-${scheme}`);
    // The page's own letters do nothing while focus is on the page.
    await page.keyboard.press("e"); await page.waitForTimeout(200);
    check(`toolbar ${w} ${scheme}: e on the page asks nothing`, posts.length === 0 && await page.evaluate(() => document.getElementById("ask-more").hidden), posts);
    await page.keyboard.press("Tab");
    const inPop = () => page.evaluate(() => document.getElementById("ask-pop").contains(document.activeElement) ? document.activeElement.dataset.slot : "");
    const first = await inPop();
    check(`toolbar ${w} ${scheme}: Tab moves focus into the toolbar`, !!first, first);
    const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2; });
    check(`toolbar ${w} ${scheme}: the focused action has a visible ring`, ring);
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    check(`toolbar ${w} ${scheme}: Tab goes round inside the toolbar and does not close it`, !!(await inPop()) && !(await page.evaluate(() => document.getElementById("ask-pop").hidden)));
    await page.keyboard.press("ArrowRight");
    const second = await inPop();
    await page.keyboard.press("ArrowRight");
    const third = await inPop();
    check(`toolbar ${w} ${scheme}: arrow keys move between actions`, second && third && second !== third, [first, second, third]);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check(`toolbar ${w} ${scheme}: Escape closes it`, await page.evaluate(() => document.getElementById("ask-pop").hidden));
    check(`toolbar ${w} ${scheme}: no horizontal scroll, no errors`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errs.length, errs);
    await ctx.close();
  }

  // 1b. On a phone (a touch screen, pointer: coarse) the toolbar is a bar along the bottom: it must fit the screen.
  for (const [w, h] of [[390, 844], [320, 640]]) for (const scheme of ["light", "dark"]) {
    const { ctx, page, errs } = await open(w, h, scheme, "http://127.0.0.1:4796/", true);
    check(`touch ${w} ${scheme}: the context is a coarse pointer`, await page.evaluate(() => matchMedia("(pointer:coarse)").matches));
    await select(page); await page.waitForTimeout(700);
    const t = await toolbar(page);
    const btns = await page.evaluate(() => [...document.querySelectorAll("#ask-pop .slots button")].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.height)]; }));
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    check(`touch ${w} ${scheme}: the toolbar is inside the viewport`, !t.hidden && t.inside && t.box[0] >= 0 && t.box[2] <= vw, t.box);
    check(`touch ${w} ${scheme}: every action is inside the viewport, 44px or taller`, btns.length === 5 && btns.every(b => b[0] >= 0 && b[1] <= vw && b[2] >= 44), btns);
    check(`touch ${w} ${scheme}: every label on one line`, t.labels.every(l => l.lines === 1), t.labels);
    check(`touch ${w} ${scheme}: does not cover the selection`, t.covers === false, t.box);
    await shot(page, `touch-${w}-${scheme}`);
    await page.locator('button[data-slot="comment"]').tap(); await page.waitForTimeout(200);
    const f = await page.evaluate(() => { const b = document.getElementById("ask-pop").getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), document.documentElement.clientWidth]; });
    check(`touch ${w} ${scheme}: the comment box fits too`, f[0] >= 0 && f[1] <= f[2], f);
    check(`touch ${w} ${scheme}: no horizontal scroll, no errors`, !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) && !errs.length, errs);
    await ctx.close();
  }

  // 2. The asks panel and a thread with author and time.
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    rmSync(dir + "/reviews", { recursive: true, force: true });
    const { ctx, page, errs } = await open(w, h, scheme, "http://127.0.0.1:4796/");
    for (const text of ["Why not keep this per reader instead of per doc?", "Who decided this, and when?"]) {
      await select(page); await page.waitForTimeout(700);
      await page.locator('button[data-slot="comment"]').click();
      await page.fill("#ask-text", text);
      await page.locator("#ask-more .go").click();
      await page.waitForTimeout(500);
    }
    await page.locator(".query .q-reply").first().click();
    await page.fill(".reply-form textarea", "Per doc for now. Per reader needs sign-in, which is out of scope.");
    await page.locator(".reply-form .go").click();
    await page.waitForSelector(".query .qreply", { timeout: 5000 });
    const card = await page.evaluate(() => { const q = document.querySelector(".query"); q.scrollIntoView({ block: "center" }); return { by: q.querySelector(".q-by")?.textContent, when: q.querySelector("time.q-when")?.textContent, replyBy: q.querySelector(".qreply .q-by")?.textContent, replyWhen: q.querySelector(".qreply time")?.textContent }; });
    check(`thread ${w} ${scheme}: comment and reply show who and when`, card.by === "Priya" && /\d{1,2}:\d\d/.test(card.when || "") && card.replyBy === "Priya" && !!card.replyWhen, card);
    await page.waitForTimeout(200);
    await shot(page, `thread-${w}-${scheme}`);
    await page.evaluate(() => scrollTo(0, 0));
    const head = () => page.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(","); }; return { bar: r(".bar"), jump: r("#jump"), theme: r(".tools>.theme-btn") }; });
    const before = await head();
    await page.locator("#asks-btn").click(); await page.waitForTimeout(350);
    const after = await head();
    check(`asks ${w} ${scheme}: opening the list leaves the header as it was`, JSON.stringify(before) === JSON.stringify(after), { before, after });
    const panel = await page.evaluate(() => { const p = document.getElementById("asks-panel"), b = p.getBoundingClientRect(), bar = document.querySelector(".bar").getBoundingClientRect(), list = document.getElementById("asks-list"); const row = p.querySelector(".ai");
      return { hidden: p.hidden, inBar: !!p.closest(".bar"), box: [b.left, b.top, b.right, b.bottom].map(Math.round), vw: document.documentElement.clientWidth, vh: innerHeight, barBottom: Math.round(bar.bottom), scroll: getComputedStyle(list).overflowY, rows: p.querySelectorAll(".ai").length,
        row: row ? { by: row.querySelector(".ai-by")?.textContent, when: row.querySelector("time")?.textContent, status: row.querySelector(".status")?.textContent, quote: (row.querySelector(".ai-quote,.ai-chip,.ai-whole")?.textContent || "").slice(0, 40) } : null }; });
    check(`asks ${w} ${scheme}: the list is a panel outside the header, inside the viewport`, !panel.hidden && !panel.inBar && panel.box[0] >= 0 && panel.box[2] <= panel.vw && panel.box[3] <= panel.vh && panel.rows === 2, panel);
    if (w === 390) check(`asks ${w} ${scheme}: a bottom sheet, full width`, panel.box[0] === 0 && panel.box[2] === panel.vw && panel.box[3] === panel.vh && panel.box[1] > panel.barBottom, panel.box);
    else check(`asks ${w} ${scheme}: on the right side, under the header`, panel.box[2] === panel.vw && panel.box[0] > panel.vw / 2 && panel.box[1] >= panel.barBottom - 1, panel);
    check(`asks ${w} ${scheme}: rows show who, when, where, what and status; the list scrolls`, panel.row && panel.row.by === "Priya" && !!panel.row.when && !!panel.row.status && !!panel.row.quote && /auto|scroll/.test(panel.scroll), panel);
    await shot(page, `asks-${w}-${scheme}`);
    // Right-to-left: the panel is on the other side (it is laid out with logical properties).
    await page.evaluate(() => { document.documentElement.dir = "rtl"; }); await page.waitForTimeout(100);
    const rtl = await page.evaluate(() => { const b = document.getElementById("asks-panel").getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), document.documentElement.clientWidth]; });
    if (w === 1440) check(`asks ${w} ${scheme}: in a right-to-left page the panel is on the left`, rtl[0] === 0 && rtl[1] < rtl[2] / 2, rtl);
    else check(`asks ${w} ${scheme}: in a right-to-left page the sheet is still full width`, rtl[0] === 0 && rtl[1] === rtl[2], rtl);
    await page.evaluate(() => { document.documentElement.dir = "ltr"; });
    await page.keyboard.press("Escape"); await page.waitForTimeout(150);
    check(`asks ${w} ${scheme}: Escape closes it and focus goes back to the button`, await page.evaluate(() => document.getElementById("asks-panel").hidden && document.activeElement.id === "asks-btn"));
    check(`asks ${w} ${scheme}: no horizontal scroll, no errors`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errs.length, errs);
    await ctx.close();
  }

  // 3. The Jump to menu, at the widths where the header wraps.
  for (const w of [390, 700, 760, 860, 1100, 1440]) for (const h of [800, 420, 180]) {
    const { ctx, page, errs } = await open(w, h, "light", "http://127.0.0.1:4796/");
    await page.locator("#jump > summary").click(); await page.waitForTimeout(200);
    const j = await page.evaluate(() => { const p = document.querySelector(".jump-pop"), b = p.getBoundingClientRect(); return { box: [b.left, b.top, b.right, b.bottom].map(Math.round), vw: document.documentElement.clientWidth, vh: innerHeight, links: p.querySelectorAll("a").length, scrolls: p.scrollHeight > p.clientHeight, oy: getComputedStyle(p).overflowY }; });
    check(`jump ${w}x${h}: the menu is on screen`, j.links > 0 && j.box[0] >= 0 && j.box[2] <= j.vw && j.box[1] >= 0 && j.box[3] <= j.vh && (!j.scrolls || j.oy === "auto"), j);
    if (h === 800) await shot(page, `jump-${w}-light`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(100);
    check(`jump ${w}x${h}: Escape closes it`, !(await page.evaluate(() => document.getElementById("jump").open)));
    check(`jump ${w}x${h}: no errors`, !errs.length, errs);
    await ctx.close();
  }

  // 4. The built file, opened from disk with no server.
  execFileSync("node", [root + "/dist/cli.js", "build", dir + "/doc.md", "-o", dir + "/doc.html"]);
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const { ctx, page, errs } = await open(w, h, scheme, "file://" + dir + "/doc.html");
    await select(page); await page.waitForTimeout(700);
    const t = await toolbar(page);
    const q = t.labels.filter(l => !/comment/i.test(l.t));
    check(`standalone ${w} ${scheme}: toolbar shown, inside, clear of the selection, labels on one line`, !t.hidden && t.inside && t.covers === false && t.labels.every(l => l.lines === 1), t);
    check(`standalone ${w} ${scheme}: questions are off with the hint, Comment is on`, q.length >= 3 && q.every(l => l.off) && t.labels.some(l => /comment/i.test(l.t) && !l.off) && /^Questions need docto serve/.test(t.hint), t);
    await shot(page, `standalone-${w}-${scheme}`);
    await page.locator('button[data-slot="comment"]').click();
    await page.fill("#ask-text", "Why not keep this per reader?");
    await page.locator("#ask-more .go").click(); await page.waitForTimeout(300);
    check(`standalone ${w} ${scheme}: the comment is kept on the page as not sent`, await page.evaluate(() => document.querySelector('.query[data-state="local"] .status')?.textContent === "Not sent"));
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator("#asks-btn").click(); await page.waitForTimeout(350);
    const ex = await page.evaluate(() => { const e = document.getElementById("asks-export"), b = e.getBoundingClientRect(); let doc = ""; try { doc = JSON.parse(document.getElementById("asks-export-text").value).doc; } catch (x) {} return { hidden: e.hidden, doc, inside: b.left >= 0 && b.right <= document.documentElement.clientWidth && b.bottom <= innerHeight }; });
    check(`standalone ${w} ${scheme}: the list offers the comments to copy or download, with the doc id`, !ex.hidden && ex.doc === "doc.md" && ex.inside, ex);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), page.locator(".ap-download").click()]);
    check(`standalone ${w} ${scheme}: Download JSON downloads a file`, dl && dl.suggestedFilename() === "doc-comments.json", dl && dl.suggestedFilename());
    check(`standalone ${w} ${scheme}: no horizontal scroll, no errors`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errs.length, errs);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(bad ? `${bad} check(s) failed` : "wave B render check: all passed");
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
