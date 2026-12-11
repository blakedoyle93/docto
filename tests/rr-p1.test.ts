// Reader Record P1: the recorder on the reader page too (no author token, reader upload path), log v2, the reader cap.
// The contract is docs/research/2026-12-11-reader-record-log-v2.md.
import { describe, expect, it } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { walkScript } from "../src/walkthrough-client.js";
import { WT_MAX_MS, WT_READER_MAX_MS, WT_READER_UPLOAD, cleanEvent } from "../src/walkthrough.js";
import { CALM_SRC } from "./calm-fixture.js";

const doc = () => parseDoc(CALM_SRC, "d.md").doc;
const count = (s: string, sub: string) => s.split(sub).length - 1;

// Runs the recorder's script with a stub fetch and returns what it posts. token: the author's token, or none (a reader).
async function postChunk(token?: string) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (url: string, o: { headers: Record<string, string> }) => { calls.push({ url, headers: o.headers }); return { ok: true, status: 200 }; };
  const pre = token ? `const AU_TOKEN=${JSON.stringify(token)};` : "";
  const run = new Function("fetch", "window", `${pre}${walkScript()}\nreturn {wkPostChunk};`);
  const api = run(fetch, {});
  await api.wkPostChunk("wt-20261211T120000-abcdef", 0, "x");
  return calls;
}

describe("item 1: the recorder is on the reader page", () => {
  it("the reader page carries the recorder once, and (since P5) its Record row", () => {
    const html = renderDoc(doc());
    expect(count(html, "function wkStart(")).toBe(1);
    expect(html).toContain("getDisplayMedia");
    expect(html).toContain(WT_READER_UPLOAD);
    expect(count(html, 'id="mi-record"')).toBe(1);
  });
  it("the author page carries it once too, and keeps its Record row", () => {
    const html = renderDoc(doc(), { token: "t", base: "b" });
    expect(count(html, "function wkStart(")).toBe(1);
    expect(count(html, 'id="mi-record"')).toBe(1);
  });
  it("a static page carries it as well", () => {
    expect(count(renderDoc(doc(), undefined, { standalone: true }), "function wkStart(")).toBe(1);
  });
  it("with no author token: no token header, the reader upload path", async () => {
    const [c] = await postChunk();
    expect(c!.url.startsWith(WT_READER_UPLOAD + "wt-")).toBe(true);
    expect(Object.keys(c!.headers).map((k) => k.toLowerCase())).not.toContain("x-docto-author");
  });
  it("with the author token: the author path and the token header, as before", async () => {
    const [c] = await postChunk("tok");
    expect(c!.url.startsWith("/author/walkthrough/wt-")).toBe(true);
    expect(Object.values(c!.headers)).toContain("tok");
  });
});

