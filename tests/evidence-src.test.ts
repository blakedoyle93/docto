// Evidence says where it comes from, on the page (user testing P3 B1): the source line under an evidence record,
// in every lens that carries it, in the built page and in the Why view. Read from the parsed HTML, never grepped.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { claimConfidence, confidenceLabel, evidenceSourceHtml } from "../src/reader.js";
import { parseHtml, type El } from "./fake-dom.js";
import { lintDoc } from "../src/lint.js";

function doc(body: string) {
  const res = parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: Section\n---\n\n${body}\n`, "t.md");
  expect(res.errors).toEqual([]);
  return res.doc;
}
const srcOf = (root: El, id: string) => root.querySelector(`[data-record-id="${id}"]`)?.children.find((c) => c.classList.contains("rbody"))?.children.find((c) => c.classList.contains("ev-src")) ?? null;

const DOC = `:::claim{id=c1 section=s audience=po,eng,vis}\nA claim.\n:::\n\n` +
  `:::evidence{id=e-url section=s for=c1 src="https://example.com/guide?a=1&b=2"}\nFrom a page.\n:::\n\n` +
  `:::evidence{id=e-path section=s for=c1 src=src/inventory/lock.ts:88-104}\nFrom the code.\n:::\n\n` +
  `:::evidence{id=e-text section=s for=c1 audience=po,eng,vis src="Paywell SCA timing guide"}\nFrom a guide.\n:::\n\n` +
  `:::evidence{id=e-none section=s for=c1}\nNo source.\n:::\n\n` +
  `:::evidence{id=e-eng section=s for=c1 audience=eng src="Ops runbook"}\nEngineers only.\n:::`;

describe("the source line on evidence", () => {
  it("an https source is a labelled link that opens in a new tab", () => {
    const p = srcOf(parseHtml(renderLens(doc(DOC), "po")), "e-url")!;
    // Changed with the calm reader: no "SOURCE" label before the link (the group is already "Sources for this claim").
    expect(p.querySelector(".ev-src-k")).toBeNull();
    const a = p.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/guide?a=1&b=2");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    // The query is left out of the text, and the ellipsis says so; a link with nothing left out has none.
    expect(a.textContent).toBe("example.com/guide\u2026");
    expect(parseHtml(evidenceSourceHtml("https://www.example.com/guide")).querySelector("a")!.textContent).toBe("example.com/guide");
  });
  it("a repo path with lines is code text, free text is plain text, neither is a link", () => {
    const root = parseHtml(renderLens(doc(DOC), "po"));
    const path = srcOf(root, "e-path")!;
    expect(path.querySelector("code")!.textContent).toBe("src/inventory/lock.ts:88-104");
    expect(path.querySelector("a")).toBeNull();
    const text = srcOf(root, "e-text")!;
    expect(text.querySelector(".ev-src-t")!.textContent).toBe("Paywell SCA timing guide");
    expect(text.querySelector("a")).toBeNull();
    expect(text.querySelector("code")).toBeNull();
  });
  it("evidence with no source says so instead of showing nothing", () => {
    const p = srcOf(parseHtml(renderLens(doc(DOC), "po")), "e-none")!;
    expect(p.textContent).toBe("No source given");
    expect(p.classList.contains("ev-src-none")).toBe(true);
  });
  it("is drawn in every lens that carries the evidence, and in the built page", () => {
    const d = doc(DOC);
    for (const lens of ["po", "eng", "vis"] as const) expect(srcOf(parseHtml(renderLens(d, lens)), "e-text")!.querySelector(".ev-src-t")!.textContent).toBe("Paywell SCA timing guide");
    expect(srcOf(parseHtml(renderLens(d, "po")), "e-eng")).toBeNull();
    expect(srcOf(parseHtml(renderLens(d, "eng")), "e-eng")!.querySelector(".ev-src-t")!.textContent).toBe("Ops runbook");
    const page = parseHtml(renderDoc(d));
    // Once, in main: the Engineer lens draws it the same way and names that copy instead of repeating it (wave E 5).
    expect(page.querySelectorAll('[data-record-id="e-path"] > .rbody > .ev-src code').map((e) => e.textContent)).toEqual(["src/inventory/lock.ts:88-104"]);
    expect(renderDoc(d).split('data-same="e-path"').length - 1).toBe(1);
  });
  it("only an https link is linked: other schemes, credentials and markup are shown as text", () => {
    for (const bad of ["javascript:alert(1)", "http://example.com/x", "https://user:pw@example.com/", "data:text/html,x", "<img src=x onerror=alert(1)>", "//example.com/x"]) {
      const root = parseHtml(`<div>${evidenceSourceHtml(bad)}</div>`);
      expect(root.querySelector("a"), bad).toBeNull();
      expect(root.all().flatMap((e) => Object.keys(e.attrs)).filter((k) => /^on|^src$|^href$/i.test(k)), bad).toEqual([]);
      expect(root.querySelector(".ev-src")!.textContent, bad).toBe(bad);
    }
  });
  it("a long https link is still a link: the text is cut with an ellipsis, the href is whole", () => {
    const long = `https://grafana.example.com/d/checkout/holds?${"var-region=eu-west-1&".repeat(30)}from=now-7d`;
    expect(long.length).toBeGreaterThan(500);
    const a = parseHtml(evidenceSourceHtml(long)).querySelector("a")!;
    expect(a.getAttribute("href")).toBe(long);
    expect([...a.textContent].length).toBeLessThanOrEqual(60);
    expect(a.textContent.endsWith("\u2026")).toBe(true);
    expect(a.textContent.startsWith("grafana.example.com/d/checkout/holds")).toBe(true);
    // Past any sane length it is shown as written, not linked.
    expect(parseHtml(evidenceSourceHtml(`https://example.com/${"a".repeat(4100)}`)).querySelector("a")).toBeNull();
  });
  it("a path on the author's machine is shown as written, flagged, never linked, and check warns", () => {
    for (const src of ["/Users/mara/Desktop/export.csv", "~/notes/call.md", "C:\\Users\\mara\\export.csv", "file:///Users/mara/export.csv"]) {
      const p = parseHtml(evidenceSourceHtml(src)).querySelector(".ev-src")!;
      expect(p.querySelector("a"), src).toBeNull();
      expect(p.querySelector(".ev-src-t")!.textContent, src).toBe(src);
      expect(p.querySelector(".ev-src-flag")!.textContent, src).toBe("Local path, not openable");
    }
    for (const src of ["src/inventory/lock.ts:88", "docs/PLAN.md", "//example.com/x", "Support call, 2 Dec", "https://example.com/a"]) expect(parseHtml(evidenceSourceHtml(src)).querySelector(".ev-src-flag"), src).toBeNull();
    const d = parseDoc(`---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s}\nA.\n:::\n\n:::evidence{id=e1 section=s for=c1 src=~/notes/call.md}\nFact.\n:::\n\n:::evidence{id=e2 section=s for=c1 src=src/a.ts:1}\nFact.\n:::\n`, "t.md").doc;
    expect(lintDoc(d).filter((w) => w.rule === "local-path-in-src").map((w) => w.message)).toEqual(["e1: src is a path on one machine (~/notes/call.md); readers see it flagged and cannot open it. Use a path inside the repo (src/file.ts:12), an https link, or say what it is in words"]);
  });
  it("the Why view shows a decision's evidence with the same source line", () => {
    const d = doc(`:::decision{id=d1 section=s date=2026-12-01 source=verbal}\nDo it.\n:::\n\n:::evidence{id=e1 section=s for=d1 src="https://example.com/a"}\nBecause.\n:::`);
    const why = parseHtml(renderDoc(d)).querySelector("#why .why-ev")!;
    expect(why.querySelector("a")!.getAttribute("href")).toBe("https://example.com/a");
  });
});

describe("the ring says how much of the evidence names a source", () => {
  it("counts sourced evidence in the tooltip", () => {
    const d = doc(DOC);
    const label = confidenceLabel(claimConfidence(d, d.records[0]!));
    expect(label).toContain("5 approved evidence");
    expect(label).toContain("4 name a source");
  });
});

describe("regression: P3 B1 on the example doc", () => {
  it("e-window-guide shows 'Paywell SCA timing guide' in the Engineer lens and in the built file", () => {
    const res = parseDoc(readFileSync("examples/problem-doc.md", "utf8"), "problem-doc.md");
    const e = res.doc.records.find((r) => r.id === "e-window-guide")!;
    expect(e.extra.src).toBe("Paywell SCA timing guide");
    expect(srcOf(parseHtml(renderLens(res.doc, "eng")), "e-window-guide")!.querySelector(".ev-src-t")!.textContent).toBe("Paywell SCA timing guide");
    const built = parseHtml(renderDoc(res.doc));
    expect(built.querySelectorAll(".ev-src-t").filter((x) => x.textContent === "Paywell SCA timing guide").length).toBeGreaterThan(0);
  });
});
