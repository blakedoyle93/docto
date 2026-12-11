// Render check for lane r4-drawn (review-R4.md). Run: npm run build && node scripts/render-check-r4-drawn.cjs <item> [item...]
// Items are the lane's numbers (1 R4-2, 2 R4-14, 3 R4-7, 4 R4-6, 5 R4-10, 6 R4-15, 7 .nn-x). Each walks 390 and 1440, light and dark, on scratch
// copies served by startServer (author 4970, reader 4971); the library items build a scratch library folder.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { copyFileSync, mkdtempSync, mkdirSync } = require("fs");
const { tmpdir } = require("os"); const { join } = require("path");
const root = process.cwd();
const out = root + "/docs/render-check/r4-drawn/";
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (name, ok) => { console.log(ok ? "  ok  " : "  FAIL", name); if (!ok) bad++; };
const VIEWS = [[390, 844], [1440, 900]];
const SCHEMES = ["light", "dark"];
const wait = (p, ms) => p.waitForTimeout(ms);

async function serve(startServer, example, port, author) {
  const dir = mkdtempSync(join(tmpdir(), "docto-r4d-"));
  const file = join(dir, example.split("/").pop());
  copyFileSync(root + "/" + example, file);
  return { server: await startServer({ file, port, author }), file };
}
async function page(browser, w, h, scheme, url) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 700, isMobile: w < 700 });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/404|422|409|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
  await p.goto(url); await wait(p, 700);
  return { ctx, p, errs };
}
const shot = (p, name) => p.screenshot({ path: out + name + ".png" });
const noScroll = async (p) => !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));

const ITEMS = {};
// R4-2: a jump made while an earlier record jump still holds the rail and the crumb replaces the hold.
const where = (p) => p.evaluate(() => ({ rail: (document.querySelector("#outline-list a[aria-current]") || { textContent: "" }).textContent, crumb: document.querySelector(".bar .crumb").textContent }));
ITEMS[1] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `1-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, `http://127.0.0.1:${port}/`);
    await p.evaluate(() => { location.hash = "#rec-f-ask"; }); await wait(p, 150);
    await p.evaluate(() => { location.hash = "#t=trail"; }); await wait(p, 1800);
    const s1 = await where(p);
    check(`${tag} record jump then trail by address ${JSON.stringify(s1)}`, /Decisions since this doc$/.test(s1.crumb) && (w < 1100 || s1.rail === "Decisions since this doc"));
    await shot(p, `${tag}-trail`);
    if (w >= 1100) {
      await p.evaluate(() => { location.hash = "#r=f-ask"; }); await wait(p, 150);
      await p.click("#outline-list li:nth-child(9) a"); await wait(p, 1800);
      const s2 = await where(p);
      check(`${tag} record jump then rail row 9 ${JSON.stringify(s2)}`, s2.rail === "Decisions since this doc" && /Decisions since this doc$/.test(s2.crumb));
      await shot(p, `${tag}-rail9`);
    }
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// R4-14: the arrival ring on a flow, sequence or diagram sits on its frame; drawn records get no tint; a prose record keeps box and tint.
const ring = (p, id) => p.evaluate((id) => {
  const rec = document.getElementById("rec-" + id), fl = rec.querySelector(":scope>.rbody>figure>.fl"), b = getComputedStyle(rec, "::before");
  const r = fl ? fl.getBoundingClientRect() : null;
  return { before: b.content, bg: b.backgroundColor, anim: b.animationName, ring: fl ? getComputedStyle(fl).outlineWidth : "", frameRight: r ? Math.round(r.right) : 0, recRight: Math.round(rec.getBoundingClientRect().right) };
}, id);
ITEMS[2] = async ({ browser, w, h, scheme, A, R, fx }) => {
  const recs = fx === "why" ? ["f-review"] : ["f-ask", "s-ask", "ch-cost", "c-cost-personal"];
  for (const [who, port] of [["author", A], ["reader", R]]) {
    for (const id of recs) {
      const tag = `2-${w}-${scheme}-${who}-${id}`;
      const { ctx, p, errs } = await page(browser, w, h, scheme, `http://127.0.0.1:${port}/#r=${id}`);
      await wait(p, 400);
      const s = await ring(p, id);
      const framed = /^(f|s|d)-/.test(id), drawn = framed || id.startsWith("ch-");
      check(`${tag} ${JSON.stringify(s)}`, framed ? s.before === "none" && s.ring === "2px" : drawn ? s.before === '""' && s.anim === "none" : s.before === '""' && s.anim === "jf-tint");
      await shot(p, tag);
      check(tag + " no sideways scroll", await noScroll(p));
      check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
      await ctx.close();
    }
  }
};

