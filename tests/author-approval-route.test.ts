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
