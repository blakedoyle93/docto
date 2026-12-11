// Reader Record P5: the reader surface. A reader's Menu has the author's Record row (name first, so a served upload is never lost); the author
// keeps or drops each comment placed from a reader's recording; a kept one carries a quiet "from a recording" cue.
import { describe, expect, it } from "vitest";
import { renderDoc } from "../src/render.js";
import { parseDoc } from "../src/parse.js";
import { walkScript } from "../src/walkthrough-client.js";
import { askScript } from "../src/ask-client.js";

const DOC = `---
title: Walk
sections:
  - id: a
    title: Alpha
---

:::claim{id=c1 section=a depth=detail status=pending}
Holds expire before a slow bank approval comes back.
:::
`;
const doc = parseDoc(DOC, "d.md").doc;
const count = (s: string, x: string) => s.split(x).length - 1;

/** The recorder script alone, with a page's storage and (optionally) the ask script's name step stubbed. */
function recorder(o: { token?: string; name?: string; askWho?: boolean }) {
  const store: Record<string, string> = o.name === undefined ? {} : { "docto-name": o.name };
  const localStorage = { getItem: (k: string) => store[k] ?? null };
  const pre = (o.token ? `const AU_TOKEN=${JSON.stringify(o.token)};` : "") + (o.askWho ? "const asked=[];function askWho(from,then){asked.push(then);}" : "const asked=null;");
  const run = new Function("window", "location", "localStorage", "document", `${pre}${walkScript()}\nreturn {wk,wkNeedsName,wkGo,asked};`);
  return run({}, { protocol: "http:" }, localStorage, { getElementById: () => null, documentElement: { hasAttribute: () => true } });
}

describe("item 1: Record on a reader's page", () => {
  it("a reader's Menu has the author's Record row: the same id, the same solid two-line row", () => {
    const reader = renderDoc(doc);
    const author = renderDoc(doc, { token: "t".repeat(32), base: "b" });
    for (const page of [reader, author]) {
      expect(count(page, 'id="mi-record"')).toBe(1);
      expect(page).toMatch(/<button type="button" class="hm-i hm-rec" id="mi-record"><span class="hm-rec-t">Record feedback<\/span><span class="hm-rec-s">[^<]+<\/span><\/button>/);
    }
    // A built (static) copy has it too: it saves the recording as a file.
    expect(count(renderDoc(doc, undefined, { standalone: true, docId: "d.md" }), 'id="mi-record"')).toBe(1);
  });

  it("a reader with no name is asked first; a named reader and the author are not", () => {
    expect(recorder({}).wkNeedsName()).toBe(true);
    expect(recorder({ name: "   " }).wkNeedsName()).toBe(true);
    expect(recorder({ name: "Mara" }).wkNeedsName()).toBe(false);
    expect(recorder({ token: "t" }).wkNeedsName()).toBe(false);
  });

  it("Record with no name opens the name step and records nothing until it is given", () => {
    const r = recorder({ askWho: true });
    r.wkGo();
    expect(r.asked).toHaveLength(1);
    expect(r.wk.busy).toBe(false);
    expect(r.wk.on).toBe(false);
  });

  it("the ask script offers the name step to the Menu (askWho), and the Menu's opener gets focus back on Esc", () => {
    const s = askScript();
    expect(s).toContain("function askWho(from,then)");
    expect(s).toMatch(/function hideBack\(\)\{\s*if\(cur&&cur\.menu\)/);
  });

  it("a served reader is told the recording went to the author", () => {
    expect(walkScript()).toContain('"Sent to the author."');
  });
});

// ---- Item 2: the author keeps or drops each held comment.
import { request, type Server } from "node:http";
import { existsSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { startServer } from "../src/server.js";
import { dropHeld, findReview, loadReviews, updateReview } from "../src/reviews.js";
import { writeHeld } from "../src/reader-record.js";
import { agentScript } from "../src/agent-client.js";

const servers: Server[] = [];
afterAll(() => { for (const s of servers) s.close(); });
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...(payload ? { "content-type": "application/json", "content-length": String(payload.length) } : {}), ...headers };
    const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) }); });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const anchor = { recordId: "c1", quote: "slow bank approval", prefix: "", suffix: "", scope: "phrase", recordHash: "abcd1234" };
