// The PO kit: action, assumption and requirement records, their lint, and the doc's status line.
// The approval wall holds here as everywhere: a new record is pending and unstamped, and no edit makes one approved.
import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { runOp } from "../src/edit.js";
import { lintDoc } from "../src/lint.js";
import { buildGraph } from "../src/graph.js";
import { renderDoc, renderLens } from "../src/render.js";
import { statusLineText, statusLineHtml } from "../src/po-kit-view.js";
import { passagesOf } from "../src/library.js";
import { typedDoc, statusCountsFor, DOC_TYPE_INFO } from "../src/doc-types.js";

const cli = join(process.cwd(), "dist", "cli.js");
const HEAD = "---\ntitle: Seat holds\nsections:\n  - id: a\n    title: Alpha\n---\n\n";
const parse = (body: string) => parseDoc(HEAD + body, "d.md");
const msgs = (r: { errors: { message: string }[] }) => r.errors.map((e) => e.message).join("\n");
const rec = (body: string, id: string) => parse(body).doc.records.find((r) => r.id === id)!;
const rules = (body: string, today?: string) => lintDoc(parse(body).doc, today).map((w) => `${w.rule}:${w.message.split(":")[0]}`);
const ok = (r: ReturnType<typeof runOp>) => { if (!r.ok) throw new Error(r.errors.join("; ")); return r; };

const ACT = (attrs: string, text = "Ask support.") => `:::action{id=x1 section=a ${attrs}}\n${text}\n:::\n`;

