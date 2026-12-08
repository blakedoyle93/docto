// Live feedback phase B: the open author page follows the file. Static checks on the script, then real Chrome:
// an outside write redraws the record in place (no reload), and an open editor's typed text is never lost.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authorScript } from "../src/author-client.js";
import { AUTHOR_HEADER } from "../src/brand.js";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

describe("the author script follows the file", () => {
  const js = authorScript();
  it("reads /events with fetch and the author header, never EventSource", () => {
    expect(js).toContain('fetch("/events"');
    expect(js).toContain(`"${AUTHOR_HEADER}":AU_TOKEN`);
    expect(readFileSync(join(__dirname, "..", "src", "author-client.ts"), "utf8")).not.toContain("new EventSource");
  });
  it("stops on 401, 403 and 404, skips its own hashes, and says once that an edit is kept", () => {
    expect(js).toContain("r.status===401||r.status===403||r.status===404");
    expect(js).toContain("auOwn.indexOf(h)>=0");
    expect(js).toContain("The file changed. Your edit is kept.");
  });
  it("shows the agent's stage as text in the pill slot, refetches replies on event: reviews, and files a reply note", () => {
    expect(js).toContain('ev==="agent"');
    expect(js).toContain('ev==="reviews"');
    expect(js).toContain('fetch("/author/live"');
    expect(js).toContain('slot:"reply"');
    expect(js).toContain("Nobody is listening");
    // The agent's words are only ever text.
    expect(readFileSync(join(__dirname, "..", "src", "agent-client.ts"), "utf8")).not.toMatch(/innerHTML|insertAdjacentHTML|\.href\s*=|href:/);
  });
  it("the script still parses", () => {
    expect(() => new Function(js)).not.toThrow();
  });
});

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("live-author chrome tests skipped: no Playwright");
const servers: { close: () => void }[] = [];
afterAll(async () => { for (const sv of servers) sv.close(); await closeChrome(); });

const doc = (one: string, two: string) => `---\ntitle: Live doc\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a depth=summary status=pending}\n${one}\n:::\n\n:::claim{id=c2 section=a depth=summary status=pending}\n${two}\n:::\n`;
const OUT = join(__dirname, "..", "docs", "render-check", "live-b");

async function setup(width: number) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-live-b-")), "d.md");
  writeFileSync(file, doc("First words.", "Second words."));
  const sv = await startServer({ file, port: 0, author: true });
  servers.push(sv);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width, height: width < 700 ? 800 : 900 }, colorScheme: "light", hasTouch: width < 700, isMobile: width < 700 });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(sv.address() as { port: number }).port}/`);
  await page.waitForTimeout(600);
  await page.evaluate(() => { (window as any).__marker = "kept"; });
  return { file, ctx, page, errs };
}

describe.skipIf(!canRun)("live author page in Chrome", () => {
  it("an outside write redraws the record in place within 2 s, no reload", async () => {
    const { file, ctx, page, errs } = await setup(1440);
    try {
      writeFileSync(file, doc("First words, rewritten from outside.", "Second words."));
      await page.waitForFunction(() => document.querySelector('[data-record-id="c1"]')?.textContent?.includes("rewritten from outside"), null, { timeout: 2000 });
      expect(await page.evaluate(() => (window as any).__marker)).toBe("kept");
      expect(await page.locator('[data-record-id="c1"].flash').count()).toBe(1);
      expect(await page.locator('[data-record-id="c2"].flash').count()).toBe(0);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  }, 60000);

  it("an open editor's typed text survives an outside write, and the swap waits", async () => {
    const { file, ctx, page } = await setup(1440);
    try {
      await page.locator('[data-record-id="c1"] .body').first().click();
      const tx = page.locator('[data-record-id="c1"] .au-inline textarea');
      await tx.waitFor({ timeout: 3000 });
      await tx.fill("My unsaved words");
      writeFileSync(file, doc("First words.", "Second words, changed outside."));
      await page.waitForTimeout(1800);
      expect(await tx.inputValue()).toBe("My unsaved words");
      expect(await page.locator('[data-record-id="c2"]').textContent()).not.toContain("changed outside");
      // Close the editor: the held change is drawn.
      await tx.press("Escape");
      await page.getByRole("button", { name: "Discard", exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-record-id="c2"]')?.textContent?.includes("changed outside"), null, { timeout: 4000 });
      expect(await page.evaluate(() => (window as any).__marker)).toBe("kept");
      expect(readFileSync(file, "utf8")).not.toContain("My unsaved words");
    } finally { await ctx.close(); }
  }, 60000);

  it("render check: a just-redrawn record at 390 and 1440", async () => {
    for (const w of [390, 1440]) {
      const { file, ctx, page } = await setup(w);
      try {
        writeFileSync(file, doc("First words, rewritten from outside.", "Second words."));
        await page.waitForFunction(() => document.querySelector('[data-record-id="c1"].flash'), null, { timeout: 2000 });
        await page.screenshot({ path: join(OUT, `redrawn-${w}.png`) });
      } finally { await ctx.close(); }
    }
  }, 60000);
});
