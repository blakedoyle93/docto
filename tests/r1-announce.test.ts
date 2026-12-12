// Round 1 integrations, item 2: `docto announce <doc> --slack [--link URL]` writes the same Slack message every time,
// from the doc only: at most six lines, the link as <url|label>, & < > escaped, a pending record counted as "not
// approved yet" and never called approved (d446899: the author-side word is "approved"), and no network call (it runs with every socket, lookup and fetch blocked).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { announceSlack, slackLink, slackText } from "../src/announce.js";

const cli = join(__dirname, "..", "dist", "cli.js");
const DOC = [
  "---", "title: Holds <v2> & refunds", "created: 2026-12-01", "status: researching", "ask: Read before Thursday's call", "sections:", "  - id: a", "    title: Alpha", "---", "",
  ":::claim{id=c1 section=a status=approved approved_by=Ann approved_on=2026-12-03}", "One.", ":::", "",
  ":::claim{id=c2 section=a status=pending}", "Two.", ":::", "",
  ":::decision{id=d1 section=a date=2026-12-02 decided_by=Ann source=slack status=approved approved_by=Ann approved_on=2026-12-03}", "Ship holds behind a flag.", ":::", "",
  ":::decision{id=d2 section=a date=2026-12-05 decided_by=Bo source=github url=https://github.com/o/r/pull/9 status=pending}", "Drop the <export> step & keep CSV.", ":::", "",
  ":::problem{id=p1 section=a source=email status=pending}", "> It breaks.", "", "- [ ] Who is affected?", "- [x] When?", "- [ ] How often?", ":::", "",
].join("\n");

// Every way out of the process throws: a socket, a DNS lookup, http(s), fetch.
const BLOCK = `
const net=require("node:net"),dns=require("node:dns"),http=require("node:http"),https=require("node:https"),tls=require("node:tls");
const no=()=>{throw new Error("NETWORK BLOCKED")};
net.Socket.prototype.connect=no;net.connect=no;net.createConnection=no;tls.connect=no;
dns.lookup=no;dns.resolve=no;dns.promises.lookup=no;http.request=no;http.get=no;https.request=no;https.get=no;
globalThis.fetch=no;
`;
let dir: string;
const file = () => join(dir, "d.md");
const run = (args: string[]) => spawnSync("node", ["--require", join(dir, "block.cjs"), cli, ...args], { encoding: "utf8", timeout: 20000, cwd: dir, env: { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" } });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "docto-announce-")); writeFileSync(file(), DOC); writeFileSync(join(dir, "block.cjs"), BLOCK); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("docto announce --slack", () => {
  it("prints at most six lines, escaped, with the link as <url|label>, network blocked", () => {
    const before = readFileSync(file(), "utf8");
    const r = run(["announce", "d.md", "--slack", "--link", "https://example.com/docs/holds?v=1&x=2"]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toBe("");
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines.length).toBeLessThanOrEqual(6);
    expect(lines[0]).toBe("*Holds &lt;v2&gt; &amp; refunds*");
    expect(r.stdout).not.toMatch(/<v2>|<export>/);
    expect(lines.at(-1)).toBe("<https://example.com/docs/holds?v=1&amp;x=2|Open the doc>");
    expect(r.stdout).toBe([
      "*Holds &lt;v2&gt; &amp; refunds*",
      "Read before Thursday's call",
      "Status: Researching. 3 of 5 records not approved yet.",
      "Latest decision: Drop the &lt;export&gt; step &amp; keep CSV (Bo, 5 Dec 2026, not approved yet).",
      "2 open questions.",
      "<https://example.com/docs/holds?v=1&amp;x=2|Open the doc>",
      "",
    ].join("\n"));
    expect(readFileSync(file(), "utf8")).toBe(before);
  });

  it("is the same every time", () => {
    const a = run(["announce", "d.md", "--link", "https://example.com/d"]).stdout;
    expect(run(["announce", "d.md", "--slack", "--link", "https://example.com/d"]).stdout).toBe(a);
  });

  it("never calls a pending record approved", () => {
    const claims = (m: string) => m.replace(/not approved yet/g, "");
    const doc = parseDoc(DOC, "d.md").doc;
    const msg = announceSlack(doc);
    expect(claims(msg)).not.toMatch(/approved|reviewed/i);
    expect(msg).toContain("not approved yet");
    // Everything pending: no "All ... approved".
    const allPending = parseDoc(DOC.replace(/status=approved approved_by=Ann approved_on=2026-12-03/g, "status=pending"), "d.md").doc;
    const m2 = announceSlack(allPending);
    expect(m2).toContain("5 of 5 records not approved yet");
    expect(claims(m2)).not.toMatch(/All \d+ records?|approved|reviewed/i);
    expect(m2).toContain("Latest decision: Drop");
    // Only when every record is approved does it say so.
    const allDone = parseDoc(DOC.replace(/status=pending/g, "status=approved approved_by=Ann approved_on=2026-12-06"), "d.md").doc;
    expect(announceSlack(allDone)).toContain("All 5 records approved");
  });

  it("refuses a link that is not https, and escapes what Slack treats as markup", () => {
    const r = run(["announce", "d.md", "--link", "http://example.com/d"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--link must be an https link");
    expect(r.stdout).toBe("");
    expect(run(["announce", "d.md", "--link", "https://example.com/<x>"]).status).not.toBe(0);
    const l = slackLink("https://example.com/a|b");
    expect("text" in l && l.text).toBe("<https://example.com/a%7Cb|Open the doc>");
    expect(slackText("a‮b\u0007c\nd")).toBe("a b c d");
  });

  it("makes no network module part of the command", () => {
    const src = readFileSync(join(__dirname, "..", "src", "announce.ts"), "utf8");
    expect(src).not.toMatch(/node:(net|http|https|dns|tls)|\bfetch\(/);
  });
});
