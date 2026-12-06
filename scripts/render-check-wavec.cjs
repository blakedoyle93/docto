// Wave C render check: honest state. Run: npm run build && node scripts/render-check-wavec.cjs [outDir] [widths,..]
// A fixture doc (written to a temp folder) is walked at each width, light and dark:
//   wavec-pending-<w>-<scheme>.png   the "Pending review" badge, the header count and the "Show only approved" filter
//   wavec-evidence-<w>-<scheme>.png  the source line under evidence (link, repo path, plain text, none) and the ring's words
//   wavec-rings-<w>-<scheme>.png     ring words: no evidence in this lens, Author-set (dashed), No evidence yet
//   wavec-stub-<w>-<scheme>.png      Summary: "N decisions, latest <date>. Show", the PROPOSED tab
//   wavec-graph-<w>-<scheme>.png     the record graph: impact and options nodes in colour, pending nodes dashed
// Checks: nothing cropped or off the page, no sideways scroll, no page error, and every graph node label has at least
// 4.5:1 contrast against its box in light, dark and print (colours are read back from the browser, not from the CSS text).
const { chromium } = require("/Users/blakedoyle/.nvm/versions/node/v24.5.0/lib/node_modules/playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const root = process.cwd();
const outDir = process.argv[2] || "/tmp/sd-shots";
const widths = (process.argv[3] || "390,1440").split(",").map(Number);
let failed = 0;
const check = (name, ok, extra = "") => { console.log(ok ? "  ok  " : "FAIL", name, ok ? "" : extra); if (!ok) failed++; };

const DOC = `---
title: Seats lost after payment
status: researching
created: 2026-12-01
shared: 2026-12-03
sections:
  - id: problem
    title: The problem
  - id: evidence
    title: What we know
  - id: decisions
    title: Decisions
---

:::summary{id=sum section=problem lens=po audience=po depth=summary status=approved}
Buyers who are slow to approve a payment in their banking app can pay for a seat the system has already released.
:::

:::impact{id=i-orders section=problem audience=po,eng,vis depth=summary who="Orders that lost a seat" count=214 of=9120 unit=orders source="orders export" status=approved}
:::

:::claim{id=c-window section=evidence audience=po,eng,vis depth=summary status=approved}
The hold lasts ten minutes and the bank can take longer. See [the count](#i-orders), [the options](#o-fix) and [the risk](#r-resale).
:::

:::evidence{id=e-guide section=evidence audience=po,eng,vis depth=detail for=c-window src="https://docs.example.com/payments/sca-timing" status=approved}
The provider's guide says an approval can take up to fifteen minutes.
:::

:::evidence{id=e-code section=evidence audience=po,eng,vis depth=detail for=c-window src=src/inventory/lock.ts:88-104 status=approved}
The hold is released by a timer set to 600 seconds.
:::

:::evidence{id=e-call section=evidence audience=po,eng,vis depth=detail for=c-window src="Support call with Harbour Arts, 2 Dec" status=pending}
The organiser saw it happen twice in one evening.
:::

:::evidence{id=e-none section=evidence audience=po,eng,vis depth=detail for=c-window status=pending}
Someone said it also happens on mobile.
:::

:::claim{id=c-eng section=evidence audience=po,eng,vis depth=summary status=approved}
Renewing the hold is safe for inventory. See [the options](#o-fix).
:::

:::evidence{id=e-eng section=evidence audience=eng depth=detail for=c-eng src=src/inventory/renew.ts:12 status=approved}
Renewal takes the same row lock as the first hold.
:::

:::claim{id=c-sure section=evidence audience=po,eng,vis depth=summary confidence=5 status=pending}
Nobody will notice a longer hold.
:::

:::claim{id=c-bare section=evidence audience=po,eng,vis depth=summary status=pending}
Mobile buyers are hit harder.
:::

:::risk{id=r-resale section=evidence audience=po,eng,vis depth=summary status=pending}
A longer hold keeps seats off sale for longer on a busy night.
:::

:::options{id=o-fix section=decisions audience=po,eng,vis depth=summary chosen=B caption="Ways to stop it" status=approved}
criteria: effort | risk
A | Longer hold | small | resale suffers
B | Renew on approval | medium | low | decision=d-renew
:::

:::decision{id=d-base section=decisions audience=po,eng,vis depth=detail date=2026-12-01 decided_by="Mara Okafor" source=meeting status=approved}
Keep ten minutes as the base hold.
:::

:::decision{id=d-renew section=decisions audience=po,eng,vis depth=detail date=2026-12-05 decided_by="Mara Okafor" source=verbal status=approved}
Renew the hold once when the bank step starts. This follows [the window claim](#c-window).
:::

:::decision{id=d-twice section=decisions audience=po,eng,vis depth=detail date=2026-12-06 decided_by="Jo Lind" source=verbal supersedes=d-renew status=pending}
Renew twice, not once.
:::

:::decision{id=d-flag section=decisions audience=po,eng,vis depth=detail state=proposed date=2026-12-06 status=pending}
Ship it behind a flag for one organiser first.
:::
`;

// Contrast of each graph node's label against its own box, as the browser paints them.
const graphContrast = () => {
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (css) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = css; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  return [...document.querySelectorAll("#doc .graph-panel .fl-node")].map((n) => {
    const box = n.querySelector("rect,polygon"), text = n.querySelector("text");
    const a = lum(rgb(getComputedStyle(box).fill)), b = lum(rgb(getComputedStyle(text).fill));
    return { id: n.dataset.id, kind: [...n.classList].find((c) => c.startsWith("gk-")), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fill: getComputedStyle(box).fill };
  });
};
// Parts this wave added that are wider than their box or poke out of the page.
const cropped = () => {
  const out = [];
  document.querySelectorAll(".pend,.pend *,#doc .status,#doc .ev-src,#doc .ev-src *,#doc .conf-l,#doc .dec-stub,#trail .tr-k,#trail .trail-undated,#trail .trail-n,#doc .gp-legend li").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest("[hidden]")) return;
    if (r.right > innerWidth + 1 || r.left < -1) out.push("off-page " + el.className + " " + Math.round(r.right));
    if (getComputedStyle(el).overflow !== "visible" && el.scrollWidth > el.clientWidth + 1) out.push("clipped " + el.className);
  });
  return out;
};
// The ring's words must not sit on top of the title or the type tab.
const overlaps = () => {
  const out = [];
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  document.querySelectorAll("#doc .rec > summary").forEach((s) => {
    const l = s.querySelector(":scope > .conf-l"); if (!l || !l.getBoundingClientRect().width) return;
    for (const sel of [".rtitle", ".slug", ".conf"]) { const o = s.querySelector(":scope > " + sel); if (o && o.getBoundingClientRect().width && hit(l.getBoundingClientRect(), o.getBoundingClientRect())) out.push(s.parentElement.dataset.recordId + " ring words over " + sel); }
  });
  return out;
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docto-wavec-"));
  fs.writeFileSync(path.join(dir, "doc.md"), DOC);
  const { startServer } = await import(root + "/dist/server.js");
  const port = 4871;
  const server = await startServer({ file: path.join(dir, "doc.md"), port, answerer: null });
  const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  for (const w of widths) for (const scheme of ["light", "dark"]) {
    console.log(w, scheme);
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    const errs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => m.type() === "error" && !/404|Mermaid|mermaid|Failed to load resource|Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const end = `${w}-${scheme}.png`;
    const open = async (lens) => { await page.goto(`http://127.0.0.1:${port}/#lens=${lens}`); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(400); };
    const level = async (lv) => { await page.locator(`.doc-depth button[data-level=${lv}]`).click(); await page.waitForTimeout(150); };
    const sane = async (what) => {
      const c = await page.evaluate(cropped); check(`${what}: nothing cropped`, c.length === 0, c.join("; "));
      const o = await page.evaluate(overlaps); check(`${what}: ring words clear of the title`, o.length === 0, o.join("; "));
      check(`${what}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    };

    // 1. Pending: badge, header count, filter.
    await open("po");
    const badges = await page.locator("#doc .rec > summary .status-pending").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.textContent));
    check("pending records show 'Pending review' to a reader", badges.length >= 5 && badges.every((t) => t === "Pending review"), JSON.stringify(badges));
    const pn = await page.locator("#pend .pend-n").textContent();
    check("the header counts them", pn === "7 of 17 pending review", pn);
    check("no record is a closed title row at All", (await page.locator("#doc details.rec:not([open])").evaluateAll((els) => els.filter((e) => !e.closest("[hidden]")).length)) === 0);
    await sane("pending");
    await page.screenshot({ path: `${outDir}/wavec-pending-${end}` });
    await page.locator("#pend-btn").click(); await page.waitForTimeout(150);
    const left = await page.locator("#doc .rec").evaluateAll((els) => els.filter((e) => !e.closest("[hidden]")).map((e) => e.dataset.status));
    check("'Show only approved' leaves approved records only", left.length > 0 && left.every((s) => s === "approved"), JSON.stringify(left));
    check("the filter button says how to get them back", (await page.locator("#pend-btn").textContent()) === "Show pending too");
    await page.screenshot({ path: `${outDir}/wavec-filtered-${end}` });
    await page.locator("#pend-btn").click(); await page.waitForTimeout(150);

    // 2. Evidence sources and the ring's words.
    const src = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#doc .rec[data-type=evidence]")].map((r) => { const p = r.querySelector(":scope > .rbody > .ev-src"); return [r.dataset.recordId, p ? { text: p.textContent, href: p.querySelector("a")?.href ?? null, code: !!p.querySelector("code"), shown: p.getBoundingClientRect().height > 0 } : null]; })));
    check("an https source is a link", src["e-guide"]?.href === "https://docs.example.com/payments/sca-timing" && src["e-guide"].shown, JSON.stringify(src["e-guide"]));
    check("a repo path is code text", src["e-code"]?.code === true && src["e-code"].text === "Sourcesrc/inventory/lock.ts:88-104" && !src["e-code"].href, JSON.stringify(src["e-code"]));
    check("free text is plain text", src["e-call"]?.text === "SourceSupport call with Harbour Arts, 2 Dec" && !src["e-call"].href && !src["e-call"].code);
    check("no source is said", src["e-none"]?.text === "No source given");
    const rings = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#doc .rec[data-type=claim]")].map((r) => [r.dataset.recordId, { label: r.querySelector(":scope > summary > .conf")?.getAttribute("title") ?? null, note: r.querySelector(":scope > summary > .conf-l")?.textContent ?? null, dashed: !!r.querySelector(":scope > summary > .conf-set") }])));
    check("PO: evidence only the Engineer lens has gives an empty ring that says so", rings["c-eng"].label === "Confidence 0 of 5: no approved evidence in this lens, +1 hidden in this lens" && rings["c-eng"].note === "No evidence yet in this lens", JSON.stringify(rings["c-eng"]));
    check("an unsupported override is 'Author-set', dashed", rings["c-sure"].label === "Author-set 5 (no evidence on the page)" && rings["c-sure"].note === "Author-set" && rings["c-sure"].dashed, JSON.stringify(rings["c-sure"]));
    check("an empty ring says 'No evidence yet'", rings["c-bare"].note === "No evidence yet in this lens");
    check("a ring with evidence counts sources and pending", rings["c-window"].label === "Confidence 4 of 5: 2 approved evidence in this lens (2 name a source), 2 pending review", rings["c-window"].label);
    await page.locator('#doc [data-record-id="c-window"]').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 110)); await page.waitForTimeout(100);
    await sane("evidence");
    await page.screenshot({ path: `${outDir}/wavec-evidence-${end}` });
    await page.locator('#doc [data-record-id="c-eng"]').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await page.waitForTimeout(100);
    await page.screenshot({ path: `${outDir}/wavec-rings-${end}` });
    await open("eng");
    check("Engineer: the same claim's ring counts its evidence", (await page.locator('#doc [data-record-id="c-eng"] > summary > .conf').getAttribute("title")) === "Confidence 3 of 5: 1 approved evidence in this lens (1 names a source)");

    // 3. Summary: the decisions line, the PROPOSED tab, the trail.
    await open("po");
    await level("summary");
    const stub = page.locator('#doc .doc-section[data-section="decisions"] > .dec-stub');
    check("Summary keeps the Decisions section with a line", (await stub.isVisible()) && (await stub.textContent()) === "4 decisions, latest 6 Dec 2026. Show", await stub.textContent());
    await stub.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -200)); await page.waitForTimeout(100);
    await sane("stub");
    await page.screenshot({ path: `${outDir}/wavec-stub-${end}` });
    await stub.click(); await page.waitForTimeout(150);
    const tabs = await page.locator('#doc .rec[data-type=decision] > summary .chip').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.textContent));
    check("the line opens the decisions, and the proposal is labelled Proposed", JSON.stringify(tabs) === JSON.stringify(["Decision", "Decision", "Decision", "Proposed"]), JSON.stringify(tabs));
    check("the trail count is of the rows under the marker", (await page.locator("#trail .trail-n").textContent()) === "3 of 4 entries are after the doc was shared (2 decided, 1 proposed)", await page.locator("#trail .trail-n").textContent());
    check("a pending superseder strikes nothing", (await page.locator('#trail .tr[data-decision="d-renew"]').getAttribute("data-state")) === "made" && (await page.locator('#trail .tr[data-decision="d-twice"] .tr-was').textContent()).startsWith("Would replace, once approved:"));
    await page.locator("#trail").scrollIntoViewIfNeeded(); await page.waitForTimeout(100);
    await sane("trail");
    await page.screenshot({ path: `${outDir}/wavec-trail-${end}` });

    // 4. The record graph.
    await open("po");
    const panel = page.locator("#doc .graph-panel");
    check("the graph panel is drawn", (await panel.count()) === 1);
    await panel.locator(":scope > summary").click(); await panel.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    for (const media of ["screen", "print"]) {
      await page.emulateMedia({ media, colorScheme: scheme });
      await page.waitForTimeout(100);
      const cr = await page.evaluate(graphContrast);
      const kinds = [...new Set(cr.map((c) => c.kind))];
      check(`${media}: impact and options nodes are drawn (${kinds.join(" ")})`, kinds.includes("gk-impact") && kinds.includes("gk-options"));
      const low = cr.filter((c) => c.ratio < 4.5);
      check(`${media}: every node label is 4.5:1 or better (lowest ${Math.min(...cr.map((c) => c.ratio)).toFixed(1)}:1 of ${cr.length})`, cr.length >= 6 && low.length === 0, JSON.stringify(low));
      check(`${media}: no node is filled black`, cr.every((c) => !/^rgb\(0, 0, 0\)$/.test(c.fill)), JSON.stringify(cr.map((c) => c.fill)));
    }
    await page.emulateMedia({ media: "screen", colorScheme: scheme });
    check("pending nodes are dashed and counted", (await panel.locator(".fl-node.gp-pend").count()) >= 1 && /pending review$/.test(await panel.locator(".gp-n").textContent()), await panel.locator(".gp-n").textContent());
    await sane("graph");
    await panel.screenshot({ path: `${outDir}/wavec-graph-${end}` });
    check("no page errors", errs.length === 0, errs.join("; "));
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(failed ? `${failed} FAILED` : "all ok");
  process.exit(failed ? 1 : 0);
})();
