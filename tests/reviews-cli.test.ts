// P3: there was no way to resolve or answer a comment from the terminal. `reviews list`, `reviews resolve`, `reviews reply`.
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../src/server.js";
import { askPage } from "./ask-page.js";
import { DOC, folder, put, raw } from "./review-fixtures.js";

vi.setConfig({ testTimeout: 20_000 });
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (...args: string[]) => { const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const A = "ask-20261206T100001-aaaa01", B = "ask-20261206T100002-bbbb02", C = "ask-20261206T100003-cccc03";
function setup() {
  const dir = folder();
  put(dir, `${A}.json`, raw(A, { text: "Why ten minutes?" }));
  put(dir, `${B}.json`, raw(B, { text: "Second thought" }));
  put(dir, `${C}.json`, raw(C, { doc: "two.md", text: "On the other doc" }));
  const one = join(dir, "one.md"), two = join(dir, "two.md");
  const read = (id: string) => JSON.parse(readFileSync(join(dir, "reviews", `${id}.json`), "utf8"));
  const bytes = () => readdirSync(join(dir, "reviews")).sort().map((n) => readFileSync(join(dir, "reviews", n), "utf8")).join("\n");
  return { dir, one, two, read, bytes };
}
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });

describe("docto reviews resolve", () => {
  it("marks one comment resolved; check no longer lists it; the viewer shows it resolved", async () => {
    const t = setup();
    const r = run("reviews", "resolve", t.one, A);
    expect(r.status).toBe(0);
    expect(r.out).toBe(`Resolved ${A} (Comment on c-window by Mara: Why ten minutes?)\n`);
    expect(t.read(A).status).toBe("resolved");
    expect(t.read(B).status).toBe("pending");
    const check = run("check", t.one).out;
    expect(check).toContain("Inbox: 1 open");
    expect(check).not.toContain(A);
    const server = await startServer({ file: t.one, port: 0, answerer: null });
    servers.push(server);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
    expect(p.document.getElementById(`q-${A}`)!.getAttribute("data-state")).toBe("resolved");
    expect(p.$("asks-btn").textContent).toBe("1 ask");
  });
  it("--note adds a closing reply signed --by, then resolves", () => {
    const t = setup();
    const r = run("reviews", "resolve", t.one, A, "--note", "The bank sets ten minutes; see c-bank.", "--by", "Blake");
    expect(r.status).toBe(0);
    expect(r.out).toContain("with a note from Blake");
    const saved = t.read(A);
    expect(saved.status).toBe("resolved");
    expect(saved.replies).toHaveLength(1);
    expect(saved.replies[0]).toMatchObject({ by: "Blake", text: "The bank sets ten minutes; see c-bank." });
    expect(Date.parse(saved.replies[0].ts)).not.toBeNaN();
  });
  it("takes the unique ending of an id, and refuses an ending that fits two", () => {
    const t = setup();
    expect(run("reviews", "resolve", t.one, "aaaa01").status).toBe(0);
    expect(t.read(A).status).toBe("resolved");
    put(t.dir, "ask-20261206T100009-zzbb02.json", raw("ask-20261206T100009-zzbb02"));
    const two = run("reviews", "resolve", t.one, "bb02");
    expect(two.status).toBe(1);
    expect(two.err).toContain("matches 2 reviews");
    expect(t.read(B).status).toBe("pending");
  });
  it("--dry-run says what it would do and writes nothing", () => {
    const t = setup();
    const before = t.bytes();
    const r = run("reviews", "resolve", t.one, A, "--note", "Done", "--dry-run");
    expect(r.status).toBe(0);
    expect(r.out).toContain(`dry run: would reply as author, then resolve ${A}`);
    expect(t.bytes()).toBe(before);
  });
  it("refuses another doc's review, an unknown id and a missing doc, and changes nothing", () => {
    const t = setup();
    const before = t.bytes();
    const other = run("reviews", "resolve", t.one, C);
    expect(other.status).toBe(1);
    expect(other.err).toContain("belongs to another doc, not one.md");
    const none = run("reviews", "resolve", t.one, "ask-20261206T999999-nope00");
    expect(none.status).toBe(1);
    expect(none.err).toContain("no review ask-20261206T999999-nope00 for one.md");
    expect(run("reviews", "resolve", join(t.dir, "missing.md"), A).status).toBe(1);
    expect(run("reviews", "resolve", t.one).status).toBe(1);
    expect(run("reviews", "resolve", t.one, A, "--force").err).toContain("unknown flag --force");
    expect(t.bytes()).toBe(before);
    // The same review resolves from its own doc.
    expect(run("reviews", "resolve", t.two, C).status).toBe(0);
  });
  it("resolving twice is a no-op that says so", () => {
    const t = setup();
    run("reviews", "resolve", t.one, A);
    const before = t.bytes();
    const again = run("reviews", "resolve", t.one, A);
    expect(again.status).toBe(0);
    expect(again.out).toContain("already resolved");
    expect(t.bytes()).toBe(before);
  });
});

