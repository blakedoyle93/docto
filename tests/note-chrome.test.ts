// The note record in real Chrome: plain body text on the one left edge with no chip, ring, label or "No source"; a pending
// note keeps its mark; callouts are a quiet hanging rule (amber only for warn); Summary shows only depth=summary notes.
// 390 and 1440, light and dark. Screenshots go to $DOCTO_SHOTS. Skipped, and said so, without Playwright.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../src/server.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";

const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("note layout tests skipped: no Playwright");

const SRC = `---
title: Ferry notes
sections:
  - id: what
    title: What we are doing
  - id: more
    title: More
---

:::summary{id=s-lede section=what lens=po depth=summary status=approved}
The week should feel calmer for everyone.
:::

:::note{id=n-sum section=what depth=summary status=approved}
This is the plain opening note, written the way you would write it in any document, and it is the one that shows at Summary.
:::

:::claim{id=c-bare section=what depth=detail status=approved}
Holds expire after ten minutes.
:::

:::note{id=n-plain section=what depth=detail status=approved}
Some ordinary writing with a [link](#c-bare) in it, long enough to wrap over a couple of lines on a phone so the measure is plain to see.

## A small heading

- first thing
- second thing

> A quoted line, which is the only italic.
:::

:::note{id=n-info section=what depth=detail tone=info status=approved}
Good to know before you start.
:::

:::note{id=n-tip section=what depth=detail tone=tip status=approved}
Run the check first, then the build.
:::

:::note{id=n-warn section=what depth=detail tone=warn status=approved}
Do not run this against the live database.
:::

:::note{id=n-pend section=what depth=detail status=pending}
Written by an agent, so it waits for a person.
:::

:::note{id=n-draft section=what depth=detail status=draft}
A thought still being written.
:::
`;

const servers: { close: () => void }[] = [];
afterAll(async () => { for (const s of servers) s.close(); await closeChrome(); });

