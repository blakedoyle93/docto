import { describe, it, expect } from "vitest";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { lintDoc } from "../src/lint.js";
import { runOp } from "../src/edit.js";
import { badName, decisionModel, detectSource, isDate, shortDate, sourceUrl } from "../src/decisions.js";
import { buildGraph } from "../src/graph.js";

const FM = `---
title: T
sections:
  - id: s
    title: S
---
`;
const dec = (attrs: string, body = "We do X.") => `\n:::decision{id=d1 section=s ${attrs}}\n${body}\n:::\n`;
const errs = (src: string) => parseDoc(src, "a.md").errors.map(formatError);

describe("decision attributes", () => {
  it("parses date, decided_by, state, source, url and supersedes", () => {
    const src = `${FM}
:::decision{id=d0 section=s date=2026-12-01 source=meeting}
Old.
:::

:::decision[New]{id=d1 section=s date=2026-12-05 decided_by="Priya Rao" state=made source=slack url="https://acme.slack.com/archives/C1/p2" supersedes=d0}
New.
:::
`;
    const { doc, errors } = parseDoc(src, "a.md");
    expect(errors).toEqual([]);
    expect(doc.records[1]?.decision).toEqual({ date: "2026-12-05", by: "Priya Rao", state: "made", source: "slack", url: "https://acme.slack.com/archives/C1/p2", supersedes: "d0" });
    expect(doc.records[0]?.decision).toEqual({ state: "made", date: "2026-12-01", source: "meeting" });
    expect(doc.records[1]?.extra).toEqual({});
  });

  it("defaults state to made and keeps the review status separate", () => {
    const { doc, errors } = parseDoc(FM + dec("status=pending state=proposed"), "a.md");
    expect(errors).toEqual([]);
    expect(doc.records[0]?.status).toBe("pending");
    expect(doc.records[0]?.decision?.state).toBe("proposed");
    expect(parseDoc(FM + dec(""), "a.md").doc.records[0]?.decision).toEqual({ state: "made" });
  });

  it("reports bad attributes with the record's line number", () => {
    // FM is 6 lines, then a blank line, so the decision opens on line 8.
    expect(errs(FM + dec("date=2026-02-30"))).toEqual([`a.md:8: d1: date "2026-02-30" is not a real date written YYYY-MM-DD`]);
    expect(errs(FM + dec("date=5-Dec"))[0]).toMatch(/^a\.md:8: d1: date/);
    expect(errs(FM + dec('date="2026-12-05 "'))[0]).toMatch(/date/);
    expect(errs(FM + dec("state=done"))).toEqual([`a.md:8: d1: invalid state "done" (use proposed, made, superseded, rejected)`]);
    expect(errs(FM + dec("source=fax"))[0]).toMatch(/^a\.md:8: d1: invalid source "fax"/);
    expect(errs(FM + dec("supersedes=nope"))).toEqual([`a.md:8: d1: "supersedes" points at unknown id "nope"`]);
    expect(errs(FM + dec("supersedes=d1"))).toEqual([`a.md:8: d1: a decision cannot supersede itself`]);
    expect(errs(FM + dec('url="https://x.example/a"'))[0]).toMatch(/url needs a source kind/);
  });

  it("supersedes must name a decision", () => {
    const src = `${FM}\n:::claim{id=c1 section=s}\nx\n:::\n${dec("supersedes=c1")}`;
    expect(errs(src)).toEqual([`a.md:12: d1: "supersedes" must name a decision, "c1" is a claim`]);
  });

  it("rejects a supersedes cycle, at every record in the loop", () => {
    const src = `${FM}
:::decision{id=a section=s supersedes=c}
A
:::

:::decision{id=b section=s supersedes=a}
B
:::

:::decision{id=c section=s supersedes=b}
C
:::
`;
    const e = errs(src);
    expect(e).toHaveLength(3);
    expect(e[0]).toBe(`a.md:8: a: "supersedes" makes a cycle (a -> c -> b -> a)`);
    expect(e[1]).toMatch(/^a\.md:12: b: /);
    // A chain that only leads into a loop is not itself a cycle.
    const tail = `${src}\n:::decision{id=d section=s supersedes=a}\nD\n:::\n`;
    expect(errs(tail)).toHaveLength(3);
  });

  it("hostile decided_by is a parse error, never markup", () => {
    for (const bad of ["<script>alert(1)</script>", "&lt;b&gt;x", "a`b", "[x](javascript:1)", "x}{y", "a" + String.fromCharCode(0x202e) + "b", "a\u0007b", "x".repeat(81), "**bold**", " "]) {
      const e = errs(FM + dec(`decided_by="${bad}"`));
      expect(e.join("\n"), JSON.stringify(bad)).toMatch(/decided_by|content outside|unknown record/);
      expect(parseDoc(FM + dec(`decided_by="${bad}"`), "a.md").doc.records[0]?.decision?.by, bad).toBeUndefined();
    }
    expect(errs(FM + dec(`decided_by="Zoë O'Brien-Smith, R&D (ops)"`))).toEqual([]);
    expect(badName('a"b')).toMatch(/plain text/);
  });

  it("hostile url is a parse error", () => {
    for (const bad of ["javascript:alert(1)", "http://x.example/a", "data:text/html,x", "https://user:pw@x.example/", "//x.example", "https://x.example/a b", "https://x.example/<script>", `https://x.example/${"a".repeat(500)}`, "not a url"]) {
      const e = errs(FM + dec(`source=slack url="${bad}"`));
      expect(e.join("\n"), bad).toMatch(/d1: url /);
      expect(parseDoc(FM + dec(`source=slack url="${bad}"`), "a.md").doc.records[0]?.decision?.url, bad).toBeUndefined();
    }
    expect(sourceUrl("https://acme.atlassian.net/browse/CHK-431")).toEqual({ href: "https://acme.atlassian.net/browse/CHK-431" });
    expect(sourceUrl("JAVASCRIPT:alert(1)")).toHaveProperty("error");
  });

  it("isDate and shortDate", () => {
    expect(isDate("2024-02-29")).toBe(true);
    expect(isDate("2026-02-29")).toBe(false);
    expect(isDate("2026-13-01")).toBe(false);
    expect(isDate("2026-1-1")).toBe(false);
    expect(isDate("2026-12-05\n")).toBe(false);
    expect(shortDate("2026-12-05")).toBe("5 Dec");
    expect(shortDate("2026-12-05", true)).toBe("5 Dec 2026");
  });

  it("detects the source kind from a pasted link", () => {
    expect(detectSource("https://acme.slack.com/archives/C1/p2")).toBe("slack");
    expect(detectSource("https://www.notion.so/Spec-abc")).toBe("notion");
    expect(detectSource("https://linear.app/acme/issue/ENG-12")).toBe("ticket");
    expect(detectSource("https://acme.atlassian.net/browse/CHK-431")).toBe("ticket");
    expect(detectSource("https://github.com/a/b/issues/3")).toBe("ticket");
    expect(detectSource("https://github.com/a/b")).toBeNull();
    expect(detectSource("https://evilslack.com/x")).toBeNull();
    expect(detectSource("https://slack.com.evil.example/x")).toBeNull();
    expect(detectSource("javascript:alert(1)//slack.com")).toBeNull();
    expect(detectSource("")).toBeNull();
  });
});

