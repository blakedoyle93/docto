// `docto cite-check` records the OUTCOME on each cited evidence record (cite_state=ok|drifted) in the same single pass
// as the baselines, and the viewer shows "Code changed since <day>" on a drifted one. The badge carries no hash and no
// path; cite_state is hidden from MCP and an agent cannot write it. The badge layout runs in real Chrome (skipped, and
// said so, when Playwright or Chrome is not on the machine).
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { citeCheckCmd } from "../src/cite-cli.js";
import { createMcpServer, hideCite } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { lintDoc } from "../src/lint.js";
import { chromeContext, closeChrome } from "./chrome-launch.js";
import { renderDoc } from "../src/render.js";
import { setAttr } from "../src/edit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
let work: string;
let repo: string;
const LINES = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
const head = `---\ntitle: T\nrepos:\n  reap: ./reap\nsections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nHolds expire.\n:::\n\n`;
const ev = (id: string, src: string, extra = "") => `:::evidence{id=${id} for=c1 section=s audience=po,eng,vis depth=summary status=approved src="${src}"${extra}}\nThe hold lasts ten minutes ${id}.\n:::\n\n`;
const text = (more = "") => head + ev("e1", "reap:src/a.ts#L3-L5") + ev("e2", "reap:src/a.ts#L8") + more;
beforeEach(() => {
  work = realpathSync(mkdtempSync(join(tmpdir(), "docto-citestate-")));
  repo = join(work, "reap");
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src", "a.ts"), LINES);
});
afterEach(() => { rmSync(work, { recursive: true, force: true }); });
const run = (f: string, extra: string[] = []) => { let o = ""; const code = citeCheckCmd([f, ...extra], (s) => (o += s), (s) => (o += `ERR ${s}`)); return { code, o }; };
const rec = (f: string, id: string) => parseDoc(readFileSync(f, "utf8"), f).doc.records.find((r) => r.id === id)!;
function drifted(): string {
  const f = join(work, "d.md");
  writeFileSync(f, text());
  expect(run(f).code).toBe(0);
  writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "line four"));
  expect(run(f).code).toBe(0);
  return f;
}

describe("cite-check records the outcome", () => {
  it("first check: baseline and cite_state=ok on every cited record, in one write", () => {
    const f = join(work, "d.md");
    writeFileSync(f, text());
    run(f);
    for (const id of ["e1", "e2"]) {
      expect(rec(f, id).extra.cite_state).toBe("ok");
      expect(rec(f, id).extra.cite_hash).toMatch(/^[0-9a-f]{8}-[0-9a-f]{16}-[0-9a-f]{8}$/);
      expect(rec(f, id).extra.cite_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it("a later check that finds drift writes cite_state=drifted and leaves the baseline and its day alone", () => {
    const f = join(work, "d.md");
    writeFileSync(f, text());
    run(f);
    const before = rec(f, "e1").extra;
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "line four"));
    const r = run(f);
    expect(r.o).toMatch(/drifted\s+e1/);
    expect(rec(f, "e1").extra.cite_state).toBe("drifted");
    expect(rec(f, "e1").extra.cite_hash).toBe(before.cite_hash);
    expect(rec(f, "e1").extra.cite_on).toBe(before.cite_on);
    expect(rec(f, "e2").extra.cite_state).toBe("ok");
    expect(readFileSync(f, "utf8").match(/cite_state=/g)).toHaveLength(2);
  });
  it("code that comes back reads ok again; an unchanged run writes nothing", () => {
    const f = drifted();
    writeFileSync(join(repo, "src", "a.ts"), LINES);
    run(f);
    expect(rec(f, "e1").extra.cite_state).toBe("ok");
    const t = readFileSync(f, "utf8");
    run(f);
    expect(readFileSync(f, "utf8")).toBe(t);
  });
  it("a dry run writes nothing", () => {
    const f = drifted();
    const t = readFileSync(f, "utf8");
    writeFileSync(join(repo, "src", "a.ts"), LINES);
    run(f, ["--dry-run"]);
    expect(readFileSync(f, "utf8")).toBe(t);
  });
  it("never touches a record's approval", () => {
    const f = join(work, "d.md");
    writeFileSync(f, text().replace("status=approved src=\"reap:src/a.ts#L3-L5\"", "status=approved approved_by=Dana approved_on=2026-12-01 src=\"reap:src/a.ts#L3-L5\""));
    run(f);
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "x"));
    run(f);
    expect(readFileSync(f, "utf8")).toMatch(/status=approved approved_by=Dana approved_on=2026-12-01/);
    expect(rec(f, "e1").status).toBe("approved");
  });
  it("the real command does the same", () => {
    const f = join(work, "d.md");
    writeFileSync(f, text());
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    writeFileSync(join(repo, "src", "a.ts"), LINES.replace("line 4", "x"));
    spawnSync("node", [cli, "cite-check", f], { encoding: "utf8" });
    expect(rec(f, "e1").extra.cite_state).toBe("drifted");
  });
});

