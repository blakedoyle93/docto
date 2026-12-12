// Wave 2 slice 1, item 1: the page makes no AI calls. Humans read, comment and approve; agents do the rest over MCP and
// the CLI. The in-page AI (Explain, Diagram and Evidence asks, research jobs, the instruct box, "Draft with my AI") and
// the modules behind it are gone. The comment kind and its panel stay, named "Comments".
import { describe, it, expect, afterAll } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { call, closeAll, openPage, serveDoc } from "./guide-page.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { askHtml } from "../src/ask-client.js";
import { ASK_KINDS } from "../src/ask-core.js";
import { CALM_SRC } from "./calm-fixture.js";

afterAll(closeAll);

const GONE = ["claude-cli", "anthropic", "openai-compat", "instruct"];
const srcFiles = (dir: string): string[] => readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => join(dir, f));

describe("the AI modules are deleted and nothing imports them", () => {
  it("src has none of the four files", () => {
    for (const g of GONE) expect(existsSync(`src/${g}.ts`), g).toBe(false);
  });
  it("no file in src, tests or scripts imports one", () => {
    const files = [...srcFiles("src"), ...srcFiles("tests"), ...readdirSync("scripts").map((f) => join("scripts", f))];
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const g of GONE) if (new RegExp(`(from|import\\()\\s*["'][./]*(src/|dist/)?${g}(\\.js)?["']`).test(text)) hits.push(`${f}: ${g}`);
    }
    expect(hits).toEqual([]);
  });
});

describe("the server has no AI route", () => {
  it("/ask, /author/instruct and /author/draft are not found, in author mode too", async () => {
    const s = await serveDoc();
    for (const path of ["/ask", "/author/instruct", "/author/draft"]) {
      const r = await call(s.port, "POST", path, { text: "x" });
      expect(r.status, path).toBe(404);
    }
  });
  it("GET /reviews says nothing about an answerer", async () => {
    const s = await serveDoc();
    const r = await call(s.port, "GET", "/reviews");
    expect(r.status).toBe(200);
    expect("answerer" in r.json()).toBe(false);
  });
});

describe("a highlight offers Simpler, More detail and Comment (a static page Comment only), and the panel is called Comments", () => {
  const doc = parseDoc(CALM_SRC, "d.md").doc;
  const slots = (html: string) => [...html.matchAll(/<button type="button" data-slot="([^"]+)"/g)].map((m) => m[1]);
  it("the ask kinds are Comment, Simpler and More detail", () => {
    expect(ASK_KINDS.map((k) => k.id)).toEqual(["comment", "simpler", "more-detail"]);
  });
  it("one verb row on both pages, Comment last; a reader's Simpler and More detail need a server, so a static page shows Comment alone", () => {
    // Pick 3 (8099513) and lane r4-reading: one row for both pages, Comment last; the reader's one-click asks carry
    // data-srv="1" and hide with no server (cc15156 kept static pages at Comment only).
    const ROW = ["simpler", "more-detail", "comment"];
    const srv = (html: string) => [...html.matchAll(/data-slot="([^"]+)" data-srv="1"/g)].map((m) => m[1]);
    for (const html of [askHtml(false), renderDoc(doc)]) {
      expect(slots(html)).toEqual(ROW);
      expect(srv(html)).toEqual(["simpler", "more-detail"]);
    }
    for (const html of [askHtml(true), renderDoc(doc, { token: "t".repeat(32), base: "b" })]) {
      expect(slots(html)).toEqual(ROW);
      expect(srv(html)).toEqual([]);
    }
  });
  it("neither the reader's page nor the author's has Explain, Diagram, Evidence, More or a research stub", () => {
    for (const html of [askHtml(false), askHtml(true), renderDoc(doc), renderDoc(doc, { token: "t".repeat(32), base: "b" })]) {
      for (const slot of ["clarify", "simplify", "visualise", "evidence", "research", "audit", "design", "more"]) expect(html, slot).not.toContain(`data-slot="${slot}"`);
      for (const word of ["Explain term", "Research further", "Check against the code", "Saved for the author", "Draft with my AI", "/author/instruct", "/author/draft", "Queued for research", "No answerer is set up", "\"/ask\""]) expect(html, word).not.toContain(word);
    }
  });
  it("the panel and its button say Comments", () => {
    const html = renderDoc(doc);
    expect(html).toContain('aria-label="Comments"');
    expect(html).toContain('<h2 id="asks-h" tabindex="-1">Comments</h2>');
    expect(html).not.toContain("Asks and comments");
  });
  it("the served author page has no instruct box and no draft button", async () => {
    const p = await openPage(await serveDoc(), { guide: false });
    expect(p.document.querySelectorAll(".au-ins")).toEqual([]);
    expect(p.document.querySelectorAll("textarea").filter((t) => t.getAttribute("data-au") === "instruct")).toEqual([]);
  });
});

describe("the CLI has no --instruct", () => {
  it("serve --author --instruct is refused as an unknown flag, and help does not name it", () => {
    const help = spawnSync(process.execPath, ["dist/cli.js", "serve", "--help"], { encoding: "utf8" });
    expect(help.stdout + help.stderr).not.toMatch(/--instruct|claude -p/);
    const top = spawnSync(process.execPath, ["dist/cli.js", "--help"], { encoding: "utf8" });
    expect(top.stdout + top.stderr).not.toMatch(/--instruct|Draft with my AI|claude -p/);
    const r = spawnSync(process.execPath, ["dist/cli.js", "serve", "examples/problem-doc.md", "--author", "--instruct", "--port", "0"], { encoding: "utf8", timeout: 10_000 });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/--instruct/);
  });
});
