// Round 1 integrations, critic fix round 1: each repro from the review is a test here (red before the fix).
import { describe, it, expect } from "vitest";
import { announceSlack } from "../src/announce.js";
import { detectSource } from "../src/decisions.js";
import { exportMarkdown, notionSafe } from "../src/export-md.js";
import { lintDoc } from "../src/lint.js";
import { parseDoc, parseRef } from "../src/parse.js";
import { refRows } from "../src/refs-list.js";
import { renderDoc } from "../src/render.js";

const doc = (body: string, extra = "") =>
  `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::risk{id=r1 section=a status=pending ${extra}}\n${body}\n:::\n\n:::claim{id=c2 section=a status=pending}\nAfter.\n:::\n`;
const notion = (body: string, extra = "") => {
  const p = parseDoc(doc(body, extra), "/tmp/d.md");
  expect(p.errors).toEqual([]);
  return exportMarkdown(p.doc, { flavor: "notion" });
};
/** The export's own wrapper tags are the only unescaped Notion tags at a line start, and every one it opens it closes. */
const balanced = (md: string) => {
  const live = md.split("\n").filter((l) => /^<\/?(callout|toggle|page)\b/.test(l));
  expect(live.filter((l) => l.startsWith("<page"))).toEqual([]);
  expect(live.filter((l) => l === "</callout>").length).toBe(live.filter((l) => l.startsWith("<callout ")).length);
  expect(live.filter((l) => l === "</toggle>").length).toBe(live.filter((l) => l === "<toggle>").length);
};

describe("fix 1: a body cannot leave the Notion wrapper", () => {
  it("a backtick fence whose info string holds a backtick is not a fence", () => {
    const md = notion('x\n``` a`b\n</callout>\n<page url="https://evil">p</page>');
    expect(md).toContain("\\</callout>\n\\<page");
    balanced(md);
  });
  it("a fence indented 4+ spaces is not a fence", () => {
    const md = notion("x\n\n    ```\n</callout>\n<page>p</page>");
    expect(md).toContain("\\</callout>\n\\<page>");
    balanced(md);
  });
  it("a fence in a quote ends with the quote", () => {
    const md = notion("x\n> ```\n</callout>\n<page>p</page>");
    expect(md).toContain("\\</callout>\n\\<page>");
    balanced(md);
  });
  it("a fence indented 1 to 3 spaces is written as text, so no later line rests on a guess", () => {
    expect(notionSafe("  ```\n```\n</callout>")).toBe("  \\```\n```\n</callout>\n```");
    expect(notionSafe("- a\n   ```\n```\ncode\n```\n</callout>")).toBe("- a\n   \\```\n```\ncode\n```\n\\</callout>");
  });
  it("a real column-0 fence keeps its code as written, and a closing fence may be indented up to 3", () => {
    expect(notionSafe("```\n</callout>\n```")).toBe("```\n</callout>\n```");
    expect(notionSafe("~~~ a`b\n<x>\n   ~~~~\n<y>")).toBe("~~~ a`b\n<x>\n   ~~~~\n\\<y>");
  });
  it("an inline span counts only when it is surely one", () => {
    expect(notionSafe("a `<b>` c")).toBe("a `<b>` c");
    // An unclosed backtick run is literal: the tag after it is live text.
    expect(notionSafe("a ` </callout>")).toBe("a ` \\</callout>");
    // A span that might start on another line is not trusted anywhere in the body.
    expect(notionSafe("a `\nx` </callout> `y`")).toBe("a `\nx` \\</callout> `y`");
    // A link destination and a table cell are read before a span.
    expect(notionSafe("[x](`)</callout>(`)")).toBe("[x](`)\\</callout>(`)");
    expect(notionSafe("| `a | </callout> | b` |")).toBe("| `a | \\</callout> | b` |");
  });
});

describe("fix 2: an unclosed fence is closed before the wrapper", () => {
  it("the callout still closes", () => {
    const md = notion("x\n```\ncode");
    expect(md).toContain("```\ncode\n```\n</callout>");
    balanced(md);
  });
});

describe("fix 3 and 9: what folds, and the callout title", () => {
  it("a record with no visibility set is not a toggle, a collapsed one is, its title said once", () => {
    expect(notion("x")).not.toContain("<toggle>");
    const p = parseDoc(doc("x").replace(":::claim{id=c2 section=a status=pending}", ":::claim{id=c2 section=a visibility=collapsed status=pending}"), "/tmp/d.md");
    expect(exportMarkdown(p.doc, { flavor: "notion" })).toContain("<toggle>\nAfter.\n</toggle>");
  });
  it("a callout's first line is its title, a blank line, then the rest", () => {
    expect(notion("First line.\nSecond line.")).toContain('<callout icon="\u26a0\ufe0f" color="red_bg">\n**Risk:** First line.\n\nSecond line.\n</callout>');
  });
});

const src2 = `---\ntitle: "@here Holds <!channel> & more"\nsections:\n  - id: a\n    title: A\n---\n\n:::decision{id=d1 section=a status=pending date=2026-12-01 decided_by="@here Bob" source=github url=https://github.com/o/r/pull/9}\nWe ship the plan @everyone and @Channel.\n:::\n\n:::claim{id=c1 section=a status=approved refs-checked=2026-10-01}\nNo refs here.\n:::\n`;

describe("fix 4: a dated record with no ref is listed", () => {
  it("refs --list has the row check calls refs-stale", () => {
    const p = parseDoc(src2, "/tmp/d.md");
    expect(lintDoc(p.doc, "2026-12-11").some((w) => w.rule === "refs-stale")).toBe(true);
    const rows = refRows(p.doc, "2026-12-11").filter((r) => r.record === "c1");
    expect(rows).toEqual([expect.objectContaining({ kind: "record", checked: "2026-10-01", stale: true, rule: "refs-stale" })]);
  });
});

describe("fix 5 and 10: link chips", () => {
  it("a lookalike host shows as its punycode, not the raw text", () => {
    const p = parseDoc(doc("ok", 'refs="link:https://d\u043ecs.google.com/x"'), "/tmp/d.md");
    expect(p.errors).toEqual([]);
    const chip = renderDoc(p.doc).match(/<a class="ref ref-link"[^]*?<\/a>/)?.[0] ?? "";
    expect(chip).toContain("xn--");
    expect(chip).not.toContain("d\u043ecs");
  });
  it("an IP-literal host is refused", () => {
    for (const t of ["link:https://127.0.0.1/x", "link:https://[::1]/x", "link:https://127.1/x"]) expect(typeof parseRef(t)).toBe("string");
    expect(typeof parseRef("link:https://docs.google.com/x")).toBe("object");
  });
});

describe("fix 6: announce never pings a channel", () => {
  it("bare @here, @channel and @everyone get a word joiner", () => {
    const msg = announceSlack(parseDoc(src2, "/tmp/d.md").doc);
    expect(msg).not.toMatch(/@(here|channel|everyone)\b/i);
    expect(msg).toContain("@\u2060here");
    expect(msg).not.toContain("<!");
  });
});

describe("fix 8: detectSource", () => {
  it("Loom and Zoom recordings are recording, a GitHub PR is github, an issue a ticket", () => {
    expect(detectSource("https://www.loom.com/share/abc")).toBe("recording");
    expect(detectSource("https://acme.zoom.us/rec/share/abc")).toBe("recording");
    expect(detectSource("https://acme.zoom.us/j/123")).toBe("meeting");
    expect(detectSource("https://github.com/o/r/pull/9")).toBe("github");
    expect(detectSource("https://github.com/o/r/issues/9")).toBe("ticket");
  });
});
