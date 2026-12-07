// Slice 7 render check. Run: npm run build && node scripts/render-check-slice7.cjs [outDir]
// Needs playwright (resolved from node_modules, then the global install) and Chrome (DOCTO_CHROME=<path>, else Playwright's "chrome" channel).
// 1. examples/problem-doc.md served, calm view and author view, at 390 and 1440 (slice7-default-<w>.png, slice7-default-menu-<w>.png, slice7-author-<w>.png).
// 2. A doc WITH saved comments, built to a static file, at 320, 390 and 1440 (slice7-comments-<w>.png): the header must fit
//    (no sideways scroll, "View" on one line, the asks button whole and inside the screen), the menu closes after a choice,
//    and at Summary no lead is cut mid-line (its "Show all" shows whenever text is cut).
// Fails on a page error, sideways scroll, or anything the calm view should not draw.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = process.cwd();
const outDir = process.argv[2] || root + "/docs/render-check";
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright")); }
const launch = () => playwright.chromium.launch(process.env.DOCTO_CHROME ? { executablePath: process.env.DOCTO_CHROME } : { channel: "chrome" });
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };

const DOC = `---
title: Saved comments
sections:
  - id: s
    title: Section
---

:::claim{id=c-one section=s depth=summary status=approved}
We wait twelve seconds for the bank to answer. On busy Saturdays it takes thirty to forty-five. We then tell the customer the payment failed and put the seats back on sale, but the bank finishes the charge anyway, and the customer pays twice when they try again.

A second paragraph that adds more words so the lead is longer than five lines on a phone and has to be cut.
:::

:::claim{id=c-two section=s depth=detail status=approved}
A detail claim.
:::
`;
const review = (n, kind, text) => ({ id: `ask-20261206T19360${n}-aaaaa${n}`, doc: "d.md", created: "2026-12-06T19:36:06.000Z", reader: "Dana", lens: "po", kind, text, status: "pending", anchor: { recordId: "c-one", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await launch();
  let port = 4880;
  for (const author of [false, true]) {
    const server = await startServer({ file: root + "/examples/problem-doc.md", port: port++, answerer: null, author });
    const p = server.address().port;
    for (const w of [390, 1440]) {
      const page = await (await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: "light", reducedMotion: "reduce" })).newPage();
      const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      await page.goto(`http://127.0.0.1:${p}/`);
      await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
      const tag = author ? "author" : "default";
      await page.screenshot({ path: `${outDir}/slice7-${tag}-${w}.png`, fullPage: true });
      const o = await page.evaluate(() => ({
        over: document.documentElement.scrollWidth > innerWidth + 1,
        pend: document.querySelectorAll(".rec>summary .status").length, conf: document.querySelectorAll(".conf").length,
        graph: document.querySelectorAll(".graph-panel").length, why: !!document.getElementById("why-btn"), ask: document.querySelectorAll(".ask-rec").length,
        view: !!document.getElementById("view"), aiSlots: document.querySelectorAll('#ask-pop [data-slot]:not([data-slot="comment"])').length,
      }));
      if (o.over) bad(tag, w, "sideways scroll");
      if (!author && (o.pend || o.conf || o.graph || o.why || o.ask || o.aiSlots || !o.view)) bad(tag, w, "calm view draws author parts", JSON.stringify(o));
      if (author && (!o.pend && !o.ask)) bad(tag, w, "author view lost its parts", JSON.stringify(o));
      if (!author) {
        await page.locator("#view > summary").click(); await page.waitForTimeout(150);
        await page.screenshot({ path: `${outDir}/slice7-default-menu-${w}.png` });
        await page.locator('#view input[value="eng"] + label').click(); await page.waitForTimeout(300);
        if (!(await page.evaluate(() => document.getElementById("doc").dataset.lens === "eng"))) bad(w, "View menu did not switch the lens");
        if (await page.evaluate(() => document.getElementById("view").open)) bad(w, "View menu stayed open after a choice");
      }
      if (errs.length) bad(tag, w, "page errors", errs.join(" | "));
      await page.context().close();
    }
    server.close();
  }
  // The doc with saved comments, built static.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-s7-rc-"));
  fs.writeFileSync(path.join(dir, "d.md"), DOC);
  fs.mkdirSync(path.join(dir, "reviews"));
  for (const [n, kind, text] of [[1, "comment", "Is this the whole story?"], [2, "comment", "Why twelve seconds?"], [3, "clarify", "An ask the calm view must not show"]]) {
    const r = review(n, kind, text); fs.writeFileSync(path.join(dir, "reviews", `${r.id}.json`), JSON.stringify(r));
  }
  const built = spawnSync("node", [root + "/dist/cli.js", "build", path.join(dir, "d.md"), "-o", path.join(dir, "out.html")], { encoding: "utf8" });
  if (built.status !== 0) bad("build", built.stderr);
  for (const w of [320, 390, 1440]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: 844 }, colorScheme: "light", reducedMotion: "reduce" })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto("file://" + path.join(dir, "out.html")); await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}/slice7-comments-${w}.png` });
    const h = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height) }; };
      const asks = document.getElementById("asks-btn"), view = document.querySelector("#view > summary");
      return { over: document.documentElement.scrollWidth - innerWidth, vw: innerWidth, asks: asks && !asks.hidden ? { ...box(asks), text: asks.textContent } : null, view: box(view), viewText: view.textContent };
    });
    if (h.over > 1) bad(w, "sideways scroll by", h.over);
    if (!h.asks) bad(w, "the saved comments' button is missing");
    else {
      if (h.asks.r > h.vw || h.asks.l < 0) bad(w, "asks button is cut off", JSON.stringify(h.asks));
      if (h.asks.text.replace(/\D/g, "") !== "2") bad(w, "asks button counts", h.asks.text, "(a calm page holds comments only: 2)");
    }
    if (h.view.h > 56) bad(w, "View wraps", JSON.stringify(h.view));
    // A lead at Summary: cut text always has its "Show all", and the cut is on a line boundary (the clamp, not a clip).
    await page.evaluate(() => document.querySelector('#view .doc-depth button[data-level="summary"]')?.click());
    await page.waitForTimeout(300);
    const lead = await page.evaluate(() => [...document.querySelectorAll('.doc-section>.rec[data-lead="1"]')].map((el) => {
      const b = el.querySelector(":scope>.rbody>.body"), btn = el.querySelector(":scope>.rbody>.ev-more");
      return { id: el.dataset.recordId, ch: b.clientHeight, sh: b.scrollHeight, btn: !!btn && !btn.hidden };
    }));
    for (const l of lead) if (l.sh > l.ch + 2 && !l.btn) bad(w, "lead is cut with no Show all", JSON.stringify(l));
    if (errs.length) bad("comments", w, "page errors", errs.join(" | "));
    await page.context().close();
  }
  // Direction A: the same doc WITH comments, reader (built file) and author (served), light and dark, 390 and 1440 (look-a-<view>-<theme>-<w>.png).
  // The author view also opens the first handle's menu (look-a-author-menu-<theme>-<w>.png) and checks hover moves no box.
  const aServer = await (await import(root + "/dist/server.js")).startServer({ file: path.join(dir, "d.md"), port: port++, answerer: null, author: true });
  const aPort = aServer.address().port;
  for (const theme of ["light", "dark"]) for (const w of [390, 1440]) for (const view of ["reader", "author"]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: theme, reducedMotion: "reduce" })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto(view === "reader" ? "file://" + path.join(dir, "out.html") : `http://127.0.0.1:${aPort}/`);
    await page.evaluate((t) => { localStorage.clear(); }, theme); await page.reload(); await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/look-a-${view}-${theme}-${w}.png`, fullPage: true });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad("look-a", view, theme, w, "sideways scroll");
    if (view === "author") {
      const snap = () => page.evaluate(() => [...document.querySelectorAll(".rec")].flatMap((r) => [r, ...r.querySelectorAll(":scope > summary, :scope > summary *")].flatMap((e) => { const b = e.getBoundingClientRect(); return b.width + b.height === 0 ? [0, 0, 0, 0] : [b.x + scrollX, b.y + scrollY, b.width, b.height]; })));
      // Warm up first (the page lays out off-screen records lazily), so rest and hover are measured on the same layout.
      await page.locator(".rec .rbody").last().scrollIntoViewIfNeeded(); await page.locator(".rec .rbody").first().scrollIntoViewIfNeeded(); await page.mouse.move(0, 0); await page.waitForTimeout(250);
      const rest = await snap();
      await page.locator(".rec .rbody").first().hover(); await page.waitForTimeout(250);
      const hov = await snap();
      if (rest.length !== hov.length || rest.some((v, i) => Math.abs(v - hov[i]) > 0.5)) bad("look-a", theme, w, "hover moved a box", JSON.stringify(rest.map((v, i) => [i, v, hov[i]]).filter(([, v, h]) => Math.abs(v - h) > 0.5).slice(0, 4)));
      await page.locator(".rec .au-handle").first().click(); await page.waitForTimeout(250);
      await page.screenshot({ path: `${outDir}/look-a-author-menu-${theme}-${w}.png` });
      if (!(await page.locator(".rec .au-menu").first().isVisible())) bad("look-a", theme, w, "handle did not open the menu");
    }
    if (errs.length) bad("look-a", view, theme, w, "page errors", errs.join(" | "));
    await page.context().close();
  }
  aServer.close();
  // Direction D6: examples/problem-doc.md (decisions, options, chart with a note, conflict, flow) plus one draft claim and saved comments,
  // reader (built file) and author (served), light and dark, 390 and 1440 (look-d6b-<view>-<theme>-<w>.png, with the brand layer's computed colours checked). Checks no sideways scroll,
  // no page error, and that the page set in Newsreader (the face loaded, not a fallback).
  const d6dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-d6-rc-"));
  fs.cpSync(root + "/examples/assets", path.join(d6dir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(d6dir, "d.md"), fs.readFileSync(root + "/examples/problem-doc.md", "utf8") + `\n:::claim{id=c-draft section=next audience=po,eng,vis depth=summary status=pending}\nBanks that ask for a second approval are the slow ones, so the renewal should start when that step starts, not when payment is first requested.\n:::\n`);
  fs.mkdirSync(path.join(d6dir, "reviews"));
  for (const [n, kind, text] of [[1, "comment", "Is ten minutes the right renewal?"], [2, "comment", "Who owns the bank list?"]]) {
    const r = review(n, kind, text); r.anchor.recordId = "c-window"; fs.writeFileSync(path.join(d6dir, "reviews", `${r.id}.json`), JSON.stringify(r));
  }
  const d6built = spawnSync("node", [root + "/dist/cli.js", "build", path.join(d6dir, "d.md"), "-o", path.join(d6dir, "out.html")], { encoding: "utf8" });
  if (d6built.status !== 0) bad("d6 build", d6built.stderr);
  const d6Server = await (await import(root + "/dist/server.js")).startServer({ file: path.join(d6dir, "d.md"), port: port++, answerer: null, author: true });
  const d6Port = d6Server.address().port;
  for (const theme of ["light", "dark"]) for (const w of [390, 1440]) for (const view of ["reader", "author"]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: theme, reducedMotion: "reduce" })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto(view === "reader" ? "file://" + path.join(d6dir, "out.html") : `http://127.0.0.1:${d6Port}/`);
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${outDir}/look-d6b-${view}-${theme}-${w}.png`, fullPage: true });
    // Brand layer (look-d6b): the header's pink rule, the wordmark and the dark paper are the logo's colours, links underline in pink.
    const brand = await page.evaluate(() => {
      const cs = (el, p) => getComputedStyle(el)[p], rgb = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const bar = document.querySelector(".bar"), wm = document.querySelector(".wm"), sec = document.querySelector(".doc-section"), a = document.querySelector("#doc a[href]");
      return { rule: cs(bar, "borderBottomColor"), ruleW: cs(bar, "borderBottomWidth"), wm: cs(wm, "color"), sec: cs(sec, "borderTopColor"), paper: rgb(cs(document.body, "backgroundColor")), ul: a ? cs(a, "textDecorationColor") : null, chip: cs(document.querySelector(".chip"), "color") };
    });
    const [pr, pg, pb] = brand.paper;
    const want = theme === "light" ? ["rgb(216, 63, 139)", "rgb(29, 43, 83)"] : ["rgb(255, 141, 182)", "rgb(169, 185, 240)"];
    if (brand.rule !== want[0] || brand.ruleW !== "3px") bad("look-d6b", view, theme, w, "header rule is not the 3px brand pink", JSON.stringify(brand));
    if (brand.sec !== want[0]) bad("look-d6b", view, theme, w, "section rule is not brand pink", brand.sec);
    if (brand.wm !== want[1] || brand.chip !== want[1]) bad("look-d6b", view, theme, w, "wordmark or record label is not brand navy", brand.wm, brand.chip);
    if (brand.ul && brand.ul !== want[0]) bad("look-d6b", view, theme, w, "link underline is not brand pink", brand.ul);
    if (theme === "dark" && !(pb - pr >= 25 && pb > pg)) bad("look-d6b", view, theme, w, "dark paper is not navy", brand.paper.join(","));
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad("look-d6", view, theme, w, "sideways scroll");
    if (!(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Newsreader") && f.status === "loaded")))) bad("look-d6", view, theme, w, "Newsreader did not load");
    if (errs.length) bad("look-d6", view, theme, w, "page errors", errs.join(" | "));
    await page.context().close();
  }
  d6Server.close();
  // Chrome links: the Share control (reader and author) and the author's calm bar with its More menu. Reader is a built file, author is served;
  // light and dark, 390 and 1440 (chrome-<view>-<theme>-<w>.png, chrome-<view>-share-... and chrome-author-more-... with the menu open), and 320 with no sideways scroll.
  const clServer = await (await import(root + "/dist/server.js")).startServer({ file: path.join(d6dir, "d.md"), port: port++, answerer: null, author: true });
  const clPort = clServer.address().port;
  for (const theme of ["light", "dark"]) for (const w of [320, 390, 1440]) for (const view of ["reader", "author"]) {
    const page = await (await browser.newContext({ viewport: { width: w, height: w === 1440 ? 900 : 844 }, colorScheme: theme, reducedMotion: "reduce" })).newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto(view === "reader" ? "file://" + path.join(d6dir, "out.html") : `http://127.0.0.1:${clPort}/`);
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
    const tag = `${view}-${theme}-${w}`;
    if (w !== 320) await page.screenshot({ path: `${outDir}/chrome-${tag}.png` });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad("chrome", tag, "sideways scroll");
    await page.locator("#share-btn").click(); await page.waitForTimeout(150);
    await page.locator("#share-pop button[data-share]").first().click(); await page.waitForTimeout(250);
    if (w !== 320) await page.screenshot({ path: `${outDir}/chrome-${view}-share-${theme}-${w}.png` });
    if (!(await page.locator("#share-say").textContent())) bad("chrome", tag, "Share said nothing");
    await page.keyboard.press("Escape");
    if (view === "author") {
      const before = await page.evaluate(() => [...document.querySelectorAll(".bar, #doc")].map((e) => { const r = e.getBoundingClientRect(); return [r.y, r.height]; }));
      await page.locator("#more-btn").click(); await page.waitForTimeout(200);
      if (w !== 320) await page.screenshot({ path: `${outDir}/chrome-author-more-${theme}-${w}.png` });
      const after = await page.evaluate(() => [...document.querySelectorAll(".bar, #doc")].map((e) => { const r = e.getBoundingClientRect(); return [r.y, r.height]; }));
      if (JSON.stringify(before) !== JSON.stringify(after)) bad("chrome", tag, "opening More moved the page");
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad("chrome", tag, "More opened a sideways scroll");
    }
    if (errs.length) bad("chrome", tag, "page errors", errs.join(" | "));
    await page.context().close();
  }
  clServer.close();
  await browser.close();
  console.log(failed ? `${failed} failure(s)` : "slice 7 render check: ok");
  process.exit(failed ? 1 : 0);
})();
