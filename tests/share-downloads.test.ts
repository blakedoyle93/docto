// The Menu's Share row on a served page offers real outputs: the page, Markdown and the share zip, as downloads built
// in memory or a temp folder. Nothing is written into the doc's folder, and a static built page keeps Copy link only.
import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDoc } from "../src/parse.js";
import { renderDoc } from "../src/render.js";
import { startServer } from "../src/server.js";
import { exportMarkdown } from "../src/export-md.js";
import { CHROME_SCRIPT, shareHtml } from "../src/chrome-client.js";
import { CALM_SRC } from "./calm-fixture.js";

const open: Server[] = [];
afterEach(() => { for (const s of open.splice(0)) { s.close(); s.closeAllConnections(); } });

async function serve(author: boolean, name = "plan.md"): Promise<{ dir: string; file: string; base: string }> {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "docto-dl-")));
  const file = join(dir, name);
  writeFileSync(file, CALM_SRC);
  const sv = await startServer({ file, port: 0, author, log: () => {} });
  open.push(sv);
  const addr = sv.address();
  return { dir, file, base: `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}` };
}
const tree = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort();

describe("share downloads (r1-page 2)", () => {
  for (const author of [true, false]) {
    it(`${author ? "author" : "live reader"} page: each route answers 200 with its type and file name, and the doc and its folder are unchanged`, async () => {
      const s = await serve(author);
      const before = tree(s.dir);

      const page = await fetch(`${s.base}/download/page`);
      expect(page.status).toBe(200);
      expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(page.headers.get("content-disposition")).toBe('attachment; filename="plan.html"');
      expect(page.headers.get("cache-control")).toBe("no-store");
      const html = await page.text();
      expect(html).toContain("<h1>Ferry bookings that vanish</h1>");
      // The built page, not the author's: no token, no server to talk to.
      expect(html).toContain("connect-src 'none'");
      expect(html).toContain('<html lang="en">\n');
      expect(html).not.toContain('<html lang="en" data-author>');

      const md = await fetch(`${s.base}/download/markdown`);
      expect(md.status).toBe(200);
      expect(md.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(md.headers.get("content-disposition")).toBe('attachment; filename="plan.md"');
      expect(await md.text()).toBe(exportMarkdown(parseDoc(CALM_SRC, s.file).doc));

      const zip = await fetch(`${s.base}/download/zip`);
      expect(zip.status).toBe(200);
      expect(zip.headers.get("content-type")).toBe("application/zip");
      expect(zip.headers.get("content-disposition")).toBe('attachment; filename="plan.zip"');
      const bytes = Buffer.from(await zip.arrayBuffer());
      expect(bytes.subarray(0, 4).toString("latin1")).toBe("PK\u0003\u0004");
      expect(Number(zip.headers.get("content-length"))).toBe(bytes.length);
      for (const name of ["plan/index.html", "plan/reviews-export.json", "plan/README.txt"]) expect(bytes.includes(Buffer.from(name)), name).toBe(true);

      expect(readFileSync(s.file, "utf8")).toBe(CALM_SRC);
      expect(tree(s.dir)).toEqual(before);
    });
  }

  it("only GET, only the three kinds, only this host", async () => {
    const s = await serve(true);
    expect((await fetch(`${s.base}/download/page`, { method: "POST" })).status).toBe(405);
    expect((await fetch(`${s.base}/download/pdf`)).status).toBe(404);
    expect((await fetch(`${s.base}/download/`)).status).toBe(404);
    const port = Number(new URL(s.base).port);
    const status = await new Promise<number>((done, fail) => {
      const r = request({ host: "127.0.0.1", port, path: "/download/zip", headers: { host: "evil.example" } }, (res) => { res.resume(); done(res.statusCode ?? 0); });
      r.on("error", fail);
      r.end();
    });
    expect(status).toBe(403);
  });

  it("a file name with other characters downloads under plain ones", async () => {
    const s = await serve(false, 'my "plan" (v2).md');
    const res = await fetch(`${s.base}/download/zip`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="my--plan---v2-.zip"');
  });

  it("a doc that no longer parses: each route says why in one line, with no folder path, and writes nothing", async () => {
    const s = await serve(true);
    const broken = "---\ntitle: Broken\n---\n\n:::claim{id=a}\nnever closed\n";
    writeFileSync(s.file, broken);
    const before = tree(s.dir);
    for (const kind of ["page", "markdown", "zip"]) {
      const res = await fetch(`${s.base}/download/${kind}`);
      expect(res.status, kind).toBe(422);
      expect(res.headers.get("content-disposition"), kind).toBeNull();
      const error = String(((await res.json()) as { error?: unknown }).error);
      expect(error, kind).toMatch(/^plan\.md could not be made into /);
      expect(error, kind).not.toContain(s.dir);
      expect(error.includes("\n"), kind).toBe(false);
    }
    expect(readFileSync(s.file, "utf8")).toBe(broken);
    expect(tree(s.dir)).toEqual(before);
  });

  it("a static built page has no download links; a served page's script builds them", () => {
    const doc = parseDoc(CALM_SRC, "d.md").doc;
    const built = renderDoc(doc, undefined, { standalone: true, simple: true });
    expect(built).not.toContain('href="/download');
    expect(built).not.toContain("data-dl=");
    // The built page's script is told it has no server (render.ts fileOnly): the branch that adds the links is dead there.
    expect(built).not.toContain('location.protocol==="http:"');
    expect(built).toContain('data-share="link">Copy link</button>');
    for (const served of [renderDoc(doc, { token: "t", base: "b" }), renderDoc(doc, undefined, { simple: true })]) {
      expect(served).not.toContain('href="/download');
      expect(served).toContain('if(location.protocol==="http:"&&typeof sp.insertBefore==="function"){');
    }
    expect(shareHtml()).not.toContain("download");
    expect(CHROME_SCRIPT).toContain('[["page","Web page"],["markdown","Markdown file"],["zip","Zip with comments"]]');
    // The author page's long note is gone: one short line where the link only opens on this computer.
    expect(CHROME_SCRIPT).not.toContain("To send a reader link");
    expect(CHROME_SCRIPT).toContain("This link only opens on this computer.");
  });
});
