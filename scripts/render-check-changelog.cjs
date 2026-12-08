// Git change log render check. Run: npm run build && node scripts/render-check-changelog.cjs [outDir]
// Makes a throwaway git repo from examples/problem-doc.md with seven commits, builds the page, and at 390 and 1440,
// light and dark, shoots the "Edited" chips and the open "What changed" panel; changes the select and checks the chips
// follow; checks nothing pokes off the page and that no author or email is in the page. Fails (exit 1) on any miss.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
let failed = 0;
const bad = (...a) => { failed++; console.log("FAIL", ...a); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "docto-chg-shot-")));
  const g = (...a) => execFileSync("git", ["-C", dir, "-c", "user.name=Eve Sec", "-c", "user.email=eve.secret@corp.example", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8" });
  g("init", "-q");
  const src = fs.readFileSync(path.join(root, "examples/problem-doc.md"), "utf8");
  const f = path.join(dir, "doc.md");
  const subjects = ["Start the seat holds doc", "Tighten the window claim", "Add refunds figures", "Fix typos for jo@example.com", "Rework the support claim", "Reword the abuse risk", "Reword the window claim again, with a deliberately long subject that goes on and on to see how it wraps on a phone"];
  const edits = [
    (s) => s,
    (s) => s.replace("A seat hold lasts 10 minutes.", "A seat hold lasts ten minutes."),
    (s) => s.replace("No paid order loses its seats.", "No paid order may lose its seats."),
    (s) => s + "\n",
    (s) => s.replace("about three paid orders", "about three to four paid orders"),
    (s) => s.replace("allow one renewal per order", "allow one renewal for each order"),
    (s) => s.replace("A seat hold lasts ten minutes.", "A seat hold lasts exactly ten minutes."),
  ];
  let cur = src;
  subjects.forEach((s, i) => { cur = edits[i](cur); fs.writeFileSync(f, cur); g("add", "--", "doc.md"); g("commit", "-q", "-m", s); });
  const out = path.join(dir, "out.html");
  execFileSync("node", [path.join(root, "dist/cli.js"), "build", f, "-o", out, "--changelog"], { stdio: "ignore" });
  const html = fs.readFileSync(out, "utf8");
  if (/eve\.secret|Eve Sec|jo@example/.test(html)) bad("an author or email is in the page");
  console.log("page bytes", html.length, "chips", (html.match(/class="chgl/g) || []).length);
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !/Failed to load resource|Content Security Policy|Mermaid|mermaid/.test(m.text()) && errs.push(m.text()));
    await page.goto("file://" + out + "#lens=eng"); await page.waitForTimeout(500);
    const shown = () => page.evaluate(() => [...document.querySelectorAll("main .chgl")].filter((e) => e.getBoundingClientRect().width > 0).length);
    const first = await shown();
    if (first < 1) bad(w, scheme, "no chip is showing by default");
    const chip = await page.$("main .chgl[data-d]");
    if (chip) { await chip.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -140)); }
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(outDir, `changelog-chip-${w}-${scheme}.png`) });
    await page.evaluate(() => { const d = document.querySelector("#chlog details"); d.open = true; d.scrollIntoView(); });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(outDir, `changelog-panel-${w}-${scheme}.png`) });
    await page.selectOption("#chlog-since", "1"); await page.waitForTimeout(100);
    const one = await shown();
    await page.selectOption("#chlog-since", "7"); await page.waitForTimeout(100);
    const all = await shown();
    console.log(w, scheme, "chips shown: default", first, "newest 1 commit", one, "all", all);
    if (!(one <= first && first <= all) || one < 1) bad(w, scheme, "the select does not widen the chips", one, first, all);
    const over = await page.evaluate(() => [...document.querySelectorAll("#chlog *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName));
    if (over.length) bad(w, scheme, "off-page in the panel", over.slice(0, 5));
    // Panel controls are 44px high.
    const sel = await page.evaluate(() => document.getElementById("chlog-since").getBoundingClientRect().height);
    if (sel < 43) bad(w, scheme, "select under 44px", sel);
    if (errs.length) bad(w, scheme, "page errors", errs.slice(0, 3));
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? `${failed} failed` : "ok");
  process.exit(failed ? 1 : 0);
})();