async function open(w: number, scheme: "light" | "dark", hash: string) {
  const file = join(mkdtempSync(join(tmpdir(), "docto-note-")), "d.md");
  writeFileSync(file, SRC);
  const s = await startServer({ file, port: 0, answerer: null, author: false });
  servers.push(s);
  const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 900 }, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errs: string[] = [];
  page.on("pageerror", (e: Error) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${(s.address() as { port: number }).port}/${hash}`);
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
const shot = (page: any, name: string) => process.env.DOCTO_SHOTS ? page.screenshot({ path: join(process.env.DOCTO_SHOTS, name), fullPage: true }) : Promise.resolve();

describe.skipIf(!canRun)("a note in the page", () => {
  for (const w of [1440, 390]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: plain text on the claim's left edge, no chip, ring, label or No source, pending and draft marked`, async () => {
      const { ctx, page, errs } = await open(w, scheme, "#lens=eng&depth=all");
      try {
        const m = await page.evaluate(() => {
          const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[hidden]"); };
          const edge = (e: Element) => { const cs = getComputedStyle(e); return Math.round(e.getBoundingClientRect().left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft)); };
          const note = (id: string) => document.querySelector(`#rec-${id}`) as HTMLElement;
          const parts = (id: string) => ({
            shown: vis(note(id)),
            chip: [...note(id).querySelectorAll(".ev-chip,.conf,.chip,.nosrc,.ev-pending,.evidence")].filter(vis).length,
            marks: [...note(id).querySelectorAll(".status")].filter(vis).map((x) => x.textContent),
            edge: edge(note(id).querySelector(":scope>.rbody>.body")!),
            border: getComputedStyle(note(id).querySelector(":scope>.rbody>.body")!).borderLeftColor,
            bw: getComputedStyle(note(id).querySelector(":scope>.rbody>.body")!).borderLeftWidth,
            style: getComputedStyle(note(id).querySelector(":scope>.rbody>.body p")!).fontStyle,
            size: getComputedStyle(note(id).querySelector(":scope>.rbody>.body p")!).fontSize,
          });
          const claim = document.querySelector("#rec-c-bare") as HTMLElement;
          return {
            ids: Object.fromEntries(["n-plain", "n-info", "n-tip", "n-warn", "n-pend", "n-draft"].map((i) => [i, parts(i)])),
            claimEdge: edge(claim.querySelector(":scope>.rbody>.body")!),
            claimSize: getComputedStyle(claim.querySelector(":scope>.rbody>.body p")!).fontSize,
            claimNoSource: [...claim.querySelectorAll(".nosrc")].filter(vis).length,
            noteNoSource: [...document.querySelectorAll('[data-type="note"] .nosrc')].length,
            h1: document.querySelectorAll("h1").length,
            heading: document.querySelector("#rec-n-plain h3")?.textContent,
            li: document.querySelectorAll("#rec-n-plain li").length,
            bullet: getComputedStyle(document.querySelector("#rec-n-plain li")!).listStyleType,
            quote: getComputedStyle(document.querySelector("#rec-n-plain blockquote p, #rec-n-plain blockquote")!).fontStyle,
            cells: document.querySelectorAll("#rec-n-plain td").length,
            sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
            warn: getComputedStyle(document.documentElement).getPropertyValue("--warn").trim(),
          };
        });
        for (const [id, p] of Object.entries(m.ids)) {
          expect(p.shown, id).toBe(true);
          expect(p.chip, id).toBe(0);
          expect(p.edge, id).toBe(m.claimEdge);
          expect(p.size, id).toBe(m.claimSize);
        }
        expect(m.ids["n-plain"]!.bw).toBe("0px");
        expect(m.ids["n-plain"]!.marks).toEqual([]);
        expect(m.ids["n-plain"]!.style).toBe("normal");
        expect(m.ids["n-pend"]!.marks).toEqual(["Pending review"]);
        expect(m.ids["n-draft"]!.marks).toEqual(["Draft"]);
        for (const id of ["n-info", "n-tip"]) expect(m.ids[id]!.bw, id).toBe("2px");
        expect(m.ids["n-warn"]!.bw).toBe("4px");
        // Three different rules: warn is the page's amber, info and tip are not.
        const colours = new Set(["n-info", "n-tip", "n-warn"].map((i) => m.ids[i]!.border));
        expect(colours.size).toBe(3);
        expect(m.claimNoSource).toBe(1);
        expect(m.noteNoSource).toBe(0);
        expect(m.h1).toBe(1);
        expect(m.heading).toBe("A small heading");
        expect(m.li).toBe(2);
        expect(m.bullet).toBe("disc");
        expect(m.quote).toBe("italic");
        expect(m.sw).toBeLessThanOrEqual(m.cw);
        expect(errs).toEqual([]);
        await shot(page, `note-${w}-${scheme}.png`);
      } finally { await ctx.close(); }
    });
  }

  it("Summary shows the depth=summary note and not the detail ones; All shows every note", async () => {
    const { ctx, page, errs } = await open(1440, "light", "#lens=po&depth=summary");
    try {
      const shown = () => page.evaluate(() => [...document.querySelectorAll('[data-type="note"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[hidden]"); }).map((e) => e.getAttribute("data-record-id")));
      expect(await shown()).toEqual(["n-sum"]);
      await shot(page, "note-summary-1440-light.png");
      await page.goto(page.url().split("#")[0] + "#lens=po&depth=all");
      await page.reload();
      await page.waitForTimeout(300);
      expect((await shown()).sort()).toEqual(["n-draft", "n-info", "n-pend", "n-plain", "n-sum", "n-tip", "n-warn"]);
      expect(errs).toEqual([]);
    } finally { await ctx.close(); }
  });

  it("every lens carries a note by default, and print shows it plain with its pending mark", async () => {
    for (const lens of ["po", "eng", "vis"]) {
      const { ctx, page } = await open(1440, "light", `#lens=${lens}&depth=all`);
      try {
        expect(await page.locator("#rec-n-plain").isVisible(), lens).toBe(true);
        expect(await page.locator("#rec-n-pend .status").first().textContent(), lens).toBe("Pending review");
        if (lens === "po") {
          await page.emulateMedia({ media: "print" });
          await page.waitForTimeout(200);
          expect(await page.locator("#rec-n-plain").isVisible()).toBe(true);
          expect(await page.locator("#rec-n-pend .status").first().isVisible()).toBe(true);
        }
      } finally { await ctx.close(); }
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    it(`${scheme}: each callout rule is 3:1 against the page, the tint differs from it, and warn says Caution on screen`, async () => {
      const { ctx, page } = await open(1440, scheme, "#lens=po&depth=all");
      try {
        const m = await page.evaluate(() => {
          const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
          const lum = (c: string) => { const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as number[]; return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
          const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
          const page = getComputedStyle(document.body).backgroundColor;
          const out: Record<string, any> = {};
          for (const id of ["n-info", "n-tip", "n-warn"]) {
            const b = document.querySelector(`#rec-${id}>.rbody>.body`)!;
            const cs = getComputedStyle(b);
            out[id] = { rule: ratio(cs.borderLeftColor, page), tint: ratio(cs.backgroundColor, page), lead: getComputedStyle(b, "::before").content, w: cs.borderLeftWidth, vh: document.querySelector(`#rec-${id} .vh`)?.textContent };
          }
          return out;
        });
        for (const id of ["n-info", "n-tip", "n-warn"]) {
          expect(m[id].rule, id).toBeGreaterThanOrEqual(3);
          expect(m[id].tint, id).toBeGreaterThanOrEqual(1.05);
        }
        expect(m["n-warn"].lead).toContain("Caution");
        expect(m["n-warn"].w).toBe("4px");
        expect(m["n-info"].lead).toBe("none");
        expect([m["n-info"].vh, m["n-tip"].vh, m["n-warn"].vh]).toEqual(["Info: ", "Tip: ", "Caution: "]);
      } finally { await ctx.close(); }
    });
  }

  it("forced colours: the callout rules are still drawn, and the lead word is still there", async () => {
    const { ctx, page } = await open(1440, "light", "#lens=po&depth=all");
    try {
      await page.emulateMedia({ forcedColors: "active" });
      await page.waitForTimeout(200);
      const m = await page.evaluate(() => ["n-info", "n-warn"].map((id) => { const cs = getComputedStyle(document.querySelector(`#rec-${id}>.rbody>.body`)!); return [cs.borderLeftStyle, cs.borderLeftWidth, cs.borderLeftColor !== cs.backgroundColor]; }));
      expect(m).toEqual([["solid", "2px", true], ["solid", "4px", true]]);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("#rec-n-warn>.rbody>.body")!, "::before").content)).toContain("Caution");
      await shot(page, "note-forced-colors-1440.png");
    } finally { await ctx.close(); }
  });
});
