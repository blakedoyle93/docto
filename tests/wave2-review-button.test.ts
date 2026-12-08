// Wave 2 slice 1, item 3: one "Review N" button in the top bar replaces the pending readouts (the "N of M pending
// review" box and its filter button, each section's "N pending", the Menu's amber dot, the status line's "N pending").
// Pending reads "Needs your review". A click goes to the next record that needs review, and wraps.
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { wholePage } from "./whole-page.js";
import { El, parseHtml } from "./fake-dom.js";

const SRC = `---
title: Ferry holds
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
---

:::claim{id=c1 section=a status=approved}
Holds expire after ten minutes.
:::

:::claim{id=c2 section=a status=pending}
The bank takes up to twelve minutes.
:::

:::risk{id=k1 section=b status=approved}
Riders lose seats.
:::

:::claim{id=c3 section=b depth=appendix status=pending}
The retry job runs every five minutes.
:::

:::claim{id=c4 section=b status=draft}
A draft nobody has looked at.
:::
`;
// A record with no status parses as approved, so the pending ones name it.
const ALL_OK = SRC.replace(/status=(pending|draft)/g, "status=approved");
const doc = (s: string) => {
  const r = parseDoc(s, "d.md");
  if (r.errors.length) throw new Error(r.errors.map((e) => e.message).join("; "));
  return r.doc;
};

describe("Review N replaces every pending readout", () => {
  for (const [mode, html] of [["reader", renderDoc(doc(SRC), undefined, { simple: true })], ["full", renderDoc(doc(SRC))], ["author", renderDoc(doc(SRC), { token: "t".repeat(32), base: "b" })]] as const) {
    it(`${mode}: one Review 3 button in the top bar, none of the old counts`, () => {
      const page = parseHtml(html);
      const bar = page.querySelector("header.bar") as El;
      const btns = page.querySelectorAll("#review-btn");
      expect(btns).toHaveLength(1);
      expect(bar.querySelector("#review-btn"), "in the top bar").not.toBeNull();
      expect((btns[0] as El).textContent.replace(/\s+/g, " ").trim()).toBe("Review 3");
      expect((btns[0] as El).getAttribute("aria-label")).toBe("Review: 3 records need your review. Go to the next one");
      for (const sel of ["#pend", ".pend-n", "#pend-btn", ".sec-pend", ".menu-dot"]) expect(page.querySelectorAll(sel), sel).toEqual([]);
      expect(html).not.toMatch(/aria-label="Menu, \d+ pending"/);
      expect(html).not.toMatch(/\d+ of \d+ pending review|>\d+ pending</);
      expect(html).not.toContain("Pending review");
      // The record still says it to a screen reader, in the new words.
      expect(html).toContain(">Needs your review</span>");
    });
  }
  it("no button when every record is approved", () => {
    const html = renderDoc(doc(ALL_OK));
    expect(parseHtml(html).querySelectorAll("#review-btn")).toEqual([]);
  });
  it("a hidden record is not counted", () => {
    const html = renderDoc(doc(SRC.replace("{id=c2 section=a status=pending}", "{id=c2 section=a status=pending visibility=hidden}")));
    expect((parseHtml(html).querySelector("#review-btn") as El).textContent.trim()).toBe("Review 2");
  });
});

describe("a click goes to the next record that needs review, and wraps", () => {
  it("c2, then c3 (in the appendix: brought on screen), then c4, then c2 again", async () => {
    const p = wholePage(SRC);
    const btn = () => p.document.getElementById("review-btn") as El;
    expect(p.visible("c3")).toBe(false);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await p.click(btn());
      const m = /(?:^|[#&])r=([\w-]+)/.exec(p.location.hash);
      seen.push(m?.[1] ?? "");
      expect(p.visible(seen[i] as string), seen[i]).toBe(true);
    }
    expect(seen).toEqual(["c2", "c3", "c4", "c2"]);
    expect(p.errors).toEqual([]);
  });
});