describe("decisions carry evidence", () => {
  const src = `${FM}${dec("date=2026-12-05 source=verbal")}`;
  it("add-evidence accepts a decision and the graph links them", () => {
    const r = runOp(src, "a.md", "add-evidence", { for: "d1", text: "Load test showed it.", src: "bench.md" });
    if (!r.ok) throw new Error(r.errors.join());
    const { doc, errors } = parseDoc(r.source, "a.md");
    expect(errors).toEqual([]);
    const ev = doc.records.find((x) => x.type === "evidence");
    expect(ev?.for).toBe("d1");
    expect(ev?.section).toBe("s");
    expect(buildGraph(doc).edges).toContainEqual({ from: ev?.id, to: "d1", kind: "evidence" });
  });
  it("add-evidence still refuses other types", () => {
    const withRisk = `${src}\n:::risk{id=r1 section=s}\nx\n:::\n`;
    const r = runOp(withRisk, "a.md", "add-evidence", { for: "r1", text: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/must support a claim, a decision or an assumption/);
  });
});

describe("decision lint", () => {
  const lint = (src: string) => lintDoc(parseDoc(src, "a.md").doc).map((w) => `${w.line}:${w.rule}`);
  it("warns on a decision with no date or no source", () => {
    expect(lint(FM + dec(""))).toEqual(["8:decision-no-date", "8:decision-no-source"]);
    expect(lint(FM + dec("date=2026-12-05"))).toEqual(["8:decision-no-source"]);
    expect(lint(FM + dec("source=verbal"))).toEqual(["8:decision-no-date"]);
    expect(lint(FM + dec("date=2026-12-05 source=verbal"))).toEqual([]);
  });
});

describe("decisionModel", () => {
  const doc = (fm: string, body: string) => parseDoc(`---\ntitle: T\n${fm}sections:\n  - id: s\n    title: S\n---\n${body}`, "a.md");
  const BODY = `
:::claim{id=c1 section=s}
Ten minutes.
:::

:::decision{id=d-a section=s date=2026-12-04 source=meeting}
Hold for ten minutes.
:::

:::decision{id=d-b section=s date=2026-12-05 source=slack supersedes=d-a}
Hold for fifteen, see [the claim](#c1).
:::

:::decision{id=d-c section=s date=2026-12-06 source=verbal state=proposed}
Maybe twenty.
:::

:::decision{id=d-d section=s}
Undated.
:::
`;
  it("marks a superseded decision and orders the trail by date", () => {
    const { doc: d, errors } = doc("", BODY);
    expect(errors).toEqual([]);
    const m = decisionModel(d);
    expect(m.dated.map((t) => t.r.id)).toEqual(["d-a", "d-b", "d-c"]);
    expect(m.undated.map((t) => t.r.id)).toEqual(["d-d"]);
    expect(m.newest.map((t) => t.r.id)).toEqual(["d-c", "d-b", "d-a", "d-d"]);
    const a = m.items.find((t) => t.r.id === "d-a");
    expect(a?.state).toBe("superseded");
    expect(a?.replacedBy?.id).toBe("d-b");
    expect(m.items.find((t) => t.r.id === "d-b")?.replaces?.id).toBe("d-a");
  });
  it("has a trail but no 'since this doc' when the doc does not say when it was created or shared", () => {
    const m = decisionModel(doc("", BODY).doc);
    expect(m.baseline).toBeUndefined();
    expect(m.baselineKind).toBeUndefined();
    expect(m.since).toEqual([]);
    expect(m.changed.size).toBe(0);
    expect(m.dated).toHaveLength(3);
    expect(m.items.find((t) => t.r.id === "d-a")?.state).toBe("superseded");
  });
  it("uses created:, and with shared: counts only non-proposed decisions", () => {
    const c = decisionModel(doc("created: 2026-12-01\n", BODY).doc);
    expect(c.baselineKind).toBe("created");
    expect(c.since.map((t) => t.r.id)).toEqual(["d-a", "d-b", "d-c"]);
    const s = decisionModel(doc("created: 2026-12-01\nshared: 2026-12-05\n", BODY).doc);
    expect(s.baselineKind).toBe("shared");
    expect(s.since.map((t) => t.r.id)).toEqual(["d-b"]);
  });
  it("same-day ties: on the shared date counts as since, on the created date does not", () => {
    const shared = decisionModel(doc("shared: 2026-12-05\n", BODY).doc);
    expect(shared.after("2026-12-05")).toBe(true);
    expect(shared.after("2026-12-04")).toBe(false);
    expect(shared.since.map((t) => t.r.id)).toEqual(["d-b"]);
    expect(shared.changed.get("d-a")).toEqual({ date: "2026-12-05", by: "d-b" });
    const created = decisionModel(doc("created: 2026-12-05\n", BODY).doc);
    expect(created.after("2026-12-05")).toBe(false);
    expect(created.since.map((t) => t.r.id)).toEqual(["d-c"]);
    expect(created.changed.size).toBe(0);
  });
  it("lists what a later decision changed: the superseded decision and any record it links", () => {
    const m = decisionModel(doc("created: 2026-12-01\n", BODY).doc);
    expect([...m.changed]).toEqual([["c1", { date: "2026-12-05", by: "d-b" }], ["d-a", { date: "2026-12-05", by: "d-b" }]]);
  });
  it("two decisions superseding the same one: the later-dated wins, and lint warns", () => {
    const two = (first: string, second: string) => doc("created: 2026-12-01\n", `
:::decision{id=old section=s date=2026-12-02 source=verbal}
Old.
:::

:::decision{id=n1 section=s ${first} source=verbal supersedes=old}
First.
:::

:::decision{id=n2 section=s ${second} source=verbal supersedes=old}
Second.
:::
`).doc;
    const by = (d: ReturnType<typeof two>) => decisionModel(d).items.find((t) => t.r.id === "old")?.replacedBy?.id;
    expect(by(two("date=2026-12-06", "date=2026-12-04"))).toBe("n1");
    expect(by(two("date=2026-12-04", "date=2026-12-06"))).toBe("n2");
    expect(by(two("date=2026-12-04", "date=2026-12-04"))).toBe("n2");
    expect(by(two("date=2026-12-04", ""))).toBe("n1");
    const d = two("date=2026-12-06", "date=2026-12-04");
    expect(decisionModel(d).changed.get("old")).toEqual({ date: "2026-12-06", by: "n1" });
    const w = lintDoc(d).filter((x) => x.rule === "decision-superseded-twice");
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/^n1 and n2 both supersede old/);
    expect(lintDoc(two("date=2026-12-06", "date=2026-12-04 state=rejected")).filter((x) => x.rule === "decision-superseded-twice")).toEqual([]);
  });
  it("a rejected decision stays rejected even when something supersedes it", () => {
    const m = decisionModel(doc("created: 2026-12-01\n", BODY.replace("date=2026-12-04 source=meeting", "date=2026-12-04 source=meeting state=rejected")).doc);
    const a = m.items.find((t) => t.r.id === "d-a");
    expect(a?.state).toBe("rejected");
    expect(a?.replacedBy).toBeUndefined();
    expect(m.changed.has("d-a")).toBe(false);
  });
  it("a proposed or rejected decision does not supersede anything in the view", () => {
    const { doc: d } = doc("", BODY.replace("source=slack supersedes=d-a", "source=slack supersedes=d-a state=rejected"));
    const m = decisionModel(d);
    expect(m.items.find((t) => t.r.id === "d-a")?.state).toBe("made");
    expect(m.changed.size).toBe(0);
  });
  it("leaves hidden decisions out", () => {
    const m = decisionModel(doc("", BODY.replace("id=d-c section=s", "id=d-c section=s visibility=hidden")).doc);
    expect(m.items.map((t) => t.r.id)).not.toContain("d-c");
  });
});

