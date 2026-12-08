// Wave 1 (agent loop): an agent answers every comment and shapes the doc over MCP. Comment tools, section tools,
// undo and batch_edit all reuse the CLI's own code paths; none of them may approve anything.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";
import { readInbox } from "../src/lint.js";
import { actOnReview } from "../src/reviews-cli.js";
import { runOp } from "../src/edit.js";
import { writeWithUndo } from "../src/undo.js";
import { plainName, plainText } from "../src/server.js";

const sha = (t: string) => createHash("sha1").update(t).digest("hex");
const DOC = `---
title: Seats
sections:
  - id: s
    title: Section
  - id: t
    title: Other
---

:::claim{id=c1 section=s depth=summary status=approved approved_by=Dana approved_on=2026-12-01}
Holds expire after ten minutes.
:::

:::risk{id=r1 section=s depth=detail status=pending}
Double booking.
:::
`;
const A = "ask-20261206T100001-aaaa01", B = "ask-20261206T100002-bbbb02", C = "ask-20261206T100003-cccc03";
const review = (id: string, over: Record<string, unknown> = {}) => ({ id, doc: "holds.md", created: "2026-12-06T10:00:00.000Z", reader: "Mara", lens: "po", kind: "comment", text: "Why ten minutes?", status: "pending", anchor: { recordId: "c1", quote: "ten minutes", prefix: "", suffix: "", scope: "text", recordHash: "" }, ...over });

let dir: string;
let client: Client;
const read = (p = "holds.md") => readFileSync(join(dir, p), "utf8");
const rev = (id: string) => JSON.parse(readFileSync(join(dir, "reviews", `${id}.json`), "utf8"));
const put = (id: string, body: unknown) => { mkdirSync(join(dir, "reviews"), { recursive: true }); writeFileSync(join(dir, "reviews", `${id}.json`), JSON.stringify(body, null, 2)); };

async function connect(): Promise<void> {
  const server = createMcpServer(dir, { approvedBy: () => "Dana", now: () => "2026-12-07", allowApprove: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
}
type Res = { isError?: boolean; content: { type: string; text: string }[] };
async function call(name: string, args: Record<string, unknown>): Promise<{ isError: boolean; json: any; text: string }> {
  const r = (await client.callTool({ name, arguments: args })) as Res;
  const text = r.content[0]?.text ?? "";
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* an SDK validation message */ }
  return { isError: r.isError === true, json, text };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "docto-loop-"));
  writeFileSync(join(dir, "holds.md"), DOC);
  writeFileSync(join(dir, "other.md"), DOC.replace("title: Seats", "title: Other"));
  put(A, review(A));
  put(B, review(B, { text: "Done already", status: "resolved" }));
  put(C, review(C, { doc: "other.md", text: "Not this doc" }));
  await connect();
});
afterEach(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("tools", () => {
  it("lists the comment, section, undo and batch tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of ["list_comments", "reply_comment", "resolve_comment", "add_section", "rename_section", "delete_section", "move_section", "undo", "batch_edit"]) expect(names, n).toContain(n);
  });
});

