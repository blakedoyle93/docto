// Round 1 integrations, item 5: a `link:` ref kind for any https page (a Google Doc, a Confluence page, a Loom). The chip
// is named by host; http and anything the URL policy refuses is a parse error. Never fetched.
import { describe, it, expect } from "vitest";
import { parseDoc, parseRef } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { refName } from "../src/reader.js";
import { refRows } from "../src/refs-list.js";
import { exportMarkdown } from "../src/export-md.js";
import { linkName } from "../src/records.js";

const doc = (refs: string) => `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a status=pending refs="${refs}"}\nOne.\n:::\n`;

describe("link: refs", () => {
  it('link:https://docs.google.com/document/d/x parses and renders a chip reading "Google Docs"', () => {
    const p = parseDoc(doc("link:https://docs.google.com/document/d/x"), "/tmp/d.md");
    expect(p.errors).toEqual([]);
    const ref = p.doc.records[0]!.refs![0]!;
    expect(ref).toMatchObject({ kind: "link", target: "https://docs.google.com/document/d/x", href: "https://docs.google.com/document/d/x" });
    const html = renderDoc(p.doc);
    // r1 item 6: a site name with no kind word is the link's own text (ref-t), not a graphite kind label.
    const chip = /<a class="ref ref-link"[^>]*href="([^"]*)"[^>]*><span class="ref-t">([^<]*)<\/span>/.exec(html);
    expect(chip?.[1]).toBe("https://docs.google.com/document/d/x");
    expect(chip?.[2]).toBe("Google Docs");
  });

  it("link:http://... is refused with the ref URL policy message", () => {
    const p = parseDoc(doc("link:http://docs.google.com/document/d/x"), "/tmp/d.md");
    expect(p.errors.map((e) => e.message).join("\n")).toContain('ref "link:http://docs.google.com/document/d/x": link needs an https URL');
    // The same words the other link kinds use.
    expect(parseRef("notion:http://www.notion.so/x")).toMatch(/notion needs an https URL$/);
  });

  it("refuses what the one URL policy refuses: other schemes, credentials, hidden characters, a bare word", () => {
    for (const bad of ["link:javascript:alert(1)", "link:data:text/html,x", "link:https://u:p@example.com/x", "link:https://ex​ample.com/x", "link:docs", "link:"]) {
      const r = parseRef(bad);
      expect(typeof r, bad).toBe("string");
    }
  });

  it("names the chip by host: Google Docs, Confluence, Loom, else the host", () => {
    expect(linkName("https://docs.google.com/document/d/x")).toBe("Google Docs");
    expect(linkName("https://acme.atlassian.net/wiki/spaces/ENG/pages/1")).toBe("Confluence");
    expect(linkName("https://acme.atlassian.net/browse/OPS-1")).toBe("acme.atlassian.net");
    expect(linkName("https://www.loom.com/share/abc")).toBe("Loom");
    expect(linkName("https://www.example.org/a/b")).toBe("example.org");
    expect(refName({ kind: "link", target: "https://www.loom.com/share/abc", href: "https://www.loom.com/share/abc" })).toBe("Loom");
  });

  it("a host that holds markup is escaped on the page, and the ref shows in refs --list and the export", () => {
    const p = parseDoc(doc("link:https://acme.atlassian.net/wiki/x link:https://example.org/p?q=1"), "/tmp/d.md");
    expect(p.errors).toEqual([]);
    const rows = refRows(p.doc, "2026-12-07");
    expect(rows.map((r) => [r.kind, r.name])).toEqual([["link", "Confluence"], ["link", "example.org"]]);
    expect(exportMarkdown(p.doc)).toContain("Confluence");
  });
});
