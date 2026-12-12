// P2 M10, E2 m14: the built HTML file, opened with no server. Asking a question needs the server and the page says so
// up front on the disabled controls, not as an error after a click. A comment can still be written, is kept on the page,
// and leaves as a copyable block or a JSON file the author imports with `docto reviews import`.
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../src/server.js";
import { parseDoc } from "../src/parse.js";
import { docKeyOf, renderDoc } from "../src/render.js";
import { STORAGE_PREFIX } from "../src/brand.js";
import { askPage } from "./ask-page.js";
import { DOC, folder } from "./review-fixtures.js";
import { El, FakeStorage } from "./fake-dom.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const run = (...args: string[]) => { const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
/** The built file opened from disk: no server, no fetch that works. */
const built = (opts: { local?: FakeStorage; name?: string } = {}) => askPage({ src: DOC("one.md"), protocol: "file:", docId: "one.md", ...opts });

describe("the page knows which doc it is", () => {
  it("renderDoc writes the doc id into the page when it is given one, and build gives it", () => {
    const { doc } = parseDoc(DOC("one.md"), "one.md");
    expect(renderDoc(doc, undefined, { docId: "one.md" })).toContain('<meta name="docto-doc" content="one.md">');
    expect(renderDoc(doc)).not.toContain('<meta name="docto-doc"');
    const dir = folder(["one.md"]);
    const out = join(dir, "out.html");
    expect(run("build", join(dir, "one.md"), "-o", out).status).toBe(0);
    expect(readFileSync(out, "utf8")).toContain('<meta name="docto-doc" content="one.md">');
  });
});

describe("Ask in the built file (P2 M10, E2 m14)", () => {
  it("Comment is the one action on show (Simpler and More detail need a server, so they are hidden here), enabled, with a hint that it stays on the page until sent, shown before any click", async () => {
    const p = await built();
    await p.openAsk("c-window");
    expect(p.pop.hidden).toBe(false);
    expect(p.pop.querySelector(".slots")!.hidden).toBe(false);
    const slots = p.pop.querySelector(".slots")!.querySelectorAll("button");
    expect(slots.filter((b) => !b.hidden).map((b) => b.getAttribute("data-slot"))).toEqual(["comment"]);
    expect(slots.filter((b) => b.hidden).map((b) => [b.getAttribute("data-slot"), b.getAttribute("data-srv")])).toEqual([["simpler", "1"], ["more-detail", "1"]]);
    expect(p.slot("comment").disabled).toBe(false);
    const hint = p.$("ask-hint");
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe("No server here: write a comment, then send it to the author from the list.");
    // A hint, not an error: nothing is announced as an alert and the old message is gone.
    expect(hint.getAttribute("role")).not.toBe("alert");
    expect(p.$("ask-msg").hidden).toBe(true);
    expect(p.text()).not.toMatch(/not running|cannot be saved|No answer|Not saved/);
  });
  it("a letter that was once a question action does nothing and asks the server nothing", async () => {
    const p = await built();
    await p.openAsk("c-window");
    for (const k of ["e", "d", "v", "m"]) await p.slot("comment").fire("keydown", { key: k } as never);
    await p.idle();
    expect(p.sent.filter((s) => s.method !== "GET")).toEqual([]);
    expect(p.$("ask-more").hidden).toBe(true);
    expect(p.$("ask-msg").hidden).toBe(true);
  });
  it("focus goes to the one action that works, Comment", async () => {
    const p = await built();
    (p.rec("c-window").querySelector(".ask-rec") as El).box = { left: 10, top: 100, right: 54, bottom: 144, width: 44, height: 44 };
    await p.openAsk("c-window");
    expect(p.document.activeElement).toBe(p.slot("comment"));
  });
});

