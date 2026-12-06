// Wave A item 1 (E1 B1): a reference-style link ran script in the viewer. One URL policy now covers every markdown
// render path. These tests replay the repro and a corpus of obfuscated addresses through each way text gets into a
// doc (markdown file, add, log, set text=, the author API, the CLI) and read the built page with a tokenizer.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { request, type Server } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safeUrl } from "../src/url-policy.js";
import { markdownToHtml, refusedLinks } from "../src/markdown.js";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { lintDoc } from "../src/lint.js";
import { addConflict, addImpact, addSummary, addText, logDecision, setAttr, type EditResult } from "../src/edit.js";
import { startServer } from "../src/server.js";
import { BAD_URLS, FORMS, GOOD_URLS, HOSTILE, HOSTILE_KEY, MARKERS } from "./url-corpus.js";
import { URL_ATTRS, hrefsIn, scanHtml, unsafeIn } from "./html-scan.js";

const BASE = `---
title: Links
sections:
  - id: a
    title: Alpha
---

:::claim{id=c0 section=a audience=po,eng,vis depth=summary}
First claim.
:::

:::claim{id=c1 section=a audience=po,eng,vis}
Second claim.
:::

:::decision{id=d0 section=a audience=po,eng,vis date=2026-12-01 decided_by=Dana source=verbal}
A decision.
:::
`;

/** Every address attribute in a page, as "tag attr=value". */
const addresses = (html: string) => scanHtml(html).flatMap((t) => Object.entries(t.attrs).filter(([k]) => URL_ATTRS.includes(k)).map(([k, v]) => `${t.tag} ${k}=${v}`));

/** The page checks: nothing the tokenizer flags, and no hostile address inside any address attribute. */
function expectSafePage(html: string, what: string): void {
  expect(unsafeIn(html), what).toEqual([]);
  expect(addresses(html).filter((a) => MARKERS.test(a)), what).toEqual([]);
  // One module script and at most one JSON data block: nothing a body wrote became a script.
  expect(scanHtml(html).filter((t) => t.tag === "script" && t.attrs.src !== undefined), what).toEqual([]);
}

describe("safeUrl", () => {
  it("allows http, https, mailto and #fragment, as written", () => {
    for (const u of GOOD_URLS) expect(safeUrl(u), u).toBe(u);
  });

  it("refuses every other scheme, relative paths, and anything with whitespace, control or direction characters", () => {
    const decoded = ["java\tscript:alert(1)", " javascript:alert(1)", "javascript:alert(1)", "\u0001javascript:alert(1)", "data:text/html,x", "vbscript:x", "https://ok.example/‮gnp.exe", "https://a b.example/", "https://ok.example/\n", "https://ok.example\\@evil.example", "//evil.example", "x.html", "", "https://", "http:///x", "mailto:", "mailto:x", "https://u@h.example/", "#a b", `https://ok.example/${"a".repeat(3000)}`];
    for (const u of decoded) expect(safeUrl(u), JSON.stringify(u)).toBeNull();
    for (const u of [undefined, null, 1, {}, ["https://x.example"]]) expect(safeUrl(u)).toBeNull();
  });
});

