// docto start on a folder with no doc: a start page with one title field, then the doc it makes is served on the same port.
import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { GUIDE_STEPS } from "../src/guide.js";
import { AUTHOR_HEADER } from "../src/brand.js";
import { START_META, slugOf, startEmptyServer, startPageHtml, type StartHandle } from "../src/start-page.js";

const open: StartHandle[] = [];
afterEach(() => { for (const h of open.splice(0)) h.close(); });

async function start(dir: string): Promise<{ h: StartHandle; base: string; token: string; html: string; status: number; type: string }> {
  const h = await startEmptyServer({ dir, port: 0 });
  open.push(h);
  const base = `http://127.0.0.1:${h.port}`;
  const res = await fetch(`${base}/`);
  const html = await res.text();
  const token = new RegExp(`<meta name="${START_META}" content="([0-9a-f]+)">`).exec(html)?.[1] ?? "";
  return { h, base, token, html, status: res.status, type: res.headers.get("content-type") ?? "" };
}
const post = (base: string, path: string, token: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", [AUTHOR_HEADER]: token, ...headers }, body: JSON.stringify(body) });
const empty = (): string => realpathSync.native(mkdtempSync(join(tmpdir(), "docto-start-")));

describe("start page (r1-page 1)", () => {
  it("an empty folder serves 200 with the title field, one sentence and no hint text", async () => {
    const s = await start(empty());
    expect(s.status).toBe(200);
    expect(s.type).toContain("text/html");
    expect(s.html).toContain("<h1>Doctopus</h1>");
    expect(s.html).toContain("No doc in this folder yet.");
    expect(s.html).toMatch(/<label for="start-title">Title<\/label><div class="st-row"><input[^>]* id="start-title"/);
    expect(s.html).toContain(">Start a guided doc</button>");
    expect(s.html).toMatch(/<label for="start-path">Import a file<\/label><div class="st-row"><input[^>]* id="start-path"/);
    expect(s.html).not.toContain("placeholder=");
    expect(s.token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("POST creates the guided doc and the same port then serves it", async () => {
    const dir = empty();
    const s = await start(dir);
    const res = await post(s.base, "/start/new", s.token, { title: "Refund flow: what breaks?" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, url: "/?guide=1" });
    const file = join(dir, "refund-flow-what-breaks.md");
    expect(existsSync(file)).toBe(true);
    const { doc, errors } = parseDoc(readFileSync(file, "utf8"), file);
    expect(errors).toEqual([]);
    expect(doc.title).toBe("Refund flow: what breaks?");
    expect(doc.sections.map((x) => x.id)).toEqual(GUIDE_STEPS.map((x) => x.id));
    expect(s.h.file()).toBe(file);
    const page = await fetch(`${s.base}/?guide=1`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("<h1>Refund flow: what breaks?</h1>");
    expect(html).toContain("data-author");
  });

  it("refuses an empty title, a taken name, a missing token and a foreign origin, and writes nothing", async () => {
    const dir = empty();
    writeFileSync(join(dir, "plan.md"), "not a doc\n");
    const s = await start(dir);
    const none = await post(s.base, "/start/new", s.token, { title: "   " });
    expect(none.status).toBe(400);
    expect((await none.json()).error).toBe("Give the doc a title.");
    const taken = await post(s.base, "/start/new", s.token, { title: "Plan" });
    expect(taken.status).toBe(409);
    expect((await taken.json()).error).toBe("plan.md is already in this folder. Pick another title.");
    expect((await post(s.base, "/start/new", "0".repeat(32), { title: "A" })).status).toBe(403);
    expect((await post(s.base, "/start/new", s.token, { title: "A" }, { origin: "http://evil.example" })).status).toBe(403);
    expect(readdirSync(dir)).toEqual(["plan.md"]);
    expect(readFileSync(join(dir, "plan.md"), "utf8")).toBe("not a doc\n");
    expect(s.h.file()).toBeNull();
  });

  it("refuses an import path that leaves the folder, is on the deny list, or goes through a link", async () => {
    const dir = empty();
    const outside = empty();
    writeFileSync(join(outside, "secret.md"), "# Secret\n\ntext\n");
    writeFileSync(join(dir, ".env.md"), "# Env\n\ntext\n");
    mkdirSync(join(dir, ".ssh"));
    writeFileSync(join(dir, ".ssh", "notes.md"), "# Notes\n\ntext\n");
    symlinkSync(join(outside, "secret.md"), join(dir, "link.md"));
    const s = await start(dir);
    const before = readdirSync(dir).sort();
    const say = async (path: unknown): Promise<{ status: number; error: string }> => {
      const r = await post(s.base, "/start/import", s.token, { path });
      return { status: r.status, error: String(((await r.json()) as { error?: unknown }).error) };
    };
    for (const p of ["../secret.md", join(outside, "secret.md"), "a/../../secret.md", "/etc/passwd"]) {
      const r = await say(p);
      expect(r.status, p).toBe(400);
      expect(r.error, p).toBe("That path is not inside this folder. Import reads only what is in it.");
    }
    for (const p of [".env.md", ".ssh/notes.md", "sub/id_rsa", "x/.git/config.md"]) {
      const r = await say(p);
      expect(r.status, p).toBe(400);
      expect(r.error, p).toMatch(/is a name Doctopus never reads\.$/);
    }
    const link = await say("link.md");
    expect(link.status).toBe(422);
    expect(link.error).not.toContain(outside);
    expect(link.error).not.toContain(dir);
    expect((await say("missing.md")).error).toBe("missing.md is not there");
    for (const p of ["", "  ", ".", "./"]) expect((await say(p)).error, p).toBe("Give the path of a file in this folder.");
    expect((await say("a\u0000b.md")).status).toBe(400);
    expect(readdirSync(dir).sort()).toEqual(before);
    expect(s.h.file()).toBeNull();
  });

  it("imports a markdown file in the folder as a new doc beside it and serves it; the original is unchanged", async () => {
    const dir = empty();
    const notes = "# Checkout notes\n\nPeople leave at the address step.\n\n## Why\n\nThe form asks twice.\n";
    writeFileSync(join(dir, "notes.md"), notes);
    const s = await start(dir);
    const res = await post(s.base, "/start/import", s.token, { path: "notes.md" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, url: "/" });
    expect(readFileSync(join(dir, "notes.md"), "utf8")).toBe(notes);
    const file = join(dir, "notes-doc.md");
    expect(parseDoc(readFileSync(file, "utf8"), file).errors).toEqual([]);
    expect(s.h.file()).toBe(file);
    const page = await fetch(`${s.base}/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Checkout notes");
  });

  it("a second create while the first is still going is refused", async () => {
    const dir = empty();
    const s = await start(dir);
    // The loser is refused by the start page (409), or finds the doc server already there (404), or its connection closed with the start page (0).
    const done = await Promise.allSettled([post(s.base, "/start/new", s.token, { title: "One" }), post(s.base, "/start/new", s.token, { title: "Two" })]);
    const codes = done.map((d) => (d.status === "fulfilled" ? d.value.status : 0));
    expect(codes.filter((c) => c === 201).length).toBe(1);
    expect(codes.filter((c) => c !== 201 && c !== 409 && c !== 404 && c !== 0)).toEqual([]);
    expect(readdirSync(dir).filter((n) => n.endsWith(".md")).length).toBe(1);
  });

  it("the file name is made from the title with plain characters only, quickly", () => {
    expect(slugOf("Refund flow: what breaks?")).toBe("refund-flow-what-breaks");
    expect(slugOf("  Café  Über  ")).toBe("cafe-uber");
    expect(slugOf("../../etc/passwd")).toBe("etc-passwd");
    expect(slugOf("日本語")).toBe("doc");
    expect(slugOf("CON")).toBe("doc");
    expect(slugOf("a".repeat(500)).length).toBe(60);
    for (const ch of ["\n", "\r", "\r\n", " ", " ", " ", "\t", "-", "."]) {
      const t = Date.now();
      expect(slugOf(ch.repeat(80_000))).toBe("doc");
      expect(Date.now() - t).toBeLessThan(2000);
    }
  });

  it("the page carries no raw text from outside: the token is the only value put in", () => {
    const html = startPageHtml("ab12");
    expect(html).toContain(`<meta name="${START_META}" content="ab12">`);
    expect(() => startPageHtml('"><script>')).toThrow();
    expect(html).toContain("form-action 'none'");
    expect(html).toContain("connect-src 'self'");
  });
});