describe("item 1: action", () => {
  it("defaults to open, reads owner, due and state", () => {
    const r = rec(ACT("status=pending"), "x1");
    expect(r.action).toEqual({ state: "open" });
    expect(r.extra).toEqual({});
    const r2 = rec(ACT('owner="Sam, support" due=2026-12-14 state=blocked status=pending'), "x1");
    expect(r2.action).toEqual({ state: "blocked", owner: "Sam, support", due: "2026-12-14" });
    expect(r2.extra).toEqual({});
  });
  it("refuses a due day that is not a real date, a state it does not know, and an empty task", () => {
    for (const bad of ["due=2026-02-30", "due=2026-12-1", "due=tomorrow", "due=", "state=finished", "state=", "owner=\"\"", "owner=\"<b>Sam</b>\"", "owner=\"Sam\u202e\"", "owner=\"Sam&#x202E;\"", "owner=\"Sam&#8238;\""]) {
      const res = parse(ACT(`${bad} status=pending`));
      expect(res.errors.length, bad).toBeGreaterThan(0);
    }
    expect(msgs(parse(":::action{id=x1 section=a}\n:::\n"))).toMatch(/action needs text/);
  });
  it("checks the DECODED value: an entity for a bracket is a bracket, so the owner is refused", () => {
    expect(msgs(parse(ACT("owner=\"&#60;b&#62;Sam\" status=pending")))).toMatch(/owner must be plain text/);
    expect(parse(ACT("due=\"2026-12-&#49;4\" status=pending")).errors, "an entity that decodes to a real date is a real date").toEqual([]);
  });
  it("refuses a key written twice on the opening line", () => {
    expect(msgs(parse(ACT("due=2026-12-14 due=2026-12-15 status=pending")))).toMatch(/due is written more than once/);
    expect(msgs(parse(ACT("state=open state=done status=pending")))).toMatch(/state is written more than once/);
  });
  it("add-action writes a pending, unstamped record; flags are checked before anything is written", () => {
    const base = HEAD.trimEnd() + "\n";
    const r = ok(runOp(base, "d.md", "add-action", { section: "a", text: "Ask support for the count.", owner: "Sam", due: "2026-12-14" }));
    const a = parseDoc(r.source, "d.md").doc.records[0]!;
    expect(a).toMatchObject({ type: "action", status: "pending", action: { owner: "Sam", due: "2026-12-14", state: "open" } });
    expect(r.source).not.toMatch(/approved/);
    for (const args of [{ due: "2026-13-01" }, { owner: "a<b" }, { state: "finished" }, { priority: "must" }]) {
      expect(runOp(base, "d.md", "add-action", { section: "a", text: "x", ...args }).ok, JSON.stringify(args)).toBe(false);
    }
    expect(runOp(base, "d.md", "add-claim", { section: "a", text: "x", owner: "Sam" }).ok).toBe(false);
    expect(runOp(base, "d.md", "add-claim", { section: "a", text: "x", state: "open" }).ok, "state is a decision's or a kit record's").toBe(false);
  });
  it("set takes owner, due and state; empty takes owner or due off; a bad value writes nothing", () => {
    const src = HEAD + ACT("owner=Sam due=2026-12-14 status=pending");
    const set = (key: string, value: string) => runOp(src, "d.md", "set", { id: "x1", key, value });
    expect(parseDoc(ok(set("state", "done")).source, "d.md").doc.records[0]!.action!.state).toBe("done");
    expect(parseDoc(ok(set("owner", "")).source, "d.md").doc.records[0]!.action!.owner).toBeUndefined();
    expect(parseDoc(ok(set("due", "")).source, "d.md").doc.records[0]!.action!.due).toBeUndefined();
    expect(set("due", "2026-02-30").ok).toBe(false);
    expect(set("state", "approved").ok).toBe(false);
    expect(set("priority", "must").ok, "priority belongs to a requirement").toBe(false);
  });
  it("approval wall: changing an approved action's state sends it back to pending and leaves no stamp", () => {
    const src = HEAD + ACT("status=approved approved_by=Blake approved_on=2026-12-01");
    const r = ok(runOp(src, "d.md", "set", { id: "x1", key: "state", value: "done" }));
    const a = parseDoc(r.source, "d.md").doc.records[0]!;
    expect(a.status).toBe("pending");
    expect(r.source).not.toMatch(/approved_by|approved_on/);
    // And no edit of ours makes a record approved: not state, owner, due, nor the add ops.
    for (const k of [["owner", "Kim"], ["due", "2026-12-20"]] as const) expect(parseDoc(ok(runOp(src, "d.md", "set", { id: "x1", key: k[0], value: k[1] })).source, "d.md").doc.records[0]!.status).toBe("pending");
  });
  it("lint: no owner (unless done), overdue only when today is passed in, and only while open", () => {
    const d = (attrs: string) => ACT(`${attrs} status=pending`);
    expect(rules(d("")).filter((x) => x.startsWith("action-") && !x.startsWith("action-no-ticket"))).toEqual(["action-no-owner:x1"]);
    expect(rules(d("state=done")).filter((x) => x.startsWith("action-") && !x.startsWith("action-no-ticket"))).toEqual([]);
    expect(rules(d("state=blocked")).filter((x) => x.startsWith("action-") && !x.startsWith("action-no-ticket"))).toEqual(["action-no-owner:x1"]);
    const od = (attrs: string, today?: string) => rules(d(`owner=Sam ${attrs}`), today).filter((x) => x.startsWith("action-") && !x.startsWith("action-no-ticket"));
    expect(od("due=2026-12-01"), "no clock given: never overdue").toEqual([]);
    expect(od("due=2026-12-01", "2026-12-08")).toEqual(["action-overdue:x1"]);
    expect(od("due=2026-12-08", "2026-12-08"), "due today is not overdue").toEqual([]);
    expect(od("due=2026-12-09", "2026-12-08")).toEqual([]);
    expect(od("due=2026-12-01 state=blocked", "2026-12-08"), "only open is overdue").toEqual([]);
    expect(od("due=2026-12-01 state=done", "2026-12-08")).toEqual([]);
  });
  it("the renderer never reads the clock", () => {
    for (const f of ["po-kit-view.ts"]) expect(readFileSync(join(process.cwd(), "src", f), "utf8")).not.toMatch(/new Date|Date\.now|performance\.now/);
  });
  it("is drawn in every lens: its own state word, the owner and the day, as text; the type chip says Action", () => {
    const { doc } = parse(ACT('owner="Sam & Kim" due=2026-12-14 state=blocked status=pending'));
    for (const lens of ["po", "eng", "vis"] as const) {
      const html = renderLens(doc, lens);
      expect(html, lens).toContain('data-type="action"');
      expect(html, lens).toContain('<span class="kit-w">Blocked</span>');
      expect(html, lens).toContain("Sam &amp; Kim");
      expect(html, lens).toContain('<time datetime="2026-12-14">');
      expect(html, lens).toContain(">Action</span>");
    }
  });
  it("library search finds an action by its task and by its owner, an assumption and a requirement by their text; a template placeholder is left out", () => {
    const { doc } = parse(ACT('owner="Okonkwo" status=pending') + "\n" + ASM("status=pending", "Buyers pay quickly.") + "\n" + REQ("priority=must status=pending", "Seats stay held."));
    const text = passagesOf(doc, { tags: [] }).map((p) => p.text).join("\n");
    for (const w of ["Ask support.", "Okonkwo", "Buyers pay quickly.", "Seats stay held."]) expect(text, w).toContain(w);
    const tpl = typedDoc("product-brief", { title: "B" });
    if (!tpl.ok) throw new Error("x");
    expect(passagesOf(parseDoc(tpl.source, "b.md").doc, { tags: [] }).map((p) => p.text).join("\n")).not.toMatch(/Replace this/);
  });
  it("is in the graph with a colour of its own, and in the page's data-type rules", () => {
    const { doc } = parse(ACT("status=pending"));
    expect(buildGraph(doc).nodes[0]!.type).toBe("action");
    const html = renderDoc(doc);
    expect(html).toContain('[data-type="action"]{--k:var(--k-action)}');
    expect(html).toMatch(/@media \(forced-colors:active\)[\s\S]*\.kit-state i\{forced-color-adjust:none/);
    expect(html).toMatch(/@media print[\s\S]*\.kit-state i\{print-color-adjust:exact/);
  });
  it("the docto add command takes --owner and --due, and says so in --help", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-kit-")), "k.md");
    const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000 });
    expect(run("new", f, "--title", "Kit", "--section", "actions:Actions").status).toBe(0);
    const added = run("add", "action", f, "--section", "actions", "--text", "Ask support.", "--owner", "Sam", "--due", "2026-12-14");
    expect(added.status, added.stderr).toBe(0);
    const doc = parseDoc(readFileSync(f, "utf8"), f).doc;
    expect(doc.records[0]).toMatchObject({ type: "action", status: "pending", action: { owner: "Sam", due: "2026-12-14", state: "open" } });
    expect(run("add", "action", f, "--section", "actions", "--text", "x", "--due", "soon").status).not.toBe(0);
    expect(run("add", "action", "--help").stdout).toMatch(/--owner/);
    // check passes today in: an overdue open action is a warning (DOCTO_NOW pins the clock).
    const chk = spawnSync("node", [cli, "check", f], { encoding: "utf8", env: { ...process.env, DOCTO_NOW: "2026-12-20T12:00:00Z" } });
    expect(chk.stdout + chk.stderr).toMatch(/action-overdue|was due 2026-12-14/);
  });
});

