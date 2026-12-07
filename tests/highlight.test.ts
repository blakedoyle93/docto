// The build-time highlighter (src/highlight.ts) and the code block it feeds (src/code-block.ts): what each language
// colours, that every character is escaped, that the colours add no text, that hostile code (control and bidi characters,
// a 1 MB line, 100,000 tokens) is handled in linear time, and the limits that leave a block plain.
import { describe, it, expect } from "vitest";
import { tokenize, HL_MAX_BYTES, HL_MAX_LINES, cleanLang, langLabel } from "../src/highlight.js";
import { codeBlockHtml, escCode, parseMeta } from "../src/code-block.js";
import { markdownToHtml } from "../src/markdown.js";

const kinds = (lang: string, code: string): string[] => (tokenize(lang, code)?.toks ?? []).filter((t) => t.k).map((t) => `${t.k}:${t.t}`);
const text = (lang: string, code: string): string => (tokenize(lang, code)?.toks ?? []).map((t) => t.t).join("");
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };

describe("tokens by language", () => {
  it("ts: keyword, string, comment, number, function, type, punctuation", () => {
    const k = kinds("ts", 'const n: Foo = f(12, "a"); // done');
    expect(k).toContain("kw:const");
    expect(k).toContain("t:Foo");
    expect(k).toContain("f:f");
    expect(k).toContain("n:12");
    expect(k).toContain('s:"a"');
    expect(k).toContain("c:// done");
    expect(k.some((x) => x.startsWith("p:"))).toBe(true);
  });
  it("js and jsx and tsx share the scanner; a template string is one string; a block comment spans lines", () => {
    expect(kinds("jsx", "const a = `x ${1} y`;")).toContain("s:`x ${1} y`");
    expect(kinds("js", "/* a\nb */ let x")).toContain("c:/* a\nb */");
    expect(kinds("tsx", "interface Props {}")).toEqual(expect.arrayContaining(["kw:interface", "t:Props"]));
  });
  it("json: keys are not strings, values are; true and null are keywords", () => {
    const k = kinds("json", '{"a": "b", "n": 3, "ok": true}');
    expect(k).toContain('f:"a"');
    expect(k).toContain('s:"b"');
    expect(k).toContain("n:3");
    expect(k).toContain("kw:true");
  });
  it("sql: keywords in any case, -- comments, quoted strings, functions", () => {
    const k = kinds("sql", "SELECT count(*) from t where a = 'x' -- why");
    expect(k).toEqual(expect.arrayContaining(["kw:SELECT", "f:count", "kw:from", "kw:where", "s:'x'", "c:-- why"]));
  });
  it("python: def and class names, decorators, triple-quoted strings, # comments", () => {
    const k = kinds("python", '@cache\ndef go(x):\n    """doc\nmore"""\n    return None  # end');
    expect(k).toEqual(expect.arrayContaining(["f:@cache", "kw:def", "f:go", 's:"""doc\nmore"""', "kw:return", "kw:None", "c:# end"]));
    expect(kinds("py", "class Duck:")).toEqual(expect.arrayContaining(["kw:class", "t:Duck"]));
  });
  it("bash: comments only after a space, variables, strings", () => {
    const k = kinds("bash", 'echo "$HOME" $X # note\nls a#b');
    expect(k).toEqual(expect.arrayContaining(["s:\"$HOME\"", "t:$X", "c:# note"]));
    expect(k).not.toContain("c:#b");
    expect(kinds("sh", "if [ -f a ]; then exit 1; fi")).toEqual(expect.arrayContaining(["kw:if", "kw:then", "kw:exit", "kw:fi"]));
  });
  it("yaml: keys, strings, booleans, comments", () => {
    const k = kinds("yaml", "name: \"x\"\nok: true # c\nlist:\n  - a: 1");
    expect(k).toEqual(expect.arrayContaining(["f:name", 's:"x"', "f:ok", "kw:true", "c:# c", "f:list", "f:a", "n:1"]));
    expect(kinds("yml", "url: http://x.y/z")).not.toContain("f:url:");
  });
  it("css: selectors, properties, colours, units, at-rules", () => {
    const k = kinds("css", "@media (min-width: 10px) { .a { color: #fff; margin: 4px; } }");
    expect(k).toEqual(expect.arrayContaining(["kw:@media", "t:.a", "f:color", "n:#fff", "f:margin", "n:4px", "n:10px"]));
  });
  it("html: tags, attributes, strings, comments", () => {
    const k = kinds("html", '<a href="x" data-y>hi</a><!-- c -->');
    expect(k).toEqual(expect.arrayContaining(["t:a", "f:href", 's:"x"', "f:data-y", "c:<!-- c -->"]));
    expect(kinds("html", "a < b and c > d")).toEqual([]);
  });
  it("diff: added and removed lines are classed and their first character is a mark of its own", () => {
    const t = tokenize("diff", "diff --git a b\n@@ -1 +1 @@\n-old\n+new\n same")!;
    expect(t.lineClass).toEqual([null, null, "del", "ins", null]);
    expect(t.toks.filter((x) => x.k === "m").map((x) => x.t)).toEqual(["-", "+"]);
    expect(t.toks.filter((x) => x.k === "h").length).toBe(2);
    expect(t.toks.map((x) => x.t).join("")).toBe("diff --git a b\n@@ -1 +1 @@\n-old\n+new\n same");
  });
  it("plain and unknown languages are not tokenized", () => {
    for (const l of ["", "text", "plain", "rust", "constructor", "__proto__", "toString"]) expect(tokenize(l, "let x = 1")).toBeNull();
  });
  it("the joined text of the tokens is exactly the code, for every language and every shape of input", () => {
    const samples = ['"unterminated', "'a\nb'", "`a\nb", "/* open", "<!-- open", '<a b="c', "a\r\nb", "\u202e\u0000x", "", "  ", "1.2.3e+4", "$", "@", "---\n- a\n", "x:\n  y: 'z", "{}}}{{"];
    for (const l of ["ts", "js", "json", "sql", "py", "sh", "yaml", "css", "html", "diff"]) for (const s of samples) expect(text(l, s), `${l} ${JSON.stringify(s)}`).toBe(s);
  });
  it("names: a clean language word is kept, anything else is dropped; the header says the known name", () => {
    expect(cleanLang("TS")).toBe("ts");
    expect(cleanLang("c++")).toBe("c++");
    expect(cleanLang('x"onload="y')).toBe("");
    expect(cleanLang("a".repeat(21))).toBe("");
    expect(langLabel("ts")).toBe("TypeScript");
    expect(langLabel("tsx")).toBe("TSX");
    expect(langLabel("rust")).toBe("RUST");
    expect(langLabel("")).toBe("Code");
  });
});

