// Slice 6: `library --serve` and the library commands as a person runs them.
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
vi.setConfig({ testTimeout: 20_000 });
import { spawnSync } from "node:child_process";
import { request, type Server } from "node:http";
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { citeCheckCmd } from "../src/cite-cli.js";
import { join, resolve } from "node:path";
import { startLibraryServer } from "../src/library-server.js";
import { scanHtml } from "./html-scan.js";
import { NOW, claim, decision, docSource, put, tempDir } from "./library-fixtures.js";

let server: Server;
let port: number;
let root: string;

interface Res { status: number; body: string; headers: Record<string, string | string[] | undefined> }
function call(method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Res> {
  return new Promise((done, reject) => {
    const req = request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...(body !== undefined ? { "content-length": String(Buffer.byteLength(body)) } : {}), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), headers: res.headers }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

beforeAll(async () => {
  root = tempDir("serve");
  put(root, "a.md", docSource({ title: "Alpha served", body: claim("c1", "First version of the claim.") }), "2026-12-01");
  put(root, "sub/b.md", docSource({ title: "Beta served" }), "2026-12-02");
  put(root, "reviews/ask-20261201T100000-aaaa11.json", JSON.stringify({ id: "ask-20261201T100000-aaaa11", doc: "a.md", created: "2026-12-01T10:00:00.000Z", reader: "Grace", lens: "po", kind: "comment", text: "A private comment", status: "pending", anchor: { recordId: "c1", quote: "", prefix: "", suffix: "", scope: "record", recordHash: "" } }));
  server = await startLibraryServer({ root, port: 0, now: () => NOW });
  const addr = server.address();
  port = typeof addr === "object" && addr ? addr.port : 0;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("library --serve", () => {
  it("binds 127.0.0.1 only, on a port the system picked", () => {
    const addr = server.address();
    expect(typeof addr === "object" && addr?.address).toBe("127.0.0.1");
    expect(port).toBeGreaterThan(0);
  });

  it("serves the library at / and at /index.html, with the same policy a built page has", async () => {
    for (const path of ["/", "/index.html"]) {
      const r = await call("GET", path);
      expect(r.status).toBe(200);
      expect(r.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.headers["cache-control"]).toBe("no-store");
      const tags = scanHtml(r.body);
      expect(tags.find((t) => t.tag === "meta" && t.attrs["http-equiv"] === "Content-Security-Policy")!.attrs.content).toContain("connect-src 'none'");
      expect(tags.filter((t) => t.tag === "a" && t.attrs.class === "card-t").map((t) => t.attrs.href).sort()).toEqual(["a.html", "sub-b.html"]);
    }
  });

  it("serves each doc as a built page with the Library link, and no way to connect back", async () => {
    const r = await call("GET", "/sub-b.html");
    expect(r.status).toBe(200);
    const tags = scanHtml(r.body);
    expect(tags.filter((t) => t.tag === "a" && t.attrs.href === "index.html")).toHaveLength(1);
    expect(tags.find((t) => t.tag === "meta" && t.attrs["http-equiv"] === "Content-Security-Policy")!.attrs.content).toContain("connect-src 'none'");
  });

  it("refuses any Host but the loopback name on its own port, and any other Origin", async () => {
    for (const host of ["evil.example", `evil.example:${port}`, `127.0.0.1:${port + 1}`, `[::1]:${port}`]) expect((await call("GET", "/", { host })).status).toBe(403);
    expect((await call("GET", "/", { origin: "http://evil.example" })).status).toBe(403);
    expect((await call("GET", "/", { origin: `http://127.0.0.1:${port}` })).status).toBe(200);
    expect((await call("GET", "/", { host: `localhost:${port}` })).status).toBe(200);
  });

  it("is read-only: nothing but GET and HEAD, no author, review or ask route", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of ["/", "/a.html", "/reviews", "/ask", "/author/edit"]) expect((await call(method, path, { "content-type": "application/json" }, "{}")).status, `${method} ${path}`).toBe(405);
    }
    for (const path of ["/reviews", "/ask", "/author/edit", "/author/state", "/reviews/ask-20261201T100000-aaaa11"]) expect((await call("GET", path)).status, path).toBe(404);
    expect((await call("HEAD", "/")).status).toBe(200);
    expect((await call("HEAD", "/")).body).toBe("");
    const page = (await call("GET", "/a.html")).body;
    expect(page.includes("A private comment")).toBe(false);
    expect(readdirSync(join(root, "reviews"))).toEqual(["ask-20261201T100000-aaaa11.json"]);
  });

  it("serves nothing but the library and its docs: no path leaves the folder, no source file is handed out", async () => {
    for (const path of ["/a.md", "/sub/b.md", "/../a.html", "/..%2f..%2fetc%2fpasswd", "/%2e%2e/a.html", "/sub/b.html", "/a.html/", "/reviews/ask-20261201T100000-aaaa11.json", "/nope.html", "//a.html", "/a.html%00.md"]) {
      expect((await call("GET", path)).status, path).toBe(404);
    }
    expect((await call("GET", "/a.html?x=1")).status).toBe(200);
  });

  it("rebuilds a doc when its file changes, and the library with it", async () => {
    expect((await call("GET", "/a.html")).body).toContain("First version of the claim.");
    const file = join(root, "a.md");
    writeFileSync(file, docSource({ title: "Alpha rewritten", body: claim("c1", "Second version of the claim.") + decision("d1", "Decided since.") }));
    const later = new Date(2026, 11, 6, 12);
    utimesSync(file, later, later);
    const page = (await call("GET", "/a.html")).body;
    expect(page).toContain("Second version of the claim.");
    expect(page.includes("First version of the claim.")).toBe(false);
    const index = (await call("GET", "/")).body;
    expect(index).toContain("Alpha rewritten");
    expect(scanHtml(index).some((t) => t.tag === "a" && t.attrs.href === "a.html#r=d1")).toBe(true);
  });

  it("rebuilds a page that quotes another doc when only the quoted doc changes: new words and Changed in source, no restart", async () => {
    // Its own server and folder, so the index the other tests read is untouched.
    const qroot = realpathSync(tempDir("serve-quote"));
    const src = put(qroot, "q/src.md", docSource({ title: "Source doc", body: decision("d-q", "Renew the hold once.") }), "2026-12-01");
    const quoting = put(qroot, "q/quoting.md", docSource({ title: "Quoting doc", body: claim("c-q", "We follow the hold decision.", 'status=approved refs="doc:src.md#d-q"') }), "2026-12-01");
    expect(citeCheckCmd([quoting], () => {}, () => {})).toBe(0);
    const keepDay = new Date(2026, 11, 1, 12);
    utimesSync(quoting, keepDay, keepDay);
    const qserver = await startLibraryServer({ root: qroot, port: 0, now: () => NOW });
    const qaddr = qserver.address();
    const qport = typeof qaddr === "object" && qaddr ? qaddr.port : 0;
    const get = (path: string) => new Promise<string>((done, reject) => {
      const req = request({ host: "127.0.0.1", port: qport, method: "GET", path, headers: { host: `127.0.0.1:${qport}` } }, (res) => { const c: Buffer[] = []; res.on("data", (x) => c.push(x)); res.on("end", () => done(Buffer.concat(c).toString("utf8"))); });
      req.on("error", reject);
      req.end();
    });
    try {
      const before = await get("/q-quoting.html");
      expect(before).toContain("Renew the hold once.");
      expect(before).not.toContain("Changed in source");
      // Only the quoted doc changes: the quoting doc's own file keeps its time and size.
      writeFileSync(src, docSource({ title: "Source doc", body: decision("d-q", "Renew the hold twice.") }));
      const later = new Date(2026, 11, 6, 12);
      utimesSync(src, later, later);
      const after = await get("/q-quoting.html");
      expect(after).toContain("Renew the hold twice.");
      expect(after).toContain("Changed in source");
      // Unchanged again: the kept page is served, still the new one.
      expect(await get("/q-quoting.html")).toBe(after);
      // The quoted doc goes away: the page says so instead of quoting the old words.
      rmSync(src);
      const gone = await get("/q-quoting.html");
      expect(gone).not.toContain("Renew the hold twice.");
      // Written just now: a write the build may have raced is never kept, even one that leaves the same time and size.
      // A whole second, so the second write can be given exactly the same time back.
      const justNow = Math.floor(Date.now() / 1000);
      writeFileSync(src, docSource({ title: "Source doc", body: decision("d-q", "Renew the hold: AAAA.") }));
      utimesSync(src, justNow, justNow);
      expect(await get("/q-quoting.html")).toContain("AAAA");
      writeFileSync(src, docSource({ title: "Source doc", body: decision("d-q", "Renew the hold: BBBB.") }));
      utimesSync(src, justNow, justNow);
      expect(statSync(src).mtimeMs).toBe(justNow * 1000);
      expect(await get("/q-quoting.html")).toContain("BBBB");
    } finally {
      await new Promise<void>((r) => qserver.close(() => r()));
    }
  });

  it("a doc that stops parsing is listed with its error and its page says why, while the rest are served", async () => {
    const file = put(root, "c.md", docSource({ title: "Gamma", body: `:::claim{id=c1 section=nowhere}\nx\n:::\n` }));
    expect(existsSync(file)).toBe(true);
    const index = await call("GET", "/");
    expect(index.status).toBe(200);
    expect(index.body).toContain("c.md");
    const page = await call("GET", "/c.html");
    expect(page.status).toBe(404);
    expect(page.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(page.body).toMatch(/nowhere/);
    expect((await call("GET", "/sub-b.html")).status).toBe(200);
  });
});

describe("the commands", () => {
  const cli = resolve("dist/cli.js");
  const run = (args: string[], cwd?: string) => {
    const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000, ...(cwd ? { cwd } : {}) });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };

  it("library writes the pages and says which; --check exits like check does", () => {
    const lib = tempDir("cli");
    put(lib, "a.md", docSource({ title: "Alpha" }));
    put(lib, "b.md", docSource({ title: "Alpha" }));
    const out = join(tempDir("cli-out"), "site");
    const built = run(["library", lib, "-o", out]);
    expect(built.code).toBe(0);
    expect(readdirSync(out).sort()).toEqual(["a.html", "b.html", "index.html"]);
    for (const f of ["a.html", "b.html", "index.html"]) expect(built.out).toContain(join(out, f));
    const loose = run(["library", "--check", lib]);
    expect(loose.code).toBe(0);
    expect(loose.out).toMatch(/Library: 2 docs, 0 with errors, 1 warning\n$/);
    expect(run(["library", "--check", lib, "--strict"]).code).toBe(1);
    put(lib, "bad.md", docSource({ title: "Bad", body: `:::claim{id=c1 section=nowhere}\nx\n:::\n` }));
    const broken = run(["library", "--check", lib]);
    expect(broken.code).toBe(1);
    expect(broken.err).toMatch(/bad\.md:\d+: /);
    expect(broken.out).toMatch(/Library: 3 docs, 1 with errors, 1 warning\n$/);
    // The build still writes the docs that parse, lists the one that does not, and exits 1.
    const partial = run(["library", lib, "-o", out]);
    expect(partial.code).toBe(1);
    expect(partial.err).toMatch(/bad\.md:\d+: /);
    expect(readdirSync(out).sort()).toEqual(["a.html", "b.html", "index.html"]);
  });

  it("library with no folder, a file, or an unknown flag is refused with one line", () => {
    expect(run(["library"]).code).toBe(1);
    const lib = tempDir("cli");
    const f = put(lib, "a.md", docSource({ title: "Alpha" }));
    const asFile = run(["library", f]);
    expect(asFile.code).toBe(1);
    expect(asFile.err).toMatch(/not a folder/);
    expect(run(["library", lib, "--nope"]).code).toBe(1);
    expect(run(["library", lib, "--serve", "--check"]).code).toBe(1);
  });

  it("share writes its three files into the default folder and lists them", () => {
    const work = tempDir("cli-share");
    put(work, "docs/plan.md", docSource({ title: "Plan", body: claim("c1", "Numbers are in /Users/ada/numbers.csv.") }));
    const r = run(["share", "docs/plan.md"], work);
    expect(r.code).toBe(0);
    const out = join(work, "out", "share", "plan");
    expect(readdirSync(out).sort()).toEqual(["README.txt", "index.html", "reviews-export.json"]);
    for (const f of ["README.txt", "index.html", "reviews-export.json"]) expect(r.out).toContain(join("out", "share", "plan", f));
    expect(r.err).toMatch(/docs\/plan\.md:\d+: warning: .*local path/);
    expect(readFileSync(join(out, "index.html"), "utf8").includes("/Users/ada")).toBe(false);
    expect(run(["share"], work).code).toBe(1);
    // --zip was "unknown flag" until lf-export built it: now it writes one file beside the folder.
    expect(run(["share", "docs/plan.md", "--zip"], work).code).toBe(0);
    expect(readdirSync(join(work, "out", "share")).sort()).toEqual(["plan", "plan.zip"]);
    expect(run(["share", "docs/plan.md", "--zip", "-o", "out/plan.txt"], work).code).toBe(1);
  });
});

