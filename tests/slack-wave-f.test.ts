// RETEST N6 (Slack markup, PARTIAL): in the customer's words a backtick `code` span, a `>` quote line and an :emoji:
// code still showed raw. In the problem quote only: backticks are inline code, `> ` lines are a quote inside the
// quote, and a common emoji code shows as the emoji (an unknown one, and anything in code, stays the text it is). The file keeps the paste byte for byte.
import { describe, it, expect } from "vitest";
import { slackQuoteHtml } from "../src/slack.js";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { addProblem, addText } from "../src/edit.js";
import { parseHtml, type El } from "./fake-dom.js";

const HEAD = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n`;
const PASTE = "`holdSeats()` returned 409 :warning: for *Dana*\n> we lost the seats\n> twice, see `orders.id`\nthen `<https://x.test|not a link>` and `<img src=x onerror=alert(1)>` stayed code :sob:\n\n&gt; quoted the way Slack's API writes it";

function card(text: string): El {
  const r = addProblem(HEAD, "d.md", { section: "a", text, source: "slack", from: "Dana", raw: true });
  if (!r.ok) throw new Error(r.errors.join("\n"));
  const { doc, errors } = parseDoc(r.source, "d.md");
  expect(errors).toEqual([]);
  return parseHtml(renderLens(doc, "po")).querySelector(".pq blockquote") as El;
}

describe("the customer's words: code, quotes and emoji codes", () => {
  it("replays N6: backticks are inline code, > lines are a quote, :emoji: is left exactly as text", () => {
    const q = card(PASTE);
    expect(q.querySelectorAll("code").map((c) => c.textContent)).toEqual(["holdSeats()", "orders.id", "<https://x.test|not a link>", "<img src=x onerror=alert(1)>"]);
    const inner = q.querySelectorAll("blockquote");
    expect(inner.map((b) => b.textContent)).toEqual(["we lost the seatstwice, see orders.id", "quoted the way Slack's API writes it"]);
    expect(inner[0]!.querySelectorAll("br")).toHaveLength(1);
    // Changed with the calm reader: a known emoji code outside a code span shows as the emoji.
    expect(q.textContent).toContain("returned 409 \u26A0\uFE0F for Dana");
    expect(q.textContent).toContain("stayed code \u{1F62D}");
    expect(q.querySelectorAll("strong").map((e) => e.textContent)).toEqual(["Dana"]);
    // Nothing in a code span became an element or a link, and no raw mark is left.
    expect(q.querySelectorAll("a")).toEqual([]);
    expect(q.querySelectorAll("img")).toEqual([]);
    expect(q.textContent).not.toMatch(/`|^>|\n>|&gt;/);
  });
  it("what is not a code span or a quote is left alone", () => {
    expect(slackQuoteHtml("a ` alone and 5 > 3 and ``")).toBe("<p>a ` alone and 5 &gt; 3 and ``</p>");
    expect(slackQuoteHtml("ship it :rocket: :+1: :no_such_emoji:")).toBe("<p>ship it \u{1F680} \u{1F44D} :no_such_emoji:</p>");
    expect(slackQuoteHtml("one\ntwo\n\nthree")).toBe("<p>one<br>two</p><p>three</p>");
    expect(slackQuoteHtml("> only a quote")).toBe('<blockquote class="pq-q">only a quote</blockquote>');
    expect(slackQuoteHtml("said:\n>first\nafter")).toBe('<p>said:</p><blockquote class="pq-q">first</blockquote><p>after</p>');
    // Emphasis marks inside code are code.
    expect(slackQuoteHtml("`*not bold*` but *bold*")).toBe("<p><code>*not bold*</code> but <strong>bold</strong></p>");
  });
  it("the file keeps the paste exactly, and a claim's text is not read as Slack", () => {
    const r = addProblem(HEAD, "d.md", { section: "a", text: PASTE, source: "slack", raw: true });
    if (!r.ok) throw new Error("add problem failed");
    for (const line of PASTE.split("\n")) expect(r.source.split("\n")).toContain(line);
    const c = addText("claim", r.source, "d.md", { section: "a", text: "> a markdown quote with `code` and :sob:", id: "c1" });
    if (!c.ok) throw new Error("add claim failed");
    const page = parseHtml(renderLens(parseDoc(c.source, "d.md").doc, "po"));
    expect(page.querySelectorAll(".pq-q")).toHaveLength(2);
    expect(page.querySelectorAll(".pq-q").every((b) => b.closest(".pq") !== null)).toBe(true);
  });
});
