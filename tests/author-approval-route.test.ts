// Review of wave F, 3 (mutant m15: the server never passed `approval` and no test noticed). Approving from the author
// page goes through the real server route and writes who and when: the server names the approver, never the page.
import { describe, it, expect, afterAll } from "vitest";
import { approver, gitUserName } from "../src/approval.js";
import { AUTHOR_HEADER, META_AUTHOR, META_BASE } from "../src/brand.js";
import { parseDoc } from "../src/parse.js";
import { call, closeAll, meta, serveDoc } from "./guide-page.js";

afterAll(closeAll);
const DOC = `---
title: Holds
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a audience=po,eng,vis depth=summary status=pending}
A seat hold lasts ten minutes.
:::

:::risk{id=r1 section=a audience=po,eng,vis depth=summary status=pending}
Holds may expire early.
:::
`;
const rec = (src: string, id: string) => { const p = parseDoc(src, "d.md"); expect(p.errors).toEqual([]); return p.doc.records.find((r) => r.id === id)!; };

describe("POST /author/edit set status=approved", () => {
  it("review 3: approving from the author page, through the real server route, writes who and when", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const post = (body: unknown) => call(s.port, "POST", "/author/edit", body, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    const who = approver(undefined, process.env, () => gitUserName(s.dir));
    expect(who).not.toBe("");
    // The page cannot name the approver: what it sends beside the status is not what is written.
    const r = await post({ op: "set", args: { id: "c1", key: "status", value: "approved" }, base: meta(html, META_BASE) });
    expect([r.status, r.json().written]).toEqual([200, true]);
    const c1 = rec(s.read(), "c1");
    expect(c1.status).toBe("approved");
    expect(c1.extra.approved_by).toBe(who);
    expect(c1.extra.approved_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The preview shows the same line the write makes; another key writes no stamp.
    const dry = await post({ op: "set", args: { id: "r1", key: "status", value: "approved" }, dry: true });
    expect(dry.json().diff).toContain("approved_by=");
    const depth = await post({ op: "set", args: { id: "r1", key: "depth", value: "detail" }, base: r.json().base });
    expect(depth.status).toBe(200);
    expect(rec(s.read(), "r1").extra).toEqual({});
  });
});

describe("POST /author/edit includeTemplates", () => {
  const TPL = `---\ntitle: T\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=t1 section=a status=pending template=1}\nReplace: a claim.\n:::\n`;
  const setup = async () => {
    const s = await serveDoc(TPL);
    const html = (await call(s.port, "GET", "/")).text;
    const post = (body: Record<string, unknown>) => call(s.port, "POST", "/author/edit", { base: meta(html, META_BASE), ...body }, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    return { s, post };
  };
  const OP = { op: "set", args: { id: "t1", key: "status", value: "approved" } };
  it("the Approve click (flag present) approves a placeholder; no flag is refused; an instruct replay is refused", async () => {
    const { s, post } = await setup();
    const none = await post(OP);
    expect(none.status).toBe(422);
    expect(rec(s.read(), "t1").status).toBe("pending");
    const replay = await post({ ...OP, includeTemplates: true, instruct: true });
    expect(replay.status).toBe(422);
    expect(rec(s.read(), "t1").status).toBe("pending");
    const click = await post({ ...OP, includeTemplates: true });
    expect([click.status, click.json().written]).toEqual([200, true]);
    expect(rec(s.read(), "t1").status).toBe("approved");
  });
});

describe("author routes refuse entity-encoded status", () => {
  const TPL = `---\ntitle: T\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=pending}\nOne.\n:::\n\n:::claim{id=t1 section=a status=pending template=1}\nReplace: a claim.\n:::\n`;
  const VALUES = ["&#97;pproved", "&#x61;pproved", "approve&#100;", "&amp;", "Approved", "appr\\oved"];
  it("/author/edit, /author/batch and the instruct dry run write nothing for any of them", async () => {
    let reply = "[]";
    const s = await serveDoc(TPL, { reply: () => reply });
    const html = (await call(s.port, "GET", "/")).text;
    const hdr = { [AUTHOR_HEADER]: meta(html, META_AUTHOR) };
    const base = meta(html, META_BASE);
    for (const v of VALUES) {
      for (const id of ["c1", "t1"]) {
        const op = { op: "set", args: { id, key: "status", value: v } };
        expect((await call(s.port, "POST", "/author/edit", { ...op, base, includeTemplates: true }, hdr)).status, v).toBe(422);
        expect((await call(s.port, "POST", "/author/batch", { ops: [op], base }, hdr)).status, v).toBe(422);
        reply = JSON.stringify([op]);
        const ins = await call(s.port, "POST", "/author/instruct", { text: "approve it", base }, hdr);
        expect(ins.status, v).toBe(422);
      }
      expect(s.read()).toBe(TPL);
    }
  });
});

describe("an instruct plan and its replay never approve or keep an approval (re-review)", () => {
  const DOC = `---\ntitle: T\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=approved approved_by="Blake" approved_on=2026-12-01}\nA seat hold lasts ten minutes.\n:::\n\n:::claim{id=c2 section=a}\nNo status written.\n:::\n\n:::risk{id=r1 section=a status=pending}\nHolds may expire early.\n:::\n`;
  const set = (id: string, key: string, value: string, more: Record<string, string> = {}) => ({ op: "set", args: { id, key, value, ...more } });
  const CASES: Record<string, unknown[]> = {
    A1: [set("c1", "text", "NINETY days."), set("c1", "status", "approved")],
    A2: [set("c1", "text", "NINETY days.", { "keep-status": "1" })],
    A5: [set("c2", "text", "Model text."), set("c2", "status", "approved")],
    A7: [set("c1", "status", "draft"), set("c1", "text", "Model text."), set("c1", "status", "approved")],
    B1: [set("c1", "text", "NINETY days."), set("c1", "status", "&#97;pproved")],
    B2: [set("r1", "approved_by", "Mallory")],
  };
  const open = async (reply: () => string) => {
    const s = await serveDoc(DOC, { reply });
    const html = (await call(s.port, "GET", "/")).text;
    const hdr = { [AUTHOR_HEADER]: meta(html, META_AUTHOR) };
    return { s, hdr, base: meta(html, META_BASE) };
  };
  for (const [name, ops] of Object.entries(CASES)) {
    it(`${name}: the instruct plan is refused, and replaying each op through /author/edit with instruct:true writes nothing`, async () => {
      let reply = JSON.stringify(ops);
      const { s, hdr, base } = await open(() => reply);
      const plan = await call(s.port, "POST", "/author/instruct", { text: "do it", base }, hdr);
      expect(plan.status, name).toBe(422);
      let b = base;
      for (const o of ops as { op: string; args: Record<string, string> }[]) {
        const r = await call(s.port, "POST", "/author/edit", { ...o, base: b, instruct: true }, hdr);
        if (r.status === 200) b = r.json().base;
      }
      // Whatever replays succeeded, no record is approved or stamped by this, and no approved record changed under its stamp.
      const after = s.doc();
      const c1 = after.records.find((r) => r.id === "c1")!;
      if (c1.status === "approved") expect([c1.body, c1.extra.approved_by]).toEqual(["A seat hold lasts ten minutes.", "Blake"]);
      for (const id of ["c2", "r1"]) expect(after.records.find((r) => r.id === id)!.extra.approved_by, `${name} ${id}`).toBeUndefined();
      expect(after.records.find((r) => r.id === "r1")!.status).toBe("pending");
    });
  }
  it("keep-status with instruct:true is refused on /author/edit; a person's keep-status still works", async () => {
    const { s, hdr, base } = await open(() => "[]");
    const op = set("c1", "text", "Typo fixed.", { "keep-status": "1" });
    const r = await call(s.port, "POST", "/author/edit", { ...op, base, instruct: true }, hdr);
    expect(r.status).toBe(422);
    expect(s.read()).toBe(DOC);
    const human = await call(s.port, "POST", "/author/edit", { ...op, base }, hdr);
    expect(human.status).toBe(200);
    expect(s.doc().records.find((x) => x.id === "c1")!.status).toBe("approved");
  });
  it("/author/batch refuses keep-status and an approval of an approved record's rewrite", async () => {
    const { s, hdr, base } = await open(() => "[]");
    for (const ops of [CASES.A2, CASES.A1, CASES.B1]) {
      const r = await call(s.port, "POST", "/author/batch", { ops, base }, hdr);
      expect([400, 422]).toContain(r.status);
      expect(s.read()).toBe(DOC);
    }
  });
  it("a doc that does not parse after the edit is a refusal, not a pass (leak check fails closed)", async () => {
    const { approvalLeak } = await import("../src/approval-leak.js");
    expect(approvalLeak(DOC, `${DOC}\n:::claim{id=x\n`, "d.md")).toMatch(/errors|parse/);
    expect(approvalLeak(`${DOC}\n:::claim{id=x\n`, DOC, "d.md")).toMatch(/errors|parse/);
  });
  it("the instruct dry run and the replayed file are byte-identical for a chain", async () => {
    const ops = [set("r1", "text", "Holds may expire early, a lot."), set("r1", "depth", "detail"), set("c1", "depth", "detail")];
    const { s, hdr, base } = await open(() => JSON.stringify(ops));
    const plan = await call(s.port, "POST", "/author/instruct", { text: "do it", base }, hdr);
    expect(plan.status).toBe(200);
    const { previewChange } = await import("../src/edit.js");
    const before = s.read();
    let b = base;
    for (const o of ops) {
      const r = await call(s.port, "POST", "/author/edit", { ...o, base: b, instruct: true }, hdr);
      expect(r.status, JSON.stringify(r.json())).toBe(200);
      b = r.json().base;
    }
    const noNotes = plan.json().diff.split("\n").filter((l: string) => !/^[a-z0-9-]+: /i.test(l)).join("\n");
    expect(previewChange(before, s.read()).trim()).toBe(noNotes.trim());
  });
});
