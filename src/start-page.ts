// `docto start` on a folder with no doc: instead of an error, one page on the usual port. It says what is so, takes a
// title and makes the guided doc (`docto new <name>.md --guided`), or takes a path inside the folder and imports it
// (`docto import`). The doc server then takes the port over and the page goes to the doc. Loopback only, token-gated.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, realpathSync, writeFileSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { AUTHOR_HEADER, CMD, NAME, TITLE_SUFFIX } from "./brand.js";
import { deniedSegment, inSystemSecrets } from "./cite-shape.js";
import { WIN_RESERVED } from "./doc-types.js";
import { fontCss } from "./fonts.js";
import { guidedDoc } from "./guide.js";
import { importDoc } from "./import-fs.js";
import { LOGO_DARK_CSS, faviconLink, logoSvg } from "./logo.js";
import { parseDoc } from "./parse.js";
import { plainMsg } from "./records.js";
import { THEME_CSS, THEME_HEAD, THEME_HEAD_SCRIPT, THEME_JS, contentPolicy, tidyCss, tidyScript } from "./render.js";
import { BIND_HOST, isLocalHost, startServer } from "./server.js";

/** The meta tag that carries the page's token (sent back in the author header on every POST). */
export const START_META = `${CMD}-start`;
const TITLE_MAX = 200;
const PATH_MAX = 1000;
const BODY_MAX = 16 * 1024;
const SLUG_MAX = 60;

/**
 * A file name stem from a title: lower-case letters and digits, one dash between runs, accents dropped. One scan, no
 * regex over the whole text. A title with no plain letter or digit, or a name Windows keeps for devices, is "doc".
 */
export function slugOf(title: string): string {
  let out = "";
  for (const ch of title.normalize("NFKD").toLowerCase()) {
    const c = ch.codePointAt(0) as number;
    // Combining marks (what is left of an accent) are dropped, not turned into a dash.
    if (c >= 0x300 && c <= 0x36f) continue;
    if ((c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39)) {
      if (out.length >= SLUG_MAX) break;
      out += ch;
    } else if (out && !out.endsWith("-") && out.length < SLUG_MAX) out += "-";
  }
  while (out.endsWith("-")) out = out.slice(0, -1);
  return out && !WIN_RESERVED.test(out) ? out : "doc";
}

const START_CSS = `
:root{--t1:12px;--t2:14px;--t3:17px;--t4:22px;--t5:32px;--t6:40px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px;
--serif:"Newsreader","Iowan Old Style",Georgia,serif;--sans:var(--serif);
--r:4px;--ease:cubic-bezier(.16,1,.3,1);--pad:20px;--measure:58ch}
${THEME_CSS}*,*::before,*::after{box-sizing:border-box}
html{scrollbar-color:var(--graphite) var(--paper);-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 var(--t3)/1.6 var(--serif);overflow-wrap:anywhere}
::selection{background:var(--brand-tint);color:var(--ink)}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--brand-pink);outline-offset:2px}
h1,p{margin:0;padding:0}
button,input{font:inherit;color:inherit}
/* One column on the text measure, the same edge for the theme button, the title and both forms. */
.bar-in,.start{max-width:calc(var(--measure) + 2*var(--pad));margin:0 auto;padding-left:var(--pad);padding-right:var(--pad)}
.bar-in{height:56px;display:flex;align-items:center;justify-content:flex-end}
.start{padding-top:var(--s6);padding-bottom:var(--s7)}
.mark{display:block;width:48px;height:48px;margin-bottom:var(--s4)}.mark svg{display:block;width:100%;height:100%}
.start h1{font:500 var(--t6)/1.1 var(--serif);letter-spacing:-.015em}
.lede{margin-top:var(--s2);font:400 var(--t4)/1.4 var(--serif)}
.st-form{margin-top:var(--s6)}
.st-form+.st-form{margin-top:var(--s6)}
#start-import label{font-weight:500;color:var(--graphite)}
.st-form label{display:block;margin-bottom:var(--s1);font:600 var(--t2)/1.4 var(--sans)}
.st-row{display:flex;gap:var(--s2);align-items:stretch}
.st-row input{flex:1 1 auto;min-width:0;min-height:44px;padding:0 var(--s3);border:1px solid var(--ink);border-radius:var(--r);background:var(--surface);color:var(--ink);font:400 var(--t3)/1.3 var(--sans)}
.st-row input[aria-invalid="true"]{border-color:var(--red);box-shadow:inset 0 0 0 1px var(--red)}
.btn{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:0 var(--s4);border:1px solid var(--ink);border-radius:var(--r);background:transparent;color:var(--ink);font:700 var(--t2)/1 var(--sans);letter-spacing:.03em;cursor:pointer;transition:background-color .15s,color .15s}
.btn-primary{background:var(--ink);color:var(--paper)}
.btn[aria-disabled="true"]{opacity:.6;cursor:default}
/* Hover only where there is a pointer that hovers: a tapped button on a phone does not stay filled. */
@media (hover:hover){.btn:not([aria-disabled="true"]):hover{background:var(--brand);border-color:var(--brand);color:var(--paper)}}
/* What went wrong, in words, under the field it is about. Red is for errors only; the words carry it, not the colour. */
.st-say{margin-top:var(--s2);color:var(--red);font:600 var(--t2)/1.4 var(--sans)}
.st-say:empty{display:none}
@media (max-width:699px){
.start{padding-top:var(--s5)}
.start h1{font-size:var(--t5);line-height:1.15}
.st-row{flex-direction:column}
.btn{width:100%}
.bar-in .btn{width:auto}
}
@media (prefers-reduced-motion:reduce){.btn{transition:none}}
@media (forced-colors:active){.st-row input[aria-invalid="true"]{box-shadow:none;border-style:dashed}}
`;