describe("comments in the built file", () => {
  it("a comment is written, kept on the page and marked as not sent; it survives a reload of the file", async () => {
    const local = new FakeStorage({ [`${STORAGE_PREFIX}-name`]: "Priya" });
    const p = await built({ local });
    await p.compose("c-window", "Why ten minutes and not fifteen?");
    expect(p.sent.filter((s) => s.method !== "GET")).toEqual([]);
    const card = p.rec("c-window").querySelector(".query")!;
    expect(card.getAttribute("data-state")).toBe("local");
    // A card is one line at rest (U4): its state is in its name, and in the note under its words.
    expect(card.getAttribute("aria-label")).toContain(", not sent, by Priya");
    expect(card.querySelector(".qtext")!.textContent).toBe("Why ten minutes and not fifteen?");
    expect(card.querySelector(".q-by")!.textContent).toBe("Priya");
    expect(card.querySelector(".qnote")!.textContent).toBe("Only on this page so far. Send it to the author from the list.");
    // No Reply or Resolve on something the author has not seen; it can be taken back.
    expect(card.querySelector(".q-reply")).toBeNull();
    expect(card.querySelector(".q-resolve")).toBeNull();
    expect(p.$("asks-btn").textContent).toBe("1 comment");
    const again = await built({ local });
    expect(again.rec("c-window").querySelector(".qtext")!.textContent).toBe("Why ten minutes and not fifteen?");
    await again.rec("c-window").querySelector(".q-discard")!.fire("click");
    expect(again.rec("c-window").querySelector(".query")).toBeNull();
    expect((await built({ local })).rec("c-window").querySelector(".query")).toBeNull();
  });
  it("a comment on a part of a drawing works too", async () => {
    const p = await built();
    const bar = p.rec("ch").querySelectorAll("[data-el]").find((e) => e.getAttribute("data-el") === "27 Oct")!;
    await bar.fire("keydown", { key: "c" } as never);
    await p.type(p.$("ask-text"), "Is this the on-sale week?");
    await p.press(p.$("ask-more"), "submit");
    // The card names its part in its one line (the chip under it left with U4).
    expect(p.rec("ch").querySelector(".query .q-tg")!.getAttribute("aria-label")).toBe("Mara, on Bar · 27 Oct: 31 orders: Is this the on-sale week?");
  });
  it("the list offers the comments as a copyable block and as a JSON file, with the doc id and how the author takes them in", async () => {
    const p = await built();
    await p.compose("c-window", "Why ten minutes?");
    await p.compose("c-window", "Who chose it?");
    await p.$("asks-btn").fire("click");
    const box = p.$("asks-export");
    expect(box.hidden).toBe(false);
    expect(box.textContent).toContain("2 comments are only on this page");
    expect(box.textContent).toContain("docto reviews import one.md");
    const block = JSON.parse(p.$("asks-export-text").value);
    expect(block).toMatchObject({ format: "docto-reviews", version: 1, doc: "one.md", title: "one.md" });
    expect(block.reviews.map((r: { text: string; reader: string; kind: string; anchor: { recordId: string } }) => [r.kind, r.reader, r.anchor.recordId, r.text])).toEqual([["comment", "Mara", "c-window", "Why ten minutes?"], ["comment", "Mara", "c-window", "Who chose it?"]]);
    expect(Date.parse(block.reviews[0].created)).not.toBeNaN();
    // Nothing of the page's own bookkeeping leaves with it.
    expect(JSON.stringify(block)).not.toMatch(/"local"|"id"|"status"/);
    await p.press(box.querySelector(".ap-copy")!);
    expect(p.clipboard).toEqual([p.$("asks-export-text").value]);
    await box.querySelector(".ap-download")!.fire("click");
    expect(p.downloads).toHaveLength(1);
    expect(JSON.parse(p.downloads[0]!.text)).toEqual(block);
    expect(p.downloads[0]!.name).toMatch(/^one-comments-\d{4}-\d{2}-\d{2}\.json$/);
  });
  it("two built files with the same file name do not share comments or drafts: the storage key carries the title", async () => {
    // Both were built from a file called one.md, in different folders, and are opened from disk: one file:// storage.
    expect(docKeyOf("one.md", "Seat holds")).not.toBe(docKeyOf("one.md", "Refunds"));
    expect(docKeyOf("one.md", "Seat holds")).toMatch(/^one\.md:[0-9a-f]{10}$/);
    const local = new FakeStorage({ [`${STORAGE_PREFIX}-name`]: "Priya" });
    const session = new FakeStorage();
    const open = (title: string) => askPage({ src: DOC(title), protocol: "file:", docId: "one.md", local, session });
    const a = await open("Seat holds");
    await a.compose("c-window", "About seat holds");
    await a.openAsk("c-window");
    await a.slot("comment").fire("click");
    await a.type(a.$("ask-text"), "Half a thought on seat holds");
    a.stashDraft();
    const b = await open("Refunds");
    expect(b.rec("c-window").querySelector(".query")).toBeNull();
    expect(b.$("asks-btn").hidden).toBe(true);
    expect(b.$("asks-export").hidden).toBe(true);
    expect(b.pop.hidden).toBe(true);
    await b.compose("c-window", "About refunds");
    await b.$("asks-btn").fire("click");
    const sent = JSON.parse(b.$("asks-export-text").value);
    expect(sent.title).toBe("Refunds");
    expect(sent.reviews.map((r: { text: string }) => r.text)).toEqual(["About refunds"]);
    // The first doc still has its own, and its draft.
    const again = await open("Seat holds");
    expect(again.rec("c-window").querySelector(".qtext")!.textContent).toBe("About seat holds");
    expect(again.$("ask-text").value).toBe("Half a thought on seat holds");
  });
  it("the import command in the hint quotes a file name a shell would split", async () => {
    const p = await askPage({ src: DOC("T"), protocol: "file:", docId: "Q3 plan (it's final).md" });
    await p.compose("c-window", "Hm");
    await p.$("asks-btn").fire("click");
    expect(p.$("asks-export-how").querySelector("code")!.textContent).toBe("docto reviews import 'Q3 plan (it'\\''s final).md' <file>");
  });
  it("with nothing written there is no export, and no asks button", async () => {
    const p = await built();
    expect(p.$("asks-btn").hidden).toBe(true);
    expect(p.$("asks-export").hidden).toBe(true);
  });
});

