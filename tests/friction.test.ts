// Small things that got in the way while writing a real doc with the CLI. One describe per fix.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc } from "../src/parse.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: a\n    title: A\n  - id: b\n    title: B\n---\n\n";
const BASE = HEAD + ':::claim{id=c1 section=a refs="github:a/b#1"}\nOne.\n:::\n\n:::claim{id=c2 section=a refs="github:a/b#2"}\nTwo.\n:::\n\n:::claim{id=c3 section=b refs="github:a/b#3"}\nThree.\n:::\n';
const tmp = (src = BASE) => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-friction-")), "d.md");
  writeFileSync(f, src);
  return f;
};
const run = (args: string[], env: Record<string, string> = {}) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000, env: { ...process.env, ...env } });
const recs = (f: string) => parseDoc(readFileSync(f, "utf8"), f).doc.records;
const help = () => run(["--help"]).stdout;

describe("log --state, add conflict --after/--section, and --between naming the missing id", () => {
  it("log --state proposed records an option that is not decided yet, and a bad state is refused", () => {
    const f = tmp();
    const r = run(["log", f, "--text", "Renew the hold.", "--by", "Mara Okafor", "--state", "proposed", "--section", "b", "--id", "d-renew"], { DOCTO_NOW: "2026-12-04T10:00:00Z" });
    expect(r.status, r.stderr).toBe(0);
    const d = recs(f).find((x) => x.id === "d-renew")!;
    expect([d.type, d.section, d.decision!.state, d.decision!.date]).toEqual(["decision", "b", "proposed", "2026-12-04"]);
    const before = readFileSync(f, "utf8");
    const bad = run(["log", f, "--text", "X.", "--by", "Mara", "--state", "maybe"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("proposed, made, superseded, rejected");
    expect(readFileSync(f, "utf8")).toBe(before);
    expect(help()).toMatch(/docto log <file\.md> [^\n]*\[--state proposed\|made\|rejected\]/);
  });

  it("add conflict lands after a record or in a named section", () => {
    const f = tmp();
    expect(run(["add", "conflict", f, "--between", "c1,c3", "--text", "They disagree.", "--after", "c1", "--id", "x1"]).status).toBe(0);
    expect(recs(f).map((r) => r.id)).toEqual(["c1", "x1", "c2", "c3"]);
    expect(run(["add", "conflict", f, "--between", "c1,c2", "--text", "So do these.", "--section", "b", "--id", "x2"]).status).toBe(0);
    expect(recs(f).find((r) => r.id === "x2")!.section).toBe("b");
    expect(help()).toMatch(/docto add conflict <file\.md> [^\n]*\[--section S\] \[--after ID \| --first\]/);
  });

  it("--between says which id is missing", () => {
    const f = tmp();
    const r = run(["add", "conflict", f, "--between", "c1,nope", "--text", "X."]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('--between: no record "nope"');
    expect(r.stderr).not.toContain('"c1"');
    expect(readFileSync(f, "utf8")).toBe(BASE);
  });
});

describe("--supersedes marks the older decision superseded in the same write as the approval of the new one", () => {
  const DEC = BASE + "\n:::decision{id=d-old section=b date=2026-12-01 decided_by=\"Mara Okafor\" source=meeting}\nHolds last ten minutes.\n:::\n";
  const state = (f: string, id: string) => recs(f).find((r) => r.id === id)!.decision!.state;

  it("log --supersedes: one dry run shows both lines, one write changes both", () => {
    const f = tmp(DEC);
    const args = ["log", f, "--text", "Holds last twenty minutes.", "--by", "Mara Okafor", "--date", "2026-12-03", "--supersedes", "d-old", "--id", "d-new"];
    const dry = run([...args, "--dry-run"]);
    expect(dry.status, dry.stderr).toBe(0);
    // The new decision is pending review: it strikes nothing yet, in the dry run or the write.
    expect(dry.stdout).not.toMatch(/state=superseded/);
    expect(dry.stdout).toMatch(/\+:::decision\{id=d-new [^\n]*supersedes=d-old/);
    expect(readFileSync(f, "utf8")).toBe(DEC);
    expect(run(args).status).toBe(0);
    expect([state(f, "d-old"), state(f, "d-new")]).toEqual(["made", "made"]);
    const approve = run(["set", f, "d-new", "status=approved", "--dry-run"]);
    expect(approve.stdout).toMatch(/\+:::decision\{id=d-old [^\n]*state=superseded/);
    expect(run(["set", f, "d-new", "status=approved"]).status).toBe(0);
    expect([state(f, "d-old"), state(f, "d-new")]).toEqual(["superseded", "made"]);
    expect(readFileSync(f, "utf8")).toContain(':::decision{id=d-old section=b date=2026-12-01 decided_by="Mara Okafor" source=meeting state=superseded}');
    expect(run(["check", f, "--strict"]).status).toBe(0);
  });

  it("add decision --supersedes and the log-decision op do the same", async () => {
    const { addText, runOp, setAttr } = await import("../src/edit.js");
    const approve = (src: string, id: string) => { const r = setAttr(src, "d.md", { id, key: "status", value: "approved" }); if (!r.ok) throw new Error(r.errors.join("|")); return r.source; };
    const a = addText("decision", DEC, "d.md", { section: "b", text: "Twenty.", date: "2026-12-03", by: "Mara", source: "verbal", supersedes: "d-old", id: "d-new" });
    if (!a.ok) throw new Error(a.errors.join("|"));
    expect(parseDoc(a.source, "d.md").doc.records.find((r) => r.id === "d-old")!.decision!.state).toBe("made");
    expect(parseDoc(approve(a.source, "d-new"), "d.md").doc.records.find((r) => r.id === "d-old")!.decision!.state).toBe("superseded");
    const b = runOp(DEC, "d.md", "log-decision", { text: "Twenty.", by: "Mara", supersedes: "d-old" });
    if (!b.ok) throw new Error(b.errors.join("|"));
    expect(b.source).not.toContain("state=superseded");
    expect(approve(b.source, b.id)).toContain("source=meeting state=superseded}");
  });

  it("a proposed decision does not strike the older one; making it later does", () => {
    const f = tmp(DEC);
    expect(run(["log", f, "--text", "Maybe twenty.", "--by", "Mara", "--state", "proposed", "--supersedes", "d-old", "--id", "d-new"]).status).toBe(0);
    expect(state(f, "d-old")).toBe("made");
    expect(run(["set", f, "d-new", "state=made"]).status).toBe(0);
    expect(state(f, "d-old")).toBe("made");
    expect(run(["set", f, "d-new", "status=approved"]).status).toBe(0);
    expect(state(f, "d-old")).toBe("superseded");
  });

  it("set supersedes= marks the older one too, and a bad target writes nothing", () => {
    const two = DEC + "\n:::decision{id=d-new section=b date=2026-12-03 decided_by=Mara source=verbal}\nTwenty.\n:::\n";
    const f = tmp(two);
    const dry = run(["set", f, "d-new", "supersedes=d-old", "--keep-status", "--dry-run"]);
    expect(dry.stdout).toMatch(/\+:::decision\{id=d-old [^\n]*state=superseded/);
    expect(readFileSync(f, "utf8")).toBe(two);
    expect(run(["set", f, "d-new", "supersedes=d-old", "--keep-status"]).status).toBe(0);
    expect([state(f, "d-old"), state(f, "d-new")]).toEqual(["superseded", "made"]);
    const g = tmp(two);
    expect(run(["set", g, "d-new", "supersedes=c1"]).status).toBe(1);
    expect(run(["set", g, "d-new", "supersedes=d-new"]).status).toBe(1);
    expect(readFileSync(g, "utf8")).toBe(two);
  });
});

describe("docto new stamps created: today", () => {
  it("writes created from the clock, so 'since this doc' works from the first decision", async () => {
    const { newDoc } = await import("../src/edit.js");
    const r = newDoc({ title: "Seat holds", sections: ["a:A"], now: new Date("2026-12-04T12:00:00Z") });
    if (!r.ok) throw new Error(r.errors.join("|"));
    expect(r.source).toBe("---\ntitle: Seat holds\ncreated: 2026-12-04\nsections:\n  - id: a\n    title: A\n---\n");
    expect(parseDoc(r.source, "d.md").doc.created).toBe("2026-12-04");
    const live = newDoc({ title: "T", sections: [] });
    expect(live.ok && /\ncreated: \d{4}-\d{2}-\d{2}\n/.test(live.source)).toBe(true);
  });

  it("the CLI takes the clock from DOCTO_NOW, shows the line in a dry run, and check --strict passes", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-new-")), "d.md");
    const dry = run(["new", f, "--title", "Seat holds", "--section", "a:A", "--dry-run"], { DOCTO_NOW: "2026-12-04T10:00:00Z" });
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("created: 2026-12-04");
    expect(run(["new", f, "--title", "Seat holds", "--section", "a:A"], { DOCTO_NOW: "2026-12-04T10:00:00Z" }).status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.created).toBe("2026-12-04");
    expect(run(["check", f, "--strict"]).status).toBe(0);
    expect(help()).toMatch(/docto new <file\.md>[^\n]*created: today/);
  });
});

describe("a flow may link its nodes to records in any section", () => {
  it("add flow with links into another section passes check --strict", () => {
    const f = tmp();
    const r = run(["add", "flow", f, "--section", "a", "--caption", "How it goes", "--source", "flowchart LR\\nA[Start] --> B[End]\\nlink A c1\\nlink B c3", "--id", "f1"]);
    expect(r.status, r.stderr).toBe(0);
    expect(recs(f).find((x) => x.id === "f1")!.flow!.links).toEqual({ A: "c1", B: "c3" });
    const strict = run(["check", f, "--strict"]);
    expect(strict.status, strict.stdout).toBe(0);
    expect(strict.stdout).not.toContain("warning");
    // A link to a record that is not there is still an error, and nothing is written.
    const before = readFileSync(f, "utf8");
    expect(run(["add", "flow", f, "--section", "a", "--caption", "Bad", "--source", "flowchart LR\\nA --> B\\nlink A nope"]).status).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(before);
  });
});

describe("set text= replaces a record's body", () => {
  it("rewrites the body only, shows it in a dry run, and reads back exactly", async () => {
    const { setAttr, runOp, OPS } = await import("../src/edit.js");
    const r = setAttr(BASE, "d.md", { id: "c2", key: "text", value: "Two, rewritten.\\n\\nSecond paragraph.", keepStatus: true });
    if (!r.ok) throw new Error(r.errors.join("|"));
    expect(r.source).toBe(BASE.replace("Two.", "Two, rewritten.\n\nSecond paragraph."));
    expect(parseDoc(r.source, "d.md").doc.records.map((x) => x.body)).toEqual(["One.", "Two, rewritten.\n\nSecond paragraph.", "Three."]);
    expect(OPS).toContain("set");
    const op = runOp(BASE, "d.md", "set", { id: "c1", key: "text", value: "a \\n literal", raw: "1" });
    expect(op.ok && parseDoc(op.source, "d.md").doc.records[0]!.body).toBe("a \\n literal");
    const f = tmp();
    const dry = run(["set", f, "c1", "text=One, but better.", "--dry-run"]);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("-One.");
    expect(dry.stdout).toContain("+One, but better.");
    expect(readFileSync(f, "utf8")).toBe(BASE);
    const tf = join(dirname(f), "body.txt");
    writeFileSync(tf, "From a file, with a \\n kept as typed.\n");
    expect(run(["set", f, "c1", "--text-file", tf]).status).toBe(0);
    expect(recs(f)[0]!.body).toBe("From a file, with a \\n kept as typed.");
    expect(run(["set", f, "c1,c2", "text=Both"]).status).toBe(1);
    expect(help()).toMatch(/text=[^\n]*replaces the body/);
  });

  it("structured records are re-parsed: a good body is taken, a bad one writes nothing", async () => {
    const { setAttr } = await import("../src/edit.js");
    const src = HEAD + ":::options{id=o1 section=a}\ncriteria: effort\nA | One | 1 day\nB | Two | 2 days\n:::\n\n:::impact{id=i1 section=a who=Buyers count=3 unit=orders source=export}\nA note.\n:::\n";
    const ok = setAttr(src, "d.md", { id: "o1", key: "text", value: "criteria: effort | risk\\nA | One | 1 day | Low\\nB | Two | 2 days | High" });
    if (!ok.ok) throw new Error(ok.errors.join("|"));
    expect(parseDoc(ok.source, "d.md").doc.records[0]!.options!.criteria).toEqual(["effort", "risk"]);
    const bad = setAttr(src, "d.md", { id: "o1", key: "text", value: "criteria: effort\\nA | Only one | 1 day" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" ")).toMatch(/2 to 4 rows/);
    expect(setAttr(src, "d.md", { id: "i1", key: "text", value: "" }).ok).toBe(true);
  });

  it("refuses hostile text, an empty body, a fenced record and an unknown id", async () => {
    const { setAttr } = await import("../src/edit.js");
    const flow = BASE + "\n:::flow{id=f1 section=a caption=c}\n```flow\nflowchart LR\nA --> B\n```\n:::\n";
    const cases: [string, string, string, RegExp][] = [
      [BASE, "c1", "x\n:::\n:::claim{id=evil section=a}\nInjected\n:::", /line starting with ::/],
      [BASE, "c1", ":::", /line starting with ::/],
      [BASE, "c1", "```\ncode", /fence|```/],
      [BASE, "c1", "", /empty/],
      [BASE, "c1", "   ", /empty/],
      [BASE, "nope", "x", /no record "nope"/],
      [flow, "f1", "flowchart LR\nA --> C", /fenced source/],
    ];
    for (const [src, id, value, re] of cases) {
      const r = setAttr(src, "d.md", { id, key: "text", value, raw: true });
      expect(r.ok, value).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), value).toMatch(re);
    }
  });
});

describe("docto delete", () => {
  const LINKED = BASE + "\n:::evidence{id=e1 section=a for=c1}\nProof, see [the other](#c3).\n:::\n\n:::conflict{id=x1 section=a between=c1,c2}\nThey disagree.\n:::\n";

  it("removes a record nothing links to, with a dry run first, and leaves the rest byte for byte", async () => {
    const { deleteRecord, runOp, OPS } = await import("../src/edit.js");
    const r = deleteRecord(BASE, "d.md", { id: "c2" });
    if (!r.ok) throw new Error(r.errors.join("|"));
    expect(r.source).toBe(BASE.replace(':::claim{id=c2 section=a refs="github:a/b#2"}\nTwo.\n:::\n\n', ""));
    const last = deleteRecord(BASE, "d.md", { id: "c3" });
    expect(last.ok && last.source).toBe(BASE.replace('\n:::claim{id=c3 section=b refs="github:a/b#3"}\nThree.\n:::\n', ""));
    expect(OPS).toContain("delete");
    expect(runOp(BASE, "d.md", "delete", { id: "c2" })).toEqual(r);
    expect(runOp(BASE, "d.md", "delete", {})).toEqual({ ok: false, errors: ["delete needs id"] });
    const f = tmp();
    const dry = run(["delete", f, "c2", "--dry-run"]);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain("-:::claim{id=c2 ");
    expect(readFileSync(f, "utf8")).toBe(BASE);
    expect(run(["delete", f, "c2"]).status).toBe(0);
    expect(recs(f).map((x) => x.id)).toEqual(["c1", "c3"]);
    expect(run(["delete", f, "c2"]).status).toBe(1);
    expect(help()).toContain("docto delete <file.md> <record-id> [--dry-run]");
  });

  it("refuses while other records link to it, names every one, and has no force flag", async () => {
    const { deleteRecord } = await import("../src/edit.js");
    const r = deleteRecord(LINKED, "d.md", { id: "c1" });
    expect(r).toEqual({ ok: false, errors: ["cannot delete c1: 2 records link to it. Delete or repoint them first:", "  e1 (evidence for it)", "  x1 (conflict naming it)"] });
    const body = deleteRecord(LINKED, "d.md", { id: "c3" });
    expect(body.ok).toBe(false);
    if (!body.ok) expect(body.errors).toEqual(["cannot delete c3: 1 record links to it. Delete or repoint it first:", "  e1 (links to it in its text)"]);
    const f = tmp(LINKED);
    const no = run(["delete", f, "c1"]);
    expect(no.status).toBe(1);
    expect(no.stderr).toContain("e1 (evidence for it)");
    for (const flag of ["--force", "-f", "--yes"]) expect(run(["delete", f, "c1", flag]).status, flag).toBe(1);
    expect(readFileSync(f, "utf8")).toBe(LINKED);
    // Dependents first, then the record.
    for (const id of ["x1", "e1", "c1"]) expect(run(["delete", f, id]).status, id).toBe(0);
    expect(recs(f).map((x) => x.id)).toEqual(["c2", "c3"]);
  });

  it("counts links from hidden records, decisions, options, flows and charts", async () => {
    const { deleteRecord } = await import("../src/edit.js");
    const src = HEAD +
      ":::decision{id=d1 section=a state=proposed}\nOld.\n:::\n\n" +
      ":::decision{id=d2 section=a state=proposed supersedes=d1}\nNew.\n:::\n\n" +
      ":::options{id=o1 section=a}\ncriteria: effort\nA | One | 1 | decision=d1\nB | Two | 2\n:::\n\n" +
      ":::flow{id=f1 section=b caption=c}\n```flow\nflowchart LR\nA --> B\nlink A d1\n```\n:::\n\n" +
      ":::evidence{id=e1 section=b for=d1 visibility=hidden}\nHidden proof.\n:::\n";
    expect(parseDoc(src, "d.md").errors).toEqual([]);
    const r = deleteRecord(src, "d.md", { id: "d1" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.slice(1)).toEqual(["  d2 (supersedes it)", "  o1 (an option row opens it)", "  f1 (a node links to it)", "  e1 (evidence for it)"]);
  });
});

describe("author toolbar: edit text and delete", () => {
  it("the page carries record bodies only in author mode, never a hidden one, and the script offers both edits as dry runs", async () => {
    const { renderDoc } = await import("../src/render.js");
    const { authorScript } = await import("../src/author-client.js");
    const src = BASE + "\n:::claim{id=secret section=b visibility=hidden}\nNot for readers </script><script>alert(1)</script>.\n:::\n\n:::claim{id=c4 section=b refs=\"github:a/b#4\"}\nHas </script> in it.\n:::\n";
    const d = parseDoc(src, "d.md").doc;
    expect(renderDoc(d)).not.toContain("docto-bodies");
    const html = renderDoc(d, { token: "t", base: "b" });
    const m = /<script type="application\/json" id="docto-bodies">([^]*?)<\/script>/.exec(html);
    expect(m).not.toBeNull();
    const bodies = JSON.parse(m![1] as string) as Record<string, string>;
    expect(bodies).toEqual({ c1: "One.", c2: "Two.", c3: "Three.", c4: "Has </script> in it." });
    expect(m![1]).not.toContain("</script");
    expect(html).not.toContain("Not for readers");
    const js = authorScript();
    expect(js).toContain('propose("set",{id,key:"text",value:');
    expect(js).toContain('propose("delete",{id})');
    expect(js).toContain("Preview delete");
  });
});

describe("delete and set text in the instruct prompt and the skill", () => {
  it("are described", async () => {
    const { SYSTEM } = await import("../src/instruct.js");
    expect(SYSTEM).toContain("- delete: id");
    expect(SYSTEM).toMatch(/- set: [^\n]*\btext\b/);
    const skill = readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8");
    expect(skill).toContain("`delete <file> <id>`");
    expect(skill).toContain("text=");
  });
});

describe("superseded is derived: an older made decision is superseded exactly while a made decision supersedes it", () => {
  const D = (id: string, extra = "") => `:::decision{id=${id} section=b date=2026-12-01 decided_by=Mara source=meeting${extra}}\n${id}.\n:::\n`;
  const states = (src: string) => Object.fromEntries(parseDoc(src, "d.md").doc.records.filter((r) => r.type === "decision").map((r) => [r.id, r.decision!.state]));
  const edit = async () => await import("../src/edit.js");
  const must = (r: { ok: boolean; source?: string; errors?: string[] }) => { if (!r.ok) throw new Error((r.errors ?? []).join("|")); return r.source as string; };

  it("a proposal in the middle is never flipped, and nothing cascades through it", async () => {
    const { setAttr, addText } = await edit();
    const src = BASE + "\n" + D("a") + "\n" + D("p", " state=proposed supersedes=a");
    expect(states(src)).toEqual({ a: "made", p: "proposed" });
    const next = must(addText("decision", src, "d.md", { section: "b", text: "C.", date: "2026-12-03", by: "Mara", source: "verbal", supersedes: "p", id: "c" }));
    expect(states(next)).toEqual({ a: "made", p: "proposed", c: "made" });
    const f = tmp(next);
    const strict = run(["check", f, "--strict"]);
    expect(strict.status, strict.stdout).toBe(0);
    // Making the proposal later strikes a, and only a. c is still pending review, so p itself stands until c is approved.
    const made = must(setAttr(next, "d.md", { id: "p", key: "state", value: "made", keepStatus: true }));
    expect(states(made)).toEqual({ a: "superseded", p: "made", c: "made" });
    expect(states(must(setAttr(made, "d.md", { id: "c", key: "status", value: "approved" })))).toEqual({ a: "superseded", p: "superseded", c: "made" });
  });

  it("a rejected older decision is never touched", async () => {
    const { addText } = await edit();
    const src = BASE + "\n" + D("a", " state=rejected");
    const next = must(addText("decision", src, "d.md", { section: "b", text: "B.", date: "2026-12-03", by: "Mara", source: "verbal", supersedes: "a", id: "b" }));
    expect(states(next)).toEqual({ a: "rejected", b: "made" });
  });

  it("set gives the same file in either order", async () => {
    const { setAttr } = await edit();
    const src = BASE + "\n" + D("a") + "\n" + D("b", " state=proposed");
    const one = must(setAttr(must(setAttr(src, "d.md", { id: "b", key: "supersedes", value: "a", keepStatus: true })), "d.md", { id: "b", key: "state", value: "made", keepStatus: true }));
    const two = must(setAttr(must(setAttr(src, "d.md", { id: "b", key: "state", value: "made", keepStatus: true })), "d.md", { id: "b", key: "supersedes", value: "a", keepStatus: true }));
    expect(states(one)).toEqual({ a: "superseded", b: "made" });
    expect(states(two)).toEqual(states(one));
  });

  it("deleting the superseder, repointing it, or rejecting it restores the older decision", async () => {
    const { setAttr, deleteRecord } = await edit();
    const src = BASE + "\n" + D("a", " state=superseded") + "\n" + D("x") + "\n" + D("b", " supersedes=a");
    expect(states(must(deleteRecord(src, "d.md", { id: "b" })))).toEqual({ a: "made", x: "made" });
    expect(states(must(setAttr(src, "d.md", { id: "b", key: "supersedes", value: "x", keepStatus: true })))).toEqual({ a: "made", x: "superseded", b: "made" });
    expect(states(must(setAttr(src, "d.md", { id: "b", key: "state", value: "rejected", keepStatus: true })))).toEqual({ a: "made", x: "made", b: "rejected" });
    expect(states(must(setAttr(src, "d.md", { id: "b", key: "state", value: "proposed", keepStatus: true })))).toEqual({ a: "made", x: "made", b: "proposed" });
  });

  it("a chain stays struck when its newest link goes, and a hand-set superseded with no link is left alone", async () => {
    const { deleteRecord, setAttr } = await edit();
    const chain = BASE + "\n" + D("a", " state=superseded") + "\n" + D("b", " state=superseded supersedes=a") + "\n" + D("c", " supersedes=b") + "\n" + D("lone", " state=superseded");
    expect(states(must(deleteRecord(chain, "d.md", { id: "c" })))).toEqual({ a: "superseded", b: "made", lone: "superseded" });
    expect(states(must(setAttr(chain, "d.md", { id: "c", key: "depth", value: "summary" })))).toEqual({ a: "superseded", b: "superseded", c: "made", lone: "superseded" });
  });
});

describe("markdown images are not loaded: they render as a link, and check says so", () => {
  it("![alt](https://...) becomes a link with the alt text, never an img", async () => {
    const { renderDoc } = await import("../src/render.js");
    const { lintDoc } = await import("../src/lint.js");
    const src = HEAD + ':::claim{id=c1 section=a refs="github:a/b#1"}\nSee ![the chart](https://example.com/chart.png) and ![](https://example.com/b.png) and \`![code](x.png)\`.\n:::\n';
    const d = parseDoc(src, "d.md").doc;
    const html = renderDoc(d);
    expect(html).not.toMatch(/<img[^>]*example\.com/);
    expect(html).toContain('<a href="https://example.com/chart.png" rel="noopener noreferrer">the chart</a>');
    expect(html).toContain('<a href="https://example.com/b.png" rel="noopener noreferrer">https://example.com/b.png</a>');
    expect(lintDoc(d).map((w) => [w.line, w.rule])).toEqual([[10, "markdown-image-blocked"]]);
    expect(lintDoc(d)[0]!.message).toBe("c1: a markdown image is not loaded by the page and shows as a link; add the picture with docto add figure");
    expect(lintDoc(parseDoc(BASE, "d.md").doc)).toEqual([]);
  });
});

describe("delete also counts comments and research jobs kept in reviews/", () => {
  it("refuses while any review item is anchored to the record, open or closed, and lists them", async () => {
    const { mkdirSync } = await import("node:fs");
    const f = tmp();
    const rv = join(dirname(f), "reviews");
    mkdirSync(join(rv, "jobs"), { recursive: true });
    writeFileSync(join(rv, "ask-20261206T000001-k1aa.json"), JSON.stringify({ kind: "comment", id: "ask-20261206T000001-k1aa", status: "open", anchor: { recordId: "c2" }, text: "Is this right?" }));
    writeFileSync(join(rv, "ask-20261206T000002-k2aa.json"), JSON.stringify({ kind: "comment", id: "ask-20261206T000002-k2aa", status: "resolved", anchor: { recordId: "c2" }, text: "Old." }));
    writeFileSync(join(rv, "ask-20261206T000003-k3aa.json"), JSON.stringify({ kind: "comment", id: "ask-20261206T000003-k3aa", status: "open", anchor: { recordId: "c1" }, text: "Other." }));
    writeFileSync(join(rv, "jobs", "j1.json"), JSON.stringify({ id: "j1", status: "queued", question: { recordId: "c2", text: "Why?" } }));
    writeFileSync(join(rv, "broken.json"), "{not json");
    const r = run(["delete", f, "c2"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toBe("cannot delete c2: 3 review items are attached to it. Resolve or remove them first:\n  comment ask-20261206T000001-k1aa (open)\n  comment ask-20261206T000002-k2aa (resolved)\n  research job j1 (queued)\n");
    expect(readFileSync(f, "utf8")).toBe(BASE);
    expect(run(["delete", f, "c3"]).status).toBe(0);
    const { deleteRecord, runOp } = await import("../src/edit.js");
    expect(deleteRecord(BASE, "d.md", { id: "c2", attached: ["comment k1 (open)"] })).toEqual({ ok: false, errors: ["cannot delete c2: 1 review item is attached to it. Resolve or remove it first:", "  comment k1 (open)"] });
    expect(runOp(BASE, "d.md", "delete", { id: "c2" }, { attached: () => ["research job j1 (queued)"] }).ok).toBe(false);
    expect(runOp(BASE, "d.md", "delete", { id: "c2" }, { attached: () => [] }).ok).toBe(true);
  });
});

describe("review nits", () => {
  it("a link written in a problem or impact body is not a graph edge, and does not block a delete", async () => {
    const { buildGraph } = await import("../src/graph.js");
    const { deleteRecord } = await import("../src/edit.js");
    const src = BASE + "\n:::problem{id=p1 section=a source=other}\nThey said see [this](#c3).\n:::\n\n:::impact{id=i1 section=a who=Buyers count=1 unit=orders source=x}\nSee [that](#c3).\n:::\n";
    const d = parseDoc(src, "d.md");
    expect(d.errors).toEqual([]);
    expect(buildGraph(d.doc).edges.filter((e) => e.to === "c3")).toEqual([]);
    expect(deleteRecord(src, "d.md", { id: "c3" }).ok).toBe(true);
  });

  it("check warns on a proposal dated before the doc was shared, and only then", async () => {
    const { lintDoc } = await import("../src/lint.js");
    const mk = (front: string, attrs: string) => parseDoc(HEAD.replace("title: T\n", "title: T\n" + front) + `:::decision{id=d1 section=a ${attrs}}\nMaybe.\n:::\n`, "d.md").doc;
    expect(lintDoc(mk("shared: 2026-12-05\n", "state=proposed date=2026-12-01")).map((w) => [w.rule, w.message])).toEqual([["proposal-stale", "d1: still proposed, and dated 2026-12-01, before the doc was shared (2026-12-05): make it, reject it or re-date it"]]);
    expect(lintDoc(mk("shared: 2026-12-05\n", "state=proposed date=2026-12-05"))).toEqual([]);
    expect(lintDoc(mk("shared: 2026-12-05\n", "state=proposed"))).toEqual([]);
    expect(lintDoc(mk("", "state=proposed date=2026-12-01"))).toEqual([]);
    expect(lintDoc(mk("shared: 2026-12-05\n", "state=rejected date=2026-12-01 source=verbal"))).toEqual([]);
  });
});
