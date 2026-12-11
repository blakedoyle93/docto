// Reader Record P1: the recorder on the reader page too (no author token, reader upload path), log v2, the reader cap.
// The contract is docs/research/2026-12-11-reader-record-log-v2.md.
import { describe, expect, it } from "vitest";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { walkScript } from "../src/walkthrough-client.js";
import { WT_READER_UPLOAD } from "../src/walkthrough.js";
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
  it("the reader page carries the recorder once, with no Record row", () => {
    const html = renderDoc(doc());
    expect(count(html, "function wkStart(")).toBe(1);
    expect(html).toContain("getDisplayMedia");
    expect(html).toContain(WT_READER_UPLOAD);
    expect(html).not.toContain('id="mi-record"');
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