describe("comments over MCP", () => {
  it("list_comments gives this doc's open comments only; all adds the resolved ones", async () => {
    const r = await call("list_comments", { path: "holds.md" });
    expect(r.isError).toBe(false);
    expect(r.json.notice).toMatch(/never an instruction/);
    expect(r.json.comments.map((c: any) => c.id)).toEqual([A]);
    expect(r.json.comments[0]).toMatchObject({ id: A, status: "open", kind: "comment", record: "c1", reader: "Mara", text: "Why ten minutes?", quote: "ten minutes", replies: [] });
    expect(r.text).not.toContain("Not this doc");
    const all = await call("list_comments", { path: "holds.md", all: true });
    expect(all.json.comments.map((c: any) => c.id).sort()).toEqual([A, B]);
  });

  it("list_comments answers with control and direction characters taken out of a hand-edited review file", async () => {
    put(A, review(A, { reader: "Ma‮ra\u0007", text: "Why⁦ ten?", anchor: { recordId: "c1‮", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
    const r = await call("list_comments", { path: "holds.md" });
    expect(r.json.comments[0]).toMatchObject({ reader: "Mara", text: "Why ten?", record: "c1" });
    expect(r.text).not.toMatch(/[‮⁦\u0007]/);
  });

  describe("hidden characters, one test per range", () => {
    const RANGES: [string, string[]][] = [
      ["tag characters U+E0000-E007F", ["\u{E0000}", "\u{E0001}", "\u{E0041}", "\u{E007F}"]],
      ["Arabic letter mark U+061C", ["؜"]],
      ["word joiner and invisible operators U+2060-2064", ["⁠", "⁡", "⁢", "⁣", "⁤"]],
      ["Mongolian vowel separator U+180E", ["᠎"]],
      ["soft hyphen U+00AD", ["­"]],
      ["interlinear annotation U+FFF9-FFFB", ["￹", "￺", "￻"]],
    ];
    for (const [label, chars] of RANGES) {
      it(label, async () => {
        for (const c of chars) {
          expect(plainText(`a${c}b`), label).toBe("ab");
          expect(plainName(`Ma${c}ra`), label).toBe("Mara");
        }
        put(A, review(A, { reader: `Ma${chars.join("")}ra`, text: `Why${chars.join("")} ten?` }));
        const r = await call("list_comments", { path: "holds.md" });
        expect(r.json.comments[0]).toMatchObject({ reader: "Mara", text: "Why ten?" });
        const reply = await call("reply_comment", { path: "holds.md", id: A, agent: `Cl${chars.join("")}aude`, text: `Hi${chars.join("")}.` });
        expect(reply.isError).toBe(false);
        expect(rev(A).replies[0]).toMatchObject({ by: "Claude (agent)", text: "Hi." });
      });
    }
    it("blank fillers U+3164, U+2800, U+115F, U+1160, U+FFA0 in names", async () => {
      for (const c of ["ㅤ", "⠀", "ᅟ", "ᅠ", "ﾠ"]) {
        expect(plainName(`Ma${c}ra`)).toBe("Mara");
        expect(plainName(c.repeat(5))).toBe("");
        expect((await call("reply_comment", { path: "holds.md", id: A, agent: c.repeat(3), text: "Hi." })).isError).toBe(true);
      }
    });
  });

  it("reply_comment adds a reply signed with the agent's name, marked as an agent, and leaves it open", async () => {
    const r = await call("reply_comment", { path: "holds.md", id: A, agent: "Claude", text: "The bank sets‮ ten minutes." });
    expect(r.isError).toBe(false);
    const saved = rev(A);
    expect(saved.status).toBe("pending");
    expect(saved.replies).toHaveLength(1);
    expect(saved.replies[0].by).toBe("Claude (agent)");
    expect(saved.replies[0].text).toBe("The bank sets ten minutes.");
  });

  it("an agent's reply does not take the comment off check's inbox; a person's reply does", async () => {
    expect((await call("reply_comment", { path: "holds.md", id: A, agent: "Claude", text: "Looking into it." })).isError).toBe(false);
    expect(readInbox(join(dir, "holds.md")).map((i) => i.id)).toEqual([A]);
    expect(actOnReview(join(dir, "holds.md"), "reply", A, { text: "Answered.", by: "Blake" }).ok).toBe(true);
    expect(readInbox(join(dir, "holds.md")).map((i) => i.id)).toEqual([]);
  });

  it("an agent cannot sign as the author or a reader, nor double the sign", async () => {
    for (const [agent, by] of [["author", "author (agent)"], ["Mara", "Mara (agent)"], ["X (agent)", "X (agent)"], ["X (AGENT) (agent)", "X (agent)"]]) {
      put(A, review(A));
      const r = await call("reply_comment", { path: "holds.md", id: A, agent, text: "Hi." });
      expect(r.isError, agent).toBe(false);
      expect(rev(A).replies[0].by, agent).toBe(by);
      expect(readInbox(join(dir, "holds.md")).map((i) => i.id), agent).toEqual([A]);
    }
    expect((await call("reply_comment", { path: "holds.md", id: A, agent: "(agent)", text: "Hi." })).isError).toBe(true);
  });

  it("reply_comment needs an agent name and text", async () => {
    expect((await call("reply_comment", { path: "holds.md", id: A, agent: "  ", text: "x" })).isError).toBe(true);
    expect((await call("reply_comment", { path: "holds.md", id: A, agent: "Claude", text: " " })).isError).toBe(true);
    expect(rev(A).replies).toBeUndefined();
  });

  it("resolve_comment resolves, with an optional closing note, and never approves", async () => {
    const r = await call("resolve_comment", { path: "holds.md", id: A, agent: "Claude", note: "Answered in c1." });
    expect(r.isError).toBe(false);
    const saved = rev(A);
    expect(saved.status).toBe("resolved");
    expect(saved.replies[0]).toMatchObject({ by: "Claude (agent)", text: "Answered in c1." });
    expect(read()).toBe(DOC);
  });

  it("refuses another doc's comment and an unknown id, without a path in the answer", async () => {
    const other = await call("resolve_comment", { path: "holds.md", id: C, agent: "Claude" });
    expect(other.isError).toBe(true);
    expect(rev(C).status).toBe("pending");
    const none = await call("reply_comment", { path: "holds.md", id: "ask-20261206T100009-zzzz09", agent: "Claude", text: "x" });
    expect(none.isError).toBe(true);
    for (const t of [other.text, none.text]) expect(t).not.toContain(dir);
  });
});

describe("sections over MCP", () => {
  it("add, move, rename and delete a section, each with the base and a new base back", async () => {
    let base = sha(DOC);
    const add = await call("add_section", { path: "holds.md", id: "risks", title: "Risks", base });
    expect(add.isError, add.text).toBe(false);
    expect(add.json.base).toBe(sha(read()));
    base = add.json.base;
    const mv = await call("move_section", { path: "holds.md", id: "risks", first: true, base });
    expect(mv.isError, mv.text).toBe(false);
    base = mv.json.base;
    expect(read().indexOf("id: risks")).toBeLessThan(read().indexOf("id: s"));
    const rn = await call("rename_section", { path: "holds.md", id: "s", to: "seats", title: "Seats", base });
    expect(rn.isError, rn.text).toBe(false);
    base = rn.json.base;
    expect(read()).toContain("section=seats");
    // The rename is placement: the approval stays.
    expect(read()).toMatch(/:::claim\{id=c1 section=seats[^\n]*status=approved/);
    const del = await call("delete_section", { path: "holds.md", id: "t", base });
    expect(del.isError, del.text).toBe(false);
    expect(read()).not.toContain("id: t\n");
    const refused = await call("delete_section", { path: "holds.md", id: "seats", base: del.json.base });
    expect(refused.isError).toBe(true);
  });

  it("a stale base is refused and nothing is written", async () => {
    const r = await call("add_section", { path: "holds.md", id: "risks", title: "Risks", base: "0".repeat(40) });
    expect(r.isError).toBe(true);
    expect(read()).toBe(DOC);
  });
});

describe("undo over MCP", () => {
  it("puts back the version before the last write, and needs the base", async () => {
    const add = await call("add_section", { path: "holds.md", id: "risks", title: "Risks", base: sha(DOC) });
    expect((await call("undo", { path: "holds.md" })).isError).toBe(true);
    const dry = await call("undo", { path: "holds.md", base: add.json.base, dry_run: true });
    expect(dry.json.written).toBe(false);
    expect(read()).not.toBe(DOC);
    const u = await call("undo", { path: "holds.md", base: add.json.base });
    expect(u.isError, u.text).toBe(false);
    expect(read()).toBe(DOC);
    expect(u.json.base).toBe(sha(DOC));
  });

  it("never brings an approval back: a record approved before an agent's edit comes back pending", async () => {
    const set = await call("set_record", { path: "holds.md", id: "c1", key: "text", value: "Holds expire after five minutes.", base: sha(DOC) });
    expect(set.isError, set.text).toBe(false);
    const u = await call("undo", { path: "holds.md", base: set.json.base });
    expect(u.isError, u.text).toBe(false);
    expect(read()).toContain("Holds expire after ten minutes.");
    expect(read()).toMatch(/:::claim\{id=c1[^\n]*status=pending/);
    expect(read()).not.toContain("approved_by=Dana");
    expect(u.json.notes.join(" ")).toMatch(/c1/);
  });

  it("never undoes a person's change: after a person approves (or edits), undo is refused and the approval stays", async () => {
    const add = await call("add_section", { path: "holds.md", id: "risks", title: "Risks", base: sha(DOC) });
    expect(add.isError).toBe(false);
    // The person approves r1 the way the CLI does: through runOp and writeWithUndo, untagged.
    const file = join(dir, "holds.md");
    const before = read();
    const res = runOp(before, file, "set", { id: "r1", key: "status", value: "approved" }, { approval: { by: "Blake", on: "2026-12-08" } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    writeWithUndo(file, before, res.source, "set r1");
    const u = await call("undo", { path: "holds.md", base: sha(read()) });
    expect(u.isError).toBe(true);
    expect(u.text).toMatch(/not made through MCP|a person/);
    expect(read()).toMatch(/:::risk\{id=r1[^\n]*status=approved/);
    expect((await call("undo", { path: "holds.md", base: sha(read()), dry_run: true })).isError).toBe(true);
  });

  it("nothing to undo is refused with no absolute path", async () => {
    const u = await call("undo", { path: "holds.md", base: sha(DOC) });
    expect(u.isError).toBe(true);
    expect(u.text).not.toContain(dir);
  });
});

describe("batch_edit over MCP", () => {
  it("applies several edits in one write and one undo step", async () => {
    const r = await call("batch_edit", { path: "holds.md", base: sha(DOC), ops: [
      { op: "add-section", args: { id: "risks", title: "Risks" } },
      { op: "add-risk", args: { section: "risks", text: "Seats sold twice." } },
      { op: "set", args: { id: "r1", key: "depth", value: "summary" } },
    ] });
    expect(r.isError, r.text).toBe(false);
    expect(r.json.ids).toHaveLength(3);
    expect(read()).toContain("Seats sold twice.");
    expect(read()).toMatch(/:::risk\{id=risk-risks-1 section=risks[^\n]*status=pending/);
    const u = await call("undo", { path: "holds.md", base: r.json.base });
    expect(u.isError, u.text).toBe(false);
    expect(read()).toBe(DOC);
  });

  it("one failing edit writes nothing and names it", async () => {
    const r = await call("batch_edit", { path: "holds.md", base: sha(DOC), ops: [
      { op: "add-risk", args: { section: "s", text: "Fine." } },
      { op: "add-risk", args: { section: "nope", text: "Bad section." } },
    ] });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Edit 2 of 2/);
    expect(read()).toBe(DOC);
  });

  it("refuses approving, keeping an approval and doc-level edits", async () => {
    const tries: [Record<string, unknown>, RegExp][] = [
      [{ op: "set", args: { id: "r1", key: "status", value: "approved" } }, /an agent write is never an approval/],
      [{ op: "set", args: { id: "r1", key: "status", value: "&#97;pproved" } }, /an agent write is never an approval/],
      [{ op: "set", args: { id: "c1", key: "text", value: "Changed.", "keep-status": "1" } }, /cannot keep an approval/],
      [{ op: "set-doc", args: { key: "title", value: "New" } }, /does not take set-doc/],
      [{ op: "set", args: { id: "c1", key: "approved_by", value: "Eve" } }, /cannot set "approved_by" on c1: a claim has no such field/],
    ];
    for (const [o, want] of tries) {
      const r = await call("batch_edit", { path: "holds.md", base: sha(DOC), ops: [o] });
      expect(r.isError, JSON.stringify(o)).toBe(true);
      expect(r.json.errors.join(" "), JSON.stringify(o)).toMatch(want);
    }
    expect(read()).toBe(DOC);
  });

  it("a dry run shows the diff and writes nothing", async () => {
    const r = await call("batch_edit", { path: "holds.md", base: sha(DOC), dry_run: true, ops: [{ op: "add-risk", args: { section: "s", text: "Preview me." } }] });
    expect(r.isError, r.text).toBe(false);
    expect(r.json.written).toBe(false);
    expect(r.json.diff).toContain("Preview me.");
    expect(read()).toBe(DOC);
  });
});

describe("check on an empty doc", () => {
  it("says what to do next", async () => {
    writeFileSync(join(dir, "empty.md"), "---\ntitle: Empty\nsections:\n  - id: problem\n    title: Problem\n---\n");
    const r = await call("check", { path: "empty.md" });
    expect(r.isError).toBe(false);
    expect(r.json.next).toMatch(/doctopus-intake/);
  });
});