describe("a cited file or range that is gone counts as changed code", () => {
  const first = () => { const f = join(work, "d.md"); writeFileSync(f, text()); run(f); return f; };
  it("a deleted file and a range past the end write cite_state=drifted; the baseline stays", () => {
    const f = first();
    const was = rec(f, "e1").extra;
    rmSync(join(repo, "src", "a.ts"));
    expect(run(f).code).toBe(1);
    expect(rec(f, "e1").extra.cite_state).toBe("drifted");
    expect(rec(f, "e1").extra.cite_hash).toBe(was.cite_hash);
    expect(rec(f, "e1").extra.cite_on).toBe(was.cite_on);
    writeFileSync(join(repo, "src", "a.ts"), LINES);
    run(f);
    expect(rec(f, "e1").extra.cite_state).toBe("ok");
    writeFileSync(join(repo, "src", "a.ts"), "one\n");
    expect(run(f).code).toBe(1);
    expect(rec(f, "e1").extra.cite_state).toBe("drifted");
    expect(rec(f, "e2").extra.cite_state).toBe("drifted");
    writeFileSync(join(repo, "src", "a.ts"), LINES);
    run(f);
    expect(rec(f, "e2").extra.cite_state).toBe("ok");
  });
  it("a refused or unmapped citation leaves the state alone", () => {
    const f = first();
    writeFileSync(f, readFileSync(f, "utf8").replace("reap:src/a.ts#L8", "nomap:src/a.ts#L8"));
    run(f);
    expect(rec(f, "e2").extra.cite_state).toBe("ok");
  });
});

describe("parser and lint", () => {
  it("cite_state is a single-value key: twice on one opening line is refused", () => {
    const d = parseDoc(head + ev("e1", "reap:src/a.ts#L3", " cite_state=ok cite_state=drifted"), "x.md");
    expect(d.errors.map((e) => e.message).join("\n")).toMatch(/cite_state is written more than once/);
  });
  it("a drifted record gets a warning, an ok one and a plain one do not", () => {
    const f = drifted();
    const w = lintDoc(parseDoc(readFileSync(f, "utf8"), f).doc).filter((x) => x.rule === "cite-drifted");
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/^e1:/);
    expect(w[0]!.message).toContain("cite-check");
    expect(w[0]!.message).not.toMatch(/[0-9a-f]{16}/);
  });
});

