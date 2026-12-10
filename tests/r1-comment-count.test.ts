// r1-page item 4 (journey finding 4, P23): the header count is what a reader sees placed on the page. An FYI comment in the text
// is a comment: the count never reads "0 comments" beside it, and a count of zero is not shown at all.
import { describe, it, expect } from "vitest";
import { askPage } from "./ask-page.js";
import { DOC, raw } from "./review-fixtures.js";

const id = (n: number) => `ask-20261206T10000${n}-aaaa0${n}`;
const page = (reviews: unknown[], author = false) => askPage({ src: DOC("one.md"), docId: "one.md", author, handler: () => ({ status: 200, json: { reviews } }) });
const words = (p: Awaited<ReturnType<typeof page>>) => p.$("cm-chip").children.map((c) => c.textContent).join(" ");

describe("item 4: the reader's header count agrees with the comments on the page", () => {
  it("one open FYI comment placed in the text reads 1 comment, and the title says what is counted", async () => {
    const p = await page([raw(id(1), { fyi: true, text: "Worth knowing." })]);
    expect(p.document.getElementById(`q-${id(1)}`), "the comment is placed on the page").toBeTruthy();
    const chip = p.$("cm-chip");
    expect(chip.hidden).toBe(false);
    expect(words(p)).toBe("1 comment");
    expect(chip.getAttribute("title")).toBe("1 open comment on this page: 1 FYI");
    expect(chip.getAttribute("aria-label")).toBe("1 open comment on this page: 1 FYI. Open the comments list");
    expect(chip.getAttribute("title")).not.toMatch(/Nothing needs action/);
    expect(p.$("asks-btn").textContent).toBe("1 comment");
  });

  it("no comments: no chip (a zero is not a control); the Menu row still opens the list", async () => {
    const p = await page([]);
    expect(p.$("cm-chip").hidden).toBe(true);
    expect(p.$("asks-btn").textContent).toBe("Comments");
  });

  it("one that needs action and one FYI read 2 comments; a resolved one is not counted", async () => {
    const p = await page([raw(id(1)), raw(id(2), { fyi: true }), raw(id(3), { status: "resolved" })]);
    expect(words(p)).toBe("2 comments");
    expect(p.$("cm-chip").getAttribute("title")).toBe("2 open comments on this page: 1 needs action, 1 FYI");
  });

  it("only a resolved comment: no chip", async () => {
    const p = await page([raw(id(3), { status: "resolved" })]);
    expect(p.$("cm-chip").hidden).toBe(true);
  });

  it("the author's count keeps its meaning (what needs action), names the FYI beside it, and hides at 0", async () => {
    const p = await page([raw(id(1)), raw(id(2), { fyi: true })], true);
    expect(words(p)).toBe("1 open");
    expect(p.$("cm-chip").getAttribute("title")).toBe("1 needs action, 1 FYI");
    const none = await page([raw(id(2), { fyi: true })], true);
    expect(none.$("cm-chip").hidden).toBe(true);
  });
});