const ASM = (attrs: string, text = "Buyers pay within ten minutes.") => `:::assumption{id=s1 section=a ${attrs}}\n${text}\n:::\n`;
const EV = (forId: string) => `:::evidence{id=e1 section=a for=${forId} src="orders export" status=pending}\n214 of 9,120 orders.\n:::\n`;

describe("item 2: assumption", () => {
  it("defaults to unchecked; holds and broken read; a bad state is refused; the text is required", () => {
    expect(rec(ASM("status=pending"), "s1").assumption).toEqual({ state: "unchecked" });
    expect(rec(ASM("state=holds status=pending"), "s1").assumption).toEqual({ state: "holds" });
    expect(rec(ASM("state=broken status=pending"), "s1").extra).toEqual({});
    expect(msgs(parse(ASM("state=true status=pending")))).toMatch(/invalid state "true"/);
    expect(msgs(parse(":::assumption{id=s1 section=a}\n:::\n"))).toMatch(/assumption needs text/);
  });
  it("evidence may point at an assumption (for=), and the graph draws the edge; a requirement or action is refused", () => {
    const withEv = ASM("status=pending") + "\n" + EV("s1");
    expect(parse(withEv).errors).toEqual([]);
    expect(buildGraph(parse(withEv).doc).edges.some((e) => e.kind === "evidence" && e.to === "s1")).toBe(true);
    const add = runOp(HEAD + ASM("status=pending"), "d.md", "add-evidence", { for: "s1", text: "A log line.", src: "log" });
    expect(add.ok).toBe(true);
    const req = `:::requirement{id=q1 section=a priority=must status=pending}\nKeep the seat.\n:::\n`;
    expect(runOp(HEAD + req, "d.md", "add-evidence", { for: "q1", text: "x", src: "y" }).ok).toBe(false);
    expect(runOp(HEAD + ASM("status=pending") + "\n" + EV("s1"), "d.md", "set", { id: "e1", key: "for", value: "q1" }).ok).toBe(false);
  });
  it("lint: holds with no evidence warns; evidence, a ref, or any other state does not", () => {
    const f = (b: string) => rules(b).filter((x) => x.startsWith("assumption-"));
    expect(f(ASM("state=holds status=pending"))).toEqual(["assumption-no-evidence:s1"]);
    expect(f(ASM("state=holds status=pending") + "\n" + EV("s1"))).toEqual([]);
    expect(f(ASM("state=holds status=pending refs=github:a/b#1"))).toEqual([]);
    expect(f(ASM("status=pending"))).toEqual([]);
    expect(f(ASM("state=broken status=pending"))).toEqual([]);
  });
  it("add-assumption is pending; set state works; an approved assumption set to holds goes back to pending", () => {
    const base = HEAD.trimEnd() + "\n";
    const r = ok(runOp(base, "d.md", "add-assumption", { section: "a", text: "Buyers pay in ten minutes.", state: "holds" }));
    expect(parseDoc(r.source, "d.md").doc.records[0]).toMatchObject({ status: "pending", assumption: { state: "holds" } });
    expect(runOp(base, "d.md", "add-assumption", { section: "a", text: "x", state: "open" }).ok).toBe(false);
    const appr = HEAD + ASM("status=approved approved_by=Blake approved_on=2026-12-01");
    const s = ok(runOp(appr, "d.md", "set", { id: "s1", key: "state", value: "holds" }));
    expect(parseDoc(s.source, "d.md").doc.records[0]!.status).toBe("pending");
    expect(s.source).not.toMatch(/approved_by/);
  });
  it("is drawn in every lens with its state as a word", () => {
    const { doc } = parse(ASM("state=broken status=pending"));
    for (const lens of ["po", "eng", "vis"] as const) {
      const html = renderLens(doc, lens);
      expect(html, lens).toContain('kit-s-broken');
      expect(html, lens).toContain('<span class="kit-w">Broken</span>');
    }
  });
});

