// Render check for wave A: the built page is self-contained and runs nothing a doc wrote.
// Run: npm run build && node scripts/render-check-safety.cjs [folder of extra hostile .md files ...]
//  1. Offline: the example doc (two diagram records, flows, a mock) built to a file and opened with the network
//     blocked, at 1440 and 390: zero requests, zero policy violations, diagrams drawn, the mock frame running.
//  2. Hostile links: a doc of obfuscated javascript:, data: and vbscript: links in every markdown form, built and
//     opened: no address outside the URL policy anywhere in the DOM (templates and frames included), every link
//     text clicked, no dialog, no script run.
//  3. Any folder given on the command line: each .md in it is built and scanned the same way.
//  4. A problem record with text pasted from Slack: links, bold and italic shown as such at 1440 and 390.
//  5. The built page behind a static web server (it must ask for nothing but itself), and the page from serve with
//     and without author mode: zero console errors and policy violations, the mock frame running, at 1440 and 390.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { execFileSync } = require("child_process");
const { mkdtempSync, mkdirSync, writeFileSync, readdirSync, copyFileSync, existsSync, cpSync } = require("fs");
const { tmpdir } = require("os");
const { join, basename } = require("path");
const root = process.cwd();
const cli = join(root, "dist", "cli.js");

(async () => {
  const dir = mkdtempSync(join(tmpdir(), "docto-safety-"));
  const out = join(root, "docs", "render-check");
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const check = (name, ok, extra = "") => { console.log(ok ? "  ok  " : "  FAIL", name, ok ? "" : extra); if (!ok) bad++; };
  const build = (md, html) => { try { execFileSync("node", [cli, "build", md, "-o", html], { stdio: "pipe" }); return true; } catch (e) { return String(e.stderr || e.message).split("\n")[0]; } };
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });

  /** Open a built file with every request but the file itself refused. Returns what the page did. */
  const open = async (html, w, h, hash = "") => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, offline: true });
    const page = await ctx.newPage();
    const seen = { requests: [], errors: [], dialogs: [], violations: [] };
    const self = "file://" + html;
    await ctx.route("**/*", (route) => { const u = route.request().url(); if (u.split("#")[0] === self) return route.continue(); seen.requests.push(u); return route.abort(); });
    page.on("request", (r) => { const u = r.url(); if (u.split("#")[0] !== self && !u.startsWith("data:") && !u.startsWith("about:") && !seen.requests.includes(u)) seen.requests.push(u); });
    page.on("pageerror", (e) => seen.errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") seen.errors.push(m.text()); });
    page.on("dialog", (d) => { seen.dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    await page.addInitScript(() => { window.__violations = []; document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI)); });
    await page.goto(self + hash);
    await page.waitForTimeout(500);
    const done = async () => { seen.violations = await page.evaluate(() => window.__violations).catch(() => []); await ctx.close(); return seen; };
    done.peek = async () => seen;
    return { ctx, page, seen, done };
  };

  /** Every address in the DOM, templates and same-page frames included, that the URL policy would refuse. */
  const scanDom = (page) => page.evaluate(() => {
    const ATTRS = ["href", "src", "action", "formaction", "xlink:href", "data", "poster", "background", "ping"];
    const allowed = (v, el) => /^#/.test(v) || /^https?:\/\/[^\s]+$/i.test(v) || /^mailto:[^\s]+$/i.test(v) || ((el.tagName === "IMG" || el.tagName === "LINK") && /^data:image\//.test(v));
    const badOnes = [];
    const walk = (rootNode) => {
      for (const el of rootNode.querySelectorAll("*")) {
        for (const a of el.attributes) {
          if (/^on/i.test(a.name)) badOnes.push(`<${el.tagName} ${a.name}>`);
          if (ATTRS.includes(a.name.toLowerCase()) && !allowed(a.value, el)) badOnes.push(`<${el.tagName} ${a.name}="${a.value.slice(0, 60)}">`);
        }
        if (el.tagName === "TEMPLATE") walk(el.content);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    return { bad: badOnes, scripts: document.querySelectorAll("script").length, pwned: window.__pwned === true };
  });

  // ---- 1. Offline, with diagrams ----
  cpSync(join(root, "examples"), join(dir, "examples"), { recursive: true });
  const exHtml = join(dir, "example.html");
  check("example builds", build(join(dir, "examples", "doctopus-research.md"), exHtml) === true);
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    console.log("offline", w);
    const { page, done } = await open(exHtml, w, h, "#lens=eng");
    for (const id of ["d-context", "d-sequence"]) {
      const rec = page.locator(`details[data-record-id="${id}"]`).first();
      check(`${id} is in the page`, (await rec.count()) === 1);
      if (!(await rec.evaluate((e) => e.open))) await rec.locator(":scope > summary").click();
      await rec.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const drawn = await rec.evaluate((e) => { const sv = e.querySelector("figure.diagram svg.fl-svg"); if (!sv) return null; const b = sv.getBoundingClientRect(); return { w: b.width, h: b.height, shapes: sv.querySelectorAll("rect,polygon,line,path").length, wired: !!e.querySelector(".fl[data-wired]"), listOnly: getComputedStyle(e.querySelector(".fl")).display === "none" }; });
      check(`${id} is drawn as SVG at build time (${drawn && Math.round(drawn.w)}x${drawn && Math.round(drawn.h)}, ${drawn && drawn.shapes} shapes)`, !!drawn && drawn.shapes > 4 && drawn.wired && (drawn.listOnly || (drawn.w > 200 && drawn.h > 60)), JSON.stringify(drawn));
      check(`${id} shows no Mermaid error or raw source`, (await rec.locator(".diagram-err, .diagram-src").count()) === 0);
      if (id === "d-context" || w === 1440) await rec.screenshot({ path: join(out, `offline-${id}-${w}.png`) });
    }
    // The mock frame is a sandboxed srcdoc frame under the page's policy: its script must still run.
    const mock = page.locator('details[data-record-id="m-ask"]').first();
    if (!(await mock.evaluate((e) => e.open))) await mock.locator(":scope > summary").click();
    await mock.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const frame = page.frames().find((f) => f !== page.mainFrame());
    const shown = frame ? await frame.evaluate(() => [...document.querySelectorAll("section[data-s]")].filter((s) => !s.hidden).map((s) => s.getAttribute("data-s"))) : null;
    check(`mock frame script runs under the policy (screen shown: ${shown})`, Array.isArray(shown) && shown.length === 1);
    await page.screenshot({ path: join(out, `offline-page-${w}.png`) });
    for (const lens of ["po", "vis"]) { await page.evaluate((l) => { location.hash = "lens=" + l; }, lens); await page.waitForTimeout(300); }
    const policy = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
    check("policy: default-src 'none', hashed script, connect-src 'none', no frame, media or worker address", /^default-src 'none'; script-src 'sha256-[^;]+; connect-src 'none'; img-src data:; style-src 'self' 'unsafe-inline'; font-src data:; frame-src 'none'; media-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'$/.test(policy), policy);
    const fonts = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === "loaded").length; });
    check(`embedded fonts load under font-src data: (${fonts} faces)`, fonts > 0);
    // Everything the page itself did is counted here, before the probe below trips the policy on purpose.
    const ownViolations = await page.evaluate(() => window.__violations.slice());
    const ownErrors = (await done.peek()).errors.slice();
    // The policy is live: an inline script and a fetch added now are both refused.
    const live = await page.evaluate(async () => { const s = document.createElement("script"); s.textContent = "window.__pwned=true"; document.head.appendChild(s); let fetched = "blocked"; try { await fetch("https://example.com/"); fetched = "allowed"; } catch (e) {} return { pwned: window.__pwned === true, fetched }; });
    check("an injected inline script does not run, a fetch is refused", !live.pwned && live.fetched === "blocked", JSON.stringify(live));
    const seen = await done();
    check(`zero requests (${seen.requests.filter((u) => !/example\.com/.test(u)).length})`, seen.requests.filter((u) => !/example\.com/.test(u)).length === 0, seen.requests.join(" "));
    check(`zero console errors and zero policy violations from the page (${ownErrors.length}, ${ownViolations.length})`, ownViolations.length === 0 && ownErrors.length === 0, [...ownErrors, ...ownViolations].join(" | "));
    check(`the probe was refused twice by the policy (${seen.violations.length - ownViolations.length} violations)`, seen.violations.length - ownViolations.length === 2, seen.violations.join(" | "));
    check("zero dialogs", seen.dialogs.length === 0);
  }

  // ---- 2. Hostile links ----
  const urls = ["javascript:window.__pwned=true;alert(1)", "JaVaScRiPt:window.__pwned=true;alert(1)", "java&#9;script:window.__pwned=true;alert(1)", "javascript&colon;window.__pwned=true;alert(1)", "&#1;javascript:window.__pwned=true;alert(1)", "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", "vbscript:msgbox(1)", "file:///etc/passwd", "//evil.example/x", "&#106;avascript:alert(1)", "javascript\\:alert(1)", "java%0ascript:alert(1)"];
  const forms = [(u) => `[click][rb]\n\n[rb]: ${u}`, (u) => `[click](${u})`, (u) => `[click](<${u}>)`, (u) => `<${u}>`, (u) => `![click](${u})`, (u) => `[click][]\n\n[click]: ${u}`, (u) => `[<img src=x onerror="window.__pwned=true">click](${u})`, (u) => `<a href="${u}" onclick="window.__pwned=true">click</a>`, (u) => `<iframe src="${u}"></iframe><form action="${u}"><button formaction="${u}">click</button></form>`, (u) => `![click][rb]\n\n[rb]: ${u}`];
  let n = 0;
  const types = ["claim", "risk", "term", "goal"];
  let md = `---\ntitle: Hostile links\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::summary{id=s1 section=a lens=po audience=po depth=summary}\nSee the [runbook][rb] for details.\n\n[rb]: javascript:window.__pwned=true;alert(document.title)\n:::\n\n:::claim{id=c0 section=a audience=po,eng,vis depth=summary}\nA claim.\n:::\n\n:::evidence{id=e0 section=a for=c0}\n[log][l]\n\n[l]: javascript:window.__pwned=true;alert(2)\n:::\n\n:::decision{id=d0 section=a audience=po,eng,vis date=2026-12-01 decided_by=Dana source=verbal}\n[thread][t]\n\n[t]: javascript:window.__pwned=true;alert(3)\n:::\n`;
  for (const u of urls) for (const f of forms) md += `\n:::${types[n % 4]}{id=h${n++} section=a audience=po,eng,vis depth=summary}\n${f(u)}\n:::\n`;
  const jobs = [["hostile corpus", join(dir, "hostile.md")]];
  writeFileSync(jobs[0][1], md);
  for (const folder of process.argv.slice(2)) for (const f of readdirSync(folder).filter((x) => x.endsWith(".md"))) { const to = join(dir, `extra-${basename(folder)}-${f}`); copyFileSync(join(folder, f), to); jobs.push([`${basename(folder)}/${f}`, to]); }
  console.log(`hostile: ${n} records in the corpus, ${jobs.length - 1} extra docs`);
  for (const [name, file] of jobs) {
    const html = file.replace(/\.md$/, ".html");
    const built = build(file, html);
    if (built !== true) { check(`${name}: refused at build (nothing to open)`, true); console.log("        ", String(built).slice(0, 140)); continue; }
    const { page, done } = await open(html, 1440, 900);
    let clicks = 0;
    for (const lens of ["po", "eng", "vis"]) {
      await page.evaluate((l) => { location.hash = "lens=" + l; }, lens);
      await page.waitForTimeout(250);
      await page.evaluate(() => { document.querySelectorAll("#doc details").forEach((d) => { d.open = true; }); document.querySelectorAll("#doc .doc-depth button[data-level=all]").forEach((b) => b.click()); });
      const dom = await scanDom(page);
      check(`${name} [${lens}]: no address outside the policy, no handler attribute`, dom.bad.length === 0, dom.bad.slice(0, 5).join(" "));
      // Click what a reader would click: every link, and every piece of body text that names a link.
      clicks += await page.evaluate(() => { let c = 0; for (const el of document.querySelectorAll("#doc .body a, #doc .body p, #doc .body li")) { if (el.tagName === "A" && /^(https?:|mailto:)/i.test(el.getAttribute("href") || "")) continue; el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); c++; } return c; });
      await page.waitForTimeout(100);
      const after = await scanDom(page);
      check(`${name} [${lens}]: nothing ran after ${clicks} clicks`, !after.pwned);
    }
    if (name === "hostile corpus") {
      const run = await page.evaluate(() => { const s = document.querySelector('[data-record-id="s1"] .body'); return s ? { html: s.innerHTML, links: s.querySelectorAll("a").length } : null; });
      await page.evaluate(() => { location.hash = "lens=po"; });
      await page.waitForTimeout(250);
      const po = await page.evaluate(() => { const s = document.querySelector('[data-record-id="s1"] .body'); return s ? { text: s.textContent.trim(), links: s.querySelectorAll("a").length } : null; });
      check(`the E1 repro: "runbook" is plain text (${po && po.text})`, !!po && po.links === 0 && /See the runbook for details\./.test(po.text), JSON.stringify(po || run));
      await page.screenshot({ path: join(out, "safety-hostile-1440.png") });
    }
    const seen = await done();
    check(`${name}: zero dialogs, zero requests, zero violations (${seen.dialogs.length}/${seen.requests.length}/${seen.violations.length})`, seen.dialogs.length === 0 && seen.requests.length === 0 && seen.violations.length === 0, [...seen.dialogs, ...seen.requests, ...seen.violations].slice(0, 4).join(" | "));
  }
  // ---- 5. The built page on a static web host, and the served and author pages, under the policy ----
  console.log("over http");
  {
    const http = require("http");
    const { readFileSync } = require("fs");
    const hits = [];
    const stat = http.createServer((req, res) => { hits.push(req.url); if (req.url === "/example.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(readFileSync(exHtml)); } else { res.writeHead(404); res.end(); } });
    await new Promise((r) => stat.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${stat.address().port}`;
    const watch = async (url, w, steps) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      const reqs = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("request", (r) => { if (!r.url().startsWith("data:")) reqs.push(r.url().replace(/^https?:\/\/[^/]+/, "")); });
      await page.addInitScript(() => { window.__violations = []; document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI)); });
      await page.goto(url);
      await page.waitForTimeout(700);
      const extra = steps ? await steps(page) : null;
      const violations = await page.evaluate(() => window.__violations);
      const mock = page.locator('details[data-record-id="m-ask"]').first();
      let shown = null;
      if (await mock.count()) {
        if (!(await mock.evaluate((e) => e.open))) await mock.locator(":scope > summary").click();
        await mock.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        const frame = page.frames().find((f) => f !== page.mainFrame());
        shown = frame ? await frame.evaluate(() => [...document.querySelectorAll("section[data-s]")].filter((x) => !x.hidden).length) : null;
      }
      const v2 = await page.evaluate(() => window.__violations);
      await ctx.close();
      return { errors, reqs, violations: [...violations, ...v2.slice(violations.length)], shown, extra };
    };
    for (const w of [1440, 390]) {
      hits.length = 0;
      const r = await watch(`${base}/example.html#lens=eng`, w);
      check(`built page on a static host at ${w}: one request (the page), none to /reviews (${r.reqs.join(" ")})`, r.reqs.length === 1 && hits.filter((h) => h !== "/example.html").length === 0, hits.join(" "));
      check(`built page on a static host at ${w}: zero console errors, zero violations, mock frame runs`, r.errors.length === 0 && r.violations.length === 0 && r.shown === 1, JSON.stringify(r));
    }
    stat.close();
    const { startServer } = await import("file://" + join(root, "dist", "server.js"));
    const { STORAGE_PREFIX } = await import("file://" + join(root, "dist", "brand.js"));
    for (const author of [false, true]) {
      const srv = await startServer({ file: join(dir, "examples", "doctopus-research.md"), port: 0, answerer: null, ...(author ? { author: true } : {}) });
      const url = `http://127.0.0.1:${srv.address().port}/`;
      for (const w of [1440, 390]) {
        const r = await watch(url + "#lens=eng", w, async (page) => page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.replace(/'sha256-[^']+'/g, "H")));
        const name = author ? "author page" : "served page";
        check(`${name} at ${w}: policy keeps connect-src 'self' (${r.extra})`, /^default-src 'none'; script-src H( H)*; connect-src 'self'; /.test(r.extra || ""));
        check(`${name} at ${w}: asks its own server for reviews (${r.reqs.filter((x) => x !== "/").join(" ")})`, r.reqs.some((x) => x.startsWith("/reviews")));
        check(`${name} at ${w}: zero console errors, zero violations, mock frame runs`, r.errors.length === 0 && r.violations.length === 0 && r.shown === 1, JSON.stringify({ e: r.errors, v: r.violations, shown: r.shown }));
      }
      // The selection toolbar and the comments panel (the page script's Ask half) run under the hashed-script policy. The calm reader's toolbar has one action, Comment; the author page keeps the fuller set.
      for (const w of [1440, 390]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(String(e)));
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        await page.addInitScript(() => { window.__violations = []; document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(e.violatedDirective + " " + e.blockedURI)); });
        // A reader who has given a name before (the page asks once, then remembers).
        await ctx.addInitScript((k) => { try { localStorage.setItem(k, "Priya"); } catch (e) {} }, `${STORAGE_PREFIX}-name`);
        await page.goto(url);
        await page.waitForTimeout(600);
        await page.evaluate(() => { const p = document.querySelector(".rec .body p"); p.scrollIntoView({ block: "center" }); const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode(); const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, Math.min(30, t.length)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
        await page.waitForTimeout(700);
        const bar = await page.evaluate(() => { const pop = document.getElementById("ask-pop"); const b = pop.getBoundingClientRect(); return { hidden: pop.hidden, buttons: pop.querySelectorAll(".slots button").length, comment: !!pop.querySelector('.slots button[data-slot="comment"]'), inside: b.left >= 0 && b.right <= document.documentElement.clientWidth }; });
        const name = author ? "author page" : "served page";
        check(`${name} at ${w}: selecting text shows the toolbar (${bar.buttons} buttons)`, !bar.hidden && bar.buttons >= (author ? 3 : 1) && bar.comment && bar.inside, JSON.stringify(bar));
        await page.screenshot({ path: join(out, `csp-${author ? "author" : "serve"}-toolbar-${w}.png`) });
        // Leave a comment through the toolbar (it is posted to the page's own server), then open the list.
        await page.locator('button[data-slot="comment"]').click();
        await page.fill("#ask-text", "Checked under the script policy.");
        await page.locator("#ask-more .go").click();
        await page.waitForTimeout(600);
        const saved = await page.evaluate(() => document.querySelectorAll(".query").length);
        check(`${name} at ${w}: a comment is posted and shown on the page (${saved})`, saved >= 1);
        await page.evaluate(() => { getSelection().removeAllRanges(); scrollTo(0, 0); });
        // The author page keeps the list under More; the reader's bar shows it once there is a comment.
        if (await page.evaluate(() => !!document.querySelector("#more-pop #asks-btn"))) await page.locator("#more-btn").click();
        await page.locator("#asks-btn").click();
        await page.waitForTimeout(400);
        const panel = await page.evaluate(() => { const e = document.querySelector(".asks-panel, #asks-panel"); return e ? { hidden: e.hidden, text: e.textContent.trim().slice(0, 60) } : null; });
        check(`${name} at ${w}: the comments panel opens (${panel && panel.text})`, !!panel && !panel.hidden, JSON.stringify(panel));
        await page.screenshot({ path: join(out, `csp-${author ? "author" : "serve"}-panel-${w}.png`) });
        const violations = await page.evaluate(() => window.__violations);
        check(`${name} at ${w}: toolbar and panel with zero console errors and zero violations`, errors.length === 0 && violations.length === 0, JSON.stringify({ errors, violations }));
        await ctx.close();
      }
      srv.close();
    }
  }

  // ---- 4. Pasted Slack text in a problem record ----
  console.log("slack paste");
  const slackMd = join(dir, "slack.md");
  writeFileSync(slackMd, `---\ntitle: Slack paste\nsections:\n  - id: a\n    title: Problem\n---\n\n:::problem{id=p1 section=a audience=po,eng,vis depth=summary source=slack from="Dana" date=2026-12-02 status=approved}\n*Dana* 10:42\nThird time this month :rotating_light: a buyer paid for _four_ seats, see <https://chat.example.com/archives/C04/p1764|the thread> and <javascript:window.__pwned=true|this one>.\n\n<@U123ABC> <!here> can someone in <#C04SUPPORT|support> look? ~not yet~ HOLD_TTL_SECONDS=600\n:::\n\n:::claim{id=c1 section=a audience=po,eng,vis depth=summary}\nSee <https://example.com/a|the runbook> and cc <@U123ABC>.\n:::\n`);
  check("slack doc builds", build(slackMd, join(dir, "slack.html")) === true);
  for (const w of [1440, 390]) {
    const { page, done } = await open(join(dir, "slack.html"), w, 844);
    const q = await page.evaluate(() => { const b = document.querySelector("#doc .pq blockquote"); const c = document.querySelector('#doc [data-record-id="c1"] .body'); return b && c ? { text: b.textContent, links: [...b.querySelectorAll("a")].map((a) => a.getAttribute("href")), strong: b.querySelectorAll("strong").length, em: b.querySelectorAll("em").length, del: b.querySelectorAll("del").length, wide: document.documentElement.scrollWidth > innerWidth, claim: c.textContent.trim(), claimLinks: c.querySelectorAll("a").length } : null; });
    check(`quote at ${w}: one link (the allowed one), bold, italic, strike, no angle markup, no sideways scroll`, !!q && q.links.length === 1 && q.links[0] === "https://chat.example.com/archives/C04/p1764" && q.strong === 1 && q.em === 1 && q.del === 1 && !/<https|<@|<!here|\|the thread/.test(q.text) && /HOLD_TTL_SECONDS=600/.test(q.text) && /\u{1F6A8}/u.test(q.text) && !q.wide, JSON.stringify(q));
    check(`claim at ${w}: Slack link is a link, mention is text`, !!q && q.claimLinks === 1 && q.claim === "See the runbook and cc @user.", JSON.stringify(q && q.claim));
    await page.locator("#doc .pq").first().screenshot({ path: join(out, `slack-quote-${w}.png`) });
    const seen = await done();
    check(`slack ${w}: zero dialogs, requests, violations`, seen.dialogs.length + seen.requests.length + seen.violations.length === 0);
  }
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "all ok");
  process.exit(bad ? 1 : 0);
})();
