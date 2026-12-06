// Render check for the library (slice 6). Run: npm run build && node scripts/render-check-library.cjs
// Builds a library in a scratch folder from copies of the three examples and, when they are on this machine, two real
// docs (never the originals), plus a hostile doc, a stale doc and a doc that does not parse. Walks the built files in
// Chrome at 390 and 1440, light and dark, then the same library through `library --serve`.
// DOCTO_REAL_DOCS=<a.md>:<b.md> adds copies of real docs from this machine (the committed screenshots were made with two).
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { cpSync, mkdtempSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } = require("fs");
const { tmpdir } = require("os");
const { join } = require("path");
const root = process.cwd();
const shots = root + "/docs/render-check/";

const HOSTILE = `---
title: "<script>window.pwned=1</script><img src=x onerror=window.pwned=2> \\"quoted\\" 'single' \\u202Eevil\\u202C \\u0645\\u0631\\u062D\\u0628\\u0627 \\U0001F419 ${"long ".repeat(30)}${"L".repeat(9700)}"
status: decided
owner: "<b onmouseover=window.pwned=3>Eve</b>"
tags: ["<script>window.pwned=4</script>", "\\u202Ertl\\u202C \\u05E9\\u05DC\\u05D5\\u05DD", "\\U0001F419\\U0001F468\\u200D\\U0001F469\\u200D\\U0001F467", "plain-tag"]
sections:
  - id: s
    title: "<img src=x onerror=window.pwned=5> Findings"
---

:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}
Needle one <script>window.pwned=6</script> "quotes" 'single' ‮evil‬ مرحبا \u{1F419} javascript:alert(1) <img src=x onerror=window.pwned=7>
:::

:::decision{id=d1 section=s audience=po,eng,vis depth=summary status=approved date=2026-11-30 source=verbal}
Verdict <script>window.pwned=8</script> </script><!-- <style>*{display:none}</style> "quoted"
:::
`;
const doc = (title, status, body) => `---\ntitle: ${JSON.stringify(title)}\n${status ? `status: ${status}\n` : ""}sections:\n  - id: s\n    title: Findings\n---\n\n${body}`;
const CLAIM = `:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nOrganisers still export attendee lists by hand every Monday.\n:::\n`;