const REQ = (attrs: string, text = "A held seat stays held while the bank answers.") => `:::requirement{id=q1 section=a ${attrs}}\n${text}\n:::\n`;

describe("item 3: requirement", () => {
  it("reads priority and state; state defaults to open; no priority is allowed to parse", () => {
    expect(rec(REQ("priority=must status=pending"), "q1").requirement).toEqual({ priority: "must", state: "open" });
    expect(rec(REQ("state=met status=pending"), "q1").requirement).toEqual({ state: "met" });
    expect(rec(REQ("priority=could state=dropped status=pending"), "q1").extra).toEqual({});
    for (const bad of ["priority=urgent", "priority=", "state=done", "state=unchecked"]) expect(parse(REQ(`${bad} status=pending`)).errors.length, bad).toBeGreaterThan(0);
    expect(msgs(parse(":::requirement{id=q1 section=a}\n:::\n"))).toMatch(/requirement needs text/);
  });
  it("lint: no priority", () => {
    expect(rules(REQ("status=pending")).filter((x) => x.startsWith("requirement-"))).toEqual(["requirement-no-priority:q1"]);
    expect(rules(REQ("priority=should status=pending")).filter((x) => x.startsWith("requirement-"))).toEqual([]);
  });
  it("links a claim two ways the doc already has: a [text](#id) link in its text is an edge, and refs= is read", () => {
    const body = `:::claim{id=c1 section=a status=pending}\nHolds expire early.\n:::\n\n` + REQ("priority=must status=pending refs=github:a/b#1", "Cover [the claim](#c1).");
    const { doc, errors } = parse(body);
    expect(errors).toEqual([]);
    expect(buildGraph(doc).edges.some((e) => e.from === "q1" && e.to === "c1")).toBe(true);
    expect(doc.records[1]!.refs).toHaveLength(1);
  });
  it("add-requirement and set: pending; priority and state checked; approved goes back to pending on a change", () => {
    const base = HEAD.trimEnd() + "\n";
    const r = ok(runOp(base, "d.md", "add-requirement", { section: "a", text: "Keep the seat.", priority: "must" }));
    expect(parseDoc(r.source, "d.md").doc.records[0]).toMatchObject({ status: "pending", requirement: { priority: "must", state: "open" } });
    expect(runOp(base, "d.md", "add-requirement", { section: "a", text: "x", priority: "urgent" }).ok).toBe(false);
    expect(runOp(base, "d.md", "add-requirement", { section: "a", text: "x", owner: "Sam" }).ok).toBe(false);
    const appr = HEAD + REQ("priority=must status=approved approved_by=Blake approved_on=2026-12-01");
    const s = ok(runOp(appr, "d.md", "set", { id: "q1", key: "priority", value: "should" }));
    expect(parseDoc(s.source, "d.md").doc.records[0]!.status).toBe("pending");
  });
  it("is drawn in every lens with priority and state as words, a dropped one struck through in text not colour", () => {
    const { doc } = parse(REQ("priority=must state=dropped status=pending"));
    for (const lens of ["po", "eng", "vis"] as const) {
      const html = renderLens(doc, lens);
      expect(html, lens).toContain('<span class="kit-v">Must</span>');
      expect(html, lens).toContain('<span class="kit-w">Dropped</span>');
    }
  });
});

