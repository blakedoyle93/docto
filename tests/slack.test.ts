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

  it("the scheme is read in any case, as the URL policy reads it (review nit)", () => {
    expect(slackHtml("<HTTPS://example.com/A|Docs> <Https://example.com/b> <MAILTO:a@b.co|mail>")).toBe(
      '<a href="HTTPS://example.com/A" target="_blank" rel="noopener noreferrer">Docs</a> <a href="Https://example.com/b" target="_blank" rel="noopener noreferrer">Https://example.com/b</a> <a href="MAILTO:a@b.co" target="_blank" rel="noopener noreferrer">mail</a>');
    expect(markdownToHtml("See <HTTPS://example.com/a|the docs>.")).toBe('<p>See <a href="HTTPS://example.com/a" rel="noopener noreferrer">the docs</a>.</p>');
    // Ids and broadcasts stay as Slack writes them: upper-case ids, lower-case words.
    expect(slackHtml("<@u123abc> <!HERE>")).toBe("&lt;@u123abc&gt; &lt;!HERE&gt;");
  });

  it("*bold*, _italic_ and ~strike~ are styled; mentions and channels lose their brackets; emoji codes stay text", () => {
    expect(html).toContain("<strong>Dana</strong> 10:42");
    expect(html).toContain("<em>four</em> seats");
    expect(html).toContain("<del>not yet</del>");
    expect(html).toContain("@user @here can someone in #support look?"); // wave E 7: an id names nobody, so it reads "@user"
    // Changed with the calm reader: the emoji code shows as the emoji.
    expect(html).toContain("\u{1F6A8}");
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
    expect(markdownToHtml("cc <@U123ABC> in <#C04|support> <!here>")).toBe("<p>cc @user in #support @here</p>");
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

// Review of wave A, S4: check said "shown as plain text" about links the page drew as links (Slack forms, and
// addresses the HTML step rewrites, like mailto:a@b.co?subject="hi"). check now reads the refusals out of the same
// run that makes the HTML, so the two cannot disagree.
describe("check and the page agree on every link", async () => {
  const { refusedLinks, convertMarkdown } = await import("../src/markdown.js");
  const { GOOD_URLS } = await import("./url-corpus.js");
  const { lintDoc } = await import("../src/lint.js");
  const anchors = (html: string) => scanHtml(html).filter((t) => t.tag === "a");

  it("the reviewer's cases: Slack links and a mailto with a quoted subject are links, and check is silent", () => {
    for (const md of ["See <https://example.com|docs> and <mailto:a@b.co|mail>", "See <https://example.com/a|the docs> now", '[m](mailto:a@b.co?subject="hi")', "[m](mailto:a@b.co)", "<mailto:a@b.co>", "<https://example.com/a>", "![pic](https://example.com/p.png)", "[r][x]\n\n[x]: https://example.com/r"]) {
      const { html, refused } = convertMarkdown(md);
      expect(anchors(html).length, md).toBeGreaterThan(0);
      expect(refused, md).toEqual([]);
      expect(refusedLinks(md), md).toEqual([]);
    }
    const doc = parseDoc(`---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nSee <https://example.com|docs> and <mailto:a@b.co|mail>, or [m](mailto:a@b.co?subject="hi").\n:::\n`, "d.md").doc;
    expect(lintDoc(doc).filter((w) => w.rule === "link-refused")).toEqual([]);
    expect(anchors(renderDoc(doc).slice(renderDoc(doc).indexOf('id="rec-c1"'))).filter((a) => /example\.com|mailto/.test(a.attrs.href ?? ""))).not.toHaveLength(0);
  });

  it("over a corpus of every link form and address: one link in the text is either one <a> on the page or one refusal in check, never both, never neither", () => {
    const forms: ((u: string) => string)[] = [
      (u) => `[t](${u})`, (u) => `[t](<${u}>)`, (u) => `<${u}>`, (u) => `![t](${u})`, (u) => `[t][r]\n\n[r]: ${u}`, (u) => `[t][r]\n\n[r]: <${u}>`, (u) => `![t][r]\n\n[r]: ${u}`,
      (u) => `<${u}|label>`, (u) => `<${u}|two words>`, (u) => `**[t](${u})**`, (u) => `- [t](${u})`, (u) => `> [t](${u} "title")`, (u) => `[t](${u}?subject="hi")`, (u) => `[t](${u}#frag)`,
    ];
    const urls = [...GOOD_URLS, ...BAD_URLS, "mailto:a@b.co", "MAILTO:a@b.co", "mailto:a@b.co?subject=hi", "https://example.com/a b", "https://example.com/é", "https://example.com/%20x", "HTTPS://EXAMPLE.COM/", "http://[::1]/", "#c1", "#", "", "c1", "./x.md", "ftp://example.com/", "tel:+1", "https://exa mple.com/", "https://example.com/\"q\"", "https://example.com/<x>", "https://example.com/|pipe"];
    let links = 0;
    let refusals = 0;
    for (const u of urls) {
      for (const f of forms) {
        const md = f(u);
        const { html, refused } = convertMarkdown(md);
        const a = anchors(html);
        // What check reports is exactly what the same run refused.
        expect(refusedLinks(md), md).toEqual(refused);
        // Every <a> on the page passed the policy, and nothing refused is on the page as an address.
        expect(unsafeIn(html), md).toEqual([]);
        for (const r of refused) expect(a.map((x) => x.attrs.href), md).not.toContain(r);
        expect(a.length + refused.length, `${JSON.stringify(md)} -> ${html}`).toBeLessThanOrEqual(1);
        links += a.length;
        refusals += refused.length;
      }
    }
    // The corpus exercises both outcomes heavily.
    expect(links).toBeGreaterThan(100);
    expect(refusals).toBeGreaterThan(500);
  });
});
