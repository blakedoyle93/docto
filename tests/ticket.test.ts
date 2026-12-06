// Ticket refs: a Linear, Jira or GitHub issue named in refs, shown as a chip with a status the author sets. Never fetched.
import { describe, expect, it } from "vitest";
import { vi } from "vitest";

// This file spawns the built CLI; under a parallel run the default 5 s per test is too tight.
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDoc, parseRef } from "../src/parse.js";
import { runOp, setAttr } from "../src/edit.js";
import { renderDoc, renderLens } from "../src/render.js";
import { SYSTEM } from "../src/instruct.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const HEAD = "---\ntitle: T\nsections:\n  - id: s\n    title: S\n---\n\n";
const LIN = "ticket:linear:ENG-412@https://linear.app/acme/issue/ENG-412/renew-hold";
const JIRA = "ticket:jira:PAY-77@https://acme.atlassian.net/browse/PAY-77";
const GH = "ticket:github-issue:acme/web#91@https://github.com/acme/web/issues/91";
const claim = (attrs: string) => `${HEAD}:::claim{id=c1 section=s ${attrs}}\nA claim.\n:::\n`;
const doc = (attrs: string) => parseDoc(claim(attrs), "d.md");
const errs = (attrs: string) => doc(attrs).errors.map((e) => `${e.line}: ${e.message}`);

describe("ticket refs: parse", () => {
  it("reads the provider, the id and the link", () => {
    expect(parseRef(LIN)).toEqual({ kind: "ticket", provider: "linear", id: "ENG-412", target: "linear:ENG-412", href: "https://linear.app/acme/issue/ENG-412/renew-hold" });
    expect(parseRef(JIRA)).toMatchObject({ kind: "ticket", provider: "jira", id: "PAY-77", href: "https://acme.atlassian.net/browse/PAY-77" });
    expect(parseRef(GH)).toMatchObject({ kind: "ticket", provider: "github-issue", id: "acme/web#91", href: "https://github.com/acme/web/issues/91" });
    const d = doc(`refs="${LIN} github:a/b#1"`);
    expect(d.errors).toEqual([]);
    expect(d.doc.records[0]!.refs!.map((r) => r.kind)).toEqual(["ticket", "github"]);
  });

  it("takes https links only, on the provider's own host, and never a script or a file", () => {
    const bad: [string, RegExp][] = [
      ["ticket:linear:ENG-1@http://linear.app/x", /https URL/],
      ["ticket:linear:ENG-1@javascript:alert(1)", /https URL/],
      ["ticket:linear:ENG-1@data:text/html,<script>", /https URL/],
      ["ticket:linear:ENG-1@file:///etc/passwd", /https URL/],
      ["ticket:linear:ENG-1@//linear.app/x", /https URL/],
      ["ticket:linear:ENG-1@https://linear.app.evil.example/x", /not a linear host/],
      ["ticket:linear:ENG-1@https://evil.example/linear.app", /not a linear host/],
      ["ticket:github-issue:a/b#1@https://github.com.evil.example/a/b/issues/1", /not a github-issue host/],
      ["ticket:linear:ENG-1@https://user:pw@linear.app/x", /must not carry a user name or password/],
      ["ticket:trello:X-1@https://trello.com/c/1", /provider "trello" \(use linear, jira, github-issue\)/],
      ["ticket:linear:@https://linear.app/x", /needs an id/],
      ["ticket:linear:ENG-1", /ticket:provider:ID@https/],
      ["ticket:linear", /ticket:provider:ID@https/],
      [`ticket:linear:${"A".repeat(41)}@https://linear.app/x`, /needs an id/],
      ["ticket:linear:<b>@https://linear.app/x", /needs an id/],
    ];
    for (const [tok, re] of bad) {
      const r = parseRef(tok);
      expect(typeof r, tok).toBe("string");
      expect(r as string, tok).toMatch(re);
    }
    expect(errs('refs="ticket:linear:ENG-1@http://linear.app/x"')[0]).toMatch(/^8: c1: ref /);
  });

  it("reads the status the author wrote: one bare value for one ticket, ID=status pairs for several", () => {
    const one = doc(`refs="${LIN}" ticket-status="In progress"`);
    expect(one.errors).toEqual([]);
    expect(one.doc.records[0]!.refs![0]!.status).toBe("In progress");
    expect(one.doc.records[0]!.extra).toEqual({});
    const two = doc(`refs="${LIN} ${JIRA} github:a/b#1" ticket-status="ENG-412=In review, PAY-77=Done"`);
    expect(two.errors).toEqual([]);
    expect(two.doc.records[0]!.refs!.map((r) => r.status)).toEqual(["In review", "Done", undefined]);
    expect(doc(`refs="${LIN} ${JIRA}" ticket-status="PAY-77=Done"`).doc.records[0]!.refs!.map((r) => r.status)).toEqual([undefined, "Done"]);
    expect(doc(`refs="${LIN}" ticket-status=""`).errors).toEqual([]);
  });

  it("refuses a status with no ticket, for a ticket that is not there, or too long", () => {
    expect(errs('refs="github:a/b#1" ticket-status=Done')).toEqual(["8: c1: ticket-status needs a ticket in refs (ticket:provider:ID@https://...)"]);
    expect(errs("ticket-status=Done")).toEqual(["8: c1: ticket-status needs a ticket in refs (ticket:provider:ID@https://...)"]);
    expect(errs(`refs="${LIN} ${JIRA}" ticket-status=Done`)).toEqual(["8: c1: ticket-status names no ticket and there are 2: write ENG-412=..., PAY-77=..."]);
    expect(errs(`refs="${LIN} ${JIRA}" ticket-status="OPS-1=Done"`)).toEqual(['8: c1: ticket-status names "OPS-1", which is not a ticket in refs (ENG-412, PAY-77)']);
    // With one ticket, a status that happens to hold = or a comma is just the status.
    for (const st of ["OPS-1=Done", "a=b", "Blocked, waiting on QA=yes"]) expect(doc(`refs="${LIN}" ticket-status="${st}"`).doc.records[0]!.refs![0]!.status, st).toBe(st);
    expect(doc(`refs="${LIN}" ticket-status="ENG-412=Done"`).doc.records[0]!.refs![0]!.status).toBe("Done");
    expect(errs(`refs="${LIN}" ticket-status="${"s".repeat(41)}"`)).toEqual(["8: c1: ticket-status is over 40 characters"]);
    expect(errs(`refs="${LIN}" ticket-status="Do‮ne"`)).toEqual(["8: c1: ticket-status must not hold control or direction characters"]);
  });
});

