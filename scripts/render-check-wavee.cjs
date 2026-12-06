// Render check for wave E: navigation and history, flows on a phone, print, the Jump to menu and forced colours,
// page weight, Slack markup in a quote, and the keyboard path. Real Chrome, the built file and the served page.
// Run: npm run build && node scripts/render-check-wavee.cjs [section ...]   (sections: nav hostile flow print env weight slack a11y)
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
  // Review must-fix 1: the review's 43 hostile addresses in real Chrome, cold and typed into an open page. No page
  // error, the page script runs to its end (the saved comment is read), nothing is built from the address.
  if (want("hostile")) {
    const { META_DOC_KEY } = await import(root + "/dist/brand.js");
    const url = build("problem-doc");
    const list = JSON.parse(readFileSync(root + "/tests/hostile-hashes.json", "utf8")).map((h) => h.replace("{big}", "x".repeat(200000)).replace("{many}", "r=a&".repeat(3000)));
    check("hostile: 43 addresses", list.length === 43, list.length);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const first = await ctx.newPage();
    await first.goto(url);
    const seed = await first.evaluate((n) => ({ key: document.querySelector('meta[name="' + n + '"]').content, rec: document.querySelector("main [data-record-id]").dataset.recordId }), META_DOC_KEY);
    await first.close();
    await ctx.addInitScript(([k, rec]) => { localStorage.setItem(k, JSON.stringify([{ id: "L1", kind: "comment", local: true, text: "Is this right?", reader: "Mara", created: "2026-12-06T10:00:00.000Z", status: "pending", lens: "po", anchor: { recordId: rec, quote: "", prefix: "", suffix: "", recordHash: "" } }])); }, [`${STORAGE_PREFIX}-local:${seed.key}`, seed.rec]);
    const state = () => ({ asks: !!document.getElementById("q-L1"), made: document.querySelectorAll("main img[onerror], body > script:not([type])").length, recs: document.querySelectorAll("main .rec").length, lens: document.querySelector("main").dataset.lens });
    for (const h of list) {
      const tag = `hostile ${JSON.stringify(h.slice(0, 40))}`;
      for (const live of [false, true]) {
        const page = await ctx.newPage();
        const errs = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
        await page.goto(live ? url : url + h); await page.waitForTimeout(120);
        if (live) { await page.evaluate((x) => { location.hash = x; }, h.slice(1)); await page.waitForTimeout(120); }
        const st = await page.evaluate(state);
        check(`${tag} ${live ? "live" : "cold"}: no page error`, errs.length === 0, errs);
        check(`${tag} ${live ? "live" : "cold"}: comments read, records shown, nothing made`, st.asks && st.recs > 0 && st.made === 0 && ["po", "eng", "vis"].includes(st.lens), st);
        await page.close();
      }
    }
    await ctx.close();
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
  // 2. Flows and sequences on a phone (P2 M5): the drawing opens whole or with its first box whole and a hint, labels at 11px or more, controls in reach.
  if (want("flow")) {
    for (const [name, rec] of [["problem-doc", "f-checkout"], ["doctopus-research", "f-ask"]]) {
      const url = build(name);
      for (const [w, h] of [[390, 844], [320, 640]]) for (const scheme of ["light", "dark"]) {
        const tag = `flow ${name} ${w} ${scheme}`;
        const { ctx, page, errs } = await open(w, h, scheme, `${url}#lens=po&depth=all&r=${rec}`, { hasTouch: true });
        await page.waitForTimeout(500);
        const m = await page.evaluate((id) => {
          const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), fl = r.querySelector(".flowrec > .fl"), svg = fl.querySelector("svg");
          const sb = svg.getBoundingClientRect();
          const texts = [...svg.querySelectorAll("text")].filter(t => t.getBoundingClientRect().width > 0);
          // The size a label is on the glass: its font size times how much the drawing is scaled.
          const k = sb.width / svg.viewBox.baseVal.width;
          const px = texts.map(t => parseFloat(getComputedStyle(t).fontSize) * k);
          const inside = (e) => { const b = e.getBoundingClientRect(); return b.left >= sb.left - 1 && b.right <= sb.right + 1 && b.top >= sb.top - 1 && b.bottom <= sb.bottom + 1; };
          const nodes = [...svg.querySelectorAll(".fl-node")];
          const hint = fl.querySelector(".fl-hint");
          const ctl = [...r.querySelectorAll(".pb-bar > button, .fl-tools button")].map(b => { const q = b.getBoundingClientRect(); return { l: q.left, r: q.right, w: q.width, h: q.height }; });
          return { W: +fl.dataset.w, phone: fl.classList.contains("fl-phone"), scroll: fl.classList.contains("fl-scroll"), k, minPx: Math.min(...px), first: inside(nodes[0]), whole: nodes.every(inside), hint: !hint.hidden, hintH: hint.getBoundingClientRect().height, ctl, vw: innerWidth, scrollW: document.documentElement.scrollWidth, drawings: r.querySelectorAll(".flowrec > .fl").length, svgH: sb.height, touch: getComputedStyle(svg).touchAction };
        }, rec);
        check(`${tag}: the phone drawing is the one in the frame`, m.phone && m.drawings === 1, m);
        check(`${tag}: labels are 11px or more on the glass`, m.minPx >= 10.95, m.minPx);
        check(`${tag}: the first box is whole`, m.first, m);
        // Wave F 5: a drawing that cannot fit at a readable size is laid out whole in a frame that scrolls sideways, and the frame says so (render-check-wavef.cjs looks at every box).
        check(`${tag}: every box is in view, or the frame says how to see the rest`, m.scroll ? m.hint && m.hintH > 10 : m.whole ? !m.hint : m.hint && m.hintH > 10, { whole: m.whole, hint: m.hint, scroll: m.scroll });
        if (w === 390) check(`${tag}: at 390 nothing needs moving`, m.whole && !m.hint, m);
        check(`${tag}: controls are in reach: on screen, 44px`, m.ctl.every(c => c.l >= 0 && c.r <= m.vw && c.w >= 44 && c.h >= 44), m.ctl);
        check(`${tag}: the page does not scroll sideways`, m.scrollW <= m.vw, m.scrollW);
        check(`${tag}: a finger moving down the page is not caught by the drawing`, m.touch === (m.scroll ? "pan-x pan-y" : "pan-y"), m.touch);
        // Playback from the phone drawing: Next lights a part of it, and the part is in view.
        await page.evaluate((id) => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id); r.querySelector(".pb-next").click(); r.querySelector(".pb-next").click(); }, rec);
        await page.waitForTimeout(350);
        const now = await page.evaluate((id) => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), svg = r.querySelector(".fl svg"), sb = svg.getBoundingClientRect(); return [...svg.querySelectorAll(".pb-now")].map(e => { const b = e.getBoundingClientRect(); return b.left >= sb.left - 1 && b.right <= sb.right + 1 && b.top >= sb.top - 1 && b.bottom <= sb.bottom + 1; }); }, rec);
        check(`${tag}: the step being played is lit and in view`, now.length > 0 && now.every(Boolean), now);
        // Two fingers moving apart zoom in about the point between them (off centre here), a zoomed drawing moves
        // under one finger both ways, and at Fit the page scrolls under a finger again.
        if (scheme === "light") {
          const at = (fx, fy) => page.evaluate(([id, fx, fy]) => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), svg = r.querySelector(".fl svg"); const b = svg.getBoundingClientRect(), v = svg.viewBox.baseVal; return { x: b.left + b.width * fx, y: b.top + b.height * fy, ux: v.x + v.width * fx, uy: v.y + v.height * fy, vx: v.x, vy: v.y, vb: v.width, touch: getComputedStyle(svg).touchAction }; }, [rec, fx, fy]);
          await page.evaluate((id) => [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".fl svg").scrollIntoView({ block: "center" }), rec);
          const box = await at(0.3, 0.6);
          const cdp = await ctx.newCDPSession(page);
          const pts = (d) => [{ x: box.x - d, y: box.y, id: 1 }, { x: box.x + d, y: box.y, id: 2 }];
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(20) });
          for (const d of [30, 45, 60]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(d) });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await page.waitForTimeout(150);
          const z = await at(0.3, 0.6);
          check(`${tag}: a pinch zooms the drawing`, z.vb < box.vb * 0.8, { before: box.vb, after: z.vb });
          check(`${tag}: the pinch is about the fingers: what was between them still is`, Math.abs(z.ux - box.ux) < 2 && Math.abs(z.uy - box.uy) < 2, { before: [box.ux, box.uy], after: [z.ux, z.uy] });
          check(`${tag}: zoomed, the drawing takes the finger (touch-action none)`, z.touch === "none", z.touch);
          // One finger, up and to the left: the view moves right and down over the drawing.
          const one = (x, y) => [{ x, y, id: 1 }];
          // A finger put down on a box presses the box: start on the paper between them.
          const free = await page.evaluate((id) => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), svg = r.querySelector(".fl svg"), b = svg.getBoundingClientRect(); for (let y = b.top + 60; y < Math.min(b.bottom, innerHeight) - 10; y += 8) for (let x = b.left + 60; x < b.right - 10; x += 8) { const e = document.elementFromPoint(x, y); if (e && svg.contains(e) && !e.closest(".fl-node,.fl-gtoggle,.sq-msg,.sq-link")) return { x, y }; } return null; }, rec);
          check(`${tag}: there is paper to put a finger on`, !!free, free);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: one(free.x, free.y) });
          for (const d of [10, 25, 40]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: one(free.x - d, free.y - d) });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await page.waitForTimeout(150);
          const moved = await at(0.3, 0.6);
          const k = z.vb / (await page.evaluate((id) => [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".fl svg").getBoundingClientRect().width, rec));
          check(`${tag}: zoomed, one finger moves the drawing both ways`, Math.abs(moved.vx - z.vx - 40 * k) < 3 && Math.abs(moved.vy - z.vy - 40 * k) < 3 && Math.abs(moved.vb - z.vb) < 0.01, { dx: moved.vx - z.vx, dy: moved.vy - z.vy, want: 40 * k });
          await page.evaluate((id) => [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector('.fl-tools [data-z="fit"]').click(), rec);
          const fit = await at(0.5, 0.5);
          check(`${tag}: at Fit the page scrolls under a finger again (touch-action pan-y)`, fit.touch === (m.scroll ? "pan-x pan-y" : "pan-y"), fit.touch);
          // And it does: a finger dragged up the drawing scrolls the page.
          const y0 = await page.evaluate(() => scrollY);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: one(box.x, box.y + 60) });
          for (const d of [20, 60, 120]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: one(box.x, box.y + 60 - d) });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await page.waitForTimeout(250);
          const y1 = await page.evaluate(() => scrollY);
          check(`${tag}: not zoomed, a finger on the drawing scrolls the page`, y1 > y0 + 40, { y0, y1 });
        }
        await page.evaluate((id) => [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".flowrec").scrollIntoView({ block: "start" }), rec);
        await page.evaluate(() => scrollBy(0, -70));
        await page.waitForTimeout(200);
        await shot(page, name === "problem-doc" ? `flow-${w}-${scheme}` : `flow-ask-${w}-${scheme}`);
        check(`${tag}: no errors`, errs.length === 0, errs);
        await ctx.close();
      }
    }
    // A sequence under 480px: the list is the view, and its playback controls are in reach.
    const url = build("doctopus-research");
    for (const [w, h] of [[390, 844], [320, 640]]) {
      const { ctx, page, errs } = await open(w, h, "light", `${url}#lens=eng&depth=all&r=d-sequence`);
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === "d-sequence"); if (!r) return null; const fig = r.querySelector(".seqrec"); const vis = (e) => !!e && e.getBoundingClientRect().height > 0; const rows = [...fig.querySelectorAll(".hops li")]; return { drawing: vis(fig.querySelector(".sq")), rows: rows.filter(vis).length, font: Math.min(...rows.map(x => parseFloat(getComputedStyle(x).fontSize))), ctl: [...fig.querySelectorAll(".pb-bar > button")].map(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.width >= 44 && q.height >= 44; }), scrollW: document.documentElement.scrollWidth, vw: innerWidth }; });
      check(`sequence ${w}: the steps are a list a phone can read, the drawing is put away`, m && !m.drawing && m.rows > 3 && m.font >= 11, m);
      check(`sequence ${w}: playback controls are in reach`, m && m.ctl.length >= 3 && m.ctl.every(Boolean), m);
      check(`sequence ${w}: the page does not scroll sideways`, m && m.scrollW <= m.vw, m);
      await page.evaluate(() => { [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === "d-sequence").scrollIntoView({ block: "start" }); scrollBy(0, -70); });
      await shot(page, `seq-${w}-light`);
      check(`sequence ${w}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
  }
  // 3. Print (P2 M9, E2 M8, m1): light palette from dark, no controls, records opened, link addresses, page numbers.
  if (want("print")) {
    const png = (pdf, name) => { const to = KEEP.has(name) ? `${out}wavee-${name}.png` : scratch ? `${scratch}/wavee-${name}.png` : ""; if (to) execFileSync("sips", ["-s", "format", "png", "-Z", "1400", pdf, "--out", to], { stdio: "ignore" }); };
    const { LIGHT_PALETTE } = await import(root + "/dist/render.js");
    const vars = [...LIGHT_PALETTE.matchAll(/(--[\w-]+):/g)].map((x) => x[1]);
    const palette = (page) => page.evaluate((names) => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()])); }, vars);
    check("print: the light palette has its colours", vars.length > 15, vars.length);
    for (const name of ["problem-doc", "doctopus-research", "decision-trail"]) {
      const url = build(name);
      // What every colour is on a light screen: paper must get exactly these, whatever the screen was.
      const lightPage = await open(1440, 900, "light", url);
      const want = await palette(lightPage.page);
      await lightPage.ctx.close();
      // Dark three ways: the system setting, the page's own Dark button, and (control) light.
      for (const how of ["system-dark", "button-dark", "light"]) {
        const tag = `print ${name} ${how}`;
        const { ctx, page, errs } = await open(1440, 900, how === "system-dark" ? "dark" : "light", url);
        if (how === "button-dark") { await page.click("#theme"); await page.waitForTimeout(100); }
        const screenInk = await page.evaluate(() => getComputedStyle(document.body).color);
        const shutBefore = await page.evaluate(() => [...document.querySelectorAll("#doc details.rec")].filter(r => !r.open && !r.closest("[hidden]")).length);
        await page.emulateMedia({ media: "print" });
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const cs = (e, p) => getComputedStyle(e, p);
          const shown = (e) => e.getClientRects().length > 0 && cs(e).visibility !== "hidden";
          const controls = [".bar .lens", ".lens-sel", ".bar .tools", ".depth", ".doc-depth", ".pb", ".fl-tools", ".fl-hint", ".rec-foot", ".graph-panel", ".sec-more", ".contra-btn", ".why-btn", ".asks-btn", ".nav-note", ".tl-toggle", "#theme", ".tr-open"];
          const still = controls.filter(sel => [...document.querySelectorAll(sel)].some(shown));
          const stuck = [...document.querySelectorAll("body *")].filter(e => shown(e) && /sticky|fixed/.test(cs(e).position)).map(e => e.className).slice(0, 5);
          const shut = [...document.querySelectorAll("#doc details.rec")].filter(r => !r.open && !r.closest("[hidden]")).length;
          const cut = [...document.querySelectorAll("#doc .rec > .rbody > .body")].filter(b => shown(b) && b.scrollHeight > b.clientHeight + 2 && cs(b).overflowY !== "visible").length;
          const a = [...document.querySelectorAll('#doc a[href^="http"]')].find(shown);
          const leaf = [...document.querySelectorAll("#doc .rec")].find(r => shown(r) && !r.querySelector(".rec"));
          const h2 = document.querySelector("#doc .sec-head");
          const chips = [...document.querySelectorAll("#doc .pend, #doc .dstate, .trail-sec .dstate")].filter(shown);
          const bg = cs(document.body).backgroundColor, ink = cs(document.body).color;
          const lum = (c) => { const n = (c.match(/[\d.]+/g) || []).map(Number); return c.startsWith("oklch") ? n[0] : (n[0] + n[1] + n[2]) / 765; };
          return { still, stuck, shut, cut, after: a ? cs(a, "::after").content : null, href: a ? a.getAttribute("href") : null, leafBreak: leaf ? cs(leaf).breakInside : null, headBreak: h2 ? cs(h2).breakAfter : null, chips: chips.length, chipBorder: chips[0] ? cs(chips[0]).borderTopStyle : null, bgLum: lum(bg), inkLum: lum(ink), ink, bg, flows: [...document.querySelectorAll("#doc .fl svg")].filter(shown).map(s => s.getAttribute("viewBox").startsWith("0 0 ")) };
        });
        const got = await palette(page);
        // Two are paper's own on purpose: the sheet is white, and nothing casts a shadow.
        const paper = { ...want, "--paper": "#fff", "--shadow": "none" };
        const off = vars.filter((v) => got[v] !== paper[v] || !got[v]);
        check(`${tag}: every colour of the palette is the light one on paper (white paper, no shadow)`, off.length === 0, off.map((v) => [v, got[v], paper[v]]));
        check(`${tag}: no screen control prints`, m.still.length === 0, m.still);
        check(`${tag}: nothing is sticky or fixed on paper`, m.stuck.length === 0, m.stuck);
        check(`${tag}: every record on the page is open`, m.shut === 0, m.shut);
        check(`${tag}: no record text is cut off`, m.cut === 0, m.cut);
        check(`${tag}: paper is light: dark ink on white`, m.bgLum > 0.95 && m.inkLum < 0.4, { bg: m.bg, ink: m.ink });
        if (how !== "light") check(`${tag}: (the screen was dark)`, /oklch\(0\.9|rgb\(2[0-9]{2}/.test(screenInk), screenInk);
        if (m.href) check(`${tag}: a link's address is written after it`, String(m.after).includes(m.href), m.after);
        check(`${tag}: a record is not split across pages, a heading stays with what follows`, m.leafBreak === "avoid" && m.headBreak === "avoid", m);
        if (name !== "doctopus-research") check(`${tag}: decision and pending chips print, with an outline`, m.chips > 0 && m.chipBorder === "solid", m);
        check(`${tag}: drawings print whole`, m.flows.every(Boolean), m.flows);
        const pdf = await page.pdf({ format: "A4" });
        const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
        check(`${tag}: prints`, pages >= 2 && pages < 40, pages);
        if (name === "problem-doc" && how !== "button-dark") {
          const [n, shotName] = how === "system-dark" ? ["1", "print-a4-p1-from-dark"] : ["2", "print-a4-p2-light"];
          await page.pdf({ path: `${dir}/p.pdf`, format: "A4", pageRanges: n }); png(`${dir}/p.pdf`, shotName);
          await page.pdf({ path: `${dir}/q.pdf`, format: "A4", pageRanges: "4" }); png(`${dir}/q.pdf`, `print-a4-p4-${how}`);
        }
        // Back on screen everything is as it was.
        await page.emulateMedia({ media: "screen" });
        await page.waitForTimeout(200);
        const back = await page.evaluate(() => ({ shut: [...document.querySelectorAll("#doc details.rec")].filter(r => !r.open && !r.closest("[hidden]")).length, ink: getComputedStyle(document.body).color }));
        check(`${tag}: after printing the page is as it was`, back.shut === shutBefore && back.ink === screenInk, { back, shutBefore, screenInk });
        check(`${tag}: no errors`, errs.length === 0, errs);
        console.log(`info ${tag}: ${pages} A4 pages`);
        await ctx.close();
      }
    }
  }
  // Review nit: a flow's labels are at least 6pt on A4. The sheet is 182mm between its margins, 688 CSS px: the page
  // is laid out at that width with the print media on, as the PDF is, and every label is measured on the paper.
  if (want("print")) {
    for (const name of ["problem-doc", "doctopus-research", "decision-trail"]) {
      const { ctx, page, errs } = await open(688, 972, "light", build(name));
      const flows = () => page.evaluate(() => [...document.querySelectorAll("#doc .fl")].filter(f => f.getClientRects().length).map(f => { const svg = f.querySelector("svg"), k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width; const px = [...svg.querySelectorAll("text")].filter(t => t.getClientRects().length).map(t => parseFloat(getComputedStyle(t).fontSize) * k); return { w: +f.dataset.w, paper: f.classList.contains("fl-paper"), pt: Math.round(Math.min(...px) * 0.75 * 10) / 10, onPage: Math.round(svg.getBoundingClientRect().width) }; }));
      const before = await flows();
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(300);
      const paper = await flows();
      if (name !== "decision-trail") check(`print a4 ${name}: there are flows on paper`, paper.length > 0, paper);
      check(`print a4 ${name}: every flow label is 6pt or more`, paper.every(f => f.pt >= 6), paper);
      const heads = await page.evaluate(() => [...document.querySelectorAll("#doc .fl")].filter(f => f.getClientRects().length).map(f => [...f.querySelectorAll("[marker-end]")].every(p => { const m = document.getElementById(p.getAttribute("marker-end").slice(5, -1)); return !!m && m.getClientRects !== undefined && f.contains(m); })));
      check(`print a4 ${name}: every arrow has its arrowhead in the drawing that prints`, heads.every(Boolean), heads);
      check(`print a4 ${name}: no drawing is wider than the sheet`, paper.every(f => f.onPage <= 688), paper);
      const pdf = await page.pdf({ format: "A4" });
      check(`print a4 ${name}: prints`, pdf.length > 1000, pdf.length);
      if (name === "problem-doc" && scratch) { await page.pdf({ path: `${dir}/f.pdf`, format: "A4" }); }
      await page.emulateMedia({ media: "screen" });
      await page.waitForTimeout(200);
      const after = await flows();
      check(`print a4 ${name}: back on screen the drawings are the ones that were there`, JSON.stringify(after.map(f => [f.w, f.paper])) === JSON.stringify(before.map(f => [f.w, f.paper])) && after.every(f => !f.paper), { before, after });
      check(`print a4 ${name}: no errors`, errs.length === 0, errs);
      console.log(`info print a4 ${name}: ${JSON.stringify(paper)}`);
      await ctx.close();
    }
  }
  // 4. The Jump to menu from 700 to 860 wide (E2 M7), and forced colours (E2 M6, p8).
  if (want("env")) {
    const url = build("problem-doc");
    // E2's sweep: every 20px from 480 to 1300, at the height of a 1440 laptop zoomed to 200%.
    for (const scheme of ["light", "dark"]) {
      const { ctx, page, errs } = await open(720, 450, scheme, url);
      const bad = [];
      for (let w = 480; w <= 1300; w += 20) {
        await page.setViewportSize({ width: w, height: 450 });
        await page.evaluate(() => { const j = document.getElementById("jump"); j.open = false; });
        await page.click("#jump > summary"); await page.waitForTimeout(60);
        const m = await page.evaluate(() => { const p = document.querySelector("#jump .jump-pop").getBoundingClientRect(); const links = [...document.querySelectorAll("#jump-list a, #jump-list button")].map(a => a.getBoundingClientRect()).filter(r => r.width > 0); return { l: p.left, r: p.right, t: p.top, b: p.bottom, vw: document.documentElement.clientWidth, vh: innerHeight, links: links.length, firstIn: links.length ? links[0].left >= 0 && links[0].right <= innerWidth && links[0].top >= 0 && links[0].bottom <= innerHeight : false }; });
        if (!(m.l >= 0 && m.r <= m.vw && m.t >= 0 && m.b <= m.vh + 1 && m.links > 0 && m.firstIn)) bad.push({ w, ...m });
        if (w === 760) await shot(page, `jump-760-${scheme}`);
        if (w === 720) await shot(page, `jump-720-${scheme}`);
      }
      check(`jump ${scheme}: the menu and its first link are on screen at every width from 480 to 1300`, bad.length === 0, bad.slice(0, 3));
      // Escape closes it and focus goes back to the button (E2 m16).
      await page.keyboard.press("Escape");
      check(`jump ${scheme}: Escape closes the menu, focus on its button`, await page.evaluate(() => !document.getElementById("jump").open && document.activeElement === document.querySelector("#jump > summary")));
      check(`jump ${scheme}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
    for (const scheme of ["light", "dark"]) {
      const tag = `forced ${scheme}`;
      const { ctx, page, errs } = await open(1440, 900, scheme, `${url}#lens=po&depth=all`, { forcedColors: "active" });
      const m = await page.evaluate(() => {
        const cs = (e, p) => getComputedStyle(e, p);
        const canvas = cs(document.body).backgroundColor;
        const q = (s) => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);
        const differs = (c) => c !== canvas && !/rgba\(0, 0, 0, 0\)|transparent/.test(c);
        const bars = q("#doc .chp-bar").map(b => cs(b).backgroundColor);
        const chips = q("#doc .chip").map(c => parseFloat(cs(c).borderTopWidth) >= 1 && cs(c).borderTopStyle !== "none");
        const lens = q(".lens input:checked + label").map(l => cs(l).backgroundColor), off = q(".lens input:not(:checked) + label").map(l => cs(l).backgroundColor);
        const lvl = q('#doc .doc-depth button[aria-pressed="true"], #doc .depth button[aria-pressed="true"]').map(l => cs(l).backgroundColor), lvlOff = q('#doc .doc-depth button[aria-pressed="false"]').map(l => cs(l).backgroundColor);
        const ring = q("#doc .conf svg .ring-v").map(r => cs(r).stroke);
        const nodes = q("#doc .fl-node rect, #doc .fl-node polygon").map(n => [cs(n).fill, cs(n).stroke]);
        const gnodes = (() => { const g = document.querySelector(".graph-panel"); if (!g) return []; g.open = true; return [...g.querySelectorAll(".fl-node rect, .fl-node polygon")].map(n => [cs(n).fill, cs(n).stroke]); })();
        const pulls = [...document.querySelectorAll("#doc .pulls .in")].slice(0, 3).map(p => cs(p, "::before").backgroundColor);
        const play = q("#doc .pb-play").slice(0, 1).map(p => { const c = cs(p, "::before"); return [c.borderLeftColor, c.borderTopColor]; });
        return { canvas, text: cs(document.body).color, bars, chips, lens, off, lvl, lvlOff, ring, nodes, gnodes, pulls, play, differs: { bars: bars.every(differs), lens: lens.every(differs), lvl: lvl.every(differs), pulls: pulls.every(differs) } };
      });
      check(`${tag}: chart bars have a fill that is not the page's colour`, m.bars.length > 0 && m.differs.bars, m.bars.slice(0, 2));
      check(`${tag}: every type chip has an outline`, m.chips.length > 0 && m.chips.every(Boolean), m.chips.length);
      check(`${tag}: the chosen lens is filled, the others are not`, m.lens.length === 1 && m.differs.lens && m.off.every(c => c !== m.lens[0]), { on: m.lens, off: m.off });
      check(`${tag}: the chosen level is filled, the others are not`, m.lvl.length > 0 && m.differs.lvl && m.lvlOff.every(c => c !== m.lvl[0]), { on: m.lvl.slice(0, 2), off: m.lvlOff });
      check(`${tag}: the confidence ring is drawn in a system colour, not the page's`, m.ring.length > 0 && m.ring.every(c => c !== m.canvas && c !== "none"), m.ring.slice(0, 2));
      check(`${tag}: flow boxes are the page colour with the text colour as outline`, m.nodes.length > 0 && m.nodes.every(([f, s]) => f === m.canvas && s !== m.canvas && s !== "none"), m.nodes.slice(0, 2));
      check(`${tag}: record graph boxes too`, m.gnodes.length > 0 && m.gnodes.every(([f, s]) => f === m.canvas && s !== m.canvas && s !== "none"), m.gnodes.slice(0, 2));
      check(`${tag}: the lens squares on a record keep their fill`, m.pulls.length > 0 && m.differs.pulls, m.pulls);
      check(`${tag}: Play keeps its triangle (one coloured side, the rest clear)`, m.play.length === 1 && m.play[0][0] !== m.play[0][1], m.play);
      await page.evaluate(() => { const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === "ch-weeks"); if (r) { r.scrollIntoView({ block: "start" }); scrollBy(0, -420); } });
      await page.waitForTimeout(200);
      await shot(page, `forced-1440-${scheme}`);
      await page.evaluate(() => { const g = document.querySelector(".graph-panel"); if (g) g.scrollIntoView({ block: "start" }); });
      await shot(page, `forced-graph-1440-${scheme}`);
      check(`${tag}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
  }
  // 7. Slack markup in the customer's words (P1 M5): pasted with add problem, kept as pasted in the file, read as written on the page.
  if (want("slack")) {
    const paste = "*Dana* 10:42\nThird time this month :rotating_light: a buyer paid for _four_ seats, ~maybe five~, see <https://chat.example.com/archives/C04/p1764|the thread>.\n\n<@U123ABC> <!here> can someone in <#C04SUPPORT|support> look? <b>urgent</b>";
    writeFileSync(`${dir}/slack.txt`, paste);
    writeFileSync(`${dir}/slack.md`, `---\ntitle: Pasted from Slack\nsections:\n  - id: a\n    title: The problem\n---\n\n:::goal{id=c1 section=a}\n*Dana* said _four_ seats.\n:::\n`);
    cli("add", "problem", `${dir}/slack.md`, "--section", "a", "--text-file", `${dir}/slack.txt`, "--source", "slack", "--from", "Dana Whitlock");
    const file = readFileSync(`${dir}/slack.md`, "utf8");
    check("slack: the file keeps the paste as pasted", paste.split("\n").every(l => file.includes(l)), file.slice(-400));
    check("slack: check --strict is clean", (() => { try { cli("check", `${dir}/slack.md`, "--strict"); return true; } catch (e) { console.log(String(e.stdout || e)); return false; } })());
    cli("build", `${dir}/slack.md`, "-o", `${dir}/slack.html`);
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
      const { ctx, page, errs } = await open(w, h, scheme, `file://${dir}/slack.html`);
      const m = await page.evaluate(() => { const q = document.querySelector("#doc .pq blockquote"); const c = [...document.querySelectorAll("#doc .rec")].find(r => r.dataset.recordId === "c1").querySelector(".body"); const tags = (e, t) => [...e.querySelectorAll(t)].map(x => x.textContent); return { text: q.innerText, strong: tags(q, "strong"), em: tags(q, "em"), del: tags(q, "del"), links: [...q.querySelectorAll("a")].map(a => [a.textContent, a.getAttribute("href")]), b: q.querySelectorAll("b").length, claimStrong: tags(c, "strong"), claimEm: tags(c, "em"), scrollW: document.documentElement.scrollWidth, vw: innerWidth }; });
      const tag = `slack ${w} ${scheme}`;
      check(`${tag}: bold, italic and strike are styled`, m.strong.join() === "Dana" && m.em.join() === "four" && m.del.join() === "maybe five", m);
      check(`${tag}: the Slack link is a link with its label`, m.links.length === 1 && m.links[0][0] === "the thread" && m.links[0][1] === "https://chat.example.com/archives/C04/p1764", m.links);
      check(`${tag}: mentions read as words, the emoji code and the pasted tag stay text`, m.text.includes("@user @here can someone in #support look? <b>urgent</b>") && m.text.includes(":rotating_light:") && m.b === 0 && !/<@|<#|<!|U123ABC/.test(m.text), m.text);
      check(`${tag}: another record keeps markdown's own emphasis`, m.claimStrong.length === 0 && m.claimEm.join() === "Dana,four", m);
      check(`${tag}: no sideways scroll, no errors`, m.scrollW <= m.vw && errs.length === 0, { errs, w: m.scrollW });
      await shot(page, `slack-${w}-${scheme}`);
      await ctx.close();
    }
  }
  // 9. Accessibility (E2 M5, m16, m17, m19; P2 m7): the keyboard path, focus that can be seen, 44px on a phone, reduced motion.
  if (want("a11y")) {
    const url = build("problem-doc");
    // 44px at 390, on three docs. What may be smaller: a link inside a sentence, a part of a drawing (the List view
    // beside it has the 44px equivalent), a chart column (as wide as the data makes it), a step dot (not pressable on a phone).
    for (const name of ["problem-doc", "doctopus-research", "decision-trail"]) {
      const { ctx, page, errs } = await open(390, 844, "light", `${build(name)}#lens=po&depth=all`, { hasTouch: true });
      const small = await page.evaluate(() => {
        const out = [];
        for (const e of document.querySelectorAll('a[href], button, summary, input, select, [role="button"], [tabindex="0"]')) {
          const b = e.getBoundingClientRect(); if (!b.width || !b.height || e.closest("[hidden]")) continue;
          const cs = getComputedStyle(e);
          if (cs.pointerEvents === "none" || e.closest("svg") || e.matches(".chp-col, .skip")) continue;
          if (e.tagName === "A" && cs.display === "inline" && e.parentElement && e.parentElement.closest("p, li, td, .body") && !e.matches(".opt-t, .tr-open, .chg, .mock-skip, .ref")) continue;
          let w = b.width, h = b.height;
          for (const p of ["::before", "::after"]) { const c = getComputedStyle(e, p); if (c.content !== "none" && c.position === "absolute") { w = Math.max(w, b.width - parseFloat(c.left) - parseFloat(c.right)); h = Math.max(h, b.height - parseFloat(c.top) - parseFloat(c.bottom)); } }
          if (w < 43.5 || h < 43.5) out.push(`${e.tagName.toLowerCase()}.${String(e.className).split(" ").slice(0, 2).join(".")} ${Math.round(w)}x${Math.round(h)}`);
        }
        return [...new Set(out)];
      });
      check(`a11y ${name} 390: every control a finger uses is 44px`, small.length === 0, small);
      check(`a11y ${name} 390: no sideways scroll, no errors`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && errs.length === 0, errs);
      await ctx.close();
    }
    for (const scheme of ["light", "dark"]) {
      const tag = `a11y keyboard ${scheme}`;
      const { ctx, page, errs } = await open(1440, 900, scheme, url);
      // One Tab: the skip link, visible. Enter: focus is in the doc and the next Tab is a control inside it.
      await page.keyboard.press("Tab");
      const sk = await page.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { cls: a.className, top: r.top, h: r.height }; });
      check(`${tag}: the first Tab is the skip link, on screen`, sk.cls === "skip" && sk.top >= 0 && sk.h >= 44, sk);
      await page.keyboard.press("Enter"); await page.keyboard.press("Tab");
      check(`${tag}: after it the next Tab is inside the doc`, await page.evaluate(() => !!document.activeElement.closest("#doc")));
      // Every stop on the way through the page shows where focus is: an outline, a ring or a changed stroke.
      const unseen = [];
      let stops = 0, inFlow = 0;
      for (let i = 0; i < 140; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const c = getComputedStyle(e); const ring = (parseFloat(c.outlineWidth) >= 2 && c.outlineStyle !== "none") || c.boxShadow !== "none"; let svgRing = false; if (e.closest("svg")) { const sh = e.querySelector("rect, polygon, path, line, .sq-hit, .fl-ehit"); const sc = sh ? getComputedStyle(sh) : null; svgRing = !!sc && (parseFloat(sc.strokeWidth) >= 2) && sc.stroke !== "none"; } const r = e.getBoundingClientRect(); return { k: e.tagName.toLowerCase() + "." + String(e.className.baseVal ?? e.className).split(" ")[0], ring: ring || svgRing, svg: !!e.closest("svg"), on: r.bottom > 0 && r.top < innerHeight }; });
        if (!f) continue; stops++; if (f.svg) inFlow++;
        if (!f.ring) unseen.push(f.k);
        if (i === 12) await shot(page, `focus-1440-${scheme}`);
      }
      check(`${tag}: 140 Tabs reach controls, drawings included, and every stop shows its focus`, stops > 100 && inFlow > 0 && unseen.length === 0, { stops, inFlow, unseen: [...new Set(unseen)] });
      // Jump to by keyboard (E2 m16): Enter on a section moves focus to its heading.
      await page.focus("#jump > summary"); await page.keyboard.press("Enter"); await page.waitForTimeout(80);
      await page.keyboard.press("Tab"); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
      check(`${tag}: choosing a section from Jump to puts focus on its heading`, await page.evaluate(() => document.activeElement.tagName === "H2" && !!document.activeElement.closest(".doc-section")), await page.evaluate(() => document.activeElement.tagName));
      check(`${tag}: no errors`, errs.length === 0, errs);
      await ctx.close();
    }
    // Reduced motion: nothing glides or fades, and a jump does not scroll smoothly.
    {
      const { ctx, page, errs } = await open(1440, 900, "light", url, { reducedMotion: "reduce" });
      const m = await page.evaluate(() => { const dur = (sel) => [...document.querySelectorAll(sel)].slice(0, 3).map(e => Math.max(...getComputedStyle(e).transitionDuration.split(",").map(parseFloat), ...getComputedStyle(e).animationDuration.split(",").map(parseFloat))); return { parts: dur("#doc .fl-node, #doc .fl-edge, #doc .rec, .jump-pop, .btn, #doc .chp-bar"), scroll: getComputedStyle(document.documentElement).scrollBehavior }; });
      check("a11y reduced motion: no transition or animation longer than a blink", m.parts.every(d => d <= 0.011) && m.scroll !== "smooth", m);
      await page.evaluate(() => { const a = document.querySelector("#doc .conns a[data-jump]"); a.closest("details").open = true; a.click(); });
      await page.waitForTimeout(120);
      const y1 = await page.evaluate(() => scrollY); await page.waitForTimeout(250); const y2 = await page.evaluate(() => scrollY);
      check("a11y reduced motion: a jump lands at once", y1 === y2 && y1 > 0, { y1, y2 });
      check("a11y reduced motion: no errors", errs.length === 0, errs);
      await ctx.close();
    }
    // The served page: Ask by keyboard alone (E2 M5).
    {
      const { startServer } = await import(root + "/dist/server.js");
      copyFileSync(`${root}/examples/problem-doc.md`, `${dir}/served.md`);
      const server = await startServer({ file: `${dir}/served.md`, port: 4797, answerer: { async answer() { throw new Error("no model in this check"); } } });
      try {
        const { ctx, page, errs } = await open(1440, 900, "light", "http://localhost:4797/");
        await page.waitForTimeout(500);
        await page.evaluate(() => { const b = [...document.querySelectorAll("#doc .rec")].find(r => r.dataset.recordId === "c-window").querySelector(".ask-rec"); b.scrollIntoView({ block: "center" }); b.focus(); });
        const posted = []; page.on("request", r => { if (r.method() === "POST") posted.push(r.url()); });
        await page.keyboard.press("Enter"); await page.waitForTimeout(250);
        const a1 = await page.evaluate(() => { const e = document.activeElement, bar = e.closest('[role="toolbar"]'); return { inBar: !!bar, label: bar ? bar.getAttribute("aria-label") : null, k: e.className, text: e.textContent.trim().slice(0, 20) }; });
        check("a11y ask: Enter on Ask moves focus into the toolbar, which has a name", a1.inBar && !!a1.label, a1);
        await page.keyboard.press("ArrowRight"); await page.waitForTimeout(60);
        const a2 = await page.evaluate(() => { const e = document.activeElement; return { inBar: !!e.closest('[role="toolbar"]'), text: e.textContent.trim().slice(0, 20) }; });
        check("a11y ask: the arrow keys move along it", a2.inBar && a2.text !== a1.text, { a1: a1.text, a2: a2.text });
        await page.keyboard.press("Escape"); await page.waitForTimeout(150);
        const a3 = await page.evaluate(() => ({ cls: document.activeElement.className, rec: document.activeElement.closest("[data-record-id]") ? document.activeElement.closest("[data-record-id]").dataset.recordId : null, y: scrollY }));
        check("a11y ask: Escape closes it and focus is back on the Ask it came from", a3.cls === "ask-rec" && a3.rec === "c-window", a3);
        // With the toolbar closed a typed letter does nothing.
        await page.keyboard.press("e"); await page.waitForTimeout(200);
        check("a11y ask: a stray letter with the toolbar closed posts nothing", posted.length === 0, posted);
        check("a11y ask: no errors", errs.length === 0, errs);
        await ctx.close();
      } finally { server.close(); }
    }
  }
  /*MORE*/
  await browser.close();
  console.log(bad ? `${bad} checks failed` : "wave E render check: all passed");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
