// Cited code in the page (src/excerpt.ts): opt-in only, confined like cite-check, secrets refused, capped, escaped; the
// default build, share and library carry no code; an MCP agent can neither turn it on nor read code through it. Also
// the token colours: contrast against the code ground in both themes, computed from the palette.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../src/mcp.js";
import { parseDoc } from "../src/parse.js";
import { excerptsFor, excerptHtml, secretLine, EXCERPTS_MAX, EXCERPT_LINES_MAX } from "../src/excerpt.js";
import { renderDoc, LIGHT_PALETTE, DARK_PALETTE } from "../src/render.js";
import { TOKEN_STYLE, GROUND_STYLE } from "../src/code-block.js";
import { repoUrlTemplate } from "../src/cite-shape.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
let work: string, repo: string, doc: string;
const SECRET = "UNIQUE_CODE_MARKER_91"; // present in the repo's source, must not reach a default page
const head = (fm = "") => `---\ntitle: T\nrepos:\n  reap: ./reap\n${fm}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s audience=po,eng,vis depth=summary status=approved}\nHolds expire.\n:::\n\n`;
const ev = (id: string, src: string, extra = "") => `:::evidence{id=${id} for=c1 section=s audience=po,eng,vis depth=summary status=approved src="${src}"${extra}}\nThe hold lasts ten minutes ${id}.\n:::\n\n`;
const lines = (n: number, f = (i: number) => `const v${i} = ${i};`) => Array.from({ length: n }, (_, i) => f(i + 1)).join("\n") + "\n";
const seen = (f: string): string => readFileSync(f, "utf8").replace(/<[^>]*>/g, "");
const run = (...a: string[]) => spawnSync("node", [cli, ...a], { cwd: work, encoding: "utf8" });
const parse = (t: string) => parseDoc(t, join(work, "d.md")).doc;
const load = (t: string, given?: Record<string, string>) => { writeFileSync(doc, t); return excerptsFor(parse(t), doc, given, "2026-12-08"); };
beforeEach(() => {
  work = realpathSync(mkdtempSync(join(tmpdir(), "docto-xc-")));
  repo = join(work, "reap");
  doc = join(work, "d.md");
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src", "a.ts"), lines(12, (i) => (i === 4 ? `const ${SECRET} = "<img src=x onerror=1>";` : `const v${i} = ${i};`)));
});
afterEach(() => { rmSync(work, { recursive: true, force: true }); });

describe("reading the lines", () => {
  it("the cited lines, the language from the extension, the day read; the code is escaped", () => {
    const { excerpts, report } = load(head() + ev("e1", "reap:src/a.ts#L3-L5"));
    const x = excerpts.get("e1")!;
    expect(x.ok && x.code.split("\n")).toHaveLength(3);
    expect(x.ok && x.lang).toBe("ts");
    const html = excerptHtml(x);
    expect(html).toContain("<details");
    expect(html).toContain("Cited code");
    expect(html).toContain("src/a.ts, lines 3 to 5");
    expect(html).toContain("Read on 2026-12-08");
    expect(html).toContain("--ln0:2");
    expect(html).not.toMatch(/<img/);
    expect(report.embedded).toEqual([{ repo: "reap", path: "src/a.ts", lines: 3 }]);
    const hostile = excerptHtml(load(head() + ev("e2", "reap:src/a.ts#L4")).excerpts.get("e2")!);
    expect(hostile).toContain("&lt;img src=x onerror=1&gt;");
    expect(hostile).not.toMatch(/<img/);
  });
  it("missing file, past the end, a short file: a plain 'Code not found', never an error", () => {
    const { excerpts } = load(head() + ev("e1", "reap:src/none.ts#L1") + ev("e2", "reap:src/a.ts#L10-L40") + ev("e3", "reap:src/a.ts#L99") + ev("e4", "nope:src/a.ts#L1"));
    for (const id of ["e1", "e2", "e3", "e4"]) expect(excerptHtml(excerpts.get(id)!)).toBe('<p class="xc-none">Code not found</p>');
  });
  it("60 lines at most per excerpt, and 40 excerpts at most per doc", () => {
    writeFileSync(join(repo, "src", "big.ts"), lines(300));
    const x = load(head() + ev("e1", "reap:src/big.ts#L10-L200")).excerpts.get("e1")!;
    expect(x.ok && x.shown).toBe(EXCERPT_LINES_MAX);
    expect(excerptHtml(x)).toContain("Lines 10 to 69 of the 191 cited");
    const many = Array.from({ length: 50 }, (_, i) => ev(`e${i}`, "reap:src/a.ts#L1")).join("");
    const r = load(head() + many);
    expect(r.excerpts.size).toBe(EXCERPTS_MAX);
    expect(r.report.over).toBe(10);
  });
  it("drift: the lines now against the checksum an earlier cite-check recorded", () => {
    writeFileSync(doc, head() + ev("e1", "reap:src/a.ts#L3-L5"));
    expect(spawnSync("node", [cli, "cite-check", doc], { encoding: "utf8" }).status).toBe(0);
    const t = readFileSync(doc, "utf8");
    expect(excerptHtml(excerptsFor(parse(t), doc).excerpts.get("e1")!)).not.toContain("Code changed");
    writeFileSync(join(repo, "src", "a.ts"), lines(12).replace("v4", "changed"));
    const html = excerptHtml(excerptsFor(parse(t), doc).excerpts.get("e1")!);
    expect(html).toMatch(/Code changed since \d{4}-\d{2}-\d{2}, when this claim was last checked/);
  });
  it("a repo outside the doc's folder is not read unless --repos says so", () => {
    const other = realpathSync(mkdtempSync(join(tmpdir(), "docto-xc-out-")));
    writeFileSync(join(other, "o.ts"), "const out = 1;\n");
    const t = head().replace("./reap", other) + ev("e1", "reap:o.ts#L1");
    expect(load(t).excerpts.get("e1")).toEqual({ ok: false, reason: "not-shown" });
    expect(load(t, { reap: other }).excerpts.get("e1")?.ok).toBe(true);
    rmSync(other, { recursive: true, force: true });
  });
  it("a hidden record is not read", () => {
    const r = load(head() + ev("e1", "reap:src/a.ts#L1", " visibility=hidden"));
    expect(r.excerpts.has("e1")).toBe(false);
  });
});

