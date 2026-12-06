// Wave A item 7 (P1 M5): text pasted from Slack showed as raw markup: <https://...|the thread>, *Dana*, _four_,
// <@U123ABC>. Slack links become links under the one URL policy, Slack bold and italic are styled in the customer's
// words, mentions lose their angle brackets, and emoji codes stay as the text they are.
import { describe, it, expect } from "vitest";
import { slackHtml } from "../src/slack.js";
import { markdownToHtml } from "../src/markdown.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { addProblem } from "../src/edit.js";
import { scanHtml, unsafeIn } from "./html-scan.js";
import { BAD_URLS } from "./url-corpus.js";

const PASTE = "*Dana* 10:42\nThird time this month :rotating_light: a buyer paid for _four_ seats, see <https://chat.example.com/archives/C04/p1764|the thread> and <https://status.example.com/x>.\n\n<@U123ABC> <!here> can someone in <#C04SUPPORT|support> look? <b>urgent</b> ~not yet~\n• HOLD_TTL_SECONDS=600 is 2 * 3 * 100\n> quoted line";

describe("slackHtml: the customer's words, as pasted from Slack", () => {
  const html = slackHtml(PASTE);

  it("a Slack link is a link with its label; a bare one shows its address", () => {
    expect(html).toContain('<a href="https://chat.example.com/archives/C04/p1764" target="_blank" rel="noopener noreferrer">the thread</a>');
    expect(html).toContain('<a href="https://status.example.com/x" target="_blank" rel="noopener noreferrer">https://status.example.com/x</a>');
    expect(html).not.toMatch(/&lt;https|\|the thread/);
  });

  it("*bold*, _italic_ and ~strike~ are styled; mentions and channels lose their brackets; emoji codes stay text", () => {
    expect(html).toContain("<strong>Dana</strong> 10:42");
    expect(html).toContain("<em>four</em> seats");
    expect(html).toContain("<del>not yet</del>");
    expect(html).toContain("@U123ABC @here can someone in #support look?");
    expect(html).toContain(":rotating_light:");
  });

  it("what is not Slack markup is left exactly as written, escaped", () => {
    expect(html).toContain("HOLD_TTL_SECONDS=600 is 2 * 3 * 100");
    expect(html).toContain("&lt;b&gt;urgent&lt;/b&gt;");
    expect(html).toContain("&gt; quoted line");
    expect(slackHtml("a*b*c snake_case_name 5 * 4 * 3 _ alone * and ~ tilde")).toBe("a*b*c snake_case_name 5 * 4 * 3 _ alone * and ~ tilde");
    expect(slackHtml("plain & simple <3")).toBe("plain &amp; simple &lt;3");
  });

  it("the URL policy decides: an address it refuses is never a link, in any Slack form", () => {
    for (const u of [...BAD_URLS, "javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "//evil.example/x", "https://user:pw@evil.example/"]) {
      const out = slackHtml(`see <${u}|click *me*> and <${u}>`);
      const tags = scanHtml(out);
      expect(unsafeIn(out), u).toEqual([]);
      expect(tags.filter((t) => t.tag === "a"), u).toEqual([]);
      expect(tags.every((t) => ["strong", "em", "del"].includes(t.tag)), u).toBe(true);
    }
    // A label cannot carry markup either.
    expect(slackHtml('<https://example.com/|<img src=x onerror=alert(1)>>')).not.toMatch(/<img/);
    expect(slackHtml('<https://example.com/"onmouseover="alert(1)|x>')).not.toMatch(/<a /);
  });
});

describe("a problem record with pasted Slack text", () => {
  const HEAD = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n`;
  it("add problem keeps the paste as written, and the page shows it formatted", () => {
    const r = addProblem(HEAD, "d.md", { section: "a", text: PASTE, source: "slack", from: "Dana" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.source).toContain("<https://chat.example.com/archives/C04/p1764|the thread>");
    const { doc, errors } = parseDoc(r.source, "d.md");
    expect(errors).toEqual([]);
    const page = renderDoc(doc);
    const at = page.indexOf('<div class="pq">');
    const card = page.slice(at, page.indexOf("</blockquote>", at));
    expect(card).toContain('rel="noopener noreferrer">the thread</a>');
    expect(card).toContain("<strong>Dana</strong>");
    expect(card).toContain("<em>four</em>");
    expect(card).not.toMatch(/&lt;https|&lt;@U|&lt;!here/);
    expect(unsafeIn(page)).toEqual([]);
  });
});

describe("markdown bodies: Slack links and mentions, markdown's own emphasis", () => {
  it("<url|label> is a link whether or not the label has a space; mentions lose their brackets", () => {
    expect(markdownToHtml("See <https://example.com/a|the thread> now")).toBe('<p>See <a href="https://example.com/a" rel="noopener noreferrer">the thread</a> now</p>');
    expect(markdownToHtml("See <https://example.com/a|thread>.")).toBe('<p>See <a href="https://example.com/a" rel="noopener noreferrer">thread</a>.</p>');
    expect(markdownToHtml("cc <@U123ABC> in <#C04|support> <!here>")).toBe("<p>cc @U123ABC in #support @here</p>");
    // An ordinary autolink is untouched, and so is code.
    expect(markdownToHtml("<https://example.com/a>")).toBe('<p><a href="https://example.com/a" rel="noopener noreferrer">https://example.com/a</a></p>');
    expect(markdownToHtml("`<https://example.com/a|x>`")).toBe("<p><code>&#x3C;https://example.com/a|x></code></p>");
  });

  it("a refused address in Slack form stays text", () => {
    for (const u of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x"]) {
      const out = markdownToHtml(`a <${u}|click> b`);
      expect(scanHtml(out).filter((t) => t.tag === "a"), u).toEqual([]);
      expect(unsafeIn(out), u).toEqual([]);
    }
  });
});
