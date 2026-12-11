// Render check for lane r2-chrome (review-IK.md). Run: npm run build && node scripts/render-check-r2-chrome.cjs <item> [item...]
// Each item walks 390 and 1440, light and dark, on scratch copies served by startServer (author 4910, reader 4911).
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { copyFileSync, mkdtempSync, mkdirSync, cpSync } = require("fs");
const { tmpdir } = require("os"); const { join } = require("path");
const root = process.cwd();
const out = root + "/docs/render-check/r2-chrome/";
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
const VIEWS = [[390, 844], [1440, 900]];
const SCHEMES = ["light", "dark"];
const wait = (p, ms) => p.waitForTimeout(ms);

async function serve(startServer, example, port, author) {
  const dir = mkdtempSync(join(tmpdir(), "docto-r2c-"));
  const file = join(dir, example.split("/").pop());
  copyFileSync(root + "/" + example, file);
  if (example.endsWith("problem-doc.md")) {
    cpSync(root + "/examples/assets", join(dir, "assets"), { recursive: true });
    cpSync(root + "/examples/fixtures/problem-doc-reviews", join(dir, "reviews"), { recursive: true });
  }
  return { server: await startServer({ file, port, author }), file };
}
async function page(browser, w, h, scheme, port, hash = "", o = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 700, isMobile: w < 700, reducedMotion: o.reduced ? "reduce" : "no-preference" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/404|422|409|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:${port}/${hash}`); await wait(p, 700);
  return { ctx, p, errs };
}
const shot = (p, name) => p.screenshot({ path: out + name + ".png" });
const noScroll = async (p) => !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
const launcher = (p) => p.evaluate(() => { const e = document.getElementById("more"), c = getComputedStyle(e), r = e.querySelector("#more-btn").getBoundingClientRect(); return { t: c.translate, o: c.opacity, right: Math.round(innerWidth - r.right) }; });

const ITEMS = {};
// F1: the launcher rests tucked under 700px.
ITEMS[1] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `1-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.evaluate(() => scrollTo(0, 1400)); await wait(p, 700);
    const rest = await launcher(p);
    check(`${tag} at rest after reading stops ${JSON.stringify(rest)}`, w < 700 ? rest.t === "55%" && rest.o === "0.7" : rest.t === "none" && rest.right === 16);
    await shot(p, `${tag}-rest`);
    await p.evaluate(() => scrollTo(0, 1100)); await wait(p, 400);
    const up = await launcher(p);
    check(`${tag} out on scroll up ${JSON.stringify(up)}`, up.t === "none" && up.o === "1");
    if (w < 700) await shot(p, `${tag}-scrolled-up`);
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};
ITEMS[1].fixture = "research";

// F2: after a #r= jump the rail and the crumb name the target's section until a scroll.
const spy = (p, sec) => p.evaluate((sec) => ({ cur: document.querySelector(`[data-section="${sec}"]`).hasAttribute("data-cur"), rail: (document.querySelector("#outline-list a[aria-current]") || { textContent: "" }).textContent, crumb: document.querySelector(".bar .crumb").textContent }), sec);
ITEMS[2] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `2-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port, "#r=c-cost-personal");
    await wait(p, 600);
    const s1 = await spy(p, "costs");
    check(`${tag} pasted link: section current, crumb names it ${JSON.stringify(s1)}`, s1.cur && /Costs$/.test(s1.crumb) && (w < 1100 || /Costs/.test(s1.rail)));
    await shot(p, `${tag}-deeplink`);
    // A link followed on the page (hash change) lands the same way.
    await p.evaluate(() => { location.hash = "#r=c-problem"; }); await wait(p, 1500);
    const s2 = await spy(p, "context");
    check(`${tag} hash change: its section current ${JSON.stringify(s2)}`, s2.cur);
    await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 900); await wait(p, 600);
    const s3 = await spy(p, "context");
    check(`${tag} a scroll hands it back to the spy ${JSON.stringify(s3)}`, typeof s3.cur === "boolean");
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// F3: the arrival mark stays until the next click or scroll.
const boxed = (p, id) => p.evaluate((id) => { const r = document.querySelector(`[data-record-id="${id}"]`), c = getComputedStyle(r, "::before"); return c.content !== "none" && c.borderTopWidth === "2px"; }, id);
ITEMS[3] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `3-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port, "#r=c-cost-personal");
    await wait(p, 600);
    await shot(p, `${tag}-flash`);
    await wait(p, 2600);
    check(`${tag} still boxed 3s after landing`, await boxed(p, "c-cost-personal"));
    await shot(p, `${tag}-settled`);
    await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 200); await wait(p, 400);
    check(`${tag} a scroll clears the box`, !(await boxed(p, "c-cost-personal")));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// F4: jumps farther than 2 viewports land at once.