function heldDoc(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5-")));
  const file = join(dir, "d.md");
  writeFileSync(file, DOC);
  writeHeld(file, [
    { kind: "comment", reader: "Mara", text: "Why does the hold expire?", anchor, from: { walkthrough: "wt-20261211T110000-abc123", t: 4 } },
    { kind: "comment", reader: "Mara", text: "That part is really clear.", fyi: true, anchor, from: { walkthrough: "wt-20261211T110000-abc123", t: 19 } },
  ] as any);
  return file;
}
async function heldServer(author = true) {
  const file = heldDoc();
  const s = await startServer({ file, port: 0, ...(author ? { author: true } : {}) });
  servers.push(s);
  const port = (s.address() as { port: number }).port;
  const html = (await call(port, "GET", "/")).text;
  const token = /<meta name="docto-author" content="([^"]+)">/.exec(html)?.[1] ?? "";
  return { file, port, token, au: { "x-docto-author": token } };
}

describe("item 2: keep or drop a held comment", () => {
  it("findReview says a held id is held, and finds it when asked for held; updateReview reaches it with held", () => {
    const file = heldDoc();
    const [h] = loadReviews(file).held;
    const plain = findReview(file, h!.id);
    expect(plain.ok).toBe(false);
    expect(!plain.ok && plain.error).toMatch(/held from a reader's recording/);
    expect(findReview(file, h!.id, { held: true })).toMatchObject({ ok: true, review: { id: h!.id, held: true } });
    expect(updateReview(file, h!.id, (c) => ({ ok: true, review: c })).ok).toBe(false);
    expect(updateReview(file, h!.id, (c) => ({ ok: true, review: c }), "author", undefined, { held: true }).ok).toBe(true);
  });

  it("dropHeld removes a held file and refuses anything that is not held", () => {
    const file = heldDoc();
    const [h, k] = loadReviews(file).held.sort((x, y) => x.from!.t - y.from!.t);
    expect(dropHeld(file, h!.id)).toEqual({ ok: true });
    expect(existsSync(join(file, "..", "reviews", `${h!.id}.json`))).toBe(false);
    expect(dropHeld(file, h!.id).ok).toBe(false);
    updateReview(file, k!.id, (c) => { const r = { ...c }; delete r.held; return { ok: true, review: r }; }, "author", undefined, { held: true });
    expect(dropHeld(file, k!.id).ok).toBe(false);
    expect(loadReviews(file).mine.map((r) => r.id)).toEqual([k!.id]);
  });

  it("GET /author/held lists them for the author only; GET /reviews never has them", async () => {
    const r = await heldServer();
    expect((await call(r.port, "GET", "/author/held")).status).toBe(403);
    const g = await call(r.port, "GET", "/author/held", undefined, r.au);
    expect(g.status, g.text).toBe(200);
    expect(g.json().held.map((x: any) => [x.reader, x.from.t, x.held]).sort((x: any, y: any) => x[1] - y[1])).toEqual([["Mara", 4, true], ["Mara", 19, true]]);
    const pub = (await call(r.port, "GET", "/reviews", undefined, r.au)).json();
    expect(pub.reviews).toHaveLength(0);
    const reader = await heldServer(false);
    expect((await call(reader.port, "GET", "/author/held")).status).toBe(404);
  });

  it("Keep makes it that reader's pending comment (fyi and from kept); Drop removes it", async () => {
    const r = await heldServer();
    const [a, b] = (await call(r.port, "GET", "/author/held", undefined, r.au)).json().held.sort((x: any, y: any) => x.from.t - y.from.t);
    expect((await call(r.port, "POST", `/author/held/${a.id}`, { action: "keep" })).status).toBe(403);
    expect((await call(r.port, "POST", `/author/held/${a.id}`, { action: "nope" }, r.au)).status).toBe(400);
    const k = await call(r.port, "POST", `/author/held/${b.id}`, { action: "keep" }, r.au);
    expect(k.status, k.text).toBe(200);
    const d = await call(r.port, "POST", `/author/held/${a.id}`, { action: "drop" }, r.au);
    expect(d.status, d.text).toBe(200);
    const pub = (await call(r.port, "GET", "/reviews", undefined, r.au)).json().reviews;
    expect(pub).toHaveLength(1);
    expect(pub[0]).toMatchObject({ id: b.id, reader: "Mara", status: "pending", fyi: true, from: { t: 19 } });
    expect(pub[0].held).toBeUndefined();
    expect((await call(r.port, "GET", "/author/held", undefined, r.au)).json().held).toHaveLength(0);
    expect((await call(r.port, "POST", `/author/held/${a.id}`, { action: "keep" }, r.au)).status).toBe(404);
  });

  it("the Comments panel has one held group the author's page fills, with Keep, Drop and the m:ss fold-out", () => {
    const s = askScript();
    expect(s).toContain('fetch("/author/held"');
    expect(s).toContain("'s recording");
    expect(s).toMatch(/"Keep"/);
    expect(s).toMatch(/"Drop"/);
    expect(renderDoc(doc, { token: "t".repeat(32), base: "b" })).toContain('id="asks-held"');
    // The fold-out names who spoke when it is not the author's own recording.
    expect(agentScript()).toMatch(/st\.who\?st\.who\+" said, "/);
  });
});

describe("item 3: a kept comment says it came from a recording", () => {
  it("the card gets one quiet cue: the author's opens the m:ss fold-out, a reader's is plain words", () => {
    const s = askScript();
    expect(s).toContain('"from a recording · "');
    expect(s).toMatch(/el\("span","q-from","from a recording"\)/);
    expect(renderDoc(doc)).toMatch(/\.q-from\{[^}]*color:var\(--graphite\)/);
  });
  it("cleanAsk keeps from only in its own shape, and never held", () => {
    const s = askScript();
    expect(s).toContain("out.from={walkthrough:fr.walkthrough,t:fr.t}");
    expect(s).toContain("delete out.held;");
  });
});

describe("item 4: the reader's prompt", () => {
  it("a voice-only turn's rules never say it has a tool; a turn with frames says Read only", async () => {
    const { readerRules } = await import("../src/reader-record.js");
    expect(readerRules(false)).not.toMatch(/one tool|Read,/);
    expect(readerRules(false)).toMatch(/no tools/i);
    expect(readerRules(true)).toMatch(/one tool, Read/);
  });
  it("a plain remark, praise included, gets a line without ask", async () => {
    const { readerPrompt } = await import("../src/reader-record.js");
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5p-")));
    const { prompt } = readerPrompt({ doc, docName: "d.md", id: "wt-20261211T100000-aaaaaa", durationMs: 10_000, dir, segments: [{ startMs: 1000, endMs: 3000, text: "That part is really clear." }] as any, frames: [], canReadFrames: false, reader: "Mara" });
    expect(prompt).toMatch(/praise included/);
    expect(prompt).toMatch(/"that part is really clear"[^\n]*without ask|without ask[^\n]*"that part is really clear"/i);
  });
});

// ---- Item 6: the critic's four (P3 and P4).
import { chmodSync, readFileSync, readdirSync } from "node:fs";
import { prepare } from "../src/transcribe.js";
import { READER_DENIED, HELD_MAX } from "../src/reader-record.js";
import { reviewsFolderSize } from "../src/reviews.js";
import { cleanDone } from "../src/walkthrough.js";

describe("item 6: critic fixes", () => {
  it("every ffmpeg run reads no more than the recording's own length and a minute", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5t-")));
    const bin = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5b-")));
    const log = join(bin, "argv.log");
    writeFileSync(join(dir, "media.webm"), "x");
    writeFileSync(join(bin, "ffmpeg"), `#!/bin/sh\necho "$*" >> ${log}\nfor a; do last="$a"; done\necho x > "$last"\n`);
    writeFileSync(join(bin, "whisper"), `#!/bin/sh\nwhile [ "$1" ]; do if [ "$1" = "-of" ]; then shift; printf 'WEBVTT\\n\\n00:00:01.000 --> 00:00:03.000\\nHello there.\\n' > "$1.vtt"; fi; shift; done\n`);
    chmodSync(join(bin, "ffmpeg"), 0o755);
    chmodSync(join(bin, "whisper"), 0o755);
    const out = await prepare({ dir, media: join(dir, "media.webm"), durationMs: 90_500, hasAudio: true, hasVideo: true }, { ffmpeg: join(bin, "ffmpeg"), whisper: join(bin, "whisper"), model: join(bin, "m.bin") }, new AbortController().signal);
    expect(out.ok, JSON.stringify(out)).toBe(true);
    const runs = readFileSync(log, "utf8").trim().split("\n");
    expect(runs.length).toBeGreaterThan(1);
    for (const r of runs) expect(r).toMatch(/ -t 151 /);
  });

  it("a reader's turn denies every MCP tool by name too", () => {
    expect(READER_DENIED).toContain("mcp__*");
  });

  it("held comments have their own cap and stay out of the page's folder limit", () => {
    const file = heldDoc();
    const size = reviewsFolderSize(file);
    expect(size.files).toBe(0);
    expect(size.bytes).toBe(0);
    expect(size.held.files).toBe(2);
    expect(HELD_MAX).toBe(200);
    const many = Array.from({ length: HELD_MAX + 5 }, (_, i) => ({ kind: "comment", reader: "Mara", text: `Point ${i}`, anchor, from: { walkthrough: "wt-20261211T120000-abc123", t: i } }));
    const w = writeHeld(file, many as any);
    expect(w.written).toBe(HELD_MAX - 2);
    expect(w.skipped).toBe(7);
    expect(loadReviews(file).held).toHaveLength(HELD_MAX);
  });

  it("cleanDone keeps only the first start event", () => {
    const start = { t: 0, kind: "start", v: 2, viewport: { w: 1440, h: 900, dpr: 2 }, hashes: { c1: "abcd1234" } };
    const c = cleanDone({ mime: "audio/webm", durationMs: 3000, log: [start, { ...start, t: 1 }, { t: 2, kind: "stop" }, { ...start, t: 3 }] });
    expect(c.ok && c.value.events.map((e) => e.kind)).toEqual(["start", "stop"]);
  });
});