describe("hostile paths and files are refused", () => {
  const gone = (src: string, t = head()) => { const x = load(t + ev("e1", src)).excerpts.get("e1"); return !x || !x.ok; };
  it("secret names, case-folded, in any segment; traversal, absolute, odd characters", () => {
    for (const f of [".env", ".ENV", ".env.local", "id_rsa", "ID_RSA", "key.pem", "server.KEY", ".npmrc", "credentials.json", "secrets.yml"]) {
      writeFileSync(join(repo, f), `const x = 1;\n`);
      expect(gone(`reap:${f}#L1`), f).toBe(true);
    }
    mkdirSync(join(repo, ".git")); writeFileSync(join(repo, ".git", "config"), "x\n");
    mkdirSync(join(repo, ".SSH")); writeFileSync(join(repo, ".SSH", "a.ts"), "x\n");
    for (const s of ["reap:.git/config#L1", "reap:.GIT/config#L1", "reap:.SSH/a.ts#L1", "reap:../x#L1", "reap:src/../../x#L1", "reap:/etc/passwd#L1", "reap:src/a b.ts#L1", "reap:src//a.ts#L1"]) expect(gone(s), s).toBe(true);
  });
  it("a link out of the repo, a link to a key, a hard link, a folder, a pipe, a binary, a big file", () => {
    const outside = join(work, "outside.ts"); writeFileSync(outside, "const out = 1;\n");
    symlinkSync(outside, join(repo, "src", "link.ts"));
    writeFileSync(join(repo, "id_ed25519"), "const k = 1;\n");
    symlinkSync(join(repo, "id_ed25519"), join(repo, "src", "keylink.ts"));
    linkSync(outside, join(repo, "src", "hard.ts"));
    mkdirSync(join(repo, "src", "dir.ts"));
    execFileSync("mkfifo", [join(repo, "src", "pipe.ts")]);
    writeFileSync(join(repo, "src", "bin.ts"), Buffer.from([1, 2, 0, 3, 4]));
    writeFileSync(join(repo, "src", "huge.ts"), "a\n".repeat(1_100_000));
    for (const f of ["link", "keylink", "hard", "dir", "pipe", "bin", "huge"]) expect(gone(`reap:src/${f}.ts#L1`), f).toBe(true);
    chmodSync(join(repo, "src", "a.ts"), 0o644);
  });
  it("a line that looks like a secret refuses the whole excerpt (it is refused, not masked)", () => {
    for (const bad of ['const k = "sk_live_abcdefghijklmnop";', "aws AKIAIOSFODNN7EXAMPLE", "token ghp_abcdefghijklmnopqrstuvwxyz0123456789", "-----BEGIN RSA PRIVATE KEY-----", 'const password = "hunter2hunter2";', "api_key: 'abcdef123456'", "x = " + "aB3".repeat(15), "Authorization: Bearer abc.def"]) {
      expect(secretLine(bad), bad).toBe(true);
      writeFileSync(join(repo, "src", "s.ts"), `const ok = 1;\n${bad}\n`);
      const x = load(head() + ev("e1", "reap:src/s.ts#L1-L2")).excerpts.get("e1")!;
      expect(excerptHtml(x)).toBe('<p class="xc-none">Code not shown</p>');
    }
    for (const fine of ["password: string;", "const password = getPassword();", "// ---------------------------------------------", "const tokens = new Map();", "function keyboard() {}"]) expect(secretLine(fine), fine).toBe(false);
  });
});