describe("a served page that lost its server (nit: resend when it is back)", () => {
  it("a comment written while the server was away is kept on the page, then sent when the server answers again, once", async () => {
    const dir = folder(["one.md"]);
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const local = new FakeStorage({ [`${STORAGE_PREFIX}-name`]: "Priya" });
    let up = true;
    const sent: { url: string; method: string; body: any }[] = [];
    const gate = async (url: string, method: string, body: unknown) => {
      if (!up) throw new Error("down");
      sent.push({ url, method, body });
      const r = await fetch(base + url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, json: await r.json() };
    };
    const open = () => askPage({ src: DOC("one.md"), docId: "one.md", local, handler: gate as never });
    const p = await open();
    up = false;
    await p.compose("c-window", "Written while it was away");
    const card = p.rec("c-window").querySelector(".query")!;
    expect(card.getAttribute("data-state")).toBe("local");
    const files = () => (existsSync(join(dir, "reviews")) ? readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")) : []);
    expect(files()).toEqual([]);
    // The server is back and the page is opened again.
    up = true;
    const again = await open();
    await again.idle();
    expect(files()).toHaveLength(1);
    const saved = JSON.parse(readFileSync(join(dir, "reviews", files()[0]!), "utf8"));
    expect(saved).toMatchObject({ doc: "one.md", reader: "Priya", text: "Written while it was away", status: "pending" });
    expect(saved.clientId).toMatch(/^local-[a-z0-9-]+$/);
    const now = again.rec("c-window").querySelectorAll(".query");
    expect(now).toHaveLength(1);
    expect(now[0]!.getAttribute("data-state")).toBe("open");
    expect(again.$("asks-export").hidden).toBe(true);
    again.flush();
    expect(again.$("live").textContent).toContain("1 comment kept on this page was sent");
    // Nothing is left to send, and sending the same one again (the answer was lost, not the comment) saves nothing new.
    const third = await open();
    await third.idle();
    expect(third.rec("c-window").querySelectorAll(".query")).toHaveLength(1);
    const dup = await fetch(`${base}/reviews`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "comment", lens: "po", reader: "Priya", text: "Written while it was away", anchor: saved.anchor, clientId: saved.clientId }) });
    expect(dup.status).toBe(200);
    expect((await dup.json()).id).toBe(saved.id);
    expect(files()).toHaveLength(1);
  });
});

