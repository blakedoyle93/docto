import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { formatError } from "../src/records.js";
import { runOp, setDoc } from "../src/edit.js";
import { renderDoc } from "../src/render.js";

const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");
const doc = (fm: string) => `---\ntitle: T\n${fm}sections:\n  - id: s\n    title: S\n---\n\n:::claim{id=c1 section=s refs="github:a/b#1"}\nx\n:::\n`;

describe("doc lifecycle in frontmatter", () => {
  it("parses status, created and shared", () => {
    const { doc: d, errors } = parseDoc(doc("status: shipped\ncreated: 2026-12-01\nshared: 2026-12-04\n"), "a.md");
    expect(errors).toEqual([]);
    expect(d.status).toBe("shipped");
    expect(d.created).toBe("2026-12-01");
    expect(d.shared).toBe("2026-12-04");
    expect(parseDoc(doc(""), "a.md").doc.status).toBeUndefined();
  });
  it("rejects an unknown status and a bad date", () => {
    const e = (fm: string) => parseDoc(doc(fm), "a.md").errors.map(formatError);
    expect(e("status: done\n")).toEqual(["a.md:1: frontmatter status must be one of researching, decided, built, shipped, archived"]);
    expect(e("status: [shipped]\n")[0]).toMatch(/frontmatter status/);
    expect(e("status: '<b>shipped</b>'\n")[0]).toMatch(/frontmatter status/);
    expect(e("created: 2026-02-30\n")[0]).toMatch(/frontmatter created must be a real date/);
    expect(e("shared: yesterday\n")[0]).toMatch(/frontmatter shared/);
  });
});

describe("setDoc", () => {
  const read = (r: ReturnType<typeof setDoc>) => {
    if (!r.ok) throw new Error(r.errors.join());
    return r.source;
  };
  it("adds a key above sections, replaces it, and removes it with an empty value", () => {
    const a = read(setDoc(doc(""), "a.md", { key: "status", value: "researching" }));
    expect(a).toBe(doc("status: researching\n"));
    const b = read(setDoc(a, "a.md", { key: "status", value: "decided" }));
    expect(b).toBe(doc("status: decided\n"));
    const c = read(setDoc(b, "a.md", { key: "shared", value: "2026-12-04" }));
    expect(parseDoc(c, "a.md").doc).toMatchObject({ status: "decided", shared: "2026-12-04" });
    expect(read(setDoc(b, "a.md", { key: "status", value: "" }))).toBe(doc(""));
  });
  it("keeps CRLF and touches no other line", () => {
    const crlf = doc("status: built\n").replace(/\n/g, "\r\n");
    const out = read(setDoc(crlf, "a.md", { key: "status", value: "shipped" }));
    expect(out).toBe(crlf.replace("built", "shipped"));
  });
  it("refuses unknown keys, bad values and anything that would add a line", () => {
    const bad: [string, string, RegExp][] = [
      ["title", "x", /cannot set "title"/],
      ["status", "done", /status must be one of/],
      ["status", "shipped\nsections: []", /status must be one of/],
      ["status", "<script>", /status must be one of/],
      ["created", "2026-13-01", /real date/],
      ["shared", "2026-12-04 # x", /real date/],
    ];
    for (const [key, value, re] of bad) {
      const r = setDoc(doc(""), "a.md", { key, value });
      expect(r.ok, key + value).toBe(false);
      if (!r.ok) expect(r.errors.join(" ")).toMatch(re);
    }
    expect(setDoc(":::claim{id=c1 section=s}\nx\n:::\n", "a.md", { key: "status", value: "built" }).ok).toBe(false);
  });
  it("runs as an op", () => {
    const r = runOp(doc(""), "a.md", "set-doc", { key: "status", value: "archived" });
    expect(r.ok && parseDoc(r.source, "a.md").doc.status).toBe("archived");
  });
});

describe("doc status in the viewer", () => {
  it("shows a chip with the status word, and none when the doc has no status", () => {
    const html = renderDoc(parseDoc(doc("status: shipped\n"), "a.md").doc);
    expect(html).toMatch(/<span class="doc-status ds-shipped"[^>]*>(<[^>]+>)*Shipped<\/span>/);
    expect(renderDoc(parseDoc(doc(""), "a.md").doc)).not.toMatch(/class="doc-status/);
  });
});

describe("cli: set-doc", () => {
  it("sets several keys, supports --dry-run, and is in --help", () => {
    const dir = mkdtempSync(join(tmpdir(), "supdoc-life-"));
    const f = join(dir, "d.md");
    writeFileSync(f, doc(""));
    const run = (...a: string[]) => spawnSync("node", [cli, ...a], { encoding: "utf8" });
    const dry = run("set-doc", f, "status=decided", "--dry-run");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toMatch(/\+status: decided/);
    expect(readFileSync(f, "utf8")).toBe(doc(""));
    expect(run("set-doc", f, "status=decided", "shared=2026-12-04").status).toBe(0);
    expect(parseDoc(readFileSync(f, "utf8"), f).doc).toMatchObject({ status: "decided", shared: "2026-12-04" });
    const bad = run("set-doc", f, "status=finished");
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/status must be one of/);
    expect(run("set-doc", f).status).toBe(1);
    expect(run("check", f, "--strict").status).toBe(0);
    expect(run("--help").stdout).toContain("supdoc set-doc");
  });
});
