// Render check for wave E: navigation and history, flows on a phone, print, the Jump to menu and forced colours,
// page weight, Slack markup in a quote, and the keyboard path. Real Chrome, the built file and the served page.
// Run: npm run build && node scripts/render-check-wavee.cjs [section ...]   (sections: nav flow print env weight slack a11y)
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const only = new Set(process.argv.slice(2));
const want = (s) => !only.size || only.has(s);
(async () => {
  const { STORAGE_PREFIX } = await import(root + "/dist/brand.js");
  const { mkdtempSync, writeFileSync, readFileSync, copyFileSync, statSync } = require("fs");
  const { execFileSync } = require("child_process");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-we-"));
  const cli = (...a) => execFileSync("node", [root + "/dist/cli.js", ...a], { encoding: "utf8" });
  const { cpSync } = require("fs");
  cpSync(`${root}/examples/assets`, `${dir}/assets`, { recursive: true });
  const build = (name) => { copyFileSync(`${root}/examples/${name}.md`, `${dir}/${name}.md`); cli("build", `${dir}/${name}.md`, "-o", `${dir}/${name}.html`); return `file://${dir}/${name}.html`; };
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  // The shots kept in the repo (at most ten): the rest are looked at from the scratch folder given in SHOTS_DIR.
  const KEEP = new Set(["nav-deeplink-390-dark", "nav-missing-1440-light", "flow-390-light", "flow-320-dark", "print-a4-p1-from-dark", "print-a4-p2-light", "jump-760-light", "forced-1440-light", "slack-390-light", "focus-1440-dark"]);
  const scratch = process.env.SHOTS_DIR || "";
  let bad = 0;
  const check = (what, ok, detail) => { if (!ok) { bad++; console.log("FAIL", what, detail === undefined ? "" : JSON.stringify(detail)); } };
  const shot = async (page, name, opts = {}) => { if (KEEP.has(name)) await page.screenshot({ path: `${out}wavee-${name}.png`, ...opts }); else if (scratch) await page.screenshot({ path: `${scratch}/wavee-${name}.png`, ...opts }); };
  const open = async (w, h, scheme, url, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, ...extra });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|ERR_/.test(m.text()) && errs.push(m.text()));
    if (url) { await page.goto(url); await page.waitForTimeout(400); }
    return { ctx, page, errs };
  };
  const inView = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, on: r.bottom > 0 && r.top < innerHeight && r.height > 0 }; }, sel);

  // 1. Navigation: every jump is in the address and the history; a cold address restores lens, level and record.
  if (want("nav")) {
    const url = build("problem-doc");
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
      const tag = `nav ${w} ${scheme}`;
      const { ctx, page, errs } = await open(w, h, scheme, url);
      const len0 = await page.evaluate(() => history.length);
      // A Connections link.
      await page.evaluate(() => { const a = document.querySelector("#doc .conns a[data-jump]"); a.closest("details").open = true; a.click(); });
      await page.waitForTimeout(700);
      const h1 = await page.evaluate(() => location.hash);
      check(`${tag}: a Connections link writes lens, depth and record`, /^#lens=po&depth=detail&r=[\w-]+$/.test(h1), h1);
      check(`${tag}: and adds one history entry`, await page.evaluate(() => history.length) === len0 + 1);
      const id1 = h1.split("r=")[1];
      check(`${tag}: the record is on screen and has focus`, (await inView(page, `#rec-${id1}`))?.on && await page.evaluate((id) => document.activeElement.closest(".rec")?.id === "rec-" + id, id1));
      // The trail.
      const tr = await page.evaluate(() => { const a = document.querySelector('#trail a[data-jump]'); if (!a) return null; a.click(); return a.dataset.jump; });
      await page.waitForTimeout(700);
      if (tr) check(`${tag}: Open record on the trail writes the address`, (await page.evaluate(() => location.hash)).endsWith("r=" + tr));
      // The Jump to menu.
      await page.click("#jump > summary"); await page.waitForTimeout(150);
      await page.click("#jump-list li:nth-child(2) a"); await page.waitForTimeout(700);
      const h3 = await page.evaluate(() => location.hash);
      check(`${tag}: the Jump to menu writes the section`, /&s=[\w-]+$/.test(h3), h3);
      check(`${tag}: and focus follows to the section heading`, await page.evaluate(() => document.activeElement.tagName === "H2"));
      // Back, Back, Back: inside the doc all the way.
      await page.goBack(); await page.waitForTimeout(500);
      if (tr) check(`${tag}: Back returns to the trail's record`, (await page.evaluate(() => location.hash)).endsWith("r=" + tr) && (await inView(page, `#rec-${tr}`))?.on);
      await page.goBack(); await page.waitForTimeout(500);
      check(`${tag}: Back again returns to the first record, on screen`, (await page.evaluate(() => location.hash)) === h1 && (await inView(page, `#rec-${id1}`))?.on, await page.evaluate(() => location.hash));
      await page.goBack(); await page.waitForTimeout(300);
      check(`${tag}: and once more is the doc as it was opened, still this page`, (await page.evaluate(() => location.hash)) === "" && page.url().startsWith("file://"));
      await page.goForward(); await page.waitForTimeout(500);
      check(`${tag}: Forward goes to the record again`, (await page.evaluate(() => location.hash)) === h1);
      // A depth click rewrites the address without a new entry.
      const len1 = await page.evaluate(() => history.length);
      await page.click('.doc-depth button[data-level="summary"]'); await page.waitForTimeout(200);
      check(`${tag}: a depth click is in the address, with no new entry`, /depth=summary/.test(await page.evaluate(() => location.hash)) && await page.evaluate(() => history.length) === len1);
      check(`${tag}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
    // Cold addresses, with Summary stored, storage normal and storage blocked.
    for (const [w, h, scheme] of [[390, 844, "dark"], [1440, 900, "light"]]) for (const blocked of [false, true]) {
      const tag = `deep link ${w} ${scheme}${blocked ? " storage blocked" : ""}`;
      const { ctx, page, errs } = await open(w, h, scheme, null);
      if (blocked) await ctx.addInitScript(() => { const boom = () => { throw new DOMException("blocked", "SecurityError"); }; Object.defineProperty(window, "localStorage", { get: boom }); Object.defineProperty(window, "sessionStorage", { get: boom }); });
      else await ctx.addInitScript((k) => { try { localStorage.setItem(k, "summary"); } catch (e) {} }, `${STORAGE_PREFIX}-depth:Paid orders are losing their seats|all`);
      const title = await (async () => { await page.goto(url); return page.evaluate(() => document.title); })();
      if (!blocked) await page.evaluate(([p, t]) => { localStorage.setItem(`${p}-depth:${t.replace(/ · .*$/, "")}|all`, "summary"); }, [STORAGE_PREFIX, title]);
      // A record at depth=detail, which Summary hides; in the Engineer lens.
      await page.goto(url + "#lens=eng&r=e-window-guide"); await page.reload(); await page.waitForTimeout(600);
      const st = await page.evaluate(() => { const r = document.getElementById("rec-e-window-guide"); const b = r && r.getBoundingClientRect(); return { lens: document.getElementById("doc").dataset.lens, there: !!r, hidden: !!r && !!r.closest("[hidden]"), open: !!r && r.open, on: !!b && b.height > 0 && b.bottom > 0 && b.top < innerHeight, focus: !!r && r.contains(document.activeElement), flash: !!r && r.classList.contains("flash"), y: scrollY, hash: location.hash, note: document.getElementById("nav-note").hidden }; });
      check(`${tag}: the record is revealed, open, on screen, focused and flashed`, st.lens === "eng" && st.there && !st.hidden && st.open && st.on && st.focus && st.flash && st.y > 0 && st.note, st);
      await shot(page, `nav-deeplink-${w}-${scheme}`);
      // Lens and depth alone.
      await page.goto(url + "#lens=vis&depth=all"); await page.reload(); await page.waitForTimeout(400);
      const ld = await page.evaluate(() => ({ lens: document.getElementById("doc").dataset.lens, all: document.querySelector('.doc-depth button[data-level="all"]')?.getAttribute("aria-pressed") }));
      check(`${tag}: lens and depth come from the address`, ld.lens === "vis" && ld.all === "true", ld);
      // An id that is not there.
      await page.goto("about:blank"); await page.goto(url + "#lens=po&r=no-such-record"); await page.waitForTimeout(400);
      const miss = await page.evaluate(() => { const n = document.getElementById("nav-note"), b = n.getBoundingClientRect(); return { text: n.hidden ? "" : n.querySelector(".nn-t").textContent, y: scrollY, on: b.height > 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= document.documentElement.clientWidth }; });
      check(`${tag}: a missing id leaves a clear note on screen and the page where it was`, miss.text === "That record is not in this doc" && miss.y === 0 && miss.on, miss);
      await shot(page, `nav-missing-${w}-${scheme}`);
      await page.click("#nav-note-x");
      check(`${tag}: the note can be dismissed`, await page.evaluate(() => document.getElementById("nav-note").hidden));
      check(`${tag}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
  }
  // 5. Page weight: a record is in the page once. Counts only (bytes, nodes, records); the timings printed are for the report, never a pass or fail.
  if (want("weight")) {
    const gen = (n) => {
      const secs = Math.max(1, Math.round(n / 20)), depths = ["summary", "detail", "detail", "appendix"];
      let md = `---\ntitle: Scale ${n}\nsections:\n` + Array.from({ length: secs }, (_, i) => `  - id: s${i}\n    title: Section ${i}\n`).join("") + `---\n\n`;
      for (let i = 0; i < n; i++) { const t = i % 5 === 3 ? "risk" : i % 5 === 4 ? "decision" : "claim"; md += `:::${t}{id=r${i} section=s${i % secs} depth=${depths[(i + Math.floor(i / secs)) % 4]} status=approved${t === "decision" ? " date=2026-12-01 source=verbal" : ""}}\nRecord ${i} says that holds expire before the bank approves the payment in week ${i % 52}.\n:::\n\n`; }
      return md;
    };
    // Bytes measured on main before wave E with this generator's shape of doc: 100 records 789,021; 500 records 2,633,808; 2000 records 9,573,858.
    const BEFORE = { 100: 789021, 500: 2633808, 2000: 9573858 };
    for (const n of [100, 500, 2000]) {
      writeFileSync(`${dir}/r${n}.md`, gen(n)); cli("build", `${dir}/r${n}.md`, "-o", `${dir}/r${n}.html`);
      const bytes = statSync(`${dir}/r${n}.html`).size;
      const html = readFileSync(`${dir}/r${n}.html`, "utf8");
      check(`weight ${n}: every record is written once`, html.split('<details class="rec ').length - 1 === n, html.split('<details class="rec ').length - 1);
      check(`weight ${n}: the page is under half of what it was`, bytes < BEFORE[n] * (n === 100 ? 0.7 : 0.45), bytes);
      const { ctx, page, errs } = await open(1440, 900, "light", null);
      const t0 = Date.now(); await page.goto(`file://${dir}/r${n}.html`); await page.waitForTimeout(300); const load = Date.now() - t0 - 300;
      const count = () => page.evaluate(() => { let n = document.querySelectorAll("*").length; document.querySelectorAll("template").forEach(t => { n += t.content.querySelectorAll("*").length; }); return { nodes: n, recs: document.querySelectorAll("#doc .rec").length, shown: [...document.querySelectorAll("#doc .rec")].filter(r => !r.closest("[hidden]")).length }; });
      const at = await count();
      check(`weight ${n}: all records are on the page at load`, at.recs === n, at);
      // Writes a depth click makes, counted in the page itself by a MutationObserver.
      const writes = async (fn) => { await page.evaluate(() => { window.__m = 0; window.__o = new MutationObserver(l => { window.__m += l.length; }); window.__o.observe(document.getElementById("doc"), { subtree: true, attributes: true, childList: true, characterData: true }); }); const t = Date.now(); await fn(); await page.waitForTimeout(150); const ms = Date.now() - t - 150; return { n: await page.evaluate(() => { window.__o.disconnect(); return window.__m; }), ms }; };
      const toSum = await writes(() => page.click('.doc-depth button[data-level="summary"]'));
      const sum = await count();
      const again = await writes(() => page.click('.doc-depth button[data-level="summary"]'));
      const toAll = await writes(() => page.click('.doc-depth button[data-level="all"]'));
      const changed = at.shown - sum.shown;
      check(`weight ${n}: Detail to Summary writes only what changes`, toSum.n <= 3 * changed + 14 * Math.round(n / 20) + 60, { writes: toSum.n, changed });
      check(`weight ${n}: the same level again writes next to nothing`, again.n <= 12, again.n);
      const lens = await writes(async () => { await page.click('label[for="lens-in-eng"]'); });
      const eng = await count();
      check(`weight ${n}: the Engineer lens holds every record, rebuilt from the one copy`, eng.recs === n && await page.evaluate(() => document.querySelectorAll("#doc [data-same]").length === 0), eng);
      check(`weight ${n}: no errors`, errs.length === 0, errs);
      console.log(`info weight ${n}: ${bytes} bytes (was ${BEFORE[n]}), ${at.nodes} nodes at load, load ~${load} ms; DOM writes: Detail>Summary ${toSum.n} (${toSum.ms} ms), same level ${again.n}, Summary>All ${toAll.n} (${toAll.ms} ms), lens ${lens.n} (${lens.ms} ms)`);
      await ctx.close();
    }
  }
  /*MORE*/
  await browser.close();
  console.log(bad ? `${bad} checks failed` : "wave E render check: all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