/** The page's script. Holds no backtick, so tidyScript can trim it. */
const START_SCRIPT = `
const root=document.documentElement,$=(id)=>document.getElementById(id);
// The theme follows the system until the person picks, as on the doc page; the pick is stored under the same key.
${THEME_JS}
const themeBtn=$("theme");
function syncTheme(){themeBtn.textContent=isDark()?"Light":"Dark";}
themeBtn.addEventListener("click",()=>{themeToggle();syncTheme();});
themeFollow(syncTheme);
syncTheme();
const token=document.querySelector('meta[name="${START_META}"]').getAttribute("content");
// One request at a time, for both forms: set before anything is sent, so a second click or Enter does nothing.
let busy=false;
function wire(form,path,key,doing){
  const field=form.querySelector("input"),say=form.querySelector(".st-say"),btn=form.querySelector("button"),label=btn.textContent;
  function fail(text){say.textContent=text;field.setAttribute("aria-invalid","true");field.focus();}
  function calm(){say.textContent="";field.removeAttribute("aria-invalid");}
  field.addEventListener("input",()=>{if(say.textContent)calm();});
  form.addEventListener("submit",(e)=>{
    e.preventDefault();
    if(busy)return;
    const v=field.value.trim();
    if(!v){fail(form.getAttribute("data-empty"));return;}
    busy=true;calm();
    btn.textContent=doing;
    document.querySelectorAll(".st-form button").forEach((b)=>b.setAttribute("aria-disabled","true"));
    const done=()=>{busy=false;btn.textContent=label;document.querySelectorAll(".st-form button").forEach((b)=>b.removeAttribute("aria-disabled"));};
    const body={};body[key]=v;
    fetch(path,{method:"POST",headers:{"content-type":"application/json","${AUTHOR_HEADER}":token},body:JSON.stringify(body)})
      .then((r)=>r.json().then((j)=>({r:r,j:j}),()=>({r:r,j:null})))
      .then((a)=>{
        // The doc is made and the doc's own server has this address now: go to it. What was typed stays until then.
        if(a.r.ok&&a.j&&a.j.ok===true&&typeof a.j.url==="string"&&a.j.url.charAt(0)==="/"&&a.j.url.charAt(1)!=="/"){location.assign(a.j.url);return;}
        done();
        fail(a.j&&typeof a.j.error==="string"&&a.j.error?a.j.error:"The server answered "+a.r.status+" with no reason. Try again.");
      },()=>{done();fail("The server is not answering. Run ${CMD} start again, then reload this page.");});
  });
}
wire($("start-new"),"/start/new","title","Starting");
wire($("start-import"),"/start/import","path","Importing");
// Back from the doc: this address is the doc's now, so a page kept by the browser is loaded again.
addEventListener("pageshow",(e)=>{if(e.persisted)location.reload();});
`;

