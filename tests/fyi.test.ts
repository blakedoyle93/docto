// "Needs action" flag: a comment can be FYI, a remark that is never "open". Optional `fyi: true` on a review; a file
// without it is a comment that needs action, as before. It touches no status and can approve nothing.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { patchReview, readReview, type Review } from "../src/reviews.js";
import { validatePatch, validateRequest } from "../src/server.js";
import { planImport } from "../src/reviews-import.js";
import { parseDoc } from "../src/parse.js";
import { DOC, comment, folder, put, raw, serve } from "./review-fixtures.js";

const A = "ask-20261206T100001-aaaa01";
const IDS = new Set(["c-window", "ch"]);

describe("fyi: reading a review file", () => {
  it("an old file with no fyi reads as it did: no fyi field", () => {
    const r = readReview(raw(A), A) as Review;
    expect(r.fyi).toBeUndefined();
  });
  it("fyi true is kept; a value that is not true or false makes the file unreadable", () => {
    expect((readReview(raw(A, { fyi: true }), A) as Review).fyi).toBe(true);
    expect(readReview(raw(A, { fyi: "yes" }), A)).toBe("fyi is not true or false");
    expect(readReview(raw(A, { fyi: 1 }), A)).toBe("fyi is not true or false");
  });
});

describe("fyi: validating a new comment", () => {
  const ok = (extra: Record<string, unknown>, ids = IDS) => validateRequest({ ...comment("c-window", "Noted."), ...extra }, ids);
  it("boolean only: true is kept, false is dropped, anything else is refused", () => {
    expect(ok({ fyi: true })).toMatchObject({ ok: true, value: { fyi: true } });
    const f = ok({ fyi: false });
    expect(f.ok && "fyi" in f.value).toBe(false);
    for (const bad of ["true", 1, null, [], {}]) expect(ok({ fyi: bad })).toEqual({ ok: false, error: "fyi must be true or false" });
  });
  it("only a comment can be FYI", () => {
    expect(validateRequest({ ...comment("c-window", "Why?"), kind: "clarify", fyi: true }, IDS)).toEqual({ ok: false, error: "fyi is only for comments" });
  });
  it("no fyi in the body means none in the value (needs action)", () => {
    const f = ok({});
    expect(f.ok && "fyi" in f.value).toBe(false);
  });
});

describe("fyi: changing it on a saved comment", () => {
  it("the patch takes a boolean only and nothing else with it", () => {
    expect(validatePatch({ fyi: true })).toEqual({ ok: true, value: { fyi: true } });
    expect(validatePatch({ fyi: false })).toEqual({ ok: true, value: { fyi: false } });
    expect(validatePatch({ fyi: "no" })).toEqual({ ok: false, error: "fyi must be true or false" });
  });
  it("flipping it changes only fyi: status and approval stay as they were", () => {
    const cur = readReview(raw(A, { status: "resolved" }), A) as Review;
    const on = patchReview(cur, { fyi: true });
    expect(on.ok && on.review).toMatchObject({ fyi: true, status: "resolved" });
    const off = patchReview((on as { review: Review }).review, { fyi: false });
    expect(off.ok && "fyi" in off.review).toBe(false);
    expect(off.ok && off.review.status).toBe("resolved");
  });
  it("an ask (not a comment) cannot be made FYI", () => {
    const cur = readReview(raw(A, { kind: "clarify" }), A) as Review;
    expect(patchReview(cur, { fyi: true })).toEqual({ ok: false, error: "fyi is only for comments" });
  });
});

describe("fyi: over the server", () => {
  it("POST keeps fyi on the file, GET gives it back, PATCH flips it, a bad value is a 400", async () => {
    const dir = folder(["one.md"]);
    const { call } = await serve(join(dir, "one.md"));
    const made = await call("POST", "/reviews", { ...comment("c-window", "Just noting."), fyi: true });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ fyi: true, status: "pending" });
    const file = join(dir, "reviews", `${made.json.id}.json`);
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).fyi).toBe(true);
    expect((await call("GET", "/reviews")).json.reviews[0].fyi).toBe(true);
    expect((await call("POST", "/reviews", { ...comment("c-window", "x"), fyi: "yes" })).status).toBe(400);
    const flip = await call("PATCH", `/reviews/${made.json.id}`, { fyi: false });
    expect(flip.status).toBe(200);
    expect(flip.json.fyi).toBeUndefined();
    expect(flip.json.status).toBe("pending");
    expect("fyi" in JSON.parse(readFileSync(file, "utf8"))).toBe(false);
    const bad = await call("PATCH", `/reviews/${made.json.id}`, { fyi: 3 });
    expect(bad.status).toBe(400);
  });
  it("a comment with no fyi is saved as before, with no fyi key", async () => {
    const dir = folder(["one.md"]);
    const { call } = await serve(join(dir, "one.md"));
    const made = await call("POST", "/reviews", comment("c-window", "Please check."));
    expect("fyi" in made.json).toBe(false);
  });
  it("a file already in the folder without fyi still lists, and one with a bad fyi is counted unreadable, not drawn", async () => {
    const dir = folder(["one.md"]);
    put(dir, `${A}.json`, raw(A));
    put(dir, "ask-20261206T100002-aaaa02.json", raw("ask-20261206T100002-aaaa02", { fyi: "x" }));
    const { call } = await serve(join(dir, "one.md"));
    const got = (await call("GET", "/reviews")).json;
    expect(got.reviews.map((r: Review) => r.id)).toEqual([A]);
    expect(got.unreadable).toBe(1);
  });
});

describe("fyi: the comments file", () => {
  const file = (reviews: unknown[]) => ({ format: "docto-reviews", version: 1, doc: "one.md", reviews });
  it("import keeps fyi, refuses a bad value, and never sets a status", () => {
    const dir = folder(["one.md"]);
    const base = comment("c-window", "Noted.");
    const good = planImport(parseDoc(DOC("one.md"), "one.md").doc, join(dir, "one.md"), file([{ ...base, fyi: true }, { ...base, text: "Do this" }]), { force: true, from: "the file" });
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.fresh.map((r) => r.fyi)).toEqual([true, undefined]);
      expect(good.fresh.every((r) => r.status === "pending")).toBe(true);
    }
    const bad = planImport(parseDoc(DOC("one.md"), "one.md").doc, join(dir, "one.md"), file([{ ...base, fyi: "yes" }]), { force: true, from: "the file" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" ")).toContain("fyi must be true or false");
  });
});
