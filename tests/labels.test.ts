// Wave D item 4: ordinary engineering text is text. Sequence, flow and timeline labels take ->, generics, &, quotes
// (drawn escaped, never read as markup), a sequence can call itself, and the one-line teasers keep underscores and
// asterisks that are part of a word. Strings are the ones from the P1, P3 and E1 reports.
import { describe, it, expect, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseSequence } from "../src/sequence.js";
import { parseFlow } from "../src/flow.js";
import { parseTimeline } from "../src/timeline.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc, renderLens } from "../src/render.js";
import { plainText, teaserHtml } from "../src/reader.js";
import { plainInline, recordTitle } from "../src/records.js";
import { scanHtml } from "./html-scan.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const FM = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
const seqDoc = (source: string) => `${FM}:::sequence{id=q1 section=s depth=summary caption="Hold"}\n\`\`\`sequence\n${source}\n\`\`\`\n:::\n`;
const labels = (source: string) => {
  const r = parseSequence(source);
  if (!r.ok) throw new Error(r.errors.map((e) => `${e.line}: ${e.message}`).join(" | "));
  return r.seq.steps.map((s) => (s.kind === "msg" ? s.label : s.text));
};

// From P1 M6 and the wave D brief.
const REAL = [
  "assignSeats -> 409",
  "returns Map<string, Seat>",
  "List<String> seats --> cache",
  "retry if status >= 500 && attempts < 3",
  'say "hi" & \'bye\'',
  "a -->> b ->> c",
  "x: y: z",
];

