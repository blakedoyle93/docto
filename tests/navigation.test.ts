// Wave E 1 (user testing P3 M3 and M4, E2 m10): every in-doc jump is in the address and the history, and an address
// opened cold reveals the record it names. One view (2026-12-08): the address carries no lens and no level; an old
// address that names them is still read, and they are dropped.
// The whole built page runs here: renderDoc's body and the page's own script, in the fake DOM with a browser-like history.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { STORAGE_PREFIX } from "../src/brand.js";
import { NAV_JS } from "../src/nav-client.js";
import { FakeStorage, type El } from "./fake-dom.js";
import { wholePage } from "./whole-page.js";

const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ") + ".";
const SRC = `---
title: Nav
created: 2026-11-01
sections:
  - id: a
    title: Alpha
  - id: b
    title: Beta
  - id: d
    title: Decisions
---

:::claim{id=c1 section=a depth=summary status=approved}
Lead claim.
:::

:::evidence{id=e1 section=a for=c1 src=x depth=detail status=approved}
A fact behind the lead.
:::

:::claim{id=c2 section=a depth=detail status=approved}
Detail claim, see [the lead](#c1) and [nothing](#nope).
:::

:::claim{id=c3 section=a depth=appendix status=approved}
Appendix claim, cites [c2](#c2).
:::

:::claim{id=c9 section=a depth=detail audience=eng status=approved}
Engineer only, cites [c2](#c2) and [c1](#c1).
:::

:::claim{id=p1 section=a depth=detail status=pending}
Pending claim, cites [c1](#c1).
:::

:::conflict{id=x1 section=a depth=detail between=c1,c2 status=approved}
They disagree.
:::

:::flow{id=f1 section=b depth=summary caption="Checkout" status=approved}
\`\`\`flow
flowchart LR
A[Cart] -->|pay| B[Bank]
B -->|approve| C[Seat]
link A c2
\`\`\`
:::

:::claim{id=t1 section=b depth=detail status=approved}
${long}
:::

:::decision{id=d1 section=d depth=summary date=2026-12-01 decided_by="Mara" source=verbal status=approved}
Renew the hold once, because of [c2](#c2).
:::

:::decision{id=d2 section=d depth=detail date=2026-12-03 decided_by="Mara" source=verbal status=approved}
Keep ten minutes.
:::
`;

const open = (hash = "", storage?: unknown) => wholePage(SRC, { hash, ...(storage ? { storage } : {}) });
type Page = ReturnType<typeof open>;
const scrolledTo = (p: Page) => p.document.root.all().filter((e) => e.scrolled.length).map((e) => e.getAttribute("data-record-id") ?? e.getAttribute("data-section") ?? e.id);
const q = (p: Page, sel: string) => p.document.querySelector(sel) as El;
const flashed = (p: Page) => p.main.querySelectorAll(".flash").map((e) => e.getAttribute("data-record-id"));
const focusedRec = (p: Page) => (p.active()?.closest?.(".rec") as El | null)?.getAttribute("data-record-id") ?? null;
const boom = () => { throw new Error("SecurityError: storage is blocked"); };
const blocked = () => ({ getItem: boom, setItem: boom, removeItem: boom, clear: boom });

