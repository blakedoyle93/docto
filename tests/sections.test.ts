// RETEST N4: there was no way to rename or delete a section (`docto delete p.md problem` said `no record "problem"`).
// rename-section and delete-section, as functions, through the CLI (dry run, undo) and from the author's page (base-checked).
import { describe, it, expect, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { deleteSection, previewDiff, renameSection, runOp } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { El } from "./fake-dom.js";
import { call, closeAll, meta, openPage, serveDoc } from "./guide-page.js";

vi.setConfig({ testTimeout: 30_000 });
afterAll(closeAll);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");

const DOC = `---
title: Sections
sections:
  - id: problem
    title: Problem
  - id: impact
    title: "Impact: who"
  - id: scratch
    title: Scratch
---

:::claim{id=c1 section=problem audience=po,eng,vis depth=detail status=approved}
Holds expire. See [the number](#i1).
:::

:::evidence{id=e1 section=problem for=c1 src="docs/bench.md" status=approved}
4 of 10.
:::

:::impact{id=i1 section="impact" who="Buyers" count=3 unit=orders status=pending}
:::

:::claim{id=c2 section=impact status=pending}
The word section=problem in a body is text, not an attribute.
:::
`;
const ok = (r: ReturnType<typeof renameSection>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r; };
const shape = (src: string) => { const { doc, errors } = parseDoc(src, "d.md"); expect(errors).toEqual([]); return { sections: doc.sections.map((s) => `${s.id}=${s.title}`), records: doc.records.map((r) => `${r.id}@${r.section}:${r.status}`) }; };

describe("renameSection", () => {
  it("rewrites the frontmatter entry and section= on every record in it, and nothing else", () => {
    const r = ok(renameSection(DOC, "d.md", { id: "problem", to: "why", title: "Why: the problem" }));
    expect(shape(r.source)).toEqual({ sections: ["why=Why: the problem", "impact=Impact: who", "scratch=Scratch"], records: ["c1@why:approved", "e1@why:approved", "i1@impact:pending", "c2@impact:pending"] });
    // The body that says section=problem is left as written, and so is every other line.
    expect(r.source).toContain("The word section=problem in a body is text");
    const changed = DOC.split("\n").filter((l, i) => l !== r.source.split("\n")[i]);
    expect(changed).toEqual(["  - id: problem", "    title: Problem", ":::claim{id=c1 section=problem audience=po,eng,vis depth=detail status=approved}", ":::evidence{id=e1 section=problem for=c1 src=\"docs/bench.md\" status=approved}"]);
    expect(r.notes).toEqual(["section problem is now why: 2 records went with it"]);
  });
  it("a quoted section= is rewritten too, and the title alone can change", () => {
    const r = ok(renameSection(DOC, "d.md", { id: "impact", to: "size" }));
    expect(shape(r.source).records).toEqual(["c1@problem:approved", "e1@problem:approved", "i1@size:pending", "c2@size:pending"]);
    expect(shape(r.source).sections[1]).toBe("size=Impact: who");
    const t = ok(renameSection(DOC, "d.md", { id: "scratch", to: "scratch", title: "Notes" }));
    expect(shape(t.source).sections[2]).toBe("scratch=Notes");
    expect(shape(t.source).records).toEqual(shape(DOC).records);
  });
  it("refuses an id in use, an unknown section, a bad id and a rename to itself", () => {
    const e = (o: Parameters<typeof renameSection>[2]) => { const r = renameSection(DOC, "d.md", o); return r.ok ? "accepted" : r.errors[0]; };
    expect(e({ id: "problem", to: "impact" })).toBe('cannot rename section problem to impact: a section already has the id impact');
    expect(e({ id: "nope", to: "x" })).toBe('no section "nope". Sections: problem (Problem), impact (Impact: who), scratch (Scratch)');
    expect(e({ id: "problem", to: "Bad Id" })).toBe('"Bad Id" is not a section id: letters, digits, _ or -, starting with a letter');
    expect(e({ id: "problem", to: "problem" })).toBe("section problem already has that id: give a new id, or --title to change its title");
    expect(e({ id: "problem", to: "why", title: "two\nlines" })).toBe("the title is empty or has a newline");
  });
  it("keeps CRLF line ends", () => {
    const r = ok(renameSection(DOC.replace(/\n/g, "\r\n"), "d.md", { id: "problem", to: "why" }));
    expect(r.source.replace(/\r\n/g, "")).not.toContain("\n");
    expect(shape(r.source).records[0]).toBe("c1@why:approved");
  });
});

describe("deleteSection", () => {
  it("removes an empty section from the frontmatter", () => {
    const r = ok(deleteSection(DOC, "d.md", { id: "scratch" }));
    expect(shape(r.source)).toEqual({ sections: ["problem=Problem", "impact=Impact: who"], records: shape(DOC).records });
    expect(r.notes).toEqual(["section scratch (Scratch) is deleted"]);
  });
  it("refuses while records are in it, naming them and the way out", () => {
    const r = deleteSection(DOC, "d.md", { id: "problem" });
    expect(r).toEqual({ ok: false, errors: ["cannot delete section problem: 2 records are in it (c1, e1). Move them to another section in the same edit with --move-to <section>, or delete or move them first"] });
  });
  it("--move-to moves its records to another section in the same edit, approvals kept", () => {
    const r = ok(deleteSection(DOC, "d.md", { id: "problem", moveTo: "impact" }));
    expect(shape(r.source)).toEqual({ sections: ["impact=Impact: who", "scratch=Scratch"], records: ["c1@impact:approved", "e1@impact:approved", "i1@impact:pending", "c2@impact:pending"] });
    expect(r.notes).toEqual(["section problem (Problem) is deleted: its 2 records are now in impact"]);
    const e = (o: Parameters<typeof deleteSection>[2]) => { const x = deleteSection(DOC, "d.md", o); return x.ok ? "accepted" : x.errors[0]; };
    expect(e({ id: "problem", moveTo: "problem" })).toBe("--move-to names the section being deleted");
    expect(e({ id: "problem", moveTo: "nope" })).toBe('--move-to: no section "nope". Sections: problem (Problem), impact (Impact: who), scratch (Scratch)');
    expect(e({ id: "nope" })).toBe('no section "nope". Sections: problem (Problem), impact (Impact: who), scratch (Scratch)');
  });
  it("the last section of a doc can go: the doc is left with an empty list that still parses", () => {
    const one = "---\ntitle: One\nsections:\n  - id: a\n    title: A\n---\n";
    const r = ok(deleteSection(one, "d.md", { id: "a" }));
    expect(r.source).toBe("---\ntitle: One\nsections: []\n---\n");
    expect(shape(r.source).sections).toEqual([]);
  });
  it("both are ops the author's page can run", () => {
    const a = runOp(DOC, "d.md", "rename-section", { id: "problem", to: "why", title: "Why" });
    expect(a.ok && shape(a.source).sections[0]).toBe("why=Why");
    const b = runOp(DOC, "d.md", "delete-section", { id: "problem", "move-to": "impact" });
    expect(b.ok && shape(b.source).sections).toEqual(["impact=Impact: who", "scratch=Scratch"]);
    expect(runOp(DOC, "d.md", "delete-section", {})).toEqual({ ok: false, errors: ["delete-section needs id"] });
  });
});

describe("previewDiff: a change in several places is shown place by place", () => {
  it("names each changed line with its number, and lines that only moved up are not shown", () => {
    const r = ok(deleteSection(DOC, "d.md", { id: "problem", moveTo: "impact" }));
    expect(previewDiff(DOC, r.source).split("\n")).toEqual([
      "@@ line 4 @@", "-  - id: problem", "-    title: Problem",
      "@@ line 12 @@", "-:::claim{id=c1 section=problem audience=po,eng,vis depth=detail status=approved}", "+:::claim{id=c1 section=impact audience=po,eng,vis depth=detail status=approved}",
      "@@ line 16 @@", "-:::evidence{id=e1 section=problem for=c1 src=\"docs/bench.md\" status=approved}", "+:::evidence{id=e1 section=impact for=c1 src=\"docs/bench.md\" status=approved}",
    ]);
  });
});

describe("the CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "docto-sec-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const f = join(dir, "d.md");
  const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000, cwd: dir });
  it("replays N4: delete <section id> says it is a section and names the command", () => {
    writeFileSync(f, DOC);
    const r = run("delete", "d.md", "problem");
    expect(r.status).toBe(1);
    expect(r.stderr).toBe('no record "problem". problem is a section: to remove it, docto delete-section d.md problem\n');
  });
  it("rename-section: a dry run shows each changed line and writes nothing; the real run is one undo", () => {
    writeFileSync(f, DOC);
    const dry = run("rename-section", "d.md", "problem", "why", "--title", "Why", "--dry-run");
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout.split("\n")).toEqual(expect.arrayContaining(["@@ line 4 @@", "-  - id: problem", "+  - id: why", "-    title: Problem", "+    title: Why", "+:::claim{id=c1 section=why audience=po,eng,vis depth=detail status=approved}", "section problem is now why: 2 records went with it", "dry run: d.md not written"]));
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const real = run("rename-section", "d.md", "problem", "why", "--title", "Why");
    expect(real.status, real.stderr).toBe(0);
    expect(real.stdout).toContain("Renamed section problem to why in d.md");
    expect(shape(readFileSync(f, "utf8")).sections[0]).toBe("why=Why");
    expect(run("check", "d.md").status).toBe(0);
    expect(run("undo", "d.md").status).toBe(0);
    expect(readFileSync(f, "utf8")).toBe(DOC);
  });
  it("delete-section: refused with records in it, --move-to moves them, undo puts all of it back", () => {
    writeFileSync(f, DOC);
    const no = run("delete-section", "d.md", "problem");
    expect(no.status).toBe(1);
    expect(no.stderr).toContain("2 records are in it (c1, e1)");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const dry = run("delete-section", "d.md", "problem", "--move-to", "impact", "--dry-run");
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("-  - id: problem");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const yes = run("delete-section", "d.md", "problem", "--move-to", "impact");
    expect(yes.status, yes.stderr).toBe(0);
    expect(yes.stdout).toContain("Deleted section problem from d.md");
    expect(shape(readFileSync(f, "utf8")).sections).toEqual(["impact=Impact: who", "scratch=Scratch"]);
    expect(run("undo", "d.md").status).toBe(0);
    expect(readFileSync(f, "utf8")).toBe(DOC);
    expect(run("delete-section", "d.md").status).toBe(1);
    expect(run("rename-section", "d.md", "problem").status).toBe(1);
  });
});

