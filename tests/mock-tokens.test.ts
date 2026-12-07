// Design-token extractor (`node dist/mock-tokens.js <dir>`): what it reads (CSS custom properties, a tailwind theme,
// JSON token files), what it refuses (hostile paths, links, secrets, huge files) and that odd input never hangs it.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parseDoc } from "../src/parse.js";
import { MAX_SCREENS, MAX_SCREEN_BYTES } from "../src/mock.js";
import { TOKEN_LIMITS, cssTokens, designValue, extractTokens, jsonTokens, mockTokensCmd, tailwindTokens } from "../src/mock-tokens.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "mock-tokens.js");
let dir: string;
let root: string;
const put = (rel: string, text: string | Buffer): string => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  return p;
};
const names = (ts: { name: string }[]) => ts.map((t) => t.name);
const run = (...args: string[]) => {
  let out = "";
  let err = "";
  const code = mockTokensCmd(args, (s) => (out += s), (s) => (err += s));
  return { code, out, err };
};

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "docto-tokens-")));
  root = join(dir, "app");
  mkdirSync(root);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("css custom properties", () => {
  it("reads name, value, scope and line", () => {
    const t = cssTokens(":root {\n  --brand: #C2847A;\n  --gap: 12px;\n}\n.dark{--brand:#fff}\n");
    expect(t).toEqual([
      { name: "--brand", value: "#C2847A", scope: ":root", line: 2 },
      { name: "--gap", value: "12px", scope: ":root", line: 3 },
      { name: "--brand", value: "#fff", scope: ".dark", line: 5 },
    ]);
  });
  it("is not fooled by comments, strings, urls or other properties", () => {
    const css = [
      "/* --fake: red; */",
      ":root{",
      "  color: var(--not-a-token);",
      "  --quote: \"a;b}c\";",
      "  --single: 'x:y;--inner: 1';",
      "  --img: url(data:image/png;base64,AAAA);",
      "  --calc: calc( (1px + 2px) * 3 ) !important;",
      "  --Mixed_Case-9: 1;",
      "  --empty:;",
      "  --last: 4px",
      "}",
    ].join("\r\n");
    const t = cssTokens("\uFEFF" + css);
    expect(names(t)).toEqual(["--quote", "--single", "--img", "--calc", "--Mixed_Case-9", "--empty", "--last"]);
    expect(t.find((x) => x.name === "--quote")?.value).toBe("\"a;b}c\"");
    expect(t.find((x) => x.name === "--img")?.value).toBe("url(data:image/png;base64,AAAA)");
    expect(t.find((x) => x.name === "--calc")?.value).toBe("calc( (1px + 2px) * 3 ) !important");
    expect(t.find((x) => x.name === "--empty")?.value).toBe("");
    expect(t.find((x) => x.name === "--last")).toMatchObject({ value: "4px", line: 10, scope: ":root" });
  });
  it("names the at-rule a token sits in, and reads tailwind 4 @theme", () => {
    const t = cssTokens("@media (prefers-color-scheme: dark){:root{--bg:#000}}\n@theme {\n --color-brand: oklch(0.6 0.1 30);\n}\n@layer base{ html { --x: 1 } }");
    expect(t).toEqual([
      { name: "--bg", value: "#000", scope: "@media (prefers-color-scheme: dark) :root", line: 1 },
      { name: "--color-brand", value: "oklch(0.6 0.1 30)", scope: "@theme", line: 3 },
      { name: "--x", value: "1", scope: "@layer base html", line: 5 },
    ]);
  });
  it("reads @font-face families", () => {
    const t = cssTokens("@font-face{font-family:\"Space Grotesk\";src:url(a.woff2)}\nbody{font-family:serif}");
    expect(t).toEqual([{ name: "@font-face", value: "\"Space Grotesk\"", scope: "@font-face", line: 1 }]);
  });
  it("survives broken css: unclosed comment, string, brace, stray closers, a braced value", () => {
    expect(cssTokens(":root{--a:1;/* never closed --b:2;")).toEqual([{ name: "--a", value: "1", scope: ":root", line: 1 }]);
    expect(names(cssTokens(":root{--a:\"open;\n--b:2;}"))).toEqual(["--b"]);
    expect(names(cssTokens("}}}:root{--a:1}}}}.x{--b:2"))).toEqual(["--a", "--b"]);
    expect(cssTokens(":root{--mixin:{color:red;--no:1};--after:2}")).toEqual([
      { name: "--mixin", value: "{color:red;--no:1}", scope: ":root", line: 1 },
      { name: "--after", value: "2", scope: ":root", line: 1 },
    ]);
    expect(cssTokens("--top: 1; a{b:c}")).toEqual([]);
    expect(cssTokens(":root{--: 1; -- : 2; --9lives: 3}")).toEqual([{ name: "--9lives", value: "3", scope: ":root", line: 1 }]);
  });
  it("clips a long value and a long scope, and stops at the token cap", () => {
    const t = cssTokens(`${"a".repeat(500)}{--v:${"x ".repeat(2000)};}`);
    expect(t[0]?.value.length).toBeLessThanOrEqual(TOKEN_LIMITS.valueChars);
    expect(t[0]?.scope.length).toBeLessThanOrEqual(TOKEN_LIMITS.scopeChars);
    expect(cssTokens(`:root{${"--a:1;".repeat(TOKEN_LIMITS.tokens + 50)}}`).length).toBe(TOKEN_LIMITS.tokens);
  });
  it("stays linear on hostile css", () => {
    const t0 = Date.now();
    for (const s of ["{".repeat(1_000_000), "}".repeat(1_000_000), "/*".repeat(500_000), "--a:".repeat(250_000), `:root{--a:${"(".repeat(1_000_000)}`, `:root{${"--a:\"".repeat(200_000)}`, "@media ".repeat(150_000) + "{", `:root{--a:${"\\".repeat(1_000_000)}}`, ":root{" + "--x:1;".repeat(160_000) + "}", "a{b:c}".repeat(160_000)]) cssTokens(s);
    expect(Date.now() - t0).toBeLessThan(4000);
  });
});

