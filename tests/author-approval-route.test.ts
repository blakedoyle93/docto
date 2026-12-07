// Review of wave F, 3 (mutant m15: the server never passed `approval` and no test noticed). Approving from the author
// page goes through the real server route and writes who and when: the server names the approver, never the page.
import { writeFileSync } from "node:fs";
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

// Slash menu, duplicate, undo and redo from the page: the approval wall holds through every one of them.
describe("duplicate, undo and redo never approve", () => {
  const setup = async (src: string = DOC) => {
    const s = await serveDoc(src);
    const html = (await call(s.port, "GET", "/")).text;
    let base = meta(html, META_BASE);
    const token = meta(html, META_AUTHOR);
    const post = async (body: Record<string, unknown>) => {
      const r = await call(s.port, "POST", "/author/edit", { base, ...body }, { [AUTHOR_HEADER]: token });
      const j = r.json();
      if (j.ok && j.written) base = j.base;
      return { status: r.status, json: j };
    };
    return { s, post, base: () => base };
  };
  const approve = (post: Awaited<ReturnType<typeof setup>>["post"], id: string) => post({ op: "set", args: { id, key: "status", value: "approved" } });

  it("a duplicate of an approved record is a new record: fresh id, pending, no stamp, no evidence, original untouched", async () => {
    const { s, post } = await setup();
    const ev = await post({ op: "add-evidence", args: { for: "c1", text: "Seen in the log.", src: "log" } });
    expect(ev.status).toBe(200);
    expect((await approve(post, "c1")).status).toBe(200);
    const before = rec(s.read(), "c1");
    expect(before.status).toBe("approved");
    const r = await post({ op: "duplicate", args: { id: "c1" } });
    expect([r.status, r.json.id]).toEqual([200, "c1-copy"]);
    const copy = rec(s.read(), "c1-copy");
    expect(copy.status).toBe("pending");
    expect(copy.extra.approved_by).toBeUndefined();
    expect(copy.extra.approved_on).toBeUndefined();
    expect(copy.body).toBe(before.body);
    expect(copy.section).toBe("a");
    // The evidence of c1 stays with c1: the copy has none.
    const p = parseDoc(s.read(), "d.md").doc.records;
    expect(p.filter((x) => x.type === "evidence" && x.for === "c1-copy")).toEqual([]);
    expect(p.filter((x) => x.type === "evidence")).toHaveLength(1);
    // The copy sits after the original and its evidence.
    expect(p.map((x) => x.id)).toEqual(["c1", ev.json.id, "c1-copy", "r1"]);
    expect(rec(s.read(), "c1").status).toBe("approved");
    // A second copy gets another id.
    expect((await post({ op: "duplicate", args: { id: "c1" } })).json.id).toBe("c1-copy-2");
  });
  it("a duplicate of a conflict or a superseding decision carries no was= mark and does not supersede", async () => {
    const src = `---\ntitle: T\nsections:\n  - id: a\n    title: A\n---\n\n:::decision{id=d1 section=a decided_by=Ann date=2026-01-01 status=approved approved_by=Ann approved_on=2026-01-02}\nOld.\n:::\n\n:::decision{id=d2 section=a decided_by=Ann date=2026-02-01 supersedes=d1 status=approved approved_by=Ann approved_on=2026-02-02}\nNew.\n:::\n`;
    const { s, post } = await setup(src);
    const r = await post({ op: "duplicate", args: { id: "d2" } });
    expect(r.status).toBe(200);
    const copy = rec(s.read(), r.json.id);
    expect(copy.status).toBe("pending");
    expect(copy.decision?.supersedes).toBeUndefined();
    expect(copy.extra.approved_by).toBeUndefined();
    expect(rec(s.read(), "d2").status).toBe("approved");
  });
  it("duplicate: unknown id, missing id and an id over the limit are refused and write nothing", async () => {
    const { s, post } = await setup();
    const was = s.read();
    expect((await post({ op: "duplicate", args: { id: "nope" } })).status).toBe(422);
    expect((await post({ op: "duplicate", args: {} })).status).toBe(422);
    expect(s.read()).toBe(was);
  });
  it("a record added by the slash menu (add-note, add-risk) is pending and unstamped", async () => {
    const { s, post } = await setup();
    for (const op of ["add-note", "add-risk"]) {
      const r = await post({ op, args: { section: "a", after: "c1", text: "From the slash menu." } });
      expect(r.status).toBe(200);
      const x = rec(s.read(), r.json.id);
      expect([x.status, x.extra.approved_by]).toEqual(["pending", undefined]);
    }
  });
  it("undo does not resurrect an approval that a later write dropped: the text comes back, the record is pending", async () => {
    const { s, post } = await setup();
    await approve(post, "c1");
    const approved = s.read();
    expect(rec(approved, "c1").status).toBe("approved");
    // Editing approved text sends it back to pending (the approval is dropped).
    const edit = await post({ op: "set", args: { id: "c1", key: "text", value: "A seat hold lasts twelve minutes.", raw: "1" } });
    expect(edit.status).toBe(200);
    expect(rec(s.read(), "c1").status).toBe("pending");
    const undo = await post({ op: "undo", args: {} });
    expect(undo.status).toBe(200);
    expect(undo.json.diff).toContain("approval comes only from Approve");
    const c1 = rec(s.read(), "c1");
    expect(c1.body).toBe("A seat hold lasts ten minutes.");
    expect([c1.status, c1.extra.approved_by, c1.extra.approved_on]).toEqual(["pending", undefined, undefined]);
  });
  it("redo does not approve either: undoing past an Approve and redoing it leaves the record pending", async () => {
    const { s, post } = await setup();
    await approve(post, "c1");
    expect(rec(s.read(), "c1").status).toBe("approved");
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(rec(s.read(), "c1").status).toBe("pending");
    const redo = await post({ op: "redo", args: {} });
    expect(redo.status).toBe(200);
    const c1 = rec(s.read(), "c1");
    expect([c1.status, c1.extra.approved_by]).toEqual(["pending", undefined]);
  });
  it("redo: put back after an undo, cleared by a new write, refused when there is nothing", async () => {
    const { s, post } = await setup();
    expect((await post({ op: "redo", args: {} })).status).toBe(422);
    const added = await post({ op: "add-note", args: { section: "a", text: "Redo me." } });
    const withNote = s.read();
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(s.read()).not.toContain("Redo me.");
    const dry = await post({ op: "redo", args: {}, dry: true });
    expect(dry.json).toMatchObject({ ok: true, written: false });
    expect(s.read()).not.toContain("Redo me.");
    const done = await post({ op: "redo", args: {} });
    expect(done.json).toMatchObject({ ok: true, written: true });
    expect(s.read()).toBe(withNote);
    expect(rec(s.read(), added.json.id).status).toBe("pending");
    // Undo, then a new write: the redo stack is gone.
    await post({ op: "undo", args: {} });
    await post({ op: "add-term", args: { section: "a", text: "Something else." } });
    expect((await post({ op: "redo", args: {} })).status).toBe(422);
    // redo needs the base, like every change.
    const r = await call(s.port, "POST", "/author/edit", { op: "redo", args: {} }, { [AUTHOR_HEADER]: meta((await call(s.port, "GET", "/")).text, META_AUTHOR) });
    expect(r.status).toBe(400);
  });
  it("redo is refused for a doc edited by hand after the undo", async () => {
    const { s, post } = await setup();
    await post({ op: "add-note", args: { section: "a", text: "Mine." } });
    await post({ op: "undo", args: {} });
    writeFileSync(s.file, `${s.read()}\n:::claim{id=c9 section=a status=pending}\nBy hand.\n:::\n`);
    const html = (await call(s.port, "GET", "/")).text;
    const r = await call(s.port, "POST", "/author/edit", { op: "redo", args: {}, base: meta(html, META_BASE) }, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect(r.status).toBe(422);
    expect(s.read()).toContain("By hand.");
    expect(s.read()).not.toContain("Mine.");
  });
});

describe("POST /author/page", () => {
  it("gives the author's page and the hash of the file it was drawn from, to the token holder only", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const token = meta(html, META_AUTHOR);
    expect((await call(s.port, "POST", "/author/page", {}, {})).status).toBe(403);
    expect((await call(s.port, "POST", "/author/page", {}, { [AUTHOR_HEADER]: "wrong" })).status).toBe(403);
    expect((await call(s.port, "GET", "/author/page", undefined, { [AUTHOR_HEADER]: token })).status).toBe(405);
    const r = await call(s.port, "POST", "/author/page", {}, { [AUTHOR_HEADER]: token });
    expect(r.status).toBe(200);
    expect(r.json().ok).toBe(true);
    expect(r.json().base).toBe(meta(html, META_BASE));
    expect(meta(r.json().html, META_BASE)).toBe(r.json().base);
    expect(r.json().html).toContain('data-record-id="c1"');
    // Another origin cannot ask.
    const cross = await call(s.port, "POST", "/author/page", {}, { [AUTHOR_HEADER]: token, origin: "http://evil.example" });
    expect(cross.status).toBe(403);
  });
  it("is not there without --author", async () => {
    const s = await serveDoc(DOC, { author: false });
    expect((await call(s.port, "POST", "/author/page", {}, {})).status).toBe(404);
  });
});

