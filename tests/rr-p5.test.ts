// Reader Record P5: the reader surface. A reader's Menu has the author's Record row (name first, so a served upload is never lost); the author
// keeps or drops each comment placed from a reader's recording; a kept one carries a quiet "from a recording" cue.
import { describe, expect, it } from "vitest";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { walkScript } from "../src/walkthrough-client.js";
import { askScript } from "../src/ask-client.js";

const DOC = `---
title: Walk
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a depth=detail status=pending}
Holds expire before a slow bank approval comes back.
:::
`;
const doc = parseDoc(DOC, "d.md").doc;
const count = (s: string, x: string) => s.split(x).length - 1;

/** The recorder script alone, with a page's storage and (optionally) the ask script's name step stubbed. */
function recorder(o: { token?: string; name?: string; askWho?: boolean }) {
  const store: Record<string, string> = o.name === undefined ? {} : { "docto-name": o.name };
  const localStorage = { getItem: (k: string) => store[k] ?? null };
  const pre = (o.token ? `const AU_TOKEN=${JSON.stringify(o.token)};` : "") + (o.askWho ? "const asked=[];function askWho(from,then){asked.push(then);}" : "const asked=null;");
  const run = new Function("window", "location", "localStorage", "document", `${pre}${walkScript()}\nreturn {wk,wkNeedsName,wkGo,asked};`);
  return run({}, { protocol: "http:" }, localStorage, { getElementById: () => null, documentElement: { hasAttribute: () => true } });
}

describe("item 1: Record on a reader's page", () => {
  it("a reader's Menu has the author's Record row: the same id, the same solid two-line row", () => {
    const reader = renderDoc(doc);
    const author = renderDoc(doc, { token: "t".repeat(32), base: "b" });
    for (const page of [reader, author]) {
      expect(count(page, 'id="mi-record"')).toBe(1);
      expect(page).toMatch(/<button type="button" class="hm-i hm-rec" id="mi-record"><span class="hm-rec-t">Record feedback<\/span><span class="hm-rec-s">[^<]+<\/span><\/button>/);
    }
    // A built (static) copy has it too: it saves the recording as a file.
    expect(count(renderDoc(doc, undefined, { standalone: true, docId: "d.md" }), 'id="mi-record"')).toBe(1);
  });

  it("a reader with no name is asked first; a named reader and the author are not", () => {
    expect(recorder({}).wkNeedsName()).toBe(true);
    expect(recorder({ name: "   " }).wkNeedsName()).toBe(true);
    expect(recorder({ name: "Mara" }).wkNeedsName()).toBe(false);
    expect(recorder({ token: "t" }).wkNeedsName()).toBe(false);
  });

  it("Record with no name opens the name step and records nothing until it is given", () => {
    const r = recorder({ askWho: true });
    r.wkGo();
    expect(r.asked).toHaveLength(1);
    expect(r.wk.busy).toBe(false);
    expect(r.wk.on).toBe(false);
  });

  it("the ask script offers the name step to the Menu (askWho), and the Menu's opener gets focus back on Esc", () => {
    const s = askScript();
    expect(s).toContain("function askWho(from,then)");
    expect(s).toMatch(/function hideBack\(\)\{\s*if\(cur&&cur\.menu\)/);
  });

  it("a served reader is told the recording went to the author", () => {
    expect(walkScript()).toContain('"Sent to the author."');
  });
});
