// Render check for wave F: a flow on a 320 and a 390 phone (nothing cut: it fits, or its frame scrolls sideways),
// a long title in the sticky header at 200% zoom, and the approval hint and "approved by" line.
// Real Chrome on the built file and the served author page.
// Run: npm run build && node scripts/render-check-wavef.cjs [section ...]   (sections: flow title approval)
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const only = new Set(process.argv.slice(2));
const want = (s) => !only.size || only.has(s);
(async () => {
  const { mkdtempSync, writeFileSync, copyFileSync, cpSync } = require("fs");
  const { execFileSync, spawn } = require("child_process");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-wf-"));
  const cli = (...a) => execFileSync("node", [root + "/dist/cli.js", ...a], { encoding: "utf8", cwd: dir });
  cpSync(`${root}/examples/assets`, `${dir}/assets`, { recursive: true });
  const build = (name) => { copyFileSync(`${root}/examples/${name}.md`, `${dir}/${name}.md`); cli("build", `${name}.md`, "-o", `${name}.html`); return `file://${dir}/${name}.html`; };
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  // The shots kept in the repo (at most six): the rest go to SHOTS_DIR when it is set.
  const KEEP = new Set(["flow-320-light", "flow-320-scrolled-dark", "title-720x450-light", "title-320-dark", "approval-author-1440-light", "approval-meta-390-dark"]);
  const scratch = process.env.SHOTS_DIR || "";
  let bad = 0;
  const check = (what, ok, detail) => { if (!ok) { bad++; console.log("FAIL", what, detail === undefined ? "" : JSON.stringify(detail)); } };
  const shot = async (page, name, opts = {}) => { if (KEEP.has(name)) await page.screenshot({ path: `${out}wavef-${name}.png`, ...opts }); else if (scratch) await page.screenshot({ path: `${scratch}/wavef-${name}.png`, ...opts }); };
  const open = async (w, h, scheme, url, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, ...extra });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|ERR_/.test(m.text()) && errs.push(m.text()));
    if (url) { await page.goto(url); await page.waitForTimeout(400); }
    return { ctx, page, errs };
  };

  // 1. A flow on a phone (RETEST N7): at 320 the decision diamond and the right-hand label were cut at the frame's edges.
  if (want("flow")) {
    for (const [name, rec] of [["problem-doc", "f-checkout"], ["doctopus-research", "f-ask"]]) {
      const url = build(name);
      for (const [w, h] of [[320, 640], [390, 844]]) for (const scheme of ["light", "dark"]) {
        const tag = `flow ${name} ${w} ${scheme}`;
        const { ctx, page, errs } = await open(w, h, scheme, `${url}#lens=eng&depth=all&r=${rec}`, { hasTouch: true });
        await page.waitForTimeout(500);
        const measure = () => page.evaluate((id) => {
          const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), fl = r.querySelector(".flowrec > .fl"), svg = fl.querySelector("svg");
          const f = fl.getBoundingClientRect(), s = svg.getBoundingClientRect();
          const parts = [...svg.querySelectorAll(".fl-node, .fl-elabel")].filter(e => e.getBoundingClientRect().width > 0).map(e => { const b = e.getBoundingClientRect(); return { what: e.classList.contains("fl-node") ? "box " + e.dataset.id : "label " + e.textContent, l: b.left - s.left, r: b.right - s.left, w: b.width, seenL: b.left - f.left, seenR: b.right - f.left }; });
          const k = s.width / svg.viewBox.baseVal.width;
          const px = [...svg.querySelectorAll("text")].filter(t => t.getBoundingClientRect().width > 0).map(t => parseFloat(getComputedStyle(t).fontSize) * k);
          const hint = fl.querySelector(".fl-hint");
          const tools = fl.querySelector(".fl-tools").getBoundingClientRect();
          return { scroll: fl.classList.contains("fl-scroll"), frame: fl.clientWidth, scrollW: fl.scrollWidth, left: fl.scrollLeft, svgW: s.width, parts, minPx: Math.min(...px), hint: hint.hidden ? "" : hint.textContent, tools: [tools.left - f.left, tools.right - f.left], pageW: document.documentElement.scrollWidth, vw: innerWidth, touch: getComputedStyle(svg).touchAction };
        }, rec);
        const m = await measure();
        // Every box and every label lies inside the width the frame can show or scroll to.
        check(`${tag}: no box or label is outside the scroll area`, m.parts.every(p => p.l >= -0.5 && p.r <= m.scrollW + 0.5), m.parts.filter(p => p.l < -0.5 || p.r > m.scrollW + 0.5));
        check(`${tag}: labels are 11px or more on the glass`, m.minPx >= 10.95, m.minPx);
        check(`${tag}: the page itself does not scroll sideways`, m.pageW <= m.vw, m.pageW);
        check(`${tag}: the tools stay in the frame`, m.tools[0] >= -0.5 && m.tools[1] <= m.frame + 2, m.tools);
        if (!m.scroll) {
          check(`${tag}: it fits, so every box and label is in the frame as it opens`, m.parts.every(p => p.seenL >= -0.5 && p.seenR <= m.frame + 2.5) && !m.hint, { hint: m.hint, cut: m.parts.filter(p => p.seenL < -0.5 || p.seenR > m.frame + 2.5) });
        } else {
          check(`${tag}: the frame scrolls and says so`, m.scrollW > m.frame + 1 && /Swipe sideways/.test(m.hint), { scrollW: m.scrollW, frame: m.frame, hint: m.hint });
          check(`${tag}: a finger can move it sideways and the page down`, m.touch === "pan-x pan-y", m.touch);
          // Each box and label is whole in the frame at some scroll position: scroll to it and look.
          const unseen = [];
          for (const p of m.parts) {
            await page.evaluate(([id, to]) => { const fl = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".flowrec > .fl"); fl.scrollLeft = to; }, [rec, Math.max(0, (p.l + p.r) / 2 - m.frame / 2)]);
            const now = (await measure()).parts.find(q => q.what === p.what);
            if (!(now.seenL >= -0.5 && now.seenR <= m.frame + 2.5) && p.w <= m.frame) unseen.push({ what: p.what, l: now.seenL, r: now.seenR });
          }
          check(`${tag}: every box and label is whole in the frame once scrolled to`, unseen.length === 0, unseen);
          check(`${tag}: no box is wider than the frame`, m.parts.filter(p => p.what.startsWith("box")).every(p => p.w <= m.frame), m.parts.filter(p => p.w > m.frame));
          await page.evaluate(([id]) => { const fl = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".flowrec > .fl"); fl.scrollLeft = 0; fl.scrollIntoView({ block: "center" }); }, [rec]);
          await page.waitForTimeout(150);
          if (name === "problem-doc") await shot(page, `flow-${w}-${scheme}`);
          await page.evaluate(([id]) => { const fl = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id).querySelector(".flowrec > .fl"); fl.scrollLeft = fl.scrollWidth; }, [rec]);
          await page.waitForTimeout(150);
          if (name === "problem-doc") await shot(page, `flow-${w}-scrolled-${scheme}`);
          // Playback: the step it is on is brought into the frame.
          const steps = await page.evaluate(async ([id]) => {
            const r = [...document.querySelectorAll("#doc .rec")].find(x => x.dataset.recordId === id), fl = r.querySelector(".flowrec > .fl"), next = r.querySelector(".pb-next"), f = () => fl.getBoundingClientRect();
            const off = [];
            for (let i = 0; i < 12 && next && !next.disabled; i++) {
              next.click(); await new Promise(res => setTimeout(res, 60));
              for (const e of fl.querySelectorAll(".fl-node.pb-now")) { const b = e.getBoundingClientRect(); if (b.left < f().left - 1 || b.right > f().right + 1) off.push(e.dataset.id); }
            }
            return off;
          }, [rec]);
          check(`${tag}: the box playback is on is in the frame`, steps.length === 0, steps);
        }
        if (w === 390 && name === "problem-doc") check(`${tag}: at 390 the checkout flow fits without scrolling`, !m.scroll, m.scrollW);
        if (w === 320 && name === "problem-doc") check(`${tag}: at 320 the checkout flow scrolls (it cannot fit at 11px)`, m.scroll, m.svgW);
        check(`${tag}: no page errors`, errs.length === 0, errs);
        await ctx.close();
      }
    }
  }

  // 2. A long title (RETEST N8): 200 unbroken characters made the sticky header 390 of 450 px at 200% zoom.
  if (want("title")) {
    const LONG = "A".repeat(200), WORDS = "Seat holds expire before the buyer has finished paying when the bank asks for a second approval step and takes its time";
    const made = {};
    for (const [key, title] of [["long", LONG], ["words", WORDS], ["short", "Seat holds"]]) {
      cli("new", `t-${key}.md`, "--title", title, "--section", "a:Alpha");
      cli("add", "claim", `t-${key}.md`, "--section", "a", "--text", "A hold lasts ten minutes. ".repeat(30));
      cli("build", `t-${key}.md`, "-o", `t-${key}.html`);
      made[key] = [`file://${dir}/t-${key}.html`, title];
    }
    // 720x450 is a 1440x900 window at 200% zoom (the report's repro). 320 is the narrowest width the page is laid out for.
    for (const [w, h] of [[720, 450], [1440, 900], [390, 844], [320, 640]]) for (const scheme of ["light", "dark"]) for (const key of ["long", "words", "short"]) {
      const tag = `title ${key} ${w}x${h} ${scheme}`;
      const [url, title] = made[key];
      const { ctx, page, errs } = await open(w, h, scheme, url);
      const m = await page.evaluate(() => {
        const bar = document.querySelector(".bar").getBoundingClientRect(), h1 = document.querySelector(".bar h1"), tm = document.querySelector(".title-m");
        const shown = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
        const hb = h1.getBoundingClientRect(), tb = tm.getBoundingClientRect();
        return { barH: bar.height, vh: innerHeight, vw: innerWidth, pageW: document.documentElement.scrollWidth, h1: shown(h1), h1H: hb.height, lineH: parseFloat(getComputedStyle(h1).lineHeight), cut: h1.scrollHeight > h1.clientHeight + 1, tip: h1.getAttribute("title"), body: shown(tm), bodyText: tm.textContent, bodyR: tb.right, marked: document.body.classList.contains("title-cut"), sticky: getComputedStyle(document.querySelector(".bar")).position };
      });
      check(`${tag}: the page does not scroll sideways`, m.pageW <= m.vw, m.pageW);
      check(`${tag}: the sticky header is at most a third of the window (and under 140px)`, m.barH <= Math.max(m.vh / 3, 70) && m.barH <= 140, { barH: m.barH, vh: m.vh });
      check(`${tag}: the header keeps the whole title as its tooltip`, m.tip === title, m.tip);
      if (m.h1) check(`${tag}: the header heading is two lines at most`, m.h1H <= m.lineH * 2 + 2, { h: m.h1H, line: m.lineH });
      // Wherever the header does not show the whole title, the body does.
      const whole = m.h1 && !m.cut;
      check(`${tag}: the whole title is readable: in the header, or under it`, whole ? !m.body && !m.marked : m.body && m.bodyText === title && m.bodyR <= m.vw + 0.5, { h1: m.h1, cut: m.cut, body: m.body, marked: m.marked, bodyR: m.bodyR });
      if (key === "short" && w >= 700) check(`${tag}: a short title is not repeated under the header`, !m.body && !m.cut, m);
      // Scrolled: the header still leaves the text readable under it.
      await page.evaluate(() => scrollTo(0, 400)); await page.waitForTimeout(150);
      const left = await page.evaluate(() => innerHeight - document.querySelector(".bar").getBoundingClientRect().bottom);
      check(`${tag}: scrolled, at least half the window is left for the text`, left >= m.vh / 2, left);
      if (key === "long") await shot(page, `title-${w}x${h}-${scheme}`);
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(100);
      if (key === "long" && w === 320) await shot(page, `title-320-${scheme}`);
      check(`${tag}: no page errors`, errs.length === 0, errs);
      await ctx.close();
    }
  }

  /*APPROVAL*/
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "wave F render check OK");
  process.exit(bad ? 1 : 0);
})();
