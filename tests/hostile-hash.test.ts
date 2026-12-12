// Review of wave E, must-fix 1: an address is text a stranger chose. `#r=%0A` made a selector with a raw newline in a
// quoted string, which a browser refuses with a SyntaxError: the page script stopped there, before the saved comments
// were read. The fake DOM now refuses the same selectors Chromium does, and the whole built page is opened at every
// hostile address the review used, cold and as a change of address on an open page.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { STORAGE_PREFIX } from "../src/brand.js";
import { El, FakeStorage, cssEscape, parseHtml } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";

const SRC = `---
title: Hostile
created: 2026-11-01
sections:
  - id: a
    title: Alpha
---

:::claim{id=c-open section=a depth=summary status=approved}
Lead claim with enough words to anchor a comment on.
:::

:::claim{id=c-eng section=a depth=detail audience=eng status=approved}
An engineering claim.
:::

:::claim{id=c-app section=a depth=appendix status=approved}
An appendix claim.
:::
`;
// The review's list; {big} is 200,000 characters and {many} is 3,000 repeats of one key, written out here.
export const HOSTILE = (JSON.parse(readFileSync("tests/hostile-hashes.json", "utf8")) as string[]).map((h) => h.replace("{big}", "x".repeat(200000)).replace("{many}", "r=a&".repeat(3000)));
const NOT_HERE = ["#r=%0A", "#r=a%0Ab", "#rec-%0A", "#r=a'b]", "#r=%5C", "#r=x%00y", "#r=%22%5D%2C*%2C%5Bx%3D%22", "#r=c.weird:id", "#r=c-secret"];
const KEY = `${STORAGE_PREFIX}-local:Hostile · Doctopus`;
const ask = { id: "L1", kind: "comment", local: true, text: "Is this right?", reader: "Mara", created: "2026-12-06T10:00:00.000Z", status: "pending", anchor: { recordId: "c-open", quote: "", prefix: "", suffix: "", recordHash: "" } };
const saved = () => new FakeStorage({ [KEY]: JSON.stringify([ask]) });

describe("the fake DOM refuses what Chromium refuses", () => {
  const root = parseHtml('<div><p data-record-id="x">x</p><p data-record-id="q&quot;]">y</p></div>');
  (root.querySelector("p") as El).setAttribute("data-record-id", "a\nb");
  it("a raw newline, carriage return or form feed in a quoted string, and an unclosed string, are a SyntaxError", () => {
    for (const s of ['[data-record-id="\n"]', '[data-record-id="a\nb"]', '[data-record-id="a\rb"]', '[data-record-id="a\fb"]', '[data-record-id="a]', "[data-x='a\n']"]) {
      expect(() => root.querySelector(s), JSON.stringify(s)).toThrowError(/is not a valid selector/);
      expect(() => root.matches(s)).toThrowError(/is not a valid selector/);
      expect(() => root.closest(s)).toThrowError(/is not a valid selector/);
    }
  });
  it("the same text through CSS.escape is a selector, and finds the element whose attribute is exactly that text", () => {
    for (const id of ["a\nb", 'q"]', "\n", "a'b]", "\\", "c.weird:id", "1x", "-", "\u{1F4A9}"]) {
      const sel = `[data-record-id="${cssEscape(id)}"]`;
      expect(root.querySelectorAll(sel).map((e: El) => e.getAttribute("data-record-id")), JSON.stringify(id)).toEqual(["a\nb", 'q"]'].includes(id) ? [id] : []);
    }
    expect([cssEscape("a\nb"), cssEscape('q"]'), cssEscape("1x"), cssEscape("-")]).toEqual(["a\\a b", 'q\\"\\]', "\\31 x", "\\-"]);
  });
});

describe("a hostile address", () => {
  it(`all ${HOSTILE.length} of the review's addresses: the page script runs to its end and the saved comment is on the page`, () => {
    expect(HOSTILE.length).toBe(43);
    for (const h of HOSTILE) {
      const tag = JSON.stringify(h.slice(0, 60));
      let p!: ReturnType<typeof wholePage>;
      expect(() => { p = wholePage(SRC, { hash: h, storage: saved() }); p.flush(); }, `cold ${tag}`).not.toThrow();
      expect(p.document.getElementById("q-L1"), `cold ${tag}: the saved comment was read`).not.toBeNull();
      expect(p.document.querySelectorAll("img,script").filter((e) => e.getAttribute("type") !== "application/json"), tag).toEqual([]);
      // One view: no address can leave the page in a lens, or the record list empty.
      expect(p.main.hasAttribute("data-lens"), tag).toBe(false);
      expect(p.shown().length, `cold ${tag}`).toBeGreaterThan(0);
      // Not swallowed either: an address that names no record says so, in the page's own words.
      if (NOT_HERE.includes(h)) expect(p.note(), `cold ${tag}`).toBe("That record is not in this doc");
      // The same address typed into an open page.
      const live = wholePage(SRC, { storage: saved() });
      live.flush();
      expect(() => { live.location.hash = h; live.fire("hashchange"); live.flush(); }, `live ${tag}`).not.toThrow();
      expect(live.shown().length, `live ${tag}`).toBeGreaterThan(0);
      if (NOT_HERE.includes(h)) expect(live.note(), `live ${tag}`).toBe("That record is not in this doc");
    }
  });
  it("an id with CSS punctuation in it is still found by address when a record carries it", () => {
    const p = wholePage(SRC, { hash: "#r=c-eng" });
    expect([p.visible("c-eng"), p.note()]).toEqual([true, ""]);
  });
  it("a failure while the address is applied does not stop the page: the comments are still read, and later addresses still work", () => {
    // Safari refuses replaceState after 100 calls in 30 seconds (SecurityError); a private window can refuse it outright.
    const p = wholePage(SRC, { hash: "#r=c-open", storage: saved(), before: (env) => { (env.history as { replaceState: () => void }).replaceState = () => { const e = new Error("The operation is insecure."); e.name = "SecurityError"; throw e; }; } });
    p.flush();
    expect(p.document.getElementById("q-L1")).not.toBeNull();
    expect(p.visible("c-open")).toBe(true);
    expect(() => { p.location.hash = "#r=c-app"; p.fire("hashchange"); p.flush(); }).not.toThrow();
    expect(p.visible("c-app")).toBe(true);
  });
});