describe("item 2: log v2 is cleaned to the contract, v1 logs clean the same", () => {
  it("v1 events clean exactly as before", () => {
    expect(cleanEvent({ t: 0, kind: "start", viewport: { w: 1440, h: 900, dpr: 2 } })).toEqual({ t: 0, kind: "start", viewport: { w: 1440, h: 900, dpr: 2 } });
    expect(cleanEvent({ t: 5, kind: "move", x: 1, y: 2, recordId: "c1" })).toEqual({ t: 5, kind: "move", x: 1, y: 2, recordId: "c1" });
    expect(cleanEvent({ t: 6, kind: "select", quote: "hi", recordId: "c1" })).toEqual({ t: 6, kind: "select", recordId: "c1", quote: "hi" });
    expect(cleanEvent({ t: 7, kind: "scroll", y: 300 })).toEqual({ t: 7, kind: "scroll", y: 300 });
    expect(cleanEvent({ t: 8, kind: "stop" })).toEqual({ t: 8, kind: "stop" });
  });
  it("start keeps v 2, the role and the record hashes (valid ones, at most 2000)", () => {
    const hashes: Record<string, unknown> = { c1: "0123abcd", c2: "ffffffff", "bad id": "0123abcd", c3: "nothex!!", c4: 5 };
    const e = cleanEvent({ t: 0, kind: "start", v: 2, role: "reader", viewport: { w: 390, h: 800 }, hashes })!;
    expect(e).toMatchObject({ t: 0, kind: "start", v: 2, role: "reader", viewport: { w: 390, h: 800 } });
    expect({ ...(e.hashes as object) }).toEqual({ c1: "0123abcd", c2: "ffffffff" });
    expect(cleanEvent({ t: 0, kind: "start", v: 2, role: "admin" })).not.toHaveProperty("role");
    expect(cleanEvent({ t: 0, kind: "start", v: 3 })).not.toHaveProperty("v");
    const many: Record<string, string> = {};
    for (let i = 0; i < 2500; i++) many["r" + i] = "0123abcd";
    expect(Object.keys(cleanEvent({ t: 0, kind: "start", v: 2, role: "author", hashes: many })!.hashes as object)).toHaveLength(2000);
    const proto = cleanEvent(JSON.parse('{"t":0,"kind":"start","v":2,"role":"author","hashes":{"__proto__":"0123abcd"}}'))!;
    expect(Object.keys(proto.hashes as object)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });
  it("view keeps valid ids, once each, at most 40", () => {
    expect(cleanEvent({ t: 9, kind: "view", ids: ["c1", "c1", "bad id", 4, "c2"] })).toEqual({ t: 9, kind: "view", ids: ["c1", "c2"] });
    expect(cleanEvent({ t: 9, kind: "view", ids: [] })).toEqual({ t: 9, kind: "view", ids: [] });
    expect(cleanEvent({ t: 9, kind: "view" })).toBeNull();
    expect((cleanEvent({ t: 9, kind: "view", ids: Array.from({ length: 60 }, (_, i) => "r" + i) })!.ids as string[])).toHaveLength(40);
  });
  it("move and select keep el (a valid element key, with its record); open, close and click", () => {
    expect(cleanEvent({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1", el: "row-2" })).toEqual({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1", el: "row-2" });
    expect(cleanEvent({ t: 1, kind: "move", x: 1, y: 2, el: "row-2" })).toEqual({ t: 1, kind: "move", x: 1, y: 2 });
    expect(cleanEvent({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1", el: "a‮b" })).toEqual({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1" });
    expect(cleanEvent({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1", el: "x".repeat(121) })).toEqual({ t: 1, kind: "move", x: 1, y: 2, recordId: "c1" });
    expect(cleanEvent({ t: 2, kind: "select", quote: "q", recordId: "c1", el: "Bank" })).toEqual({ t: 2, kind: "select", recordId: "c1", el: "Bank", quote: "q" });
    expect(cleanEvent({ t: 3, kind: "open", recordId: "c1" })).toEqual({ t: 3, kind: "open", recordId: "c1" });
    expect(cleanEvent({ t: 3, kind: "close", recordId: "c1" })).toEqual({ t: 3, kind: "close", recordId: "c1" });
    expect(cleanEvent({ t: 3, kind: "open" })).toBeNull();
    expect(cleanEvent({ t: 4, kind: "click" })).toEqual({ t: 4, kind: "click" });
    expect(cleanEvent({ t: 4, kind: "click", recordId: "c1", el: "Bank", extra: 1 })).toEqual({ t: 4, kind: "click", recordId: "c1", el: "Bank" });
  });
  it("the page script writes every v2 event", () => {
    const s = walkScript();
    for (const k of ['kind:"view"', 'v:2', "hashes", 'kind:d.open?"open":"close"', 'kind:"click"', "o.el="]) expect(s).toContain(k);
  });
});

describe("item 3: a reader's recording stops at 20 minutes, the author's at 60", () => {
  const capOf = (token?: string, testMs?: number) => {
    const pre = token ? `const AU_TOKEN=${JSON.stringify(token)};` : "";
    const win = testMs ? { __wkMaxMs: testMs } : {};
    return new Function("window", `${pre}${walkScript()}\nreturn {cap:wkCapMs(),words:wkCapWords()};`)(win);
  };
  it("exports the reader cap for the server", () => {
    expect(WT_READER_MAX_MS).toBe(20 * 60 * 1000);
    expect(WT_MAX_MS).toBe(60 * 60 * 1000);
  });
  it("the page uses 20 min with no token and 60 with one; a test may only lower it", () => {
    expect(capOf()).toEqual({ cap: WT_READER_MAX_MS, words: "20 minute" });
    expect(capOf("tok")).toEqual({ cap: WT_MAX_MS, words: "60 minute" });
    expect(capOf(undefined, 3000).cap).toBe(3000);
    expect(capOf(undefined, WT_READER_MAX_MS + 1).cap).toBe(WT_READER_MAX_MS);
  });
});

describe("the log goes out in time order", () => {
  it("a backdated select is sorted in before the stop", () => {
    const s = walkScript();
    expect(s.indexOf("wk.log.sort((a,b)=>a.t-b.t);")).toBeGreaterThan(-1);
    expect(s.indexOf("wk.log.sort((a,b)=>a.t-b.t);")).toBeLessThan(s.indexOf('wk.log.push({t:ms,kind:"stop"});'));
  });
});