describe("set: decision and conflict keys are refused on other record types", () => {
  const src = `${FM}\n:::claim{id=c1 section=s}\nx\n:::\n\n:::claim{id=c2 section=s}\ny\n:::\n\n:::decision{id=d1 section=s}\nz\n:::\n\n:::conflict{id=x1 section=s between="c1,c2"}\nThey disagree.\n:::\n`;
  const set = (id: string, key: string, value: string) => runOp(src, "a.md", "set", { id, key, value });
  it("refuses every decision key on a claim and on a conflict, valid value or not", () => {
    const cases: [string, string][] = [["state", "banana"], ["state", "made"], ["supersedes", "d1"], ["decided_by", "Tess"], ["date", "2026-12-05"], ["source", "slack"], ["url", "https://acme.slack.com/x"]];
    for (const id of ["c1", "x1"]) {
      for (const [key, value] of cases) {
        const r = set(id, key, value);
        expect(r.ok, `${id} ${key}`).toBe(false);
        if (!r.ok) expect(r.errors.join()).toMatch(new RegExp(`cannot set "${key}" on ${id}: it is a (claim|conflict), and ${key} belongs to (an? \\w+ or )*a decision( or|\\.)`));
      }
    }
  });
  it("refuses between on anything but a conflict", () => {
    for (const id of ["c1", "d1"]) {
      const r = set(id, "between", "c1,c2");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.join()).toMatch(/between belongs to a conflict/);
    }
    expect(set("x1", "between", "c2,c1").ok).toBe(true);
  });
  it("still sets them on a decision, and still validates the value", () => {
    const ok = set("d1", "state", "rejected");
    expect(ok.ok && parseDoc(ok.source, "a.md").doc.records.find((r) => r.id === "d1")?.decision?.state).toBe("rejected");
    expect(set("d1", "date", "2026-12-05").ok).toBe(true);
    expect(set("d1", "state", "banana").ok).toBe(false);
    expect(set("c1", "depth", "summary").ok).toBe(true);
  });
});