describe("the address: what is written and what is read", () => {
  const api = new Function(`${NAV_JS}; return {navParse, navBuild};`)() as { navParse: (h: string) => Record<string, unknown>; navBuild: (s: Record<string, unknown>) => string };
  it("writes the record, section, trail entry or comment, and no lens or level", () => {
    expect(api.navBuild({ lens: "eng", depth: "detail", r: "c-window" })).toBe("#r=c-window");
    expect(api.navBuild({ why: true })).toBe("#view=why");
    expect(api.navBuild({ s: "a b" })).toBe("#s=a%20b");
    expect(api.navBuild({})).toBe("");
  });
  it("reads back what it wrote, the old #rec-<id> form, and an old address past its lens and level", () => {
    expect(api.navParse("#r=c-window")).toEqual({ why: false, r: "c-window", s: null, t: null, a: null });
    expect(api.navParse("#lens=eng&depth=detail&r=c-window")).toEqual({ why: false, r: "c-window", s: null, t: null, a: null });
    expect(api.navParse("#rec-c-window")).toMatchObject({ r: "c-window" });
    expect(api.navParse("#lens=po&view=why")).toMatchObject({ why: true });
    expect(api.navParse("")).toMatchObject({ why: false, r: null });
  });
  it("takes nothing from a hostile address: an unknown key, broken percent-encoding, __proto__, a 100,000-character hash", () => {
    expect(api.navParse("#depth=<script>&r=%E0%A4%A&__proto__=x&constructor=y")).toEqual({ why: false, r: null, s: null, t: null, a: null });
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(api.navParse("#r=" + "a".repeat(100000))).toMatchObject({ r: null });
    expect(Object.keys(api.navParse("#__proto__=1&toString=2")).sort()).toEqual(["a", "r", "s", "t", "why"]);
  });
});

describe("every in-doc jump writes the address and adds one history entry", () => {
  const jumps: [string, (p: Page) => El, string][] = [
    ["a link written in a record body", (p) => p.rec("c2")!.querySelector('.body a[href="#c1"]') as El, "#r=c1"],
    ["a related-record link", (p) => p.rec("c1")!.querySelectorAll(".rel a[data-jump]").find((a) => a.getAttribute("data-jump") === "c2") as El, "#r=c2"],
    ["a flow box that links to a record", (p) => p.rec("f1")!.querySelector('.fl-node[data-jump="c2"]') as El, "#r=c2"],
    ["the flow's list view", (p) => p.rec("f1")!.querySelector('.hop-link[data-jump="c2"]') as El, "#r=c2"],
    ["a record graph node", (p) => p.main.querySelector('.graph-panel .fl-node[data-jump="c2"]') as El, "#r=c2"],
    ["a side of a conflict card", (p) => p.rec("x1")!.querySelector('.conflict a[data-jump="c2"]') as El, "#r=c2"],
    ["Open record on the decision trail", (p) => q(p, '#trail a[data-jump="d2"]'), "#r=d2"],
    ["the Jump to menu", (p) => p.document.getElementById("jump-list")!.querySelectorAll("a").find((a) => a.textContent === "Beta") as El, "#s=b"],
    ["the Jump to menu's trail line", (p) => p.document.getElementById("jump-list")!.querySelectorAll("a").find((a) => a.getAttribute("href") === "#trail") as El, "#t=trail"],
  ];
  for (const [what, find, hash] of jumps) {
    it(`${what}: ${hash}`, async () => {
      const p = open();
      expect(p.history.length).toBe(1);
      const link = find(p);
      expect(link, what).toBeTruthy();
      await p.click(link);
      expect(p.location.hash).toBe(hash);
      expect(p.history.length).toBe(2);
      expect(p.history.pushes).toBe(1);
      // Back returns to where the reader was, inside the doc; Forward goes to the record again.
      expect(p.history.back()).toBe(true);
      expect(p.location.hash).toBe("");
      expect(p.history.forward()).toBe(true);
      expect(p.location.hash).toBe(hash);
    });
  }
  it("P3 M3 repro: three jumps are three entries, and Back walks them in order (it was: Back left the document)", async () => {
    const p = open();
    await p.click(p.rec("c2")!.querySelector('.body a[href="#c1"]'));
    await p.click(p.rec("c1")!.querySelectorAll(".rel a[data-jump]").find((a) => a.getAttribute("data-jump") === "c2") as El);
    await p.click(q(p, '#trail a[data-jump="d2"]'));
    expect(p.history.entries).toEqual(["", "#r=c1", "#r=c2", "#r=d2"]);
    p.history.back();
    expect(focusedRec(p)).toBe("c2");
    expect(p.rec("c2")!.scrolled.length).toBe(2);
    p.history.back();
    expect(focusedRec(p)).toBe("c1");
    expect(p.history.back()).toBe(true);
    expect(p.history.back()).toBe(false);
  });
  it("the same jump twice is one entry", async () => {
    const p = open();
    const a = p.rec("c2")!.querySelector('.body a[href="#c1"]');
    await p.click(a); await p.click(a);
    expect(p.history.length).toBe(2);
  });
});

