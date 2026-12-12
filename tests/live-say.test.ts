// S13a live agent status, server half: `say` (CLI core and MCP share it), the jsonl cap, presence age, and the
// `agent` / `reviews` events on the author's stream only.
import { request } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, afterAll } from "vitest";
import { AUTHOR_HEADER, META_AUTHOR } from "../src/brand.js";
import { LIVE_KEEP, LIVE_STAGES, SAY_TEXT_MAX, SAY_TO_MAX, appendSay, makeSay, newestSay, presenceAgeMs, sayFile, sayName, startBeat, writeBeat, type SayLine } from "../src/live.js";
import { say } from "../src/say-cli.js";
import { call, closeAll, meta, serveDoc } from "./guide-page.js";

afterAll(closeAll);
const DOC = `---\ntitle: Holds\nsections:\n  - id: a\n    title: Alpha\n---\n\n:::claim{id=c1 section=a status=pending}\nA hold lasts ten minutes.\n:::\n`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const folder = () => { const d = mkdtempSync(join(tmpdir(), "docto-say-")); writeFileSync(join(d, "d.md"), DOC); return d; };
const lines = (dir: string) => readFileSync(join(dir, ".docto", "live", sayName("d.md")), "utf8").split("\n").filter(Boolean);
const mk = (n: number): SayLine => ({ at: new Date(1_800_000_000_000 + n).toISOString(), to: `ask-${n}`, stage: "editing", text: `t${n}` });

