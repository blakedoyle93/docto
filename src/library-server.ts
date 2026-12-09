// `library --serve`: the library and its docs on 127.0.0.1, read-only. It answers GET and HEAD for the index and for
// each doc's page and nothing else: no author routes, no review or ask routes, and no file of the folder is handed out
// as it is. Comments are left out here on purpose (the simpler safe option): a served page is the same standalone page
// `library` writes, whose policy allows no connection, so there is no route for it to read or write a review through.
// A doc is rebuilt when its file's modified time or size changes, checked on each request, with the same pass and the
// same deadline a build gives it.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { STALE_DAYS, collectLibrary, gitDays, libraryDocRefs, passFile, type GitDays, type LibCache, type Library } from "./library.js";
import { renderLibrary } from "./library-view.js";
import { today } from "./decisions.js";
import { BIND_HOST, isLocalHost } from "./server.js";

export interface LibraryServeOptions {
  root: string;
  /** Today, for Needs attention. A test hands in a fixed day. */
  now?: () => Date;
  staleDays?: number;
  /** --no-approvers: pages are served without the names on approval stamps. */
  noApprovers?: boolean;
}

/** Built pages kept between requests: the most recently read few, each good for one version of its file. */
const PAGES_KEPT = 24;
/** The only doc addresses there are: a page name the library gave out. Matched against the path as sent, undecoded. */
const SLUG_PATH = /^\/([a-z0-9][a-z0-9-]{0,99})\.html$/;
const TEXT = "text/plain; charset=utf-8";
const HTML = "text/html; charset=utf-8";

function send(res: ServerResponse, status: number, body: string, type: string, head: boolean, extra: Record<string, string> = {}): void {
  res.writeHead(status, {
    "content-type": type,
    "content-length": String(Buffer.byteLength(body)),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...extra,
  });
  res.end(head ? undefined : body);
}

/** Builds the server without listening. */
export function createLibraryServer(opts: LibraryServeOptions): Server {
  const cache: LibCache = new Map();
  const pages = new Map<string, { mtimeMs: number; size: number; html: string; day: string }>();
  const keep = (abs: string, page: { mtimeMs: number; size: number; html: string; day: string }) => {
    pages.delete(abs);
    pages.set(abs, page);
    while (pages.size > PAGES_KEPT) pages.delete(pages.keys().next().value as string);
  };
  /** The library as the folder is now: only files that changed since the last request are read and built again. */
  // What git says is asked once for a burst of requests, not once a page.
  let gitAt = -Infinity;
  let gitSeen: GitDays | null = null;
  const git = (root: string): GitDays | null => {
    if (Date.now() - gitAt > 5000) { gitSeen = gitDays(root); gitAt = Date.now(); }
    return gitSeen;
  };
  const library = (): Library => collectLibrary(opts.root, { now: opts.now?.() ?? new Date(), staleDays: opts.staleDays ?? STALE_DAYS, cache, git, noApprovers: opts.noApprovers });
  const failed = (rel: string, errors: { line: number; message: string }[]) => `${rel} could not be built:\n${errors.map((e) => `${rel}:${e.line}: ${e.message}`).join("\n")}\n`;

  function handle(req: IncomingMessage, res: ServerResponse, port: number): void {
    const head = req.method === "HEAD";
    if (!isLocalHost(req.headers.host, port)) return send(res, 403, "forbidden host\n", TEXT, head);
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== `http://${req.headers.host}`) return send(res, 403, "forbidden origin\n", TEXT, head);
    if (req.method !== "GET" && !head) return send(res, 405, "this server is read-only: GET and HEAD only\n", TEXT, false, { allow: "GET, HEAD" });
    const path = (req.url ?? "/").split("?")[0] as string;
    if (path === "/" || path === "/index.html") return send(res, 200, renderLibrary(library()), HTML, head);
    const m = SLUG_PATH.exec(path);
    if (!m) return send(res, 404, "not found\n", TEXT, head);
    const entry = library().entries.find((e) => e.slug === m[1]);
    if (!entry) return send(res, 404, "not found\n", TEXT, head);
    if (entry.error) return send(res, 404, failed(entry.rel, entry.errors), TEXT, head);
    // The file is the one the walk found for this page name: a request's own text is never turned into a file path.
    const abs = join(realpathSync(opts.root), entry.rel);
    const st = statSync(abs);
    const kept = pages.get(abs);
    const day = today((opts.now ?? (() => new Date()))());
    if (kept && kept.mtimeMs === st.mtimeMs && kept.size === st.size && kept.day === day) {
      keep(abs, kept);
      return send(res, 200, kept.html, HTML, head);
    }
    const pass = passFile(abs, readFileSync(abs, "utf8"), { noApprovers: opts.noApprovers, today: day, docRefs: libraryDocRefs(opts.root, library().entries) });
    if (pass.html === null) return send(res, 404, failed(entry.rel, pass.errors), TEXT, head);
    keep(abs, { mtimeMs: st.mtimeMs, size: st.size, html: pass.html, day });
    return send(res, 200, pass.html, HTML, head);
  }

  const server = createServer((req, res) => {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    // Nothing a request carries is read. A body is let run out first, so the answer goes back on a quiet connection.
    req.resume();
    req.once("end", () => {
      try {
        handle(req, res, port);
      } catch {
        // A file that went away between the walk and the read, or anything else: one line, never a stack or a path.
        if (!res.headersSent) send(res, 500, "internal error\n", TEXT, req.method === "HEAD");
        else res.end();
      }
    });
  });
  return server;
}

export function startLibraryServer(opts: LibraryServeOptions & { port: number }): Promise<Server> {
  const server = createLibraryServer(opts);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, BIND_HOST, () => resolve(server));
  });
}