describe("a comment's anchor", () => {
  // The built file keeps a reader's comments in the browser's storage; the page lists them in the asks panel.
  const KEY = `${STORAGE_PREFIX}-local:Nav · Doctopus`;
  const ask = { id: "local-1", kind: "comment", local: true, text: "Is this right?", reader: "Mara", created: "2026-12-06T10:00:00.000Z", status: "pending", lens: "po", anchor: { recordId: "c3", quote: "", prefix: "", suffix: "", recordHash: "" } };
  const withAsk = (hash = "") => open(hash, new FakeStorage({ [KEY]: JSON.stringify([ask]) }));
  it("the asks list jumps to the comment and the address names it: one entry, Back returns", async () => {
    const p = withAsk();
    const a = p.document.getElementById("asks-list")!.querySelector("a[data-jump-ask]") as El;
    expect(a).toBeTruthy();
    await p.click(a);
    expect(p.location.hash).toBe("#a=local-1");
    expect(p.history.length).toBe(2);
    // The page goes to the card; focus stays on the list row, so Tab goes on into the open card's reply box.
    expect(p.document.getElementById("q-local-1")!.scrolled.length).toBe(1);
    expect(p.active()?.getAttribute("data-jump-ask")).toBe("local-1");
    expect(p.history.back()).toBe(true);
    expect(p.location.hash).toBe("");
  });
  it("opened cold, the address waits for the comments to be on the page, then goes to it; a comment that is gone says so", async () => {
    const p = withAsk("#lens=po&a=local-1");
    await new Promise((r) => setTimeout(r, 0));
    expect(p.active()?.id).toBe("q-local-1");
    expect(p.note()).toBe("");
    const gone = withAsk("#lens=po&a=local-9");
    await new Promise((r) => setTimeout(r, 0));
    expect(gone.note()).toBe("That comment is not in this doc");
  });
});

