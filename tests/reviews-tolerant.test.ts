// E2 M1: one old or malformed review file must never hide the others. It is skipped, and said to be skipped:
// by check, and to the author in the viewer. Never a silent "0 asks".
import { describe, it, expect, afterEach } from "vitest";
import { vi } from "vitest";
import { spawnSync } from "node:child_process";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../src/server.js";
import { loadReviews, readReview } from "../src/reviews.js";
import { askPage } from "./ask-page.js";
import { DOC, folder, put, raw } from "./review-fixtures.js";

vi.setConfig({ testTimeout: 20_000 });
const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
const id = (n: number) => `ask-20261206T10000${n}-good0${n}`;
/** A folder with 8 good comments on one.md. */
function eight(): string {
  const dir = folder(["one.md"]);
  for (let n = 1; n <= 8; n++) put(dir, `${id(n)}.json`, raw(id(n), { text: `Comment ${n}` }));
  return dir;
}
async function page(dir: string, author = false) {
  const server = await startServer({ file: join(dir, "one.md"), port: 0, author });
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { base, p: await askPage({ src: DOC("one.md"), base, author }) };
}
const check = (dir: string) => spawnSync("node", [cli, "check", join(dir, "one.md"), "--strict"], { encoding: "utf8", timeout: 15000 });

const BAD: [string, string, unknown, string][] = [
  ["the E2 legacy file: no kind, no anchor, no status", "ask-20250101T000000-old001.json", { id: "ask-20250101T000000-old001", doc: "one.md", created: "2025-01-01T00:00:00.000Z", text: "Legacy comment: no kind, no anchor, no status" }, "no kind"],
  ["no anchor", "ask-20250101T000000-old002.json", { id: "ask-20250101T000000-old002", doc: "one.md", kind: "comment", text: "x" }, "no anchor"],
  ["an anchor with no record", "ask-20250101T000000-old003.json", { id: "ask-20250101T000000-old003", doc: "one.md", kind: "comment", anchor: { quote: "x" } }, "the anchor names no record"],
  ["truncated JSON", "ask-20250101T000000-old004.json", '{"id":"ask-20250101T000000-old004","doc":"one.md","kin', "not valid JSON"],
  ["JSON that is not an object", "ask-20250101T000000-old005.json", "[1,2,3]", "not a JSON object"],
  ["text of the wrong type", "ask-20250101T000000-old006.json", raw("ask-20250101T000000-old006", { text: 5 }), "text is not text"],
  ["an anchor of the wrong type", "ask-20250101T000000-old007.json", raw("ask-20250101T000000-old007", { anchor: "c-window" }), "no anchor"],
  ["replies of the wrong type", "ask-20250101T000000-old008.json", raw("ask-20250101T000000-old008", { replies: { by: "x" } }), "replies is not a list of replies"],
  ["a reply of the wrong shape", "ask-20250101T000000-old009.json", raw("ask-20250101T000000-old009", { reply: { records: "none" } }), "reply has the wrong shape"],
  ["an id that is not the file's", "ask-20250101T000000-old010.json", raw("ask-20250101T000000-other1"), "the id inside does not match the file name"],
  ["a file name that is not a review id", "notes.json", raw("notes"), "the file name is not a review id"],
];