const NINE = `:::claim{id=c1 section=a status=approved}\nOne.\n:::\n\n`;

describe("item 4: the doc status line", () => {
  const kit = (extra = "") => NINE
    + `:::action{id=x1 section=a status=approved}\nAsk.\n:::\n\n:::action{id=x2 section=a state=done status=approved}\nDone.\n:::\n\n`
    + `:::assumption{id=s1 section=a status=approved}\nA.\n:::\n\n:::requirement{id=q1 section=a priority=must status=approved}\nR.\n:::\n\n:::requirement{id=q2 section=a priority=must state=met status=approved}\nR2.\n:::\n` + extra;
  it("says each count in words, leaves a zero out, and reads All records reviewed when there is nothing left", () => {
    expect(statusLineText(parse(kit()).doc)).toBe("1 open action, 1 unchecked assumption, 1 open requirement");
    expect(statusLineText(parse(kit("\n:::claim{id=c9 section=a status=pending}\nP.\n:::\n")).doc)).toBe("1 pending, 1 open action, 1 unchecked assumption, 1 open requirement");
    const clear = kit().replace("Ask.", "Ask.").replace(":::action{id=x1 section=a status=approved}", ":::action{id=x1 section=a state=done status=approved}").replace(":::assumption{id=s1 section=a status=approved}", ":::assumption{id=s1 section=a state=holds status=approved}").replace(":::requirement{id=q1 section=a priority=must status=approved}", ":::requirement{id=q1 section=a priority=must state=met status=approved}");
    expect(statusLineText(parse(clear).doc)).toBe("All records approved");
    expect(statusLineText(parse(kit("\n:::action{id=x3 section=a owner=Sam status=approved}\nB.\n:::\n:::action{id=x4 section=a status=approved}\nC.\n:::\n")).doc)).toMatch(/^3 open actions/);
  });
  it("plural and singular, and only counts what a reader can see (hidden records are not counted)", () => {
    expect(statusLineText(parse(kit("\n:::requirement{id=q3 section=a visibility=hidden status=approved}\nH.\n:::\n")).doc)).toBe("1 open action, 1 unchecked assumption, 1 open requirement");
    expect(statusLineText(parse(kit("\n:::requirement{id=q3 section=a status=approved}\nH.\n:::\n")).doc)).toContain("2 open requirements");
  });
  it("says approved only when every record is (P9, 74aa88c), and says nothing for a doc with no record to count", () => {
    for (const body of [kit(), kit("\n:::claim{id=c9 section=a status=pending}\nP.\n:::\n")]) expect(statusLineText(parse(body).doc)).not.toMatch(/approved/i);
    expect(statusLineText(parse(NINE).doc)).toBe("All records approved");
    expect(statusLineText(parse("").doc)).toBe("");
    expect(statusLineHtml(parse("").doc)).toBe("");
  });
  it("is one line under the title, outside the lens content, the same in every lens, and in the calm view too", () => {
    const { doc } = parse(kit("\n:::claim{id=c9 section=a status=pending}\nP.\n:::\n"));
    for (const assets of [undefined, { simple: true, standalone: true }]) {
      const html = renderDoc(doc, undefined, assets);
      expect(html.match(/id="doc-sl"/g)).toHaveLength(1);
      expect(html.indexOf("<h1>")).toBeLessThan(html.indexOf('id="doc-sl"'));
      expect(html.indexOf('id="doc-sl"')).toBeLessThan(html.indexOf("<main"));
      expect(html.slice(html.indexOf('id="doc-sl"'), html.indexOf("<main")).replace(/<[^>]+>/g, "")).toContain("1 open action, 1 unchecked assumption, 1 open requirement");
      // Review N in the top bar says how many need review: the status line does not say it twice (walkthrough B, wave 2).
      expect(html.slice(html.indexOf('id="doc-sl"'), html.indexOf("<main")).replace(/<[^>]+>/g, "")).not.toMatch(/\d+ pending,/);
      // The Review N button moved into the Menu (cb938ab): nothing to assert here.
    }
  });
  it("the registry decides which counts a type shows: a doc with no type shows every count", () => {
    expect(statusCountsFor(undefined)).toEqual(["pending", "actions", "assumptions", "requirements"]);
    expect(statusCountsFor("technical")).toEqual(["pending"]);
    expect(DOC_TYPE_INFO["product-brief"].statusLine).toEqual(["pending", "actions", "assumptions", "requirements"]);
    const typedDocOf = parseDoc(HEAD.replace("title: Seat holds", "title: Seat holds\ntype: technical") + kit("\n:::claim{id=c9 section=a status=pending}\nP.\n:::\n"), "d.md").doc;
    expect(typedDocOf.type).toBe("technical");
    expect(statusLineText(typedDocOf)).toBe("1 pending");
    expect(parseDoc(HEAD.replace("title: Seat holds", "title: T\ntype: nonsense") + NINE, "d.md").doc.warnings?.[0]?.message).toMatch(/frontmatter type "nonsense" ignored/);
  });
  it("product-brief: the doc type has its sections, every record pending and marked template, and type: in its frontmatter", () => {
    const res = typedDoc("product-brief", { title: "Brief" });
    if (!res.ok) throw new Error(res.errors.join());
    const { doc, errors } = parseDoc(res.source, "b.md");
    expect(errors).toEqual([]);
    expect(doc.type).toBe("product-brief");
    expect(doc.sections.map((s) => s.title)).toEqual(["Problem", "Requirements", "Assumptions", "Actions", "Decide"]);
    expect(doc.records.every((r) => r.status === "pending" && r.extra.template === "1")).toBe(true);
    expect(new Set(doc.records.map((r) => r.type))).toEqual(new Set(["problem", "requirement", "assumption", "action", "decision"]));
    expect(res.source).not.toMatch(/approved/);
    expect(statusLineText(doc)).toBe(`${doc.records.length} pending, 1 open action, 1 unchecked assumption, 2 open requirements`);
  });
});

