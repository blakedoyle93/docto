// Review of wave F, nits: --help as a flag's value is the value; the section buttons have names of their own; the
// author's hint names the real file; renaming a guided section's id says what the guided steps will show.
import { describe, it, expect, afterAll, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { guidedDoc, guidedRenameNote } from "../src/guide.js";
import { parseDoc } from "../src/parse.js";
import { call, closeAll, meta, openPage, serveDoc } from "./guide-page.js";
import { AUTHOR_HEADER, META_AUTHOR, META_BASE } from "../src/brand.js";

vi.setConfig({ testTimeout: 30_000 });
afterAll(closeAll);
const DOC = "---\ntitle: T\nsections:\n  - id: a\n    title: Alpha\n  - id: b\n    title: Beta\n---\n\n:::claim{id=c1 section=a status=pending}\nOne.\n:::\n";
const GUIDED = (() => { const g = guidedDoc({ title: "Seats", now: new Date("2026-12-07T10:00:00Z") }); if (!g.ok) throw new Error("no skeleton"); return g.source; })();

describe("wave F review nits", () => {
  it("--text \"--help\" adds the text; --help in a flag position is still help", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-nit-"));
    const run = (...a: string[]) => spawnSync("node", [resolve("dist/cli.js"), ...a], { cwd: dir, encoding: "utf8", timeout: 15000 });
    writeFileSync(join(dir, "d.md"), DOC);
    const add = run("add", "risk", "d.md", "--section", "a", "--id", "r1", "--text", "--help");
    expect([add.status, add.stderr]).toEqual([0, ""]);
    expect(parseDoc(readFileSync(join(dir, "d.md"), "utf8"), "d.md").doc.records.find((r) => r.id === "r1")!.body).toBe("--help");
    const set = run("set", "d.md", "r1", "--text-file", "--help");
    expect(set.stdout).not.toContain("Usage:");
    const before = readFileSync(join(dir, "d.md"), "utf8");
    for (const args of [["add", "risk", "d.md", "--section", "a", "--help"], ["set", "d.md", "r1", "--dry-run", "--help"], ["add", "risk", "--help", "--text", "x"]]) {
      const h = run(...args);
      expect([args.join(" "), h.status, h.stdout.includes("Usage:")]).toEqual([args.join(" "), 0, true]);
    }
    expect(readFileSync(join(dir, "d.md"), "utf8")).toBe(before);
    rmSync(dir, { recursive: true, force: true });
  });

  it("each section's Rename or delete button says which section it is for", async () => {
    const p = await openPage(await serveDoc(`${DOC}\n:::risk{id=r9 section=b status=pending}\nTwo.\n:::\n`), { guide: false });
    const names = p.document.querySelectorAll("button.au-sec").map((b) => [b.textContent, b.getAttribute("aria-label")]);
    expect(names).toEqual([["Rename or delete section", "Rename or delete section Alpha"], ["Rename or delete section", "Rename or delete section Beta"]]);
  });

  it("the author's hint names the file being served", async () => {
    const p = await openPage(await serveDoc(DOC), { guide: false });
    expect(p.document.querySelector(".au-hint p")!.textContent).toBe("Everything here is pending review. Approve with `docto approve d.md --all-pending` (it previews first and prints the line that applies it) or per record in author mode (More, then Status).");
  });

  it("renaming a guided section's id says the guided step will show as unanswered: the function, the CLI and the author route", async () => {
    const NOTE = "guided step problem (Problem) looks for section problem: after this rename it will show as unanswered in the guided steps";
    const doc = (s: string) => parseDoc(s, "g.md").doc;
    expect(guidedRenameNote(doc(GUIDED), "problem", "trouble")).toBe(NOTE);
    // The title alone, a section that is no step, and a doc that is not a guided one: nothing to say.
    expect(guidedRenameNote(doc(GUIDED), "problem", "problem")).toBe("");
    expect(guidedRenameNote(doc(DOC), "a", "z")).toBe("");
    expect(guidedRenameNote(doc(DOC.replace("id: a", "id: problem").replace("section=a", "section=problem")), "problem", "z")).toBe("");
    const dir = mkdtempSync(join(tmpdir(), "docto-nit-"));
    writeFileSync(join(dir, "g.md"), GUIDED);
    const r = spawnSync("node", [resolve("dist/cli.js"), "rename-section", "g.md", "problem", "trouble", "--dry-run"], { cwd: dir, encoding: "utf8", timeout: 15000 });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.split("\n")).toContain(NOTE);
    rmSync(dir, { recursive: true, force: true });
    const s = await serveDoc(GUIDED);
    const html = (await call(s.port, "GET", "/")).text;
    const dry = await call(s.port, "POST", "/author/edit", { op: "rename-section", args: { id: "problem", to: "trouble" }, dry: true, base: meta(html, META_BASE) }, { [AUTHOR_HEADER]: meta(html, META_AUTHOR) });
    expect(dry.status).toBe(200);
    expect(dry.json().diff.split("\n")).toContain(NOTE);
  });
});
