// Review of wave B, must-fix 2: the doc id was the file name as typed. On a case-insensitive disk `ONE.md` and
// `one.md` are one file but were two doc ids, and a renamed doc lost its comments with no way back.
import { describe, it, expect } from "vitest";
import { vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { comment, folder, put, raw, serve } from "./review-fixtures.js";
import { docIdOf, loadReviews } from "../src/reviews.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const run = (...args: string[]) => { const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const A = "ask-20261206T100001-aaaa01", B = "ask-20261206T100002-bbbb02", C = "ask-20261206T100003-cccc03";
const read = (dir: string, id: string) => JSON.parse(readFileSync(join(dir, "reviews", `${id}.json`), "utf8"));
const bytes = (dir: string) => readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")).sort().map((n) => `${n}\n${readFileSync(join(dir, "reviews", n), "utf8")}`).join("\n");
/** Does this disk treat ONE.md and one.md as the same file? (macOS and Windows by default: yes.) */
const foldsCase = (dir: string) => existsSync(join(dir, "ONE.md"));

describe("the doc id is the file's real name on disk, not the name as typed", () => {
  it("a path typed in another case names the same doc where the disk says it is the same file", async () => {
    const dir = folder();
    put(dir, `${A}.json`, raw(A));
    if (!foldsCase(dir)) {
      // A case-sensitive disk: ONE.md is simply another (missing) file, and the id is what was typed.
      expect(docIdOf(join(dir, "ONE.md"))).toBe("ONE.md");
      return;
    }
    expect(docIdOf(join(dir, "ONE.md"))).toBe("one.md");
    expect(docIdOf(join(dir, "One.MD"))).toBe("one.md");
    expect(loadReviews(join(dir, "ONE.md")).mine.map((r) => r.id)).toEqual([A]);
    const list = run("reviews", "list", join(dir, "ONE.md"));
    expect(list.out).toContain(A);
    expect(list.out).toContain("1 of 1 review for one.md");
    expect(run("check", join(dir, "ONE.md")).out).toContain("Inbox: 1 open");
    // A server started with the other spelling files new comments under the real name: nothing is orphaned.
    const s = await serve(join(dir, "ONE.md"));
    const made = await s.call("POST", "/reviews", comment("c-window", "Second"));
    expect(made.json.doc).toBe("one.md");
    expect((await s.call("GET", "/reviews")).json.reviews).toHaveLength(2);
    expect(run("reviews", "resolve", join(dir, "ONE.md"), A).status).toBe(0);
    expect(read(dir, A)).toMatchObject({ doc: "one.md", status: "resolved" });
  });
  it("a file that is not there keeps the name as typed, and a name that differs by more than case is another doc", () => {
    const dir = folder();
    expect(docIdOf(join(dir, "nope.md"))).toBe("nope.md");
    expect(docIdOf(join(dir, "two.md"))).toBe("two.md");
    expect(docIdOf("/no/such/folder/x.md")).toBe("x.md");
  });
  it("a doc renamed only in case keeps its reviews: the old spelling names no other file", () => {
    const dir = folder();
    put(dir, `${A}.json`, raw(A, { doc: "One.md" }));
    put(dir, `${B}.json`, raw(B, { doc: "two.md" }));
    const set = loadReviews(join(dir, "one.md"));
    expect(set.mine.map((r) => r.id)).toEqual([A]);
    expect([...set.others]).toEqual([["two.md", 1]]);
    // Nothing was rewritten to make that so.
    expect(read(dir, A).doc).toBe("One.md");
  });
});

describe("a renamed doc: check says where its reviews went and reviews adopt brings them back", () => {
  function renamed() {
    const dir = folder();
    put(dir, `${A}.json`, raw(A, { text: "Why ten minutes?" }));
    put(dir, `${B}.json`, raw(B, { text: "Second thought", anchor: { recordId: "gone-record", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
    put(dir, `${C}.json`, raw(C, { doc: "two.md" }));
    mkdirSync(join(dir, "reviews", "jobs"), { recursive: true });
    writeFileSync(join(dir, "reviews", "jobs", "job-1.json"), JSON.stringify({ id: "job-1", status: "queued", doc: "one.md", review: A, question: { text: "why?", recordId: "c-window" } }));
    renameSync(join(dir, "one.md"), join(dir, "hold-window.md"));
    return { dir, doc: join(dir, "hold-window.md") };
  }
  it("check names the missing doc id and the command that re-attaches its reviews", () => {
    const { dir, doc } = renamed();
    const c = run("check", doc);
    expect(c.out).not.toContain("Inbox");
    expect(c.out).toContain("3 reviews belong to other docs and are ignored here (one.md: 2, two.md: 1). This doc is hold-window.md");
    expect(c.out).toContain(`Reviews: 2 reviews are filed under one.md, and no file of that name is in this folder. If this doc was renamed from it, re-attach them: docto reviews adopt ${doc} --from one.md`);
    // two.md is still there, so nothing is suggested for it.
    expect(c.out).not.toContain("--from two.md");
    expect(run("check", join(dir, "two.md")).out).toContain("docto reviews adopt");
  });
  it("--dry-run lists what would move and writes nothing", () => {
    const { dir, doc } = renamed();
    const before = bytes(dir);
    const r = run("reviews", "adopt", doc, "--from", "one.md", "--dry-run");
    expect(r.status).toBe(0);
    expect(r.out).toContain(`would adopt: ${A}  Comment on c-window by Mara: Why ten minutes?`);
    expect(r.out).toContain(`would adopt: ${B}  Comment on gone-record by Mara: Second thought (this doc has no record gone-record)`);
    expect(r.out).toContain("dry run: 2 reviews and 1 research job would move from one.md to hold-window.md, nothing written");
    expect(bytes(dir)).toBe(before);
    expect(JSON.parse(readFileSync(join(dir, "reviews", "jobs", "job-1.json"), "utf8")).doc).toBe("one.md");
  });
  it("adopt re-files the reviews and their jobs under this doc, says so for each, and leaves other docs' alone", () => {
    const { dir, doc } = renamed();
    const other = readFileSync(join(dir, "reviews", `${C}.json`), "utf8");
    const r = run("reviews", "adopt", doc, "--from", "one.md");
    expect(r.status).toBe(0);
    expect(r.out).toContain(`  ${A}  Comment on c-window by Mara: Why ten minutes?`);
    expect(r.out).toContain("Adopted 2 reviews and 1 research job from one.md into hold-window.md (1 points at a record this doc does not have)");
    expect(read(dir, A)).toMatchObject({ doc: "hold-window.md", adoptedFrom: "one.md", text: "Why ten minutes?", status: "pending" });
    expect(read(dir, B).doc).toBe("hold-window.md");
    expect(readFileSync(join(dir, "reviews", `${C}.json`), "utf8")).toBe(other);
    expect(JSON.parse(readFileSync(join(dir, "reviews", "jobs", "job-1.json"), "utf8")).doc).toBe("hold-window.md");
    expect(readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    const c = run("check", doc);
    expect(c.out).toContain("Inbox: 3 open");
    expect(c.out).not.toContain("reviews adopt");
    // Doing it again finds nothing left to move.
    const again = run("reviews", "adopt", doc, "--from", "one.md");
    expect(again.status).toBe(1);
    expect(again.err).toContain("no reviews are filed under one.md");
  });
  it("refuses to take reviews from a doc that is still in the folder, from itself, or when none fits this doc", () => {
    const { dir, doc } = renamed();
    const before = bytes(dir);
    const still = run("reviews", "adopt", doc, "--from", "two.md");
    expect(still.status).toBe(1);
    expect(still.err).toContain("two.md is still a doc in this folder; its reviews stay with it");
    expect(run("reviews", "adopt", doc, "--from", "hold-window.md").err).toContain("are already this doc's");
    expect(run("reviews", "adopt", doc, "--from", "never.md").err).toContain("no reviews are filed under never.md (other doc ids here: one.md, two.md)");
    expect(run("reviews", "adopt", doc, "--from", "../x.md").err).toContain("not a doc id");
    put(dir, `${A}.json`, raw(A, { anchor: { recordId: "x1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
    const mid = bytes(dir);
    const none = run("reviews", "adopt", doc, "--from", "one.md");
    expect(none.status).toBe(1);
    expect(none.err).toContain("none of the 2 reviews filed under one.md points at a record of hold-window.md");
    expect(bytes(dir)).toBe(mid);
    expect(mid).not.toBe(before);
    expect(run("reviews", "adopt").status).toBe(1);
    expect(run("--help").out).toContain("docto reviews adopt <file.md> [--from <old-doc-id>] [--dry-run]");
  });
  it("with no --from it adopts the reviews that have no doc field, and check points at it", () => {
    const dir = folder();
    const { doc: _d, ...old } = raw(A);
    put(dir, `${A}.json`, old);
    const one = join(dir, "one.md");
    expect(run("check", one).out).toContain(`To make them this doc's: docto reviews adopt ${one}`);
    expect(run("reviews", "adopt", one, "--dry-run").out).toContain("dry run: 1 review would move from (no doc) to one.md, nothing written");
    const r = run("reviews", "adopt", one);
    expect(r.status).toBe(0);
    expect(r.out).toContain("Adopted 1 review from (no doc) into one.md");
    expect(read(dir, A).doc).toBe("one.md");
    expect(run("check", one).out).toContain("Inbox: 1 open");
    expect(run("check", join(dir, "two.md")).out).toContain("1 review belongs to other docs");
    const nothing = run("reviews", "adopt", one);
    expect(nothing.status).toBe(0);
    expect(nothing.out).toContain("Nothing to adopt");
  });
});
