// Wave F 8: the older instruct box (serve --author --instruct) shipped its script and its words ("Asking claude...",
// "Uses your own claude session") in every author page, flag or not. Like the guided draft (wave E review 8), its
// code and strings are now emitted only when --instruct is on. Asserted on the page the server serves, both ways.
import { describe, it, expect, afterAll } from "vitest";
import { call, closeAll, openPage, serveDoc } from "./guide-page.js";

afterAll(closeAll);
/** What only the two AI features say or call. */
const AI_ONLY = ["Asking claude", "Uses your own claude session", "/author/instruct", "auInstructBox", "put a chart of costs after the cost claim", "Draft with my AI", "/author/draft", "signed-in claude"];

describe("no AI words or code in an author page served without --instruct", () => {
  it("the served author page has none of the instruct box's or the guided draft's strings, and no word 'claude' or 'instruct' at all", async () => {
    const s = await serveDoc();
    const html = (await call(s.port, "GET", "/")).text;
    expect(AI_ONLY.filter((t) => html.includes(t))).toEqual([]);
    expect(html.match(/claude|instruct/gi) ?? []).toEqual([]);
    // It is an author page all the same: the edit tools are there.
    for (const t of ["auBuild", "/author/edit", "Preview add"]) expect(html, t).toContain(t);
  });
  it("with --instruct both are on the page (so the check above can fail)", async () => {
    const s = await serveDoc(undefined, { reply: () => "[]" });
    const html = (await call(s.port, "GET", "/")).text;
    expect(AI_ONLY.filter((t) => !html.includes(t))).toEqual([]);
  });
  it("in the page itself: the Instruct box is drawn only with the flag", async () => {
    const box = (p: Awaited<ReturnType<typeof openPage>>) => p.document.querySelectorAll("textarea").filter((t) => t.getAttribute("data-au") === "instruct");
    const off = await openPage(await serveDoc(), { guide: false });
    expect(box(off)).toEqual([]);
    expect(off.document.querySelectorAll(".au-ins")).toEqual([]);
    const on = await openPage(await serveDoc(undefined, { reply: () => "[]" }), { guide: false });
    expect(box(on)).toHaveLength(1);
    expect(on.button("Preview", on.document.querySelector(".au-ins")!)).toBeDefined();
  });
});
