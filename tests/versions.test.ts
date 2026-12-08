// S15a: doc checkpoints and per-record revert (src/versions.ts, POST /author/versions, op "revert").
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AUTHOR_HEADER, META_AUTHOR } from "../src/brand.js";
import { startServer } from "../src/server.js";
import { compareDocs, listVersions, readVersion, startCheckpoints, takeVersion, versionsReport } from "../src/versions.js";
import { hashText } from "../src/watch.js";
import { call, meta } from "./guide-page.js";

const servers: { close: () => void }[] = [];
const checks: { close: () => void }[] = [];
afterAll(() => { for (const s of servers) s.close(); for (const c of checks) c.close(); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rec = (id: string, body: string, attrs = "status=pending") => `:::claim{id=${id} section=a depth=summary ${attrs}}\n${body}\n:::\n`;
const doc = (...recs: string[]) => `---\ntitle: V\nsections:\n  - id: a\n    title: A\n---\n\n${recs.join("\n")}`;
const APPROVED = "status=approved approved_by=Blake approved_on=2026-12-01";

function tmpFile(src: string): string {
  const dir = mkdtempSync(join(tmpdir(), "docto-versions-"));
  const file = join(dir, "d.md");
  writeFileSync(file, src);
  return file;
}

async function boot(src: string, limits: Record<string, number> = {}) {
  const file = tmpFile(src);
  const sv = await startServer({ file, port: 0, author: true, limits: { quietMs: 60_000, ...limits } });
  servers.push(sv);
  const port = (sv.address() as { port: number }).port;
  const html = (await call(port, "GET", "/")).text;
  const h = { [AUTHOR_HEADER]: meta(html, META_AUTHOR) };
  const base = () => hashText(readFileSync(file, "utf8"));
  return {
    file,
    read: () => readFileSync(file, "utf8"),
    versions: () => call(port, "POST", "/author/versions", {}, h),
    edit: (body: Record<string, unknown>) => call(port, "POST", "/author/edit", { base: base(), ...body }, h),
    revert: (version: string, id: string, extra: Record<string, unknown> = {}) => call(port, "POST", "/author/edit", { op: "revert", args: { version, id }, base: base(), ...extra }, h),
  };
}

describe("revert: one record back as a saved version had it", () => {
  it("a record approved at the checkpoint comes back pending, with a note; dry run writes nothing", async () => {
    const v1 = doc(rec("c1", "Holds last ten minutes.", APPROVED), rec("c2", "Second."));
    const s = await boot(v1);
    const v2 = doc(rec("c1", "Holds last five minutes.", "status=pending"), rec("c2", "Second."));
    writeFileSync(s.file, v2);
    const rep = (await s.versions()).json();
    expect(rep.ref).not.toBeNull();
    expect(rep.items.map((i: { id: string; state: string; revertable: boolean }) => [i.id, i.state, i.revertable])).toEqual([["c1", "changed", true]]);
    expect(rep.items[0].diff).toContain("-Holds last ten minutes.");
    const dry = await s.revert(rep.ref.id, "c1", { dry: true });
    expect([dry.status, dry.json().written]).toEqual([200, false]);
    expect(dry.json().diff).toContain("status=pending");
    expect(s.read()).toBe(v2);
    const done = await s.revert(rep.ref.id, "c1");
    expect([done.status, done.json().written]).toEqual([200, true]);
    const now = s.read();
    expect(now).toContain("Holds last ten minutes.");
    expect(now).not.toContain("status=approved");
    expect(now).not.toContain("approved_by");
  });

  it("a record approved now is refused (422), and says why", async () => {
    const s = await boot(doc(rec("c1", "Old words."), rec("c2", "Second.")));
    writeFileSync(s.file, doc(rec("c1", "New words.", APPROVED), rec("c2", "Second.")));
    const rep = (await s.versions()).json();
    expect(rep.items[0]).toMatchObject({ id: "c1", state: "changed", revertable: false });
    expect(rep.items[0].why).toContain("approved");
    const r = await s.revert(rep.ref.id, "c1");
    expect(r.status).toBe(422);
    expect(s.read()).toContain("New words.");
  });

  it("a deleted record and a renamed record are refused with a plain message", async () => {
    const s = await boot(doc(rec("c1", "One."), rec("c2", "Two."), rec("c3", "Three.")));
    writeFileSync(s.file, doc(rec("c2", "Two."), rec("c9", "Three.")));
    const rep = (await s.versions()).json();
    const by = Object.fromEntries(rep.items.map((i: { id: string; state: string }) => [i.id, i.state]));
    expect(by).toEqual({ c9: "renamed", c1: "removed" });
    expect(rep.items.find((i: { id: string }) => i.id === "c9").from).toBe("c3");
    const before = s.read();
    for (const id of ["c1", "c9"]) {
      const r = await s.revert(rep.ref.id, id);
      expect(r.status).toBe(422);
      expect(r.json().errors[0]).not.toMatch(/\/|Error|at /);
    }
    expect(s.read()).toBe(before);
  });

  it("a record added since is taken out; Undo then puts it back", async () => {
    const s = await boot(doc(rec("c1", "One.")));
    writeFileSync(s.file, doc(rec("c1", "One."), rec("c3", "Added later.")));
    const rep = (await s.versions()).json();
    expect(rep.items.map((i: { id: string; state: string }) => [i.id, i.state])).toEqual([["c3", "added"]]);
    const r = await s.revert(rep.ref.id, "c3");
    expect(r.status).toBe(200);
    expect(s.read()).not.toContain("c3");
    const undo = await s.edit({ op: "undo" });
    expect(undo.status).toBe(200);
    expect(s.read()).toContain("Added later.");
  });

  it("a record that is unchanged, or a record approved since it was added, has nothing to revert", async () => {
    const s = await boot(doc(rec("c1", "One."), rec("c2", "Two.")));
    writeFileSync(s.file, doc(rec("c1", "One."), rec("c2", "Two."), rec("c3", "Added.", APPROVED)));
    const rep = (await s.versions()).json();
    expect(rep.items[0]).toMatchObject({ id: "c3", state: "added", revertable: false });
    expect((await s.revert(rep.ref.id, "c3")).status).toBe(422);
    expect((await s.revert(rep.ref.id, "c1")).status).toBe(422);
  });

  it("bad or unknown version ids are 400 and never touch the file system", async () => {
    const s = await boot(doc(rec("c1", "One.")));
    writeFileSync(s.file, doc(rec("c1", "Changed.")));
    const before = s.read();
    for (const v of ["../../etc/passwd", "", "x".repeat(500), 5, null, "20260101T000000.000Z-deadbeef"]) {
      const r = await s.revert(v as string, "c1");
      expect(r.status).toBe(400);
    }
    expect((await s.revert((await s.versions()).json().ref.id, 7 as unknown as string)).status).toBe(400);
    expect(s.read()).toBe(before);
  });

  it("a stale base is 409; a revert without base is 400", async () => {
    const s = await boot(doc(rec("c1", "One.")));
    writeFileSync(s.file, doc(rec("c1", "Changed.")));
    const rep = (await s.versions()).json();
    expect((await s.revert(rep.ref.id, "c1", { base: "0".repeat(40) })).status).toBe(409);
    expect((await s.revert(rep.ref.id, "c1", { base: undefined })).status).toBe(400);
    expect(s.read()).toContain("Changed.");
  });

  it("a CRLF doc gets the record back with CRLF line ends", async () => {
    const v1 = doc(rec("c1", "One."), rec("c2", "Two.")).replace(/\n/g, "\r\n");
    const s = await boot(v1);
    writeFileSync(s.file, v1.replace("One.", "One, rewritten.\r\nwith a second line."));
    const rep = (await s.versions()).json();
    expect(rep.items.map((i: { id: string }) => i.id)).toEqual(["c1"]);
    const r = await s.revert(rep.ref.id, "c1");
    expect(r.status).toBe(200);
    expect(s.read()).toBe(v1);
  });
});

describe("POST /author/versions without the token", () => {
  it("is refused", async () => {
    const file = tmpFile(doc(rec("c1", "One.")));
    const sv = await startServer({ file, port: 0, author: true, limits: { quietMs: 60_000 } });
    servers.push(sv);
    const port = (sv.address() as { port: number }).port;
    expect((await call(port, "POST", "/author/versions", {})).status).toBe(403);
    expect((await call(port, "POST", "/author/versions", {}, { [AUTHOR_HEADER]: "nope" })).status).toBe(403);
  });
  it("a reader server has no such route", async () => {
    const file = tmpFile(doc(rec("c1", "One.")));
    const sv = await startServer({ file, port: 0 });
    servers.push(sv);
    const port = (sv.address() as { port: number }).port;
    expect((await call(port, "POST", "/author/versions", {})).status).toBe(404);
    expect(existsSync(join(file, "..", ".docto", "versions"))).toBe(false);
  });
});

describe("the store", () => {
  const T0 = Date.parse("2026-12-09T10:00:00.000Z");
  const at = (n: number) => new Date(T0 + n * 1000);

  it("the 51st version drops the oldest", () => {
    const file = tmpFile(doc(rec("c1", "x")));
    const first = takeVersion(file, "text 0\n", "outside", { now: at(0) });
    expect(first.ok).toBe(true);
    const firstId = (first as { entry: { id: string } }).entry.id;
    for (let i = 1; i <= 50; i++) expect(takeVersion(file, `text ${i}\n`, "outside", { now: at(i) }).ok).toBe(true);
    const list = listVersions(file);
    expect(list).toHaveLength(50);
    expect(list.some((v) => v.id === firstId)).toBe(false);
    expect(existsSync(join(file, "..", ".docto", "versions", "d.md", `${firstId}.md`))).toBe(false);
    expect(readdirSync(join(file, "..", ".docto", "versions", "d.md")).filter((n) => n.endsWith(".md"))).toHaveLength(50);
    expect(readFileSync(join(file, "..", ".docto", ".gitignore"), "utf8")).toBe("*\n");
  });

  it("the same text is kept once: equal to the newest is skipped, equal to an older one moves it up", () => {
    const file = tmpFile("a\n");
    expect(takeVersion(file, "a\n", "outside", { now: at(0) }).ok).toBe(true);
    expect(takeVersion(file, "a\n", "outside", { now: at(1) }).ok).toBe(false);
    expect(takeVersion(file, "b\n", "page", { now: at(2) }).ok).toBe(true);
    expect(takeVersion(file, "a\n", "outside", { now: at(3) }).ok).toBe(true);
    const list = listVersions(file);
    expect(list.map((v) => v.sha)).toEqual([hashText("a\n"), hashText("b\n")]);
    expect(list[1]?.who).toBe("page");
  });

  it("the byte caps: one copy over its limit is not kept, the total drops the oldest", () => {
    const file = tmpFile("a\n");
    expect(takeVersion(file, "x".repeat(101), "outside", { now: at(0), maxEach: 100 }).ok).toBe(false);
    expect(listVersions(file)).toEqual([]);
    for (let i = 0; i < 5; i++) expect(takeVersion(file, `${String(i).repeat(40)}\n`, "outside", { now: at(i), maxTotal: 100 }).ok).toBe(true);
    const list = listVersions(file);
    expect(list.reduce((n, v) => n + v.bytes, 0)).toBeLessThanOrEqual(100);
    expect(list.length).toBe(2);
    expect(list[0]?.sha).toBe(hashText(`${"4".repeat(40)}\n`));
  });

  it("a versions folder that is a link elsewhere is refused and nothing is written there", () => {
    const file = tmpFile(doc(rec("c1", "x")));
    const elsewhere = mkdtempSync(join(tmpdir(), "docto-versions-away-"));
    mkdirSync(join(file, "..", ".docto"));
    symlinkSync(elsewhere, join(file, "..", ".docto", "versions"));
    const r = takeVersion(file, "text\n", "outside");
    expect(r.ok).toBe(false);
    expect(readdirSync(elsewhere)).toEqual([]);
    expect(listVersions(file)).toEqual([]);
    expect(versionsReport(file, "text\n")).toEqual({ ref: null, items: [] });
  });

  it("a copy changed on disk is not read back, and an id not in the index is not read", () => {
    const file = tmpFile("a\n");
    const r = takeVersion(file, "a\n", "outside", { now: at(0) });
    const id = (r as { entry: { id: string } }).entry.id;
    expect(readVersion(file, id)).toBe("a\n");
    writeFileSync(join(file, "..", ".docto", "versions", "d.md", `${id}.md`), "tampered\n");
    expect(readVersion(file, id)).toBeNull();
    writeFileSync(join(file, "..", ".docto", "versions", "d.md", "20260101T000000.000Z-deadbeef.md"), "x\n");
    expect(readVersion(file, "20260101T000000.000Z-deadbeef")).toBeNull();
  });

  it("the index records which ids were added, changed and removed since the checkpoint before", () => {
    const file = tmpFile("x\n");
    takeVersion(file, doc(rec("c1", "One."), rec("c2", "Two.")), "outside", { now: at(0) });
    const r = takeVersion(file, doc(rec("c1", "One, changed."), rec("c3", "New.")), "page", { now: at(1) });
    expect(r.ok && r.entry).toMatchObject({ who: "page", added: ["c3"], changed: ["c1"], removed: ["c2"] });
  });
});

describe("the store: orphans and renames", () => {
  it("a copy the index does not list and a stray temp file are swept after a good write, once a minute old", () => {
    const file = tmpFile("x\n");
    takeVersion(file, "text 0\n", "outside", { now: new Date(Date.parse("2026-12-09T10:00:00.000Z")) });
    const dir = join(file, "..", ".docto", "versions", "d.md");
    const old = new Date(Date.now() - 120_000);
    writeFileSync(join(dir, "20200101T000000.000Z-deadbeef.md"), "orphan");
    writeFileSync(join(dir, "index.json.abcd1234.tmp"), "half");
    utimesSync(join(dir, "20200101T000000.000Z-deadbeef.md"), old, old);
    utimesSync(join(dir, "index.json.abcd1234.tmp"), old, old);
    // A fresh one may be a second server's copy between its write and its index: it stays.
    writeFileSync(join(dir, "20200101T000001.000Z-cafebabe.md"), "racing");
    expect(takeVersion(file, "text 1\n", "outside", { now: new Date(Date.parse("2026-12-09T10:00:01.000Z")) }).ok).toBe(true);
    expect(existsSync(join(dir, "20200101T000000.000Z-deadbeef.md"))).toBe(false);
    expect(existsSync(join(dir, "index.json.abcd1234.tmp"))).toBe(false);
    expect(existsSync(join(dir, "20200101T000001.000Z-cafebabe.md"))).toBe(true);
    expect(readdirSync(dir)).toHaveLength(4);
  });

  it("an added record is not revertable when a record of its type was removed (maybe a rename and an edit)", () => {
    const c = compareDocs("d.md", doc(rec("c1", "The cache is warm at start.")), doc(rec("c9", "The cache is cold at start.")));
    expect(c.ok && c.items.find((i) => i.id === "c9")).toMatchObject({ state: "added", revertable: false });
    expect(c.ok && c.items.find((i) => i.id === "c9")?.why).toContain("c1");
  });
});

describe("startCheckpoints: when one is taken", () => {
  const watch = (src: string, o: Parameters<typeof startCheckpoints>[1]) => {
    const file = tmpFile(src);
    const c = startCheckpoints(file, { debounceMs: 20, ...o });
    expect(c).not.toBeNull();
    checks.push(c as { close: () => void });
    return { file, c: c as NonNullable<typeof c> };
  };

  it("takes a baseline at start, and no more before the doc has been quiet", async () => {
    const { file } = watch(doc(rec("c1", "One.")), { quietMs: 400 });
    expect(listVersions(file)).toHaveLength(1);
    writeFileSync(file, doc(rec("c1", "Two.")));
    await sleep(200);
    expect(listVersions(file)).toHaveLength(1);
    await sleep(900);
    expect(listVersions(file)).toHaveLength(2);
  });

  it("takes none when the bytes come back equal to the newest", async () => {
    const src = doc(rec("c1", "One."));
    const { file } = watch(src, { quietMs: 250 });
    writeFileSync(file, doc(rec("c1", "Two.")));
    await sleep(100);
    writeFileSync(file, src);
    await sleep(800);
    expect(listVersions(file)).toHaveLength(1);
    writeFileSync(file, src);
    await sleep(500);
    expect(listVersions(file)).toHaveLength(1);
  });

  it("a doc that never goes quiet is kept once maxWait has passed", async () => {
    const { file } = watch(doc(rec("c1", "0")), { quietMs: 500, maxWaitMs: 700 });
    for (let i = 1; i <= 6; i++) { writeFileSync(file, doc(rec("c1", String(i)))); await sleep(200); }
    expect(listVersions(file).length).toBeGreaterThanOrEqual(2);
  });

  it("an existing index is kept: no second baseline", () => {
    const file = tmpFile(doc(rec("c1", "One.")));
    const a = startCheckpoints(file, { quietMs: 60_000 });
    a?.close();
    const b = startCheckpoints(file, { quietMs: 60_000 });
    b?.close();
    expect(listVersions(file)).toHaveLength(1);
  });

  it("a doc that cannot be watched gives null", () => {
    expect(startCheckpoints(join(tmpdir(), "docto-no-such-folder-xyz", "d.md"))).toBeNull();
  });
});

describe("the server keeps checkpoints", () => {
  it("takes one after the quiet time and tells the page with event: versions", async () => {
    const file = tmpFile(doc(rec("c1", "One.")));
    const sv = await startServer({ file, port: 0, author: true, limits: { quietMs: 250, checkpointDebounceMs: 20 } });
    servers.push(sv);
    const port = (sv.address() as { port: number }).port;
    const html = (await call(port, "GET", "/")).text;
    const ctl = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/events`, { headers: { [AUTHOR_HEADER]: meta(html, META_AUTHOR) }, signal: ctl.signal });
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    let seen = "";
    const pump = (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) return; seen += new TextDecoder().decode(value); } } catch { /* aborted */ } })();
    writeFileSync(file, doc(rec("c1", "Two.")));
    for (let i = 0; i < 40 && !seen.includes("event: versions"); i++) await sleep(100);
    ctl.abort();
    await pump;
    expect(seen).toContain("event: versions");
    expect(listVersions(file)).toHaveLength(2);
  });

  it("a reader server keeps none", async () => {
    const file = tmpFile(doc(rec("c1", "One.")));
    const sv = await startServer({ file, port: 0 });
    servers.push(sv);
    expect(listVersions(file)).toEqual([]);
  });
});
