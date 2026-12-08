// Comments inbox render check. Run: npm run build && node scripts/render-check-inbox.cjs [outDir]
// examples/problem-doc.md with a made-up set of comments (needs action, FYI, resolved, replies, a long one), at 390 and
// 1440, light and dark: the top-bar chip, the Jump list counts, the panel, a reply sent with Ctrl+Enter. Prints layout
// facts and fails on sideways scroll, a target under 44px, or a console error.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || root + "/docs/render-check";
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
const mk = (n, rec, who, day, text, extra = {}, anchor = {}) => ({ id: `ask-2026120${day}T10000${n}-aaaa0${n}`, doc: "doc.md", created: `2026-12-0${day}T1${n}:00:00.000Z`, reader: who, lens: "po", kind: "comment", text, status: "pending", anchor: { recordId: rec, quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", ...anchor }, ...extra });
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { startServer } = await import(root + "/dist/server.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-inbox-"));
  fs.cpSync(root + "/examples/assets", dir + "/assets", { recursive: true });
  fs.copyFileSync(root + "/examples/problem-doc.md", dir + "/doc.md");
  fs.mkdirSync(dir + "/reviews");
  const list = [
    mk(1, "c-window", "Mara", 5, "Why ten minutes and not fifteen? The bank guide says the 3-D Secure step can take up to twelve, so the hold would run out first for slow banks. Can we check what Paywell actually promises before we ship the longer window?", { replies: [{ ts: "2026-12-05T13:00:00.000Z", by: "Blake", text: "Ten is what the bank sets today. I will check the guide." }, { ts: "2026-12-05T14:30:00.000Z", by: "Mara", text: "Thanks. If it is twelve, option B is not enough." }] }, { quote: "10 minutes", scope: "term" }),
    mk(2, "c-window", "Jonas", 5, "Noted, this matches what support sees.", { fyi: true }),
    mk(3, "i-orders", "Priya", 6, "Is the 214 the orders or the buyers?", {}, {}),
    mk(4, "o-fix", "Mara", 6, "Fixed in the text.", { status: "resolved", replies: [{ ts: "2026-12-06T15:00:00.000Z", by: "Blake", text: "Done." }] }),
    mk(5, "c-support", "Dana", 7, "Please keep the refund figure out of the summary until finance has signed it off.", {}, { quote: "refund", scope: "term" }),
  ];
  for (const r of list) fs.writeFileSync(`${dir}/reviews/${r.id}.json`, JSON.stringify(r, null, 2));
  const server = await startServer({ file: dir + "/doc.md", port: Number(process.env.DOCTO_CHECK_PORT) || 4841, answerer: null });
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce" });
    await ctx.addInitScript(() => { try { localStorage.setItem("docto-name", "Mara"); } catch (e) {} });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => m.type() === "error" && !/404|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
    await page.goto(`http://127.0.0.1:${port}/#lens=po&depth=all`); await page.waitForSelector("#cm-chip"); await page.waitForTimeout(500);
    const tag = `${w}-${scheme}`;
    const chip = await page.locator("#cm-chip").innerText();
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (scrollX > 0) bad(tag, "sideways scroll", scrollX);
    const cr = await page.locator("#cm-chip").boundingBox();
    if (cr.height < 44 || cr.width < 44) bad(tag, "chip under 44px", cr);
    console.log(tag, "chip:", chip, JSON.stringify(cr));
    await page.screenshot({ path: `${outDir}/inbox-bar-${tag}.png` });
    // Jump list counts (and the outline at 1440).
    if (w >= 1440) await page.screenshot({ path: `${outDir}/inbox-outline-${tag}.png`, clip: { x: 0, y: 56, width: 420, height: 520 } });
    await page.locator("#more").click().catch(() => {});
    await page.waitForTimeout(150);
    const jumpOpen = await page.evaluate(() => { const j = document.getElementById("jump"); if (j) j.open = true; return [...document.querySelectorAll("#jump-list a")].map(a => a.textContent); });
    console.log(tag, "jump:", JSON.stringify(jumpOpen));
    await page.screenshot({ path: `${outDir}/inbox-jump-${tag}.png` });
    await page.keyboard.press("Escape");
    await page.evaluate(() => { const j = document.getElementById("jump"); if (j) j.open = false; });
    await page.locator("#cm-chip").click(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${outDir}/inbox-panel-${tag}.png` });
    // Targets in the panel.
    const small = await page.evaluate(() => [...document.querySelectorAll("#asks-panel button, #asks-panel select, #asks-panel summary, #asks-panel textarea, #asks-panel a.ai")].filter(e => e.getBoundingClientRect().width && !e.closest("[hidden]") && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map(e => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    if (small.length) bad(tag, "targets under 44px", small.join("; "));
    const pscroll = await page.evaluate(() => { const p = document.getElementById("asks-panel"); return p.scrollWidth - p.clientWidth; });
    if (pscroll > 0) bad(tag, "panel scrolls sideways", pscroll);
    // Next unresolved flashes the place; j and k step.
    await page.locator("#asks-next").click(); await page.waitForTimeout(250);
    const flashed = await page.evaluate(() => !!document.querySelector(".rec.flash"));
    if (!flashed) bad(tag, "Next unresolved flashed nothing");
    await page.screenshot({ path: `${outDir}/inbox-next-${tag}.png` });
    // A reply with Ctrl+Enter.
    const ta = page.locator('#asks-list li[data-bucket="open"] textarea').first();
    await ta.fill("Checking this with the bank this week.");
    // Close and reopen: the draft is still there.
    await page.locator(".ap-close").click(); await page.locator("#cm-chip").click(); await page.waitForTimeout(150);
    const kept = await page.locator('#asks-list li[data-bucket="open"] textarea').first().inputValue();
    if (kept !== "Checking this with the bank this week.") bad(tag, "draft lost", kept);
    await page.locator('#asks-list li[data-bucket="open"] textarea').first().press("Control+Enter"); await page.waitForTimeout(500);
    const replies = await page.locator("#asks-list .ai-reply").count();
    console.log(tag, "reply lines after send:", replies);
    await page.screenshot({ path: `${outDir}/inbox-replied-${tag}.png` });
    // The FYI and Resolved views.
    await page.locator('#asks-filter [data-f="fyi"]').click(); await page.waitForTimeout(150);
    await page.screenshot({ path: `${outDir}/inbox-fyi-${tag}.png` });
    await page.locator('#asks-filter [data-f="all"]').click(); await page.waitForTimeout(150);
    await page.locator("#asks-list").evaluate(e => { e.scrollTop = 0; });
    await page.screenshot({ path: `${outDir}/inbox-all-${tag}.png` });
    if (errs.length) bad(tag, "console", errs.join(" | "));
    await ctx.close();
    for (const f of fs.readdirSync(dir + "/reviews")) { const j = JSON.parse(fs.readFileSync(`${dir}/reviews/${f}`, "utf8")); if (j.replies && j.replies.length > 2) { j.replies = j.replies.slice(0, 2); fs.writeFileSync(`${dir}/reviews/${f}`, JSON.stringify(j, null, 2)); } }
  }
  await browser.close(); server.close();
  console.log(failed ? `${failed} problems` : "ok");
  process.exit(failed ? 1 : 0);
})();
