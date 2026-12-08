import { describe, it, expect } from "vitest";
import { parseDoc, } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { lintDoc } from "../src/lint.js";

const FM = `---
title: Cache design
sections:
  - id: design
    title: Design overview
  - id: risks
    title: Risks
---
`;

describe("parseDoc", () => {
  it("parses a valid doc with defaults and a comma-separated audience", () => {
    const src = `${FM}
:::claim{id=c1 section=design audience=eng,po depth=summary}
Reads hit the cache first.
:::

:::evidence{id=e1 section=design for=c1 kind=benchmark src="docs/bench.md#L40"}
p95 was 180 ms.
:::
`;
    const { doc, errors } = parseDoc(src, "a.md");
    expect(errors.map(formatError)).toEqual([]);
    expect(doc.title).toBe("Cache design");
    expect(doc.sections.map((s) => s.id)).toEqual(["design", "risks"]);
    const c1 = doc.records[0]!;
    expect(c1.audience).toEqual(["eng", "po"]);
    expect(c1.depth).toBe("summary");
    expect(c1.visibility).toBe("shown");
    expect(c1.status).toBe("approved");
    expect(c1.body).toBe("Reads hit the cache first.");
    const e1 = doc.records[1]!;
    expect(e1.for).toBe("c1");
    expect(e1.extra).toEqual({ kind: "benchmark", src: "docs/bench.md#L40" });
  });

  it("defaults audience to all three lenses", () => {
    const { doc } = parseDoc(`:::claim{id=c1 section=s}\nx\n:::\n`);
    expect(doc.records[0]!.audience).toEqual(["po", "eng", "vis"]);
  });

  it("keeps line numbers correct after frontmatter", () => {
    const src = `${FM}\n:::claim{id=c1 section=design}\nok\n:::\n\n:::claim{id=c2}\nmissing section\n:::\n`;
    const { errors } = parseDoc(src, "a.md");
    const line = src.split("\n").findIndex((l) => l.startsWith(":::claim{id=c2")) + 1;
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ file: "a.md", line });
    expect(errors[0]!.message).toContain('missing required attribute "section"');
  });

  it("reports duplicate ids with the first line", () => {
    const src = `:::claim{id=c1 section=s}\na\n:::\n\n:::risk{id=c1 section=s}\nb\n:::\n`;
    const { errors } = parseDoc(src, "a.md");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.line).toBe(5);
    expect(errors[0]!.message).toContain('duplicate id "c1": line 1 and line 5 both use it');
  });

  it("rejects unknown record types and missing ids", () => {
    const src = `:::banana{id=b1 section=s}\nx\n:::\n\n:::claim{section=s}\ny\n:::\n`;
    const { errors } = parseDoc(src);
    expect(errors.map((e) => e.message)).toEqual([
      expect.stringContaining('unknown record type "banana"'),
      expect.stringContaining('missing required attribute "id"'),
    ]);
  });

  it("rejects invalid visibility and status, but only warns on audience and depth", () => {
    const src = `:::claim{id=c1 section=s audience=boss depth=huge visibility=secret status=done}\nx\n:::\n`;
    const { errors } = parseDoc(src);
    const msgs = errors.map((e) => e.message).join("\n");
    expect(msgs).not.toContain("invalid audience");
    expect(msgs).not.toContain("invalid depth");
    expect(msgs).toContain("invalid visibility");
    expect(msgs).toContain("invalid status");
  });

  it("depth=bogus and an unknown audience are check warnings, not parse errors; the record reads as the defaults", () => {
    const { doc, errors } = parseDoc(`:::claim{id=c1 section=s audience=boss,po depth=bogus}\nx\n:::\n`);
    expect(errors).toEqual([]);
    expect(doc.records[0]).toMatchObject({ depth: "detail", audience: ["po"] });
    const w = lintDoc(doc).filter((x) => x.rule === "attribute-bad-value").map((x) => x.message);
    expect(w).toHaveLength(2);
    expect(w.join("\n")).toContain('unknown depth "bogus"');
    expect(w.join("\n")).toContain('unknown audience "boss,po"');
    expect(parseDoc(`:::claim{id=c1 section=s audience=boss}\nx\n:::\n`).doc.records[0]!.audience).toEqual(["po", "eng", "vis"]);
  });

  it("flags evidence pointing at an unknown record", () => {
    const src = `:::evidence{id=e1 section=s for=nope}\nx\n:::\n`;
    const { errors } = parseDoc(src);
    expect(errors[0]!.message).toContain('unknown id "nope"');
  });

  it("requires a mermaid block and caption on diagrams, and extracts the source", () => {
    const bad = parseDoc(`:::diagram{id=d1 section=s}\nno code\n:::\n`).errors.map((e) => e.message);
    expect(bad.some((m) => m.includes("mermaid"))).toBe(true);
    expect(bad.some((m) => m.includes("caption"))).toBe(true);

    const good = parseDoc(
      `:::diagram{id=d1 section=s caption="Read path"}\n\`\`\`mermaid\nflowchart LR\n  A-->B\n\`\`\`\n:::\n`,
    );
    expect(good.errors).toEqual([]);
    expect(good.doc.records[0]!.mermaid).toBe("flowchart LR\n  A-->B");
    expect(good.doc.records[0]!.caption).toBe("Read path");
  });

  it("a summary without a lens parses; an unknown lens warns and is ignored; a good one is kept", () => {
    const none = parseDoc(`:::summary{id=s1 section=s}\nx\n:::\n`);
    expect(none.errors).toEqual([]);
    expect(none.doc.records[0]!.lens).toBeUndefined();
    expect(none.doc.warnings ?? []).toEqual([]);
    const bad = parseDoc(`:::summary{id=s1 section=s lens=boss}\nx\n:::\n`);
    expect(bad.errors).toEqual([]);
    expect(bad.doc.records[0]!.lens).toBeUndefined();
    expect(bad.doc.warnings?.[0]).toMatchObject({ rule: "attribute-bad-value" });
    expect(parseDoc(`:::summary{id=s1 section=s lens=po}\nx\n:::\n`).errors).toEqual([]);
  });

  it("errors on content outside a record, but allows HTML comments", () => {
    const src = `<!-- note to self -->\n\nstray paragraph\n\n:::claim{id=c1 section=s}\nx\n:::\n`;
    const { errors } = parseDoc(src);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.line).toBe(3);
    expect(errors[0]!.message).toContain("content outside a record block");
  });

  it("errors on a section not declared in frontmatter", () => {
    const src = `${FM}\n:::claim{id=c1 section=nowhere}\nx\n:::\n`;
    expect(parseDoc(src).errors[0]!.message).toContain('section "nowhere" is not declared');
  });

  it("derives sections from records when frontmatter has none", () => {
    const src = `:::claim{id=c1 section=a}\nx\n:::\n\n:::claim{id=c2 section=b}\ny\n:::\n`;
    expect(parseDoc(src).doc.sections.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("reports invalid frontmatter YAML", () => {
    const { errors } = parseDoc(`---\ntitle: [unclosed\n---\n`);
    expect(errors[0]!.message).toContain("invalid frontmatter YAML");
  });

  describe("refs", () => {
    const one = (refs: string) => parseDoc(`:::claim{id=c1 section=s refs="${refs}"}\nx\n:::\n`, "a.md");
    it("resolves github, notion and slack refs to https links", () => {
      const { doc, errors } = one("github:acme/app#12 github:acme/app@3f9c2ab notion:https://www.notion.so/Spec-1 slack:https://x.slack.com/archives/C1/p2");
      expect(errors).toEqual([]);
      expect(doc.records[0]!.refs!.map((r) => r.href)).toEqual([
        "https://github.com/acme/app/issues/12",
        "https://github.com/acme/app/commit/3f9c2ab",
        "https://www.notion.so/Spec-1",
        "https://x.slack.com/archives/C1/p2",
      ]);
      expect(doc.records[0]!.extra.refs).toBeUndefined();
    });
    it.each([
      ["jira:ABC-1", "unknown kind"],
      ["github:acme", "github needs"],
      ["notion:http://notion.so/a", "https URL"],
      ["notion:https://evil.com/a", "not a notion host"],
      ["slack:https://slack.com.evil.com/a", "not a slack host"],
      ["github:https://evilgithub.com/a", "github needs"],
    ])("rejects %s", (refs, msg) => {
      expect(one(refs).errors.map((e) => e.message).join()).toContain(msg);
    });
  });

  describe("chart", () => {
    const chart = (attrs: string, csv: string) =>
      parseDoc(`:::claim{id=c1 section=s}\nx\n:::\n\n:::chart{id=ch section=s ${attrs}}\n\`\`\`csv\n${csv}\n\`\`\`\n:::\n`, "a.md");
    const ok = `kind=bar x=a y=b unit=USD source=c1 caption="Cap"`;
    it("parses rows, including quoted cells with commas", () => {
      const { doc, errors } = chart(ok, 'a,b\n"X, y",1.5\nZ,2');
      expect(errors).toEqual([]);
      const c = doc.records[1]!.chart!;
      expect(c.rows).toEqual([{ label: "X, y", value: 1.5 }, { label: "Z", value: 2 }]);
      expect(c.source).toBe("c1");
      expect(doc.records[1]!.extra).toEqual({});
    });
    it.each([
      [ok, "a,b\nX,abc", "is not a number"],
      [ok, "a,c\nX,1", 'must contain columns "a" and "b"'],
      [ok, "a,b", "no data rows"],
      [`kind=pie x=a y=b unit=USD caption="C"`, "a,b\nX,1", "invalid chart kind"],
      [`x=a y=b caption="C"`, "a,b\nX,1", 'needs attribute "unit"'],
      [`x=a y=b unit=U`, "a,b\nX,1", 'needs a "caption"'],
      [`x=a y=b unit=U caption=C source=nope`, "a,b\nX,1", "unknown id"],
    ])("rejects %#", (attrs, csv, msg) => {
      expect(chart(attrs, csv).errors.map((e) => e.message).join()).toContain(msg);
    });
  });

  describe("flow record", () => {
    const flow = (attrs: string, body: string) => `${FM}\n:::flow{id=f1 section=design ${attrs}}\n${body}\n:::\n`;
    const fence = (src: string) => "```flow\n" + src + "\n```";

    it("parses a flow fence into a model and keeps the caption", () => {
      const { doc, errors } = parseDoc(flow('caption="Read path"', fence("flowchart LR\n  A[Client] -->|GET| B[Cache]\n  B --> C{Hit?}")), "a.md");
      expect(errors.map(formatError)).toEqual([]);
      const r = doc.records[0]!;
      expect(r.type).toBe("flow");
      expect(r.caption).toBe("Read path");
      expect(r.flow!.nodes.map((n) => n.id)).toEqual(["A", "B", "C"]);
      expect(r.flow!.edges).toHaveLength(2);
    });

    it("needs a caption and a fence", () => {
      const msgs = parseDoc(flow("", "no code"), "a.md").errors.map((e) => e.message);
      expect(msgs.some((m) => m.includes('flow needs a "caption"'))).toBe(true);
      expect(msgs.some((m) => m.includes("flow needs a fenced"))).toBe(true);
    });

    it("reports flow syntax errors at the line in the file", () => {
      const src = flow('caption="x"', fence("flowchart LR\n  A --> B\n  click A foo"));
      const { errors } = parseDoc(src, "a.md");
      expect(errors).toHaveLength(1);
      const lines = src.split("\n");
      expect(lines[errors[0]!.line - 1]).toBe("  click A foo");
      expect(errors[0]!.message).toContain("not supported");
    });

    it("errors when a link points at no record, accepts one that exists", () => {
      const body = fence("flowchart LR\n  A --> B\n  link A c1");
      const bad = parseDoc(flow('caption="x"', body), "a.md").errors.map((e) => e.message);
      expect(bad.some((m) => m.includes('link "c1" is not a record'))).toBe(true);
      const ok = parseDoc(flow('caption="x"', body) + "\n:::claim{id=c1 section=design}\nHi.\n:::\n", "a.md");
      expect(ok.errors).toEqual([]);
    });
  });
});
