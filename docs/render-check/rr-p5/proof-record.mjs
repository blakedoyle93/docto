// rr-p5 walk, reader side. A reader tab on a served (non-author) page: the Menu's Record row asks the name first (shots at 1440 and 390),
// then records with Chrome's fake devices: the mic plays a spoken WAV (macOS say), the pointer rests on the records it is about.
// Usage: PW=<playwright dir> node proof-record.mjs <repo> <speech.wav> <reader port>
import { createRequire } from "node:module";
import { join } from "node:path";
const [REPO, WAV, PORT] = process.argv.slice(2);
const SHOTS = join(REPO, "docs", "render-check", "rr-p5");
const pw = createRequire(import.meta.url)(process.env.PW);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = `http://127.0.0.1:${PORT}/`;
const out = {};
const browser = await pw.chromium.launch({ channel: "chrome", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}`, "--auto-accept-this-tab-capture", "--auto-select-desktop-capture-source=Entire screen"] });

// Item 1: the name step over the launcher, desktop and phone, light and dark.
for (const [w, scheme] of process.env.SKIP_NAME ? [] : [[1440, "light"], [390, "light"], [1440, "dark"], [390, "dark"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 800 : 900 }, colorScheme: scheme, reducedMotion: "reduce", permissions: ["microphone"] });
  const page = await ctx.newPage();
  await page.goto(URL);
  await page.click("#more-btn");
  await page.click("#mi-record");
  await page.waitForSelector("#ask-who:not([hidden])", { timeout: 5000 });
  await sleep(300);
  await page.screenshot({ path: join(SHOTS, `name-step-${w}-${scheme}.png`) });
  out[`nameStep${w}${scheme}`] = await page.evaluate(() => ({ focus: document.activeElement?.id, recording: !!document.querySelector("#rec-pill .rec-dot") }));
  await ctx.close();
}

// The recording: name given in the step, then Record starts.
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", permissions: ["microphone"] });
const page = await ctx.newPage();
await page.goto(URL);
await page.click("#more-btn");
await page.click("#mi-record");
await page.fill("#ask-name", "Mara");
await page.keyboard.press("Enter");
await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15_000 });
const t0 = Date.now();
const hover = async (id, until) => {
  const loc = page.locator(`[data-record-id="${id}"]`).first();
  await loc.scrollIntoViewIfNeeded();
  await sleep(300);
  const box = await loc.boundingBox();
  let i = 0;
  while (Date.now() - t0 < until) { await page.mouse.move(box.x + 40 + (i++ % 8) * 20, box.y + Math.min(30, box.height / 2)); await sleep(250); }
};
await hover("c-silent", 8000);
await hover("d-window-15", 18500);
await page.screenshot({ path: join(SHOTS, "recording-1440.png") });
await page.locator("#rec-pill").click();
await page.waitForFunction(() => /Sent to the author/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 20_000 }).catch(() => {});
out.pill = await page.locator("#rec-pill").textContent().catch(() => "");
await page.screenshot({ path: join(SHOTS, "sent-1440.png") });
out.name = await page.evaluate(() => localStorage.getItem("docto-name"));
await ctx.close();
await browser.close();
console.log(JSON.stringify(out, null, 1));
