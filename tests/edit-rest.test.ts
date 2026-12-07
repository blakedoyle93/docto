// Wave D item 7: the smaller edit defects from the P1 report. Evidence is added in the order it was written
// (minor 11), a command that changes several things names them all (minor 6), delete says Deleted, and the doc's
// title can be changed (minor 16).
import { describe, it, expect, afterAll } from "vitest";
import { vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { addText, runOp, setDoc, textId } from "../src/edit.js";
import { parseDoc } from "../src/parse.js";
import { refusedScheme } from "../src/url-policy.js";
import { approveAll } from "./approve-all.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const made: string[] = [];
const tmp = (name: string) => { const d = mkdtempSync(join(tmpdir(), name)); made.push(d); return d; };
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const run = (...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });

const DOC = "---\ntitle: Seats\nstatus: researching\nsections:\n  - id: a\n    title: A\n---\n\n:::claim{id=c1 section=a}\nHolds expire.\n:::\n\n:::claim{id=c2 section=a}\nSeats are held.\n:::\n";
const src = (r: ReturnType<typeof runOp>) => { if (!r.ok) throw new Error(r.errors.join("\n")); return r.source; };
const ids = (s: string) => parseDoc(s, "d.md").doc.records.map((r) => r.id);

describe("evidence is added in the order it was written", () => {
  it("replays P1 minor 11: a second add evidence --for lands after the first, and before the next record", () => {
    let s = src(addText("evidence", DOC, "d.md", { for: "c1", text: "First.", src: "log" }));
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Second.", src: "log" }));
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Third.", src: "log" }));
    const [e1, e2, e3, e4] = ["First.", "Second.", "Third.", "Put first."].map((t) => textId("evidence", "a", `${t}\nc1`, new Set()));
    expect(ids(s)).toEqual(["c1", e1, e2, e3, "c2"]);
    // An explicit place still wins.
    s = src(addText("evidence", s, "d.md", { for: "c1", text: "Put first.", src: "log", after: "c1" }));
    expect(ids(s)).toEqual(["c1", e4, e1, e2, e3, "c2"]);
  });
});

describe("the doc's title can be changed", () => {
  const title = (v: string) => { const r = setDoc(DOC, "d.md", { key: "title", value: v }); return r.ok ? parseDoc(r.source, "d.md").doc.title : r.errors[0]; };
  it("replays P1 minor 16: set-doc title= writes a title that reads back as typed, whatever is in it", () => {
    for (const t of ["Seat holds", 'Seats: the "hold" problem', "yes", "#1 [draft] & more", "a: b # c", "It's 100% done", "---"]) expect(title(t)).toBe(t);
    const r = setDoc(DOC, "d.md", { key: "title", value: "Seat holds" });
    expect(r.ok && r.source).toBe(DOC.replace("title: Seats", "title: Seat holds"));
  });
  it("refuses an empty title, more than one line, and one that is too long; nothing else in the frontmatter changes", () => {
    expect(title("  ")).toMatch(/needs a title/);
    expect(title("a\n---\nstatus: shipped")).toMatch(/one line/);
    expect(title("x".repeat(201))).toMatch(/longer than 200/);
    const r = setDoc(DOC, "d.md", { key: "title", value: 'x"\nsections: []' });
    expect(r.ok).toBe(false);
    const folded = DOC.replace("title: Seats", "title: >\n  Seats\n  and holds");
    const f = setDoc(folded, "d.md", { key: "title", value: "New" });
    expect(!f.ok && f.errors[0]).toMatch(/several lines/);
  });
  it("a doc with no title line gets one at the top of the frontmatter", () => {
    const r = setDoc(DOC.replace("title: Seats\n", ""), "d.md", { key: "title", value: "Seats again" });
    expect(r.ok && r.source.startsWith("---\ntitle: Seats again\nstatus: researching\n")).toBe(true);
  });
});