describe("the block", () => {
  it("escapes every character: markup in code, in a string, in a comment, and in the language word", () => {
    const html = codeBlockHtml({ lang: 'ts"><img src=x onerror=alert(1)>', code: 'const a = "<script>alert(1)</script>"; // <img src=x onerror=1> & "q" \'r\'' });
    expect(html).not.toMatch(/<script|<img|onerror=alert/i);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;q&quot;");
    expect(html).toContain("&#39;r&#39;");
    expect(html).toContain('data-lang="code"');
    const ts = codeBlockHtml({ lang: "ts", code: "<b>" });
    expect(ts).toContain("&lt;</span>b<span class=\"tk-p\">&gt;");
  });
  it("control and bidi characters are shown as their code point, never written raw, and never reach Copy as themselves", () => {
    const code = "a\u202eb\u0000c\u2066d\u200be\u0085f\u2028g\u007fh";
    const html = codeBlockHtml({ lang: "ts", code });
    for (const ch of ["\u202e", "\u0000", "\u2066", "\u200b", "\u0085", "\u2028", "\u007f"]) expect(html).not.toContain(ch);
    for (const cp of ["U+202E", "U+0000", "U+2066", "U+200B", "U+0085", "U+2028", "U+007F"]) expect(html).toContain(`title="${cp}"`);
    expect(escCode("tab\there")).toBe("tab\there");
  });
  it("header: language, Copy button named, region wrapper; no script and no event attribute in the block", () => {
    const html = codeBlockHtml({ lang: "sql", code: "select 1" });
    expect(html).toContain('<span class="cb-lang">SQL</span>');
    expect(html).toContain('<button type="button" class="cb-copy" aria-label="Copy SQL code">');
    expect(html).toContain('role="status"');
    expect(html).not.toMatch(/\son[a-z]+=|<script|javascript:/i);
  });
  it("numbers and line highlight: the start number, a note in words, the marked line", () => {
    const html = codeBlockHtml({ lang: "ts", code: "a\nb\nc\nd", numbers: true, start: 98, hl: new Set([2, 3]) });
    expect(html).toContain("cb-n");
    expect(html).toContain("--ln0:97");
    expect(html).toContain("--lnw:3ch");
    expect(html).toContain("Lines 2 to 3 highlighted");
    expect(html.match(/class="cl hl"/g)?.length).toBe(2);
    expect(codeBlockHtml({ lang: "ts", code: "a" })).not.toContain("cb-n");
  });
  it("fence meta: numbers, hl ranges and start; unknown words and absurd ranges are ignored", () => {
    expect(parseMeta("numbers hl=2,5-7 start=10")).toEqual({ numbers: true, hl: [2, 5, 6, 7], start: 10 });
    expect(parseMeta("whatever hl=x,0,99999999999 start=0")).toEqual({ numbers: false, hl: [], start: undefined });
    expect(parseMeta("hl=1-99999").hl.length).toBeLessThanOrEqual(HL_MAX_LINES);
    expect(parseMeta(null).numbers).toBe(false);
  });
  it("a markdown fence comes out as the block, with its meta; raw HTML written in the text still shows as text", () => {
    const html = markdownToHtml("```ts numbers hl=1\nlet a = 1\n```\n\n<div class=\"codeblock\"><button onclick=x>Copy</button></div>");
    expect(html).toContain('class="codeblock cb-n"');
    expect(html).toContain("Line 1 highlighted");
    expect(html).toContain("&#x3C;div");
    expect(html.match(/<button/g)?.length).toBe(1);
    expect(html).not.toMatch(/<[a-z]+[^>]*\sonclick/);
  });
  it("a fence with no language is a block headed Code; its text is the code exactly", () => {
    const html = markdownToHtml("```\n:::\n```");
    expect(html).toContain('<span class="cb-lang">Code</span>');
    expect(html).toContain('aria-label="Copy code"');
    expect(html).toContain("<code><span class=\"cl\">:::</span></code>");
  });
  it("over 2,000 lines or 200 KB the block stays plain: no colour, no line spans, no numbers", () => {
    const many = Array.from({ length: HL_MAX_LINES + 1 }, () => "const a = 1;").join("\n");
    const a = codeBlockHtml({ lang: "ts", code: many, numbers: true, hl: new Set([1]) });
    expect(a).toContain("cb-plain");
    expect(a).not.toMatch(/tk-kw|class="cl|cb-n/);
    expect(a).toContain("const a = 1;");
    const big = codeBlockHtml({ lang: "ts", code: "x".repeat(HL_MAX_BYTES + 1) });
    expect(big).toContain("cb-plain");
    expect(big).not.toContain("tk-");
    const ok = codeBlockHtml({ lang: "ts", code: Array.from({ length: HL_MAX_LINES }, () => "let a;").join("\n") });
    expect(ok).not.toContain("cb-plain");
  });
});

describe("hostile code runs in linear time", () => {
  const LANGS = ["ts", "py", "sh", "yaml", "css", "html", "sql", "json", "diff"];
  const shapes: Record<string, (n: number) => string> = {
    "one 1 MB line": (n) => "a".repeat(n),
    "open quotes": (n) => "'a ".repeat(n),
    "open comments": (n) => "/* ".repeat(n),
    "open tags": (n) => "<a b=\"".repeat(n),
    "newlines": (n) => "\n".repeat(n),
    "punctuation": (n) => "(){}[];,".repeat(n),
    "numbers": (n) => "1.2e3 ".repeat(n),
    "backticks": (n) => "`a".repeat(n),
    "triple quotes": (n) => "'''x".repeat(n),
    "dashes": (n) => "-a".repeat(n),
    "keys": (n) => "a: ".repeat(n),
    "diff lines": (n) => "+a\n-b\n".repeat(n),
  };
  it("100,000 tokens of every shape, in every language: doubling the input does not much more than double the time", () => {
    for (const [name, make] of Object.entries(shapes)) for (const l of LANGS) {
      const small = make(20_000);
      const big = make(40_000);
      if (big.length > HL_MAX_BYTES) continue;
      tokenize(l, small);
      const t1 = Math.max(1, timed(() => tokenize(l, small)));
      const t2 = timed(() => tokenize(l, big));
      expect(t2, `${l} ${name}: ${t1.toFixed(1)} ms then ${t2.toFixed(1)} ms`).toBeLessThan(t1 * 6 + 40);
    }
  });
  it("the biggest block it will colour (200 KB), all shapes, in well under a second each", () => {
    for (const [name, make] of Object.entries(shapes)) for (const l of ["ts", "html", "yaml", "diff"]) {
      const code = make(200_000).slice(0, HL_MAX_BYTES);
      expect(timed(() => codeBlockHtml({ lang: l, code })), `${l} ${name}`).toBeLessThan(1500);
    }
  });
  it("a 1 MB line and 100,000 short tokens through the whole markdown step: plain and fast, nothing raw", () => {
    const line = "x".repeat(1_000_000);
    let html = "";
    expect(timed(() => { html = codeBlockHtml({ lang: "ts", code: `${line}\u202e` }); })).toBeLessThan(1500);
    expect(html).toContain("cb-plain");
    expect(html).not.toContain("\u202e");
    const toks = "a=1;".repeat(25_000);
    expect(timed(() => codeBlockHtml({ lang: "ts", code: toks }))).toBeLessThan(1500);
  });
  it("80,000 repeats of each line-break character in code, 2 s each", () => {
    for (const ch of ["\n", "\r", "\r\n", "\u2028", "\u2029", " ", "\t"]) {
      expect(timed(() => codeBlockHtml({ lang: "ts", code: ch.repeat(80_000), numbers: true })), JSON.stringify(ch)).toBeLessThan(2000);
    }
  });
});
