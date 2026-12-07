// Wave D item 1: every field an add command writes can be changed afterwards with `set` (or `edit`), through the
// same checks. Replays P1 M1 (set refused count, who, alt, from, src, for, chosen, chart text) and E1 p8.
import { describe, it, expect, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { RECORD_TYPES } from "../src/records.js";
import { BODY_KEYS, currentValues, editableText, runOp, setAttr, settableHelp, settableKeys, type EditResult } from "../src/edit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

// The P1 doc in small: every record type an author creates with add.
const DOC = `---
title: Seats
sections:
  - id: problem
    title: Problem
  - id: audit
    title: Audit
---

:::problem{id=problem-problem-1 section=problem depth=summary source=slack from="Dana" date=2026-12-01}
Seats vanish at checkout.
:::

:::impact{id=impact-impact-1 section=problem who="Organisers hit" count=37 of=412 unit=organisers source="Support estimate" status=approved}
:::

:::impact{id=impact-impact-3 section=problem who="Orders lost" count=5 unit=orders}
:::

:::claim{id=claim-audit-1 section=audit}
The hold expires after HOLD_TTL_SECONDS=600.
:::

:::claim{id=claim-audit-2 section=audit}
Renewal is never called.
:::

:::evidence{id=evidence-audit-1 section=audit for=claim-audit-1 src="src/holds/ttl.ts:42" status=approved}
The constant is 600.
:::

:::decision{id=d-renew section=audit date=2026-12-02 decided_by=Jo source=verbal}
Renew the hold twice.
:::

:::options{id=options-options-1 section=audit chosen=A caption="What to do"}
criteria: effort | risk
A | Do nothing | none | high
B | Renew the hold | 2 days | low | decision=d-renew
:::

:::figure{id=figure-mock-1 section=audit src=assets/shot.png alt="Checkout page"}
40,25,Pay button
:::

:::chart{id=chart-impact-1 section=audit kind=bar x=week y=lost unit=orders source=impact-impact-1 caption="Lost orders" status=approved}
\`\`\`csv
week,lost
7 Oct,3
14 Oct,5
\`\`\`
:::

:::flow{id=flow-a-1 section=audit caption="Checkout" status=approved}
\`\`\`flow
flowchart LR
A[Cart] -->|pay| B[Paymnet]
link B claim-audit-1
\`\`\`
:::

:::sequence{id=seq-1 section=audit caption="Hold"}
\`\`\`sequence
participants Checkout, Inventory
Checkout->>Inventory: hold
\`\`\`
:::

:::timeline{id=tl-1 section=audit caption="When"}
\`\`\`timeline
2026-01 | Start
\`\`\`
:::

:::diagram{id=dg-1 section=audit caption="Shape"}
\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`
:::
`;

const ok = (r: EditResult) => {
  if (!r.ok) throw new Error(r.errors.join(" | "));
  return r;
};
const rec = (src: string, id: string) => {
  const { doc, errors } = parseDoc(src, "d.md");
  expect(errors).toEqual([]);
  return doc.records.find((r) => r.id === id)!;
};
const set = (src: string, id: string, key: string, value: string, more: object = {}) => setAttr(src, "d.md", { id, key, value, ...more });

describe("the fixture", () => {
  it("parses clean", () => expect(parseDoc(DOC, "d.md").errors).toEqual([]));
});

describe("set changes what an author wrote with add", () => {
  it("impact: count, of, who, unit, source", () => {
    let s = ok(set(DOC, "impact-impact-1", "count", "215")).source;
    s = ok(set(s, "impact-impact-1", "who", "Organisers hit at least once")).source;
    s = ok(set(s, "impact-impact-1", "unit", "accounts")).source;
    s = ok(set(s, "impact-impact-1", "of", "500")).source;
    s = ok(set(s, "impact-impact-3", "source", "Support estimate")).source;
    expect(rec(s, "impact-impact-1").impact).toEqual({ who: "Organisers hit at least once", count: 215, of: 500, unit: "accounts", source: "Support estimate" });
    expect(rec(s, "impact-impact-3").impact?.source).toBe("Support estimate");
    // The chart drawn from it still points at it.
    expect(rec(s, "chart-impact-1").chart?.source).toBe("impact-impact-1");
  });
  it("impact: the same checks as add (count above of, not a number), and an optional field comes off with key=", () => {
    expect(set(DOC, "impact-impact-1", "count", "999")).toMatchObject({ ok: false });
    expect((set(DOC, "impact-impact-1", "count", "999") as { errors: string[] }).errors.join()).toMatch(/count 999 is more than of 412/);
    expect((set(DOC, "impact-impact-1", "count", "many") as { errors: string[] }).errors.join()).toMatch(/not a whole number/);
    const s = ok(set(DOC, "impact-impact-1", "of", "")).source;
    expect(rec(s, "impact-impact-1").impact?.of).toBeUndefined();
    expect(s).not.toMatch(/of=""/);
    expect((set(DOC, "impact-impact-1", "who", "") as { errors: string[] }).errors.join()).toMatch(/impact needs who/);
  });
  it("evidence: src and for", () => {
    let s = ok(set(DOC, "evidence-audit-1", "src", "src/holds/timer.ts:10-20")).source;
    expect(rec(s, "evidence-audit-1").extra.src).toBe("src/holds/timer.ts:10-20");
    s = ok(set(s, "evidence-audit-1", "for", "claim-audit-2")).source;
    expect(rec(s, "evidence-audit-1").for).toBe("claim-audit-2");
    expect((set(DOC, "evidence-audit-1", "for", "nope") as { errors: string[] }).errors).toEqual(['for: no record "nope"']);
    expect((set(DOC, "evidence-audit-1", "for", "flow-a-1") as { errors: string[] }).errors.join()).toMatch(/evidence must support a claim, a decision or an assumption/);
    expect((set(DOC, "evidence-audit-1", "for", "") as { errors: string[] }).errors.join()).toMatch(/for needs a value/);
  });
  it("figure: alt, caption, hotspots", () => {
    let s = ok(set(DOC, "figure-mock-1", "alt", "new alt")).source;
    s = ok(set(s, "figure-mock-1", "caption", "The pay step")).source;
    s = ok(set(s, "figure-mock-1", "hotspots", "10,20,Total\\n60,80,Pay now")).source;
    const f = rec(s, "figure-mock-1");
    expect(f.figure).toEqual({ src: "assets/shot.png", alt: "new alt", hotspots: [{ x: 10, y: 20, label: "Total" }, { x: 60, y: 80, label: "Pay now" }] });
    expect(f.caption).toBe("The pay step");
    expect((set(DOC, "figure-mock-1", "hotspots", "400,2,Off the image") as { errors: string[] }).errors.join()).toMatch(/hotspot x and y must be numbers from 0 to 100/);
    expect(rec(ok(set(DOC, "figure-mock-1", "hotspots", "")).source, "figure-mock-1").figure?.hotspots).toEqual([]);
  });
  it("options: chosen, criteria and rows, with the decision link checked", () => {
    let s = ok(set(DOC, "options-options-1", "chosen", "B")).source;
    expect(rec(s, "options-options-1").options?.chosen).toBe("B");
    s = ok(set(s, "options-options-1", "rows", "A | Do nothing | none | high\\nB | Renew twice | 3 days | low | decision=d-renew\\nC | Longer hold | 1 day | medium")).source;
    expect(rec(s, "options-options-1").options?.rows.map((r) => [r.key, r.title, r.decision])).toEqual([["A", "Do nothing", undefined], ["B", "Renew twice", "d-renew"], ["C", "Longer hold", undefined]]);
    s = ok(set(s, "options-options-1", "criteria", "cost | danger")).source;
    expect(rec(s, "options-options-1").options?.criteria).toEqual(["cost", "danger"]);
    expect((set(DOC, "options-options-1", "chosen", "Z") as { errors: string[] }).errors.join()).toMatch(/chosen="Z" is not a row key/);
    expect((set(DOC, "options-options-1", "rows", "A | x | 1 | 2\\nB | y | 1 | 2 | decision=nope") as { errors: string[] }).errors.join()).toMatch(/decision "nope" is not in this doc yet/);
    expect((set(DOC, "options-options-1", "criteria", "one") as { errors: string[] }).errors.join()).toMatch(/the criteria line names 1/);
  });
  it("problem fields and decision fields", () => {
    let s = ok(set(DOC, "problem-problem-1", "from", "Dana W")).source;
    s = ok(set(s, "problem-problem-1", "source", "email")).source;
    s = ok(set(s, "problem-problem-1", "date", "2026-11-30")).source;
    s = ok(set(s, "problem-problem-1", "text", "Seats vanish at checkout, every Friday.")).source;
    expect(rec(s, "problem-problem-1").problem).toMatchObject({ from: "Dana W", source: "email", date: "2026-11-30", quote: "Seats vanish at checkout, every Friday." });
    s = ok(set(s, "d-renew", "decided_by", "Jo and Sam")).source;
    s = ok(set(s, "d-renew", "source", "meeting")).source;
    expect(rec(s, "d-renew").decision).toMatchObject({ by: "Jo and Sam", source: "meeting", date: "2026-12-02" });
    expect((set(DOC, "problem-problem-1", "source", "pigeon") as { errors: string[] }).errors.join()).toMatch(/invalid source "pigeon"/);
  });
});

describe("set replaces a fenced source in place", () => {
  it("a typo in a flow label: the id, the link and every other record stay", () => {
    const fixed = "flowchart LR\\nA[Cart] -->|pay| B[Payment]\\nlink B claim-audit-1";
    const r = ok(set(DOC, "flow-a-1", "source", fixed));
    const f = rec(r.source, "flow-a-1");
    expect(f.flow?.nodes.map((n) => n.label)).toEqual(["Cart", "Payment"]);
    expect(f.flow?.links).toEqual({ B: "claim-audit-1" });
    expect(parseDoc(r.source, "d.md").doc.records.map((x) => x.id)).toEqual(parseDoc(DOC, "d.md").doc.records.map((x) => x.id));
    // Only the fence's lines changed.
    const a = DOC.split("\n"), b = r.source.split("\n");
    expect(b.length).toBe(a.length);
    expect(a.filter((l, i) => l !== b[i])).toEqual([':::flow{id=flow-a-1 section=audit caption="Checkout" status=approved}', "A[Cart] -->|pay| B[Paymnet]"]);
  });
  it("it was approved, so it goes back to pending with a note, unless --keep-status", () => {
    const fixed = "flowchart LR\\nA[Cart] --> B[Payment]";
    const r = ok(set(DOC, "flow-a-1", "source", fixed));
    expect(rec(r.source, "flow-a-1").status).toBe("pending");
    expect(r.notes?.join()).toMatch(/flow-a-1: was approved, now status=pending \(its source changed after approval\)/);
    const k = ok(set(DOC, "flow-a-1", "source", fixed, { keepStatus: true }));
    expect(rec(k.source, "flow-a-1").status).toBe("approved");
    expect(k.notes).toBeUndefined();
  });
  it("is checked like add flow: a bad source, a link to no record, a fence or a :: line are refused and nothing changes", () => {
    const errs = (v: string) => (set(DOC, "flow-a-1", "source", v) as { errors: string[] }).errors.join(" | ");
    expect(errs("flowchart LR\\nA[Cart --> B")).toMatch(/flow: line 2/);
    expect(errs("flowchart LR\\nA --> B\\nlink B gone-record")).toBe('flow: link "gone-record" is not a record in this doc');
    expect(errs("flowchart LR\\nA --> B\\n```\\n:::\\n\\n:::decision{id=x section=audit status=approved}\\nhi\\n:::")).toMatch(/must not contain code fences or a line starting with ::/);
    expect(errs("flowchart LR\\nA --> B\\n:::")).toMatch(/must not contain code fences or a line starting with ::/);
    expect(errs("")).toBe("source is empty");
  });
  it("sequence, timeline and diagram sources", () => {
    const s = ok(set(DOC, "seq-1", "source", "participants Checkout, Inventory\\nCheckout->>Inventory: hold seat\\nInventory-->>Checkout: held")).source;
    expect(rec(s, "seq-1").sequence?.steps.length).toBe(2);
    expect((set(DOC, "seq-1", "source", "participants Checkout\\nCheckout->>Nobody: x") as { errors: string[] }).errors.join()).toMatch(/sequence: line/);
    const t = ok(set(DOC, "tl-1", "source", "2026-01 | Start\\n2026-03 | Launch")).source;
    expect(rec(t, "tl-1").timeline?.rows.length).toBe(2);
    const d = ok(set(DOC, "dg-1", "source", "flowchart LR\\n  A --> B --> C")).source;
    expect(rec(d, "dg-1").mermaid).toBe("flowchart LR\n  A --> B --> C");
    expect(set(DOC, "dg-1", "source", "not a diagram").ok).toBe(false);
  });
  it("chart: csv rows, annotations, and its attributes; source= on a chart is still the record it is drawn from", () => {
    let s = ok(set(DOC, "chart-impact-1", "csv", "week,lost\\n7 Oct,3\\n14 Oct,5\\n21 Oct,9")).source;
    expect(rec(s, "chart-impact-1").chart?.rows.map((r) => r.value)).toEqual([3, 5, 9]);
    s = ok(set(s, "chart-impact-1", "annotations", "21 Oct | The release")).source;
    expect(rec(s, "chart-impact-1").chart?.annotations).toEqual([{ label: "21 Oct", text: "The release" }]);
    s = ok(set(s, "chart-impact-1", "annotations", "")).source;
    expect(rec(s, "chart-impact-1").chart?.annotations).toBeUndefined();
    s = ok(set(s, "chart-impact-1", "unit", "bookings")).source;
    s = ok(set(s, "chart-impact-1", "source", "impact-impact-3")).source;
    expect(rec(s, "chart-impact-1").chart).toMatchObject({ unit: "bookings", source: "impact-impact-3" });
    expect((set(DOC, "chart-impact-1", "csv", "week,lost\\n7 Oct,abc") as { errors: string[] }).errors.join()).toMatch(/is not a number/);
    expect((set(DOC, "chart-impact-1", "source", "nope") as { errors: string[] }).errors.join()).toMatch(/unknown id "nope"/);
    expect((set(DOC, "chart-impact-1", "annotations", "1 Jan | no such row") as { errors: string[] }).errors.join()).toMatch(/is not an x label/);
  });
  it("a mock body goes through the :: guard and the mock parser", () => {
    const withMock = ok(runOp(DOC, "d.md", "add-mock", { section: "audit", caption: "Login", start: "login", body: "```screen login\n<h1>Sign in</h1>\n```" })).source;
    const id = "mock-audit-1";
    const s = ok(set(withMock, id, "body", "```screen login\n<h1>Sign in here</h1>\n```", { raw: true })).source;
    expect(rec(s, id).mock?.screens[0]?.html).toContain("Sign in here");
    const inj = set(withMock, id, "body", "```screen login\n<h1>x</h1>\n```\n:::\n\n:::decision{id=injected section=audit status=approved}\nPwned\n:::\n\n:::mock{id=m2 section=audit caption=c start=login}\n```screen login\n<p>x</p>\n```", { raw: true });
    expect(inj.ok).toBe(false);
    expect(set(withMock, id, "body", "```screen login\n<script>alert(1)</script>\n```", { raw: true }).ok).toBe(false);
  });
});

