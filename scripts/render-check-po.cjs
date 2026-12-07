// Render check for the PO kit. Run: npm run build && node scripts/render-check-po.cjs
// A product brief with action, assumption and requirement records in every state, a status line under the title, at 390 and
// 1440, light and dark (docs/render-check/po-*.png), and once with forced colours on. Prints sideways scroll, the status line text and the state words.
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const root = process.cwd();
const SRC = `---
title: Seat holds expire before the bank answers
type: product-brief
created: 2026-12-01
sections:
  - id: problem
    title: Problem
  - id: requirements
    title: Requirements
  - id: assumptions
    title: Assumptions
  - id: actions
    title: Actions
  - id: decide
    title: Decide
---

:::problem{id=p1 section=problem depth=summary source=slack from="Sam, support" status=approved approved_by=Blake approved_on=2026-12-05}
Three buyers lost their seats at checkout today while the bank was still answering.
:::

:::requirement{id=q1 section=requirements priority=must status=approved approved_by=Blake approved_on=2026-12-05}
A held seat stays held while the bank answers, up to ten minutes.
:::

:::requirement{id=q2 section=requirements priority=should state=met status=approved approved_by=Blake approved_on=2026-12-05}
The buyer sees how long the seat is held. Covers [the problem](#p1).
:::

:::requirement{id=q3 section=requirements priority=could state=dropped status=pending}
Let a buyer extend the hold by hand.
:::

:::requirement{id=q4 section=requirements status=pending}
Support can see why a hold ended.
:::

:::assumption{id=s1 section=assumptions status=pending}
Buyers pay within ten minutes of picking a seat.
:::

:::assumption{id=s2 section=assumptions state=holds status=approved approved_by=Blake approved_on=2026-12-05}
The bank answers inside ten minutes for 99 of 100 payments.
:::

:::evidence{id=e1 section=assumptions for=s2 src="payments export, week 48" status=approved approved_by=Blake approved_on=2026-12-05}
9,031 of 9,120 payments were answered inside ten minutes.
:::

:::assumption{id=s3 section=assumptions state=broken status=approved approved_by=Blake approved_on=2026-12-05}
Support can reopen a lost seat by hand.
:::

:::action{id=x1 section=actions owner="Sam Okonkwo-Hargreaves, support operations" due=2026-12-14 status=pending}
Pull last month's lost-seat tickets and count them by hour of day.
:::

:::action{id=x2 section=actions owner=Kim due=2026-12-20 state=blocked status=approved approved_by=Blake approved_on=2026-12-05}
Ask the bank for the answer-time report. Waiting on their data team.
:::

:::action{id=x3 section=actions owner=Dana state=done status=approved approved_by=Blake approved_on=2026-12-05}
Write the hold-length proposal.
:::

:::action{id=x4 section=actions status=pending}
Decide who tells the ticketing team.
:::

:::decision{id=d1 section=decide state=proposed status=pending}
Hold seats for ten minutes, and extend while the bank has not answered.
:::
`;
(async () => {
  const { startServer } = await import(root + "/dist/server.js");
  const { writeFileSync, mkdtempSync } = require("fs");
  const { tmpdir } = require("os"); const { join } = require("path");
  const dir = mkdtempSync(join(tmpdir(), "docto-po-"));
  writeFileSync(dir + "/brief.md", SRC);
  const server = await startServer({ file: dir + "/brief.md", port: 0, answerer: null });
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const out = root + "/docs/render-check/";
  const shoot = async (w, scheme, name, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, colorScheme: scheme, reducedMotion: "reduce", ...extra });
    const page = await ctx.newPage();
    const msgs = []; page.on("pageerror", (e) => msgs.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/#lens=po&depth=all`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}${name}.png`, fullPage: true });
    const info = await page.evaluate(() => ({
      hscroll: document.documentElement.scrollWidth > innerWidth,
      line: document.getElementById("doc-sl")?.textContent,
      words: [...document.querySelectorAll(".kit-w")].map((e) => e.textContent).join(","),
      clipped: [...document.querySelectorAll(".kit, .kit-f, .doc-sl")].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
    }));
    console.log(name, JSON.stringify(info), msgs.join("|"));
    await ctx.close();
  };
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"]) await shoot(w, scheme, `po-${w}-${scheme}`);
  await shoot(390, "light", "po-forced-390", { forcedColors: "active" });
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