describe("tailwind theme", () => {
  const cfg = `import type { Config } from "tailwindcss";
// colors: { fake: "#000000" }
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    screens: { 'sm': '640px', md: "768px" },
    extend: {
      fontFamily: { sans: ["var(--font-space-grotesk)", "sans-serif"], mono: 'ui-monospace' },
      colors: {
        brand: { background: "#F8F4EC", /* note } */ accent: "#C2847A" },
        border: { DEFAULT: "#D6CEC1" },
        gray: { 200: "#E7E2D9" },
        computed: makeColor("x"),
        ...spread,
        tpl: \`#\${hex}\`,
        plain: \`#112233\`,
      },
      spacing: { 18: "4.5rem", gutter: 12 },
      borderRadius: { card: "12px" },
      fontSize: { hero: ["3rem", { lineHeight: "1" }] },
      keyframes: { spin: { from: { opacity: "0" } } },
    },
  },
  plugins: [],
} satisfies Config;
`;
  it("reads colours, fonts, spacing, radius and screens with their lines", () => {
    const t = tailwindTokens(cfg);
    expect(t.map((x) => `${x.name}=${x.value}`)).toEqual([
      "screens.sm=640px",
      "screens.md=768px",
      "fontFamily.sans=var(--font-space-grotesk), sans-serif",
      "fontFamily.mono=ui-monospace",
      "colors.brand.background=#F8F4EC",
      "colors.brand.accent=#C2847A",
      "colors.border=#D6CEC1",
      "colors.gray.200=#E7E2D9",
      "colors.plain=#112233",
      "spacing.18=4.5rem",
      "spacing.gutter=12",
      "borderRadius.card=12px",
      "fontSize.hero=3rem",
    ]);
    expect(t.find((x) => x.name === "colors.brand.accent")).toMatchObject({ line: 10, scope: "theme.extend" });
    expect(t.find((x) => x.name === "screens.sm")).toMatchObject({ line: 6, scope: "theme" });
  });
  it("runs nothing: a config that would throw or loop is only text", () => {
    expect(tailwindTokens("process.exit(9); while(true){}; module.exports = { theme: { colors: { a: '#010203' } } }").map((x) => x.value)).toEqual(["#010203"]);
  });
  it("gives nothing for a theme that is not written out, and for junk", () => {
    expect(tailwindTokens("module.exports = { theme: require('./theme') }")).toEqual([]);
    expect(tailwindTokens("export default { theme: { colors: ({ theme }) => ({ a: '#000' }) } }")).toEqual([]);
    expect(tailwindTokens("theme: {{{{")).toEqual([]);
    expect(tailwindTokens("const s = \"theme: { colors: { a: '#fff' } }\";")).toEqual([]);
    expect(tailwindTokens("")).toEqual([]);
  });
  it("stays linear and does not overflow on hostile configs", () => {
    const t0 = Date.now();
    for (const s of [`theme:${"{a:".repeat(300_000)}`, `theme:{colors:${"[".repeat(1_000_000)}`, `theme:{${"a:'1',".repeat(150_000)}}`, "theme:{colors:{a:'" + "x".repeat(1_000_000), "`".repeat(999_999), "/*".repeat(500_000), `theme:{colors:{${"a:f(".repeat(200_000)}`, "theme:".repeat(160_000)]) tailwindTokens(s);
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(tailwindTokens(`theme:{${"a:'1',".repeat(150_000)}}`).length).toBeLessThanOrEqual(TOKEN_LIMITS.tokens);
  });
});