// R4-7: every arrow label sits on a paper box that covers its words; a long box label is on two lines, not cut.
ITEMS[3] = async ({ browser, w, h, scheme, A, R, fx }) => {
  const id = fx === "why" ? "f-review" : "f-ask";
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `3-${w}-${scheme}-${who}-${id}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, `http://127.0.0.1:${port}/`);
    const fl = await p.$(`#rec-${id} .fl:not([hidden])`); await fl.scrollIntoViewIfNeeded(); await wait(p, 500);
    const r = await p.evaluate((id) => {
      const fl = [...document.querySelectorAll(`#rec-${id} .fl`)].find((f) => !f.hidden && f.getBoundingClientRect().width);
      const miss = [...fl.querySelectorAll(".fl-elabel")].filter((t) => { const k = t.previousElementSibling, a = t.getBBox(), b = k.getBBox(); return !(k.classList.contains("fl-eknock") && b.x <= a.x && b.y <= a.y && b.x + b.width >= a.x + a.width && b.y + b.height >= a.y + a.height); }).map((t) => t.textContent);
      const cut = [...fl.querySelectorAll(".fl-node tspan")].map((t) => t.textContent).filter((t) => t.endsWith("…"));
      return { labels: fl.querySelectorAll(".fl-elabel").length, miss, cut };
    }, id);
    check(`${tag} ${JSON.stringify(r)}`, r.labels > 0 && r.miss.length === 0 && r.cut.length === 0);
    await fl.screenshot({ path: out + tag + ".png" });
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// R4-6: chart x labels are whole under 700px (three lines), two lines from 700.
ITEMS[4] = async ({ browser, w, h, scheme, A, R, fx }) => {
  const id = fx === "why" ? "ch-history" : "ch-cost";
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `4-${w}-${scheme}-${who}-${id}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, `http://127.0.0.1:${port}/`);
    const fig = await p.$(`#rec-${id} figure.chart`); await fig.scrollIntoViewIfNeeded(); await wait(p, 400);
    const xs = await p.evaluate((id) => [...document.querySelectorAll(`#rec-${id} .chp-x:not(.chp-x-some)>span`)].map((s) => ({ t: s.textContent, cut: s.scrollHeight > s.clientHeight + 1 })), id);
    const cut = xs.filter((x) => x.cut).map((x) => x.t);
    check(`${tag} labels ${xs.length}, cut ${JSON.stringify(cut)}`, w >= 700 || cut.length === 0);
    await fig.screenshot({ path: out + tag + ".png" });
    check(tag + " no sideways scroll", await noScroll(p));
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

// The library items build a scratch library folder once (copies of the example docs) and open it from disk.
let libUrl = "";
function libraryBuilt() {
  if (libUrl) return libUrl;
  const { execFileSync } = require("child_process");
  const dir = mkdtempSync(join(tmpdir(), "docto-r4d-lib-")), outDir = join(dir, "out");
  mkdirSync(join(dir, "docs"));
  for (const f of ["doctopus-research.md", "why-doctopus.md", "decision-trail.md", "problem-doc.md", "schema-refunds.md"]) copyFileSync(root + "/examples/" + f, join(dir, "docs", f));
  execFileSync("node", [root + "/dist/cli.js", "library", join(dir, "docs"), "-o", outDir], { stdio: "pipe" });
  return (libUrl = "file://" + join(outDir, "index.html"));
}
// R4-10: stage is a dot and a word; chips only for decision state (solid made, dashed proposed); review counts are words.
ITEMS[5] = async ({ browser, w, h, scheme }) => {
  const tag = `5-${w}-${scheme}-library`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, libraryBuilt());
  const r = await p.evaluate(() => {
    const c = (e) => getComputedStyle(e);
    const stg = [...document.querySelectorAll(".card .stg")].map((e) => c(e).borderTopStyle + "/" + c(e).backgroundColor);
    const made = [...document.querySelectorAll(".card .ds-made")].map((e) => c(e).backgroundColor);
    return { stg: stg.length, boxed: stg.filter((x) => !x.startsWith("none/rgba(0, 0, 0, 0)")).length, oldChips: document.querySelectorAll(".card .st:not(.st-err)").length, made, trvBoxed: [...document.querySelectorAll(".trv,.pend")].filter((e) => c(e).borderTopStyle !== "none").length };
  });
  check(`${tag} ${JSON.stringify(r)}`, r.stg > 0 && r.boxed === 0 && r.oldChips === 0 && r.trvBoxed === 0 && r.made.every((b) => b !== "rgba(0, 0, 0, 0)"));
  await shot(p, `${tag}-top`);
  if (w < 700) await p.screenshot({ path: out + tag + "-full.png", fullPage: true });
  check(tag + " no sideways scroll", await noScroll(p));
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};
ITEMS[5].fixture = "library";

// R4-15: the library's theme switch is a quiet 14px word, no border, a 44px target; it still switches.
ITEMS[6] = async ({ browser, w, h, scheme }) => {
  const tag = `6-${w}-${scheme}-library`;
  const { ctx, p, errs } = await page(browser, w, h, scheme, libraryBuilt());
  const t = await p.evaluate(() => { const b = document.getElementById("theme"), c = getComputedStyle(b), r = b.getBoundingClientRect(); return { text: b.textContent, border: c.borderTopStyle, size: c.fontSize, h: Math.round(r.height), right: Math.round(innerWidth - r.right) }; });
  check(`${tag} ${JSON.stringify(t)}`, t.border === "none" && t.size === "14px" && t.h >= 44 && t.text === (scheme === "dark" ? "Light" : "Dark"));
  await p.screenshot({ path: out + tag + "-bar.png", clip: { x: 0, y: 0, width: w, height: 120 } });
  await p.click("#theme"); await wait(p, 300);
  const after = await p.evaluate(() => document.getElementById("theme").textContent);
  check(`${tag} switches to ${after}`, after === (scheme === "dark" ? "Dark" : "Light"));
  await p.hover("#theme"); await wait(p, 200);
  await p.screenshot({ path: out + tag + "-switched-hover.png", clip: { x: 0, y: 0, width: w, height: 120 } });
  check(tag + " no sideways scroll", await noScroll(p));
  check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
  await ctx.close();
};
ITEMS[6].fixture = "library";

// .nn-x: the dead-link note's Dismiss has no tracking (DESIGN.md:9).
ITEMS[7] = async ({ browser, w, h, scheme, A, R }) => {
  for (const [who, port] of [["author", A], ["reader", R]]) {
    const tag = `7-${w}-${scheme}-${who}`;
    const { ctx, p, errs } = await page(browser, w, h, scheme, `http://127.0.0.1:${port}/#r=no-such-record`);
    const t = await p.evaluate(() => { const x = document.querySelector("#nav-note .nn-x"); return { shown: !document.getElementById("nav-note").hidden, ls: getComputedStyle(x).letterSpacing }; });
    check(`${tag} ${JSON.stringify(t)}`, t.shown && t.ls === "normal");
    await shot(p, `${tag}-note`);
    check(tag + " no page errors " + JSON.stringify(errs), errs.length === 0);
    await ctx.close();
  }
};

(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const fixtures = { why: "examples/why-doctopus.md", research: "examples/doctopus-research.md" };
  for (const arg of process.argv.slice(2)) {
    const [it, fxArg] = arg.split(":");
    const fx = fxArg || ITEMS[it].fixture || "research";
    for (const [w, h] of VIEWS) for (const scheme of SCHEMES) {
      console.log("item", it, w, scheme);
      if (fx === "library") {
        try { await ITEMS[it]({ browser, w, h, scheme }); } catch (e) { check(`item ${it} ${w} ${scheme} threw ${String(e).slice(0, 300)}`, false); }
        continue;
      }
      const a = await serve(startServer, fixtures[fx], 4970, true);
      const r = await serve(startServer, fixtures[fx], 4971, false);
      try { await ITEMS[it]({ browser, w, h, scheme, A: 4970, R: 4971, file: a.file, fx }); }
      catch (e) { check(`item ${it} ${w} ${scheme} threw ${String(e).slice(0, 300)}`, false); }
      a.server.close(); r.server.close();
    }
  }
  await browser.close();
  console.log(bad ? `${bad} FAIL` : "all ok");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
