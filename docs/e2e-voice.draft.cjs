#!/usr/bin/env node
// DRAFT, NOT RUN: move to scripts/e2e-voice.cjs (the frontend role could not write scripts/ or run node).
// End to end check of a voice note (not part of the suite): `say` speaks a known sentence to a wav, headless Chrome
// records a voice note against `docto serve --author` using that wav as the fake microphone, `docto listen` prints
// the signed line, then the docto skill's ffmpeg + whisper-cli steps turn it into a transcript. Needs: macOS `say`,
// ffmpeg, whisper-cli with ~/.cache/whisper-models/ggml-small.en.bin, Playwright and Chrome.
// Run: npm run build && node scripts/e2e-voice.cjs
const { spawn, execFileSync } = require("node:child_process");
const { mkdtempSync, writeFileSync, readFileSync, existsSync } = require("node:fs");
const { tmpdir, homedir } = require("node:os");
const { join, resolve } = require("node:path");
const { createRequire } = require("node:module");

const ROOT = resolve(__dirname, "..");
const CLI = join(ROOT, "dist", "cli.js");
const SENTENCE = "Please add a claim that seat holds expire after forty five seconds.";
const MODEL = join(homedir(), ".cache", "whisper-models", "ggml-small.en.bin");
const req = createRequire(__filename);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadPlaywright() {
  try { return req("playwright"); } catch { /* fall through */ }
  return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright"));
}
function fail(msg) { console.error("e2e-voice: " + msg); process.exit(1); }

(async () => {
  if (!existsSync(CLI)) fail("run `npm run build` first (no dist/cli.js)");
  if (!existsSync(MODEL)) fail("no whisper model at " + MODEL);
  const dir = mkdtempSync(join(tmpdir(), "docto-e2e-voice-"));
  const file = join(dir, "d.md");
  writeFileSync(file, "---\ntitle: Voice check\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a depth=detail status=pending}\nA first claim.\n:::\n");

  // 1. A known sentence as 16-bit PCM wav: Chrome's fake audio capture reads wav.
  const aiff = join(dir, "say.aiff"), wav = join(dir, "say.wav");
  execFileSync("say", ["-o", aiff, SENTENCE]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav]);

  // 2. docto serve --author, then docto listen on the same folder.
  const serve = spawn(process.execPath, [CLI, "serve", file, "--author", "--port", "0"], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  serve.stdout.on("data", (d) => { out += d; });
  serve.stderr.on("data", (d) => { out += d; });
  let url = "";
  for (let i = 0; i < 100 && !url; i++) { await sleep(100); url = (/http:\/\/127\.0\.0\.1:\d+\/?/.exec(out) || [""])[0]; }
  if (!url) { serve.kill(); fail("serve printed no address:\n" + out); }

  const listen = spawn(process.execPath, [CLI, "listen", dir], { stdio: ["ignore", "pipe", "pipe"] });
  let lline = "";
  listen.stdout.on("data", (d) => { lline += d; });
  await sleep(1500);

  // 3. Headless Chrome records twice: a voice note (mic only), then Record (fake tab capture + mic).
  const pw = loadPlaywright();
  const chrome = process.env.DOCTO_CHROME || "";
  const browser = await pw.chromium.launch({
    ...(chrome ? { executablePath: chrome } : { channel: "chrome" }),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + wav,
      "--auto-accept-this-tab-capture", "--auto-select-desktop-capture-source=Entire screen"],
  });
  const norm = (s) => s.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  const seen = () => lline.trim().split("\n").filter(Boolean).length;
  try {
    for (const [mode, item, video] of [["voice note", "#mi-voice", false], ["record", "#mi-record", true]]) {
      const before = seen();
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["microphone"] });
      const page = await ctx.newPage();
      await page.goto(url);
      await page.waitForTimeout(400);
      await page.locator("#more-btn").click();
      await page.locator(item).click();
      await page.waitForSelector("#rec-pill .rec-dot", { timeout: 15000 });
      await page.waitForTimeout(9000); // the sentence plus a pause
      await page.locator("#more-btn").click();
      await page.locator(item).click();
      await page.waitForFunction(() => /saved/.test(document.getElementById("rec-pill")?.textContent ?? ""), null, { timeout: 20000 });
      await ctx.close();

      // 4. The line listen printed for this recording.
      for (let i = 0; i < 100 && seen() <= before; i++) await sleep(100);
      const line = JSON.parse(lline.trim().split("\n").filter(Boolean)[before] || "null");
      if (!line) fail(mode + ": listen printed no line");
      console.log(mode + " listen: " + JSON.stringify(line));
      if (line.event !== "walkthrough" || line.hasVideo !== video) fail(mode + ": unexpected line (hasVideo should be " + video + ")");
      if (!existsSync(join(line.dir, "manifest.json"))) fail(mode + ": no manifest.json");

      // 5. The skill's steps: ffmpeg to 16 kHz mono wav, whisper-cli to transcript.json.
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", line.media, "-vn", "-ac", "1", "-ar", "16000", join(line.dir, "a.wav")]);
      execFileSync("whisper-cli", ["-m", MODEL, "-f", join(line.dir, "a.wav"), "-ojf", "-of", join(line.dir, "transcript")], { stdio: ["ignore", "ignore", "ignore"] });
      const tj = JSON.parse(readFileSync(join(line.dir, "transcript.json"), "utf8"));
      const text = (tj.transcription || []).map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
      console.log(mode + " said:       " + SENTENCE);
      console.log(mode + " transcript: " + text);
      const hits = ["seat", "holds", "expire", "claim"].filter((w) => norm(text).includes(w));
      if (hits.length < 3) fail(mode + ": the transcript does not hold the sentence");
    }
  } finally { await browser.close(); serve.kill(); listen.kill(); }
  console.log("e2e-voice: ok (voice note and record)");
})().catch((e) => fail(String((e && e.stack) || e)));