// ---- critic round 1 ----

const STAMP = "status=approved approved_by=Blake approved_on=2026-12-08";
const calm = (fm: string, body: string) => parseDoc(HEAD.replace("title: Seat holds", `title: Seat holds${fm}`) + body, "d.md").doc;
const BLOCKED = `:::action{id=x1 section=a owner=Sam state=blocked ${STAMP}}\nAsk the bank.\n:::\n\n`;
const BROKEN = `:::assumption{id=s1 section=a state=broken ${STAMP}}\nBuyers pay.\n:::\n\n`;
const FINE = `:::claim{id=c1 section=a ${STAMP}}\nOne.\n:::\n`;

describe("round 1, finding 1: a blocked action or a broken assumption is never behind an all-clear", () => {
  it("is counted first in every doc type, the registry cannot hide it", () => {
    for (const fm of ["", "\ntype: technical", "\ntype: data-report", "\ntype: research-brief", "\ntype: product-brief"]) {
      expect(statusLineText(calm(fm, BLOCKED + BROKEN + FINE)), fm).toBe("1 blocked action, 1 broken assumption");
    }
    expect(statusLineText(calm("\ntype: technical", BLOCKED + FINE + `:::action{id=x2 section=a owner=Kim state=blocked ${STAMP}}\nB.\n:::\n`))).toBe("2 blocked actions");
    expect(statusLineText(calm("\ntype: technical", BROKEN.replace("id=s1", "id=s1") + FINE.replace("status=approved", "status=pending").replace(/approved_by=Blake approved_on=2026-12-08/, "")))).toBe("1 broken assumption, 1 pending");
    expect(statusLineText(calm("", BLOCKED + FINE.replace("status=approved", "status=pending").replace(/approved_by=Blake approved_on=2026-12-08/, "")))).toBe("1 blocked action, 1 pending");
  });
  it("All records reviewed only when nothing is pending, blocked or broken; a hidden one is not counted", () => {
    expect(statusLineText(calm("", FINE))).toBe("All records approved");
    expect(statusLineText(calm("", FINE + BLOCKED.replace("state=blocked", "state=blocked visibility=hidden")))).toBe("All records approved");
    expect(statusLineText(calm("", FINE + BLOCKED.replace("state=blocked", "state=done")))).toBe("All records approved");
    expect(statusLineText(calm("", FINE + BROKEN.replace("state=broken", "state=holds")))).toBe("All records approved");
  });
  it("the page does not say Approved by NAME beside a blocked action or a broken assumption", () => {
    const page = (body: string) => renderDoc(calm("", body), undefined, { standalone: true });
    // The doc's own line: R4-1 (12656dc) folds the one approver into the status slot; each record's own stamp is a different thing.
    const slot = (html: string) => /<span class="sl-p">([^<]*)<\/span>/.exec(html)?.[1];
    expect(slot(page(FINE))).toBe("All 1 approved by Blake, 8 Dec 2026");
    expect(slot(page(FINE + BLOCKED))).toBe("1 blocked action");
    expect(slot(page(FINE + BROKEN))).toBe("1 broken assumption");
    for (const html of [page(FINE + BLOCKED), page(FINE + BROKEN)]) expect(html.match(/<div class="doc-sl"[\s\S]*?<\/div>/)![0]).not.toMatch(/approved/i);
  });
});