describe("docto reviews reply", () => {
  it("adds a reply to the thread, keeps it open, and takes it off the inbox", () => {
    const t = setup();
    const r = run("reviews", "reply", t.one, A, "--text", "Checking with the bank.", "--by", "Blake");
    expect(r.status).toBe(0);
    expect(r.out).toContain(`Replied to ${A}`);
    expect(t.read(A)).toMatchObject({ status: "pending", replies: [{ by: "Blake", text: "Checking with the bank." }] });
    run("reviews", "reply", t.one, A, "--text", "Bank confirmed.");
    expect(t.read(A).replies.map((x: { by: string }) => x.by)).toEqual(["Blake", "author"]);
    expect(run("check", t.one).out).toContain("Inbox: 1 open");
  });
  it("needs --text, and refuses text over 2000 characters", () => {
    const t = setup();
    const before = t.bytes();
    expect(run("reviews", "reply", t.one, A).err).toContain("needs --text");
    expect(run("reviews", "reply", t.one, A, "--text", "   ").status).toBe(1);
    expect(run("reviews", "reply", t.one, A, "--text", "x".repeat(2001)).err).toContain("longer than 2000");
    expect(t.bytes()).toBe(before);
  });
});

describe("docto reviews list", () => {
  it("lists this doc's open reviews with their ids, and counts the rest", () => {
    const t = setup();
    run("reviews", "resolve", t.one, B);
    const open = run("reviews", "list", t.one);
    expect(open.status).toBe(0);
    expect(open.out).toContain(`${A}  open`);
    expect(open.out).toContain("Comment on c-window by Mara (2026-12-06): Why ten minutes?");
    expect(open.out).not.toContain(B);
    expect(open.out).not.toContain(C);
    expect(open.out).toContain("1 of 2 reviews for one.md shown");
    expect(open.out).toContain("1 belong to other docs");
    const all = run("reviews", "list", t.one, "--all").out;
    expect(all).toContain(`${B}  resolved`);
  });
});

describe("help and the skill", () => {
  it("--help lists the reviews commands, and an unknown subcommand says which exist", () => {
    const help = run("--help").out;
    for (const c of ["docto reviews list <file.md>", "docto reviews resolve <file.md> <review-id> [--note T]", "docto reviews reply <file.md> <review-id> --text T"]) expect(help).toContain(c);
    const bad = run("reviews", "nope");
    expect(bad.status).toBe(1);
    expect(bad.err).toContain("reviews needs one of: list, resolve, reply, import, adopt");
  });
  it("the docto skill teaches the same three commands", () => {
    const skill = readFileSync(join(root, ".claude", "skills", "docto", "SKILL.md"), "utf8");
    for (const c of ["reviews list", "reviews resolve", "reviews reply", "reviews import", "reviews adopt"]) expect(skill).toContain(c);
  });
});