describe("what the commands say", () => {
  it("replays P1 minor 6: set on several records and set-doc with several keys name all of them; delete says Deleted", () => {
    const dir = tmp("docto-rest-");
    const f = join(dir, "d.md");
    writeFileSync(f, DOC);
    expect(run("set", f, "c1,c2", "status=pending").stdout).toContain(`Updated ${f} (2 records: c1, c2)`);
    const all = run("set", f, "--all-pending", "depth=detail");
    expect(all.stdout).toContain("Set depth=detail on 2 pending records");
    expect(all.stdout).toContain(`Updated ${f} (2 records: c1, c2)`);
    const two = run("set-doc", f, "status=decided", "shared=2026-12-04", "title=Seat holds");
    expect(two.stdout).toContain(`Updated ${f} (status, shared, title)`);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc).toMatchObject({ title: "Seat holds", status: "decided", shared: "2026-12-04" });
    const one = run("set", f, "c1", "depth=summary");
    expect(one.stdout).toContain(`Updated ${f} (c1)`);
    const del = run("delete", f, "c2");
    expect(del.stdout).toContain(`Deleted c2 from ${f}`);
    expect(del.stdout).not.toContain("Updated");
    const dry = run("delete", f, "c1", "--dry-run");
    expect(dry.stdout).toContain("dry run:");
    expect(dry.stdout).not.toContain("Deleted");
  });
});

describe("review 7: an evidence src that is a script or a local-file address is refused when it is written", () => {
  const BAD = ["javascript:alert(1)", "JaVaScRiPt:alert(document.domain)", " javascript:alert(1)", "java\tscript:alert(1)", "vbscript:msgbox(1)", "data:text/html,<script>alert(1)</script>", "DATA:text/html;base64,PHNjcmlwdD4=", "file:///etc/passwd", "javascript :alert(1)"];
  const GOOD = ["https://github.com/acme/holds/pull/12", "http://intranet.example/runbook", "mailto:dana@example.com", "src/holds/ttl.ts:42", "docs/a.md:12, 'x'", "Paywell dashboard, 4 Dec", "run 12", "Data: weekly export from Stripe", "file: holds.csv in the shared drive", "Slack: #seat-holds"];
  const src = (s: string) => parseDoc(s, "d.md").doc.records.find((r) => r.type === "evidence")?.extra.src;
  it("add evidence --src", () => {
    for (const v of BAD) {
      const r = addText("evidence", DOC, "d.md", { for: "c1", text: "Seen.", src: v });
      expect(`${JSON.stringify(v)} ${r.ok ? "accepted" : r.errors[0]}`).toMatch(/ src: a (javascript|vbscript|data|file): address is not allowed\. Give an https link, a path in the repo \(src\/holds\/ttl\.ts:42\) or plain words$/);
    }
    for (const v of GOOD) {
      const r = addText("evidence", DOC, "d.md", { for: "c1", text: "Seen.", src: v });
      expect(`${v}: ${r.ok ? src(r.source) : r.errors[0]}`).toBe(`${v}: ${v}`);
    }
  });
  it("add claim --evidence \"src|text\" and set src=", () => {
    const withEv = (addText("evidence", DOC, "d.md", { for: "c1", text: "Seen.", src: "log", id: "evidence-a-1" }) as { source: string }).source;
    for (const v of BAD) {
      const pair = addText("claim", DOC, "d.md", { section: "a", text: "New.", evidence: `${v}|Seen.` });
      expect(`${JSON.stringify(v)} ${pair.ok ? "accepted" : pair.errors[0]}`).toMatch(/address is not allowed/);
      const set = runOp(withEv, "d.md", "set", { id: "evidence-a-1", key: "src", value: v });
      expect(`${JSON.stringify(v)} ${set.ok ? "accepted" : set.errors[0]}`).toMatch(/address is not allowed/);
    }
    for (const v of GOOD) {
      const set = runOp(withEv, "d.md", "set", { id: "evidence-a-1", key: "src", value: v });
      expect(`${v}: ${set.ok ? src(set.source) : set.errors[0]}`).toBe(`${v}: ${v}`);
    }
  });
  it("the policy's own word on it", () => {
    expect(BAD.map(refusedScheme)).toEqual(["javascript", "javascript", "javascript", "javascript", "vbscript", "data", "data", "file", "javascript"]);
    expect(GOOD.map(refusedScheme)).toEqual(GOOD.map(() => null));
  });
});