describe("the viewer badge", () => {
  const page = (f: string, o: Record<string, unknown> = {}) => renderDoc(parseDoc(readFileSync(f, "utf8"), f).doc, undefined, o);
  it("a drifted record says 'Code changed since <day>' in words; an ok record says nothing", () => {
    const f = drifted();
    const day = rec(f, "e1").extra.cite_on!;
    for (const html of [page(f), page(f, { simple: true, standalone: true }), page(f, { standalone: true })]) {
      expect(html.replace(/<[^>]+>/g, "").match(/Code changed since/g)).toHaveLength(1);
      expect(html.replace(/<[^>]+>/g, "")).toContain(`Code changed since ${day}`);
      const at = html.indexOf("Code changed ");
      const chip = html.slice(html.lastIndexOf("<span", at), html.indexOf("</span>", at) + 7);
      expect(html).toContain('class="status status-drift"');
      expect(html.slice(html.lastIndexOf("<span", at), html.indexOf("</span></span>", at) + 14)).not.toMatch(/[0-9a-f]{16}|src\/|a\.ts|cite_|reap/);
      // The badge itself: no hash, no path, no attribute name.
      expect(chip).not.toMatch(/[0-9a-f]{16}|src\/|a\.ts|cite_|reap/);
    }
  });
  it("shows no hash and no cite attribute anywhere in the page", () => {
    const f = drifted();
    const hash = rec(f, "e1").extra.cite_hash!;
    for (const html of [page(f), page(f, { simple: true, standalone: true })]) {
      expect(html).not.toMatch(/cite_hash|cite_on|cite_state/);
      expect(html).not.toContain(hash);
      expect(html).not.toContain(hash.slice(9, 25));
    }
  });
  it("no badge when nothing drifted, for a hidden record, or when cite_state is anything but 'drifted'", () => {
    const f = join(work, "d.md");
    writeFileSync(f, text());
    run(f);
    expect(page(f)).not.toContain("Code changed since");
    const odd = head + ev("e1", "reap:src/a.ts#L3", " cite_state=Drifted cite_on=2026-12-01") + ev("e2", "reap:src/a.ts#L3", " cite_state=drifted cite_on=2026-12-01 visibility=hidden");
    expect(renderDoc(parseDoc(odd, "x.md").doc, undefined, {})).not.toContain("Code changed since");
  });
  it("a drifted record with no readable day says so without a date", () => {
    const d = parseDoc(head + ev("e1", "reap:src/a.ts#L3", " cite_state=drifted cite_on=2026-13-45"), "x.md").doc;
    const html = renderDoc(d, undefined, {});
    expect(html.replace(/<[^>]+>/g, "")).toContain("Code changed since the last check");
    expect(html).not.toContain("2026-13-45");
  });
});