import { approvalLeak } from "../src/approval-leak.js";
import { withoutRevivedApprovals } from "../src/edit.js";

describe("round 1, finding 2: the approval backstop reads the new fields", () => {
  const one = (type: string, attrs: string, text = "Ask.") => `${HEAD}:::${type}{id=r1 section=a ${attrs} ${STAMP}}\n${text}\n:::\n`;
  const pairs: [string, string, string][] = [
    ["action state", one("action", "owner=Sam"), one("action", "owner=Sam state=done")],
    ["action owner", one("action", "owner=Sam"), one("action", "owner=Kim")],
    ["action due", one("action", "owner=Sam due=2026-12-14"), one("action", "owner=Sam due=2026-12-20")],
    ["assumption state", one("assumption", ""), one("assumption", "state=holds")],
    ["requirement priority", one("requirement", "priority=must"), one("requirement", "priority=could")],
    ["requirement state", one("requirement", "priority=must"), one("requirement", "priority=must state=dropped")],
    ["decision state", one("decision", "state=made decided_by=Dana date=2026-12-01 source=verbal"), one("decision", "state=rejected decided_by=Dana date=2026-12-01 source=verbal")],
    ["decision decided_by", one("decision", "state=made decided_by=Dana date=2026-12-01 source=verbal"), one("decision", "state=made decided_by=Kim date=2026-12-01 source=verbal")],
  ];
  it.each(pairs)("%s changed under a kept approval and stamp is caught", (_n, before, after) => {
    expect(parseDoc(before, "d.md").errors).toEqual([]);
    expect(parseDoc(after, "d.md").errors).toEqual([]);
    expect(approvalLeak(before, after, "d.md")).toMatch(/approved, stamped or rewritten/);
  });
  it.each(pairs)("%s: withoutRevivedApprovals does not bring it back approved", (_n, before, after) => {
    const r = withoutRevivedApprovals(before, after, "d.md");
    if (r.ok) {
      const rec = parseDoc(r.source, "d.md").doc.records[0]!;
      expect(rec.status).toBe("pending");
      expect(r.source).not.toMatch(/approved_by|approved_on/);
    }
  });
  it("made and superseded are one state to the backstop: the derived strike on an older decision is not a leak, a rejection is", () => {
    const d = (state: string) => one("decision", `state=${state} decided_by=Dana date=2026-12-01 source=verbal`);
    expect(approvalLeak(d("made"), d("superseded"), "d.md")).toBeUndefined();
    expect(approvalLeak(d("superseded"), d("made"), "d.md")).toBeUndefined();
    expect(approvalLeak(d("made"), d("proposed"), "d.md")).toMatch(/approved, stamped or rewritten/);
    expect(approvalLeak(d("superseded"), d("rejected"), "d.md")).toMatch(/approved, stamped or rewritten/);
  });
  it("an unchanged approved record is not a leak (the check is not tripped by the new fields themselves)", () => {
    for (const [, before] of pairs) expect(approvalLeak(before, before, "d.md")).toBeUndefined();
  });
});

import { pinnedDay } from "../src/decisions.js";

