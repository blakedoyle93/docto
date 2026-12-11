// rr-p4 item 4 proof: (A) a served non-author tab records and lands role reader; (B) a built page saves a .docto-rec that
// round-trips through `docto record import` to the same shape. P5 draws the reader's Record row; here a bare
// <button id="mi-record"> stands in for it, added before the page script runs.
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = process.argv[2];
const SHOTS = join(REPO, "docs", "render-check", "reader-save");
mkdirSync(SHOTS, { recursive: true });
const pw = createRequire(import.meta.url)(join(process.env.PW_ROOT, "playwright"));
const CLI = join(REPO, "dist", "cli.js");
const DOC = `---\ntitle: Walk\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a depth=detail status=pending}\nHolds expire before a slow bank approval comes back.\n:::\n`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const INIT = `localStorage.setItem("docto-name","Mara");
document.addEventListener("readystatechange",()=>{if(document.readyState==="interactive"&&!document.getElementById("mi-record")){const b=document.createElement("button");b.type="button";b.id="mi-record";b.textContent="Record";b.style.cssText="position:fixed;left:8px;top:8px;z-index:9";document.body.append(b);}});`;

const out = {};
const browser = await pw.chromium.launch({ channel: "chrome", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--auto-accept-this-tab-capture", "--auto-select-desktop-capture-source=Entire screen", "--allow-file-access-from-files"] });

async function record(page) {
  await page.locator("#mi-record").click();
  await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
  await sleep(2500);
  const box = await page.locator("[data-record-id]").first().boundingBox();
  for (const dx of [40, 60, 80, 100]) { await page.mouse.move(box.x + dx, box.y + box.height / 2); await sleep(130); }
  await sleep(800);
  await page.locator("#rec-pill").click();
}

// (A) served, non-author.
const a = realpathSync(mkdtempSync(join(tmpdir(), "rr4-proof-a-")));
writeFileSync(join(a, "d.md"), DOC);
const srv = spawn("node", [CLI, "serve", "d.md", "--port", "5221"], { cwd: a, stdio: "ignore" });
try {
  await sleep(1500);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["microphone"], reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  await page.goto("http://127.0.0.1:5221/");
  out.servedIsAuthor = await page.evaluate(() => document.documentElement.hasAttribute("data-author"));
  await record(page);
  const t = Date.now();
  let ids = [];
  while (Date.now() - t < 15_000) { ids = existsSync(join(a, "walkthroughs")) ? readdirSync(join(a, "walkthroughs")).filter((n) => n.startsWith("wt-") && existsSync(join(a, "walkthroughs", n, "manifest.json"))) : []; if (ids.length) break; await sleep(200); }
  out.servedPill = await page.locator("#rec-pill").textContent().catch(() => "");
  out.served = ids.length ? JSON.parse(readFileSync(join(a, "walkthroughs", ids[0], "manifest.json"), "utf8")) : null;
  out.servedStart = ids.length ? JSON.parse(readFileSync(join(a, "walkthroughs", ids[0], "events.jsonl"), "utf8").split("\n")[0]) : null;
  await ctx.close();
} finally { srv.kill(); }

// (B) built page from a file: save, then import.
const b = realpathSync(mkdtempSync(join(tmpdir(), "rr4-proof-b-")));
writeFileSync(join(b, "d.md"), DOC);
spawnSync("node", [CLI, "build", "d.md", "-o", join(b, "page", "d.html")], { cwd: b });
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, permissions: ["microphone"], reducedMotion: "reduce", acceptDownloads: true });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  await page.goto("file://" + join(b, "page", "d.html"));
  const dl = page.waitForEvent("download", { timeout: 20_000 });
  await record(page);
  const d = await dl;
  const name = d.suggestedFilename();
  await page.waitForFunction(() => /Downloaded as/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 10_000 });
  await page.screenshot({ path: join(SHOTS, `saved-${w}.png`) });
  out[`pill${w}`] = await page.locator("#rec-pill").textContent();
  if (w === 1440) {
    await d.saveAs(join(b, name));
    out.fileName = name;
    out.fileHead = readFileSync(join(b, name)).subarray(0, 12).toString("latin1");
    const r = spawnSync("node", [CLI, "record", "import", name], { cwd: b, encoding: "utf8" });
    out.import = { status: r.status, stdout: r.stdout, stderr: r.stderr };
    const id = r.stdout.trim().split("/")[1];
    if (id) {
      out.imported = JSON.parse(readFileSync(join(b, "walkthroughs", id, "manifest.json"), "utf8"));
      out.importedStart = JSON.parse(readFileSync(join(b, "walkthroughs", id, "events.jsonl"), "utf8").split("\n")[0]);
      out.importedFiles = readdirSync(join(b, "walkthroughs", id)).sort();
    }
  }
  await ctx.close();
}
await browser.close();
const keys = (m) => (m ? Object.keys(m).sort() : null);
out.sameShape = JSON.stringify(keys(out.served)) === JSON.stringify(keys(out.imported));
console.log(JSON.stringify(out, null, 1));