/** The start page. Nothing from the folder or the person is put into it: the token (hex only) is the one value. */
export function startPageHtml(token: string): string {
  if (!/^[0-9a-f]{1,64}$/.test(token)) throw new Error("the start page's token must be hex");
  const script = tidyScript(START_SCRIPT);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${contentPolicy([THEME_HEAD_SCRIPT, script], false)}">
${THEME_HEAD}
<title>Start${TITLE_SUFFIX}</title>
${faviconLink()}
<meta name="${START_META}" content="${token}">
<style>
${fontCss()}
${tidyCss(`${START_CSS}${LOGO_DARK_CSS}`)}</style>
</head>
<body>
<header class="bar"><div class="bar-in"><button class="btn" id="theme" type="button">Dark</button></div></header>
<main class="start">
<span class="mark" aria-hidden="true">${logoSvg()}</span>
<h1>${NAME}</h1>
<p class="lede">No doc in this folder yet.</p>
<form class="st-form" id="start-new" novalidate data-empty="Give the doc a title."><label for="start-title">Title</label><div class="st-row"><input type="text" id="start-title" name="title" maxlength="${TITLE_MAX}" autocomplete="off" spellcheck="true" aria-describedby="start-new-say" autofocus><button type="submit" class="btn btn-primary">Start a guided doc</button></div><p class="st-say" id="start-new-say" role="alert"></p></form>
<form class="st-form" id="start-import" novalidate data-empty="Give the path of a file in this folder."><label for="start-path">Import a file</label><div class="st-row"><input type="text" id="start-path" name="path" maxlength="${PATH_MAX}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="start-import-say"><button type="submit" class="btn">Import</button></div><p class="st-say" id="start-import-say" role="alert"></p></form>
</main>
<script type="module">${script}</script>
</body>
</html>
`;
}

export interface StartPageOptions {
  /** The folder with no doc in it, as the person named it. */
  dir: string;
  port: number;
  /** A taken port falls back to a free one (docto start with no --port). */
  retryFree?: boolean;
  /** Start the agent runner with the doc server, as docto start does. Tests leave it off. */
  runner?: boolean;
  /** The pinned day for the new doc's dates, read when the doc is made (cli.ts pinnedDate). */
  clock?: () => { now?: Date } | { error: string };
  log?: (line: string) => void;
  /** The doc is made and its server has the port. */
  onDoc?: (file: string, how: "new" | "import") => void;
}

export interface StartHandle {
  port: number;
  /** The doc now served, or null while the start page is. */
  file(): string | null;
  /** Stops whichever server holds the port (and the runner with it). */
  close(): void;
}

class Refused extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8", close = false): void {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...(close ? { connection: "close" } : {}) });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((done, fail) => {
    if ((req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() !== "application/json") { fail(new Refused(415, "content-type must be application/json")); return; }
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on("data", (c: Buffer) => {
      if (over) return;
      size += c.length;
      if (size > BODY_MAX) { over = true; fail(new Refused(413, "That is too much text to send.")); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (over) return;
      try {
        const v: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("not an object");
        done(v as Record<string, unknown>);
      } catch { fail(new Refused(400, "The request could not be read.")); }
    });
    req.on("error", fail);
  });
}

const hasControl = (s: string): boolean => { for (const ch of s) { const c = ch.codePointAt(0) as number; if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029) return true; } return false; };

/** Serve the start page on `port`. When the person makes or imports a doc, the doc's own server (author mode) takes the port. */
export async function startEmptyServer(opts: StartPageOptions): Promise<StartHandle> {
  const log = opts.log ?? ((line: string) => void process.stderr.write(`${line}\n`));
  // One real path for the folder: every check and every write is made against it.
  const root = realpathSync.native(opts.dir);
  const token = randomBytes(16).toString("hex");
  let port = opts.port;
  let docServer: Server | null = null;
  let docFile: string | null = null;
  let busy = false;
  let closed = false;

  const checkToken = (req: IncomingMessage): void => {
    const a = Buffer.from(String(req.headers[AUTHOR_HEADER] ?? ""));
    const b = Buffer.from(token);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Refused(403, "This page is out of date. Reload it.");
  };
  /** Error text for the page: no control characters, and never the folder's own path. */
  const shown = (s: string): string => plainMsg(s.split(`${root}${sep}`).join("").split(root).join("this folder")).slice(0, 400);

  /** The guided doc `docto new <name>.md --guided` makes, under a name made from the title. Never over a file that is there. */
  function planNew(body: Record<string, unknown>): { name: string; source: string } {
    if (typeof body.title !== "string" || body.title.trim() === "") throw new Refused(400, "Give the doc a title.");
    const title = body.title.trim();
    if (title.length > TITLE_MAX) throw new Refused(400, `The title is ${title.length} characters and the limit is ${TITLE_MAX}. Shorten it.`);
    if (hasControl(title)) throw new Refused(400, "The title holds a character that cannot be shown. Type it again.");
    const name = `${slugOf(title)}.md`;
    if (existsSync(join(root, name))) throw new Refused(409, `${name} is already in this folder. Pick another title.`);
    const clock = opts.clock?.() ?? {};
    if ("error" in clock) throw new Refused(500, shown(clock.error));
    const made = guidedDoc({ title, ...clock });
    if (!made.ok) throw new Refused(422, shown(made.errors.join(" ")));
    const { errors } = parseDoc(made.source, name);
    if (errors.length) throw new Refused(422, shown(`That title does not make a doc that reads cleanly: ${errors[0]?.message ?? ""}`));
    return { name, source: made.source };
  }

  /** `docto import` on a path inside the folder, into a new doc beside it. The path is checked here first; import-fs.ts checks it again. */
  function runImport(body: Record<string, unknown>): string {
    const raw = typeof body.path === "string" ? body.path.trim() : "";
    if (raw.length > PATH_MAX) throw new Refused(400, `The path is over ${PATH_MAX} characters.`);
    if (hasControl(raw) || raw.includes("\\")) throw new Refused(400, "The path holds a character that cannot be used. Type it again.");
    const abs = resolve(root, raw);
    const rel = relative(root, abs);
    if (raw === "" || rel === "") throw new Refused(400, "Give the path of a file in this folder.");
    const parts = rel.split(sep);
    if (isAbsolute(rel) || parts[0] === "..") throw new Refused(400, "That path is not inside this folder. Import reads only what is in it.");
    // The deny list, on every part of the path under the folder and on the folder's own path.
    const denied = parts.find(deniedSegment);
    if (denied !== undefined) throw new Refused(400, `${shown(denied).slice(0, 60)} is a name ${NAME} never reads.`);
    if (inSystemSecrets(root) || root.split(sep).some((p) => p !== "" && deniedSegment(p))) throw new Refused(400, `This folder is one ${NAME} never reads from.`);
    // The new doc's name: the input's, or with -doc when that name is taken (it is, when the input is name.md itself).
    const stem = slugOf(basename(rel, extname(rel)));
    const name = [`${stem}.md`, `${stem}-doc.md`].find((n) => !existsSync(join(root, n)));
    if (name === undefined) throw new Refused(409, `${stem}.md and ${stem}-doc.md are already in this folder. Rename one, then import again.`);
    const clock = opts.clock?.() ?? {};
    if ("error" in clock) throw new Refused(500, shown(clock.error));
    const ask = { from: abs, out: join(root, name), root, ...clock };
    // Planned first and read back: a doc that would not open is never written.
    const plan = importDoc({ ...ask, dry: true });
    if (!plan.ok) throw new Refused(422, shown(plan.errors.join(" ")));
    const { errors } = parseDoc(plan.source, name);
    if (errors.length) throw new Refused(422, shown(`${rel} did not import as a doc that reads cleanly: ${errors[0]?.message ?? ""}`));
    const res = importDoc(ask);
    if (!res.ok) throw new Refused(422, shown(res.errors.join(" ")));
    return name;
  }

  /** The start page stops listening and the doc's server takes the same port. The request in hand is answered afterwards, on its open connection. */
  async function takeOver(file: string): Promise<void> {
    server.close();
    let last: unknown;
    for (let i = 0; i < 40 && !closed; i++) {
      try {
        docServer = await startServer({ file, port, author: true, ...(opts.runner ? { runner: true } : {}), ...(opts.log ? { log: opts.log } : {}) });
        docFile = file;
        if (closed) docServer.close();
        return;
      } catch (e) {
        last = e;
        if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") break;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    throw last ?? new Error("stopped");
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isLocalHost(req.headers.host, port)) throw new Refused(403, "forbidden host");
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== `http://${req.headers.host}`) throw new Refused(403, "forbidden origin");
    const path = new URL(req.url ?? "/", "http://local").pathname;
    const method = req.method ?? "GET";
    if (path === "/" || path === "/index.html") {
      if (method !== "GET") throw new Refused(405, "method not allowed");
      send(res, 200, startPageHtml(token), "text/html; charset=utf-8");
      return;
    }
    if (path !== "/start/new" && path !== "/start/import") throw new Refused(404, "not found");
    if (method !== "POST") throw new Refused(405, "method not allowed");
    checkToken(req);
    const body = await readJson(req);
    // Checked and set with no await between: two requests cannot both make a doc.
    if (busy) throw new Refused(409, "A doc is already being made. Wait a moment.");
    busy = true;
    let name: string;
    try {
      if (path === "/start/new") {
        const plan = planNew(body);
        try {
          writeFileSync(join(root, plan.name), plan.source, { flag: "wx" });
        } catch (e) {
          throw (e as NodeJS.ErrnoException).code === "EEXIST" ? new Refused(409, `${plan.name} is already in this folder. Pick another title.`) : new Refused(500, `${plan.name} could not be written (${(e as NodeJS.ErrnoException).code ?? "error"}). Check that this folder can be written to.`);
        }
        name = plan.name;
      } else name = runImport(body);
    } catch (e) {
      busy = false;
      throw e;
    }
    // The doc exists from here on: busy stays set, this page has done its one job.
    const file = join(opts.dir, name);
    try {
      await takeOver(file);
    } catch (e) {
      log(`${name} was made, but its page could not be served: ${(e as Error).message}`);
      send(res, 500, { ok: false, error: `${name} was made, but its page could not be served. Run ${CMD} start again.` }, undefined, true);
      res.once("finish", () => server.closeAllConnections());
      return;
    }
    opts.onDoc?.(file, path === "/start/new" ? "new" : "import");
    send(res, 201, { ok: true, url: path === "/start/new" ? "/?guide=1" : "/" }, undefined, true);
    res.once("finish", () => server.closeAllConnections());
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (res.headersSent) { res.end(); return; }
      if (e instanceof Refused) send(res, e.status, { ok: false, error: e.message });
      else send(res, 500, { ok: false, error: "Something went wrong on the server. Try again." });
    });
  });
  const listen = (p: number): Promise<void> => new Promise((done, fail) => {
    const bad = (e: Error): void => fail(e);
    server.once("error", bad);
    server.listen(p, BIND_HOST, () => { server.off("error", bad); done(); });
  });
  try {
    await listen(port);
  } catch (e) {
    if (!(opts.retryFree && (e as NodeJS.ErrnoException).code === "EADDRINUSE")) throw e;
    await listen(0);
  }
  const addr = server.address();
  if (typeof addr === "object" && addr) port = addr.port;

  return {
    port,
    file: () => docFile,
    close: () => {
      closed = true;
      try { server.close(); server.closeAllConnections(); } catch { /* already closed */ }
      try { docServer?.close(); docServer?.closeAllConnections(); } catch { /* already closed */ }
    },
  };
}
