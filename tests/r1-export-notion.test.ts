// Round 1 integrations, item 3: `export --md --flavor notion` writes Notion-flavoured Markdown (v2): a risk or a toned
// note is a <callout>, a record the page folds (visibility=collapsed) a <toggle>. The default export is byte-identical to before (snapshots of
// every example doc, taken from the code before the flavour existed).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { exportCmd, exportMarkdown, notionSafe } from "../src/export-md.js";
import { parseDoc } from "../src/parse.js";

const root = join(__dirname, "..");
const snaps = join(__dirname, "fixtures", "r1-export");
const DOC = `---
title: Holds
sections:
  - id: a
    title: Risks
---

:::risk{id=r1 section=a status=pending}
The bank can take **15 minutes**.
:::

:::claim{id=c1 section=a visibility=collapsed status=approved}
Holds last 10 minutes.
:::

:::note{id=n1 section=a tone=tip status=pending}
Ask support first.
:::

:::note{id=n2 section=a status=pending}
Plain note.
:::

:::risk{id=r2 section=a visibility=collapsed status=pending}
Both at once.
:::
`;
const notion = (src: string) => exportMarkdown(parseDoc(src, "/tmp/d.md").doc, { flavor: "notion" });

describe("export --flavor notion", () => {
  it("a risk and a collapsed record export <callout> and <toggle>, and no ::: line", () => {
    const md = notion(DOC);
    expect(md).toContain('<callout icon="\u26a0\ufe0f" color="red_bg">\n**Risk:** The bank can take **15 minutes**.\n</callout>');
    // The toggle's title is the record's line, not said twice in its body.
    expect(md).toContain("<toggle>\nHolds last 10 minutes.\n</toggle>");
    expect(md).toContain('<callout icon="\ud83d\udca1" color="green_bg">\nAsk support first.\n</callout>');
    // A note with no tone is body text, as on the page.
    expect(md).toContain("\n\nPlain note.\n");
    expect(md).not.toMatch(/<callout[^>]*>\nPlain note/);
    // Both: the toggle outside, the callout in it.
    expect(md).toContain('<toggle>\nBoth at once.\n\n<callout icon="\u26a0\ufe0f" color="red_bg">\n**Risk:** Both at once.\n</callout>\n</toggle>');
    expect(md.split("\n").some((l) => l.trimStart().startsWith(":::"))).toBe(false);
  });

  it("a body cannot close or open a Notion block: < before a tag is escaped outside code", () => {
    const md = notion(DOC.replace("Both at once.", "</toggle>\n</callout> <page url=\"x\">p</page> `</toggle>` a < b"));
    expect(md).not.toMatch(/^<\/toggle>\n<\/callout> /m);
    expect(md).toContain("\\</toggle>\n\n\\</callout> \\<page url=\"x\">p\\</page> `</toggle>` a < b");
    // Every toggle the export opened it closes, and the body added no closing tag of its own.
    expect(md.match(/^<\/toggle>$/gm)?.length).toBe(md.match(/^<toggle>$/gm)?.length);
    expect(md.match(/^<\/callout>$/gm)?.length).toBe(md.match(/^<callout /gm)?.length);
    expect(notionSafe("```\n</callout>\n```")).toBe("```\n</callout>\n```");
    expect(notionSafe("\\<b> ok")).toBe("\\<b> ok");
  });

  it("the CLI takes --flavor notion and refuses any other flavour", () => {
    let out = "", err = "";
    const io = { out: (s: string) => { out += s; }, err: (s: string) => { err += s; }, cwd: join(root, "examples") };
    expect(exportCmd(["problem-doc.md", "--md", "--flavor", "notion"], io)).toBe(0);
    expect(out).toContain("<callout ");
    // No record in the example is collapsed, so nothing folds.
    expect(out).not.toContain("<toggle>");
    expect(err).toContain("Notion-flavoured Markdown");
    err = "";
    expect(exportCmd(["problem-doc.md", "--flavor", "confluence"], io)).toBe(1);
    expect(err).toBe("--flavor takes notion\n");
  });

  it("the default export --md is byte-identical to before, with and without --mark-pending", () => {
    const files = readdirSync(snaps).filter((f) => f.endsWith(".default.md"));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const snap of files) {
      const doc = snap.replace(/\.default\.md$/, "").replace(/_/g, "/");
      for (const [kind, extra] of [["default", []], ["pending", ["--mark-pending"]]] as const) {
        let out = "";
        const code = exportCmd([doc, "--md", ...extra], { out: (s) => { out += s; }, err: () => {}, cwd: root });
        expect(code, doc).toBe(0);
        expect(out, `${doc} ${kind}`).toBe(readFileSync(join(snaps, snap.replace(".default.md", `.${kind}.md`)), "utf8"));
      }
    }
  });
});