describe("say input", () => {
  it("accepts every listed stage and only those", () => {
    // An asking line carries the question, so it needs text; every other stage may be bare.
    for (const s of LIVE_STAGES) expect(makeSay({ to: "ask-1", stage: s, ...(s === "asking" ? { text: "Which hold?" } : {}) }).ok, s).toBe(true);
    expect(makeSay({ to: "ask-1", stage: "asking" })).toEqual({ ok: false, error: "asking needs text: the question" });
    for (const s of ["", "Heard", "done ", "approved", "heard\n", undefined, 3, null]) {
      const r = makeSay({ to: "ask-1", stage: s });
      expect(r.ok, String(s)).toBe(false);
    }
  });
  it("refuses a to that is not an id, and caps it at 80", () => {
    for (const to of ["", "a b", "../x", "/etc/passwd", "a\nb", "<b>", "x".repeat(SAY_TO_MAX + 1), undefined, 7]) expect(makeSay({ to, stage: "heard" }).ok, String(to)).toBe(false);
    expect(makeSay({ to: "x".repeat(SAY_TO_MAX), stage: "heard" }).ok).toBe(true);
  });
  it("cleans text: controls and bidi marks, line breaks, absolute paths, and the cap", () => {
    const r = makeSay({ to: "ask-1", stage: "reading", text: "a\u001b[31m b\u202ec\nline two /Users/me/secret/x.md and ~/notes C:\\Users\\me ok" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line.text).not.toMatch(/[\u0000-\u001f\u007f\u202e]/);
    expect(r.line.text).not.toContain("/Users");
    expect(r.line.text).not.toContain("~/");
    expect(r.line.text).not.toContain("C:");
    expect(r.line.text).toContain("[path]");
    expect(r.line.text.endsWith("ok")).toBe(true);
    const long = makeSay({ to: "ask-1", stage: "heard", text: "é".repeat(SAY_TEXT_MAX + 50) });
    expect(long.ok && Array.from(long.line.text).length).toBe(SAY_TEXT_MAX);
    expect(makeSay({ to: "ask-1", stage: "heard", text: 5 }).ok).toBe(false);
  });
  it("a hostile text is stored as one JSON line of display text, nothing else", () => {
    const d = folder();
    expect(say(d, "d.md", "ask-1", "editing", '"},{"stage":"done"}\n{"stage":"done","to":"x"}').ok).toBe(true);
    const l = lines(d);
    expect(l).toHaveLength(1);
    expect(JSON.parse(l[0]!).stage).toBe("editing");
  });
});

describe("say command core", () => {
  it("writes one line and says nothing about paths", () => {
    const d = folder();
    const r = say(d, "d.md", "wt-20261208T101500-ab12cd", "heard", "got it");
    expect(r).toEqual({ ok: true, to: "wt-20261208T101500-ab12cd", stage: "heard" });
    expect(JSON.parse(lines(d)[0]!)).toMatchObject({ to: "wt-20261208T101500-ab12cd", stage: "heard", text: "got it" });
    expect(readFileSync(join(d, ".docto", ".gitignore"), "utf8")).toBe("*\n");
  });
  it("a bad stage writes nothing", () => {
    const d = folder();
    const r = say(d, "d.md", "ask-1", "approved");
    expect(r.ok).toBe(false);
    expect(existsSync(join(d, ".docto", "live", sayName("d.md")))).toBe(false);
  });
  it("refuses a doc outside the folder, a missing doc, and a folder that is not one, with no absolute path in the error", () => {
    const d = folder();
    const out = folder();
    for (const doc of ["../x.md", join(out, "d.md"), "nope.md", "d.txt", ".hid/d.md"]) {
      const r = say(d, doc, "ask-1", "heard");
      expect(r.ok, doc).toBe(false);
      if (!r.ok) { expect(r.error).not.toContain(tmpdir()); expect(r.error).not.toMatch(/\/(private|var|tmp|Users)\//); }
    }
    const nf = say(join(d, "nope"), "d.md", "ask-1", "heard");
    expect(nf.ok).toBe(false);
    if (!nf.ok) expect(nf.error).not.toContain(d);
  });
  it("refuses a live folder that is a link", () => {
    const d = folder();
    const away = mkdtempSync(join(tmpdir(), "docto-away-"));
    mkdirSync(join(d, ".docto"));
    symlinkSync(away, join(d, ".docto", "live"));
    const r = say(d, "d.md", "ask-1", "heard");
    expect(r.ok).toBe(false);
    expect(existsSync(join(away, sayName("d.md")))).toBe(false);
  });
});

describe("the jsonl cap", () => {
  it("appends up to 250 lines, then cuts back to the newest 200", () => {
    const d = folder();
    const doc = join(d, "d.md");
    for (let i = 0; i < LIVE_KEEP + 49; i++) appendSay(doc, mk(i));
    expect(lines(d)).toHaveLength(LIVE_KEEP + 49);
    appendSay(doc, mk(LIVE_KEEP + 49));
    const l = lines(d);
    expect(l).toHaveLength(LIVE_KEEP);
    expect(JSON.parse(l[0]!).to).toBe(`ask-${50}`);
    expect(JSON.parse(l.at(-1)!).to).toBe(`ask-${LIVE_KEEP + 49}`);
    expect(newestSay(doc)?.to).toBe(`ask-${LIVE_KEEP + 49}`);
  });
  it("starts an oversized plain file over instead of refusing every say", () => {
    const d = folder();
    const doc = join(d, "d.md");
    appendSay(doc, mk(1));
    writeFileSync(sayFile(doc)!, "x".repeat(600 * 1024));
    appendSay(doc, mk(2));
    expect(lines(d)).toHaveLength(1);
    expect(newestSay(doc)?.to).toBe("ask-2");
  });
  it("reads the newest good line and ignores forged ones (bad stage, bad id, junk)", () => {
    const d = folder();
    const doc = join(d, "d.md");
    appendSay(doc, mk(1));
    const f = sayFile(doc)!;
    writeFileSync(f, `${readFileSync(f, "utf8")}{"at":"x","to":"ask-9","stage":"approve","text":"x"}\nnot json\n{"at":"x","to":"<a href>","stage":"done","text":""}\n`);
    expect(newestSay(doc)?.to).toBe("ask-1");
  });
});

describe("names and owners", () => {
  it("gives docs whose names clean to the same stem their own file, and one file per doc whatever the capitals", () => {
    expect(sayName("a b.md")).not.toBe(sayName("a_b.md"));
    expect(sayName("x.md")).not.toBe(sayName("x.markdown"));
    expect(sayName("Holds.md").toLowerCase()).toBe(sayName("holds.md").toLowerCase());
  });
  it("a listen that stops leaves another listen's heartbeat alone", () => {
    const d = folder();
    const b = startBeat(d, 60_000);
    const f = join(d, ".docto", "live", "listen.json");
    writeFileSync(f, `${JSON.stringify({ at: Date.now(), pid: 1 })}\n`);
    b.close();
    expect(existsSync(f)).toBe(true);
    const own = startBeat(d, 60_000);
    own.close();
    expect(existsSync(f)).toBe(false);
  });
});

describe("presence age", () => {
  it("is null with no heartbeat, small right after one, and grows", () => {
    const d = folder();
    expect(presenceAgeMs(d)).toBeNull();
    expect(writeBeat(d, 1_000_000)).toBe(true);
    expect(presenceAgeMs(d, 1_000_000)).toBe(0);
    expect(presenceAgeMs(d, 1_012_000)).toBe(12_000);
    expect(JSON.parse(readFileSync(join(d, ".docto", "live", "listen.json"), "utf8"))).toEqual({ at: 1_000_000, pid: process.pid });
  });
  it("does not believe a time far in the future, junk, or a link", () => {
    const d = folder();
    writeBeat(d, 5_000_000_000);
    expect(presenceAgeMs(d, 1_000)).toBeNull();
    writeFileSync(join(d, ".docto", "live", "listen.json"), "{nope");
    expect(presenceAgeMs(d)).toBeNull();
    const e = folder();
    const away = mkdtempSync(join(tmpdir(), "docto-away-"));
    writeFileSync(join(away, "x.json"), `{"at":${Date.now()}}`);
    mkdirSync(join(e, ".docto", "live"), { recursive: true });
    symlinkSync(join(away, "x.json"), join(e, ".docto", "live", "listen.json"));
    expect(presenceAgeMs(e)).toBeNull();
  });
  it("the author route gives the age to the author and nobody else", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    expect((await call(s.port, "GET", "/author/live")).status).toBe(403);
    expect((await call(s.port, "GET", "/author/live", undefined, { [AUTHOR_HEADER]: "wrong" })).status).toBe(403);
    expect((await call(s.port, "GET", "/author/live", undefined, { [AUTHOR_HEADER]: tok })).json()).toMatchObject({ ok: true, listenAgeMs: null, agent: null });
    writeBeat(s.dir);
    say(s.dir, "d.md", "ask-1", "reading", "looking");
    const j = (await call(s.port, "GET", "/author/live", undefined, { [AUTHOR_HEADER]: tok })).json();
    expect(j.listenAgeMs).toBeGreaterThanOrEqual(0);
    expect(j.listenAgeMs).toBeLessThan(5000);
    expect(j.agent).toMatchObject({ to: "ask-1", stage: "reading", text: "looking" });
    expect(JSON.stringify(j)).not.toContain(s.dir);
    const reader = await serveDoc(DOC, { author: false });
    expect((await call(reader.port, "GET", "/author/live")).status).toBe(404);
    expect((await call(reader.port, "GET", "/events")).status).toBe(404);
  });
});

function open(port: number, token?: string): Promise<{ status: number; text: () => string; close: () => void }> {
  return new Promise((resolve, reject) => {
    let text = "";
    const req = request({ host: "127.0.0.1", port, path: "/events", headers: { host: `127.0.0.1:${port}`, ...(token ? { [AUTHOR_HEADER]: token } : {}) } }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (c: string) => { text += c; });
      resolve({ status: res.statusCode ?? 0, text: () => text, close: () => req.destroy() });
    });
    req.on("error", (e) => { if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") reject(e); });
    req.end();
  });
}
const events = (t: string, name: string) => t.split("\n\n").filter((b) => b.startsWith(`event: ${name}\n`)).map((b) => JSON.parse(b.split("\n")[1]!.slice(6)));

describe("event: agent and event: reviews", () => {
  it("pushes the newest say line to the author's stream, not to a stream without the token", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    writeBeat(s.dir);
    expect((await open(s.port)).status).toBe(403);
    const a = await open(s.port, tok);
    const b = await open(s.port, tok);
    expect(a.status).toBe(200);
    await sleep(200);
    say(s.dir, "d.md", "ask-7", "heard", "got it");
    await sleep(700);
    say(s.dir, "d.md", "ask-7", "editing", "Changing c1");
    await sleep(700);
    for (const x of [a, b]) {
      const got = events(x.text(), "agent");
      expect(got.map((g) => g.stage)).toEqual(["heard", "editing"]);
      expect(got.at(-1)).toMatchObject({ to: "ask-7", text: "Changing c1" });
    }
    a.close();
    b.close();
  });
  it("does not push a line that was already there when the stream opened, and ignores a forged one", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    say(s.dir, "d.md", "ask-1", "done", "old");
    const a = await open(s.port, tok);
    await sleep(200);
    writeFileSync(join(s.dir, ".docto", "live", sayName("d.md")), `${readFileSync(join(s.dir, ".docto", "live", sayName("d.md")), "utf8")}{"at":"x","to":"ask-2","stage":"approve","text":"x"}\n`);
    await sleep(700);
    expect(events(a.text(), "agent")).toEqual([]);
    a.close();
  });
  it("a live folder made after the stream opened is still picked up", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    const a = await open(s.port, tok);
    await sleep(200);
    say(s.dir, "d.md", "ask-3", "reading");
    await sleep(1800);
    expect(events(a.text(), "agent").map((g) => g.to)).toEqual(["ask-3"]);
    a.close();
  });
  it("a changed review file sends a bare reviews tick", async () => {
    const s = await serveDoc(DOC);
    const tok = meta((await call(s.port, "GET", "/")).text, META_AUTHOR);
    mkdirSync(join(s.dir, "reviews"));
    const a = await open(s.port, tok);
    await sleep(200);
    writeFileSync(join(s.dir, "reviews", "ask-20261206T090000-aaaaaa.json"), "{}");
    await sleep(700);
    const got = events(a.text(), "reviews");
    expect(got.length).toBeGreaterThanOrEqual(1);
    expect(got[0]).toEqual({});
    a.close();
    rmSync(join(s.dir, "reviews"), { recursive: true, force: true });
  });
});