describe("json token files", () => {
  it("reads W3C tokens, style-dictionary tokens and plain nested values", () => {
    expect(jsonTokens(JSON.stringify({ color: { brand: { $value: "#C2847A", $type: "color" }, ink: { value: "#3B3B3B", type: "color" } }, space: { sm: "8px", n: 4 }, $description: "x" }))).toEqual([
      { name: "color.brand", value: "#C2847A", type: "color" },
      { name: "color.ink", value: "#3B3B3B", type: "color" },
      { name: "space.sm", value: "8px" },
      { name: "space.n", value: "4" },
    ]);
  });
  it("splits a composite value into its parts", () => {
    const t = jsonTokens(JSON.stringify({ type: { body: { $type: "typography", $value: { fontFamily: "Space Grotesk", fontSize: "16px" } } } }));
    expect(t).toEqual([{ name: "type.body.fontFamily", value: "Space Grotesk", type: "typography" }, { name: "type.body.fontSize", value: "16px", type: "typography" }]);
  });
  it("refuses a file that looks like credentials, whatever it is called", () => {
    for (const k of ["access_token", "refresh_token", "client_secret", "apiKey", "private_key", "password", "Authorization"]) expect(jsonTokens(JSON.stringify({ color: { a: "#fff" }, auth: { [k]: "abc" } }))).toBe("credentials");
  });
  it("gives nothing for bad json, arrays at the top, and plain words", () => {
    expect(jsonTokens("{nope")).toBe("invalid");
    expect(jsonTokens("[1,2]")).toEqual([]);
    expect(jsonTokens(JSON.stringify({ name: "My app", description: "words here", ok: true, nil: null }))).toEqual([]);
    expect(jsonTokens(JSON.stringify({ ["__proto__"]: { a: "#fff" }, constructor: "1px" })).length).toBe(2);
  });
  it("does not overflow on deep json", () => {
    expect(() => jsonTokens("[".repeat(200_000))).not.toThrow();
    const deep = `${"{\"a\":".repeat(5000)}"#fff"${"}".repeat(5000)}`;
    expect(() => jsonTokens(deep)).not.toThrow();
  });
});