describe("the commands: a library that is not whole fails under --strict", () => {
  const cli = resolve("dist/cli.js");
  const run = (args: string[]) => {
    const r = spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 15000 });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  it("a folder too deep to read is reported with a count; --strict turns it into a failure for --check and for a build", () => {
    const lib = tempDir("cli-deep");
    put(lib, "a.md", docSource({ title: "Alpha" }));
    put(lib, `${Array.from({ length: 41 }, () => "d").join("/")}/far.md`, docSource({ title: "Far" }));
    const loose = run(["library", "--check", lib]);
    expect(loose.code).toBe(0);
    expect(loose.err).toMatch(/skipped d\/d\/.*: too deep/);
    expect(loose.err).toContain("Not the whole library: 1 folder skipped (too deep)");
    const strict = run(["library", "--check", "--strict", lib]);
    expect(strict.code).toBe(1);
    const out = join(tempDir("cli-deep-out"), "site");
    expect(run(["library", lib, "-o", out]).code).toBe(0);
    const built = run(["library", "--strict", lib, "-o", out]);
    expect(built.code).toBe(1);
    expect(built.err).toContain("Not the whole library: 1 folder skipped (too deep)");
    expect(readdirSync(out).sort()).toEqual(["a.html", "index.html"]);
  });
});