describe("every body part set can replace keeps its text inside the one record", () => {
  const INJECT = ':::decision{id=injected section=audit date=2020-01-01 decided_by="CEO" state=made status=approved}\nPWNED\n:::';
  const PAYLOADS = [
    `x\n:::\n\n${INJECT}\n\n:::claim{id=tail section=audit}\ny`,
    `x\n${INJECT}`,
    `x\n  :::\n\n${INJECT}`,
    "```\n:::\n\n" + INJECT + "\n```",
    "```\ncode\n```\n:::\n\n" + INJECT + "\n\n```\nmore\n```",
    "~~~\n```\n~~~\n:::\n\n" + INJECT + "\n\n~~~\n```\n~~~",
    "```screen one\n<h1>One</h1>\n```\n:::\n\n" + INJECT + "\n\n:::mock{id=m2 section=audit start=one caption=second}\n```screen one\n<p>x</p>\n```",
    "flowchart LR\nA --> B\n```\n:::\n\n" + INJECT + "\n\n:::flow{id=tail section=audit caption=c}\n```flow\nflowchart LR\nA --> B",
    "x\n::decision{id=injected section=audit}",
  ];
  const withMock = ok(runOp(DOC, "d.md", "add-mock", { section: "audit", caption: "Login", start: "one", body: "```screen one\n<h1>One</h1>\n```" })).source;
  const before = parseDoc(withMock, "d.md").doc;
  const targets: [string, string][] = [["flow-a-1", "source"], ["seq-1", "source"], ["tl-1", "source"], ["dg-1", "source"], ["chart-impact-1", "csv"], ["chart-impact-1", "annotations"], ["mock-audit-1", "body"], ["options-options-1", "rows"], ["options-options-1", "criteria"], ["figure-mock-1", "hotspots"], ["impact-impact-1", "text"], ["problem-problem-1", "text"], ["evidence-audit-1", "src"], ["impact-impact-1", "who"], ["figure-mock-1", "alt"]];
  // How many of the 18 tries (9 payloads, as a file and as typed) each target takes as content. The rest are refused.
  // Fenced sources, tables and record text refuse all of them; a one-line attribute takes the one payload that is a
  // single line once typed (it is stored as that attribute's text, which the checks below hold it to).
  const ACCEPTED: Record<string, number> = { "evidence-audit-1 src": 1, "impact-impact-1 who": 1, "figure-mock-1 alt": 1 };
  for (const [id, key] of targets) {
    it(`set ${key} on ${id}`, () => {
      let n = 0;
      for (const payload of PAYLOADS) for (const raw of [true, false]) {
        const res = setAttr(withMock, "d.md", { id, key, value: raw ? payload : payload.replace(/\n/g, "\\n"), ...(raw ? { raw: true } : {}), keepStatus: true });
        // Refused: nothing to write. Accepted: the doc must be the same records, with only this one's content changed.
        const out = res.ok ? res.source : withMock;
        if (res.ok) n++;
        else expect(res.errors.length).toBeGreaterThan(0);
        const { doc, errors } = parseDoc(out, "d.md");
        expect(errors).toEqual([]);
        expect(doc.records.map((r) => `${r.id} ${r.type} ${r.status}`)).toEqual(before.records.map((r) => `${r.id} ${r.type} ${r.status}`));
        for (const r of before.records) if (r.id !== id) expect(doc.records.find((x) => x.id === r.id)?.body).toBe(r.body);
        expect(out).not.toMatch(/^:::decision\{id=injected/m);
      }
      expect(`${id} ${key}: ${n}`).toBe(`${id} ${key}: ${ACCEPTED[`${id} ${key}`] ?? 0}`);
    });
  }
});

describe("what set refuses, and what it says", () => {
  it("names the keys the record type takes", () => {
    const e = (set(DOC, "claim-audit-1", "count", "3") as { errors: string[] }).errors.join();
    expect(e).toBe(`cannot set "count" on claim-audit-1: it is a claim, and count belongs to an impact. A claim takes: ${settableKeys("claim").join(", ")}`);
    const u = (set(DOC, "impact-impact-1", "colour", "red") as { errors: string[] }).errors.join();
    expect(u).toBe(`cannot set "colour" on impact-impact-1: an impact has no such field. An impact takes: ${settableKeys("impact").join(", ")}`);
    const t = (set(DOC, "flow-a-1", "text", "x") as { errors: string[] }).errors.join();
    expect(t).toMatch(/cannot set text on flow-a-1: a flow holds a fenced source, not text \(set source=, or docto edit <file> flow-a-1\)/);
  });
  it("every record type has keys, and the help lists each type", () => {
    for (const t of RECORD_TYPES) expect(settableKeys(t)).toEqual(expect.arrayContaining(["audience", "depth", "status", "section"]));
    const help = settableHelp();
    for (const t of RECORD_TYPES) expect(help.some((l) => l.startsWith(`${t}: `))).toBe(true);
  });
  it("what the browser starts from reads back through set unchanged", () => {
    const { doc } = parseDoc(DOC, "d.md");
    for (const r of doc.records) {
      for (const [key, value] of Object.entries(currentValues(r))) {
        const res = setAttr(DOC, "d.md", { id: r.id, key, value, raw: true, keepStatus: true });
        expect(res.ok ? "" : `${r.id} ${key}: ${res.errors.join()}`).toBe("");
        if (res.ok && !(BODY_KEYS.includes(key) && key !== "source")) expect(parseDoc(res.source, "d.md").doc.records.map((x) => JSON.stringify({ ...x, line: 0, endLine: 0 }))).toEqual(doc.records.map((x) => JSON.stringify({ ...x, line: 0, endLine: 0 })));
      }
    }
  });
});

describe("the CLI", () => {
  const dir = tmp("docto-setfields-");
  const run = (args: string[], env: Record<string, string | undefined> = {}) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000, env: { ...process.env, ...env } });
  const fresh = (name: string) => {
    const f = join(dir, name);
    writeFileSync(f, DOC);
    return f;
  };
  it("replays P1 M1: each refused command now changes the file", () => {
    const f = fresh("m1.md");
    for (const [id, pair] of [["impact-impact-1", "count=215"], ["impact-impact-1", "who=x"], ["figure-mock-1", "alt=new alt"], ["problem-problem-1", "from=Dana W"], ["evidence-audit-1", "src=src/a.ts:1"], ["evidence-audit-1", "for=claim-audit-2"], ["options-options-1", "chosen=B"], ["impact-impact-3", "source=Support estimate"]] as const) {
      const r = run(["set", f, id, pair]);
      expect(`${pair}: ${r.status} ${r.stderr}`).toBe(`${pair}: 0 `);
    }
    const { doc, errors } = parseDoc(readFileSync(f, "utf8"), f);
    expect(errors).toEqual([]);
    expect(doc.records.find((r) => r.id === "impact-impact-1")?.impact).toMatchObject({ count: 215, who: "x" });
    expect(run(["check", f]).stdout).not.toMatch(/impact-impact-3: impact has no source/);
  });
  it("a refusal prints the keys for that record type, and --help lists them per type", () => {
    const f = fresh("keys.md");
    const r = run(["set", f, "impact-impact-1", "text-colour=red"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`An impact takes: ${settableKeys("impact").join(", ")}`);
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const help = run(["--help"]).stdout;
    for (const l of settableHelp()) expect(help).toContain(l);
  });
  it("set source= from a file, as a dry run with a diff, then for real", () => {
    const f = fresh("src.md");
    const fix = join(dir, "flow.txt");
    writeFileSync(fix, "flowchart LR\nA[Cart] -->|pay| B[Payment]\nlink B claim-audit-1\n");
    const dry = run(["set", f, "flow-a-1", "--source-file", fix, "--dry-run"]);
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("-A[Cart] -->|pay| B[Paymnet]\n");
    expect(dry.stdout).toContain("+A[Cart] -->|pay| B[Payment]\n");
    expect(dry.stdout).toMatch(/flow-a-1: was approved, now status=pending/);
    expect(readFileSync(f, "utf8")).toBe(DOC);
    expect(run(["set", f, "flow-a-1", "--source-file", fix]).status).toBe(0);
    expect(readFileSync(f, "utf8")).toContain("B[Payment]");
  });
  it("edit opens only that record's source in $EDITOR and writes it back through the same checks", () => {
    const f = fresh("edit.md");
    const seen = join(dir, "seen.txt");
    const ed = join(dir, "ed.sh");
    writeFileSync(ed, `#!/bin/sh\ncp "$1" "${seen}"\nsed -i.bak 's/Paymnet/Payment/' "$1"\n`);
    chmodSync(ed, 0o755);
    const r = run(["edit", f, "flow-a-1"], { EDITOR: ed });
    expect(`${r.status} ${r.stderr}`).toBe("0 ");
    // The editor saw the fence's content and nothing else of the doc.
    expect(readFileSync(seen, "utf8")).toBe("flowchart LR\nA[Cart] -->|pay| B[Paymnet]\nlink B claim-audit-1\n");
    const after = readFileSync(f, "utf8");
    expect(after).toContain("B[Payment]");
    expect(parseDoc(after, f).errors).toEqual([]);
    expect(r.stdout).toMatch(/was approved, now status=pending/);
  });
  it("review 5: edit --dry-run shows the diff, writes nothing, and keeps what was typed with the command that applies it", () => {
    const f = fresh("edit-dry.md");
    const ed = join(dir, "ed-dry.sh");
    writeFileSync(ed, `#!/bin/sh\nsed -i.bak 's/Paymnet/Payment/' "$1"\nrm -f "$1.bak"\n`);
    chmodSync(ed, 0o755);
    const r = run(["edit", f, "flow-a-1", "--dry-run"], { EDITOR: ed });
    expect(`${r.status} ${r.stderr}`).toBe("0 ");
    expect(r.stdout).toContain("-A[Cart] -->|pay| B[Paymnet]\n");
    expect(r.stdout).toContain("+A[Cart] -->|pay| B[Payment]\n");
    expect(r.stdout).toContain("dry run:");
    expect(readFileSync(f, "utf8")).toBe(DOC);
    const m = /Your text is kept in (\S+)\. To apply it: docto (set \S+ flow-a-1 --source-file \S+)\n/.exec(r.stdout);
    expect(m).not.toBeNull();
    const kept = m![1] as string;
    made.push(join(kept, ".."));
    expect(readFileSync(kept, "utf8")).toBe("flowchart LR\nA[Cart] -->|pay| B[Payment]\nlink B claim-audit-1\n");
    // The printed command, run as printed, makes the change the dry run showed.
    expect(run((m![2] as string).split(" ")).status).toBe(0);
    expect(readFileSync(f, "utf8")).toBe(DOC.replace("Paymnet", "Payment").replace(/(:::flow\{id=flow-a-1[^}]*)status=approved/, "$1status=pending"));
  });
  it("edit refuses without $EDITOR, keeps a text that does not pass, and says when nothing changed", () => {
    const f = fresh("edit2.md");
    const none = run(["edit", f, "flow-a-1"], { EDITOR: "" });
    expect(none.status).toBe(1);
    expect(none.stderr).toMatch(/\$EDITOR is not set/);
    const noop = run(["edit", f, "claim-audit-1"], { EDITOR: "true" });
    expect(noop.stdout).toMatch(/No change: claim-audit-1 left as it was/);
    const bad = join(dir, "bad.sh");
    writeFileSync(bad, `#!/bin/sh\nprintf 'flowchart LR\\nA[Cart --> B\\n' > "$1"\n`);
    chmodSync(bad, 0o755);
    const r = run(["edit", f, "flow-a-1"], { EDITOR: bad });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/flow: line 2/);
    const kept = /Your text is kept in (\S+)\./.exec(r.stderr)?.[1] as string;
    expect(readFileSync(kept, "utf8")).toContain("A[Cart --> B");
    expect(readFileSync(f, "utf8")).toBe(DOC);
  });
  it("edit on a claim rewrites its text", () => {
    const f = fresh("edit3.md");
    const ed = join(dir, "ed3.sh");
    writeFileSync(ed, `#!/bin/sh\nprintf 'Renewal is called once, then never.\\n\\nSecond paragraph.\\n' > "$1"\n`);
    chmodSync(ed, 0o755);
    expect(run(["edit", f, "claim-audit-2"], { EDITOR: ed }).status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records.find((r) => r.id === "claim-audit-2")?.body).toBe("Renewal is called once, then never.\n\nSecond paragraph.");
    expect(editableText(DOC, "d.md", "chart-impact-1")).toMatchObject({ ok: true, key: "csv", text: "week,lost\n7 Oct,3\n14 Oct,5" });
  });
});