describe("extractTokens: the folder walk", () => {
  it("reads the three kinds in a fixed order (a folder's files, then its folders, by name), with paths inside the folder and a cite for each", () => {
    put("src/app/globals.css", ":root{\n--header-height: 56px;\n--bg: #12181D;\n}");
    put("tailwind.config.ts", "export default { theme: { extend: { colors: { brand: { accent: '#C2847A' } }, fontFamily: { sans: ['Inter'] } } } }");
    put("design/tokens.json", JSON.stringify({ radius: { card: { $value: "12px", $type: "dimension" } } }));
    put("src/other.json", JSON.stringify({ color: "#fff" }));
    put("package.json", JSON.stringify({ name: "x", version: "1.0.0" }));
    const r = extractTokens(root);
    if (!r.ok) throw new Error(r.error);
    expect(r.root).toBe("app");
    expect(r.files).toEqual([
      { path: "tailwind.config.ts", source: "tailwind", tokens: 2 },
      { path: "design/tokens.json", source: "json", tokens: 1 },
      { path: "src/app/globals.css", source: "css", tokens: 2 },
    ]);
    expect(r.tokens.map((t) => [t.name, t.value, t.kind, t.cite])).toEqual([
      ["colors.brand.accent", "#C2847A", "color", "tailwind.config.ts#L1"],
      ["fontFamily.sans", "Inter", "font", "tailwind.config.ts#L1"],
      ["radius.card", "12px", "radius", "design/tokens.json"],
      ["--header-height", "56px", "size", "src/app/globals.css#L2"],
      ["--bg", "#12181D", "color", "src/app/globals.css#L3"],
    ]);
    expect(JSON.stringify(r)).not.toContain(dir);
    expect(extractTokens(root)).toEqual(r);
  });
  it("refuses a hostile folder argument", () => {
    for (const bad of ["../app", `${root}/../app`, "a/../../b", join(root, "nope"), ""]) expect([bad, extractTokens(bad, { cwd: dir }).ok]).toEqual([bad, false]);
    const f = put("file.css", ":root{--a:1}");
    expect(extractTokens(f).ok).toBe(false);
    for (const secret of [".ssh", ".git", ".aws", ".env.d", "credentials"]) {
      mkdirSync(join(dir, secret, "proj"), { recursive: true });
      writeFileSync(join(dir, secret, "proj", "a.css"), ":root{--a:1}");
      writeFileSync(join(dir, secret, "a.css"), ":root{--a:1}");
      expect([secret, extractTokens(join(dir, secret)).ok, extractTokens(join(dir, secret, "proj")).ok]).toEqual([secret, false, false]);
    }
    expect(extractTokens("/etc/ssh").ok).toBe(false);
    expect(extractTokens("a\u0000b").ok).toBe(false);
  });
  it("a folder argument that is a link is read where it really is, and still checked there", () => {
    put("a.css", ":root{--a:1}");
    symlinkSync(root, join(dir, "alias"));
    const r = extractTokens(join(dir, "alias"));
    expect(r.ok && r.root).toBe("app");
    mkdirSync(join(dir, ".ssh"), { recursive: true });
    symlinkSync(join(dir, ".ssh"), join(dir, "innocent"));
    expect(extractTokens(join(dir, "innocent")).ok).toBe(false);
  });
  it("never follows a link, to a file or a folder, inside or outside", () => {
    const outside = join(dir, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.css"), ":root{--stolen: #BADBAD}");
    put("real.css", ":root{--real: 1px}");
    symlinkSync(join(outside, "secret.css"), join(root, "linked.css"));
    symlinkSync(outside, join(root, "linked-dir"));
    symlinkSync(join(root, "real.css"), join(root, "twin.css"));
    symlinkSync("/etc/passwd", join(root, "tokens.json"));
    symlinkSync(root, join(root, "loop"));
    const r = extractTokens(root);
    if (!r.ok) throw new Error(r.error);
    expect(names(r.tokens)).toEqual(["--real"]);
    expect(JSON.stringify(r)).not.toContain("BADBAD");
    expect(r.skipped.filter((s) => s.why === "link").map((s) => s.path).sort()).toEqual(["linked-dir", "linked.css", "loop", "tokens.json", "twin.css"]);
  });
  it("skips secrets by name and never prints what is in them", () => {
    put(".env.css", ":root{--k: SECRET1}");
    put(".env/theme.css", ":root{--k: SECRET2}");
    put("config/credentials.tokens.json", JSON.stringify({ color: { a: "SECRET3" } }));
    put("secrets.json", JSON.stringify({ color: "#5EC4E7" }));
    put("brand/brand.pem.css", ":root{--ok: 2px}");
    put("certs/server.key", "--k: SECRET4");
    put("id_rsa", ":root{--k: SECRET5}");
    put(".git/tokens.json", JSON.stringify({ a: "#5EC4E8" }));
    put("oauth/tokens.json", JSON.stringify({ access_token: "SECRET6", color: "#fff" }));
    put("ok.css", ":root{--api: \"sk-live-abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH\"; --fine: 1px}");
    const r = extractTokens(root);
    if (!r.ok) throw new Error(r.error);
    const all = JSON.stringify(r);
    for (const s of ["SECRET", "5EC4E7", "5EC4E8", "sk-live"]) expect([s, all.includes(s)]).toEqual([s, false]);
    expect(names(r.tokens).sort()).toEqual(["--fine", "--ok"]);
    expect(r.skipped).toContainEqual({ path: "oauth/tokens.json", why: "looks like credentials" });
    expect(r.skipped).toContainEqual({ path: ".env.css", why: "secret name" });
    expect(r.dropped).toBe(1);
  });
  it("skips huge, binary and unreadable files, and says so", () => {
    put("huge.css", `:root{--a:1}${" ".repeat(TOKEN_LIMITS.fileBytes)}`);
    put("bin.css", Buffer.concat([Buffer.from(":root{--b:1}"), Buffer.alloc(10)]));
    put("fine.css", ":root{--c:1}");
    put("big-tokens.json", `{"a":"${"x".repeat(TOKEN_LIMITS.fileBytes)}"}`);
    const r = extractTokens(root);
    if (!r.ok) throw new Error(r.error);
    expect(names(r.tokens)).toEqual(["--c"]);
    expect(r.skipped.map((s) => `${s.path}: ${s.why}`).sort()).toEqual(["big-tokens.json: too big", "bin.css: not text", "huge.css: too big"]);
  });
  it("leaves node_modules, build output and dot folders alone, and stops at its caps", () => {
    for (const d of ["node_modules/x", ".next", "dist", "build", "coverage", ".cache"]) put(`${d}/a.css`, ":root{--no:1}");
    put("deep/" + "d/".repeat(TOKEN_LIMITS.depth + 2) + "a.css", ":root{--too-deep:1}");
    put("src/a.css", ":root{--yes:1}");
    const r = extractTokens(root);
    if (!r.ok) throw new Error(r.error);
    expect(names(r.tokens)).toEqual(["--yes"]);
    expect(r.truncated).toBe(false);
    for (let i = 0; i < 30; i++) put(`many/f${String(i).padStart(2, "0")}.css`, `:root{--m${i}:1}`);
    const capped = extractTokens(root, { maxFiles: 10 });
    expect(capped.ok && capped.files.length).toBe(10);
    expect(capped.ok && capped.truncated).toBe(true);
    expect(capped.ok && capped.files[0]?.path).toBe("many/f00.css");
  });
  it("classes values: colour, font, space, radius, size, shadow", () => {
    put("a.css", ":root{--c1:#fff;--c2:rgb(1 2 3);--c3:oklch(.5 .1 20);--font-body:Inter, sans-serif;--radius-md:8px;--space-4:16px;--shadow-sm:0 1px 2px #0003;--z-modal:300;--header-height:56px;--ease:cubic-bezier(.2,0,0,1)}");
    const r = extractTokens(root);
    expect(r.ok && r.tokens.map((t) => t.kind)).toEqual(["color", "color", "color", "font", "radius", "space", "shadow", "other", "size", "other"]);
  });
});

describe("the command", () => {
  it("prints json, or writes it with --out, and counts on stderr", () => {
    put("a.css", ":root{--a:#fff}");
    const a = run(root);
    expect(a.code).toBe(0);
    expect(JSON.parse(a.out).tokens[0]).toMatchObject({ name: "--a", value: "#fff", kind: "color", source: "css", file: "a.css", line: 1 });
    expect(a.err).toMatch(/1 token from 1 file/);
    const out = join(dir, "tokens.json");
    const b = run(root, "--out", out);
    expect([b.code, b.out]).toEqual([0, ""]);
    expect(readFileSync(out, "utf8")).toBe(a.out);
    expect(run(root, "--out", out).code).toBe(0);
  });
  it("refuses bad arguments and unsafe --out", () => {
    put("a.css", ":root{--a:#fff}");
    expect(run().code).toBe(1);
    expect(run(root, "--nope").code).toBe(1);
    expect(run(root, root).code).toBe(1);
    expect(run(root, "--out").code).toBe(1);
    expect(run("../x").err).toMatch(/\.\./);
    const target = join(dir, "victim.json");
    writeFileSync(target, "keep");
    symlinkSync(target, join(dir, "link.json"));
    expect(run(root, "--out", join(dir, "link.json")).code).toBe(1);
    expect(readFileSync(target, "utf8")).toBe("keep");
    expect(run(root, "--out", dir).code).toBe(1);
    expect(run(root, "--out", join(dir, "tokens.txt")).code).toBe(1);
    expect(run(root, "--out", join(dir, ".env.json")).code).toBe(1);
    expect(run(root, "--out", join(dir, "no-such-dir", "t.json")).code).toBe(1);
    expect(run(root, "--out", `${dir}/x/../t.json`).code).toBe(1);
    expect(run(root, "--out", join(root, "tokens.json")).err).toMatch(/inside the folder/);
    expect(existsSync(join(root, "tokens.json"))).toBe(false);
    expect(run("\u001b[31mred").err).not.toContain("\u001b");
  });
  it("runs as a built file and makes no network call", () => {
    put("a.css", ":root{--a:#fff}");
    const r = spawnSync(process.execPath, [cli, root], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).tokens.length).toBe(1);
    const src = readFileSync(join(dirname(cli), "..", "src", "mock-tokens.ts"), "utf8");
    for (const banned of ["node:http", "node:https", "node:net", "node:child_process", "fetch(", "eval(", "new Function", "import(", "require("]) expect([banned, src.includes(banned)]).toEqual([banned, false]);
  });
});

describe("the worked example (examples/reap-mock)", () => {
  const ex = join(dirname(cli), "..", "examples", "reap-mock");
  const read = (f: string) => readFileSync(join(ex, f), "utf8");
  it("the doc parses clean and holds the mock, inside the mock limits, pending", () => {
    const { doc, errors } = parseDoc(read("doc.md"), "doc.md");
    expect(errors).toEqual([]);
    const m = doc.records.find((r) => r.id === "m-path-v2");
    expect(m?.status).toBe("pending");
    expect(m?.mock?.screens.map((s) => s.id)).toEqual(["profile", "form", "sent", "deposit", "failed", "paid"]);
    expect(m?.mock?.screens.length).toBeLessThanOrEqual(MAX_SCREENS);
    for (const s of m?.mock?.screens ?? []) expect([s.id, Buffer.byteLength(s.html) <= MAX_SCREEN_BYTES]).toEqual([s.id, true]);
    expect(m?.mock?.traces.map((t) => t.id)).toEqual(["t-start", "t-send", "t-pay", "t-fail"]);
    expect(m?.body.trim()).toBe(read("mock-v2.html").trim());
  });
  it("every control in the mock goes somewhere, and nothing asks for the network", () => {
    const body = read("mock-v2.html");
    const controls = body.match(/<(?:button|a)\b[^>]*>/g) ?? [];
    expect(controls.length).toBeGreaterThan(8);
    for (const c of controls) expect([c, /data-(?:go|sends)=/.test(c)]).toEqual([c, true]);
    for (const banned of ["http:", "https:", "//", "url(", "@import", "<script", "<img"]) expect([banned, body.includes(banned)]).toEqual([banned, false]);
  });
  it("every colour in the mock is in the design-tokens summary", () => {
    const summary = read("design-tokens.md").toUpperCase();
    const used = new Set((read("mock-v2.html").match(/#[0-9A-Fa-f]{6}/g) ?? []).map((c) => c.toUpperCase()));
    expect(used.size).toBeGreaterThan(8);
    for (const c of used) expect([c, c === "#000000" || summary.includes(c)]).toEqual([c, true]);
  });
  it("the design claim is pending and backed by code citations that name real token lines", () => {
    const { doc } = parseDoc(read("doc.md"), "doc.md");
    const ev = doc.records.filter((r) => r.type === "evidence" && r.for === "c-mock-look");
    expect(ev.length).toBe(13);
    expect(ev.every((r) => r.status === "pending" && /^tattoo:[^#]+#L\d+-L\d+$/.test(String(r.extra.src ?? r.src ?? "")))).toBe(true);
    const tokens = JSON.parse(read("tokens.json"));
    expect(tokens.generator).toBe("docto mock-tokens");
    expect(tokens.tokens.find((t: { name: string }) => t.name === "colors.brand.accent")).toMatchObject({ value: "#C2847A", kind: "color", cite: "tailwind.config.ts#L29" });
    expect(JSON.stringify(tokens)).not.toContain("/Users/");
  });
});

describe("review round 1", () => {
  const ok = (r: ReturnType<typeof extractTokens>) => { if (!r.ok) throw new Error(r.error); return r; };
  const isBad = (c: number): boolean => c < 0x20 && c !== 0x0a || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
  const BAD = { test: (t: string): boolean => [...t].some((ch) => isBad(ch.codePointAt(0) as number)) };

  it("1: only a design value is kept, from css, tailwind and json alike", () => {
    put("src/app.css", [
      ":root {",
      "  --stripe: sk_live_abcdefghijklmnopqrstuvwx;",
      "  --db: postgres://admin:hunter2@db.example.com:5432/prod;",
      "  --jwtish: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnopqrstuvwxyz0123456789ab;",
      "  --split: AKIAIOSFODNN7EXAMPLE wJalrXUtnFEMI K7MDENG bPxRfiCYEXAMPLEKEY;",
      "  --hex: de ad be ef 00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff 00 11 22 33;",
      "  --dots: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb;",
      "  --word: hunter;",
      "  --gh: ghp_shortish_token_1234567890ab;",
      "  --good: 12px;",
      "}",
    ].join("\n"));
    put("tailwind.config.js", "module.exports = { theme: { extend: { colors: { brand: \"sk_test_4eC39HqLyjWDarjtT1zdp7dc\", pw: \"hunter2-hunter2\", keep: \"#C2847A\", word: \"inherit\" }, fontFamily: { x: [\"Inter\", \"pg://u:p@h\"], y: [\"Space Grotesk\", \"sans-serif\"] } } } }");
    put("tokens/t.json", JSON.stringify({ api: { value: "xoxb-not-design" }, pin: { value: "hunter2" }, radius: { value: "8px" }, google: { value: "AIzaSyA-short" } }));
    const r = ok(extractTokens(root));
    const all = JSON.stringify(r);
    for (const leak of ["sk_live", "hunter", "eyJ", "AKIA", "wJalr", "sk_test", "xoxb", "ghp_", "pg://", "postgres", "de ad", "aaaaaaaa", "AIza"]) expect([leak, all.includes(leak)]).toEqual([leak, false]);
    expect(r.tokens.map((t) => `${t.name}=${t.value}:${t.kind}`)).toEqual(["colors.keep=#C2847A:color", "colors.word=inherit:other", "fontFamily.y=Space Grotesk, sans-serif:font", "--good=12px:other", "radius=8px:radius"]);
    expect(r.dropped).toBe(14);
  });
  it("1: what counts as a design value", () => {
    for (const v of ["#fff", "#C2847AE6", "12px", "-0.025em", "1.5", "100%", "0 1px 2px 0 rgb(0 0 0 / 0.05)", "var(--header-height)", "env(keyboard-inset-height, 0px)", "max(var(--a), var(--b))", "calc( (1px + 2px) * 3 ) !important", "200ms ease-out", "cubic-bezier(.16,1,.3,1)", "oklch(0.6 0.1 30)", "transparent", "1px solid #D6CEC1", "linear-gradient(135deg,#C2847A,#7D9C91)"]) expect([v, designValue(v, false)]).toEqual([v, true]);
    for (const v of ["Inter, sans-serif", "\"Space Grotesk\", ui-sans-serif, system-ui", "var(--font-oswald), sans-serif", "'Helvetica Neue', Arial"]) expect([v, designValue(v, true), designValue(v, false)]).toEqual([v, true, false]);
    for (const v of ["", "hunter2", "url(javascript:alert(1))", "url(a.png)", "x @import url(//evil.example/x.css)", "\"</style><img src=x onerror=alert(1)>\"", "a\\62 c", "https://k3y@sentry.io/1", "user:pass@host", "rgb(1 2 3", "1px)", "{color:red}", "a;b", "{color.brand}", "Bearer abc.def", "pk_live_abc", "glpat-abcdef", "gho_abc", "a\u001b[31mred", "a\u202eb", "a\u2028b", "a\u0085b", "evil(1px)", "`x`", "${x}"]) expect([v, designValue(v, false), designValue(v, true)]).toEqual([v, false, false]);
  });
  it("1: a json file with a token, key, auth or dsn key is credentials", () => {
    for (const k of ["token", "key", "auth", "dsn", "githubToken", "api_key", "sentry-dsn", "credentials"]) expect([k, jsonTokens(JSON.stringify({ a: { [k]: "x" }, color: "#fff" }))]).toEqual([k, "credentials"]);
    expect(jsonTokens(JSON.stringify({ tokens: { monkey: { value: "#fff" } }, keyboard: "1px", author: "2px" }))).toEqual([{ name: "tokens.monkey", value: "#fff" }, { name: "keyboard", value: "1px" }, { name: "author", value: "2px" }]);
  });
  it("2: the home folder, anything above it and the disk root are refused", () => {
    const home = realpathSync(homedir());
    for (const p of [home, dirname(home), "/", homedir()]) expect([p, extractTokens(p).ok]).toEqual([p, false]);
  });
  it("2: a system secret folder met on the way down is not entered", () => {
    if (!existsSync("/private/etc/ssh")) return;
    const r = ok(extractTokens("/private/etc"));
    expect(r.skipped).toContainEqual({ path: "ssh", why: "secret name" });
    expect(r.files.some((f) => f.path.startsWith("ssh/"))).toBe(false);
  });
  it("3: the skill runs the extractor by an absolute path and says never to run the product repo's scripts", () => {
    const skill = readFileSync(join(dirname(cli), "..", "skills", "doctopus-mock", "SKILL.md"), "utf8");
    expect(skill).not.toMatch(/node dist\/mock-tokens\.js/);
    expect(skill).toMatch(/Never run a script, a build or an install from the product repo/);
    expect(skill).toMatch(/never a raw string/);
  });
  it("4: --out replaces only its own earlier output, never another file, never a hard link", () => {
    put("a.css", ":root{--a:#fff}");
    const pkg = join(dir, "package.json");
    writeFileSync(pkg, "{\"name\":\"keep\"}");
    expect(run(root, "--out", pkg).code).toBe(1);
    expect(readFileSync(pkg, "utf8")).toBe("{\"name\":\"keep\"}");
    const junk = join(dir, "notes.json");
    writeFileSync(junk, "not json");
    expect(run(root, "--out", junk).err).toMatch(/not written by this command/);
    expect(readFileSync(junk, "utf8")).toBe("not json");
    const mine = join(dir, "tokens.json");
    expect(run(root, "--out", mine).code).toBe(0);
    expect(run(root, "--out", mine).code).toBe(0);
    linkSync(mine, join(dir, "twin.json"));
    const before = readFileSync(mine, "utf8");
    put("b.css", ":root{--b:#000}");
    expect(run(root, "--out", mine).code).toBe(1);
    expect(run(root, "--out", join(dir, "twin.json")).code).toBe(1);
    expect(readFileSync(mine, "utf8")).toBe(before);
    symlinkSync(join(dir, "nowhere.json"), join(dir, "dangling.json"));
    expect(run(root, "--out", join(dir, "dangling.json")).code).toBe(1);
    expect(existsSync(join(dir, "nowhere.json"))).toBe(false);
  });
  it("5: control, C1, bidi and line-separator characters never reach the output", () => {
    put("a.css", ":root{\n--c1\u009b31m: 1px;\n--v: 2px\u009b2J;\n--bidi: a\u202eb;\n--esc: \"a\u001b]0;pwned\u0007b\";\n--u2028: 3px\u2028;\n--zw\u200b: 4px;\n--fine: 5px;\n}\n.x\u009b\u202e{--scoped: 6px}");
    put("odd\u009bname.css", ":root{--n: 7px}");
    put("tokens/t.json", JSON.stringify({ "k\u202e": { value: "8px" }, ok: { value: "9px" } }));
    const r = run(root);
    expect(r.code).toBe(0);
    expect(BAD.test(r.out)).toBe(false);
    expect(BAD.test(r.err)).toBe(false);
    const j = JSON.parse(r.out);
    expect(j.tokens.map((t: { name: string }) => t.name).sort()).toEqual(["--fine", "--scoped", "ok"]);
    expect(j.skipped.map((x: { why: string }) => x.why)).toContain("odd name");
  });
  it("6: values shaped to break out of a stylesheet are dropped", () => {
    put("a.css", ":root{--js: url(javascript:alert(1));--st: \"</style><img src=x onerror=alert(1)>\";--imp: x @import url(//evil.example/x.css);--bs: a\\62 c;--img: url(data:image/png;base64,AAAA);--ok: 1px}");
    const r = ok(extractTokens(root));
    expect(r.tokens.map((t) => t.name)).toEqual(["--ok"]);
    expect(r.dropped).toBe(5);
  });
  it("7: a file that holds more tokens than the cap says so", () => {
    put("a.css", `:root{${"--a:1px;".repeat(TOKEN_LIMITS.tokens + 5)}}`);
    const r = ok(extractTokens(root));
    expect([r.tokens.length, r.truncated]).toEqual([TOKEN_LIMITS.tokens, true]);
    rmSync(join(root, "a.css"));
    put("tokens/t.json", JSON.stringify(Object.fromEntries(Array.from({ length: TOKEN_LIMITS.tokens + 5 }, (_, i) => [`k${i}`, "1px"]))));
    expect(ok(extractTokens(root)).truncated).toBe(true);
    rmSync(join(root, "tokens"), { recursive: true });
    put("tailwind.config.js", `module.exports={theme:{spacing:{${Array.from({ length: TOKEN_LIMITS.tokens + 5 }, (_, i) => `k${i}:'1px'`).join(",")}}}}`);
    expect(ok(extractTokens(root)).truncated).toBe(true);
    rmSync(join(root, "tailwind.config.js"));
    put("a.css", ":root{--a:1px}");
    expect(ok(extractTokens(root)).truncated).toBe(false);
  });
  it("8: an unclosed bracket does not turn the rest of the file into a token", () => {
    put("a.css", ":root{--a: rgb(1 2 3;\n--b: 2px}\n.x{--c:1px}\n.y{color:red}");
    const r = ok(extractTokens(root));
    for (const t of r.tokens) expect([t.name, /[{};]/.test(t.value)]).toEqual([t.name, false]);
    expect(r.tokens.map((t) => t.name)).toEqual([]);
    expect(r.dropped).toBe(1);
  });
  it("9: the example's contrast table covers edges and focus, and the risk names them", () => {
    const ex = join(dirname(cli), "..", "examples", "reap-mock");
    const summary = readFileSync(join(ex, "design-tokens.md"), "utf8");
    for (const row of ["Focus ring", "Input and card border", "Required star", "1.42", "1.25", "3.03"]) expect([row, summary.includes(row)]).toEqual([row, true]);
    const { doc } = parseDoc(readFileSync(join(ex, "doc.md"), "utf8"), "doc.md");
    const risk = doc.records.find((x) => x.id === "risk-journey-1");
    expect(risk?.status).toBe("pending");
    for (const n of ["1.42", "3.03", "focus"]) expect([n, risk?.body.includes(n)]).toEqual([n, true]);
    expect(readFileSync(join(ex, "mock-v2.html"), "utf8")).not.toMatch(/outline:2px solid #C2847A/);
  });
  it("10: a hard link into the folder is not read", () => {
    const outside = join(dir, "o.css");
    writeFileSync(outside, ":root{--leak: 99px;}");
    put("src/a.css", ":root{--ok: 1px}");
    put("secrets/x.css", ":root{--s: 2px}");
    linkSync(outside, join(root, "src", "hard.css"));
    const r = ok(extractTokens(root));
    expect(r.tokens.map((t) => t.name)).toEqual(["--ok"]);
    expect(r.skipped).toContainEqual({ path: "src/hard.css", why: "hard link" });
    expect(r.skipped).toContainEqual({ path: "secrets", why: "secret name" });
    expect(JSON.stringify(r)).not.toContain("99px");
  });
});
