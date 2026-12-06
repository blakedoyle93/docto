// RETEST N5: two authors on two branches each ran `add claim --section impact` and both got claim-impact-1.
// A generated claim or evidence id now carries four characters taken from its text, so two different texts never get
// the same id, and the same text added twice is refused as a duplicate. Ids already in a doc are never rewritten.
import { describe, it, expect } from "vitest";
import { addText, runOp, textId } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";

const DOC = `---
title: Ids
sections:
  - id: impact
    title: Impact
---

:::claim{id=claim-impact-1 section=impact audience=po,eng,vis depth=detail status=approved}
An old claim, numbered before ids were taken from the text.
:::
`;
const ok = (r: ReturnType<typeof addText>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r; };
const ids = (src: string) => parseDoc(src, "d.md").doc.records.map((r) => r.id);

describe("generated ids for claims and evidence come from the text", () => {
  it("two authors adding different claims to the same section of the same doc get different ids", () => {
    const a = ok(addText("claim", DOC, "d.md", { section: "impact", text: "Holds expire early under load." }));
    const b = ok(addText("claim", DOC, "d.md", { section: "impact", text: "Refunds take nine days." }));
    expect(a.id).toMatch(/^claim-impact-[a-z][a-z0-9]{3}$/);
    expect(b.id).toMatch(/^claim-impact-[a-z][a-z0-9]{3}$/);
    expect(a.id).not.toBe(b.id);
    // Merged by hand: both blocks in one file parse with no duplicate.
    const merged = `${a.source}\n${b.source.slice(DOC.length)}`;
    expect(parseDoc(merged, "d.md").errors).toEqual([]);
    expect(ids(merged)).toEqual(["claim-impact-1", a.id, b.id]);
  });

  it("the id depends on the text alone: the same text gives the same id on any branch, however it is spaced", () => {
    const a = ok(addText("claim", DOC, "d.md", { section: "impact", text: "Holds expire early under load." }));
    const b = ok(addText("claim", DOC.replace("An old claim", "Another old claim"), "d.md", { section: "impact", text: "  Holds expire   early under load.  " }));
    expect(b.id).toBe(a.id);
    expect(a.id).toBe(textId("claim", "impact", "Holds expire early under load.", new Set()));
  });

  it("the same text added twice is refused as a duplicate, naming the record that has it and the way round", () => {
    const a = ok(addText("claim", DOC, "d.md", { section: "impact", text: "Holds expire early under load." }));
    const again = addText("claim", a.source, "d.md", { section: "impact", text: "Holds expire early under load." });
    expect(again).toEqual({ ok: false, errors: [`this claim is already in the doc as ${a.id} (the same text). To add it a second time give it an id of its own: --id`] });
    // With an id of its own it is the author's call.
    const forced = ok(addText("claim", a.source, "d.md", { section: "impact", text: "Holds expire early under load.", id: "claim-again" }));
    expect(ids(forced.source)).toEqual(["claim-impact-1", a.id, "claim-again"]);
  });

  it("existing numbered ids are left alone and still valid", () => {
    const a = ok(addText("claim", DOC, "d.md", { section: "impact", text: "New." }));
    expect(ids(a.source)[0]).toBe("claim-impact-1");
    expect(a.source.startsWith(DOC.trimEnd())).toBe(true);
  });

  it("a different text whose four characters are taken gets a longer id, never the same one", () => {
    const first = textId("claim", "impact", "Holds expire early under load.", new Set());
    const other = textId("claim", "impact", "Refunds take nine days.", new Set([first, textId("claim", "impact", "Refunds take nine days.", new Set())]));
    expect(other).toMatch(/^claim-impact-[a-z][a-z0-9]{4,}$/);
    expect(other).not.toBe(first);
  });

  it("the four characters use their whole space: 200,000 texts give well over 150,000 different ids (it was under 68,000 possible)", () => {
    // Review of wave F: the hash was padded to seven base-36 digits, so the second character was always 0 or 1.
    const none = new Set<string>(), seen = new Set<string>(), second = new Set<string>();
    for (let i = 0; i < 200_000; i++) {
      const id = textId("claim", "s", `Finding number ${i} about seat holds.`, none);
      seen.add(id);
      second.add(id.charAt("claim-s-".length + 1));
    }
    expect(second.size).toBe(36);
    expect(seen.size).toBeGreaterThan(150_000);
  });

  it("evidence, and the evidence written with --evidence, are named from their text too", () => {
    const c = ok(addText("claim", DOC, "d.md", { section: "impact", text: "Holds expire early.", evidence: "docs/bench.md|4 of 10 holds lost" }));
    const [, claim, ev] = ids(c.source);
    expect(claim).toBe(c.id);
    expect(ev).toMatch(/^evidence-impact-[a-z][a-z0-9]{3}$/);
    const e2 = ok(addText("evidence", c.source, "d.md", { for: c.id, text: "A second run lost 5 of 10." }));
    expect(e2.id).toMatch(/^evidence-impact-[a-z][a-z0-9]{3}$/);
    expect(e2.id).not.toBe(ev);
    const dup = addText("evidence", e2.source, "d.md", { for: c.id, text: "A second run lost 5 of 10." });
    expect(dup.ok).toBe(false);
    expect(!dup.ok && dup.errors[0]).toContain(`this evidence is already in the doc as ${e2.id}`);
  });

  it("the browser's add goes the same way", () => {
    const r = ok(runOp(DOC, "d.md", "add-claim", { section: "impact", text: "Typed in the page." }));
    expect(r.id).toBe(textId("claim", "impact", "Typed in the page.", new Set()));
  });

  it("other record types keep their numbering", () => {
    const r = ok(addText("risk", DOC, "d.md", { section: "impact", text: "A risk." }));
    expect(r.id).toBe("risk-impact-1");
  });
});
