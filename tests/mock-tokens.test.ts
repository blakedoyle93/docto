// Design-token extractor (`node dist/mock-tokens.js <dir>`): what it reads (CSS custom properties, a tailwind theme,
// JSON token files), what it refuses (hostile paths, links, secrets, huge files) and that odd input never hangs it.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
vi.setConfig({ testTimeout: 30_000 });
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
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
  it("1: a json file with an auth, dsn or paired token or key name is credentials", () => {
    for (const k of ["auth", "dsn", "githubToken", "api_key", "sentry-dsn", "credentials"]) expect([k, jsonTokens(JSON.stringify({ a: { [k]: "x" }, color: "#fff" }))]).toEqual([k, "credentials"]);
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

describe("review round 2", () => {
  const ok = (r: ReturnType<typeof extractTokens>) => { if (!r.ok) throw new Error(r.error); return r; };
  const caseBlind = (): boolean => existsSync(root.toUpperCase());

  it("1: a Tokens Studio or Figma export is a token file, not credentials", () => {
    const studio = { $metadata: { tokenSetOrder: ["global", "light"], accessToken: "not looked at" }, $themes: [{ selectedTokenSets: { global: "enabled" } }], global: { primary: { value: "#ff0000", type: "color" }, space: { md: { value: "16px", type: "spacing" } } } };
    expect(jsonTokens(JSON.stringify(studio))).toEqual([{ name: "global.primary", value: "#ff0000", type: "color" }, { name: "global.space.md", value: "16px", type: "spacing" }]);
    put("tokens/tokens.json", JSON.stringify(studio));
    expect(ok(extractTokens(root)).tokens.map((t) => t.name)).toEqual(["global.primary", "global.space.md"]);
    expect(jsonTokens(JSON.stringify({ focus: { session: { $value: "2px", $type: "dimension" }, "key-color": { value: "#00f", type: "color" }, token: { $value: "1px" }, key: "4px", tokenSetOrder: ["a"], selectedTokenSets: "x" } }))).toEqual([{ name: "focus.session", value: "2px", type: "dimension" }, { name: "focus.key-color", value: "#00f", type: "color" }, { name: "focus.token", value: "1px" }, { name: "focus.key", value: "4px" }]);
  });
  it("1: a login key over a string that is not a design value still refuses the file", () => {
    for (const k of ["accessToken", "access_token", "auth-token", "refreshToken", "apiKey", "api_key", "client_secret", "secretKey", "privateKey", "password", "dsn", "sentry-dsn", "authorization", "credentials", "githubToken"]) expect([k, jsonTokens(JSON.stringify({ a: { [k]: "abc-123-def" }, color: "#fff" }))]).toEqual([k, "credentials"]);
    for (const k of ["token", "key", "session", "tokens", "keyboard", "monkey", "author"]) expect([k, jsonTokens(JSON.stringify({ a: { [k]: "abc-123-def" }, color: "#fff" }))]).toEqual([k, [{ name: "color", value: "#fff" }]]);
  });
  it("2: another spelling of the home folder is still the home folder", () => {
    if (!caseBlind()) return;
    const home = join(dir, "fakehome");
    mkdirSync(join(home, "proj"), { recursive: true });
    writeFileSync(join(home, "top.css"), ":root{--top: 1px}");
    writeFileSync(join(home, "proj", "a.css"), ":root{--a: 1px}");
    const old = process.env.HOME;
    process.env.HOME = home;
    try {
      for (const p of [home, join(dir, "FAKEHOME"), join(dir, "FakeHome"), dir, dir.toUpperCase()]) expect([p, extractTokens(p).ok]).toEqual([p, false]);
      expect(ok(extractTokens(join(dir, "FAKEHOME", "PROJ"))).root).toBe("proj");
    } finally { if (old === undefined) delete process.env.HOME; else process.env.HOME = old; }
  });
  it("2: --out under another spelling of the folder being read is still inside it", () => {
    if (!caseBlind()) return;
    put("a.css", ":root{--a:#fff}");
    mkdirSync(join(root, "sub"));
    for (const o of [join(dir, "APP", "t.json"), join(dir, "App", "SUB", "t.json"), join(dir.toUpperCase(), "APP", "t.json")]) expect([o, run(root, "--out", o).err.includes("inside the folder")]).toEqual([o, true]);
    expect(existsSync(join(root, "t.json")) || existsSync(join(root, "sub", "t.json"))).toBe(false);
    expect(ok(extractTokens(root.toUpperCase())).root).toBe("app");
  });
  it("3: the common formats are kept: shadcn, tailwind 4, unicode family names, an animation", () => {
    put("tailwind.config.ts", "export default { theme: { extend: { colors: { border: \"hsl(var(--border))\", background: \"hsl(var(--background))\", primary: { DEFAULT: \"hsl(var(--primary) / <alpha-value>)\", foreground: \"rgb(var(--primary-fg) / <alpha-value>)\" } }, borderRadius: { lg: \"var(--radius)\", md: \"calc(var(--radius) - 2px)\" }, fontFamily: { sans: [\"var(--font-sans)\", \"Hiragino Sans\", \"メイリオ\", \"sans-serif\"] } } } };");
    put("app/globals.css", "@layer base {\n:root {\n--background: 0 0% 100%;\n--foreground: 222.2 84% 4.9%;\n--primary: 222.2 47.4% 11.2%;\n--ring: 222.2 84% 4.9%;\n--radius: 0.5rem;\n}\n.dark { --background: 222.2 84% 4.9%; }\n}");
    const a = ok(extractTokens(root));
    expect([a.tokens.length, a.dropped]).toEqual([13, 0]);
    rmSync(join(root, "tailwind.config.ts")); rmSync(join(root, "app"), { recursive: true });
    put("src/app.css", "@import \"tailwindcss\";\n@theme {\n--color-primary: oklch(0.6 0.2 250);\n--font-sans: \"Inter\", ui-sans-serif, sans-serif;\n--font-display: \"Söhne\", sans-serif;\n--animate-spin: spin 1s linear infinite;\n--breakpoint-3xl: 120rem;\n--ease-fluid: cubic-bezier(0.3, 0, 0, 1);\n}\n@theme inline { --color-background: var(--background); }\n:root { --background: oklch(1 0 0); --radius: 0.625rem; }");
    const b = ok(extractTokens(root));
    expect([b.tokens.length, b.dropped]).toEqual([9, 0]);
    for (const v of ["Asian Serif", "\"Söhne\", sans-serif", "'Font Awesome 6 Free'", "\"Inter var\", ui-sans-serif, system-ui", "Hiragino Sans, メイリオ, sans-serif", "Source Sans 3, serif"]) expect([v, designValue(v, true)]).toEqual([v, true]);
    for (const v of ["hsl(var(--primary) / <alpha-value>)", "spin 1s linear infinite", "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite", "0 0% 100%", "16 / 9", "calc(1 / 0.75)", "color-mix(in oklab, var(--a) 50%, transparent)", "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)"]) expect([v, designValue(v, false)]).toEqual([v, true]);
    for (const v of ["hsl(var(--primary) / <script>)", "a <alpha-value> <b>", "hunter", "spin hunter 1s", "hunter linear"]) expect([v, designValue(v, false)]).toEqual([v, false]);
  });
  it("4: every word inside a function is checked, and a font list is families only", () => {
    for (const v of ["#0123456789abcdef0123456789abcdef", "#12345", "rgb(#0123456789abcdef0123456789abcdef)", "var(--sk_live_abc)", "var(--xsk_live_abcdef)", "calc(hunter2Password + 1px)", "rgb(postgres pass Sup3rS3cretPassw0rd)", "hsl(0 0% 0% / sk_live_x)", "hsl(0 0% 0% / xsk_live_51HabcdefABCDEFghij)", "env(AKIAIOSFODNN7EXAMPL)", "env(zAKIAIOSFODNN7EXAMPLEzz)", "attr(data-x)", "1e400px", "var(hunter)", "var(--a, hunter)", "rgb(1 2 3) hunter(1)", "((((((((((", "var(", "calc((1px + hunter) * 2)"]) expect([v, designValue(v, false), designValue(v, true)]).toEqual([v, false, false]);
    for (const v of ["var(--a, 12px)", "calc((1px + 2px) * 3)", "var(--a) var(--b)", "max(var(--safe-area-bottom), var(--keyboard-height))", "env(safe-area-inset-bottom, 0px)", "rgb(0 0 0 / 0.05)"]) expect([v, designValue(v, false)]).toEqual([v, true]);
    for (const v of ["Sup3rS3cret, hunter, two", "one two three four five", `${"a".repeat(25)}, serif`, Array.from({ length: 13 }, () => "Inter").join(", "), "Inter; serif", "Inter, AKIAIOSFODNN7EXAMPLE", "sk_live_abc, serif", "\"sk_live_abc\"", "Bearer abcdef"]) expect([v, designValue(v, true)]).toEqual([v, false]);
  });
  it("5: a token name that is a key is dropped with its value", () => {
    put("a.css", ":root{--sk_live_51Habc_DEFghiJKLmno: red; --ghp_abcdefghijABCDEFGHIJ0123456789: 1px; --x: calc(ghp_secretABC123 + 1px); --AKIAIOSFODNN7EXAMPLE: 2px; --fine: 3px; --asia-pacific-width: 4px; --skeleton: 5px}");
    put("tokens/t.json", JSON.stringify({ xoxb_123: { value: "1px" }, pk_test_abc: "2px", ok: "3px" }));
    const r = ok(extractTokens(root));
    expect(r.tokens.map((t) => t.name)).toEqual(["--fine", "--asia-pacific-width", "--skeleton", "ok"]);
    expect(r.dropped).toBe(6);
  });
  it("6: --out replaces its own file in one step, keeps its mode, leaves nothing behind, and stops if the file changed", () => {
    put("a.css", ":root{--a:#fff}");
    const mine = join(dir, "tokens.json");
    expect(run(root, "--out", mine).code).toBe(0);
    chmodSync(mine, 0o600);
    const ino = statSync(mine).ino;
    put("b.css", ":root{--b:#000}");
    expect(run(root, "--out", mine).code).toBe(0);
    expect(JSON.parse(readFileSync(mine, "utf8")).tokens.length).toBe(2);
    expect(statSync(mine).mode & 0o777).toBe(0o600);
    expect(statSync(mine).ino).not.toBe(ino);
    expect(readdirSync(dir).sort()).toEqual(["app", "tokens.json"]);
    // The file is swapped for somebody else's between the check and the write: nothing is replaced.
    let err = "";
    const code = mockTokensCmd([root, "--out", mine], () => {}, (s) => (err += s), dir, { beforeReplace: () => { rmSync(mine); writeFileSync(mine, "theirs"); } });
    expect([code, readFileSync(mine, "utf8")]).toEqual([1, "theirs"]);
    expect(err).toMatch(/changed/);
    expect(readdirSync(dir).sort()).toEqual(["app", "tokens.json"]);
    // A new file that appears between the check and the write is not overwritten either.
    const fresh = join(dir, "new.json");
    expect(mockTokensCmd([root, "--out", fresh], () => {}, () => {}, dir, { beforeReplace: () => writeFileSync(fresh, "theirs") })).toBe(1);
    expect(readFileSync(fresh, "utf8")).toBe("theirs");
    expect(readdirSync(dir).sort()).toEqual(["app", "new.json", "tokens.json"]);
  });
  it("7: a colour by name stays a colour when its value points at one", () => {
    put("tailwind.config.js", "module.exports={theme:{colors:{a:'var(--brand)',b:'hsl(var(--border))',c:'222.2 84% 4.9%',d:'inherit',e:'12px',f:'hsl(var(--primary) / <alpha-value>)'}}}");
    put("a.css", ":root{--background: 0 0% 100%; --color-background: var(--background); --brand-colour: var(--x); --gap: var(--y); --ring: 222.2 84% 4.9%; --ratio: 16 9 1}");
    const r = ok(extractTokens(root));
    expect(r.tokens.map((t) => `${t.name}:${t.kind}`)).toEqual(["--background:color", "--color-background:color", "--brand-colour:color", "--gap:space", "--ring:color", "--ratio:other", "colors.a:color", "colors.b:color", "colors.c:color", "colors.d:other", "colors.e:other", "colors.f:color"]);
  });
  it("the skill and the plan say what the filter cannot know", () => {
    const base = join(dirname(cli), "..");
    expect(readFileSync(join(base, "skills", "doctopus-mock", "SKILL.md"), "utf8")).toMatch(/a font name is not checked against a list/);
    expect(readFileSync(join(base, "docs", "PLAN.md"), "utf8")).toMatch(/font family .* not checked against a list/);
  });
});

describe("review round 3", () => {
  const ok = (r: ReturnType<typeof extractTokens>) => { if (!r.ok) throw new Error(r.error); return r; };

  it("1: a size, weight or line height under a font name is a number, from every source", () => {
    put("tailwind.config.js", "module.exports = { theme: { extend: { fontSize: { sm: ['0.875rem', { lineHeight: '1.25rem' }], base: '1rem' }, lineHeight: { tight: '1.25' }, letterSpacing: { wide: '0.025em' }, fontWeight: { bold: '700' }, fontFamily: { sans: ['-apple-system', 'BlinkMacSystemFont', 'Inter', 'sans-serif'] } } } }");
    put("app.css", ":root { --font-size-sm: 0.875rem; --font-weight-bold: 700; --line-height-body: 1.5; --font-body: Inter, sans-serif; --text-sm: 0.875rem; --font-system: -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif; }\n@font-face{font-family: Inter}");
    put("tokens/typo.json", JSON.stringify({ body: { $type: "typography", $value: { fontFamily: "Inter", fontSize: "16px", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0px" } }, size: { sm: { $type: "fontSize", $value: "14px" } }, lh: { value: "24px", type: "lineHeights" }, fam: { $type: "fontFamily", $value: "Helvetica Neue" } }));
    const r = ok(extractTokens(root));
    expect(r.dropped).toBe(0);
    expect(r.tokens.map((t) => `${t.name}=${t.value}`)).toEqual([
      "--font-size-sm=0.875rem", "--font-weight-bold=700", "--line-height-body=1.5", "--font-body=Inter, sans-serif", "--text-sm=0.875rem", "--font-system=-apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif", "@font-face=Inter",
      "fontSize.sm=0.875rem", "fontSize.base=1rem", "lineHeight.tight=1.25", "letterSpacing.wide=0.025em", "fontWeight.bold=700", "fontFamily.sans=-apple-system, BlinkMacSystemFont, Inter, sans-serif",
      "body.fontFamily=Inter", "body.fontSize=16px", "body.fontWeight=400", "body.lineHeight=1.5", "body.letterSpacing=0px", "size.sm=14px", "lh=24px", "fam=Helvetica Neue",
    ]);
    for (const v of ["0.875rem", "700", "1.5", "normal", "var(--x)"]) expect([v, designValue(v, true)]).toEqual([v, true]);
  });
  it("1: words are a family only where the name says family or font, never under a size, weight or height", () => {
    put("tailwind.config.js", "module.exports = { theme: { fontSize: { a: 'Secret Words' }, lineHeight: { b: 'Hunter' }, fontWeight: { c: 'Open Sesame' }, letterSpacing: { d: 'Words Here' }, fontFamily: { e: 'Inter' } } }");
    put("app.css", ":root{--font-size-x: Secret Words; --font-weight-x: Hunter; --line-height-x: Words; --text-x: Words Here; --font-x: Inter}");
    put("tokens/t.json", JSON.stringify({ a: { $type: "fontSize", $value: "Secret Words" }, b: { $type: "typography", $value: { fontSize: "Words", fontFamily: "Inter" } } }));
    expect(ok(extractTokens(root)).tokens.map((t) => t.name)).toEqual(["--font-x", "fontFamily.e", "b.fontFamily"]);
  });
  it("2: nothing under a key that names a login is a token, and a scalar there refuses the file", () => {
    for (const v of [{ password: "12345678" }, { password: 12345678 }, { client_id: "abc", client_secret: "1234567890" }, { secret: "spin 1s" }, { password: "12px" }, { a: { b: [{ c: { API_KEY: 99 } }] } }, { accessToken: "1.5" }]) expect([JSON.stringify(v), jsonTokens(JSON.stringify({ ...v, color: "#fff" }))]).toEqual([JSON.stringify(v), "credentials"]);
    for (const v of [{ password: "#deadbeef" }, { apiKey: "#fff" }, { secret: "{color.brand}" }, { password: { field: { border: { $value: "2px" } } } }, { auth: { bg: { value: "#0af", type: "color" } } }]) expect([JSON.stringify(v), jsonTokens(JSON.stringify({ ...v, color: "#fff" }))]).toEqual([JSON.stringify(v), [{ name: "color", value: "#fff" }]]);
    put("tokens/t.json", JSON.stringify({ password: "#deadbeef", ok: "1px" }));
    const r = extractTokens(root);
    expect(r.ok && r.tokens.map((t) => t.name)).toEqual(["ok"]);
    expect(JSON.stringify(r)).not.toContain("deadbeef");
  });
  it("3: an object of logins under a login word refuses the file; real token sets under such a word do not", () => {
    for (const v of [{ auth: { user: "bob", pass: "hunter2" } }, { auth: { username: "bob", password: "Tr0ub4dor" } }, { font: { auth: { pass: "hunter" } } }, { pass: "hunter2" }, { passphrase: "correct horse" }, { db: { credentials: { host: "db1", port: 5432 } } }, { jwt: "abc" }]) expect([JSON.stringify(v), jsonTokens(JSON.stringify(v))]).toEqual([JSON.stringify(v), "credentials"]);
    const studio = { global: { colors: { primary: { value: "#0af", type: "color" } }, auth: { bg: { value: "{colors.primary}", type: "color", description: "Sign-in page" } } }, $themes: [{ id: "x", name: "Light", selectedTokenSets: { global: "enabled" }, $figmaStyleReferences: { a: "S:abc" } }], $metadata: { tokenSetOrder: ["global"] } };
    expect(jsonTokens(JSON.stringify(studio))).toEqual([{ name: "global.colors.primary", value: "#0af", type: "color" }]);
    expect(jsonTokens(JSON.stringify({ color: { $type: "color", brand: { $value: "#0af", $description: "Primary" } }, "password-field": { border: { $value: "{color.brand}" } } }))).toEqual([{ name: "color.brand", value: "#0af" }]);
    expect(jsonTokens(JSON.stringify({ color: { base: { red: { value: "#f00", comment: "Used on auth error" } } } }))).toEqual([{ name: "color.base.red", value: "#f00" }]);
  });
  it("4: a link that cannot be made says why, or falls back to an exclusive create", () => {
    put("a.css", ":root{--a:#fff}");
    const fail = (code: string) => () => { throw Object.assign(new Error(code), { code }); };
    const cmd = (out: string, hooks: Parameters<typeof mockTokensCmd>[4]) => { let err = ""; const code = mockTokensCmd([root, "--out", out], () => {}, (s) => (err += s), dir, hooks); return { code, err }; };
    const a = join(dir, "a.json");
    const noLinks = cmd(a, { link: fail("EPERM") });
    expect(noLinks.code).toBe(0);
    expect(JSON.parse(readFileSync(a, "utf8")).tokens.length).toBe(1);
    expect(statSync(a).nlink).toBe(1);
    expect(cmd(join(dir, "b.json"), { link: fail("ENOTSUP") }).code).toBe(0);
    const io = cmd(join(dir, "c.json"), { link: fail("EIO") });
    expect([io.code, /EIO/.test(io.err), /appeared/.test(io.err), existsSync(join(dir, "c.json"))]).toEqual([1, true, false, false]);
    const there = cmd(join(dir, "d.json"), { link: fail("EEXIST") });
    expect([there.code, /appeared/.test(there.err)]).toEqual([1, true]);
    // The fallback is exclusive too: a file that appears is not overwritten.
    const e = join(dir, "e.json");
    const raced = cmd(e, { link: fail("EPERM"), beforeReplace: () => writeFileSync(e, "theirs") });
    expect([raced.code, readFileSync(e, "utf8")]).toEqual([1, "theirs"]);
    expect(readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    // The temp name cannot be removed after the link: the output stands, and the leftover is named.
    const f = join(dir, "f.json");
    const stuck = cmd(f, { unlink: fail("EACCES") });
    expect(stuck.code).toBe(0);
    expect(stuck.err).toMatch(/could not remove the temporary file \.f\.json\.[0-9a-f.]+\.tmp/);
    expect(existsSync(f)).toBe(true);
    linkSync(a, join(dir, "twin.json"));
    expect(cmd(a, {}).err).toMatch(/a\.json has a second name/);
  });
  it("5: relative colour syntax is a colour", () => {
    for (const v of ["oklch(from var(--a) l c h)", "rgb(from var(--brand) r g b / 50%)", "hsl(from #C2847A h s calc(l - 10))", "oklch(from var(--a) l c h / alpha)", "color-mix(in oklch, oklch(from var(--a) calc(l * 0.9) c h), white)"]) expect([v, designValue(v, false)]).toEqual([v, true]);
    for (const v of ["oklch(l c h)", "calc(l + 1px)", "oklch(from var(--a) l c hunter)", "var(--a, l)", "l c h", "rgb(r g b)"]) expect([v, designValue(v, false)]).toEqual([v, false]);
  });
  it("6: the system font names are families", () => {
    for (const v of ["-apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif", "-apple-system", "BlinkMacSystemFont"]) expect([v, designValue(v, true)]).toEqual([v, true]);
    expect(designValue("-apple-system", false)).toBe(false);
  });
  it("7: the skill says to read the skipped list and ask, not to read those folders by hand", () => {
    expect(readFileSync(join(dirname(cli), "..", "skills", "doctopus-mock", "SKILL.md"), "utf8")).toMatch(/Read the `skipped` list.*secrets, secret, private, certs or keys.*ask the person/);
  });
  it("8: cookie is a login word only beside session, token, secret, value or jar", () => {
    expect(jsonTokens(JSON.stringify({ cookie: { banner: { bg: { value: "#fff" } } }, cookieConsentText: "We use cookies" }))).toEqual([{ name: "cookie.banner.bg", value: "#fff" }]);
    for (const k of ["sessionCookie", "cookie_value", "cookieSecret", "cookie-jar", "cookieToken"]) expect([k, jsonTokens(JSON.stringify({ [k]: "abc" }))]).toEqual([k, "credentials"]);
  });
  it("9: docto mock-tokens is registered: help lists it, a run on a fixture prints tokens, refusals exit 1 with plain messages", () => {
    const docto = join(dirname(cli), "cli.js");
    const run = (cwd: string, ...a: string[]) => spawnSync(process.execPath, [docto, ...a], { encoding: "utf8", cwd });
    const work = mkdtempSync(join(tmpdir(), "docto-mt-cli-"));
    const repo = join(work, "repo");
    mkdirSync(repo);
    writeFileSync(join(repo, "a.css"), ":root { --brand: #C2847A; }\n");
    try {
      const h = run(work, "mock-tokens", "--help");
      expect([h.status, h.stderr]).toEqual([0, ""]);
      expect(h.stdout).toContain("docto mock-tokens <repo-or-folder> [--out file.json]");
      expect(run(work, "--help").stdout).toContain("mock-tokens");
      const ok = run(work, "mock-tokens", repo);
      expect(ok.status).toBe(0);
      expect(JSON.parse(ok.stdout).tokens[0]).toMatchObject({ name: "--brand", value: "#C2847A" });
      expect(run(work, "mock-tokens", repo, "--out", join(work, "t.json")).status).toBe(0);
      expect(JSON.parse(readFileSync(join(work, "t.json"), "utf8")).tokens.length).toBe(1);
      for (const args of [[], [repo, "--bogus"], [repo, "--out"], [join(work, "missing")], [repo, "--out", join(repo, "t.json")], [homedir()]]) {
        const r = run(work, "mock-tokens", ...args);
        expect([args.join(" "), r.status]).toEqual([args.join(" "), 1]);
        expect(r.stdout).toBe("");
        expect(r.stderr).not.toMatch(/at .*\.(js|ts):\d+|Error:/);
        expect(r.stderr.length).toBeGreaterThan(0);
      }
      expect(existsSync(join(repo, "t.json"))).toBe(false);
    } finally { rmSync(work, { recursive: true, force: true }); }
  });
});

describe("login-style keys: pin, otp, salt, seed, nonce, signature, pwd, passcode", () => {
  const withColor = (v: object) => jsonTokens(JSON.stringify({ ...v, color: "#fff" }));
  it("a plain scalar that is not a design value under one of these keys refuses the file", () => {
    for (const v of [{ pin: "4821" }, { pin: 4821 }, { userPin: "0042" }, { otp: "123456" }, { otp: 123456 }, { pwd: "hunter2" }, { passcode: "9911" }, { salt: "x7Qp9" }, { seed: "abc123" }, { seed: 42 }, { nonce: "k3j4h5" }, { signature: "MEUCIQ" }, { a: { b: { pin: "4821" } } }, { pin: ["1", "2"] }])
      expect([JSON.stringify(v), withColor(v)]).toEqual([JSON.stringify(v), "credentials"]);
  });
  it("a design token named pin keeps working, in the file and in its tokens", () => {
    expect(withColor({ pin: "24px" })).toEqual([{ name: "pin", value: "24px" }, { name: "color", value: "#fff" }]);
    expect(withColor({ pin: "#e0245e" })).toEqual([{ name: "pin", value: "#e0245e" }, { name: "color", value: "#fff" }]);
    expect(withColor({ "pin-size": 24 })).toEqual([{ name: "pin-size", value: "24" }, { name: "color", value: "#fff" }]);
    expect(withColor({ icon: { pin: { size: { $value: "24px", $type: "dimension" } } } })).toEqual([{ name: "icon.pin.size", value: "24px", type: "dimension" }, { name: "color", value: "#fff" }]);
    expect(withColor({ pin: { size: { value: "24px", type: "sizing" } } })).toEqual([{ name: "pin.size", value: "24px", type: "sizing" }, { name: "color", value: "#fff" }]);
    put("app.css", ":root{--pin-size: 24px}");
    const r = extractTokens(root);
    expect(r.ok && r.tokens.map((t) => t.name)).toEqual(["--pin-size"]);
  });
  it("a file with a login-style pin is skipped by the extractor and none of its values leak", () => {
    put("tokens/t.json", JSON.stringify({ color: { a: "#fff" }, pin: "4821" }));
    const r = extractTokens(root);
    expect(JSON.stringify(r)).not.toContain("4821");
    expect(r.ok && r.skipped).toContainEqual({ path: "tokens/t.json", why: "looks like credentials" });
  });
});
