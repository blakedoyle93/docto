// Slice 7: the Harbour Ferries defects, one test each (numbers match the brief).
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(root, "dist", "cli.js");
import { SAVED_ID } from "../src/brand.js";
import { parseFlow, type Flow } from "../src/flow.js";
import { layoutFlow } from "../src/flow-layout.js";
import { FLOW_MIN_SCALE, FLOW_PHONE_W, FLOW_SCRIPT, flowFloor, flowRecordHtml } from "../src/flow-view.js";
import { graphPanelHtml } from "../src/graph-view.js";
import { buildGraph } from "../src/graph.js";
import { FIGURE_CSS } from "../src/intake-view.js";
import { renderDoc, renderLens, CODE_CSS_RULE, SIMPLE_CSS } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { recordTitle } from "../src/records.js";
import { addText } from "../src/edit.js";
import { lintDoc } from "../src/lint.js";
import { askHtml } from "../src/ask-client.js";
import { savedForBuild } from "../src/reviews.js";
import { Doc as FDoc, parseHtml } from "./fake-dom.js";

const flow = (src: string): Flow => {
  const r = parseFlow(src);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.line}: ${e.message}`).join("; "));
  return r.flow;
};
const doc = (body: string, front = "sections:\n  - id: s\n    title: Section\n") => {
  const res = parseDoc(`---\ntitle: T\n${front}---\n\n${body}\n`, "t.md");
  expect(res.errors).toEqual([]);
  return res.doc;
};

describe("defect 1: a flow is fitted, not cut off", () => {
  it("a wide frame may draw a wide flow below the old 0.6 floor so the whole width shows", () => {
    // 1800 wide in an 880 frame needs 0.489: the old floor of 0.6 cropped it.
    expect(flowFloor(1800, 880, false)).toBeCloseTo(880 / 1800, 3);
    expect(flowFloor(1000, 880, false)).toBe(0.6);
    // Never so small that nothing can be read: the flow then scrolls or pans.
    expect(flowFloor(6000, 880, false)).toBe(0.4);
  });
  it("a phone frame keeps its legible floor (the frame scrolls past it)", () => {
    expect(flowFloor(1800, 348, true)).toBe(0.88);
  });
  it("the page script uses the floor and scrolls mock traces too", () => {
    expect(FLOW_SCRIPT).toContain("function flowFloor");
    expect(FLOW_SCRIPT).toMatch(/flowFloor\(W,frame,narrow\)/);
    expect(FLOW_SCRIPT).toContain(".mock-trace-body");
  });
  it("a top-down flow whose plain layout is too wide for a phone is drawn tight in the record itself, so it needs no second drawing", () => {
    const wide = flow("flowchart TD\nsubgraph hf [Our back office]\nS[Seat inventory]\nQ[Email queue]\nend\nC[Customer] -->|picks 4 seats and pays| A[Booking API]\nA --> T[Brinepay]\nT --> X{Answer in time?}\nX -->|no: released| S\nX -->|yes: tickets| Q\nS -->|resold before the charge lands| P[Paid, no seat]");
    expect(layoutFlow(wide).width * 0.88).toBeGreaterThan(348);
    const html = flowRecordHtml(wide, "cap", "f1");
    // The record lays its drawing out with wrapped labels and the tight spacing: this one then fits a phone at the readable floor,
    // and a second (phone) drawing is carried only by one that still does not (flow-phone.test.ts walks the examples).
    const w = Number(/<div class="fl" data-w="(\d+)"/.exec(html)![1]);
    expect(w).toBeLessThan(layoutFlow(wide).width);
    expect(w * FLOW_MIN_SCALE).toBeLessThanOrEqual(FLOW_PHONE_W);
    expect(html).not.toContain('<template class="fl-alt">');
    const lr = flow("flowchart LR\nA[Customer picks seats] --> B[Booking API holds them] --> C[Brinepay asks the bank] --> D[Answer in time] --> E[Tickets are sent out] --> F[Seat inventory updated]");
    expect(flowRecordHtml(lr, "cap", "f2")).toContain('<template class="fl-alt">');
  });
});

describe("defect 2: two edges between one pair of boxes do not overlap", () => {
  it("same-direction edges are drawn on separate lines", () => {
    const l = layoutFlow(flow("flowchart LR\nA -->|first| B\nA -->|second| B"));
    expect(l.edges).toHaveLength(2);
    expect(l.edges[0]!.d).not.toBe(l.edges[1]!.d);
    expect(l.edges[0]!.ly).not.toBe(l.edges[1]!.ly);
    // Both still start and end at the boxes' borders, near each other.
    const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    const [a, b] = l.edges.map((e) => nums(e.d));
    expect(Math.abs(a![1]! - b![1]!)).toBeGreaterThan(8);
    expect(Math.abs(a![1]! - b![1]!)).toBeLessThan(40);
  });
  it("three parallel edges spread, and the labels do not share a line", () => {
    const l = layoutFlow(flow("flowchart LR\nA -->|one| B\nA -->|two| B\nA -->|three| B"));
    const ys = new Set(l.edges.map((e) => e.ly));
    expect(ys.size).toBe(3);
  });
  it("a single edge is untouched", () => {
    const l = layoutFlow(flow("flowchart LR\nA --> B"));
    expect(l.edges[0]!.d).toMatch(/^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
  });
});

describe("defect 3: a node named before its subgraph is still in the group", () => {
  it("a node first seen outside, then listed in the subgraph, belongs to it", () => {
    const f = flow("flowchart LR\nA --> B\nsubgraph g [The group]\n  B\n  C\nend\nB --> C");
    expect(f.nodes.find((n) => n.id === "B")?.group).toBe("g");
    expect(f.nodes.find((n) => n.id === "A")?.group).toBeUndefined();
    const l = layoutFlow(f);
    const g = l.groups[0]!;
    const b = l.nodes.find((n) => n.id === "B")!;
    expect(b.x).toBeGreaterThanOrEqual(g.x);
    expect(b.x + b.w).toBeLessThanOrEqual(g.x + g.w);
  });
  it("a node already in one group is not moved to another", () => {
    const f = flow("flowchart LR\nsubgraph a [One]\n X\nend\nsubgraph b [Two]\n X\n Y\nend\nX --> Y");
    expect(f.nodes.find((n) => n.id === "X")?.group).toBe("a");
  });
});

describe("defect 4: a mock trace is named for the button, and fits its panel", () => {
  const MOCK = ":::mock{id=m section=s audience=po,eng depth=summary start=a caption=\"Screens\" status=approved}\n```screen a\n<h1>Pay</h1>\n<button data-go=\"a\" data-sends=\"t-pay\">Pay now</button>\n```\n```flow t-pay\nflowchart LR\n  UI[POST /pay] --> API[Booking API]\n  API --> TP[Brinepay]\n  TP --> DB[Seat inventory]\n```\n:::";
  it("the trace says what was pressed, not the flow id", () => {
    const html = renderLens(doc(MOCK), "eng");
    expect(html).toContain('data-title="Pay now"');
    expect(html).not.toContain("What happens: t-pay");
    expect(html).toContain("What happens when you press: Pay now");
  });
  it("a trace with no button text falls back to a readable name, never the raw id alone", () => {
    const html = renderLens(doc(MOCK.replace(">Pay now<", ">&nbsp;<")), "eng");
    expect(html).not.toContain("What happens: t-pay");
  });
  it("the page script writes the template's own title", () => {
    const page = renderDoc(doc(MOCK));
    expect(page).toContain("dataset.title");
    expect(page).not.toContain('"What happens: "+d.id');
  });
});

