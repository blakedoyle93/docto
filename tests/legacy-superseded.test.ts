// A file written by an older CLI: the older decision already carries state=superseded while the decision that
// replaces it is still pending review. Nothing approved replaces it, so the page must not strike it.
import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { decisionModel } from "../src/decisions.js";
import { renderDoc } from "../src/render.js";
import { parseHtml } from "./fake-dom.js";
import { parse } from "./honest-page.js";

const cli = join(process.cwd(), "dist", "cli.js");
const dec = (id: string, attrs: string, body = `${id} text.`) => `:::decision{id=${id} section=s date=2026-12-0${id.slice(-1)} source=verbal ${attrs}}\n${body}\n:::`;
const state = (body: string, id: string) => decisionModel(parse(body)).items.find((t) => t.r.id === id)!.state;
const LEGACY = [dec("d1", "state=superseded status=approved"), dec("d2", "supersedes=d1 status=pending")].join("\n\n");

describe("a written state=superseded with no approved superseder", () => {
  it("reads as made while the only decision naming it is pending", () => {
    expect(state(LEGACY, "d1")).toBe("made");
    expect(decisionModel(parse(LEGACY)).items.find((t) => t.r.id === "d1")!.replacedBy).toBeUndefined();
  });
  it("reads as made while the only decision naming it is proposed or rejected", () => {
    for (const s of ["proposed", "rejected"]) expect(state([dec("d1", "state=superseded status=approved"), dec("d2", `supersedes=d1 state=${s} status=approved`)].join("\n\n"), "d1"), s).toBe("made");
  });
  it("is superseded once the superseder is approved", () => {
    expect(state(LEGACY.replace("status=pending", "status=approved"), "d1")).toBe("superseded");
  });
  it("stays as written when no decision names it at all (a hand-written superseded)", () => {
    expect(state(dec("d1", "state=superseded status=approved"), "d1")).toBe("superseded");
  });
  it("one approved superseder among several is enough", () => {
    expect(state([LEGACY, dec("d3", "supersedes=d1 status=approved")].join("\n\n"), "d1")).toBe("superseded");
  });
  it("the trail strikes nothing and says 'Would replace, once approved'", () => {
    const trail = parseHtml(renderDoc(parse(LEGACY))).querySelector("#trail")!;
    const row = (id: string) => trail.querySelectorAll(".tr").find((r) => r.getAttribute("data-decision") === id)!;
    expect(row("d1").getAttribute("data-state")).toBe("made");
    expect(row("d1").querySelector(".tr-t s")).toBeNull();
    expect(row("d2").querySelector(".tr-was")!.textContent).toMatch(/^Would replace, once approved:/);
  });
});

describe("the CLI on a legacy file", () => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-legacy-")), "doc.md");
  const write = (body: string) => writeFileSync(f, `---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n${body}\n`);
  const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
  it("graph --json gives the derived state", () => {
    write(LEGACY);
    const j = JSON.parse(run("graph", f, "--json").stdout) as { nodes: { id: string; state?: string }[] };
    expect(j.nodes.find((n) => n.id === "d1")!.state).toBe("made");
  });
  it("check names the decision whose written state disagrees and how to heal it; healed, the note is gone", () => {
    write(LEGACY);
    const note = (out: string) => out.split("\n").filter((l) => l.startsWith("Note: "));
    const out = run("check", f);
    expect(out.status).toBe(0);
    expect(note(out.stdout)).toEqual([`Note: d1 is written state=superseded but nothing approved supersedes it, so it is shown as made. To make the file agree: docto set ${f} d1 state=made --keep-status`]);
    expect(run("set", f, "d1", "state=made", "--keep-status").status).toBe(0);
    expect(note(run("check", f).stdout)).toEqual([]);
    write(dec("d1", "state=superseded status=approved"));
    expect(note(run("check", f).stdout)).toEqual([]);
  });
});