describe("markdownToHtml: the corpus", () => {
  it(`holds over 100 hostile payloads (${HOSTILE.length})`, () => {
    expect(BAD_URLS.length).toBeGreaterThan(80);
    expect(HOSTILE.length).toBeGreaterThan(1000);
  });

  it("no hostile address becomes a link, an image or any tag: the text stays, as text", () => {
    const failed: string[] = [];
    for (const p of HOSTILE) {
      const html = markdownToHtml(p.md);
      const tags = scanHtml(html);
      const ok = unsafeIn(html).length === 0 && hrefsIn(html).length === 0 && tags.every((t) => !["a", "img", "iframe", "form", "button", "svg", "base", "meta", "script", "div", "b"].includes(t.tag)) && tags.every((t) => Object.keys(t.attrs).every((k) => k === "class" || k === "start"));
      if (!ok) failed.push(`${p.name}: ${html.slice(0, 160)}`);
    }
    expect(failed).toEqual([]);
  }, 60000);

  it("the E1 repro: [runbook][rb] with [rb]: javascript:... is plain text", () => {
    const html = markdownToHtml("See the [runbook][rb] for details.\n\n[rb]: javascript:alert(document.title)");
    expect(html).toBe("<p>See the runbook for details.</p>");
  });

  it("an allowed address still links, in every link form, with rel on the ones that leave the page", () => {
    for (const u of GOOD_URLS) for (const f of FORMS.filter((x) => x.link)) {
      const html = markdownToHtml(f.md(u));
      expect(hrefsIn(html), `${f.name} ${u}`).toContain(u);
      expect(unsafeIn(html), `${f.name} ${u}`).toEqual([]);
      const a = scanHtml(html).find((t) => t.tag === "a")!;
      expect(Object.keys(a.attrs).every((k) => ["href", "title", "rel"].includes(k)), `${f.name} ${u}`).toBe(true);
      expect(a.attrs.rel, `${f.name} ${u}`).toBe(u.startsWith("#") ? undefined : "noopener noreferrer");
    }
    expect(hrefsIn(markdownToHtml("<https://example.com/a>"))).toEqual(["https://example.com/a"]);
  });

  it("an image never loads: it is a link to an allowed address, or its alt text", () => {
    expect(markdownToHtml("![shot](https://example.com/a.png)")).toBe('<p><a href="https://example.com/a.png" rel="noopener noreferrer">shot</a></p>');
    expect(markdownToHtml("![shot](data:image/png;base64,AAAA)")).toBe("<p>shot</p>");
  });
});

describe("a markdown file with the corpus in it", () => {
  const src = BASE + HOSTILE_KEY.map((p, i) => `\n:::${["claim", "risk", "term", "goal"][i % 4]}{id=h${i} section=a audience=po,eng,vis}\n${p.md}\n:::\n`).join("") +
    `\n:::summary{id=s1 section=a lens=po audience=po depth=summary}\nSee the [runbook][rb].\n\n[rb]: javascript:alert(document.title)\n:::\n` +
    `\n:::evidence{id=e1 section=a for=c0}\n[log][l]\n\n[l]: data:text/html,<script>alert(1)</script>\n:::\n` +
    `\n:::conflict{id=k1 section=a between="c0,c1"}\n[why][w]\n\n[w]: vbscript:msgbox(1)\n:::\n` +
    `\n:::decision{id=d1 section=a date=2026-12-02 decided_by=Dana source=verbal supersedes=d0}\n[thread][t] <javascript:alert(1)>\n\n[t]: JaVaScRiPt:alert(1)\n:::\n`;
  const { doc, errors } = parseDoc(src, "h.md");

  it("parses, and check warns about each refused link", () => {
    expect(errors).toEqual([]);
    const w = lintDoc(doc).filter((x) => x.rule === "link-refused");
    expect(w.some((x) => x.message.startsWith("s1: the link to \"javascript:alert(document.title)\" is shown as plain text"))).toBe(true);
    expect(w.length).toBeGreaterThan(100);
  });

  it("the built page (reader and author) holds no hostile address and no handler", () => {
    for (const html of [renderDoc(doc), renderDoc(doc, { token: "t", base: "b" })]) {
      expectSafePage(html, "page");
      // The text of each refused link is still there to read.
      expect(html).toContain("See the runbook.");
    }
  });

  it("refusedLinks names the addresses, and nothing for a clean body", () => {
    expect(refusedLinks("[a][b]\n\n[b]: javascript:alert(1)")).toEqual(["javascript:alert(1)"]);
    expect(refusedLinks("[a](https://example.com) [b](#c1) <mailto:a@example.com>")).toEqual([]);
  });
});