describe("defect 5: a built (static) page carries the saved comments", () => {
  it("build embeds this doc's saved comments, read-only, and the page script reads them", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-s7-"));
    const file = join(dir, "d.md");
    writeFileSync(file, "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=approved}\nHolds expire early.\n:::\n");
    mkdirSync(join(dir, "reviews"));
    const review = { id: "ask-20261206T193606-4a93f2", doc: "d.md", created: "2026-12-06T19:36:06.000Z", reader: "Dana", lens: "po", kind: "comment", text: "Is this the whole story?", status: "pending", anchor: { recordId: "c1", quote: "Holds expire", prefix: "", suffix: "", scope: "passage", recordHash: "" } };
    writeFileSync(join(dir, "reviews", `${review.id}.json`), JSON.stringify(review));
    const out = join(dir, "out.html");
    const r = spawnSync("node", [CLI, "build", file, "-o", out], { encoding: "utf8" });
    expect(r.status).toBe(0);
    const html = readFileSync(out, "utf8");
    const m = new RegExp(`<script type="application/json" id="${SAVED_ID}">([^<]*)</script>`).exec(html);
    expect(m).not.toBeNull();
    const data = JSON.parse(m![1]!);
    expect(data.reviews).toHaveLength(1);
    expect(data.reviews[0].text).toBe("Is this the whole story?");
    // The page script, in file mode, reads the block instead of the server.
    expect(html).toContain(SAVED_ID);
  });
  it("a build with no comments adds no block", () => {
    const html = renderDoc(doc(":::claim{id=c1 section=s status=approved}\nx\n:::"), undefined, { standalone: true });
    expect(html).not.toContain(`id="${SAVED_ID}"`);
  });
  it("embedded text cannot close the script block", () => {
    const html = renderDoc(doc(":::claim{id=c1 section=s status=approved}\nx\n:::"), undefined, { standalone: true, saved: [{ id: "ask-20261206T193606-4a93f2", text: "</script><img src=x onerror=alert(1)>" }] as never });
    expect(html).not.toContain("</script><img");
  });
});

