// Round 2 library picks (review-J, lane r2-library): one test per item.
import { describe, it, expect } from "vitest";
import { collectLibrary } from "../src/library.js";
import { renderLibrary } from "../src/library-view.js";
import { NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";
import { library, openPage } from "./library-harness.js";

const CONFLICT = `:::conflict{id=x1 section=s audience=po,eng,vis depth=detail between=c1,c2 status=approved}\nThey disagree.\n:::\n\n`;

function withConflict() {
  const root = tempDir("r2");
  put(root, "fresh.md", docSource({ title: "Fresh notes", status: "researching", body: claim("c1", "One.") + claim("c2", "Two.", "status=pending") }), "2026-12-06");
  put(root, "fight.md", docSource({ title: "Fight", status: "researching", body: claim("c1", "Up.") + claim("c2", "Down.") + CONFLICT }), "2026-11-30");
  put(root, "old.md", docSource({ title: "Old research", status: "researching" }), "2026-01-01");
  return collectLibrary(root, { now: NOW });
}

describe("J1: docs that need attention come first; amber only on what it counts", () => {
  it("orders conflict, then stale, then last changed; the to-review count is a neutral pill, the reason sits under the title", () => {
    const html = renderLibrary(withConflict());
    const p = openPage(html);
    expect(p.titles()).toEqual(["Fight", "Old research", "Fresh notes"]);
    expect((p.$("lib-sort").querySelector("option") as { value: string }).value).toBe("need");
    const fresh = p.cards()[2]!;
    expect(fresh.querySelector(".trv")!.textContent).toBe("1 to review");
    expect(fresh.querySelector(".pend")).toBeNull();
    expect(fresh.querySelector(".card-a")).toBeNull();
    // The reason is the card's second line, right under the title.
    const fight = p.cards()[0]!;
    expect(fight.children[1]!.className).toBe("card-a");
    // Script off: the markup is in the same order.
    expect(html.indexOf(">Fight<")).toBeLessThan(html.indexOf(">Old research<"));
    expect(html.indexOf(">Old research<")).toBeLessThan(html.indexOf(">Fresh notes<"));
  });
});

describe("J3: one review vocabulary, the doc page's", () => {
  it("cards, decision chips, snippets and reasons say approved / to review; the review day is Review by", async () => {
    const root = tempDir("r2-vocab");
    put(root, "a.md", docSource({ title: "Alpha", status: "decided", front: "verified_by: Ada\nverified_on: 2026-12-01\nreview_by: 2027-03-09\n",
      body: claim("c1", "Fine.") + claim("c2", "Unreviewed zebras.", "status=pending") + decision("d1", "Maybe the quagga plan.", "status=pending state=proposed") }), "2026-12-05");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    expect(html).not.toMatch(/need your review|Not reviewed yet|Verified until|pending record/);
    expect(html).toContain("Review by 9 Mar 2027");
    expect(html).toContain("2 records to review in a decided doc");
    expect(html).toContain('<span class="pend">To review</span>');
    const p = openPage(html);
    await p.search("zebras");
    expect(p.snippet(p.cards()[0]!).querySelector(".k")!.textContent).toBe("Claim · to review");
  });
});
