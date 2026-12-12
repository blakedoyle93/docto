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
  it("cards, decision chips, snippets and reasons say approved / to review; the doc's check day is Next check (R5-5: check, never review)", async () => {
    const root = tempDir("r2-vocab");
    put(root, "a.md", docSource({ title: "Alpha", status: "decided", front: "verified_by: Ada\nverified_on: 2026-12-01\nreview_by: 2027-03-09\n",
      body: claim("c1", "Fine.") + claim("c2", "Unreviewed zebras.", "status=pending") + decision("d1", "Maybe the quagga plan.", "status=pending state=proposed") }), "2026-12-05");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    expect(html).not.toMatch(/need your review|Not reviewed yet|Verified until|pending record/);
    expect(html).toContain("Next check 9 Mar 2027");
    expect(html).not.toContain("Review by");
    expect(html).toContain("2 records to review in a decided doc");
    expect(html).toContain('<span class="pend">To review</span>');
    const p = openPage(html);
    await p.search("zebras");
    expect(p.snippet(p.cards()[0]!).querySelector(".k")!.textContent).toBe("Claim · to review");
  });
});

describe("J2 + J8: the hit is the obvious target; more hits in a doc are counted", () => {
  it("title and Enter open the hit's record while a query is on, and go back to the doc top when it is cleared", async () => {
    const root = tempDir("r2-hit");
    put(root, "a.md", docSource({ title: "Alpha", status: "researching",
      body: claim("c1", "Llamas graze early.") + claim("c2", "Llamas sleep late.") + claim("c3", "Llamas spit.") + claim("c4", "Nothing here.") }), "2026-12-05");
    put(root, "b.md", docSource({ title: "Beta", status: "researching", body: claim("c1", "One llama only.") }), "2026-12-04");
    const html = renderLibrary(collectLibrary(root, { now: NOW }));
    expect(html).not.toContain(".card-s a{color:inherit");
    const p = openPage(html);
    await p.search("llamas");
    const a = p.cards()[0]!;
    const title = a.querySelector(".card-t")!;
    expect(title.getAttribute("href")).toMatch(/^a\.html#r=c\d$/);
    expect(p.snippet(a).querySelector("a")!.getAttribute("href")).toBe(title.getAttribute("href"));
    const more = p.snippet(a).querySelector("a.more")!;
    expect(more.textContent).toBe("and 2 more in this doc");
    expect(more.getAttribute("href")).toBe("a.html");
    // Beta matches "llama" only as a prefix of nothing: "llamas" is not in it, so one card.
    expect(p.cards().length).toBe(1);
    await p.key("Enter", p.$("lib-q"));
    expect(p.location.href).toBe(title.getAttribute("href"));
    await p.search("");
    expect(title.getAttribute("href")).toBe("a.html");
    await p.search("llama");
    expect(p.snippet(p.cards().find((c) => c.querySelector(".card-t")!.textContent === "Beta")!).querySelector("a.more")).toBeNull();
  });
});

describe("J4-J7: each fact once on a card", () => {
  it("no conflict pill, no doc count line, Created in the tooltip, no sections, no No status pill, no Latest decision label; a proposed decision says Proposed by", async () => {
    const lib = withConflict();
    const html = renderLibrary(lib);
    const p = openPage(html);
    const fight = p.cards()[0]!;
    expect(fight.querySelector(".conf")).toBeNull();
    expect(fight.querySelector(".card-a")!.textContent).toBe("1 open conflict");
    expect(html).not.toMatch(/class="lib-sum"|\bsections?\b<|Latest decision|>No status</);
    expect(fight.querySelector(".card-n")!.textContent).toBe("3 records");
    // The count line is read out but shown only while a search or filter is on.
    expect(p.$("lib-live").className).toBe("lib-live vh");
    await p.search("up");
    expect(p.$("lib-live").className).toBe("lib-live");
    await p.search("");
    expect(p.$("lib-live").className).toBe("lib-live vh");
    const root = tempDir("r2-prop");
    put(root, "a.md", docSource({ title: "Alpha", front: "created: 2026-11-02\nupdated: 2026-12-04\n", body: decision("d1", "Try the quagga plan.", "status=pending state=proposed decided_by=Ada") }), "2026-12-05");
    const lib2 = collectLibrary(root, { now: NOW });
    expect(lib2.entries[0]!.passages.find((x) => x.kind === 1)!.text).toMatch(/Proposed by Ada$/);
    const alpha = openPage(renderLibrary(lib2)).cards()[0]!;
    expect(alpha.querySelector(".card-up")!.getAttribute("title")).toMatch(/Created 2 Nov 2026/);
    expect(alpha.querySelector(".card-dt")!.textContent).not.toMatch(/Created/);
  });
});

describe("J9, then R6-7: at 390 the filters and sort are one named group, with nothing off screen", () => {
  it("the status chips and Needs attention wrap, and Sort has its own line, right aligned (no sideways strip)", () => {
    const html = renderLibrary(withConflict());
    expect(html).toMatch(/<div class="lib-ctl lib-filt" data-for="docs" role="group" aria-label="Filter and sort">/);
    const phone = html.slice(html.indexOf("@media (max-width:699px)"));
    expect(phone).not.toMatch(/\.lib-filt\{flex-wrap:nowrap;overflow-x:auto/);
    expect(phone).toMatch(/\.lib-filt>\.chips\{display:contents\}/);
    expect(phone).toMatch(/\.lib-sort\{flex:1 0 100%;margin-left:0;justify-content:flex-end;white-space:nowrap\}/);
  });
});

describe("J10, J13-J17: card target, decisions rows, dark pills, labels, key hint, footer", () => {
  it("whole card opens the doc, decision rows link their doc, a Made chip is ink on paper in both themes, labels are sentence case, the / hint hides while typing, the definition shows only with Needs attention on", async () => {
    const html = renderLibrary(withConflict());
    const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    expect(css).toMatch(/a\.card-t::after\{content:"";position:absolute;inset:0/);
    expect(css).not.toMatch(/-webkit-box-pack:center/);
    expect(css).toMatch(/\.card-s a,\.card-o button\.tag\{position:relative;z-index:1\}/);
    // R4-10: a card's stage is a dot and a word, not a pill, so there is no dark pill to outline; the Made chip takes the theme's own ink and paper.
    expect(css).not.toMatch(/\[data-theme="dark"\] :is\(\.st-/);
    expect(css).toMatch(/\.ds-made\{background:var\(--ink\);color:var\(--paper\)\}/);
    expect(css).not.toMatch(/text-transform:uppercase|letter-spacing:[.1-9]/);
    expect(css).toMatch(/\.lib-find input:not\(:placeholder-shown\)\+kbd\{display:none\}/);
    expect(renderLibrary(library())).toMatch(/<span class="k">In<\/span> <a class="dec-in" href="holds\.html">/);
    expect(html).not.toMatch(/lib-foot">[^<]*Needs attention/);
    const p = openPage(html);
    expect(p.$("lib-def").hidden).toBe(true);
    await p.click("#lib-attn");
    expect(p.$("lib-def").hidden).toBe(false);
    expect(p.$("lib-def").textContent).toMatch(/^Needs attention, as of /);
    await p.click("#lib-attn");
    expect(p.$("lib-def").hidden).toBe(true);
  });
});

describe("J11 + J12: Share on a local server is the downloads, each saying what you get", () => {
  it("hides Copy link and its caption on http loopback, drops the Download header, names the rows, one left edge, no empty status gap", async () => {
    const { CHROME_SCRIPT, CHROME_CSS } = await import("../src/chrome-client.js");
    expect(CHROME_SCRIPT).toContain('const copyGone=location.protocol==="http:"&&loopback;');
    expect(CHROME_SCRIPT).toContain('[["page","Web page"],["markdown","Markdown file"],["zip","Zip with comments"]]');
    expect(CHROME_SCRIPT).not.toContain('dh.textContent="Download"');
    expect(CHROME_CSS).toContain("#share-say:empty{min-height:0;padding:0}");
    expect(CHROME_CSS).toContain(".hm-more-pop #share-pop .hm-i{padding-left:0}");
  });
});
