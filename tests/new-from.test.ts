// `docto new --from`: sections and record types come over as placeholders; nothing the old doc says does.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { docFromDoc, leftWords } from "../src/new-from.js";
import { parseDoc } from "../src/parse.js";
import { isPlaceholder } from "../src/records.js";

const SRC = `---
title: Seat holds
status: decided
verified_by: Blake
verified_on: 2026-12-01
review_by: 2027-03-01
sections:
  - id: a
    title: The problem
  - id: b
    title: "Options: what we could do"
---

:::conflict{id=x1 section=a between=c1,c2 status=approved}
SECRETWORD they disagree.
:::

:::claim{id=c1 section=a depth=summary status=approved approved_by="Blake Doyle" approved_on=2026-12-02 refs="github:acme/app#12 ticket:linear:ENG-1@https://linear.app/acme/issue/ENG-1/x" ticket-status="Done"}
SECRETWORD holds last 10 minutes.
:::

:::evidence{id=e1 section=a for=c1 src="https://example.com/SECRETWORD" date=2026-12-01 status=approved}
SECRETWORD guide.
:::

:::claim{id=c2 section=a depth=detail status=pending}
SECRETWORD other.
:::

:::note{id=n1 section=a visibility=hidden status=approved}
SECRETWORD hidden.
:::

:::options{id=o1 section=b chosen=B caption="SECRETWORD caption" status=approved}
criteria: Effort | Risk
A | SECRETWORD one | none | high
B | SECRETWORD two | 4 days | low
:::

:::decision{id=d1 section=b date=2026-12-03 decided_by="SECRETWORD Mara" state=made source=slack url=https://acme.slack.com/archives/C1/p1 status=approved approved_by="Blake" approved_on=2026-12-04}
SECRETWORD renew.
:::

:::answer{id=an1 section=b cites=c1 status=approved}
SECRETWORD answer.
:::
`;

describe("new --from", () => {
  const res = docFromDoc(SRC, "seat.md", { title: "New feature", now: new Date("2026-12-10T12:00:00Z") });
  it("copies sections and record types as pending placeholders", () => {
    expect(parseDoc(SRC, "seat.md").errors).toEqual([]);
    if (!res.ok) throw new Error(res.errors.join("\n"));
    const { doc, errors } = parseDoc(res.source, "new.md");
    expect(errors).toEqual([]);
    expect(doc.title).toBe("New feature");
    expect(doc.sections).toEqual([{ id: "a", title: "The problem" }, { id: "b", title: "Options: what we could do" }]);
    expect(doc.records.map((r) => `${r.section}:${r.type}`).sort()).toEqual(["a:claim", "a:claim", "a:conflict", "a:evidence", "b:decision", "b:options"]);
    expect(doc.records.every((r) => r.status === "pending" && isPlaceholder(r))).toBe(true);
    expect(doc.records.find((r) => r.type === "options")?.options?.criteria).toEqual(["Effort", "Risk"]);
    expect(doc.records.find((r) => r.type === "evidence")?.for).toBe(doc.records.find((r) => r.type === "claim")?.id);
    expect(res.left).toEqual({ hidden: 1, answer: 1 });
    expect(leftWords(res.left)).toBe("1 hidden record and 1 answer were not copied");
  });
  it("carries over no text, approval, stamp, source, date, name or ref", () => {
    if (!res.ok) throw new Error("not ok");
    for (const word of ["SECRETWORD", "approved", "Blake", "Mara", "refs=", "github", "linear", "slack", "example.com", "2026-12-0", "verified", "review_by", "ticket-status", "chosen=", "status: decided"]) expect(res.source).not.toContain(word);
    expect(parseDoc(res.source, "new.md").doc.records.some((r) => r.refs?.length || r.extra.approved_by !== undefined || r.extra.src !== undefined)).toBe(false);
  });
  it("refuses a doc that does not parse, and one with no sections", () => {
    expect(docFromDoc(`${SRC}\n:::claim{id=c1 section=a}\ndup\n:::\n`, "seat.md", { title: "T" }).ok).toBe(false);
    expect(docFromDoc("---\ntitle: T\nsections: []\n---\n", "e.md", { title: "T" }).ok).toBe(false);
  });
  it("works on every example doc", () => {
    for (const f of ["problem-doc", "decision-trail", "why-doctopus", "doctopus-research", "schema-refunds"]) {
      const r = docFromDoc(readFileSync(`examples/${f}.md`, "utf8"), `${f}.md`, { title: "T" });
      if (!r.ok) throw new Error(`${f}: ${r.errors.join("\n")}`);
      const d = parseDoc(r.source, "new.md");
      expect(d.errors).toEqual([]);
      expect(d.doc.records.every((x) => x.status === "pending" && isPlaceholder(x) && !x.refs?.length)).toBe(true);
    }
  }, 30_000);
});