describe("check, for the person and for an agent", () => {
  it("the warning has no delete advice (an agent cannot act on it); the command's check adds it", () => {
    const f = drifted();
    const w = lintDoc(parseDoc(readFileSync(f, "utf8"), f).doc).find((x) => x.rule === "cite-drifted")!;
    expect(w.message).not.toMatch(/delete|cite_hash|cite_on|cite_state/);
    const c = spawnSync("node", [cli, "check", f], { encoding: "utf8" });
    expect(c.stdout).toMatch(/warning: e1: .*cite-check/);
    expect(c.stdout).toMatch(/To accept the new lines, delete this record's cite_hash, cite_on and cite_state/);
    expect(c.status).toBe(0);
  });
  it("check --strict fails on drift, on purpose, and the docs say so", () => {
    const f = drifted();
    expect(spawnSync("node", [cli, "check", f, "--strict"], { encoding: "utf8" }).status).toBe(1);
    expect(readFileSync(join(root, "docs", "guide", "citations.md"), "utf8")).toMatch(/check --strict[^\n]*(drift|cite-drifted)|(drift|cite-drifted)[^\n]*check --strict/);
    const h = spawnSync("node", [cli, "check", "--help"], { encoding: "utf8" }).stdout;
    expect(h).toMatch(/drift/);
    expect(h).toMatch(/--strict/);
  });
  it("cite-check --help names cite_state", () => {
    expect(spawnSync("node", [cli, "cite-check", "--help"], { encoding: "utf8" }).stdout).toMatch(/cite_hash, cite_on and cite_state/);
  });
  it("an MCP check answer has no delete advice", async () => {
    drifted();
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-07" });
    const client = new Client({ name: "t", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const t = ((await client.callTool({ name: "check", arguments: { path: "d.md" } })) as { content: { text: string }[] }).content[0]!.text;
    expect(t).toMatch(/cite-drifted|cite-check/);
    expect(t).not.toMatch(/delete this record|cite_state|cite_hash|cite_on/);
  });
});

describe("MCP: hidden from an agent, never written by one", () => {
  async function connect() {
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-07" });
    const client = new Client({ name: "t", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return async (name: string, args: Record<string, unknown>) => (((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0]?.text ?? "");
  }
  it("hideCite takes cite_state out of an opening line, spaced or not, and out of a diff line", () => {
    const line = ":::evidence{id=e1 section=s cite_hash=0123abcd-0123456789abcdef-01234567 cite_on=2026-12-01 cite_state=drifted caption=k}";
    expect(hideCite(line)).toBe(":::evidence{id=e1 section=s caption=k}");
    expect(hideCite(":::evidence{id=e1 cite_state = drifted}")).toBe(":::evidence{id=e1}");
    expect(hideCite(`+${line}`)).not.toMatch(/cite_/);
  });
  it("read_doc, a diff and cite_check never show it", async () => {
    const f = drifted();
    const call = await connect();
    const rd = JSON.parse(await call("read_doc", { path: "d.md" }));
    expect(rd.source).not.toMatch(/cite_state|cite_hash|cite_on/);
    const dry = await call("dry_run_diff", { path: "d.md", op: "add", args: { type: "claim", section: "s", text: "More." }, base: rd.base });
    expect(dry).not.toMatch(/cite_state/);
    expect(await call("cite_check", { path: "d.md" })).not.toMatch(/cite_state/);
    expect(readFileSync(f, "utf8")).toMatch(/cite_state=drifted/);
    const w = await call("add_record", { path: "d.md", type: "claim", args: { section: "s", text: "Another." }, base: rd.base });
    expect(w).not.toMatch(/cite_state/);
    expect(readFileSync(f, "utf8").match(/cite_state=drifted/g)).toHaveLength(1);
  });
  it("set_record refuses it and add_record ignores it", async () => {
    const f = drifted();
    const call = await connect();
    const base = JSON.parse(await call("read_doc", { path: "d.md" })).base;
    const s = JSON.parse(await call("set_record", { path: "d.md", id: "e2", key: "cite_state", value: "drifted", base }));
    expect(s.ok).toBe(false);
    const s2 = JSON.parse(await call("set_record", { path: "d.md", id: "e1", key: "cite_state", value: "ok", base }));
    expect(s2.ok).toBe(false);
    const a = await call("add_record", { path: "d.md", type: "evidence", args: { section: "s", text: "more", src: "reap:src/a.ts#L1", cite_state: "drifted" }, base });
    expect(a).not.toMatch(/cite_state/);
    const t = readFileSync(f, "utf8");
    expect(t.match(/cite_state=/g)).toHaveLength(2);
    expect(rec(f, "e1").extra.cite_state).toBe("drifted");
    expect(rec(f, "e2").extra.cite_state).toBe("ok");
  });
  it("the author's set command refuses it too", () => {
    const r = setAttr(text(), "d.md", { id: "e1", key: "cite_state", value: "drifted" });
    expect(r.ok).toBe(false);
  });
});

afterAll(async () => { await closeChrome(); });

// ---- Real Chrome ----
const req = createRequire(import.meta.url);
function loadPlaywright(): any {
  try { return req("playwright"); } catch { /* fall through */ }
  try { return req(join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright")); } catch { return null; }
}
const pw = loadPlaywright();
const chrome = process.env.DOCTO_CHROME || "";
const canRun = !!pw && (!chrome || existsSync(chrome));
if (!canRun) console.log("cite-state badge layout tests skipped: no Playwright");

describe.skipIf(!canRun)("the badge, in Chrome", () => {
  for (const w of [390, 1440]) for (const scheme of ["light", "dark"] as const) {
    it(`${w}px ${scheme}: visible, in words, named, wraps, no sideways scroll; an ok record has none`, async () => {
      const f = drifted();
      const day = rec(f, "e1").extra.cite_on!;
      const out = join(work, "page.html");
      writeFileSync(out, renderDoc(parseDoc(readFileSync(f, "utf8"), f).doc, undefined, { simple: true, standalone: true }));
      const { ctx } = await chromeContext(pw, chrome, { viewport: { width: w, height: 800 }, colorScheme: scheme, reducedMotion: "reduce" });
      try {
        const page = await ctx.newPage();
        const errs: string[] = [];
        page.on("pageerror", (e: Error) => errs.push(String(e)));
        // Evidence is tucked behind its claim's source chip (one simple view: the address's lens and depth are ignored).
        // The badge is read with the sources open, as a reader opens them: one press on the chip.
        await page.goto(`file://${out}`);
        await page.waitForTimeout(300);
        await page.locator("#rec-c1 .ev-chip").first().click();
        expect(await page.locator("#rec-c1 .ev-chip").first().getAttribute("aria-expanded")).toBe("true");
        const badge = page.locator(".status-drift");
        expect(await badge.count()).toBe(1);
        await badge.scrollIntoViewIfNeeded();
        expect(await badge.isVisible()).toBe(true);
        expect((await badge.textContent())!.trim()).toBe(`Code changed since ${day}`);
        // Its accessible name is the words, not a colour.
        const snap: string = await page.locator("#rec-e1").ariaSnapshot();
        expect(snap).toContain(`Code changed since ${day}`);
        const box = await badge.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(w + 0.5);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
        // Colour is the flagged amber token, and the text is readable against the paper.
        const col = await badge.evaluate((el: Element) => getComputedStyle(el).color);
        const warn = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--warn)"; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });
        expect(col).toBe(warn);
        expect(await page.locator("#rec-e2 .status-drift").count()).toBe(0);
        // Two lines at most ("Code changed" / "since DATE"), the dot beside the first.
        const lines = await badge.evaluate((el: Element) => { const inner = el.querySelector("span") as HTMLElement; const lh = parseFloat(getComputedStyle(inner).lineHeight); return { n: Math.round(inner.getBoundingClientRect().height / lh), dot: el.getBoundingClientRect().top, inner: inner.getBoundingClientRect().top }; });
        expect(lines.n).toBeLessThanOrEqual(2);
        if (w < 700) expect(lines.n).toBe(1);
        expect(await page.evaluate(() => getComputedStyle(document.querySelector(".status-drift")!).alignItems)).toMatch(/^(flex|flow)-start$/);
        expect(errs).toEqual([]);
        if (process.env.DOCTO_SHOTS) await page.screenshot({ path: join(process.env.DOCTO_SHOTS, `badge-${w}-${scheme}.png`) });
      } finally { await ctx.close(); }
    });
  }
});

describe.skipIf(!canRun)("collapsed evidence still tells you, in Chrome", () => {
  it("390px: the claim's evidence chip says 'code changed' when a nested record drifted, and not otherwise", async () => {
    const f = drifted();
    const quiet = text().replace(/depth=summary/g, "depth=detail");
    const t = readFileSync(f, "utf8").replace(/depth=summary status=approved src/g, "depth=detail status=approved src");
    const mk = (src: string, name: string) => { const o = join(work, name); writeFileSync(o, renderDoc(parseDoc(src, f).doc, undefined, { simple: true, standalone: true })); return o; };
    const a = mk(t, "a.html");
    const b = mk(quiet, "b.html");
    const { ctx } = await chromeContext(pw, chrome, { viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });
    try {
      const page = await ctx.newPage();
      await page.goto(`file://${a}#lens=po&depth=summary`);
      await page.waitForTimeout(300);
      const chip = page.locator(".ev-chip").first();
      expect(await chip.isVisible()).toBe(true);
      // The chip names its first source and counts the rest (Pick 4), then says the code changed.
      expect((await chip.textContent())!).toBe("a.ts L3 to 5 +1, code changed");
      await chip.focus();
      expect(await chip.evaluate((e: Element) => e === document.activeElement)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.goto(`file://${b}#lens=po&depth=summary`);
      await page.waitForTimeout(300);
      expect((await page.locator(".ev-chip").first().textContent())!).toBe("a.ts L3 to 5 +1");
    } finally { await ctx.close(); }
  });
});