describe("defect 6: docto add answer", () => {
  const SRC = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=approved}\nHolds expire early.\n:::\n";
  it("adds a pending answer record that cites ids", () => {
    const res = addText("answer", SRC, "t.md", { section: "s", text: "Because the hold timer starts at checkout.", cites: "c1" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.source).toMatch(/:::answer\{[^}]*cites="?c1"?[^}]*status=pending/);
    const p = parseDoc(res.source, "t.md");
    expect(p.errors).toEqual([]);
    expect(p.doc.records.find((r) => r.type === "answer")?.cites).toEqual(["c1"]);
  });
  it("an unknown cite is refused with a message", () => {
    const res = addText("answer", SRC, "t.md", { section: "s", text: "x", cites: "nope" });
    expect(res.ok).toBe(false);
  });
  it("--cites is for answers only", () => {
    expect(addText("claim", SRC, "t.md", { section: "s", text: "x", cites: "c1" }).ok).toBe(false);
  });
  it("the CLI takes it", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-s7-"));
    const file = join(dir, "d.md");
    writeFileSync(file, SRC);
    const r = spawnSync("node", [CLI, "add", "answer", file, "--section", "s", "--text", "Because.", "--cites", "c1"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toContain(":::answer{");
  });
});

describe("defect 8: inline code is monospace, not italic serif", () => {
  it("the code rule is a monospace face and not italic", () => {
    expect(CODE_CSS_RULE).toMatch(/monospace/);
    expect(CODE_CSS_RULE).not.toMatch(/italic/);
  });
});

const CLAIM = ":::claim{id=c0 section=s status=approved}\nA claim.\n:::";
describe("defect 9: evidence with a code fence is titled by its code, not the fence language", () => {
  it("skips the fence line", () => {
    const d = doc(`${CLAIM}\n\n:::evidence{id=e-query-sql section=s for=c0 status=approved}\n\`\`\`sql\nSELECT count(*) FROM holds WHERE expired\n\`\`\`\n:::`);
    expect(recordTitle(d.records[1]!)).toBe("SELECT count(*) FROM holds WHERE expired");
  });
  it("prose before a fence still wins", () => {
    const d = doc(`${CLAIM}\n\n:::evidence{id=e1 section=s for=c0 status=approved}\nThe query that found it:\n\n\`\`\`sql\nSELECT 1\n\`\`\`\n:::`);
    expect(recordTitle(d.records[1]!)).toBe("The query that found it:");
  });
  it("an empty fence falls back to the id", () => {
    const d = doc(`${CLAIM}\n\n:::evidence{id=e2 section=s for=c0 status=approved}\n\`\`\`sql\n\`\`\`\n:::`);
    expect(recordTitle(d.records[1]!)).toBe("e2");
  });
});