describe("one bad review file (E2 M1)", () => {
  for (const [what, name, content, reason] of BAD) {
    it(`${what}: the 8 good comments still show, and the bad file is counted`, async () => {
      const dir = eight();
      put(dir, name, content);
      const set = loadReviews(join(dir, "one.md"));
      expect(set.mine).toHaveLength(8);
      expect(set.unreadable).toEqual([{ name, reason }]);
      const { base, p } = await page(dir);
      const got = await (await fetch(`${base}/reviews`)).json();
      expect(got.reviews).toHaveLength(8);
      expect(got.unreadable).toBe(1);
      expect(p.$("asks-btn").textContent).toBe("8 comments");
      expect(p.rec("c-window").querySelectorAll(".query")).toHaveLength(8);
    });
  }
  it("check lists the inbox as before and names each file it could not read, with the reason", () => {
    const dir = eight();
    put(dir, BAD[0]![1], BAD[0]![2]);
    put(dir, BAD[3]![1], BAD[3]![2]);
    const r = check(dir);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Inbox: 8 open");
    expect(r.stdout).toContain("2 review files could not be read and were skipped:");
    expect(r.stdout).toContain("ask-20250101T000000-old001.json (no kind)");
    expect(r.stdout).toContain("ask-20250101T000000-old004.json (not valid JSON)");
  });
  it("a file of the wrong kind in reviews/ (cost.jsonl, notes.txt, a temp file) is not a review and is not reported", () => {
    const dir = eight();
    put(dir, "cost.jsonl", "{}\n");
    put(dir, "notes.txt", "hello");
    put(dir, `${id(1)}.json.ab12cd34.tmp`, "{");
    expect(loadReviews(join(dir, "one.md")).unreadable).toEqual([]);
    expect(check(dir).stdout).not.toContain("could not be read");
  });
  it("unknown fields are kept and do no harm; missing optional fields get defaults", () => {
    const r = readReview({ id: "ask-20261206T100001-good01", kind: "comment", anchor: { recordId: "c-window", colour: "red" }, future: { a: 1 }, priority: 3 }, "ask-20261206T100001-good01");
    expect(r).toMatchObject({ kind: "comment", status: "pending", text: "", reader: "", created: "", future: { a: 1 }, priority: 3, anchor: { recordId: "c-window", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "", colour: "red" } });
  });
});

describe("the viewer says so to the author", () => {
  it("in author mode the panel carries 'N review files could not be read'; a reader is not shown it", async () => {
    const dir = eight();
    put(dir, BAD[0]![1], BAD[0]![2]);
    put(dir, BAD[3]![1], BAD[3]![2]);
    const author = (await page(dir, true)).p;
    expect(author.$("asks-note").hidden).toBe(false);
    expect(author.$("asks-note").textContent).toContain("2 review files could not be read");
    expect(author.$("asks-note").textContent).toContain("docto check");
    const reader = (await page(dir)).p;
    expect(reader.$("asks-note").hidden).toBe(true);
    expect(reader.$("asks-btn").textContent).toBe("8 comments");
  });
  it("with every file unreadable the author still gets the button and the note, not an empty page", async () => {
    const dir = folder(["one.md"]);
    put(dir, BAD[0]![1], BAD[0]![2]);
    const p = (await page(dir, true)).p;
    expect(p.$("asks-btn").hidden).toBe(false);
    expect(p.$("asks-btn").textContent).toBe("Comments");
    expect(p.$("asks-note").textContent).toContain("1 review file could not be read");
  });
});

describe("the page itself never zeroes the list over one bad entry", () => {
  const good = (n: number) => raw(id(n), { text: `Comment ${n}` });
  it("a server answer that carries malformed entries still draws the good ones", async () => {
    const reviews = [good(1), { id: "ask-20250101T000000-old001", doc: "one.md", text: "no anchor" }, null, "junk", good(2), raw(id(3), { anchor: { recordId: 7 } }), raw(id(4), { replies: "x" }), raw(id(5), { reply: { outcome: "answered" } }), good(6)];
    const p = await askPage({ src: DOC("one.md"), author: true, handler: () => ({ status: 200, json: { reviews } }) });
    expect(p.rec("c-window").querySelectorAll(".query").map((q) => q.id)).toEqual([id(1), id(2), id(4), id(5), id(6)].map((x) => `q-${x}`));
    expect(p.$("asks-btn").textContent).toBe("5 open comments");
    expect(p.$("asks-note").textContent).toContain("4 review files could not be read");
  });
  it("an answer that is not a list at all leaves the page working", async () => {
    const p = await askPage({ src: DOC("one.md"), handler: () => ({ status: 200, json: { reviews: "nope" } }) });
    expect(p.$("asks-btn").hidden).toBe(true);
    await p.openAsk("c-window");
    expect(p.pop.hidden).toBe(false);
    expect(p.pop.querySelector(".slots")!.hidden).toBe(false);
  });
});
