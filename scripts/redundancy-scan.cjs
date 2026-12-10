// Whole-page redundancy scan for Doctopus pages (review aid, not a test).
// Flags what a per-component review cannot see: the same words printed on many records,
// several controls with one name, and controls that file the same thing.
// Usage: node scripts/redundancy-scan.cjs <url> [url...]   (env MIN=4 sets the repeat threshold)
const path = require("node:path");
const pw = (() => {
  try { return require("playwright"); } catch { return require(path.join(process.execPath, "../../lib/node_modules/playwright")); }
})();
const MIN = Number(process.env.MIN || 4);

async function scan(page, url) {
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(600);
  return page.evaluate((MIN) => {
    const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    // 1. Repeated text: leaf-ish blocks whose words, with digits and dates masked, recur.
    const mask = (t) => t.replace(/\d{4}-\d{2}-\d{2}/g, "DATE").replace(/\d+/g, "N").replace(/\s+/g, " ").trim();
    const texts = new Map();
    for (const el of document.querySelectorAll("main *, article *, body > *")) {
      if (!shown(el) || el.closest("script,style,svg,.vh,[hidden]")) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").trim();
      if (own.length < 3 || own.length > 120) continue;
      const k = mask(own);
      const e = texts.get(k) || { n: 0, sample: own, cls: el.className && String(el.className).slice(0, 40) };
      e.n++; texts.set(k, e);
    }
    const repeated = [...texts.entries()].filter(([, e]) => e.n >= MIN).sort((a, b) => b[1].n - a[1].n).slice(0, 25)
      .map(([k, e]) => ({ times: e.n, text: e.sample.slice(0, 80), pattern: k.slice(0, 80), cls: e.cls }));
    // 2. Controls: visible buttons/links/summaries by accessible-ish name.
    const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const ctl = new Map();
    for (const el of document.querySelectorAll("button, a[href], summary, [role=button]")) {
      if (!shown(el)) continue;
      const k = mask(name(el)); if (!k) continue;
      ctl.set(k, (ctl.get(k) || 0) + 1);
    }
    const controls = [...ctl.entries()].filter(([, n]) => n >= MIN).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, n]) => ({ times: n, name: k }));
    // 3. Same name twice inside one record: two controls for one job.
    const twins = [];
    for (const rec of document.querySelectorAll("[data-record-id]")) {
      const seen = new Map();
      for (const el of rec.querySelectorAll("button, [role=button], summary")) {
        const k = name(el); if (!k) continue;
        if (seen.has(k) && seen.get(k) !== el) twins.push(`${rec.dataset.recordId}: "${k}"`);
        seen.set(k, el);
      }
    }
    // 4. Action rows (selection pop, Menu): list every slot so a reviewer can trace what each one files.
    const rows = [...document.querySelectorAll("[role=toolbar], [role=menu], .slots")].map((r) => ({ row: r.getAttribute("aria-label") || r.className, slots: [...r.querySelectorAll("button,[role=menuitem]")].map(name) }));
    return { repeated, controls, twins: [...new Set(twins)].slice(0, 20), rows };
  }, MIN);
}

(async () => {
  const urls = process.argv.slice(2);
  if (!urls.length) { console.error("usage: node scripts/redundancy-scan.cjs <url> [url...]"); process.exit(2); }
  const b = await pw.chromium.launch({ channel: "chrome" });
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  for (const u of urls) {
    const r = await scan(page, u);
    console.log(`\n## ${u}`);
    console.log(`Repeated text (>= ${MIN}x): does each one need to be on every record, or said once?`);
    for (const x of r.repeated) console.log(`  ${String(x.times).padStart(3)}x  ${x.text}${x.cls ? `  [.${x.cls}]` : ""}`);
    console.log(`Controls with one name (>= ${MIN}x):`);
    for (const x of r.controls) console.log(`  ${String(x.times).padStart(3)}x  ${x.name}`);
    console.log("Two controls with the same name in one record:");
    for (const t of r.twins) console.log(`  ${t}`);
    console.log("Action rows (trace what each slot writes; two that write the same thing are one):");
    for (const x of r.rows) console.log(`  ${x.row}: ${x.slots.join(" | ")}`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