describe("sequence labels take ordinary engineering text", () => {
  it("replays P1 M6: ->, generics, comparisons, & and quotes are labels, as written", () => {
    expect(labels(`participants Checkout, Inventory\n${REAL.map((l) => `Checkout->>Inventory: ${l}`).join("\n")}`)).toEqual(REAL);
    expect(labels("participants A, B\nA->>B: x\nNote over A,B: a > b && List<String>")).toEqual(["x", "a > b && List<String>"]);
  });
  it("replays P1 M6: a participant can call itself", () => {
    const r = parseSequence("participants Checkout, Inventory\nCheckout->>Inventory: hold\nInventory-->>Inventory: hold expires");
    expect(r.ok && r.seq.steps[1]).toMatchObject({ kind: "msg", from: "Inventory", to: "Inventory", label: "hold expires", dashed: true });
  });
  it("still refuses what is not text: an empty label, one over the limit, control and direction characters", () => {
    const errs = (s: string) => { const r = parseSequence(s); return r.ok ? [] : r.errors.map((e) => `${e.line}: ${e.message}`); };
    expect(errs("participants A, B\nA->>B:   ")).toEqual(["2: label is empty"]);
    expect(errs(`participants A, B\nA->>B: ${"x".repeat(81)}`)).toEqual(["2: label is longer than 80 characters"]);
    expect(errs("participants A, B\nA->>B: a‮b")).toEqual(["2: label must not hold control or direction characters"]);
    expect(errs("participants A, B\nA->>B: a\u0007b")).toEqual(["2: label must not hold control or direction characters"]);
  });
  it("the page shows the label as text: escaped in the drawing, the step list, the playback data and every attribute", () => {
    const { doc, errors } = parseDoc(seqDoc(`participants Checkout, Inventory\n${REAL.map((l) => `Checkout->>Inventory: ${l}`).join("\n")}\nInventory->>Inventory: hold expires`), "t.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain("returns Map&lt;string, Seat&gt;");
    expect(html).toContain("assignSeats -&gt; 409");
    expect(html).toContain("say &quot;hi&quot; &amp; &#39;bye&#39;");
    expect(html).not.toContain("Map<string");
    expect(html).toContain('aria-label="Inventory to itself: hold expires"');
    expect(html).toContain("sq-self");
  });
  it("no raw HTML: a label that is markup adds no element and no handler to the page", () => {
    const hostile = ["<img src=x onerror=alert(1)>", "</text></svg><script>alert(1)</script>", '"><svg onload=alert(1)>', "</script><script>alert(2)</script>", "<b onclick=alert(3)>x</b>", "' onfocus='alert(4)", "<iframe srcdoc='<script>alert(5)</script>'>"];
    const page = (ls: string[]) => {
      const src = `${seqDoc(`participants A, B\n${ls.map((l) => `A->>B: ${l}`).join("\n")}\nNote over A: ${ls[0]}\nA->>A: ${ls[1]}`)}\n:::flow{id=f1 section=s depth=summary caption="F"}\n\`\`\`flow\nflowchart LR\nA[${ls[0]}] -->|${ls[2]}| B[${ls[4]}]\n\`\`\`\n:::\n\n:::timeline{id=t1 section=s depth=summary caption="T"}\n\`\`\`timeline\n2026-01 | ${ls[0]} | ${ls[3]}\n2026-02 | ${ls[5]} | ${ls[6]}\n\`\`\`\n:::\n`;
      const { doc, errors } = parseDoc(src, "t.md");
      expect(errors).toEqual([]);
      return scanHtml(renderDoc(doc, undefined, { standalone: true }));
    };
    // Plain labels of the same lengths: a flow's width decides whether it carries a second drawing for a phone.
    const plain = page(hostile.map((h) => "w".repeat(h.length)));
    const bad = page(hostile);
    const count = (tags: ReturnType<typeof scanHtml>) => { const m = new Map<string, number>(); for (const t of tags) if (t.tag !== "tspan") m.set(t.tag, (m.get(t.tag) ?? 0) + 1); return [...m].sort(); }; // a longer label wraps onto more lines (tspan), nothing else may differ
    expect(count(bad)).toEqual(count(plain));
    const handlers = (tags: ReturnType<typeof scanHtml>) => tags.flatMap((t) => Object.keys(t.attrs).filter((k) => /^on/i.test(k) || k === "srcdoc" && /alert/.test(t.attrs[k] ?? "")));
    expect(handlers(bad)).toEqual(handlers(plain));
  });
  it("flow and timeline labels take the same text; a missing bracket is reported as a missing bracket", () => {
    const f = parseFlow("flowchart LR\nA[returns Map<string, Seat>] -->|assignSeats -> 409| B[List<String>]");
    expect(f.ok && [f.flow.nodes.map((n) => n.label), f.flow.edges.map((e) => e.label)]).toEqual([["returns Map<string, Seat>", "List<String>"], ["assignSeats -> 409"]]);
    const broken = parseFlow("flowchart LR\nA[Cart --> B[Pay]");
    expect(!broken.ok && broken.errors.map((e) => e.message).join()).not.toMatch(/html/);
    const t = parseTimeline("2026-01 | p95 > 2s | retries < 3 && List<String>");
    expect(t.ok && t.timeline.rows[0]).toMatchObject({ label: "p95 > 2s", text: "retries < 3 && List<String>" });
  });
  it("review nit: a quoted flow label can hold a quote, written \\\"", () => {
    const f = parseFlow('flowchart LR\nA["say \\"hi\\" to [B]"] --> B["a \\\\ b"]\nB --> C["plain"]');
    expect(f.ok && f.flow.nodes.map((n) => n.label)).toEqual(['say "hi" to [B]', "a \\ b", "plain"]);
    const open = parseFlow('flowchart LR\nA["never closed \\"] --> B');
    expect(!open.ok && open.errors.map((e) => e.message)).toEqual(["unbalanced quote"]);
  });
  it("at the terminal: add sequence with the strings P1 was refused", () => {
    const dir = tmp("docto-labels-");
    const f = join(dir, "d.md");
    writeFileSync(f, FM);
    const r = spawnSync("node", [cli, "add", "sequence", f, "--section", "s", "--caption", "Hold", "--source", "participants Checkout, Inventory\\nCheckout->>Inventory: assignSeats -> 409\\nInventory-->>Checkout: returns Map<string, Seat>\\nInventory-->>Inventory: hold expires"], { encoding: "utf8", timeout: 15000 });
    expect(`${r.status} ${r.stderr}`).toBe("0 ");
    expect(spawnSync("node", [cli, "check", f], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(readFileSync(f, "utf8")).toContain("Checkout->>Inventory: assignSeats -> 409");
  });
});

describe("teasers and titles keep what is part of a word", () => {
  it("replays P1 minor 1 and P3 minor 7: snake_case, dotted event names and file names survive", () => {
    expect(plainText("The hold expires after HOLD_TTL_SECONDS=600 in `src/holds/ttl.ts:42`.")).toBe("The hold expires after HOLD_TTL_SECONDS=600 in src/holds/ttl.ts:42.");
    expect(plainText("Fires on payment_intent.succeeded, not payment_intent.created")).toBe("Fires on payment_intent.succeeded, not payment_intent.created");
    expect(plainText("See __init__.py and __init__ in the hold_timer package, plus my_file_name.test.ts")).toBe("See __init__.py and __init__ in the hold_timer package, plus my_file_name.test.ts");
    expect(plainText("Run `npm run build_all` over src/**/*.ts and *.md files; 2*3*4 is 24")).toBe("Run npm run build_all over src/**/*.ts and *.md files; 2*3*4 is 24");
    expect(plainText("In code: `__init__` and `a_b_c` and `*ptr`")).toBe("In code: __init__ and a_b_c and *ptr");
  });
  it("marks that are marks are still dropped, and a link is its text", () => {
    expect(plainText("**Bold** and *italic* and _four_ and __two words__ and ~~gone~~.")).toBe("Bold and italic and four and two words and gone.");
    expect(plainText("See [the PR](https://github.com/acme/holds/pull/12) and [holdTimer.ts](https://github.com/acme/holds/blob/main/holdTimer.ts#L4), or [the runbook][rb].")).toBe("See the PR and holdTimer.ts, or the runbook.");
    expect(plainText("# Heading\n\n- one\n- two\n\n> quoted\n\n```\ncode_here\n```")).toBe("Heading one two quoted");
    expect(plainInline("*HOLD_TTL_SECONDS* is _snake_case_name_")).toBe("HOLD_TTL_SECONDS is snake_case_name");
  });
  it("the teaser line, the collapsed title and the Connections list show them", () => {
    const body = `The hold expires after HOLD_TTL_SECONDS=600, set in [holdTimer.ts](https://github.com/acme/holds/blob/main/holdTimer.ts) and read by payment_intent.succeeded. ${"More words to make this long enough to fold away behind the drawing. ".repeat(4)}`;
    const src = `${FM}:::claim{id=c1 section=s}\n${body}\n:::\n\n:::evidence{id=e1 section=s for=c1 src="src/holds/ttl.ts:42"}\nHOLD_TTL_SECONDS=600 in __init__.py, see [the claim](#c1).\n:::\n\n:::timeline{id=t1 section=s depth=summary caption="T"}\n\`\`\`timeline\n2026-01 | Start\n\`\`\`\n:::\n`;
    const { doc, errors } = parseDoc(src, "t.md");
    expect(errors).toEqual([]);
    const [c1, e1] = doc.records as [typeof doc.records[0], typeof doc.records[0]];
    expect(recordTitle(c1)).toContain("HOLD_TTL_SECONDS=600, set in holdTimer.ts and read by payment_intent.succeeded");
    expect(recordTitle(e1)).toBe("HOLD_TTL_SECONDS=600 in __init__.py, see the claim.");
    expect(teaserHtml(c1)).toContain("HOLD_TTL_SECONDS=600, set in holdTimer.ts and read by payment_intent.succeeded");
    const html = renderLens(doc, "eng");
    expect(html).not.toContain("HOLDTTLSECONDS");
    expect(html).not.toContain("paymentintent");
    // The Connections list under the claim names its evidence by that title.
    expect(html).toContain("HOLD_TTL_SECONDS=600 in __init__.py, see the claim.");
  });
});