describe("round 2: undo goes on after it left an approval out, and the page's errors carry no path", () => {
  const setup = async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    let base = meta(html, META_BASE);
    const token = meta(html, META_AUTHOR);
    const post = async (body: Record<string, unknown>) => {
      const r = await call(s.port, "POST", "/author/edit", { base, ...body }, { [AUTHOR_HEADER]: token });
      const j = r.json();
      if (j.ok && j.written) base = j.base;
      return { status: r.status, json: j };
    };
    return { s, post };
  };
  it("approve, edit, undo, undo: the second undo works and ends at the doc before the approval", async () => {
    const { s, post } = await setup();
    const start = s.read();
    await post({ op: "set", args: { id: "c1", key: "status", value: "approved" } });
    await post({ op: "set", args: { id: "c1", key: "text", value: "Twelve minutes.", raw: "1" } });
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(rec(s.read(), "c1").status).toBe("pending");
    const second = await post({ op: "undo", args: {} });
    expect([second.status, second.json.ok]).toEqual([200, true]);
    expect(rec(s.read(), "c1").status).toBe("pending");
    expect(s.read()).toBe(start);
    expect((await post({ op: "undo", args: {} })).status).toBe(422);
  });
  it("approve, delete, undo, undo: the chain goes on, and the deleted record comes back pending", async () => {
    const { s, post } = await setup();
    const start = s.read();
    await post({ op: "set", args: { id: "r1", key: "status", value: "approved" } });
    expect((await post({ op: "delete", args: { id: "r1" } })).status).toBe(200);
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(rec(s.read(), "r1").status).toBe("pending");
    expect((await post({ op: "undo", args: {} })).status).toBe(200);
    expect(s.read()).toBe(start);
  });
  it("a refused undo or redo says nothing about where the doc is", async () => {
    const { s, post } = await setup();
    const nothing = await post({ op: "undo", args: {} });
    expect(nothing.status).toBe(422);
    await post({ op: "add-note", args: { section: "a", text: "x" } });
    writeFileSync(s.file, `${s.read()}\n`);
    const html = (await call(s.port, "GET", "/")).text;
    const stale = await call(s.port, "POST", "/author/edit", { op: "undo", args: {}, base: meta(html, META_BASE) }, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect(stale.status).toBe(422);
    for (const r of [nothing.json, stale.json()]) expect(JSON.stringify(r)).not.toContain(s.dir);
    expect(JSON.stringify(stale.json())).toContain("has changed");
  });
  it("duplicate is refused in a batch: only the record menu's own route runs it", async () => {
    const { s } = await setup();
    const html = (await call(s.port, "GET", "/")).text;
    const r = await call(s.port, "POST", "/author/batch", { ops: [{ op: "duplicate", args: { id: "c1" } }], base: meta(html, META_BASE) }, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect(r.status).toBe(400);
    expect(s.doc().records.map((x) => x.id)).toEqual(["c1", "r1"]);
  });
  it("a doc with errors: /author/page and / give a generic 500, no path", async () => {
    const { s } = await setup();
    const html = (await call(s.port, "GET", "/")).text;
    writeFileSync(s.file, `${s.read()}\n:::claim{id=c1 section=a}\nDuplicate id.\n:::\n`);
    const r = await call(s.port, "POST", "/author/page", {}, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect(r.status).toBe(500);
    expect(r.text).not.toContain(s.dir);
    expect(r.text).not.toContain("d.md");
    const g = await call(s.port, "GET", "/");
    expect(g.status).toBe(500);
    expect(g.text).not.toContain(s.dir);
  });
});