describe("an address opened cold restores the view", () => {
  it("P3 M4 / E2 m10 repro: a record inside a closed fold is revealed, scrolled to, focused and flashed (it was: page at the top, nothing said)", () => {
    const storage = new FakeStorage();
    // c3 is an appendix record: it rests inside a closed "Details" fold.
    const fold = (p: Page) => p.rec("c3")!.closest("details.fold") as El;
    expect(fold(open()).open).toBe(false);
    const p = open("#r=c3", storage);
    expect(fold(p).open).toBe(true);
    expect(p.rec("c3")!.open).toBe(true);
    expect(scrolledTo(p)).toEqual(["c3"]);
    expect(focusedRec(p)).toBe("c3");
    expect(flashed(p)).toEqual(["c3"]);
    expect(p.note()).toBe("");
    expect(storage.writes).toEqual([]);
    expect(p.location.hash).toBe("#r=c3");
  });
  it("an old address with a lens and a level goes to its record and is rewritten without them", () => {
    const p = open("#lens=eng&depth=summary&r=c3");
    expect(focusedRec(p)).toBe("c3");
    expect(p.location.hash).toBe("#r=c3");
    expect(p.history.length).toBe(1);
    // A lens the page never had is read past like any other: no note.
    expect(open("#lens=zzz&r=c1").note()).toBe("");
  });
  it("the old form #rec-<id> does the same and is rewritten in the one form", () => {
    const p = open("#rec-e1");
    expect(p.visible("e1")).toBe(true);
    // e1 is a source tucked behind c1's sources chip: the chip gives way.
    expect(p.rec("c1")!.getAttribute("data-evo")).toBe("1");
    expect(focusedRec(p)).toBe("e1");
    expect(p.location.hash).toBe("#r=e1");
    expect(p.history.length).toBe(1);
  });
  it("a folded teaser the address names is opened: the text is on the page, not one line of it", () => {
    // data-tzc="1" is the fold (the stylesheet shows the one-line teaser and hides the body); "0" is the same record with its text out.
    const p = open();
    expect(p.rec("t1")!.getAttribute("data-tzc")).toBe("1");
    expect(p.rec("t1")!.querySelector(".tz-btn")!.getAttribute("aria-expanded")).toBe("false");
    const d = open("#r=t1");
    expect(d.rec("t1")!.getAttribute("data-tzc")).toBe("0");
    expect(d.rec("t1")!.querySelector(".tz-btn")!.getAttribute("aria-expanded")).toBe("true");
    expect(focusedRec(d)).toBe("t1");
  });
  it("a record collapsed by hand or by its author is opened", () => {
    const p = open("#r=d2");
    expect(p.rec("d2")!.open).toBe(true);
  });
  it("an id the doc does not have: a clear note, nothing scrolls, the address is left as typed", () => {
    const p = open("#lens=po&r=no-such-record");
    expect(p.note()).toBe("That record is not in this doc");
    expect(scrolledTo(p)).toEqual([]);
    expect(flashed(p)).toEqual([]);
    expect(p.location.hash).toBe("#lens=po&r=no-such-record");
    expect(p.shown().length).toBeGreaterThan(5);
  });
  it("a hostile id is text: no element is made from it and the note does not echo it", () => {
    const p = open('#r=%22%5D%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
    expect(p.note()).toBe("That record is not in this doc");
    expect(p.document.querySelectorAll("img").filter((i) => i.getAttribute("onerror"))).toEqual([]);
  });
  it("a section: #s=<id> scrolls to it and focuses its heading; one that is not there says so", () => {
    const p = open("#s=b");
    expect(scrolledTo(p)).toEqual(["b"]);
    expect(p.active()?.tag).toBe("h2");
    expect(open("#s=zz").note()).toBe("That section is not in this doc");
  });
  it("a clean address stays clean until the reader does something", () => {
    const p = open();
    expect(p.location.hash).toBe("");
    expect(p.history.replaces).toBe(0);
  });
});

describe("a jump reveals what a filter hides", () => {
  it("an in-doc link to a record inside a closed fold opens the fold for the visit, unsaved", async () => {
    const p = open();
    const fold = p.rec("c3")!.closest("details.fold") as El;
    expect(fold.open).toBe(false);
    const writes = (p.storage as FakeStorage).writes.length;
    p.history.navigate("#r=c3");
    expect(fold.open).toBe(true);
    expect(focusedRec(p)).toBe("c3");
    expect((p.storage as FakeStorage).writes.length).toBe(writes);
  });
  it("a dead link in a record body says the record is not in the doc and adds no entry", async () => {
    const p = open();
    await p.click(p.rec("c2")!.querySelector('.body a[href="#nope"]'));
    expect(p.note()).toBe("That record is not in this doc");
    expect(p.history.length).toBe(1);
    expect(scrolledTo(p)).toEqual([]);
    // The note goes when dismissed, and when the next jump lands.
    await p.click(q(p, "#nav-note-x"));
    expect(p.note()).toBe("");
  });
});

describe("with storage blocked or cleared nothing above breaks", () => {
  it("storage that throws on every call: deep link, reveal, jump and Back all work, the address alone carries the place", async () => {
    const p = open("#r=c9", blocked());
    expect(focusedRec(p)).toBe("c9");
    await p.click(p.rec("c9")!.querySelector('.body a[href="#c2"]'));
    expect(p.location.hash).toBe("#r=c2");
    expect(focusedRec(p)).toBe("c2");
    p.history.back();
    expect(focusedRec(p)).toBe("c9");
    expect(p.location.hash).toBe("#r=c9");
  });
  it("no localStorage at all (undefined): the page still opens and jumps", async () => {
    const p = wholePage(SRC, { hash: "#r=c3", storage: undefined as unknown });
    expect(focusedRec(p)).toBe("c3");
  });
  it("storage cleared between visits: the address alone restores the record", async () => {
    const first = open();
    await first.click(first.rec("c9")!.querySelector('.body a[href="#c2"]'));
    const again = open(first.location.hash, new FakeStorage());
    expect(focusedRec(again)).toBe("c2");
  });
});

describe("the example docs", () => {
  const SPREAD = 12;
  for (const f of ["problem-doc.md", "doctopus-research.md", "decision-trail.md"]) {
    it(`${f}: every record can be reached by address, one after another (all of a short doc, an even spread of ${SPREAD} from a long one)`, () => {
      const src = readFileSync(`examples/${f}`, "utf8");
      const every = [...src.matchAll(/^:::\w+(?:\[[^\]]*\])?\{[^}]*\bid=([\w-]+)[^}]*\}/gm)].filter((m) => !/visibility=hidden/.test(m[0])).map((m) => m[1] as string);
      expect(every.length).toBeGreaterThan(10);
      // Each address is a walk of the whole page in the fake DOM: 200 of them took 8 s, 25 s on a busy machine (review
      // of wave E). A long doc is sampled evenly, first and last always in, so the cost is fixed whatever the doc grows to.
      const step = Math.max(1, (every.length - 1) / (SPREAD - 1));
      const ids = every.length <= SPREAD ? every : [...new Set(Array.from({ length: SPREAD }, (_, i) => every[Math.min(every.length - 1, Math.round(i * step))] as string))];
      expect(ids.length).toBeLessThanOrEqual(SPREAD);
      expect([ids[0], ids[ids.length - 1]]).toEqual([every[0], every[every.length - 1]]);
      // Cold, for the first and the last; then the same page is sent to each address in turn, as a reader pasting links would.
      for (const id of [ids[0] as string, ids[ids.length - 1] as string]) {
        const cold = wholePage(src, { hash: `#r=${id}` });
        expect([id, cold.visible(id), cold.note(), focusedRec(cold)]).toEqual([id, true, "", id]);
      }
      const p = wholePage(src);
      for (const id of ids) {
        p.history.navigate(`#r=${id}`);
        expect([id, p.visible(id), p.note(), focusedRec(p)]).toEqual([id, true, "", id]);
      }
      expect(p.history.length).toBe(ids.length + 1);
    });
  }
});

