// r1-page item 3 (P9): the page has one word for the review state, "approved". No visible "signed off", "sign off" or "reviewed".
import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { confidenceLabel, confidenceNote, claimConfidence, confidenceIndex } from "../src/reader.js";

const SRC = `---
title: Words
sections:
  - id: a
    title: A
---

:::claim{id=c-ok status=approved section=a}
Approved claim with waiting evidence.

::evidence{id=e-wait status=pending}
Waiting evidence.
::
:::

:::claim{id=c-wait status=pending section=a}
A claim nobody approved.
:::

:::claim{id=c-done status=approved section=a}
An approved claim.
:::
`;

/** What a person can read or hear: text nodes, title and aria-label values. Scripts, styles, ids, classes and data attributes are not words. */
function visible(html: string): string {
  const noCode = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ");
  const said = [...noCode.matchAll(/(?:title|aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]).join(" | ");
  return noCode.replace(/<[^>]*>/g, " ") + " | " + said;
}

describe("item 3: one review word", () => {
  const { doc } = parseDoc(SRC, "words.md");
  const page = renderDoc(doc, { token: "t", base: "b" }, { simple: true });

  it("the author page's Menu row is a fraction of approved records, and its list approves", () => {
    expect(page).toMatch(/id="mi-signoff"[^>]*>\d+ of \d+ approved<\/button>/);
    expect(page).toContain('aria-label="Not approved"');
    expect(page).toMatch(/id="so-all" disabled>Approve all<\/button>/);
  });

  it("a waiting record reads Not approved yet", () => {
    expect(page).toContain('<span class="status status-pending vh">Not approved yet</span>');
    expect(page).toContain('title="Not approved yet"');
  });

  it("no visible signed off, sign off or reviewed on the author page or the reader page", () => {
    for (const html of [page, renderDoc(doc, undefined, { simple: true })]) {
      const words = visible(html);
      expect(words).not.toMatch(/sign(ed|ing)? off/i);
      expect(words).not.toMatch(/reviewed/i);
    }
  });

  it("the author script says Approve all N, Approving, Approved N records and Could not approve", () => {
    const js = [...page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
    for (const s of ['"Approve all "+lines.length', '"Approving "', '"Approved "+j.count', '"Could not approve."']) expect(js, s).toContain(s);
    // String literals only: route names (/author/signoff) and ids (mi-signoff) stay.
    const strings = [...js.matchAll(/"([^"\\\n]*)"/g)].map((m) => m[1]).filter((s) => /sign(ed|ing)? off/i.test(s));
    expect(strings).toEqual([]);
  });

  it("the confidence words say not approved yet", () => {
    const c = { ...claimConfidence(doc, doc.records.find((r) => r.id === "c-ok")!, undefined, confidenceIndex(doc)), level: 0, evidence: 0, pending: 1, unsupported: false };
    expect(confidenceLabel(c)).toContain("1 not approved yet");
    expect(confidenceNote(c)).toBe("Evidence not approved yet");
  });
});
