// Wave E 7. Wave A made Slack links, emphasis and mentions readable in the customer's words (tests/slack.test.ts).
// What was left: a mention is an id (<@U123ABC> showed as "@U123ABC", which names nobody), Slack emphasis must stay
// out of claim text, and the file must keep the paste byte for byte.
import { describe, it, expect } from "vitest";
import { slackHtml } from "../src/slack.js";
import { markdownToHtml } from "../src/markdown.js";
import { parseDoc } from "../src/parse.js";
import { renderLens } from "../src/render.js";
import { addProblem } from "../src/edit.js";
import { parseHtml, type El } from "./fake-dom.js";

const HEAD = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n`;
// P1 M5's paste.
const PASTE = "*Dana* 10:42\nThird time this month :rotating_light: a buyer paid for _four_ seats, ~maybe five~.\n<@U123ABC> <@U9ZZ|mara> <!here> <!channel> <!everyone> can someone in <#C04SUPPORT|support> or <#C0FFEE> look? <b>urgent</b>";

describe("a mention says who, or says 'user': never a bare id", () => {
  it("<@U123> is @user; with a name it is the name; a channel without a name is #channel", () => {
    expect(slackHtml("<@U123ABC> and <@U9ZZ|mara>")).toBe("@user and @mara");
    expect(slackHtml("<#C0FFEE> and <#C04SUPPORT|support>")).toBe("#channel and #support");
    expect(slackHtml("<!here> <!channel> <!everyone>")).toBe("@here @channel @everyone");
    // Changed with the calm reader: a common emoji code shows as the emoji; a code that is not known stays the text it is.
    expect(slackHtml("ship it :rocket: :+1: :no_such_emoji:")).toBe("ship it \u{1F680} \u{1F44D} :no_such_emoji:");
  });
  it("P1 M5 repro: the problem card reads as a person wrote it", () => {
    const r = addProblem(HEAD, "d.md", { section: "a", text: PASTE, source: "slack", from: "Dana" });
    if (!r.ok) throw new Error("add problem failed");
    const { doc, errors } = parseDoc(r.source, "d.md");
    expect(errors).toEqual([]);
    const q = parseHtml(renderLens(doc, "po")).querySelector(".pq blockquote") as El;
    expect(q.querySelectorAll("strong").map((e) => e.textContent)).toEqual(["Dana"]);
    expect(q.querySelectorAll("em").map((e) => e.textContent)).toEqual(["four"]);
    expect(q.querySelectorAll("del").map((e) => e.textContent)).toEqual(["maybe five"]);
    const text = q.textContent;
    expect(text).toContain("@user @mara @here @channel @everyone can someone in #support or #channel look?");
    expect(text).toContain("\u{1F6A8}");
    expect(text).not.toContain(":rotating_light:");
    expect(text).toContain("<b>urgent</b>"); // shown as the text it is: no element was made from it
    expect(q.querySelectorAll("b")).toEqual([]);
    expect(text).not.toMatch(/U123ABC|C0FFEE|<@|<#|<!/);
  });
  it("the file keeps the paste exactly: every line of it is in the source as written", () => {
    const r = addProblem(HEAD, "d.md", { section: "a", text: PASTE, source: "slack", from: "Dana" });
    if (!r.ok) throw new Error("add problem failed");
    for (const line of PASTE.split("\n")) expect(r.source).toContain(line);
    // And what parses back out is the paste.
    expect(parseDoc(r.source, "d.md").doc.records[0]!.problem!.quote).toBe(PASTE);
  });
});

describe("Slack emphasis is for the customer's words only", () => {
  it("in a claim, *x* and _x_ are markdown's emphasis and ~x~ is as markdown has it: Slack's bold is not applied", () => {
    const claim = markdownToHtml("*Dana* said _four_ seats, ~maybe~ 2 * 3.");
    expect(claim).toBe(markdownToHtml("*Dana* said _four_ seats, ~maybe~ 2 * 3.")); // stable
    expect(claim).toContain("<em>Dana</em>");
    expect(claim).not.toContain("<strong>");
    const doc = parseDoc(`${HEAD}:::claim{id=c1 section=a}\n*Dana* said _four_ seats.\n:::\n`, "d.md").doc;
    const body = parseHtml(renderLens(doc, "po")).querySelector('[data-record-id="c1"] .body') as El;
    expect(body.querySelectorAll("strong")).toEqual([]);
    expect(body.querySelectorAll("em").map((e) => e.textContent)).toEqual(["Dana", "four"]);
  });
  it("a mention in a claim is cleaned the same way (wave A), an emoji code stays text", () => {
    expect(markdownToHtml("cc <@U123ABC> in <#C04|support> <!here> :tada:")).toBe("<p>cc @user in #support @here :tada:</p>");
  });
});