describe("ticket refs: view", () => {
  it("is a chip with the provider, the id and the status, in every lens, and opens the ticket in a new tab", () => {
    const d = doc(`refs="${LIN} ${GH}" ticket-status="ENG-412=In progress"`).doc;
    for (const lens of ["po", "eng", "vis"] as const) {
      const h = renderLens(d, lens);
      expect(h).toContain('<a class="ref ref-ticket" href="https://linear.app/acme/issue/ENG-412/renew-hold" target="_blank" rel="noopener noreferrer"><span class="ref-k">Linear</span><span class="tk-id">ENG-412</span><span class="tk-st">In progress</span></a>');
      expect(h).toContain('<span class="ref-k">GitHub issue</span><span class="tk-id">acme/web#91</span></a>');
    }
    expect(renderLens(doc(`refs="${JIRA}"`).doc, "po")).toContain('<span class="ref-k">Jira</span><span class="tk-id">PAY-77</span></a>');
  });

  it("escapes the status, and the page never fetches anything for a ticket", () => {
    const d = doc(`refs="${LIN}" ticket-status='<script>alert(1)</script>'`).doc;
    const h = renderLens(d, "po");
    expect(h).toContain('<span class="tk-st">&lt;script&gt;alert(1)&lt;/script&gt;</span>');
    expect(h).not.toContain("<script>alert");
    const html = renderDoc(d);
    expect(html).not.toMatch(/fetch\([^)]*linear|XMLHttpRequest/);
    // The link is in the page once: the record is drawn the same in every lens, so the other two name the first one's copy (it was four copies).
    expect([...html.matchAll(/linear\.app/g)].length).toBe(1);
  });
});

describe("ticket refs: set", () => {
  const src = claim(`refs="${LIN}"`);

  it("set ticket-status writes it, replaces it, and the parser has the last word", () => {
    const a = setAttr(src, "d.md", { id: "c1", key: "ticket-status", value: "In progress", keepStatus: true });
    if (!a.ok) throw new Error(a.errors.join("|"));
    expect(a.source).toContain('ticket-status="In progress"}');
    const b = setAttr(a.source, "d.md", { id: "c1", key: "ticket-status", value: "Done", keepStatus: true });
    if (!b.ok) throw new Error(b.errors.join("|"));
    expect(b.source).toContain(`refs="${LIN}" ticket-status=Done}`);
    expect(b.source).not.toContain("In progress");
    expect(parseDoc(b.source, "d.md").doc.records[0]!.refs![0]!.status).toBe("Done");
    expect(runOp(src, "d.md", "set", { id: "c1", key: "ticket-status", value: "Blocked" }).ok).toBe(true);
    const none = setAttr(claim('refs="github:a/b#1"'), "d.md", { id: "c1", key: "ticket-status", value: "Done", keepStatus: true });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.errors.join(" ")).toContain("ticket-status needs a ticket in refs");
    for (const v of ['x" onclick="y', "a\nb", "s".repeat(41)]) expect(setAttr(src, "d.md", { id: "c1", key: "ticket-status", value: v }).ok, v).toBe(false);
  });

  it("set refs takes a ticket, and refuses a bad one without writing", () => {
    const plain = claim('refs="github:a/b#1"');
    const r = setAttr(plain, "d.md", { id: "c1", key: "refs", value: `github:a/b#1 ${JIRA}` });
    expect(r.ok).toBe(true);
    expect(setAttr(plain, "d.md", { id: "c1", key: "refs", value: "ticket:linear:ENG-1@javascript:alert(1)" }).ok).toBe(false);
  });

  it("docto set <id> ticket-status=... from the CLI, with a dry run", () => {
    const f = join(mkdtempSync(join(tmpdir(), "docto-ticket-")), "d.md");
    writeFileSync(f, src);
    const dry = spawnSync("node", [cli, "set", f, "c1", "ticket-status=In progress", "--dry-run"], { encoding: "utf8", timeout: 15000 });
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain('ticket-status="In progress"');
    expect(readFileSync(f, "utf8")).toBe(src);
    expect(spawnSync("node", [cli, "set", f, "c1", "ticket-status=ENG-412=Done"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc.records[0]!.refs![0]!.status).toBe("Done");
    expect(spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8", timeout: 15000 }).status).toBe(0);
  });
});

describe("ticket refs: instruct, help and skill", () => {
  it("are described where an author or a model would look", () => {
    expect(SYSTEM).toContain("ticket:provider:ID@https://");
    expect(SYSTEM).toContain("ticket-status");
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8", timeout: 15000 }).stdout;
    expect(help).toContain("ticket:linear:ENG-412@https://linear.app/");
    expect(help).toContain("ticket-status");
    const skill = readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8");
    expect(skill).toContain("ticket:linear:ENG-412@https://");
    expect(skill).toContain("ticket-status");
  });
});