describe("round 1, finding 3: DOCTO_NOW is read as the day it says, in any time zone", () => {
  const f = join(mkdtempSync(join(tmpdir(), "docto-now-")), "k.md");
  writeFileSync(f, HEAD + ACT("owner=Sam due=2026-12-19 status=pending"));
  const check = (now: string, tz = "America/New_York") => spawnSync("node", [cli, "check", f], { encoding: "utf8", env: { ...process.env, DOCTO_NOW: now, TZ: tz } });
  it("a bare day is that day: overdue the day after, in New York and in Auckland, never a day early", () => {
    for (const tz of ["America/New_York", "Pacific/Auckland", "UTC"]) {
      expect(check("2026-12-20", tz).stdout + check("2026-12-20", tz).stderr, tz).toMatch(/action-overdue|was due 2026-12-19/);
      const same = check("2026-12-19", tz);
      expect(same.stdout + same.stderr, `${tz}: due today is not overdue`).not.toMatch(/was due/);
    }
  });
  it("a full ISO time is converted; garbage and impossible days are refused with an error, not read as a clock", () => {
    expect(check("2026-12-21T12:00:00Z", "UTC").stdout + "").toMatch(/action-overdue|was due 2026-12-19/);
    for (const bad of ["garbage", "2026-02-30", "2026-12-2", "12/20/2026", "2026-12-20 junk"]) {
      const r = check(bad);
      expect(r.status, bad).not.toBe(0);
      expect(r.stderr, bad).toMatch(/DOCTO_NOW/);
    }
  });
  it("pinnedDay: a bare day is returned as written, with no Date involved", () => {
    expect(pinnedDay("2026-12-20", new Date("2030-01-01T00:00:00Z"))).toEqual({ day: "2026-12-20" });
    expect(pinnedDay(undefined, new Date(2030, 0, 5))).toEqual({ day: "2030-01-05" });
    expect(pinnedDay("", new Date(2030, 0, 5))).toEqual({ day: "2030-01-05" });
    expect(pinnedDay("2026-12-20T10:00:00Z")).toHaveProperty("day");
    expect(pinnedDay("nope")).toHaveProperty("error");
    expect(pinnedDay("2026-13-01")).toHaveProperty("error");
  });
});

describe("round 1, finding 4 and 5: an owner holds no invisible character, raw or as an entity", () => {
  // Real characters, not escapes written out: U+00AD soft hyphen, U+061C Arabic letter mark, U+180E Mongolian vowel separator, U+2060 to U+2064 word joiner and the invisible operators, plus the ones already refused.
  const HIDDEN = ["\u00ad", "\u061c", "\u180e", "\u2060", "\u2061", "\u2062", "\u2063", "\u2064", "\u200b", "\u200d", "\u200e", "\u202a", "\u202e", "\u2066", "\u2069", "\ufeff"];
  const entity = (c: string) => `&#x${c.codePointAt(0)!.toString(16).toUpperCase()};`;
  it("parse refuses each one written raw and as a hex or decimal entity", () => {
    for (const c of HIDDEN) {
      for (const form of [c, entity(c), `&#${c.codePointAt(0)};`]) {
        expect(parse(ACT(`owner="Sa${form}m" status=pending`)).errors.length, `U+${c.codePointAt(0)!.toString(16)} as ${form.length === 1 ? "raw" : form}`).toBeGreaterThan(0);
      }
    }
    expect(parse(ACT('owner="Sam Okonkwo" status=pending')).errors).toEqual([]);
  });
  it("add and set refuse them too, and write nothing", () => {
    const base = HEAD.trimEnd() + "\n";
    for (const c of HIDDEN) {
      expect(runOp(base, "d.md", "add-action", { section: "a", text: "x", owner: `Sa${c}m` }).ok, `add U+${c.codePointAt(0)!.toString(16)}`).toBe(false);
      expect(runOp(HEAD + ACT("owner=Sam status=pending"), "d.md", "set", { id: "x1", key: "owner", value: `Sa${c}m` }).ok, `set U+${c.codePointAt(0)!.toString(16)}`).toBe(false);
    }
  });
  it("decided_by shares the rule", () => {
    expect(parse(`:::decision{id=d1 section=a decided_by="Da\u2060na" status=pending}\nX.\n:::\n`).errors.length).toBeGreaterThan(0);
  });
});

describe("round 1, finding 6: --help says which kit fields drop an approval", () => {
  it("the set line names owner, due, state and priority on the new types", () => {
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8" }).stdout;
    const line = help.split("\n").find((l) => l.includes("An approval is of what the record said")) ?? "";
    expect(line).toMatch(/an action's owner, due or state/);
    expect(line).toMatch(/an assumption's state/);
    expect(line).toMatch(/a requirement's priority or state/);
  });
});