describe("add-decision with trail fields", () => {
  const base = `${FM}\n:::decision{id=d0 section=s date=2026-12-01 source=meeting}\nOld.\n:::\n\n:::claim{id=c1 section=s}\nx\n:::\n`;
  const add = (args: Record<string, string>) => runOp(base, "a.md", "add-decision", { section: "s", text: "We do Y.", ...args });
  it("writes date, decided_by, state, source, url and supersedes, and they read back", () => {
    const r = add({ date: "2026-12-05", by: "Priya Rao", state: "made", source: "ticket", url: "https://acme.atlassian.net/browse/CHK-431", supersedes: "d0" });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.source).toContain(`:::decision{id=decision-s-1 section=s audience=po,eng,vis depth=detail date=2026-12-05 decided_by="Priya Rao" state=made source=ticket url=https://acme.atlassian.net/browse/CHK-431 supersedes=d0 status=pending}`);
    const rec = parseDoc(r.source, "a.md").doc.records.find((x) => x.id === r.id);
    expect(rec?.decision).toEqual({ date: "2026-12-05", by: "Priya Rao", state: "made", source: "ticket", url: "https://acme.atlassian.net/browse/CHK-431", supersedes: "d0" });
  });
  it("guesses the source kind from the link, and asks for one when it cannot", () => {
    const r = add({ url: "https://acme.slack.com/archives/C1/p2" });
    if (!r.ok) throw new Error(r.errors.join());
    expect(parseDoc(r.source, "a.md").doc.records.find((x) => x.id === r.id)?.decision?.source).toBe("slack");
    const no = add({ url: "https://wiki.example/x" });
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.errors.join()).toMatch(/--url needs --source/);
  });
  it("refuses bad fields and writes nothing", () => {
    const cases: [Record<string, string>, RegExp][] = [
      [{ date: "2026-02-30" }, /--date/],
      [{ date: "tomorrow" }, /--date/],
      [{ state: "done" }, /--state/],
      [{ source: "fax" }, /--source/],
      [{ source: "slack", url: "javascript:alert(1)" }, /--url/],
      [{ source: "slack", url: "http://acme.slack.com/x" }, /--url must be an https link/],
      [{ supersedes: "nope" }, /--supersedes: no record/],
      [{ supersedes: "c1" }, /must be a decision/],
      [{ by: "<img src=x onerror=alert(1)>" }, /--by must be plain text/],
      [{ by: 'A" onmouseover="x' }, /--by must be plain text/],
      [{ by: "a}\n:::\n\n:::claim{id=evil section=s" }, /--by/],
      [{ by: "x".repeat(200) }, /--by is over 80/],
    ];
    for (const [args, re] of cases) {
      const r = add(args);
      expect(r.ok, JSON.stringify(args)).toBe(false);
      if (!r.ok) expect(r.errors.join(" "), JSON.stringify(args)).toMatch(re);
    }
  });
  it("a name with an entity does not come back as different text", () => {
    const r = add({ by: "A &lt;b&gt; B" });
    expect(r.ok).toBe(false);
    const ok = add({ by: "R&D, Zoë O'Brien" });
    if (!ok.ok) throw new Error(ok.errors.join());
    expect(parseDoc(ok.source, "a.md").doc.records.find((x) => x.id === ok.id)?.decision?.by).toBe("R&D, Zoë O'Brien");
  });
  it("decision fields are refused on other types", () => {
    const r = runOp(base, "a.md", "add-claim", { section: "s", text: "x", date: "2026-12-05" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/--date only applies to decision/);
  });
});