// Review of wave E, the nits.
describe("review of wave E: an unknown comment", () => {
  const P = STORAGE_PREFIX;
  it("#a=<a comment this doc does not have> typed into an open page says so, and the page stops waiting for it", async () => {
    const KEY = `${P}-local:Nav · Doctopus`;
    const ask = { id: "local-1", kind: "comment", local: true, text: "Is this right?", reader: "Mara", created: "2026-12-06T10:00:00.000Z", status: "pending", lens: "po", anchor: { recordId: "c3", quote: "", prefix: "", suffix: "", recordHash: "" } };
    const p = open("", new FakeStorage({ [KEY]: JSON.stringify([ask]) }));
    p.location.hash = "#a=nope"; p.fire("hashchange"); p.flush();
    expect(p.note()).toBe("That comment is not in this doc");
    await p.click(p.document.getElementById("nav-note")!.querySelector(".nn-x"));
    expect(p.note()).toBe("");
    // The comments are read again (Check again): nothing is still waiting to jump or to complain.
    await p.click(p.document.getElementById("ask-retry"));
    expect(p.note()).toBe("");
    p.location.hash = "#a=local-1"; p.fire("hashchange"); p.flush();
    expect([p.note(), p.active()?.id]).toEqual(["", "q-local-1"]);
  });
});