describe("defect 10: hotspot dots sit beside what they point at", () => {
  it("the dot is lifted above its point with a tick down to it, not centred on it", () => {
    expect(FIGURE_CSS).not.toMatch(/\.hs\{[^}]*translate\(-50%,-50%\)/);
    expect(FIGURE_CSS).toMatch(/\.hs\{[^}]*translate\(-50%,calc\(-100% - /);
    expect(FIGURE_CSS).toMatch(/\.hs::after\{/);
  });
});

describe("defect 11: a big record graph is laid out to be read", () => {
  // A tree: record j points at records 3j+1 to 3j+3, the shape a real doc's evidence and decisions make.
  const many = (n: number) => {
    const recs: string[] = [];
    for (let j = 0; j < n; j++) {
      const kids = [1, 2, 3].map((k) => 3 * j + k).filter((c) => c < n).map((c) => `[c${c}](#c${c})`);
      recs.push(`:::claim{id=c${j} section=s status=approved}\nClaim number ${j} about holds and seats${kids.length ? `, see ${kids.join(" and ")}` : ""}.\n:::`);
    }
    return doc(recs.join("\n\n"));
  };
  it("a 37-record graph is drawn with a taller frame and a legible floor", () => {
    const d = many(37);
    const html = graphPanelHtml(buildGraph(d), "po");
    expect(html).toContain("37 records");
    expect(html).toMatch(/data-fill="1" data-maxh="(\d+)"/);
    const maxh = Number(/data-maxh="(\d+)"/.exec(html)![1]);
    expect(maxh).toBeGreaterThanOrEqual(900);
    // The orientation with the better fit is chosen: the drawing is no wider than tall by more than the frame.
    const w = Number(/data-w="(\d+)"/.exec(html)![1]);
    const h = Number(/data-h="(\d+)"/.exec(html)![1]);
    expect(Math.min(880 / w, maxh / h)).toBeGreaterThan(0.3);
  });
});

// Keep the imports honest.
void parseHtml;
void FDoc;
void renderLens;

describe("critic round: calm view fixes", () => {
  it("an answer with no cites is a check warning; one with cites is not", () => {
    const d = doc(":::claim{id=c1 section=s status=approved}\nx\n:::\n\n:::answer{id=a1 section=s status=approved}\nBare.\n:::\n\n:::answer{id=a2 section=s status=approved cites=c1}\nCited.\n:::");
    const w = lintDoc(d).filter((x) => x.rule === "answer-no-cites");
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain("a1");
  });
  it("add answer caps the cite list", () => {
    const ids = Array.from({ length: 13 }, (_, i) => `c${i}`);
    const body = ids.map((id) => `:::claim{id=${id} section=s status=approved}\nx ${id}\n:::`).join("\n\n");
    const src = `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${body}\n`;
    expect(addText("answer", src, "t.md", { section: "s", text: "a", cites: ids.join(",") }).ok).toBe(false);
    expect(addText("answer", src, "t.md", { section: "s", text: "a", cites: ids.slice(0, 12).join(",") }).ok).toBe(true);
  });
  it("the markup, calm or full, holds no More button and no AI action lists", () => {
    for (const html of [askHtml(true), askHtml(false)]) {
      for (const k of ["more", "simplify", "research", "audit", "design", "clarify", "visualise", "evidence"]) expect(html).not.toContain(`data-slot="${k}"`);
      expect(html).toContain('data-slot="comment"');
    }
  });
  it("a built page embeds comments only, not asks", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-s7-"));
    const file = join(dir, "d.md");
    writeFileSync(file, "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s status=approved}\nx\n:::\n");
    mkdirSync(join(dir, "reviews"));
    const mk = (id: string, kind: string) => ({ id, doc: "d.md", created: "2026-12-06T19:36:06.000Z", reader: "D", lens: "po", kind, text: "t", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });
    writeFileSync(join(dir, "reviews", "ask-20261206T193606-aaaaaa.json"), JSON.stringify(mk("ask-20261206T193606-aaaaaa", "comment")));
    writeFileSync(join(dir, "reviews", "ask-20261206T193606-bbbbbb.json"), JSON.stringify(mk("ask-20261206T193606-bbbbbb", "clarify")));
    expect(savedForBuild(file, parseDoc(readFileSync(file, "utf8"), file).doc).map((r) => r.kind)).toEqual(["comment"]);
  });
  it("calm pass 2: the one Menu closes on Escape (the chrome pattern), and its popover fits a 320 phone", () => {
    const page = renderDoc(doc(":::claim{id=c1 section=s status=approved}\nx\n:::"), undefined, { simple: true });
    expect(page).not.toContain("viewEl");
    expect(page).toContain('e.key==="Escape"&&api.open');
    // The Menu is the floating launcher (an icon, no label); on a 320 phone its popover fits the screen.
    expect(page).toMatch(/@media \(max-width:359px\)\{\.hm-more-pop\{width:min\(280px,calc\(100vw - 16px\)\)\}/);
    // No lens control and no Menu label are drawn in the bar, so there is nothing to keep on one line.
    expect(page.slice(page.indexOf("<body"))).not.toMatch(/class="menu-btn"|name="lens"/);
  });
});