describe("add, log and set text=: whatever is accepted renders safe", () => {
  const ok = (r: EditResult) => (r.ok ? r.source : null);

  it("add (claim, decision, risk, term, goal, evidence, summary, conflict, impact note)", () => {
    let src = BASE;
    let added = 0;
    const flush = () => {
      const { doc, errors } = parseDoc(src, "d.md");
      expect(errors).toEqual([]);
      expectSafePage(renderDoc(doc), "after add");
      expectSafePage(renderDoc(doc, { token: "t", base: "b" }), "after add, author");
      src = BASE;
    };
    HOSTILE_KEY.forEach((p, i) => {
      const kind = i % 9;
      const text = p.md;
      const next =
        kind < 5 ? ok(addText((["claim", "decision", "risk", "term", "goal"] as const)[kind]!, src, "d.md", { section: "a", text, raw: true }))
        : kind === 5 ? ok(addText("evidence", src, "d.md", { for: "c0", text, raw: true }))
        : kind === 6 ? ok(addSummary(src, "d.md", { section: "a", lens: "po", text, raw: true }))
        : kind === 7 ? ok(addConflict(src, "d.md", { between: "c0,c1", text, raw: true }))
        : ok(addImpact(src, "d.md", { section: "a", who: "Teams", count: "3", unit: "teams", text, raw: true }));
      if (next !== null) { src = next; added++; }
      // A fresh doc every 25: each add re-parses the whole file.
      if (i % 25 === 24) flush();
    });
    flush();
    expect(added).toBeGreaterThan(HOSTILE_KEY.length / 2);
  }, 60000);

  it("log", () => {
    let src = BASE;
    let added = 0;
    const picks = HOSTILE_KEY.filter((_, i) => i % 3 === 0);
    picks.forEach((p, i) => {
      const r = logDecision(src, "d.md", { text: p.md, by: "Dana", date: "2026-12-03", raw: true });
      if (r.ok) { src = r.source; added++; }
      // A fresh doc every 10: each log re-parses the whole file several times.
      if (i % 10 === 9 || i === picks.length - 1) { expectSafePage(renderDoc(parseDoc(src, "d.md").doc), "after log"); src = BASE; }
    });
    expect(added).toBeGreaterThan(20);
  }, 60000);

  it("set text=", () => {
    let set = 0;
    for (const p of HOSTILE_KEY) {
      const r = setAttr(BASE, "d.md", { id: "c0", key: "text", value: p.md, raw: true });
      if (!r.ok) continue;
      set++;
      const { doc, errors } = parseDoc(r.source, "d.md");
      expect(errors, p.name).toEqual([]);
      const html = renderDoc(doc, { token: "t", base: "b" });
      expect(unsafeIn(html), p.name).toEqual([]);
      expect(addresses(html).filter((a) => MARKERS.test(a)), p.name).toEqual([]);
    }
    expect(set).toBeGreaterThan(HOSTILE_KEY.length / 2);
  }, 60000);
});