describe("docto reviews import", () => {
  async function exported(dir: string) {
    const p = await built({ name: "Priya" });
    await p.compose("c-window", "Why ten minutes?");
    const bar = p.rec("ch").querySelectorAll("[data-el]").find((e) => e.getAttribute("data-el") === "27 Oct")!;
    await bar.fire("keydown", { key: "c" } as never);
    await p.type(p.$("ask-text"), "On-sale week?");
    p.$("ask-needs").checked = true;
    await p.press(p.$("ask-more"), "submit");
    await p.$("asks-btn").fire("click");
    const file = join(dir, "from-priya.json");
    writeFileSync(file, p.$("asks-export-text").value);
    return file;
  }
  const saved = (dir: string) => (existsSync(join(dir, "reviews")) ? readdirSync(join(dir, "reviews")).filter((n) => n.endsWith(".json")).sort().map((n) => JSON.parse(readFileSync(join(dir, "reviews", n), "utf8"))) : []);

  it("--dry-run lists what would come in and writes nothing", async () => {
    const dir = folder();
    const file = await exported(dir);
    const r = run("reviews", "import", join(dir, "one.md"), file, "--dry-run");
    expect(r.status).toBe(0);
    expect(r.out).toContain("would import: Comment on c-window by Priya: Why ten minutes?");
    expect(r.out).toContain("would import: Comment on ch (27 Oct) by Priya: On-sale week?");
    expect(r.out).toContain("dry run: 2 reviews for one.md, nothing written");
    expect(saved(dir)).toEqual([]);
  });
  it("writes each comment as an open review of that doc, and the viewer then shows them", async () => {
    const dir = folder();
    const file = await exported(dir);
    const r = run("reviews", "import", join(dir, "one.md"), file);
    expect(r.status).toBe(0);
    expect(r.out).toContain("Imported 2 reviews for one.md");
    const got = saved(dir);
    expect(got).toHaveLength(2);
    for (const g of got) {
      expect(g).toMatchObject({ doc: "one.md", reader: "Priya", kind: "comment", status: "pending" });
      // One view: a review carries no lens.
      expect("lens" in g).toBe(false);
      expect(g.id).toMatch(/^ask-\d{8}T\d{6}-[a-z0-9]{4,12}$/);
      expect(typeof g.imported).toBe("string");
    }
    expect(got.map((g) => g.anchor.element).sort()).toEqual(["27 Oct", undefined].sort());
    expect(run("check", join(dir, "one.md")).out).toContain("Inbox: 2 open");
    const server = await startServer({ file: join(dir, "one.md"), port: 0 });
    servers.push(server);
    const p = await askPage({ src: DOC("one.md"), base: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
    expect(p.$("asks-btn").textContent).toBe("2 comments");
    // The other doc in the folder sees none of them.
    expect(run("check", join(dir, "two.md")).out).not.toContain("Inbox");
  });
  it("importing the same file twice adds nothing the second time", async () => {
    const dir = folder();
    const file = await exported(dir);
    run("reviews", "import", join(dir, "one.md"), file);
    const again = run("reviews", "import", join(dir, "one.md"), file);
    expect(again.status).toBe(0);
    expect(again.out).toContain("Imported 0 reviews for one.md (2 already imported, skipped)");
    expect(saved(dir)).toHaveLength(2);
  });
  it("refuses an export made from another doc: the doc id must match, unless --force says it is this doc renamed", async () => {
    const dir = folder();
    const file = await exported(dir);
    const r = run("reviews", "import", join(dir, "two.md"), file);
    expect(r.status).toBe(1);
    expect(r.err).toContain('this export is for one.md ("one.md"), not two.md ("two.md")');
    expect(r.err).toContain("--force");
    expect(saved(dir)).toEqual([]);
    const forced = run("reviews", "import", join(dir, "two.md"), file, "--force");
    expect(forced.status).toBe(0);
    expect(saved(dir).map((g) => g.doc)).toEqual(["two.md", "two.md"]);
  });
  it("refuses when no comment matches the doc as it is now: a different doc with the same file name", async () => {
    const dir = folder();
    const file = await exported(dir);
    // Another one.md, elsewhere: same record ids, different words.
    const elsewhere = folder(["one.md"]);
    writeFileSync(join(elsewhere, "one.md"), DOC("Another doc").replace("ten minutes", "a whole hour").replace("27 Oct,31", "27 Oct,99"));
    const r = run("reviews", "import", join(elsewhere, "one.md"), file);
    expect(r.status).toBe(1);
    expect(r.err).toContain('none of the 2 reviews matches one.md as it is now');
    expect(r.err).toContain('this export ("one.md") is from a different doc with the same file name');
    expect(r.err).toContain("--force");
    expect(saved(elsewhere)).toEqual([]);
    expect(run("reviews", "import", join(elsewhere, "one.md"), file, "--dry-run").status).toBe(1);
    const forced = run("reviews", "import", join(elsewhere, "one.md"), file, "--force");
    expect(forced.status).toBe(0);
    expect(forced.out).toContain("Imported 2 reviews for one.md; 2 of the 2 were written on an earlier version of their record");
    expect(saved(elsewhere)).toHaveLength(2);
  });
  it("imports when only some records changed, and says how many comments are on an earlier version", async () => {
    const dir = folder();
    const file = await exported(dir);
    writeFileSync(join(dir, "one.md"), DOC("one.md").replace("ten minutes", "fifteen minutes"));
    const r = run("reviews", "import", join(dir, "one.md"), file);
    expect(r.status).toBe(0);
    expect(r.out).toContain("Imported 2 reviews for one.md; 1 of the 2 was written on an earlier version of its record");
  });
  it("an export with no dates, or dates from the future, still imports once only; a future date is brought back to now", async () => {
    const dir = folder();
    const file = await exported(dir);
    const data = JSON.parse(readFileSync(file, "utf8"));
    delete data.reviews[0].created;
    data.reviews[1].created = "2999-01-01T00:00:00.000Z";
    writeFileSync(file, JSON.stringify(data));
    const one = join(dir, "one.md");
    expect(run("reviews", "import", one, file).out).toContain("Imported 2 reviews");
    await new Promise((r) => setTimeout(r, 1100));
    const again = run("reviews", "import", one, file);
    expect(again.out).toContain("Imported 0 reviews for one.md (2 already imported, skipped)");
    const got = saved(dir);
    expect(got).toHaveLength(2);
    for (const g of got) expect(Date.parse(g.created)).toBeLessThanOrEqual(Date.now());
  });
  it("validates every review first and writes none if one is bad", async () => {
    const dir = folder();
    const file = await exported(dir);
    const data = JSON.parse(readFileSync(file, "utf8"));
    data.reviews.push({ kind: "comment", lens: "po", reader: "Priya", text: "x", anchor: { recordId: "no-such-record", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } });
    data.reviews.push({ kind: "comment", lens: "po", reader: "", text: "x", anchor: { recordId: "c-window" } });
    data.reviews.push({ kind: "comment", lens: "po", reader: "Priya", text: "x", anchor: { recordId: "ch", element: "no such bar" } });
    writeFileSync(file, JSON.stringify(data));
    const r = run("reviews", "import", join(dir, "one.md"), file);
    expect(r.status).toBe(1);
    expect(r.err).toContain("review 3: anchor.recordId is not in this doc");
    expect(r.err).toContain("review 4: reader is required");
    expect(r.err).toContain("review 5: anchor.element is not an element of that record");
    expect(r.err).toContain("nothing imported");
    expect(saved(dir)).toEqual([]);
  });
  it("says plainly what is wrong with a file that is not an export", () => {
    const dir = folder();
    const f = (name: string, content: string) => { const p = join(mkdtempSync(join(tmpdir(), "docto-imp-")), name); writeFileSync(p, content); return p; };
    const one = join(dir, "one.md");
    expect(run("reviews", "import", one, f("a.json", "{nope")).err).toContain("is not valid JSON");
    expect(run("reviews", "import", one, f("b.json", '{"hello":1}')).err).toContain("is not a docto reviews export");
    expect(run("reviews", "import", one, f("c.json", '{"format":"docto-reviews","version":9,"doc":"one.md","reviews":[]}')).err).toContain("version 9");
    expect(run("reviews", "import", one, f("d.json", '{"format":"docto-reviews","version":1,"doc":"one.md","reviews":[]}')).err).toContain("holds no reviews");
    expect(run("reviews", "import", one, join(dir, "missing.json")).err).toContain("Cannot read");
    expect(run("reviews", "import", one).status).toBe(1);
    expect(run("--help").out).toContain("docto reviews import <file.md> (<export.json> | --stdin) [--dry-run] [--force]");
    expect(saved(dir)).toEqual([]);
  });
});
