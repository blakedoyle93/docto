import { describe, it, expect } from "vitest";
import { parseTimeline, type Timeline } from "../src/timeline.js";
import { formatDate } from "../src/timeline-view.js";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";

const ok = (s: string): Timeline => {
  const r = parseTimeline(s);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.timeline;
};
const errs = (s: string) => {
  const r = parseTimeline(s);
  return r.ok ? [] : r.errors.map((e) => `${e.line}: ${e.message}`);
};

describe("parseTimeline", () => {
  it("parses day, month and year dates, optional text, and sorts by date (stable)", () => {
    const t = ok(`2026-03-14 | Launch | Went live\n2025 | Idea\n2026-03 | Beta | Closed beta | with a pipe\n2026-03-14 | Same day\n2025-12-01 | Spec`);
    expect(t.rows.map((r) => r.label)).toEqual(["Idea", "Spec", "Beta", "Launch", "Same day"]);
    expect(t.rows[2]?.text).toBe("Closed beta | with a pipe");
    expect(t.rows[0]?.text).toBeUndefined();
    expect(t.rows[0]?.line).toBe(2);
  });
  it("accepts CRLF input", () => {
    expect(ok("2026 | A\r\n").rows.map((r) => r.label)).toEqual(["A"]);
  });
  it("sorts a year-only row before a later month", () => {
    expect(ok("2026-02 | Feb\n2026 | Year\n2025-12 | Prev").rows.map((r) => r.label)).toEqual(["Prev", "Year", "Feb"]);
  });
  it("skips blank lines and %% comments", () => {
    expect(ok(`\n%% c\n2026 | A\n`).rows).toHaveLength(1);
  });
  it("reports line numbers", () => {
    expect(errs(`2026 | A\nsoon | B`)).toEqual(['2: "soon" is not a date, use YYYY-MM-DD, YYYY-MM or YYYY']);
    expect(errs(`2026-13 | A`)).toEqual(["1: month 13 is not 01 to 12"]);
    expect(errs(`2026-02-30 | A`)).toEqual(["1: day 30 is not a day of 2026-02"]);
    expect(errs(`2024-02-29 | A`)).toEqual([]);
    expect(errs(`2026-03-14`)).toEqual(['1: needs a label: "2026-03-14 | label | optional text"']);
    expect(errs(`2026-03-14 |  | text`)).toEqual(['1: needs a label: "2026-03-14 | label | optional text"']);
    expect(errs(`0000 | A`)).toEqual(["1: year 0000 is out of range"]);
    expect(errs(``)).toEqual(['1: no rows, add at least one "2026-01-15 | label"']);
  });
  it("enforces limits and bans angle brackets", () => {
    const many = Array.from({ length: 31 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, "0")} | r${i}`).join("\n");
    expect(errs(many)).toEqual(["1: 31 rows, the limit is 30"]);
    expect(ok(many.split("\n").slice(0, 30).join("\n")).rows).toHaveLength(30);
    expect(errs(`2026 | ${"x".repeat(81)}`)).toEqual(["1: label is longer than 80 characters"]);
    expect(errs(`2026 | a | ${"x".repeat(301)}`)).toEqual(["1: text is longer than 300 characters"]);
    // < and > are text (wave D): drawn escaped. See labels.test.ts.
    expect(errs(`2026 | <b>x</b>\n2027 | a | 1 > 0`)).toEqual([]);
  });
});

describe("formatDate", () => {
  it("formats the three precisions", () => {
    expect(formatDate("2026-03-04")).toBe("4 Mar 2026");
    expect(formatDate("2026-03")).toBe("Mar 2026");
    expect(formatDate("2026")).toBe("2026");
  });
});

const HEAD = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n`;
const rec = (body: string, attrs = "") => `:::timeline{id=t1 section=a caption="Rollout"${attrs}}\n\`\`\`timeline\n${body}\n\`\`\`\n:::\n`;

describe("timeline record", () => {
  it("reports fence errors at the file line and requires caption and fence", () => {
    expect(parseDoc(HEAD + rec("2026 | A\nsoon | B"), "t.md").errors.map((e) => `${e.line}: ${e.message}`)).toEqual(['10: t1: "soon" is not a date, use YYYY-MM-DD, YYYY-MM or YYYY']);
    expect(parseDoc(HEAD + `:::timeline{id=t1 section=a}\n\`\`\`timeline\n2026 | A\n\`\`\`\n:::\n`, "t.md").errors.map((e) => e.message).join()).toMatch(/needs a "caption"/);
    expect(parseDoc(HEAD + `:::timeline{id=t1 section=a caption=c}\nnone\n:::\n`, "t.md").errors.map((e) => e.message).join()).toMatch(/needs a fenced/);
  });

  it("renders a sorted vertical list, text collapsed at depth=detail, shown at depth=summary", () => {
    const body = "2026-03 | Launch | Went live\n2025 | Idea";
    const detail = renderLens(parseDoc(HEAD + rec(body), "t.md").doc, "eng");
    expect(detail).toContain('class="tlrec"');
    expect(detail.indexOf("Idea")).toBeLessThan(detail.indexOf("Launch"));
    // R6-4 (3e8f383): the year is its own span under the month. R4-9 (c338676): a row with text is its own native fold,
    // the label its summary; a row with no text is not a fold.
    expect(detail).toContain('<time class="tl-date" datetime="2026-03">Mar<span class="tl-y"> 2026</span></time>');
    expect(detail).toContain('<details class="tl-d"><summary><b class="tl-label">Launch</b><span class="tl-st">Now</span></summary><p class="tl-text" id="tl-t1-1">Went live</p></details>');
    expect(detail).toContain('<div class="tl-main"><b class="tl-label">Idea</b>');
    const summary = renderLens(parseDoc(HEAD + rec(body, " depth=summary"), "t.md").doc, "eng");
    expect(summary).toContain('<span class="tl-st">Now</span><p class="tl-text" id="tl-t1-1">Went live</p>');
    expect(summary).not.toContain('class="tl-d"');
    expect(detail).not.toMatch(/mermaid|<script src/i);
  });

  it("escapes hostile labels, text and caption", () => {
    const src = HEAD + `:::timeline{id=t1 section=a caption='Say "hi" & <b>'}\n\`\`\`timeline\n2026 | Tom & "Jerry" 'x' | say "hi" & bye\n\`\`\`\n:::\n`;
    const { doc, errors } = parseDoc(src, "t.md");
    expect(errors).toEqual([]);
    const html = renderLens(doc, "eng");
    expect(html).toContain("Tom &amp; &quot;Jerry&quot; &#39;x&#39;");
    expect(html).toContain("say &quot;hi&quot; &amp; bye");
    expect(html).toContain('aria-label="Say &quot;hi&quot; &amp; &lt;b&gt;"');
    expect(html).not.toContain('Tom & "');
    const lt = parseDoc(src.replace("Tom &", "<img onerror=x> Tom &"), "t.md");
    expect(lt.errors).toEqual([]);
    expect(renderLens(lt.doc, "eng")).not.toContain("<img onerror");
  });
});
