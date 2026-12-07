// Highlighted code and cited excerpts in real Chrome: 390 and 1440, light and dark. A built page opened from disk (so the
// excerpt is in it): colours differ by token, the code font is monospace, Copy works and says "Copied", a long line scrolls
// inside its own region (a tab stop only then) and the page never scrolls sideways, the excerpt is closed until opened,
// the drift note shows, print wraps. Screenshots go to docs/render-check (code-*.png). Skipped without Playwright.
import { describe, it, expect, afterAll, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("code layout tests skipped: no Playwright");
afterAll(async () => { await closeChrome(); });

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shots = join(root, "docs", "render-check");
const LONG = "const veryLongLine = [" + Array.from({ length: 40 }, (_, i) => `"item-number-${i}"`).join(", ") + "];";
const SRC = `---
title: Code
repos:
  reap: ./reap
sections:
  - id: s
    title: Code
---

:::claim{id=c1 section=s depth=summary status=approved approved_by=Blake approved_on=2026-12-07}
How a hold is checked, with a \`short\` inline span.

\`\`\`ts numbers hl=2
export function check(id: string): boolean {
  const ttl = 600; // seconds
  return load(id, "hold").age < ttl;
}
\`\`\`

\`\`\`ts
${LONG}
\`\`\`

\`\`\`diff
@@ -1,2 +1,2 @@
-const ttl = 300;
+const ttl = 600;
 return ttl;
\`\`\`
:::

:::evidence{id=e1 for=c1 section=s depth=summary status=approved src="reap:src/a.ts#L2-L4"}
The hold lasts ten minutes.
:::

:::evidence{id=e2 for=c1 section=s depth=summary status=approved src="reap:src/a.ts#L6-L7"}
The sweep runs each minute.
:::
`;

function build(): string {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "docto-codechrome-")));
  mkdirSync(join(work, "reap", "src"), { recursive: true });
  writeFileSync(join(work, "reap", "src", "a.ts"), "// head\nexport const ttl = 600;\nexport function age(a: number) {\n  return Date.now() - a;\n}\nexport const sweep = 60;\nexport const every = 1;\n");
  writeFileSync(join(work, "d.md"), SRC);
  const cli = join(root, "dist", "cli.js");
  expect(spawnSync("node", [cli, "cite-check", join(work, "d.md")], { encoding: "utf8" }).status).toBe(0);
  writeFileSync(join(work, "reap", "src", "a.ts"), "// head\nexport const ttl = 900;\nexport function age(a: number) {\n  return Date.now() - a;\n}\nexport const sweep = 60;\nexport const every = 1;\n");
  expect(spawnSync("node", [cli, "build", join(work, "d.md"), "-o", join(work, "o.html"), "--excerpts"], { encoding: "utf8" }).status).toBe(0);
  return join(work, "o.html");
}