describe("the author API", () => {
  let server: Server;
  let port: number;
  let file: string;
  function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const h: Record<string, string> = { host: `127.0.0.1:${port}`, ...headers };
      if (payload !== undefined) { h["content-type"] = "application/json"; h["content-length"] = String(Buffer.byteLength(payload)); }
      const req = request({ host: "127.0.0.1", port, method, path, headers: h }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      });
      req.on("error", reject);
      if (payload !== undefined) req.write(payload);
      req.end();
    });
  }
  const meta = (html: string, name: string) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1] as string;

  beforeAll(async () => {
    file = join(mkdtempSync(join(tmpdir(), "docto-url-")), "d.md");
    writeFileSync(file, BASE);
    server = await startServer({ file, port: 0, answerer: null, author: true });
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => { server.close(); });

  it("POST /author/edit with reference-style and obfuscated links: the served page stays safe", async () => {
    const first = (await call("GET", "/")).text;
    const token = meta(first, "docto-author");
    let base = meta(first, "docto-base");
    const ops = ["add-claim", "add-decision", "add-evidence", "add-term", "add-summary", "add-conflict", "log-decision", "set"];
    let accepted = 0;
    const picks = HOSTILE_KEY.filter((p) => /^(ref-|inline |autolink|image|raw-a )/.test(p.name));
    expect(picks.length).toBeGreaterThan(60);
    for (const [i, p] of picks.entries()) {
      const op = ops[i % ops.length]!;
      const args: Record<string, string> =
        op === "set" ? { id: "c1", key: "text", value: p.md, raw: "1" }
        : op === "add-evidence" ? { for: "c0", text: p.md, raw: "1" }
        : op === "add-summary" ? { section: "a", lens: "eng", text: p.md, raw: "1" }
        : op === "add-conflict" ? { between: "c0,c1", text: p.md, raw: "1" }
        : op === "log-decision" ? { text: p.md, by: "Dana", date: "2026-12-04", raw: "1" }
        : { section: "a", text: p.md, raw: "1" };
      const r = await call("POST", "/author/edit", { op, args, base }, { "x-docto-author": token });
      if (r.status === 200) { accepted++; base = (JSON.parse(r.text) as { base: string }).base; }
      else expect([409, 422], `${op} ${p.name}: ${r.text.slice(0, 120)}`).toContain(r.status);
    }
    expect(accepted).toBeGreaterThan(40);
    // The repro from the report, word for word.
    const repro = await call("POST", "/author/edit", { op: "add-claim", args: { section: "a", text: "see [r][x]\\n\\n[x]: javascript:alert(1)" }, base }, { "x-docto-author": token });
    expect(repro.status).toBe(200);
    const page = (await call("GET", "/")).text;
    expectSafePage(page, "served author page");
    expect(readFileSync(file, "utf8")).toContain("[x]: javascript:alert(1)");
    expect(page).toContain("<p>see r</p>");
  }, 60000);
});

describe("the CLI, as in the report", () => {
  const cli = join(__dirname, "..", "dist", "cli.js");
  const run = (cwd: string, ...args: string[]) => spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 20000, cwd });
  const TEXT = "see [r][x]\\n\\n[x]: javascript:alert(1)";

  it("add claim, decision, evidence, conflict, summary, term, log --text and set text= with a reference-style javascript: link", () => {
    const dir = mkdtempSync(join(tmpdir(), "docto-url-cli-"));
    writeFileSync(join(dir, "d.md"), BASE);
    for (const args of [
      ["add", "claim", "d.md", "--section", "a", "--text", TEXT, "--id", "claim-a-1"],
      ["add", "decision", "d.md", "--section", "a", "--text", TEXT],
      ["add", "evidence", "d.md", "--for", "c0", "--text", TEXT],
      ["add", "conflict", "d.md", "--between", "c0,c1", "--text", TEXT],
      ["add", "summary", "d.md", "--section", "a", "--lens", "po", "--text", TEXT],
      ["add", "term", "d.md", "--section", "a", "--text", "see [r][x]\\n\\n[x]: data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="],
      ["log", "d.md", "--text", "see [r][x]\\n\\n[x]: vbscript:msgbox(1)", "--by", "Dana"],
      ["set", "d.md", "c1", "text=see [r][x]\\n\\n[x]: JaVaScRiPt:alert(1)"],
    ]) expect(run(dir, ...args).status, args.join(" ")).toBe(0);
    const check = run(dir, "check", "d.md");
    expect(check.status).toBe(0);
    expect(check.stdout).toMatch(/warning: claim-a-1: the link to "javascript:alert\(1\)" is shown as plain text/);
    expect(run(dir, "check", "d.md", "--strict").status).toBe(1);
    expect(run(dir, "build", "d.md", "-o", "out.html").status).toBe(0);
    const html = readFileSync(join(dir, "out.html"), "utf8");
    expectSafePage(html, "built page");
    expect(html).toContain("<p>see r</p>");
  });
});