describe("author mode", () => {
  const post = (s: { port: number }, token: string, body: unknown) => call(s.port, "POST", "/author/edit", body, { "x-docto-author": token });
  it("the server takes both ops only against the file they were planned on, a preview included", async () => {
    const s = await serveDoc(DOC);
    const html = (await call(s.port, "GET", "/")).text;
    const token = meta(html, "docto-author"), base = meta(html, "docto-base");
    for (const op of ["rename-section", "delete-section"]) {
      const args = op === "rename-section" ? { id: "scratch", to: "notes" } : { id: "scratch" };
      expect([op, (await post(s, token, { op, args, dry: true })).status]).toEqual([op, 400]);
      expect([op, (await post(s, token, { op, args, dry: true, base: "0".repeat(40) })).status]).toEqual([op, 409]);
    }
    expect(s.read()).toBe(DOC);
    const done = await post(s, token, { op: "rename-section", args: { id: "scratch", to: "notes", title: "Notes" }, base });
    expect(done.status).toBe(200);
    expect(done.json().undo).toBe(true);
    expect(s.doc().sections.map((x) => x.id)).toEqual(["problem", "impact", "notes"]);
    // The base the page held is now stale: the next write is refused.
    expect((await post(s, token, { op: "delete-section", args: { id: "notes" }, base })).status).toBe(409);
    const undo = await post(s, token, { op: "undo", args: {}, base: done.json().base });
    expect(undo.status).toBe(200);
    expect(s.read()).toBe(DOC);
  });
  it("the page: clicking a section's heading makes the heading itself the field (no box, no Save); Enter writes the rename with the base (r2-editing 13, P7)", async () => {
    const s = await serveDoc(DOC);
    const p = await openPage(s, { guide: false });
    const sec = (id: string) => p.document.querySelectorAll(".doc-section").find((x) => x.getAttribute("data-section") === id) as El;
    const h2 = sec("problem").querySelector("h2")!;
    await h2.fire("click");
    expect(h2.getAttribute("contenteditable")).toBe("plaintext-only");
    expect(h2.getAttribute("aria-label")).toBe("Section title");
    expect(p.document.activeElement).toBe(h2);
    expect(sec("problem").querySelectorAll("input, button.au-do").length).toBe(0);
    // Unchanged: Enter puts it back and sends nothing.
    await p.press(h2, "keydown", { key: "Enter" });
    expect(h2.getAttribute("contenteditable")).toBeNull();
    expect(p.posts("/author/edit")).toEqual([]);
    await h2.fire("click");
    h2.textContent = "Why";
    await p.press(h2, "keydown", { key: "Enter" });
    expect(s.doc().sections[0]).toEqual({ id: "problem", title: "Why" });
    expect(s.doc().records.filter((r) => r.section === "problem").map((r) => r.id)).toEqual(["c1", "e1"]);
    const sent = p.posts("/author/edit").map((x) => x.body);
    expect(sent.every((x) => typeof x.base === "string" && x.base.length === 40)).toBe(true);
    expect(sent.map((x) => `${x.op}${x.dry ? " dry" : ""}`)).toEqual(["rename-section"]);
    // The heading drawn again is wired again: it can be renamed a second time.
    const again = sec("problem").querySelector("h2")!;
    expect(again.textContent).toBe("Why");
    await again.fire("click");
    expect(again.getAttribute("contenteditable")).toBe("plaintext-only");
  });
  it("an empty title is refused on one quiet line and keeps the field; Escape puts the old title back", async () => {
    const s = await serveDoc(DOC);
    const p = await openPage(s, { guide: false });
    const sec = p.document.querySelectorAll(".doc-section").find((x) => x.getAttribute("data-section") === "problem") as El;
    const h2 = sec.querySelector("h2")!;
    await h2.fire("click");
    h2.textContent = "   ";
    await p.press(h2, "keydown", { key: "Enter" });
    expect(sec.querySelector(".au-ren")!.textContent).toBe("Give the section a title.");
    expect(sec.querySelector(".au-ren .au-err")).toBeNull();
    await p.press(h2, "keydown", { key: "Escape" });
    expect(sec.querySelector(".au-ren")).toBeNull();
    expect(h2.textContent).toBe("Problem");
    expect(h2.getAttribute("contenteditable")).toBeNull();
    expect(s.read()).toBe(DOC);
  });
});