describe("found in the walk: docto start in the doc's own folder", () => {
  it("a doc named by a relative path still gets the agent (the runner is given an absolute folder)", async () => {
    const { relative } = await import("node:path");
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5s-")));
    writeFileSync(join(dir, "d.md"), DOC);
    const lines: string[] = [];
    const s = await startServer({ file: relative(process.cwd(), join(dir, "d.md")), port: 0, author: true, runner: true, log: (l: string) => lines.push(l) });
    servers.push(s);
    await new Promise((r) => setTimeout(r, 300));
    expect(lines.join("\n")).not.toMatch(/characters the agent's tool settings/);
  });
});

describe("found in the walk: a line's notes are its own moment", () => {
  it("a line's notes stop soon after its words end, not at the next line (a later scroll is not on it)", async () => {
    const { readerPrompt } = await import("../src/reader-record.js");
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-rr5n-")));
    const ev = [
      { t: 0, kind: "start", v: 2, role: "reader" },
      { t: 1, kind: "view", ids: ["c1"] },
      { t: 1000, kind: "move", x: 1, y: 1, recordId: "c1" },
      { t: 8200, kind: "scroll", y: 3000 },
      { t: 8300, kind: "view", ids: ["c2"] },
      { t: 9500, kind: "move", x: 1, y: 1, recordId: "c2" },
    ];
    writeFileSync(join(dir, "events.jsonl"), ev.map((e) => JSON.stringify(e)).join("\n") + "\n");
    const segs = [{ startMs: 0, endMs: 6000, text: "That part is really clear." }, { startMs: 9000, endMs: 14000, text: "Why fifteen?" }];
    const { prompt } = readerPrompt({ doc, docName: "d.md", id: "wt-20261211T100000-aaaaaa", durationMs: 15_000, dir, segments: segs as any, frames: [], canReadFrames: false, reader: "Mara" });
    const first = prompt.split("\n").find((l) => l.startsWith("0:00 "))!;
    expect(first).toContain("on screen c1");
    expect(first).toContain("pointer over c1");
    expect(first).not.toMatch(/c2|scrolled/);
    expect(prompt.split("\n").find((l) => l.startsWith("0:09 "))).toContain("pointer over c2");
  });
});