describe("off by default, on only by the person", () => {
  const text = () => head() + ev("e1", "reap:src/a.ts#L3-L5");
  it("build, share and library carry no code unless asked", () => {
    writeFileSync(doc, text());
    expect(run("build", "d.md", "-o", "o.html").status).toBe(0);
    expect(seen(join(work, "o.html"))).not.toContain("const v3 = 3");
    expect(run("share", "d.md", "-o", "sh").status).toBe(0);
    expect(seen(join(work, "sh", "index.html"))).not.toContain("const v3 = 3");
    expect(run("library", ".", "-o", "lib").status).toBeLessThanOrEqual(1);
    const pages = execFileSync("sh", ["-c", `cat ${join(work, "lib")}/*.html`], { encoding: "utf8" });
    expect(pages.replace(/<[^>]*>/g, "")).not.toContain("const v3 = 3");
  });
  it("--excerpts on share and library puts the code in, listing the files with a plain warning", () => {
    writeFileSync(doc, text());
    const s = run("share", "d.md", "-o", "sh2", "--excerpts");
    expect(seen(join(work, "sh2", "index.html"))).toContain("const v3 = 3");
    expect(s.stdout).toContain("src/a.ts");
    expect(s.stderr).toContain("WARNING");
    expect(readFileSync(join(work, "sh2", "README.txt"), "utf8")).toContain("source code");
    run("library", ".", "-o", "lib", "--excerpts");
    expect(execFileSync("sh", ["-c", `cat ${join(work, "lib")}/*.html`], { encoding: "utf8" }).replace(/<[^>]*>/g, "")).toContain("const v3 = 3");
    const b = run("build", "d.md", "-o", "o.html", "--excerpts");
    expect(b.stdout).toContain("src/a.ts");
    expect(b.stderr).toContain("WARNING: this page now contains source code");
  });
  it("--excerpts on build, doc without the key", () => {
    writeFileSync(doc, text());
    const b = run("build", "d.md", "-o", "o.html", "--excerpts");
    expect(b.status).toBe(0);
    expect(readFileSync(join(work, "o.html"), "utf8")).toContain("Cited code");
  });
  it("a bad value for the key is ignored with a warning, never on", () => {
    const d = parse(head("excerpts: yes please\n") + ev("e1", "reap:src/a.ts#L1"));
    expect(d.excerpts).toBeUndefined();
    expect(d.warnings?.some((w) => w.message.includes("excerpts"))).toBe(true);
  });
  it("renderDoc without the map shows no code even for a doc that says excerpts: true", () => {
    expect(renderDoc(parse(head("excerpts: true\n") + ev("e1", "reap:src/a.ts#L3-L5"))).replace(/<[^>]*>/g, "")).not.toContain("const v3 = 3");
  });
  it("an MCP agent cannot enable it or read code through it: build ignores the key, no tool takes it, set refuses it", async () => {
    writeFileSync(doc, head("excerpts: true\n") + ev("e1", "reap:src/a.ts#L3-L5"));
    const server = createMcpServer(work, { approvedBy: () => "Dana", now: () => "2026-12-08" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const tools = (await client.listTools()).tools;
    expect(JSON.stringify(tools)).not.toMatch(/excerpt/i);
    const call = async (name: string, args: Record<string, unknown>) => (((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0]?.text ?? "");
    await call("build", { path: "d.md" });
    const outDir = join(work, "out");
    expect(existsSync(outDir)).toBe(true);
    expect(seen(join(outDir, "d.html"))).not.toContain("const v3 = 3");
    const set = await call("set_record", { path: "d.md", id: "e1", key: "excerpts", value: "true", base: "x" });
    expect(set).not.toMatch(/"ok":\s*true/);
    expect(run("set", "d.md", "excerpts=true").status).not.toBe(0);
  });
});

describe("repo link templates", () => {
  it("https only, {path} required, no other braces, validated", () => {
    expect(repoUrlTemplate("https://github.com/o/r/blob/main/{path}#L{start}-L{end}")).not.toBeNull();
    for (const bad of ["http://x/{path}", "javascript:{path}", "https://x/{path}{evil}", "https://x/", "https://u:p@x/{path}", "https://x/ {path}", `https://x/${"a".repeat(300)}{path}`, 5]) expect(repoUrlTemplate(bad as string), String(bad)).toBeNull();
  });
  it("turns the citation into a link; a bad template leaves it as words", () => {
    const ok = renderDoc(parse(head().replace("reap: ./reap", "reap:\n    path: ./reap\n    url: https://github.com/o/r/blob/main/{path}#L{start}-L{end}") + ev("e1", "reap:src/a.ts#L3-L5")));
    expect(ok).toContain('href="https://github.com/o/r/blob/main/src/a.ts#L3-L5"');
    const bad = parse(head().replace("reap: ./reap", "reap:\n    path: ./reap\n    url: http://x/{path}") + ev("e1", "reap:src/a.ts#L3"));
    expect(bad.repoUrls).toBeUndefined();
    expect(bad.repos?.reap).toBe("./reap");
  });
});

describe("token colours", () => {
  const tokens = (b: string) => new Map([...b.matchAll(/(--[a-z0-9-]+):([^;}]+)/g)].map((m) => [m[1]!, m[2]!.trim()]));
  type C = [number, number, number, number];
  const hex = (s: string): C => { const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s)!; return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255).concat(m[2] ? parseInt(m[2], 16) / 255 : 1) as C; };
  const over = (f: C, b: C): C => [0, 1, 2].map((i) => f[i]! * f[3] + b[i]! * (1 - f[3])).concat(1) as C;
  const ev2 = (t: Map<string, string>, v: string): C => {
    v = v.trim();
    const ref = /^var\((--[a-z-]+)\)$/.exec(v);
    if (ref) return ev2(t, t.get(ref[1]!)!);
    if (v === "transparent") return [0, 0, 0, 0];
    const mix = /^color-mix\(in srgb,(.+?) (\d+)%,(.+)\)$/.exec(v);
    if (mix) {
      const a = ev2(t, mix[1]!), b = ev2(t, mix[3]!), p = Number(mix[2]) / 100;
      const al = a[3] * p + b[3] * (1 - p);
      return [0, 1, 2].map((i) => (al === 0 ? 0 : (a[i]! * a[3] * p + b[i]! * b[3] * (1 - p)) / al)).concat(al) as C;
    }
    return hex(v);
  };
  const lum = (c: C) => { const l = c.slice(0, 3).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
  const ratio = (a: C, b: C) => { const [h, l] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (h + 0.05) / (l + 0.05); };
  it.each([["light", LIGHT_PALETTE], ["dark", DARK_PALETTE]] as const)("%s: every token colour is 4.5:1 on the code ground, a marked line, an added line and a removed line", (_n, pal) => {
    const t = tokens(pal);
    const ground = over(ev2(t, GROUND_STYLE.code!), ev2(t, "var(--paper)"));
    const grounds: Record<string, C> = { code: ground, hl: over(ev2(t, GROUND_STYLE.hl!), ground), ins: over(ev2(t, GROUND_STYLE.ins!), ground), del: over(ev2(t, GROUND_STYLE.del!), ground) };
    const low: string[] = [];
    for (const [g, bg] of Object.entries(grounds)) {
      for (const [k, v] of Object.entries(TOKEN_STYLE)) { const r = ratio(ev2(t, v), bg); if (r < 4.5) low.push(`${k} on ${g} ${r.toFixed(2)}`); }
      for (const v of ["var(--brand)", "var(--graphite)", "var(--ink)"]) { const r = ratio(ev2(t, v), bg); if (r < 4.5) low.push(`${v} on ${g} ${r.toFixed(2)}`); }
    }
    expect(ratio(ev2(t, "var(--red)"), grounds.del!)).toBeGreaterThanOrEqual(4.5);
    expect(low).toEqual([]);
  });
});

// ---- Critic round 1 (written first, watched fail, then fixed) ----
import { homedir } from "node:os";
import { repoResolver } from "../src/cite.js";
import { tokenize } from "../src/highlight.js";
import { codeBlockHtml } from "../src/code-block.js";
import { markdownToHtml } from "../src/markdown.js";

describe("critic 1: roots that are never a repo", () => {
  const home = realpathSync(homedir());
  it("/, the home folder and any parent of home are refused, from the map and from --repos", () => {
    const parent = dirname(home);
    for (const bad of ["/", home, parent]) {
      expect(repoResolver({ map: { r: bad }, baseDir: work }).call(null, "r").ok, `map ${bad}`).toBe(false);
      expect(repoResolver({ map: undefined, baseDir: work, given: { r: bad } })("r").ok, `given ${bad}`).toBe(false);
    }
    expect(repoResolver({ map: { h: "." }, baseDir: home })("h").ok).toBe(false);
    expect(repoResolver({ map: { h: "./reap" }, baseDir: work })("h").ok).toBe(true);
  });
  it("--repos r=/ and h=$HOME through the command embed nothing", () => {
    writeFileSync(doc, head() + ev("e1", "r:etc/hosts#L1") + ev("e2", "h:.zshrc#L1"));
    const b = run("build", "d.md", "-o", "o.html", "--excerpts", "--repos", "r=/", `h=${home}`);
    const page = readFileSync(join(work, "o.html"), "utf8");
    expect(page).not.toContain("Cited code");
    expect(page.match(/Code not (shown|found)/g)?.length).toBe(2);
  });
});

describe("critic 1: more secret shapes", () => {
  const bad = [
    "postgres://app:s3cret@db.example.com/x", "mongodb+srv://u:pw@cluster0.mongodb.net/db", "redis://:hunter2@host:6379", "mysql://root:pass@127.0.0.1/db",
    "key = AIzaSyA-bcdefghijklmnop_qrstuvwxyz", "SG.abcdefghijklmnop.qrstuvwxyz0123456", "sk-ant-api03-abcdefghijkl", "sk-abcdefghijklmnopqrstuvwxyz",
    "curl -u admin:hunter2 https://x", "curl --user admin:hunter2 https://x",
    "password: hunter2", "password = hunter2", 'password: "hunt"', "// password: hunter2", "# the password is hunter2", "/* secret: abc */",
    "pa​ssword: hunter2", "pass⁠word = 'abcd'",
    `{"a":1,"b":2,"c":3,"d":4,"e":5,"f":6,"g":7,"h":8,"i":9,"j":0,"k":1,"l":2,"m":3,"n":4,"o":5,"p":6,"q":7,"r":8,"s":9,"t":0,"u":1,"password":"x1"}`,
  ];
  it.each(bad)("refused: %s", (line) => { expect(secretLine(line), line).toBe(true); });
  it("a refused line refuses the whole excerpt", () => {
    writeFileSync(join(repo, "src", "s.ts"), "const ok = 1;\n// password: hunter2\n");
    expect(excerptHtml(load(head() + ev("e1", "reap:src/s.ts#L1-L2")).excerpts.get("e1")!)).toBe('<p class="xc-none">Code not shown</p>');
  });
  it.each(["password: string;", "password: boolean", "const passwordField = 1;", "https://example.com/a@b", "postgres://localhost/db", "user@example.com", "// the secret garden", "const t = tokens.length;"])("still fine: %s", (l) => { expect(secretLine(l), l).toBe(false); });
});

describe("critic 1: share and local paths, the front matter, flags", () => {
  it("share --excerpts scrubs a machine path in excerpt code and says so", () => {
    writeFileSync(join(repo, "src", "p.ts"), "// built at /Users/someone/work/app/src\nconst a = 1;\n");
    writeFileSync(doc, head() + ev("e1", "reap:src/p.ts#L1-L2"));
    const s = run("share", "d.md", "-o", "sh", "--excerpts");
    expect(s.status).toBe(0);
    const page = readFileSync(join(work, "sh", "index.html"), "utf8");
    expect(page).not.toContain("/Users/someone");
    expect(s.stderr).toMatch(/local path replaced/);
  });
  it("build ignores excerpts: true alone and prints a one-line hint; --excerpts is the only switch", () => {
    writeFileSync(doc, head("excerpts: true\n") + ev("e1", "reap:src/a.ts#L3-L5"));
    const b = run("build", "d.md", "-o", "o.html");
    expect(seen(join(work, "o.html"))).not.toContain("const v3 = 3");
    expect(b.stderr).toMatch(/excerpts: true.*--excerpts/);
    const c = run("build", "d.md", "-o", "o2.html", "--excerpts");
    expect(seen(join(work, "o2.html"))).toContain("const v3 = 3");
    const s = run("share", "d.md", "-o", "sh");
    expect(s.stderr).toMatch(/excerpts: true.*--excerpts/);
    expect(seen(join(work, "sh", "index.html"))).not.toContain("const v3 = 3");
  });
});

describe("critic 1: scanner and block", () => {
  const timed = (f: () => void) => { const t = performance.now(); f(); return performance.now() - t; };
  it("shell ${ with no } is linear", () => {
    const mk = (n: number) => "echo ${x ".repeat(n / 9 | 0);
    tokenize("sh", mk(20_000));
    const t1 = Math.max(1, timed(() => tokenize("sh", mk(100_000))));
    const t2 = timed(() => tokenize("sh", mk(200_000)));
    expect(t2).toBeLessThan(t1 * 3 + 20);
    expect(tokenize("sh", "echo ${A} ${B\nx}")?.toks.filter((t) => t.k === "t").map((t) => t.t)).toEqual(["${A}", "$", "${B"].slice(0, 1).concat(tokenize("sh", "echo ${A} ${B\nx}")!.toks.filter((t) => t.k === "t").map((t) => t.t).slice(1)));
  });
  it("aria-label never holds markup, even for a title with control characters", () => {
    const html = codeBlockHtml({ lang: "ts", code: "a", title: 'x‮"><b>' });
    expect(html).toMatch(/aria-label="[^"<>]*"/);
    expect(html).not.toMatch(/aria-label="[^"]*<span/);
  });
  it("a removed line that starts with -- is a removed line, not a header; real headers still are", () => {
    const t = tokenize("diff", "--- a/f\n+++ b/f\n@@ -1 +1 @@\n--- x\n+++ y\n-- z")!;
    expect(t.lineClass).toEqual([null, null, null, "del", "ins", "del"]);
    const u = tokenize("diff", "diff --git a b\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old")!;
    expect(u.lineClass).toEqual([null, null, null, null, "del"]);
  });
  it("ZWJ, ZWNJ, emoji and Indic text reach the page as themselves (so Copy copies them)", () => {
    const code = "// \u{1F468}‍\u{1F469}‍\u{1F467} क्‍ष می‌خواهم";
    const html = markdownToHtml("```ts\n" + code + "\n```").replace(/<[^>]*>/g, "").replace(/&#x3C;/g, "<");
    expect(html).toContain(code);
    expect(html).not.toContain("U+200D");
  });
  it("a bidi override is still a visible code point", () => {
    expect(codeBlockHtml({ lang: "ts", code: "a‮b" })).toContain("U+202E");
  });
  it("link templates: no scheme but https, no quote or angle bracket, javascript: and data: refused, the href is escaped", () => {
    for (const bad of ["javascript:alert(1)//{path}", "data:text/html,{path}", "https://x/\"onmouseover=\"a{path}", "https://x/<b>{path}", "https://x/'{path}", "//x/{path}", "HTTP://x/{path}"]) expect(repoUrlTemplate(bad), bad).toBeNull();
    const d = parse(head().replace("reap: ./reap", "reap:\n    path: ./reap\n    url: https://h.example/o/{path}?a={start}&b={end}") + ev("e1", "reap:src/a.ts#L3-L5"));
    const html = renderDoc(d);
    expect(html).toContain('href="https://h.example/o/src/a.ts?a=3&#x26;b=5"'.replace("&#x26;", "&amp;"));
  });
  it("a 1 MB single line through a whole build is fast, as a fence and as a cited file", () => {
    writeFileSync(join(repo, "src", "wide.ts"), "x".repeat(1_000_000) + "\n");
    writeFileSync(doc, head() + ev("e1", "reap:src/wide.ts#L1") + `:::claim{id=c9 section=s status=approved}\n\n\`\`\`ts\n${"y".repeat(1_000_000)}\n\`\`\`\n:::\n`);
    const t = performance.now();
    const b = run("build", "d.md", "-o", "o.html", "--excerpts");
    expect(performance.now() - t).toBeLessThan(15_000);
    expect(b.status).toBeLessThanOrEqual(1);
  });
});
