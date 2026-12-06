// docto new --template problem and docto new --guided (research 12 slice 4, part C): through the built CLI.
import { describe, it, expect, vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { GUIDE_STEPS } from "../src/guide.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const env = { ...process.env, DOCTO_NOW: "2026-12-07T10:00:00Z" };
const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8", timeout: 15000, env });
const tmp = () => mkdtempSync(join(tmpdir(), "docto-new-"));
const parse = (file: string) => { const r = parseDoc(readFileSync(file, "utf8"), file); expect(r.errors).toEqual([]); return r.doc; };

describe("docto new --template problem", () => {
  it("writes a skeleton with pending placeholders that check accepts", () => {
    const f = join(tmp(), "p.md");
    const r = run("new", f, "--title", "Seats reset", "--template", "problem");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("5 placeholder records");
    const doc = parse(f);
    expect(doc.title).toBe("Seats reset");
    expect(doc.created).toBe("2026-12-07");
    expect(doc.records.map((x) => [x.type, x.status])).toEqual([["problem", "pending"], ["impact", "pending"], ["options", "pending"], ["risk", "pending"], ["decision", "pending"]]);
    expect(run("check", f).status).toBe(0);
  });
  it("prints it and writes nothing with --dry-run, never overwrites, and names the templates it has", () => {
    const f = join(tmp(), "p.md");
    const dry = run("new", f, "--title", "T", "--template", "problem", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain(":::problem{id=g-problem");
    expect(existsSync(f)).toBe(false);
    writeFileSync(f, "mine");
    const again = run("new", f, "--title", "T", "--template", "problem");
    expect(again.status).toBe(1);
    expect(again.stderr).toContain("already exists, not overwriting");
    expect(readFileSync(f, "utf8")).toBe("mine");
    const bad = run("new", join(tmp(), "q.md"), "--title", "T", "--template", "nope");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('unknown template "nope" (use problem)');
    const both = run("new", join(tmp(), "q.md"), "--title", "T", "--template", "problem", "--section", "a:A");
    expect(both.status).toBe(1);
    expect(both.stderr).toContain("--section");
  });
});

describe("docto new --guided", () => {
  it("writes the eight-step skeleton and serves it in author mode at the interview's address", async () => {
    const f = join(tmp(), "g.md");
    const child = spawn("node", [cli, "new", f, "--title", "Seats reset", "--guided", "--port", "0"], { env });
    try {
      // The CLI says where it is serving: read that line, however long the start takes.
      const line = await new Promise<string>((resolve, reject) => {
        let out = "", err = "";
        child.stdout.on("data", (d) => { out += String(d); if (/http:\/\/127\.0\.0\.1:\d+\/\?guide=1/.test(out)) resolve(out); });
        child.stderr.on("data", (d) => { err += String(d); });
        child.on("exit", (code) => reject(new Error(`exited ${code}: ${out}${err}`)));
      });
      expect(line).toContain(`Created ${f} with 8 sections`);
      expect(line).toContain("AUTHOR MODE");
      const url = /http:\/\/127\.0\.0\.1:\d+\/\?guide=1/.exec(line)![0];
      expect(parse(f).sections.map((s) => s.id)).toEqual(GUIDE_STEPS.map((s) => s.id));
      const res = await fetch(url);
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).toContain('<meta name="docto-author"');
      expect(html).toContain('id="docto-guide"');
      // No AI unless asked for: the draft route is not there.
      const draft = await fetch(new URL("/author/draft", url), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      expect(draft.status).toBe(404);
    } finally {
      child.kill();
    }
  });
  it("refuses to overwrite, and serves nothing then", () => {
    const f = join(tmp(), "g.md");
    writeFileSync(f, "mine");
    const r = run("new", f, "--title", "T", "--guided", "--port", "0");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("already exists, not overwriting");
    expect(readFileSync(f, "utf8")).toBe("mine");
  });
  it("leaves nothing behind when it cannot serve: a bad port, a port in use, a folder that is not there", async () => {
    const dir = tmp();
    const bad = run("new", join(dir, "a.md"), "--title", "T", "--guided", "--port", "99999");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("--port needs a number from 0 to 65535");
    expect(existsSync(join(dir, "a.md"))).toBe(false);
    const blocker = createServer();
    await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", () => r()));
    try {
      const taken = String((blocker.address() as { port: number }).port);
      const used = run("new", join(dir, "b.md"), "--title", "T", "--guided", "--port", taken);
      expect(used.status).toBe(1);
      expect(used.stderr).toContain("Cannot start server");
      expect(used.stdout).not.toContain("Created");
      expect(existsSync(join(dir, "b.md"))).toBe(false);
    } finally {
      blocker.close();
    }
    const nowhere = run("new", join(dir, "missing", "c.md"), "--title", "T", "--guided", "--port", "0");
    expect(nowhere.status).toBe(1);
    expect(nowhere.stderr).toContain("Cannot write");
    expect(nowhere.stdout).not.toContain("Serving");
    expect(existsSync(join(dir, "missing"))).toBe(false);
  });
  it("--dry-run prints the skeleton and starts no server", () => {
    const f = join(tmp(), "g.md");
    const r = run("new", f, "--title", "T", "--guided", "--dry-run");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("- id: share");
    expect(r.stdout).toContain("not written");
    expect(existsSync(f)).toBe(false);
  });
  it("the help names both", () => {
    const help = run("--help").stdout;
    expect(help).toContain("--template problem");
    expect(help).toContain("--guided");
  });
});