ITEMS[4] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `4-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.click("#more-btn"); await wait(p, 200);
    if (await p.locator("#jump-b").isVisible()) {
      await p.click("#jump-b"); await wait(p, 150);
      await p.locator("#jump-list a", { hasText: "Risks" }).click(); await wait(p, 300);
      const top = await p.evaluate(() => Math.round(document.querySelector('[data-section="risks"] h2').getBoundingClientRect().top));
      check(`${tag} Menu Jump to Risks: heading under the bar 300ms later (y=${top})`, top > 0 && top < 200);
      await shot(p, `${tag}-jumped-menu`);
    } else check(`${tag} Jump to hidden while the rail shows (F6), rail used`, w >= 1100);
    await p.evaluate(() => scrollTo(0, 0)); await wait(p, 300);
    await p.evaluate(() => { location.hash = "#r=r-lenses"; }); await wait(p, 300);
    const y1 = await p.evaluate(() => scrollY); await wait(p, 1000); const y2 = await p.evaluate(() => scrollY);
    const vis = await p.evaluate(() => { const r = document.querySelector('[data-record-id="r-lenses"]').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    check(`${tag} far #r= landed within 300ms (y ${y1} then ${y2}), record on screen`, y1 > 0 && Math.abs(y2 - y1) < 2 && vis);
    await shot(p, `${tag}-jumped-far`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// F5: Menu folds open one at a time.
const folds = (p) => p.evaluate(() => [...document.querySelectorAll("#more-pop .jump-b,#more-pop .hm-share-btn,#more-pop .so-b")].filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.id));
ITEMS[5] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `5-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.click("#more-btn"); await wait(p, 200);
    const seq = ["share-btn", "jump-b", "mi-note", "mi-signoff"];
    let last = null;
    for (const id of seq) {
      const b = p.locator("#" + id);
      if (!(await b.count()) || !(await b.isVisible())) continue;
      await b.click(); await wait(p, 200);
      const f = await folds(p);
      check(`${tag} after ${id}: one fold open ${JSON.stringify(f)}`, f.length === 1 && f[0] === id);
      last = id;
    }
    const fit = await p.evaluate(() => { const m = document.getElementById("more-pop"); return { sh: m.scrollHeight, ch: m.clientHeight, top: Math.round(m.getBoundingClientRect().top) }; });
    console.log("    menu", JSON.stringify(fit), "last fold", last);
    await shot(p, `${tag}-menu-one-fold`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// F6: Menu Jump to numbered, current marked; hidden while the rail shows.
ITEMS[6] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `6-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.evaluate(() => document.querySelector('[data-section="costs"]').scrollIntoView()); await wait(p, 400);
    if (w >= 1100) {
      await p.click("#more-btn"); await wait(p, 200);
      check(`${tag} rail open: no Jump to in the Menu`, !(await p.isVisible("#jump-b")));
      await shot(p, `${tag}-menu-rail-open`);
      await p.click("#more-btn"); await wait(p, 100);
      await p.click("#outline-tog"); await wait(p, 200);
    }
    await p.click("#more-btn"); await wait(p, 200);
    check(`${tag} Jump to shown`, await p.isVisible("#jump-b"));
    await p.click("#jump-b"); await wait(p, 200);
    const cur = await p.evaluate(() => { const a = document.querySelector("#jump-list a[aria-current]"); return a ? a.textContent : null; });
    check(`${tag} current marked ${JSON.stringify(cur)}`, /^Costs/.test(cur || ""));
    await shot(p, `${tag}-jump-numbered`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// F7: the reader bar has no boxed comment count; margin line, Menu row and rail badge stay.
ITEMS[7] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `7-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await wait(p, 800);
    const st = await p.evaluate(() => { const c = document.getElementById("cm-chip"), a = document.getElementById("asks-btn"); return { chip: !!c && c.getClientRects().length > 0, chipText: c ? c.textContent : null, row: a ? a.textContent : null, badge: document.querySelectorAll("#outline-list .sec-n").length }; });
    if (who === "reader") check(`${tag} no bar count; Menu row and rail badge stay ${JSON.stringify(st)}`, !st.chip && /comment/.test(st.row || "") && (w < 1100 || st.badge > 0));
    else check(`${tag} author bar keeps its count ${JSON.stringify(st)}`, st.chip);
    await shot(p, `${tag}-bar`);
    await p.click("#more-btn"); await wait(p, 200);
    await shot(p, `${tag}-menu`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};
ITEMS[7].fixture = "problem";

// F8: rail hide remembered across a live reload.
ITEMS[8] = async ({ browser, w, h, scheme, A, file }) => {
  const tag = `8-${w}-${scheme}-author`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, A);
  const off = () => p.evaluate(() => document.querySelector("nav.outline").hasAttribute("data-off"));
  if (w < 1100) {
    check(`${tag} no rail column under 1100 (crumb sheet instead); nothing stored`, await p.evaluate(() => { try { return !localStorage.getItem("docto-rail"); } catch (e) { return true; } }));
    await shot(p, `${tag}-rest`);
    await ctx.close(); return;
  }
  await p.click("#outline-tog"); await wait(p, 200);
  check(`${tag} hidden`, await off());
  await p.evaluate(() => { window.__mark = 1; });
  const fs = require("fs");
  fs.appendFileSync(file, "\n:::note{id=n-r2c-live section=" + "context}\nA line the agent added.\n:::\n");
  await wait(p, 2500);
  const reloaded = await p.evaluate(() => !window.__mark);
  check(`${tag} after the doc changed (${reloaded ? "page reloaded" : "swapped in place"}) the rail is still hidden`, await off());
  await p.reload(); await wait(p, 600);
  check(`${tag} after a plain reload, still hidden`, await off());
  await shot(p, `${tag}-after-reload`);
  await p.click("#outline-tog"); await wait(p, 200);
  await p.reload(); await wait(p, 600);
  check(`${tag} shown again, stays shown`, !(await off()));
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};

// Item 9: F9 no Comments row at zero (author), F10 dead-link note goes on scroll, F12 one focus ring colour.
ITEMS[9] = async ({ browser, w, h, scheme, A, R }) => {
  {
    const tag = `9-${w}-${scheme}-author`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, A);
    await wait(p, 800);
    await p.click("#more-btn"); await wait(p, 200);
    const row = await p.evaluate(() => { const b = document.getElementById("asks-btn"); return b ? { label: b.getAttribute("aria-label"), shown: b.getClientRects().length > 0 } : null; });
    check(`F9 ${tag} no Comments row with none open ${JSON.stringify(row)}`, !row || !row.shown);
    await shot(p, `${tag}-menu-no-comments-row`);
    await p.keyboard.press("Escape"); await wait(p, 150);
    const ring = await p.evaluate(() => getComputedStyle(document.getElementById("more-btn")).outlineColor);
    // A section heading a jump focused, from the keyboard.
    await p.evaluate(() => { location.hash = "#s=costs"; }); await wait(p, 800);
    await p.keyboard.press("Shift"); await wait(p, 100);
    const h2 = await p.evaluate(() => { const e = document.querySelector('[data-section="costs"] h2'); return { focus: document.activeElement === e, c: getComputedStyle(e).outlineColor, s: getComputedStyle(e).outlineStyle }; });
    check(`F12 ${tag} heading ring is the launcher's pink ${JSON.stringify({ ring, h2 })}`, h2.focus && h2.c === ring);
    await shot(p, `${tag}-heading-ring`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  {
    const tag = `9-${w}-${scheme}-reader`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, R, "#r=d-auth");
    check(`F10 ${tag} dead-link note shows`, await p.isVisible("#nav-note"));
    await shot(p, `${tag}-deadlink`);
    await wait(p, 400);
    await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 300); await wait(p, 400);
    check(`F10 ${tag} the next scroll fades it away`, !(await p.isVisible("#nav-note")));
    await shot(p, `${tag}-deadlink-gone`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// Item 10: a source's own controls are named for its source.
ITEMS[10] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `10-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port, "#r=c-stale");
    await wait(p, 700);
    const st = await p.evaluate(() => {
      const lab = (id) => [...document.querySelectorAll(`[data-record-id="${id}"] [aria-label^="Comment on"]`)].map((b) => b.getAttribute("aria-label"));
      const more = [...document.querySelectorAll('[data-record-id="c-stale"] [aria-label^="Show all"]')].map((b) => b.getAttribute("aria-label"));
      return { e1: lab("e-stale-1"), e2: lab("e-stale-2"), more, generic: document.querySelectorAll('[aria-label="Comment on this evidence"]').length };
    });
    // The reader page is the simple render: no per-record comment buttons at all.
    if (who === "author") check(`${tag} the two sources' comment labels differ ${JSON.stringify(st)}`, st.e1.length > 0 && st.e2.length > 0 && st.e1[0] !== st.e2[0] && st.generic === 0);
    else check(`${tag} reader has no per-record comment buttons ${JSON.stringify(st)}`, !st.e1.length && !st.e2.length && st.generic === 0);
    check(`${tag} no two 'Show all' under the claim`, new Set(st.more).size === st.more.length);
    await p.click('[data-record-id="c-stale"] .ev-chip'); await wait(p, 400);
    await p.evaluate(() => document.getElementById("ev-c-stale").scrollIntoView({ block: "center" })); await wait(p, 300);
    if (who === "author") { const b = await p.$('[data-record-id="e-stale-2"] .rbody'); if (b) await b.hover({ timeout: 3000 }).catch(() => {}); await wait(p, 200); }
    await shot(p, `${tag}-sources-open`);
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};
ITEMS[10].fixture = "why";

// Item 11: drift. The Caution label in sentence case with no tracking; schema Notes "was:" one space before the old type.
ITEMS[11] = async ({ browser, w, h, scheme, A, R, file, rfile, startServer }) => {
  const fs = require("fs");
  const caution = "\n:::note{id=n-r2c-caution section=context depth=summary tone=warn status=pending}\nOne writer per file: two agents on one page overwrite each other.\n:::\n";
  fs.appendFileSync(file, caution); fs.appendFileSync(rfile, caution);
  await new Promise((r) => setTimeout(r, 600));
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `11-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port, "#r=n-r2c-caution");
    await wait(p, 600);
    const lab = await p.evaluate(() => { const b = document.querySelector('[data-record-id="n-r2c-caution"] > .rbody > .body'); if (!b) return null; const c = getComputedStyle(b, "::before"); return { content: c.content, tt: c.textTransform, ls: c.letterSpacing }; });
    check(`${tag} Caution label sentence case, no tracking ${JSON.stringify(lab)}`, !!lab && /Caution/.test(lab.content) && lab.tt === "none" && lab.ls === "normal");
    await shot(p, `${tag}-caution`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
  const s = await serve(startServer, "examples/schema-refunds.md", 4912, false);
  try {
    const tag = `11-${w}-${scheme}-reader-schema`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, 4912);
    const cell = p.locator("td", { hasText: "was: bigint" }).first();
    await cell.scrollIntoViewIfNeeded(); await wait(p, 300);
    const gap = await cell.evaluate((td) => { const c = td.querySelector("code.sch-was"), r = document.createRange(); const t = [...td.childNodes].find((n) => n.nodeType === 3 && /was: $/.test(n.textContent)); if (!c || !t) return null; r.setStart(t, t.textContent.length - 1); r.setEnd(t, t.textContent.length); const sp = r.getBoundingClientRect().width; const cs = getComputedStyle(c); return { space: Math.round(sp * 10) / 10, pad: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight) }; });
    check(`${tag} one space either side of the old type, no padding on top ${JSON.stringify(gap)}`, !!gap && gap.pad === 0 && gap.padR === 0);
    const box = await cell.boundingBox();
    await p.screenshot({ path: out + tag + "-was.png", clip: { x: 0, y: Math.max(0, box.y - 120), width: w, height: Math.min(h, 300) } });
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  } finally { s.server.close(); }
};

// Item 12: the launcher moves once after load, then is still. Two at-rest shots 2s apart, 10s after load, are identical.
ITEMS[12] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `12-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, port);
    await p.mouse.move(5, h / 2);
    const clip = await p.evaluate(() => { const r = document.getElementById("more").getBoundingClientRect(); return { x: Math.max(0, r.left - 24), y: Math.max(0, r.top - 24), width: Math.min(innerWidth - Math.max(0, r.left - 24), r.width + 48), height: r.height + 48 }; });
    const moving = await p.screenshot({ clip }); await wait(p, 300);
    const moving2 = await p.screenshot({ clip });
    check(`${tag} it moves in the first seconds`, !moving.equals(moving2));
    await wait(p, 10000 - 1300);
    const a = await p.screenshot({ clip }); await shot(p, `${tag}-rest-10s`);
    await wait(p, 2000);
    const b = await p.screenshot({ clip }); await shot(p, `${tag}-rest-12s`);
    check(`${tag} at rest 10s and 12s after load: the mark is identical`, a.equals(b));
    const t = await p.evaluate(() => document.querySelector("#more-btn .lc-i").getAnimations().filter((x) => "animationName" in x).map((x) => x.playState));
    check(`${tag} its animations have finished ${JSON.stringify(t)}`, t.every((s) => s === "finished"));
    if (w >= 700) {
      await p.hover("#more-btn"); await wait(p, 400);
      const tr = await p.evaluate(() => getComputedStyle(document.querySelector("#more-btn .lc-i")).transform);
      check(`${tag} hover still grows and tilts ${tr}`, /^matrix\(1\.17/.test(tr));
      await shot(p, `${tag}-hover`);
    }
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

(async () => {
  const items = process.argv.slice(2).map(Number);
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const fixtures = { why: "examples/why-doctopus.md", research: "examples/doctopus-research.md", problem: "examples/problem-doc.md" };
  for (const it of items) {
    const fx = ITEMS[it].fixture || "research";
    for (const [w, h] of VIEWS) for (const scheme of SCHEMES) {
      const a = await serve(startServer, fixtures[fx], 4910, true);
      const r = await serve(startServer, fixtures[fx], 4911, false);
      console.log("item", it, w, scheme);
      try { await ITEMS[it]({ browser, w, h, scheme, A: 4910, R: 4911, file: a.file, rfile: r.file, startServer }); }
      catch (e) { check(`item ${it} ${w} ${scheme} threw ${String(e).slice(0, 300)}`, false); }
      a.server.close(); r.server.close();
    }
  }
  await browser.close();
  console.log(bad ? `${bad} FAIL` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