describe.skipIf(!canRun)("code in Chrome", () => {
  const page0 = canRun ? build() : "";
  for (const w of [1440, 390]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: coloured tokens, mono font, scroll region, Copy, excerpt closed then open with a drift note`, async () => {
      const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
      const page = await ctx.newPage();
      const errs: string[] = [];
      page.on("pageerror", (e: Error) => errs.push(String(e)));
      try {
        await page.goto(`file://${page0}#lens=po&depth=all`);
        await page.waitForTimeout(400);
        const m = await page.evaluate(() => {
          const blocks = [...document.querySelectorAll("#doc .rbody > .body .codeblock")] as HTMLElement[];
          const first = blocks[0]!;
          const col = (sel: string) => getComputedStyle(first.querySelector(sel)!).color;
          const scrolls = [...document.querySelectorAll("#doc .cb-scroll")] as HTMLElement[];
          const long = blocks[1]!.querySelector(".cb-scroll") as HTMLElement;
          return {
            n: blocks.length,
            font: getComputedStyle(first.querySelector("code")!).fontFamily,
            kw: col(".tk-kw"), str: col(".tk-s"), com: col(".tk-c"), num: col(".tk-n"), plain: getComputedStyle(first.querySelector("code")!).color,
            hlBg: getComputedStyle(first.querySelector(".cl.hl")!).backgroundColor,
            lnBefore: getComputedStyle(first.querySelector(".cl")!, "::before").content,
            btnH: (first.querySelector(".cb-copy") as HTMLElement).getBoundingClientRect().height,
            longTab: long.getAttribute("tabindex"), longRole: long.getAttribute("role"), longOver: long.scrollWidth > long.clientWidth,
            shortTab: (first.querySelector(".cb-scroll") as HTMLElement).getAttribute("tabindex"), shortOver: (first.querySelector(".cb-scroll") as HTMLElement).scrollWidth > (first.querySelector(".cb-scroll") as HTMLElement).clientWidth + 1,
            pageW: document.documentElement.scrollWidth, viewW: document.documentElement.clientWidth,
            lang: first.querySelector(".cb-lang")!.textContent,
            delText: blocks[2]!.querySelector(".cl-del")!.textContent, insMark: blocks[2]!.querySelector(".cl-ins .tk-m")!.textContent,
            inlineFont: getComputedStyle(document.querySelector("#doc p code")!).fontFamily,
            scrollCount: scrolls.length,
          };
        });
        expect(m.n).toBe(3);
        expect(m.font).toMatch(/monospace|Menlo|Consolas/);
        expect(m.inlineFont).toMatch(/monospace|Menlo/);
        expect(new Set([m.kw, m.str, m.com, m.num, m.plain]).size).toBe(5);
        expect(m.hlBg).not.toBe("rgba(0, 0, 0, 0)");
        expect(m.lnBefore).toContain("counter(ln)");
        expect(m.btnH).toBeGreaterThanOrEqual(44);
        expect(m.longOver).toBe(true);
        expect(m.longTab).toBe("0");
        expect(m.longRole).toBe("region");
        // Only a block that really scrolls is a tab stop.
        expect(m.shortTab).toBe(m.shortOver ? "0" : "-1");
        expect(m.pageW).toBeLessThanOrEqual(m.viewW);
        expect(m.lang).toBe("TypeScript");
        expect(m.delText).toBe("-const ttl = 300;");
        expect(m.insMark).toBe("+");
        // Copy: the text of the code, no line numbers, and "Copied" announced.
        const btn = page.locator("#doc .codeblock").first().locator(".cb-copy");
        await btn.focus();
        await btn.click();
        await page.waitForTimeout(250);
        expect(await btn.innerText()).toBe("Copied");
        expect(await page.locator("#doc .codeblock").first().locator(".cb-live").textContent()).toBe("Copied");
        const clip = await page.evaluate(() => navigator.clipboard.readText());
        expect(clip.startsWith("export function check(id: string): boolean {\n  const ttl = 600;")).toBe(true);
        expect(clip).not.toMatch(/^1\s/m);
        // Excerpt: closed until opened; the drift note on the one whose lines changed.
        const xc = page.locator(".xc").first();
        const chip = page.locator(".ev-chip").first();
        if (await chip.isVisible() && (await chip.getAttribute("aria-expanded")) === "false") await chip.click();
        expect(await xc.evaluate((d: HTMLDetailsElement) => d.open)).toBe(false);
        expect(await page.locator(".xc").count()).toBe(2);
        await xc.locator("summary").click();
        expect(await xc.evaluate((d: HTMLDetailsElement) => d.open)).toBe(true);
        expect(await xc.innerText()).toContain("ttl = 900");
        expect(await xc.innerText()).toMatch(/Code changed since/);
        expect(await xc.innerText()).toMatch(/Read on \d{4}-\d{2}-\d{2}/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        expect(errs).toEqual([]);
        mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: join(shots, `code-${w}-${scheme}.png`), fullPage: true });
      } finally { await ctx.close(); }
    });
  }

  it("print keeps the code wrapped, no sideways scroll, no Copy button", async () => {
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 800, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto(`file://${page0}#lens=po&depth=all`);
      await page.emulateMedia({ media: "print" });
      await page.waitForTimeout(300);
      const p = await page.evaluate(() => {
        const long = document.querySelectorAll("#doc .codeblock")[1]!;
        const c = long.querySelector("code")!;
        return { ws: getComputedStyle(c).whiteSpace, btn: getComputedStyle(long.querySelector(".cb-copy")!).display, over: (long.querySelector(".cb-scroll") as HTMLElement).scrollWidth > (long.querySelector(".cb-scroll") as HTMLElement).clientWidth + 1 };
      });
      expect(p.ws).toBe("pre-wrap");
      expect(p.btn).toBe("none");
      expect(p.over).toBe(false);
    } finally { await ctx.close(); }
  });
});