(async () => {
  const { writeLibrary } = await import(root + "/dist/library.js");
  const { startLibraryServer } = await import(root + "/dist/library-server.js");
  const lib = mkdtempSync(join(tmpdir(), "docto-library-"));
  const out = join(lib, "out");
  for (const f of ["decision-trail.md", "doctopus-research.md", "problem-doc.md"]) writeFileSync(join(lib, f), readFileSync(join(root, "examples", f)));
  cpSync(root + "/examples/assets", join(lib, "assets"), { recursive: true });
  let realDocs = 0;
  for (const from of (process.env.DOCTO_REAL_DOCS || "").split(":").filter(Boolean)) {
    const before = statSync(from).mtimeMs;
    mkdirSync(join(lib, "real"), { recursive: true });
    writeFileSync(join(lib, "real", `doc-${++realDocs}.md`), readFileSync(from));
    if (statSync(from).mtimeMs !== before) throw new Error("an original doc was touched");
  }
  writeFileSync(join(lib, "hostile.md"), HOSTILE);
  writeFileSync(join(lib, "exports.md"), doc("Attendee exports", "researching", CLAIM));
  const old = new Date(2026, 2, 1, 12);
  utimesSync(join(lib, "exports.md"), old, old);
  writeFileSync(join(lib, "broken.md"), doc("Broken", "", `:::claim{id=c1 section=nowhere}\nx\n:::\n`));
  mkdirSync(join(lib, "node_modules/pkg"), { recursive: true });
  writeFileSync(join(lib, "node_modules/pkg/doc.md"), doc("Should never be listed", "", CLAIM));
  const res = writeLibrary(lib, out, { now: new Date(2026, 11, 7, 12) });
  if (!res.ok) throw new Error(res.error);
  const docs = res.lib.entries.length;
  const indexBytes = statSync(join(out, "index.html")).size;
  console.log("library", docs, "docs,", realDocs, "real,", "index.html", indexBytes, "bytes,", res.written.length, "files");

  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  let bad = 0;
  const fail = (what) => { bad++; console.log("FAIL", what); };
  const open = async (w, h, scheme, url) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = [];
    const asked = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    page.on("request", (r) => { if (!r.url().startsWith("file://") && !r.url().startsWith("data:") && !r.url().startsWith("http://127.0.0.1:")) asked.push(r.url()); });
    await page.goto(url);
    return { ctx, page, errs, asked };
  };
  const wide = async (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const visible = (page, sel) => page.locator(sel).evaluateAll((els) => els.filter((e) => !e.hidden && !e.closest("[hidden]")).length);
  const index = "file://" + join(out, "index.html");

  for (const [w, h] of [[390, 844], [1440, 900]]) {
    for (const scheme of ["light", "dark"]) {
      const { ctx, page, errs, asked } = await open(w, h, scheme, index);
      const tag = `${w} ${scheme}`;
      // Index: every doc is a card, nothing wider than the screen, the hostile title is text.
      const cards = await visible(page, "#lib-docs > .card");
      if (cards !== docs) fail(`${tag}: ${cards} cards for ${docs} docs`);
      if (await page.locator(".card", { hasText: "Should never be listed" }).count()) fail(`${tag}: a doc from node_modules is listed`);
      if (await wide(page)) fail(`${tag}: index scrolls sideways`);
      if (await page.evaluate(() => window.pwned)) fail(`${tag}: hostile text ran`);
      if (await page.locator("main script, main img, main b, main style").count()) fail(`${tag}: hostile text became an element`);
      const small = await page.locator("#lib button, #lib select, #lib input, #theme").evaluateAll((els) => els.filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 44)).map((e) => e.outerHTML.slice(0, 60)));
      if (small.length) fail(`${tag}: controls under 44px: ${small.join(" | ")}`);
      const low = (sel) => page.locator(sel).evaluateAll((els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => `${e.textContent.slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`));
      const lowCards = await low("a.card-t");
      if (lowCards.length) fail(`${tag}: card links under 44px tall: ${lowCards.slice(0, 4).join(" | ")}`);
      if (w === 390 && scheme === "light") await page.screenshot({ path: `${shots}library-390-index.png` });
      if (w === 1440 && scheme === "light") await page.screenshot({ path: `${shots}library-1440-index.png` });

      // Search: "/" focuses, typing narrows, the snippet marks the match, hostile snippets are text.
      await page.keyboard.press("/");
      if (!(await page.evaluate(() => document.activeElement && document.activeElement.id === "lib-q"))) fail(`${tag}: / did not focus search`);
      await page.keyboard.type("needle");
      await page.waitForTimeout(300);
      if ((await visible(page, "#lib-docs > .card")) !== 1) fail(`${tag}: search for needle did not leave one card`);
      const snip = page.locator("#lib-docs > .card:not([hidden]) .card-s").first();
      if (!(await snip.textContent()).includes("<script>window.pwned=6</script>")) fail(`${tag}: the hostile snippet is not shown as text`);
      if ((await snip.locator("mark").count()) !== 1 || (await page.evaluate(() => window.pwned))) fail(`${tag}: snippet mark or hostile snippet`);
      await page.fill("#lib-q", "hold");
      await page.waitForTimeout(300);
      const found = await visible(page, "#lib-docs > .card");
      if (found < 1 || found >= docs) fail(`${tag}: search for hold shows ${found} of ${docs}`);
      if ((await page.locator("#lib-docs > .card:not([hidden]) .card-s mark").count()) < found) fail(`${tag}: a result has no marked snippet`);
      if (await wide(page)) fail(`${tag}: search results scroll sideways`);
      if (w === 1440 && scheme === "light") await page.screenshot({ path: `${shots}library-1440-search.png` });
      if (w === 390 && scheme === "dark") await page.screenshot({ path: `${shots}library-390-search-dark.png` });

      // Keyboard: down to the first result, Enter opens the doc, and its Library link comes back.
      await page.focus("#lib-q");
      await page.keyboard.press("ArrowDown");
      const firstHref = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("href"));
      if (!firstHref || !/\.html$/.test(firstHref)) fail(`${tag}: arrow down did not reach a result (${firstHref})`);
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => u.pathname.endsWith("/" + firstHref), { timeout: 5000 }).catch(() => fail(`${tag}: Enter opened ${page.url()}`));
      const back = page.locator("a.lib-back");
      if ((await back.count()) !== 1 || !(await back.isVisible())) fail(`${tag}: the doc has no visible Library link`);
      if (await wide(page)) fail(`${tag}: the doc with a Library link scrolls sideways`);
      const bh = await back.evaluate((e) => e.getBoundingClientRect().height);
      if (bh < 44) fail(`${tag}: Library link is ${bh}px tall`);
      if (w === 390 && scheme === "light") await page.screenshot({ path: `${shots}library-390-doc-link.png` });
      await back.click();
      await page.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout: 5000 }).catch(() => fail(`${tag}: Library link went to ${page.url()}`));

      // Decisions: every decision, newest first, state chips filter, a row opens the doc at the record.
      await page.click('button[data-view="decisions"]');
      const rows = await visible(page, "#lib-decs > .dec");
      if (rows < 5) fail(`${tag}: only ${rows} decisions listed`);
      const dates = await page.locator("#lib-decs > .dec:not([hidden]) .dec-d").allTextContents();
      const stamp = (t) => (t === "No date" ? -1 : Date.parse(t + " UTC"));
      if (dates.some((d, i) => i > 0 && stamp(d) > stamp(dates[i - 1]))) fail(`${tag}: decisions are not newest first`);
      if (await wide(page)) fail(`${tag}: decisions scroll sideways`);
      const lowDecs = await low("a.dec-t");
      if (lowDecs.length) fail(`${tag}: decision links under 44px tall: ${lowDecs.slice(0, 4).join(" | ")}`);
      if (w === 1440 && scheme === "dark") await page.screenshot({ path: `${shots}library-1440-decisions-dark.png` });
      const made = page.locator('#lib-states button[data-state="made"]');
      await made.click();
      const states = await page.locator("#lib-decs > .dec:not([hidden])").evaluateAll((els) => [...new Set(els.map((e) => e.dataset.state))]);
      if (states.length !== 1 || states[0] !== "made") fail(`${tag}: the Made chip shows ${states}`);
      await made.click();
      const row = page.locator('#lib-decs > .dec:not([hidden]) a.dec-t[href^="decision-trail.html#r="]').first();
      const rowHref = await row.getAttribute("href");
      await row.click();
      await page.waitForURL((u) => u.pathname.endsWith("/decision-trail.html"), { timeout: 5000 }).catch(() => fail(`${tag}: a decision row opened ${page.url()}`));
      await page.waitForTimeout(400);
      const id = decodeURIComponent(rowHref.split("#r=")[1]);
      const landed = await page.evaluate((rid) => { const r = [...document.querySelectorAll("#doc [data-record-id]")].find((e) => e.getAttribute("data-record-id") === rid); if (!r) return "missing"; const b = r.getBoundingClientRect(); return r.closest("[hidden]") ? "hidden" : b.top < innerHeight && b.bottom > 0 ? "ok" : "off screen"; }, id);
      if (landed !== "ok") fail(`${tag}: ${rowHref} landed ${landed}`);
      await page.goBack();
      await page.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout: 5000 }).catch(() => fail(`${tag}: Back went to ${page.url()}`));
      await page.waitForSelector("#lib-attn");

      // Needs attention, then a search with no result and the way back.
      await page.click("#lib-attn");
      const attn = await visible(page, "#lib-docs > .card");
      const withReason = await visible(page, "#lib-docs > .card .card-a");
      if (attn < 1 || attn !== withReason) fail(`${tag}: needs attention shows ${attn} cards, ${withReason} with a reason`);
      if (!(await page.locator("#lib-docs > .card:not([hidden])", { hasText: "No change for 281 days" }).count())) fail(`${tag}: the stale doc is not under needs attention`);
      if (w === 390 && scheme === "light") await page.screenshot({ path: `${shots}library-390-attention.png` });
      await page.fill("#lib-q", "xylophone quartet");
      await page.waitForTimeout(300);
      if ((await visible(page, "#lib-docs > .card")) !== 0 || !(await page.locator("#lib-none").isVisible())) fail(`${tag}: no zero-result state`);
      if (!(await page.locator("#lib-none-t").textContent()).includes("xylophone quartet")) fail(`${tag}: the zero-result message does not say what was searched`);
      if (w === 1440 && scheme === "dark") await page.screenshot({ path: `${shots}library-1440-none-dark.png` });
      await page.click("#lib-clear");
      if ((await visible(page, "#lib-docs > .card")) !== docs) fail(`${tag}: clear did not bring every doc back`);

      // Sort by title, the theme button, and paper.
      await page.selectOption("#lib-sort", "title");
      const titles = await page.locator("#lib-docs > .card").evaluateAll((els) => els.map((e) => e.dataset.title));
      if (titles.some((t, i) => i > 0 && t < titles[i - 1])) fail(`${tag}: not sorted by title`);
      const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      await page.click("#theme");
      if ((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === paper) fail(`${tag}: the theme button changed nothing`);
      await page.emulateMedia({ media: "print" });
      const printed = await page.evaluate(() => ({ find: getComputedStyle(document.querySelector(".lib-find")).display, cards: document.querySelectorAll("#lib-docs > .card").length, bg: getComputedStyle(document.body).backgroundColor }));
      if (printed.find !== "none" || printed.cards !== docs) fail(`${tag}: print shows controls or loses cards`);
      // Paper is light whatever the screen is set to, and however the dark theme was chosen (the system, or the button just pressed).
      if (printed.bg !== "rgb(255, 255, 255)") fail(`${tag}: print background is ${printed.bg}`);
      await page.emulateMedia({ media: "screen" });

      if (errs.length) fail(`${tag}: errors ${JSON.stringify(errs)}`);
      if (asked.length) fail(`${tag}: asked the network for ${JSON.stringify(asked)}`);
      console.log(tag, "cards", cards, "decisions", rows, "attention", attn, "errors", errs.length, "requests", asked.length);
      await ctx.close();
    }
  }

  // An empty folder: the page says how to start, and nothing else.
  {
    const empty = mkdtempSync(join(tmpdir(), "docto-library-empty-"));
    const r = writeLibrary(empty, join(empty, "out"), { now: new Date(2026, 11, 7, 12) });
    if (!r.ok) throw new Error(r.error);
    const { ctx, page, errs } = await open(1440, 900, "light", "file://" + join(empty, "out", "index.html"));
    if (!(await page.locator("#lib-empty").isVisible()) || (await page.locator("#lib-q").count())) fail("empty library: no empty state");
    if (errs.length) fail(`empty library: errors ${JSON.stringify(errs)}`);
    // Looked at, not committed (the repo keeps at most 8 library screenshots).
    await page.screenshot({ path: join(tmpdir(), "docto-library-1440-empty.png") });
    await ctx.close();
  }

  // The same library through the read-only server: the index, a doc, and nothing asked beyond the loopback address.
  {
    const server = await startLibraryServer({ root: lib, port: 0, now: () => new Date(2026, 11, 7, 12) });
    const port = server.address().port;
    const { ctx, page, errs, asked } = await open(1440, 900, "light", `http://127.0.0.1:${port}/`);
    const cards = await visible(page, "#lib-docs > .card");
    if (cards !== docs) fail(`served: ${cards} cards for ${docs} docs`);
    await page.click('#lib-docs > .card a.card-t[href="decision-trail.html"]');
    await page.waitForURL((u) => u.pathname.endsWith("/decision-trail.html"), { timeout: 5000 }).catch(() => fail(`served: a card opened ${page.url()}`));
    if (!(await page.locator("a.lib-back").isVisible())) fail("served: the doc has no Library link");
    await page.waitForTimeout(400);
    if (errs.length) fail(`served: errors ${JSON.stringify(errs)}`);
    if (asked.length) fail(`served: asked for ${JSON.stringify(asked)}`);
    console.log("served", "cards", cards, "errors", errs.length);
    await ctx.close();
    server.close();
  }

  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
